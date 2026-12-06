import { findComposer, fillComposer, waitFor } from "../lib/composer.js";
import { conversationIdFrom } from "../lib/session.js";

function start() {
  function toast(text) {
    const el = document.createElement("div");
    el.className = "xreader-toast";
    el.textContent = text;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 4000);
  }

  function alive() {
    return Boolean(chrome.runtime?.id);
  }

  async function deliver() {
    if (!alive()) return;
    const pending = await chrome.runtime.sendMessage({ type: "xreader:take" }).catch(() => null);
    if (!pending?.text) return;
    const composer = await waitFor(() => findComposer(document));
    if (!composer) {
      toast("XReader：没找到 Grok 输入框，内容已复制到剪贴板");
      await navigator.clipboard.writeText(pending.text).catch(() => {});
      return;
    }
    fillComposer(composer, pending.text);
    if (pending.fresh) toast(`XReader：上个会话已超过 ${pending.rotateHours} 小时，已开启新会话`);
  }

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === "xreader:pending") deliver();
  });

  let lastHref = "";
  let timer = null;
  function watchConversation() {
    if (!alive()) return clearInterval(timer);
    if (location.href === lastHref) return;
    lastHref = location.href;
    if (conversationIdFrom(lastHref)) {
      chrome.runtime.sendMessage({ type: "xreader:conversation", url: lastHref }).catch(() => {});
    }
  }

  timer = setInterval(watchConversation, 1000);
  watchConversation();
  deliver();
}

const running = globalThis.__xreaderGrok;
if (!running?.alive()) {
  globalThis.__xreaderGrok = { alive: () => Boolean(chrome.runtime?.id) };
  start();
}
