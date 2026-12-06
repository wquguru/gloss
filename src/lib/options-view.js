const HOUR = 3600 * 1000;

export const SAMPLE_URL = "https://x.com/user/status/1234567890";

export const TEMPLATE_PRESETS = Object.freeze([
  { label: "理解", value: "理解{url}" },
  { label: "三句话总结", value: "用三句话总结这条推文：{url}" },
  { label: "背景与争议", value: "这条推文的背景、关键信息和可能的争议是什么？{url}" },
  { label: "English", value: "Explain this post in plain English: {url}" },
]);

export const ROTATE_PRESETS = Object.freeze([
  { label: "6 小时", value: 6 },
  { label: "半天", value: 12 },
  { label: "一天", value: 24 },
  { label: "三天", value: 72 },
  { label: "一周", value: 168 },
]);

export function formatDuration(ms) {
  if (ms < 60 * 1000) return "不到 1 分钟";
  const minutes = Math.floor(ms / 60000);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} 分钟`;
  return rest ? `${hours} 小时 ${rest} 分钟` : `${hours} 小时`;
}

export function conversationLabel(url) {
  const match = /\/i\/grok\/c\/([\w-]+)/.exec(url ?? "") ?? /[?&]conversation=([\w-]+)/.exec(url ?? "");
  return match ? `#${match[1].slice(0, 8)}` : "";
}

export function sessionView(session, rotateHours, now) {
  if (!session) {
    return { state: "none", title: "还没有会话", detail: "点推文右上角的灯泡按钮，开始今天的第一次提问", progress: 0, url: null };
  }
  if (!session.conversationUrl) {
    return { state: "pending", title: "等待新会话", detail: "在 Grok 里发出第一条消息后开始计时", progress: 0, url: null };
  }
  const total = rotateHours * HOUR;
  const elapsed = Math.max(0, now - session.startedAt);
  const remaining = total - elapsed;
  const label = conversationLabel(session.conversationUrl);
  if (remaining <= 0) {
    return {
      state: "expired",
      title: `会话已到期 ${label}`.trim(),
      detail: `已超过 ${rotateHours} 小时，下次提问会自动开新会话`,
      progress: 1,
      url: session.conversationUrl,
    };
  }
  return {
    state: "active",
    title: `会话进行中 ${label}`.trim(),
    detail: `已用 ${formatDuration(elapsed)} · 还剩 ${formatDuration(remaining)}`,
    progress: elapsed / total,
    url: session.conversationUrl,
  };
}

export function formatTrace(entries) {
  return entries
    .map(({ at, event, ...rest }) => `${new Date(at).toLocaleTimeString()}  ${event}  ${JSON.stringify(rest)}`)
    .join("\n");
}

export const BUBBLE_COLORS = ["#1d9bf0", "#7856ff", "#00ba7c", "#f91880", "#ff7a00", "#ffd400"];
export const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"];

export function colorFor(handle) {
  let hash = 0;
  for (const ch of handle) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
  return BUBBLE_COLORS[hash % BUBBLE_COLORS.length];
}

export function initialOf(handle) {
  return (handle.match(/[a-z0-9]/i)?.[0] ?? handle[0] ?? "?").toUpperCase();
}

export function heatLevel(value, max) {
  if (!value || !max) return 0;
  return Math.min(4, Math.max(1, Math.ceil((value / max) * 4)));
}

export function barHeights(days) {
  const max = Math.max(0, ...days.map((d) => d.count));
  return days.map((d) => ({ ...d, percent: max ? Math.max(3, Math.round((d.count / max) * 100)) : 3 }));
}

export function shortDate(key) {
  const [, m, d] = key.split("-").map(Number);
  return `${m}月${d}日`;
}

export function relativeTime(ms, now) {
  if (!ms) return "";
  const minutes = Math.floor((now - ms) / 60000);
  if (minutes < 1) return "刚刚";
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  return `${Math.floor(hours / 24)} 天前`;
}

export function kpiView(stats) {
  const diff = stats.today - stats.yesterday;
  return {
    today: String(stats.today),
    todaySub: diff > 0 ? `比昨天多 ${diff}` : diff < 0 ? `比昨天少 ${-diff}` : "与昨天持平",
    todayTrend: diff > 0 ? "up" : "flat",
    week: String(stats.week),
    weekSub: `日均 ${stats.weekAverage}`,
    total: String(stats.total),
    totalSub: `${stats.totalSessions} 个会话`,
    streak: String(stats.streak),
    streakSub: `最长 ${stats.longestStreak} 天`,
  };
}
