#!/usr/bin/env python3
"""Check that every .json file in the site parses.

Run from anywhere: python3 _dev/check-json.py
Reads repo files only; makes no network requests and changes nothing.
In GitHub Actions each broken file is shown as an error on the PR.
"""
import json
import os
import sys
from pathlib import Path

ROOT = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent
IN_ACTIONS = os.environ.get("GITHUB_ACTIONS") == "true"

checked = broken = 0
for path in sorted(ROOT.rglob("*.json")):
    rel = path.relative_to(ROOT)
    if rel.parts[0] in (".git", "node_modules"):
        continue
    checked += 1
    try:
        json.loads(path.read_text(encoding="utf-8"))
    except (ValueError, UnicodeDecodeError) as err:
        broken += 1
        if IN_ACTIONS:
            print(f"::error file={rel}::{err}")
        else:
            print(f"{rel}: {err}")

print(f"Checked {checked} JSON files, {broken} broken.")
sys.exit(1 if broken else 0)
