import { DEFAULT_SETTINGS, normalizeSettings } from "./lib/settings.js";
import { buildPrompt } from "./lib/tweet.js";
import { ROTATE_PRESETS, SAMPLE_URL, TEMPLATE_PRESETS, formatTrace, sessionView } from "./lib/options-view.js";

const form = document.getElementById("settings");
const fields = Object.keys(DEFAULT_SETTINGS);
const $ = (id) => document.getElementById(id);
let current = { ...DEFAULT_SETTINGS };
let session = null;
let toastTimer = null;
let saveTimer = null;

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
  const open = $("open-session");
  open.hidden = !view.url;
  if (view.url) open.href = view.url;
}

async function refresh({ withForm = false } = {}) {
  const status = await chrome.runtime.sendMessage({ type: "xreader:status" });
  session = status.session;
  current = status.settings;
  if (withForm) {
    for (const name of fields) form.elements[name].value = current[name];
    renderLive();
  }
  renderChips();
  renderStatus();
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

$("copy-diagnostics").addEventListener("click", async (event) => {
  event.preventDefault();
  await navigator.clipboard.writeText($("diagnostics").textContent);
  toast("诊断信息已复制");
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && (changes.session || changes.trace || changes.grok)) refresh();
});

$("version").textContent = `v${chrome.runtime.getManifest().version}`;
setInterval(renderStatus, 30 * 1000);
refresh({ withForm: true });
