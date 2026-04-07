import { LMStudioClient } from './lm-studio-client.js';
import { buildSystemPrompt, buildUserMessage, ACTION_SCHEMA } from './prompt-builder.js';
import { parseAction } from './action-parser.js';
import { HISTORY, CONFIG } from '../shared/constants.module.js';

const client = new LMStudioClient();

// --- Keepalive ---
let keepAliveTimer = null;

function startKeepAlive() {
  stopKeepAlive();
  keepAliveTimer = setInterval(() => {
    chrome.runtime.getPlatformInfo(() => {});
  }, 25000);
}

function stopKeepAlive() {
  if (keepAliveTimer) {
    clearInterval(keepAliveTimer);
    keepAliveTimer = null;
  }
}

// --- State Management ---
async function getState() {
  const result = await chrome.storage.session.get('agentState');
  return result.agentState || {
    status: 'idle',
    command: null,
    step: 0,
    history: [],
    error: null,
    currentAction: null
  };
}

async function setState(updates) {
  const current = await getState();
  const newState = { ...current, ...updates };
  await chrome.storage.session.set({ agentState: newState });
  return newState;
}

// --- Persistent History ---
async function saveTaskToHistory(command, status, steps, error) {
  const result = await chrome.storage.local.get(HISTORY.STORAGE_KEY);
  const taskHistory = result[HISTORY.STORAGE_KEY] || [];

  const record = {
    id: 'task_' + Date.now(),
    command,
    timestamp: Date.now(),
    status,
    totalSteps: steps.length,
    error: error || null,
    steps
  };

  const updated = [record, ...taskHistory].slice(0, HISTORY.MAX_TASKS);
  await chrome.storage.local.set({ [HISTORY.STORAGE_KEY]: updated });
}

// --- Agent Loop ---
async function runAgentLoop(tabId, command) {
  startKeepAlive();

  try {
    const healthy = await client.healthCheck();
    if (!healthy) {
      const errMsg = 'LM Studioに接続できません。サーバーが起動しているか確認してください。';
      await setState({ status: 'error', error: errMsg });
      await saveTaskToHistory(command, 'error', [], errMsg);
      return;
    }

    await setState({ status: 'perceiving', command, step: 0, history: [], error: null, currentAction: null });

    const systemPrompt = buildSystemPrompt();
    const messages = [{ role: 'system', content: systemPrompt }];

    for (let step = 1; step <= CONFIG.MAX_STEPS; step++) {
      const state = await getState();
      if (state.status === 'cancelled') {
        await saveTaskToHistory(command, 'cancelled', state.history || [], null);
        await setState({ status: 'idle' });
        return;
      }

      // --- PERCEIVE ---
      await setState({ status: 'perceiving', step });

      let pageState;
      try {
        pageState = await sendToContentScript(tabId, { type: 'EXTRACT_DOM' });
      } catch (err) {
        // Content script may not be injected - try injecting
        try {
          await chrome.scripting.executeScript({
            target: { tabId },
            files: [
              'shared/constants.js',
              'content/dom-extractor.js',
              'content/action-executor.js',
              'content/content-script.js'
            ]
          });
          await new Promise(r => setTimeout(r, 500));
          pageState = await sendToContentScript(tabId, { type: 'EXTRACT_DOM' });
        } catch (injectErr) {
          const errMsg = `ページにアクセスできません: ${injectErr.message}`;
          await setState({ status: 'error', error: errMsg });
          const currentState = await getState();
          await saveTaskToHistory(command, 'error', currentState.history || [], errMsg);
          return;
        }
      }

      // --- THINK ---
      await setState({ status: 'thinking', step });

      const currentHistory = (await getState()).history || [];
      const userMsg = buildUserMessage(command, pageState.pageState, currentHistory, { current: step, max: CONFIG.MAX_STEPS });
      messages.push({ role: 'user', content: userMsg });

      let rawResponse;
      try {
        rawResponse = await client.chat(messages, {
          temperature: 0.2
        });
      } catch (err) {
        const errMsg = `LM Studio APIエラー: ${err.message}`;
        await setState({ status: 'error', error: errMsg });
        const currentState = await getState();
        await saveTaskToHistory(command, 'error', currentState.history || [], errMsg);
        return;
      }

      const parsed = parseAction(rawResponse);
      if (!parsed.ok) {
        const errMsg = `LLMの応答を解析できませんでした: ${parsed.error}`;
        await setState({ status: 'error', error: errMsg });
        const currentState = await getState();
        await saveTaskToHistory(command, 'error', currentState.history || [], errMsg);
        return;
      }

      messages.push({ role: 'assistant', content: rawResponse });

      const { thought, action, summary } = parsed.data;

      // --- CHECK FOR COMPLETION ---
      if (action.type === 'done') {
        const finalHistory = (await getState()).history || [];
        const completedHistory = [...finalHistory, { step, summary: summary || 'タスク完了', success: true }];
        await setState({
          status: 'complete',
          step,
          history: completedHistory
        });
        await saveTaskToHistory(command, 'complete', completedHistory, null);
        return;
      }

      // --- ACT ---
      await setState({ status: 'acting', step, currentAction: summary || `${action.type}...` });

      let result;
      if (action.type === 'navigate') {
        try {
          await chrome.tabs.update(tabId, { url: action.url });
          await waitForTabLoad(tabId);
          result = { success: true, description: `Navigated to ${action.url}` };
        } catch (err) {
          result = { success: false, error: err.message };
        }
      } else if (action.type === 'new_tab') {
        try {
          const newTab = await chrome.tabs.create({ url: action.url });
          tabId = newTab.id;
          await waitForTabLoad(tabId);
          result = { success: true, description: `Opened new tab: ${action.url}` };
        } catch (err) {
          result = { success: false, error: err.message };
        }
      } else {
        try {
          result = await sendToContentScript(tabId, {
            type: 'EXECUTE_ACTION',
            action
          });
        } catch (err) {
          result = { success: false, error: err.message };
        }
      }

      const historyEntry = {
        step,
        summary: summary || `${action.type}`,
        success: result.success,
        error: result.success ? null : result.error
      };

      const prevHistory = (await getState()).history || [];
      await setState({
        history: [...prevHistory, historyEntry]
      });

      // Pause to let page settle after action
      if (['click', 'type'].includes(action.type)) {
        await new Promise(r => setTimeout(r, 1000));
      }

      // After click that may navigate, wait for load
      if (action.type === 'click') {
        try {
          await waitForTabLoad(tabId, 3000);
        } catch {
          // Tab may not have navigated
        }
      }
    }

    // Exceeded max steps
    const maxStepErr = `最大ステップ数(${CONFIG.MAX_STEPS})に達しました。タスクを完了できませんでした。`;
    await setState({ status: 'error', error: maxStepErr });
    const maxStepState = await getState();
    await saveTaskToHistory(command, 'error', maxStepState.history || [], maxStepErr);

  } catch (err) {
    await setState({ status: 'error', error: err.message });
    const errState = await getState();
    await saveTaskToHistory(command, 'error', errState.history || [], err.message);
  } finally {
    stopKeepAlive();
  }
}

// --- Helpers ---
function sendToContentScript(tabId, message) {
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tabId, message, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else {
        resolve(response);
      }
    });
  });
}

function waitForTabLoad(tabId, timeout = 10000) {
  return new Promise((resolve, reject) => {
    // Check if already loaded before registering listener
    chrome.tabs.get(tabId, (tab) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      if (tab.status === 'complete') {
        setTimeout(resolve, 500);
        return;
      }

      const timer = setTimeout(() => {
        chrome.tabs.onUpdated.removeListener(listener);
        reject(new Error('Tab load timeout'));
      }, timeout);

      function listener(updatedTabId, changeInfo) {
        if (updatedTabId === tabId && changeInfo.status === 'complete') {
          clearTimeout(timer);
          chrome.tabs.onUpdated.removeListener(listener);
          setTimeout(resolve, 500);
        }
      }

      chrome.tabs.onUpdated.addListener(listener);
    });
  });
}

// --- Side Panel Toggle ---
chrome.action.onClicked.addListener((tab) => {
  chrome.sidePanel.open({ windowId: tab.windowId });
});

// --- Message Handlers ---
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'START_TASK') {
    const tabId = message.tabId;
    if (!tabId) {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (!tabs[0]) {
          sendResponse({ success: false, error: 'No active tab' });
          return;
        }
        runAgentLoop(tabs[0].id, message.command);
        sendResponse({ success: true });
      });
      return true;
    }

    chrome.tabs.get(tabId, (tab) => {
      if (chrome.runtime.lastError || !tab) {
        sendResponse({ success: false, error: '指定されたタブが見つかりません' });
        return;
      }
      runAgentLoop(tabId, message.command);
      sendResponse({ success: true });
    });
    return true;
  }

  if (message.type === 'CANCEL_TASK') {
    setState({ status: 'cancelled' });
    sendResponse({ success: true });
    return true;
  }

  if (message.type === 'GET_STATUS') {
    getState().then(state => sendResponse(state));
    return true;
  }
});
