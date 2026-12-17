chrome.action.onClicked.addListener(async tab => {
  const valid = /^https:\/\/market\.yandex\.ru\/kolesoprizov\/?(?:[?#]|$)/.test(tab.url || "");
  try {
    if (!valid) throw new Error("Откройте Колесо призов на market.yandex.ru");
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: "MAIN",
      files: ["panel.js"]
    });
    await chrome.action.setBadgeText({ tabId: tab.id, text: "" });
  } catch (error) {
    await chrome.action.setBadgeText({ tabId: tab.id, text: "!" });
    await chrome.action.setTitle({ tabId: tab.id, title: error.message });
  }
});
