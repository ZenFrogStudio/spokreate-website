# SpoKreate website

The site for SpoKreate, a twice-monthly meetup where Spokane's digital creatives build together.

- `public/index.html` is the whole site: one page with no build step. `public/spokreate-qr.png` is the QR code logo it shows.
- `public/art/` holds the pictures the scroll animation moves through: `pixel-night.jpg` (the opening), `pixel-table.jpg`
  (who it's for) and `flow-tabletop.jpg` (how it works). The `ink-*` and `print-grain` files are the surface texture on the
  header, logo, buttons and section backgrounds. The page's last script draws the drifting pixels and the threads; its
  scroll marks, and the picture positions it relies on (window corners, people, tool outlines, thread paths), are near its
  top, so update those if a picture changes. Devices that ask for less motion get a still page and a Play animation button.
- The next meetup date is worked out in the page's script from the "1st & 3rd Tuesdays, 6–8 PM" rule, so it needs no
  editing after each meetup. If the schedule or time changes, update the script and the visible text together.
- `public/link-preview.jpg` is the picture shown when the link is shared; `favicon.png` and `apple-touch-icon.png` are the icons.
- `wrangler.jsonc` deploys `public/` and `src/index.js` as a Cloudflare Worker named `spokreate-website`
  and attaches the custom domains `spokreate.com` and `www.spokreate.com`.
- Deploy with `npx wrangler deploy`, or connect this repository to the Worker in Cloudflare (Workers Builds)
  so every push to `main` deploys.

## Registration form

The form posts to `/api/register`, handled by `src/index.js`, which checks the name and email and saves the sign-up
to the Cloudflare D1 database `spokreate-registrations` (table `registrations`, defined in `schema.sql`).

- One row per email address: registering again updates the earlier row.
- A hidden field traps simple spam bots; submissions that fill it in are dropped.
- The Register section also links to `dan@zenfrogstudio.com` as a fallback.

To read sign-ups: Cloudflare dashboard > Storage & Databases > D1 > `spokreate-registrations`, or
`npx wrangler d1 execute spokreate-registrations --remote --command "SELECT * FROM registrations ORDER BY created_at DESC"`.
