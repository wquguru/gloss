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

export function findStatusUrl(article) {
  for (const link of article.querySelectorAll('a[href*="/status/"]')) {
    if (!link.querySelector("time")) continue;
    const parsed = parseStatusUrl(link.getAttribute("href"));
    if (parsed) return canonicalStatusUrl(parsed);
  }
  return null;
}

export function decorateTweets(root, { label, onAsk }) {
  const doc = root.ownerDocument ?? root;
  let added = 0;
  for (const article of root.querySelectorAll('article[data-testid="tweet"]:not([data-xreader])')) {
    const groups = article.querySelectorAll('[role="group"]');
    const bar = groups[groups.length - 1];
    if (!bar || !findStatusUrl(article)) continue;
    article.dataset.xreader = "1";
    const button = doc.createElement("button");
    button.type = "button";
    button.className = "xreader-ask";
    button.textContent = label;
    button.title = "XReader: 发给 Grok";
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const url = findStatusUrl(article);
      if (url) onAsk(url);
    });
    bar.appendChild(button);
    added += 1;
  }
  return added;
}
