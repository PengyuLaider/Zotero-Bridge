"""Run the built XPI in a disposable offline Zotero profile. Never use a personal profile."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from zipfile import ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
META = json.loads((ROOT / "src/manifest.json").read_text(encoding="utf8"))
VERSION = META["version"]
PREFS = {
    "extensions.zotero.useDataDir": True,
    "extensions.zoteroWinWordIntegration.skipInstallation": True,
    "extensions.zoteroMacWordIntegration.skipInstallation": True,
    "extensions.zoteroOpenOfficeIntegration.skipInstallation": True,
    "extensions.zotero.firstRun2": False,
    "extensions.zotero.automaticScraperUpdates": False,
    "extensions.zotero.firstRunGuidance": False,
    "extensions.zotero.sync.autoSync": False,
    "extensions.zotero.httpServer.enabled": False,
    "extensions.zotero.checkForUpdates": False,
    "extensions.autoDisableScopes": 0,
    "extensions.update.enabled": False,
    "extensions.logging.enabled": True,
    "app.update.auto": False,
    "app.update.enabled": False,
    "network.proxy.type": 1,
    "network.proxy.http": "127.0.0.1", "network.proxy.http_port": 9,
    "network.proxy.ssl": "127.0.0.1", "network.proxy.ssl_port": 9,
    "extensions.zotero.debug.log": True, "toolkit.telemetry.enabled": False,
}

def metadata(name):
    return json.dumps({
        "manifest_version": 2, "version": "1.0", "name": name,
        "description": "Temporary offline test fixture",
        "applications": {"zotero": {
            "id": name + "@example.org", "update_url": "https://example.org/test.json",
            "strict_min_version": "7.0", "strict_max_version": "11.*"
        }}
    })

def run(exe, case):
    profile = case / "profile"
    data = case / "data"
    ext = profile / "extensions"
    ext.mkdir(parents=True)
    data.mkdir()
    prefs = dict(PREFS, **{"extensions.zotero.dataDir": str(data)})
    (profile / "user.js").write_text("".join(
        f"user_pref({json.dumps(k)}, {json.dumps(v)});\n" for k, v in prefs.items()
    ), encoding="utf8")
    (profile / "check.xpi").write_bytes((ROOT / f"Zotero-Bridge-{VERSION}.xpi").read_bytes())
    with ZipFile(profile / "sample.xpi", "w", ZIP_DEFLATED) as z:
        z.writestr("manifest.json", metadata("sample"))
        z.writestr("bootstrap.js", "function startup(){} function shutdown(){} function install(){} function uninstall(){}")
    plugin = profile / "probe"
    plugin.mkdir()
    (ext / "probe@example.org").write_text(str(plugin), encoding="utf8")
    (plugin / "manifest.json").write_text(metadata("probe"), encoding="utf8")
    (plugin / "bootstrap.js").write_bytes((ROOT / "tests/host.js").read_bytes())
    env = dict(os.environ, MOZ_HEADLESS="1", MOZ_HEADLESS_WIDTH="1280", MOZ_HEADLESS_HEIGHT="900",
               MOZ_CRASHREPORTER_DISABLE="1", MOZ_NO_REMOTE="1", TEMP=str(case), TMP=str(case), TMPDIR=str(case))
    flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    with (case / "runtime.log").open("wb") as stream:
        p = subprocess.Popen([str(exe), "-headless", "-no-remote", "-offline",
                              "-profile", str(profile), "-datadir", str(data), "-ZoteroDebugText"],
                             env=env, cwd=case, stdout=stream, stderr=stream, creationflags=flags)
        try:
            p.wait(timeout=78)
        except subprocess.TimeoutExpired:
            p.terminate()
            p.wait(timeout=10)
    result = profile / "result.json"
    if result.exists():
        report = json.loads(result.read_text(encoding="utf8"))
        print(json.dumps(report, ensure_ascii=False, indent=2), flush=True)
        if report.get("passed") and report.get("build") == VERSION and not p.returncode:
            return
    else:
        lines = (case / "runtime.log").read_text(encoding="utf8", errors="replace").splitlines()
        print("\n".join(line[:260] for line in lines if "Error:" in line or 'probe@' in line)[-1300:])
    raise RuntimeError("Zotero test failed, exit status " + str(p.returncode))

if __name__ == "__main__":
    exe = Path(sys.argv[1]).resolve(strict=True)
    if len(sys.argv) > 2:
        case = Path(tempfile.mkdtemp(prefix="bridge-", dir=sys.argv[2]))
        print(case, flush=True)
        run(exe, case)
    else:
        with tempfile.TemporaryDirectory(prefix="bridge-", dir=Path(tempfile.gettempdir()).resolve()) as name:
            run(exe, Path(name))
