# website-signups

Takes the "Start your site" form on [greenesites.com/start/](https://greenesites.com/start/), checks it, and emails the answers to Mahda. Nothing is stored, charged or registered here.

- `POST /api/signup` only, from `https://greenesites.com` only. Anything else gets 403, 404, 405, 413 or 415.
- Every sign-up must pass the "Greene Sites sign-up" Turnstile check for greenesites.com.
- Mail goes from `signups@greenesites.com` through Cloudflare Email Routing to the address in the `NOTIFY_TO` secret, which must be a verified destination address.
- Until `TURNSTILE_SECRET` and `NOTIFY_TO` are set, every sign-up lands on the error page and nothing is sent.

Deployed by `.github/workflows/deploy-signup.yml` when this folder changes on main. Its address is `https://website-signups.mahda.workers.dev/api/signup`.

## Setting the secrets (Mahda, once)

Workers & Pages → website-signups → Settings → Variables and Secrets → add two **secrets**:

1. `TURNSTILE_SECRET`: the secret key shown on the "Greene Sites sign-up" widget's page under Turnstile.
2. `NOTIFY_TO`: your verified destination address.

Secrets stay when the workflow deploys again. Never put them in this repo or in a chat.

## Where the code comes from

Copied on 28 Dec 2026 from `zyphersworld/warrnambool-sites` (`signup/worker.js`, `worker/shared.js`, `src/lib/abn.mjs`, `presets.mjs`, `tiers.mjs`), with only the import paths changed. If the tiers or looks change there, copy the new `tiers.mjs` or `presets.mjs` here too, so the form and `npm run new-client` agree.
