// 后台服务脚本 - 处理右键菜单

chrome.runtime.onInstalled.addListener(() => {
  // 创建右键菜单
  chrome.contextMenus.create({
    id: 'translateSelection',
    title: '🌐 翻译选中文本',
    contexts: ['selection']
  });

  chrome.contextMenus.create({
    id: 'translatePage',
    title: '📄 翻译整个页面',
    contexts: ['page']
  });

  chrome.contextMenus.create({
    id: 'translatePageWithOriginal',
    title: '📄 翻译页面（保留原文）',
    contexts: ['page']
  });

  // 初始化默认设置
  chrome.storage.local.get(['keepOriginal', 'translationMode', 'enableSelection'], (result) => {
    if (result.keepOriginal === undefined) {
      chrome.storage.local.set({ keepOriginal: true });
    }
    if (result.enableSelection === undefined) {
      chrome.storage.local.set({ enableSelection: false });
    }
  });
});

// 处理右键菜单点击
chrome.contextMenus.onClicked.addListener((info, tab) => {
  switch (info.menuItemId) {
    case 'translateSelection':
      // 发送消息给 content script
      chrome.tabs.sendMessage(tab.id, {
        action: 'translateSelection',
        text: info.selectionText
      });
      break;

    case 'translatePage':
      chrome.tabs.sendMessage(tab.id, {
        action: 'translateFullPage',
        keepOriginal: false
      });
      break;

    case 'translatePageWithOriginal':
      chrome.tabs.sendMessage(tab.id, {
        action: 'translateFullPage',
        keepOriginal: true
      });
      break;
  }
});

// 监听来自 content script 的消息
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'getSettings') {
    chrome.storage.local.get(['keepOriginal', 'translationMode'], (result) => {
      sendResponse(result);
    });
    return true;
  }

  if (request.action === 'saveSettings') {
    chrome.storage.local.set(request.settings, () => {
      sendResponse({ success: true });
    });
    return true;
  }
});
