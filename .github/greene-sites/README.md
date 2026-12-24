# Greene Sites on its own domain

The website in `websites/` is also served at the address in `site.json`, from its own Cloudflare Worker, `site-greene-sites`. Pages move up one level: `/websites/start/` is `/start/` there. `mahda.com.au/websites/` keeps working as before.

- **To update it:** merge changes to `websites/` as usual. The workflow `deploy-greene-sites.yml` rebuilds and uploads it.
- **To move it to another domain:** connect that domain to the Worker in Cloudflare (Workers & Pages, `site-greene-sites`, Domains), then change `address` in `site.json`.
- **To undo it:** remove the domain from the Worker in Cloudflare. Nothing on mahda.com.au depends on it.
- **Group pages:** each `group.greenesites.com` can be its own Worker. This one only answers for the addresses connected to it.

Studio work saved in a browser belongs to the domain it was made on. Use Save .sing to carry it to another one.
