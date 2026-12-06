<div align="center">

<img src="src/static/icons/icon-128.png" alt="注疏图标" width="128" />

# 注疏 · Gloss

**中文** | [English](README.en.md)

刷 X 时，让这个扒着帖子卡片挑眉偷看的小人，帮你把 Grok 摊在旁边读帖——不用切标签，也不用丢进度。

Chrome MV3 扩展 · v0.9.0 · MIT

<img src="docs/demo.gif" width="800" alt="点帖子旁的偷看小人，Grok 在右侧分屏打开，输入框已填好「理解<帖子链接>」" />

</div>

## 它干什么

- **帖子旁多一个偷看小人**：在 `x.com` 每条帖子右上角、X 原生 Grok「Explain this post」按钮旁边出现（没有原生按钮的帖子，则在底部操作栏显示文字按钮）。
- **一键分屏填好问题**：点一下，就在旁边打开 `x.com/i/grok`（优先用 Chrome 原生分屏，不支持时自动降级为停靠右侧的小窗口），输入框已填好 `理解<帖子链接>`。它只负责递纸条，**永远由你按回车发送**。
- **会话自动续杯**：默认 12 小时内复用同一个 Grok 会话，方便顺着上下文连环追问；超时后下次点击自动开新会话。
- **工具栏角标 & 设置页**：角标显示今日提问数。点开设置页：
  - **概览**：今日 / 本周 / 累计提问次数、30 天趋势、按小时热力图、常问博主气泡图，以及「我的快捷链接」（自己添常用工具网站，仅限 `https`，只存本机）。
  - **设置**：自定义提问模板、按钮悬停提示、显示方式（分屏 / 独立窗口）、会话轮换时长。

<p align="center"><img src="docs/overview-zh.jpg" width="720" alt="设置页概览：30 天趋势、按小时热力图和最常问的博主" /></p>

## 安装

Chrome Web Store 正在上架中，目前从源码安装：

```bash
npm install && npm run build
```

打开 `chrome://extensions`，启用右上角 **开发者模式**，点击 **加载已解压的扩展程序**，选中生成的 `dist/` 目录即可。

## 克制与隐私

不嵌 iframe、不改响应头、不自动发送、不抓取内容、不代你点赞关注发帖。无服务器、无埋点、无远程代码，所有数据只存在本机 `chrome.storage.local`；统计保留 90 天、不含帖子链接，随时可一键清空。详见 [PRIVACY.md](PRIVACY.md)。

| 权限 | 用途 |
| --- | --- |
| `storage` | 保存设置与本地统计 |
| `scripting` | 安装或更新后给已打开的 `x.com` 页面重新注入脚本 |
| `alarms` | 每 15 分钟刷新一次工具栏角标 |
| `https://x.com/*` | 仅在 X 页面运行 |

## 开发

```bash
npm run lint   # 代码检查
npm test       # 单元测试
npm run e2e    # 端到端测试
npm run build  # 构建到 dist/
npm run pack   # 打出商店上架用 zip
```

本仓库约定代码里不写注释，贡献前请先看 [AGENTS.md](AGENTS.md)。遇到 bug 请顺手在设置页点「复制诊断信息」附在 Issue 里，省得大家盲人摸象。

## 免责声明与许可

本项目与 X Corp. 及 xAI 无关联，X、Grok 均为各自所有者的商标。基于 [MIT](LICENSE) 许可开源。

关注作者 [@wquguru](https://x.com/wquguru)
