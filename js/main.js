/* Undiluted — site behaviour. Content comes from js/config.js */
(function () {
  "use strict";
  const S = window.SITE;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  document.documentElement.classList.remove("no-js");

  const money = (n) =>
    new Intl.NumberFormat("en-CA", {
      style: "currency",
      currency: S.currency,
      minimumFractionDigits: n % 1 ? 2 : 0,
      maximumFractionDigits: n % 1 ? 2 : 0,
    }).format(n);
  const per = (p) => (p.billing === "month" ? "/month" : p.billing === "year" ? "/year" : "");
  const planById = (id) => S.plans.find((p) => p.id === id);
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /* ---------- Shared bits ---------- */
  $$("[data-year]").forEach((el) => (el.textContent = new Date().getFullYear()));
  $$("[data-email]").forEach((el) => {
    el.textContent = S.email;
    if (el.tagName === "A") el.href = "mailto:" + S.email;
  });
  $$("[data-phone]").forEach((el) => {
    if (!S.phone) return el.closest("[data-phone-wrap]")?.remove();
    el.textContent = S.phone;
    if (el.tagName === "A") el.href = "tel:" + S.phone.replace(/[^\d+]/g, "");
  });
  $$("[data-area]").forEach((el) => (el.textContent = S.serviceArea));

  // mobile nav
  const toggle = $(".nav-toggle");
  if (toggle) {
    toggle.addEventListener("click", () => {
      const open = document.body.classList.toggle("nav-open");
      toggle.setAttribute("aria-expanded", open);
    });
    $$(".nav-links a").forEach((a) =>
      a.addEventListener("click", () => {
        document.body.classList.remove("nav-open");
        toggle.setAttribute("aria-expanded", "false");
      })
    );
  }

  // reveal on scroll
  const io =
    "IntersectionObserver" in window &&
    new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add("in");
            io.unobserve(e.target);
          }
        }),
      { threshold: 0.12 }
    );
  const observe = (root = document) =>
    $$(".reveal", root).forEach((el) => (io ? io.observe(el) : el.classList.add("in")));

  /* ---------- Pricing ---------- */
  const renewText = (p) =>
    p.renewLabel
      ? `${esc(p.renewLabel)}: ${money(p.renews)}/year`
      : p.group === "event"
        ? `Keep it online after that: ${money(p.renews)}/year`
        : `Then ${money(p.renews)}/year from year two`;
  function priceCard(p) {
    return `
      <article class="price-card${p.featured ? " featured" : ""} reveal">
        ${p.featured ? `<span class="badge">${p.group === "event" ? "Most loved" : "Most popular"}</span>` : ""}
        <h3>${esc(p.name)}</h3>
        <p class="tagline">${esc(p.tagline)}</p>
        <div class="price"><span class="amount">${money(p.price)}</span><span class="per">${per(p)}</span></div>
        <div class="price-note">${esc(p.note)}${p.renews ? `<br>${renewText(p)}` : ""}</div>
        <ul class="features">${p.features.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>
        <a class="btn ${p.featured ? "btn-primary" : "btn-ghost"} btn-block" href="order.html?plan=${p.id}">Get started</a>
      </article>`;
  }
  $$("[data-pricing]").forEach((el) => {
    el.innerHTML = S.plans.filter((p) => p.group === el.dataset.pricing).map(priceCard).join("");
    observe(el);
  });
  $$("[data-from-price]").forEach((el) => {
    const p = planById(el.dataset.fromPrice);
    if (p) el.textContent = money(p.price);
  });
  document.querySelectorAll("[data-renew-price]").forEach((el) => {
    const p = planById(el.dataset.renewPrice);
    if (p && p.renews) el.textContent = money(p.renews);
  });

  // pricing tabs
  const tabs = $$(".price-tabs [role=tab]");
  tabs.forEach((t) =>
    t.addEventListener("click", () => {
      tabs.forEach((x) => {
        const on = x === t;
        x.setAttribute("aria-selected", on);
        $("#" + x.getAttribute("aria-controls")).hidden = !on;
      });
    })
  );

  /* ---------- Live demo cards ----------
     Each card shows a small screenshot (images/demos/<name>.webp) instead of
     loading the whole demo site, which keeps these pages fast on phones.
     After changing a demo, regenerate its screenshot (see README). */
  const PREVIEW_VERSION = "2";
  function tplCard(t) {
    const url = "templates/" + t.file;
    // ?v= makes browsers fetch fresh pictures after we regenerate them (bump it when you do).
    const shot = "images/demos/" + t.file.replace(/\.html$/, ".webp") + "?v=" + PREVIEW_VERSION;
    return `
      <article class="tpl reveal" data-group="${t.group}">
        <div class="tpl-frame" data-name="${esc(t.name)}">
          <img src="${shot}" alt="Preview of the ${esc(t.name)} demo site" width="800" height="550" loading="lazy" decoding="async" onerror="this.parentNode.classList.add('noshot')">
          <a href="${url}" target="_blank" rel="noopener" aria-label="Open ${esc(t.name)} demo"></a>
        </div>
        <div class="tpl-body">
          <div class="tpl-meta"><span class="tag ${t.group === "event" ? "event" : ""}">${t.group === "event" ? "Event" : "Business"}</span></div>
          <h3>${esc(t.name)}</h3>
          <p>${esc(t.desc)}</p>
          <div class="tpl-actions">
            <a class="btn btn-ghost btn-block" href="${url}" target="_blank" rel="noopener">View live demo ↗</a>
          </div>
        </div>
      </article>`;
  }
  $$("[data-templates]").forEach((el) => {
    const limit = parseInt(el.dataset.limit || "0", 10);
    // alternate business and event demos so both get equal billing
    const biz = S.templates.filter((t) => t.group !== "event");
    const evt = S.templates.filter((t) => t.group === "event");
    const mixed = [];
    for (let i = 0; i < Math.max(biz.length, evt.length); i++) {
      if (biz[i]) mixed.push(biz[i]);
      if (evt[i]) mixed.push(evt[i]);
    }
    const list = limit ? mixed.slice(0, limit) : mixed;
    el.innerHTML = list.map(tplCard).join("");
    observe(el);
  });
  // filters
  const chips = $$(".tpl-filters .chip");
  chips.forEach((c) =>
    c.addEventListener("click", () => {
      chips.forEach((x) => x.setAttribute("aria-pressed", x === c));
      const g = c.dataset.filter;
      $$(".tpl").forEach((card) => (card.hidden = g !== "all" && card.dataset.group !== g));
    })
  );

  observe();

  /* ---------- Form sending ---------- */
  // Email fallback. Key fields go first, and long text is shortened (by whole
  // characters, so emoji never break) until the link is short enough for mail apps.
  const mailtoUrl = (data, subject) => {
    const first = ["order_ref", "plan_name", "renewal", "name", "email", "phone", "business", "event_name", "event_date"];
    const rank = (k) => (first.includes(k) ? first.indexOf(k) : first.length);
    const entries = Object.entries(data)
      .filter(([k, v]) => v && k !== "_gotcha")
      .sort(([a], [b]) => rank(a) - rank(b));
    const build = (max) =>
      entries
        .map(([k, v]) => {
          const chars = Array.from(String(v));
          return `${k}: ${chars.length > max ? chars.slice(0, max).join("") + "…" : chars.join("")}`;
        })
        .join("\n");
    let max = 1500;
    let body = build(max);
    while (encodeURIComponent(body).length > 1800 && max > 30) {
      max = Math.floor(max * 0.7);
      body = build(max);
    }
    return `mailto:${S.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };
  async function send(data, subject) {
    if (S.formEndpoint) {
      // Google Apps Script only accepts "simple" requests (no CORS preflight),
      // so send the JSON as text/plain there; Formspree etc. get normal JSON.
      const google = S.formEndpoint.includes("script.google.com");
      // Don't let a slow service leave the button spinning forever.
      const ctrl = typeof AbortController === "function" ? new AbortController() : null;
      const timer = ctrl && setTimeout(() => ctrl.abort(), 45000);
      // The time limit covers the whole reply, including reading it (a stalled reply counts too).
      let out = null;
      try {
        const res = await fetch(S.formEndpoint, {
          method: "POST",
          signal: ctrl ? ctrl.signal : undefined,
          headers: google ? { "Content-Type": "text/plain;charset=utf-8" } : { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ _subject: subject, ...data }),
        });
        if (!res.ok) throw new Error("Form service returned " + res.status);
        if (google) out = await res.json().catch((e) => { if (e && e.name === "AbortError") throw e; return {}; });
      } catch (err) {
        // Timed out: the details may still have been saved on Google's side.
        if (err && err.name === "AbortError") err.timedOut = true;
        throw err;
      } finally {
        if (timer) clearTimeout(timer);
      }
      if (google && !out.ok) throw new Error(out.error || "Google Sheets inbox did not accept the form");
      return "sent";
    }
    // Fallback: hand off to the visitor's email app
    window.location.href = mailtoUrl(data, subject);
    return "mailto";
  }
  const formData = (form) => Object.fromEntries(new FormData(form).entries());
  const setStatus = (el, msg, kind) => {
    el.textContent = msg;
    el.className = "form-status " + (kind || "");
  };

  /* ---------- Contact form ---------- */
  const contact = $("#contact-form");
  if (contact) {
    contact.addEventListener("submit", async (e) => {
      e.preventDefault();
      const status = $(".form-status", contact);
      const btn = $("button[type=submit]", contact);
      const data = formData(contact);
      if (data._gotcha || btn.disabled) return; // already sending (e.g. Enter pressed twice)
      btn.disabled = true;
      btn.classList.add("is-loading");
      try {
        const how = await send(data, `New enquiry from ${data.name || "website"}`);
        setStatus(
          status,
          how === "sent" ? "Thanks! We'll get back to you within one business day." : "Your email app should open with your message ready to send.",
          "ok"
        );
        if (how === "sent") contact.reset();
      } catch (err) {
        setStatus(status, `Sorry, that didn't go through. Please email us at ${S.email}.`, "err");
      } finally {
        btn.classList.remove("is-loading");
        btn.disabled = false;
      }
    });
  }

  /* ---------- Order page ---------- */
  const order = $("#order-form");
  if (order) {
    const params = new URLSearchParams(location.search);
    const option = (p, name, extraDesc) => `
          <div class="plan-option">
            <input type="radio" name="${name}" id="${name}-${p.id}" value="${p.id}" required>
            <label for="${name}-${p.id}">
              <div class="po-top"><span class="po-name">${esc(p.name)}</span><span class="po-price">${money(p.price)}${per(p)}</span></div>
              <div class="po-desc">${esc(extraDesc || p.note)}</div>
            </label>
          </div>`;
    const groups = [
      ["Business websites", (p) => p.group === "business"],
      ["Event pages", (p) => p.group === "event"],
    ];
    $("#plan-options").innerHTML = groups
      .map(([label, fn]) => {
        const list = S.plans.filter(fn);
        return list.length
          ? `<div class="plan-group-title">${label}</div><div class="plan-options">${list.map((p) => option(p, "plan")).join("")}</div>`
          : "";
      })
      .join("");

    const initial = planById(params.get("plan")) ? params.get("plan") : S.plans[0].id;
    $(`#plan-${initial}`).checked = true;

    const payBtn = $("#pay-btn");
    const invoiceNote = $("#invoice-note");

    function toggle(sel, show) {
      $$(sel).forEach((el) => {
        el.hidden = !show;
        $$("input,select,textarea", el).forEach((i) => (i.disabled = !show));
      });
    }

    function update() {
      const p = planById(order.plan.value);
      const isEvent = p.group === "event";
      toggle(".event-only", isEvent);
      toggle(".business-only", !isEvent);

      $("#sum-name").textContent = p.name;
      $("#sum-note").textContent = p.note;
      $("#sum-total").textContent = money(p.price);
      $("#sum-label").textContent = p.squareLink ? "Due today" : "Plan total (invoiced)";
      $("#sum-later").textContent =
        (p.renews
          ? isEvent
            ? `Optional: ${(p.renewLabel || "Keep it online after that").toLowerCase()} for ${money(p.renews)}/year. `
            : `Then ${money(p.renews)}/year from your second year. We'll remind you before it renews. `
          : "") + "No hidden fees.";

      payBtn.textContent = p.squareLink ? `Continue to secure payment →` : `Send my order`;
      invoiceNote.hidden = !!p.squareLink;
    }
    order.addEventListener("change", update);
    update();

    // Pressing Back (from Square, or after a reload) can bring this page back
    // with the button still spinning or disabled (Firefox even remembers
    // "disabled" on a normal reload). Always make the button usable again, and
    // clear only "in progress" messages: keep an error panel with the order
    // ref and email link if one is showing.
    window.addEventListener("pageshow", () => {
      payBtn.classList.remove("is-loading");
      payBtn.disabled = false;
      const st = $("#order-status");
      if (st && !st.classList.contains("err")) setStatus(st, "");
    });

    order.addEventListener("submit", async (e) => {
      e.preventDefault();
      const status = $("#order-status");
      const data = formData(order);
      if (data._gotcha || payBtn.disabled) return; // already sending (e.g. Enter pressed twice)
      const p = planById(data.plan);
      const ref = "UND-" + Date.now().toString(36).toUpperCase().slice(-6);
      data.order_ref = ref;
      data.plan_name = `${p.name} — ${money(p.price)}${per(p)}`;
      if (p.renews) data.renewal = `${money(p.renews)}/year after the first ${p.group === "event" ? "period (optional)" : "year"}`;
      payBtn.classList.add("is-loading");
      payBtn.disabled = true;
      setStatus(status, "Saving your details…");

      try {
        sessionStorage.setItem("und_order", JSON.stringify({ ref, plan: p.id, name: data.name, email: data.email }));
      } catch (_) {}

      const subject = `New order ${ref}: ${p.name} — ${data.business || data.event_name || data.name}`;
      try {
        const how = await send(data, subject);
        if (p.squareLink) {
          setStatus(status, "Taking you to Square to pay securely…", "ok");
          // small delay so a mailto hand-off can open first
          setTimeout(() => (window.location.href = p.squareLink), how === "mailto" ? 1200 : 300);
        } else {
          const thanks = `thanks.html?ref=${encodeURIComponent(ref)}&invoice=1`;
          // small delay so a mailto hand-off can open first
          setTimeout(() => (window.location.href = thanks), how === "mailto" ? 1200 : 0);
        }
      } catch (err) {
        if (p.squareLink) {
          // Never block a customer from paying because the inbox hiccuped,
          // but don't send them to Square until their details reach us:
          // they email them first, then continue when they're ready.
          payBtn.classList.remove("is-loading");
          payBtn.disabled = false;
          status.className = "form-status err";
          status.innerHTML =
            (err && err.timedOut
              ? `This is taking longer than usual, so your details may or may not have reached us. If you don't get a confirmation email in a few minutes, email them to us (your order ref is <b>${esc(ref)}</b>), then continue to payment.`
              : `We couldn't save your details automatically. Please email them to us first (your order ref is <b>${esc(ref)}</b>), then continue to payment.`) +
            `<span style="display:flex; gap:10px; flex-wrap:wrap; margin-top:12px;">` +
            `<a class="btn btn-ghost" href="${esc(mailtoUrl(data, subject))}">1. Email my order details</a>` +
            `<a class="btn btn-primary" href="${esc(p.squareLink)}">2. Continue to payment →</a></span>` +
            `<span style="display:block; margin-top:8px;">No email app? Send the details to ${esc(S.email)}.</span>`;
        } else {
          // Invoice plans: no payment yet, so just make sure the details reach us.
          payBtn.classList.remove("is-loading");
          payBtn.disabled = false;
          status.className = "form-status err";
          status.innerHTML =
            (err && err.timedOut
              ? `This is taking longer than usual, so your details may or may not have reached us. If you don't get a confirmation email in a few minutes, please email them to us (your order ref is <b>${esc(ref)}</b>) and we'll send your Square invoice.`
              : `We couldn't save your details automatically. Please email them to us instead (your order ref is <b>${esc(ref)}</b>) and we'll send your Square invoice.`) +
            `<span style="display:flex; gap:10px; flex-wrap:wrap; margin-top:12px;">` +
            `<a class="btn btn-primary" href="${esc(mailtoUrl(data, subject))}">Email my order details</a></span>` +
            `<span style="display:block; margin-top:8px;">No email app? Send the details to ${esc(S.email)}.</span>`;
        }
      }
    });
  }

  /* ---------- Thanks page ---------- */
  const thanks = $("#thanks");
  if (thanks) {
    const params = new URLSearchParams(location.search);
    let saved = {};
    try {
      saved = JSON.parse(sessionStorage.getItem("und_order") || "{}");
    } catch (_) {}
    const ref = params.get("ref") || saved.ref;
    if (ref) $("#ref").textContent = ref;
    else $("#ref-wrap")?.remove();
    const first = String(saved.name || "").trim().split(/\s+/)[0];
    if (first) $("#who").textContent = ", " + first;
    // Square's redirect URL is set to thanks.html?paid=1, invoice orders add ?invoice=1,
    // and anyone else (a bookmark, a shared link) sees neutral wording.
    // (transactionId / orderId are added by Square itself, in case a link's redirect lacks ?paid=1.)
    const paid = params.get("paid") || params.get("transactionId") || params.get("orderId");
    const msg = paid ? "#paid-msg" : params.get("invoice") ? "#invoice-msg" : "#other-msg";
    ["#paid-msg", "#invoice-msg", "#other-msg"].forEach((id) => {
      const el = $(id);
      if (el) el.hidden = id !== msg;
    });
  }
})();
