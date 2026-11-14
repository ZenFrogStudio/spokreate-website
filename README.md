# SpoKreate website

The site for SpoKreate, a bi-weekly meetup where Spokane's digital creatives build together.

- `index.html` is the whole site: one self-contained page with no build step.
- Host the repository root as a static site (for example on Cloudflare Pages, with no build command and `/` as the output directory).

## Registration form

The form validates the name and email but does not send sign-ups anywhere yet.
Set `REGISTRATION_ENDPOINT` near the bottom of `index.html` to a URL that accepts a JSON `POST`
with `name`, `email`, `phone` and `goal`. While it is empty, the form tells visitors that registration isn't connected.
