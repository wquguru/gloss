import { beforeEach, describe, expect, it, vi } from "vitest";
import { createController, PENDING_TTL_MS } from "../../src/lib/controller.js";
import { GROK_HOME } from "../../src/lib/session.js";

const HOUR = 3600 * 1000;
const STATUS = "https://x.com/alice/status/111";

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
  };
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

  beforeEach(() => {
    fakes = createFakes();
    clock = 1_000_000;
    controller = createController({ ...fakes, now: () => clock });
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
  });

  it("hands the pending prompt only to the grok tab, once", async () => {
    const { tabId } = await controller.ask(STATUS, 1);
    expect(await controller.handleMessage({ type: "xreader:take" }, { tab: { id: 999 } })).toBeNull();
    expect(await controller.handleMessage({ type: "xreader:take" }, { tab: { id: tabId } })).toMatchObject({ text: `理解${STATUS}` });
    expect(await controller.takePending(tabId)).toBeNull();
  });

  it("drops stale pending prompts", async () => {
    const { tabId } = await controller.ask(STATUS, 1);
    clock += PENDING_TTL_MS + 1;
    expect(await controller.takePending(tabId)).toBeNull();
  });

  it("records the conversation and reuses the same tab without reloading", async () => {
    const { tabId } = await controller.ask(STATUS, 1);
    const conv = "https://x.com/i/grok/c/abc";
    await controller.handleMessage({ type: "xreader:conversation", url: conv }, { tab: { id: tabId } });
    expect(fakes.storage.data.session).toEqual({ conversationUrl: conv, startedAt: clock });
    fakes.tabs.byId.get(tabId).url = conv;
    clock += HOUR;
    const second = await controller.ask("https://x.com/bob/status/222", 1);
    expect(second).toMatchObject({ reused: true, targetUrl: conv, fresh: false });
    expect(fakes.tabs.update).not.toHaveBeenCalled();
    expect(fakes.tabs.sendMessage).toHaveBeenCalledWith(tabId, { type: "xreader:pending" });
    expect(fakes.windows.update).toHaveBeenCalledWith(expect.any(Number), { focused: true });
  });

  it("ignores conversation reports from other tabs", async () => {
    await controller.ask(STATUS, 1);
    await controller.onConversation(12345, "https://x.com/i/grok/c/zzz");
    expect(fakes.storage.data.session).toBeNull();
  });

  it("rotates to a new conversation after the configured hours", async () => {
    fakes.storage.data.settings = { rotateHours: 24 };
    const { tabId } = await controller.ask(STATUS, 1);
    const conv = "https://x.com/i/grok/c/abc";
    await controller.onConversation(tabId, conv);
    fakes.tabs.byId.get(tabId).url = conv;
    clock += 23 * HOUR;
    expect((await controller.ask(STATUS, 1)).targetUrl).toBe(conv);
    clock += 2 * HOUR;
    const rotated = await controller.ask(STATUS, 1);
    expect(rotated).toMatchObject({ targetUrl: GROK_HOME, fresh: true, reused: true });
    expect(fakes.tabs.update).toHaveBeenCalledWith(tabId, { url: GROK_HOME, active: true });
    expect(fakes.storage.data.session).toBeNull();
    expect(fakes.storage.data.pending).toMatchObject({ fresh: true, rotateHours: 24 });
  });

  it("recreates the window when the stored tab is gone", async () => {
    const first = await controller.ask(STATUS, 1);
    fakes.tabs.byId.delete(first.tabId);
    const second = await controller.ask(STATUS, 1);
    expect(second.reused).toBe(false);
    expect(fakes.windows.create).toHaveBeenCalledTimes(2);
  });

  it("retries without position when chrome rejects the bounds", async () => {
    const original = fakes.windows.create.getMockImplementation();
    fakes.windows.create.mockImplementationOnce(async () => {
      throw new Error("Bounds must be at least 50% within visible screen space.");
    });
    fakes.windows.create.mockImplementation(original);
    const result = await controller.ask(STATUS, 1);
    expect(result.reused).toBe(false);
    expect(fakes.windows.create).toHaveBeenLastCalledWith({ url: GROK_HOME, type: "popup", focused: true, width: 480 });
    expect(fakes.storage.data.grok.tabId).toBe(result.tabId);
  });

  it("forgets the grok window when it is closed", async () => {
    await controller.ask(STATUS, 1);
    const { windowId } = fakes.storage.data.grok;
    await controller.onWindowRemoved(windowId + 1000);
    expect(fakes.storage.data.grok).not.toBeNull();
    await controller.onWindowRemoved(windowId);
    expect(fakes.storage.data.grok).toBeNull();
  });

  it("new-session clears the session and sends the tab home", async () => {
    const { tabId } = await controller.ask(STATUS, 1);
    await controller.onConversation(tabId, "https://x.com/i/grok/c/abc");
    await controller.handleMessage({ type: "xreader:new-session" }, {});
    expect(fakes.storage.data.session).toBeNull();
    expect(fakes.tabs.update).toHaveBeenCalledWith(tabId, { url: GROK_HOME });
  });

  it("open focuses or creates the window without queuing a prompt", async () => {
    await controller.open(undefined);
    expect(fakes.windows.create).toHaveBeenCalledWith({ url: GROK_HOME, type: "popup", focused: true, width: 480, height: 900 });
    await controller.open(1);
    expect(fakes.windows.create).toHaveBeenCalledTimes(1);
    expect(fakes.tabs.sendMessage).not.toHaveBeenCalled();
    expect(fakes.storage.data.pending).toBeUndefined();
  });

  it("reports status and ignores unknown messages", async () => {
    expect(await controller.handleMessage({ type: "xreader:status" }, {})).toMatchObject({ session: null, settings: { rotateHours: 12 } });
    expect(await controller.handleMessage({ type: "nope" }, {})).toBeNull();
    expect(await controller.handleMessage(undefined, {})).toBeNull();
  });
});
