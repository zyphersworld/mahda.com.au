#!/usr/bin/env python3
"""Self-test for check-json.py: builds tiny folders in a temp location and
confirms the checker passes valid JSON and fails broken JSON."""
import os, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
CHECK = os.path.join(HERE, "check-json.py")
CASES = [
    ("valid object", '{"a": 1}', 0),
    ("valid empty array", "[]", 0),
    ("trailing comma", '{"a": 1,}', 1),
    ("unquoted key", "{a: 1}", 1),
    ("empty file", "", 1),
]

failed = 0
for name, body, want in CASES:
    with tempfile.TemporaryDirectory() as root:
        with open(os.path.join(root, "data.json"), "w", encoding="utf-8") as fh:
            fh.write(body)
        env = dict(os.environ, GITHUB_ACTIONS="false")
        got = subprocess.run([sys.executable, CHECK, root], capture_output=True,
                             text=True, env=env).returncode
    ok = got == want
    failed += not ok
    print(("ok  " if ok else "FAIL") + f"  {name} (exit {got}, wanted {want})")

print(f"{len(CASES) - failed}/{len(CASES)} cases passed.")
sys.exit(1 if failed else 0)
