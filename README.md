![文库桥 Zotero Bridge · 让两台电脑共用一套 Zotero 插件](docs/cover.png)

<p align="center">
  <a href="https://github.com/PengyuLaider/Zotero-Bridge/releases/download/v0.3.0/Zotero-Bridge-0.3.0.xpi"><b>下载文库桥 0.3.0 · .xpi</b></a>
  &nbsp; · &nbsp; <a href="使用说明.md">安装与配对</a>
  &nbsp; · &nbsp; <a href="https://github.com/PengyuLaider/Zotero-Bridge/releases/tag/v0.3.0">版本记录</a>
  &nbsp; · &nbsp; <a href="https://github.com/PengyuLaider/Zotero-Bridge/issues">反馈问题</a>
</p>

# 文库桥 · Zotero Bridge

在 MacBook 上选好 Zotero 插件，Windows 自动补齐缺少的插件和更新。Mac 保留整库 PDF，Windows 按需下载。两台电脑可以使用同一套坚果云 WebDAV，又能各自决定哪些插件和选项参与同步。

> [!TIP]
> **Mac 上遇到“与此版本的 Zotero 不兼容”？** 旧版 0.2.0 缺少必填更新地址，版本范围也过窄。请重新下载上方的 `Zotero-Bridge-0.3.0.xpi`，在 Zotero 的「工具 → 插件 → 齿轮 → 从文件安装插件」中选它。无须降级 Zotero、删除文库或解压安装包。

<p align="center">
  <img src="docs/panel.png" width="690" alt="Zotero 11 中的文库桥同步面板，可选择电脑角色，检查 WebDAV，搜索插件，设置同步范围。"/>
  <br/><sub>在 Windows 版 Zotero 11 中截取的初次设置界面，使用独立测试环境和示例插件</sub>
</p>

## 各设备怎么用

| 设备 | 安装与设置 | 同步内容 |
| --- | --- | --- |
| MacBook | Zotero 7–11 桌面版 + 文库桥，设为唯一发布端 | 同步时下载个人文库附件，发布选定的插件和偏好 |
| Windows | 同一份 XPI，配对为接收端 | 阅读时下载附件，自动补齐插件，保留较新版本和停用状态 |
| iPhone、iPad、Android | [Zotero 官方 App](https://www.zotero.org/support/mobile)，同一账号和 WebDAV | 条目、标签、笔记、批注和个人文库的存储附件。移动端不运行桌面 XPI |

文库数据由 [Zotero 原生同步](https://www.zotero.org/support/sync)处理。**已有可用的坚果云 WebDAV 就可以直接使用。** Zotero 11 会跳过只适配至 10 的 [Nutstore 2.1.2](https://github.com/nutstore/zotero-plugin-nutstore/releases/download/release/update.json)。请将 Zotero 数据目录保留在本地。

## 第一次配对

1. **两台电脑**分别安装文库桥，登录同一 Zotero 账号，验证个人文库使用同一 WebDAV。打开「工具 → 文库桥 → 打开同步面板」，运行「本机自检」。
2. **Mac** 在「同步范围」取消勾选不需要的插件，点「设为发布端」。核对清单并确认，等待 Zotero 上传完成。记下 Mac 面板上的 16 位配对码。
3. **Windows** 等个人文库出现「[文库桥] 桌面插件同步」分类，点击「配对接收端」。输入刚才的配对码，核对首次安装列表，再决定是否信任。配对后可在「接收预览」查看版本差异。

> [!IMPORTANT]
> 配对会授权接收端自动安装该发布端今后签名分发的插件。插件能访问文库，请只信任自己控制的电脑和已核实来源的插件。首次使用建议备份，并先用一个插件试跑。

## 自定义同步

- **同步范围**按设备保存。取消勾选后跳过该插件及其设置，不会卸载已有插件。
- **插件设置**支持每 5、15、30 或 60 分钟检查一次。可以关闭偏好同步，也可单独跳过坚果云插件。
- **接收预览**核验发布端签名，显示待安装、待更新、同版、本机较新或跳过的原因。安装时再由当前 Zotero 检查兼容性。
- **暂停和解除配对**均保留已安装插件。了解[偏好支持范围、占用空间和安全退出方法](使用说明.md)。

## 测试与构建

当前声明支持 Zotero 7.0 至 11.x。0.3.0 的同一份 XPI 在下列桌面版本完成了安装和运行测试。

| 系统 | 11.0 | 10.0.6 | 9.0.3 | 8.0.4 | 7.0.32 |
| --- | :---: | :---: | :---: | :---: | :---: |
| [macOS · 运行记录](https://github.com/PengyuLaider/Zotero-Bridge/actions/runs/52492373364/job/162393468889) | ✓ | ✓ | ✓ | ✓ | ✓ |
| Windows | ✓ | ✓ | ✓ | ✓ | ✓ |

测试使用独立配置和临时文库，检查启动、菜单、设置页注册、搜索、签名清单、接收预览、示例插件重装及停用后重新启用。测试不登录真实账号。跨设备远程 WebDAV 传输、移动设备及每种第三方插件组合仍需在各自环境验证。

用 Python 3.10+ 和 Node.js 22+ 运行以下命令，无需第三方依赖。

```sh
python3 build.py
python3 tests/host.py /path/to/zotero
```

[构建脚本](build.py)会先运行 [Node 测试](test.cjs)，再生成可安装的 XPI 和带 SHA-512 摘要的 [更新清单](update.json)。第二条命令可选，参数是 Zotero 可执行文件的路径。也可以查看 [macOS 兼容性测试](https://github.com/PengyuLaider/Zotero-Bridge/actions/workflows/compatibility.yml)。

<details>
<summary>English · Quick start</summary>

Zotero Bridge distributes desktop plugins from a trusted computer through a signed manifest in your personal Zotero library. Packages are stored as attachments via WebDAV. The interface is in Chinese.

Install the same XPI on both computers running Zotero 7–11. In Zotero, choose Tools → Plugins → gear → Install Plugin From File. Use the same Zotero account and personal WebDAV location. Open Tools → 文库桥 → 打开同步面板. Choose 设为发布端 on the Mac, wait for sync, then choose 配对接收端 on the receiver. Read the pairing code directly from the Mac. Pairing authorizes future automatic plugin installations. Only pair computers you control.

</details>

---

本项目由社区独立开发，与 Zotero、坚果云官方无隶属关系。
