"""Reproducible XPI. Only include reviewed plugin files."""
import hashlib
import json
from pathlib import Path
import zipfile
import subprocess

root = Path(__file__).resolve().parent
src = root / 'src'
meta = json.loads((src / 'manifest.json').read_text(encoding='utf-8'))
for script in ('bootstrap.js', 'panel.js'):
    subprocess.run(['node', '--check', 'src/' + script], cwd=root, check=True)
subprocess.run(['node', 'test.cjs'], cwd=root, check=True)
out = root / ('Zotero-Bridge-' + meta['version'] + '.xpi')
names = ['manifest.json', 'bootstrap.js', 'icon.svg', 'icon-48.png', 'icon-96.png']
payload = {n: (src / n).read_bytes() for n in names}
payload['bootstrap.js'] += b'\n' + (src / 'panel.js').read_bytes()
with zipfile.ZipFile(out, 'w') as z:
    for name in names:
        z.writestr(zipfile.ZipInfo(name, (2026, 12, 14, 0, 0, 0)),
                   payload[name], compress_type=zipfile.ZIP_DEFLATED)
with zipfile.ZipFile(out) as z:
    assert z.testzip() is None and z.namelist() == names
    assert all(z.read(n) == payload[n] for n in names)
print(out.name, out.stat().st_size, 'bytes', hashlib.sha256(out.read_bytes()).hexdigest())
