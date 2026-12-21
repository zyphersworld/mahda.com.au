# websites/tools

Build-time helpers for the `websites/` client templates. Visitor pages stay static. These scripts run on the authoring side only.

This folder currently holds the per-client `site.json` schema and the plain-text → JSON pipeline (PR 1 of the websites upgrade). Later tools (editor, poster builder, display remote) are separate.

## What this does

Clients can send changes as a structured `.txt` file. `txt-to-json.mjs` normalises line endings, splits the file on section headings and blank lines, strips labels, keeps optional bilingual lines, checks the result against `schema.mjs`, and writes formatted `site.json`.

The schema covers the fields used by the `business`, `business-plus` and `community` templates: name, tagline, theme CSS custom properties, hero, services/cards, events, opening hours (Monday–Sunday), news, gallery items and contact details.

## Requirements

- Node.js 18 or later
- No npm packages

## Convert a client text file

From `websites/tools/`:

```bash
node txt-to-json.mjs --in samples/harbour-lights-hall.txt --out samples/site.json
```

Paths must stay inside `--root` (the current working directory by default). `..` segments and absolute paths that escape the root are rejected.

Check an existing JSON file:

```bash
node txt-to-json.mjs --check samples/site.json
```

## Plain-text format

```
Template: business-plus
Name: Harbour Lights Hall
Name / zh: 港口灯大厅
Tagline: Meetings, markets and music on the Port Fairy harbour.
Description: A short site description.

## Theme
--brand: #1a4a6b
--on-brand: #ffffff
--accent: #e2a33a
--on-accent: #111111
--text: #16302a
--bg: #f4f1ea
--font: "Instrument Sans", system-ui, sans-serif

## Hero
Heading: A hall for the town, open most days.
Primary CTA: Ask about a booking | contact/

## Services
### Main hall hire
The main room seats 80.
Price: From $40 an hour

## Events
### 2027-03-14 | Harbour Lights market
Summary: Local makers and food stalls.
Location: Harbour Lights Hall, Port Fairy

## Hours
Monday to Friday: 09:00-17:00
Saturday: 09:00-13:00
Sunday: Closed

## News
### 2026-12-15 | Holiday bookings
Summary: The office reopens on 5 January.

## Gallery
### demo/photo-1.svg
Alt: Tables set for a market
Caption: Saturday market

## Contact
Email: hello@example.com
Phone: 03 5550 0144
Location: Port Fairy, VIC 3284
```

Bilingual lines use `Field / zh:` or `Field [zh]:`. A `## Secondary` section can hold the same fields.

Standalone labels such as `Title:` or `Summary:` on their own line are stripped. Field labels (`Name:`, `Email:`) are removed from the stored values.

## URL rules

Allowed schemes: `https:`, `mailto:`, `tel:`. Relative paths such as `contact/` and `demo/photo-1.svg` are allowed. `javascript:`, `data:`, `http:` and protocol-relative URLs are rejected.

Dates must be ISO `YYYY-MM-DD` or a full ISO date-time. Opening hours use 24-hour `HH:MM`.

## Tests

```bash
node --test test-pipeline.mjs
```

## Library use

```js
import { convertTextToSite } from './txt-to-json.mjs';
import { validateSite } from './schema.mjs';

const { ok, errors, site } = convertTextToSite(text);
const check = validateSite(site);
```
