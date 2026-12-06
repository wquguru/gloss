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

async function render() {
  const { settings, session } = await chrome.runtime.sendMessage({ type: "xreader:status" });
  for (const name of fields) form.elements[name].value = settings[name];
  sessionInfo.textContent = session
    ? `当前会话：${session.conversationUrl}（开始于 ${new Date(session.startedAt).toLocaleString()}）`
    : "当前没有会话，下次提问会开新会话";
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
