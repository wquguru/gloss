import { buildPrompt } from "./tweet.js";
import { GROK_HOME, planNavigation, recordConversation, sameDestination, isActive } from "./session.js";
import { normalizeSettings } from "./settings.js";
import { computeWindowBounds } from "./layout.js";

export const PENDING_TTL_MS = 2 * 60 * 1000;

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

  async function show(targetUrl, senderWindowId, settings, notify) {
    const tab = await grokTab();
    if (tab) {
      if (!sameDestination(tab.url, targetUrl)) {
        await tabs.update(tab.id, { url: targetUrl, active: true });
      } else if (notify) {
        await tabs.sendMessage(tab.id, { type: "xreader:pending" }).catch(() => {});
      }
      await windows.update(tab.windowId, { focused: true });
      return { tabId: tab.id, reused: true };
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
    return { tabId, reused: false };
  }

  async function ask(statusUrl, senderWindowId) {
    const settings = await loadSettings();
    const { session } = await storage.get("session");
    const plan = planNavigation(session, now(), settings.rotateHours);
    const text = buildPrompt(settings.template, statusUrl);
    await storage.set({
      session: plan.session,
      pending: { text, fresh: plan.fresh, rotateHours: settings.rotateHours, createdAt: now() },
    });
    const result = await show(plan.targetUrl, senderWindowId, settings, true);
    return { ...result, targetUrl: plan.targetUrl, fresh: plan.fresh, text };
  }

  async function open(senderWindowId) {
    const settings = await loadSettings();
    const { session } = await storage.get("session");
    const target = isActive(session, now(), settings.rotateHours) ? session.conversationUrl : GROK_HOME;
    return show(target, senderWindowId, settings, false);
  }

  async function takePending(senderTabId) {
    const { pending, grok } = await storage.get(["pending", "grok"]);
    if (!pending || grok?.tabId !== senderTabId) return null;
    await storage.set({ pending: null });
    if (now() - pending.createdAt > PENDING_TTL_MS) return null;
    return pending;
  }

  async function onConversation(senderTabId, href) {
    const { session, grok } = await storage.get(["session", "grok"]);
    if (grok?.tabId !== senderTabId) return session ?? null;
    const next = recordConversation(session, href, now());
    if (next !== session) await storage.set({ session: next });
    return next ?? null;
  }

  async function newSession() {
    await storage.set({ session: null });
    const tab = await grokTab();
    if (tab) await tabs.update(tab.id, { url: GROK_HOME });
  }

  async function onWindowRemoved(windowId) {
    const { grok } = await storage.get("grok");
    if (grok?.windowId === windowId) await storage.set({ grok: null });
  }

  async function handleMessage(message, sender) {
    switch (message?.type) {
      case "xreader:ask":
        return ask(message.url, sender.tab?.windowId);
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

  return { ask, open, takePending, onConversation, newSession, onWindowRemoved, handleMessage };
}
