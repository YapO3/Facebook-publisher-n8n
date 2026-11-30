let accountPageLauncherAccounts = [];
let accountPageLauncherWindows = [];

function accountPageLauncherEscape(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
}

function accountPageLauncherToast(message, type = 'ok') {
  if (typeof showToast === 'function') showToast(message, type);
  else console.log(message);
}

function setAccountPageLauncherError(message = '') {
  const error = document.getElementById('accountPageLauncherError');
  if (!error) return;
  error.hidden = !message;
  error.textContent = message;
}

function renderAccountPageLauncherAccounts() {
  const select = document.getElementById('accountPageLauncherAccount');
  if (!select) return;
  const selected = select.value;
  select.innerHTML = '';
  if (!accountPageLauncherAccounts.length) {
    select.innerHTML = '<option value="">No saved accounts</option>';
    select.disabled = true;
    return;
  }
  select.disabled = false;
  accountPageLauncherAccounts.forEach(account => {
    const option = document.createElement('option');
    option.value = String(account.id);
    option.textContent = account.fbName || account.name || account.id;
    select.appendChild(option);
  });
  if ([...select.options].some(option => option.value === selected)) select.value = selected;
}

function renderAccountPageLauncherWindows() {
  const list = document.getElementById('accountPageLauncherList');
  if (!list) return;
  if (!accountPageLauncherAccounts.length) {
    list.innerHTML = '<div class="accounts-empty"><strong>No saved accounts.</strong><span>Add an account first.</span></div>';
    return;
  }
  list.innerHTML = accountPageLauncherAccounts.map(account => {
    const config = accountPageLauncherWindows.find(item => String(item.accountId) === String(account.id));
    const status = config?.status || 'not_configured';
    const statusClass = status === 'open' ? 'is-open' : (status === 'invalid_config' ? 'is-error' : '');
    return `<article class="account-page-launcher-row"><div><b>${accountPageLauncherEscape(account.fbName || account.name || account.id)}</b></div><div><span class="account-page-launcher-status ${statusClass}">${accountPageLauncherEscape(status.replaceAll('_', ' '))}</span><small>${accountPageLauncherEscape(config?.profileFolder || 'Profile not assigned')}</small></div><button type="button" class="mini-btn" data-launcher-account="${accountPageLauncherEscape(account.id)}">Use account</button></article>`;
  }).join('');
}

async function loadAccountPageLauncher() {
  const list = document.getElementById('accountPageLauncherList');
  if (list) list.textContent = 'Loading account windows…';
  setAccountPageLauncherError('');
  try {
    const [accountsResponse, windowsResponse] = await Promise.all([fetch('/accounts', { cache: 'no-store' }), fetch('/account-windows', { cache: 'no-store' })]);
    const accounts = await accountsResponse.json();
    const windows = await windowsResponse.json();
    if (!accountsResponse.ok || !Array.isArray(accounts) || !windowsResponse.ok || !windows.success) throw new Error(windows.error || 'Account window data could not be loaded');
    accountPageLauncherAccounts = accounts;
    accountPageLauncherWindows = Array.isArray(windows.windows) ? windows.windows : [];
    renderAccountPageLauncherAccounts();
    renderAccountPageLauncherWindows();
  } catch (error) {
    setAccountPageLauncherError(error.message || 'Account window data could not be loaded');
    if (list) list.textContent = 'Account windows unavailable.';
  }
}

async function openAccountPageLauncherPage(event) {
  event.preventDefault();
  const accountId = document.getElementById('accountPageLauncherAccount')?.value;
  const url = document.getElementById('accountPageLauncherUrl')?.value.trim();
  const button = document.getElementById('accountPageLauncherOpen');
  if (!accountId) return setAccountPageLauncherError('Select a saved account first.');
  if (!url) return setAccountPageLauncherError('Enter a page URL.');
  setAccountPageLauncherError('');
  if (button) { button.disabled = true; button.textContent = 'Opening…'; }
  try {
    const response = await fetch('/account-windows/navigate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accountId, url }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) throw new Error(result.error || 'Unable to open requested page');
    accountPageLauncherToast('Page opened in the selected Profile Window.');
    await loadAccountPageLauncher();
  } catch (error) {
    setAccountPageLauncherError(error.message || 'Unable to open requested page');
    accountPageLauncherToast(error.message || 'Unable to open requested page', 'err');
  } finally {
    if (button) { button.disabled = false; button.textContent = 'Open page'; }
  }
}

function initAccountPageLauncher() {
  const form = document.getElementById('accountPageLauncherForm');
  const list = document.getElementById('accountPageLauncherList');
  if (!form || !list) return;
  if (form.dataset.routeBound === '1') { loadAccountPageLauncher(); return; }
  form.dataset.routeBound = '1';
  form.addEventListener('submit', openAccountPageLauncherPage);
  document.getElementById('accountPageLauncherRefresh')?.addEventListener('click', loadAccountPageLauncher);
  list.addEventListener('click', event => {
    const button = event.target.closest('[data-launcher-account]');
    if (!button) return;
    const select = document.getElementById('accountPageLauncherAccount');
    if (select) { select.value = button.dataset.launcherAccount; select.focus(); }
  });
  loadAccountPageLauncher();
  if (typeof subscribeAppState === 'function') subscribeAppState(event => { if (!event || event.type === 'account-windows' || event.type === 'accounts') loadAccountPageLauncher(); });
}

window.mountAccountPageLauncher = initAccountPageLauncher;
initAccountPageLauncher();
