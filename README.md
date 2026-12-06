<div align="center">

<img src="docs/icon.png" alt="注疏图标" width="128" />

<h1>注疏 · Gloss</h1>

<p>刷 X 时间线时，一键把 Grok 摊在旁边读帖、追问，不用来回切页面。</p>

<p>简体中文 · <a href="README.en.md">English</a></p>

<p>
  <a href="https://github.com/wquguru/gloss/releases"><img src="https://img.shields.io/badge/Chrome_Web_Store-即将上架-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Chrome Web Store 即将上架" /></a>
  <a href="https://github.com/wquguru/gloss/releases/latest"><img src="https://img.shields.io/badge/Download-Releases-181717?style=for-the-badge&logo=github&logoColor=white" alt="Download Releases" /></a>
  <a href="https://x.com/wquguru"><img src="https://img.shields.io/badge/Follow-@wquguru-000000?style=for-the-badge&logo=x&logoColor=white" alt="Follow @wquguru on X" /></a>
</p>

<p>觉得顺手的话，给仓库点个 ⭐ Star，方便以后找回来。</p>

<img src="docs/demo.gif" width="800" alt="在 x.com 帖子右上角点击灯泡图标，浏览器左右分屏打开 x.com/i/grok 并自动填入当前帖子链接等待回车发送" />

<p><sub>场景：刷时间线看到一条想深入了解的帖子，点帖子右上角的灯泡图标，右侧分屏打开 Grok 并填好链接，按回车就能边看解读边继续刷。</sub></p>

</div>

## 安装

目前支持 **Chrome**（其他 Chromium 浏览器未测试）。Chrome 应用商店即将上架，现在可以直接从 Releases 手动安装：

1. 前往 [Releases](https://github.com/wquguru/gloss/releases/latest) 下载最新的 `.zip` 压缩包并解压。
2. 在 Chrome 地址栏打开 `chrome://extensions`，打开右上角的 **开发者模式**。
3. 点击 **加载已解压的扩展程序**，选择刚才解压出来的目录即可。

<details>
<summary>从源码构建</summary>

```bash
git clone https://github.com/wquguru/gloss.git
cd gloss
npm install && npm run build
```

构建完成后，按上面的步骤在 `chrome://extensions` 中加载 `dist/` 目录。

</details>

## 用法

1. 打开 `x.com`，每条帖子右上角、X 自带 Grok「Explain this post」图标的右边，会出现一个灯泡图标按钮（没有原生 Grok 图标的帖子，会在底部操作栏显示文字按钮）。
2. 点一下按钮，当前标签页会和 `https://x.com/i/grok` 左右分屏（使用 Chrome 原生分屏，需要 Chrome 158+）；如果当前版本不支持分屏，会自动在屏幕右侧打开一个停靠的独立小窗口。
3. Grok 输入框已经自动填好「理解<帖子链接>」，你自己按回车发送。
4. 同一个 Grok 会话默认复用 12 小时，你可以继续点其他帖子或直接追问；超过时间后，下一次点击会自动开启新会话并提示。

**选项页（右键工具栏扩展图标 → 选项）**

- 提问模板、按钮文字
- 显示方式（分屏 / 独立窗口）、窗口宽度
- 会话轮换小时数、立即开新会话
- 「复制诊断信息」（反馈 bug 时用）

所有设置自动保存，界面支持浅色和深色主题。

## 名字的由来

经学里，「注」用来解释经文，「疏」再进一步解释注；中世纪抄本也有把注释（gloss）写在经文页边的传统。这个扩展姑且把刷到的帖子当成「经」，让 Grok 在旁边作「注」，你在同一个会话里接着追问，就算作「疏」了。拿治经的词来配刷推特确实有点大题小做，但把注释摊在正文旁边看这件事，倒真挺贴切。

## 合规设计

- 不把 `x.com` 嵌进 iframe，不删除或篡改任何安全响应头。
- 从不自动发送消息，只把内容填进输入框，发送永远由你按下回车触发。
- 不抓取页面数据，不点赞、不关注、不发帖，没有任何后台请求。
- Grok 运行在普通标签页或独立窗口中，登录状态照常保持。
- 双击按钮不会重复多开标签页。

## 权限与隐私

| 权限 | 用来做什么 |
| --- | --- |
| `storage` | 在本地保存你的选项设置和当前会话信息 |
| `alarms` | 每 15 分钟刷新一次工具栏角标上的今日提问次数 |
| `scripting` | 扩展安装或更新后，把按钮重新注入已打开的 `x.com` 标签页，无需手动刷新 |
| `https://x.com/*` | 只在 X 页面上运行，不接触其他网站 |

无服务器、无上传的统计或埋点、无远程代码。使用统计（工具栏角标、设置页「概览」里的趋势、勤快度热力图和常问博主气泡图）也只在本机计算，保留 90 天，可一键清空。所有数据只保存在本机的 `chrome.storage.local`，详见 [PRIVACY.md](PRIVACY.md)。

## 常见问题

<details>
<summary>和 X 自带的「Explain this post」按钮有什么区别？</summary>

X 自带按钮零安装、不用离开当前页面，随手看一眼很方便。注疏把 Grok 放在旁边分屏，刷着时间线就能看解读；同一个会话里可以连续问多条帖子、顺着上下文追问，提问模板也能按自己的习惯改。

</details>

<details>
<summary>Chrome 版本低于 158，不支持分屏怎么办？</summary>

扩展会自动改用停靠在屏幕右侧的独立小窗口，照样可以边刷边看。你也可以随时在选项页里手动切换显示方式，或调整独立窗口宽度。

</details>

<details>
<summary>帖子下面没有出现按钮怎么办？</summary>

通常是 X 页面结构改版导致的。请右键工具栏扩展图标进入选项页，点击 **复制诊断信息**，贴进 [GitHub Issue](https://github.com/wquguru/gloss/issues) 里反馈。

</details>

<details>
<summary>这个扩展要付费吗？</summary>

扩展完全免费且开源。Grok 本身的调用次数和额度按你当前 X 账号的规则计算。

</details>

## 开发

```bash
npm run lint   # 代码检查
npm test       # Vitest 单元测试
npm run e2e    # 真实 Chromium 端到端测试
```

代码库约定不写注释，贡献前请先阅读 [AGENTS.md](AGENTS.md)。提 bug 时请在选项页点「复制诊断信息」贴进 issue。

## 免责声明与许可

- **免责声明**：本项目与 X Corp. 和 xAI 无关联。X、Grok 均为各自所有者的商标。
- **许可证**：[MIT License](LICENSE)
- **关注作者**：欢迎在 X 上关注 [@wquguru](https://x.com/wquguru)。
