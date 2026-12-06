import { decorateTweets } from "../lib/tweet.js";
import { normalizeSettings } from "../lib/settings.js";

let label = null;

function ask(url) {
  chrome.runtime.sendMessage({ type: "xreader:ask", url });
}

function scan() {
  if (label) decorateTweets(document, { label, onAsk: ask });
}

function applySettings(settings) {
  label = normalizeSettings(settings).buttonLabel;
  for (const button of document.querySelectorAll(".xreader-ask")) button.textContent = label;
  scan();
}

chrome.storage.local.get("settings").then(({ settings }) => applySettings(settings));

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.settings) applySettings(changes.settings.newValue);
});

let scheduled = false;
new MutationObserver(() => {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(() => {
    scheduled = false;
    scan();
  });
}).observe(document.documentElement, { childList: true, subtree: true });
