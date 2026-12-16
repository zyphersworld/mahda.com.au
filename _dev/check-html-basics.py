#!/usr/bin/env python3
"""Check that every full HTML page has the basics a browser, a screen reader
and a search engine need: a lang attribute, a <title> and a viewport tag.

Fragments and verification files (no <html> tag) are skipped. Stdlib only,
no network. Exits 1 if any page is missing something, so PR checks flag it.
"""
import os, re, sys

ROOT = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else \
    os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKIP_DIRS = {".git", "node_modules"}
# s2/ is a Godot web export: it is rebuilt from the game, so edits there
# would be lost on the next export. Fix lang in the Godot HTML shell instead.
SKIP_TOP = {"s2"}
IN_ACTIONS = os.environ.get("GITHUB_ACTIONS") == "true"

problems = 0
pages = 0
for dirpath, dirnames, filenames in os.walk(ROOT):
    dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS
                   and not (dirpath == ROOT and d in SKIP_TOP)]
    for name in filenames:
        if not name.endswith(".html"):
            continue
        path = os.path.join(dirpath, name)
        rel = os.path.relpath(path, ROOT)
        with open(path, encoding="utf-8", errors="replace") as fh:
            text = fh.read()
        # Tags inside <!-- comments --> are invisible to browsers, so a
        # commented-out viewport or title must not count as present.
        text = re.sub(r"<!--.*?-->", "", text, flags=re.S)
        tag = re.search(r"<html\b[^>]*>", text, re.I)
        if not tag:
            continue
        pages += 1
        missing = []
        if not re.search(r"\blang\s*=\s*[\"']?[A-Za-z]", tag.group(0)):
            missing.append("lang attribute on <html>")
        if not re.search(r"<title\b[^>]*>\s*[^<\s]", text, re.I):
            missing.append("<title>")
        if not re.search(r"<meta\b[^>]*name\s*=\s*[\"']viewport[\"']", text, re.I):
            missing.append("viewport meta tag")
        for item in missing:
            problems += 1
            if IN_ACTIONS:
                print(f"::error file={rel}::Missing {item}")
            else:
                print(f"{rel}: missing {item}")

print(f"Checked {pages} HTML pages, {problems} problems.")
sys.exit(1 if problems else 0)
