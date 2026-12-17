"""Make or update a client's editable QR link:  undiluted.ca/go/<name>  ->  their site.

    python3 setup/qr-link.py joescafe https://joescafe.ca
    python3 setup/qr-link.py joescafe https://joescafe.ca/menu     (repoint it later; same QR code)
    python3 setup/qr-link.py --list

Then commit and push. Make the QR code ONCE at undiluted.ca/qr-code-generator.html for
https://undiluted.ca/go/<name> and print it. To change where it goes, run this again: the
printed code keeps working.
"""
import html, os, re, sys
from urllib.parse import urlparse

GO = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "go")

PAGE = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Opening {host}…</title>
<meta http-equiv="refresh" content="0; url={attr}">
<script>location.replace({js});</script>
<style>body{{font:16px/1.5 system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;margin:0;color:#333}}a{{color:#0a58ca}}</style>
</head>
<body>
<p>Opening <a href="{attr}">{host}</a>…</p>
<!-- target: {attr} -->
</body>
</html>
"""

def main(argv):
    if argv[:1] == ["--list"]:
        for f in sorted(os.listdir(GO)) if os.path.isdir(GO) else []:
            if f.endswith(".html"):
                m = re.search(r"<!-- target: (.*?) -->", open(os.path.join(GO, f)).read())
                print("https://undiluted.ca/go/%-20s -> %s" % (f[:-5], html.unescape(m.group(1)) if m else "?"))
        return 0
    if len(argv) != 2:
        print(__doc__)
        return 1
    name, url = argv[0].strip().lower(), argv[1].strip()
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{1,39}", name):
        print("Name: 2-40 letters, numbers or dashes, e.g. joescafe or joes-cafe")
        return 1
    u = urlparse(url)
    if u.scheme not in ("https", "http") or not u.netloc or any(c in url for c in " \"'<>\\\n\r"):
        print("Link must be a full web address, e.g. https://joescafe.ca")
        return 1
    os.makedirs(GO, exist_ok=True)
    path = os.path.join(GO, name + ".html")
    existed = os.path.exists(path)
    page = PAGE.format(host=html.escape(u.netloc), attr=html.escape(url, quote=True),
                       js='"' + url.replace("\\", "\\\\").replace('"', '\\"').replace("</", "<\\/") + '"')
    open(path, "w").write(page)
    print(("Updated" if existed else "Created") + ": https://undiluted.ca/go/" + name + "  ->  " + url)
    if not existed:
        print("Next: commit + push, then make the QR code for https://undiluted.ca/go/" + name)
    return 0

if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
