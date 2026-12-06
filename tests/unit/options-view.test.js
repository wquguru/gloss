import { describe, expect, it } from "vitest";
import {
  ROTATE_PRESETS,
  TEMPLATE_PRESETS,
  conversationLabel,
  formatDuration,
  formatTrace,
  sessionView,
} from "../../src/lib/options-view.js";
import { normalizeSettings } from "../../src/lib/settings.js";

const HOUR = 3600 * 1000;
const conv = "https://x.com/i/grok/c/c440c3f5-cc1e-459b-9ca0-e64d60499d08";

describe("formatDuration", () => {
  it("formats minutes and hours in chinese", () => {
    expect(formatDuration(10 * 1000)).toBe("不到 1 分钟");
    expect(formatDuration(5 * 60 * 1000)).toBe("5 分钟");
    expect(formatDuration(2 * HOUR)).toBe("2 小时");
    expect(formatDuration(2 * HOUR + 7 * 60 * 1000)).toBe("2 小时 7 分钟");
  });
});

describe("conversationLabel", () => {
  it("shortens path and query ids", () => {
    expect(conversationLabel(conv)).toBe("#c440c3f5");
    expect(conversationLabel("https://x.com/i/grok?conversation=1869123456789")).toBe("#18691234");
    expect(conversationLabel(null)).toBe("");
  });
});

describe("sessionView", () => {
  it("describes no session, pending, active and expired", () => {
    expect(sessionView(null, 12, 0)).toMatchObject({ state: "none", progress: 0, url: null });
    expect(sessionView({ conversationUrl: null, startedAt: 0 }, 12, 0)).toMatchObject({ state: "pending" });
    expect(sessionView({ conversationUrl: conv, startedAt: 0 }, 12, 3 * HOUR)).toEqual({
      state: "active",
      title: "会话进行中 #c440c3f5",
      detail: "已用 3 小时 · 还剩 9 小时",
      progress: 0.25,
      url: conv,
    });
    expect(sessionView({ conversationUrl: conv, startedAt: 0 }, 12, 13 * HOUR)).toMatchObject({ state: "expired", progress: 1 });
  });
});

describe("presets", () => {
  it("are valid settings values", () => {
    for (const preset of TEMPLATE_PRESETS) expect(normalizeSettings({ template: preset.value }).template).toBe(preset.value);
    for (const preset of ROTATE_PRESETS) expect(normalizeSettings({ rotateHours: preset.value }).rotateHours).toBe(preset.value);
  });
});

describe("formatTrace", () => {
  it("renders one line per event", () => {
    const text = formatTrace([{ at: 0, event: "ask", tabId: 1 }, { at: 0, event: "shown", mode: "split" }]);
    expect(text.split("\n")).toHaveLength(2);
    expect(text).toContain('ask  {"tabId":1}');
  });
});
