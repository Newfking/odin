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
 */

const NOTIFY_EMAIL = "admin@undiluted.ca";

// Abuse limits: the web app is public, so keep junk out.
const MAX_FIELDS = 40;            // fields per submission
const MAX_VALUE_LENGTH = 5000;    // characters per field
const MAX_PER_HOUR = 300;         // valid submissions per hour, all visitors combined

function doPost(e) {
  try {
    let raw;
    try {
      raw = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    } catch (_) {
      return reply({ ok: false, error: "Bad request" });
    }
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return reply({ ok: false, error: "Bad request" });

    // Spam trap: real visitors never fill the hidden _gotcha field.
    if (raw._gotcha) return reply({ ok: true });

    const subject = clean(raw._subject || "New website submission").replace(/[\r\n]+/g, " ").slice(0, 150);
    const data = sanitize(raw);
    // Every real form (orders, contact, RSVPs, guestbook) sends a name.
    if (!data.name) return reply({ ok: false, error: "Missing name" });

    const tab = data.order_ref ? "Orders"
      : data.attending !== undefined || data.guests !== undefined ? "RSVPs"
      : data.message !== undefined && data.email === undefined ? "Guestbook"
      : "Messages";

    // Quick check first, so a flood of refused requests never queues up
    // behind real ones waiting to save.
    const LIMIT_MSG = { ok: false, error: "Too many submissions, try again later" };
    if (hourlyCount() >= MAX_PER_HOUR) {
      alertLimitOnce();
      return reply(LIMIT_MSG);
    }

    // One submission at a time, so two arriving together can't clash over
    // the header row, the same new tab, or the hourly count.
    const lock = LockService.getScriptLock();
    // Up to 10s: long enough for a burst of RSVPs, short enough that the
    // whole request (wait + save + emails) finishes well before the website
    // gives up at 45s.
    lock.waitLock(10000);
    let overLimit = false;
    let confirmOk = false;
    try {
      // Check again, save and count while holding the lock, so a burst of
      // requests can't all slip past the limit at once. Only quick work in here.
      if (hourlyCount() >= MAX_PER_HOUR) {
        overLimit = true;
      } else {
        saveRow(tab, data);
        countSubmission(); // only saved submissions count toward the limit
        if (tab === "Orders") confirmOk = reserveConfirmation(data);
      }
    } finally {
      lock.releaseLock();
    }
    if (overLimit) {
      alertLimitOnce(); // emailing happens after the lock is released
      return reply(LIMIT_MSG);
    }

    // The row is saved. An email problem (e.g. daily quota) must not
    // make the visitor think their order failed.
    try {
      notify(subject, data);
    } catch (mailErr) {
      console.error("Email failed: " + mailErr);
    }
    // Orders also get a "we got it" email sent to the customer.
    if (confirmOk) {
      try {
        confirmToCustomer(data);
      } catch (mailErr) {
        console.error("Customer confirmation failed: " + mailErr);
      }
    }
    return reply({ ok: true });
  } catch (err) {
    console.error(err);
    return reply({ ok: false, error: "Could not save submission" });
  }
}

// Visiting the URL in a browser shows this, handy for checking it's deployed.
function doGet() {
  return reply({ ok: true, message: "Undiluted form inbox is running." });
}

/** Keep only sensible field names, cap counts and lengths. */
function sanitize(raw) {
  const out = {};
  let n = 0;
  // Key fields first, so the field cap can never drop them.
  const first = ["name", "email", "order_ref", "plan_name"];
  const keys = first.filter((k) => k in raw).concat(Object.keys(raw).filter((k) => first.indexOf(k) === -1));
  keys.forEach((k) => {
    if (n >= MAX_FIELDS) return;
    if (k.charAt(0) === "_" || !/^[a-z][a-z0-9_]{0,39}$/i.test(k)) return;
    const v = raw[k];
    if (v === null || v === undefined || typeof v === "object") return;
    out[k] = clean(v).slice(0, MAX_VALUE_LENGTH);
    n++;
  });
  return out;
}

function clean(v) {
  return String(v).trim();
}

/**
 * Stop visitor text being treated as a spreadsheet formula
 * (e.g. "=IMPORTXML(...)" or "=HYPERLINK(...)"). A leading apostrophe
 * makes Sheets store it as plain text.
 */
function asText(v) {
  if (typeof v !== "string") return v;
  return /^[=+\-@\t\r]/.test(v) ? "'" + v : v;
}

function rateKey() {
  return "count_" + Utilities.formatDate(new Date(), "UTC", "yyyyMMddHH");
}

// hourlyCount is also read once before the lock as a quick filter;
// the check that counts is the one made while holding the lock.
function hourlyCount() {
  return Number(CacheService.getScriptCache().get(rateKey()) || 0);
}

// Tell the owner once per hour that the limit was hit (possible spam attack).
// If sending fails (e.g. the daily email quota ran out), try again in 5 minutes.
function alertLimitOnce() {
  const cache = CacheService.getScriptCache();
  const key = "alerted_" + rateKey();
  if (cache.get(key)) return;
  cache.put(key, "trying", 300); // stops parallel requests all sending at once
  try {
    MailApp.sendEmail(NOTIFY_EMAIL, "Website form limit reached",
      "More than " + MAX_PER_HOUR + " form submissions arrived this hour, so new ones are being refused until the hour is up. " +
      "If this wasn't a busy hour, it may be spam. Check the latest rows in: " + SpreadsheetApp.getActiveSpreadsheet().getUrl());
    cache.put(key, "sent", 3600);
  } catch (err) {
    console.error("Limit alert email failed, will retry: " + err);
  }
}

function countSubmission() {
  const cache = CacheService.getScriptCache();
  const key = rateKey();
  cache.put(key, String(Number(cache.get(key) || 0) + 1), 3600);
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

function notify(subject, data) {
  const lines = Object.keys(data).map((k) => k.replace(/_/g, " ") + ": " + data[k]);
  const opts = {
    to: NOTIFY_EMAIL,
    subject: subject,
    body: lines.join("\n") + "\n\nSaved to: " + SpreadsheetApp.getActiveSpreadsheet().getUrl(),
  };
  if (data.email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(data.email)) opts.replyTo = data.email;
  MailApp.sendEmail(opts);
}

/**
 * Friendly confirmation to the customer, from your account. Replies come to you.
 * The form address is public, so this email contains NO text typed by the visitor:
 * the plan name comes from the list below, and the order ref must look like ours.
 * Limits stop it being used to flood someone's inbox or use up your email quota.
 */
const PLAN_NAMES = {
  "business-basic": "Website + Basic",
  "business-plus": "Website + Plus",
  "event-basic": "Event Page",
  "event-premium": "Event Plus",
};
const CONFIRMS_PER_HOUR = 20;     // customer confirmations per hour, all customers
const EMAIL_QUOTA_RESERVE = 100;  // always keep this many daily emails for your own order alerts

/** Decide whether this order gets a confirmation. Called while holding the lock,
 *  so the caps can't be beaten by many requests arriving at once. */
function reserveConfirmation(data) {
  const email = String(data.email || "").toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !PLAN_NAMES[data.plan] || !/^UND-[A-Z0-9]{4,8}$/.test(String(data.order_ref || ""))) return false;
  const cache = CacheService.getScriptCache();
  const hourKey = "confirms_" + rateKey();
  const sentThisHour = Number(cache.get(hourKey) || 0);
  const perAddressKey = "confirmed_" + Utilities.base64EncodeWebSafe(email).slice(0, 200);
  if (sentThisHour >= CONFIRMS_PER_HOUR) return false;   // burst of orders: skip, you still get yours
  if (cache.get(perAddressKey)) return false;            // one confirmation per address per hour
  cache.put(hourKey, String(sentThisHour + 1), 3600);
  cache.put(perAddressKey, "1", 3600);
  return true;
}

function confirmToCustomer(data) {
  if (MailApp.getRemainingDailyQuota() <= EMAIL_QUOTA_RESERVE) return;
  const email = String(data.email || "").toLowerCase();
  const plan = PLAN_NAMES[data.plan];
  const ref = String(data.order_ref || "");

  const isEvent = String(data.plan).indexOf("event-") === 0;
  const body = [
    "Hello,",
    "",
    "Thanks for choosing Undiluted! We've received your order details.",
    "",
    "Order ref: " + ref,
    "Plan: " + plan,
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
    to: email,
    subject: "We got your order (" + ref + ") - Undiluted",
    body: body,
    name: "Undiluted",
    replyTo: NOTIFY_EMAIL,
  });
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
