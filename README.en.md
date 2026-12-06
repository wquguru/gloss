<div align="center">

<img src="src/static/icons/icon-128.png" alt="Gloss icon" width="128" />

# Gloss (注疏)

[中文](README.md) | **English**

Put Grok right beside your X timeline—guided by a nosy little guy peeking over a post card with a raised eyebrow. No tab hopping, no losing your scroll.

Chrome MV3 Extension · v0.9.0 · MIT

<img src="docs/demo.gif" width="800" alt="Clicking the peeking button next to a post opens Grok in a split view with the post link already filled in" />

</div>

## What it does

- **A peeking button on every post**: Sits at the top right of each `x.com` post, right next to X's native Grok "Explain this post" button (posts without the native button get a text button in the bottom action bar).
- **One click, side-by-side**: Opens `x.com/i/grok` beside your feed using Chrome's native split view (or a right-docked popup window when split view isn't available) and pre-fills `理解<post url>`. It only passes the note—**you always press Enter to send**.
- **Conversation reuse**: Keeps the same Grok thread alive for 12 hours by default so you can ask follow-ups in context, then starts a fresh one automatically once time's up.
- **Toolbar badge & Options page**: The badge shows today's ask count. Click the toolbar icon to open:
  - **Overview**: Today / this week / all-time counts, 30-day trend, hourly heatmap, top-asked authors bubble chart, and **Quick Links** (add your own favorite tool sites; `https` only, stored locally).
  - **Settings**: Prompt template, button hover tooltip, display mode (split view / popup window), and session rotation hours.

<p align="center"><img src="docs/overview-en.jpg" width="720" alt="Options overview: 30-day trend, hourly heatmap and the authors you ask about most" /></p>

## Install

Chrome Web Store listing is on the way. For now, build from source:

```bash
npm install && npm run build
```

Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and select the `dist/` folder.

## Restraint & Privacy

No iframes, no header stripping, no auto-sending, no scraping, and zero liking, following, or posting on your behalf. No servers, no telemetry, no remote code—everything lives locally in `chrome.storage.local`. Stats stay for 90 days, store no post URLs, and clear in one click. See [PRIVACY.md](PRIVACY.md).

| Permission | Purpose |
| --- | --- |
| `storage` | Save your settings and local stats |
| `scripting` | Re-inject scripts into already-open `x.com` tabs after install or update |
| `alarms` | Refresh the toolbar badge every 15 minutes |
| `https://x.com/*` | Run only on X pages |

## Development

```bash
npm run lint   # lint
npm test       # unit tests
npm run e2e    # end-to-end tests
npm run build  # build to dist/
npm run pack   # package zip for the store
```

This repo has a strict no-comments rule—read [AGENTS.md](AGENTS.md) before contributing. Filing a bug? Click **Copy diagnostic info** on the Options page and paste it in the issue so we don't have to guess in the dark.

## Disclaimer & License

Gloss is not affiliated with X Corp. or xAI. X and Grok are trademarks of their respective owners. Licensed under [MIT](LICENSE).

Follow [@wquguru](https://x.com/wquguru) on X
