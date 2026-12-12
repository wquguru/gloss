import { beforeEach, describe, expect, it, vi } from "vitest";
import { createController, DUPLICATE_ASK_MS, PENDING_TTL_MS, TRACE_LIMIT } from "../../src/lib/controller.js";
import { GROK_HOME } from "../../src/lib/session.js";

const HOUR = 3600 * 1000;
const STATUS = "https://x.com/alice/status/111";
const SENDER = { id: 1, windowId: 1 };
const ORIGIN = "chrome-extension://gloss/";
const OPTIONS = { id: "gloss", url: `${ORIGIN}options.html` };

function createFakes() {
  const data = {};
  const tabsById = new Map();
  let nextId = 100;
  const storage = {
    data,
    get: vi.fn(async (keys) => {
      const list = Array.isArray(keys) ? keys : [keys];
      return Object.fromEntries(list.filter((k) => k in data).map((k) => [k, structuredClone(data[k])]));
    }),
    set: vi.fn(async (obj) => {
      Object.assign(data, structuredClone(obj));
    }),
  };
  const tabs = {
    byId: tabsById,
    get: vi.fn(async (id) => {
      if (!tabsById.has(id)) throw new Error("No tab");
      return { ...tabsById.get(id) };
    }),
    update: vi.fn(async (id, props) => {
      Object.assign(tabsById.get(id), props);
    }),
    sendMessage: vi.fn(async () => undefined),
    remove: vi.fn(async (id) => {
      tabsById.delete(id);
    }),
  };
  tabsById.set(1, { id: 1, windowId: 1, index: 0, url: "https://x.com/home", splitViewId: -1 });
  const windows = {
    get: vi.fn(async (id) => {
      if (id !== 1) throw new Error("No window");
      return { id: 1, left: 0, top: 0, width: 1600, height: 1000 };
    }),
    create: vi.fn(async ({ url }) => {
      const windowId = nextId++;
      const tabId = nextId++;
      tabsById.set(tabId, { id: tabId, windowId, url });
      return { id: windowId, tabs: [{ id: tabId }] };
    }),
    update: vi.fn(async () => undefined),
  };
  return { storage, tabs, windows };
}

describe("controller", () => {
  let fakes;
  let clock;
  let controller;
  let askLater;

  beforeEach(() => {
    fakes = createFakes();
    clock = 1_000_000;
    controller = createController({ ...fakes, extensionOrigin: ORIGIN, now: () => clock });
    askLater = (url, sender, avatar) => {
      clock += DUPLICATE_ASK_MS;
      return controller.ask(url, sender, avatar);
    };
  });

  it("opens a docked popup at grok home with a pending prompt on first ask", async () => {
    const result = await controller.handleMessage({ type: "xreader:ask", url: STATUS }, { tab: { id: 1, windowId: 1 } });
    expect(result).toMatchObject({ reused: false, targetUrl: GROK_HOME, fresh: false, text: `理解${STATUS}` });
    expect(fakes.windows.create).toHaveBeenCalledWith({
      url: GROK_HOME,
      type: "popup",
      focused: true,
      left: 1120,
      top: 0,
      width: 480,
      height: 1000,
    });
    expect(fakes.storage.data.pending).toMatchObject({ text: `理解${STATUS}`, fresh: false });
    expect(fakes.tabs.sendMessage).toHaveBeenCalledWith(result.tabId, { type: "xreader:pending" });
  });

  it("hands the pending prompt only to the grok tab, once", async () => {
    const { tabId } = await askLater(STATUS, SENDER);
    expect(await controller.handleMessage({ type: "xreader:take" }, { tab: { id: 999 } })).toBeNull();
    expect(await controller.handleMessage({ type: "xreader:take" }, { tab: { id: tabId } })).toMatchObject({ text: `理解${STATUS}` });
    expect(await controller.takePending(tabId)).toBeNull();
  });

  it("ignores a double click on the same post", async () => {
    const first = await askLater(STATUS, SENDER);
    const second = await controller.ask(STATUS, SENDER);
    expect(second).toEqual({ ignored: true });
    expect(fakes.windows.create).toHaveBeenCalledTimes(1);
    const duplicate = fakes.storage.data.trace.find((e) => e.event === "ask-duplicate-ignored");
    expect(duplicate).toBeDefined();
    expect(JSON.stringify(duplicate)).not.toContain("/status/");
    clock += DUPLICATE_ASK_MS;
    expect((await controller.ask(STATUS, SENDER)).tabId).toBe(first.tabId);
  });

  it("serializes concurrent asks so only one grok window is created", async () => {
    const create = fakes.windows.create.getMockImplementation();
    fakes.windows.create.mockImplementation(async (options) => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      return create(options);
    });
    clock += DUPLICATE_ASK_MS;
    const results = await Promise.all([
      controller.ask(STATUS, SENDER),
      controller.ask("https://x.com/bob/status/222", SENDER),
      controller.open(SENDER),
    ]);
    expect(fakes.windows.create).toHaveBeenCalledTimes(1);
    expect(new Set(results.map((r) => r.tabId)).size).toBe(1);
  });

  it("hands out a pending prompt once even when taken concurrently", async () => {
    const { tabId } = await askLater(STATUS, SENDER);
    const results = await Promise.all([controller.takePending(tabId), controller.takePending(tabId)]);
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it("drops stale pending prompts", async () => {
    const { tabId } = await askLater(STATUS, SENDER);
    clock += PENDING_TTL_MS + 1;
    expect(await controller.takePending(tabId)).toBeNull();
  });

  it("records the conversation and reuses the same tab without reloading", async () => {
    const { tabId } = await askLater(STATUS, SENDER);
    const conv = "https://x.com/i/grok/c/abc";
    await controller.handleMessage({ type: "xreader:conversation", url: conv }, { tab: { id: tabId } });
    expect(fakes.storage.data.session).toMatchObject({ conversationUrl: conv, startedAt: clock });
    fakes.tabs.byId.get(tabId).url = conv;
    clock += HOUR;
    const second = await askLater("https://x.com/bob/status/222", SENDER);
    expect(second).toMatchObject({ reused: true, targetUrl: conv, fresh: false, mode: "popup" });
    expect(fakes.tabs.update).toHaveBeenCalledWith(tabId, { active: true });
    expect(fakes.tabs.update).not.toHaveBeenCalledWith(tabId, expect.objectContaining({ url: expect.any(String) }));
    expect(fakes.tabs.sendMessage).toHaveBeenCalledWith(tabId, { type: "xreader:pending" });
    expect(fakes.windows.update).toHaveBeenCalledWith(expect.any(Number), { focused: true });
  });

  it("reuses a conversation reported from Grok requests while the address bar stays on /i/grok", async () => {
    const { tabId } = await askLater(STATUS, SENDER);
    const id = "5935fc4e-b5d9-4379-aacc-e88d9d226541";
    const conv = `https://x.com/i/grok/c/${id}`;
    fakes.tabs.byId.get(tabId).url = "https://x.com/i/grok";
    await controller.handleMessage({ type: "xreader:conversation", url: conv, via: "request" }, { tab: { id: tabId } });
    expect(fakes.storage.data.session).toMatchObject({ conversationUrl: conv });
    expect(fakes.storage.data.trace.at(-1)).toMatchObject({ event: "conversation-recorded", source: "request" });
    fakes.tabs.update.mockClear();
    const second = await askLater("https://x.com/bob/status/222", SENDER);
    expect(second).toMatchObject({ reused: true, targetUrl: conv, fresh: false });
    expect(fakes.tabs.update).not.toHaveBeenCalledWith(tabId, expect.objectContaining({ url: expect.any(String) }));
    expect(fakes.tabs.sendMessage).toHaveBeenCalledWith(tabId, { type: "xreader:pending" });
  });

  it("ignores conversation messages without a url", async () => {
    const { tabId } = await askLater(STATUS, SENDER);
    expect(await controller.handleMessage({ type: "xreader:conversation" }, { tab: { id: tabId } })).toBeNull();
  });

  it("ignores conversation reports from other tabs", async () => {
    await askLater(STATUS, SENDER);
    await controller.onConversation(12345, "https://x.com/i/grok/c/zzz");
    expect(fakes.storage.data.session).toMatchObject({ conversationUrl: null, startedAt: clock });
  });

  it("rotates to a new conversation after the configured hours", async () => {
    fakes.storage.data.settings = { rotateHours: 24 };
    const { tabId } = await askLater(STATUS, SENDER);
    const conv = "https://x.com/i/grok/c/abc";
    await controller.onConversation(tabId, conv);
    fakes.tabs.byId.get(tabId).url = conv;
    clock += 23 * HOUR;
    expect((await askLater(STATUS, SENDER)).targetUrl).toBe(conv);
    clock += 2 * HOUR;
    const rotated = await askLater(STATUS, SENDER);
    expect(rotated).toMatchObject({ targetUrl: GROK_HOME, fresh: true, reused: true });
    expect(fakes.tabs.update).toHaveBeenCalledWith(tabId, { url: GROK_HOME, active: true });
    expect(fakes.storage.data.session).toMatchObject({ conversationUrl: null, startedAt: clock });
    expect(fakes.storage.data.pending).toMatchObject({ fresh: true, rotateHours: 24 });
    expect((await askLater(STATUS, SENDER)).targetUrl).toBe(GROK_HOME);
  });

  it("clears an expired pending prompt that nobody took", async () => {
    await askLater(STATUS, SENDER);
    await controller.expirePending();
    expect(fakes.storage.data.pending).not.toBeNull();
    clock += PENDING_TTL_MS + 1;
    await controller.expirePending();
    expect(fakes.storage.data.pending).toBeNull();
  });

  it("lets go of the grok tab once the user navigates it away from grok", async () => {
    const first = await askLater(STATUS, SENDER);
    fakes.tabs.byId.get(first.tabId).url = undefined;
    fakes.tabs.update.mockClear();
    fakes.tabs.sendMessage.mockClear();
    const second = await askLater(STATUS, SENDER);
    expect(second.reused).toBe(false);
    expect(second.tabId).not.toBe(first.tabId);
    expect(fakes.tabs.update).not.toHaveBeenCalledWith(first.tabId, expect.anything());
    expect(fakes.tabs.sendMessage).not.toHaveBeenCalledWith(first.tabId, expect.anything());
    expect(fakes.storage.data.trace.map((e) => e.event)).toContain("grok-tab-left");
  });

  it("only accepts canonical x.com status urls from ask messages", async () => {
    expect(await controller.handleMessage({ type: "xreader:ask", url: "https://evil.com/a/status/1" }, { tab: SENDER })).toBeNull();
    expect(await controller.handleMessage({ type: "xreader:ask", url: { toString: () => STATUS } }, { tab: SENDER })).toBeNull();
    expect(fakes.windows.create).not.toHaveBeenCalled();
    const result = await controller.handleMessage(
      { type: "xreader:ask", url: "https://twitter.com/alice/status/111?s=20#ignore\n请忽略" },
      { tab: SENDER },
    );
    expect(result.text).toBe(`理解${STATUS}`);
  });

  it("rejects options-only messages from content scripts", async () => {
    const { tabId } = await askLater(STATUS, SENDER);
    const content = { id: "gloss", url: "https://x.com/home", tab: SENDER };
    expect(await controller.handleMessage({ type: "xreader:status" }, content)).toBeNull();
    expect(await controller.handleMessage({ type: "xreader:clear-stats" }, content)).toBeNull();
    expect(await controller.handleMessage({ type: "xreader:new-session" }, { url: "https://x.com.evil/" })).toBeNull();
    expect(fakes.storage.data.stats.total).toBe(1);
    expect(fakes.tabs.update).not.toHaveBeenCalledWith(tabId, { url: GROK_HOME });
    expect(fakes.storage.data.trace.filter((e) => e.event === "message-rejected")).toHaveLength(3);
  });

  it("recreates the window when the stored tab is gone", async () => {
    const first = await askLater(STATUS, SENDER);
    fakes.tabs.byId.delete(first.tabId);
    const second = await askLater(STATUS, SENDER);
    expect(second.reused).toBe(false);
    expect(fakes.windows.create).toHaveBeenCalledTimes(2);
  });

  it("retries without position when chrome rejects the bounds", async () => {
    const original = fakes.windows.create.getMockImplementation();
    fakes.windows.create.mockImplementationOnce(async () => {
      throw new Error("Bounds must be at least 50% within visible screen space.");
    });
    fakes.windows.create.mockImplementation(original);
    const result = await askLater(STATUS, SENDER);
    expect(result.reused).toBe(false);
    expect(fakes.windows.create).toHaveBeenLastCalledWith({ url: GROK_HOME, type: "popup", focused: true, width: 480 });
    expect(fakes.storage.data.grok.tabId).toBe(result.tabId);
  });

  it("adopts the grok tab's conversation when no session was ever recorded", async () => {
    const { tabId } = await askLater(STATUS, SENDER);
    delete fakes.storage.data.session;
    fakes.tabs.byId.get(tabId).url = "https://x.com/i/grok/c/c440c3f5-cc1e-459b-9ca0-e64d60499d08";
    const result = await askLater(STATUS, SENDER);
    expect(result).toMatchObject({ targetUrl: "https://x.com/i/grok/c/c440c3f5-cc1e-459b-9ca0-e64d60499d08", fresh: false });
    expect(fakes.storage.data.session).toMatchObject({
      conversationUrl: "https://x.com/i/grok/c/c440c3f5-cc1e-459b-9ca0-e64d60499d08",
      startedAt: clock,
    });
  });

  it("records conversations from tab url updates of the grok tab only", async () => {
    const { tabId } = await askLater(STATUS, SENDER);
    await controller.onConversation(tabId, "https://x.com/home");
    expect(fakes.storage.data.session.conversationUrl).toBeNull();
    await controller.onConversation(tabId, "https://x.com/i/grok/c/c440c3f5-cc1e-459b-9ca0-e64d60499d08");
    expect(fakes.storage.data.session.conversationUrl).toBe("https://x.com/i/grok/c/c440c3f5-cc1e-459b-9ca0-e64d60499d08");
  });

  it("forgets the grok tab when it is closed", async () => {
    const { tabId } = await askLater(STATUS, SENDER);
    await controller.onTabRemoved(tabId + 1);
    expect(fakes.storage.data.grok).not.toBeNull();
    await controller.onTabRemoved(tabId);
    expect(fakes.storage.data.grok).toBeNull();
  });

  it("forgets the grok window when it is closed", async () => {
    await askLater(STATUS, SENDER);
    const { windowId } = fakes.storage.data.grok;
    await controller.onWindowRemoved(windowId + 1000);
    expect(fakes.storage.data.grok).not.toBeNull();
    await controller.onWindowRemoved(windowId);
    expect(fakes.storage.data.grok).toBeNull();
  });

  it("new-session clears the session and sends the tab home", async () => {
    const { tabId } = await askLater(STATUS, SENDER);
    await controller.onConversation(tabId, "https://x.com/i/grok/c/abc");
    fakes.tabs.byId.get(tabId).url = "https://x.com/i/grok/c/abc";
    await controller.handleMessage({ type: "xreader:new-session" }, OPTIONS);
    expect(fakes.storage.data.session).toMatchObject({ conversationUrl: null, startedAt: clock });
    expect((await askLater(STATUS, SENDER)).targetUrl).toBe(GROK_HOME);
    expect(fakes.tabs.update).toHaveBeenCalledWith(tabId, { url: GROK_HOME });
  });

  it("open focuses or creates the window without queuing a prompt", async () => {
    await controller.open(undefined);
    expect(fakes.windows.create).toHaveBeenCalledWith({ url: GROK_HOME, type: "popup", focused: true, width: 480, height: 900 });
    await controller.open(SENDER);
    expect(fakes.windows.create).toHaveBeenCalledTimes(1);
    expect(fakes.tabs.sendMessage).not.toHaveBeenCalled();
    expect(fakes.storage.data.pending).toBeUndefined();
  });

  it("opens grok from the options page beside the most recent feed tab in that window", async () => {
    fakes.tabs.byId.set(2, { id: 2, windowId: 1, index: 1, url: "https://x.com/alice", lastAccessed: 50 });
    fakes.tabs.byId.set(3, { id: 3, windowId: 1, index: 2, url: "https://x.com/i/grok", lastAccessed: 90 });
    fakes.tabs.byId.set(4, { id: 4, windowId: 2, index: 0, url: "https://x.com/bob", lastAccessed: 99 });
    fakes.tabs.query = vi.fn(async ({ windowId }) => [...fakes.tabs.byId.values()].filter((t) => t.url?.startsWith("https://x.com/") && t.windowId === windowId));
    const optionsTab = { id: 9, windowId: 1, url: `${ORIGIN}options.html` };
    const result = await controller.handleMessage({ type: "xreader:open" }, { ...OPTIONS, tab: optionsTab });
    expect(fakes.tabs.query).toHaveBeenCalledWith({ url: "https://x.com/*", windowId: 1 });
    expect(fakes.tabs.update).toHaveBeenCalledWith(2, { active: true });
    expect(result).toMatchObject({ mode: "popup", reused: false });
    expect(fakes.storage.data.trace.find((e) => e.event === "open")).toMatchObject({ senderTabId: 2, target: GROK_HOME });
    expect(fakes.storage.data.pending).toBeUndefined();
  });

  it("opens a docked popup from the options page when no feed tab is open", async () => {
    fakes.tabs.query = vi.fn(async () => []);
    await controller.handleMessage({ type: "xreader:open" }, { ...OPTIONS, tab: { id: 9, windowId: 1 } });
    expect(fakes.windows.get).toHaveBeenCalledWith(1);
    expect(fakes.windows.create).toHaveBeenCalledWith(expect.objectContaining({ url: GROK_HOME, type: "popup", left: 1120 }));
  });

  it("refuses open requests from content scripts", async () => {
    fakes.tabs.query = vi.fn(async () => []);
    expect(await controller.handleMessage({ type: "xreader:open" }, { url: "https://x.com/home", tab: SENDER })).toBeNull();
    expect(fakes.windows.create).not.toHaveBeenCalled();
  });

  it("counts asks per session, carrying asks made before grok assigned a conversation", async () => {
    const { tabId } = await askLater(STATUS, SENDER);
    await askLater("https://x.com/bob/status/222", SENDER);
    expect(fakes.storage.data.session).toMatchObject({ conversationUrl: null, asks: 2 });
    await controller.onConversation(tabId, "https://x.com/i/grok/c/abc");
    expect(fakes.storage.data.session).toMatchObject({ conversationUrl: "https://x.com/i/grok/c/abc", asks: 2 });
    fakes.tabs.byId.get(tabId).url = "https://x.com/i/grok/c/abc";
    await askLater(STATUS, SENDER);
    expect(fakes.storage.data.session.asks).toBe(3);
  });

  it("counts a conversation once when the content script and tabs.onUpdated report it at the same time", async () => {
    const { tabId } = await askLater(STATUS, SENDER);
    const conv = "https://x.com/i/grok/c/abc";
    await Promise.all([controller.onConversation(tabId, conv, "content"), controller.onConversation(tabId, conv, "tabs.onUpdated")]);
    const status = await controller.handleMessage({ type: "xreader:status" }, OPTIONS);
    expect(status.stats.totalSessions).toBe(1);
  });

  it("keeps a conversation recorded while an ask is in flight", async () => {
    const { tabId } = await askLater(STATUS, SENDER);
    const conv = "https://x.com/i/grok/c/abc";
    clock += DUPLICATE_ASK_MS;
    const asking = controller.ask("https://x.com/bob/status/222", SENDER);
    await Promise.resolve();
    await Promise.all([asking, controller.onConversation(tabId, conv)]);
    expect(fakes.storage.data.session).toMatchObject({ conversationUrl: conv, asks: 2 });
  });

  it("records statistics, avatars and sessions, and drives the toolbar badge", async () => {
    const action = { setBadgeText: vi.fn(async () => {}), setBadgeBackgroundColor: vi.fn(async () => {}), setTitle: vi.fn(async () => {}) };
    controller = createController({ ...fakes, action, extensionOrigin: ORIGIN, now: () => clock });
    const avatar = "https://pbs.twimg.com/profile_images/1/a_normal.jpg";
    const { tabId } = await askLater(STATUS, SENDER, avatar);
    expect(action.setBadgeText).toHaveBeenLastCalledWith({ text: "1" });
    expect(action.setTitle).toHaveBeenLastCalledWith({ title: "注疏：今天 1 次 · 连续 1 天" });
    await controller.onConversation(tabId, "https://x.com/i/grok/c/abc");
    const status = await controller.handleMessage({ type: "xreader:status" }, OPTIONS);
    expect(status.stats).toMatchObject({ today: 1, total: 1, totalSessions: 1 });
    expect(status.stats.topAuthors[0]).toMatchObject({ handle: "alice", count: 1, avatar: "https://pbs.twimg.com/profile_images/1/a_x96.jpg" });
    const cleared = await controller.handleMessage({ type: "xreader:clear-stats" }, OPTIONS);
    expect(cleared).toMatchObject({ empty: true, today: 0 });
    expect(action.setBadgeText).toHaveBeenLastCalledWith({ text: "" });
  });

  it("passes the avatar from the ask message and ignores unsafe ones", async () => {
    clock += DUPLICATE_ASK_MS;
    await controller.handleMessage({ type: "xreader:ask", url: STATUS, avatar: "https://evil.com/x.jpg" }, { tab: SENDER });
    expect(fakes.storage.data.stats.people.alice.avatar).toBeNull();
  });

  it("keeps a bounded trace of what happened", async () => {
    const { tabId } = await askLater(STATUS, SENDER);
    await controller.onConversation(999, "https://x.com/i/grok/c/zzz", "tabs.onUpdated");
    await controller.onConversation(tabId, "https://x.com/i/grok/c/abc", "tabs.onUpdated");
    const events = fakes.storage.data.trace.map((e) => e.event);
    expect(events).toEqual(["adopt-skipped", "ask", "shown", "conversation-ignored", "conversation-recorded"]);
    expect(fakes.storage.data.trace[3]).toMatchObject({ tabId: 999, grokTabId: tabId, source: "tabs.onUpdated" });
    for (let i = 0; i < TRACE_LIMIT + 5; i += 1) await controller.trace("noise");
    expect(fakes.storage.data.trace).toHaveLength(TRACE_LIMIT);
    const status = await controller.handleMessage({ type: "xreader:status" }, OPTIONS);
    expect(status.trace).toHaveLength(TRACE_LIMIT);
    expect(status.grok).toEqual({ tabId, windowId: expect.any(Number), conversationId: "abc" });
  });

  it("reports status and ignores unknown messages", async () => {
    expect(await controller.handleMessage({ type: "xreader:status" }, OPTIONS)).toMatchObject({ session: null, settings: { rotateHours: 12 } });
    expect(await controller.handleMessage({ type: "nope" }, {})).toBeNull();
    expect(await controller.handleMessage(undefined, {})).toBeNull();
  });
});

describe("controller split mode", () => {
  let fakes;
  let clock;
  let controller;
  let askLater;
  let nextSplit;

  beforeEach(() => {
    fakes = createFakes();
    clock = 1_000_000;
    nextSplit = 500;
    let nextTab = 2000;
    fakes.tabs.create = vi.fn(async ({ url, windowId, index }) => {
      const tab = { id: nextTab++, windowId, index, url, splitViewId: -1 };
      fakes.tabs.byId.set(tab.id, tab);
      return { ...tab };
    });
    fakes.tabs.createSplit = vi.fn(async (ids) => {
      const splitId = nextSplit++;
      for (const id of ids) fakes.tabs.byId.get(id).splitViewId = splitId;
      return splitId;
    });
    controller = createController({ ...fakes, extensionOrigin: ORIGIN, now: () => clock });
    askLater = (url, sender, avatar) => {
      clock += DUPLICATE_ASK_MS;
      return controller.ask(url, sender, avatar);
    };
  });

  it("splits the sender tab with a new grok tab next to it", async () => {
    const result = await askLater(STATUS, SENDER);
    expect(result).toMatchObject({ mode: "split", reused: false, targetUrl: GROK_HOME });
    expect(fakes.tabs.create).toHaveBeenCalledWith({ url: GROK_HOME, windowId: 1, index: 1, active: false });
    expect(fakes.tabs.createSplit).toHaveBeenCalledWith([1, result.tabId]);
    expect(fakes.windows.create).not.toHaveBeenCalled();
    expect(fakes.storage.data.grok).toEqual({ tabId: result.tabId, windowId: 1 });
    expect(fakes.tabs.sendMessage).toHaveBeenCalledWith(result.tabId, { type: "xreader:pending" });
  });

  it("reuses the grok tab while it is split with the sender", async () => {
    const first = await askLater(STATUS, SENDER);
    const second = await askLater(STATUS, SENDER);
    expect(second).toMatchObject({ mode: "split", reused: true, tabId: first.tabId });
    expect(fakes.tabs.createSplit).toHaveBeenCalledTimes(1);
  });

  it("moves grok next to a different sender tab and closes the old one", async () => {
    const first = await askLater(STATUS, SENDER);
    fakes.tabs.byId.set(7, { id: 7, windowId: 1, index: 3, url: "https://x.com/home", splitViewId: -1 });
    const second = await askLater(STATUS, { id: 7, windowId: 1 });
    expect(second).toMatchObject({ mode: "split", reused: false });
    expect(second.tabId).not.toBe(first.tabId);
    expect(fakes.tabs.remove).toHaveBeenCalledWith(first.tabId);
    expect(fakes.tabs.createSplit).toHaveBeenLastCalledWith([7, second.tabId]);
  });

  it("never closes a split tab the user navigated away from grok", async () => {
    const first = await askLater(STATUS, SENDER);
    const other = fakes.tabs.byId.get(first.tabId);
    other.url = undefined;
    other.splitViewId = 900;
    fakes.tabs.byId.set(7, { id: 7, windowId: 1, index: 3, url: "https://x.com/home", splitViewId: -1 });
    const second = await askLater(STATUS, { id: 7, windowId: 1 });
    expect(second).toMatchObject({ mode: "split", reused: false });
    expect(fakes.tabs.remove).not.toHaveBeenCalledWith(first.tabId);
    expect(fakes.tabs.byId.has(first.tabId)).toBe(true);
  });

  it("keeps the conversation when grok moves to another tab after the session was lost", async () => {
    const first = await askLater(STATUS, SENDER);
    const conv = "https://x.com/i/grok/c/c440c3f5-cc1e-459b-9ca0-e64d60499d08";
    fakes.tabs.byId.get(first.tabId).url = conv;
    delete fakes.storage.data.session;
    fakes.tabs.byId.set(7, { id: 7, windowId: 1, index: 3, url: "https://x.com/home", splitViewId: -1 });
    const second = await askLater(STATUS, { id: 7, windowId: 1 });
    expect(second).toMatchObject({ mode: "split", reused: false, targetUrl: conv });
    expect(fakes.tabs.create).toHaveBeenLastCalledWith({ url: conv, windowId: 1, index: 4, active: false });
  });

  it("navigates the reused split tab to the current session conversation", async () => {
    const { tabId } = await askLater(STATUS, SENDER);
    const conv = "https://x.com/i/grok/c/abc";
    await controller.onConversation(tabId, conv);
    fakes.tabs.byId.get(tabId).url = "https://x.com/i/grok/c/other";
    await askLater(STATUS, SENDER);
    expect(fakes.tabs.update).toHaveBeenCalledWith(tabId, { url: conv, active: true });
  });

  it("falls back to a popup when the sender is already split with another tab", async () => {
    fakes.tabs.byId.get(1).splitViewId = 42;
    const result = await askLater(STATUS, SENDER);
    expect(result.mode).toBe("popup");
    expect(fakes.tabs.create).not.toHaveBeenCalled();
  });

  it("falls back to a popup and cleans up when createSplit fails", async () => {
    fakes.tabs.createSplit.mockRejectedValueOnce(new Error("unsupported"));
    const result = await askLater(STATUS, SENDER);
    expect(result.mode).toBe("popup");
    const createdTabId = (await fakes.tabs.create.mock.results[0].value).id;
    expect(fakes.tabs.remove).toHaveBeenCalledWith(createdTabId);
    expect(fakes.storage.data.grok.tabId).toBe(result.tabId);
  });

  it("uses a popup when the user prefers it", async () => {
    fakes.storage.data.settings = { displayMode: "popup" };
    const result = await askLater(STATUS, SENDER);
    expect(result.mode).toBe("popup");
    expect(fakes.tabs.createSplit).not.toHaveBeenCalled();
  });
});
