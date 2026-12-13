import { chromium } from "playwright";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:https";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const root = fileURLToPath(new URL("..", import.meta.url));
const dist = join(root, "dist");
const fixtures = join(root, "tests/e2e/fixtures");
const timeline = await readFile(join(fixtures, "timeline.html"), "utf8");
const grok = await readFile(join(fixtures, "grok.html"), "utf8");
const detailPage = await readFile(join(fixtures, "detail.html"), "utf8");
const profile = await mkdtemp(join(tmpdir(), "xreader-e2e-"));
const keyFile = join(profile, "key.pem");
const certFile = join(profile, "cert.pem");
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", keyFile, "-out", certFile, "-days", "1", "-subj", "/CN=x.com"], { stdio: "ignore" });

const server = createServer({ key: await readFile(keyFile), cert: await readFile(certFile) }, (req, res) => {
  const { pathname } = new URL(req.url, "https://x.com");
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(pathname.startsWith("/i/grok") ? grok : /\/status\/\d+/.test(pathname) ? detailPage : timeline);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address();

const context = await chromium.launchPersistentContext(profile, {
  channel: "chromium",
  headless: true,
  ignoreHTTPSErrors: true,
  args: [
    `--disable-extensions-except=${dist}`,
    `--load-extension=${dist}`,
    `--host-resolver-rules=MAP x.com 127.0.0.1:${port}, MAP pbs.twimg.com ~NOTFOUND`,
    "--ignore-certificate-errors",
    "--no-proxy-server",
  ],
});

const step = (name) => console.log(`ok - ${name}`);
const composer = '[contenteditable="true"]';
const textOf = (page) => page.evaluate((sel) => document.querySelector(sel)?.innerText ?? "", composer);
const waitText = (page, needle = "") =>
  page.waitForFunction(([sel, n]) => (document.querySelector(sel)?.innerText ?? "").includes(n) && document.querySelector(sel).innerText.trim(), [composer, needle]);

try {
  let worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  const storage = (fn, arg) => worker.evaluate(fn, arg);

  const feed = await context.newPage();
  await feed.goto("https://x.com/home");
  await feed.waitForSelector("[data-xreader-button]");
  assert.equal(await feed.locator("[data-xreader-button]").count(), 2);
  const placement = await feed.evaluate(() => {
    const ours = document.querySelector("article [data-xreader-button]");
    const grok = document.querySelector('[aria-label="Explain this post"]').parentElement;
    return { afterGrok: grok.nextElementSibling === ours, icon: Boolean(ours.querySelector("svg")), label: ours.getAttribute("aria-label") };
  });
  assert.deepEqual(placement, { afterGrok: true, icon: true, label: "理解（注疏）" });
  const looks = await feed.evaluate(() => {
    const style = document.createElement("style");
    style.textContent = ".xreader-ask { border: 1px solid rgb(83, 100, 113); padding: 2px 10px; margin-left: 8px; }";
    document.head.appendChild(style);
    const grokButton = document.querySelector('[aria-label="Explain this post"]');
    const ours = document.querySelector("article [data-xreader-button]");
    const box = (el) => {
      const c = getComputedStyle(el);
      return [el.getBoundingClientRect().width, el.getBoundingClientRect().height, c.borderTopWidth, c.paddingLeft, c.marginLeft].join("|");
    };
    return { same: box(grokButton) === box(ours), grok: box(grokButton), ours: box(ours) };
  });
  assert.equal(looks.same, true, `icon button should match the Grok button even with stale CSS: ${JSON.stringify(looks)}`);
  const legacy = await feed.evaluate(() => {
    const ours = document.querySelector('article[data-testid="tweet"] [data-xreader-button]');
    const share = document.querySelector('article[data-testid="tweet"] [aria-label="Share post"]');
    const rect = (el) => [el.getBoundingClientRect().width, el.getBoundingClientRect().height].join("x");
    return { text: ours.textContent.trim(), sameClass: ours.className === share.className, sameBox: rect(ours) === rect(share), last: ours.parentElement === ours.closest('[role="group"]').lastElementChild };
  });
  assert.deepEqual(legacy, { text: "", sameClass: true, sameBox: true, last: true });
  step("icon button sits right after the native Grok button, matches its box even with stale CSS; older design gets an icon cloned from its own action buttons");

  const detail = await context.newPage();
  await detail.goto("https://x.com/carol/status/333");
  await detail.waitForSelector("#reply-with-link [data-xreader-button]");
  await detail.waitForTimeout(300);
  assert.equal(await detail.locator("#focal [data-xreader-button]").count(), 1);
  assert.equal(await detail.locator('#focal .grok-holder + [data-xreader-cell] > [data-xreader-button]').count(), 1);
  assert.equal(await detail.locator('#focal [role="group"] [data-xreader-button]').count(), 0);
  assert.equal(await detail.locator("#reply-without-link [data-xreader-button]").count(), 0);
  await detail.waitForSelector("#thread-inner [data-xreader-button]");
  assert.equal(await detail.locator("#thread-outer [data-xreader-button]").count(), 2);
  assert.equal(await detail.locator("#thread-inner [data-xreader-button]").count(), 1);
  assert.equal(await detail.locator("#quoted-card [data-xreader-button]").count(), 0);
  await detail.close();
  step("focal post on a status page gets a button from the page url, link-less replies do not; nested posts with their own Grok button get one, quoted cards do not");

  const spa = await context.newPage();
  await spa.goto("https://x.com/i/grok");
  await spa.waitForTimeout(300);
  assert.equal(await spa.locator("[data-xreader-button]").count(), 0);
  await spa.evaluate((html) => {
    history.pushState(null, "", "/home");
    document.body.innerHTML = new DOMParser().parseFromString(html, "text/html").body.innerHTML;
  }, timeline);
  await spa.waitForSelector("[data-xreader-button]");
  assert.equal(await spa.locator("[data-xreader-button]").count(), 2);
  await spa.close();
  step("a tab opened on Grok gets buttons after navigating in-page to the feed");

  const tabsOf = () =>
    storage(() => chrome.tabs.query({}).then((ts) => ts.map((t) => ({ id: t.id, url: t.url, split: t.splitViewId, windowId: t.windowId }))));
  const grokState = () => storage(() => chrome.storage.local.get("grok").then(({ grok: g }) => g));
  const splitOf = async (urlPart) => (await tabsOf()).find((t) => (t.url ?? "").includes(urlPart))?.split;

  const popupPromise = context.waitForEvent("page");
  await feed.locator("[data-xreader-button]").first().click();
  let popup = await popupPromise;
  await waitText(popup);
  assert.equal(new URL(popup.url()).pathname, "/i/grok");
  assert.equal((await textOf(popup)).replace(/\n+/g, "\n").trim(), "理解https://x.com/alice/status/111");
  assert.equal(await popup.evaluate(() => window.__submitted), 0);
  assert.ok((await popup.evaluate(() => window.__inputs)) > 0, "editor should receive input events");
  step("first click opens grok and fills prompt without sending");

  const feedSplit = await splitOf("/home");
  assert.ok(feedSplit > 0, "feed tab should be in a split view");
  assert.equal(await splitOf("/i/grok"), feedSplit);
  step("grok tab is split side by side with the feed tab");

  const requestId = "5935fc4e-b5d9-4379-aacc-e88d9d226541";
  await popup.evaluate((id) => fetch(`/rest/app-chat/share_links?conversationId=${id}&pageSize=100`), requestId);
  await popup.waitForTimeout(800);
  const { session: fromRequest } = await storage(() => chrome.storage.local.get("session"));
  assert.equal(fromRequest.conversationUrl, `https://x.com/i/grok/c/${requestId}`);
  assert.equal(new URL(popup.url()).pathname, "/i/grok");
  step("conversation id read from Grok requests while the address bar stays on /i/grok");

  await popup.evaluate(() => history.pushState({}, "", "/i/grok/c/conv-1"));
  await popup.waitForTimeout(1500);
  const { session } = await storage(() => chrome.storage.local.get("session"));
  assert.equal(session.conversationUrl, "https://x.com/i/grok/c/conv-1");
  step("conversation url recorded as current session");

  const pagesBefore = context.pages().length;
  await feed.locator("[data-xreader-button]").nth(1).dblclick();
  await popup.waitForTimeout(800);
  await waitText(popup, "bob");
  assert.equal(context.pages().length, pagesBefore);
  assert.equal(new URL(popup.url()).pathname, "/i/grok/c/conv-1");
  assert.equal(
    (await textOf(popup)).replace(/\n+/g, "\n").trim(),
    "理解https://x.com/alice/status/111\n理解https://x.com/bob/status/222",
  );
  step("double click on another post reuses the same tab and appends exactly once");

  const extensionId = new URL(worker.url()).host;
  const extensionsPage = await context.newPage();
  await extensionsPage.goto("chrome://extensions/");
  await extensionsPage.evaluate(() => chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }));
  const restarted = context.waitForEvent("serviceworker");
  await extensionsPage.evaluate((id) => chrome.developerPrivate.reload(id, { failQuietly: true }), extensionId);
  worker = await restarted;
  await extensionsPage.close();
  await feed.bringToFront();
  await feed.waitForFunction(() => document.querySelectorAll("[data-xreader-button]").length === 2);
  await popup.evaluate(() => history.pushState({}, "", "/i/grok/c/c440c3f5-cc1e-459b-9ca0-e64d60499d08"));
  await popup.waitForTimeout(500);
  const afterReload = await storage(() => chrome.storage.local.get("session"));
  assert.equal(afterReload.session.conversationUrl, "https://x.com/i/grok/c/c440c3f5-cc1e-459b-9ca0-e64d60499d08");
  step("after extension reload, conversation in the already open grok tab is still recorded");

  const otherFeed = await context.newPage();
  await otherFeed.goto("https://x.com/notifications");
  await otherFeed.waitForSelector("[data-xreader-button]");
  const movedAfterReload = context.waitForEvent("page");
  await otherFeed.locator("[data-xreader-button]").nth(1).click();
  const popupAfterMove = await movedAfterReload;
  await waitText(popupAfterMove);
  assert.equal(new URL(popupAfterMove.url()).pathname, "/i/grok/c/c440c3f5-cc1e-459b-9ca0-e64d60499d08");
  assert.equal((await textOf(popupAfterMove)).replace(/\n+/g, "\n").trim(), "理解https://x.com/bob/status/222");
  step("clicking from another tab keeps the same grok conversation");

  const backHome = context.waitForEvent("page");
  await feed.locator("[data-xreader-button]").first().click();
  popup = await backHome;
  await waitText(popup);
  assert.equal(new URL(popup.url()).pathname, "/i/grok/c/c440c3f5-cc1e-459b-9ca0-e64d60499d08");
  await otherFeed.close();
  step("grok returns to the first feed tab with the same conversation");

  await storage(() =>
    chrome.storage.local.get("session").then(({ session: s }) => chrome.storage.local.set({ session: { ...s, startedAt: 0 } })),
  );
  await feed.waitForTimeout(2100);
  const navigated = popup.waitForURL((url) => url.pathname === "/i/grok");
  await feed.locator("[data-xreader-button]").first().click();
  await navigated;
  await waitText(popup);
  assert.equal((await textOf(popup)).replace(/\n+/g, "\n").trim(), "理解https://x.com/alice/status/111");
  await popup.waitForSelector(".xreader-toast");
  assert.match(await popup.textContent(".xreader-toast"), /12 小时/);
  step("expired session rotates to a new grok conversation with a notice");

  await storage(() => chrome.storage.local.set({ settings: { template: "解释：{url}", buttonLabel: "问Grok" } }));
  await feed.waitForFunction(() => document.querySelectorAll("[data-xreader-button]")[1]?.title === "问Grok（注疏）");
  assert.equal(await feed.locator("[data-xreader-button]").first().getAttribute("title"), "问Grok（注疏）");
  step("settings change relabels existing buttons live");

  await feed.reload();
  await feed.waitForSelector("[data-xreader-button]");
  assert.equal(await feed.locator("[data-xreader-button]").nth(1).getAttribute("title"), "问Grok（注疏）");
  step("custom label applied after reload");

  await feed.locator("[data-xreader-button]").nth(1).click();
  await waitText(popup, "解释：");
  assert.match((await textOf(popup)).replace(/\n+/g, "\n").trim(), /解释：https:\/\/x\.com\/bob\/status\/222$/);
  step("custom prompt template used");

  const feed2 = await context.newPage();
  await feed2.goto("https://x.com/explore");
  await feed2.waitForSelector("[data-xreader-button]");
  const moved = context.waitForEvent("page");
  const oldClosed = popup.waitForEvent("close");
  await feed2.locator("[data-xreader-button]").first().click();
  const grok2 = await moved;
  await oldClosed;
  await waitText(grok2);
  assert.equal((await textOf(grok2)).replace(/\n+/g, "\n").trim(), "解释：https://x.com/alice/status/111");
  const exploreSplit = await splitOf("/explore");
  assert.ok(exploreSplit > 0);
  const grok2Id = (await grokState()).tabId;
  assert.equal((await tabsOf()).find((t) => t.id === grok2Id).split, exploreSplit);
  step("grok follows to a different feed tab and the old grok tab closes");

  await storage(() => chrome.storage.local.set({ settings: { displayMode: "popup" } }));
  await grok2.close();
  await feed.waitForTimeout(2100);
  const reopened = context.waitForEvent("page");
  await feed.locator("[data-xreader-button]").first().click();
  const popup2 = await reopened;
  await waitText(popup2);
  assert.equal((await textOf(popup2)).replace(/\n+/g, "\n").trim(), "理解https://x.com/alice/status/111");
  const { windowId } = await grokState();
  assert.equal(await storage((id) => chrome.windows.get(id).then((w) => w.type), windowId), "popup");
  step("popup display mode opens a separate docked window");

  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  await options.waitForSelector("#stats-body:not([hidden])");
  const counted = await options.evaluate(() => ({
    today: Number(document.getElementById("kpi-today").textContent),
    bubbles: [...document.querySelectorAll(".avatar-bubble")].map((a) => a.getAttribute("href")),
    badge: null,
  }));
  counted.badge = await storage(() => chrome.action.getBadgeText({}));
  assert.ok(counted.today >= 5, `today ${counted.today}`);
  assert.equal(counted.badge, String(counted.today));
  assert.deepEqual(counted.bubbles, ["https://x.com/alice", "https://x.com/bob"]);
  const people = await storage(() => chrome.storage.local.get("stats").then((r) => r.stats.people));
  assert.deepEqual(
    Object.fromEntries(Object.entries(people).map(([h, p]) => [h, p.avatar])),
    { alice: "https://pbs.twimg.com/profile_images/111/alice_x96.jpg", bob: null },
  );
  assert.equal(await options.locator('.avatar-bubble[href="https://x.com/bob"]').textContent(), "B");
  await options.click('[data-tab="settings"]');
  await options.waitForSelector('[data-view="settings"]:not([hidden])');
  assert.equal(await options.isHidden('[data-view="overview"]'), true);
  options.on("dialog", (dialog) => dialog.accept());
  await options.click('[data-tab="overview"]');
  await options.click("#clear-stats");
  await options.waitForSelector("#stats-empty:not([hidden])");
  assert.equal(await storage(() => chrome.action.getBadgeText({})), "");
  step("options overview shows today's asks, author bubbles and the badge; clearing resets both");

  const grokBefore = (await grokState()).tabId;
  const pagesBeforeOpen = context.pages().length;
  const openLabel = await options.textContent("#open-session");
  const hasConversation = Boolean((await storage(() => chrome.storage.local.get("session"))).session?.conversationUrl);
  assert.equal(openLabel, hasConversation ? "打开当前会话" : "打开 Grok");
  await options.click("#open-session");
  await options.waitForFunction(async () => {
    const { trace } = await chrome.storage.local.get("trace");
    return trace.some((e) => e.event === "open");
  });
  const opened = await storage(() => chrome.storage.local.get("trace").then((r) => r.trace.filter((e) => e.event === "open").pop()));
  assert.equal((await grokState()).tabId, grokBefore);
  assert.equal(context.pages().length, pagesBeforeOpen);
  assert.ok(opened.senderTabId != null, "open was routed through a feed tab");
  assert.equal(await storage(() => chrome.runtime.getManifest().action.default_popup ?? null), null);
  assert.equal(await options.getAttribute("#follow-author", "href"), "https://x.com/intent/follow?screen_name=wquguru");
  assert.match(await options.textContent("#follow-author"), /@wquguru/);
  assert.equal(await options.isVisible("#links-empty"), true);
  await options.fill('#link-form [name="url"]', "javascript:alert(1)");
  await options.click('#link-form [type="submit"]');
  await options.waitForSelector('#toast[data-show="true"]');
  assert.equal(await options.locator(".link-item").count(), 0);
  await options.fill('#link-form [name="title"]', "");
  await options.fill('#link-form [name="url"]', "x-downloader.com");
  await options.click('#link-form [type="submit"]');
  await options.waitForSelector(".link-item");
  await options.reload();
  await options.waitForSelector(".link-item");
  const quick = await options.evaluate(() => {
    const a = document.querySelector(".link-item a");
    return { href: a.getAttribute("href"), rel: a.rel, target: a.target, policy: a.referrerPolicy, name: a.querySelector(".name").textContent };
  });
  assert.deepEqual(quick, { href: "https://x-downloader.com/", rel: "noopener noreferrer", target: "_blank", policy: "no-referrer", name: "x-downloader.com" });
  assert.deepEqual(await storage(() => chrome.storage.local.get("links").then((r) => r.links)), [{ title: "x-downloader.com", url: "https://x-downloader.com/" }]);
  await options.click(".link-item .remove");
  await options.waitForSelector("#links-empty:not([hidden])");
  assert.deepEqual(await storage(() => chrome.storage.local.get("links").then((r) => r.links)), []);
  step("quick links: only https is accepted, saved locally, opened without referrer, removable");
  step("options page opens the current grok conversation through the background, reusing its tab");
  console.log("e2e passed");
} finally {
  await context.close();
  server.close();
  await rm(profile, { recursive: true, force: true });
}
