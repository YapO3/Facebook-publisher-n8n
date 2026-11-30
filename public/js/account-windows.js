let accountWindowAccounts = [];
let accountWindowConfigs = [];
let accountWindowEditingId = null;

function accountWindowEscape(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
}

function accountWindowToast(message, type = 'ok') {
  if (typeof showToast === 'function') showToast(message, type);
  else if (typeof toast === 'function') toast(message);
  else console.log(message);
}

function accountWindowProfileName(value) {
  const normalized = String(value ?? '').trim().replace(/\\/g, '/');
  return normalized.toLowerCase().startsWith('profiles/') ? normalized.slice('profiles/'.length) : normalized;
}

async function loadAccountWindows() {
  const list = document.getElementById('accountWindowsList');
  const error = document.getElementById('accountWindowsError');
  if (list) list.textContent = 'Loading account windows…';
  try {
    const [accountsResponse, windowsResponse] = await Promise.all([fetch('/accounts', { cache: 'no-store' }), fetch('/account-windows', { cache: 'no-store' })]);
    const accounts = await accountsResponse.json();
    const windows = await windowsResponse.json();
    if (!accountsResponse.ok || !Array.isArray(accounts) || !windowsResponse.ok || !windows.success) throw new Error(windows.error || 'Account window data could not be loaded');
    accountWindowAccounts = accounts;
    accountWindowConfigs = Array.isArray(windows.windows) ? windows.windows : [];
    if (error) error.hidden = true;
    renderAccountWindows();
  } catch (loadError) {
    if (error) { error.hidden = false; error.textContent = loadError.message; }
    if (list) list.textContent = 'Account windows unavailable.';
  }
}

function renderAccountWindows() {
  const list = document.getElementById('accountWindowsList');
  if (!list) return;
  if (!accountWindowAccounts.length) { list.innerHTML = '<div class="accounts-empty"><strong>No saved accounts.</strong><span>Add an account first.</span></div>'; return; }
  list.innerHTML = accountWindowAccounts.map(account => {
    const config = accountWindowConfigs.find(item => String(item.accountId) === String(account.id));
    const status = config?.status || 'not_configured';
    const statusClass = status === 'open' ? 'is-open' : (status === 'invalid_config' ? 'is-error' : '');
    return `<article class="account-window-card"><div><h3>${accountWindowEscape(account.fbName || account.name || account.id)}</h3><small>ID: ${accountWindowEscape(account.id)}</small></div><div><b>Profile</b><p>${accountWindowEscape(config?.profileFolder || 'Not assigned')}</p><small>${config?.profileConfigured ? 'Path configured' : accountWindowEscape(config?.profileError || 'Assign a Profile path')}</small></div><div><b class="account-window-status ${statusClass}">${accountWindowEscape(status.replaceAll('_', ' '))}</b><p>${config?.currentTaskId ? 'Task: ' + accountWindowEscape(config.currentTaskId) : 'No active task'}</p><small>${accountWindowEscape(config?.lastError || (config?.windowOpen ? 'Browser Window is open' : 'Window is closed'))}</small></div><div class="account-window-actions"><button type="button" class="mini-btn" data-window-action="configure" data-account-id="${accountWindowEscape(account.id)}">Configure</button>${config?.profileConfigured ? `<button type="button" class="mini-btn" data-window-action="open" data-account-id="${accountWindowEscape(account.id)}">Open</button><button type="button" class="mini-btn" data-window-action="focus" data-account-id="${account.id}">Focus</button><button type="button" class="mini-btn del" data-window-action="close" data-account-id="${accountWindowEscape(account.id)}" aria-label="Close window">×</button>` : ''}</div></article>`;
  }).join('');
}

function openAccountWindowConfig(accountId) {
  const account = accountWindowAccounts.find(item => String(item.id) === String(accountId));
  const config = accountWindowConfigs.find(item => String(item.accountId) === String(accountId));
  accountWindowEditingId = String(accountId);
  document.getElementById('accountWindowAccountLabel').textContent = account ? (account.fbName || account.name || account.id) : String(accountId);
  document.getElementById('accountWindowProfilePath').value = accountWindowProfileName(config?.profilePath || '');
  document.getElementById('accountWindowLabel').value = config?.windowLabel || '';
  document.getElementById('accountWindowModal').hidden = false;
  document.body.classList.add('modal-open');
  document.getElementById('accountWindowProfilePath').focus();
}

function closeAccountWindowConfig() { accountWindowEditingId = null; document.getElementById('accountWindowModal').hidden = true; document.body.classList.remove('modal-open'); }

async function accountWindowAction(accountId, action) {
  try {
    const response = await fetch('/account-windows/' + action, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accountId }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) throw new Error(result.error || 'Account window action failed');
    accountWindowToast(action === 'open' ? 'Account Browser Window opened.' : action === 'focus' ? 'Account Browser Window focused.' : 'Account Browser Window closed.');
    await loadAccountWindows();
  } catch (error) { accountWindowToast(error.message, 'err'); }
}

async function saveAccountWindowConfig() {
  if (!accountWindowEditingId) return;
  const profileName = accountWindowProfileName(document.getElementById('accountWindowProfilePath').value);
  const profilePath = profileName ? `profiles/${profileName}` : '';
  const windowLabel = document.getElementById('accountWindowLabel').value.trim();
  try {
    const response = await fetch('/account-windows/configure', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accountId: accountWindowEditingId, profilePath, windowLabel, enabled: true }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) throw new Error(result.error || 'Unable to save account window');
    closeAccountWindowConfig();
    accountWindowToast('Account Window assignment saved.');
    await loadAccountWindows();
  } catch (error) { accountWindowToast(error.message, 'err'); }
}

function initAccountWindowsPage() {
  const list = document.getElementById('accountWindowsList');
  if (!list) return;
  if (list.dataset.routeBound === '1') {
    loadAccountWindows();
    return;
  }
  list.dataset.routeBound = '1';
  document.getElementById('accountWindowsRefresh')?.addEventListener('click', loadAccountWindows);
  list.addEventListener('click', event => {
    const button = event.target.closest('[data-window-action]');
    if (!button) return;
    if (button.dataset.windowAction === 'configure') return openAccountWindowConfig(button.dataset.accountId);
    accountWindowAction(button.dataset.accountId, button.dataset.windowAction);
  });
  document.getElementById('accountWindowCancel')?.addEventListener('click', closeAccountWindowConfig);
  document.getElementById('accountWindowCancel2')?.addEventListener('click', closeAccountWindowConfig);
  document.getElementById('accountWindowSave')?.addEventListener('click', saveAccountWindowConfig);
  document.getElementById('accountWindowModal')?.addEventListener('click', event => { if (event.target.id === 'accountWindowModal') closeAccountWindowConfig(); });
  loadAccountWindows().then(() => {
    const requestedId = new URLSearchParams(window.location.search).get('accountId');
    if (requestedId && accountWindowAccounts.some(item => String(item.id) === String(requestedId))) openAccountWindowConfig(requestedId);
  });
  if (typeof subscribeAppState === 'function') subscribeAppState(event => { if (!event || event.type === 'account-windows' || event.type === 'accounts') loadAccountWindows(); });
}

window.mountAccountWindowsPage = initAccountWindowsPage;
initAccountWindowsPage();
