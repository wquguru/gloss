import { isGrokPage } from "./session.js";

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

export function findAvatar(article, statusUrl) {
  const parsed = parseStatusUrl(statusUrl ?? "");
  if (!parsed) return null;
  const images = [...article.querySelectorAll('img[src*="/profile_images/"]')].filter((img) => !isNested(img, article));
  const wanted = `@${parsed.user}`.toLowerCase();
  const match = images.find((img) => (img.getAttribute("alt") ?? "").toLowerCase() === wanted) ?? (images.length === 1 ? images[0] : null);
  return match?.getAttribute("src") ?? null;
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

const SVG_NS = "http://www.w3.org/2000/svg";
const ICON_PATHS = [
  "M4.5 14a7.5 7.5 0 0 1 15 0",
  "M3 14h18v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  "M7.4 10.6a1.9 1.9 0 1 0 3.8 0a1.9 1.9 0 1 0-3.8 0",
  "M12.8 10.6a1.9 1.9 0 1 0 3.8 0a1.9 1.9 0 1 0-3.8 0",
  "M9.8 11.2v.01",
  "M15.2 11.2v.01",
  "M7 18h7",
];

export function findGrokButton(article) {
  const icon = [...article.querySelectorAll('svg[data-icon="icon-logo-grok"]')].find((svg) => !isNested(svg, article));
  const byIcon = icon?.closest("button");
  if (byIcon) return byIcon;
  return [...article.querySelectorAll('button[aria-label="Explain this post"]')].find((b) => !isNested(b, article)) ?? null;
}

const LEGACY_GROK_PATH = "M12.745 20.54";

export function findLegacyGrokButton(article) {
  const marked = [...article.querySelectorAll('button[aria-label="Grok actions"]')];
  const drawn = [...article.querySelectorAll(`svg path[d^="${LEGACY_GROK_PATH}"]`)].map((path) => path.closest("button"));
  return [...marked, ...drawn].find((b) => b && !b.closest("[data-xreader-button]") && !isNested(b, article)) ?? null;
}

export function applyLabel(button, label) {
  button.title = `${label}（注疏）`;
  button.setAttribute("aria-label", `${label}（注疏）`);
}

function drawIcon(svg) {
  const doc = svg.ownerDocument;
  for (const [name, value] of Object.entries({
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": "1.75",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true",
  })) {
    svg.setAttribute(name, value);
  }
  svg.style.setProperty("fill", "none");
  svg.replaceChildren(
    ...ICON_PATHS.map((d) => {
      const path = doc.createElementNS(SVG_NS, "path");
      path.setAttribute("d", d);
      return path;
    }),
  );
  return svg;
}

function besideGrok(doc, grokButton) {
  const button = doc.createElement("button");
  button.type = "button";
  button.className = grokButton.className;
  const style = grokButton.getAttribute("style");
  if (style) button.setAttribute("style", style);
  button.dataset.xreaderStyle = "icon";
  const slot = doc.createElement("span");
  slot.className = "x-button-slot";
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("width", "1em");
  svg.setAttribute("height", "1em");
  slot.appendChild(drawIcon(svg));
  button.appendChild(slot);
  return button;
}

export function findActionTemplate(bar) {
  const native = [...bar.querySelectorAll("button")].filter((b) => !b.closest("[data-xreader-cell]") && b.querySelector("svg"));
  return native[native.length - 1] ?? null;
}

function cloneAction(template) {
  const button = template.cloneNode(true);
  for (const { name } of [...button.attributes]) {
    if (name !== "class" && name !== "style") button.removeAttribute(name);
  }
  button.type = "button";
  button.dataset.xreaderStyle = "action";
  const svg = button.querySelector("svg");
  for (const child of [...(button.firstElementChild?.children ?? [])]) {
    if (!child.contains(svg)) child.remove();
  }
  for (const el of button.querySelectorAll("[id], [data-testid], [aria-label]")) {
    el.removeAttribute("id");
    el.removeAttribute("data-testid");
    el.removeAttribute("aria-label");
  }
  drawIcon(svg);
  return button;
}

function wrapLikeCell(button, template, container) {
  const parent = template.parentElement;
  const cell = parent === container ? template.ownerDocument.createElement("div") : parent.cloneNode(false);
  for (const name of ["id", "role", "aria-label", "data-testid"]) cell.removeAttribute(name);
  cell.dataset.xreaderCell = "";
  cell.appendChild(button);
  return cell;
}

function inActionBar(template, bar) {
  const button = cloneAction(template);
  return { button, cell: wrapLikeCell(button, template, bar) };
}

function besideLegacyGrok(legacyGrok, article) {
  const button = cloneAction(legacyGrok);
  const holder = legacyGrok.parentElement;
  if (!holder || holder === article || holder.children.length !== 1) return { button, cell: null, anchor: legacyGrok };
  return { button, cell: wrapLikeCell(button, legacyGrok, article), anchor: holder };
}

function isFirstPost(root, article) {
  const first = [...root.querySelectorAll("article")].find((a) => !a.parentElement?.closest("article"));
  return first === article;
}

function hasOwnButton(article) {
  return [...article.querySelectorAll("[data-xreader-button]")].some((b) => b.closest("article") === article);
}

function place({ doc, article, grokButton, legacyGrok, template, bar }) {
  if (grokButton) {
    const button = besideGrok(doc, grokButton);
    const holder = grokButton.parentElement !== article && grokButton.parentElement?.children.length === 1 ? grokButton.parentElement : grokButton;
    return { button, insert: () => holder.after(button) };
  }
  if (legacyGrok) {
    const { button, cell, anchor } = besideLegacyGrok(legacyGrok, article);
    return { button, insert: () => anchor.after(cell ?? button) };
  }
  const { button, cell } = inActionBar(template, bar);
  return { button, insert: () => bar.appendChild(cell) };
}

export function decorateTweets(root, { label, onAsk, pageUrl = () => null }) {
  if (isGrokPage(pageUrl())) return 0;
  const doc = root.ownerDocument ?? root;
  let added = 0;
  for (const article of root.querySelectorAll("article")) {
    if (hasOwnButton(article)) continue;
    const nested = Boolean(article.parentElement?.closest("article"));
    const page = () => (!nested && isFirstPost(root, article) ? pageUrl() : null);
    const grokButton = findGrokButton(article);
    const legacyGrok = grokButton ? null : findLegacyGrokButton(article);
    if (nested && !grokButton && !legacyGrok) continue;
    const bar = grokButton || legacyGrok ? null : findActionBar(article);
    const template = bar ? findActionTemplate(bar) : null;
    if ((!grokButton && !legacyGrok && !template) || !findStatusUrl(article, page())) continue;
    const placed = place({ doc, article, grokButton, legacyGrok, template, bar });
    const { button } = placed;
    button.dataset.xreaderButton = "";
    applyLabel(button, label);
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const url = findStatusUrl(article, page());
      if (url) onAsk(url, findAvatar(article, url));
    });
    placed.insert();
    added += 1;
  }
  return added;
}
