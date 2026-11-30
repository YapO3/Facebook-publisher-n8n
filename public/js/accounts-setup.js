// [RULE: ui.accounts-setup]
// Account Setup is a focused UI layer over the existing account, group and Account Window APIs.
let accountSetupAccounts = [];
let accountSetupGroups = [];
let accountSetupWindows = [];
let accountSetupPage = 1;
let accountSetupPageSize = 10;
let accountSetupEditingId = null;
let accountSetupActiveGroupAccountId = null;
let accountSetupTaskState = null;
let accountSetupTaskTimer = null;
let accountSetupBatchState = null;
const accountSetupReimportTasks = new Map();
const accountSetupReimportTimers = new Map();
let accountSetupMounted = false;
let accountSetupStateUnsubscribe = null;

function accountSetupEscape(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
}

function accountSetupElement(id) { return document.getElementById(id); }

function accountSetupSafeUrl(value) {
  try {
    const parsed = new URL(String(value || ''), window.location.origin);
    return ['http:', 'https:'].includes(parsed.protocol) ? parsed.toString() : '';
  } catch (_) { return ''; }
}

function setAccountSetupFeedback(message = '', type = '') {
  const target = accountSetupElement('accountSetupFeedback');
  if (!target) return;
  target.hidden = !message;
  target.className = 'account-setup-feedback' + (type === 'error' ? ' is-error' : '');
  target.textContent = message;
}

function toggleAccountSetupCard() {
  const body = accountSetupElement('accountSetupBody');
  const button = accountSetupElement('accountSetupCollapse');
  const label = accountSetupElement('accountSetupCollapseLabel');
  if (!body || !button) return;
  const collapsed = !body.hidden;
  body.hidden = collapsed;
  button.setAttribute('aria-expanded', String(!collapsed));
  if (label) label.textContent = collapsed ? 'Expand' : 'Collapse';
  const iconNode = button.querySelector('.ic');
  if (iconNode) iconNode.style.transform = collapsed ? 'rotate(180deg)' : '';
}

// [RULE: ui.accounts-setup-modal]
function accountSetupIsEmbedded() {
  return document.body?.dataset.page === 'tiktok-settings';
}

function accountSetupRestoreBodyOverflow() {
  const anotherModalOpen = [...document.querySelectorAll('.account-setup-modal')]
    .some(modal => modal.id !== 'accountSetupAddModal' && !modal.hidden);
  if (!accountSetupTaskState && !anotherModalOpen) document.body.style.overflow = '';
}

function accountSetupResetAddForm() {
  accountSetupEditingId = null;
  accountSetupElement('accountSetupSingleForm')?.reset();
  accountSetupElement('accountSetupMultipleForm')?.reset();
  accountSetupElement('accountSetupAdvanced')?.setAttribute('hidden', '');
  accountSetupElement('accountSetupAdvancedToggle')?.setAttribute('aria-expanded', 'false');
  accountSetupElement('accountSetupMultipleRows')?.querySelectorAll('input').forEach(input => { input.value = ''; });
  const title = accountSetupElement('accountSetupSingleTitle');
  const submit = accountSetupElement('accountSetupSubmit');
  if (title) title.textContent = 'Account Login';
  if (submit) submit.innerHTML = icon('check', 16) + '<span>Log in</span>';
  setAccountSetupMode('single');
  setAccountSetupFeedback('');
}

function setAccountSetupSurfaceMode() {
  const modal = accountSetupElement('accountSetupAddModal');
  if (!modal) return;
  const embedded = accountSetupIsEmbedded();
  modal.classList.toggle('is-inline', !embedded);
  modal.hidden = embedded;
  modal.setAttribute('aria-hidden', String(embedded));
}

function openAccountSetupModal() {
  const modal = accountSetupElement('accountSetupAddModal');
  if (!modal || !accountSetupIsEmbedded()) return;
  closeAccountSetupMenus();
  accountSetupResetAddForm();
  modal.hidden = false;
  modal.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  window.requestAnimationFrame(() => accountSetupElement('accountSetupUsername')?.focus());
}

function closeAccountSetupModal() {
  const modal = accountSetupElement('accountSetupAddModal');
  if (!modal || !accountSetupIsEmbedded()) return;
  accountSetupResetAddForm();
  modal.hidden = true;
  modal.setAttribute('aria-hidden', 'true');
  accountSetupRestoreBodyOverflow();
}

function setAccountSetupMode(mode) {
  const multiple = mode === 'multiple';
  accountSetupElement('accountSetupSingle').hidden = multiple;
  accountSetupElement('accountSetupMultiple').hidden = !multiple;
  accountSetupElement('accountSetupTabSingle').classList.toggle('is-active', !multiple);
  accountSetupElement('accountSetupTabMultiple').classList.toggle('is-active', multiple);
  accountSetupElement('accountSetupTabSingle').setAttribute('aria-selected', String(!multiple));
  accountSetupElement('accountSetupTabMultiple').setAttribute('aria-selected', String(multiple));
  setAccountSetupFeedback('');
}

function toggleAccountSetupAdvanced() {
  const panel = accountSetupElement('accountSetupAdvanced');
  const trigger = accountSetupElement('accountSetupAdvancedToggle');
  if (!panel || !trigger) return;
  panel.hidden = !panel.hidden;
  trigger.setAttribute('aria-expanded', String(!panel.hidden));
}

function renderMultipleAccountRows() {
  const target = accountSetupElement('accountSetupMultipleRows');
  if (!target) return;
  target.innerHTML = Array.from({ length: 5 }, (_, index) => `
    <tr data-account-row="${index}">
      <td>${index + 1}</td>
      <td><input type="text" data-account-field="username" aria-label="FB Account ${index + 1}" placeholder="Email or phone"></td>
      <td><input type="password" data-account-field="password" aria-label="FB Password ${index + 1}" placeholder="Password" autocomplete="new-password"></td>
      <td><input type="text" data-account-field="notes" aria-label="Note ${index + 1}" placeholder="Optional"></td>
      <td><input type="password" data-account-field="twoFA" aria-label="2FA Secret ${index + 1}" placeholder="Optional" autocomplete="off"></td>
      <td><input type="password" data-account-field="cookie" aria-label="Cookie ${index + 1}" placeholder="Optional" autocomplete="off"></td>
      <td><input type="text" data-account-field="proxy" aria-label="Proxy ${index + 1}" placeholder="Optional"></td>
    </tr>`).join('');
}

function accountSetupWindow(accountId) {
  return accountSetupWindows.find(item => String(item.accountId) === String(accountId)) || null;
}

function accountSetupAccountTaskActive(accountId) {
  const reimportBusy = [...accountSetupReimportTasks.values()].some(task => String(task.accountId) === String(accountId)
    && !['completed', 'failed', 'cancelled'].includes(String(task.status || '').toLowerCase()));
  if (reimportBusy) return true;
  const state = accountSetupTaskState;
  if (!state) return false;
  const active = task => !['completed', 'failed', 'cancelled'].includes(String(task.status || '').toLowerCase());
  if (Array.isArray(state.tasks)) return state.tasks.some(task => String(task.accountId || task.id) === String(accountId) && active(task));
  return String(state.accountId || '') === String(accountId) && !state.outcome;
}

function accountSetupLinkedGroups(accountId) {
  return accountSetupGroups.filter(group => Array.isArray(group.accounts) && group.accounts.map(String).includes(String(accountId)));
}

function filteredAccountSetupAccounts() {
  const query = String(accountSetupElement('accountSetupSearch')?.value || '').trim().toLowerCase();
  return accountSetupAccounts.filter(account => !query
    || String(account.name || '').toLowerCase().includes(query)
    || String(account.email || '').toLowerCase().includes(query)
    || String(account.fbName || '').toLowerCase().includes(query));
}

function renderAccountSetupPagination(total) {
  const target = accountSetupElement('accountSetupPagination');
  if (!target) return;
  const pageCount = Math.max(1, Math.ceil(total / accountSetupCurrentPageSize(total)));
  accountSetupPage = Math.min(accountSetupPage, pageCount);
  target.innerHTML = Array.from({ length: pageCount }, (_, index) => `<button type="button" class="${index + 1 === accountSetupPage ? 'is-active' : ''}" onclick="accountSetupGoToPage(${index + 1})">${index + 1}</button>`).join('');
}

function accountSetupCurrentPageSize(total = accountSetupAccounts.length) {
  return accountSetupPageSize === 'all' ? Math.max(1, total) : Math.max(1, Number(accountSetupPageSize) || 10);
}

function changeAccountSetupPageSize(value) {
  accountSetupPageSize = value === 'all' ? 'all' : Math.max(1, Number(value) || 10);
  accountSetupPage = 1;
  renderAccountSetupList();
}

function accountSetupGoToPage(page) {
  accountSetupPage = Math.max(1, Number(page) || 1);
  renderAccountSetupList();
}

function renderAccountSetupList() {
  const target = accountSetupElement('accountSetupList');
  if (!target) return;
  const filtered = filteredAccountSetupAccounts();
  const pageSize = accountSetupCurrentPageSize(filtered.length);
  const pageSizeSelect = accountSetupElement('accountSetupPageSize');
  if (pageSizeSelect) pageSizeSelect.value = String(accountSetupPageSize);
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  accountSetupPage = Math.min(accountSetupPage, pages);
  const start = (accountSetupPage - 1) * pageSize;
  const visible = filtered.slice(start, start + pageSize);
  const resultCount = accountSetupElement('accountSetupResultCount');
  if (resultCount) resultCount.textContent = filtered.length ? `Showing ${start + 1}-${start + visible.length} of ${filtered.length} accounts` : 'No accounts found';
  renderAccountSetupPagination(filtered.length);
  if (!visible.length) {
    target.innerHTML = `<tr><td colspan="7" class="account-list-state">${accountSetupAccounts.length ? 'No accounts match your search.' : 'No saved accounts yet.'}</td></tr>`;
    return;
  }
  target.innerHTML = visible.map((account, index) => {
    const linked = accountSetupLinkedGroups(account.id);
    const window = accountSetupWindow(account.id);
    const open = Boolean(window?.windowOpen);
    const reimportBusy = Boolean(accountSetupBatchState || accountSetupAccountTaskActive(account.id));
    const status = account.active ? 'Active' : open ? 'Window open' : 'Saved';
    const statusClass = account.active || open ? '' : ' is-muted';
    return `<tr>
      <td>${start + index + 1}</td>
      <td>${accountSetupEscape(account.id)}</td>
      <td><div class="account-list-account"><strong>${accountSetupEscape(account.fbName || account.name || account.email || account.id)}</strong><small>${accountSetupEscape(account.email || 'No saved account identifier')}</small></div></td>
      <td>${accountSetupEscape(account.notes || '—')}</td>
      <td><button type="button" class="account-list-groups" onclick="openAccountSetupGroupModal('${accountSetupEscape(account.id)}')">${linked.length} group${linked.length === 1 ? '' : 's'}</button></td>
      <td><span class="account-status${statusClass}"><span data-icon="${account.active || open ? 'checkCircle' : 'info'}"></span>${status}</span></td>
      <td><div class="account-setup-actions">
        <button type="button" class="account-setup-icon-action is-primary" title="${reimportBusy ? 'Re-import already running for this account' : 'Re-import account and groups'}" aria-label="Re-import account and groups" data-icon="refresh" ${reimportBusy ? 'disabled' : ''} onclick="reimportAccount('${accountSetupEscape(account.id)}', this)"></button>
        <button type="button" class="account-setup-icon-action is-primary" title="${reimportBusy ? 'This Account Window is busy with a task' : 'Open Account Window'}" aria-label="Open Account Window" data-icon="monitor" ${reimportBusy ? 'disabled' : ''} onclick="openSetupAccountWindow('${accountSetupEscape(account.id)}', this)"></button>
        <div class="account-setup-more-wrap"><button type="button" class="account-setup-more" title="More actions" aria-label="More actions" data-icon="moreVertical" onclick="toggleAccountSetupMenu(this)"></button><div class="account-setup-more-menu" hidden>
          <button type="button" data-icon="pencil" onclick="editAccountSetup('${accountSetupEscape(account.id)}')">Edit</button>
          <button type="button" data-icon="refresh" ${reimportBusy ? 'disabled' : ''} onclick="reimportAccount('${accountSetupEscape(account.id)}', this)">Re-import</button>
          <button type="button" data-icon="monitor" ${reimportBusy ? 'disabled' : ''} onclick="openSetupAccountWindow('${accountSetupEscape(account.id)}', this)">Open Account</button>
          <button type="button" class="is-danger" data-icon="trash" onclick="deleteAccountSetup('${accountSetupEscape(account.id)}')">Delete</button>
        </div></div>
      </div></td>
    </tr>`;
  }).join('');
}

function toggleAccountSetupMenu(button) {
  document.querySelectorAll('.account-setup-more-menu').forEach(menu => { if (menu !== button.nextElementSibling) menu.hidden = true; });
  const menu = button?.nextElementSibling;
  if (!menu) return;
  menu.hidden = !menu.hidden;
  if (menu.hidden) {
    menu.classList.remove('is-open-up');
    menu.style.removeProperty('--account-setup-menu-shift-y');
    return;
  }
  const tableWrap = button.closest('.account-list-table-wrap');
  const buttonRect = button.getBoundingClientRect();
  const menuRect = menu.getBoundingClientRect();
  const wrapRect = tableWrap?.getBoundingClientRect();
  const shouldOpenUp = Boolean(wrapRect && buttonRect.bottom + menuRect.height + 6 > wrapRect.bottom);
  menu.classList.toggle('is-open-up', shouldOpenUp);
  if (shouldOpenUp && wrapRect) {
    const desiredTop = buttonRect.top - menuRect.height - 6;
    const maximumTop = Math.max(wrapRect.top, wrapRect.bottom - menuRect.height);
    const boundedTop = Math.min(Math.max(desiredTop, wrapRect.top), maximumTop);
    menu.style.setProperty('--account-setup-menu-shift-y', `${Math.max(0, boundedTop - desiredTop)}px`);
  } else {
    menu.style.removeProperty('--account-setup-menu-shift-y');
  }
}

function closeAccountSetupMenus() { document.querySelectorAll('.account-setup-more-menu').forEach(menu => { menu.hidden = true; }); }

function openAccountSetupGroupModal(accountId) {
  closeAccountSetupMenus();
  const account = accountSetupAccounts.find(item => String(item.id) === String(accountId));
  if (!account) return;
  accountSetupActiveGroupAccountId = String(accountId);
  const title = accountSetupElement('accountSetupGroupTitle');
  const summary = accountSetupElement('accountSetupGroupSummary');
  if (title) title.textContent = (account.name || account.email || 'Account') + ' Groups';
  if (summary) summary.textContent = `${accountSetupLinkedGroups(accountId).length} linked group${accountSetupLinkedGroups(accountId).length === 1 ? '' : 's'}`;
  accountSetupElement('accountSetupGroupSearch').value = '';
  renderAccountSetupGroupRows();
  accountSetupElement('accountSetupGroupModal').hidden = false;
  document.body.style.overflow = 'hidden';
}

function renderAccountSetupGroupRows() {
  const target = accountSetupElement('accountSetupGroupRows');
  if (!target) return;
  const query = String(accountSetupElement('accountSetupGroupSearch')?.value || '').trim().toLowerCase();
  const groups = accountSetupLinkedGroups(accountSetupActiveGroupAccountId).filter(group => !query || String(group.name || '').toLowerCase().includes(query));
  target.innerHTML = groups.length ? groups.map((group, index) => { const safeUrl = accountSetupSafeUrl(group.url); return `<tr><td>${index + 1}</td><td>${accountSetupEscape(group.name || 'Unnamed group')}</td><td><span class="account-status"><span data-icon="checkCircle"></span>Linked</span></td><td>${safeUrl ? `<a href="${accountSetupEscape(safeUrl)}" target="_blank" rel="noopener noreferrer">Open group</a>` : '—'}</td></tr>`; }).join('') : '<tr><td colspan="4" class="account-list-state">No linked groups found.</td></tr>';
}

function closeAccountSetupGroupModal() {
  const modal = accountSetupElement('accountSetupGroupModal');
  if (modal) modal.hidden = true;
  accountSetupActiveGroupAccountId = null;
  if (!accountSetupTaskState) document.body.style.overflow = '';
}

function toggleAccountSetupEditAdvanced() {
  const panel = accountSetupElement('accountSetupEditAdvanced');
  const trigger = accountSetupElement('accountSetupEditAdvancedToggle');
  if (!panel || !trigger) return;
  panel.hidden = !panel.hidden;
  trigger.setAttribute('aria-expanded', String(!panel.hidden));
}

function closeAccountSetupEditModal() {
  const modal = accountSetupElement('accountSetupEditModal');
  if (modal) modal.hidden = true;
  accountSetupEditingId = null;
  if (!accountSetupTaskState) document.body.style.overflow = '';
}

function accountSetupFormValues(prefix = 'accountSetup') {
  const value = name => String(accountSetupElement(prefix + name)?.value || '').trim();
  return { username: value('Username'), password: value('Password'), notes: value('Notes'), twoFA: value('TwoFA'), cookie: value('Cookie'), proxy: value('Proxy'), userAgent: value('UserAgent') };
}

function resetAccountSetupForm() {
  accountSetupEditingId = null;
  accountSetupElement('accountSetupSingleForm')?.reset();
  const title = accountSetupElement('accountSetupSingleTitle');
  const submit = accountSetupElement('accountSetupSubmit');
  if (title) title.textContent = 'Account Login';
  if (submit) submit.innerHTML = icon('check', 16) + '<span>Log in</span>';
}

function editAccountSetup(id) {
  closeAccountSetupMenus();
  if (accountSetupTaskState || accountSetupBatchState || accountSetupAccountTaskActive(id)) { showToast('Wait for this account’s task to finish before editing it.', 'err'); return; }
  const account = accountSetupAccounts.find(item => String(item.id) === String(id));
  if (!account) return;
  accountSetupEditingId = String(id);
  accountSetupElement('accountSetupEditUsername').value = account.email || '';
  accountSetupElement('accountSetupEditPassword').value = '';
  accountSetupElement('accountSetupEditNotes').value = account.notes || '';
  accountSetupElement('accountSetupEditTwoFA').value = '';
  accountSetupElement('accountSetupEditCookie').value = '';
  accountSetupElement('accountSetupEditProxy').value = '';
  accountSetupElement('accountSetupEditUserAgent').value = '';
  const advanced = accountSetupElement('accountSetupEditAdvanced');
  const advancedToggle = accountSetupElement('accountSetupEditAdvancedToggle');
  if (advanced) advanced.hidden = true;
  if (advancedToggle) advancedToggle.setAttribute('aria-expanded', 'false');
  accountSetupElement('accountSetupEditModal').hidden = false;
  document.body.style.overflow = 'hidden';
  accountSetupElement('accountSetupEditUsername').focus();
}

async function postAccountSetupAccount(values, id = null) {
  const payload = { name: values.username.split('@')[0] || values.username, email: values.username, notes: values.notes, twoFA: values.twoFA, cookie: values.cookie, proxy: values.proxy, userAgent: values.userAgent };
  if (values.password) payload.password = values.password;
  if (id) payload.id = id;
  const response = await fetch(id ? '/accounts/update' : '/accounts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.success) throw new Error(result.error || 'Unable to save account');
  return result;
}

function accountSetupEditValues() {
  const value = id => String(accountSetupElement(id)?.value || '').trim();
  return {
    username: value('accountSetupEditUsername'),
    password: value('accountSetupEditPassword'),
    notes: value('accountSetupEditNotes'),
    twoFA: value('accountSetupEditTwoFA'),
    cookie: value('accountSetupEditCookie'),
    proxy: value('accountSetupEditProxy'),
    userAgent: value('accountSetupEditUserAgent'),
  };
}

async function submitAccountSetupEdit(event) {
  event.preventDefault();
  if (accountSetupTaskState || accountSetupBatchState || accountSetupAccountTaskActive(accountSetupEditingId)) { showToast('Wait for this account’s task to finish.', 'err'); return; }
  if (!accountSetupEditingId) return;
  const values = accountSetupEditValues();
  if (!values.username) { showToast('FB Account is required.', 'err'); return; }
  const submit = accountSetupElement('accountSetupEditSave');
  if (submit) { submit.disabled = true; submit.textContent = 'Saving...'; }
  try {
    await postAccountSetupAccount(values, accountSetupEditingId);
    showToast('Account updated', 'ok');
    closeAccountSetupEditModal();
    await loadAccountSetupData();
  } catch (error) { showToast(error.message, 'err'); }
  finally { if (submit) { submit.disabled = false; submit.textContent = 'Save'; } }
}

function clearAccountSetupEditCookie() {
  const cookie = accountSetupElement('accountSetupEditCookie');
  if (cookie) cookie.value = '';
}

async function copyAccountSetupSafeData() {
  const account = accountSetupAccounts.find(item => String(item.id) === String(accountSetupEditingId));
  if (!account) return;
  const safeData = [`FB Account: ${account.email || ''}`, `Account Name: ${account.name || ''}`, `Note: ${account.notes || ''}`].join('\n');
  try {
    await navigator.clipboard.writeText(safeData);
    showToast('Safe account data copied', 'ok');
  } catch (_) { showToast('Unable to copy account data', 'err'); }
}

async function submitAccountSetup(event) {
  event.preventDefault();
  if (accountSetupTaskState || accountSetupBatchState) { setAccountSetupFeedback('Wait for the current account operation to finish.', 'error'); return; }
  const values = accountSetupFormValues();
  if (!values.username || !values.password) { setAccountSetupFeedback('FB Account and FB Password are both required.', 'error'); return; }
  const isNewAccount = !accountSetupEditingId;
  const submit = accountSetupElement('accountSetupSubmit');
  if (submit) { submit.disabled = true; submit.textContent = accountSetupEditingId ? 'Saving...' : 'Logging in...'; }
  setAccountSetupFeedback(accountSetupEditingId ? 'Saving account changes...' : 'Saving account login...', '');
  try {
    const saved = await postAccountSetupAccount(values, accountSetupEditingId);
    showToast(accountSetupEditingId ? 'Account updated' : 'Account added', 'ok');
    resetAccountSetupForm();
    await loadAccountSetupData();
    if (isNewAccount && saved.accountId) {
      setAccountSetupFeedback('Account saved. Opening its Account Window and checking the Facebook account...', '');
      try {
        await startAccountSetupCheck(saved.accountId, 'account', { openWindow: true });
      } catch (error) {
        setAccountSetupFeedback(`Account saved, but automatic open/check could not start: ${error.message}`, 'error');
        showToast(error.message, 'err');
      }
    } else if (isNewAccount) {
      setAccountSetupFeedback('Account saved, but automatic open/check could not start because the server did not return its account ID.', 'error');
    } else {
      setAccountSetupFeedback('Account saved. Use Re-import to check the account and its Groups.', '');
    }
  } catch (error) { setAccountSetupFeedback(error.message, 'error'); showToast(error.message, 'err'); }
  finally { if (submit) { submit.disabled = false; submit.innerHTML = icon('check', 16) + `<span>${accountSetupEditingId ? 'Save changes' : 'Log in'}</span>`; } }
}

function readMultipleAccountRows() {
  return [...document.querySelectorAll('#accountSetupMultipleRows tr')].map((row, rowIndex) => {
    const value = field => String(row.querySelector(`[data-account-field="${field}"]`)?.value || '').trim();
    return { username: value('username'), password: value('password'), notes: value('notes'), twoFA: value('twoFA'), cookie: value('cookie'), proxy: value('proxy'), userAgent: '', rowIndex };
  });
}

function clearAccountSetupMultipleRow(rowIndex) {
  const row = document.querySelector(`#accountSetupMultipleRows tr[data-account-row="${Number(rowIndex)}"]`);
  row?.querySelectorAll('input').forEach(input => { input.value = ''; });
}

async function submitMultipleAccountSetup(event) {
  event.preventDefault();
  if (accountSetupTaskState || accountSetupBatchState) { setAccountSetupFeedback('Close the current account check before starting another batch.', 'error'); return; }
  const rows = readMultipleAccountRows();
  const filled = rows.filter(row => row.username || row.password || row.notes || row.twoFA || row.cookie || row.proxy);
  if (!filled.length) { setAccountSetupFeedback('Enter at least one account row.', 'error'); return; }
  if (filled.some(row => !row.username || !row.password)) { setAccountSetupFeedback('Every used row must include both FB Account and FB Password.', 'error'); return; }
  const submit = accountSetupElement('accountSetupMultipleSubmit');
  if (submit) { submit.disabled = true; submit.textContent = 'Logging in accounts...'; }
  const batchInputs = [...document.querySelectorAll('#accountSetupMultipleRows input')];
  batchInputs.forEach(input => { input.disabled = true; });
  let saved = 0;
  let checked = 0;
  accountSetupBatchState = { total: filled.length, minimised: false };
  const savedAccounts = [];
  let saveError = null;
  try {
    for (const [index, row] of filled.entries()) {
      setAccountSetupFeedback(`Saving account ${index + 1} of ${filled.length}...`);
      try {
        const savedAccount = await postAccountSetupAccount(row);
        saved += 1;
        clearAccountSetupMultipleRow(row.rowIndex);
        if (!savedAccount.accountId) throw new Error(`Account ${index + 1} was saved, but the server did not return its account ID.`);
        savedAccounts.push({ id: savedAccount.accountId, name: row.username.split('@')[0] || row.username, email: row.username });
      } catch (error) {
        saveError = error;
        break;
      }
    }
    if (!savedAccounts.length) throw saveError || new Error('No accounts could be saved.');
    await loadAccountSetupData();
    if (submit) submit.textContent = `Opening ${savedAccounts.length} account windows...`;
    setAccountSetupFeedback(`Saved ${saved} account${saved === 1 ? '' : 's'}. Opening separate windows and starting login/check tasks concurrently...`);
    await startAccountSetupBatchChecks(savedAccounts, saveError);
    const outcome = await waitForAccountSetupTask();
    checked = outcome.result?.batchResults?.filter(item => item.success).length || 0;
    if (!outcome.success) {
      setAccountSetupFeedback(outcome.message, 'error');
      showToast(outcome.message, 'err');
    } else {
      showToast(`${checked} account${checked === 1 ? '' : 's'} added, opened and checked`, 'ok');
      accountSetupElement('accountSetupMultipleForm').reset();
      setAccountSetupFeedback(outcome.message);
    }
    await loadAccountSetupData();
  } catch (error) {
    accountSetupBatchState = null;
    setAccountSetupFeedback(`Batch stopped before concurrent checks: ${checked} of ${filled.length} accounts checked; ${saved} account${saved === 1 ? '' : 's'} saved. ${error.message}`, 'error');
    showToast(error.message, 'err');
    await loadAccountSetupData();
  } finally {
    accountSetupBatchState = null;
    const closeButton = accountSetupElement('accountSetupTaskClose');
    if (closeButton) { closeButton.disabled = false; closeButton.textContent = 'Close'; }
    batchInputs.forEach(input => { input.disabled = false; });
    if (submit) { submit.disabled = false; submit.innerHTML = icon('check', 16) + '<span>Log in accounts</span>'; }
  }
}

async function loadAccountSetupData() {
  try {
    const responses = await Promise.all(['/accounts', '/groups', '/account-windows'].map(url => fetch(url, { cache: 'no-store' })));
    if (responses.some(response => !response.ok)) throw new Error('Account setup data could not be loaded');
    const [accounts, groups, windows] = await Promise.all(responses.map(response => response.json()));
    if (!Array.isArray(accounts) || !Array.isArray(groups) || !Array.isArray(windows?.windows)) throw new Error('Invalid account setup response');
    accountSetupAccounts = accounts;
    accountSetupGroups = groups;
    accountSetupWindows = windows.windows;
    renderAccountSetupList();
  } catch (error) {
    const target = accountSetupElement('accountSetupList');
    if (target) target.innerHTML = `<tr><td colspan="7" class="account-list-state">Unable to load accounts. ${accountSetupEscape(error.message)}</td></tr>`;
    const count = accountSetupElement('accountSetupResultCount');
    if (count) count.textContent = 'Load failed';
  }
}

function setAccountSetupTaskView(snapshot = {}) {
  const progress = Math.max(0, Math.min(100, Number(snapshot.progress) || 0));
  if (accountSetupTaskState) {
    accountSetupTaskState.progress = progress;
    accountSetupTaskState.status = snapshot.status || accountSetupTaskState.status || 'running';
    accountSetupTaskState.waitingReason = snapshot.waitingReason || null;
  }
  const bar = accountSetupElement('accountSetupTaskProgressBar');
  const percent = accountSetupElement('accountSetupTaskPercent');
  const text = accountSetupElement('accountSetupTaskProgressText');
  if (bar) bar.style.width = progress + '%';
  if (percent) percent.textContent = progress + '%';
  if (text) text.textContent = snapshot.message || 'Working...';
  const manualWaiting = accountSetupTaskState?.waitingReason === 'manual-facebook-verification';
  const badge = accountSetupElement('accountSetupTaskBadge');
  const closeButton = accountSetupElement('accountSetupTaskClose');
  const resumeButton = accountSetupElement('accountSetupTaskResume');
  if (badge && manualWaiting) {
    badge.textContent = 'Waiting for you';
    badge.className = 'account-setup-task-badge is-waiting';
  } else if (badge && !['batch', 'reimports'].includes(accountSetupTaskState?.mode) && !accountSetupTaskState?.outcome) {
    badge.textContent = 'In progress';
    badge.className = 'account-setup-task-badge';
  }
  if (closeButton && !['batch', 'reimports'].includes(accountSetupTaskState?.mode)) {
    const terminal = ['completed', 'failed', 'cancelled'].includes(String(accountSetupTaskState?.status || '').toLowerCase()) || Boolean(accountSetupTaskState?.outcome);
    closeButton.disabled = Boolean(accountSetupTaskState?.stopping);
    closeButton.textContent = accountSetupTaskState?.stopping ? 'Stopping...' : terminal ? 'Close' : 'Stop';
    closeButton.onclick = terminal
      ? () => closeAccountSetupTask()
      : () => stopAccountSetupTask();
  }
  if (resumeButton) {
    resumeButton.hidden = !manualWaiting || accountSetupTaskState?.mode === 'batch';
    resumeButton.disabled = false;
    resumeButton.textContent = 'Done';
    resumeButton.onclick = () => resumeAccountSetupTask(accountSetupTaskState?.taskId, resumeButton);
  }
  const details = accountSetupElement('accountSetupTaskDetails');
  if (details && Array.isArray(snapshot.details)) {
    details.innerHTML = snapshot.details.slice(-10).map(item => {
      if (item && typeof item === 'object' && item.resumeTaskId) {
        return `<div class="account-setup-task-resume-row"><span>${accountSetupEscape(item.message || '')}</span><button type="button" class="account-setup-primary account-setup-task-resume" onclick="resumeAccountSetupTask('${accountSetupEscape(item.resumeTaskId)}', this)">Done</button></div>`;
      }
      return `<div>${accountSetupEscape(typeof item === 'string' ? item : item.message || '')}</div>`;
    }).join('');
  }
  if (details && manualWaiting && accountSetupTaskState?.mode !== 'batch') {
    details.insertAdjacentHTML('beforeend', '<div class="account-setup-task-manual-note">Complete the verification or sign-in in this account’s separate Facebook Window, then click Done to continue from Facebook home.</div>');
  }
  renderAccountSetupTaskMinimised();
}

function updateAccountSetupTaskWidgetState() {
  const modal = accountSetupElement('accountSetupTaskModal');
  const dock = accountSetupElement('accountSetupTaskMinimised');
  if (modal) {
    if (accountSetupTaskState) modal.dataset.taskActive = 'true';
    else delete modal.dataset.taskActive;
  }
  if (dock) {
    if (accountSetupTaskState?.minimised || accountSetupReimportTasks.size) dock.dataset.taskActive = 'true';
    else delete dock.dataset.taskActive;
  }
}

function renderAccountSetupTaskMinimised() {
  const dock = accountSetupElement('accountSetupTaskMinimised');
  const list = accountSetupElement('accountSetupTaskMinimisedList');
  if (!dock || !list) return;
  list.replaceChildren();
  for (const task of accountSetupReimportTasks.values()) {
    const card = document.createElement('article');
    const terminal = ['completed', 'failed', 'cancelled'].includes(task.status);
    card.className = 'account-check-minimised-trigger account-setup-reimport-card';
    const heading = document.createElement('div');
    heading.className = 'account-setup-reimport-card-heading';
    const title = document.createElement('span');
    title.className = 'account-check-minimised-title account-setup-reimport-card-open';
    title.textContent = `${task.name} · Re-import`;
    const badge = document.createElement('span');
    badge.className = 'account-setup-task-badge' + (task.waitingReason === 'manual-facebook-verification' ? ' is-waiting' : task.success ? ' is-success' : terminal ? ' is-error' : '');
    badge.textContent = task.waitingReason === 'manual-facebook-verification' ? 'Waiting for you' : task.status === 'completed' ? 'Done' : task.status === 'failed' ? 'Failed' : task.status === 'cancelled' ? 'Cancelled' : 'In progress';
    const controls = document.createElement('div');
    controls.className = 'account-setup-reimport-card-controls';
    if (terminal) {
      const dismiss = document.createElement('button');
      dismiss.type = 'button';
      dismiss.className = 'account-setup-reimport-card-dismiss';
      dismiss.setAttribute('aria-label', `Close ${task.name} Re-import result`);
      dismiss.textContent = '×';
      dismiss.addEventListener('click', () => closeAccountSetupReimportTask(task.taskId));
      controls.appendChild(dismiss);
    }
    heading.append(title, badge, controls);
    const track = document.createElement('span');
    track.className = 'account-check-minimised-track';
    track.setAttribute('aria-hidden', 'true');
    const bar = document.createElement('span');
    bar.style.width = `${task.progress || 0}%`;
    bar.classList.toggle('is-active', !task.waitingReason && !terminal && task.progress < 100);
    bar.classList.toggle('is-complete', task.status === 'completed' || task.progress >= 100 && task.status !== 'failed');
    bar.classList.toggle('is-error', ['failed', 'cancelled'].includes(task.status));
    track.appendChild(bar);
    const message = document.createElement('span');
    message.className = 'account-setup-reimport-card-message';
    message.textContent = task.waitingReason === 'manual-facebook-verification'
      ? 'Complete verification in this account’s own Window, then click Done.'
      : task.error || task.message || 'Waiting for task progress...';
    card.append(heading, track, message);
    if (task.waitingReason === 'manual-facebook-verification') {
      const resume = document.createElement('button');
      resume.type = 'button';
      resume.className = 'account-setup-primary account-setup-task-resume';
      resume.textContent = 'Done';
      resume.addEventListener('click', () => resumeAccountSetupTask(task.taskId, resume));
      card.appendChild(resume);
    }
    if (!terminal) {
      const stop = document.createElement('button');
      stop.type = 'button';
      stop.className = 'account-setup-secondary account-setup-task-stop';
      stop.textContent = task.stopping ? 'Stopping...' : 'Stop';
      stop.disabled = Boolean(task.stopping);
      stop.addEventListener('click', () => stopAccountSetupTask(task.taskId, stop));
      card.appendChild(stop);
    }
    list.appendChild(card);
  }
  const state = accountSetupTaskState;
  if (state?.minimised) {
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'account-check-minimised-trigger';
    trigger.setAttribute('aria-label', `${state.title}, ${state.progress || 0}% complete`);
    trigger.addEventListener('click', restoreAccountSetupTask);
    const title = document.createElement('span');
    title.className = 'account-check-minimised-title';
    title.textContent = state.waitingReason === 'manual-facebook-verification' ? `${state.title} · waiting for you` : state.title;
    const track = document.createElement('span');
    track.className = 'account-check-minimised-track';
    track.setAttribute('aria-hidden', 'true');
    const bar = document.createElement('span');
    bar.style.width = `${state.progress || 0}%`;
    bar.classList.toggle('is-active', !state.waitingReason && !['completed', 'failed', 'cancelled'].includes(state.status) && state.progress < 100);
    bar.classList.toggle('is-complete', state.status === 'completed' || state.progress >= 100 && state.status !== 'failed');
    bar.classList.toggle('is-error', ['failed', 'cancelled'].includes(state.status));
    track.appendChild(bar);
    trigger.append(title, track);
    list.appendChild(trigger);
  }
  dock.hidden = list.childElementCount === 0;
  updateAccountSetupTaskWidgetState();
}

function finishAccountSetupTask(success, message, result = {}) {
  if (accountSetupTaskTimer) clearTimeout(accountSetupTaskTimer);
  accountSetupTaskTimer = null;
  const badge = accountSetupElement('accountSetupTaskBadge');
  const stopped = accountSetupTaskState?.status === 'cancelled';
  if (badge) { badge.textContent = stopped ? 'Stopped' : success ? 'Completed' : 'Failed'; badge.className = 'account-setup-task-badge ' + (success ? 'is-success' : 'is-error'); }
  setAccountSetupTaskView({ progress: 100, message });
  const details = accountSetupElement('accountSetupTaskDetails');
  if (details) details.insertAdjacentHTML('beforeend', `<div class="${success ? 'is-success' : 'is-error'}">${accountSetupEscape(message)}</div>`);
  const accountName = result.nameUpdate?.accountName;
  if (details && accountName?.updated) {
    details.insertAdjacentHTML('beforeend', `<div class="is-success">Account name updated: ${accountSetupEscape(accountName.previous || 'Not set')} → ${accountSetupEscape(accountName.current || '')}</div>`);
  }
  if (details && Array.isArray(result.batchResults)) {
    result.batchResults.forEach(item => {
      const status = item.success ? 'Checked' : item.status === 'cancelled' ? 'Cancelled' : 'Failed';
      details.insertAdjacentHTML('beforeend', `<div class="${item.success ? 'is-success' : 'is-error'}">${accountSetupEscape(item.name)}: ${status}${item.error ? ' — ' + accountSetupEscape(item.error) : ''}</div>`);
      const accountName = item.result?.nameUpdate?.accountName;
      if (accountName?.updated) details.insertAdjacentHTML('beforeend', `<div class="is-success">${accountSetupEscape(item.name)} account name: ${accountSetupEscape(accountName.previous || 'Not set')} → ${accountSetupEscape(accountName.current || '')}</div>`);
    });
    if (result.saveError) details.insertAdjacentHTML('beforeend', `<div class="is-error">More accounts were not saved: ${accountSetupEscape(result.saveError)}</div>`);
  }
  const closeButton = accountSetupElement('accountSetupTaskClose');
  if (closeButton) { closeButton.disabled = false; closeButton.textContent = 'Close'; closeButton.onclick = () => closeAccountSetupTask(); }
  const resumeButton = accountSetupElement('accountSetupTaskResume');
  if (resumeButton) resumeButton.hidden = true;
  const state = accountSetupTaskState;
  if (state) {
    state.outcome = { success, message, result };
    state.resolve?.(state.outcome);
    delete state.resolve;
  }
  renderAccountSetupTaskMinimised();
  loadAccountSetupData();
}

async function pollAccountSetupTask() {
  if (!accountSetupTaskState?.taskId) return;
  const mode = accountSetupTaskState.mode || 'groups';
  if (mode === 'batch') {
    await pollAccountSetupBatchTasks();
    return;
  }
  try {
    const response = await fetch('/tasks/' + encodeURIComponent(accountSetupTaskState.taskId), { cache: 'no-store' });
    const snapshot = await response.json();
    setAccountSetupTaskView(snapshot);
    if (['completed', 'failed', 'cancelled'].includes(String(snapshot.status || '').toLowerCase())) {
      const result = snapshot.result || {};
      const completedMessage = mode === 'account' ? 'Facebook account check completed.' : 'Account and Groups re-import completed.';
      finishAccountSetupTask(snapshot.status === 'completed' && result.success !== false, snapshot.status === 'completed' ? completedMessage : (snapshot.error || 'Account check failed.'), result);
      return;
    }
  } catch (error) { finishAccountSetupTask(false, error.message || 'Unable to read re-import progress.'); return; }
  accountSetupTaskTimer = setTimeout(pollAccountSetupTask, 650);
}

async function startAccountSetupCheck(id, mode = 'groups', options = {}) {
  if (accountSetupTaskState) throw new Error('An account check is already running.');
  const account = accountSetupAccounts.find(item => String(item.id) === String(id));
  if (!account) throw new Error('The saved account could not be loaded.');
  if (options.openWindow) {
    const openResponse = await fetch('/account-windows/open', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accountId: id }) });
    const opened = await openResponse.json().catch(() => ({}));
    if (!openResponse.ok || !opened.success) throw new Error(opened.error || 'Unable to open Account Window');
    await loadAccountSetupData();
  }

  const response = await fetch('/accounts/check-name', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, mode }) });
  const accepted = await response.json().catch(() => ({}));
  if (!response.ok || !accepted.success || !accepted.taskId) throw new Error(accepted.error || 'Unable to start account check');
  const title = mode === 'account' ? 'Checking account' : 'Re-importing account and groups';
  accountSetupTaskState = { taskId: accepted.taskId, accountId: String(id), mode, title, progress: 0, status: accepted.status || 'queued', minimised: Boolean(options.minimised) };
  accountSetupElement('accountSetupTaskTitle').textContent = title;
  accountSetupElement('accountSetupTaskAccount').textContent = `${account.name || account.email || 'Account'} · ${mode === 'account' ? 'account check' : 'account + Groups check'}`;
  accountSetupElement('accountSetupTaskBadge').textContent = 'In progress';
  accountSetupElement('accountSetupTaskBadge').className = 'account-setup-task-badge';
  accountSetupElement('accountSetupTaskClose').textContent = 'Close';
  accountSetupElement('accountSetupTaskClose').onclick = () => closeAccountSetupTask();
  accountSetupElement('accountSetupTaskDetails').innerHTML = `<div>${mode === 'account' ? 'Account Window opened; account check was queued.' : 'Account check and Groups check were queued.'}</div>`;
  accountSetupElement('accountSetupTaskModal').hidden = accountSetupTaskState.minimised;
  document.body.style.overflow = accountSetupTaskState.minimised ? '' : 'hidden';
  const closeButton = accountSetupElement('accountSetupTaskClose');
  if (closeButton) closeButton.disabled = Boolean(accountSetupBatchState);
  updateAccountSetupTaskWidgetState();
  setAccountSetupTaskView({ progress: 0, message: mode === 'account' ? 'Starting Facebook account check...' : 'Starting account and Groups check...' });
  renderAccountSetupTaskMinimised();
  pollAccountSetupTask();
}

async function startAccountSetupBatchChecks(accounts, saveError = null) {
  if (accountSetupTaskState) throw new Error('An account check is already running.');
  const tasks = accounts.map(account => ({
    accountId: String(account.id),
    name: accountSetupAccounts.find(item => String(item.id) === String(account.id))?.name || account.name || account.email,
    email: account.email || '',
    taskId: null,
    status: 'opening',
    progress: 0,
    message: 'Opening its Account Window...',
    success: false,
    error: '',
    result: null,
  }));
  accountSetupBatchState = { total: tasks.length, minimised: false, saveError: saveError?.message || '', stopping: false };
  accountSetupTaskState = {
    mode: 'batch',
    taskId: 'batch-' + Date.now(),
    tasks,
    title: `Checking ${tasks.length} accounts`,
    progress: 0,
    status: 'running',
    message: 'Opening separate Account Windows...',
    minimised: false,
    stopping: false,
  };
  accountSetupElement('accountSetupTaskTitle').textContent = accountSetupTaskState.title;
  accountSetupElement('accountSetupTaskAccount').textContent = 'Each account uses its own Account Window and Profile.';
  accountSetupElement('accountSetupTaskBadge').textContent = 'Starting';
  accountSetupElement('accountSetupTaskBadge').className = 'account-setup-task-badge';
  accountSetupElement('accountSetupTaskClose').textContent = 'Stop';
  accountSetupElement('accountSetupTaskClose').disabled = false;
  accountSetupElement('accountSetupTaskClose').onclick = () => stopAccountSetupTask();
  accountSetupElement('accountSetupTaskModal').hidden = false;
  document.body.style.overflow = 'hidden';
  updateAccountSetupTaskWidgetState();
  updateAccountSetupBatchTaskView();

  const batchTaskState = accountSetupTaskState;
  const startPromise = Promise.all(tasks.map(async task => {
    try {
      const openResponse = await fetch('/account-windows/open', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountId: task.accountId }),
      });
      const opened = await openResponse.json().catch(() => ({}));
      if (!openResponse.ok || !opened.success) throw new Error(opened.error || 'Unable to open its Account Window');
      if (accountSetupTaskState !== batchTaskState || batchTaskState.stopping) {
        task.status = 'cancelled';
        task.error = 'Stopped before the account check started.';
        return;
      }
      task.status = 'starting';
      task.message = 'Account Window opened; starting account check...';
      updateAccountSetupBatchTaskView();

      const checkResponse = await fetch('/accounts/check-name', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: task.accountId, mode: 'account' }),
      });
      const accepted = await checkResponse.json().catch(() => ({}));
      if (!checkResponse.ok || !accepted.success || !accepted.taskId) throw new Error(accepted.error || 'Unable to start account check');
      task.taskId = accepted.taskId;
      if (batchTaskState.stopping) {
        task.stopping = true;
        try { await requestAccountSetupTaskCancel(task.taskId); }
        catch (error) { task.error = error.message || 'Unable to stop this account task.'; }
        return;
      }
      task.status = accepted.status || 'queued';
      task.message = 'First login and account check started.';
      updateAccountSetupBatchTaskView();
    } catch (error) {
      if (batchTaskState.stopping) {
        task.status = 'cancelled';
        task.error = 'Stopped by user.';
        task.message = task.error;
        updateAccountSetupBatchTaskView();
        return;
      }
      task.status = 'failed';
      task.error = error.message || 'Unable to open and check this account.';
      task.message = task.error;
      updateAccountSetupBatchTaskView();
    }
  }));
  batchTaskState.startPromise = startPromise;
  await startPromise;
  await loadAccountSetupData();
  if (!batchTaskState.stopping) pollAccountSetupTask();
}

function updateAccountSetupBatchTaskView() {
  const state = accountSetupTaskState;
  if (!state || state.mode !== 'batch') return;
  const total = state.tasks.length || 1;
  const progress = Math.round(state.tasks.reduce((sum, task) => {
    if (['completed', 'failed', 'cancelled'].includes(task.status)) return sum + 100;
    return sum + Math.max(0, Math.min(100, Number(task.progress) || 0));
  }, 0) / total);
  const settled = state.tasks.filter(task => ['completed', 'failed', 'cancelled'].includes(task.status)).length;
  const waiting = state.tasks.filter(task => task.waitingReason === 'manual-facebook-verification').length;
  const badge = accountSetupElement('accountSetupTaskBadge');
  if (badge) {
    badge.textContent = state.stopping ? 'Stopping' : waiting ? `${waiting} waiting for you` : 'In progress';
    badge.className = 'account-setup-task-badge' + (waiting ? ' is-waiting' : '');
  }
  const stopButton = accountSetupElement('accountSetupTaskClose');
  const resumeButton = accountSetupElement('accountSetupTaskResume');
  if (resumeButton) resumeButton.hidden = true;
  if (stopButton && !state.outcome) {
    stopButton.disabled = Boolean(state.stopping);
    stopButton.textContent = state.stopping ? 'Stopping...' : 'Stop';
    stopButton.onclick = () => stopAccountSetupTask();
  }
  const details = state.tasks.map(task => ({
    message: task.waitingReason === 'manual-facebook-verification'
      ? `${task.name}: complete verification in its separate Account Window, then click Done.`
      : `${task.name}: ${task.status === 'completed' ? 'Checked' : task.status === 'failed' ? 'Failed' : task.status === 'cancelled' ? 'Cancelled' : task.message}${task.error ? ' — ' + task.error : ''}`,
    ...(task.waitingReason === 'manual-facebook-verification' && task.taskId ? { resumeTaskId: task.taskId } : {}),
  }));
  setAccountSetupTaskView({
    progress,
    status: settled === total ? 'completed' : 'running',
    message: `${settled} of ${state.tasks.length} account checks completed`,
    details,
  });
}

async function pollAccountSetupBatchTasks() {
  const state = accountSetupTaskState;
  if (!state || state.mode !== 'batch') return;
  const pending = state.tasks.filter(task => task.taskId && !['completed', 'failed', 'cancelled'].includes(task.status));
  await Promise.all(pending.map(async task => {
    try {
      const response = await fetch('/tasks/' + encodeURIComponent(task.taskId), { cache: 'no-store' });
      if (!response.ok) throw new Error('Unable to read account check progress');
      const snapshot = await response.json();
      task.status = String(snapshot.status || task.status).toLowerCase();
      task.progress = Math.max(0, Math.min(100, Number(snapshot.progress) || 0));
      task.message = snapshot.message || task.message;
      task.waitingReason = snapshot.waitingReason || null;
      if (Array.isArray(snapshot.details)) task.details = snapshot.details;
      if (['completed', 'failed', 'cancelled'].includes(task.status)) {
        task.result = snapshot.result || null;
        task.success = task.status === 'completed' && task.result?.success !== false;
        if (!task.success) task.error = snapshot.error || task.result?.error || task.message || 'Account check failed.';
      }
    } catch (error) {
      task.status = 'failed';
      task.error = error.message || 'Unable to read account check progress.';
      task.message = task.error;
    }
  }));
  updateAccountSetupBatchTaskView();
  if (state.tasks.every(task => ['completed', 'failed', 'cancelled'].includes(task.status))) {
    const successful = state.tasks.filter(task => task.success).length;
    const failed = state.tasks.length - successful;
    const saveError = accountSetupBatchState?.saveError || '';
    const cancelled = state.tasks.filter(task => task.status === 'cancelled').length;
    const message = state.stopping
      ? `Stopped after ${successful} of ${state.tasks.length} account checks completed; ${cancelled} task${cancelled === 1 ? '' : 's'} cancelled.`
      : `Finished ${successful} of ${state.tasks.length} account checks${failed ? `; ${failed} failed` : ''}${saveError ? '; saving stopped early: ' + saveError : ''}.`;
    const batchResults = state.tasks.map(task => ({ accountId: task.accountId, name: task.name, success: task.success, status: task.status, error: task.error, result: task.result }));
    accountSetupBatchState = null;
    state.status = state.stopping ? 'cancelled' : failed || saveError ? 'failed' : 'completed';
    finishAccountSetupTask(!state.stopping && failed === 0 && !saveError, message, { batchResults, saveError });
    return;
  }
  accountSetupTaskTimer = setTimeout(pollAccountSetupTask, 650);
}

async function pollAccountSetupReimportTask(task) {
  if (!task || !accountSetupReimportTasks.has(String(task.taskId))) return;
  try {
    const response = await fetch('/tasks/' + encodeURIComponent(task.taskId), { cache: 'no-store' });
    if (!response.ok) throw new Error('Unable to read Re-import progress');
    const snapshot = await response.json();
    task.status = String(snapshot.status || task.status).toLowerCase();
    task.progress = Math.max(0, Math.min(100, Number(snapshot.progress) || 0));
    task.message = snapshot.message || task.message;
    task.waitingReason = snapshot.waitingReason || null;
    if (Array.isArray(snapshot.details)) task.details = snapshot.details;
    if (['completed', 'failed', 'cancelled'].includes(task.status)) {
      task.result = snapshot.result || null;
      task.success = task.status === 'completed' && task.result?.success !== false;
      if (!task.success) task.error = snapshot.error || task.result?.error || task.message || 'Re-import failed.';
      task.finishedAt = Date.now();
      loadAccountSetupData();
    }
  } catch (error) {
    task.status = 'failed';
    task.success = false;
    task.error = error.message || 'Unable to read Re-import progress.';
    task.message = task.error;
    task.finishedAt = Date.now();
    loadAccountSetupData();
  }
  renderAccountSetupTaskMinimised();
  if (!['completed', 'failed', 'cancelled'].includes(task.status)) {
    const timer = setTimeout(() => pollAccountSetupReimportTask(task), 650);
    accountSetupReimportTimers.set(String(task.taskId), timer);
  } else {
    accountSetupReimportTimers.delete(String(task.taskId));
  }
}

function closeAccountSetupReimportTask(taskId) {
  const key = String(taskId);
  const task = accountSetupReimportTasks.get(key);
  if (!task || !['completed', 'failed', 'cancelled'].includes(task.status)) return;
  const timer = accountSetupReimportTimers.get(key);
  if (timer) clearTimeout(timer);
  accountSetupReimportTimers.delete(key);
  accountSetupReimportTasks.delete(key);
  renderAccountSetupTaskMinimised();
}

function waitForAccountSetupTask() {
  const state = accountSetupTaskState;
  if (!state) return Promise.resolve({ success: false, message: 'The account check task is unavailable.' });
  if (state.outcome) return Promise.resolve(state.outcome);
  return new Promise(resolve => { state.resolve = resolve; });
}

async function resumeAccountSetupTask(taskId, button = null) {
  const target = button || accountSetupElement('accountSetupTaskClose');
  if (target) { target.disabled = true; target.textContent = 'Resuming...'; }
  try {
    const response = await fetch('/tasks/' + encodeURIComponent(taskId) + '/resume', { method: 'POST' });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) throw new Error(result.error || 'Unable to resume the account check');
    if (target) target.textContent = 'Checking...';
  } catch (error) {
    if (target) { target.disabled = false; target.textContent = 'Done'; }
    showToast(error.message, 'err');
  }
}

async function requestAccountSetupTaskCancel(taskId) {
  const response = await fetch('/tasks/' + encodeURIComponent(taskId) + '/cancel', { method: 'POST' });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.success) throw new Error(result.error || 'Unable to stop the account task');
  return result;
}

async function stopAccountSetupTask(taskId = null, button = null) {
  const reimportTask = taskId ? accountSetupReimportTasks.get(String(taskId)) : null;
  if (reimportTask) {
    if (['completed', 'failed', 'cancelled'].includes(reimportTask.status) || reimportTask.stopping) return;
    reimportTask.stopping = true;
    renderAccountSetupTaskMinimised();
    try {
      await requestAccountSetupTaskCancel(reimportTask.taskId);
    } catch (error) {
      reimportTask.stopping = false;
      showToast(error.message || 'Unable to stop the Re-import task.', 'err');
      renderAccountSetupTaskMinimised();
    }
    return;
  }

  const state = accountSetupTaskState;
  if (!state || state.outcome || state.stopping) return;
  state.stopping = true;
  if (accountSetupBatchState) accountSetupBatchState.stopping = true;
  const stopButton = button || accountSetupElement('accountSetupTaskClose');
  if (stopButton) { stopButton.disabled = true; stopButton.textContent = 'Stopping...'; }

  if (state.mode === 'batch') {
    try {
      await state.startPromise;
      await Promise.all(state.tasks.filter(task => task.taskId && !['completed', 'failed', 'cancelled'].includes(task.status)).map(async task => {
        task.stopping = true;
        try { await requestAccountSetupTaskCancel(task.taskId); }
        catch (error) { task.error = error.message || 'Unable to stop this account task.'; }
      }));
      state.tasks.forEach(task => {
        if (!task.taskId && !['completed', 'failed', 'cancelled'].includes(task.status)) {
          task.status = 'cancelled';
          task.error = 'Stopped before the account check started.';
        }
      });
      updateAccountSetupBatchTaskView();
      if (accountSetupTaskState === state) await pollAccountSetupBatchTasks();
    } catch (error) {
      state.stopping = false;
      if (accountSetupBatchState) accountSetupBatchState.stopping = false;
      if (stopButton) { stopButton.disabled = false; stopButton.textContent = 'Stop'; }
      showToast(error.message || 'Unable to stop the account batch.', 'err');
    }
    return;
  }

  if (!state.taskId) {
    state.stopping = false;
    if (stopButton) { stopButton.disabled = false; stopButton.textContent = 'Stop'; }
    return;
  }
  try {
    await requestAccountSetupTaskCancel(state.taskId);
  } catch (error) {
    state.stopping = false;
    if (stopButton) { stopButton.disabled = false; stopButton.textContent = 'Stop'; }
    showToast(error.message || 'Unable to stop the account task.', 'err');
  }
}

function toggleAccountSetupTaskMinimized() {
  if (!accountSetupTaskState) return;
  accountSetupTaskState.minimised = !accountSetupTaskState.minimised;
  if (accountSetupBatchState) accountSetupBatchState.minimised = accountSetupTaskState.minimised;
  accountSetupElement('accountSetupTaskModal').hidden = accountSetupTaskState.minimised;
  renderAccountSetupTaskMinimised();
  document.body.style.overflow = '';
}

function restoreAccountSetupTask() {
  if (!accountSetupTaskState) return;
  accountSetupTaskState.minimised = false;
  if (accountSetupBatchState) accountSetupBatchState.minimised = false;
  accountSetupElement('accountSetupTaskModal').hidden = false;
  renderAccountSetupTaskMinimised();
  document.body.style.overflow = '';
}

async function reimportAccount(id, button) {
  closeAccountSetupMenus();
  const account = accountSetupAccounts.find(item => String(item.id) === String(id));
  if (!account || accountSetupBatchState) return;
  if (accountSetupTaskState) {
    showToast('Wait for the current account operation to finish before starting Re-import.', 'info');
    return;
  }
  if (accountSetupAccountTaskActive(id)) {
    showToast('Re-import is already running for this account Window.', 'info');
    return;
  }
  if (button) { button.disabled = true; button.innerHTML = icon('refresh', 14); }
  try {
    const response = await fetch('/accounts/check-name', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, mode: 'groups' }),
    });
    const accepted = await response.json().catch(() => ({}));
    if (!response.ok || !accepted.success || !accepted.taskId) throw new Error(accepted.error || 'Unable to start account and Groups Re-import');
    if (accountSetupReimportTasks.has(String(accepted.taskId))) return;
    const task = {
      accountId: String(id),
      name: account.fbName || account.name || account.email || String(id),
      taskId: accepted.taskId,
      status: accepted.status || 'queued',
      progress: 0,
      waitingReason: null,
      message: 'Account and Groups Re-import started.',
      success: false,
      error: '',
      result: null,
      expanded: false,
    };
    accountSetupReimportTasks.set(String(task.taskId), task);
    updateAccountSetupTaskWidgetState();
    renderAccountSetupTaskMinimised();
    pollAccountSetupReimportTask(task);
    await loadAccountSetupData();
  } catch (error) {
    showToast(error.message, 'err');
    await loadAccountSetupData();
  } finally {
    if (button && !accountSetupAccountTaskActive(id)) button.disabled = false;
  }
}

function closeAccountSetupTask(force = false) {
  if (accountSetupBatchState && !force) return;
  if (!force && accountSetupTaskState && !accountSetupTaskState.outcome
    && !['completed', 'failed', 'cancelled'].includes(String(accountSetupTaskState.status || '').toLowerCase())) {
    showToast('Stop the active account task before closing this window.', 'info');
    return;
  }
  if (!force && accountSetupTaskState?.waitingReason === 'manual-facebook-verification') {
    showToast('Complete the Facebook step and click Done before closing this check.', 'info');
    return;
  }
  if (accountSetupTaskTimer) clearTimeout(accountSetupTaskTimer);
  accountSetupTaskTimer = null;
  accountSetupTaskState = null;
  const modal = accountSetupElement('accountSetupTaskModal');
  if (modal) modal.hidden = true;
  const dock = accountSetupElement('accountSetupTaskMinimised');
  if (dock) dock.hidden = true;
  updateAccountSetupTaskWidgetState();
  document.body.style.overflow = '';
}

async function openSetupAccountWindow(id, button) {
  closeAccountSetupMenus();
  if (accountSetupBatchState) { showToast('Wait for the account batch to finish before opening another window.', 'err'); return; }
  if (accountSetupAccountTaskActive(id)) { showToast('This Account Window is busy with its current task.', 'info'); return; }
  if (button) { button.disabled = true; button.innerHTML = icon('monitor', 14); }
  try {
    const response = await fetch('/account-windows/open', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accountId: id }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) throw new Error(result.error || 'Unable to open Account Window');
    showToast('Account Window opened', 'ok');
    await loadAccountSetupData();
  } catch (error) { showToast(error.message, 'err'); }
  finally { if (button) button.disabled = false; }
}

async function deleteAccountSetup(id) {
  closeAccountSetupMenus();
  if (accountSetupTaskState || accountSetupBatchState || accountSetupAccountTaskActive(id)) { showToast('Wait for this account’s task to finish before deleting it.', 'err'); return; }
  const account = accountSetupAccounts.find(item => String(item.id) === String(id));
  if (!account || !window.confirm(`Delete ${account.name || account.email || 'this account'}?`)) return;
  try {
    const response = await fetch('/accounts/delete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) throw new Error(result.error || 'Unable to delete account');
    showToast('Account deleted', 'ok');
    await loadAccountSetupData();
  } catch (error) { showToast(error.message, 'err'); }
}

function accountSetupDocumentClick(event) {
  if (!event.target.closest('.account-setup-more-wrap')) closeAccountSetupMenus();
}
function accountSetupDocumentKeydown(event) {
  if (event.key !== 'Escape') return;
  closeAccountSetupModal();
  closeAccountSetupGroupModal();
  if (accountSetupTaskState) closeAccountSetupTask();
  closeAccountSetupEditModal();
  closeAccountSetupMenus();
}
function mountAccountSetup() {
  if (!document.querySelector('.account-setup-page') || accountSetupMounted) return;
  accountSetupMounted = true;
  setAccountSetupSurfaceMode();
  if (document.body?.dataset.page === 'accounts-setup') {
    const title = accountSetupElement('pageTitle');
    if (title) title.innerHTML = icon('user', 18) + ' Account Setup';
  }
  renderMultipleAccountRows();
  loadAccountSetupData();
  document.addEventListener('click', accountSetupDocumentClick);
  document.addEventListener('keydown', accountSetupDocumentKeydown);
  if (typeof subscribeAppState === 'function') {
    accountSetupStateUnsubscribe = subscribeAppState(event => {
      if (!event || ['accounts', 'account-windows', 'groups', 'tasks'].includes(event.type)) loadAccountSetupData();
    });
  }
}
function unmountAccountSetup(event) {
  const route = event?.detail?.route;
  if (route && !['accounts_setup.html', 'tiktok-settings.html'].includes(route.file)) return;
  if (!accountSetupMounted) return;
  closeAccountSetupModal();
  accountSetupMounted = false;
  accountSetupStateUnsubscribe?.();
  accountSetupStateUnsubscribe = null;
  document.removeEventListener('click', accountSetupDocumentClick);
  document.removeEventListener('keydown', accountSetupDocumentKeydown);
}
document.addEventListener('publisher:route-unmount', unmountAccountSetup);
if (document.body.dataset.page === 'accounts-setup') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountAccountSetup, { once: true });
  else mountAccountSetup();
}
