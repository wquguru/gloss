import { createController } from "./lib/controller.js";

const controller = createController({
  storage: chrome.storage.local,
  tabs: chrome.tabs,
  windows: chrome.windows,
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  controller.handleMessage(message, sender).then(
    (result) => sendResponse(result ?? null),
    (error) => sendResponse({ error: String(error?.message ?? error) }),
  );
  return true;
});

chrome.action.onClicked.addListener((tab) => {
  controller.open(tab);
});

chrome.windows.onRemoved.addListener((windowId) => {
  controller.onWindowRemoved(windowId);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.url) controller.onConversation(tabId, changeInfo.url);
});

chrome.tabs.onRemoved.addListener((tabId) => {
  controller.onTabRemoved(tabId);
});

chrome.runtime.onInstalled.addListener(async () => {
  const tabs = await chrome.tabs.query({ url: "https://x.com/*" });
  for (const tab of tabs) {
    const file = new URL(tab.url).pathname.startsWith("/i/grok") ? "grok.js" : "x.js";
    chrome.scripting.executeScript({ target: { tabId: tab.id }, files: [file] }).catch(() => {});
    chrome.scripting.insertCSS({ target: { tabId: tab.id }, files: ["xreader.css"] }).catch(() => {});
  }
});
