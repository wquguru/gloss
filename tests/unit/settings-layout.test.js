import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, normalizeSettings } from "../../src/lib/settings.js";
import { computeWindowBounds } from "../../src/lib/layout.js";

describe("normalizeSettings", () => {
  it("fills defaults", () => {
    expect(normalizeSettings()).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
  });
  it("clamps and coerces values", () => {
    expect(normalizeSettings({ rotateHours: "24", windowWidth: 10, template: "  ", buttonLabel: " 问 " })).toEqual({
      ...DEFAULT_SETTINGS,
      rotateHours: 24,
      windowWidth: 360,
      buttonLabel: "问",
    });
    expect(normalizeSettings({ rotateHours: 1000, windowWidth: "abc" })).toMatchObject({ rotateHours: 168, windowWidth: 480 });
    expect(normalizeSettings({ displayMode: "popup" }).displayMode).toBe("popup");
    expect(normalizeSettings({ template: "x".repeat(2000) }).template).toHaveLength(500);
    expect(normalizeSettings({ buttonLabel: "y".repeat(50) }).buttonLabel).toHaveLength(20);
    expect(normalizeSettings({ displayMode: "sidebar" }).displayMode).toBe("split");
  });
});

describe("computeWindowBounds", () => {
  it("docks to the right edge of the source window", () => {
    expect(computeWindowBounds({ left: 100, top: 50, width: 1400, height: 900 }, 480)).toEqual({
      left: 1020,
      top: 50,
      width: 480,
      height: 900,
    });
  });
  it("never exceeds the source window", () => {
    expect(computeWindowBounds({ left: 0, top: 0, width: 300, height: 600 }, 480)).toEqual({ left: 0, top: 0, width: 300, height: 600 });
  });
  it("falls back without a usable source window", () => {
    expect(computeWindowBounds(null, 480)).toEqual({ width: 480, height: 900 });
    expect(computeWindowBounds({ left: 0 }, 480)).toEqual({ width: 480, height: 900 });
  });
});
