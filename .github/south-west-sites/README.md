# Mahda's own projects on South West Sites

Cyber Watch, the Community Map, The Waiting List, The Reckoning Desk, SCREAM 2 and The Pitstop are each their
own site in South West Sites, with their own Cloudflare Worker. They're tools Mahda built himself,
**not paying customers**. Their client records are in the private `warrnambool-sites` repo, in
`clients/own/`.

| Client | Folder here | Address | Worker | Test address |
| --- | --- | --- | --- | --- |
| Cyber Watch | `cyber/` | mahda.com.au/cyber/ | `site-cyber-watch` | site-cyber-watch.mahda.workers.dev/cyber/ |
| Community Map | `community/` | mahda.com.au/community/ | `site-community-map` | site-community-map.mahda.workers.dev/community/ |
| The Waiting List | `waiting-list/` | mahda.com.au/waiting-list/ | `site-waiting-list` | site-waiting-list.mahda.workers.dev/waiting-list/ |
| The Reckoning Desk | `reckoning-desk/` | mahda.com.au/reckoning-desk/ | `site-reckoning-desk` | site-reckoning-desk.mahda.workers.dev/reckoning-desk/ |
| SCREAM 2 | `s2/` | mahda.com.au/s2/ | `site-scream-2` | site-scream-2.mahda.workers.dev/s2/ |
| The Pitstop | `gasc/` | mahda.com.au/gasc/ | `site-pitstop` | site-pitstop.mahda.workers.dev/gasc/ |

## How it works

- The projects stay in their folders in this repo, and every feed and workflow that updates them
  carries on as before. Nothing in the folders is changed or rebuilt.
- After each change on `main`, `deploy-own-projects.yml` copies each folder to its Worker, byte for
  byte, and uploads only the ones that differ. One that fails doesn't hold back the others.
- The Workers serve files only and run no code, so requests are free and unlimited on Cloudflare's
  free plan.
- `borrows` in `projects.json` lists files a project reads from a neighbour's folder. Cyber Watch
  shows the Community Map inside its page, and the map reads council contacts from `cyber/data/`.
  The copies are there so the test address works by itself. On the real address each one is
  served by its own project.

## On a test address, some things differ on purpose

- The road closures, Queensland warnings and resource vote services only answer mahda.com.au, so
  they're refused on a workers.dev address.
- Links to the rest of mahda.com.au, like the home page, show the not-found page.
- Settings saved in the browser don't carry over from mahda.com.au.

## Going live (Mahda's step, in Cloudflare)

Until this is done, the main Worker (`site-mahda`) keeps answering every address. For each
project: Workers & Pages > its Worker > Settings > Domains & Routes > Add > Route, zone
`mahda.com.au`, one route for each host:

    mahda.com.au/<folder>*
    www.mahda.com.au/<folder>*

A route takes priority over the main Worker for those addresses only. Uploads never add or remove
routes.

**To undo:** delete the two routes. The main Worker still holds every folder and answers again
straight away, so keep the folders in it.

## Adding another

Add an entry to `projects.json` (`kind` is `own-project` or `customer`), add its folder to `paths`
in `deploy-own-projects.yml`, and add its record in `warrnambool-sites`. `hosts` is the domain the
sites share. An entry can name its own `hosts`, so a site for someone else needn't sit under
mahda.com.au. Check the .au licensing rules before putting anyone else's site under a .au name.
