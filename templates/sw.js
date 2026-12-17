/* Offline support for an event page ("Save to your phone").
   Each event registers this worker for its own page only (scope "wedding", "birthday", …).
   Network first for the page and everything on it, but after 3.5s with no answer the saved copy
   is used (weak venue signal); saved copy straight away when offline. */
const CACHE = "undiluted-events-v2";
const SKIP = /tile\.openstreetmap\.org|script\.google\.com/; // map tiles, form submissions
const SLOW_MS = 3500;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((keys) => Promise.all(keys.filter((k) => k.indexOf("undiluted-events-") === 0 && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim())
));

// A copy that came through a redirect (e.g. wedding.html -> /wedding) is refused for page loads,
// so store a plain copy of it instead.
function plain(res) {
  return res.redirected ? new Response(res.body, { status: res.status, statusText: res.statusText, headers: res.headers }) : res;
}

// The page sends the files it loaded (and its start page), so the very first visit is saved.
// Cross-origin files (fonts, map library) are fetched in CORS mode so the saved copies are
// usable offline (an opaque copy would be rejected by font and integrity-checked requests).
self.addEventListener("message", (e) => {
  const urls = (e.data && Array.isArray(e.data.cache) ? e.data.cache : []).slice(0, 80);
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(urls.map((u) => {
    let url;
    try { url = new URL(u, self.location.href); } catch (_) { return null; }
    if (!/^https?:$/.test(url.protocol) || SKIP.test(url.href)) return null;
    const same = url.origin === self.location.origin;
    return fetch(url.href, same ? {} : { mode: "cors", credentials: "omit" })
      .then((res) => {
        if (!res.ok) return null;
        // A Google Fonts stylesheet: also save the font files it points to.
        const fonts = url.hostname === "fonts.googleapis.com"
          ? res.clone().text().then((css) => Promise.all((css.match(/https:\/\/fonts\.gstatic\.com\/[^)\s'"]+/g) || []).slice(0, 30)
            .map((f) => fetch(f, { mode: "cors", credentials: "omit" }).then((r) => (r.ok ? c.put(f, r) : null)).catch(() => null))))
          : null;
        return Promise.all([c.put(url.href, plain(res)), fonts]);
      })
      .catch(() => null);
  }))));
});

function saved(req) {
  const nav = req.mode === "navigate";
  return caches.match(req, { ignoreSearch: nav }).then((hit) => {
    if (hit || !nav) return hit;
    // "/templates/wedding" and "/templates/wedding.html" are the same page.
    const u = new URL(req.url);
    u.search = ""; u.hash = "";
    const p = u.pathname;
    u.pathname = /\/$/.test(p) ? p + "index.html" : /\/index\.html$/.test(p) ? p.replace(/index\.html$/, "")
      : /\.html$/.test(p) ? p.replace(/\.html$/, "") : p + ".html";
    return caches.match(u.href);
  });
}

function keep(req, res) {
  if (res && res.ok) {
    const copy = res.clone();
    caches.open(CACHE).then((c) => c.put(req, plain(copy))).catch(() => {});
  }
  return res;
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || SKIP.test(req.url) || !/^https?:/.test(req.url)) return;
  // Pages, photos, fonts and scripts alike: network first, saved copy after SLOW_MS or when offline.
  e.respondWith(new Promise((resolve) => {
    let done = false;
    const finish = (res) => { if (!done) { done = true; resolve(res); } };
    const net = fetch(req).then((res) => keep(req, res));
    // Weak signal: show the saved copy if the network hasn't answered in time.
    const timer = setTimeout(() => saved(req).then((hit) => hit && finish(hit)), SLOW_MS);
    net.then((res) => { clearTimeout(timer); finish(res); })
      .catch(() => { clearTimeout(timer); saved(req).then((hit) => finish(hit || Response.error())); });
  }));
});
