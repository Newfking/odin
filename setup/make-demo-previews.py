"""Regenerate the small preview images used on the demo cards (images/demos/*.webp).

Run from WSL with Windows Chrome installed:  python3 setup/make-demo-previews.py
It screenshots every demo listed in js/config.js, shrinks each one to an 800x550
WebP with Chrome, and saves it in images/demos/.
"""
import subprocess, re, os, base64, json, shutil
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + '/'
win_dir = '/mnt/c/Users/Public/demoshots/'
os.makedirs(win_dir, exist_ok=True)
chrome = "/mnt/c/Program Files/Google/Chrome/Application/chrome.exe"
cfg = open(root + 'js/config.js').read()
files = re.findall(r'file: "([^"]+)\.html"', cfg)

# 1. screenshot each demo inside an iframe (so its "Live demo" banner hides itself)
for name in files:
    wrap = root + '_wrap_%s.html' % name
    open(wrap, 'w').write('<!DOCTYPE html><html><body style="margin:0;overflow:hidden">'
                          '<iframe src="templates/%s.html" style="width:1280px;height:880px;border:0;display:block"></iframe></body></html>' % name)
    subprocess.run([chrome, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--virtual-time-budget=6000',
                    '--window-size=1280,880', '--screenshot=C:\\Users\\Public\\demoshots\\%s.png' % name,
                    'file://wsl.localhost/Ubuntu' + root + '_wrap_%s.html' % name],
                   capture_output=True, timeout=120)
    os.remove(wrap)
    print(name, os.path.getsize(win_dir + name + '.png') if os.path.exists(win_dir + name + '.png') else 'MISSING')

# 2. convert PNG -> resized WebP using Chrome's canvas
conv = win_dir + 'convert.html'
open(conv, 'w').write('''<!DOCTYPE html><html><body><script>
const names = %s;
const out = {};
let left = names.length;
names.forEach((n) => {
  const img = new Image();
  img.onload = () => {
    const c = document.createElement("canvas");
    c.width = 800; c.height = 550;
    const x = c.getContext("2d");
    x.imageSmoothingQuality = "high";
    x.drawImage(img, 0, 0, 1280, 880, 0, 0, 800, 550);
    try { out[n] = c.toDataURL("image/webp", 0.8); } catch (e) { out[n] = "ERR " + e; }
    if (--left === 0) document.body.setAttribute("data-out", JSON.stringify(out));
  };
  img.onerror = () => { out[n] = "LOADERR"; if (--left === 0) document.body.setAttribute("data-out", JSON.stringify(out)); };
  img.src = n + ".png";
});
</script></body></html>''' % json.dumps(files))
r = subprocess.run([chrome, '--headless=new', '--disable-gpu', '--allow-file-access-from-files', '--virtual-time-budget=10000',
                    '--dump-dom', 'file:///C:/Users/Public/demoshots/convert.html'], capture_output=True, text=True, timeout=120)
m = re.search(r'data-out="([^"]*)"', r.stdout)
assert m, r.stdout[:500]
out = json.loads(m.group(1).replace('&quot;', '"').replace('&amp;', '&'))
os.makedirs(root + 'images/demos', exist_ok=True)
total = 0
for n, url in out.items():
    if not url.startswith('data:image/webp;base64,'):
        print('FAILED', n, url[:80]); continue
    data = base64.b64decode(url.split(',', 1)[1])
    open(root + 'images/demos/%s.webp' % n, 'wb').write(data)
    total += len(data)
    print('%-12s %5.0f KB' % (n, len(data) / 1024))
print('total %.0f KB' % (total / 1024))
shutil.rmtree(win_dir, ignore_errors=True)
