<div align="center">

<img src="src/static/icons/icon-128.png" alt="注疏图标" width="128" />

# 注疏 · Gloss

**中文** | [English](README.en.md)

刷 X 时，这个扒着帖子挑眉偷看的小人，能帮你把 Grok 摊在旁边读帖——不切标签，不丢进度。

Chrome MV3 扩展 · v0.9.0 · MIT

<img src="docs/demo.gif" width="800" alt="点帖子旁的偷看小人，Grok 在右侧分屏打开，输入框已填好「理解<帖子链接>」" />

</div>

## 它能干什么

- **帖子旁多一个偷看小人**：就在 `x.com` 每条帖子右上角、X 原生 Grok「Explain this post」按钮旁边（没有原生按钮的帖子，会改在底部操作栏放一个文字按钮）。
- **一键分屏，问题填好**：点一下就在旁边打开 `x.com/i/grok`（优先用 Chrome 原生分屏，不支持就自动换成靠右的小窗口），输入框里已经填好 `理解<帖子链接>`。它只管递纸条，**回车永远由你按**。
- **会话自动续杯**：默认 12 小时内接着用同一个 Grok 会话，顺着上下文连环追问；到点后，下次点开自动开新的。
- **工具栏角标 & 设置页**：角标显示今日提问数。点开设置页：
  - **概览**：今日 / 本周 / 累计提问次数、30 天趋势、按小时热力图、最常问的博主气泡图，还有「我的快捷链接」（自己添常用工具网站，只支持 `https`，只存本机）。
  - **设置**：自定义提问模板、按钮悬停提示、显示方式（分屏 / 独立窗口）、会话轮换时长。

<p align="center"><img src="docs/overview-zh.jpg" width="720" alt="设置页概览：30 天趋势、按小时热力图和最常问的博主" /></p>

## 安装

Chrome Web Store 正在上架中，目前先从源码装：

```bash
npm install && npm run build
```

打开 `chrome://extensions`，开启右上角 **开发者模式**，点 **加载已解压的扩展程序**，选中生成的 `dist/` 目录就行。

## 克制与隐私

不嵌 iframe、不改响应头、不自动发送、不抓内容、不替你点赞关注发帖。没有服务器、没有埋点、没有远程代码，所有数据都只存在本机 `chrome.storage.local` 里；统计保留 90 天，不存帖子链接，随时一键清空。详见 [PRIVACY.md](PRIVACY.md)。

| 权限 | 用途 |
| --- | --- |
| `storage` | 保存设置和本地统计 |
| `scripting` | 安装或更新后，给已经打开的 `x.com` 页面重新注入脚本 |
| `alarms` | 每 15 分钟刷新一次工具栏角标 |
| `https://x.com/*` | 只在 X 页面运行 |

## 开发

```bash
npm run lint   # 代码检查
npm test       # 单元测试
npm run e2e    # 端到端测试
npm run build  # 构建到 dist/
npm run pack   # 打出商店上架用 zip
```

这个仓库约定代码里不写注释，贡献前请先看 [AGENTS.md](AGENTS.md)。遇到 bug 时，顺手在设置页点一下「复制诊断信息」贴进 Issue，省得大家盲人摸象。

## 免责声明与许可

本项目和 X Corp.、xAI 没有关联，X 和 Grok 都是各自所有者的商标。代码按 [MIT](LICENSE) 协议开源。

关注作者 [@wquguru](https://x.com/wquguru)
