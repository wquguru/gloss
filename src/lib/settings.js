export const DEFAULT_SETTINGS = Object.freeze({
  template: "理解{url}",
  buttonLabel: "理解",
  rotateHours: 12,
  windowWidth: 480,
  displayMode: "split",
});

export const DISPLAY_MODES = Object.freeze(["split", "popup"]);

function clampNumber(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

export const TEMPLATE_MAX = 500;
export const LABEL_MAX = 20;

function nonBlank(value, fallback, max) {
  return typeof value === "string" && value.trim() ? value.slice(0, max) : fallback;
}

export function normalizeSettings(raw = {}) {
  const input = raw ?? {};
  return {
    template: nonBlank(input.template, DEFAULT_SETTINGS.template, TEMPLATE_MAX),
    buttonLabel: nonBlank(input.buttonLabel, DEFAULT_SETTINGS.buttonLabel, LABEL_MAX).trim(),
    rotateHours: clampNumber(input.rotateHours, 1, 168, DEFAULT_SETTINGS.rotateHours),
    windowWidth: clampNumber(input.windowWidth, 360, 1200, DEFAULT_SETTINGS.windowWidth),
    displayMode: DISPLAY_MODES.includes(input.displayMode) ? input.displayMode : DEFAULT_SETTINGS.displayMode,
  };
}
