# AGENTS.md

Gloss (注疏, formerly XReader) is a Chrome MV3 extension. User-facing name and store listing come from `src/static/_locales/{zh_CN,en}`; internal identifiers keep the `xreader` prefix (message types, `data-xreader-*`, `__xreaderFeed` / `__xreaderGrok`, `xreader.css`) so orphaned scripts and stylesheets from older installs are still recognized. It adds a button next to each post on x.com. Clicking it shows `https://x.com/i/grok` beside the feed and fills `理解<post url>` into the Grok composer. Default display is Chrome native split view (`chrome.tabs.createSplit([feedTab, grokTab])`, available in Chrome 158+); if the API is missing, the feed tab is already split with another tab, or `createSplit` throws, it falls back to a popup window docked to the right. `settings.displayMode` (`split` | `popup`) chooses. The user presses Enter. A Grok conversation is reused until it is older than `rotateHours` (default 12), then the next click starts a new one.

## Compliance boundaries (do not cross)

These exist because X's Terms of Service (section 4) forbid circumventing technical limitations and its automation rules forbid scripting the website.

- Never embed x.com in an iframe and never strip `X-Frame-Options` / CSP headers (no `declarativeNetRequest` header rules).
- Never submit to Grok automatically. The extension only fills the composer; sending is always a human action.
- Never dispatch synthetic input/beforeinput events or set editor text directly (they carry `isTrusted: false`). Fill only via `execCommand("insertText")`; if that fails, copy to clipboard and tell the user to paste.
- Only fill on `https://x.com/i/grok*` pages, and only into a composer (textarea or contenteditable) labelled like "Ask anything"/Grok; never a post, reply or unlabelled field.
- `ask` / `open` are serialized and an identical ask within `DUPLICATE_ASK_MS` (2 s) is ignored, so double clicks never open extra tabs or reload pages.
- No scheduled, batched or background requests to x.com, no scraping, no posting, liking or following.
- Grok runs in a normal top-level tab (split view) or popup window so first-party cookies and storage work unchanged.

## Layout

| Path | Role |
| --- | --- |
| `src/lib/tweet.js` | Parse status URLs, build prompts, find and decorate post articles |
| `src/lib/session.js` | Conversation URL parsing, rotation planning, destination matching |
| `src/lib/controller.js` | Background logic with injected `storage` / `tabs` / `windows`; split view with popup fallback; fully unit tested |
| `src/lib/composer.js` | Locate and fill the Grok textarea (React-safe native setter) |
| `src/lib/settings.js`, `src/lib/layout.js` | Settings normalization, popup bounds |
| `src/background.js` | Wires the controller to `chrome.*` events only |
| `src/content/x.js` | Content script on all x.com pages; skips decorating while the page is `/i/grok*` so SPA navigation from Grok to the feed still gets buttons |
| `src/content/grok.js` | Content script for the Grok page: takes pending prompt, reports conversation URL |
| `src/lib/links.js` | User-added quick links on the options page: https-only parsing, dedupe, 20-link cap |
| `src/lib/stats.js` | Local usage stats: per-day/hour counts, sessions, authors + avatars (90-day retention), summary, persona, badge, bubble packing |
| `src/lib/options-view.js` | Options page view model: session status, countdown, presets, trace formatting, stats formatting |
| `src/options.js`, `src/static/options.{html,css}` | Options page with 概览 (status + stats) / 设置 tabs, in X's visual language (600px column, hairline dividers, black pill buttons, blue accent; auto-save, light/dark) |
| `src/static/manifest.json`, `src/static/_locales/`, `src/static/xreader.css` | Manifest, localized name/description, content-script CSS |
| `scripts/build.js` | esbuild bundle into `dist/` (load this folder unpacked) |
| `scripts/pack.js` | Zips `dist/` into `gloss-<version>.zip` after checking manifest and package versions match and that it is not a dev build |
| `scripts/install-local.js`, `scripts/dev-key.txt` | Dev build with the public `key` from `dev-key.txt` (fixed id `gnppfjigjdminikcpldfichchhiondgo`, `version_name` `<version>-dev`) copied to the local unpacked folder; never shipped to the store |
| `scripts/e2e.js` | Real Chromium + extension against a local HTTPS server mapped to x.com |
| `scripts/check-comments.js` | Comment ban for HTML, SVG, CSS and hook files |
| `src/static/icons/` | Logo ("peek" mascot: orange-red gradient tile, a black round character with raised brows peeking over a white post card). `icon.svg` is the master, `icon-16.svg` a pixel-tuned 16px variant; `npm run icons` renders `icon-{16,32,48,128}.png` |

Keep logic in `src/lib/` as pure, dependency-injected modules with unit tests. Entry files in `src/background.js` and `src/content/` should stay thin glue.

## Message protocol

| type | from | effect |
| --- | --- | --- |
| `xreader:ask` `{url, avatar}` | x.js | re-parsed into a canonical `https://x.com/<user>/status/<id>` (anything else is dropped), then plan session, store `pending`, split / open / navigate / notify the Grok tab |
| `xreader:take` | grok.js | returns and clears `pending` (only for the tracked Grok tab, TTL 2 min) |
| `xreader:pending` | background → grok.js | prompt is ready, call `take` |
| `xreader:conversation` `{url, via}` | grok.js | records the conversation URL and starts its clock; `via` is `address` or `request` |
| `xreader:new-session` | options | clears the session and sends the Grok tab home |
| `xreader:open` | options | opens Grok (current conversation or home) beside the most recently used x.com feed tab in the options window, or a docked popup if there is none |
| `xreader:status` | options | returns `{session, grok, trace, settings, stats}` (stats is the summary) |
| `xreader:clear-stats` | options | resets `stats`, refreshes the badge, returns the empty summary |

Clicking the toolbar icon opens the options page (`chrome.runtime.openOptionsPage`). `new-session`, `open`, `status` and `clear-stats` are accepted only when `sender.url` starts with the extension's own origin (`extensionOrigin`); content scripts get `null` and a `message-rejected` trace entry. Expired `pending` is also swept on startup and on the 15-minute alarm. The tracked Grok tab is only used while its URL is an `https://x.com/i/grok*` page; once the user navigates it elsewhere it is forgotten (never navigated back, messaged or closed). Trace entries never contain post URLs.

As of 2026-12 x.com keeps the address bar on `/i/grok` after a message is sent, so `grok.js` also reads the conversation id from the page's own Grok API request URLs (`PerformanceObserver` on resource entries, e.g. `grok.com/rest/app-chat/share_links?conversationId=<uuid>`; `conversationIdFromRequest` accepts only https `grok.com` / `x.com` / `api.x.com` and UUID ids) and reports `https://x.com/i/grok/c/<id>`. This only reads URLs the page already requested; it never sends requests. An id in the address bar always wins over request ids. The id last reported by the tracked tab is kept as `grok.conversationId`, so a tab still showing `/i/grok` with that conversation is reused without a reload. The background also records conversations from `chrome.tabs.onUpdated` URL changes of the tracked Grok tab, so it keeps working when a content script is orphaned by an extension reload. On install/update, `x.js` / `grok.js` are re-injected into open x.com tabs; each script guards against running twice via `globalThis.__xreaderFeed` / `__xreaderGrok` unless the previous instance is orphaned. If `session` is missing entirely, the Grok tab's current conversation URL is adopted. `session {conversationUrl: null}` means "intentionally fresh" (after rotation or reset) and is never back-filled from the tab. `takePending` is serialized so a prompt is delivered once.

Storage (`chrome.storage.local`): `settings`, `session {conversationUrl, startedAt, asks}`, `stats {since, total, totalSessions, days{YYYY-MM-DD: {count, sessions, hours[24], authors}}, people{handle: {avatar, last}}}`, `grok {tabId, windowId, conversationId}`, `links [{title, url}]` (user-added, https only, empty by default; never ship preset third-party links), `pending {text, fresh, rotateHours, createdAt}`.

## Commands

```sh
npm install          # also sets core.hooksPath=.githooks
npm run lint         # eslint (incl. local/no-comments) + scripts/check-comments.js
npm test             # vitest unit tests (jsdom)
npm run e2e          # build + real Chromium end-to-end test
npm run build        # outputs dist/
npm run install-local # lint + test + dev build (manifest key pins the extension id) copied to $GLOSS_LOCAL_DIR or ~/Library/Application Support/gloss-local
npm run pack         # build + gloss-<version>.zip for the Chrome Web Store (manifest and package versions must match)
```

## Rules

- No comments anywhere in code: JS, CSS, HTML, shell hooks. `eslint` rule `local/no-comments` and `scripts/check-comments.js` enforce it; inline eslint directives are disabled too. Express intent through names and tests.
- The pre-commit hook (`.githooks/pre-commit`) runs `npm run lint` and `npm test`; do not bypass it with `--no-verify`.
- Run `npm run e2e` after changing content scripts, the manifest, or the controller.
- Every bug fix gets a unit test that fails without it.
- Split view rules: the Grok tab is reused only while it shares `splitViewId` with the sender tab; otherwise a new Grok tab is split next to the sender and the old one is closed. The session URL keeps the conversation across moves.
- X DOM is the most fragile part. As of 2026-12 x.com posts are plain `article` elements without `data-testid="tweet"` and without `<a><time>` links. The Gloss button is an icon button inserted right after the native Grok "Explain this post" button (found by `svg[data-icon="icon-logo-grok"]`, copying its exact `className` and nothing else, own line icon of the peeking mascot, `ICON_PATHS` in `src/lib/tweet.js`). Buttons are marked with `data-xreader-button`, never the legacy `.xreader-ask` class, because stylesheets injected by older versions stay in open pages and would add a border; in the older X design still served on some pages (e.g. the focal post) the header has a `button[aria-label="Grok actions"]` instead (`findLegacyGrokButton`, also matched by its logo path `M12.745 20.54…` in any UI language), and the Gloss button is a clone of it (classes and inline color kept, attributes and icon replaced) in a `data-xreader-cell` copy of its holder right after it, never also in the action bar; posts with neither Grok button get the same icon in a clone of the last native action-bar button (`findActionTemplate`: same classes and inline color, count and test ids stripped) wrapped in a `data-xreader-cell` copy of its cell; there is no text button, and bars without an icon button to copy get nothing. `findActionBar` picks the `[role="group"]` whose `aria-label` reads like "19 replies, 13 reposts, ... views" (skipping "Seek slider"). The Grok composer is a `contenteditable` div (`aria-label="Ask anything"`), not a textarea; `fillComposer` uses only `execCommand("insertText")` and trusts its return value, because Grok's editor renders asynchronously and re-checking text caused triple inserts. `findStatusUrl` tries, in order: status links inside the action bar (`/status/<id>/analytics`), timestamp links, any own status link outside quoted posts (`[role="link"]` / nested `article`), then the page URL — only for the first top-level post on the page (the focal post), never for replies. A nested `article` is decorated only when it has its own Grok button (X renders full posts this way inside threads/conversations); nested articles without one are quoted cards and are skipped. When X changes markup, update `src/lib/tweet.js` / `src/lib/composer.js`, their unit tests, and `tests/e2e/fixtures/` together.
- Stats never leave the device and hold no post URLs. Avatars are only `pbs.twimg.com/profile_images` URLs (stored as `_x96`, everything else dropped; the options page swaps in `_x96` / `_200x200` / `_400x400` by rendered size × devicePixelRatio, and bubbles are capped at 56px radius so sparse data stays small) read from the clicked post's `img[alt="@handle"]`, loaded with `referrerpolicy="no-referrer"`, with an initial-letter fallback. The toolbar badge shows today's count, refreshed on every change, on startup and by a 15-minute `alarms` tick so it resets after midnight.
- The options page shows a diagnostics trace (`storage.trace`, last 40 events); ask users for "复制诊断信息" output before guessing at field bugs.
