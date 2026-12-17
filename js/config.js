/* =========================================================
   UNDILUTED — SITE CONFIG
   This is the ONE file you edit to change prices, plans,
   Square payment links, contact info and live demo listings.
   Everything on the site (pricing cards, order page,
   portfolio) is built from what's in here.
   ========================================================= */

window.SITE = {
  /* ---- Business info ---------------------------------- */
  name: "Undiluted",
  email: "admin@undiluted.ca",
  phone: "",                         // e.g. "(709) 555-0123" (leave "" to hide)
  serviceArea: "Serving small businesses across Canada",
  currency: "CAD",

  /* ---- Form inbox -------------------------------------
     Order details and contact messages are sent here.
     Recommended (Google Workspace): follow setup/google-sheets-form.gs
       and paste the Web app URL, e.g.
       "https://script.google.com/macros/s/AKfy.../exec"
       Each order is emailed to you AND saved in a Google Sheet.
     Also works: a Formspree endpoint, "https://formspree.io/f/abcdwxyz".
     If left empty, forms fall back to opening the visitor's
     email app addressed to `email` above.                    */
  formEndpoint: "https://script.google.com/macros/s/AKfycbzkQ4avRRHX33BzV9a6K1v_9se722WoWMMrAxzbiPtt37LjYwXatzRkMHGjX-kZw2HX/exec",

  /* ---- Where Square sends people after paying ----------
     Set this as the "redirect URL" on each Square payment link. */
  thanksUrl: "https://undiluted.ca/thanks.html",

  /* ---- Plans -------------------------------------------
     price:   what the customer pays when they order.
     renews:  the yearly price after the first period (optional).
     renewLabel: optional wording for that line on the card.
     squareLink: the Square checkout link for `price`
       (Square Dashboard → Online → Checkout links → Create link).
       Square links have a fixed price: if you change `price`,
       make a new link. If squareLink is "", the order page still
       collects the details and tells the customer you'll send a
       Square invoice.
     featured: true highlights the card.                       */
  plans: [
    {
      id: "business-basic",
      group: "business",
      name: "Website + Basic",
      tagline: "Everything a small business needs to get online and stay there.",
      price: 780,
      billing: "one-time",
      note: "Includes your first year of Basic",
      renews: 280,
      featured: true,
      squareLink: "",
      features: [
        "Custom 1-page design",
        "Looks great on phones, tablets & desktop",
        "Domain name found, registered & connected",
        "Fast, secure hosting with SSL (the padlock)",
        "1 hour of edits every month",
        "Search-friendly setup (titles, maps, sitemap)",
        "Backups & uptime monitoring",
        "Launched in about 2 weeks",
      ],
    },
    {
      id: "business-plus",
      group: "business",
      name: "Website + Plus",
      tagline: "For businesses that change often: menus, specials, seasons.",
      price: 1020,
      billing: "one-time",
      note: "Includes your first year of Plus",
      renews: 560,
      featured: false,
      squareLink: "",
      features: [
        "Everything in Website + Basic, plus:",
        "Custom design with 2 pages (e.g. home + menu or services)",
        "2 hours of edits every month (double the time)",
        "Priority changes: done by the next business day",
        "QR code + printable sign included ($100 value)",
        "A yearly refresh: new photos, colours or layout tweaks",
      ],
    },
    {
      id: "event-basic",
      group: "event",
      name: "Event Page",
      tagline: "Birthdays, showers, memorials & more: one beautiful page.",
      price: 120,
      billing: "one-time",
      note: "Online for 6 months",
      renews: 60,
      featured: false,
      squareLink: "",
      features: [
        "Custom single-page design",
        "Live countdown to the big day",
        "Photo section (up to 10 pictures)",
        "Date, time, map & directions",
        "RSVP form & guest list",
        "Your colours & message",
      ],
    },
    {
      id: "event-premium",
      group: "event",
      name: "Event Plus",
      tagline: "For weddings & big days that need more than one page.",
      price: 220,
      billing: "one-time",
      note: "Online for 12 months",
      renews: 100,
      renewLabel: "Keep the page & domain after that",
      featured: true,
      squareLink: "",
      features: [
        "Everything in Event Page",
        "Full photo gallery (up to 50 pictures)",
        "Domain name included for 1 year (e.g. sarahandtom.ca)",
        "RSVP tracking: see who's coming, meal choices & plus-ones",
        "Story, schedule & FAQ sections",
        "Custom colours & fonts",
      ],
    },
  ],

  /* ---- Renewals (not shown as plans: send these links) ---
     When a plan's first period ends, email the customer the
     matching link. Make the business ones yearly SUBSCRIPTION
     links in Square so they renew automatically.            */
  renewals: [
    { name: "Basic renewal (per year)",      price: 280, squareLink: "" },
    { name: "Plus renewal (per year)",       price: 560, squareLink: "" },
    { name: "Keep an event page online (per year)",   price: 60,  squareLink: "" },
    { name: "Keep an event page + domain (per year)", price: 100, squareLink: "" },
  ],

  /* ---- Add-ons (shown under pricing, quoted manually) ----
     for: which plans can pick it on the order page:
     a list of groups ("business", "event") and/or plan ids,
     e.g. for: ["business"]. Leave out = all plans. */
  addons: [
    { name: "Simple logo", price: "$150", for: ["business"] },
    { name: "QR code: on your site + printable sign", price: "$100", for: ["business-basic", "event"] },
    { name: "Custom domain for an Event Page", price: "$30/yr", for: ["event-basic"] },
  ],

  /* ---- Live demos (portfolio page) ---------------------
     Example sites only: every client site is custom.
     file: path inside /templates.  group: "business" or "event". */
  templates: [
    { file: "cafe.html",        name: "Café & Restaurant", group: "business",
      desc: "Menu, hours, location and a big 'Order / Call' button. Perfect for cafés, bakeries and takeout." },
    { file: "contractor.html",  name: "Trades & Contractors", group: "business",
      desc: "Services, service area, past jobs and a free-quote form. Built for plumbers, electricians and renovators." },
    { file: "salon.html",       name: "Salon & Barber", group: "business",
      desc: "Elegant price list, team, gallery and 'Book now'. Great for salons, barbers, nails and spas." },
    { file: "landscaping.html", name: "Lawn & Landscaping", group: "business",
      desc: "Seasonal services, packages and before/after work. Fits lawn care, snow removal and cleaning crews." },
    { file: "mechanic.html",    name: "Auto Repair", group: "business",
      desc: "Services with starting prices, hours, 'Book a service' and a big call button. For garages, tire shops and detailers." },
    { file: "cleaning.html",    name: "Cleaning Service", group: "business",
      desc: "Friendly, trust-building page with packages, checklist and an instant quote form. Fits cleaners, movers and handypeople." },
    { file: "fitness.html",     name: "Fitness & Coaching", group: "business",
      desc: "Bold, high-energy design with class schedule, memberships and a free-trial signup. For gyms, trainers and yoga studios." },
    { file: "wedding.html",     name: "Wedding", group: "event",
      desc: "Countdown, story, schedule, venue map and RSVP tracking, wrapped in a soft, classic design." },
    { file: "memorial.html",    name: "Celebration of Life", group: "event",
      desc: "A gentle, dignified page to honour a loved one: their story, service details, photo memories and a guestbook for condolences." },
    { file: "birthday.html",    name: "Birthday & Party", group: "event",
      desc: "Bright, fun single page with countdown, details, map and what to bring." },
    { file: "baby-shower.html", name: "Baby Shower", group: "event",
      desc: "Soft, sweet page with countdown, registry links, a 'guess the date' game and RSVPs with notes for baby." },
    { file: "graduation.html",  name: "Graduation Party", group: "event",
      desc: "Bold class-colours design with countdown, party schedule and quick RSVP. For grads, retirements and milestones." },
    { file: "reunion.html",     name: "Family Reunion", group: "event",
      desc: "Multi-day schedule, places to stay, what to bring and a household RSVP with T-shirt sizes and allergies." },
    { file: "fundraiser.html",  name: "Community Fundraiser", group: "event",
      desc: "Fundraising goal bar, tickets, sponsors and reservations. Great for galas, charity runs and school events." },
  ],
};
