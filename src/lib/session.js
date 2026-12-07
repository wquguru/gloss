export const GROK_HOME = "https://x.com/i/grok";
const HOUR = 3600 * 1000;

function isXOrigin(url) {
  return url.protocol === "https:" && url.hostname === "x.com";
}

export function isGrokPage(href) {
  try {
    const url = new URL(href);
    return isXOrigin(url) && /^\/i\/grok(\/|$)/.test(url.pathname);
  } catch {
    return false;
  }
}

export function conversationIdFrom(href) {
  let url;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (!isXOrigin(url)) return null;
  const match = url.pathname.match(/^\/i\/grok\/c\/([\w-]+)/);
  if (match) return match[1];
  if (url.pathname.startsWith("/i/grok")) return url.searchParams.get("conversation");
  return null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GROK_API_HOSTS = new Set(["grok.com", "x.com", "api.x.com"]);

export function conversationIdFromRequest(href) {
  let url;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !GROK_API_HOSTS.has(url.hostname)) return null;
  const fromPath = url.pathname.match(/\/conversations\/([^/]+)/)?.[1];
  const id = url.searchParams.get("conversationId") ?? fromPath;
  return id && UUID.test(id) ? id.toLowerCase() : null;
}

export function conversationUrlFor(id) {
  return `${GROK_HOME}/c/${id}`;
}

export function isGrokHome(href) {
  try {
    const url = new URL(href);
    return isXOrigin(url) && /^\/i\/grok\/?$/.test(url.pathname) && !conversationIdFrom(href);
  } catch {
    return false;
  }
}

export function isActive(session, now, hours) {
  return Boolean(session?.conversationUrl) && now - session.startedAt < hours * HOUR;
}

export function planNavigation(session, now, hours) {
  if (isActive(session, now, hours)) {
    return { targetUrl: session.conversationUrl, fresh: false, session };
  }
  const waiting = session && !session.conversationUrl ? session : null;
  return { targetUrl: GROK_HOME, fresh: Boolean(session?.conversationUrl), session: waiting ?? emptySession(now) };
}

export function emptySession(now) {
  return { conversationUrl: null, startedAt: now };
}

export function sameDestination(tabUrl, targetUrl) {
  if (!tabUrl) return false;
  const targetId = conversationIdFrom(targetUrl);
  if (targetId) return conversationIdFrom(tabUrl) === targetId;
  return isGrokHome(tabUrl);
}

export function recordConversation(session, href, now) {
  const id = conversationIdFrom(href);
  if (!id) return session;
  if (session?.conversationUrl && conversationIdFrom(session.conversationUrl) === id) return session;
  const carried = session && !session.conversationUrl ? session.asks ?? 0 : 0;
  return { conversationUrl: href, startedAt: now, asks: carried };
}
