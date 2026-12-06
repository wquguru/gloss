import { describe, expect, it } from "vitest";
import {
  RETENTION_DAYS,
  BUBBLE_MAX_R,
  avatarAt,
  badgeFor,
  fitBubbles,
  dayKey,
  emptyStats,
  normalizeStats,
  packBubbles,
  persona,
  recordAsk,
  recordSession,
  sanitizeAvatar,
  summarize,
} from "../../src/lib/stats.js";

const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const AVATAR = "https://pbs.twimg.com/profile_images/2102056822043824128/v2BPOSWh_normal.jpg";

function asks(list) {
  return list.reduce((stats, [ms, handle, avatar]) => recordAsk(stats, { now: ms, handle, avatar }), emptyStats(0));
}

describe("sanitizeAvatar", () => {
  it("upsizes twimg avatars and rejects anything else", () => {
    expect(sanitizeAvatar(AVATAR)).toBe("https://pbs.twimg.com/profile_images/2102056822043824128/v2BPOSWh_x96.jpg");
    expect(sanitizeAvatar("https://evil.com/profile_images/a.jpg")).toBeNull();
    expect(sanitizeAvatar("javascript:alert(1)")).toBeNull();
    expect(sanitizeAvatar("https://pbs.twimg.com/profile_images/a.jpg?x=<script>")).toBeNull();
    expect(sanitizeAvatar(undefined)).toBeNull();
  });
});

describe("recordAsk / summarize", () => {
  it("counts handles that collide with Object.prototype names as numbers", () => {
    const stats = JSON.parse(
      JSON.stringify(
        asks([
          [at(2026, 12, 6, 9), "constructor", null],
          [at(2026, 12, 6, 10), "constructor", null],
          [at(2026, 12, 6, 11), "toString", null],
        ]),
      ),
    );
    expect(stats.days["2026-12-06"].authors).toEqual({ constructor: 2, toString: 1 });
    expect(stats.people.constructor).toMatchObject({ avatar: null });
    const s = summarize(stats, at(2026, 12, 6, 12));
    expect(s.topAuthors.map((a) => [a.handle, a.count, a.avatar])).toEqual([
      ["constructor", 2, null],
      ["toString", 1, null],
    ]);
  });

  it("counts today, yesterday, week, total and hours", () => {
    const stats = asks([
      [at(2026, 12, 6, 23), "gm365", AVATAR],
      [at(2026, 12, 6, 23, 30), "gm365", null],
      [at(2026, 12, 5, 9), "matrosov", null],
      [at(2026, 11, 20, 9), "alice", null],
    ]);
    const s = summarize(stats, at(2026, 12, 6, 23, 45));
    expect(s).toMatchObject({ empty: false, today: 2, yesterday: 1, week: 3, total: 4, streak: 2, longestStreak: 2 });
    expect(s.last30).toHaveLength(30);
    expect(s.last30[29]).toEqual({ key: "2026-12-06", count: 2, today: true });
    expect(s.heatmap[6][23]).toBe(2);
    expect(s.heatmap[5][9]).toBe(1);
    expect(s.topAuthors[0]).toMatchObject({ handle: "gm365", count: 2, avatar: sanitizeAvatar(AVATAR) });
  });

  it("keeps a streak alive until the end of today", () => {
    const stats = asks([
      [at(2026, 12, 3), "a"],
      [at(2026, 12, 4), "a"],
      [at(2026, 12, 5), "a"],
    ]);
    expect(summarize(stats, at(2026, 12, 6, 8)).streak).toBe(3);
    expect(summarize(stats, at(2026, 12, 7, 8)).streak).toBe(0);
    expect(summarize(stats, at(2026, 12, 7, 8)).longestStreak).toBe(3);
  });

  it("forgets days and people beyond the retention window but keeps the lifetime total", () => {
    const old = asks([[at(2026, 1, 1), "ancient", AVATAR]]);
    const now = at(2026, 1, 1 + RETENTION_DAYS + 1);
    const fresh = recordAsk(old, { now, handle: "new" });
    expect(Object.keys(fresh.days)).toEqual([dayKey(now)]);
    expect(Object.keys(fresh.people)).toEqual(["new"]);
    expect(fresh.total).toBe(2);
  });

  it("limits top authors to the last 30 days", () => {
    const stats = asks([
      [at(2026, 10, 1), "old"],
      [at(2026, 12, 1), "recent"],
    ]);
    expect(summarize(stats, at(2026, 12, 6)).topAuthors.map((a) => a.handle)).toEqual(["recent"]);
  });

  it("counts sessions", () => {
    const stats = recordSession(recordSession(emptyStats(0), at(2026, 12, 6)), at(2026, 12, 6));
    expect(summarize(stats, at(2026, 12, 6))).toMatchObject({ totalSessions: 2, sessions30: 2, empty: true });
  });

  it("recovers from garbage", () => {
    expect(normalizeStats("nope", 5)).toEqual(emptyStats(5));
    expect(summarize(null, at(2026, 12, 6)).empty).toBe(true);
  });
});

describe("persona", () => {
  const hours = (pairs) => {
    const arr = Array(24).fill(0);
    for (const [h, n] of pairs) arr[h] = n;
    return arr;
  };
  it("needs enough data", () => {
    expect(persona(hours([[23, 4]]))).toBeNull();
  });
  it("labels night owls, early birds and even spreads", () => {
    expect(persona(hours([[23, 5], [0, 4], [1, 2], [14, 1]]))).toMatchObject({ key: "owl", label: "夜猫子", detail: "最活跃在 23:00–02:00" });
    expect(persona(hours([[7, 6], [8, 3], [20, 1]]))).toMatchObject({ key: "early" });
    expect(persona(hours([[1, 2], [7, 2], [12, 2], [16, 2], [19, 2]]))).toMatchObject({ key: "allday" });
  });
});

describe("badgeFor", () => {
  it("shows today's count or nothing", () => {
    expect(badgeFor({ today: 0, streak: 0 })).toEqual({ text: "", title: "注疏：打开 Grok" });
    expect(badgeFor({ today: 7, streak: 12 })).toEqual({ text: "7", title: "注疏：今天 7 次 · 连续 12 天" });
    expect(badgeFor({ today: 120, streak: 1 }).text).toBe("99+");
  });
});

describe("packBubbles", () => {
  const items = [23, 15, 12, 9, 7, 6, 4, 3, 3, 2, 1, 1].map((count, i) => ({ handle: `u${i}`, count }));

  it("places every bubble inside the box without overlap, biggest in the middle", () => {
    const placed = packBubbles(items, 568, 340);
    expect(placed).toHaveLength(items.length);
    for (const p of placed) {
      expect(p.x - p.r).toBeGreaterThanOrEqual(-0.1);
      expect(p.x + p.r).toBeLessThanOrEqual(568.1);
      expect(p.y - p.r).toBeGreaterThanOrEqual(-0.1);
      expect(p.y + p.r).toBeLessThanOrEqual(340.1);
    }
    for (let i = 0; i < placed.length; i += 1) {
      for (let j = i + 1; j < placed.length; j += 1) {
        const a = placed[i];
        const b = placed[j];
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(a.r + b.r + 5.5);
      }
    }
    expect(placed[0]).toMatchObject({ handle: "u0", x: 284, y: 170 });
    expect(placed[0].r).toBeGreaterThan(placed[11].r);
  });

  it("handles empty and single inputs", () => {
    expect(packBubbles([], 100, 100)).toEqual([]);
    expect(packBubbles([{ handle: "a", count: 1 }], 300, 200)).toHaveLength(1);
  });
});

describe("bubble sizing and avatars", () => {
  it("keeps sparse data at a modest size instead of filling the box", () => {
    const placed = packBubbles(["a", "b", "c"].map((handle) => ({ handle, count: 1 })), 552, 340);
    expect(placed.map((p) => p.r)).toEqual([BUBBLE_MAX_R, BUBBLE_MAX_R, BUBBLE_MAX_R]);
    const single = packBubbles([{ handle: "a", count: 40 }, { handle: "b", count: 10 }], 552, 340);
    expect(single[0].r).toBe(BUBBLE_MAX_R);
    expect(single[1].r).toBe(BUBBLE_MAX_R / 2);
  });

  it("shrinks the box to the bubbles", () => {
    const placed = packBubbles([{ handle: "a", count: 1 }], 552, 340);
    expect(fitBubbles(placed, 8)).toEqual({ bubbles: [{ ...placed[0], y: BUBBLE_MAX_R + 8 }], height: BUBBLE_MAX_R * 2 + 16 });
    expect(fitBubbles([])).toEqual({ bubbles: [], height: 0 });
  });

  it("picks the smallest twimg size that stays sharp", () => {
    const base = "https://pbs.twimg.com/profile_images/1/a_x96.jpg";
    expect(avatarAt(base, 48)).toBe(base);
    expect(avatarAt(base, 150)).toBe("https://pbs.twimg.com/profile_images/1/a_200x200.jpg");
    expect(avatarAt(base, 224)).toBe("https://pbs.twimg.com/profile_images/1/a_400x400.jpg");
    expect(avatarAt(base, 2000)).toBe("https://pbs.twimg.com/profile_images/1/a_400x400.jpg");
    expect(avatarAt("https://pbs.twimg.com/profile_images/1/a_400x400.png", 40)).toBe("https://pbs.twimg.com/profile_images/1/a_x96.png");
    expect(avatarAt(null, 40)).toBeNull();
  });
});
