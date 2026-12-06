import { DEFAULT_SETTINGS, normalizeSettings } from "./lib/settings.js";

const form = document.getElementById("settings");
const status = document.getElementById("status");
const sessionInfo = document.getElementById("session");
const fields = Object.keys(DEFAULT_SETTINGS);

function flash(text) {
  status.textContent = text;
  setTimeout(() => {
    status.textContent = "";
  }, 2000);
}

function describeSession(session) {
  if (!session) return "当前没有会话记录，下次提问会开新会话";
  if (!session.conversationUrl) return `会话已重置（${new Date(session.startedAt).toLocaleString()}），等待 Grok 生成新对话`;
  return `当前会话：${session.conversationUrl}（开始于 ${new Date(session.startedAt).toLocaleString()}）`;
}

function formatTrace(entries) {
  return entries
    .map(({ at, event, ...rest }) => `${new Date(at).toLocaleTimeString()}  ${event}  ${JSON.stringify(rest)}`)
    .join("\n");
}

async function render() {
  const { settings, session, grok, trace } = await chrome.runtime.sendMessage({ type: "xreader:status" });
  for (const name of fields) form.elements[name].value = settings[name];
  sessionInfo.textContent = describeSession(session);
  document.getElementById("diagnostics").textContent =
    `version ${chrome.runtime.getManifest().version}\ngrok ${JSON.stringify(grok)}\nsession ${JSON.stringify(session)}\n\n${formatTrace(trace)}`;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const raw = Object.fromEntries(fields.map((name) => [name, form.elements[name].value]));
  await chrome.storage.local.set({ settings: normalizeSettings(raw) });
  await render();
  flash("已保存");
});

document.getElementById("reset").addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "xreader:new-session" });
  await render();
  flash("已重置，下次提问开新会话");
});

render();

document.getElementById("copy-diagnostics").addEventListener("click", async () => {
  await navigator.clipboard.writeText(document.getElementById("diagnostics").textContent);
  flash("诊断信息已复制");
});
