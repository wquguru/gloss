import { buildPrompt } from "./tweet.js";
import { GROK_HOME, conversationIdFrom, emptySession, isActive, planNavigation, recordConversation, sameDestination } from "./session.js";
import { normalizeSettings } from "./settings.js";
import { computeWindowBounds } from "./layout.js";

export const PENDING_TTL_MS = 2 * 60 * 1000;
const SPLIT_NONE = -1;

export function createController({ storage, tabs, windows, now = () => Date.now() }) {
  async function loadSettings() {
    const { settings } = await storage.get("settings");
    return normalizeSettings(settings);
  }

  async function grokTab() {
    const { grok } = await storage.get("grok");
    if (!grok) return null;
    try {
      return await tabs.get(grok.tabId);
    } catch {
      await storage.set({ grok: null });
      return null;
    }
  }

  async function notify(tabId) {
    await tabs.sendMessage(tabId, { type: "xreader:pending" }).catch(() => {});
  }

  async function deliver(tab, targetUrl, withPrompt) {
    if (!sameDestination(tab.url, targetUrl)) {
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
      const shown = await showSplit(targetUrl, senderTab, withPrompt).catch(() => null);
      if (shown) return shown;
    }
    return showPopup(targetUrl, senderTab?.windowId, settings, withPrompt);
  }

  async function currentSession() {
    const { session } = await storage.get("session");
    if (session) return session;
    const tab = await grokTab();
    if (!tab || !conversationIdFrom(tab.url)) return session ?? null;
    const adopted = { conversationUrl: tab.url, startedAt: now() };
    await storage.set({ session: adopted });
    return adopted;
  }

  async function ask(statusUrl, senderTab) {
    const settings = await loadSettings();
    const session = await currentSession();
    const plan = planNavigation(session, now(), settings.rotateHours);
    const text = buildPrompt(settings.template, statusUrl);
    await storage.set({
      session: plan.session,
      pending: { text, fresh: plan.fresh, rotateHours: settings.rotateHours, createdAt: now() },
    });
    const result = await show(plan.targetUrl, senderTab, settings, true);
    return { ...result, targetUrl: plan.targetUrl, fresh: plan.fresh, text };
  }

  async function open(senderTab) {
    const settings = await loadSettings();
    const session = await currentSession();
    const target = isActive(session, now(), settings.rotateHours) ? session.conversationUrl : GROK_HOME;
    return show(target, senderTab, settings, false);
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

  async function onConversation(senderTabId, href) {
    const { session, grok } = await storage.get(["session", "grok"]);
    if (grok?.tabId !== senderTabId) return session ?? null;
    const next = recordConversation(session, href, now());
    if (next !== session) await storage.set({ session: next });
    return next ?? null;
  }

  async function newSession() {
    await storage.set({ session: emptySession(now()) });
    const tab = await grokTab();
    if (tab) await tabs.update(tab.id, { url: GROK_HOME });
  }

  async function onTabRemoved(tabId) {
    const { grok } = await storage.get("grok");
    if (grok?.tabId === tabId) await storage.set({ grok: null });
  }

  async function onWindowRemoved(windowId) {
    const { grok } = await storage.get("grok");
    if (grok?.windowId === windowId) await storage.set({ grok: null });
  }

  async function handleMessage(message, sender) {
    switch (message?.type) {
      case "xreader:ask":
        return ask(message.url, sender.tab);
      case "xreader:take":
        return takePending(sender.tab?.id);
      case "xreader:conversation":
        return onConversation(sender.tab?.id, message.url);
      case "xreader:new-session":
        return newSession();
      case "xreader:status": {
        const { session } = await storage.get("session");
        return { session: session ?? null, settings: await loadSettings() };
      }
      default:
        return null;
    }
  }

  return { ask, open, takePending, onConversation, newSession, onTabRemoved, onWindowRemoved, handleMessage };
}
