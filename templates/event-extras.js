/* Event page extras (shared by the event demos). No build step, no tracking.
 *  - Story timeline: <ol class="tl"><li class="tl-item">… fades in as you scroll.
 *  - Map: <div class="ev-map" data-pins='[{"lat":..,"lng":..,"title":"..","text":".."}]'>
 *    (Leaflet + OpenStreetMap, loaded only when the map scrolls near; directions link per pin).
 *  - window.celebrate(): confetti (skipped for people who prefer reduced motion).
 *  - Save to phone: <script src="event-extras.js" data-manifest="wedding.webmanifest">
 *    adds the app manifest + offline support (sw.js), and fills <div data-save-app></div>.
 */
(function () {
  "use strict";
  const me = document.currentScript;
  const calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- shared styles (each page sets --ev-accent / --ev-ink) ---------- */
  const css = document.createElement("style");
  css.textContent = `
  .tl{list-style:none;margin:28px auto 0;padding:0;max-width:640px;position:relative;text-align:left}
  .tl::before{content:"";position:absolute;left:14px;top:6px;bottom:6px;width:2px;background:var(--ev-accent,#999);opacity:.35}
  .tl-item{position:relative;padding:0 0 26px 48px}
  .tl-item::before{content:"";position:absolute;left:7px;top:6px;width:14px;height:14px;border-radius:50%;background:var(--ev-accent,#999);box-shadow:0 0 0 5px var(--ev-ring,rgba(0,0,0,.06))}
  .tl-when{display:block;font-size:.78rem;letter-spacing:.18em;text-transform:uppercase;color:var(--ev-accent,#777);font-weight:600}
  .tl-item h3{margin:.15em 0 .2em}
  .tl-item p{margin:0}
  .tl-anim .tl-item{opacity:0;transform:translateY(22px);transition:opacity .7s ease,transform .7s ease}
  .tl-anim .tl-item.in{opacity:1;transform:none}
  .ev-map{height:340px;border-radius:16px;overflow:hidden;margin:28px auto 0;max-width:960px;background:var(--ev-ring,#eee);position:relative;z-index:0}
  .ev-map .ev-pin{width:18px;height:18px;border-radius:50%;background:var(--ev-accent,#c33);border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35)}
  .ev-map .leaflet-popup-content{font:14px/1.45 system-ui,sans-serif;text-align:left;margin:12px 14px}
  .ev-map .leaflet-popup-content b{display:block;font-size:15px;margin-bottom:2px}
  .ev-map-fallback{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;align-items:center;height:100%;padding:20px}
  .ev-map-fallback a{padding:8px 14px;border-radius:999px;background:#fff;color:inherit;text-decoration:none;box-shadow:0 2px 8px rgba(0,0,0,.12)}
  .ev-save{text-align:center;padding:26px 20px 90px;font:15px/1.5 system-ui,sans-serif}
  .ev-save button{font:600 15px system-ui,sans-serif;padding:12px 20px;border-radius:999px;border:0;cursor:pointer;background:var(--ev-accent,#333);color:#fff}
  .ev-save p{margin:10px auto 0;max-width:420px;opacity:.8;font-size:14px}
  .ev-confetti{position:fixed;inset:0;pointer-events:none;z-index:10000}
  `;
  document.head.appendChild(css);

  /* ---------- story timeline ---------- */
  const items = document.querySelectorAll(".tl-item");
  if (items.length && !calm && "IntersectionObserver" in window) {
    document.querySelectorAll(".tl").forEach((t) => t.classList.add("tl-anim"));
    const io = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
    }), { rootMargin: "0px 0px -12% 0px" });
    items.forEach((i) => io.observe(i));
  }

  /* ---------- maps ---------- */
  let saveForOffline = () => {}; // set up below once offline support is ready
  const LEAFLET = "https://unpkg.com/leaflet@1.9.4/dist/";
  let leaflet = null;
  function loadLeaflet() {
    if (leaflet) return leaflet;
    leaflet = new Promise((resolve, reject) => {
      const l = document.createElement("link");
      l.rel = "stylesheet"; l.href = LEAFLET + "leaflet.css"; l.crossOrigin = "";
      l.integrity = "sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=";
      document.head.appendChild(l);
      const s = document.createElement("script");
      s.src = LEAFLET + "leaflet.js"; s.crossOrigin = "";
      s.integrity = "sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=";
      s.onload = () => { if (!window.L) return reject(); resolve(window.L); setTimeout(() => saveForOffline(), 500); };
      s.onerror = reject;
      document.head.appendChild(s);
    });
    return leaflet;
  }
  const directions = (p) => "https://www.google.com/maps/dir/?api=1&destination=" + p.lat + "," + p.lng;

  function fallback(el, pins) {
    // No map (offline, blocked): still give every place a directions link.
    el.innerHTML = "";
    const box = document.createElement("div");
    box.className = "ev-map-fallback";
    pins.forEach((p) => {
      const a = document.createElement("a");
      a.href = directions(p); a.target = "_blank"; a.rel = "noopener";
      a.textContent = "📍 " + (p.title || "Directions");
      box.appendChild(a);
    });
    el.appendChild(box);
  }

  function buildMap(el) {
    let pins = [];
    try { pins = JSON.parse(el.dataset.pins || "[]").filter((p) => [p.lat, p.lng].every((v) => v !== "" && v != null && typeof v !== "boolean" && Number.isFinite(+v))); } catch (_) {}
    if (!pins.length) return;
    loadLeaflet().then((L) => {
      const map = L.map(el, { scrollWheelZoom: false, tap: false });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map);
      const icon = L.divIcon({ className: "", html: '<div class="ev-pin"></div>', iconSize: [18, 18], iconAnchor: [9, 9], popupAnchor: [0, -10] });
      const marks = pins.map((p) => {
        const box = document.createElement("div");
        const b = document.createElement("b"); b.textContent = p.title; box.appendChild(b);
        if (p.text) box.appendChild(document.createTextNode(p.text));
        const a = document.createElement("a");
        a.href = directions(p); a.target = "_blank"; a.rel = "noopener"; a.textContent = "Directions →";
        a.style.cssText = "display:block;margin-top:6px;font-weight:600";
        box.appendChild(a);
        return L.marker([p.lat, p.lng], { icon, title: p.title, alt: p.title }).addTo(map).bindPopup(box);
      });
      map.fitBounds(L.featureGroup(marks).getBounds().pad(0.25), { maxZoom: 15 });
    }).catch(() => fallback(el, pins));
  }

  const maps = document.querySelectorAll(".ev-map[data-pins]");
  if (maps.length) {
    if ("IntersectionObserver" in window) {
      const mo = new IntersectionObserver((entries) => entries.forEach((e) => {
        if (e.isIntersecting) { mo.unobserve(e.target); buildMap(e.target); }
      }), { rootMargin: "400px 0px" });
      maps.forEach((m) => mo.observe(m));
    } else maps.forEach(buildMap);
  }

  /* ---------- confetti ---------- */
  window.celebrate = function () {
    if (calm) return;
    const c = document.createElement("canvas");
    c.className = "ev-confetti";
    document.body.appendChild(c);
    const ctx = c.getContext("2d"), dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = (c.width = innerWidth * dpr), H = (c.height = innerHeight * dpr);
    const cs = getComputedStyle(document.documentElement);
    const accent = (cs.getPropertyValue("--ev-accent") || "").trim();
    const colors = [accent || "#ff4f9a", "#ffd23f", "#18c3a9", "#6c3cff", "#ff7a1a", "#4fc3ff"];
    const bits = Array.from({ length: 160 }, () => ({
      x: W / 2 + (Math.random() - 0.5) * W * 0.3, y: H * 0.35,
      vx: (Math.random() - 0.5) * 18 * dpr, vy: (-Math.random() * 16 - 6) * dpr,
      w: (6 + Math.random() * 6) * dpr, h: (8 + Math.random() * 8) * dpr,
      r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.3, color: colors[(Math.random() * colors.length) | 0],
    }));
    const start = performance.now();
    (function frame(t) {
      ctx.clearRect(0, 0, W, H);
      const age = (t - start) / 3200;
      bits.forEach((b) => {
        b.vy += 0.45 * dpr; b.vx *= 0.99; b.x += b.vx; b.y += b.vy; b.r += b.vr;
        ctx.save(); ctx.globalAlpha = Math.max(0, 1 - age); ctx.translate(b.x, b.y); ctx.rotate(b.r);
        ctx.fillStyle = b.color; ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h * Math.abs(Math.cos(b.r * 2))); ctx.restore();
      });
      if (age < 1) requestAnimationFrame(frame); else c.remove();
    })(start);
  };

  /* ---------- save to phone (installable + offline) ---------- */
  const manifest = me && me.dataset.manifest;
  const web = location.protocol === "https:" || location.hostname === "localhost";
  const framed = window.self !== window.top; // demo preview inside another page: no app, no button
  if (manifest) {
    const m = document.createElement("link"); m.rel = "manifest"; m.href = manifest; document.head.appendChild(m);
    if (me.dataset.icon) {
      const t = document.createElement("link"); t.rel = "apple-touch-icon"; t.href = me.dataset.icon; document.head.appendChild(t);
    }
  }
  if (manifest && web && !framed && "serviceWorker" in navigator) {
    const here = location.href.split("#")[0];
    // Fallback when the manifest can't be read: "wedding" for wedding.html (several events can share
    // a folder), or the whole folder when the page is the site's home page (index.html or "/").
    const file = location.pathname.split("/").pop().replace(/\.html$/, "");
    const page = file && file !== "index" ? file : "";
    // The setup this page settled on last time is reused if the manifest can't be read (e.g. offline).
    const memo = "und-sw:" + location.pathname;
    let fallback = { scope: new URL(page || "./", location.href).href, start: new URL(page ? page + ".html" : "./", location.href).href };
    try { const m = JSON.parse(localStorage.getItem(memo) || "null"); if (m && m.scope && m.start) fallback = m; } catch (_) {}
    // Normally the scope and the page the installed app opens come from the manifest. If they don't
    // cover this page (e.g. the page was renamed but the manifest wasn't), use the whole folder.
    fetch(manifest).then((r) => r.json()).then((j) => {
      const base = new URL(manifest, location.href);
      const start = new URL(j.start_url || "./", base).href.split("#")[0];
      const scope = new URL(j.scope || "./", base).href;
      const inside = (u) => u.split("?")[0].indexOf(scope) === 0;
      // Manifest doesn't match this page (renamed page, or a home page): cover the folder so both
      // pages are saved. Fix the manifest's start_url/scope so the installed app opens this page.
      const folder = new URL("./", location.href).href; // a worker can't cover more than sw.js's folder
      const ok = inside(here) && inside(start) && scope.indexOf(folder) === 0;
      if (!ok) console.warn("Save to phone: " + manifest + " start_url/scope don't match this page. See README.");
      return ok ? { scope, start } : { scope: folder, start };
    }).catch(() => fallback).then(({ scope, start }) => {
      return navigator.serviceWorker.register("sw.js", { scope }).then(() => {
        try { localStorage.setItem(memo, JSON.stringify({ scope, start })); } catch (_) {} // only a setup that worked
        return navigator.serviceWorker.ready;
      }).then((reg) => {
        // Save this page, the page the installed app opens, and everything it has loaded so far.
        // Runs again a few seconds later (fonts arrive late) and when the map library loads.
        saveForOffline = () => {
          const urls = [here, start].concat(performance.getEntriesByType("resource")
            .map((r) => r.name).filter((u) => /^https?:/.test(u) && !/tile\.openstreetmap\.org|script\.google\.com/.test(u)));
          if (reg.active) reg.active.postMessage({ cache: urls });
        };
        saveForOffline();
        setTimeout(saveForOffline, 4000);
      });
    }).catch(() => {});
  }

  const slot = document.querySelector("[data-save-app]");
  const standalone = (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone;
  if (slot && manifest && !standalone && !framed) {
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    slot.className = "ev-save";
    slot.hidden = true;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = "📲 Save this page to your phone";
    const note = document.createElement("p");
    note.textContent = "Opens like an app, even with no signal at the venue.";
    slot.append(btn, note);
    let prompt = null;
    window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); prompt = e; slot.hidden = false; });
    window.addEventListener("appinstalled", () => { note.textContent = "Saved! Look for it on your home screen."; btn.hidden = true; });
    if (ios) slot.hidden = false;
    btn.addEventListener("click", () => {
      if (prompt) { prompt.prompt(); prompt = null; return; }
      note.textContent = "On iPhone or iPad: tap the Share button (the square with an arrow), then “Add to Home Screen”.";
    });
  }
})();
