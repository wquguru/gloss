<div align="center">

<img src="docs/icon.png" alt="Gloss icon" width="128" />

<h1>Gloss</h1>

<p>Open Grok right next to your X timeline to unpack posts and ask follow-ups without losing your scroll.</p>

<p><a href="README.md">简体中文</a> · English</p>

<p>
  <a href="https://github.com/wquguru/gloss/releases"><img src="https://img.shields.io/badge/Chrome_Web_Store-Coming_Soon-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Chrome Web Store Coming Soon" /></a>
  <a href="https://github.com/wquguru/gloss/releases/latest"><img src="https://img.shields.io/badge/Download-Releases-181717?style=for-the-badge&logo=github&logoColor=white" alt="Download Releases" /></a>
  <a href="https://x.com/wquguru"><img src="https://img.shields.io/badge/Follow-@wquguru-000000?style=for-the-badge&logo=x&logoColor=white" alt="Follow @wquguru on X" /></a>
</p>

<p>If Gloss saves you a few tab switches, leave a ⭐ on the repo.</p>

<img src="docs/demo.gif" width="800" alt="Clicking the lightbulb button at the top right of an x.com post opens x.com/i/grok in a Chrome split view with the post link pre-filled in the prompt box" />

<p><sub>Clicking the lightbulb at the top right of a post opens Grok beside your timeline with the post URL already filled in—just press Enter.</sub></p>

</div>

## Installation

Built for **Chrome** (other Chromium browsers are untested). The Chrome Web Store listing is coming soon; in the meantime, install from Releases:

1. Download the latest `.zip` from [Releases](https://github.com/wquguru/gloss/releases/latest) and extract it.
2. Open `chrome://extensions` in Chrome and turn on **Developer mode**.
3. Click **Load unpacked** and select the extracted folder.

<details>
<summary>Build from source</summary>

```bash
git clone https://github.com/wquguru/gloss.git
cd gloss
npm install && npm run build
```

Then load the generated `dist/` folder via `chrome://extensions`.

</details>

## Usage

1. Browse `x.com`. Gloss adds a lightbulb button to the top right of each post, right next to X's native Grok "Explain this post" icon (posts without the native icon get a text button in the bottom action bar instead).
2. Click it to open `https://x.com/i/grok` side by side with your current tab using Chrome's native split view (Chrome 158+). On earlier versions, Gloss opens a standalone window docked to the right side of your screen.
3. The Grok prompt box is pre-filled with the prompt and post link. Press Enter whenever you're ready to send.
4. Gloss reuses the same Grok conversation for 12 hours by default so you can keep asking about more posts in one thread. Once it expires, the next click starts a new conversation and notifies you.

**Options page (right-click the toolbar icon → Options)**

- Prompt template and button label
- Display mode (split view or standalone window) and window width
- Session rotation interval (in hours) and a button to start a new session immediately
- **Copy diagnostic info** for bug reports

Settings save automatically, and the options page supports both light and dark themes.

## Why "Gloss"?

In medieval manuscripts, a *gloss* was a commentary written in the margin right next to the text; in classical Chinese scholarship, *zhu* (注) annotated the canon and *shu* (疏) expanded on those notes. This extension treats your X feed as the text, puts Grok in the margin to annotate it, and lets you keep drilling down in the same thread. Calling tweets "scripture" is obviously a stretch, though reading the commentary alongside the source still makes sense.

## Built with Restraint

- Never embeds `x.com` in an iframe and never strips security response headers.
- Never auto-sends prompts—it only fills the input box, and you always press Enter.
- No scraping, no liking, following, or posting, and no background network requests.
- Grok runs in a normal browser tab or window with your existing X login intact.
- Double-clicking the button won't open duplicate tabs.

## Permissions & Privacy

| Permission | Purpose |
| --- | --- |
| `storage` | Saves your settings and active session state locally |
| `alarms` | Refreshes the toolbar badge with today's ask count every 15 minutes |
| `scripting` | Re-injects the button into already-open `x.com` tabs after install or update so you don't need to refresh |
| `https://x.com/*` | Limits the extension to X pages only |

No servers, no uploaded analytics, and no remote code. Usage stats (toolbar badge, plus the trend, hour heatmap and author bubbles on the options page) are computed locally, kept 90 days and can be cleared in one click. All data stays on your device in `chrome.storage.local`. See [PRIVACY.md](PRIVACY.md) for details.

## FAQ

<details>
<summary>How is this different from X's built-in "Explain this post" button?</summary>

X's built-in button needs zero setup and keeps you on the same page, which is convenient for quick lookups. Gloss puts Grok side by side so you can keep scrolling your timeline while reading explanations, ask about multiple posts in one conversation, follow up with context, and customize your prompt template.

</details>

<details>
<summary>What if my Chrome version is older than 158?</summary>

Native split view requires Chrome 158+. On older versions, Gloss automatically falls back to a standalone window docked on the right side of your screen. You can also switch modes or adjust the window width anytime in Options.

</details>

<details>
<summary>What if the button doesn't show up on posts?</summary>

X occasionally updates its page structure, which can affect button placement. Right-click the toolbar icon, open **Options**, click **Copy diagnostic info**, and paste it into a [GitHub issue](https://github.com/wquguru/gloss/issues).

</details>

<details>
<summary>Does Gloss cost anything?</summary>

No—the extension is free and open source under MIT. Grok usage limits still follow your X account tier as usual.

</details>

## Development

```bash
npm run lint   # lint
npm test       # unit tests (Vitest)
npm run e2e    # end-to-end tests in real Chromium
```

This repository keeps source files free of comments. Read [AGENTS.md](AGENTS.md) before contributing, and attach **Copy diagnostic info** from the Options page when filing a bug.

## Disclaimer & License

- **Disclaimer**: Gloss is not affiliated with X Corp. or xAI. X and Grok are trademarks of their respective owners.
- **License**: [MIT](LICENSE)
- **Follow**: [@wquguru](https://x.com/wquguru) on X.
