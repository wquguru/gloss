export const LINKS_MAX = 20;
export const LINK_TITLE_MAX = 40;
export const LINK_URL_MAX = 2000;

export function parseLinkUrl(raw) {
  if (typeof raw !== "string") return null;
  const text = raw.trim();
  if (!text || text.length > LINK_URL_MAX) return null;
  let url;
  try {
    url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !url.hostname.includes(".") || url.username || url.password) return null;
  return url.href;
}

function cleanTitle(raw, url) {
  const title = typeof raw === "string" ? raw.trim().slice(0, LINK_TITLE_MAX) : "";
  return title || new URL(url).hostname.replace(/^www\./, "");
}

export function normalizeLinks(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const links = [];
  for (const item of raw) {
    const url = parseLinkUrl(item?.url);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    links.push({ title: cleanTitle(item.title, url), url });
    if (links.length === LINKS_MAX) break;
  }
  return links;
}

export function addLink(raw, { title, url }) {
  const links = normalizeLinks(raw);
  const parsed = parseLinkUrl(url);
  if (!parsed) return { links, error: "请输入 https 开头的网址" };
  if (links.some((link) => link.url === parsed)) return { links, error: "这个链接已经在列表里了" };
  if (links.length >= LINKS_MAX) return { links, error: `最多保存 ${LINKS_MAX} 个链接` };
  return { links: [...links, { title: cleanTitle(title, parsed), url: parsed }], error: null };
}

export function removeLink(raw, url) {
  return normalizeLinks(raw).filter((link) => link.url !== url);
}

export function linkInitial(link) {
  return ([...link.title.trim()][0] ?? "?").toUpperCase();
}
