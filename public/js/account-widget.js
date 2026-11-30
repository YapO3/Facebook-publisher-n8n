// === public/js/account-widget.js（顶栏小部件：当前账号 + 切换 + 检测） ===
let AW_LIST = [];
let accountSwitchState = null;
let accountSwitchPollTimer = null;
let accountSwitchKeyHandler = null;
const escapeAccountWidgetHtml = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// [RULE: accounts.selector-options]
// Account pickers target saved account records, not only records that retain an email label.
function isPublisherAccountSelectable(account) {
  if (!account || account.id === undefined || account.id === null || !String(account.id).trim()) return false;
  return Boolean(String(account.name || account.fbName || '').trim());
}
window.isPublisherAccountSelectable = isPublisherAccountSelectable;

async function awLoad(){
  try {
    const response = await fetch('/accounts');
    if (!response.ok) throw new Error('HTTP ' + response.status + ' while loading account widget');
    AW_LIST = await response.json();
    if (!Array.isArray(AW_LIST)) throw new Error('Invalid accounts response');
    awRender();
  } catch (e) {
    console.error('❌ Failed to load account widget:', e);
  }
}
function awCurrent(){ return AW_LIST.find(a => a.active) || null; }

function awRender(){
  const box = document.getElementById('accountWidget');
  if (!box) return;
  const cur = awCurrent();
  const showDetect = document.body?.dataset?.page !== 'accounts';
  box.innerHTML = `
    <div class="account-widget-inner">
      <span class="account-current">${icon('user', 15)}<strong>${cur ? escapeAccountWidgetHtml(cur.name) : 'No account'}</strong></span>
      <select id="awSwitch" class="account-switch" onchange="awSwitchTo(this.value)" aria-label="Switch account">
        <option value="">Switch…</option>
        ${AW_LIST.filter(isPublisherAccountSelectable).map(a => `<option value="${escapeAccountWidgetHtml(a.id)}">${escapeAccountWidgetHtml(a.name || a.fbName)}</option>`).join('')}
      </select>
      ${showDetect ? '<button class="account-detect" data-icon="search" onclick="detectNow(this)" title="Detect current Facebook account" aria-label="Detect current Facebook account"></button>' : ''}
    </div>`;
}

async function awSwitchTo(id){
  if (!id) return;
  await switchTo(id, null);
  const select = document.getElementById('awSwitch');
  if (select) select.value = '';
}

// [RULE: accounts.switch]
function accountSwitchElement(id){ return document.getElementById(id); }

function accountSwitchLabel(account){
  return account?.name || account?.fbName || 'selected account';
}

function setAccountSwitchProgress(snapshot = {}){
  const progress = Math.max(0, Math.min(100, Number(snapshot.progress) || 0));
  const bar = accountSwitchElement('accountSwitchProgressBar');
  const percent = accountSwitchElement('accountSwitchPercent');
  const text = accountSwitchElement('accountSwitchProgressText');
  const current = accountSwitchElement('accountSwitchCurrent');
  if (bar) bar.style.width = progress + '%';
  if (percent) percent.textContent = progress + '%';
  if (text) text.textContent = snapshot.message || 'Working...';
  if (current) current.textContent = snapshot.message || 'Working...';
}

function closeAccountSwitchModal(){
  if (accountSwitchPollTimer) { clearTimeout(accountSwitchPollTimer); accountSwitchPollTimer = null; }
  if (accountSwitchKeyHandler) {
    document.removeEventListener('keydown', accountSwitchKeyHandler, true);
    accountSwitchKeyHandler = null;
  }
  const modal = accountSwitchElement('accountSwitchModal');
  if (modal) modal.hidden = true;
  document.body.style.overflow = '';
  accountSwitchState = null;
}

function installAccountSwitchKeyGuard(){
  accountSwitchKeyHandler = event => {
    if (!accountSwitchState) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (accountSwitchState.phase === 'confirming') cancelAccountSwitchConfirmation();
      else if (accountSwitchState.phase === 'result') closeAccountSwitchResult();
      else stopAccountSwitch();
      return;
    }
    if (event.key === 'Tab') {
      event.preventDefault();
      event.stopPropagation();
    }
  };
  document.addEventListener('keydown', accountSwitchKeyHandler, true);
}

function showAccountSwitchConfirmation(account){
  const modal = accountSwitchElement('accountSwitchModal');
  if (!modal) return false;
  const label = accountSwitchLabel(account);
  const target = accountSwitchElement('accountSwitchTarget');
  const progressTarget = accountSwitchElement('accountSwitchProgressTarget');
  const confirmView = accountSwitchElement('accountSwitchConfirmView');
  const progressView = accountSwitchElement('accountSwitchProgressView');
  const resultView = accountSwitchElement('accountSwitchResultView');
  const badge = accountSwitchElement('accountSwitchBadge');
  if (target) target.textContent = label;
  if (progressTarget) progressTarget.textContent = label;
  if (confirmView) confirmView.hidden = false;
  if (progressView) progressView.hidden = true;
  if (resultView) resultView.hidden = true;
  if (badge) { badge.textContent = 'Confirmation required'; badge.className = 'account-switch-badge'; }
  modal.hidden = false;
  document.body.style.overflow = 'hidden';
  installAccountSwitchKeyGuard();
  setTimeout(() => accountSwitchElement('accountSwitchContinue')?.focus(), 0);
  return true;
}

function showAccountSwitchProgress(){
  const confirmView = accountSwitchElement('accountSwitchConfirmView');
  const progressView = accountSwitchElement('accountSwitchProgressView');
  const resultView = accountSwitchElement('accountSwitchResultView');
  const badge = accountSwitchElement('accountSwitchBadge');
  if (confirmView) confirmView.hidden = true;
  if (progressView) progressView.hidden = false;
  if (resultView) resultView.hidden = true;
  if (badge) { badge.textContent = 'Switching in progress'; badge.className = 'account-switch-badge is-running'; }
  setAccountSwitchProgress({ progress: 0, message: 'Preparing the Facebook session...' });
  const stop = accountSwitchElement('accountSwitchStop');
  if (stop) { stop.disabled = false; stop.textContent = 'Exit and stop'; }
}

function showAccountSwitchResult(outcome){
  return new Promise(resolve => {
    if (!accountSwitchState) { resolve(); return; }
    accountSwitchState.phase = 'result';
    accountSwitchState.resultResolve = resolve;
    const confirmView = accountSwitchElement('accountSwitchConfirmView');
    const progressView = accountSwitchElement('accountSwitchProgressView');
    const resultView = accountSwitchElement('accountSwitchResultView');
    const badge = accountSwitchElement('accountSwitchBadge');
    const iconBox = accountSwitchElement('accountSwitchResultIcon');
    const title = accountSwitchElement('accountSwitchResultTitle');
    const message = accountSwitchElement('accountSwitchResultMessage');
    const target = accountSwitchElement('accountSwitchResultTarget');
    const detail = accountSwitchElement('accountSwitchResultDetail');
    const label = accountSwitchLabel(accountSwitchState.account);
    const success = Boolean(outcome?.success);
    const update = outcome?.result?.nameUpdate;
    if (confirmView) confirmView.hidden = true;
    if (progressView) progressView.hidden = true;
    if (resultView) resultView.hidden = false;
    if (badge) { badge.textContent = success ? 'Completed' : 'Failed'; badge.className = 'account-switch-badge ' + (success ? 'is-done' : 'is-error'); }
    if (iconBox) { iconBox.innerHTML = icon(success ? 'checkCircle' : 'xCircle', 27); iconBox.className = 'account-switch-result-icon' + (success ? '' : ' is-error'); }
    if (title) title.textContent = success ? 'Account switch completed' : 'Account switch failed';
    if (message) message.textContent = success
      ? (update?.updated ? 'The Facebook account switched and its saved name was updated.' : 'The Facebook account switch finished successfully.')
      : (outcome?.error || 'The Facebook account switch could not be completed.');
    if (target) target.textContent = label;
    const detailText = success && update?.updated
      ? 'Facebook name: ' + (update.previous || 'Not set') + ' → ' + update.current
      : success && outcome?.result?.detectedName
        ? 'Facebook name confirmed: ' + outcome.result.detectedName
        : !success && outcome?.task?.status
          ? 'Task status: ' + outcome.task.status
          : '';
    if (detail) {
      detail.hidden = !detailText;
      detail.className = 'account-switch-result-detail' + (success ? '' : ' is-error');
      detail.textContent = detailText;
    }
    setTimeout(() => accountSwitchElement('accountSwitchResultClose')?.focus(), 0);
  });
}

function closeAccountSwitchResult(){
  if (!accountSwitchState || accountSwitchState.phase !== 'result') return;
  const resolve = accountSwitchState.resultResolve;
  closeAccountSwitchModal();
  if (resolve) resolve();
}

function confirmAccountSwitch(account){
  if (accountSwitchState) return Promise.resolve(false);
  return new Promise(resolve => {
    accountSwitchState = { account, phase: 'confirming', taskId: null, stopRequested: false, resolve };
    if (!showAccountSwitchConfirmation(account)) {
      accountSwitchState = null;
      resolve(false);
    }
  });
}

function continueAccountSwitch(){
  if (!accountSwitchState || accountSwitchState.phase !== 'confirming') return;
  const resolve = accountSwitchState.resolve;
  accountSwitchState.resolve = null;
  accountSwitchState.phase = 'running';
  showAccountSwitchProgress();
  if (resolve) resolve(true);
}

function cancelAccountSwitchConfirmation(){
  if (!accountSwitchState || accountSwitchState.phase !== 'confirming') return;
  const resolve = accountSwitchState.resolve;
  closeAccountSwitchModal();
  if (resolve) resolve(false);
}

async function cancelAccountSwitchTask(taskId){
  if (!taskId) return;
  await fetch('/tasks/' + encodeURIComponent(taskId) + '/cancel', { method: 'POST' }).catch(() => {});
}

function waitForAccountSwitchTask(taskId, state){
  return new Promise(resolve => {
    const poll = async () => {
      if (accountSwitchState !== state) {
        resolve({ status: 'cancelled', result: { success: false, error: 'Account switch stopped' } });
        return;
      }
      try {
        const response = await fetch('/tasks/' + encodeURIComponent(taskId), { cache: 'no-store' });
        if (!response.ok) throw new Error('Unable to read account switch progress');
        const snapshot = await response.json();
        setAccountSwitchProgress(snapshot);
        if (['completed', 'failed', 'cancelled'].includes(snapshot.status)) {
          resolve(snapshot);
          return;
        }
        accountSwitchPollTimer = setTimeout(poll, 450);
      } catch (error) {
        resolve({ status: 'failed', error: error.message, result: { success: false, error: error.message } });
      }
    };
    poll();
  });
}

async function requestAccountSwitch(id, target, options = {}){
  const confirmed = await confirmAccountSwitch(target || { name: id });
  if (!confirmed) return { success: false, cancelled: true, error: 'Account switch cancelled' };
  const state = accountSwitchState;
  try {
    const response = await fetch(options.endpoint || '/accounts/switch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id })
    });
    const accepted = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(accepted.error || ('HTTP ' + response.status + ' while switching account'));
    if (!accepted?.success || !accepted.taskId) throw new Error(accepted?.error || 'Unable to start account switch');
    state.taskId = accepted.taskId;
    if (state.stopRequested) await cancelAccountSwitchTask(state.taskId);
    const snapshot = await waitForAccountSwitchTask(state.taskId, state);
    const taskResult = snapshot.result && typeof snapshot.result === 'object' ? snapshot.result : {};
    const readiness = taskResult.result && typeof taskResult.result === 'object' ? taskResult.result : {};
    const outcome = {
      success: snapshot.status === 'completed' && taskResult.success !== false,
      result: readiness,
      task: snapshot,
      error: taskResult.error || snapshot.error || readiness.error || null
    };
    await showAccountSwitchResult(outcome);
    return outcome;
  } catch (error) {
    const outcome = { success: false, error: error.message || 'Account switch failed' };
    await showAccountSwitchResult(outcome);
    return outcome;
  } finally {
    if (accountSwitchState === state) closeAccountSwitchModal();
  }
}

async function stopAccountSwitch(){
  if (!accountSwitchState || accountSwitchState.phase !== 'running') return;
  accountSwitchState.stopRequested = true;
  const stop = accountSwitchElement('accountSwitchStop');
  if (stop) { stop.disabled = true; stop.textContent = 'Stopping...'; }
  if (accountSwitchState.taskId) await cancelAccountSwitchTask(accountSwitchState.taskId);
}

async function switchTo(id, btn){
  const target = AW_LIST.find(account => String(account.id) === String(id));
  if (btn) { btn.disabled = true; btn.innerHTML = icon('refresh', 14) + ' Switching...'; }
  const endpoint = document.body?.dataset?.page === 'accounts'
    ? '/accounts/switch-account-page'
    : '/accounts/switch';
  const r = await requestAccountSwitch(id, target, { endpoint });
  const label = r.result?.detectedName || target?.name || target?.email || id;
  if (!r.cancelled) {
    if (r.success) {
      const update = r.result?.nameUpdate;
      showToast(update?.updated
        ? 'Switched to ' + label + '; Facebook name updated to ' + update.current
        : (r.result?.switched === false ? 'Already active: ' + label : 'Switched to ' + label), 'ok');
    } else showToast(r.error || 'Switch failed', 'err');
  }
  if (typeof loadAccounts === 'function') loadAccounts();
  if (typeof loadAccountsSwitchCooldown === 'function') loadAccountsSwitchCooldown();
  awLoad();
  if (typeof initAccountStep === 'function') initAccountStep();   // Group Post 的群过滤同步
}

/* 🌟 共享：检测 = 同步 */
async function detectNow(btn){
  if (btn) { btn.disabled = true; btn.innerHTML = icon('refresh', 14); }
  try {
    const r = await (await fetch('/detect-account')).json();
    if (r.success) showToast('Detected: ' + r.detected + ' — marked as on this browser', 'ok');
    else showToast((r.error || 'Detect failed') + (r.detected ? ' (detected: ' + r.detected + ')' : ''), 'err');
  } catch (e) { showToast(e.message, 'err'); }
  awLoad();
  if (typeof loadAccounts === 'function') loadAccounts();
}

(function(){
  if (document.getElementById('accountWidget')) {
    awLoad();
    if (typeof subscribeAppState === 'function') {
      subscribeAppState(event => { if (!event || event.type === 'accounts') awLoad(); });
    } else {
      setTimeout(awLoad, 30000);
    }
  }
})();
