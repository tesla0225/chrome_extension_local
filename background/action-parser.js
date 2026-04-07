const VALID_ACTIONS = ['click', 'type', 'navigate', 'new_tab', 'scroll', 'select', 'wait', 'extract', 'done'];

export function parseAction(rawContent) {
  // Attempt 1: Direct JSON parse
  try {
    const parsed = JSON.parse(rawContent);
    if (validateAction(parsed)) return { ok: true, data: parsed };
  } catch (e) {
    // Fall through
  }

  // Attempt 2: Extract JSON from markdown code block
  const codeBlockMatch = rawContent.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (codeBlockMatch) {
    try {
      const parsed = JSON.parse(codeBlockMatch[1].trim());
      if (validateAction(parsed)) return { ok: true, data: parsed };
    } catch (e) { /* fall through */ }
  }

  // Attempt 3: Find first { ... } block
  const braceMatch = rawContent.match(/\{[\s\S]*\}/);
  if (braceMatch) {
    try {
      const parsed = JSON.parse(braceMatch[0]);
      if (validateAction(parsed)) return { ok: true, data: parsed };
    } catch (e) { /* fall through */ }
  }

  return {
    ok: false,
    error: `Failed to parse LLM response: ${rawContent.substring(0, 200)}`
  };
}

function validateAction(obj) {
  if (!obj || typeof obj !== 'object') return false;
  if (!obj.action || typeof obj.action.type !== 'string') return false;
  if (!VALID_ACTIONS.includes(obj.action.type)) return false;
  return true;
}
