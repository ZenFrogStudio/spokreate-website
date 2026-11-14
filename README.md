# SpoKreate website

The site for SpoKreate, a bi-weekly meetup where Spokane's digital creatives build together.

- `public/index.html` is the whole site: one self-contained page with no build step.
- `wrangler.jsonc` deploys `public/` as a static Cloudflare Worker named `spokreate-website`
  and attaches the custom domains `spokreate.com` and `www.spokreate.com`.
- Deploy with `npx wrangler deploy`, or connect this repository to the Worker in Cloudflare (Workers Builds)
  so every push to `main` deploys.

## Registration form

The form validates the name and email but does not send sign-ups anywhere yet.
Set `REGISTRATION_ENDPOINT` near the bottom of `public/index.html` to a URL that accepts a JSON `POST`
with `name`, `email`, `phone` and `goal`. While it is empty, the form tells visitors that registration isn't connected.
