export const RETENTION_DAYS = 90;
export const TOP_AUTHORS = 12;
const AVATAR_PATTERN = /^https:\/\/pbs\.twimg\.com\/profile_images\/[\w/.-]+$/;

const PERSONAS = [
  { key: "owl", label: "夜猫子", hours: [22, 23, 0, 1, 2, 3] },
  { key: "early", label: "早鸟", hours: [5, 6, 7, 8, 9] },
  { key: "lunch", label: "午休党", hours: [11, 12, 13, 14] },
  { key: "evening", label: "下班党", hours: [17, 18, 19, 20, 21] },
];

export function dayKey(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function shiftDays(ms, n) {
  const d = new Date(ms);
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + n);
  return d.getTime();
}

function weekdayOf(key) {
  const [y, m, d] = key.split("-").map(Number);
  return (new Date(y, m - 1, d).getDay() + 6) % 7;
}

export function emptyStats(now) {
  return { since: now, total: 0, totalSessions: 0, days: {}, people: {} };
}

export function normalizeStats(raw, now) {
  if (!raw || typeof raw !== "object" || typeof raw.days !== "object" || raw.days === null) return emptyStats(now);
  return { ...emptyStats(now), ...raw, people: raw.people ?? {} };
}

export function sanitizeAvatar(url) {
  if (typeof url !== "string") return null;
  const sized = url.replace(/_(normal|bigger|mini)(\.\w+)$/, "_x96$2");
  return AVATAR_PATTERN.test(sized) ? sized : null;
}

function own(record, key) {
  return record && Object.hasOwn(record, key) ? record[key] : undefined;
}

function emptyDay() {
  return { count: 0, sessions: 0, hours: Array(24).fill(0), authors: {} };
}

function prune(stats, now) {
  const cutoff = dayKey(shiftDays(now, -(RETENTION_DAYS - 1)));
  const days = Object.fromEntries(Object.entries(stats.days).filter(([key]) => key >= cutoff));
  const live = new Set(Object.values(days).flatMap((day) => Object.keys(day.authors ?? {})));
  const people = Object.fromEntries(Object.entries(stats.people).filter(([handle]) => live.has(handle)));
  return { ...stats, days, people };
}

export function recordAsk(stats, { now, handle = null, avatar = null }) {
  const base = normalizeStats(stats, now);
  const key = dayKey(now);
  const day = { ...emptyDay(), ...base.days[key] };
  const hours = [...day.hours];
  hours[new Date(now).getHours()] += 1;
  const authors = { ...day.authors };
  const people = { ...base.people };
  if (handle) {
    authors[handle] = (own(authors, handle) ?? 0) + 1;
    const clean = sanitizeAvatar(avatar);
    people[handle] = { avatar: clean ?? own(people, handle)?.avatar ?? null, last: now };
  }
  return prune(
    { ...base, total: base.total + 1, days: { ...base.days, [key]: { ...day, count: day.count + 1, hours, authors } }, people },
    now,
  );
}

export function recordSession(stats, now) {
  const base = normalizeStats(stats, now);
  const key = dayKey(now);
  const day = { ...emptyDay(), ...base.days[key] };
  return prune({ ...base, totalSessions: base.totalSessions + 1, days: { ...base.days, [key]: { ...day, sessions: day.sessions + 1 } } }, now);
}

function countOn(stats, ms) {
  return stats.days[dayKey(ms)]?.count ?? 0;
}

function streakEnding(stats, now) {
  const start = countOn(stats, now) > 0 ? 0 : -1;
  let streak = 0;
  while (countOn(stats, shiftDays(now, start - streak)) > 0) streak += 1;
  return streak;
}

function longestStreak(stats) {
  const keys = Object.keys(stats.days)
    .filter((k) => stats.days[k].count > 0)
    .sort();
  let best = 0;
  let run = 0;
  let previous = null;
  for (const key of keys) {
    const [y, m, d] = key.split("-").map(Number);
    const ms = new Date(y, m - 1, d, 12).getTime();
    run = previous !== null && dayKey(shiftDays(previous, 1)) === key ? run + 1 : 1;
    best = Math.max(best, run);
    previous = ms;
  }
  return best;
}

export function persona(hourTotals) {
  const total = hourTotals.reduce((a, b) => a + b, 0);
  if (total < 5) return null;
  let peak = 0;
  let peakSum = -1;
  for (let h = 0; h < 24; h += 1) {
    const sum = hourTotals[h] + hourTotals[(h + 1) % 24] + hourTotals[(h + 2) % 24];
    if (sum > peakSum) {
      peak = h;
      peakSum = sum;
    }
  }
  const window = `${String(peak).padStart(2, "0")}:00–${String((peak + 3) % 24).padStart(2, "0")}:00`;
  const scored = PERSONAS.map((p) => ({ ...p, share: p.hours.reduce((a, h) => a + hourTotals[h], 0) / total })).sort(
    (a, b) => b.share - a.share,
  );
  const top = scored[0];
  if (top.share < 0.4) return { key: "allday", label: "全天候", detail: `分布很均匀，峰值在 ${window}` };
  return { key: top.key, label: top.label, detail: `最活跃在 ${window}` };
}

export function summarize(raw, now) {
  const stats = normalizeStats(raw, now);
  const last30 = [];
  for (let i = 29; i >= 0; i -= 1) {
    const ms = shiftDays(now, -i);
    last30.push({ key: dayKey(ms), count: countOn(stats, ms), today: i === 0 });
  }
  let week = 0;
  for (let i = 0; i < 7; i += 1) week += countOn(stats, shiftDays(now, -i));
  const heatmap = Array.from({ length: 7 }, () => Array(24).fill(0));
  const hourTotals = Array(24).fill(0);
  const authors = {};
  let sessions30 = 0;
  const recent = new Set(last30.map((d) => d.key));
  for (const [key, day] of Object.entries(stats.days)) {
    const weekday = weekdayOf(key);
    (day.hours ?? []).forEach((n, h) => {
      heatmap[weekday][h] += n;
      hourTotals[h] += n;
    });
    if (!recent.has(key)) continue;
    sessions30 += day.sessions ?? 0;
    for (const [handle, n] of Object.entries(day.authors ?? {})) authors[handle] = (own(authors, handle) ?? 0) + n;
  }
  const topAuthors = Object.entries(authors)
    .map(([handle, count]) => ({ handle, count, avatar: own(stats.people, handle)?.avatar ?? null, last: own(stats.people, handle)?.last ?? null }))
    .sort((a, b) => b.count - a.count || (b.last ?? 0) - (a.last ?? 0) || a.handle.localeCompare(b.handle))
    .slice(0, TOP_AUTHORS);
  return {
    empty: stats.total === 0,
    today: countOn(stats, now),
    yesterday: countOn(stats, shiftDays(now, -1)),
    week,
    weekAverage: Math.round((week / 7) * 10) / 10,
    total: stats.total,
    totalSessions: stats.totalSessions,
    sessions30,
    streak: streakEnding(stats, now),
    longestStreak: longestStreak(stats),
    last30,
    heatmap,
    persona: persona(hourTotals),
    topAuthors,
  };
}

export function badgeFor(summary) {
  const text = summary.today > 99 ? "99+" : summary.today > 0 ? String(summary.today) : "";
  const title = summary.today > 0 ? `注疏：今天 ${summary.today} 次 · 连续 ${summary.streak} 天` : "注疏：打开 Grok";
  return { text, title };
}

export const BUBBLE_MAX_R = 56;
export const BUBBLE_MIN_R = 16;
const AVATAR_SIZES = [
  [96, "_x96"],
  [200, "_200x200"],
  [400, "_400x400"],
];

export function avatarAt(url, pixels) {
  if (!url) return null;
  const [, suffix] = AVATAR_SIZES.find(([size]) => pixels <= size) ?? AVATAR_SIZES[AVATAR_SIZES.length - 1];
  return url.replace(/_(normal|bigger|mini|x96|200x200|400x400)(\.\w+)$/, `${suffix}$2`);
}

export function packBubbles(items, width, height, gap = 6) {
  if (!items.length) return [];
  const top = Math.max(...items.map((item) => item.count));
  let radii = items.map((item) => Math.max(BUBBLE_MIN_R, BUBBLE_MAX_R * Math.sqrt(item.count / top)));
  const area = radii.reduce((sum, r) => sum + Math.PI * (r + gap) * (r + gap), 0);
  const budget = 0.5 * width * height;
  if (area > budget) radii = radii.map((r) => Math.max(12, r * Math.sqrt(budget / area)));
  const cx = width / 2;
  const cy = height / 2;
  const placed = [];
  const fits = (x, y, r) =>
    x - r >= 0 &&
    x + r <= width &&
    y - r >= 0 &&
    y + r <= height &&
    placed.every((p) => Math.hypot(p.x - x, p.y - y) >= p.r + r + gap - 1e-6);
  items.forEach((item, index) => {
    let r = radii[index];
    let spot = null;
    for (let attempt = 0; attempt < 8 && !spot; attempt += 1) {
      const candidates = placed.length ? [] : [{ x: cx, y: cy }];
      for (const p of placed) {
        for (let a = 0; a < 360; a += 10) {
          const rad = (a * Math.PI) / 180;
          const d = p.r + r + gap;
          candidates.push({ x: p.x + d * Math.cos(rad), y: p.y + d * Math.sin(rad) });
        }
      }
      spot = candidates
        .filter((c) => fits(c.x, c.y, r))
        .sort((a, b) => Math.hypot(a.x - cx, (a.y - cy) * 1.6) - Math.hypot(b.x - cx, (b.y - cy) * 1.6))[0];
      if (!spot) r = Math.max(12, r * 0.85);
    }
    if (spot) placed.push({ ...item, x: Math.round(spot.x * 10) / 10, y: Math.round(spot.y * 10) / 10, r: Math.round(r * 10) / 10 });
  });
  return placed;
}

export function fitBubbles(placed, padding = 8) {
  if (!placed.length) return { bubbles: [], height: 0 };
  const top = Math.min(...placed.map((p) => p.y - p.r));
  const bottom = Math.max(...placed.map((p) => p.y + p.r));
  const shift = padding - top;
  return {
    bubbles: placed.map((p) => ({ ...p, y: Math.round((p.y + shift) * 10) / 10 })),
    height: Math.ceil(bottom - top + padding * 2),
  };
}
