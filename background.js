// Show a packaged guide once, without opening a third-party page on uninstall.
chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason !== "install") return;
  chrome.tabs.create({ url: chrome.runtime.getURL("guide.html") });
});
