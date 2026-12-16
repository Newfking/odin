# Undiluted: undiluted.ca

Static website for **Undiluted**, a small studio that builds and manages websites for
small businesses (and pages for events). Hosted free on GitHub Pages (see `CNAME`).

## Files

| Path | What it is |
|---|---|
| `index.html` | Home page: services, pricing, how it works, FAQ, contact |
| `portfolio.html` | All templates with live previews |
| `order.html` | Order form → Square checkout |
| `thanks.html` | Where Square sends customers after they pay |
| `terms-and-services.html` | Terms of service & privacy |
| `js/config.js` | **The one file you edit**: prices, plans, Square links, email, templates |
| `js/main.js` | Site behaviour (you shouldn't need to touch this) |
| `style.css` | Main site styles |
| `templates/*.html` | Demo client sites. Each is one self-contained file. |

## Setup checklist

### 1. Contact email
In `js/config.js` set `email` (and `phone` if you want it shown).

### 2. Receive form submissions (orders, contact, RSVPs)
Static sites can't send email on their own. **Recommended: Google Sheets + Gmail (Workspace).**
Every submission is emailed to admin@undiluted.ca and saved as a row in a Google Sheet.

1. Signed in as admin@undiluted.ca, create a Google Sheet (e.g. "Undiluted Orders").
2. **Extensions → Apps Script**, replace the code with `setup/google-sheets-form.gs`, Save.
3. **Deploy → New deployment → Web app**, *Execute as:* Me, *Who has access:* **Anyone** → Deploy → allow permissions.
4. Copy the Web app URL (`https://script.google.com/macros/s/.../exec`) into `formEndpoint` in `js/config.js`.

Orders, Messages, RSVPs and Guestbook entries each get their own tab. For a client's event,
make a separate Sheet + deployment and put its URL in that template's `ENDPOINT`. That Sheet
is their RSVP tracker / guest list.

Alternative: a [Formspree](https://formspree.io) endpoint also works in `formEndpoint`.
Until one is set, forms fall back to opening the visitor's email app.

### 3. Square payments
The site uses **Square Payment Links**. Square hosts the checkout page, so no server
or API keys are needed and card details never touch your site.

For each plan in `js/config.js`:
1. Square Dashboard → **Online Checkout** (or *Payment links*) → **Create link**.
2. **One-time plans** (`business-launch`, `event-basic`, `event-premium`):
   choose *Collect a payment / sell an item*, set the name and price.
   **Basic Plan** (`basic-plan`) and **Care Plan** (`care-plan`): choose *Subscription*, $60 and $120 monthly.
   A new website order pays the $700 link; the customer's chosen monthly plan is recorded in the
   order email. Send them that plan's subscription link when the site launches.
3. Under checkout options, turn on **Ask for buyer's name, email & phone**.
4. Set **Redirect after checkout** to `https://undiluted.ca/thanks.html`.
5. Copy the link (e.g. `https://square.link/u/AbC123`) and paste it into that plan's `squareLink`.

If a plan's `squareLink` is empty, the order page still collects the details and tells
the customer you'll email a Square **invoice**. That's handy for custom quotes or deposits.

**Tip:** Want a 50% deposit instead of full payment? Make the Square link for $350 and
change the plan's `note` to say "50% deposit today, balance at launch". Send the balance as a
Square invoice when you launch.

### 4. Change prices or plans
Edit `plans` in `js/config.js`. The home page cards, order page and totals all update
automatically. Remember to update the matching Square link's price too.

## Making a site for a client

1. Copy the closest template, e.g. `templates/cafe.html` → a new repo/folder for the client.
2. Delete the `<div class="und-demo">…</div>` banner at the bottom.
3. Swap the name, colours (`:root` variables at the top of the `<style>`), text, hours, phone and address.
4. Swap the demo photos (in `images/templates/`, from Pexels, see `CREDITS.md`) for the client's own photos.
5. For quote / RSVP forms, set the form's `ENDPOINT` (or `onsubmit`) to the client's own Formspree form.
6. Host on GitHub Pages / Netlify / Cloudflare Pages (all free) and point the client's domain at it.
7. Register the client's domain (in their name) and point it at the host.
8. Submit the site in **Google Search Console** so it gets indexed quickly.

To add a template to the portfolio, drop the file in `templates/` and add an entry to
`templates` in `js/config.js`.

## Running locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
```
