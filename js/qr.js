/* Free QR code maker (qr-code-generator.html). Everything runs in the browser.
   Uses js/vendor/qrcode.js (qrcode-generator 1.4.4, MIT, Kazuhiko Arase).
   One drawing routine feeds both the canvas (preview + PNG) and the SVG, so they always match. */
(function () {
  "use strict";
  if (typeof qrcode !== "function") return;
  qrcode.stringToBytes = qrcode.stringToBytesFuncs["UTF-8"]; // accents, emoji, etc.

  const $ = (id) => document.getElementById(id);
  const canvas = $("qr-canvas"), msg = $("qr-msg");
  let kind = "link", current = null; // current = { qr, opts }
  let logo = null; // { img, url, w, h }

  // Wi-Fi format: WIFI:T:WPA;S:name;P:pass;; with \ ; , : " escaped.
  const wifiEsc = (s) => s.replace(/([\\;,:"])/g, "\\$1");

  function content() {
    if (kind === "wifi") {
      const ssid = $("qr-ssid").value, sec = $("qr-sec").value;
      if (!ssid) return "";
      return "WIFI:T:" + sec + ";S:" + wifiEsc(ssid) + ";" + (sec === "nopass" ? "" : "P:" + wifiEsc($("qr-pass").value) + ";") + ";";
    }
    if (kind === "text") return $("qr-text").value;
    const v = $("qr-link").value.trim();
    // "mysite.ca" -> "https://mysite.ca" so phones open it as a link.
    return v && !/^[a-z][a-z0-9+.-]*:/i.test(v) && /^[^\s]+\.[^\s]{2,}/.test(v) ? "https://" + v : v;
  }

  // Relative brightness, to warn when the code is lighter than its background.
  function lum(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [n >> 16, (n >> 8) & 255, n & 255].map((c) => {
      c /= 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    }).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
  }

  /* ---------- painters: same calls, canvas or SVG ---------- */
  function roundPath(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  // Square with its own radius per corner [top-left, top-right, bottom-right, bottom-left].
  function cornersPath(x, y, w, h, rs) {
    const [a, b, c, d] = rs;
    return [["M", x + a, y], ["L", x + w - b, y], ["Q", x + w, y, x + w, y + b], ["L", x + w, y + h - c], ["Q", x + w, y + h, x + w - c, y + h],
      ["L", x + d, y + h], ["Q", x, y + h, x, y + h - d], ["L", x, y + a], ["Q", x, y, x + a, y]];
  }
  function canvasPainter(ctx) {
    return {
      blob(x, y, w, h, rs, fill) {
        ctx.fillStyle = fill; ctx.beginPath();
        cornersPath(x, y, w, h, rs).forEach(([k, ...v]) => (k === "M" ? ctx.moveTo(...v) : k === "L" ? ctx.lineTo(...v) : ctx.quadraticCurveTo(...v)));
        ctx.closePath(); ctx.fill();
      },
      rect(x, y, w, h, r, fill) { ctx.fillStyle = fill; if (r > 0) { roundPath(ctx, x, y, w, h, r); ctx.fill(); } else ctx.fillRect(x, y, w, h); },
      circle(cx, cy, r, fill) { ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); },
      image(l, x, y, w, h) { ctx.drawImage(l.img, x, y, w, h); },
      text(str, cx, cy, px, fill) {
        ctx.fillStyle = fill; ctx.font = "700 " + px + "px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
        ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(str, cx, cy);
      },
    };
  }
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const num = (v) => Math.round(v * 100) / 100;
  function svgPainter(out) {
    return {
      blob(x, y, w, h, rs, fill) {
        out.push('<path d="' + cornersPath(x, y, w, h, rs).map(([k, ...v]) => k + v.map(num).join(" ")).join("") + 'Z" fill="' + fill + '"/>');
      },
      rect(x, y, w, h, r, fill) { out.push('<rect x="' + num(x) + '" y="' + num(y) + '" width="' + num(w) + '" height="' + num(h) + '"' + (r > 0 ? ' rx="' + num(r) + '"' : "") + ' fill="' + fill + '"/>'); },
      circle(cx, cy, r, fill) { out.push('<circle cx="' + num(cx) + '" cy="' + num(cy) + '" r="' + num(r) + '" fill="' + fill + '"/>'); },
      image(l, x, y, w, h) { out.push('<image href="' + esc(l.url) + '" xlink:href="' + esc(l.url) + '" x="' + num(x) + '" y="' + num(y) + '" width="' + num(w) + '" height="' + num(h) + '" preserveAspectRatio="xMidYMid meet"/>'); },
      text(str, cx, cy, px, fill) { out.push('<text x="' + num(cx) + '" y="' + num(cy) + '" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-weight="700" font-size="' + num(px) + '" fill="' + fill + '" text-anchor="middle" dominant-baseline="central">' + esc(str) + "</text>"); },
    };
  }

  // Caption font size that fits the frame width (measured with a scratch canvas).
  const measureCtx = document.createElement("canvas").getContext("2d");
  function captionPx(str, W) {
    let px = W * 0.085;
    measureCtx.font = "700 " + px + "px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
    const w = measureCtx.measureText(str).width;
    if (w > W * 0.84) px *= (W * 0.84) / w;
    return px;
  }

  /* ---------- the drawing ---------- */
  // Size of everything for a given module size (cell). Caption adds a label bar under the code.
  function layout(qr, opts, cell) {
    // A caption frame takes 1 module, so add 1 to keep the standard 4 blank modules inside it.
    const n = qr.getModuleCount(), quiet = opts.caption ? 5 : 4, W = (n + quiet * 2) * cell;
    const capH = opts.caption ? Math.round(W * 0.2) : 0;
    return { n, quiet, cell, W, H: W + capH, capH };
  }

  function paint(qr, opts, L, p) {
    const { n, quiet, cell, W, H, capH } = L, fg = opts.fg, bg = opts.bg, o = quiet * cell;
    // Background (and frame + label bar when there's a caption).
    if (opts.caption) {
      const t = cell, r = cell * 2.2;
      p.rect(0, 0, W, H, r, fg);
      p.rect(t, t, W - 2 * t, W - t, r * 0.7, bg);
      p.text(opts.caption, W / 2, W + capH / 2 - t / 2, captionPx(opts.caption, W), bg);
    } else {
      p.rect(0, 0, W, H, 0, bg);
    }

    // Logo area: a centred square of modules left clear (the error correction covers it).
    let ls = -1, le = -1;
    if (opts.logo) {
      let k = Math.round(n * 0.22);
      if (k % 2 !== n % 2) k++;
      while (k > 1 && (n - k) / 2 < 9) k -= 2; // never cover the format strip next to the corner squares
      ls = (n - k) / 2; le = ls + k;
    }
    const inFinder = (r, c) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
    const inLogo = (r, c) => r >= ls && r < le && c >= ls && c < le;

    const on = (r, c) => r >= 0 && c >= 0 && r < n && c < n && qr.isDark(r, c) && !inFinder(r, c) && !inLogo(r, c);
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      if (!on(r, c)) continue;
      const x = o + c * cell, y = o + r * cell;
      if (opts.style === "dots") p.circle(x + cell / 2, y + cell / 2, cell * 0.5, fg);
      else if (opts.style === "rounded") {
        // Touching modules join into smooth shapes; only corners with nothing next to them are rounded.
        const up = on(r - 1, c), dn = on(r + 1, c), lf = on(r, c - 1), rt = on(r, c + 1), R = cell * 0.3;
        const ov = cell * 0.04; // tiny overlap so joined pieces never show a hairline seam
        p.blob(x, y, cell + (rt ? ov : 0), cell + (dn ? ov : 0),
          [!up && !lf ? R : 0, !up && !rt ? R : 0, !dn && !rt ? R : 0, !dn && !lf ? R : 0], fg);
      } else p.rect(x, y, cell, cell, 0, fg);
    }

    // The three corner squares, drawn as whole shapes so they can be rounded.
    [[0, 0], [0, n - 7], [n - 7, 0]].forEach(([r0, c0]) => {
      const x = o + c0 * cell, y = o + r0 * cell;
      const round = opts.style === "square" ? 0 : opts.style === "rounded" ? 1.4 : 1.9;
      p.rect(x, y, 7 * cell, 7 * cell, round * cell, fg);
      p.rect(x + cell, y + cell, 5 * cell, 5 * cell, round * 0.65 * cell, bg);
      if (opts.style === "dots") p.circle(x + 3.5 * cell, y + 3.5 * cell, 1.55 * cell, fg);
      else p.rect(x + 2 * cell, y + 2 * cell, 3 * cell, 3 * cell, round * 0.45 * cell, fg);
    });

    if (opts.logo) {
      const x = o + ls * cell, s = (le - ls) * cell, pad = cell * 0.6;
      p.rect(x, x, s, s, cell * 1.2, bg);
      const l = opts.logo, box = s - pad * 2, k = Math.min(box / l.w, box / l.h), w = l.w * k, h = l.h * k;
      p.image(l, x + (s - w) / 2, x + (s - h) / 2, w, h);
    }
  }

  function drawCanvas(target, qr, opts, size) {
    const L = layout(qr, opts, Math.max(2, Math.floor(size / (qr.getModuleCount() + (opts.caption ? 10 : 8)))));
    target.width = L.W; target.height = L.H;
    paint(qr, opts, L, canvasPainter(target.getContext("2d")));
  }

  function makeSvg(qr, opts) {
    const L = layout(qr, opts, 10), out = [];
    paint(qr, opts, L, svgPainter(out));
    return '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ' + L.W + " " + L.H + '" width="' + L.W + '" height="' + L.H + '"' +
      (opts.style === "square" ? ' shape-rendering="crispEdges"' : "") + ">" + out.join("") + "</svg>";
  }

  /* ---------- page ---------- */
  function options() {
    return {
      fg: $("qr-fg").value, bg: $("qr-bg").value, style: $("qr-style").value,
      caption: $("qr-caption").value.trim().slice(0, 32), logo: logo,
    };
  }

  function update() {
    const text = content(), opts = options();
    current = null;
    msg.className = "qr-msg muted";
    $("qr-ecl").disabled = !!logo;
    if (!text) {
      canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
      msg.textContent = kind === "wifi" ? "Enter your network name." : "Type something to make your QR code.";
      return;
    }
    let qr;
    try {
      qr = qrcode(0, logo ? "H" : $("qr-ecl").value); // a logo covers part of the code, so use the strongest level
      qr.addData(text, "Byte");
      qr.make();
      if (logo && qr.getModuleCount() === 21) { // the smallest size has no room for a logo: go one size up
        qr = qrcode(2, "H"); qr.addData(text, "Byte"); qr.make();
      }
    } catch (_) {
      msg.className = "qr-msg warn";
      msg.textContent = "That's too long for a QR code. Try a shorter link" + (logo ? " or remove the logo." : " or lower damage tolerance.");
      return;
    }
    current = { qr, opts };
    drawCanvas(canvas, qr, opts, 640);
    const contrast = (Math.max(lum(opts.fg), lum(opts.bg)) + 0.05) / (Math.min(lum(opts.fg), lum(opts.bg)) + 0.05);
    if (lum(opts.fg) > lum(opts.bg) || contrast < 4) {
      msg.className = "qr-msg warn";
      msg.textContent = lum(opts.fg) > lum(opts.bg)
        ? "Heads-up: many phones can't read a light code on a dark background. Use a dark code colour."
        : "Heads-up: these colours are close together, so some phones may not read it. Try more contrast.";
    } else {
      msg.textContent = "Ready. Scan it with your phone camera to test" + (logo || opts.style !== "square" ? " (always test styled codes before printing)." : ".");
    }
  }

  function save(blob, name) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  $("qr-png").addEventListener("click", () => {
    if (!current) return update();
    const c = document.createElement("canvas");
    drawCanvas(c, current.qr, current.opts, Number($("qr-size").value));
    c.toBlob((b) => b && save(b, "qr-code.png"), "image/png");
  });

  $("qr-svg").addEventListener("click", () => {
    if (!current) return update();
    save(new Blob([makeSvg(current.qr, current.opts)], { type: "image/svg+xml" }), "qr-code.svg");
  });

  // Every logo is redrawn once as a plain PNG (max 512px). SVG logos then behave like any
  // image in every browser, PNG export never gets blocked, and the SVG file embeds a PNG.
  let logoLoad = 0;
  const logoFail = () => { msg.className = "qr-msg warn"; msg.textContent = "Couldn't read that image. Try a PNG or JPG."; };
  function flattenLogo(img, isSvg) {
    let w = img.naturalWidth || 512, h = img.naturalHeight || 512;
    // SVGs are drawn fresh at 512px (scaled up too, so they stay sharp); photos are only shrunk.
    const k = isSvg ? 512 / Math.max(w, h) : Math.min(1, 512 / Math.max(w, h)); w = Math.max(1, Math.round(w * k)); h = Math.max(1, Math.round(h * k));
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    c.getContext("2d").drawImage(img, 0, 0, w, h);
    const url = c.toDataURL("image/png"); // throws if the browser refuses this image
    return { img: c, url, w, h };
  }
  $("qr-logo").addEventListener("change", () => {
    const f = $("qr-logo").files && $("qr-logo").files[0];
    const ticket = ++logoLoad;
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) { msg.className = "qr-msg warn"; msg.textContent = "That logo file is over 5 MB. Try a smaller image."; return; }
    const reader = new FileReader();
    reader.onload = () => {
      if (ticket !== logoLoad) return;
      const img = new Image();
      img.onload = () => {
        if (ticket !== logoLoad) return; // a newer pick or "Remove logo" came first
        try { logo = flattenLogo(img, f.type === "image/svg+xml" || /\.svg$/i.test(f.name)); } catch (_) { return logoFail(); }
        $("qr-logo-clear").hidden = false;
        update();
      };
      img.onerror = () => { if (ticket === logoLoad) logoFail(); };
      img.src = reader.result;
    };
    reader.readAsDataURL(f);
  });
  $("qr-logo-clear").addEventListener("click", () => {
    logoLoad++;
    logo = null;
    $("qr-logo").value = "";
    $("qr-logo-clear").hidden = true;
    update();
  });

  document.querySelectorAll(".qr-tabs button").forEach((b) => b.addEventListener("click", () => {
    kind = b.dataset.kind;
    document.querySelectorAll(".qr-tabs button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    document.querySelectorAll(".qr-panel").forEach((p) => (p.hidden = p.dataset.panel !== kind));
    update();
  }));
  $("qr-form").addEventListener("input", (e) => { if (e.target.id !== "qr-logo") update(); });
  $("qr-form").addEventListener("change", (e) => { if (e.target.id !== "qr-logo") update(); });
  update();
})();
