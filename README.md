# SpoKreate website

The site for SpoKreate, a twice-monthly meetup where Spokane's digital creatives build together.

- `public/index.html` is the whole site: one page with no build step. `public/spokreate-qr.png` is the QR code logo it shows.
- `public/art/` holds the pictures the scroll animation moves through: the night view, the painted table, and the paper
  hands (`paper-hands.jpg` whole for the still page, `piece-*.webp` cut out of it for the animation). The scroll marks
  are at the top of the page's last script. Devices that ask for less motion get a still page and a Play animation button.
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
- One connection can submit ten times a minute; after that the form asks them to wait.
- The Register section also links to `dan@zenfrogstudio.com` as a fallback.

To read sign-ups: Cloudflare dashboard > Storage & Databases > D1 > `spokreate-registrations`, or
`npx wrangler d1 execute spokreate-registrations --remote --command "SELECT * FROM registrations ORDER BY created_at DESC"`.

## Sign-up emails

Each new sign-up sends two emails through Cloudflare Email Service: a confirmation to the person who registered and an
alert to `ORGANIZER_EMAIL` (set in `wrangler.jsonc`). Registering again with the same address updates the row; it sends new emails only when it is for a later meetup.

- The confirmation includes the meetup's location, read from the `meetup_locations` table by date. To set or change one, edit
  that table in the Cloudflare dashboard (D1 > `spokreate-registrations`), or run
  `INSERT OR REPLACE INTO meetup_locations VALUES ('2027-01-19', 'Venue name, street address')`. Until a date has a
  location, its confirmations say it will follow. Adding it later emails nobody, so send it yourself to
  anyone still without it: `SELECT name, email, phone FROM registrations WHERE location_sent_for IS NOT '2027-01-19'`. Never put a location in this repository: it is public.
- The wording is in `src/emails.js`. The meetup date comes from `src/schedule.js`, which follows the same rule as the page.
- A failed email is retried for about three days, waiting longer each time. If a confirmation is still failing from
  the third try on, the organizer gets one email about it. To see any emails not yet sent:
  `SELECT * FROM registrations WHERE confirmation_status = 'pending' OR alert_status = 'pending'`.
- At most 40 sign-ups are emailed per hour, to limit the harm a script abusing the form can do. The rest wait their turn,
  and so do their alerts. If abuse ever happens, add Cloudflare Turnstile to the form.
- `sent` means Cloudflare accepted the email. A valid-looking address that doesn't exist bounces later, which shows only in
  the Email Service logs in the Cloudflare dashboard.
- Before the first deploy with emails: onboard `spokreate.com` under Email Service > Email Sending, be on the Workers Paid
  plan, and run `npx wrangler d1 execute spokreate-registrations --remote --file migrations/0001_signup_emails.sql`.
- Test with `node --test`.
