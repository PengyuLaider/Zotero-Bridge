<div align="center">

<img src="docs/logo.png" width="108" height="108" alt="文库桥 Zotero Bridge Logo"/>

# 文库桥 · Zotero Bridge

**Mac 主主机驱动的全终端 Zotero 文献、AI4Paper 译文与插件中枢**

*All-Device Zotero Hub — Sync Plugins, Original PDFs & AI4Paper Bilingual Translations across Mac, Windows, iPad, iPhone & Android*

<p>
  <a href="https://github.com/PengyuLaider/Zotero-Bridge/releases/tag/v1.0.0"><img src="https://img.shields.io/badge/Release-v1.0.0-0d6e66?style=for-the-badge&logo=github" alt="Release v1.0.0"/></a>
  <img src="https://img.shields.io/badge/Zotero-7.0%20--%2011.x-cc2936?style=for-the-badge" alt="Zotero 7-11"/>
  <img src="https://img.shields.io/badge/Platforms-macOS%20%7C%20Windows%20%7C%20iOS%20%7C%20Android-084c52?style=for-the-badge" alt="All Platforms"/>
  <img src="https://img.shields.io/badge/Dependencies-Zero-10b981?style=for-the-badge" alt="Zero Dependencies"/>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-f59e0b?style=for-the-badge" alt="MIT License"/></a>
</p>

<p>
  <a href="https://github.com/PengyuLaider/Zotero-Bridge/releases/download/v1.0.0/Zotero-Bridge-1.0.0.xpi"><b>⬇️ 下载正式版 Zotero-Bridge-1.0.0.xpi</b></a>
  &nbsp; · &nbsp; <a href="使用说明.md">📖 详细使用说明</a>
  &nbsp; · &nbsp; <a href="server/README.md">🖥️ Mac 主主机 WebDAV</a>
  &nbsp; · &nbsp; <a href="CHANGELOG.md">📝 更新日志</a>
  &nbsp; · &nbsp; <a href="https://github.com/PengyuLaider/Zotero-Bridge/issues">💬 反馈与建议</a>
</p>

<br/>

<img src="docs/cover.png" width="100%" alt="文库桥 Zotero Bridge 全终端架构展示"/>

</div>

---

## 为什么做「文库桥」？

很多科研同学都遇到过这三个扎心痛点：
1. **换电脑配插件太痛苦**：Mac 上精心调好的 10 多个 Zotero 插件与设置，换到 Windows 又要一个个重找、重装、重配。
2. **坚果云“只同步条目，不同步 PDF 和 AI4Paper 双语翻译版”**：装了 Attanger 外链模式后，几百篇原文 PDF 和 AI4Paper 双语/汉英翻译版全是外部链接——**Zotero WebDAV 和 iPad / iPhone / Android 官方 App 完全同步不了外链！**
3. **坚果云免费版月流量只有 1 GB**：文库稍微超过 1 GB，全库同步就撞墙 429/507 限流，手机和平板依然打不开文献。

**「文库桥 · Zotero Bridge v1.0.0」把这三件事一次彻底解决。**

---

## 全方案横向对比

| 能力维度 | 文库桥 v1.0.0（Mac 主主机直连） | Zotero 官方存储（免费版） | 坚果云 WebDAV（免费版） | Syncthing / 网盘同步盘 |
| --- | :---: | :---: | :---: | :---: |
| **空间与流量上限** | ✅ **无上限**（Mac 本地直出） | ❌ 仅 300 MB | ❌ 仅 1 GB/月上传 | ✅ 无上限 |
| **iPad / iPhone / Android 官方 App** | ✅ **原生支持阅读与双向批注** | ✅ 支持 | ✅ 支持（限流内） | ❌ **不支持移动端 Zotero** |
| **AI4Paper 双语 / 汉英译文同步** | ✅ **自动识别 + 一键零空间入库** | ⚠️ 易超 300 MB | ⚠️ 外链模式不同步 | ❌ 移动端不可见 |
| **Mac → Windows 插件与偏好同步** | ✅ **ECDSA 签名自动分发 + 10 款插件偏好** | ❌ 不支持 | ❌ 不支持 | ❌ 不支持 |
| **Windows / 移动端按需下载** | ✅ **看哪篇下哪篇，不占硬盘** | ✅ 支持 | ✅ 支持 | ❌ 必须全量下载 |
| **Mac 本地额外磁盘占用** | ✅ **仅 ~4 MB（零重复直出 + APFS 克隆）** | ✅ 0 | ✅ 0 | ⚠️ 易与数据库冲突 |

---

## 系统架构（Mac 主主机中枢）

```mermaid
flowchart LR
    subgraph MAC["🍎 Mac 主主机（Publisher & Zero-Space WebDAV Host）"]
        A["Zotero 7–11 + 文库桥 v1.0.0"]
        B["~/Zotero/storage<br/>原文 PDF + AI4Paper 双语/汉英全文"]
        C["内置零空间 WebDAV 服务<br/>仅占几 MB · 实时打包直出"]
        A -->|APFS 零空间克隆入库| B
        B -->|零重复直出| C
    end

    ZCLOUD["☁️ Zotero 官方同步<br/>条目 / 分类 / 笔记 / 批注 / 签名插件清单"]
    TS["🔐 Tailscale HTTPS / WebDAV<br/>无月流量上限 · 端到端加密"]

    A <--> ZCLOUD
    C <--> TS

    subgraph CLIENTS["📱 全终端同步接收"]
        WIN["💻 Windows 电脑<br/>一键接入码秒连 + 自动补齐插件 + 按需读 PDF"]
        IPAD["📱 iPad / iPhone<br/>官方 Zotero App 原生阅读原文与 AI4Paper 译文"]
        AND["🤖 Android 手机/平板<br/>官方 Zotero App 原生阅读与双向高亮批注"]
    end

    ZCLOUD <--> WIN
    ZCLOUD <--> IPAD
    ZCLOUD <--> AND
    TS <--> WIN
    TS <--> IPAD
    TS <--> AND
```

---

## 六大旗舰核心功能

### 1. 🚀 插件内「全端一键直连」（无需敲命令行）
- **内置零空间 WebDAV 服务端**：`webdav_host.py` 直接打包在 `.xpi` 内，Mac 面板点击 **「一键启动主主机 WebDAV」** 自动注册 macOS 开机自启常驻服务，直出 `~/Zotero/storage`，**额外磁盘占用仅几 MB**。
- **一键开启 Tailscale HTTPS**：自动识别本机 Tailscale IP、在线设备数与 `*.ts.net` 域名，一键配置 `tailscale serve --bg 8765`。
- **离线纯 SVG 二维码 + 一键接入码**：Windows 端粘贴 `ZBHOST1.` 接入码一键配好 WebDAV 并同步全库；iPad / iPhone / Android 支持扫码获取地址或通用剪贴板一键粘贴配置。

### 2. 📚 「文献与翻译」体检、进度条与 AI4Paper 专项护航
- 实时可视化进度条展示 **全端可同步 PDF 率** 与 **AI4Paper 双语全文 / 汉英译文同步率**。
- 自动检测 **Attanger `workMode = "linked"`** 冲突并提供 **一键切回存储模式**。
- **内置 macOS APFS 零空间克隆入库**：自动利用 APFS `cp -c` + Zotero 原生 `convertLinkedFileToStoredFile(item, { move: true })` 迁移全部高亮批注、标签与全文索引，**绝不删除桌面原文件，且额外占用 ≈ 0 字节**。
- 支持 **仅转 AI4Paper 译文入库**、**按体积配额分批入库**、**全部入库** 与 **断链 PDF 智能找回**。

### 3. 🔌 Mac → Windows 签名桌面插件分发
- 采用 **ECDSA P-256 签名 + 16 位配对码 + SHA-256 附件校验 + 递增防重放序号**，杜绝篡改与跨账号污染。
- 支持按设备自定义 **同步范围**、**签名接收预览**、保留本机较新版本与停用状态、自动清理历史过期 `.zbpack` 附件。
- 支持 **10 款主流学术插件安全白名单偏好同步**（Zotero PDF Translate、AI4Paper、Jasminum 茉莉花、Ethereal Style、Actions & Tags、Better BibTeX、Attanger、Zotero Reference、Zotero GPT、Zotero Linter）——**严格白名单校验，绝不触碰任何 API 密钥或账号密码**。

### 4. 🛡️ 安全备份、WebDAV 深度诊断与脱敏报告
- **WebDAV 真连通性探测**：精准区分 401/403（应用密码错误）、429/503（限流）、507（空间/流量耗尽）与路径错误，实时展示待上传/待下载队列。
- **一键文库快照备份**：APFS 零空间克隆 `zotero.sqlite` + `prefs.js`（自动滚动保留最新 5 份）。
- **一键复制脱敏同步健康报告**：生成零隐私、零路径的 Markdown 诊断单，方便排错与提交 Issue。

---

## 3 分钟极速上手

1. **安装插件**：在 Mac 与 Windows 的 Zotero 打开「工具 → 插件 → 齿轮 → 从文件安装插件」，选择 [Zotero-Bridge-1.0.0.xpi](https://github.com/PengyuLaider/Zotero-Bridge/releases/download/v1.0.0/Zotero-Bridge-1.0.0.xpi)。
2. **Mac 主主机一键启动**：
   - 打开「工具 → 文库桥 → 打开同步面板」。
   - 在 **「文献与翻译」** 页签：若提示 Attanger 为外链模式先点「一键改为存储模式」，再将外链 PDF 与 AI4Paper 译文一键安全入库。
   - 在 **「全端直连」** 页签：点击 **「一键启动主主机 WebDAV」**，再按需点 **「一键开启 Tailscale HTTPS」**。
   - 在主视图点击 **「设为发布端」**，等待同步完成后记下 16 位配对码。
3. **Windows 端一键接入**：
   - 在 Mac 点 **「复制 Windows 一键接入码」** → 在 Windows 文库桥「全端直连」粘贴并点 **「一键接入并同步」**（自动配好 WebDAV 并同步全部文献 PDF）。
   - 在主视图点 **「配对接收端」** 输入 16 位配对码（自动补齐全部桌面插件与偏好）。
4. **iPad / iPhone / Android 端**：
   - 安装官方 Zotero App，登录同一 Zotero 账号并开启 Tailscale。
   - 在 Mac 点 **「复制移动端配置」** 或扫描面板上的离线二维码，填入官方 App 的 WebDAV 设置即可原生阅读全部原文 PDF 与 AI4Paper 双语/汉英翻译版。

---

## 安全与隐私承诺

| 检查项 | 承诺与实现 |
| --- | --- |
| **零密码上传云端** | WebDAV 密码仅以 `0600` 权限保存在本机 `~/.webdav_pass` 与系统钥匙串，**绝不写入 Zotero 笔记或云端清单** |
| **零 API Key 触碰** | 偏好同步严格采用显式白名单 + 正则/类型校验，绝不读取 `prefs.js` 中的 API 密钥、Token 或 Cookie |
| **零原文件删除** | 所有外链转入库均保证桌面原始文件完整保留，批注、标签、关联与全文索引自动迁移 |
| **零第三方依赖** | 插件、二维码生成器、Mac WebDAV 服务端与测试套件均为纯标准库实现，代码开源可逐行审计 |

---

## 测试矩阵与本地构建

支持 **Zotero 7.0 – 11.x**（自动兼容 Firefox 115 JSM 与新版 ESM 模块系统），已通过离线单元测试、零重复模式 WebDAV 协议测试及真实 Zotero 无头宿主端到端验证。

```sh
python3 build.py
python3 -m unittest discover -s tests -p "test_*.py" -v
python3 tests/host.py /Applications/Zotero.app/Contents/MacOS/zotero
```

<details>
<summary>English Summary</summary>

**Zotero Bridge v1.0.0** turns your Mac into an all-device Zotero hub for desktop plugins, original PDFs, and AI4Paper bilingual/translated PDFs across **macOS, Windows, iPad, iPhone, and Android**.

- Built-in zero-duplicate macOS WebDAV host (`server/webdav_host.py`, bundled inside the `.xpi`) + one-click Tailscale HTTPS guide — breaks free from 1 GB/month cloud limits with only ~4 MB extra disk usage.
- Built-in macOS APFS zero-space Linked-to-Stored conversion (`cp -c` + native `convertLinkedFileToStoredFile`), smart broken-link PDF recovery, one-click database snapshot backup, and offline SVG QR code pairing.
- ECDSA P-256 signed desktop plugin & 10-plugin safe preference distribution from Mac to Windows.

</details>

---

<p align="center">
  <sub>MIT License · 由社区独立开发，与 Zotero、坚果云、AI4Paper、Tailscale 官方无隶属关系</sub>
</p>
