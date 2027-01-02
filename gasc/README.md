# The Pitstop

A fan's guide to Premier Speedway, Warrnambool, at mahda.com.au/gasc/. Plain HTML, CSS and
JavaScript: nothing to build, nothing to install. It isn't run by the club.

## What looks after itself

- **Next meeting, countdown and season list.** The page works them out from the dates in `index.html`.
  Past meetings hide themselves.
- **News.** `.github/workflows/pitstop-feed.yml` refreshes `headlines.json` every three hours.
- **Town places on the map.** The same workflow rebuilds `data/town.json` from the Community Map's files.
- **SCREAM Quicktimes.** Read live from the game's own board.

## What needs a person

| What | When | Where |
| --- | --- | --- |
| The season | Each year, or when a meeting moves | The `<li class="meet">` rows in `index.html` (dates are in `data-gates`, `data-race` and `data-end`) and `season-2026-27.ics` |
| Classic timetable and format | Each year | The `race-schedule` section in `index.html`, and `classic-2027.ics` |
| Classic podium | After each Classic | `data/classic-results.json` and the table in `index.html` |
| Partners | When the club's list changes | `data/partners.json` and the `partners` section in `index.html` |
| Track records | When one falls | The `scream` section in `index.html` |
| The grounds | If something moves | `data/grounds.json` |
| The "checked on" date | Every time you check | The footer, and `checked` in the data files |

`node --test _dev/test-pitstop.mjs` checks that the page and the data files still agree.

To see the page as it will look on a race night, add a time: `/gasc/?at=2027-01-22T18:00+11:00`

## Live grids

Race control can show live grids, but it has nothing to read yet. The club times its meetings with
MyRacePass, whose data feed needs a key that only the club can give out. Don't copy it off their website.

Once there's a key, a small Worker should hold it (never this folder), ask the feed, and answer with:

```json
{ "updated": "2027-01-22T18:04:00+11:00", "race": "Heat 3", "class": "Sprintcars", "laps": 10,
  "cars": [ { "pos": 1, "no": "V5", "name": "Driver Name" } ] }
```

Put that Worker's address in `data/live.json` as `source`. On race days the page asks every `every`
seconds (20 at the least) and draws the grid two by two. A grid older than 15 minutes says so. If the
feed stops, the page goes back to its links to MyRacePass.

## Credits

Photos by Mahda Christopher Greene. Map data from OpenStreetMap contributors (ODbL). Leaflet (BSD-2).
Anybody and Barlow fonts (SIL Open Font Licence, in `fonts/`).
