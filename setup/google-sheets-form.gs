/**
 * Undiluted — form inbox using Google Sheets + Gmail (Google Workspace).
 *
 * Receives orders, contact messages and RSVPs from the website, then:
 *   1. adds a row to this spreadsheet (tabs: Orders, Messages, RSVPs, Guestbook)
 *   2. emails the details to NOTIFY_EMAIL (Reply goes to the customer)
 *   3. for orders, emails the customer a "we got your order" confirmation
 *
 * SETUP (about 5 minutes):
 *   1. Create a new Google Sheet (signed in as admin@undiluted.ca), e.g. "Undiluted Orders".
 *   2. Extensions -> Apps Script. Delete what's there, paste this whole file, click Save.
 *   3. Pick "doGet" in the function list and click Run once to approve permissions.
 *   4. Deploy -> New deployment -> type "Web app".
 *        Execute as: Me      Who has access: Anyone
 *      Click Deploy and copy the Web app URL (ends in /exec).
 *   5. Paste that URL into formEndpoint in js/config.js.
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
function doGet() {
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
