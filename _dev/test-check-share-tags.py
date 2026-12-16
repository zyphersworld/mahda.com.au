#!/usr/bin/env python3
"""Self-test for check-share-tags.py: builds a one-page site with a sitemap
in a temp folder and confirms good tags pass and each kind of gap fails."""
import os, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
CHECK = os.path.join(HERE, "check-share-tags.py")
SITEMAP = ('<?xml version="1.0" encoding="UTF-8"?>'
           '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
           '<url><loc>https://mahda.com.au/demo/</loc></url></urlset>')
GOOD = ('<html lang="en-AU"><head><title>Demo</title>'
        '<meta name="description" content="A demo page.">'
        '<link rel="canonical" href="https://mahda.com.au/demo/">'
        '<meta property="og:title" content="Demo">'
        '<meta property="og:description" content="A demo page.">'
        '</head><body></body></html>')
CASES = [
    ("good page", GOOD, 0),
    ("no description", GOOD.replace('<meta name="description" content="A demo page.">', ""), 1),
    ("empty description", GOOD.replace('content="A demo page."', 'content=""', 1), 1),
    ("no og:title", GOOD.replace('<meta property="og:title" content="Demo">', ""), 1),
    ("canonical points elsewhere", GOOD.replace("/demo/\">", "/other/\">"), 1),
    ("og:title only inside a comment",
     GOOD.replace('<meta property="og:title" content="Demo">',
                  '<!-- <meta property="og:title" content="Demo"> -->'), 1),
]

failed = 0
for name, page, want in CASES:
    with tempfile.TemporaryDirectory() as root:
        with open(os.path.join(root, "sitemap.xml"), "w", encoding="utf-8") as fh:
            fh.write(SITEMAP)
        os.makedirs(os.path.join(root, "demo"))
        with open(os.path.join(root, "demo", "index.html"), "w", encoding="utf-8") as fh:
            fh.write(page)
        env = dict(os.environ, GITHUB_ACTIONS="false")
        got = subprocess.run([sys.executable, CHECK, root], capture_output=True,
                             text=True, env=env).returncode
    ok = got == want
    failed += not ok
    print(("ok  " if ok else "FAIL") + f"  {name} (exit {got}, wanted {want})")

print(f"{len(CASES) - failed}/{len(CASES)} cases passed.")
sys.exit(1 if failed else 0)
