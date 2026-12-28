# cyber-fast

Keeps the newest reports on [Australian Cyber Watch](https://mahda.com.au/cyber/) current without waiting on GitHub Actions.

- A cron run every minute asks a Google News search for the last hour, plus one other source in turn (last-day news, ASX disclosures, ransomware.live, ACSC alerts, The Guardian Australia, ABC News, scams). Each source is asked every few minutes.
- Items are parsed and tagged by `cyber/scripts/feed-core.mjs`, the same code `build-feed.mjs` uses, and kept for 3 days in a Durable Object (SQLite, free plan).
- `GET /feed` returns `{ updated, sources, items }` to mahda.com.au only, cached 20 seconds. `GET /status` shows each source's health.
- The page merges these items with the GitHub-built feed, which stays the full 30-day copy and the fallback if this Worker is down.

Free plan use: 1 cron trigger, 1,440 runs a day, at most 2 outside requests per run, 1 storage write per run.

Deployed by `.github/workflows/deploy-cyber-fast.yml` when this folder changes on main.
