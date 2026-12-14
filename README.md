![文库桥 Zotero Bridge · 让两台电脑共用一套 Zotero 插件](docs/cover.png)

<p align="center">
  <a href="https://github.com/PengyuLaider/Zotero-Bridge/releases/download/v0.2.0/Zotero-Bridge-0.2.0.xpi"><b>下载插件 .xpi</b></a>
  &nbsp; · &nbsp; <a href="使用说明.md">安装与配对</a>
  &nbsp; · &nbsp; <a href="https://github.com/PengyuLaider/Zotero-Bridge/releases/tag/v0.2.0">版本记录</a>
  &nbsp; · &nbsp; <a href="https://github.com/PengyuLaider/Zotero-Bridge/issues">反馈问题</a>
</p>

# 文库桥 · Zotero Bridge

在 Mac 上装好插件，Windows 就能按清单补齐缺失的插件和更新。Mac 可以离线保留整库 PDF，Windows 只在阅读时下载附件。两台电脑各自保留下载策略。

**0.2.0 预览版**　适配目标为 Zotero 10.0.x 桌面版。已通过离线模拟测试，真实双机同步仍待验证。首次使用建议备份，并用测试文库试跑。

<p align="center">
  <img src="docs/panel.png" width="740" alt="文库桥同步面板设计示意。发布端可查看附件服务、下载方式、配对码和插件列表。"/>
  <br/><sub>同步面板设计示意 · 使用示例数据，实际外观随系统变化</sub>
</p>

## 三步配对

1. **两台电脑都安装**　下载上方的 XPI，在 Zotero 的「工具 → 插件 → 齿轮 → 从文件安装插件」中选择它。两端登录同一 Zotero 账号，验证同一套个人文库 WebDAV。
2. **Mac 发布**　打开「工具 → 文库桥 → 打开同步面板」，运行本机自检。选择「设为发布端」，核对插件后确认。等待 Zotero 同步完成，记下 16 位配对码。
3. **Windows 接收**　等到出现「[文库桥] 桌面插件同步」分类，再点「配对接收端」。输入 Mac 上看到的配对码，确认待安装列表和信任范围。

> [!IMPORTANT]
> 配对会授权接收端自动安装发布端今后签名分发的插件。请只信任自己控制的电脑，妥善保管发布端配置目录。签名能核对来源，第三方插件本身仍需自行审查。

## 哪些内容会同步

| 内容 | 方向 | 行为 |
| --- | --- | --- |
| 桌面插件 | 发布端 → 接收端 | 每 5 分钟检查一次，安装缺失项和更新，保留较新的版本与停用状态 |
| 部分插件偏好 | 发布端 → 接收端 | 仅同步预先列出的选项，要求两端插件版本一致 |
| 笔记、标签和批注 | 多端双向 | 由 Zotero 原生数据同步处理 |
| 个人文库的存储附件 | 多端双向 | 使用已有 WebDAV，保留各设备的下载策略 |
| 桌面插件在手机和平板上运行 | 不支持 | iOS、iPadOS 和 Android 使用 [Zotero 官方 App](https://www.zotero.org/support/mobile) |

已有坚果云 WebDAV 的用户可以继续沿用原配置。需要坚果云插件时，面板会先检查已有安装，经确认后下载 [Nutstore 2.1.2](https://github.com/nutstore/zotero-plugin-nutstore/releases/tag/v2.1.2) 并核对 SHA-256。登录仍由用户在本机完成。

## 验证和退出

在发布端点「立即检查」，等两端 Zotero 完成同步后，在接收端再次检查。搜索一个已发布的插件，对照两端版本。若附件还在上传，下次检查会重试。

要停止自动安装，在接收端点「解除配对」。已安装的插件会保留。有关历史安装包占用空间、密钥备份和重新配对，见[使用说明](使用说明.md)。

## 本地构建

需要 Node.js 22+ 和 Python 3.10+，无需安装第三方依赖。

```sh
node test.cjs
python build.py
```

构建程序将 [同步逻辑](src/bootstrap.js)、[面板](src/panel.js)、清单和图标打包为 XPI。测试使用内存中的模拟文库，覆盖签名、拒绝降级、附件延迟、暂停与解绑、面板状态和搜索。

<details>
<summary>English · Quick start</summary>

Zotero Bridge distributes desktop plugins from one trusted computer to another using a signed manifest in your personal Zotero library and packages stored through WebDAV. The interface is in Chinese.

Install the XPI on both computers running Zotero 10.0.x. Use the same Zotero account and WebDAV location. Open Tools → 文库桥 → 打开同步面板. Choose 设为发布端 on the source, wait for sync, then choose 配对接收端 on the receiver. Verify the code directly on the source. Pairing authorizes future automatic plugin installations. Only pair computers you control.

This preview has been tested in a simulated environment. Real-device testing is still pending. This is an independent project with no affiliation to Zotero or Nutstore.

</details>

---

本项目由社区独立开发，与 Zotero、坚果云官方无隶属关系。
