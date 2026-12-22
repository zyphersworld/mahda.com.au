# Road closures for the fire and emergency monitor

A small Cloudflare Worker that gives `/community/emergency/` the road
closures and other unplanned disruptions near a place. It reads the Department
of Transport and Planning's **Unplanned Disruptions - Road** open data feed (v3,
CC BY 4.0). That feed needs a free API key, so the Worker holds the key and the
browser never sees it. It fetches the statewide feed at most once a minute and
shares it between visitors.

The page shows nothing about roads until the `roads-api` meta tag in
`community/emergency/index.html` holds this Worker's address.

## Setup (Mahda, about 10 minutes, free)

1. **API key.** Sign up at the Department of Transport and Planning open data
   portal (opendata.transport.vic.gov.au), subscribe to "Unplanned Disruptions -
   Road", and copy your API key. Opening the account and accepting its terms is
   yours to do.
2. **Worker.** In the Cloudflare dashboard: Workers & Pages → Create → Worker,
   name it `emergency-roads`, and paste `src/index.js`. Or, from this folder,
   `npx wrangler deploy`.
3. **Secret.** Worker → Settings → Variables and secrets → add a **Secret**
   named `VIC_TRANSPORT_KEY` with the key.
4. **Variable.** Add a plain variable `ALLOWED_ORIGINS` =
   `https://mahda.com.au,https://www.mahda.com.au` (wrangler deploy sets it
   for you).
5. **Test.** Open
   `https://emergency-roads.<your-subdomain>.workers.dev/roads?lat=-38.29&lon=142.37&r=25`.
   You should see JSON with `items`.
6. Put that address (without `/roads...`) in the `roads-api` meta tag, in a
   small PR.

## What it answers

`GET /roads?lat=&lon=&r=` (r in km, 1 to 100, only Victorian coordinates):

```json
{ "source": "...", "fetched": "2026-12-22T02:00:00Z",
  "items": [ { "id": "...", "status": "Active", "type": "Road closed", "road": "...",
               "near": "...", "locality": "...", "impact": "...", "direction": "...",
               "description": "...", "updated": "...", "points": [[-38.2, 142.4]] } ] }
```

Only pages on mahda.com.au can read it from a browser.
