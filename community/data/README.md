# Community places map data

The community page map does not invent places or contacts. Boundaries and the town index in this folder are derived from files the site already ships. Phones, emails and links are read at page load from those source files and are not copied into a second contact list.

Regenerate the derived files from the repository root:

```bash
node community/scripts/build-map-data.mjs
```

The script does not use the network. It reads `cyber/data/` and writes `catalog.json`, `towns.json` and `geo/*.geojson`.

## What already existed

There was no Leaflet, MapLibre, GeoJSON or TopoJSON map in this repository, including on `support-hub`, `cyber-live` and the `cursor/*` branches. The map that already existed is the zoomable SVG in Cyber Watch (`cyber/app.js`, `cyber/index.html`, `cyber/data/map.json`). It draws Australia, then a state, then a council, using outlines and contacts produced by these workflows (not modified by this map):

| Workflow | Script | Output |
| --- | --- | --- |
| `.github/workflows/cyber-councils.yml` | `cyber/scripts/build-councils.mjs` | `cyber/data/councils.json` — council websites (and phone if Wikidata has one) |
| same | `cyber/scripts/build-lga-shapes.mjs` | `cyber/data/lga/<STATE>.json` — council outlines as SVG paths |
| same | `cyber/scripts/build-directories.mjs` | `cyber/data/directories.json` — links to council community directories |
| same | `cyber/scripts/build-towns.mjs` | `cyber/data/towns/<STATE>.json` — towns and local contacts |
| `.github/workflows/cyber-postcodes.yml` | `cyber/scripts/build-postcodes.mjs` | `cyber/data/postcodes.json` |
| `.github/workflows/cyber-listings.yml` | `cyber/scripts/build-listings.mjs` | `cyber/data/listings/<STATE>.json` |
| `.github/workflows/cyber-streets.yml` | `cyber/scripts/build-streets.mjs` | `cyber/data/streets/` — street drawings for a few Victorian councils |

Hand-checked community lists live in `cyber/data/community/` (Victoria and South Australia only). Incident locations come from `community/events.json`, which this map only reads.

The LGA files are not latitude/longitude. They use the same local projection as `cyber/data/map.json` (`x = (lon − 112.5) × cos(26°) × 20`, `y = (−9.5 − lat) × 20`). This folder converts that projection back to WGS84 so Leaflet can draw it on OpenStreetMap tiles.

## What this folder adds

| File | What it is |
| --- | --- |
| `geo/<STATE>.geojson` | Council polygons converted from `cyber/data/lga/<STATE>.json` and simplified with Douglas-Peucker (the same family of simplification `build-lga-shapes.mjs` already uses; about 0.003° for large outlines, tighter for small ones). Loaded one state at a time. |
| `geo/ACT.geojson` | The territory outline from `cyber/data/map.json`. `cyber/data/lga/ACT.json` contains no council polygons. |
| `catalog.json` | Council names, interior points and bounding boxes, plus the filename of a hand-checked list when one exists. |
| `towns.json` | Town and suburb names and WGS84 positions converted from `cyber/data/towns/`. Population is copied when the source file has it. Phones and websites are not copied. |
| `state-links.json` | State and national contacts copied from `cyber/app.js`. See that file's `source` field. |

Approximate sizes after generation: NSW outlines 514 KB, Queensland 336 KB, Western Australia 308 KB, Victoria 232 KB, Tasmania 136 KB, South Australia 110 KB, Northern Territory 70 KB, ACT 1 KB, town index 440 KB, catalog 55 KB.

## Sources

- **Council outlines:** Australian Bureau of Statistics, ASGS Edition 3 (2025) Local Government Areas, CC BY 4.0, via `cyber/data/lga/`. The Cyber Watch build script fetched them from the ABS ArcGIS service. This map attributes that source on the map.
- **ACT outline:** the existing state drawing in `cyber/data/map.json`, same projection and ABS-based map.
- **Towns and local place contacts:** OpenStreetMap contributors (ODbL) and Wikidata (CC0), via `cyber/data/towns/`. Each place on the panel links to its OpenStreetMap object.
- **Council websites:** Wikidata official website (P856), via `cyber/data/councils.json`. Phone (P1329) is in the schema but no council phone is present in the current file.
- **Council community directory links:** `cyber/data/directories.json`, taken from council websites.
- **Hand-checked lists:** `cyber/data/community/<STATE>/<council>.json`. Each entry keeps the `src` URL stored on it.
- **Groups copied from council sites:** `cyber/data/listings/` (six Victorian councils in the current file).
- **Postcodes:** ABS ASGS Edition 3 (2021) Postal Area to LGA correspondence, CC BY 4.0, via `cyber/data/postcodes.json`.
- **Incidents:** `community/events.json`. A marker is drawn only when a location string matches a council or town already in the data.
- **Tiles:** OpenStreetMap standard tiles, © OpenStreetMap contributors.
- **Library:** Leaflet 1.9.4 (BSD 2-Clause) in `community/vendor/leaflet/`.

## Coverage (generated with the files on this branch)

| | Boundaries | Towns | OSM places | Council websites | Directory links | Hand-checked list | Listing file | Any local contact or directory |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| NSW | 128 | 1,631 | 2,557 | 127 | 50 | 0 | 0 | 125 |
| VIC | 79 | 951 | 1,943 | 79 | 38 | 79 | 6 | 79 |
| QLD | 78 | 786 | 1,678 | 77 | 30 | 0 | 0 | 73 |
| SA | 70 | 618 | 511 | 66 | 3 | 67 | 0 | 68 |
| WA | 137 | 617 | 778 | 137 | 70 | 0 | 0 | 108 |
| TAS | 29 | 212 | 246 | 29 | 5 | 0 | 0 | 23 |
| NT | 19 | 178 | 127 | 17 | 3 | 0 | 0 | 14 |
| ACT | 1 territory | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| **Total** | **541** | **4,993** | **7,840** | **532** | **199** | **146** | **6** | **490** |

Towns by kind: 65 cities, 977 towns, 1,878 villages, 2,072 suburbs, 1 neighbourhood. Of the 7,840 OpenStreetMap places, 995 have a phone, 1,704 a website and 235 an email. The 146 hand-checked files hold 3,350 entries; 3,063 of those have a phone and all 3,350 have a URL. The six listing councils (Moyne, Glenelg, Corangamite, Colac Otway, Southern Grampians, Warrnambool) hold 453 organisation entries, 3 with a phone on the copied record (other phones stay on the council page, which is how that dataset is built). Postcode lookup covers 2,625 postcodes.

`lgas.json` lists 544 council and district names. Nine of those are ACT districts with no polygon. Three South Australian outlines (Anangu Pitjantjatjara Yankunytjatjara, Maralinga Tjarutja, Coorong) and two Northern Territory outlines (Darwin Waterfront Precinct, Groote Archipelago) are in the boundary file but not in `lgas.json`; they are still drawn.

## Known gaps

- **ACT.** No local government area polygons and no `cyber/data/towns/ACT.json`. The map draws the territory and lists the nine districts from `lgas.json` (Belconnen, Canberra Central, Gungahlin, Molonglo Valley, Tuggeranong, Weston Creek, Woden Valley, Jerrabomberra, Majura) without boundaries. Local services shown for the territory are the Access Canberra link and phone already recorded in `cyber/app.js`.
- **No council switchboard numbers** in `cyber/data/councils.json` (0 of 532). The panel does not fill that in. Phones appear only when a hand-checked entry, a listing or an OpenStreetMap place already has one.
- **No website in `councils.json`** for Central Coast (NSW), Douglas (QLD), Berri Barmera, Anangu Pitjantjatjara Yankunytjatjara, Coorong, Maralinga Tjarutja (SA), Darwin Waterfront Precinct and Groote Archipelago (NT). Berri Barmera still has a hand-checked South Australian list.
- **Hand-checked lists** cover Victoria and South Australia only. Other states rely on OpenStreetMap places and council directory links, which are uneven (Western Australia 108 of 137 councils, Tasmania 23 of 29, Northern Territory 14 of 19).
- **Council listing scrapes** cover six Victorian councils only.
- **Street maps** under `cyber/data/streets/` are a separate, heavy dataset for a few Victorian councils and are not drawn on this map.
- **Unincorporated areas** were dropped when the outlines were built, and external territories are not in the state list.
- **Incidents** whose locations are only a state, a weather district or a road that is not itself a town (for example Darraweit Guim, which is not in the towns file, Bodallin, and the ACT suburb Hume) are not given a made-up point. Darraweit Guim still opens with Macedon Ranges, because that shire is named on the event. Statewide events stay on the incident list only.
- OpenStreetMap details can be out of date. The panel links each of those places back to the map object so it can be checked.
