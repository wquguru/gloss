const STATUS_PATH = /^\/([A-Za-z0-9_]{1,15})\/status\/(\d+)/;
const X_HOSTS = /^(www\.|mobile\.)?(x|twitter)\.com$/;

export function parseStatusUrl(href, base = "https://x.com") {
  let url;
  try {
    url = new URL(href, base);
  } catch {
    return null;
  }
  if (!X_HOSTS.test(url.hostname)) return null;
  const match = url.pathname.match(STATUS_PATH);
  if (!match || match[1] === "i") return null;
  return { user: match[1], id: match[2] };
}

export function canonicalStatusUrl({ user, id }) {
  return `https://x.com/${user}/status/${id}`;
}

export function buildPrompt(template, url) {
  return template.includes("{url}") ? template.replaceAll("{url}", url) : `${template}${url}`;
}

const ACTION_LABEL = /repl|repost|like|bookmark|view|回复|转帖|喜欢|书签|查看/i;

function isNested(el, article) {
  const container = el.closest('[role="link"], article');
  return Boolean(container) && container !== article && article.contains(container);
}

function ownLinks(scope, article) {
  return [...scope.querySelectorAll('a[href*="/status/"]')].filter((a) => !isNested(a, article));
}

function firstStatus(links) {
  for (const link of links) {
    const parsed = parseStatusUrl(link.getAttribute("href"));
    if (parsed) return canonicalStatusUrl(parsed);
  }
  return null;
}

export function findActionBar(article) {
  const groups = [...article.querySelectorAll('[role="group"]')].filter((g) => !isNested(g, article));
  const labelled = groups.find((g) => ACTION_LABEL.test(g.getAttribute("aria-label") ?? ""));
  if (labelled) return labelled;
  const candidates = groups.filter((g) => !/slider/i.test(g.getAttribute("aria-label") ?? ""));
  return candidates[candidates.length - 1] ?? null;
}

export function findStatusUrl(article, pageUrl = null) {
  const own = ownLinks(article, article);
  const bar = findActionBar(article);
  const fromBar = bar ? firstStatus(own.filter((a) => bar.contains(a))) : null;
  if (fromBar) return fromBar;
  const fromTime = firstStatus(own.filter((a) => a.querySelector("time")));
  if (fromTime) return fromTime;
  const fromAny = firstStatus(own);
  if (fromAny) return fromAny;
  const page = pageUrl ? parseStatusUrl(pageUrl) : null;
  return page ? canonicalStatusUrl(page) : null;
}

export function decorateTweets(root, { label, onAsk, pageUrl = () => null }) {
  const doc = root.ownerDocument ?? root;
  let added = 0;
  for (const article of root.querySelectorAll("article:not([data-xreader])")) {
    if (article.parentElement?.closest("article")) continue;
    const bar = findActionBar(article);
    if (!bar || !findStatusUrl(article, pageUrl())) continue;
    article.dataset.xreader = "1";
    const button = doc.createElement("button");
    button.type = "button";
    button.className = "xreader-ask";
    button.textContent = label;
    button.title = "XReader: 发给 Grok";
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const url = findStatusUrl(article, pageUrl());
      if (url) onAsk(url);
    });
    bar.appendChild(button);
    added += 1;
  }
  return added;
}
