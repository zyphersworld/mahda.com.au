# Public family tree — GH Pages `/family/`

**Target:** `https://mahda.com.au/family/` via GitHub Pages on `zyphersworld/mahda.com.au`  
**Bundle:** `/workspace/genealogy/ship/family-public/`  
**Soft≠solid** · streets/sealed scrubbed · living relatives **not published** (their names and details stay off the public site)

## Contents
| File | Role |
|---|---|
| `index.html` | Static Three.js tree UI (`<base href="/family/">`) |
| `graph.public.json` | Public snapshot — living names redacted |
| `graph.json` | Alias of `graph.public.json` |
| `COLLECTIVE_STATUS_REPORT.md` | Downloadable public-safe status report |
| `.nojekyll` | Allow underscored paths on GH Pages |

CDN: Three.js 0.160 from unpkg (no FastAPI).

## Regenerate (on box, with :8793 up)
```bash
python3 /workspace/genealogy/explorer/build_family_public.py
```
This refreshes the graph files and `COLLECTIVE_STATUS_REPORT.md`. It does **not** overwrite `index.html` if present.

## Deploy to GitHub Pages
Copy the contents of `family-public/` into the site repo under `family/` (so URLs are `/family/`, `/family/graph.public.json`, …), then push.

Example:
```bash
# from a checkout of zyphersworld/mahda.com.au
rsync -a --delete --exclude 'graph.living.json' --exclude 'graph-living.json' /workspace/genealogy/ship/family-public/ ./family/
git add family && git commit -m "Update public family tree snapshot" && git push
```

## Living relatives
The unredacted living graph (`graph.living.json` / `graph-living.json`) is **never** copied here. A passphrase box on a static site cannot protect a file: anyone who knows the URL can download it. `.gitignore` blocks those files so they cannot be committed by accident. Keep the living view on the local box only.

## Rules
- Soft≠solid labels kept
- No invent joins
- No Koroit / Penshurst / Hobbs / NDIS $ / street lines in public payloads
- No FastAPI on the public site

Exported from GR tree version at build time (see report header).
