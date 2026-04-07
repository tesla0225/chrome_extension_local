const commandInput = document.getElementById('command-input');
const executeBtn = document.getElementById('execute-btn');
const cancelBtn = document.getElementById('cancel-btn');
const statusArea = document.getElementById('status-area');
const statusText = document.getElementById('status-text');
const spinner = document.getElementById('spinner');
const stepCount = document.getElementById('step-count');
const historyArea = document.getElementById('history-area');
const errorArea = document.getElementById('error-area');
const errorText = document.getElementById('error-text');
const connectionStatus = document.getElementById('connection-status');
const connectionText = document.getElementById('connection-text');
const tabCurrent = document.getElementById('tab-current');
const tabHistory = document.getElementById('tab-history');
const panelCurrent = document.getElementById('panel-current');
const panelHistory = document.getElementById('panel-history');
const pastTasksArea = document.getElementById('past-tasks');
const tabListEl = document.getElementById('tab-list');
const refreshTabsBtn = document.getElementById('refresh-tabs-btn');

let selectedTabId = null;

// --- Connection Check ---
async function checkConnection() {
  try {
    const res = await fetch(`${CONFIG.LM_STUDIO_BASE_URL}/models`, {
      signal: AbortSignal.timeout(3000)
    });
    if (res.ok) {
      const data = await res.json();
      const modelName = data.data?.[0]?.id || '不明';
      connectionStatus.classList.remove('disconnected');
      connectionStatus.classList.add('connected');
      connectionText.textContent = `接続済み: ${modelName}`;
      executeBtn.disabled = false;
    } else {
      throw new Error('Not OK');
    }
  } catch {
    connectionStatus.classList.remove('connected');
    connectionStatus.classList.add('disconnected');
    connectionText.textContent = 'LM Studioに接続できません';
    executeBtn.disabled = true;
  }
}

// --- Tab List ---
async function loadTabList() {
  const tabs = await chrome.tabs.query({ currentWindow: true });
  const filteredTabs = tabs.filter(tab =>
    tab.url &&
    !tab.url.startsWith('chrome://') &&
    !tab.url.startsWith('chrome-extension://')
  );

  if (filteredTabs.length === 0) {
    tabListEl.innerHTML = '<div class="tab-list-empty">操作可能なタブがありません</div>';
    selectedTabId = null;
    return;
  }

  if (selectedTabId && !filteredTabs.find(t => t.id === selectedTabId)) {
    selectedTabId = null;
  }

  if (!selectedTabId) {
    const activeTab = filteredTabs.find(t => t.active);
    selectedTabId = activeTab ? activeTab.id : filteredTabs[0].id;
  }

  tabListEl.innerHTML = filteredTabs.map(tab => {
    const isSelected = tab.id === selectedTabId;
    const faviconUrl = tab.favIconUrl || 'icons/icon16.png';
    const title = escapeHtml(tab.title || 'Untitled');
    const url = escapeHtml(truncateUrl(tab.url || ''));

    return `<div class="tab-item ${isSelected ? 'selected' : ''}" data-tab-id="${tab.id}">
      <img class="tab-favicon" src="${faviconUrl}" alt="">
      <div class="tab-item-info">
        <div class="tab-item-title">${title}</div>
        <div class="tab-item-url">${url}</div>
      </div>
    </div>`;
  }).join('');

  tabListEl.querySelectorAll('.tab-favicon').forEach(img => {
    img.addEventListener('error', () => { img.src = 'icons/icon16.png'; }, { once: true });
  });
}

function truncateUrl(url) {
  try {
    const u = new URL(url);
    const path = u.pathname.length > 30 ? u.pathname.substring(0, 30) + '...' : u.pathname;
    return u.hostname + path;
  } catch {
    return url.substring(0, 50);
  }
}

tabListEl.addEventListener('click', (e) => {
  const tabItem = e.target.closest('.tab-item');
  if (!tabItem) return;
  const tabId = parseInt(tabItem.dataset.tabId, 10);
  if (isNaN(tabId)) return;
  selectedTabId = tabId;
  tabListEl.querySelectorAll('.tab-item').forEach(el => {
    el.classList.toggle('selected', parseInt(el.dataset.tabId, 10) === tabId);
  });
});

refreshTabsBtn.addEventListener('click', () => loadTabList());

chrome.tabs.onCreated.addListener(() => loadTabList());
chrome.tabs.onRemoved.addListener(() => loadTabList());
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.title || changeInfo.url || changeInfo.favIconUrl || changeInfo.status === 'complete') {
    loadTabList();
  }
});
chrome.tabs.onActivated.addListener((activeInfo) => {
  selectedTabId = activeInfo.tabId;
  loadTabList();
});

// --- Execute Command ---
executeBtn.addEventListener('click', () => {
  const command = commandInput.value.trim();
  if (!command) return;

  if (!selectedTabId) {
    errorArea.style.display = 'block';
    errorText.textContent = '操作対象のタブを選択してください';
    return;
  }

  chrome.runtime.sendMessage(
    { type: MSG.START_TASK, command, tabId: selectedTabId },
    (response) => {
      if (response?.success) {
        executeBtn.style.display = 'none';
        cancelBtn.style.display = 'inline-block';
        statusArea.style.display = 'block';
        errorArea.style.display = 'none';
        historyArea.innerHTML = '';
        startPolling();
      }
    }
  );
});

cancelBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: MSG.CANCEL_TASK });
  resetUI();
});

// --- Status Polling ---
let pollTimer = null;

function startPolling() {
  stopPolling();
  pollTimer = setInterval(pollStatus, 500);
}

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

function pollStatus() {
  chrome.runtime.sendMessage({ type: MSG.GET_STATUS }, (state) => {
    if (!state) return;

    const statusMap = {
      perceiving: 'ページを解析中...',
      thinking: 'AIが考え中...',
      acting: state.currentAction || '操作を実行中...',
      complete: 'タスク完了!',
      error: 'エラーが発生しました',
      cancelled: 'キャンセルしました'
    };

    statusText.textContent = statusMap[state.status] || state.status;
    stepCount.textContent = state.step ? `ステップ ${state.step}/${CONFIG.MAX_STEPS}` : '';

    // Show/hide spinner
    spinner.style.display = ['perceiving', 'thinking', 'acting'].includes(state.status) ? 'block' : 'none';

    // Render history
    if (state.history && state.history.length > 0) {
      historyArea.innerHTML = state.history.map(h =>
        `<div class="history-item ${h.success ? 'success' : 'failed'}">
          <span class="step-num">${h.step}</span>
          <div>
            <span class="step-desc">${escapeHtml(h.summary)}</span>
            ${h.error ? `<span class="step-error">${escapeHtml(h.error)}</span>` : ''}
          </div>
        </div>`
      ).join('');
      historyArea.scrollTop = historyArea.scrollHeight;
    }

    // Terminal states
    if (['complete', 'error', 'idle', 'cancelled'].includes(state.status)) {
      stopPolling();
      if (state.status === 'error' && state.error) {
        errorArea.style.display = 'block';
        errorText.textContent = state.error;
      }
      if (state.status === 'complete') {
        statusArea.style.display = 'block';
      }
      resetUI();
    }
  });
}

function resetUI() {
  executeBtn.style.display = 'inline-block';
  cancelBtn.style.display = 'none';
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// --- Keyboard shortcut ---
commandInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.metaKey) {
    e.preventDefault();
    executeBtn.click();
  }
});

// --- Tab Switching ---
function switchTab(tabName) {
  tabCurrent.classList.toggle('active', tabName === 'current');
  tabHistory.classList.toggle('active', tabName === 'history');

  panelCurrent.classList.toggle('active-panel', tabName === 'current');
  panelCurrent.style.display = tabName === 'current' ? 'flex' : 'none';
  panelHistory.classList.toggle('active-panel', tabName === 'history');
  panelHistory.style.display = tabName === 'history' ? 'flex' : 'none';

  if (tabName === 'history') {
    loadTaskHistory();
  }
}

tabCurrent.addEventListener('click', () => switchTab('current'));
tabHistory.addEventListener('click', () => switchTab('history'));

// --- Task History ---
function loadTaskHistory() {
  chrome.storage.local.get(HISTORY.STORAGE_KEY, (result) => {
    const taskHistory = result[HISTORY.STORAGE_KEY] || [];

    if (taskHistory.length === 0) {
      pastTasksArea.innerHTML = '<div class="empty-history">履歴はまだありません</div>';
      return;
    }

    pastTasksArea.innerHTML = taskHistory.map(task => {
      const date = new Date(task.timestamp);
      const dateStr = `${date.getMonth() + 1}/${date.getDate()} ${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`;

      const statusLabel = { complete: '完了', error: 'エラー', cancelled: 'キャンセル' }[task.status] || task.status;

      const stepsHtml = (task.steps || []).map(s =>
        `<div class="history-item ${s.success ? 'success' : 'failed'}">
          <span class="step-num">${s.step}</span>
          <div>
            <span class="step-desc">${escapeHtml(s.summary)}</span>
            ${s.error ? `<span class="step-error">${escapeHtml(s.error)}</span>` : ''}
          </div>
        </div>`
      ).join('');

      const errorHtml = task.error
        ? `<div class="past-task-error-msg">${escapeHtml(task.error)}</div>`
        : '';

      return `<div class="past-task-card" data-task-id="${escapeHtml(task.id)}">
        <div class="past-task-header">
          <span class="past-task-status-dot ${escapeHtml(task.status)}"></span>
          <div class="past-task-info">
            <div class="past-task-command">${escapeHtml(task.command)}</div>
            <div class="past-task-meta">${dateStr} ・ ${statusLabel} ・ ${task.totalSteps}ステップ</div>
          </div>
          <span class="past-task-chevron">&#9654;</span>
        </div>
        <div class="past-task-details">
          ${errorHtml}
          ${stepsHtml || '<div class="empty-history">ステップ情報なし</div>'}
        </div>
      </div>`;
    }).join('');

    pastTasksArea.querySelectorAll('.past-task-header').forEach(header => {
      header.addEventListener('click', () => {
        header.parentElement.classList.toggle('expanded');
      });
    });
  });
}

// Auto-refresh history when data changes
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[HISTORY.STORAGE_KEY]) {
    if (panelHistory.classList.contains('active-panel')) {
      loadTaskHistory();
    }
  }
});

// --- Init ---
checkConnection();
setInterval(checkConnection, 10000);
loadTabList();
