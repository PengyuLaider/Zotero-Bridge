// Library attachment audit, AI4Paper translated PDF sync, safe Linked->Stored conversion, and WebDAV probe.
const AI4P_DUAL_RE = /(?:^AI4Paper\s*双语全文\s*-|\s-\sAI4Paper\s*双语全文\s*$|双语全文)/i;
const AI4P_MONO_RE = /(?:^AI4Paper\s*(?:中文全文|英文全文|汉英)\s*-|\s-\sAI4Paper\s*(?:中文全文|英文全文|汉英)\s*$|(?:中文全文|汉英译文))/i;
const AI4P_FILE_RE = /(?:^|[:/\\])ai4paper-[0-9a-f]{6,}-/i;
const ATTANGER_WORK_MODE = "extensions.zotero.zoteroattanger.workMode";
const ZOTMOOV_BEHAVIOR = "extensions.zotero.zotmoov.file_behavior";

function formatSize(bytesCount) {
  const n = Number(bytesCount) || 0;
  if (n >= 1073741824) return (n / 1073741824).toFixed(2) + " GiB";
  if (n >= 1048576) return (n / 1048576).toFixed(1) + " MiB";
  if (n >= 1024) return (n / 1024).toFixed(0) + " KiB";
  return n + " B";
}

function classifyAttachment(title, rawPath, contentType) {
  const t = String(title || "");
  const p = String(rawPath || "");
  if (AI4P_DUAL_RE.test(t) || (AI4P_FILE_RE.test(p) && /双语|dual/i.test(t + " " + p))) {
    return { kind: "ai4paper-dual", label: "AI4Paper 双语版", isTranslated: true, isPDF: true };
  }
  if (AI4P_MONO_RE.test(t) || AI4P_FILE_RE.test(p)) {
    return { kind: "ai4paper-mono", label: "AI4Paper 汉英/译文", isTranslated: true, isPDF: true };
  }
  if (contentType === "application/pdf" || /\.pdf$/i.test(p)) {
    return { kind: "pdf", label: "原文 PDF", isTranslated: false, isPDF: true };
  }
  return { kind: "other", label: "其他附件", isTranslated: false, isPDF: false };
}

function bridgeCollectionID() {
  const list = Zotero.Collections.getByLibrary(library()).filter(c => c.name === FOLDER);
  return list.length === 1 ? list[0].id : null;
}

function batchLimitBytes() {
  const mb = Number(Zotero.Prefs.get("bridge.batchLimitMB"));
  if (mb === 0) return Infinity;
  return ([200, 400, 800].includes(mb) ? mb : 400) * 1048576;
}

function autoConvertLinkedEnabled() {
  return Zotero.Prefs.get("bridge.autoConvertLinked") === true;
}

function pruneOldPackagesEnabled() {
  return Zotero.Prefs.get("bridge.pruneOldPackages") !== false;
}

function detectLinkedPluginConflicts() {
  const conflicts = [];
  try {
    const attangerMode = Zotero.Prefs.get(ATTANGER_WORK_MODE, true);
    if (attangerMode === "linked") {
      conflicts.push({
        id: "attanger",
        name: "Attanger",
        pref: ATTANGER_WORK_MODE,
        value: attangerMode,
        message: "Attanger 当前设为「外链模式 (linked)」，新建 PDF 和 AI4Paper 翻译版会被转为外链，导致 WebDAV 和 iPad/手机无法同步。"
      });
    }
  } catch {}
  try {
    const zotmoov = Zotero.Prefs.get(ZOTMOOV_BEHAVIOR, true);
    if (zotmoov === "move" || zotmoov === "copy") {
      conflicts.push({
        id: "zotmoov",
        name: "ZotMoov",
        pref: ZOTMOOV_BEHAVIOR,
        value: zotmoov,
        message: "检测到 ZotMoov 外部目录配置，请确认未将个人文库附件转为外部链接。"
      });
    }
  } catch {}
  return conflicts;
}

function fixAttangerWorkMode() {
  const current = Zotero.Prefs.get(ATTANGER_WORK_MODE, true);
  if (current !== "linked") return "Attanger 已非外链模式，无需修改。";
  Zotero.Prefs.set(ATTANGER_WORK_MODE, "stored", true);
  return "已将 Attanger 工作模式切换为「存储附件 (stored)」，后续新增原文和 AI4Paper 翻译版将自动保留在 Zotero 存储目录并支持全端同步。";
}

function getWebDAVHostDisplay() {
  try {
    const enabled = !!Zotero.Prefs.get("sync.storage.enabled");
    const proto = Zotero.Prefs.get("sync.storage.protocol");
    if (!enabled || proto !== "webdav") return { enabled: false, protocol: proto || "none", display: "未启用 WebDAV", isHTTPS: false };
    const scheme = String(Zotero.Prefs.get("sync.storage.scheme") || "https");
    const rawUrl = String(Zotero.Prefs.get("sync.storage.url") || "").trim();
    const clean = rawUrl.replace(/^https?:\/\//i, "").replace(/^[^/@]+@/, "");
    const display = clean ? `${scheme}://${clean}` : `${scheme}://(未填写地址)`;
    return { enabled: true, protocol: "webdav", display, isHTTPS: scheme.toLowerCase() === "https", isJianguoyun: /jianguoyun\.com/i.test(clean) };
  } catch {
    return { enabled: false, protocol: "unknown", display: "无法读取 WebDAV 设置", isHTTPS: false };
  }
}

async function auditLibrary() {
  const libID = library();
  const bridgeCID = bridgeCollectionID();
  const allItems = await Zotero.Items.getAll(libID, false, false);
  const rows = [];
  const stats = {
    totalPDFs: 0,
    storedPDFs: 0,
    storedSynced: 0,
    storedPending: 0,
    storedMissing: 0,
    storedBytes: 0,
    linkedPDFs: 0,
    linkedReady: 0,
    linkedMissing: 0,
    linkedBytes: 0,
    ai4pTotal: 0,
    ai4pDualTotal: 0,
    ai4pMonoTotal: 0,
    ai4pStored: 0,
    ai4pLinked: 0,
    ai4pLinkedReady: 0,
    ai4pLinkedBytes: 0,
    groupPDFs: 0,
    conflicts: detectLinkedPluginConflicts(),
    webdav: getWebDAVHostDisplay()
  };

  for (const item of allItems) {
    if (!item.isAttachment?.() || item.deleted) continue;
    const cols = item.getCollections ? item.getCollections() : [];
    if (bridgeCID && cols.includes(bridgeCID)) continue;
    const isStored = item.isStoredFileAttachment?.();
    const isLinked = item.isLinkedFileAttachment?.();
    if (!isStored && !isLinked) continue;

    const title = item.getField ? item.getField("title") : (item.title || "");
    const rawPath = item.attachmentPath || "";
    const contentType = item.attachmentContentType || "";
    const cls = classifyAttachment(title, rawPath, contentType);
    if (!cls.isPDF) continue;

    stats.totalPDFs++;
    if (cls.isTranslated) {
      stats.ai4pTotal++;
      if (cls.kind === "ai4paper-dual") stats.ai4pDualTotal++;
      else stats.ai4pMonoTotal++;
    }

    let filePath = null, exists = false, size = 0;
    try {
      filePath = await item.getFilePathAsync();
      if (filePath) {
        const st = await IOUtils.stat(filePath);
        if (st && st.type === "regular") {
          exists = true;
          size = st.size || 0;
        }
      }
    } catch {
      exists = false;
    }

    const syncState = Number(item.attachmentSyncState ?? 0);
    let stateCode, stateLabel;
    if (isStored) {
      stats.storedPDFs++;
      stats.storedBytes += size;
      if (cls.isTranslated) stats.ai4pStored++;
      if (!exists) {
        stats.storedMissing++;
        stateCode = "missing";
        stateLabel = "本地缺失";
      } else if (syncState === 2) {
        stats.storedSynced++;
        stateCode = "synced";
        stateLabel = "已同步全端";
      } else {
        stats.storedPending++;
        stateCode = "pending";
        stateLabel = "已入库·待上传";
      }
    } else {
      stats.linkedPDFs++;
      if (cls.isTranslated) stats.ai4pLinked++;
      if (exists) {
        stats.linkedReady++;
        stats.linkedBytes += size;
        if (cls.isTranslated) {
          stats.ai4pLinkedReady++;
          stats.ai4pLinkedBytes += size;
        }
        stateCode = "linked";
        stateLabel = "外链·不同步";
      } else {
        stats.linkedMissing++;
        stateCode = "missing";
        stateLabel = "外链文件缺失";
      }
    }

    rows.push({
      id: item.id,
      key: item.key,
      parentID: item.parentItemID || null,
      title: safe(title || rawPath || item.key),
      kind: cls.kind,
      kindLabel: cls.label,
      isTranslated: cls.isTranslated,
      isLinked,
      isStored,
      exists,
      size,
      syncState,
      stateCode,
      stateLabel
    });
  }

  // Count group library PDFs to warn user that WebDAV only syncs personal library.
  try {
    if (Zotero.Libraries?.getAll) {
      for (const lib of Zotero.Libraries.getAll()) {
        if (lib.libraryID === libID || lib.libraryType !== "group") continue;
        const gItems = await Zotero.Items.getAll(lib.libraryID, false, false);
        for (const gi of gItems) {
          if (gi.isAttachment?.() && !gi.deleted && gi.attachmentContentType === "application/pdf") {
            stats.groupPDFs++;
          }
        }
      }
    }
  } catch {}

  stats.syncablePct = stats.totalPDFs ? Math.round((stats.storedPDFs / stats.totalPDFs) * 100) : 100;
  stats.ai4pSyncablePct = stats.ai4pTotal ? Math.round((stats.ai4pStored / stats.ai4pTotal) * 100) : 100;
  // Sort: linked AI4Paper first, then linked PDFs, then missing, then pending, then synced.
  const order = { linked: 0, missing: 1, pending: 2, synced: 3 };
  rows.sort((a, b) =>
    (order[a.stateCode] - order[b.stateCode]) ||
    ((b.isTranslated ? 1 : 0) - (a.isTranslated ? 1 : 0)) ||
    a.title.localeCompare(b.title)
  );
  return { stats, rows };
}

async function convertOneLinkedSafe(item) {
  const orig = await item.getFilePathAsync();
  if (!orig || !(await IOUtils.exists(orig))) return null;
  // On macOS APFS, clone original with `cp -c` (0 extra disk bytes!) + move:true + restore so small SSDs never fill up.
  if (typeof isMacOS === "function" && isMacOS() && typeof runExec === "function") {
    let keep = null;
    try {
      const keepDir = typeof hostBaseDir === "function" ? hostBaseDir() : PathUtils.parent(orig);
      await IOUtils.makeDirectory(keepDir, { ignoreExisting: true, permissions: 0o700 });
      keep = join(keepDir, ".zb-keep-" + item.key + "-" + Date.now());
      const code = runExec("/bin/cp", ["-c", orig, keep]);
      if (code === 0 && (await IOUtils.exists(keep))) {
        try {
          const next = await Zotero.Attachments.convertLinkedFileToStoredFile(item, { move: true });
          return next;
        } finally {
          if (await IOUtils.exists(keep)) {
            if (!(await IOUtils.exists(orig))) await IOUtils.move(keep, orig);
            else await IOUtils.remove(keep, { ignoreAbsent: true }).catch(() => {});
          }
        }
      }
      if (await IOUtils.exists(keep)) await IOUtils.remove(keep, { ignoreAbsent: true }).catch(() => {});
    } catch (e) {
      if (keep && (await IOUtils.exists(keep))) {
        if (!(await IOUtils.exists(orig))) await IOUtils.move(keep, orig).catch(() => {});
        else await IOUtils.remove(keep, { ignoreAbsent: true }).catch(() => {});
      }
      Zotero.debug("Zotero Bridge APFS fallback: " + safe(e.message || e));
    }
  }
  return Zotero.Attachments.convertLinkedFileToStoredFile(item, { move: false });
}

async function convertLinkedToStored(mode = "batch", onProgress = null) {
  check(typeof Zotero.Attachments?.convertLinkedFileToStoredFile === "function",
    "当前 Zotero 版本不支持安全外链转入库接口");
  check(!Zotero.Sync?.Runner?.syncInProgress, "Zotero 正在同步，请稍后再转换");

  const { stats, rows } = await auditLibrary();
  const candidates = rows.filter(r => {
    if (!r.isLinked || !r.exists) return false;
    if (mode === "ai4paper") return r.isTranslated;
    return true;
  });

  if (!candidates.length) {
    return {
      converted: 0, skipped: 0, failed: 0, bytes: 0, remaining: 0,
      summary: mode === "ai4paper"
        ? "所有 AI4Paper 双语/汉英翻译版 PDF 均已入库（或无可用本地外链文件）。"
        : "没有待转换的本地外链 PDF，个人文库已全部符合全端同步规范。"
    };
  }

  const limit = mode === "batch" ? batchLimitBytes() : Infinity;
  const selected = [];
  let plannedBytes = 0;
  for (const r of candidates) {
    if (selected.length > 0 && plannedBytes + r.size > limit) break;
    selected.push(r);
    plannedBytes += r.size;
  }
  const remaining = candidates.length - selected.length;

  let converted = 0, failed = 0, movedBytes = 0;
  const errors = [];
  for (let i = 0; i < selected.length; i++) {
    const rec = selected[i];
    if (onProgress) {
      onProgress({ current: i, total: selected.length, title: rec.title, converted, failed, bytes: movedBytes });
    }
    try {
      const item = await Zotero.Items.getAsync(rec.id);
      if (!item || !item.isLinkedFileAttachment?.()) continue;
      const next = await convertOneLinkedSafe(item);
      if (next) {
        converted++;
        movedBytes += rec.size;
      } else {
        failed++;
        errors.push(rec.title + " · 文件读取失败");
      }
    } catch (e) {
      failed++;
      errors.push(rec.title + " · " + safe(e.message || e));
    }
  }
  if (onProgress) {
    onProgress({ current: selected.length, total: selected.length, title: "完成", converted, failed, bytes: movedBytes });
  }

  const lines = [
    `已安全入库 ${converted} 份 PDF（共 ${formatSize(movedBytes)}），原磁盘文件已完整保留，批注与标签已自动迁移。`
  ];
  if (remaining > 0) {
    lines.push(`本批按体积配额上限处理，还剩 ${remaining} 份外链 PDF 可在上传完成后继续下一批。`);
  }
  if (failed > 0) {
    lines.push(`失败 ${failed} 份：\n` + errors.slice(0, 5).join("\n"));
  }
  if (stats.webdav.isJianguoyun && movedBytes > 900 * 1048576) {
    lines.push("提示：本次新增入库体积接近坚果云免费版月上传限额（1 GB），若遇 429/507 限流请考虑扩容或启用 Mac 主主机自建 WebDAV。");
  }
  return { converted, failed, bytes: movedBytes, remaining, errors, summary: lines.join("\n") };
}

function normalizeMatchStem(str) {
  return String(str || "")
    .replace(/^attachments:/i, "")
    .replace(/^storage:/i, "")
    .replace(/^.*[/\\]/, "")
    .replace(/\.pdf$/i, "")
    .replace(/^AI4Paper\s*(?:双语全文|中文全文|英文全文|汉英)\s*-\s*/i, "")
    .replace(/\s+\d+$/, "")
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, "");
}

async function scanLocalPDFIndex(roots, maxFiles = 4000, maxDepth = 6) {
  const index = new Map();
  let count = 0;
  async function walk(dir, depth) {
    if (depth > maxDepth || count >= maxFiles) return;
    let children;
    try { children = await IOUtils.getChildren(dir); } catch { return; }
    for (const child of children) {
      if (count >= maxFiles) return;
      const name = PathUtils.filename(child);
      if (name.startsWith(".") || name === "node_modules") continue;
      if (/\.pdf$/i.test(name)) {
        count++;
        const stem = normalizeMatchStem(name);
        if (stem.length >= 12 && !index.has(stem)) index.set(stem, child);
      } else {
        try {
          const st = await IOUtils.stat(child);
          if (st.type === "directory") await walk(child, depth + 1);
        } catch {}
      }
    }
  }
  for (const r of roots) {
    if (r && (await IOUtils.exists(r))) await walk(r, 0);
  }
  return index;
}

async function recoverMissingLinks(onProgress = null) {
  const { rows } = await auditLibrary();
  const broken = rows.filter(r => r.isLinked && !r.exists);
  if (!broken.length) {
    return { recovered: 0, remaining: 0, summary: "未发现路径失效的外链 PDF，所有外链文件均完好。" };
  }
  const roots = [];
  const baseAtt = Zotero.Prefs.get("baseAttachmentPath");
  if (baseAtt) roots.push(baseAtt);
  if (typeof homeDirPath === "function") {
    const desk = join(homeDirPath(), "Desktop");
    const dl = join(homeDirPath(), "Downloads");
    if (!roots.includes(desk)) roots.push(desk);
    if (!roots.includes(dl)) roots.push(dl);
  }
  const pdfIndex = await scanLocalPDFIndex(roots);
  let recovered = 0;
  const matchedTitles = [];
  for (let i = 0; i < broken.length; i++) {
    const rec = broken[i];
    if (onProgress) onProgress({ current: i, total: broken.length, title: rec.title });
    const item = await Zotero.Items.getAsync(rec.id);
    if (!item || !item.isLinkedFileAttachment?.()) continue;
    const candidates = [
      normalizeMatchStem(item.attachmentPath || ""),
      normalizeMatchStem(rec.title)
    ].filter(s => s.length >= 14);
    let hit = null;
    for (const c of candidates) {
      if (pdfIndex.has(c)) { hit = pdfIndex.get(c); break; }
      for (const [k, v] of pdfIndex) {
        if ((k.includes(c) || c.includes(k)) && Math.min(k.length, c.length) >= 24) {
          // Ensure dual/mono AI4Paper translation doesn't falsely match original PDF
          const wantDual = /双语/.test(rec.title + (item.attachmentPath || ""));
          const gotDual = /双语|dual/i.test(PathUtils.filename(v));
          if (wantDual === gotDual) { hit = v; break; }
        }
      }
      if (hit) break;
    }
    if (hit && typeof item.relinkAttachmentFile === "function") {
      try {
        await item.relinkAttachmentFile(hit);
        await convertOneLinkedSafe(item);
        recovered++;
        matchedTitles.push(rec.title);
      } catch (e) {
        Zotero.debug("Zotero Bridge recover failed: " + safe(e.message || e));
      }
    }
  }
  const remaining = broken.length - recovered;
  return {
    recovered,
    remaining,
    summary: recovered
      ? `已智能找回并安全入库 ${recovered} 份断链 PDF：\n${matchedTitles.slice(0, 6).join("\n")}` +
        (remaining ? `\n仍有 ${remaining} 份未在桌面/下载目录找到匹配文件。` : "")
      : `扫描桌面与下载目录共索引 ${pdfIndex.size} 份 PDF，未找到与这 ${broken.length} 份断链精确匹配的原文件。`
  };
}

async function backupZoteroSnapshot() {
  const dataDir = Zotero.DataDirectory?.dir;
  const profDir = Zotero.Profile?.dir;
  check(dataDir && profDir, "无法定位 Zotero 数据目录或配置目录");
  const stamp = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19);
  const backupRoot = join(dataDir, "zotero-bridge-backups");
  const targetDir = join(backupRoot, "snapshot-" + stamp);
  await IOUtils.makeDirectory(targetDir, { ignoreExisting: true, permissions: 0o700 });

  async function safeCopy(src, dst) {
    if (!(await IOUtils.exists(src))) return false;
    if (typeof isMacOS === "function" && isMacOS() && typeof runExec === "function") {
      try {
        if (runExec("/bin/cp", ["-c", src, dst]) === 0) return true;
      } catch {}
    }
    await IOUtils.copy(src, dst);
    return true;
  }
  const dbOk = await safeCopy(join(dataDir, "zotero.sqlite"), join(targetDir, "zotero.sqlite"));
  await safeCopy(join(profDir, "prefs.js"), join(targetDir, "prefs.js"));
  check(dbOk, "未找到 zotero.sqlite，备份未完成");

  // Keep only the 5 most recent snapshots to save disk space
  try {
    const entries = (await IOUtils.getChildren(backupRoot))
      .filter(p => PathUtils.filename(p).startsWith("snapshot-"))
      .sort();
    while (entries.length > 5) {
      const old = entries.shift();
      await IOUtils.remove(old, { recursive: true, ignoreAbsent: true }).catch(() => {});
    }
  } catch {}
  return `已创建文库安全快照（含 zotero.sqlite 与 prefs.js，macOS 采用 APFS 零空间克隆）：\n${targetDir}`;
}

async function exportSanitizedHealthReport() {
  const s = await readState();
  const { stats } = await auditLibrary();
  const host = typeof getHostShareStatus === "function" ? await getHostShareStatus() : null;
  const lines = [
    "# 文库桥 · Zotero Bridge 同步健康报告（已脱敏）",
    `- 版本：Zotero Bridge ${bridgeVersion} / Zotero ${hostVersion()} / ${Services.appinfo?.OS || "Unknown"}`,
    `- 设备角色：${s.role}${s.paused ? "（已暂停）" : ""} · 清单版本：${s.rev || 0}`,
    `- 个人文库 PDF：${stats.storedPDFs}/${stats.totalPDFs} 已入库 (${stats.syncablePct}%) · 已同步 ${stats.storedSynced} · 外链 ${stats.linkedPDFs} (${formatSize(stats.linkedBytes)}) · 缺失 ${stats.linkedMissing + stats.storedMissing}`,
    `- AI4Paper 翻译版：${stats.ai4pStored}/${stats.ai4pTotal} 已入库 (${stats.ai4pSyncablePct}%) · 双语 ${stats.ai4pDualTotal} · 汉英/译文 ${stats.ai4pMonoTotal}`,
    `- 群组文库 PDF：${stats.groupPDFs} 份`,
    `- 附件通道：${stats.webdav.enabled ? (stats.webdav.isHTTPS ? "WebDAV (HTTPS)" : "WebDAV (HTTP)") : "未启用"} · 冲突项：${stats.conflicts.length}`,
    host?.isMac ? `- Mac 主主机服务：${host.running ? "运行中" : "未启动"} · Tailscale：${host.tailscale?.online ? "在线" : "离线"} · HTTPS Serve：${host.tailscale?.httpsReady ? "已就绪" : "未开启"}` : ""
  ].filter(Boolean).join("\n");
  if (typeof copyTextToClipboard === "function") {
    try {
      copyTextToClipboard(lines);
      return "已将脱敏同步健康报告复制到剪贴板（不含任何密码、账号或本机路径），可直接粘贴用于排查或反馈。";
    } catch {}
  }
  return lines;
}

async function verifyWebDAVConnection() {
  const info = getWebDAVHostDisplay();
  if (!info.enabled) {
    return {
      ok: false,
      code: "DISABLED",
      message: "个人文库尚未启用 WebDAV。请在「账户与同步」中选择 WebDAV 并填写服务器地址与应用密码。"
    };
  }
  let pendingUpload = 0, pendingDownload = 0;
  try {
    const libID = library();
    if (Zotero.Sync?.Storage?.Local?.getFilesToUpload) {
      pendingUpload = (await Zotero.Sync.Storage.Local.getFilesToUpload(libID))?.length || 0;
    }
    if (Zotero.Sync?.Storage?.Local?.getFilesToDownload) {
      pendingDownload = (await Zotero.Sync.Storage.Local.getFilesToDownload(libID))?.length || 0;
    }
  } catch {}

  try {
    const WebDAVCtor = Zotero.Sync?.Storage?.Mode?.WebDAV;
    check(typeof WebDAVCtor === "function", "当前环境未加载 Zotero WebDAV 模块");
    const wd = new WebDAVCtor();
    await wd.checkServer();
    const hints = [];
    if (!info.isHTTPS) hints.push("注意：当前为 HTTP，iPad / iPhone 官方 Zotero App 要求 HTTPS 地址。");
    if (info.isJianguoyun) hints.push("当前使用坚果云 WebDAV（免费版限 1 GB/月上传、3 GB/月下载）。");
    return {
      ok: true,
      code: "OK",
      pendingUpload,
      pendingDownload,
      message: `WebDAV 连接与读写验证通过（${info.display}）。\n待上传附件 ${pendingUpload} 份 · 待下载附件 ${pendingDownload} 份。` +
        (hints.length ? "\n" + hints.join("\n") : "")
    };
  } catch (e) {
    const raw = String(e?.error || e?.status || e?.message || e);
    let advice = "请检查网络连接、服务器地址及 Zotero 账户同步设置。";
    if (/401|403|AUTH|UNAUTH/i.test(raw)) {
      advice = info.isJianguoyun
        ? "认证失败（401/403）：坚果云 WebDAV 必须使用「应用密码」，不能使用坚果云登录密码。"
        : "认证失败（401/403）：请核对 WebDAV 用户名与密码。";
    } else if (/429|503|RATE|THROTTLE/i.test(raw)) {
      advice = "服务器触发限流（429/503）：坚果云频繁上传大库容易限流，建议稍后重试、使用分批入库或切换 Mac 自建 WebDAV。";
    } else if (/507|QUOTA|STORAGE/i.test(raw)) {
      advice = "云端空间或月流量耗尽（507）：请检查坚果云剩余上传流量，或切换至 Mac 主主机自建 WebDAV。";
    } else if (/NOT_DAV|404/i.test(raw)) {
      advice = "路径不是有效的 WebDAV 目录：坚果云请确认地址为 dav.jianguoyun.com/dav/ 且已创建 zotero 目录。";
    }
    return {
      ok: false,
      code: raw.slice(0, 40),
      pendingUpload,
      pendingDownload,
      message: `WebDAV 验证失败（${info.display}）：${safe(raw)}\n${advice}`
    };
  }
}

async function pruneOldPackages(collection, activeKeys) {
  if (!pruneOldPackagesEnabled()) return 0;
  const keep = new Set(activeKeys);
  const children = collection.getChildItems().filter(x =>
    x.isAttachment?.() && x.isStoredFileAttachment?.() &&
    /^ZB · /.test(String(x.getField ? x.getField("title") : ""))
  );
  let removed = 0;
  for (const item of children) {
    if (keep.has(item.key)) continue;
    try {
      if (typeof item.eraseTx === "function") await item.eraseTx();
      else {
        item.deleted = true;
        if (typeof item.saveTx === "function") await item.saveTx();
      }
      removed++;
    } catch (e) {
      Zotero.debug("Zotero Bridge prune skipped: " + safe(e.message || e));
    }
  }
  return removed;
}

async function triggerZoteroSync() {
  if (Zotero.Sync?.Runner?.syncInProgress) return "Zotero 正在同步中，请观察主窗口右上角同步图标。";
  if (typeof Zotero.Sync?.Runner?.sync === "function") {
    void Zotero.Sync.Runner.sync({ background: false });
    return "已触发 Zotero 原生同步（条目 + WebDAV 附件）。请观察右上角同步进度。";
  }
  return "请点击 Zotero 主窗口右上角的绿色同步按钮以开始上传。";
}
