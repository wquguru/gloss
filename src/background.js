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
  controller.open(tab?.windowId);
});

chrome.windows.onRemoved.addListener((windowId) => {
  controller.onWindowRemoved(windowId);
});
