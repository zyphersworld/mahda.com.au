# Community Map vote service

Lets visitors mark a Local Resources row on the Community Map as **useful** or
**not useful**. The map blends the totals into its own starting order
(`community/js/rank.js`): each net vote is worth 2 points, capped at 20 either
way, so votes sort out rows of similar need but never push a crisis line below
a town hall.

The site shows no vote buttons and makes no calls until the two meta tags in
`community/index.html` (`votes-api` and `votes-sitekey`) are filled in.

## What it stores

- `votes`: the row's key (state|council|name|town), +1 or −1, the time, and a
  one-way hash of a random id kept in the visitor's browser. No names, emails,
  IP addresses or accounts.
- `limits`: a count per network per day, keyed by a hash of the IP address with
  a salt that changes daily. Deleted after two days by the daily clean-up.
- `paused`: rows whose votes you have paused.

Old votes fade: a vote counts half after a year and a quarter after two, so
the order keeps up with what people find useful now.

## Spam checks

- Cloudflare Turnstile on the first vote of a visit. Most people see nothing;
  a few get a box to tick. The check covers two hours of voting.
- One vote per browser per row. Voting again changes it; tapping the same
  button again takes it back.
- 40 vote changes per network per day (libraries and schools share one).
- Votes are only taken from pages on mahda.com.au.
- You can pause votes on any row (below).

## Setup (about 15 minutes, all free)

You need a Cloudflare account. DNS stays at GoDaddy; nothing here touches it.
The service lives at a `workers.dev` address.

### 1. Database

1. In the Cloudflare dashboard, open **Storage & databases → D1** and create a
   database named `community-votes`.
2. Open its **Console**, paste everything in `schema.sql`, and run it.

### 2. Spam check

1. Open **Turnstile → Add widget**.
2. Name it `Community Map votes`, add the hostnames `mahda.com.au` and
   `www.mahda.com.au`, and choose **Managed**.
3. Keep the page open: you need the **site key** (public) and the
   **secret key** (private).

### 3. Worker

1. Open **Workers & Pages → Create → Worker**, name it `community-votes`, and
   deploy the starter.
2. Choose **Edit code**, replace everything with `src/index.js`, and deploy.
3. In the Worker's **Settings → Bindings**, add a **D1 database** binding:
   variable name `DB`, database `community-votes`.
4. In **Settings → Variables and secrets**, add:
   - Text `ALLOWED_ORIGINS` = `https://mahda.com.au,https://www.mahda.com.au`
   - Secret `TURNSTILE_SECRET` = the Turnstile secret key
   - Secret `ADMIN_TOKEN` = a long random string, 32 characters or more, from
     a password generator. You only need it to pause rows.
5. In **Settings → Triggers**, add a cron trigger `17 3 * * *` (the daily
   clean-up).
6. Open `https://community-votes.<your-subdomain>.workers.dev/scores?st=VIC`.
   It should show `{"st":"VIC","votes":{},"paused":[]}`.

### 4. Switch it on

Put the Worker address and the Turnstile **site key** into
`community/index.html`:

```html
<meta name="votes-api" content="https://community-votes.<your-subdomain>.workers.dev">
<meta name="votes-sitekey" content="<site key>">
```

Both are public, so they are safe in the repo. The secret key and the admin
token never go in the repo or in a chat.

### Command-line alternative

From this folder, with Node installed:

```sh
npx wrangler login
npx wrangler d1 create community-votes        # paste the id into wrangler.toml
npx wrangler d1 execute community-votes --remote --file schema.sql
npx wrangler secret put TURNSTILE_SECRET
npx wrangler secret put ADMIN_TOKEN
npx wrangler deploy
```

## Looking after it

See the most-voted rows in a state:

```sh
curl -H "Authorization: Bearer $ADMIN_TOKEN" \
  "https://community-votes.<your-subdomain>.workers.dev/admin/top?st=VIC"
```

Pause votes on a row (its votes stop counting and its buttons disappear), and
undo it:

```sh
curl -X POST -H "Authorization: Bearer $ADMIN_TOKEN" -H "content-type: application/json" \
  -d '{"key":"VIC|moyne|koroit library|koroit","note":"pile-on"}' \
  "https://community-votes.<your-subdomain>.workers.dev/admin/pause"
curl -X POST -H "Authorization: Bearer $ADMIN_TOKEN" -H "content-type: application/json" \
  -d '{"key":"VIC|moyne|koroit library|koroit"}' \
  "https://community-votes.<your-subdomain>.workers.dev/admin/unpause"
```

To switch voting off on the site, empty the two meta tags again.

## Free plan limits

Workers: 100,000 requests a day. D1: 5 million row reads and 100,000 row
writes a day, 5 GB stored. Each vote is two row writes, so 100,000 writes is
about 50,000 votes a day. Reading a state's totals reads every vote row in
that state, and the Worker keeps the result for two minutes, so reads stay
low until a state has many thousands of votes. If it ever gets close, the fix
is a running-totals table; open an Issue and an agent can add it.

## Tests

`node --test _dev/test-votes.mjs` (Node 22) runs the service against an
in-memory SQLite database and a stubbed spam check. It runs on every pull
request.
