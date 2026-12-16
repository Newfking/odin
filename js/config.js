/* =========================================================
   UNDILUTED — SITE CONFIG
   This is the ONE file you edit to change prices, plans,
   Square payment links, contact info and template listings.
   Everything on the site (pricing cards, order page,
   portfolio) is built from what's in here.
   ========================================================= */

window.SITE = {
  /* ---- Business info ---------------------------------- */
  name: "Undiluted",
  email: "hello@undiluted.ca",      // TODO: your real inbox
  phone: "",                         // e.g. "(709) 555-0123" (leave "" to hide)
  serviceArea: "Serving small businesses across Canada",
  currency: "CAD",

  /* ---- Form inbox -------------------------------------
     Order details and contact messages are sent here.
     1. Make a free form at https://formspree.io
     2. Paste its endpoint, e.g. "https://formspree.io/f/abcdwxyz"
     If left empty, forms fall back to opening the visitor's
     email app addressed to `email` above.                    */
  formEndpoint: "",

  /* ---- Where Square sends people after paying ----------
     Set this as the "redirect URL" on each Square payment link. */
  thanksUrl: "https://undiluted.ca/thanks.html",

  /* ---- Plans -------------------------------------------
     squareLink: paste the Square payment link for each plan
       (Square Dashboard → Online → Checkout links → Create link).
       For the monthly plan, create a SUBSCRIPTION link.
     If squareLink is "", the order page still collects the
     details and tells the customer you'll send a Square invoice.
     featured: true highlights the card.                       */
  plans: [
    {
      id: "business-launch",
      group: "business",
      name: "Business Website",
      tagline: "A professional site that gets you found on Google.",
      price: 700,
      billing: "one-time",
      note: "One-time build fee",
      featured: true,
      squareLink: "",
      features: [
        "Custom design, up to 5 pages",
        "Looks great on phones, tablets & desktop",
        "Domain name found, registered & connected",
        "Search-friendly setup (titles, maps, sitemap)",
        "Click-to-call, directions & contact form",
        "Launched in about 2 weeks",
      ],
    },
    {
      id: "basic-plan",
      group: "business",
      name: "Basic Plan",
      tagline: "Keep your site online for less. Perfect for the smallest businesses.",
      price: 40,
      billing: "month",
      note: "Starts when your site goes live · cancel anytime",
      featured: false,
      squareLink: "",
      features: [
        "Domain name (yourbusiness.ca) included",
        "Fast, secure hosting with SSL (the padlock)",
        "Domain renewals handled, so it never expires",
        "Backups & uptime monitoring",
        "Changes whenever you need them at $50/hr",
      ],
    },
    {
      id: "care-plan",
      group: "business",
      name: "Care Plan",
      tagline: "We host it, run it and keep it fresh. You run your business.",
      price: 120,
      billing: "month",
      note: "Starts when your site goes live · cancel anytime",
      featured: false,
      squareLink: "",
      features: [
        "Domain name (yourbusiness.ca) included",
        "Fast, secure hosting with SSL (the padlock)",
        "Small changes: hours, prices, photos, menus",
        "Up to 1 hour of edits each month",
        "Domain renewals handled, so it never expires",
        "Backups & uptime monitoring",
      ],
    },
    {
      id: "event-basic",
      group: "event",
      name: "Event Page",
      tagline: "One beautiful page with everything guests need.",
      price: 149,
      billing: "one-time",
      note: "Online for 6 months",
      featured: false,
      squareLink: "",
      features: [
        "Single-page site from a template",
        "Live countdown to the big day",
        "Photo section (up to 10 pictures)",
        "Date, time, map & directions",
        "Simple RSVP & guest list",
        "Your colours & message",
      ],
    },
    {
      id: "event-premium",
      group: "event",
      name: "Event Plus",
      tagline: "For weddings & big days that need more than one page.",
      price: 249,
      billing: "one-time",
      note: "Online for 12 months",
      featured: true,
      squareLink: "",
      features: [
        "Everything in Event Page",
        "Full photo gallery (up to 50 pictures)",
        "Guest list with RSVPs, meal choices & plus-ones",
        "\"In loving memory\" tribute to honour loved ones",
        "Story, schedule & FAQ sections",
        "Custom colours & fonts",
        "Kept online as a keepsake for a year",
      ],
    },
  ],

  /* ---- Add-ons (shown under pricing, quoted manually) ---- */
  addons: [
    { name: "Extra page", price: "$75" },
    { name: "Simple logo", price: "$150" },
    { name: "Online booking setup", price: "$100" },
    { name: "Custom domain for an event", price: "$30/yr" },
    { name: "Extra edits beyond Care Plan", price: "$50/hr" },
    { name: "Event page extension", price: "$5/mo" },
  ],

  /* ---- Templates (portfolio page) ----------------------
     file: path inside /templates.  plan: which plan it suits. */
  templates: [
    { file: "cafe.html",        name: "Café & Restaurant", group: "business", plan: "business-launch",
      desc: "Menu, hours, location and a big 'Order / Call' button. Perfect for cafés, bakeries and takeout." },
    { file: "contractor.html",  name: "Trades & Contractors", group: "business", plan: "business-launch",
      desc: "Services, service area, past jobs and a free-quote form. Built for plumbers, electricians and renovators." },
    { file: "salon.html",       name: "Salon & Barber", group: "business", plan: "business-launch",
      desc: "Elegant price list, team, gallery and 'Book now'. Great for salons, barbers, nails and spas." },
    { file: "landscaping.html", name: "Lawn & Landscaping", group: "business", plan: "business-launch",
      desc: "Seasonal services, packages and before/after work. Fits lawn care, snow removal and cleaning crews." },
    { file: "wedding.html",     name: "Wedding", group: "event", plan: "event-premium",
      desc: "Countdown, story, schedule, venue map, RSVP guest list and an 'In loving memory' tribute, in a soft, classic design." },
    { file: "birthday.html",    name: "Birthday & Party", group: "event", plan: "event-basic",
      desc: "Bright, fun single page with countdown, details, map and what to bring." },
  ],
};
