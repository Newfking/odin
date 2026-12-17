# Undiluted: undiluted.ca

Static website for **Undiluted**, a small studio that builds and manages websites for
small businesses (and pages for events). Hosted free on GitHub Pages (see `CNAME`).

## Files

| Path | What it is |
|---|---|
| `index.html` | Home page: services, pricing, how it works, FAQ, contact |
| `portfolio.html` | Live demos (example sites, every client site is custom) |
| `order.html` | Order form → Square checkout |
| `thanks.html` | Where Square sends customers after they pay |
| `terms-and-services.html` | Terms of service & privacy |
| `js/config.js` | **The one file you edit**: prices, plans, renewals, Square links, email, demos |
| `js/main.js` | Site behaviour (you shouldn't need to touch this) |
| `style.css` | Main site styles |
| `templates/*.html` | Live demo sites. Each is one self-contained file. |
| `images/demos/*.webp` | Preview screenshots of the demos, shown on the demo cards |

## Setup checklist

### 1. Contact email
In `js/config.js` set `email` (and `phone` if you want it shown).

### 2. Receive form submissions (orders, contact, RSVPs)
Static sites can't send email on their own. **Recommended: Google Sheets + Gmail (Workspace).**
Every submission is emailed to admin@undiluted.ca and saved as a row in a Google Sheet.

1. Signed in as admin@undiluted.ca, create a Google Sheet (e.g. "Undiluted Orders").
2. **Extensions → Apps Script**, replace the code with `setup/google-sheets-form.gs`, Save.
3. **Deploy → New deployment → Web app**, *Execute as:* Me, *Who has access:* **Anyone** → Deploy → allow permissions.
4. Copy the Web app URL (`https://script.google.com/macros/s/.../exec`) into `formEndpoint` in `js/config.js`
   and into `WEB_APP_URL` at the top of the script.
5. Reload the Sheet, then **Undiluted menu → Set up Clients tab + daily check** (once).

Orders, Messages, RSVPs and Guestbook entries each get their own tab.

**Clients tab (renewals + event guest lists).** Add one row per client. The script checks it
every morning around 8am and only emails you on days something needs attention.

| Column | Fill in |
|---|---|
| `client`, `email`, `site` | Their name, email and website |
| `plan` | `business-basic`, `business-plus`, `event-basic` or `event-premium` |
| `renews_on` | Websites: renewal date (one year after launch) |
| `autopay` | Websites: `yes` once they're on the yearly Square subscription |
| `ends_on` | Event pages: date the page goes offline (6 or 12 months) |
| `event_id` | Event pages: a short id like `smith-wedding` |
| `status` | blank/`active`; `done` or `cancelled` to stop all emails |
| `host_link`, `host_key`, `rsvp_count`, `sent` | Filled in by the script. Leave them alone. |

- **Websites:** the client gets a reminder 30 and 7 days before `renews_on`.
  - The first reminder includes the yearly Square **subscription** link (from `RENEWALS` in the
    script). Square charges the day they sign up, then every year on that date. When the
    subscription shows in Square, select their row → **Undiluted → Mark selected client
    subscribed**. That sets `autopay` to `yes` and `renews_on` to one year from today.
  - Autopay clients' reminders say Square charges their card, nothing to do. After each yearly
    charge, check it in Square and use **Mark selected client renewed** (+1 year).
  - Each client gets that link **once, ever** (no double subscriptions). If autopay still isn't
    set at the next reminder, you're asked to check Square instead.
  - Paid by invoice instead? Use **Mark selected client renewed** once paid.
  - The date only ever moves when you use the menu. Unpaid renewals are flagged weekly.
- **Event pages:** set `ENDPOINT` (same URL as `formEndpoint`) and `EVENT_ID` in their page.
  Their RSVPs then go to a tab like `RSVPs: smith-wedding`. The host is emailed a private
  guest-list link (live totals, printable), a count on days new RSVPs arrive, and a heads-up
  14 days before `ends_on`. You're told when it's time to take the page down.
- Emails to clients and hosts never include anything typed by website visitors.
- Test the script without Google: `python3 setup/test-form-script.py` (all checks should pass).

Alternative: a [Formspree](https://formspree.io) endpoint also works in `formEndpoint`.
Until one is set, forms fall back to opening the visitor's email app.

### 3. Square payments
The site uses **Square Payment Links**. Square hosts the checkout page, so no server
or API keys are needed and card details never touch your site.

**Plans (paid when the customer orders).** Make one-time links in Square for each plan in
`js/config.js` and paste each into that plan's `squareLink`:

| Plan id | Price | What it includes |
|---|---|---|
| `business-basic` | $780 | Website + first year of Basic |
| `business-plus` | $1,020 | Website + first year of Plus |
| `event-basic` | $120 | Event Page, online 6 months |
| `event-premium` | $220 | Event Plus, online 12 months, domain for 1 year |

**Renewals (sent later).** Make these links too and paste them into `renewals` in
`js/config.js` **and** `RENEWALS` in the script. They're not shown on the site: the daily
check emails the right one to each client before their renewal date.

| Renewal | Price | Square link type |
|---|---|---|
| Basic | $280/year | Subscription, billed yearly |
| Plus | $560/year | Subscription, billed yearly |

For every link:
1. Square Dashboard → **Online Checkout** (or *Payment links*) → **Create link**.
2. Turn on **Ask for buyer's name, email & phone**.
3. Set **Redirect after checkout** to `https://undiluted.ca/thanks.html?paid=1`.
4. Copy the link (e.g. `https://square.link/u/AbC123`) into `js/config.js`.

Square links have a fixed price, so **whenever you change a price, make a new link**.

If a plan's `squareLink` is empty, the order page still collects the details and tells
the customer you'll email a Square **invoice**. That's handy for custom quotes or deposits.

**Tip:** Want a 50% deposit instead of full payment? Make the Square link for $390 and
change the plan's `note` to say "50% deposit today, balance at launch". Send the balance as a
Square invoice when you launch.

### 4. Change prices or plans
Edit `plans` in `js/config.js`. The home page cards, order page and totals all update
automatically. Make a new Square link for any price you change.

## Making a site for a client

1. Start from the closest demo, e.g. `templates/cafe.html` → a new repo/folder for the client.
2. Delete the `<div class="und-demo">…</div>` banner at the bottom.
3. Swap the name, colours (`:root` variables at the top of the `<style>`), text, hours, phone and address.
4. Swap the demo photos (in `images/templates/`, from Pexels, see `CREDITS.md`) for the client's own photos.
5. For quote / RSVP forms, set the form's `ENDPOINT` (or `onsubmit`) to the client's own Formspree form.
6. Host on GitHub Pages / Netlify / Cloudflare Pages (all free) and point the client's domain at it.
7. Register the client's domain (in their name) and point it at the host.
8. Submit the site in **Google Search Console** so it gets indexed quickly.

**Event page extras** (in the event demos, from `templates/event-extras.js`):
- **Story timeline:** an `<ol class="tl">` of `<li class="tl-item">` entries that fade in on scroll
  (see the wedding and memorial demos).
- **Map:** `<div class="ev-map" data-pins='[{"lat":..,"lng":..,"title":"..","text":".."}]'>`.
  Free OpenStreetMap, no key needed; every pin gets a Directions link. Get coordinates by
  right-clicking a spot in Google Maps.
- **Confetti:** call `celebrate()` (already wired to "yes" RSVPs). The birthday demo has a quiz.
- **Save to phone + offline:** copy `event-extras.js`, `sw.js`, the event's `.webmanifest` and
  `app-icons/`. Change the manifest's name, colours and icons for the client. Works on https.
  If the event is the site's home page (`index.html` on its own domain), set the manifest's
  `"start_url": "./"` and `"scope": "./"`.

**Free QR code maker:** `qr-code-generator.html` (runs in the browser; library in `js/vendor/`).

**QR codes for clients (every plan includes one).** Give each client an editable short link so
printed codes never break, even if their web address changes:

```bash
python3 setup/qr-link.py joescafe https://joescafe.ca   # create (or repoint later)
python3 setup/qr-link.py --list                          # see all links
```

Commit and push, then make the QR code for `https://undiluted.ca/go/joescafe` with the QR maker
and use the SVG for printing. To change where it goes, run the command again: no reprinting.
Every demo also shows a "scan to share" QR (`templates/share-qr.js`): set `data-url` on the
`<div data-share-qr>` to the client's short link.

To add a live demo to the portfolio, drop the file in `templates/` and add an entry to
`templates` in `js/config.js`.
Then run `python3 setup/make-demo-previews.py` to make its preview image (the demo cards
show a small screenshot from `images/demos/` instead of loading the whole demo). Re-run it
whenever you change how a demo looks, then bump `PREVIEW_VERSION` in `js/main.js` so
visitors' browsers fetch the new pictures instead of old stored ones.

## Running locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
```
