"""Test the Google Sheets form script (setup/google-sheets-form.gs) without Google.

Run from WSL with Windows Chrome installed:  python3 setup/test-form-script.py
Google services are faked, so nothing is saved or emailed. All checks should PASS.
"""
import subprocess, re, os
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + '/'
chrome = "/mnt/c/Program Files/Google/Chrome/Application/chrome.exe"
page = r'''<!DOCTYPE html><html><body><pre id="r"></pre>
<script>
let sent, rows, store, held, quota, hour, lockFails, cachePutFails, mailFails, saveFails, alertFails, emailWhileLocked;
function reset() {
  sent = []; rows = []; store = {}; held = false; quota = 1400; hour = "2026121700";
  lockFails = cachePutFails = mailFails = saveFails = alertFails = false; emailWhileLocked = false;
}
reset();
window.onerror = (m) => { document.getElementById('r').textContent += 'SCRIPT ERROR: ' + m + '\n'; };
var MailApp = {
  sendEmail(o, subj) {
    const m = typeof o === 'string' ? { to: o, subject: subj } : o;
    if (held) emailWhileLocked = true;
    if (mailFails) throw new Error('mail down');
    if (alertFails && m.subject === 'Website form limit reached') throw new Error('quota');
    sent.push(m);
  },
  getRemainingDailyQuota: () => quota,
};
var CacheService = { getScriptCache: () => ({ get: (k) => store[k], put: (k, v) => { if (cachePutFails) throw new Error('cache down'); store[k] = v; } }) };
var Utilities = { formatDate: () => hour, base64EncodeWebSafe: (s) => btoa(s) };
var LockService = { getScriptLock: () => ({ waitLock() { if (lockFails) throw new Error('timeout'); held = true; }, releaseLock() { held = false; } }) };
const tabs = {};
function mkSheet(name) { return { name, getLastRow: () => 0, getRange: () => ({ setValues() { return { setFontWeight() {} }; }, getValues: () => [[]] }), setFrozenRows() {},
  appendRow: (r) => { if (saveFails) throw new Error('sheet down'); rows.push({ tab: name, r }); }, getLastColumn: () => 0 }; }
var SpreadsheetApp = { getActiveSpreadsheet: () => ({ getSheetByName: (n) => tabs[n], insertSheet: (n) => (tabs[n] = mkSheet(n)), getUrl: () => "https://docs.google.com/x" }) };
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
