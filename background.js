// background.js - Service worker
// Service workers have no web page (no window/document), so all page logic
// lives in content.js. This file only sets up default settings on install.

const DEFAULT_SETTINGS = {
    enabled: true,      // master on/off switch
    nightOnly: true,    // only add friction between startHour and endHour
    startHour: 23,      // 11 PM
    endHour: 6          // 6 AM
};

chrome.runtime.onInstalled.addListener(async () => {
    const saved = await chrome.storage.sync.get(DEFAULT_SETTINGS);
    await chrome.storage.sync.set({ ...DEFAULT_SETTINGS, ...saved });
});
