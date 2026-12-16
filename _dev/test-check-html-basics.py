#!/usr/bin/env python3
"""Self-test for check-html-basics.py: builds tiny sites in a temp folder
and confirms the checker passes good pages and fails bad ones."""
import os, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
CHECK = os.path.join(HERE, "check-html-basics.py")
GOOD = ('<!DOCTYPE html><html lang="en-AU"><head><title>T</title>'
        '<meta name="viewport" content="width=device-width"></head></html>')
CASES = [
    ("good page", GOOD, 0),
    ("viewport only inside a comment",
     GOOD.replace('<meta name="viewport" content="width=device-width">',
                  '<!-- <meta name="viewport" content="width=device-width"> -->'), 1),
    ("no lang", GOOD.replace(' lang="en-AU"', ""), 1),
    ("empty title", GOOD.replace("<title>T</title>", "<title> </title>"), 1),
    ("fragment with no <html> is skipped", "<p>partial</p>", 0),
]

failed = 0
for name, page, want in CASES:
    with tempfile.TemporaryDirectory() as root:
        with open(os.path.join(root, "page.html"), "w", encoding="utf-8") as fh:
            fh.write(page)
        env = dict(os.environ, GITHUB_ACTIONS="false")
        got = subprocess.run([sys.executable, CHECK, root], capture_output=True,
                             text=True, env=env).returncode
    ok = got == want
    failed += not ok
    print(("ok  " if ok else "FAIL") + f"  {name} (exit {got}, wanted {want})")

print(f"{len(CASES) - failed}/{len(CASES)} cases passed.")
sys.exit(1 if failed else 0)
