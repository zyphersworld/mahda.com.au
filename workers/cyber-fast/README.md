# cyber-fast

Keeps the newest reports on [Australian Cyber Watch](https://mahda.com.au/cyber/) current without waiting on GitHub Actions.

- A cron run every minute asks ransomware.live (Australian victims), The Guardian Australia and ABC News just in. Google News and cyber.gov.au refuse Cloudflare's servers, so they're left to the GitHub-built feed.
- Items are parsed and tagged by `cyber/scripts/feed-core.mjs`, the same code `build-feed.mjs` uses, and kept for 3 days in a Durable Object (SQLite, free plan).
- `GET /feed` returns `{ updated, sources, items }` to mahda.com.au only, cached 20 seconds. `GET /status` shows each source's health.
- The page merges these items with the GitHub-built feed, which stays the full 30-day copy and the fallback if this Worker is down.

Free plan use: 1 cron trigger, 1,440 runs a day, 3 outside requests per run, 1 storage write per run.

Deployed by `.github/workflows/deploy-cyber-fast.yml` when this folder changes on main.

## Official sources that refuse automated readers

cyber.gov.au's security service blocks automated readers on purpose (GitHub's runners, Cloudflare and cloud browsers all get "Your request has been blocked"), and Google News refuses Cloudflare. Cyber Watch doesn't try to get around that. It uses routes the publishers offer instead:

- **ACSC alert emails.** The ACSC's free alert service sends each alert and advisory by email. The Worker's `email` handler accepts only mail that is DKIM-signed by a domain in `MAIL_DOMAINS` and sent from a domain in `FROM_DOMAINS` (both `cyber.gov.au` by default), turns the subject and its cyber.gov.au link into an official item, and refuses everything else.
- **CISA joint advisories.** Advisories that ASD's ACSC co-writes are also published by CISA (public domain). Both this Worker and `build-feed.mjs` read CISA's advisory feed and keep only items that mention ASD, the ACSC or Australia.
- **Google News** still comes through the GitHub-built feed, about every 2 minutes.

### Setting up the alert emails (Mahda)

1. Cloudflare dashboard → mahda.com.au → Email → Email Routing → Settings → add the subdomain `alerts.mahda.com.au`. This adds mail records for that subdomain only; mahda.com.au's own Google Workspace mail is untouched.
2. Email Routing → Routing rules → create `acsc@alerts.mahda.com.au` → action "Send to a Worker" → `cyber-fast`.
3. Optional, to see the confirmation email: add your own address as a verified destination, then Workers → cyber-fast → Settings → Variables and Secrets → add a secret `FORWARD_TO` with that address. The Worker forwards accepted ACSC mail there.
4. Subscribe `acsc@alerts.mahda.com.au` to the ACSC alert service on cyber.gov.au and confirm it from the forwarded email.
5. If the ACSC's mail turns out to be signed by a mailing provider rather than cyber.gov.au, add that provider's domain to `MAIL_DOMAINS` in `wrangler.jsonc`. The sender check on `FROM_DOMAINS` still applies.
