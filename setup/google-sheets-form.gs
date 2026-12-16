/**
 * Undiluted — form inbox using Google Sheets + Gmail (Google Workspace).
 *
 * Receives orders, contact messages and RSVPs from the website, then:
 *   1. adds a row to this spreadsheet (tabs: Orders, Messages, RSVPs, Guestbook)
 *   2. emails the details to NOTIFY_EMAIL (Reply goes to the customer)
 *
 * SETUP (about 5 minutes):
 *   1. Create a new Google Sheet (signed in as admin@undiluted.ca), e.g. "Undiluted Orders".
 *   2. Extensions -> Apps Script. Delete what's there, paste this whole file, click Save.
 *   3. Deploy -> New deployment -> type "Web app".
 *        Execute as: Me      Who has access: Anyone
 *      Click Deploy, allow the permissions, and copy the Web app URL
 *      (looks like https://script.google.com/macros/s/AKfy.../exec).
 *   4. Paste that URL into formEndpoint in js/config.js.
 *
 * If you edit this script later: Deploy -> Manage deployments -> edit (pencil)
 * -> Version: New version -> Deploy. The URL stays the same.
 */

const NOTIFY_EMAIL = "admin@undiluted.ca";

function doPost(e) {
  try {
    const data = JSON.parse((e && e.postData && e.postData.contents) || "{}");

    // Spam trap: real visitors never fill the hidden _gotcha field.
    if (data._gotcha) return reply({ ok: true });
    delete data._gotcha;

    const subject = String(data._subject || "New website submission");
    delete data._subject;

    const tab = data.order_ref ? "Orders"
      : data.attending !== undefined || data.guests !== undefined ? "RSVPs"
      : data.message !== undefined && data.email === undefined ? "Guestbook"
      : "Messages";

    saveRow(tab, data);
    notify(subject, data);
    return reply({ ok: true });
  } catch (err) {
    return reply({ ok: false, error: String(err) });
  }
}

// Visiting the URL in a browser shows this, handy for checking it's deployed.
function doGet() {
  return reply({ ok: true, message: "Undiluted form inbox is running." });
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
  sheet.appendRow(headers.map((h) => (row[h] === undefined ? "" : row[h])));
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

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
