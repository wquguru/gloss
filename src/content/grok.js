import { findComposer, fillComposer, isGrokPage, waitFor } from "../lib/composer.js";
import { conversationIdFrom, conversationIdFromRequest, conversationUrlFor } from "../lib/session.js";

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

  async function copyFallback(text, reason) {
    const copied = await navigator.clipboard.writeText(text).then(
      () => true,
      () => false,
    );
    toast(copied ? `注疏：${reason}，问题已复制，请粘贴到 Grok 输入框` : `注疏：${reason}，请手动输入：${text}`);
  }

  async function deliver() {
    if (!alive() || !isGrokPage(location.href)) return;
    const pending = await chrome.runtime.sendMessage({ type: "xreader:take" }).catch(() => null);
    if (!pending?.text) return;
    const composer = await waitFor(() => (isGrokPage(location.href) ? findComposer(document) : null));
    if (!composer) return copyFallback(pending.text, "没找到 Grok 输入框");
    if (fillComposer(composer, pending.text) == null) return copyFallback(pending.text, "无法自动填入");
    if (pending.fresh) toast(`注疏：上个会话已超过 ${pending.rotateHours} 小时，已开启新会话`);
  }

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === "xreader:pending") deliver();
  });

  let lastHref = "";
  let lastId = null;
  let timer = null;
  let observer = null;

  function report(id, url, via) {
    if (!alive() || id === lastId) return;
    lastId = id;
    chrome.runtime.sendMessage({ type: "xreader:conversation", url, via }).catch(() => {});
  }

  function watchConversation() {
    if (!alive()) {
      observer?.disconnect();
      return clearInterval(timer);
    }
    if (location.href === lastHref) return;
    lastHref = location.href;
    const id = conversationIdFrom(lastHref);
    if (id) report(id, lastHref, "address");
  }

  function watchRequests(entries) {
    if (conversationIdFrom(location.href)) return;
    for (const entry of entries) {
      const id = conversationIdFromRequest(entry.name);
      if (id) report(id, conversationUrlFor(id), "request");
    }
  }

  if (typeof PerformanceObserver === "function") {
    observer = new PerformanceObserver((list) => watchRequests(list.getEntries()));
    observer.observe({ type: "resource", buffered: true });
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
