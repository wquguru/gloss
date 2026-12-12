import { buildPrompt, canonicalStatusUrl, parseStatusUrl } from "./tweet.js";
import { badgeFor, emptyStats, recordAsk, recordSession, summarize } from "./stats.js";
import { GROK_HOME, conversationIdFrom, isGrokHome, isGrokPage, emptySession, isActive, planNavigation, recordConversation, sameDestination } from "./session.js";
import { normalizeSettings } from "./settings.js";
import { computeWindowBounds } from "./layout.js";

export const PENDING_TTL_MS = 2 * 60 * 1000;
export const TRACE_LIMIT = 40;
export const DUPLICATE_ASK_MS = 2000;
const SPLIT_NONE = -1;

export function createController({ storage, tabs, windows, action = null, extensionOrigin = null, now = () => Date.now() }) {
  async function statsSummary() {
    const { stats } = await storage.get("stats");
    return summarize(stats, now());
  }

  async function refreshBadge() {
    if (!action) return null;
    const badge = badgeFor(await statsSummary());
    await Promise.all([
      action.setBadgeText({ text: badge.text }),
      action.setBadgeBackgroundColor({ color: "#1d9bf0" }),
      action.setTitle({ title: badge.title }),
    ]).catch(() => {});
    return badge;
  }

  async function updateStats(change) {
    const { stats } = await storage.get("stats");
    await storage.set({ stats: change(stats) });
    await refreshBadge();
  }

  let traceQueue = Promise.resolve();

  function trace(event, data = {}) {
    traceQueue = traceQueue
      .then(async () => {
        const { trace: entries = [] } = await storage.get("trace");
        const next = [...(entries ?? []), { at: now(), event, ...data }].slice(-TRACE_LIMIT);
        await storage.set({ trace: next });
      })
      .catch(() => {});
    return traceQueue;
  }

  async function loadSettings() {
    const { settings } = await storage.get("settings");
    return normalizeSettings(settings);
  }

  async function grokTab() {
    const { grok } = await storage.get("grok");
    if (!grok) return null;
    let tab;
    try {
      tab = await tabs.get(grok.tabId);
    } catch {
      await storage.set({ grok: null });
      return null;
    }
    if (isGrokPage(tab.url || tab.pendingUrl)) return tab;
    await storage.set({ grok: null });
    await trace("grok-tab-left", { tabId: tab.id });
    return null;
  }

  async function notify(tabId) {
    await tabs.sendMessage(tabId, { type: "xreader:pending" }).catch(() => {});
  }

  async function showing(tab, targetUrl) {
    if (sameDestination(tab.url, targetUrl)) return true;
    const targetId = conversationIdFrom(targetUrl);
    if (!targetId || !isGrokHome(tab.url)) return false;
    const { grok } = await storage.get("grok");
    return grok?.tabId === tab.id && grok.conversationId === targetId;
  }

  async function deliver(tab, targetUrl, withPrompt) {
    if (!(await showing(tab, targetUrl))) {
      await tabs.update(tab.id, { url: targetUrl, active: true });
      return;
    }
    await tabs.update(tab.id, { active: true });
    if (withPrompt) await notify(tab.id);
  }

  function inSplit(tab) {
    return tab?.splitViewId != null && tab.splitViewId !== SPLIT_NONE;
  }

  async function showSplit(targetUrl, senderTab, withPrompt) {
    const sender = await tabs.get(senderTab.id);
    const existing = await grokTab();
    if (existing && inSplit(existing) && existing.splitViewId === sender.splitViewId) {
      await deliver(existing, targetUrl, withPrompt);
      return { tabId: existing.id, reused: true, mode: "split" };
    }
    if (inSplit(sender)) return null;
    const created = await tabs.create({ url: targetUrl, windowId: sender.windowId, index: sender.index + 1, active: false });
    await storage.set({ grok: { tabId: created.id, windowId: sender.windowId } });
    try {
      await tabs.createSplit([sender.id, created.id]);
    } catch (error) {
      await tabs.remove(created.id).catch(() => {});
      await storage.set({ grok: existing ? { tabId: existing.id, windowId: existing.windowId } : null });
      throw error;
    }
    if (existing) await tabs.remove(existing.id).catch(() => {});
    await tabs.update(created.id, { active: true });
    if (withPrompt) await notify(created.id);
    return { tabId: created.id, reused: false, mode: "split" };
  }

  async function showPopup(targetUrl, senderWindowId, settings, withPrompt) {
    const tab = await grokTab();
    if (tab) {
      await deliver(tab, targetUrl, withPrompt);
      await windows.update(tab.windowId, { focused: true });
      return { tabId: tab.id, reused: true, mode: "popup" };
    }
    let base = null;
    if (senderWindowId != null) base = await windows.get(senderWindowId).catch(() => null);
    const bounds = computeWindowBounds(base, settings.windowWidth);
    const options = { url: targetUrl, type: "popup", focused: true };
    let created;
    try {
      created = await windows.create({ ...options, ...bounds });
    } catch {
      created = await windows.create({ ...options, width: bounds.width });
    }
    const tabId = created.tabs[0].id;
    await storage.set({ grok: { tabId, windowId: created.id } });
    if (withPrompt) await notify(tabId);
    return { tabId, reused: false, mode: "popup" };
  }

  async function show(targetUrl, senderTab, settings, withPrompt) {
    const canSplit = settings.displayMode === "split" && typeof tabs.createSplit === "function" && senderTab?.id != null;
    if (canSplit) {
      const shown = await showSplit(targetUrl, senderTab, withPrompt).catch(async (error) => {
        await trace("split-failed", { error: String(error?.message ?? error) });
        return null;
      });
      if (shown) return shown;
    }
    return showPopup(targetUrl, senderTab?.windowId, settings, withPrompt);
  }

  async function currentSession() {
    const { session } = await storage.get("session");
    if (session) return session;
    const tab = await grokTab();
    if (!tab || !conversationIdFrom(tab.url)) {
      await trace("adopt-skipped", { tabId: tab?.id ?? null, url: tab?.url ?? null });
      return session ?? null;
    }
    const adopted = { conversationUrl: tab.url, startedAt: now() };
    await storage.set({ session: adopted });
    await trace("adopted", { tabId: tab.id, url: tab.url });
    return adopted;
  }

  let actionQueue = Promise.resolve();
  let lastAsk = { url: null, at: -Infinity };

  function serialized(task) {
    const run = actionQueue.then(task);
    actionQueue = run.catch(() => null);
    return run;
  }

  function ask(statusUrl, senderTab, avatar = null) {
    return serialized(async () => {
      if (lastAsk.url === statusUrl && now() - lastAsk.at < DUPLICATE_ASK_MS) {
        await trace("ask-duplicate-ignored");
        return { ignored: true };
      }
      lastAsk = { url: statusUrl, at: now() };
      return askNow(statusUrl, senderTab, avatar);
    });
  }

  async function askNow(statusUrl, senderTab, avatar) {
    const settings = await loadSettings();
    const session = await currentSession();
    const plan = planNavigation(session, now(), settings.rotateHours);
    const text = buildPrompt(settings.template, statusUrl);
    const handle = parseStatusUrl(statusUrl)?.user ?? null;
    await storage.set({
      session: { ...plan.session, asks: (plan.session.asks ?? 0) + 1 },
      pending: { text, fresh: plan.fresh, rotateHours: settings.rotateHours, createdAt: now() },
    });
    await trace("ask", { senderTabId: senderTab?.id ?? null, session: session?.conversationUrl ?? null, target: plan.targetUrl });
    await updateStats((stats) => recordAsk(stats, { now: now(), handle, avatar }));
    const result = await show(plan.targetUrl, senderTab, settings, true);
    await trace("shown", { mode: result.mode, tabId: result.tabId, reused: result.reused });
    return { ...result, targetUrl: plan.targetUrl, fresh: plan.fresh, text };
  }

  async function openNow(senderTab) {
    const settings = await loadSettings();
    const session = await currentSession();
    const target = isActive(session, now(), settings.rotateHours) ? session.conversationUrl : GROK_HOME;
    await trace("open", { senderTabId: senderTab?.id ?? null, target });
    return show(target, senderTab, settings, false);
  }

  function open(senderTab) {
    return serialized(() => openNow(senderTab));
  }

  async function recentFeedTab(windowId) {
    if (typeof tabs.query !== "function") return null;
    const query = windowId == null ? { url: "https://x.com/*" } : { url: "https://x.com/*", windowId };
    const found = await tabs.query(query).catch(() => []);
    const feeds = found.filter((tab) => !isGrokPage(tab.url));
    feeds.sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0));
    return feeds[0] ?? null;
  }

  function openFromPage(pageTab) {
    return serialized(async () => {
      const feed = await recentFeedTab(pageTab?.windowId);
      if (!feed) return openNow({ windowId: pageTab?.windowId ?? null });
      await tabs.update(feed.id, { active: true });
      return openNow(feed);
    });
  }

  let takeQueue = Promise.resolve();

  function takePending(senderTabId) {
    const run = takeQueue.then(async () => {
      const { pending, grok } = await storage.get(["pending", "grok"]);
      if (!pending || grok?.tabId !== senderTabId) return null;
      await storage.set({ pending: null });
      if (now() - pending.createdAt > PENDING_TTL_MS) return null;
      return pending;
    });
    takeQueue = run.catch(() => null);
    return run;
  }

  async function expirePending() {
    return (takeQueue = takeQueue.then(async () => {
      const { pending } = await storage.get("pending");
      if (pending && now() - pending.createdAt > PENDING_TTL_MS) await storage.set({ pending: null });
    }).catch(() => null));
  }

  function onConversation(senderTabId, href, source = "content") {
    return serialized(() => recordFromTab(senderTabId, href, source));
  }

  async function recordFromTab(senderTabId, href, source) {
    const { session, grok } = await storage.get(["session", "grok"]);
    if (!conversationIdFrom(href)) {
      if (grok?.tabId === senderTabId) await trace("grok-url", { source, tabId: senderTabId, url: href });
      return session ?? null;
    }
    if (grok?.tabId !== senderTabId) {
      await trace("conversation-ignored", { source, tabId: senderTabId, grokTabId: grok?.tabId ?? null, url: href });
      return session ?? null;
    }
    await storage.set({ grok: { ...grok, conversationId: conversationIdFrom(href) } });
    const next = recordConversation(session, href, now());
    if (next !== session) {
      await storage.set({ session: next });
      await trace("conversation-recorded", { source, tabId: senderTabId, url: href });
      await updateStats((stats) => recordSession(stats, now()));
    }
    return next ?? null;
  }

  function newSession() {
    return serialized(async () => {
      await storage.set({ session: emptySession(now()) });
      const tab = await grokTab();
      if (tab) await tabs.update(tab.id, { url: GROK_HOME });
    });
  }

  function onTabRemoved(tabId) {
    return serialized(async () => {
      const { grok } = await storage.get("grok");
      if (grok?.tabId !== tabId) return;
      await storage.set({ grok: null });
      await trace("grok-tab-closed", { tabId });
    });
  }

  function onWindowRemoved(windowId) {
    return serialized(async () => {
      const { grok } = await storage.get("grok");
      if (grok?.windowId === windowId) await storage.set({ grok: null });
    });
  }

  function fromExtensionPage(sender) {
    return Boolean(extensionOrigin) && typeof sender?.url === "string" && sender.url.startsWith(extensionOrigin);
  }

  const EXTENSION_PAGE_MESSAGES = new Set(["xreader:clear-stats", "xreader:new-session", "xreader:open", "xreader:status"]);

  async function handleMessage(message, sender) {
    if (EXTENSION_PAGE_MESSAGES.has(message?.type) && !fromExtensionPage(sender)) {
      await trace("message-rejected", { type: message.type });
      return null;
    }
    switch (message?.type) {
      case "xreader:ask": {
        const parsed = typeof message.url === "string" ? parseStatusUrl(message.url) : null;
        if (!parsed) return null;
        return ask(canonicalStatusUrl(parsed), sender.tab, typeof message.avatar === "string" ? message.avatar : null);
      }
      case "xreader:clear-stats":
        await storage.set({ stats: emptyStats(now()) });
        await refreshBadge();
        return statsSummary();
      case "xreader:take":
        return takePending(sender.tab?.id);
      case "xreader:conversation":
        return typeof message.url === "string" ? onConversation(sender.tab?.id, message.url, message.via === "request" ? "request" : "content") : null;
      case "xreader:new-session":
        return newSession();
      case "xreader:open":
        return openFromPage(sender.tab);
      case "xreader:status": {
        const { session, grok, trace: entries } = await storage.get(["session", "grok", "trace"]);
        return {
          session: session ?? null,
          grok: grok ?? null,
          trace: entries ?? [],
          settings: await loadSettings(),
          stats: await statsSummary(),
        };
      }
      default:
        return null;
    }
  }

  return { ask, open, openFromPage, takePending, expirePending, onConversation, newSession, onTabRemoved, onWindowRemoved, handleMessage, trace, refreshBadge };
}
