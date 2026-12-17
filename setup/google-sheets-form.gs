/**
 * Undiluted — form inbox using Google Sheets + Gmail (Google Workspace).
 *
 * Receives orders, contact messages and RSVPs from the website, then:
 *   1. adds a row to this spreadsheet (tabs: Orders, Messages, RSVPs, Guestbook)
 *   2. emails the details to NOTIFY_EMAIL (Reply goes to the customer)
 *   3. for orders, emails the customer a "we got your order" confirmation
 *
 * It also runs a DAILY CHECK on the "Clients" tab (you fill it in, one row per client):
 *   - Website clients: reminder emails 30 and 7 days before renews_on, with the Square link.
 *   - Event clients: RSVPs for their event_id go to their own tab ("RSVPs: smith-wedding"),
 *     the host gets a private guest-list link, a daily "new RSVPs" count email, and a
 *     heads-up 14 days before ends_on.
 *   - You get one summary email on days something needs your attention.
 *   Emails to clients and hosts never contain text typed by website visitors.
 *
 * SETUP (about 5 minutes):
 *   1. Create a new Google Sheet (signed in as admin@undiluted.ca), e.g. "Undiluted Orders".
 *   2. Extensions -> Apps Script. Delete what's there, paste this whole file, click Save.
 *   3. Pick "doGet" in the function list and click Run once to approve permissions.
 *   4. Deploy -> New deployment -> type "Web app".
 *        Execute as: Me      Who has access: Anyone
 *      Click Deploy and copy the Web app URL (ends in /exec).
 *   5. Paste that URL into formEndpoint in js/config.js, and into WEB_APP_URL below.
 *   6. Reload the Sheet. Use the new "Undiluted" menu -> "Set up Clients tab + daily check"
 *      once (allow the extra permissions). That adds the Clients tab and the 8am daily check.
 *
 * UPDATING this script later: paste the new code, Save, then
 * Deploy -> Manage deployments -> pencil -> Version: New version -> Deploy.
 * The URL stays the same.
 *
 * HOW IT'S BUILT (the one rule): saving the row is the only thing that can make a
 * submission fail. Once the row is saved the visitor is always told it worked.
 * Everything after that (counters, emails, alerts) is "best effort" and can never
 * turn a saved order into an error. Known, accepted trade-off: during a large spam
 * attack you might get a duplicate "limit reached" email. That's harmless.
 */

const NOTIFY_EMAIL = "admin@undiluted.ca";

// This web app's own URL (same one as formEndpoint). Used to build hosts' guest-list links.
const WEB_APP_URL = "https://script.google.com/macros/s/AKfycbzkQ4avRRHX33BzV9a6K1v_9se722WoWMMrAxzbiPtt37LjYwXatzRkMHGjX-kZw2HX/exec";

// Yearly renewals (keep in step with js/config.js). Paste the Square subscription links here.
// Blank link = the reminder says you'll send a Square invoice instead.
const RENEWALS = {
  "business-basic": { name: "Basic", price: "$280/year", link: "https://square.link/u/iC7AENO4" },
  "business-plus": { name: "Plus", price: "$560/year", link: "https://square.link/u/utgahkQJ" },
};

// Abuse limits: the web app is public, so keep junk out.
const MAX_FIELDS = 40;             // fields per submission
const MAX_VALUE_LENGTH = 5000;     // characters per field
const MAX_PER_HOUR = 300;          // saved submissions per hour, all visitors combined
const CONFIRMS_PER_HOUR = 20;      // customer confirmation emails per hour
const EMAIL_QUOTA_RESERVE = 100;   // daily emails always kept for your own order alerts

// Plan names used in the customer email (never text typed by the visitor).
const PLAN_NAMES = {
  "business-basic": "Website + Basic",
  "business-plus": "Website + Plus",
  "event-basic": "Event Page",
  "event-premium": "Event Plus",
};

const OK = { ok: true };
const LIMIT = { ok: false, error: "Too many submissions, try again later" };
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/* ------------------------------------------------------------------ */

function doPost(e) {
  // 1. Read and check the submission. Nothing is saved yet, so errors here are real errors.
  let data, subject, tab;
  try {
    const raw = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return reply({ ok: false, error: "Bad request" });
    if (raw._gotcha) return reply(OK); // spam trap: real visitors never fill this hidden field
    subject = String(raw._subject || "New website submission").replace(/[\r\n]+/g, " ").trim().slice(0, 150);
    data = sanitize(raw);
    if (!data.name) return reply({ ok: false, error: "Missing name" }); // every real form sends a name
    tab = data.order_ref ? "Orders"
      : data.attending !== undefined || data.guests !== undefined ? "RSVPs"
      : data.message !== undefined && data.email === undefined ? "Guestbook"
      : "Messages";
  } catch (_) {
    return reply({ ok: false, error: "Bad request" });
  }

  // 2. Quick limit check, so a spam flood is turned away without queuing behind real visitors.
  if (safe(() => hourlyCount(), 0) >= MAX_PER_HOUR) {
    safe(() => alertLimitOnce());
    return reply(LIMIT);
  }

  // 3. Save, one submission at a time (so two can't clash over the header row or count).
  //    Up to 10s wait: the whole request still finishes well before the website gives up (45s).
  let saved = false, overLimit = false, sendConfirmation = false;
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
  } catch (_) {
    return reply({ ok: false, error: "Busy, please try again" });
  }
  try {
    if (safe(() => hourlyCount(), 0) >= MAX_PER_HOUR) {
      overLimit = true;
    } else {
      tab = safe(() => eventTab(tab, data), tab);
      saveRow(tab, data);
      saved = true;
      safe(() => countSubmission());
      if (tab === "Orders") sendConfirmation = safe(() => reserveConfirmation(data), false);
    }
  } catch (err) {
    console.error("Save failed: " + err);
  } finally {
    safe(() => lock.releaseLock());
  }

  if (overLimit) {
    safe(() => alertLimitOnce());
    return reply(LIMIT);
  }
  if (!saved) return reply({ ok: false, error: "Could not save submission" });

  // 4. Saved. From here on the answer is always "ok"; emails are best effort.
  safe(() => notify(subject, data));
  if (sendConfirmation) safe(() => confirmToCustomer(data));
  return reply(OK);
}

// Visiting the URL in a browser shows this, handy for checking it's deployed.
// With ?event=...&key=... it shows that host's private guest list instead.
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.event || p.key) {
    return safe(() => guestListPage(String(p.event || ""), String(p.key || "")), null) ||
      htmlPage("Something went wrong", "<p>Please try again in a minute.</p>");
  }
  return reply({ ok: true, message: "Undiluted form inbox is running." });
}

/* ---------------------------- helpers ----------------------------- */

/** Run fn; if it throws, log it and return the fallback instead. */
function safe(fn, fallback) {
  try {
    return fn();
  } catch (err) {
    console.error(err);
    return fallback;
  }
}

/** Keep only sensible field names, cap counts and lengths. Key fields always kept. */
function sanitize(raw) {
  const out = {};
  const first = ["name", "email", "order_ref", "plan", "plan_name"];
  const keys = first.filter((k) => k in raw).concat(Object.keys(raw).filter((k) => first.indexOf(k) === -1));
  let n = 0;
  keys.forEach((k) => {
    if (n >= MAX_FIELDS) return;
    if (!/^[a-z][a-z0-9_]{0,39}$/i.test(k)) return; // also drops _subject, _gotcha, __proto__
    const v = raw[k];
    if (v === null || v === undefined || typeof v === "object") return;
    out[k] = String(v).trim().slice(0, MAX_VALUE_LENGTH);
    n++;
  });
  return out;
}

/** Stop visitor text being treated as a spreadsheet formula (e.g. "=IMPORTXML(...)"). */
function asText(v) {
  return typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? "'" + v : v;
}

function saveRow(tabName, data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(tabName) || ss.insertSheet(tabName);
  const row = Object.assign({ received: new Date() }, data);
  // Keep a header row; add new columns automatically when new fields appear.
  let headers = sheet.getLastRow() ? sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0] : [];
  const missing = Object.keys(row).filter((k) => headers.indexOf(k) === -1);
  if (missing.length) {
    headers = headers.concat(missing);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight("bold");
    sheet.setFrozenRows(1);
  }
  sheet.appendRow(headers.map((h) => (row[h] === undefined ? "" : asText(row[h]))));
}

/* ------------------------- hourly limits -------------------------- */
// Counters live in CacheService. They're only changed while holding the lock.

function hourKey(prefix) {
  return prefix + Utilities.formatDate(new Date(), "UTC", "yyyyMMddHH");
}

function hourlyCount() {
  return Number(CacheService.getScriptCache().get(hourKey("count_")) || 0);
}

function countSubmission() {
  const cache = CacheService.getScriptCache();
  const key = hourKey("count_");
  cache.put(key, String(Number(cache.get(key) || 0) + 1), 3600);
}

/** Should this order get a customer confirmation? (Caps: per hour, and one per address per hour.) */
function reserveConfirmation(data) {
  const email = String(data.email || "").toLowerCase();
  if (!EMAIL_RE.test(email) || !PLAN_NAMES[data.plan] || !/^UND-[A-Z0-9]{4,8}$/.test(String(data.order_ref || ""))) return false;
  const cache = CacheService.getScriptCache();
  const key = hourKey("confirms_");
  const count = Number(cache.get(key) || 0);
  const addressKey = "confirmed_" + Utilities.base64EncodeWebSafe(email).slice(0, 200);
  if (count >= CONFIRMS_PER_HOUR || cache.get(addressKey)) return false;
  cache.put(key, String(count + 1), 3600);
  cache.put(addressKey, "1", 3600);
  return true;
}

/** Tell the owner the limit was hit (possible spam). Retries in 5 minutes if sending fails. */
function alertLimitOnce() {
  const cache = CacheService.getScriptCache();
  const key = hourKey("alerted_");
  if (cache.get(key)) return;
  cache.put(key, "trying", 300);
  MailApp.sendEmail(NOTIFY_EMAIL, "Website form limit reached",
    "More than " + MAX_PER_HOUR + " form submissions arrived this hour, so new ones are being refused until the hour is up. " +
    "If this wasn't a busy hour, it may be spam. Check the latest rows in: " + SpreadsheetApp.getActiveSpreadsheet().getUrl());
  cache.put(key, "sent", 3600);
}

/* ----------------------------- emails ----------------------------- */

/** Order details to you. Reply goes straight to the customer. */
function notify(subject, data) {
  const lines = Object.keys(data).map((k) => k.replace(/_/g, " ") + ": " + data[k]);
  const opts = {
    to: NOTIFY_EMAIL,
    subject: subject,
    body: lines.join("\n") + "\n\nSaved to: " + SpreadsheetApp.getActiveSpreadsheet().getUrl(),
  };
  if (EMAIL_RE.test(data.email || "")) opts.replyTo = data.email;
  MailApp.sendEmail(opts);
}

/**
 * "We got your order" email to the customer, from your account (replies come to you).
 * The form address is public, so this email contains NO text typed by the visitor:
 * the plan name comes from PLAN_NAMES and the order ref must match our UND- format.
 */
function confirmToCustomer(data) {
  if (MailApp.getRemainingDailyQuota() <= EMAIL_QUOTA_RESERVE) return;
  const ref = String(data.order_ref);
  const isEvent = String(data.plan).indexOf("event-") === 0;
  const body = [
    "Hello,",
    "",
    "Thanks for choosing Undiluted! We've received your order details.",
    "",
    "Order ref: " + ref,
    "Plan: " + PLAN_NAMES[data.plan],
    "",
    "What happens next:",
    "1. Payment: if you've paid through Square, you'll also get a receipt from Square. " +
      "If you haven't paid yet, we'll email you a secure Square invoice within one business day.",
    "2. Within one business day we'll get in touch to collect your content: " +
      (isEvent ? "photos, event details and anything else you'd like on your page." : "your logo, photos, hours, services and anything else you'd like on your site."),
    "3. You'll get a private preview link to review before anything goes live.",
    "",
    "Questions? Just reply to this email.",
    "",
    "Undiluted",
    "https://undiluted.ca",
  ].join("\n");
  MailApp.sendEmail({
    to: String(data.email).toLowerCase(),
    subject: "We got your order (" + ref + ") - Undiluted",
    body: body,
    name: "Undiluted",
    replyTo: NOTIFY_EMAIL,
  });
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ================================================================== */
/*  CLIENTS TAB: renewal reminders, event pages and guest lists        */
/* ================================================================== */
// One row per client. You fill in: client, email, plan, site, renews_on (websites),
// ends_on (event pages), event_id (event pages, e.g. smith-wedding), status, notes.
// autopay: "yes" once a client is on the yearly Square subscription (Square charges them
// automatically, so their reminder says so instead of sending the subscribe link again).
// Either way, renews_on only moves when you use "Mark selected client renewed".
// The script fills in: host_link, host_key, rsvp_count, sent (what it has already emailed).
// status: blank or "active" = checked daily. "done" / "cancelled" = ignored.

const CLIENT_HEADERS = ["client", "email", "plan", "site", "renews_on", "autopay", "ends_on", "event_id",
  "status", "notes", "host_link", "rsvp_count", "sent", "host_key"];
const EVENT_ID_RE = /^[a-z0-9][a-z0-9-]{1,39}$/;
const DAY_MS = 86400000;

/** Menu in the Sheet (appears when the Sheet is opened). */
function onOpen() {
  SpreadsheetApp.getUi().createMenu("Undiluted")
    .addItem("Mark selected client renewed (+1 year)", "markRenewed")
    .addItem("Mark selected client subscribed (autopay on)", "markSubscribed")
    .addItem("Run daily check now", "dailyCheck")
    .addSeparator()
    .addItem("Set up Clients tab + daily check", "setup")
    .addToUi();
}

/** Run once: makes the Clients tab (or adds missing columns) and the 8am daily trigger. */
function setup() {
  const sh = clientSheet();
  const cols = headerMap(sh);
  const rows = Math.max(sh.getMaxRows() - 1, 1);
  const list = (vals) => SpreadsheetApp.newDataValidation().requireValueInList(vals, true).setAllowInvalid(true).build();
  sh.getRange(2, cols.plan + 1, rows, 1).setDataValidation(list(Object.keys(PLAN_NAMES)));
  sh.getRange(2, cols.status + 1, rows, 1).setDataValidation(list(["active", "done", "cancelled"]));
  sh.getRange(2, cols.renews_on + 1, rows, 1).setNumberFormat("yyyy-mm-dd");
  sh.getRange(2, cols.ends_on + 1, rows, 1).setNumberFormat("yyyy-mm-dd");
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === "dailyCheck")
    .forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("dailyCheck").timeBased().everyDays(1).atHour(8).create();
  safe(() => SpreadsheetApp.getActiveSpreadsheet().toast("Clients tab ready. Daily check runs every morning around 8am."));
}

/** Menu: push the selected client's renews_on forward one year (after they've paid). */
function markRenewed() {
  const ui = SpreadsheetApp.getUi();
  const sh = SpreadsheetApp.getActiveSheet();
  if (sh.getName() !== "Clients") return ui.alert("Open the Clients tab and select the client's row first.");
  const cols = headerMap(sh);
  const range = sh.getActiveRange();
  const done = [];
  for (let r = range.getRow(); r < range.getRow() + range.getNumRows(); r++) {
    if (r < 2) continue;
    const cell = sh.getRange(r, cols.renews_on + 1);
    const d = toDate(cell.getValue());
    if (!d) continue;
    cell.setValue(isoDay(new Date(d.getFullYear() + 1, d.getMonth(), d.getDate()))); // Sheets reads it as a date
    done.push(sh.getRange(r, cols.client + 1).getValue() || "row " + r);
  }
  ui.alert(done.length ? "Renewed for another year: " + done.join(", ") : "No renews_on date found in the selected row(s).");
}

/**
 * Menu: the client signed up to the yearly Square subscription. Square bills on the sign-up day
 * each year, so renews_on becomes one year from today and autopay is set to yes.
 * Use it on the day the subscription shows up in Square.
 */
function markSubscribed() {
  const ui = SpreadsheetApp.getUi();
  const sh = SpreadsheetApp.getActiveSheet();
  if (sh.getName() !== "Clients") return ui.alert("Open the Clients tab and select the client's row first.");
  clientSheet(); // makes sure the autopay column exists
  const cols = headerMap(sh);
  const range = sh.getActiveRange();
  const today = toDate(new Date());
  const next = isoDay(new Date(today.getFullYear() + 1, today.getMonth(), today.getDate()));
  const done = [], skipped = [];
  for (let r = Math.max(range.getRow(), 2); r < range.getRow() + range.getNumRows(); r++) {
    if (!RENEWALS[String(sh.getRange(r, cols.plan + 1).getValue()).trim()]) continue;
    const who = sh.getRange(r, cols.client + 1).getValue() || "row " + r;
    if (/^(yes|y|true|1)$/i.test(String(sh.getRange(r, cols.autopay + 1).getValue()).trim())) {
      skipped.push(who);
      continue;
    }
    const old = toDate(sh.getRange(r, cols.renews_on + 1).getValue());
    sh.getRange(r, cols.autopay + 1).setValue("yes");
    sh.getRange(r, cols.renews_on + 1).setValue(next);
    done.push(who + " (" + (old ? isoDay(old) : "no date") + " -> " + next + ")");
  }
  ui.alert((done.length ? "Autopay on: " + done.join(", ") + "." : "No rows changed.") +
    (skipped.length ? " Already on autopay, left alone: " + skipped.join(", ") + " (use Mark renewed after each yearly charge)." : "") +
    (done.length || skipped.length ? "" : " Select a website client's row (business-basic or business-plus) first."));
}

/**
 * The daily check (runs from the trigger, or the menu). Uses the document lock, not the
 * script lock, so website visitors are never kept waiting while it sends emails.
 * Each email is recorded in "sent" right after it goes, so nothing is sent twice;
 * an email that fails is simply tried again tomorrow.
 */
function dailyCheck() {
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(1000)) return; // another check is already running
  try {
    if (SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Clients")) safe(() => clientSheet());
    const c = readClients();
    const today = toDate(new Date());
    const forYou = [];
    c.rows.forEach((client) => safe(() => checkClient(c, client, today, forYou)));
    if (forYou.length) {
      MailApp.sendEmail(NOTIFY_EMAIL, "Undiluted: " + forYou.length + " client update" + (forYou.length > 1 ? "s" : ""),
        forYou.map((l) => "- " + l).join("\n\n") + "\n\nClients tab: " + SpreadsheetApp.getActiveSpreadsheet().getUrl());
    }
  } finally {
    safe(() => lock.releaseLock());
  }
}

function checkClient(c, client, today, forYou) {
  if (!isActive(client)) return;
  const plan = String(client.get("plan")).trim();
  const name = String(client.get("client")).trim() || "Row " + client.row;
  const email = String(client.get("email")).trim().toLowerCase();
  const hasEmail = EMAIL_RE.test(email);
  const sent = String(client.get("sent")).split(",").map((k) => k.trim()).filter(Boolean);
  const mark = (key) => { sent.push(key); setCell(c, client, "sent", sent.join(", ")); };

  if (RENEWALS[plan]) {
    const due = toDate(client.get("renews_on"));
    if (!due) return;
    const iso = isoDay(due), days = daysBetween(today, due);
    const autopay = /^(yes|y|true|1)$/i.test(String(client.get("autopay")).trim());
    // The renewal links are yearly Square SUBSCRIPTIONS. Each client is sent the link ONCE, ever,
    // so nobody can be talked into subscribing twice. After that, reminders carry no link and,
    // until autopay is set, you're asked to check Square.
    const linkedBefore = sent.some((k) => k === "sublink" || k.indexOf("sublink:") === 0);
    const mode = autopay ? "autopay" : RENEWALS[plan].link && !linkedBefore ? "link" : "invoice";
    const remind = (label) => {
      sendRenewalReminder(client, plan, email, due, days, mode);
      mark(label + ":" + iso);
      if (mode === "link") mark("sublink");
      forYou.push("Reminder sent: " + name + " (" + RENEWALS[plan].name + ") renews " + niceDay(due) + "." + (
        mode === "link" ? " It included the Square subscription link (sent once only). When their subscription shows in " +
          "Square, select their row and use Undiluted -> Mark selected client subscribed." : ""));
      if (mode === "invoice" && linkedBefore && sent.indexOf("subcheck:" + iso) === -1) {
        mark("subcheck:" + iso);
        forYou.push(name + " was sent the subscription link before, but autopay isn't set. Check Square: if they're " +
          "subscribed, use Mark selected client subscribed. If not, send them a Square invoice.");
      }
    };
    const noEmail = () => {
      if (sent.indexOf("noemail:" + iso) !== -1) return;
      mark("noemail:" + iso);
      forYou.push(name + ": renews " + niceDay(due) + " but has no valid email. Remind them yourself.");
    };
    if (days >= 0 && days <= 7 && sent.indexOf("r7:" + iso) === -1) {
      if (!hasEmail) return noEmail();
      remind("r7");
      if (sent.indexOf("r30:" + iso) === -1) mark("r30:" + iso);
    } else if (days > 7 && days <= 30 && sent.indexOf("r30:" + iso) === -1) {
      if (!hasEmail) return noEmail();
      remind("r30");
    } else if (days < 0) {
      // Past due. The date only moves when you click "Mark renewed" (after checking the payment),
      // so a failed or cancelled payment can't quietly push it a year ahead. Reminds you weekly.
      const week = Math.floor((-days - 1) / 7);
      const key = "due:" + iso + (week ? "#" + week : "");
      if (sent.indexOf(key) === -1) {
        mark(key);
        forYou.push((autopay
          ? "Autopay renewal: Square should have charged " + name + " around " + niceDay(due) + ". Check the payment in Square, "
          : "Renewal date passed: " + name + " was due " + niceDay(due) + ". Once they've paid, ") +
          "select their row and use Undiluted -> Mark selected client renewed. If they're not renewing, set status to cancelled." +
          (week ? " (Reminder: " + (-days) + " days past due.)" : ""));
      }
    }
    return;
  }

  if (plan.indexOf("event-") === 0) {
    const ends = toDate(client.get("ends_on"));
    const days = ends ? daysBetween(today, ends) : null;
    if (ends && days < 0) {
      if (sent.indexOf("end:" + isoDay(ends)) === -1) {
        mark("end:" + isoDay(ends));
        forYou.push("Event page ended: " + name + " (" + niceDay(ends) + "). Take the page down, then set status to done.");
      }
      return; // page has ended: no more host emails
    }
    const id = String(client.get("event_id")).trim().toLowerCase();
    // Guest-list link: made once per event, emailed to the host once.
    if (EVENT_ID_RE.test(id) && (c.cols.host_key === undefined || c.cols.host_link === undefined)) {
      if (sent.indexOf("nokeycol") === -1) {
        mark("nokeycol");
        forYou.push("The Clients tab is missing the host_key or host_link column, so guest list links can't be made. Use Undiluted -> Set up Clients tab.");
      }
    } else if (EVENT_ID_RE.test(id)) {
      if (!/^[a-f0-9]{32}$/.test(String(client.get("host_key")))) {
        const key = Utilities.getUuid().replace(/-/g, "");
        setCell(c, client, "host_key", key);
        setCell(c, client, "host_link", WEB_APP_URL + "?event=" + id + "&key=" + key);
        client.set("host_key", key);
      }
      if (hasEmail && sent.indexOf("link:" + id) === -1) {
        sendHostLink(client, email, id);
        mark("link:" + id);
        forYou.push("Guest list link sent to " + name + " (" + id + ").");
      }
    } else if (sent.indexOf("noid") === -1) {
      mark("noid");
      forYou.push(name + ": event page has no event_id yet (e.g. smith-wedding), so RSVPs go to the shared RSVPs tab.");
    }

    if (ends && days <= 14 && hasEmail && sent.indexOf("h14:" + isoDay(ends)) === -1) {
      sendEndingSoon(client, email, ends, EVENT_ID_RE.test(id));
      mark("h14:" + isoDay(ends));
      forYou.push("Heads-up sent: " + name + "'s event page goes offline " + niceDay(ends) + ".");
    }
    if (EVENT_ID_RE.test(id) && hasEmail) {
      const t = eventTotals(id);
      const before = Number(client.get("rsvp_count")) || 0;
      if (t.responses > before) {
        sendRsvpUpdate(client, email, t.responses - before, t);
        setCell(c, client, "rsvp_count", t.responses);
      }
    }
  }
}

/* ------------------------- client emails -------------------------- */
// Only text you typed (client name, site) or fixed wording. Never visitor-typed text.

function greet(client) {
  const n = String(client.get("client")).trim().replace(/[\r\n]+/g, " ").slice(0, 80);
  return n ? "Hello " + n + "," : "Hello,";
}

function clientMail(to, subject, lines) {
  MailApp.sendEmail({ to: to, subject: subject, body: lines.concat(["", "Questions? Just reply to this email.", "",
    "Undiluted", "https://undiluted.ca"]).join("\n"), name: "Undiluted", replyTo: NOTIFY_EMAIL });
}

function sendRenewalReminder(client, plan, email, due, days, mode) {
  const r = RENEWALS[plan];
  const site = String(client.get("site")).trim().replace(/[\r\n]+/g, " ").slice(0, 100);
  clientMail(email, "Your website plan renews " + (days <= 7 ? "soon" : "next month") + " (" + niceDay(due) + ")", [
    greet(client), "",
    "Just a heads-up: your " + r.name + " plan" + (site ? " for " + site : "") + " renews on " + niceDay(due) +
      " at " + r.price + ". That keeps your site online, your domain renewed and your monthly edits included.", "",
    mode === "autopay" ? "You're on automatic yearly renewal, so Square will charge the card on file around then. Nothing to do."
      : mode === "link" ? "You can renew securely through Square any time before then: " + r.link + "\n" +
        "It's a yearly subscription: Square charges " + r.price.replace("/year", "") + " the day you sign up, then once a year on that date. Cancel anytime."
      : "Already on automatic renewal with us? Then there's nothing to do. Otherwise, we'll email you a secure Square invoice before then.", "",
    "Want to change plans or stop? Just reply and let us know. No hidden fees, ever.",
  ]);
}

function sendHostLink(client, email, id) {
  clientMail(email, "Your guest list link", [
    greet(client), "",
    "Your event page is set up to collect RSVPs. Here's your private guest list. It updates as guests reply:", "",
    WEB_APP_URL + "?event=" + id + "&key=" + client.get("host_key"), "",
    "Keep this link to yourself: anyone with it can see your guest list.",
    "We'll also email you a quick count on days new RSVPs come in.",
  ]);
}

function sendEndingSoon(client, email, ends, hasList) {
  clientMail(email, "Your event page goes offline " + niceDay(ends), [
    greet(client), "",
    "Your event page is scheduled to go offline on " + niceDay(ends) + ".",
    hasList ? "If you'd like a copy of your guest list or guestbook messages, open your guest list link before then " +
      "(use your browser's Print or Save as PDF), or reply and we'll send you a spreadsheet." : "",
    "", "Thanks for celebrating with Undiluted!",
  ]);
}

function sendRsvpUpdate(client, email, fresh, t) {
  clientMail(email, fresh + " new " + (fresh === 1 ? "response" : "responses") + " on your event page", [
    greet(client), "",
    "You have " + fresh + " new " + (fresh === 1 ? "response" : "responses") + " since our last update.", "",
    "So far: " + t.people + (t.people === 1 ? " person" : " people") + " coming (" + t.yes + (t.yes === 1 ? " reply" : " replies") + ")" +
      ", " + t.no + " can't make it" + (t.messages ? ", " + t.messages + " guestbook message" + (t.messages === 1 ? "" : "s") : "") + ".", "",
    "See everyone's names and notes here:", WEB_APP_URL + "?event=" + String(client.get("event_id")).trim().toLowerCase() + "&key=" + client.get("host_key"),
  ]);
}

/* ------------------------- RSVP routing --------------------------- */

/** RSVPs/guestbook entries for an active event in the Clients tab go to that event's own tab. */
function eventTab(tab, data) {
  if ((tab !== "RSVPs" && tab !== "Guestbook") || !data.event) return tab;
  const id = String(data.event).trim().toLowerCase();
  if (!EVENT_ID_RE.test(id)) return tab;
  const known = readClients().rows.some((r) => isActive(r) && String(r.get("event_id")).trim().toLowerCase() === id);
  return known ? tab + ": " + id : tab;
}

function tabRecords(name) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh || sh.getLastRow() < 2) return { headers: [], rows: [] };
  const v = sh.getDataRange().getValues();
  const headers = v[0].map(String);
  return { headers: headers, rows: v.slice(1).map((r) => { const o = {}; headers.forEach((h, i) => (o[h] = r[i])); return o; }) };
}

function partySize(r) {
  const n = parseInt(r.guests, 10);
  return n >= 1 ? Math.min(n, 50) : 1;
}
function isComing(r) {
  return String(r.attending === undefined ? "" : r.attending).trim().toLowerCase() !== "no";
}

function eventTotals(id) {
  const rsvps = tabRecords("RSVPs: " + id).rows, book = tabRecords("Guestbook: " + id).rows;
  const yes = rsvps.filter(isComing);
  return {
    yes: yes.length,
    no: rsvps.length - yes.length,
    people: yes.reduce((sum, r) => sum + partySize(r), 0),
    messages: book.length,
    responses: rsvps.length + book.length,
  };
}

/* ------------------------ host guest list ------------------------- */

function esc(v) {
  if (v instanceof Date) v = Utilities.formatDate(v, Session.getScriptTimeZone(), "MMM d, h:mm a");
  return String(v === undefined || v === null ? "" : v).replace(/^'/, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function htmlPage(title, body) {
  return HtmlService.createHtmlOutput(
    '<style>body{font:15px/1.5 system-ui,sans-serif;color:#1d2433;margin:0;padding:24px;max-width:1100px}' +
    'h1{font-size:1.6rem;margin:0 0 4px}h2{margin:28px 0 8px;font-size:1.15rem}.stats{display:flex;gap:12px;flex-wrap:wrap;margin:16px 0}' +
    '.stat{background:#f3f5f9;border-radius:12px;padding:12px 18px}.stat b{display:block;font-size:1.6rem}' +
    '.wrap{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:14px}th,td{text-align:left;padding:8px 10px;border-bottom:1px solid #e4e8ef;vertical-align:top}' +
    'th{background:#f3f5f9;text-transform:capitalize}.no{color:#9aa3b2}.muted{color:#6b7385}button{font:inherit;padding:8px 14px;border-radius:8px;border:1px solid #ccd;background:#fff;cursor:pointer}' +
    '@media print{button{display:none}body{padding:0}}</style>' + body)
    .setTitle(title).addMetaTag("viewport", "width=device-width, initial-scale=1");
}

function recordTable(rec, skip) {
  const cols = ["received"].concat(rec.headers.filter((h) => h !== "received" && skip.indexOf(h) === -1));
  const head = "<tr>" + cols.map((h) => "<th>" + esc(h.replace(/_/g, " ")) + "</th>").join("") + "</tr>";
  const body = rec.rows.slice().reverse().map((r) =>
    "<tr" + (isComing(r) ? "" : ' class="no"') + ">" + cols.map((h) => "<td>" + esc(r[h]) + "</td>").join("") + "</tr>").join("");
  return '<div class="wrap"><table>' + head + body + "</table></div>";
}

function guestListPage(id, key) {
  const notFound = () => htmlPage("Link not found", "<h1>Link not found</h1><p>This guest list link isn't valid. Please check the link in your email, or reply to it and we'll help.</p>");
  id = id.trim().toLowerCase();
  if (!EVENT_ID_RE.test(id) || !/^[a-f0-9]{32}$/.test(key)) return notFound();
  const client = readClients().rows.find((r) =>
    String(r.get("event_id")).trim().toLowerCase() === id && String(r.get("host_key")) === key && String(r.get("status")).trim().toLowerCase() !== "cancelled");
  if (!client) return notFound();
  const t = eventTotals(id);
  const rsvps = tabRecords("RSVPs: " + id), book = tabRecords("Guestbook: " + id);
  const name = String(client.get("client")).trim();
  let body = "<h1>" + esc(name || "Your event") + ": guest list</h1>" +
    '<p class="muted">Updates as guests reply. Newest first. <button onclick="print()">Print / save as PDF</button></p>' +
    '<div class="stats"><div class="stat"><b>' + t.people + "</b>people coming</div>" +
    '<div class="stat"><b>' + t.yes + "</b>replies: yes</div>" +
    '<div class="stat"><b>' + t.no + "</b>can't make it</div>" +
    (t.messages ? '<div class="stat"><b>' + t.messages + "</b>guestbook messages</div>" : "") + "</div>";
  body += rsvps.rows.length ? "<h2>RSVPs</h2>" + recordTable(rsvps, ["event"]) : (book.rows.length ? "" : '<p class="muted">No responses yet. Check back soon!</p>');
  if (book.rows.length) body += "<h2>Guestbook</h2>" + recordTable(book, ["event"]);
  return htmlPage((name || "Event") + " guest list", body);
}

/* --------------------------- sheet bits --------------------------- */

function clientSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName("Clients") || ss.insertSheet("Clients");
  // Existing headers are never moved or renamed (that would put labels over the wrong data).
  // Missing ones are added after the last used column.
  const width = sh.getLastRow() ? sh.getLastColumn() : 0;
  const have = width ? sh.getRange(1, 1, 1, width).getValues()[0].map((h) => String(h).trim().toLowerCase()) : [];
  const missing = CLIENT_HEADERS.filter((h) => have.indexOf(h) === -1);
  if (missing.length) sh.getRange(1, width + 1, 1, missing.length).setValues([missing]);
  sh.getRange(1, 1, 1, width + missing.length).setFontWeight("bold");
  sh.setFrozenRows(1);
  return sh;
}

function headerMap(sh) {
  const cols = {};
  if (!sh.getLastRow()) return cols;
  sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].forEach((h, i) => {
    const k = String(h).trim().toLowerCase();
    if (k && cols[k] === undefined) cols[k] = i;
  });
  return cols;
}

/** Clients rows as objects: client.get("plan"), client.set(...) (memory only), client.row. */
function readClients() {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Clients");
  if (!sh || sh.getLastRow() < 2) return { sh: sh, cols: {}, rows: [] };
  const cols = headerMap(sh);
  const values = sh.getDataRange().getValues();
  const rows = [];
  values.slice(1).forEach((v, i) => {
    if (v.every((x) => x === "" || x === null)) return;
    rows.push({
      row: i + 2,
      get: (k) => (cols[k] === undefined || v[cols[k]] === null ? "" : v[cols[k]]),
      set: (k, val) => { if (cols[k] !== undefined) v[cols[k]] = val; },
    });
  });
  return { sh: sh, cols: cols, rows: rows };
}

function setCell(c, client, key, value) {
  if (c.cols[key] === undefined) return;
  c.sh.getRange(client.row, c.cols[key] + 1).setValue(value);
  client.set(key, value);
}

function isActive(client) {
  const s = String(client.get("status")).trim().toLowerCase();
  return s === "" || s === "active";
}

/* ----------------------------- dates ------------------------------ */

/** Sheets gives date cells as midnight in the SPREADSHEET's time zone; read them in that zone. */
function sheetZone() {
  return safe(() => SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone(), null) || Session.getScriptTimeZone();
}
function toDate(v) {
  if (v instanceof Date && !isNaN(v)) v = Utilities.formatDate(v, sheetZone(), "yyyy-MM-dd");
  const m = String(v || "").trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}
function startOfDay(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
function daysBetween(from, to) { return Math.round((startOfDay(to) - startOfDay(from)) / DAY_MS); }
function isoDay(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
function niceDay(d) {
  return ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][d.getMonth()] +
    " " + d.getDate() + ", " + d.getFullYear();
}
