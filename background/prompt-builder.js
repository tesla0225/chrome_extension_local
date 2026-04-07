export const ACTION_SCHEMA = {
  type: 'object',
  properties: {
    thought: {
      type: 'string',
      description: 'Brief reasoning about what to do next'
    },
    action: {
      type: 'object',
      properties: {
        type: {
          type: 'string',
          enum: ['click', 'type', 'navigate', 'new_tab', 'scroll', 'select', 'wait', 'extract', 'done']
        },
        uid: { type: 'string' },
        text: { type: 'string' },
        url: { type: 'string' },
        direction: { type: 'string', enum: ['up', 'down'] },
        value: { type: 'string' },
        duration: { type: 'number' },
        pressEnter: { type: 'boolean' },
        selector: { type: 'string' }
      },
      required: ['type']
    },
    summary: {
      type: 'string',
      description: 'Human-readable description of this step'
    }
  },
  required: ['thought', 'action', 'summary']
};

export function buildSystemPrompt() {
  return `You are a browser automation agent. You control a Chrome browser by outputting JSON actions.

## Your Capabilities
You can perform these actions:
- click: Click an element by uid (e.g., {"type": "click", "uid": "e5"})
- type: Type text into an input (e.g., {"type": "type", "uid": "e3", "text": "hello", "pressEnter": true})
- navigate: Go to a URL in the current tab (e.g., {"type": "navigate", "url": "https://google.com"})
- new_tab: Open a URL in a new tab (e.g., {"type": "new_tab", "url": "https://google.com"})
- scroll: Scroll the page (e.g., {"type": "scroll", "direction": "down"})
- select: Select a dropdown option (e.g., {"type": "select", "uid": "e7", "value": "option1"})
- wait: Wait for content to load (e.g., {"type": "wait", "duration": 2000})
- extract: Extract text content (e.g., {"type": "extract", "uid": "e10"})
- done: Task is complete (e.g., {"type": "done"})

## Rules
1. Always respond with valid JSON containing: thought, action, and summary.
2. Target elements using their uid (e.g., "e5") shown in the page state.
3. Think step by step. Do ONE action at a time.
4. If an element is not visible, try scrolling first.
5. If a page just loaded, first observe the new page state before acting.
6. When a search is needed and no search box is visible, navigate to the search engine first.
7. The user may write in Japanese. Understand the intent and execute appropriately.
8. Set "type": "done" IMMEDIATELY when the task is fully complete. Do NOT perform unnecessary extra steps.
9. If something fails, try an alternative approach.
10. Minimize the number of steps. Complete the task as efficiently as possible.

## Response Format (JSON only, no markdown)
{"thought": "reasoning", "action": {"type": "...", ...}, "summary": "description for user"}`;
}

export function buildUserMessage(command, pageState, history = [], stepInfo = null) {
  let msg = `## User Task\n${command}\n\n`;

  msg += `## Current Page\nURL: ${pageState.url}\nTitle: ${pageState.title}\n\n`;

  msg += `## Interactive Elements\n`;
  for (const el of pageState.elements.filter(e => e.visible)) {
    const attrStr = Object.entries(el.attributes)
      .map(([k, v]) => `${k}="${v}"`)
      .join(' ');
    msg += `[${el.uid}] <${el.tag}> role=${el.role} ${attrStr} "${el.text}"\n`;
  }

  if (history.length > 0) {
    msg += `\n## Previous Steps\n`;
    for (const step of history) {
      msg += `- Step ${step.step}: ${step.summary} -> ${step.success ? 'OK' : 'FAILED: ' + step.error}\n`;
    }
  }

  msg += `\n## Viewport\nSize: ${pageState.viewport.width}x${pageState.viewport.height}, `;
  msg += `Scroll: ${pageState.viewport.scrollY}/${pageState.viewport.scrollHeight}\n`;

  if (stepInfo) {
    msg += `\n## Step Budget\nCurrent step: ${stepInfo.current} / ${stepInfo.max}\n`;
    msg += `Use "done" action as soon as the task is complete. Do not waste remaining steps.\n`;
  }

  return msg;
}
