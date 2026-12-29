# 更新日志 · Changelog

所有重要版本变更均记录于此。版本号遵循语义化规范。

## [v1.0.0] - 2026-12-30

### 旗舰正式版亮点
- **全新品牌视觉与图标**：定制高质感翡翠绿悬索桥书页 Logo（`docs/logo.png`、`src/icon-48.png`、`src/icon-96.png`、`src/icon.svg`）与 16:9 宽屏 GitHub 封面图（`docs/cover.svg` / `docs/cover.png`）。
- **内置 macOS APFS 零空间克隆入库**：在 macOS 上将外链 PDF 转为存储附件时自动调用 APFS `cp -c` + 原生 `convertLinkedFileToStoredFile(item, { move: true })` + 恢复原文件，完整保留桌面原始文件与全部高亮批注且**额外磁盘占用 ≈ 0 字节**，小硬盘 Mac 也能安心全库入库。
- **断链 PDF 智能找回**：在「文献与翻译」页签自动扫描桌面与下载目录，精确匹配被重命名或移动过的断链 PDF（区分原文与 AI4Paper 双语版）并一键重新关联入库。
- **纯离线 SVG 二维码卡片**：在「全端直连」页签零联网生成 ISO/IEC 18004 二维码，手机/iPad 扫码即得 WebDAV 地址（绝不将密码写入二维码）。
- **一键文库快照备份 & 脱敏诊断报告**：支持一键 APFS 零空间快照备份 `zotero.sqlite` + `prefs.js`（自动保留最新 5 份），并可一键复制不含任何密码、账号或路径的 Markdown 健康报告。
- **主流学术插件安全偏好白名单扩至 10 款**：新增 `Attanger`（防误开外链）、`Zotero Reference`、`Zotero GPT`、`Zotero Linter` 等安全显示与行为选项。

## [v0.5.0] - 2026-12-30

- 内嵌 `webdav_host.py` 零重复占用 Mac WebDAV 服务端进 `.xpi` 安装包，在面板内实现 **一键启停 Mac 主主机 WebDAV（开机自启 LaunchAgent，额外仅占几 MB）**。
- 新增 **一键开启 Tailscale HTTPS（`tailscale serve --bg 8765`）** 检测与引导。
- 新增 **Windows 一键接入码（`ZBHOST1.`）** 与 **移动端配置一键复制卡**，彻底免手填 URL 与密码（密码绝不上传云端）。

## [v0.4.0] - 2026-12-29

- 新增 **「文献与翻译」全库体检与双进度条**，精准识别 `AI4Paper 双语全文`、`AI4Paper 中文/英文全文` 与 `ai4paper-` 译文 PDF。
- 新增 **Attanger 外链模式冲突预警与一键切回 `stored`**。
- 新增 **安全分批/按译文外链转入库**、**WebDAV 真连通性深度探测**、**历史 `.zbpack` 自动清理** 以及独立的零依赖 `server/webdav_host.py`。

## [v0.3.0] - 2026-12-29

- 兼容 Zotero 7.0 – 11.x，新增插件勾选排除、签名接收预览、原生偏好设置页、`update.json` SHA-512 自动更新与 macOS/Windows 兼容性矩阵 CI 测试。

## [v0.2.0] - 2026-12-14

- 首个预览版：ECDSA P-256 签名清单、16 位配对码、中文同步面板与 Mac → Windows 桌面插件单向分发。
