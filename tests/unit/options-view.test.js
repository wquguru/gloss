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

describe("stats view helpers", () => {
  it("derives colors and initials deterministically", async () => {
    const { colorFor, initialOf, BUBBLE_COLORS } = await import("../../src/lib/options-view.js");
    expect(colorFor("gm365")).toBe(colorFor("gm365"));
    expect(BUBBLE_COLORS).toContain(colorFor("x"));
    expect(initialOf("_alice")).toBe("A");
    expect(initialOf("__")).toBe("_");
  });

  it("buckets heat levels and scales bars", async () => {
    const { heatLevel, barHeights } = await import("../../src/lib/options-view.js");
    expect([0, 1, 5, 10].map((v) => heatLevel(v, 10))).toEqual([0, 1, 2, 4]);
    expect(heatLevel(3, 0)).toBe(0);
    expect(barHeights([{ count: 0 }, { count: 5 }, { count: 10 }]).map((d) => d.percent)).toEqual([3, 50, 100]);
    expect(barHeights([{ count: 0 }])[0].percent).toBe(3);
  });

  it("formats dates, relative times and kpis", async () => {
    const { shortDate, relativeTime, kpiView } = await import("../../src/lib/options-view.js");
    expect(shortDate("2026-12-06")).toBe("12月6日");
    expect(relativeTime(0, 1)).toBe("");
    expect(relativeTime(1000, 2 * 3600 * 1000)).toBe("1 小时前");
    expect(relativeTime(1000, 1000)).toBe("刚刚");
    expect(relativeTime(1, 3 * 86400 * 1000)).toBe("2 天前");
    const k = kpiView({ today: 7, yesterday: 5, week: 41, weekAverage: 5.9, total: 386, totalSessions: 54, streak: 12, longestStreak: 19 });
    expect(k).toMatchObject({ todaySub: "比昨天多 2", todayTrend: "up", weekSub: "日均 5.9", totalSub: "54 个会话", streakSub: "最长 19 天" });
    expect(kpiView({ today: 1, yesterday: 3, week: 0, weekAverage: 0, total: 0, totalSessions: 0, streak: 0, longestStreak: 0 }).todaySub).toBe("比昨天少 2");
  });
});
