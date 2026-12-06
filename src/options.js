import { DEFAULT_SETTINGS, normalizeSettings } from "./lib/settings.js";
import { buildPrompt } from "./lib/tweet.js";
import {
  ROTATE_PRESETS,
  SAMPLE_URL,
  TEMPLATE_PRESETS,
  WEEKDAYS,
  barHeights,
  colorFor,
  formatTrace,
  heatLevel,
  initialOf,
  kpiView,
  relativeTime,
  sessionView,
  shortDate,
} from "./lib/options-view.js";
import { avatarAt, fitBubbles, packBubbles } from "./lib/stats.js";
import { addLink, linkInitial, normalizeLinks, removeLink } from "./lib/links.js";

const form = document.getElementById("settings");
const fields = Object.keys(DEFAULT_SETTINGS);
const $ = (id) => document.getElementById(id);
let current = { ...DEFAULT_SETTINGS };
let session = null;
let stats = null;
let toastTimer = null;
let saveTimer = null;
let links = [];

function toast(text) {
  const el = $("toast");
  el.textContent = text;
  el.dataset.show = "true";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.dataset.show = "false";
  }, 1800);
}

function fillRange(input) {
  const min = Number(input.min);
  const max = Number(input.max);
  input.style.setProperty("--fill", `${((Number(input.value) - min) / (max - min)) * 100}%`);
}

function chip(label, pressed, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "chip";
  button.textContent = label;
  button.setAttribute("aria-pressed", String(pressed));
  button.addEventListener("click", onClick);
  return button;
}

function setField(name, value) {
  form.elements[name].value = value;
  form.dispatchEvent(new Event("input"));
}

function renderChips() {
  $("template-presets").replaceChildren(
    ...TEMPLATE_PRESETS.map((p) => chip(p.label, current.template === p.value, () => setField("template", p.value))),
  );
  $("rotate-presets").replaceChildren(
    ...ROTATE_PRESETS.map((p) => chip(p.label, current.rotateHours === p.value, () => setField("rotateHours", p.value))),
  );
}

function renderLive() {
  $("preview").textContent = buildPrompt(form.elements.template.value || DEFAULT_SETTINGS.template, SAMPLE_URL);
  $("rotate-value").textContent = form.elements.rotateHours.value;
  $("width-value").textContent = `${form.elements.windowWidth.value}px`;
  $("width-field").dataset.dim = String(form.elements.displayMode.value !== "popup");
  for (const range of form.querySelectorAll(".range")) fillRange(range);
}

function renderStatus() {
  const view = sessionView(session, current.rotateHours, Date.now());
  $("status-card").dataset.state = view.state;
  $("status-title").textContent = view.title;
  $("status-detail").textContent = view.detail;
  $("meter-fill").style.width = `${Math.round(view.progress * 100)}%`;
  $("meter").setAttribute("aria-valuenow", String(Math.round(view.progress * 100)));
  $("open-session").textContent = view.url ? "打开当前会话" : "打开 Grok";
}

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "dataset") Object.assign(node.dataset, value);
    else if (key === "style") Object.assign(node.style, value);
    else if (key in node) node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children);
  return node;
}

function avatarNode(author, size) {
  const holder = el("span", { textContent: initialOf(author.handle) });
  holder.style.background = colorFor(author.handle);
  holder.style.fontSize = `${Math.max(11, Math.round(size * 0.36))}px`;
  if (author.avatar) {
    const img = el("img", { alt: "", src: avatarAt(author.avatar, size * (window.devicePixelRatio || 1)), referrerPolicy: "no-referrer", loading: "lazy", decoding: "async" });
    img.addEventListener("error", () => img.remove());
    holder.append(img);
  }
  return holder;
}

function renderLinks() {
  $("links-empty").hidden = links.length > 0;
  $("link-list").replaceChildren(
    ...links.map((link) => {
      const initial = el("span", { className: "initial", textContent: linkInitial(link) });
      initial.style.background = colorFor(link.title);
      const anchor = el("a", { href: link.url, target: "_blank", rel: "noopener noreferrer", referrerPolicy: "no-referrer", title: link.url }, [
        initial,
        el("span", { className: "name", textContent: link.title }),
      ]);
      const remove = el("button", { type: "button", className: "remove", textContent: "×", ariaLabel: `删除 ${link.title}` });
      remove.addEventListener("click", () => saveLinks(removeLink(links, link.url), "已删除"));
      return el("li", { className: "link-item" }, [anchor, remove]);
    }),
  );
}

async function saveLinks(next, message) {
  links = next;
  await chrome.storage.local.set({ links });
  renderLinks();
  toast(message);
}

async function loadLinks() {
  const stored = await chrome.storage.local.get("links");
  links = normalizeLinks(stored.links);
  renderLinks();
}

function renderBars() {
  const bars = barHeights(stats.last30);
  $("bars").replaceChildren(
    ...bars.map((d) =>
      el("div", {
        className: "bar",
        style: { height: `${d.percent}%` },
        dataset: { today: String(d.today), zero: String(d.count === 0), tip: `${shortDate(d.key)} · ${d.count} 次` },
      }),
    ),
  );
  $("bars-axis").replaceChildren(el("span", { textContent: shortDate(stats.last30[0].key) }), el("span", { textContent: `今天 · ${stats.today} 次` }));
}

function renderHeatmap() {
  const max = Math.max(0, ...stats.heatmap.flat());
  const cells = [];
  stats.heatmap.forEach((row, weekday) => {
    cells.push(el("span", { className: "day", textContent: `周${WEEKDAYS[weekday]}` }));
    row.forEach((value, hour) =>
      cells.push(el("i", { className: "cell", title: `周${WEEKDAYS[weekday]} ${hour}:00 · ${value} 次`, dataset: { level: String(heatLevel(value, max)) } })),
    );
  });
  cells.push(el("span"));
  for (const hour of [0, 6, 12, 18]) cells.push(el("span", { className: "hour", textContent: `${hour}时` }));
  $("heatmap").replaceChildren(...cells);
  const persona = stats.persona;
  $("persona").hidden = !persona;
  $("persona-label").textContent = persona?.label ?? "";
  $("persona-detail").textContent = persona?.detail ?? "再多问几次，就能看出你在什么时候最勤快。";
}

function renderBubbles() {
  const box = $("bubbles");
  const tip = $("bubble-tip");
  tip.hidden = true;
  const width = box.clientWidth || 552;
  const packed = fitBubbles(packBubbles(stats.topAuthors, width, 340));
  const placed = packed.bubbles;
  box.style.height = `${packed.height}px`;
  const nodes = placed.map((author) => {
    const size = author.r * 2;
    const link = el("a", {
      className: "avatar-bubble",
      href: `https://x.com/${author.handle}`,
      target: "_blank",
      rel: "noreferrer",
      ariaLabel: `@${author.handle}，${author.count} 次`,
      style: { left: `${author.x - author.r}px`, top: `${author.y - author.r}px`, width: `${size}px`, height: `${size}px` },
    });
    const face = avatarNode(author, size);
    face.style.cssText += ";position:absolute;inset:0;display:grid;place-items:center";
    link.append(face);
    const show = () => {
      tip.textContent = "";
      tip.append(el("b", { textContent: `@${author.handle}` }), ` · ${author.count} 次 · 最近一次 ${relativeTime(author.last, Date.now())}`);
      tip.style.left = `${Math.min(Math.max(author.x, 100), width - 100)}px`;
      tip.style.top = `${author.y - author.r - 8}px`;
      tip.hidden = false;
    };
    link.addEventListener("mouseenter", show);
    link.addEventListener("focus", show);
    link.addEventListener("mouseleave", () => (tip.hidden = true));
    link.addEventListener("blur", () => (tip.hidden = true));
    return link;
  });
  box.replaceChildren(...nodes, tip);
  $("top-authors").replaceChildren(
    ...stats.topAuthors.slice(0, 3).map((author, i) => {
      const mini = avatarNode(author, 24);
      mini.className = "mini";
      return el("a", { className: "author-chip", href: `https://x.com/${author.handle}`, target: "_blank", rel: "noreferrer" }, [
        mini,
        el("span", { textContent: `${i + 1}. @${author.handle}` }),
        el("span", { textContent: `${author.count}` }),
      ]);
    }),
  );
}

function renderStats() {
  if (!stats) return;
  $("stats-empty").hidden = !stats.empty;
  $("stats-body").hidden = stats.empty;
  if (stats.empty) return;
  const k = kpiView(stats);
  $("kpi-today").textContent = k.today;
  $("kpi-today-sub").textContent = k.todaySub;
  $("kpi-today-sub").dataset.trend = k.todayTrend;
  $("kpi-week").textContent = k.week;
  $("kpi-week-sub").textContent = k.weekSub;
  $("kpi-total").textContent = k.total;
  $("kpi-total-sub").textContent = k.totalSub;
  $("kpi-streak").textContent = k.streak;
  $("kpi-streak-sub").textContent = k.streakSub;
  renderBars();
  renderHeatmap();
  if (!document.querySelector('[data-view="overview"]').hidden) renderBubbles();
}

function showTab() {
  const name = location.hash === "#settings" ? "settings" : "overview";
  for (const view of document.querySelectorAll("[data-view]")) view.hidden = view.dataset.view !== name;
  for (const tab of document.querySelectorAll("[data-tab]")) {
    if (tab.dataset.tab === name) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  }
  if (name === "overview") renderStats();
}

async function refresh({ withForm = false } = {}) {
  const status = await chrome.runtime.sendMessage({ type: "xreader:status" });
  session = status.session;
  current = status.settings;
  stats = status.stats;
  if (withForm) {
    for (const name of fields) form.elements[name].value = current[name];
    renderLive();
  }
  renderChips();
  renderStatus();
  renderStats();
  $("diagnostics").textContent = [
    `version ${chrome.runtime.getManifest().version}`,
    `grok ${JSON.stringify(status.grok)}`,
    `session ${JSON.stringify(status.session)}`,
    "",
    formatTrace(status.trace),
  ].join("\n");
}

async function save() {
  const raw = Object.fromEntries(fields.map((name) => [name, form.elements[name].value]));
  current = normalizeSettings(raw);
  await chrome.storage.local.set({ settings: current });
  renderChips();
  renderStatus();
  toast("已保存");
}

form.addEventListener("input", () => {
  renderLive();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 350);
});

form.addEventListener("submit", (event) => event.preventDefault());

$("reset").addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "xreader:new-session" });
  await refresh();
  toast("下次提问将开启新会话");
});

$("open-session").addEventListener("click", async () => {
  const result = await chrome.runtime.sendMessage({ type: "xreader:open" }).catch((error) => ({ error: String(error?.message ?? error) }));
  if (result?.error) toast(`打开失败：${result.error}`);
});

$("link-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const linkForm = event.currentTarget;
  const result = addLink(links, { title: linkForm.elements.title.value, url: linkForm.elements.url.value });
  if (result.error) return toast(result.error);
  linkForm.reset();
  await saveLinks(result.links, "已添加");
});

$("clear-stats").addEventListener("click", async () => {
  if (!confirm("清空全部统计？设置和会话不受影响。")) return;
  stats = await chrome.runtime.sendMessage({ type: "xreader:clear-stats" });
  renderStats();
  toast("统计已清空");
});

window.addEventListener("hashchange", showTab);

$("copy-diagnostics").addEventListener("click", async (event) => {
  event.preventDefault();
  await navigator.clipboard.writeText($("diagnostics").textContent);
  toast("诊断信息已复制");
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && (changes.session || changes.trace || changes.grok || changes.stats)) refresh();
  if (area === "local" && changes.links) {
    links = normalizeLinks(changes.links.newValue);
    renderLinks();
  }
});

$("version").textContent = `v${chrome.runtime.getManifest().version}`;
$("follow-author").textContent = chrome.i18n.getMessage("followAuthor") || $("follow-author").textContent;
setInterval(renderStatus, 30 * 1000);
showTab();
refresh({ withForm: true });
loadLinks();
