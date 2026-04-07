export const ACTION_TYPES = {
  CLICK: 'click',
  TYPE: 'type',
  NAVIGATE: 'navigate',
  SCROLL: 'scroll',
  SELECT: 'select',
  WAIT: 'wait',
  EXTRACT: 'extract',
  NEW_TAB: 'new_tab',
  DONE: 'done'
};

export const MSG = {
  START_TASK: 'START_TASK',
  CANCEL_TASK: 'CANCEL_TASK',
  GET_STATUS: 'GET_STATUS',
  EXTRACT_DOM: 'EXTRACT_DOM',
  EXECUTE_ACTION: 'EXECUTE_ACTION'
};

export const AGENT_STATE = {
  IDLE: 'idle',
  PERCEIVING: 'perceiving',
  THINKING: 'thinking',
  ACTING: 'acting',
  COMPLETE: 'complete',
  ERROR: 'error',
  CANCELLED: 'cancelled'
};

export const HISTORY = {
  MAX_TASKS: 10,
  STORAGE_KEY: 'taskHistory'
};

export const CONFIG = {
  LM_STUDIO_BASE_URL: 'http://localhost:1234/v1',
  MAX_STEPS: 15,
  DOM_MAX_ELEMENTS: 100,
  REQUEST_TIMEOUT_MS: 60000,
  KEEPALIVE_INTERVAL_MS: 25000
};
