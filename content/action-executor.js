window.__LMBrowser = window.__LMBrowser || {};

window.__LMBrowser.executeAction = async function (action) {
  function findElement(uid) {
    let el = document.querySelector(`[data-lm-uid="${uid}"]`);
    if (el) return el;

    if (action.selector) {
      el = document.querySelector(action.selector);
      if (el) return el;
    }

    return null;
  }

  try {
    switch (action.type) {
      case 'click': {
        const el = findElement(action.uid);
        if (!el) return { success: false, error: `Element ${action.uid} not found` };
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        await new Promise(r => setTimeout(r, 300));
        el.click();
        return { success: true, description: `Clicked ${action.uid}` };
      }

      case 'type': {
        const el = findElement(action.uid);
        if (!el) return { success: false, error: `Element ${action.uid} not found` };
        el.focus();
        el.value = '';
        el.value = action.text;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        if (action.pressEnter) {
          el.dispatchEvent(new KeyboardEvent('keydown', {
            key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true
          }));
          el.dispatchEvent(new KeyboardEvent('keypress', {
            key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true
          }));
          el.dispatchEvent(new KeyboardEvent('keyup', {
            key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true
          }));
          // Also submit the parent form if exists
          const form = el.closest('form');
          if (form) {
            form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
          }
        }
        return { success: true, description: `Typed "${action.text}" into ${action.uid}` };
      }

      case 'navigate': {
        window.location.href = action.url;
        return { success: true, description: `Navigating to ${action.url}` };
      }

      case 'scroll': {
        const amount = action.direction === 'up' ? -500 : 500;
        window.scrollBy({ top: amount, behavior: 'smooth' });
        await new Promise(r => setTimeout(r, 500));
        return { success: true, description: `Scrolled ${action.direction}` };
      }

      case 'select': {
        const el = findElement(action.uid);
        if (!el) return { success: false, error: `Element ${action.uid} not found` };
        el.value = action.value;
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return { success: true, description: `Selected "${action.value}" in ${action.uid}` };
      }

      case 'wait': {
        await new Promise(r => setTimeout(r, action.duration || 1000));
        return { success: true, description: `Waited ${action.duration || 1000}ms` };
      }

      case 'extract': {
        const el = action.uid ? findElement(action.uid) : document.body;
        const text = el ? el.textContent.substring(0, 2000) : '';
        return { success: true, description: 'Extracted text', data: text };
      }

      default:
        return { success: false, error: `Unknown action type: ${action.type}` };
    }
  } catch (err) {
    return { success: false, error: err.message };
  }
};
