# mahda.com.au

Source for [Mahda’s workshop](https://mahda.com.au/), a static site for his games, music, writing and public projects. The home page builds its project cards from [`pages.json`](pages.json).

| Project | Live page | In this repo |
| --- | --- | --- |
| Community Map | [Find local resources](https://mahda.com.au/community/) | [Map and data documentation](community/data/README.md) |
| The Pitstop | [Fan's guide to Premier Speedway and the Classic](https://mahda.com.au/gasc/) | [Race hub](gasc/) and [2024 archive](speedway.html) |
| SCREAM 2 | [Play in your browser](https://mahda.com.au/s2/) | [Hosted browser build](s2/); the [Godot source](https://github.com/zyphersworld/SCREAM2) is a separate repository |
| Australian Cyber Watch | [Public dashboard](https://mahda.com.au/cyber/) | [Dashboard files](cyber/) |
| The Translator | [Live voice translator](https://mahda.com.au/translator/) | [Page files](translator/); its source is kept in a separate private repository |

## Preview and check locally

From the repository root, run `python3 -m http.server 8000 --bind 127.0.0.1`, then open <http://127.0.0.1:8000/>. A local preview uses the files in your checkout; it does not deploy the site or refresh the generated feeds.

Before changing navigation or Community Map contacts, run the relevant offline check:

```sh
python3 _dev/check-site-links.py
node community/scripts/check-local-contacts.mjs
node --test _dev/test-map-labels.mjs
node --test _dev/test-pin-labels.mjs
```

The link checker covers the home page, sitemap and 404 page, plus The Pitstop, the 2024 race archive and the legacy SCREAM address. In those pages it also checks local assets, the calendar download and direct Community Map place links. The second checks Community Map contact formatting; it does not confirm that a phone number or opening time is current. The third tests how Community Map place names appear, grow and avoid overlapping as you zoom. The fourth tests the small names under map pins: they appear only when zoomed in close, never cover another pin or a place name, and long names are cut short.

Three more checks cover the whole site:

```sh
python3 _dev/check-json.py
python3 _dev/check-html-basics.py
python3 _dev/check-share-tags.py
```

The first confirms every JSON file parses. The second confirms every page has a `lang` attribute, a title and a viewport tag (the `s2/` Godot export is skipped). The third confirms every page in `sitemap.xml` has a description, link-preview tags and a canonical link matching its sitemap address. All of these run automatically on every pull request, under **PR checks** in the Checks tab.

## Contributing

Read [AGENTS.md](AGENTS.md) and the [Zyphersworld Agent Protocol](docs/protocol/zyphersworld-agent-protocol.md). Use a work branch and a pull request. Only Mahda merges changes into the publishing branch.
