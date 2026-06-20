// 后台 service worker：点击工具栏图标 → 打开侧边栏
// 不做任何抓取，不常驻逻辑。

chrome.runtime.onInstalled.addListener(() => {
  // 允许点击扩展图标直接打开侧边栏
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    chrome.sidePanel
      .setPanelBehavior({ openPanelOnActionClick: true })
      .catch((err) => console.warn("[选题猎手] setPanelBehavior 失败：", err));
  }
});

// 兜底：部分 Edge 版本需手动在点击时打开
chrome.action.onClicked.addListener((tab) => {
  if (chrome.sidePanel && chrome.sidePanel.open) {
    chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
  }
});
