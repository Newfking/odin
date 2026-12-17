"""Test the Google Sheets form script (setup/google-sheets-form.gs) without Google.

Run from WSL with Windows Chrome installed:  python3 setup/test-form-script.py
Google services are faked, so nothing is saved or emailed. All checks should PASS.
"""
import subprocess, re, os
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + '/'
chrome = "/mnt/c/Program Files/Google/Chrome/Application/chrome.exe"
page = r'''<!DOCTYPE html><html><body><pre id="r"></pre>
<script>
let sent, rows, store, held, quota, hour, lockFails, cachePutFails, mailFails, saveFails, alertFails, emailWhileLocked, tabs, readFails, docBusy, mailFailTo;
function reset() {
  sent = []; rows = []; store = {}; held = false; quota = 1400; hour = "2026121700"; tabs = {};
  lockFails = cachePutFails = mailFails = saveFails = alertFails = readFails = docBusy = false; emailWhileLocked = false; mailFailTo = "";
}
reset();
window.onerror = (m) => { document.getElementById('r').textContent += 'SCRIPT ERROR: ' + m + '\n'; };
var MailApp = {
  sendEmail(o, subj, body) {
    const m = typeof o === 'string' ? { to: o, subject: subj, body } : o;
    if (held) emailWhileLocked = true;
    if (mailFails || (mailFailTo && m.to === mailFailTo)) throw new Error('mail down');
    if (alertFails && m.subject === 'Website form limit reached') throw new Error('quota');
    sent.push(m);
  },
  getRemainingDailyQuota: () => quota,
};
var CacheService = { getScriptCache: () => ({ get: (k) => store[k], put: (k, v) => { if (cachePutFails) throw new Error('cache down'); store[k] = v; } }) };
let zoneUsed = '';
var Utilities = { formatDate: (d, tz, fmt) => { if (fmt !== 'yyyy-MM-dd') return hour; zoneUsed = tz;
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); },
  base64EncodeWebSafe: (s) => btoa(s) };
var LockService = { getScriptLock: () => ({ waitLock() { if (lockFails) throw new Error('timeout'); held = true; }, releaseLock() { held = false; } }),
  getDocumentLock: () => ({ tryLock: () => !docBusy, releaseLock() {} }) };
Object.assign(Utilities, { getUuid: () => crypto.randomUUID() });
var Session = { getScriptTimeZone: () => "America/Toronto" };
var HtmlService = { createHtmlOutput: (html) => ({ html, setTitle() { return this; }, addMetaTag() { return this; } }) };
// A small fake spreadsheet tab that really stores cells.
function mkSheet(name) {
  const data = [];
  const at = (r, c) => { const v = (data[r - 1] || [])[c - 1]; return v === undefined ? "" : v; };
  const sh = { name, data, getName: () => name, getLastRow: () => data.length, getMaxRows: () => 1000, setFrozenRows() {},
    getLastColumn: () => data.reduce((m, r) => Math.max(m, r.length), 0),
    appendRow(r) { if (saveFails) throw new Error('sheet down'); data.push(r.slice()); rows.push({ tab: name, r }); },
    getDataRange() { if (readFails && name === 'Clients') throw new Error('read down'); const w = sh.getLastColumn();
      return { getValues: () => data.map((r) => Array.from({ length: w }, (_, i) => (r[i] === undefined ? "" : r[i]))) }; },
    getRange(r, c, nr = 1, nc = 1) { return {
      getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => at(r + i, c + j))),
      getValue: () => at(r, c),
      setValues(v) { v.forEach((row, i) => row.forEach((x, j) => { while (data.length < r + i) data.push([]); data[r + i - 1][c + j - 1] = x; })); return this; },
      setValue(x) { return this.setValues([[x]]); },
      setFontWeight() { return this; }, setDataValidation() { return this; }, setNumberFormat() { return this; } }; },
    getActiveRange: () => activeRange };
  return sh;
}
let ui = { alerts: [] }, activeSheet = null, activeRange = null;
var SpreadsheetApp = { getActiveSpreadsheet: () => ({ getSheetByName: (n) => tabs[n], insertSheet: (n) => (tabs[n] = mkSheet(n)), getUrl: () => "https://docs.google.com/x",
    getSpreadsheetTimeZone: () => "Sheet/Zone", toast() {} }),
  getUi: () => ({ alert: (m) => ui.alerts.push(m) }), getActiveSheet: () => activeSheet };
var ContentService = { createTextOutput: (t) => ({ setMimeType: () => t }), MimeType: { JSON: 1 } };
</script>
<script src="setup/google-sheets-form.gs"></script>
<script>
const out = [];
let pass = 0, fail = 0;
function check(label, cond, extra) { cond ? pass++ : fail++; out.push((cond ? 'PASS ' : 'FAIL ') + label + (extra ? '  [' + extra + ']' : '')); }
const post = (o) => JSON.parse(doPost({ postData: { contents: typeof o === 'string' ? o : JSON.stringify(o) } }));
const cust = () => sent.filter((m) => m.to !== NOTIFY_EMAIL);
const mine = () => sent.filter((m) => m.to === NOTIFY_EMAIL);
const order = (extra) => Object.assign({ _subject: "New order", order_ref: "UND-ABC123", plan: "business-basic", plan_name: "Website + Basic — $780", name: "Al", email: "al@example.com" }, extra);

reset(); let r = post(order());
check('order saves + ok', r.ok && rows.length === 1 && rows[0].tab === 'Orders');
check('order: you get an email, customer gets confirmation', mine().length === 1 && cust().length === 1);
check('no email sent while holding the lock', !emailWhileLocked);
check('confirmation wording (invoice if not paid)', /we'll email you a secure Square invoice within one business day/.test(cust()[0].body));
reset(); post({ name: "Sam", email: "s@example.com", message: "hi" }); check('contact -> Messages tab, no customer email', rows[0].tab === 'Messages' && cust().length === 0);
reset(); post({ name: "Guest", attending: "yes" }); check('RSVP -> RSVPs tab', rows[0].tab === 'RSVPs');
reset(); post({ name: "Friend", message: "so sorry" }); check('guestbook -> Guestbook tab', rows[0].tab === 'Guestbook');
reset(); r = post({ name: "bot", _gotcha: "x" }); check('spam trap: ok but nothing saved', r.ok && rows.length === 0);
reset(); r = post('not json'); check('bad JSON refused', !r.ok && rows.length === 0);
reset(); r = post([1, 2]); check('array refused', !r.ok && rows.length === 0);
reset(); r = post({ message: "no name" }); check('missing name refused', r.error === 'Missing name' && rows.length === 0);
reset(); post({ name: "=IMPORTXML(1)", email: "x@example.com", message: "+1" }); check('formulas stored as text', rows[0].r.includes("'=IMPORTXML(1)") && rows[0].r.includes("'+1"));
reset(); const big = {}; for (let i = 0; i < 44; i++) big['f' + i] = 'x'; big.name = 'Late'; r = post(big); check('45 fields with name last still saved', r.ok && rows.length === 1);
reset(); post(order({ plan_name: "Pay at http://evil.example", name: "evil.example" })); check('phishing text never reaches customer email', cust().length === 1 && !/evil/.test(cust()[0].subject + cust()[0].body));
reset(); post(order({ order_ref: "pay at evil" })); check('fake order ref: no customer email (you still get it)', cust().length === 0 && mine().length === 1);
reset(); for (let i = 0; i < 5; i++) post(order({ order_ref: "UND-REP00" + i })); check('5 orders same address: 1 confirmation, 5 alerts to you', cust().length === 1 && mine().length === 5);
reset(); for (let i = 0; i < 25; i++) post(order({ order_ref: "UND-B" + String(i).padStart(4, '0'), email: "p" + i + "@example.com" })); check('confirmations capped at 20/hour', cust().length === 20);
reset(); quota = 90; post(order()); check('low quota: no confirmation, you still get yours', cust().length === 0 && mine().length === 1);
reset(); let refused = 0; for (let i = 0; i < 310; i++) if (!post({ name: "g" + i, attending: "yes" }).ok) refused++;
check('310 in an hour: 300 saved, 10 refused, 1 limit alert', rows.length === 300 && refused === 10 && sent.filter((m) => m.subject === 'Website form limit reached').length === 1, rows.length + '/' + refused);
check('lock released after all that', !held);
reset(); alertFails = true; for (let i = 0; i < 301; i++) post({ name: "g" + i });
check('failed alert is retried later (marked "trying" for 5 min)', store[hourKey("alerted_")] === 'trying');
// --- the new rule: once saved, always ok ---
reset(); cachePutFails = true; r = post(order());
check('cache error after save: still ok and you still get the email', r.ok && rows.length === 1 && mine().length === 1);
reset(); mailFails = true; r = post(order());
check('email down after save: still ok, row saved', r.ok && rows.length === 1);
reset(); saveFails = true; r = post(order());
check('sheet down: honest failure, nothing emailed, lock released', !r.ok && sent.length === 0 && !held);
reset(); lockFails = true; r = post(order());
check('lock timeout: "busy, try again", nothing saved', !r.ok && r.error === 'Busy, please try again' && rows.length === 0);

// ================= Clients tab: renewals, event pages, guest lists =================
const day = (n) => { const d = new Date(); return isoDay(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)); };
function clients(list) {
  const sh = tabs.Clients = mkSheet('Clients');
  sh.data.push(CLIENT_HEADERS.slice());
  list.forEach((o) => sh.data.push(CLIENT_HEADERS.map((h) => (o[h] === undefined ? "" : o[h]))));
  return sh;
}
const cell = (row, key) => tabs.Clients.data[row - 1][CLIENT_HEADERS.indexOf(key)];
const to = (addr) => sent.filter((m) => m.to === addr);
const wed = { client: "Sam & Alex", email: "host@example.com", plan: "event-premium", event_id: "smith-wedding", ends_on: day(200) };

reset(); clients([wed]);
post({ name: "G1", attending: "yes", guests: "2", event: "smith-wedding" });
post({ name: "G2", attending: "yes", event: "Smith-Wedding" });
post({ name: "G3", attending: "no", event: "smith-wedding" });
post({ name: "Friend", message: "congrats", event: "smith-wedding" });
post({ name: "G4", attending: "yes", event: "someone-else" });
post({ name: "G5", attending: "yes", event: "../Clients" });
check('event RSVPs go to their own tab', tabs['RSVPs: smith-wedding'] && tabs['RSVPs: smith-wedding'].data.length === 4, Object.keys(tabs).join('|'));
check('event guestbook goes to its own tab', tabs['Guestbook: smith-wedding'] && tabs['Guestbook: smith-wedding'].data.length === 2);
check('unknown or odd event ids go to the shared RSVPs tab', tabs.RSVPs && tabs.RSVPs.data.length === 3);
reset(); clients([Object.assign({}, wed, { status: "cancelled" })]); post({ name: "G", attending: "yes", event: "smith-wedding" });
check('cancelled event: RSVPs go to shared tab', !!tabs.RSVPs && !tabs['RSVPs: smith-wedding']);
reset(); clients([wed]); readFails = true; r = post({ name: "G", attending: "yes", event: "smith-wedding" });
check('Clients tab unreadable: RSVP still saved (shared tab), still ok', r.ok && !!tabs.RSVPs);

reset(); clients([wed]);
post({ name: "EVILNAME http://evil.example", attending: "yes", guests: "3", event: "smith-wedding" });
post({ name: "G2", attending: "no", event: "smith-wedding" });
dailyCheck();
const key = cell(2, 'host_key');
check('host key + link made', /^[a-f0-9]{32}$/.test(key) && cell(2, 'host_link') === WEB_APP_URL + '?event=smith-wedding&key=' + key);
const hostMail = to('host@example.com');
check('host gets link email + RSVP count email', hostMail.length === 2 && /guest list link/i.test(hostMail[0].subject) && /2 new responses/.test(hostMail[1].subject), hostMail.map((m) => m.subject).join('|'));
check('RSVP email counts: 3 people coming, 1 can\'t', /So far: 3 people coming \(1 reply\), 1 can't make it/.test(hostMail[1].body));
check('no guest-typed text in host emails', !hostMail.some((m) => /EVIL|evil/.test(m.subject + m.body)));
const summ = mine().filter((m) => /client update/.test(m.subject));
check('you get one summary email', summ.length === 1 && /Guest list link sent/.test(summ[0].body));
sent = []; dailyCheck();
check('next day, nothing new: no emails at all', sent.length === 0);
post({ name: "G3", attending: "yes", event: "smith-wedding" }); sent = []; dailyCheck();
check('one more RSVP: "1 new response", now 4 people', to('host@example.com').length === 1 && /1 new response/.test(to('host@example.com')[0].subject) && /4 people coming/.test(to('host@example.com')[0].body));

let pg = doGet({ parameter: { event: "smith-wedding", key } });
check('guest list page shows totals and guests', pg.html && /<b>4<\/b>people coming/.test(pg.html) && /G3/.test(pg.html));
const tag = "<" + "script>alert(1)<" + "/script>";
post({ name: tag, attending: "yes", event: "smith-wedding" });
pg = doGet({ parameter: { event: "smith-wedding", key } });
check('script tags in guest names are shown as text', pg.html.indexOf(tag) === -1 && /&lt;script&gt;alert/.test(pg.html));
check('wrong key: link not found', /Link not found/.test(doGet({ parameter: { event: "smith-wedding", key: "0".repeat(32) } }).html));
check('missing key: link not found', /Link not found/.test(doGet({ parameter: { event: "smith-wedding" } }).html));
check('plain visit still says running', JSON.parse(doGet({ parameter: {} })).ok === true && JSON.parse(doGet()).ok === true);

reset(); clients([Object.assign({}, wed, { ends_on: day(10) })]); dailyCheck();
check('event ending in 10 days: host heads-up once', to('host@example.com').filter((m) => /goes offline/.test(m.subject)).length === 1);
sent = []; dailyCheck(); check('heads-up not repeated', to('host@example.com').length === 0);
reset(); clients([Object.assign({}, wed, { ends_on: day(-1) })]); post({ name: "Late", attending: "yes", event: "smith-wedding" }); dailyCheck();
check('event ended: you are told to take it down, host gets nothing', mine().some((m) => /Event page ended/.test(m.body)) && to('host@example.com').length === 0);
sent = []; dailyCheck(); check('take-down note not repeated', mine().length === 0);
reset(); clients([Object.assign({}, wed, { event_id: "" })]); dailyCheck();
check('event with no event_id: you get a one-time note', /no event_id/.test((mine()[0] || {}).body));
sent = []; dailyCheck(); check('no-event_id note not repeated', sent.length === 0);

// Tests below set RENEWALS links themselves, so the real links pasted in the script don't matter.
const realLinks = [RENEWALS['business-basic'].link, RENEWALS['business-plus'].link];
check('renewal links in the script are Square links', realLinks.every((l) => l === "" || /^https:\/\/square\.link\/u\/[A-Za-z0-9]+$/.test(l)));
RENEWALS['business-basic'].link = ""; RENEWALS['business-plus'].link = "";
const basic = { client: "Joe's Cafe", email: "joe@example.com", plan: "business-basic", site: "joescafe.ca", renews_on: day(30) };
reset(); clients([basic]); dailyCheck();
const jm = to('joe@example.com');
check('renewal 30 days out: reminder sent', jm.length === 1 && /renews next month/.test(jm[0].subject) && /\$280\/year/.test(jm[0].body) && /Square invoice/.test(jm[0].body));
check('you get told the reminder went out', /Reminder sent: Joe's Cafe/.test((mine()[0] || {}).body));
sent = []; dailyCheck(); check('30-day reminder not repeated', sent.length === 0);
reset(); clients([Object.assign({}, basic, { renews_on: day(7) })]); RENEWALS['business-basic'].link = "https://square.link/u/TEST"; dailyCheck(); RENEWALS['business-basic'].link = "";
check('7 days out: one reminder with the Square link', to('joe@example.com').length === 1 && /renews soon/.test(to('joe@example.com')[0].subject) && /square\.link\/u\/TEST/.test(to('joe@example.com')[0].body));
sent = []; dailyCheck(); check('7-day reminder not repeated (and no late 30-day one)', sent.length === 0);
reset(); clients([Object.assign({}, basic, { renews_on: day(45) })]); dailyCheck(); check('45 days out: nothing yet', sent.length === 0);
reset(); clients([Object.assign({}, basic, { renews_on: day(-2) })]); dailyCheck();
check('overdue: only you are told, once', to('joe@example.com').length === 0 && /Renewal date passed/.test((mine()[0] || {}).body));
sent = []; dailyCheck(); check('overdue note not repeated', sent.length === 0);
reset(); clients([Object.assign({}, basic, { renews_on: day(30) })]); dailyCheck(); tabs.Clients.data[1][CLIENT_HEADERS.indexOf('renews_on')] = day(30 + 365); sent = []; dailyCheck();
check('after renewal (date moved a year), next year gets fresh reminders', sent.length === 0 && cell(2, 'sent').indexOf('r30:' + day(30)) !== -1);
reset(); clients([Object.assign({}, basic, { renews_on: (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 20, 0, 0, 0); })() })]); dailyCheck();
check('dates typed in the Sheet (real dates) work too', to('joe@example.com').length === 1);
reset(); clients([Object.assign({}, basic, { status: "cancelled" }), Object.assign({}, basic, { status: "done", email: "d@example.com" })]); dailyCheck();
check('cancelled / done clients are skipped', sent.length === 0);
reset(); clients([Object.assign({}, basic, { email: "not an email" })]); dailyCheck();
check('no valid email: you get a one-time note instead', /no valid email/.test((mine()[0] || {}).body)); sent = []; dailyCheck(); check('missing-email note not repeated', sent.length === 0);
reset(); clients([basic, Object.assign({}, basic, { client: "Ann", email: "ann@example.com" })]); mailFailTo = "joe@example.com"; dailyCheck();
check('one email fails: others still sent, failed one retried next day', to('ann@example.com').length === 1 && cell(2, 'sent') === "");
mailFailTo = ""; sent = []; dailyCheck(); check('…and the retry goes out', to('joe@example.com').length === 1 && to('ann@example.com').length === 0);
reset(); clients([basic]); docBusy = true; dailyCheck(); check('check already running: second one does nothing', sent.length === 0);
reset(); dailyCheck(); check('no Clients tab yet: no errors, no emails', sent.length === 0);
reset(); clients([basic]); dailyCheck(); post(order()); check('website orders still work alongside', rows.some((x) => x.tab === 'Orders') && mine().length === 2);

// --- review round: header safety, time zone, missing columns, autopay ---
reset(); tabs.Clients = mkSheet('Clients'); tabs.Clients.data.push(["client", "", "email", "plan"]); tabs.Clients.data.push(["Joe", "x", "joe@example.com", "business-basic"]);
clientSheet(); const hdr = tabs.Clients.data[0];
check('setup never moves existing headers (blank gap kept)', hdr[0] === 'client' && hdr[1] === '' && hdr[2] === 'email' && hdr[3] === 'plan' && hdr.indexOf('renews_on') > 3 && hdr.indexOf('host_key') > 3, hdr.join('|'));
reset(); clients([basic]); dailyCheck(); check('dates are read in the Sheet\'s own time zone', zoneUsed === 'Sheet/Zone');
reset(); { const h = CLIENT_HEADERS.filter((x) => x !== 'host_key' && x !== 'host_link'); const sh = tabs.Clients = mkSheet('Clients'); sh.data.push(h);
  sh.data.push(h.map((k) => (wed[k] === undefined ? "" : wed[k]))); }
dailyCheck(); { const lm = to('host@example.com').find((m) => /guest list link/i.test(m.subject));
  check('missing host_key column: added automatically, link has a real key', lm && /key=[a-f0-9]{32}\b/.test(lm.body), lm && lm.body.match(/key=\S*/)[0]); }
reset(); clients([Object.assign({}, basic, { autopay: "yes" })]); RENEWALS['business-basic'].link = "https://square.link/u/TEST"; dailyCheck(); RENEWALS['business-basic'].link = "";
check('autopay client: reminder says nothing to do, no subscribe link', /Nothing to do/.test(to('joe@example.com')[0].body) && !/square\.link/.test(to('joe@example.com')[0].body));
reset(); clients([Object.assign({}, basic, { autopay: "yes", renews_on: day(-1) })]); dailyCheck();
check('autopay date passed: date NOT moved, you are asked to check Square then Mark renewed', cell(2, 'renews_on') === day(-1) && /Autopay renewal.*Check the payment in Square.*Mark selected client renewed/.test((mine()[0] || {}).body));
sent = []; dailyCheck(); check('autopay: no repeat note the next day', sent.length === 0);
reset(); clients([Object.assign({}, basic, { renews_on: day(-8), sent: "due:" + day(-8) })]); dailyCheck();
check('still unpaid a week later: you get a reminder', /8 days past due/.test((mine()[0] || {}).body));
reset(); clients([Object.assign({}, basic, { renews_on: day(-1), sent: "due:" + day(-1) })]); tabs.Clients.data[1][CLIENT_HEADERS.indexOf('autopay')] = 'yes'; dailyCheck();
check('autopay switched on after the note: no error, no duplicate same week', sent.length === 0);
reset(); clients([basic]); activeSheet = tabs.Clients; activeRange = { getRow: () => 2, getNumRows: () => 1 }; markRenewed();
check('Mark renewed moves the date one year', cell(2, 'renews_on') === (() => { const d = toDate(day(30)); return isoDay(new Date(d.getFullYear() + 1, d.getMonth(), d.getDate())); })() && /Joe's Cafe/.test(ui.alerts.pop()));

// --- subscription links: one per client, Mark subscribed ---
reset(); clients([basic]); RENEWALS['business-basic'].link = "https://square.link/u/TEST"; dailyCheck();
check('30-day reminder includes the subscription link and says when Square charges', /square\.link\/u\/TEST/.test(to('joe@example.com')[0].body) && /charges \$280 the day you sign up/.test(to('joe@example.com')[0].body));
check('you are told to use Mark subscribed', /Mark selected client subscribed/.test((mine()[0] || {}).body));
sent = []; tabs.Clients.data[1][CLIENT_HEADERS.indexOf('renews_on')] = day(5); dailyCheck();
check('7-day reminder after the link: NO link again, you are asked to check Square', to('joe@example.com').length === 1 && !/square\.link/.test(to('joe@example.com')[0].body) && /Already on automatic renewal/.test(to('joe@example.com')[0].body) && mine().some((m) => /sent the subscription link before/.test(m.body)));
reset(); clients([Object.assign({}, basic, { renews_on: day(30), sent: "sublink" })]); dailyCheck();
check('next year, autopay not set: no link, check-Square note', !/square\.link/.test(to('joe@example.com')[0].body) && mine().some((m) => /sent the subscription link before/.test(m.body)));
sent = []; dailyCheck(); check('check-Square note not repeated', sent.length === 0);
reset(); clients([Object.assign({}, basic, { renews_on: day(30), sent: "sublink:2026-01-01" })]); dailyCheck();
check('older-style link marker also counts: no link', !/square\.link/.test(to('joe@example.com')[0].body));
RENEWALS['business-basic'].link = "";
reset(); clients([basic]); activeSheet = tabs.Clients; activeRange = { getRow: () => 2, getNumRows: () => 1 }; markSubscribed();
check('Mark subscribed: autopay yes, next renewal one year from today', cell(2, 'autopay') === 'yes' && cell(2, 'renews_on') === day(0).replace(/^\d{4}/, (y) => String(Number(y) + 1)) && /Autopay on/.test(ui.alerts.pop()));
reset(); clients([Object.assign({}, wed)]); activeSheet = tabs.Clients; activeRange = { getRow: () => 2, getNumRows: () => 1 }; markSubscribed();
check('Mark subscribed ignores event clients', cell(2, 'autopay') === '' && /Select a website client/.test(ui.alerts.pop()));
reset(); clients([Object.assign({}, basic, { autopay: "yes", renews_on: day(170) })]); activeSheet = tabs.Clients; activeRange = { getRow: () => 2, getNumRows: () => 1 }; markSubscribed();
check('Mark subscribed leaves autopay clients alone', cell(2, 'renews_on') === day(170) && /left alone/.test(ui.alerts.pop()));
out.unshift(pass + ' passed, ' + fail + ' failed');
document.getElementById('r').textContent += out.join('\n');
</script></body></html>'''
open(root + '_suite.html', 'w').write(page)
try:
    r = subprocess.run([chrome, '--headless=new', '--disable-gpu', '--allow-file-access-from-files', '--dump-dom',
                        'file://wsl.localhost/Ubuntu' + root + '_suite.html'], capture_output=True, text=True, timeout=120)
    m = re.search(r'<pre id="r">(.*?)</pre>', r.stdout, re.S)
    print(m.group(1).replace('&quot;', '"').replace('&amp;', '&').replace('&gt;', '>') if m else 'NO RESULT')
finally:
    os.remove(root + '_suite.html')
