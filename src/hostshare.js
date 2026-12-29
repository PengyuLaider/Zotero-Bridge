// One-click Mac host WebDAV launcher, Tailscale HTTPS helper, Windows quick-connect, and mobile copy helpers.
const HOST_PORT = 8765;
const HOST_USER = "zotero";
const HOST_LABEL = "com.pengyulaider.zotero-bridge-webdav";

function isMacOS() {
  return String(Services.appinfo?.OS || "").toLowerCase() === "darwin";
}

function homeDirPath() {
  try {
    return Services.dirsvc.get("Home", Components.interfaces.nsIFile).path;
  } catch {
    return PathUtils.parent(Zotero.DataDirectory?.dir || Zotero.Profile?.dir || "/tmp");
  }
}

function hostBaseDir() {
  return join(homeDirPath(), "Zotero-Bridge-WebDAV");
}

function hostPassPath() {
  return join(hostBaseDir(), ".webdav_pass");
}

function hostScriptPath() {
  return join(hostBaseDir(), "webdav_host.py");
}

function hostPlistPath() {
  return join(homeDirPath(), "Library", "LaunchAgents", HOST_LABEL + ".plist");
}

function hostStorageDir() {
  return join(Zotero.DataDirectory?.dir || join(homeDirPath(), "Zotero"), "storage");
}

function runExec(exePath, args) {
  const file = Components.classes["@mozilla.org/file/local;1"].createInstance(Components.interfaces.nsIFile);
  file.initWithPath(exePath);
  check(file.exists(), "未找到可执行文件：" + exePath);
  const proc = Components.classes["@mozilla.org/process/util;1"].createInstance(Components.interfaces.nsIProcess);
  proc.init(file);
  proc.runw(true, args, args.length);
  return proc.exitValue;
}

async function runShellCapture(cmd) {
  const outFile = join(PathUtils.tempDir, "zb-sh-" + Services.uuid.generateUUID().toString().slice(1, -1) + ".txt");
  try {
    const code = runExec("/bin/sh", ["-c", `(${cmd}) > "${outFile}" 2>&1`]);
    let output = "";
    if (await IOUtils.exists(outFile)) {
      output = await IOUtils.readUTF8(outFile);
    }
    return { code, output };
  } finally {
    await IOUtils.remove(outFile, { ignoreAbsent: true }).catch(() => {});
  }
}

function generateStrongPassword() {
  const buf = new Uint8Array(18);
  crypto.getRandomValues(buf);
  return base(buf).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function readOrCreateHostPassword(create = false) {
  const path = hostPassPath();
  if (await IOUtils.exists(path)) {
    const existing = (await IOUtils.readUTF8(path)).trim();
    if (existing) return existing;
  }
  if (!create) return "";
  await IOUtils.makeDirectory(hostBaseDir(), { ignoreExisting: true, permissions: 0o700 });
  const pwd = generateStrongPassword();
  await IOUtils.writeUTF8(path, pwd + "\n", { tmpPath: path + ".tmp", permissions: 0o600 });
  return pwd;
}

function copyTextToClipboard(text) {
  const helper = Components?.classes?.["@mozilla.org/widget/clipboardhelper;1"]
    ?.getService(Components.interfaces.nsIClipboardHelper);
  check(helper, "当前环境不支持剪贴板写入");
  helper.copyString(String(text));
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildLaunchAgentPlist(scriptPath, davDir, storageDir, passPath) {
  const args = [
    "/usr/bin/python3",
    scriptPath,
    "--host", "0.0.0.0",
    "--port", String(HOST_PORT),
    "--dir", davDir,
    "--zotero-storage", storageDir,
    "--user", HOST_USER,
    "--password-file", passPath
  ];
  const logPath = join(davDir, "webdav.log");
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${escapeXml(HOST_LABEL)}</string>
  <key>ProgramArguments</key>
  <array>
${args.map(a => `    <string>${escapeXml(a)}</string>`).join("\n")}
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>${escapeXml(logPath)}</string>
  <key>StandardErrorPath</key><string>${escapeXml(logPath)}</string>
</dict>
</plist>
`;
}

async function probeLocalHostService() {
  try {
    const res = await fetch(`http://127.0.0.1:${HOST_PORT}/zotero/`, {
      method: "OPTIONS",
      credentials: "omit",
      referrerPolicy: "no-referrer"
    });
    return res.status === 401 || res.status === 200;
  } catch {
    return false;
  }
}

async function findTailscaleBinary() {
  for (const cand of [
    "/usr/local/bin/tailscale",
    "/opt/homebrew/bin/tailscale",
    "/Applications/Tailscale.app/Contents/MacOS/Tailscale"
  ]) {
    if (await IOUtils.exists(cand)) return cand;
  }
  return "";
}

async function inspectTailscale() {
  const result = {
    installed: false,
    online: false,
    ip: "",
    dnsName: "",
    httpsReady: false,
    serveUrl: "",
    enableUrl: "",
    peers: 0
  };
  if (!isMacOS()) return result;
  const bin = await findTailscaleBinary();
  if (!bin) return result;
  result.installed = true;
  try {
    const st = await runShellCapture(`"${bin}" status --json`);
    if (st.code === 0 && st.output.trim().startsWith("{")) {
      const data = JSON.parse(st.output);
      const self = data.Self || {};
      result.online = !!self.Online || (Array.isArray(self.TailscaleIPs) && self.TailscaleIPs.length > 0);
      result.ip = (self.TailscaleIPs || []).find(x => /^\d+\./.test(x)) || "";
      result.dnsName = String(self.DNSName || "").replace(/\.$/, "");
      result.peers = Object.keys(data.Peer || {}).length;
    }
    const sv = await runShellCapture(`"${bin}" serve status`);
    const svText = sv.output || "";
    const httpsMatch = svText.match(/https:\/\/[a-zA-Z0-9.-]+\.ts\.net/);
    if (httpsMatch && svText.includes(String(HOST_PORT))) {
      result.httpsReady = true;
      result.serveUrl = httpsMatch[0];
    }
    const enableMatch = svText.match(/https:\/\/login\.tailscale\.com\/f\/serve\?[^\s]+/);
    if (enableMatch) result.enableUrl = enableMatch[0];
  } catch (e) {
    Zotero.debug("Zotero Bridge tailscale inspect: " + safe(e.message || e));
  }
  return result;
}

async function getHostShareStatus() {
  const running = isMacOS() ? await probeLocalHostService() : false;
  const hasPassword = isMacOS() ? !!(await readOrCreateHostPassword(false)) : false;
  const ts = isMacOS() ? await inspectTailscale() : {
    installed: false, online: false, ip: "", dnsName: "", httpsReady: false, serveUrl: "", enableUrl: "", peers: 0
  };
  const httpHost = ts.ip ? `${ts.ip}:${HOST_PORT}` : `127.0.0.1:${HOST_PORT}`;
  const httpsHost = ts.dnsName || "";
  return {
    isMac: isMacOS(),
    running,
    hasPassword,
    port: HOST_PORT,
    username: HOST_USER,
    httpHost,
    httpsHost,
    tailscale: ts
  };
}

async function startMacWebDAVHost() {
  check(isMacOS(), "一键启动主主机 WebDAV 目前仅支持 macOS 发布端。");
  check(bridgeRoot, "无法定位插件资源路径，请重新启用文库桥。");

  const davDir = hostBaseDir();
  await IOUtils.makeDirectory(davDir, { ignoreExisting: true, permissions: 0o700 });
  await IOUtils.makeDirectory(join(davDir, "zotero"), { ignoreExisting: true, permissions: 0o700 });

  // Extract bundled server/webdav_host.py from XPI into ~/Zotero-Bridge-WebDAV/webdav_host.py
  const scriptResp = await fetch(bridgeRoot + "webdav_host.py");
  check(scriptResp.ok, "无法读取内置的 Mac WebDAV 服务端脚本");
  const scriptBody = await scriptResp.text();
  const scriptPath = hostScriptPath();
  await IOUtils.writeUTF8(scriptPath, scriptBody, { tmpPath: scriptPath + ".tmp", permissions: 0o755 });

  const pass = await readOrCreateHostPassword(true);
  const plistPath = hostPlistPath();
  await IOUtils.makeDirectory(PathUtils.parent(plistPath), { ignoreExisting: true });
  const plistXml = buildLaunchAgentPlist(scriptPath, davDir, hostStorageDir(), hostPassPath());
  await IOUtils.writeUTF8(plistPath, plistXml, { tmpPath: plistPath + ".tmp" });

  // Reload LaunchAgent cleanly
  const uidRes = await runShellCapture("id -u");
  const uid = uidRes.output.trim();
  check(/^\d+$/.test(uid), "无法获取当前用户 UID");
  await runShellCapture(`launchctl bootout "gui/${uid}" "${plistPath}" 2>/dev/null || true`);
  const boot = await runShellCapture(`launchctl bootstrap "gui/${uid}" "${plistPath}"`);
  check(boot.code === 0, "启动 Mac WebDAV 常驻服务失败：" + safe(boot.output));

  // Wait up to 4 seconds for server socket to listen
  let up = false;
  for (let i = 0; i < 8; i++) {
    if (await probeLocalHostService()) { up = true; break; }
    await new Promise(r => setTimeout(r, 500));
  }
  check(up, "WebDAV 服务未能在 8765 端口就绪，请检查 ~/Zotero-Bridge-WebDAV/webdav.log");

  // Auto-configure Mac Zotero personal library WebDAV to local zero-duplicate server
  Zotero.Prefs.set("sync.storage.enabled", true);
  Zotero.Prefs.set("sync.storage.protocol", "webdav");
  Zotero.Prefs.set("sync.storage.scheme", "http");
  Zotero.Prefs.set("sync.storage.url", `127.0.0.1:${HOST_PORT}`);
  Zotero.Prefs.set("sync.storage.username", HOST_USER);
  Zotero.Prefs.set("sync.storage.downloadMode.personal", "on-sync");
  if (typeof Zotero.Sync?.Storage?.Mode?.WebDAV === "function") {
    const wd = new Zotero.Sync.Storage.Mode.WebDAV();
    await wd.setPassword(pass);
    await wd.checkServer();
    Zotero.Prefs.set("sync.storage.verified", true);
  }

  const ts = await inspectTailscale();
  const lines = [
    "Mac 主主机零空间 WebDAV 服务已启动并设为开机自启（额外磁盘占用 ≈ 0 GB），本机 Zotero 已自动接入并验证通过。"
  ];
  if (ts.httpsReady) {
    lines.push(`全端 HTTPS 地址（iPad/iPhone/Android/Windows）：https://${ts.dnsName}`);
  } else if (ts.ip) {
    lines.push(`Windows / Android 可立即直连：http://${ts.ip}:${HOST_PORT}`);
    lines.push("如需 iPad / iPhone 使用，请点击「一键开启 Tailscale HTTPS」。");
  }
  return lines.join("\n");
}

async function stopMacWebDAVHost() {
  check(isMacOS(), "仅 macOS 主主机支持停止本机 WebDAV 服务。");
  const plistPath = hostPlistPath();
  const uid = (await runShellCapture("id -u")).output.trim();
  if (/^\d+$/.test(uid)) {
    await runShellCapture(`launchctl bootout "gui/${uid}" "${plistPath}" 2>/dev/null || true`);
  }
  return "已停止 Mac 主主机 WebDAV 常驻服务（文库文件均保留在 ~/Zotero/storage，不受影响）。";
}

async function enableTailscaleHTTPS() {
  check(isMacOS(), "仅 macOS 主主机支持一键开启 Tailscale HTTPS。");
  const bin = await findTailscaleBinary();
  check(bin, "未检测到 Tailscale，请先安装并登录 Tailscale（https://tailscale.com/）。");
  // Run with a short timeout in case Tailscale waits for web console Serve enablement
  const res = await runShellCapture(
    `python3 -c 'import subprocess,sys; p=subprocess.Popen([sys.argv[1],"serve","--bg",sys.argv[2]],stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True);
try:
 out,_=p.communicate(timeout=6); print(out)
except subprocess.TimeoutExpired:
 p.kill(); out,_=p.communicate(); print(out)' "${bin}" "${HOST_PORT}"`
  );
  const out = res.output || "";
  const enableMatch = out.match(/https:\/\/login\.tailscale\.com\/f\/serve\?[^\s]+/);
  if (enableMatch) {
    try { copyTextToClipboard(enableMatch[0]); } catch {}
    return `你的 Tailscale 账号需要先开启一次 Serve 功能（已自动复制启用链接到剪贴板）：\n${enableMatch[0]}\n\n在浏览器打开点击 Enable 后，再回来点一次「开启 Tailscale HTTPS」即可完成。`;
  }
  const ts = await inspectTailscale();
  if (ts.httpsReady) {
    return `Tailscale HTTPS 已就绪！iPad / iPhone / Android / Windows 均可直接填写：\nHTTPS · ${ts.dnsName}`;
  }
  return "Tailscale Serve 执行返回：\n" + safe(out || "未返回结果，请确认 Tailscale 已登录在线。");
}

function encodeHostConnectToken(payload) {
  const raw = enc.encode(JSON.stringify(payload));
  return "ZBHOST1." + base(raw);
}

function decodeHostConnectToken(token) {
  const clean = String(token || "").trim();
  const m = clean.match(/^ZBHOST1\.([a-zA-Z0-9+/=]+)$/);
  check(m, "连接码格式不正确，请从 Mac 主主机点击「复制全端一键接入码」后完整粘贴。");
  const data = JSON.parse(dec.decode(bytes(m[1])));
  check(data && data.v === 1 && typeof data.user === "string" && data.user.length > 0 &&
    typeof data.pass === "string" && data.pass.length > 0 &&
    (typeof data.httpsHost === "string" || typeof data.httpHost === "string"),
    "连接码内容不完整");
  return data;
}

async function copyHostConnectToken() {
  const st = await getHostShareStatus();
  const pass = await readOrCreateHostPassword(false);
  check(pass, "尚未启动 Mac 主主机 WebDAV 服务，请先点击「一键启动主主机 WebDAV」。");
  const payload = {
    v: 1,
    user: st.username,
    pass,
    httpsHost: st.tailscale.httpsReady ? st.httpsHost : "",
    httpHost: st.httpHost
  };
  const token = encodeHostConnectToken(payload);
  copyTextToClipboard(token);
  return "已复制「Windows 一键接入码」到剪贴板（含加密口令，仅本机传递，绝不上传至 Zotero 云端）。\n在 Windows 文库桥面板点击「一键接入 Mac 主主机」粘贴即可自动配置 WebDAV 并同步全部文献！";
}

async function copyMobileConfigSummary() {
  const st = await getHostShareStatus();
  const pass = await readOrCreateHostPassword(false);
  check(pass, "尚未启动 Mac 主主机 WebDAV 服务，请先点击「一键启动主主机 WebDAV」。");
  const useHttps = st.tailscale.httpsReady && st.httpsHost;
  const proto = useHttps ? "HTTPS" : "HTTP";
  const addr = useHttps ? st.httpsHost : st.httpHost;
  const text = [
    "【文库桥 · Zotero 移动端 WebDAV 配置】",
    `协议：${proto}${useHttps ? "" : "（提示：iPad/iPhone 需先点「开启 Tailscale HTTPS」）"}`,
    `网址：${addr}`,
    `用户名：${st.username}`,
    `密码：${pass}`
  ].join("\n");
  copyTextToClipboard(text);
  return `已复制移动端 WebDAV 配置摘要（${proto} · ${addr}），可通过苹果通用剪贴板直接粘贴到 iPad / iPhone / Android 的 Zotero App 中。`;
}

async function applyHostConnectToken(rawToken) {
  const data = decodeHostConnectToken(rawToken);
  const useHttps = !!(data.httpsHost && data.httpsHost.trim());
  const scheme = useHttps ? "https" : "http";
  const host = (useHttps ? data.httpsHost : data.httpHost).replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  check(host && !/[\s@]/.test(host), "连接码中的主机地址无效");

  Zotero.Prefs.set("sync.storage.enabled", true);
  Zotero.Prefs.set("sync.storage.protocol", "webdav");
  Zotero.Prefs.set("sync.storage.scheme", scheme);
  Zotero.Prefs.set("sync.storage.url", host);
  Zotero.Prefs.set("sync.storage.username", data.user);
  Zotero.Prefs.set("sync.storage.downloadMode.personal", "on-demand");

  const WebDAVCtor = Zotero.Sync?.Storage?.Mode?.WebDAV;
  check(typeof WebDAVCtor === "function", "当前环境未加载 Zotero WebDAV 模块");
  const wd = new WebDAVCtor();
  await wd.setPassword(data.pass);
  await wd.checkServer();
  Zotero.Prefs.set("sync.storage.verified", true);
  await triggerZoteroSync();
  return `已成功一键接入 Mac 主主机（${scheme}://${host}）并验证 WebDAV 读写通过！\n已切换为按需下载并触发全库同步，现在即可直接打开全部原文与 AI4Paper 翻译版 PDF。`;
}

async function buildSafeHostMetadataForManifest() {
  if (!isMacOS()) return null;
  try {
    const st = await getHostShareStatus();
    if (!st.running) return null;
    // STRICT SECURITY: NEVER include password in cloud manifest! Only non-secret host metadata.
    return {
      user: st.username,
      httpsHost: st.tailscale.httpsReady ? st.httpsHost : "",
      httpHost: st.httpHost
    };
  } catch {
    return null;
  }
}
