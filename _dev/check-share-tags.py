#!/usr/bin/env python3
"""For every page listed in sitemap.xml, check it has what search results
and link previews need: a meta description, og:title, og:description and
a canonical link that matches its own sitemap URL.

Stdlib only, no network. s2/ is skipped (Godot web export, rebuilt from
the game). Exits 1 on any problem so PR checks flag it.
"""
import os, re, sys
import xml.etree.ElementTree as ET

ROOT = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else \
    os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = "https://mahda.com.au"
SKIP = ("/s2/",)
IN_ACTIONS = os.environ.get("GITHUB_ACTIONS") == "true"
NS = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}

def report(rel, msg):
    global problems
    problems += 1
    print(f"::error file={rel}::{msg}" if IN_ACTIONS else f"{rel}: {msg}")

problems = 0
urls = [e.text.strip() for e in ET.parse(os.path.join(ROOT, "sitemap.xml")).getroot().findall("sm:url/sm:loc", NS)]
checked = 0
for url in urls:
    if not url.startswith(SITE):
        report("sitemap.xml", f"{url} is not on {SITE}")
        continue
    path = url[len(SITE):]
    if path.startswith(SKIP):
        continue
    rel = (path.lstrip("/") + "index.html") if path.endswith("/") else path.lstrip("/")
    full = os.path.join(ROOT, rel)
    if not os.path.isfile(full):
        report("sitemap.xml", f"{url} has no file at {rel}")
        continue
    with open(full, encoding="utf-8", errors="replace") as fh:
        text = re.sub(r"<!--.*?-->", "", fh.read(), flags=re.S)
    head = text.split("</head>", 1)[0]
    checked += 1
    if not re.search(r'<meta\b[^>]*name\s*=\s*["\']description["\'][^>]*content\s*=\s*["\']\s*[^"\'\s]', head, re.I):
        report(rel, "missing meta description")
    for prop in ("og:title", "og:description"):
        if not re.search(r'<meta\b[^>]*property\s*=\s*["\']' + prop + r'["\']', head, re.I):
            report(rel, f"missing {prop}")
    canon = re.search(r'<link\b[^>]*rel\s*=\s*["\']canonical["\'][^>]*href\s*=\s*["\']([^"\']+)', head, re.I)
    if not canon:
        report(rel, "missing canonical link")
    elif canon.group(1) != url:
        report(rel, f"canonical is {canon.group(1)} but the sitemap says {url}")

print(f"Checked {checked} sitemap pages, {problems} problems.")
sys.exit(1 if problems else 0)
