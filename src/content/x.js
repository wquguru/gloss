import { applyLabel, decorateTweets } from "../lib/tweet.js";
import { normalizeSettings } from "../lib/settings.js";

function start() {
  let label = null;

  for (const stale of document.querySelectorAll("[data-xreader-cell], [data-xreader-button], .xreader-ask")) stale.remove();
  for (const article of document.querySelectorAll("[data-xreader]")) delete article.dataset.xreader;

  function alive() {
    return Boolean(chrome.runtime?.id);
  }

  function ask(url, avatar) {
    if (alive()) chrome.runtime.sendMessage({ type: "xreader:ask", url, avatar }).catch(() => {});
  }

  function scan() {
    if (label) decorateTweets(document, { label, onAsk: ask, pageUrl: () => location.href });
  }

  function applySettings(settings) {
    label = normalizeSettings(settings).buttonLabel;
    for (const button of document.querySelectorAll("[data-xreader-button]")) applyLabel(button, label);
    scan();
  }

  chrome.storage.local.get("settings").then(({ settings }) => applySettings(settings));

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.settings) applySettings(changes.settings.newValue);
  });

  let scheduled = false;
  const observer = new MutationObserver(() => {
    if (!alive()) return observer.disconnect();
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      scan();
    });
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
}

const running = globalThis.__xreaderFeed;
if (!running?.alive()) {
  globalThis.__xreaderFeed = { alive: () => Boolean(chrome.runtime?.id) };
  start();
}
