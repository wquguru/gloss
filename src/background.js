import { createController } from "./lib/controller.js";

const controller = createController({
  storage: chrome.storage.local,
  tabs: chrome.tabs,
  windows: chrome.windows,
  action: chrome.action,
  extensionOrigin: chrome.runtime.getURL(""),
});

chrome.alarms.create("xreader-badge", { periodInMinutes: 15 });
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== "xreader-badge") return;
  controller.refreshBadge();
  controller.expirePending();
});
chrome.runtime.onStartup.addListener(() => {
  controller.refreshBadge();
  controller.expirePending();
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  controller.handleMessage(message, sender).then(
    (result) => sendResponse(result ?? null),
    (error) => sendResponse({ error: String(error?.message ?? error) }),
  );
  return true;
});

chrome.action.onClicked.addListener(() => {
  chrome.runtime.openOptionsPage();
});

chrome.windows.onRemoved.addListener((windowId) => {
  controller.onWindowRemoved(windowId);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.url?.startsWith("https://x.com/i/grok")) controller.onConversation(tabId, changeInfo.url, "tabs.onUpdated");
});

chrome.tabs.onRemoved.addListener((tabId) => {
  controller.onTabRemoved(tabId);
});

chrome.runtime.onInstalled.addListener(async (details) => {
  const tabs = await chrome.tabs.query({ url: "https://x.com/*" });
  controller.trace("installed", { reason: details.reason, version: chrome.runtime.getManifest().version, xTabs: tabs.length });
  controller.refreshBadge();
  for (const tab of tabs) {
    const files = new URL(tab.url).pathname.startsWith("/i/grok") ? ["x.js", "grok.js"] : ["x.js"];
    chrome.scripting.executeScript({ target: { tabId: tab.id }, files }).catch(() => {});
    chrome.scripting.insertCSS({ target: { tabId: tab.id }, files: ["xreader.css"] }).catch(() => {});
  }
});
