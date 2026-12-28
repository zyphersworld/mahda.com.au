# cyber-fast

Keeps the newest reports on [Australian Cyber Watch](https://mahda.com.au/cyber/) current without waiting on GitHub Actions.

- A cron run every minute asks The Guardian Australia, ABC News just in and CISA's advisories; ransomware.live (Australian victims) every 15 minutes, because its API rate-limits once a minute. Google News and cyber.gov.au refuse Cloudflare's servers, so they're left to the GitHub-built feed.
- Items are parsed and tagged by `cyber/scripts/feed-core.mjs`, the same code `build-feed.mjs` uses, and kept for 3 days in a Durable Object (SQLite, free plan).
- `GET /feed` returns `{ updated, sources, items }` to mahda.com.au only, cached 20 seconds. `GET /status` shows each source's health.
- The page merges these items with the GitHub-built feed, which stays the full 30-day copy and the fallback if this Worker is down.

Free plan use: 1 cron trigger, 1,440 runs a day, 3 outside requests per run, 1 storage write per run.

Deployed by `.github/workflows/deploy-cyber-fast.yml` when this folder changes on main.

## Official sources that refuse automated readers

cyber.gov.au's security service blocks automated readers on purpose (GitHub's runners, Cloudflare and cloud browsers all get "Your request has been blocked"), and Google News refuses Cloudflare. Cyber Watch doesn't try to get around that. It uses routes the publishers offer instead:

- **ACSC alert emails.** The ACSC's free alert service sends each alert and advisory by email. The Worker's `email` handler accepts only mail that is DKIM-signed by a domain in `MAIL_DOMAINS` and sent from a domain in `FROM_DOMAINS` (`cyber.gov.au` and `contact.asd.gov.au`, the ASD mailer the ACSC's alerts come from, checked on 28 Dec 2026: "ACSC Alerts" from alerts.acsc@contact.asd.gov.au, DKIM-signed by contact.asd.gov.au, DMARC pass). It turns the subject and its cyber.gov.au link into an official item (or the ACSC's alerts list, when the email only has tracking links), and quietly drops everything else. It never bounces mail, because bounces back to the ACSC's mailer could end the subscription.
- **CISA joint advisories.** Advisories that ASD's ACSC co-writes are also published by CISA (public domain). Both this Worker and `build-feed.mjs` read CISA's advisory feed and keep only items that mention ASD, the ACSC or Australia.
- **Google News** still comes through the GitHub-built feed, about every 2 minutes.

### Setting up the alert emails (Mahda)

Use a domain on your Cloudflare account that receives **no** email today. Don't use mahda.com.au: Email Routing would need to take over its mail records, and your Google Workspace mail lives there. (Cloudflare only lets a subdomain such as alerts.mahda.com.au use Email Routing after the main domain has it turned on.)

1. Cloudflare dashboard → Compute → Email Service → Email Routing → **Destination addresses**: add your own email address and click the link Cloudflare sends you.
2. Same page → **Onboard Domain** → pick greenesites.com. Cloudflare adds its mail records to that domain only.
3. On that domain → **Routing rules** → create the address `acsc@greenesites.com` → action **Send to a Worker** → `cyber-fast`.
4. Workers & Pages → cyber-fast → Settings → Variables and Secrets → add a **secret** named `FORWARD_TO` with your address from step 1. Mail from cyber.gov.au is then also forwarded to you privately, including the confirmation email.
5. Subscribe `acsc@greenesites.com` to the ACSC alert service on cyber.gov.au, and confirm it from the forwarded email.

What happens to each message:
- Mail not sent from cyber.gov.au, or that fails cyber.gov.au's own sender checks (DMARC), is refused, so look-alike mail never reaches you.
- Genuine mail from cyber.gov.au is forwarded to you (if `FORWARD_TO` is set).
- It's published on Cyber Watch only if it is also DKIM-signed by cyber.gov.au, and only as its title, date and a link to the alert on cyber.gov.au. Confirmation and account emails are never published.
- Each message's sending and signing domains are written to the Worker's logs (Workers & Pages → cyber-fast → Logs), so if the ACSC signs with a mailing provider's domain, add that domain to `MAIL_DOMAINS` in `wrangler.jsonc`.
