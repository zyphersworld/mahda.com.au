# emergency-qld

Passes the Queensland Fire Department's current bushfire warnings feed
(CC BY 4.0, © State of Queensland) through to mahda.com.au, because the feed
itself can't be read from a browser. No key or secret is needed.

Setup in the Cloudflare dashboard: Workers & Pages → Create → Worker named
`emergency-qld` → Deploy → Edit code → paste `src/index.js` → Deploy. It then
answers at https://emergency-qld.mahda.workers.dev/qld. `ALLOWED_ORIGINS` is
optional: without it only mahda.com.au and www.mahda.com.au can read it.
