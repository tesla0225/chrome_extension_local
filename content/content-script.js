chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'EXTRACT_DOM') {
    const pageState = window.__LMBrowser.extractDOM();
    sendResponse({ success: true, pageState });
    return true;
  }

  if (message.type === 'EXECUTE_ACTION') {
    window.__LMBrowser.executeAction(message.action)
      .then(result => sendResponse(result))
      .catch(err => sendResponse({ success: false, error: err.message }));
    return true;
  }
});
