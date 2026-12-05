// background.js - Service worker
// Service workers have no web page (no window/document), so all page logic
// lives in content.js. This file:
//   1. sets up default settings on install,
//   2. starts Friction-Pay in tabs that were already open (no reload needed),
//   3. passes "show the popup" requests from payment iframes to the main page.

const DEFAULT_SETTINGS = {
    enabled: true,      // master on/off switch
    nightOnly: true,    // only add friction between startHour and endHour
    startHour: 23,      // 11 PM
    endHour: 6          // 6 AM
};

chrome.runtime.onInstalled.addListener(async () => {
    const saved = await chrome.storage.sync.get(DEFAULT_SETTINGS);
    await chrome.storage.sync.set({ ...DEFAULT_SETTINGS, ...saved });

    // Tabs opened before install/update don't get content scripts by themselves.
    // Pages Chrome doesn't let extensions touch (chrome://, the Web Store) just fail quietly.
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
        const target = { tabId: tab.id, allFrames: true };
        chrome.scripting.insertCSS({ target, files: ["blocker.css"] }).catch(() => {});
        chrome.scripting.executeScript({ target, files: ["validator.js", "overlay.js", "content.js"] }).catch(() => {});
    }
});

// A pay button inside an iframe asks the main page (frame 0) to show the popup.
chrome.runtime.onMessage.addListener((message, sender) => {
    if (message?.type !== "fp-ask" || !sender.tab) return;
    const tabId = sender.tab.id;
    chrome.tabs.sendMessage(tabId, message, { frameId: 0 }).catch(() => {
        // The main page has no Friction-Pay (for example a browser page): the iframe asks by itself.
        chrome.tabs.sendMessage(tabId, { type: "fp-ask-yourself", id: message.id }, { frameId: sender.frameId }).catch(() => {});
    });
});
