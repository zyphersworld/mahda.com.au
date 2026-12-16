#!/usr/bin/env python3
"""Run: python3 _dev/check-site-links.py (Python 3, no network or dependencies).

Check sitemap URLs, the robots.txt sitemap pointer, and local links and assets
on the main entry points, including the race guide and archive. The checker
does not crawl the site or make requests to third-party services.
"""

import json
import sys
from functools import lru_cache
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit
from xml.etree import ElementTree


ROOT = Path(__file__).resolve().parent.parent
ORIGIN = "https://mahda.com.au/"
SITEMAP_NS = "{http://www.sitemaps.org/schemas/sitemap/0.9}"


class PageMarkup(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.links = []
        self.assets = []
        self.anchors = set()
        self.feed(html)
        self.close()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if attrs.get("id"):
            self.anchors.add(attrs["id"])
        if tag == "a":
            if attrs.get("name"):
                self.anchors.add(attrs["name"])
            if attrs.get("href"):
                self.links.append(attrs["href"])
        if tag in {"img", "script", "iframe"} and attrs.get("src"):
            self.assets.append(attrs["src"])
        if tag == "link" and "stylesheet" in (attrs.get("rel") or "").split() and attrs.get("href"):
            self.assets.append(attrs["href"])
        if attrs.get("data-game"):
            self.assets.append(attrs["data-game"])


@lru_cache(maxsize=None)
def page_markup(path):
    return PageMarkup(path.read_text(encoding="utf-8"))


def main():
    errors = []
    checked = 0
    pages = json.loads((ROOT / "pages.json").read_text(encoding="utf-8"))["pages"]
    card_ids = {page["id"] for page in pages}

    @lru_cache(maxsize=1)
    def map_places():
        data = ROOT / "community/data"
        catalog = json.loads((data / "catalog.json").read_text(encoding="utf-8"))
        towns = json.loads((data / "towns.json").read_text(encoding="utf-8"))
        shires = {(state, row["n"]) for state, entry in catalog["states"].items()
                  for row in entry["lgas"]}
        names = {(row["s"], row["l"], row["n"]) for row in towns["towns"]}
        return shires, names

    def check(source, href, sitemap=False, base=ORIGIN):
        nonlocal checked
        url = urlsplit(urljoin(base, href))
        here = url.hostname == urlsplit(ORIGIN).hostname and url.scheme in {"http", "https"}
        if sitemap and (not here or not href.startswith(ORIGIN)
                        or url.query or url.fragment):
            errors.append(f"{source}: expected a plain, absolute site URL, got {href!r}")
            return
        if not here:
            return
        checked += 1
        path = unquote(url.path) or "/"
        rel = path.lstrip("/")
        if path.endswith("/"):
            rel += "index.html"
        target = ROOT / rel
        if not target.resolve().is_relative_to(ROOT) or not target.is_file():
            errors.append(f"{source}: {href!r} does not point to a local file ({rel})")
            return

        fragment = unquote(url.fragment)
        if not fragment or target.suffix.lower() != ".html":
            return
        if target == ROOT / "index.html" and fragment.startswith("/"):
            exists = fragment[1:] in card_ids
        elif target == ROOT / "community/index.html" and url.fragment.startswith("places/"):
            segments = tuple(unquote(part) for part in url.fragment.split("/")[1:])
            shires, towns = map_places()
            # Check stable place links used in editorial pages, not saved map viewports.
            if ((len(segments) == 2 and segments in shires) or
                    (len(segments) == 3 and segments in towns)):
                return
            errors.append(f"{source}: {href!r} has no matching shire or town link")
            return
        else:
            exists = fragment in page_markup(target).anchors
        if not exists:
            errors.append(f"{source}: {href!r} has no matching anchor")

    sitemap = ElementTree.parse(ROOT / "sitemap.xml")
    locations = [(loc.text or "").strip()
                 for loc in sitemap.findall(f"{SITEMAP_NS}url/{SITEMAP_NS}loc")]
    if not locations:
        errors.append("sitemap.xml: no sitemap URLs found")
    seen = set()
    for href in locations:
        if href in seen:
            errors.append(f"sitemap.xml: duplicate URL {href!r}")
        seen.add(href)
        check("sitemap.xml", href, sitemap=True)

    robots = (ROOT / "robots.txt").read_text(encoding="utf-8")
    pointers = [line.partition(":")[2].strip() for line in robots.splitlines()
                if line.lstrip().lower().startswith("sitemap:")]
    if ORIGIN + "sitemap.xml" not in pointers:
        errors.append("robots.txt: missing the public sitemap.xml URL")

    for filename in ["index.html", "404.html", "gasc/index.html", "speedway.html", "scream.html"]:
        page = page_markup(ROOT / filename)
        route = filename.removesuffix("index.html") if filename.endswith("/index.html") else filename
        for href in page.links + page.assets:
            if filename == "404.html" and not href.startswith(("/", "https:", "http:", "data:")):
                errors.append(f"{filename}: {href!r} must work at any missing URL")
            check(filename, href, base=urljoin(ORIGIN, route))

    for page in pages:
        source = f"pages.json ({page['id']})"
        if page.get("ext"):
            check(source, page["ext"])
        for link in page.get("links", []):
            check(source, link["url"])
        markup = PageMarkup(page.get("body", ""))
        for href in markup.links + markup.assets:
            check(source, href)

    if errors:
        print("\n".join(errors), file=sys.stderr)
        return 1
    print(f"Checked {checked} site links, including {len(locations)} sitemap URLs.")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, ValueError, KeyError, TypeError, ElementTree.ParseError) as error:
        sys.exit(f"Could not check site links: {error}")
