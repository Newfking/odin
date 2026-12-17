/* "Scan to share" QR code for a page: <div data-share-qr data-label="Scan to share the invite"></div>
   Needs ../js/vendor/qrcode.js loaded first. Optional data-url (defaults to this page's address,
   or the editable short link, e.g. https://undiluted.ca/go/joescafe, for a client site). */
(function () {
  "use strict";
  const slot = document.querySelector("[data-share-qr]");
  if (!slot || typeof qrcode !== "function" || window.self !== window.top) return;
  const url = slot.dataset.url || location.origin + location.pathname;
  let qr;
  try {
    qr = qrcode(0, "M");
    qr.addData(url, "Byte");
    qr.make();
  } catch (_) { return; }
  const n = qr.getModuleCount(), quiet = 3, cell = 5, px = (n + quiet * 2) * cell;
  const c = document.createElement("canvas");
  c.width = c.height = px;
  c.setAttribute("role", "img");
  c.setAttribute("aria-label", "QR code for " + url);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, px, px);
  ctx.fillStyle = "#111";
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (qr.isDark(r, k)) ctx.fillRect((k + quiet) * cell, (r + quiet) * cell, cell, cell);

  const css = document.createElement("style");
  css.textContent = ".share-qr{display:flex;align-items:center;justify-content:center;gap:18px;flex-wrap:wrap;padding:40px 20px;font:15px/1.45 system-ui,sans-serif;text-align:left}" +
    ".share-qr canvas{width:132px;height:132px;border-radius:12px;box-shadow:0 6px 20px rgba(0,0,0,.12);image-rendering:pixelated;background:#fff}" +
    ".share-qr b{display:block;font-size:16px}.share-qr span{opacity:.75;font-size:14px}";
  document.head.appendChild(css);
  slot.className = "share-qr";
  const text = document.createElement("div");
  const b = document.createElement("b"); b.textContent = slot.dataset.label || "Scan to share this page";
  const s = document.createElement("span"); s.textContent = "Point your phone camera here.";
  text.append(b, s);
  slot.append(c, text);
})();
