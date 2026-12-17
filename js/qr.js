/* Free QR code maker (qr-code-generator.html). Everything runs in the browser.
   Uses js/vendor/qrcode.js (qrcode-generator 1.4.4, MIT, Kazuhiko Arase). */
(function () {
  "use strict";
  if (typeof qrcode !== "function") return;
  qrcode.stringToBytes = qrcode.stringToBytesFuncs["UTF-8"]; // accents, emoji, etc.

  const $ = (id) => document.getElementById(id);
  const canvas = $("qr-canvas"), msg = $("qr-msg");
  let kind = "link", current = null; // current = { qr, fg, bg }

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

  function draw(target, qr, size, fg, bg) {
    const n = qr.getModuleCount(), quiet = 4, cell = Math.max(1, Math.floor(size / (n + quiet * 2)));
    const px = cell * (n + quiet * 2);
    target.width = target.height = px;
    const ctx = target.getContext("2d");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, px, px);
    ctx.fillStyle = fg;
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      if (qr.isDark(r, c)) ctx.fillRect((c + quiet) * cell, (r + quiet) * cell, cell, cell);
    }
  }

  function update() {
    const text = content(), fg = $("qr-fg").value, bg = $("qr-bg").value;
    current = null;
    msg.className = "qr-msg muted";
    if (!text) {
      canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
      msg.textContent = kind === "wifi" ? "Enter your network name." : "Type something to make your QR code.";
      return;
    }
    let qr;
    try {
      qr = qrcode(0, $("qr-ecl").value);
      qr.addData(text, "Byte");
      qr.make();
    } catch (_) {
      msg.className = "qr-msg warn";
      msg.textContent = "That's too long for a QR code. Try a shorter link or lower damage tolerance.";
      return;
    }
    current = { qr, fg, bg };
    draw(canvas, qr, 640, fg, bg);
    const contrast = (Math.max(lum(fg), lum(bg)) + 0.05) / (Math.min(lum(fg), lum(bg)) + 0.05);
    if (lum(fg) > lum(bg) || contrast < 4) {
      msg.className = "qr-msg warn";
      msg.textContent = lum(fg) > lum(bg)
        ? "Heads-up: many phones can't read a light code on a dark background. Use a dark code colour."
        : "Heads-up: these colours are close together, so some phones may not read it. Try more contrast.";
    } else {
      msg.textContent = "Ready. Scan it with your phone camera to test.";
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
    draw(c, current.qr, Number($("qr-size").value), current.fg, current.bg);
    c.toBlob((b) => b && save(b, "qr-code.png"), "image/png");
  });

  $("qr-svg").addEventListener("click", () => {
    if (!current) return update();
    const qr = current.qr, n = qr.getModuleCount(), q = 4, w = n + q * 2;
    let d = "";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += "M" + (c + q) + " " + (r + q) + "h1v1h-1z";
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + " " + w + '" shape-rendering="crispEdges">' +
      '<rect width="' + w + '" height="' + w + '" fill="' + current.bg + '"/><path fill="' + current.fg + '" d="' + d + '"/></svg>';
    save(new Blob([svg], { type: "image/svg+xml" }), "qr-code.svg");
  });

  document.querySelectorAll(".qr-tabs button").forEach((b) => b.addEventListener("click", () => {
    kind = b.dataset.kind;
    document.querySelectorAll(".qr-tabs button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    document.querySelectorAll(".qr-panel").forEach((p) => (p.hidden = p.dataset.panel !== kind));
    update();
  }));
  $("qr-form").addEventListener("input", update);
  $("qr-form").addEventListener("change", update);
  update();
})();
