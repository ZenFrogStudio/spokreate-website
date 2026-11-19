# SpoKreate website

The site for SpoKreate, a bi-weekly meetup where Spokane's digital creatives build together.

- `public/index.html` is the whole site: one page with no build step. `public/spokreate-qr.png` is the QR code logo it shows.
- `wrangler.jsonc` deploys `public/` as a static Cloudflare Worker named `spokreate-website`
  and attaches the custom domains `spokreate.com` and `www.spokreate.com`.
- Deploy with `npx wrangler deploy`, or connect this repository to the Worker in Cloudflare (Workers Builds)
  so every push to `main` deploys.

## Registration form

There is no sign-up backend yet. The Register section links to `dan@zenfrogstudio.com`, and submitting the form
opens the visitor's email app with their details addressed to that address (`REGISTRATION_EMAIL` near the bottom
of `public/index.html`). To collect sign-ups directly instead, set `REGISTRATION_ENDPOINT` to a URL that accepts
a JSON `POST` with `name`, `email`, `phone` and `goal`.
