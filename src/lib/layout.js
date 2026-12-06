export function computeWindowBounds(base, width) {
  if (!base || ![base.left, base.top, base.width, base.height].every(Number.isFinite)) {
    return { width, height: 900 };
  }
  const w = Math.min(width, base.width);
  return { left: base.left + base.width - w, top: base.top, width: w, height: base.height };
}
