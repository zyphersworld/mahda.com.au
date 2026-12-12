# Map-build relay

When a visitor opens a town with no street map yet, the site can ask GitHub to build
that council's maps straight away. The site never holds a GitHub token. A small
Cloudflare Worker (`worker.js`) holds it and only starts the street-map workflow
for councils the site knows, at most 5 asks per visitor an hour and 30 a day,
and never for a council built in the last 7 days or already queued.

It stays off until the relay address is put in `cyber/index.html`:
`<meta name="map-relay" content="">`.

## Setting it up (about 10 minutes)

1. **GitHub token.** github.com → Settings → Developer settings → Personal access tokens →
   Fine-grained tokens → Generate new token.
   - Repository access: Only select repositories → `zyphersworld/mahda.com.au`.
   - Permissions → Repository permissions → **Actions: Read and write**. Leave everything else at No access.
   - Expiry: up to a year. Copy the token; don't paste it anywhere else.
2. **Cloudflare (free plan).** dash.cloudflare.com → Workers & Pages → Create → Worker.
   Name it `cyber-map-relay`, deploy, then Edit code and paste in `worker.js`. Deploy.
3. **Storage.** Workers & Pages → KV → Create namespace `cyber-maps`. In the Worker →
   Settings → Bindings → Add → KV namespace, variable name `MAPS`, pick `cyber-maps`.
4. **Secret.** Worker → Settings → Variables and Secrets → Add → type Secret,
   name `GH_TOKEN`, paste the token. Deploy.
5. **Switch it on.** Copy the Worker's address (like `https://cyber-map-relay.<you>.workers.dev`)
   and put it in the `map-relay` meta tag in `cyber/index.html`.

To switch it off, empty the meta tag, or delete the token on GitHub.
