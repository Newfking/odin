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
  function priceCard(p) {
    return `
      <article class="price-card${p.featured ? " featured" : ""} reveal">
        ${p.featured ? `<span class="badge">${p.group === "event" ? "Most loved" : "Most popular"}</span>` : ""}
        <h3>${esc(p.name)}</h3>
        <p class="tagline">${esc(p.tagline)}</p>
        <div class="price"><span class="amount">${money(p.price)}</span><span class="per">${per(p)}</span></div>
        <div class="price-note">${esc(p.note)}</div>
        <ul class="features">${p.features.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>
        <a class="btn ${p.featured ? "btn-primary" : "btn-ghost"} btn-block" href="order.html?plan=${p.billing === "month" ? "business-launch&monthly=" + p.id : p.id}">
          ${p.billing === "month" ? "New site + " + esc(p.name) : "Get started"}
        </a>
      </article>`;
  }
  $$("[data-pricing]").forEach((el) => {
    el.innerHTML = S.plans.filter((p) => p.group === el.dataset.pricing).map(priceCard).join("");
    observe(el);
  });
  $$("[data-addons]").forEach((el) => {
    el.innerHTML = S.addons
      .map((a) => `<div class="addon"><span>${esc(a.name)}</span><b>${esc(a.price)}</b></div>`)
      .join("");
  });
  $$("[data-from-price]").forEach((el) => {
    const p = planById(el.dataset.fromPrice);
    if (p) el.textContent = money(p.price);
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

  /* ---------- Template previews ---------- */
  function scaleFrames() {
    $$(".tpl-frame").forEach((f) => {
      const ifr = $("iframe", f);
      if (ifr) ifr.style.transform = `scale(${f.clientWidth / 1280})`;
    });
  }
  function tplCard(t) {
    const url = "templates/" + t.file;
    return `
      <article class="tpl reveal" data-group="${t.group}">
        <div class="tpl-frame">
          <iframe src="${url}" title="${esc(t.name)} template preview" loading="lazy" tabindex="-1" aria-hidden="true"></iframe>
          <a href="${url}" target="_blank" rel="noopener" aria-label="Open ${esc(t.name)} demo"></a>
        </div>
        <div class="tpl-body">
          <div class="tpl-meta"><span class="tag ${t.group === "event" ? "event" : ""}">${t.group === "event" ? "Event" : "Business"}</span></div>
          <h3>${esc(t.name)}</h3>
          <p>${esc(t.desc)}</p>
          <div class="tpl-actions">
            <a class="btn btn-ghost" href="${url}" target="_blank" rel="noopener">Live demo</a>
            <a class="btn btn-aqua" href="order.html?plan=${t.plan}&template=${encodeURIComponent(t.file.replace(".html", ""))}">Use this</a>
          </div>
        </div>
      </article>`;
  }
  $$("[data-templates]").forEach((el) => {
    const limit = parseInt(el.dataset.limit || "0", 10);
    const list = limit ? S.templates.slice(0, limit) : S.templates;
    el.innerHTML = list.map(tplCard).join("");
    observe(el);
    scaleFrames();
  });
  window.addEventListener("resize", scaleFrames);
  if ("ResizeObserver" in window) {
    const ro = new ResizeObserver(scaleFrames);
    $$(".tpl-frame").forEach((f) => ro.observe(f));
  }
  // filters
  const chips = $$(".tpl-filters .chip");
  chips.forEach((c) =>
    c.addEventListener("click", () => {
      chips.forEach((x) => x.setAttribute("aria-pressed", x === c));
      const g = c.dataset.filter;
      $$(".tpl").forEach((card) => (card.hidden = g !== "all" && card.dataset.group !== g));
      scaleFrames();
    })
  );

  observe();

  /* ---------- Form sending ---------- */
  const mailtoUrl = (data, subject) => {
    const body = Object.entries(data)
      .filter(([k, v]) => v && k !== "_gotcha")
      .map(([k, v]) => `${k}: ${v}`)
      .join("\n");
    return `mailto:${S.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };
  async function send(data, subject) {
    if (S.formEndpoint) {
      // Google Apps Script only accepts "simple" requests (no CORS preflight),
      // so send the JSON as text/plain there; Formspree etc. get normal JSON.
      const google = S.formEndpoint.includes("script.google.com");
      // Don't let a slow service leave the button spinning forever.
      const ctrl = typeof AbortController === "function" ? new AbortController() : null;
      const timer = ctrl && setTimeout(() => ctrl.abort(), 20000);
      const res = await fetch(S.formEndpoint, {
        method: "POST",
        signal: ctrl ? ctrl.signal : undefined,
        headers: google ? { "Content-Type": "text/plain;charset=utf-8" } : { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ _subject: subject, ...data }),
      }).finally(() => timer && clearTimeout(timer));
      if (!res.ok) throw new Error("Form service returned " + res.status);
      if (google) {
        const out = await res.json().catch(() => ({}));
        if (!out.ok) throw new Error(out.error || "Google Sheets inbox did not accept the form");
      }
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
      if (data._gotcha) return;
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
      }
    });
  }

  /* ---------- Order page ---------- */
  const order = $("#order-form");
  if (order) {
    const params = new URLSearchParams(location.search);
    const isMonthly = (p) => p.billing === "month";
    const option = (p, name, extraDesc) => `
          <div class="plan-option">
            <input type="radio" name="${name}" id="${name}-${p.id}" value="${p.id}" required>
            <label for="${name}-${p.id}">
              <div class="po-top"><span class="po-name">${esc(p.name)}</span><span class="po-price">${money(p.price)}${per(p)}</span></div>
              <div class="po-desc">${esc(extraDesc || p.note)}</div>
            </label>
          </div>`;
    const groups = [
      ["New business website", (p) => p.group === "business" && !isMonthly(p)],
      ["Already have a site with us? Monthly plan only", (p) => p.group === "business" && isMonthly(p)],
      ["For events", (p) => p.group === "event"],
    ];
    $("#plan-options").innerHTML = groups
      .map(([label, fn]) => {
        const list = S.plans.filter(fn);
        return list.length
          ? `<div class="plan-group-title">${label}</div><div class="plan-options">${list.map((p) => option(p, "plan")).join("")}</div>`
          : "";
      })
      .join("");

    // monthly plan picker shown with a new website
    const monthlyPlans = S.plans.filter((p) => p.group === "business" && isMonthly(p));
    $("#monthly-options").innerHTML =
      monthlyPlans.map((p) => option(p, "monthly", p.tagline)).join("") +
      `<div class="plan-option">
         <input type="radio" name="monthly" id="monthly-none" value="none">
         <label for="monthly-none">
           <div class="po-top"><span class="po-name">No monthly plan</span><span class="po-price">$0</span></div>
           <div class="po-desc">I'll host it myself. You'll get the finished site files.</div>
         </label>
       </div>`;

    // add-ons
    $("#addon-options").innerHTML = S.addons
      .map(
        (a, i) => `<label class="check" data-for="${esc([].concat(a.for || []).join(" "))}"><input type="checkbox" name="addons" value="${esc(a.name)} (${esc(a.price)})" id="addon-${i}">
          <span>${esc(a.name)}</span><b>${esc(a.price)}</b></label>`
      )
      .join("");

    // template dropdown
    const tplSelect = $("#template");
    if (tplSelect) {
      S.templates.forEach((t) => {
        const o = document.createElement("option");
        o.value = t.file.replace(".html", "");
        o.textContent = t.name;
        o.dataset.group = t.group;
        tplSelect.appendChild(o);
      });
    }

    const initial = planById(params.get("plan")) ? params.get("plan") : "business-launch";
    $(`#plan-${initial}`).checked = true;
    const m = params.get("monthly");
    const mEl = $(`#monthly-${m && planById(m) ? m : monthlyPlans[0] ? monthlyPlans[0].id : "none"}`);
    if (mEl) mEl.checked = true;
    if (params.get("template") && tplSelect) tplSelect.value = params.get("template");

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
      const isBuild = p.group === "business" && !isMonthly(p);
      toggle(".event-only", isEvent);
      toggle(".business-only", !isEvent);
      toggle("#monthly-choice", isBuild);

      const mp = isBuild ? planById(order.monthly.value) : null;
      $("#sum-name").textContent = p.name;
      $("#sum-note").textContent = p.note;
      $("#sum-monthly-row").hidden = !isBuild;
      $("#sum-monthly").textContent = mp ? `${mp.name} · ${money(mp.price)}/mo` : "None";
      $("#sum-total").textContent = money(p.price);
      $("#sum-label").textContent = p.squareLink ? "Due today" : "Plan total (invoiced)";
      $("#sum-per").textContent = isMonthly(p) ? "per month" : "";
      $("#sum-later").textContent = mp
        ? `Then ${money(mp.price)}/month once your site is live. We'll send the Square subscription link at launch.`
        : "";
      // only offer add-ons that fit this plan. Hide + disable the rest (disabled
      // boxes aren't submitted) but keep their tick, so switching plans and
      // back doesn't lose the customer's choices.
      $$("#addon-options .check").forEach((el) => {
        const f = el.dataset.for.split(" ").filter(Boolean);
        const ok = !f.length || f.includes(p.id) || f.includes(p.group);
        el.hidden = !ok;
        $("input", el).disabled = !ok;
      });
      const picked = $$("#addon-options input:checked:not(:disabled)").map((i) => i.value.replace(/ \(.*\)$/, ""));
      $("#sum-addons-row").hidden = !picked.length;
      $("#sum-addons").textContent = picked.join(", ") + (picked.length ? " (invoiced)" : "");

      if (tplSelect) {
        $$("option[data-group]", tplSelect).forEach((o) => (o.hidden = o.dataset.group !== p.group));
        const sel = tplSelect.selectedOptions[0];
        if (sel && sel.hidden) tplSelect.value = "";
      }
      payBtn.textContent = p.squareLink ? `Continue to secure payment →` : `Send my order`;
      invoiceNote.hidden = !!p.squareLink;
    }
    order.addEventListener("change", update);
    update();

    order.addEventListener("submit", async (e) => {
      e.preventDefault();
      const status = $("#order-status");
      const data = formData(order);
      if (data._gotcha) return;
      const p = planById(data.plan);
      const mp = data.monthly && data.monthly !== "none" ? planById(data.monthly) : null;
      const ref = "UND-" + Date.now().toString(36).toUpperCase().slice(-6);
      data.order_ref = ref;
      data.plan_name = `${p.name} — ${money(p.price)}${per(p)}`;
      if (p.group === "business" && !isMonthly(p)) data.monthly_plan = mp ? `${mp.name} — ${money(mp.price)}/month from launch` : "None (self-hosting)";
      delete data.monthly;
      data.addons = new FormData(order).getAll("addons").join(", ") || "None";
      payBtn.classList.add("is-loading");
      setStatus(status, "Saving your details…");

      try {
        sessionStorage.setItem("und_order", JSON.stringify({ ref, plan: p.id, name: data.name, email: data.email }));
      } catch (_) {}

      const subject = `New order ${ref}: ${p.name}${mp ? " + " + mp.name : ""} — ${data.business || data.event_name || data.name}`;
      try {
        const how = await send(data, subject);
        if (p.squareLink) {
          setStatus(status, "Taking you to Square to pay securely…", "ok");
          // small delay so a mailto hand-off can open first
          setTimeout(() => (window.location.href = p.squareLink), how === "mailto" ? 1200 : 300);
        } else {
          window.location.href = `thanks.html?ref=${encodeURIComponent(ref)}&invoice=1`;
        }
      } catch (err) {
        if (p.squareLink) {
          // Never block a customer from paying because the inbox hiccuped:
          // open their email app with the details, then continue to Square.
          setStatus(status, "Your email app will open with your order details, please hit send. Then we'll take you to Square…", "ok");
          window.location.href = mailtoUrl(data, subject);
          setTimeout(() => (window.location.href = p.squareLink), 2500);
        } else {
          payBtn.classList.remove("is-loading");
          setStatus(status, `Something went wrong saving your details. Please try again or email ${S.email}.`, "err");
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
    if (saved.name) $("#who").textContent = ", " + saved.name.split(" ")[0];
    if (params.get("invoice")) $("#paid-msg").hidden = true;
    else $("#invoice-msg").hidden = true;
  }
})();
