window.__LMBrowser = window.__LMBrowser || {};

window.__LMBrowser.extractDOM = function () {
  const INTERACTIVE_SELECTORS = [
    'a[href]',
    'button',
    'input',
    'textarea',
    'select',
    '[role="button"]',
    '[role="link"]',
    '[role="tab"]',
    '[role="menuitem"]',
    '[onclick]',
    '[contenteditable="true"]'
  ];

  const LANDMARK_SELECTORS = [
    'h1', 'h2', 'h3',
    'nav', 'main', 'form',
    '[role="navigation"]',
    '[role="search"]'
  ];

  let uidCounter = 0;
  const elements = [];

  function isVisible(el) {
    const rect = el.getBoundingClientRect();
    const style = window.getComputedStyle(el);
    return (
      rect.width > 0 &&
      rect.height > 0 &&
      style.display !== 'none' &&
      style.visibility !== 'hidden' &&
      style.opacity !== '0'
    );
  }

  function getSelector(el) {
    if (el.id) return `#${CSS.escape(el.id)}`;

    if (el.getAttribute('aria-label')) {
      const tag = el.tagName.toLowerCase();
      const label = CSS.escape(el.getAttribute('aria-label'));
      return `${tag}[aria-label="${label}"]`;
    }

    const parts = [];
    let current = el;
    for (let i = 0; i < 4 && current && current !== document.body; i++) {
      const parent = current.parentElement;
      if (!parent) break;
      const siblings = Array.from(parent.children).filter(
        c => c.tagName === current.tagName
      );
      const index = siblings.indexOf(current) + 1;
      const tag = current.tagName.toLowerCase();
      parts.unshift(siblings.length > 1 ? `${tag}:nth-of-type(${index})` : tag);
      current = parent;
    }
    return parts.join(' > ');
  }

  function truncate(text, maxLen = 80) {
    if (!text) return '';
    const cleaned = text.replace(/\s+/g, ' ').trim();
    return cleaned.length > maxLen
      ? cleaned.substring(0, maxLen) + '...'
      : cleaned;
  }

  function inferRole(tag, el) {
    const roleMap = {
      'a': 'link', 'button': 'button', 'input': `input-${el.type || 'text'}`,
      'textarea': 'textbox', 'select': 'combobox',
      'h1': 'heading', 'h2': 'heading', 'h3': 'heading',
      'nav': 'navigation', 'main': 'main', 'form': 'form'
    };
    return roleMap[tag] || 'generic';
  }

  function extractElement(el) {
    const uid = `e${++uidCounter}`;
    el.dataset.lmUid = uid;

    const tag = el.tagName.toLowerCase();
    const attrs = {};

    if (el.href) attrs.href = el.href;
    if (el.type) attrs.type = el.type;
    if (el.name) attrs.name = el.name;
    if (el.value) attrs.value = truncate(el.value, 40);
    if (el.placeholder) attrs.placeholder = el.placeholder;
    if (el.getAttribute('aria-label')) {
      attrs['aria-label'] = el.getAttribute('aria-label');
    }

    return {
      uid,
      tag,
      role: el.getAttribute('role') || inferRole(tag, el),
      text: truncate(el.textContent),
      selector: getSelector(el),
      attributes: attrs,
      visible: isVisible(el)
    };
  }

  const allSelectors = [...INTERACTIVE_SELECTORS, ...LANDMARK_SELECTORS];
  const seen = new Set();

  for (const selector of allSelectors) {
    for (const el of document.querySelectorAll(selector)) {
      if (seen.has(el)) continue;
      seen.add(el);
      if (elements.length >= CONFIG.DOM_MAX_ELEMENTS) break;
      elements.push(extractElement(el));
    }
  }

  return {
    url: window.location.href,
    title: document.title,
    elements,
    selectedText: window.getSelection()?.toString() || '',
    viewport: {
      width: window.innerWidth,
      height: window.innerHeight,
      scrollX: window.scrollX,
      scrollY: window.scrollY,
      scrollHeight: document.documentElement.scrollHeight
    }
  };
};
