// === public/js/accounts.js（v4：Toast 通知版） ===
let accCache = [];
let accountWindowsCache = [];
let accountsLoadError = null;
let accountCheckState = null;
let accountCheckChoiceState = null;
const accountCheckStates = new Map();
const accountCheckPollTimers = new Map();
let accountCheckKeyHandler = null;
let accountsSwitchCooldownState = null;
let accountsSwitchCooldownServerOffsetMs = 0;
const accountStatusChecks = new Map();
let accountStatusModalAccountId = null;
let accountStatusKeyHandler = null;

function accountReadinessEscape(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

// [RULE: accounts.readiness-dashboard]
async function loadAccountReadiness() {
  const target = document.getElementById('accountReadinessList');
  if (!target) return;
  target.textContent = 'Loading account readiness…';
  try {
    const responses = await Promise.all(['/accounts', '/account-windows', '/groups', '/tasks'].map(url => fetch(url, { cache: 'no-store' })));
    if (responses.some(response => !response.ok)) throw new Error('Some readiness data could not be loaded');
    const [accounts, windowPayload, groups, tasks] = await Promise.all(responses.map(response => response.json()));
    if (!Array.isArray(accounts) || !Array.isArray(windowPayload?.windows) || !Array.isArray(groups) || !Array.isArray(tasks)) throw new Error('Invalid readiness response');
    if (!accounts.length) { target.innerHTML = '<div class="accounts-empty"><strong>No saved accounts yet.</strong><span>Add an account to see readiness.</span></div>'; return; }
    target.innerHTML = accounts.map(account => {
      const accountId = String(account.id);
      const window = windowPayload.windows.find(item => String(item.accountId) === accountId);
      const linkedGroups = groups.filter(group => Array.isArray(group.accounts) && group.accounts.map(String).includes(accountId)).length;
      const task = tasks.find(item => String(item.accountKey || '') === 'account:' + accountId && !['completed', 'failed', 'cancelled'].includes(String(item.status || '').toLowerCase()));
      const windowState = !window ? 'Not configured' : window.profileConfigured && window.enabled !== false ? (window.windowOpen ? 'Open' : 'Configured') : window.profileConfigured ? 'Disabled' : 'Needs setup';
      const identityState = account.fbName ? 'Saved; current check required' : 'Not checked';
      const publishState = window?.profileConfigured && window?.enabled !== false && account.fbName ? 'Check required' : 'Not ready';
      return '<article class="account-readiness-row"><div class="account-readiness-main"><strong>' + accountReadinessEscape(account.fbName || account.name || account.email || accountId) + '</strong><span>' + accountReadinessEscape(account.email || 'No email label') + '</span></div><div class="account-readiness-facts"><span><b>Window</b>' + accountReadinessEscape(windowState) + '</span><span><b>Identity</b>' + accountReadinessEscape(identityState) + '</span><span><b>Groups</b>' + linkedGroups.toLocaleString() + ' linked</span><span><b>Task</b>' + accountReadinessEscape(task ? task.status || 'Active' : 'None') + '</span><span class="account-readiness-publish"><b>Can publish</b>' + accountReadinessEscape(publishState) + '</span></div></article>';
    }).join('');
  } catch (error) {
    target.innerHTML = '<div class="accounts-load-error" role="alert">Unable to load account readiness. Refresh to try again.</div>';
    console.error('Failed to load account readiness:', error);
  }
}

async function loadAccounts(){
  try {
    const [accountsResponse, windowsResponse] = await Promise.all([
      fetch('/accounts', { cache: 'no-store' }),
      fetch('/account-windows', { cache: 'no-store' })
    ]);
    if (!accountsResponse.ok) throw new Error('HTTP ' + accountsResponse.status + ' while loading accounts');
    if (!windowsResponse.ok) throw new Error('HTTP ' + windowsResponse.status + ' while loading account windows');
    accCache = await accountsResponse.json();
    const windowPayload = await windowsResponse.json();
    if (!Array.isArray(accCache) || !windowPayload || !Array.isArray(windowPayload.windows)) throw new Error('Invalid account data response');
    accountWindowsCache = windowPayload.windows;
    accountsLoadError = null;
    renderAccounts(accCache);
    loadAccountReadiness();
  } catch (e) {
    accountsLoadError = e;
    console.error('❌ Failed to load accounts:', e);
    renderAccountsError();
  }
}

function renderAccountsSwitchCooldown(data = null) {
  accountsSwitchCooldownState = data || accountsSwitchCooldownState;
  if (!accountsSwitchCooldownState) return;
  accountsSwitchCooldownServerOffsetMs = Number(accountsSwitchCooldownState.serverNowMs) - Date.now();
  const banner = document.getElementById('accountsSwitchCooldownBanner');
  const countdown = document.getElementById('accountsSwitchCooldownCountdown');
  const hint = document.getElementById('accountsSwitchCooldownHint');
  const remaining = Math.max(0, Math.ceil((Number(accountsSwitchCooldownState.nextAccountSwitchAllowedAtMs) - (Date.now() + accountsSwitchCooldownServerOffsetMs)) / 1000));
  if (countdown) countdown.textContent = remaining > 0 ? 'Switch ready in ' + formatAccountSwitchCooldown(remaining) : 'Switch ready';
  if (hint) hint.textContent = 'Minimum ' + (Number(accountsSwitchCooldownState.minAccountSwitchCooldownSec) || 60) + ' seconds between successful switches.';
  if (banner) banner.classList.toggle('is-cooling', remaining > 0);
}

function formatAccountSwitchCooldown(seconds) {
  const safe = Math.max(0, Math.ceil(Number(seconds) || 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const remaining = safe % 60;
  return hours > 0
    ? String(hours).padStart(2, '0') + ':' + String(minutes).padStart(2, '0') + ':' + String(remaining).padStart(2, '0')
    : String(minutes).padStart(2, '0') + ':' + String(remaining).padStart(2, '0');
}

async function loadAccountsSwitchCooldown() {
  try {
    const response = await fetch('/settings/account-switch-cooldown', { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.error || 'Unable to load account switch cooldown');
    renderAccountsSwitchCooldown(data);
  } catch (error) {
    const countdown = document.getElementById('accountsSwitchCooldownCountdown');
    if (countdown) countdown.textContent = 'Switch status unavailable';
    console.error('Failed to load account switch cooldown:', error);
  }
}

function renderAccountsError(){
  const el = document.getElementById('accList'); if (!el) return;
  el.innerHTML = '<div role="alert" style="padding:24px;text-align:center;color:#d9534f;border:1px solid rgba(217,83,79,.35);border-radius:12px;background:rgba(217,83,79,.08)">' +
    '<b>' + icon('warn', 16) + ' Accounts failed to load</b><br><small style="display:block;margin:8px 0 14px;opacity:.8">Check that the worker is running, then try again.</small>' +
    '<button class="mini-btn" data-icon="refresh" style="background:#d9534f;color:#fff" onclick="loadAccounts()">Retry</button></div>';
}

// [RULE: accounts.name-search]
function initAccountSearch(){
  const input = document.getElementById('accountSearch');
  if (!input || input.dataset.autofillGuard) return;
  input.dataset.autofillGuard = '1';
  input.value = '';
  input.setAttribute('autocomplete', 'off');
  input.readOnly = true;
  input.addEventListener('focus', () => { input.readOnly = false; }, { once: true });
}

function renderAccounts(list){
  const el = document.getElementById('accList'); if (!el) return;
  const query = (document.getElementById('accountSearch')?.value || '').trim().toLowerCase();
  const visibleAccounts = list.filter(account => {
    if (!query) return true;
    return String(account.name || '').toLowerCase().includes(query) || String(account.fbName || '').toLowerCase().includes(query);
  });
  if (!visibleAccounts.length) {
    el.innerHTML = `<div class="accounts-empty"><strong>${list.length ? 'No accounts match your search.' : 'No saved accounts yet.'}</strong><span>${list.length ? 'Try another account name.' : 'Add an account to get started.'}</span></div>`;
    return;
  }
  el.innerHTML = visibleAccounts.map(a => {
    const window = accountWindowsCache.find(item => String(item.accountId) === String(a.id));
    const windowOpen = Boolean(window?.windowOpen);
    const windowState = !window ? 'Window unavailable' : window.profileConfigured ? (windowOpen ? 'Window open' : 'Window closed') : 'Window setup unavailable';
    const profileLabel = window?.profileFolder ? 'Profile: ' + window.profileFolder : 'Profile not assigned';
    const windowAction = windowOpen
      ? `<button class="mini-btn account-window-action is-open" onclick="closeAccountWindow(${Number(a.id)}, this)">${icon('monitor', 14)} Close Window</button>`
      : `<button class="mini-btn account-window-action" onclick="openConfiguredAccountWindow(${Number(a.id)}, this)">${icon('monitor', 14)} Open Window</button>`;
    return `
    <div class="group-row account-row" style="padding:12px 6px">
      <span class="gname" style="flex:0 0 200px"><b>${accountReadinessEscape(a.fbName || a.name || a.email || a.id)}</b>${a.active ? '<br><small class="account-active-label">' + icon('checkCircle', 11) + ' on this browser</small>' : ''}</span>
      <span class="account-row-meta"><small>${accountReadinessEscape(a.email || '(no saved login)')}</small><small>${accountReadinessEscape(profileLabel)} · ${accountReadinessEscape(windowState)}</small></span>
      <button class="mini-btn account-row-action" title="Check Facebook name and sync Groups" onclick="checkAccountName(${Number(a.id)}, this, 'select')">${icon('search', 14)} Check</button>
      ${windowAction}
      <button class="mini-btn account-row-action" onclick="openAccModal(${Number(a.id)})">${icon('pencil', 14)} Edit Account</button>
      <button class="mini-btn del account-row-action" onclick="delAccount(${Number(a.id)})" aria-label="Delete account">${icon('x', 14)} Delete</button>
    </div>`;
  }).join('');
}

// [RULE: accounts.status-snapshot]
// [RULE: accounts.status-check]
const accountStatusFieldDefinitions = [
  { label: 'Login status', keys: ['loginStatus', 'login_status', 'login'] },
  { label: 'Account Status', keys: ['accountStatus', 'account_status', 'status'] },
  { label: 'Marketplace access', keys: ['marketplaceAccess', 'marketplace_access'] },
  { label: 'Marketplace create-listing test', keys: ['listingTest', 'listing_test', 'marketplaceListingTest', 'marketplace_listing_test'] },
  { label: 'Exact error message', keys: ['exactError', 'exact_error', 'errorMessage', 'error_message', 'error'] },
  { label: 'Checkpoint / verification', keys: ['checkpoint', 'checkpointVerification', 'checkpoint_verification', 'verification'] },
  { label: 'Last checked', keys: ['lastChecked', 'last_checked', 'checkedAt', 'checked_at'] },
  { label: 'Evidence screenshot path', keys: ['evidenceScreenshotPath', 'evidence_screenshot_path', 'evidencePath', 'evidence_path', 'screenshotPath', 'screenshot_path'] },
  { label: 'Limitation', keys: ['limitation', 'limitations'] }
];

function accountStatusValue(value, fallback = 'Not checked') {
  if (value === null || value === undefined || value === '') return fallback;
  let text;
  if (typeof value === 'object') {
    try { text = JSON.stringify(value); } catch (_) { text = String(value); }
  } else {
    text = String(value);
  }
  return text.length > 900 ? text.slice(0, 900) + '…' : text;
}

function compactAccountStatusError(value) {
  let text = String(value || '').replace(/\s+/g, ' ').trim();
  const callLogIndex = text.search(/\bCall log:/i);
  if (callLogIndex > 0) text = text.slice(0, callLogIndex).trim();
  return text.length > 700 ? text.slice(0, 700) + '…' : text;
}

function compactAccountCheckError(value) {
  let text = String(value || '').replace(/\s+/g, ' ').trim();
  if (/spawn EPERM|launchPersistentContext|BROWSER_PROFILE_UNAVAILABLE/i.test(text)) {
    return 'Facebook browser could not start because its persistent profile is already in use or unavailable. Close the existing FB Publisher SnapPost Ver browser, run stop.bat, restart the server, then try Check again.';
  }
  const callLogIndex = text.search(/\bCall log:/i);
  if (callLogIndex > 0) text = text.slice(0, callLogIndex).trim();
  return text.length > 700 ? text.slice(0, 700) + '…' : text;
}

function accountStatusSnapshot(taskSnapshot) {
  const result = taskSnapshot?.result;
  const candidate = result?.statusSnapshot ?? result?.status?.statusSnapshot ?? result?.status ?? taskSnapshot?.statusSnapshot;
  if (candidate && typeof candidate === 'object') return candidate;
  if (typeof candidate === 'string') return { status: candidate };
  if (result && typeof result === 'object') return result;
  return {};
}

function accountStatusFieldValue(snapshot, definition, fallback) {
  for (const key of definition.keys) {
    if (Object.prototype.hasOwnProperty.call(snapshot, key)) {
      return definition.label === 'Exact error message'
        ? compactAccountStatusError(snapshot[key]) || fallback
        : accountStatusValue(snapshot[key], fallback);
    }
  }
  return fallback;
}

function renderAccountStatusFields(snapshot = {}, account = null) {
  const fields = document.getElementById('accountStatusFields');
  if (!fields) return;
  const fragment = document.createDocumentFragment();
  accountStatusFieldDefinitions.forEach(definition => {
    const row = document.createElement('div');
    row.className = 'account-status-row';
    const label = document.createElement('b');
    label.textContent = definition.label;
    const value = document.createElement('span');
    const fallback = definition.label === 'Login status'
      ? (account?.active ? 'Login OK — on this browser' : 'Not checked')
      : definition.label === 'Exact error message' ? 'None recorded' : 'Not checked';
    value.textContent = accountStatusFieldValue(snapshot, definition, fallback);
    row.append(label, value);
    fragment.appendChild(row);
  });
  fields.replaceChildren(fragment);
}

function setAccountStatusBadge(text, type = '') {
  const badge = document.getElementById('accountStatusBadge');
  if (!badge) return;
  badge.textContent = text;
  badge.className = 'account-check-state' + (type ? ' ' + type : '');
}

function setAccountStatusProgress(taskSnapshot, messageOverride) {
  const progress = Math.max(0, Math.min(100, Number(taskSnapshot?.progress) || 0));
  const bar = document.getElementById('accountStatusProgressBar');
  const percent = document.getElementById('accountStatusPercent');
  const progressText = document.getElementById('accountStatusProgressText');
  const current = document.getElementById('accountStatusCurrent');
  const terminal = ['completed', 'failed', 'cancelled'].includes(taskSnapshot?.status) || progress >= 100;
  if (bar) {
    bar.style.width = progress + '%';
    bar.classList.toggle('is-active', !terminal);
    bar.classList.toggle('is-complete', taskSnapshot?.status === 'completed' || progress >= 100);
  }
  if (percent) percent.textContent = progress + '%';
  const message = messageOverride || taskSnapshot?.message || 'Checking account status...';
  if (progressText) progressText.textContent = message;
  if (current) current.textContent = message;
}

function showAccountStatusModal(account, state) {
  const modal = document.getElementById('accountStatusModal');
  if (!modal || !account) return;
  accountStatusModalAccountId = String(account.id);
  const accountLabel = document.getElementById('accountStatusAccount');
  if (accountLabel) accountLabel.textContent = 'Account: ' + (account.fbName || account.name || account.email || account.id) +
    (account.email ? ' · ' + account.email : '');
  const error = document.getElementById('accountStatusError');
  if (error) {
    const displayError = compactAccountStatusError(state.error);
    error.hidden = !displayError;
    error.textContent = displayError;
  }
  const progressWrap = document.getElementById('accountStatusProgressWrap');
  if (progressWrap) progressWrap.hidden = Boolean(state.finished);
  const retry = document.getElementById('accountStatusRetry');
  if (retry) retry.hidden = !(state.finished && state.failed);
  renderAccountStatusFields(state.snapshot || {}, account);
  if (state.taskSnapshot) setAccountStatusProgress(state.taskSnapshot);
  else setAccountStatusProgress({ progress: state.finished ? 100 : 0, status: state.finished ? 'completed' : 'running' }, state.finished ? 'Status check completed' : 'Starting status check...');
  if (state.finished) {
    setAccountStatusBadge(state.failed ? 'Check failed' : 'Checked', state.failed ? 'is-error' : 'is-done');
  } else {
    setAccountStatusBadge('Checking...', '');
  }
  modal.hidden = false;
  document.body.style.overflow = 'hidden';
  if (!accountStatusKeyHandler) {
    accountStatusKeyHandler = event => {
      if (event.key === 'Escape' && accountStatusModalAccountId) closeAccountStatusModal();
    };
    document.addEventListener('keydown', accountStatusKeyHandler, true);
  }
}

async function readAccountStatusError(response, fallback) {
  const body = await response.text().catch(() => '');
  if (body) {
    try {
      const parsed = JSON.parse(body);
      if (parsed?.error) return String(parsed.error);
      if (parsed?.message) return String(parsed.message);
    } catch (_) { /* Keep the exact non-JSON response below. */ }
    return body.trim();
  }
  return fallback;
}

async function readAccountStatusJson(response, fallback) {
  const body = await response.text().catch(() => '');
  try {
    return JSON.parse(body);
  } catch (_) {
    throw new Error(body.trim() || fallback);
  }
}

function completeAccountStatus(state, taskSnapshot, errorMessage = '') {
  state.finished = true;
  state.failed = Boolean(errorMessage) || taskSnapshot?.status !== 'completed' || taskSnapshot?.result?.success === false;
  state.taskSnapshot = taskSnapshot || null;
  state.snapshot = accountStatusSnapshot(taskSnapshot || {});
  state.error = compactAccountStatusError(errorMessage || taskSnapshot?.error || taskSnapshot?.result?.error || state.snapshot.exactError || state.snapshot.error || '');
  const account = accCache.find(item => String(item.id) === String(state.accountId));
  if (String(accountStatusModalAccountId) === String(state.accountId) && account) showAccountStatusModal(account, state);
}

async function pollAccountStatus(state) {
  if (!state?.taskId || state.finished) return;
  try {
    const response = await fetch('/tasks/' + encodeURIComponent(state.taskId), { cache: 'no-store' });
    if (!response.ok) throw new Error(await readAccountStatusError(response, 'Unable to read account status progress'));
    const taskSnapshot = await readAccountStatusJson(response, 'Unable to read account status progress');
    if (!taskSnapshot || typeof taskSnapshot !== 'object') throw new Error('Invalid account status progress response');
    state.taskSnapshot = taskSnapshot;
    if (String(accountStatusModalAccountId) === String(state.accountId)) {
      const account = accCache.find(item => String(item.id) === String(state.accountId));
      if (account) showAccountStatusModal(account, state);
    }
    if (['completed', 'failed', 'cancelled'].includes(taskSnapshot.status)) {
      completeAccountStatus(state, taskSnapshot);
      return;
    }
    state.pollTimer = setTimeout(() => pollAccountStatus(state), 650);
  } catch (error) {
    completeAccountStatus(state, { status: 'failed', progress: 100, message: 'Status check failed', error: error.message, result: { success: false, error: error.message } }, error.message);
  }
}

async function startAccountStatusCheck(account, existingState = null) {
  const state = existingState || { accountId: String(account.id) };
  state.taskId = null;
  state.finished = false;
  state.failed = false;
  state.snapshot = {};
  state.taskSnapshot = { status: 'running', progress: 0, message: 'Starting status check...' };
  state.error = '';
  accountStatusChecks.set(String(account.id), state);
  showAccountStatusModal(account, state);
  try {
    const response = await fetch('/accounts/status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: account.id })
    });
    if (!response.ok) throw new Error(await readAccountStatusError(response, 'Unable to start account status check'));
    const accepted = await readAccountStatusJson(response, 'Unable to start account status check');
    if (!accepted?.success || !accepted.taskId) throw new Error(accepted?.error || 'Unable to start account status check');
    state.taskId = accepted.taskId;
    state.taskSnapshot = { status: 'running', progress: 0, message: 'Status check queued...' };
    showAccountStatusModal(account, state);
    pollAccountStatus(state);
  } catch (error) {
    completeAccountStatus(state, { status: 'failed', progress: 100, message: 'Status check failed', error: error.message, result: { success: false, error: error.message } }, error.message);
  }
}

function openAccountStatus(id) {
  const account = accCache.find(item => String(item.id) === String(id));
  if (!account) return;
  const existing = accountStatusChecks.get(String(id));
  if (existing && !existing.finished) {
    showAccountStatusModal(account, existing);
    return;
  }
  if (existing?.finished && existing.failed) {
    showAccountStatusModal(account, existing);
    return;
  }
  startAccountStatusCheck(account);
}

function closeAccountStatusModal() {
  const modal = document.getElementById('accountStatusModal');
  if (modal) modal.hidden = true;
  document.body.style.overflow = '';
  accountStatusModalAccountId = null;
  if (accountStatusKeyHandler) {
    document.removeEventListener('keydown', accountStatusKeyHandler, true);
    accountStatusKeyHandler = null;
  }
  // Intentionally do not cancel or clear the task: closing only hides the UI.
}

function retryAccountStatus() {
  const state = accountStatusChecks.get(String(accountStatusModalAccountId));
  const account = accCache.find(item => String(item.id) === String(accountStatusModalAccountId));
  if (!state?.finished || !state.failed || !account) return;
  startAccountStatusCheck(account, state);
}

async function saveCheckedAccountName(id, fbName, removeGroupIds = []){
  const res = await fetch('/accounts/set-name', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, fbName, removeGroupIds })
  });
  if (!res.ok) throw new Error('HTTP ' + res.status + ' while saving Facebook user name');
  const result = await res.json();
  if (!result.success) throw new Error(result.error || 'Failed to save Facebook user name');
  return result;
}

function accountCheckElement(id) {
  return document.getElementById(id);
}

function addAccountCheckDetail(message, type) {
  const list = accountCheckElement('accountCheckDetails');
  if (!list || !message) return;
  const row = document.createElement('div');
  row.className = 'account-check-detail' + (type === 'success' ? ' is-success' : type === 'error' ? ' is-error' : '');
  row.appendChild(document.createRange().createContextualFragment(icon(type === 'success' ? 'checkCircle' : type === 'error' ? 'xCircle' : 'info', 14)));
  const text = document.createElement('span');
  text.textContent = String(message);
  row.appendChild(text);
  list.appendChild(row);
  list.scrollTop = list.scrollHeight;
}

function shouldShowAccountCheckDetail(item) {
  const message = String(item?.message || '').trim();
  if (!message || item?.type === 'error') return Boolean(message);
  if (/^starting account check/i.test(message)) return false;
  if (/checking the facebook profile name|opening the account groups page|reading facebook groups|saving \d+ discovered/i.test(message)) return false;
  if (/^(added group:|linked existing group:|existing link kept:)/i.test(message)) return false;
  if (/groups sync completed; new groups are in unassigned groups/i.test(message)) return false;
  if (/found \d+ visible group|facebook name checked|groups found for this account/i.test(message)) return false;
  if (/^added \d+ new group|^created \d+ new account link|existing account link\(s\) were already present/i.test(message)) return false;
  const matchedCount = message.match(/^recorded groups matched:\s*(\d+)/i);
  if (matchedCount && Number(matchedCount[1]) === 0) return false;
  return /saved facebook name found|saved name did not match|matches the saved name|switched successfully|facebook name found|verified group names|could not verify group names|facebook groups scanned|recorded groups matched|added \d+ new group|created \d+ new account link|existing account link|no new groups were added/i.test(message);
}

function renderAccountCheckDetails(details) {
  const list = accountCheckElement('accountCheckDetails');
  if (!list) return;
  list.innerHTML = '';
  const shown = new Set();
  (Array.isArray(details) ? details : []).forEach(item => {
    if (!shouldShowAccountCheckDetail(item)) return;
    const key = String(item.message || '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (shown.has(key)) return;
    shown.add(key);
    addAccountCheckDetail(item.message, item.type);
  });
}

function accountCheckChangeText(value, fallback = 'Not set') {
  const text = String(value ?? '').trim();
  return text || fallback;
}

function appendAccountCheckChange(list, change) {
  const row = document.createElement('div');
  row.className = 'account-check-change';
  row.appendChild(document.createRange().createContextualFragment(icon(change.icon || 'info', 14)));

  const content = document.createElement('div');
  content.className = 'account-check-change-content';
  const title = document.createElement('b');
  title.className = 'account-check-change-title';
  title.textContent = change.title;
  content.appendChild(title);
  if (change.description) {
    const description = document.createElement('span');
    description.className = 'account-check-change-description';
    description.textContent = change.description;
    content.appendChild(description);
  }
  if (change.from || change.to) {
    const values = document.createElement('div');
    values.className = 'account-check-change-values';
    if (change.from) {
      const from = document.createElement('span');
      from.className = 'account-check-change-value';
      const fromLabel = document.createElement('b');
      fromLabel.textContent = 'Current';
      from.appendChild(fromLabel);
      from.appendChild(document.createTextNode(change.from));
      values.appendChild(from);
    }
    if (change.from && change.to) {
      const arrow = document.createElement('span');
      arrow.className = 'account-check-change-arrow';
      arrow.textContent = '→';
      values.appendChild(arrow);
    }
    if (change.to) {
      const to = document.createElement('span');
      to.className = 'account-check-change-value';
      const toLabel = document.createElement('b');
      toLabel.textContent = 'Detected';
      to.appendChild(toLabel);
      to.appendChild(document.createTextNode(change.to));
      values.appendChild(to);
    }
    content.appendChild(values);
  }
  if (Array.isArray(change.items) && change.items.length) {
    const items = document.createElement('ul');
    items.className = 'account-check-change-items';
    change.items.forEach(item => {
      const listItem = document.createElement('li');
      listItem.textContent = item;
      items.appendChild(listItem);
    });
    content.appendChild(items);
  }
  row.appendChild(content);
  list.appendChild(row);
}

function renderAccountCheckChanges(result = {}) {
  const panel = accountCheckElement('accountCheckChanges');
  const list = accountCheckElement('accountCheckChangeList');
  const count = accountCheckElement('accountCheckChangeCount');
  if (!panel || !list) return 0;
  list.replaceChildren();

  const changes = [];
  const existingName = accountCheckChangeText(result.existingName);
  const detectedName = accountCheckChangeText(result.detectedName, '');
  if (detectedName && existingName !== detectedName && !result.nameUpdate?.saved) {
    changes.push({
      icon: 'pencil',
      title: 'Update the saved Facebook name',
      description: 'The name detected on Facebook is different from the saved account name.',
      from: existingName,
      to: detectedName
    });
  }

  const stale = Array.isArray(result.groupSync?.stale) ? result.groupSync.stale : [];
  if (stale.length) {
    changes.push({
      icon: 'trash',
      title: 'Remove ' + stale.length + ' stale account link' + (stale.length === 1 ? '' : 's'),
      description: 'These group links were not found on Facebook during this check and will be removed for this account only.',
      items: stale.map(group => accountCheckChangeText(group.name, 'Unnamed group') + ' — ' + accountCheckChangeText(group.location, 'Location not recorded'))
    });
  }

  changes.forEach(change => appendAccountCheckChange(list, change));
  panel.hidden = changes.length === 0;
  if (count) count.textContent = changes.length + (changes.length === 1 ? ' change' : ' changes');
  return changes.length;
}

function accountCheckTaskKey(accountId, mode) {
  return String(accountId) + ':' + (mode === 'groups' ? 'groups' : 'account');
}

function accountCheckTaskTitle(mode) {
  return mode === 'groups' ? 'Checking Groups' : 'Checking account';
}

function findAccountCheckTask(accountId, mode) {
  const key = accountCheckTaskKey(accountId, mode);
  return accountCheckStates.get(key) || null;
}

function updateAccountCheckTaskWidgetState() {
  const active = accountCheckStates.size > 0;
  ['accountCheckModal', 'accountCheckMinimised'].forEach(id => {
    const element = accountCheckElement(id);
    if (!element) return;
    if (active) element.dataset.taskActive = 'true';
    else delete element.dataset.taskActive;
  });
}

function renderAccountCheckMinimisedTasks() {
  const dock = accountCheckElement('accountCheckMinimised');
  const list = accountCheckElement('accountCheckMinimisedList');
  if (!dock || !list) return;
  list.replaceChildren();
  const tasks = [...accountCheckStates.values()].filter(state => state !== accountCheckState || state.minimised);
  tasks.forEach(state => {
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'account-check-minimised-trigger';
    trigger.setAttribute('aria-label', state.title + ', ' + state.progress + '% complete');
    trigger.addEventListener('click', () => openAccountCheckTask(state.key));

    const title = document.createElement('span');
    title.className = 'account-check-minimised-title';
    title.textContent = state.waitingReason === 'manual-facebook-verification' ? state.title + ' · waiting for you' : state.title;
    const track = document.createElement('span');
    track.className = 'account-check-minimised-track';
    track.setAttribute('aria-hidden', 'true');
    const bar = document.createElement('span');
    bar.style.width = state.progress + '%';
    bar.classList.toggle('is-active', !state.waitingReason && !['completed', 'failed', 'cancelled'].includes(state.status) && state.progress < 100);
    bar.classList.toggle('is-complete', state.status === 'completed' || state.progress >= 100);
    bar.classList.toggle('is-error', ['failed', 'cancelled'].includes(state.status));
    track.appendChild(bar);
    trigger.append(title, track);
    list.appendChild(trigger);
  });
  dock.hidden = tasks.length === 0;
  updateAccountCheckTaskWidgetState();
}

function updateAccountCheckModalFromState(state) {
  const modal = accountCheckElement('accountCheckModal');
  if (!modal || !state) return;
  const accountLabel = accountCheckElement('accountCheckAccount');
  if (accountLabel) accountLabel.textContent = 'Account: ' + (state.account.name || state.account.email || state.account.id) +
    (state.account.email ? ' · ' + state.account.email : '') +
    (state.mode === 'groups' ? ' · Groups only' : ' · Account only');
  const eyebrow = accountCheckElement('accountCheckEyebrow');
  if (eyebrow) eyebrow.textContent = state.mode === 'groups' ? 'Facebook Groups check' : 'Account verification';
  const title = accountCheckElement('accountCheckTitle');
  if (title) title.innerHTML = icon(state.mode === 'groups' ? 'users' : 'refresh') + ' ' + state.title;
  const stateBadge = accountCheckElement('accountCheckState');
  if (stateBadge) {
    const waitingManual = !state.finished && state.waitingReason === 'manual-facebook-verification';
    stateBadge.textContent = state.finished ? (state.success ? 'Ready to confirm' : 'Check failed') : waitingManual ? 'Waiting for you' : 'In progress';
    stateBadge.className = 'account-check-state' + (state.finished && state.success ? ' is-done' : state.finished ? ' is-error' : waitingManual ? ' is-waiting' : '');
  }
  const confirm = accountCheckElement('accountCheckConfirm');
  if (confirm) {
    const waitingManual = !state.finished && state.waitingReason === 'manual-facebook-verification';
    confirm.disabled = !state.finished && !waitingManual;
    confirm.textContent = waitingManual ? 'Done' : state.finished ? (state.success && state.pendingChangeCount ? 'Apply changes' : state.success ? 'Done' : 'Close') : 'Confirm';
    confirm.style.display = '';
  }
  const exit = accountCheckElement('accountCheckExit');
  if (exit) {
    exit.disabled = false;
    exit.textContent = state.finished && state.success && state.result?.groupSync?.stale?.length ? 'Keep links' : 'Exit check';
    exit.style.display = state.finished && state.success && !state.result?.groupSync?.stale?.length ? 'none' : '';
    exit.onclick = state.finished && state.success && state.result?.groupSync?.stale?.length ? keepAccountLinks : exitAccountCheck;
  }
  const error = accountCheckElement('accountCheckError');
  if (error) {
    error.hidden = !(state.finished && !state.success);
    error.textContent = state.finished && !state.success ? state.error : '';
  }
  const bar = accountCheckElement('accountCheckProgressBar');
  if (bar) {
    bar.style.width = state.progress + '%';
    bar.classList.toggle('is-active', !['completed', 'failed', 'cancelled'].includes(state.status) && state.progress < 100);
    bar.classList.toggle('is-complete', state.status === 'completed' || state.progress >= 100);
  }
  const percent = accountCheckElement('accountCheckPercent');
  if (percent) percent.textContent = state.progress + '%';
  const progressText = accountCheckElement('accountCheckProgressText');
  if (progressText) progressText.textContent = state.message || 'Working...';
  const current = accountCheckElement('accountCheckCurrent');
  if (current) current.textContent = state.message || 'Working...';
  renderAccountCheckDetails(state.finished ? [] : state.details);
  if (state.finished) renderAccountCheckCompletion(state);
}

function setAccountCheckProgress(snapshot, state = accountCheckState) {
  if (!state) return;
  state.progress = Math.max(0, Math.min(100, Number(snapshot?.progress) || 0));
  state.status = snapshot?.status || state.status || 'running';
  state.waitingReason = snapshot?.waitingReason || null;
  state.message = snapshot?.message || 'Working...';
  state.details = Array.isArray(snapshot?.details) ? snapshot.details : [];
  if (state === accountCheckState) updateAccountCheckModalFromState(state);
  renderAccountCheckMinimisedTasks();
}

function closeAccountCheckChoice() {
  const modal = accountCheckElement('accountCheckChoiceModal');
  if (modal) modal.hidden = true;
  document.body.style.overflow = '';
  accountCheckChoiceState = null;
}

function showAccountCheckChoice(account) {
  const modal = accountCheckElement('accountCheckChoiceModal');
  if (!modal) return false;
  accountCheckChoiceState = { accountId: String(account.id), account };
  const label = accountCheckElement('accountCheckChoiceAccount');
  if (label) label.textContent = 'Account: ' + (account.name || account.email || account.id) + (account.email ? ' · ' + account.email : '');
  modal.hidden = false;
  document.body.style.overflow = 'hidden';
  return true;
}

function startAccountCheckMode(mode) {
  if (!accountCheckChoiceState) return;
  const account = accountCheckChoiceState.account;
  const accountId = accountCheckChoiceState.accountId;
  closeAccountCheckChoice();
  checkAccountName(accountId, null, mode, account);
}

function showAccountCheckModal(account, mode = 'account') {
  const modal = accountCheckElement('accountCheckModal');
  if (!modal) return;
  if (accountCheckState) accountCheckState.minimised = true;
  const state = {
    accountId: String(account.id),
    mode,
    key: accountCheckTaskKey(account.id, mode),
    title: accountCheckTaskTitle(mode),
    account,
    taskId: null,
    finished: false,
    result: null,
    success: false,
    pendingChangeCount: 0,
    minimised: false,
    progress: 0,
    status: 'queued',
    waitingReason: null,
    message: 'Preparing account check...',
    details: [],
    error: ''
  };
  accountCheckStates.set(state.key, state);
  accountCheckState = state;
  state.minimised = false;
  updateAccountCheckTaskWidgetState();
  updateAccountCheckModalFromState(state);
  renderAccountCheckDetails([]);
  renderAccountCheckChanges({});
  modal.hidden = false;
  document.body.style.overflow = '';
  if (!accountCheckKeyHandler) {
    accountCheckKeyHandler = event => {
      if (!accountCheckState || accountCheckState.minimised || event.key === 'Tab') return;
      const activeModal = accountCheckElement('accountCheckModal');
      if (!activeModal?.contains(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    document.addEventListener('keydown', accountCheckKeyHandler, true);
  }
  renderAccountCheckMinimisedTasks();
  return state;
}

function toggleAccountCheckMinimized() {
  if (!accountCheckState) return;
  accountCheckState.minimised = !accountCheckState.minimised;
  const modal = accountCheckElement('accountCheckModal');
  if (modal) modal.hidden = accountCheckState.minimised;
  renderAccountCheckMinimisedTasks();
  document.body.style.overflow = '';
}

function restoreAccountCheckModal() {
  if (!accountCheckState) return;
  openAccountCheckTask(accountCheckState.key);
}

function openAccountCheckTask(key) {
  const state = accountCheckStates.get(String(key));
  if (!state) return;
  if (accountCheckState && accountCheckState !== state) accountCheckState.minimised = true;
  accountCheckState = state;
  state.minimised = false;
  const modal = accountCheckElement('accountCheckModal');
  if (modal) modal.hidden = false;
  updateAccountCheckModalFromState(state);
  renderAccountCheckMinimisedTasks();
  document.body.style.overflow = '';
}

function closeAccountCheckModal() {
  const state = accountCheckState;
  const modal = accountCheckElement('accountCheckModal');
  if (!state) return;
  const timer = accountCheckPollTimers.get(state.key);
  if (timer) clearTimeout(timer);
  accountCheckPollTimers.delete(state.key);
  accountCheckStates.delete(state.key);
  if (accountCheckKeyHandler && accountCheckStates.size === 0) {
    document.removeEventListener('keydown', accountCheckKeyHandler, true);
    accountCheckKeyHandler = null;
  }
  accountCheckState = null;
  if (modal) modal.hidden = true;
  renderAccountCheckMinimisedTasks();
  document.body.style.overflow = '';
}

function renderAccountCheckCompletion(taskState) {
  if (!taskState || taskState !== accountCheckState) return;
  const result = taskState.result || {};
  const checkMode = result.checkMode || taskState.mode || 'account';
  const sync = result.groupSync || {};
  const badge = accountCheckElement('accountCheckState');
  const confirm = accountCheckElement('accountCheckConfirm');
  const exit = accountCheckElement('accountCheckExit');
  const error = accountCheckElement('accountCheckError');
  if (taskState.success) {
    if (badge) { badge.textContent = 'Ready to confirm'; badge.className = 'account-check-state is-done'; }
    renderAccountCheckDetails([]);
    const scanned = Number(sync.scanned ?? sync.found ?? 0);
    const matched = Number(sync.matched ?? 0);
    const newLinks = Number(sync.newLinks ?? Math.max(0, (sync.linked?.length || 0) - (sync.added?.length || 0)));
    const nameUpdate = result.nameUpdate || {};
    const accountName = nameUpdate.accountName || {};
    if (nameUpdate.saved && accountName.updated) {
      addAccountCheckDetail('Account name updated: ' + (accountName.previous || 'Not set') + ' → ' + accountName.current, 'success');
    }
    if (nameUpdate.saved) {
      addAccountCheckDetail(nameUpdate.updated
        ? 'Facebook name updated: ' + (nameUpdate.previous || 'Not set') + ' → ' + nameUpdate.current
        : 'Facebook name confirmed: ' + (nameUpdate.current || result.detectedName), 'success');
    }
    if (checkMode === 'groups') addAccountCheckDetail('Facebook groups scanned: ' + scanned, 'success');
    const nameVerification = sync.nameVerification || {};
    if (Number.isFinite(Number(nameVerification.total))) {
      const verified = Number(nameVerification.verified || 0);
      const total = Number(nameVerification.total || 0);
      addAccountCheckDetail('Opened ' + total + ' Facebook group page(s); verified ' + verified + ' group name(s).', verified === total ? 'success' : undefined);
      if (Array.isArray(nameVerification.unverified) && nameVerification.unverified.length) {
        addAccountCheckDetail('Name fallback used for: ' + nameVerification.unverified.map(group => group.name || group.gid).join(', '));
      }
    }
    if (checkMode === 'groups' && scanned > 0) addAccountCheckDetail('Recorded groups matched: ' + matched, 'success');
    if (sync.added?.length) addAccountCheckDetail('New groups added (' + sync.added.length + '): ' + sync.added.map(group => group.name).join(', '), 'success');
    if (sync.nameUpdates?.length) addAccountCheckDetail('Group names corrected (' + sync.nameUpdates.length + '): ' + sync.nameUpdates.map(update => update.to).join(', '), 'success');
    if (checkMode === 'groups' && newLinks > 0) addAccountCheckDetail('New account links: ' + newLinks, 'success');
    if (checkMode === 'groups' && sync.alreadyLinked?.length) addAccountCheckDetail('Existing account links kept: ' + sync.alreadyLinked.length);
    const stale = Array.isArray(sync.stale) ? sync.stale : [];
    taskState.pendingChangeCount = renderAccountCheckChanges(result);
    if (confirm) { confirm.disabled = false; confirm.textContent = taskState.pendingChangeCount ? 'Apply changes' : 'Done'; }
    if (exit) {
      exit.style.display = stale.length ? '' : 'none';
      exit.textContent = 'Keep links';
      exit.onclick = keepAccountLinks;
    }
  } else {
    taskState.pendingChangeCount = 0;
    renderAccountCheckChanges({});
    if (badge) { badge.textContent = 'Check failed'; badge.className = 'account-check-state is-error'; }
    renderAccountCheckDetails([]);
    if (error) { error.hidden = false; error.textContent = taskState.error; }
    if (confirm) { confirm.disabled = false; confirm.textContent = 'Close'; }
    if (exit) exit.style.display = 'none';
  }
}

function finishAccountCheck(snapshot, state = accountCheckState) {
  if (!state) return;
  state.finished = true;
  state.result = snapshot?.result || null;
  state.success = snapshot?.status === 'completed' && snapshot?.result?.success !== false;
  state.error = compactAccountCheckError(snapshot?.error || snapshot?.result?.error || 'Account check failed');
  setAccountCheckProgress(snapshot, state);
  renderAccountCheckMinimisedTasks();
  loadAccounts();
}

async function pollAccountCheck(state = accountCheckState) {
  if (!state?.taskId || !accountCheckStates.has(state.key)) return;
  try {
    const response = await fetch('/tasks/' + encodeURIComponent(state.taskId), { cache: 'no-store' });
    if (!response.ok) throw new Error('Unable to read account check progress');
    const snapshot = await response.json();
    setAccountCheckProgress(snapshot, state);
    if (['completed', 'failed', 'cancelled'].includes(snapshot.status)) {
      finishAccountCheck(snapshot, state);
      return;
    }
    const timer = setTimeout(() => pollAccountCheck(state), 650);
    accountCheckPollTimers.set(state.key, timer);
  } catch (error) {
    finishAccountCheck({ status: 'failed', progress: 100, message: 'Unable to read check progress', error: error.message, details: [] }, state);
  }
}

async function exitAccountCheck() {
  if (!accountCheckState) return;
  const taskId = accountCheckState.taskId;
  const current = accountCheckElement('accountCheckCurrent');
  const exit = accountCheckElement('accountCheckExit');
  if (current) current.textContent = 'Stopping the account check...';
  if (exit) exit.disabled = true;
  if (taskId) await fetch('/tasks/' + encodeURIComponent(taskId) + '/cancel', { method: 'POST' }).catch(() => {});
  closeAccountCheckModal();
  showToast('Account check stopped', 'ok');
}

async function keepAccountLinks() {
  if (!accountCheckState?.finished) return;
  const state = accountCheckState;
  const result = state.result || {};
  const exit = accountCheckElement('accountCheckExit');
  const errorBox = accountCheckElement('accountCheckError');
  if (exit) { exit.disabled = true; exit.textContent = 'Keeping links...'; }
  try {
    if (result.success !== false && result.detectedName && !result.nameUpdate?.saved) {
      await saveCheckedAccountName(state.accountId, result.detectedName, []);
    }
    closeAccountCheckModal();
    showToast('Account confirmed; existing account links kept', 'ok');
    loadAccounts();
  } catch (error) {
    if (errorBox) { errorBox.hidden = false; errorBox.textContent = error.message; }
    if (exit) { exit.disabled = false; exit.textContent = 'Keep links'; }
  }
}

async function confirmAccountCheck() {
  if (accountCheckState?.waitingReason === 'manual-facebook-verification') {
    const state = accountCheckState;
    const button = accountCheckElement('accountCheckConfirm');
    if (button) { button.disabled = true; button.textContent = 'Resuming...'; }
    try {
      const response = await fetch('/tasks/' + encodeURIComponent(state.taskId) + '/resume', { method: 'POST' });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) throw new Error(result.error || 'Unable to resume the account check');
    } catch (error) {
      const box = accountCheckElement('accountCheckError');
      if (box) { box.hidden = false; box.textContent = error.message; }
      updateAccountCheckModalFromState(state);
    }
    return;
  }
  if (!accountCheckState?.finished) return;
  const state = accountCheckState;
  const result = state.result || {};
  const stale = Array.isArray(result.groupSync?.stale) ? result.groupSync.stale : [];
  let removedLinks = 0;
  if (result.success !== false && result.detectedName && !result.nameUpdate?.saved) {
    const confirm = accountCheckElement('accountCheckConfirm');
    if (confirm) { confirm.disabled = true; confirm.textContent = stale.length ? 'Removing links...' : 'Saving...'; }
    try {
      const saved = await saveCheckedAccountName(
        state.accountId,
        result.detectedName,
        stale.map(group => group.id)
      );
      removedLinks = Number(saved.removedLinks || 0);
    } catch (error) {
      const box = accountCheckElement('accountCheckError');
      if (box) { box.hidden = false; box.textContent = error.message; }
      if (confirm) { confirm.disabled = false; confirm.textContent = state.pendingChangeCount ? 'Apply changes' : 'Confirm'; }
      return;
    }
  }
  closeAccountCheckModal();
  const toastMessage = state.success
    ? (removedLinks ? 'Account confirmed; ' + removedLinks + ' account link(s) removed' : 'Account check confirmed')
    : 'Account check finished with an error';
  showToast(toastMessage, state.success ? 'ok' : 'err');
  loadAccounts();
}

async function checkAccountName(id, btn, mode = 'account', selectedAccount = null){
  const account = accCache.find(item => String(item.id) === String(id));
  const resolvedAccount = account || selectedAccount;
  if (!resolvedAccount || accountCheckChoiceState) return;
  if (mode === 'select') return showAccountCheckChoice(resolvedAccount);
  const checkMode = mode === 'groups' ? 'groups' : 'account';
  if (findAccountCheckTask(resolvedAccount.id, checkMode)) {
    showToast('This account check is already open or running. Close it before starting the same check again.', 'info');
    return;
  }
  if (btn) { btn.disabled = true; btn.innerHTML = icon('refresh', 14) + ' Checking...'; }
  const state = showAccountCheckModal(resolvedAccount, checkMode);
  try {
    const res = await fetch('/accounts/check-name', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, mode: checkMode })
    });
    if (!res.ok) throw new Error('HTTP ' + res.status + ' while checking account name');
    const accepted = await res.json();
    if (!accepted.success || !accepted.taskId) throw new Error(accepted.error || 'Failed to start account check');
    if (!accountCheckStates.has(state.key)) {
      await fetch('/tasks/' + encodeURIComponent(accepted.taskId) + '/cancel', { method: 'POST' }).catch(() => {});
      return;
    }
    state.taskId = accepted.taskId;
    state.status = accepted.status || 'queued';
    state.message = 'Check queued. Waiting for the browser task...';
    if (accountCheckState === state) updateAccountCheckModalFromState(state);
    renderAccountCheckMinimisedTasks();
    pollAccountCheck(state);
  } catch (e) {
    console.error('❌ Failed to check Facebook user name:', e);
    finishAccountCheck({ status: 'failed', progress: 100, message: 'Unable to start account check', error: e.message, result: { success: false, error: e.message }, details: [] }, state);
  }
  if (btn) { btn.disabled = false; btn.innerHTML = icon('search', 14) + ' Check'; }
}

/* 🔍 检测 = 同步 */
async function detectNow(btn){
  if (btn) { btn.disabled = true; btn.innerHTML = icon('search', 14) + ' Detecting...'; }
  try {
    const r = await (await fetch('/detect-account')).json();
    if (r.success) showToast('Detected: ' + r.detected + ' — marked as on this browser', 'ok');
    else showToast((r.error || 'Detect failed') + (r.detected ? ' (detected: ' + r.detected + ')' : ''), 'err');
  } catch (e) { showToast(e.message, 'err'); }
  if (btn) { btn.disabled = false; btn.innerHTML = icon('search', 14) + ' Detect'; }
  loadAccounts();
}

async function switchTo(id, btn){
  const target = accCache.find(account => String(account.id) === String(id));
  if (btn) { btn.disabled = true; btn.innerHTML = icon('refresh', 14) + ' Switching...'; }
  if (typeof requestAccountSwitch !== 'function') {
    if (btn) { btn.disabled = false; btn.innerHTML = icon('refresh', 14) + ' Switch'; }
    showToast('Account switch is not ready. Refresh the page and try again.', 'err');
    return;
  }
  const r = await requestAccountSwitch(id, target, { endpoint: '/accounts/switch-account-page' });
  if (r.cancelled) {
    if (btn) { btn.disabled = false; btn.innerHTML = icon('refresh', 14) + ' Switch'; }
    return;
  }
  const label = r.result?.detectedName || target?.name || target?.email || id;
  if (r.success) {
    const update = r.result?.nameUpdate;
    showToast(update?.updated
      ? 'Switched to ' + label + '; Facebook name updated to ' + update.current
      : (r.result?.switched === false ? 'Already active: ' + label : 'Switched to ' + label), 'ok');
  }
  else showToast(r.error || 'Switch failed', 'err');
  loadAccounts();
  loadAccountsSwitchCooldown();
}

/* ➕ / ✏️ 弹窗 */
const validEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
const validPhone = v => /^\+?[0-9 \-]{8,15}$/.test(v);
function showAmErr(id, show){ document.getElementById(id).style.display = show ? 'block' : 'none'; }

function openAccModal(id){
  const edit = id && accCache.find(a => String(a.id) === String(id));
  document.getElementById('accModalTitle').innerHTML = edit ? icon('pencil', 18) + ' Edit Account' : icon('plus', 18) + ' Add Account';
  document.getElementById('accEditId').value = edit ? edit.id : '';
  document.getElementById('accName').value  = edit ? (edit.name || '') : '';
  document.getElementById('accEmail').value = edit ? (edit.email || '') : '';
  document.getElementById('accPassword').value = '';
  showAmErr('amEmailErr', false);
  document.getElementById('accModal').style.display = 'flex';
  setTimeout(() => document.getElementById('accName').focus(), 50);
}
function closeAccModal(){ document.getElementById('accModal').style.display = 'none'; }

async function saveAccount(){
  const id = document.getElementById('accEditId').value;
  const email = document.getElementById('accEmail').value.trim();
  let ok = true;
  if (!(validEmail(email) || validPhone(email))) { showAmErr('amEmailErr', true); ok = false; } else showAmErr('amEmailErr', false);
  if (!ok) return;
  const password = document.getElementById('accPassword').value;
  const payload = { name: document.getElementById('accName').value.trim(), email };
  if (password) payload.password = password;
  if (id) payload.id = id;
  const r = await (await fetch(id ? '/accounts/update' : '/accounts', {
    method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(payload)
  })).json();
  if (!r.success) return showToast(r.error || 'Save failed', 'err');
  showToast(id ? 'Account updated' : 'Account added', 'ok');
  closeAccModal();
  loadAccounts();
}

async function openConfiguredAccountWindow(id, btn) {
  if (btn) { btn.disabled = true; btn.textContent = 'Opening…'; }
  try {
    const response = await fetch('/account-windows/open', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accountId: id })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) throw new Error(result.error || 'Unable to open Account Window');
    showToast('Account Browser Window opened.', 'ok');
    loadAccounts();
  } catch (error) {
    showToast(error.message, 'err');
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = icon('monitor', 14) + ' Open Window'; }
  }
}

async function closeAccountWindow(id, btn) {
  if (btn) { btn.disabled = true; btn.textContent = 'Closing…'; }
  try {
    const response = await fetch('/account-windows/close', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accountId: id })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) throw new Error(result.error || 'Unable to close Account Window');
    showToast('Account Browser Window closed.', 'ok');
    loadAccounts();
  } catch (error) {
    showToast(error.message, 'err');
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = icon('monitor', 14) + ' Close Window'; }
  }
}

/* 🗑️ 删除 */
let pendingDelId = null;
function delAccount(id){
  const acc = accCache.find(a => String(a.id) === String(id));
  pendingDelId = id;
  document.getElementById('delModalMsg').innerHTML =
    `You are about to delete this account:<br>
     <span style="display:inline-block;margin-top:10px;padding:8px 16px;border-radius:8px;
                  background:rgba(217,83,79,.15);border:1px solid rgba(217,83,79,.5);font-size:15px">
       ${icon('user', 16)} <b>${acc ? acc.name : 'Unknown'}</b>${acc && acc.email ? ' · ' + acc.email : ''}
     </span><br>
     <small style="opacity:.6">Only removes the saved record — nothing else is touched.</small>`;
  document.getElementById('delModal').style.display = 'flex';
}
function closeDelModal(){ document.getElementById('delModal').style.display = 'none'; pendingDelId = null; }
async function confirmDel(){
  if (pendingDelId == null) return;
  await fetch('/accounts/delete', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ id: pendingDelId }) });
  closeDelModal();
  showToast('Account deleted', 'ok');
  loadAccounts();
}

(function(){
  const pt = document.getElementById('pageTitle'); if (pt) pt.innerHTML = icon('user', 18) + ' Accounts';
  document.getElementById('navAccountsBtn')?.classList.add('active');
  initAccountSearch();
  loadAccounts();
  loadAccountsSwitchCooldown();
  if (typeof subscribeAppState === 'function') {
    subscribeAppState(event => {
      if (!event || event.type === 'accounts') loadAccounts();
      if (event?.type === 'account-windows' || event?.type === 'groups' || event?.type === 'tasks') loadAccountReadiness();
      if (event?.type === 'settings') loadAccountsSwitchCooldown();
    });
  } else {
    setTimeout(loadAccounts, 30000);
  }
  setInterval(() => renderAccountsSwitchCooldown(), 1000);
})();
