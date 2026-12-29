"""Reproducible XPI. Only include reviewed plugin files."""
import hashlib
import json
import os
from pathlib import Path
import zipfile
import subprocess
import xml.etree.ElementTree as ET

root = Path(__file__).resolve().parent
src = root / 'src'
meta = json.loads((src / 'manifest.json').read_text(encoding='utf-8'))
app = meta['applications']['zotero']
repo = 'https://github.com/PengyuLaider/Zotero-Bridge'
node_bin = os.environ.get('NODE_BIN', 'node')
if not app.get('update_url') or app['update_url'] != 'https://raw.githubusercontent.com/PengyuLaider/Zotero-Bridge/main/update.json':
    raise ValueError('Zotero requires a reachable applications.zotero.update_url')
if (app['strict_min_version'], app['strict_max_version']) != ('7.0', '11.*'):
    raise ValueError('Run the host compatibility matrix before changing support')
ET.fromstring('<root xmlns:html="http://www.w3.org/1999/xhtml">' + (src / 'preferences.xhtml').read_text(encoding='utf8') + '</root>')
for script in ('bootstrap.js', 'hostshare.js', 'library.js', 'panel.js', 'prefs.js', 'qrcode.js', 'settings.js'):
    subprocess.run([node_bin, '--check', 'src/' + script], cwd=root, check=True)
subprocess.run([node_bin, 'test.cjs'], cwd=root, check=True)
out = root / ('Zotero-Bridge-' + meta['version'] + '.xpi')
names = ['manifest.json', 'bootstrap.js', 'icon.svg', 'icon-48.png', 'icon-96.png', 'preferences.xhtml', 'prefs.js', 'webdav_host.py']
payload = {n: (src / n).read_bytes() for n in names if n != 'webdav_host.py'}
payload['webdav_host.py'] = (root / 'server' / 'webdav_host.py').read_bytes()
payload['bootstrap.js'] += (
    b'\n' + (src / 'settings.js').read_bytes() +
    b'\n' + (src / 'qrcode.js').read_bytes() +
    b'\n' + (src / 'library.js').read_bytes() +
    b'\n' + (src / 'hostshare.js').read_bytes() +
    b'\n' + (src / 'panel.js').read_bytes()
)
subprocess.run([node_bin, '--check'], input=payload['bootstrap.js'], check=True)
with zipfile.ZipFile(out, 'w') as z:
    for name in names:
        entry_info = zipfile.ZipInfo(name, (2026, 12, 14, 0, 0, 0))
        # Match the macOS artifact byte-for-byte when building on Windows.
        entry_info.create_system = 3
        z.writestr(entry_info, payload[name], compress_type=zipfile.ZIP_DEFLATED)
with zipfile.ZipFile(out) as z:
    assert z.testzip() is None and z.namelist() == names
    assert all(z.read(n) == payload[n] for n in names)
entry = {'version':meta['version'], 'update_link':f"{repo}/releases/download/v{meta['version']}/{out.name}",
         'update_hash':'sha512:' + hashlib.sha512(out.read_bytes()).hexdigest(),
         'applications':{'zotero':{k:app[k] for k in ('strict_min_version','strict_max_version')}}}
feed = {'addons':{app['id']:{'updates':[entry]}}}
(root / 'update.json').write_bytes((json.dumps(feed,indent=2)+'\n').encode())
print(out.name, out.stat().st_size, 'bytes', hashlib.sha256(out.read_bytes()).hexdigest())
