# Mac 主主机专属 WebDAV 服务（突破坚果云 1 GB/月限制）

当你的文献原文 PDF + AI4Paper 双语/汉英翻译版总大小超过坚果云免费版月上传流量（1 GB/月）时，可以直接在 Mac 主主机运行本目录自带的零依赖 WebDAV 服务，让 **Mac / Windows / iPad / iPhone / Android** 全端直连，无流量限速、无空间收费。

## 1. 启动 Mac 主主机 WebDAV

```sh
chmod +x server/start_mac_webdav.sh
ZB_WEBDAV_PASS="请换成你自己的强密码" ./server/start_mac_webdav.sh
```

服务默认监听 `127.0.0.1:8765`，存储目录为 `~/Zotero-Bridge-WebDAV/zotero`。

## 2. 一键开启全端受信任 HTTPS（推荐：Tailscale Serve）

iPad / iPhone 官方 Zotero App 要求 WebDAV 必须是 **受信任的 HTTPS**。最简单且零折腾的方式是安装免费个人版 [Tailscale](https://tailscale.com/)（Mac、Windows、iPad、iPhone、Android 全平台都有官方 App）：

```sh
tailscale serve --bg 8765
tailscale serve status
```

Tailscale 会自动为你的 Mac 分配受系统信任的 HTTPS 域名，例如：`https://my-mac.tailxxxxx.ts.net/`。

## 3. 在所有终端的 Zotero 填写同一份 WebDAV

- **协议**：`HTTPS`
- **网址**：`my-mac.tailxxxxx.ts.net`（Zotero 会自动读写 `/zotero` 子目录）
- **用户名**：`zotero`（或你通过 `ZB_WEBDAV_USER` 指定的用户名）
- **密码**：你设置的 `ZB_WEBDAV_PASS`

依次在 **Mac → Windows → iPad → iPhone → Android** 验证服务器通过后，在 Mac 文库桥的「文献与翻译」标签页执行「全部外链入库」并同步，即可实现全终端原文 PDF + AI4Paper 双语/汉英翻译版 + 批注的完整双向同步。
