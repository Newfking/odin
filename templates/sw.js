/* Offline support for event pages ("Save to your phone"). Network first, so guests always see the
   latest details when they have signal; the saved copy is used only when they don't. */
const CACHE = "undiluted-events-v1";
const SKIP = /tile\.openstreetmap\.org|script\.google\.com/; // map tiles, form submissions

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((keys) => Promise.all(keys.filter((k) => k.indexOf("undiluted-events-") === 0 && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim())
));

// The page sends the files it loaded, so the first visit is saved too.
self.addEventListener("message", (e) => {
  const urls = (e.data && Array.isArray(e.data.cache) ? e.data.cache : []).slice(0, 80);
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(urls.map((u) => {
    let url;
    try { url = new URL(u, self.location.href); } catch (_) { return null; }
    if (!/^https?:$/.test(url.protocol) || SKIP.test(url.href)) return null;
    const same = url.origin === self.location.origin;
    return fetch(url.href, same ? {} : { mode: "no-cors" })
      .then((res) => (res.ok || res.type === "opaque" ? c.put(url.href, res) : null))
      .catch(() => null);
  }))));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || SKIP.test(req.url) || !/^https?:/.test(req.url)) return;
  e.respondWith(
    fetch(req).then((res) => {
      if (res && (res.ok || res.type === "opaque")) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
      }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: req.mode === "navigate" })
      .then((hit) => hit || Response.error()))
  );
});
