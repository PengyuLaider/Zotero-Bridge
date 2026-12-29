![文库桥 Zotero Bridge · 让多端设备共用一套 Zotero 插件与文献译文](docs/cover.png)

<p align="center">
  <a href="https://github.com/PengyuLaider/Zotero-Bridge/releases/download/v0.5.0/Zotero-Bridge-0.5.0.xpi"><b>下载文库桥 0.5.0 · .xpi</b></a>
  &nbsp; · &nbsp; <a href="使用说明.md">安装与全端同步说明</a>
  &nbsp; · &nbsp; <a href="server/README.md">Mac 主主机自建 WebDAV</a>
  &nbsp; · &nbsp; <a href="https://github.com/PengyuLaider/Zotero-Bridge/releases">版本记录</a>
</p>

# 文库桥 · Zotero Bridge

以 **Mac 作为主主机**，把桌面 Zotero 插件、安全偏好、个人文库原文 PDF 以及 **AI4Paper 双语对照 / 汉英翻译版 PDF** 顺畅同步到 **Windows、iPad、iPhone 和 Android** 全终端。

> [!TIP]
> **为什么坚果云以前“只同步文献条目，不同步 PDF 和 AI4Paper 翻译版”？**
> 1. **外链阻断同步**：如果本机安装了 Attanger 且处于 `linked` 外链模式，原文 PDF 和 AI4Paper 生成的双语/汉英 PDF 会成为外部链接，Zotero WebDAV 和 iPad/手机官方 App 完全不会同步外链。
> 2. **流量上限**：坚果云免费版每月仅 1 GB 上传流量，大文库一次性同步容易触发 429/507 限流。
>
> **文库桥 `0.4.0` 在面板内提供了一站式解决能力**：全库附件体检与可视化同步率进度条、Attanger 外链模式一键修复、AI4Paper 双语/汉英译文专项识别、**不删原文件的安全分批入库（`move: false`）**、WebDAV 真连通性深度诊断、过期 `.zbpack` 自动清理，以及可选的 **Mac 主主机零依赖 WebDAV 服务**（[server/webdav_host.py](server/webdav_host.py)）。

## 各设备分工

| 设备 | 安装与设置 | 同步内容 |
| --- | --- | --- |
| **Mac 主主机** | Zotero 7–11 桌面版 + 文库桥 `0.4.0`（设为发布端） | 全量保留原文 PDF 与 AI4Paper 双语/汉英翻译版，体检并安全转入库，发布签名插件清单；可选运行 `server/webdav_host.py` 提供无流量上限 WebDAV |
| **Windows 电脑** | 同一份 XPI，配对为接收端 | 按需下载原文与 AI4Paper 翻译版 PDF，自动补齐插件与白名单偏好，保留停用状态与较新版本 |
| **iPad / iPhone** | [Zotero 官方 iOS App](https://www.zotero.org/support/mobile)，同一账号 + HTTPS WebDAV | 条目、标签、笔记、双向 PDF 批注、以及所有已入库的原文与 AI4Paper 双语/汉英翻译版 PDF（移动端不运行桌面 XPI） |
| **Android 手机/平板** | [Zotero 官方 Android App](https://www.zotero.org/support/mobile)，同一账号 + WebDAV | 与 iOS 相同，原生查看原文 PDF、AI4Paper 翻译版 PDF 与批注 |

## 0.5.0 新增：插件内「全端一键直连」

- **内置零空间 Mac WebDAV 服务端**：`webdav_host.py` 直接内嵌在 `.xpi` 安装包中。在 Mac 文库桥的 **「全端直连」** 页签点击 **「一键启动主主机 WebDAV」**，即可自动释放服务端、生成 `0600` 强密码、注册 macOS 开机自启常驻服务（直出 `~/Zotero/storage`，额外磁盘占用仅几 MB），并自动配置好 Mac 本机 WebDAV。
- **一键开启 Tailscale HTTPS**：自动检测 Tailscale 内网 IP 与 `*.ts.net` 域名，一键配置 `tailscale serve --bg 8765` 供 iPad / iPhone / Android / Windows 全球直连。
- **Windows 端「一键接入码」**：在 Mac 点击「复制 Windows 一键接入码」（仅本机剪贴板传递，绝不上传至 Zotero 云端），在 Windows 文库桥面板粘贴即可免手动填地址和密码，自动验证 WebDAV 并同步全部原文 PDF 与 AI4Paper 双语/汉英译文。
- **iPad / iPhone / Android 一键复制配置**：点击「复制移动端配置」，配合苹果通用剪贴板直接粘贴到手机/iPad 官方 Zotero App。

## 0.4.0 核心能力（已完整保留）

1. **「文献与翻译」体检与进度条面板**
   - 实时统计个人文库 **全端可同步 PDF 率** 与 **AI4Paper 双语 / 汉英翻译版同步率**，以进度条直观呈现。
   - 自动识别 `AI4Paper 双语全文`、`AI4Paper 中文全文 / 英文全文` 及 `ai4paper-` 译文文件，并预警群组文库附件（WebDAV 不支持群组文库）。
   - 检测 Attanger `workMode = "linked"` 冲突并提供 **一键切回存储模式（`stored`）**。
2. **安全零破坏外链转入库（`move: false`）**
   - 支持 **仅转 AI4Paper 译文入库**、**按体积配额分批入库（默认 400 MiB/批，护航坚果云月流量）**、**全部外链入库**。
   - 调用 Zotero 原生 `convertLinkedFileToStoredFile(item, { move: false })`，**绝不删除桌面/外链原文件**，自动完整迁移所有 PDF 高亮批注、标签与全文索引。
   - 设置页可选开启「发布端定时自动将新增外链 PDF 与 AI4Paper 译文复制入库」。
3. **WebDAV 深度诊断 & 旧包自动清理**
   - 真正调用 Zotero WebDAV `checkServer()` 实测连通与读写，精准区分 401/403（坚果云需用应用密码）、429/503（限流）、507（空间/流量耗尽）与路径错误，并显示待上传/待下载队列数。
   - 发布新插件清单后自动清理不再引用的历史 `.zbpack` 附件，节约 WebDAV 空间与月流量。
4. **AI4Paper 安全偏好白名单扩展**
   - 额外同步 `AI4Paper` 的翻译方向、输出模式（双语/单语）、导入方式等安全显示选项，绝不读取或导出任何 API 密钥或账号凭据。
5. **Mac 主主机专属无流量限制 WebDAV（可选伴侣服务）**
   - 仓库内附零第三方依赖的 [server/webdav_host.py](server/webdav_host.py)，搭配 `tailscale serve --bg 8765` 即可获得 iPad/iPhone/Android/Windows 全端原生信任的 HTTPS WebDAV，彻底摆脱坚果云 1 GB/月上传限制。详见 [server/README.md](server/README.md)。

## 快速开始

1. 在 Mac 上打开 Zotero，通过「工具 → 插件 → 齿轮 → 从文件安装插件」安装 `Zotero-Bridge-0.4.0.xpi`。
2. 打开「工具 → 文库桥 → 打开同步面板」，切到 **「文献与翻译」** 页签：
   - 若提示 Attanger 为外链模式，先点 **「一键改为存储模式」**。
   - 点击 **「验证 WebDAV」** 确认坚果云或自建 WebDAV 读写正常。
   - 按需点击 **「仅转 AI4Paper 译文入库」**、**「分批入库」** 或 **「全部外链入库」**，然后点击 **「立即同步文库」**。
3. 切回主视图点击 **「设为发布端」**，记下 16 位配对码，在 Windows 上安装同一份 XPI 并点击 **「配对接收端」**。
4. 在 iPad / iPhone / Android 上安装 Zotero 官方 App，登录同一 Zotero 账号并填写同一 HTTPS WebDAV 地址，即可在论文条目下同时打开原文 PDF 与 AI4Paper 双语/汉英翻译版 PDF。

## 测试与构建

支持 Zotero 7.0 至 11.x。构建与测试无需任何第三方依赖：

```sh
python3 build.py
python3 -m unittest discover -s tests -p "test_*.py" -v
python3 tests/host.py /path/to/zotero
```

---

本项目由社区独立开发，与 Zotero、坚果云、AI4Paper 官方无隶属关系。
