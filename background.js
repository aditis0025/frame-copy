chrome.action.onClicked.addListener(async (tab) => {
  const shot = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "jpeg", quality: 95 });
  await chrome.storage.session.set({ shot });
  chrome.windows.create({ url: "snip.html", type: "popup", width: 1100, height: 800 });
});
