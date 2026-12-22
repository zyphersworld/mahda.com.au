# Community places map data

The community page is a map of shires, towns and local resources. It also shows a live VicEmergency banner and panel (`community/js/emergency.js`) for warnings, incidents, fire danger and Total Fire Ban. `community/events.json` stays in the repository and the page does not load it.

The community page map does not invent places or contacts. Boundaries and the town index in this folder are derived from files the site already ships. OpenStreetMap phones, emails and links are read at page load from those source files and are not copied into a second contact list. Council switchboard numbers, the eight council websites missing from `cyber/data/councils.json`, and the Western Australia, Tasmania, Northern Territory and ACT hand-checked lists live in this folder. The page merges them at load. `cyber/data/councils.json` is left unchanged because a GitHub Actions workflow regenerates it.

Before submitting changes to the hand-checked Victorian or South Australian contacts, run this offline format check from the repository root:

```bash
node community/scripts/check-local-contacts.mjs
```

It checks JSON, labels, URL format and dial strings; check the linked official sources separately for current details.

Regenerate the derived files from the repository root:

```bash
node community/scripts/build-map-data.mjs
```

The script does not use the network. It reads `cyber/data/` and the hand-checked files in this folder, and writes `catalog.json`, `towns.json` and `geo/*.geojson`. Coverage counts include the council phones and websites and the WA, TAS, NT and ACT lists. The script does not write phone numbers back into `cyber/data/`.

Two other scripts do use the network. Run them from the repository root when coordinates or amenity layers need a refresh:

```bash
node community/scripts/geocode-resources.mjs
node community/scripts/refresh-amenities.mjs
```

After a refresh of either, rebuild the name matches (no network):

```bash
node community/scripts/match-resource-points.mjs
```

It gives a Local Resources entry that has a town but no geocoded address a map point when exactly one OpenStreetMap point already in this repo fits its name: an OSM place of the same name in the same council area, an amenity point of the same name within 25 km of its town, or a place of the same kind (library, health service, community house, hall, civic centre, police, men's shed) within 6 km whose name is the same once the town name and filler words such as "Public" or "Customer Service" are set aside. `--dry` prints the matches without writing.

`geocode-resources.mjs` calls Nominatim at most once a second (User-Agent `mahda-community-map/1.0`), caches every query in `geocode-cache.json`, and writes hits to `resource-geo.json`. Re-running it skips queries already in the cache.

`refresh-amenities.mjs` calls Overpass (`out center`) and writes `amenities/`. If the public Overpass servers are busy, the same file layout can be built from a Geofabrik Australia extract:

```bash
node community/scripts/refresh-amenities.mjs --from-pbf australia-latest.osm.pbf
```

Way and relation positions are the centre of the bounding box, the same point Overpass `out center` returns. The browser never geocodes and never calls Overpass.

## Licences at a glance

| Data | Licence | Credit |
| --- | --- | --- |
| `amenities/`, OpenStreetMap places, towns and basemap | ODbL 1.0 (see `amenities/LICENCE.md`) | © OpenStreetMap contributors |
| Shire outlines | CC BY 4.0 | Australian Bureau of Statistics ASGS |
| National Address Points / G-NAF | CC BY 4.0 and the G-NAF end user licence | Geoscape Australia, Commonwealth of Australia |
| Declared Public Hospitals | CC BY 4.0 | Commonwealth of Australia |
| Vicmap Features of Interest | CC BY 4.0 | Victorian Government, Department of Transport and Planning |
| Places people add (planned, `crowd.json`) | CC BY 4.0 | Community Map contributors |

OpenStreetMap data is share-alike, so it stays in its own files. Places people add are never merged into those files, and are never copied into OpenStreetMap by this site.

## Independently researched resource locations (18 December 2026)

Existing Local Resources rows gain exact address points from the following sources. The location data is additive; already-mapped entries remain unchanged and contact-only services keep their existing behaviour.

- **National Address Points** (November 2026), [Geoscience Australia metadata and licence](https://www.arcgis.com/sharing/rest/content/items/41473f0c760842a38cb3bcf6a3f91935/info/metadata/metadata.xml?format=default&output=html), CC BY 4.0. Incorporates or developed using G-NAF © Geoscape Australia licensed by the Commonwealth of Australia under the Open Geo-coded National Address File (G-NAF) End User Licence Agreement. For the map, a principal address record must match the existing public resource address, street number, street name/type/direction, locality and state (and postcode where supplied). Ambiguous and coarse/gap geocodes are excluded. This verifies the address point, not independently the continued operation of every organisation. Each record keeps the address source and G-NAF identifier.
- **Declared Public Hospitals**, [Department of Health, Disability and Ageing, Digital Atlas layer](https://services5.arcgis.com/OvOcYIrJnM97ABBA/ArcGIS/rest/services/Declared_Public_Hospitals/FeatureServer/0), CC BY 4.0, © Commonwealth of Australia (Department of Health, Disability and Ageing, Australian Institute of Health and Welfare). Only manually matched hospital/site names and localities.
- **Official facility maps**: Corangamite Shire's published pool locations and Service Tasmania's [published service centre map](https://www.service.tas.gov.au/find-a-service-centre), linked per record. All 26 previously unmapped Tasmanian service centres now use the state government's own published coordinates. New local street addresses come from the service providers' own sites or the national Healthdirect directory.
- **Vicmap Features of Interest**: Department of Transport and Planning, Victorian Government, [FOI Point](https://discover.data.vic.gov.au/dataset/vicmap-features-features-of-interest-foi-point), CC BY 4.0. Exact full name, compatible facility type and one point within 5 km of the listed town; record the PFI for traceability. Library branches additionally checked against Local Government Victoria's [2026 Library Directory, October revision](https://www.localgovernment.vic.gov.au/__data/assets/pdf_file/0021/228603/2026-Directory-of-Public-Library-Services-in-Vic-v2.pdf), © State of Victoria 2026, CC BY 3.0 Australia.

The offline geocoder keeps these source-backed records when regenerating Nominatim points; they are not Nominatim results. No map design, app renderer or network requests in the browser change.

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

Hand-checked community lists for Victoria and South Australia live in `cyber/data/community/`. The map loads the relevant council file when a place is opened.

The LGA files are not latitude/longitude. They use the same local projection as `cyber/data/map.json` (`x = (lon − 112.5) × cos(26°) × 20`, `y = (−9.5 − lat) × 20`). This folder converts that projection back to WGS84 so Leaflet can draw it on OpenStreetMap tiles.

## What this folder adds

| File | What it is |
| --- | --- |
| `geo/<STATE>.geojson` | Council polygons converted from `cyber/data/lga/<STATE>.json` and simplified with Douglas-Peucker (the same family of simplification `build-lga-shapes.mjs` already uses; about 0.003° for large outlines, tighter for small ones). Loaded one state at a time. |
| `geo/ACT.geojson` | The territory outline from `cyber/data/map.json`. `cyber/data/lga/ACT.json` contains no council polygons. |
| `catalog.json` | Council names, interior points and bounding boxes, plus the filename of a hand-checked list when one exists. |
| `towns.json` | Town and suburb names and WGS84 positions converted from `cyber/data/towns/`. Population is copied when the source file has it. Phones and websites are not copied. |
| `state-links.json` | State and national contacts copied from `cyber/app.js`. See that file's `source` field. |
| `council-phones.json` | Main switchboard for each council already in `cyber/data/councils.json`. Keyed by state and council name. Each entry has `ph` and `src`. |
| `council-websites.json` | The eight areas that have no website in `cyber/data/councils.json`, with `u`, `body_type`, `ph` and `src`. |
| `services-wa.json`, `services-tas.json`, `services-nt.json` | Hand-checked services in the same fields as `cyber/data/community/` (`n`, `cat`, `town`, `u`, `ph`, `what`, `src`), plus optional `lga`. |
| `act-contacts.json` | Territory-wide ACT contacts in that same shape, plus `districts` for the nine ACT districts. |
| `resource-geo.json` | Latitude and longitude for resource pins, plus `src` (`osm` or `nominatim`). OpenStreetMap ids use the node coordinate or the way/relation centre. Street addresses are Nominatim hits. There is no town-centre ring. |
| `resource-matches.json` | Map points for resources matched by name to OpenStreetMap points (`match-resource-points.mjs`). `src` is the rule (`osm-name`, `osm-amenity`, `osm-kind`) and `as` the OpenStreetMap name. A geocoded address in `resource-geo.json` wins. |
| `geocode-cache.json` | Every Nominatim query, including misses, so a refresh does not repeat them. |
| `amenities/index.json` | Amenity layer counts by state, the list of zoom-8 tiles, and any layer that was left out. |
| `amenities/8/<x>/<y>.json` | Compact amenity points for one map tile. The page loads a tile only when the viewport needs it, and only draws them from zoom 11. |

Approximate sizes after generation: NSW outlines 514 KB, Queensland 336 KB, Western Australia 308 KB, Victoria 232 KB, Tasmania 136 KB, South Australia 110 KB, Northern Territory 70 KB, ACT 1 KB, town index 440 KB, catalog 55 KB.

## Sources

- **Council outlines:** Australian Bureau of Statistics, ASGS Edition 3 (2025) Local Government Areas, CC BY 4.0, via `cyber/data/lga/`. The Cyber Watch build script fetched them from the ABS ArcGIS service. This map attributes that source on the map.
- **ACT outline:** the existing state drawing in `cyber/data/map.json`, same projection and ABS-based map.
- **Towns and local place contacts:** OpenStreetMap contributors (ODbL) and Wikidata (CC0), via `cyber/data/towns/`. Each place on the panel links to its OpenStreetMap object.
- **Council websites:** Wikidata official website (P856), via `cyber/data/councils.json`. The eight gaps are filled from `council-websites.json`, each with its own `src`. Anangu Pitjantjatjara Yankunytjatjara and Maralinga Tjarutja are labelled Land council. Darwin Waterfront Precinct is labelled Managing authority.
- **Council phones:** `council-phones.json` for councils already in `councils.json`, and `council-websites.json` for the eight areas that file does not list. The page shows `ph` as a `tel:` link with the entry’s `src`. Set `notel` to `true` on a phone record to display an unverified number as text instead. APY’s phone is null, so none is shown.
- **Council community directory links:** `cyber/data/directories.json`, taken from council websites.
- **Hand-checked lists:** `cyber/data/community/<STATE>/<council>.json` for Victoria and South Australia. Western Australia, Tasmania and the Northern Territory use `services-wa.json`, `services-tas.json` and `services-nt.json`. The ACT uses `act-contacts.json`. Each entry keeps the `src` URL stored on it. The category order on the page includes Government services, before Council services.
- **Groups copied from council sites:** `cyber/data/listings/` (six Victorian councils in the current file).
- **Postcodes:** ABS ASGS Edition 3 (2021) Postal Area to LGA correspondence, CC BY 4.0, via `cyber/data/postcodes.json`.
- **Tiles:** OpenStreetMap standard raster tiles, © OpenStreetMap contributors (`https://tile.openstreetmap.org/{z}/{x}/{y}.png`). CARTO Positron and Voyager were considered for crisper labels. As of 25 September 2026 those raster tiles are served only with a CARTO API key; a request without one returns a watermark image, not the map (`https://carto.com/legal/basemap-terms/`). This page has no key, so it stays on OSM standard. The layer sets `detectRetina` (on a high-density screen Leaflet requests the next zoom and draws it at half the CSS size, which keeps labels sharper) and `maxNativeZoom: 19` so a zoom past the last real OSM tile is not scaled up into a blur. Shire names (mid zoom) and town names (higher zoom) are drawn by the page: dark text, white halo, dropped when they would overlap.
- **Libraries:** Leaflet 1.9.4 (BSD 2-Clause) in `community/vendor/leaflet/`. Leaflet.markercluster 1.5.3 (MIT) in `community/vendor/leaflet.markercluster/`, used to cluster resource pins when zoomed out.
- **Resource pins:** Hand-checked lists (`cyber/data/community` for Victoria and South Australia, `services-wa.json`, `services-tas.json`, `services-nt.json`, `act-contacts.json`) and OpenStreetMap places in `cyber/data/towns/<STATE>.json`. An OpenStreetMap place is pinned at the centre stored in `resource-geo.json` when that file has the object, otherwise at the latitude and longitude converted from its stored `x`/`y` (those values were produced with Overpass `out center`). A hand-checked entry is pinned only when `resource-geo.json` has a Nominatim hit for its street address. A hand-checked or council-listed entry is also pinned when `resource-matches.json` has a name match for it; that entry then replaces the matched OpenStreetMap row in the list. An entry that only names a town is not given a pin. In the side panel its button shows the town instead ("See Koroit on map") and says the exact spot is not mapped. The order of the Local Resources list is set in `community/js/rank.js`: a need weight per category, small bonuses for being hand-checked, having a phone, being open around the clock or being mapped, and a capped distance penalty. Community votes ("Useful? Yes / No" under each row) come from the vote service in `workers/votes/` and are blended in with a cap; they stay off until the `votes-api` and `votes-sitekey` meta tags in `community/index.html` are filled in. Pins that share a point stay clustered so markercluster can spiderfy them. Pins load one state at a time, the first time that state is in view at zoom 6 or closer. The legend on the map is the category filter.
- **Amenity layers:** OpenStreetMap, ODbL, via `refresh-amenities.mjs`. Public toilets (not `access=private` or `access=customers`), defibrillators, drinking water, petrol stations, EV charging, dump points, pharmacies, hospitals and urgent care, police, fire, ambulance, SES where tagged, evacuation centres, libraries, community centres, post offices, playgrounds, BBQs and picnic shelters, and free public Wi-Fi when the extract is not too noisy. Stored as zoom-8 tiles under `amenities/` and drawn from zoom 11, in small muted icons, on their own cluster layer. Toilets and defibrillators start on. The other amenity layers start off. Choices and whether the legend is open are remembered in `localStorage`. On a narrow screen the legend starts closed.

## Coverage (generated with the files on this branch)

| | Boundaries | Towns | OSM places | Council websites | Council phones | Directory links | Hand-checked list | Listing file | Any local contact or directory |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| NSW | 128 | 1,631 | 2,557 | 128 | 128 | 50 | 0 | 0 | 125 |
| VIC | 79 | 951 | 1,943 | 79 | 79 | 38 | 79 | 6 | 79 |
| QLD | 78 | 786 | 1,678 | 78 | 78 | 30 | 0 | 0 | 73 |
| SA | 70 | 618 | 511 | 70 | 69 | 3 | 67 | 0 | 68 |
| WA | 137 | 617 | 778 | 137 | 137 | 70 | 137 | 0 | 137 |
| TAS | 29 | 212 | 246 | 29 | 29 | 5 | 29 | 0 | 29 |
| NT | 19 | 178 | 127 | 19 | 19 | 3 | 19 | 0 | 19 |
| ACT | 1 territory | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 1 |
| **Total** | **541** | **4,993** | **7,840** | **540** | **539** | **199** | **332** | **6** | **531** |

Towns by kind: 65 cities, 977 towns, 1,878 villages, 2,072 suburbs, 1 neighbourhood. Of the 7,840 OpenStreetMap places, 995 have a phone, 1,704 a website and 235 an email. The 146 Victorian and South Australian hand-checked files hold 3,350 entries; 3,063 of those have a phone and all 3,350 have a URL. Added hand-checked entries: Western Australia 266 (130 councils have a place-specific entry; 17 services have no town and are shown for every council; 16 libraries have a town but no council), Tasmania 48 (25 councils with a place-specific entry; 19 statewide; 1 centre with a town and no council), Northern Territory 28 (5 councils with a place-specific entry; 13 statewide; 2 with a town and no council), ACT 22 territory-wide entries. Entries with a town and no `lga` are not assigned to a shire. They stay in a collapsed “not matched to a shire” note on panels in that state. The six listing councils (Moyne, Glenelg, Corangamite, Colac Otway, Southern Grampians, Warrnambool) hold 453 organisation entries, 3 with a phone on the copied record (other phones stay on the council page, which is how that dataset is built). Postcode lookup covers 2,625 postcodes.

Hand-checked list counts for WA, TAS and NT are every council, because the statewide services are shown on each of those panels. The ACT count is the territory list. Six districts have a community council or a library assigned to them: Belconnen, Canberra Central, Gungahlin, Tuggeranong, Weston Creek and Woden Valley. Molonglo Valley, Jerrabomberra and Majura have no district entry; their panels say no local contacts are listed yet and still show the territory-wide contacts. North Canberra Hospital is stored with two official numbers and both are shown.

`lgas.json` lists 544 council and district names. Nine of those are ACT districts with no polygon. Three South Australian outlines (Anangu Pitjantjatjara Yankunytjatjara, Maralinga Tjarutja, Coorong) and two Northern Territory outlines (Darwin Waterfront Precinct, Groote Archipelago) are in the boundary file but not in `lgas.json`; they are still drawn.

## Known gaps

- **ACT.** No local government area polygons and no `cyber/data/towns/ACT.json`. The map draws the territory and lists the nine districts from `lgas.json` (Belconnen, Canberra Central, Gungahlin, Molonglo Valley, Tuggeranong, Weston Creek, Woden Valley, Jerrabomberra, Majura) without boundaries. Territory-wide contacts and district details are in `act-contacts.json`. Access Canberra remains the local-services link already recorded in `cyber/app.js`. Library-to-district assignments in that file are by address and are marked indicative, because this repo has no ACT district boundaries.
- **Council switchboard numbers** are in `council-phones.json` for the 532 councils in `councils.json` and on seven of the eight areas added in `council-websites.json`. Anangu Pitjantjatjara Yankunytjatjara has no phone listed. `cyber/data/councils.json` remains unchanged; the page adds the phone number at load.
- **Websites** now cover all 540 non-ACT areas. The eight that are still missing inside `councils.json` are supplied by `council-websites.json`.
- **Hand-checked lists** now cover Victoria, South Australia, Western Australia, Tasmania, the Northern Territory and the ACT. New South Wales and Queensland still rely on OpenStreetMap places and council directory links.
- **Council listing scrapes** cover six Victorian councils only.
- **Street maps** under `cyber/data/streets/` are a separate, heavy dataset for a few Victorian councils and are not drawn on this map.
- **Unincorporated areas** were dropped when the outlines were built, and external territories are not in the state list.
- OpenStreetMap details can be out of date. The panel links each of those places back to the map object so it can be checked.

## Known issues to review

`cyber/data/councils.json` has eight website URLs whose host differs from the host on the state council directory. They were matched by council name. The URLs below are unchanged.

| State | Council | URL in councils.json | Host on the state directory |
| --- | --- | --- | --- |
| VIC | Gannawarra | https://www.gannawarra.vic.gov.au | gsc.vic.gov.au |
| VIC | Greater Geelong | https://www.geelongcity.vic.gov.au/ | geelongaustralia.com.au |
| NSW | Armidale Regional | https://www.armidaleregional.nsw.gov.au/ | armidale.nsw.gov.au |
| NSW | Gwydir | https://www.gwydir.nsw.gov.au/Home | gwydirshire.com |
| QLD | Barcaldine | https://www.barcaldine.qld.gov.au/ | barcaldinerc.qld.gov.au |
| SA | Flinders Ranges | https://www.flindersrangescouncil.sa.gov.au/ | frc.sa.gov.au |
| SA | Loxton Waikerie | https://www.loxtonwaikerie.sa.gov.au/ | lwdc.sa.gov.au |
| WA | Nungarin | https://www.nungarin.wa.gov.au/ | nungarin.com.au |
