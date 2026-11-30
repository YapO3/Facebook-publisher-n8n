// [RULE: auto-join.frontend]
// Keep this page independent from Publisher Groups data and APIs.
(function () {
  'use strict';

  const API_PREFIX = '/auto-join-groups/';
  const MAX_FILE_BYTES = 4 * 1024 * 1024;
  const DEFAULT_CAP = 20;
  const MIN_COOLDOWN_SECONDS = 5;
  const DEFAULT_COOLDOWN_SECONDS = 5;
  const ESTIMATED_PROCESSING_SECONDS_PER_GROUP = 8;
  const PAGE_STATE_KEY = 'autoJoinGroups.pageState.v2';
  const TERMINAL_STATES = new Set(['completed', 'complete', 'failed', 'cancelled', 'canceled', 'blocked', 'stopped', 'stopped_checkpoint', 'stopped_safety', 'account_mismatch']);
  const PENDING_STATES = new Set(['approval_required', 'approval_pending', 'approval-submitted', 'approval_submitted']);
  const FAILURE_STATES = new Set(['failed', 'error', 'cancelled', 'canceled', 'blocked', 'account_mismatch', 'identity_unconfirmed', 'navigation_failed', 'checkpoint', 'verification_required', 'not_found', 'stopped_checkpoint', 'stopped_safety']);
  const state = {
    accounts: [],
    selectedAccountId: '',
    file: null,
    preview: null,
    runId: '',
    taskId: '',
    run: null,
    task: null,
    pollTimer: null,
    cooldownTimer: null,
    elapsedTimer: null,
    cooldownUntil: 0,
    elapsedStartedAt: 0,
    elapsedEndAt: 0,
    currentLabel: '',
    starting: false,
    completionNotifiedRunId: '',
    pauseNotifiedKey: '',
    exporting: false,
    pollInFlight: false,
    unsubscribe: null
  };

  const $ = id => document.getElementById(id);
  const text = (id, value) => { const node = $(id); if (node) node.textContent = String(value ?? ''); };
  const numberValue = value => Number.isFinite(Number(value)) ? Number(value) : 0;

  function pageStorage() {
    try { return window.sessionStorage; } catch (_) { return null; }
  }

  function serializablePreview(preview) {
    if (!preview) return null;
    const rows = asArray(preview.rows);
    const itemFields = item => ({
      itemId: item.itemId,
      normalizedUrl: item.normalizedUrl,
      groupIdentity: item.groupIdentity,
      sourceWorksheet: item.sourceWorksheet,
      sourceCell: item.sourceCell,
      reason: item.reason,
      category: item.category,
    });
    return {
      previewId: preview.previewId,
      worksheetsScanned: preview.worksheetsScanned,
      sourceCount: preview.sourceCount,
      validCount: preview.validCount,
      duplicateCount: preview.duplicateCount,
      invalidCount: preview.invalidCount,
      sourceFilename: preview.sourceFilename,
      validItems: asArray(preview.validItems).map(itemFields),
      duplicateItems: rows.filter(item => item.category === 'duplicate').map(itemFields),
      unsupportedItems: rows.filter(item => item.category === 'unsupported').map(itemFields),
    };
  }

  function persistPageState() {
    const storage = pageStorage();
    if (!storage) return;
    try {
      storage.setItem(PAGE_STATE_KEY, JSON.stringify({
        selectedAccountId: state.selectedAccountId,
        runId: state.runId,
        taskId: state.taskId,
        preview: serializablePreview(state.preview),
        safetyCap: $('ajSafetyCap')?.value || '',
        startIndex: $('ajStartIndex')?.value || '',
        skipPrivateGroup: Boolean($('ajSkipPrivateGroup')?.checked),
        cooldownSeconds: $('ajCooldownSeconds')?.value || '',
      }));
    } catch (_) {}
  }

  function restorePageState() {
    const storage = pageStorage();
    if (!storage) return;
    try {
      const saved = JSON.parse(storage.getItem(PAGE_STATE_KEY) || '{}');
      if (!saved || typeof saved !== 'object') return;
      state.selectedAccountId = String(saved.selectedAccountId || '');
      state.runId = String(saved.runId || '');
      state.taskId = String(saved.taskId || '');
      if (saved.preview && typeof saved.preview === 'object') state.preview = normalizePreview({ preview: saved.preview });
      if ($('ajSafetyCap') && saved.safetyCap !== '') $('ajSafetyCap').value = String(saved.safetyCap);
      if ($('ajStartIndex') && saved.startIndex !== '') $('ajStartIndex').value = String(saved.startIndex);
      if ($('ajCooldownSeconds') && saved.cooldownSeconds !== '') $('ajCooldownSeconds').value = String(saved.cooldownSeconds);
      if ($('ajSkipPrivateGroup') && saved.skipPrivateGroup !== undefined) $('ajSkipPrivateGroup').checked = Boolean(saved.skipPrivateGroup);
      if (state.preview && state.runId) {
        loadRun()
          .then(() => {
            const status = String(state.run?.status || '').toLowerCase();
            if (state.run && !TERMINAL_STATES.has(status)) startPolling();
          })
          .catch(error => setError(`Unable to restore Auto Join progress: ${error.message}`));
      }
    } catch (_) {
      try { storage.removeItem(PAGE_STATE_KEY); } catch (_) {}
    }
  }

  function showMessage(id, message) {
    const node = $(id);
    if (!node) return;
    node.textContent = String(message || '');
    node.hidden = !message;
  }

  function setError(message) {
    showMessage('ajError', message);
    if (message) showMessage('ajNotice', '');
  }

  function setNotice(message) {
    showMessage('ajNotice', message);
    if (message) showMessage('ajError', '');
  }

  async function requestJson(path, options) {
    if (!path.startsWith(API_PREFIX) && !/^\/tasks\//.test(path)) {
      throw new Error('Blocked frontend request outside the Auto Join API namespace.');
    }
    const response = await fetch(path, options);
    let payload = {};
    try { payload = await response.json(); } catch (_) { payload = {}; }
    if (!response.ok) {
      throw new Error(String(payload.error || payload.message || `HTTP ${response.status}`));
    }
    return payload;
  }

  function maskEmail(value) {
    const email = String(value || '');
    const at = email.indexOf('@');
    if (at <= 0) return email ? '•••' : '';
    const local = email.slice(0, at);
    const maskedLocal = local.length <= 2
      ? local
      : `${local.slice(0, 1)}•••${local.slice(-1)}`;
    return `${maskedLocal}${email.slice(at)}`;
  }

  function accountName(account) {
    return String(account.name || account.displayName || account.email || 'Saved account');
  }

  function renderAccounts() {
    const select = $('ajAccountSelect');
    if (!select) return;
    select.replaceChildren();
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = state.accounts.length ? 'Choose a saved account…' : 'No saved accounts available';
    select.appendChild(placeholder);
    state.accounts.forEach(account => {
      const option = document.createElement('option');
      option.value = account.id;
      option.textContent = account.email ? `${accountName(account)} — ${maskEmail(account.email)}` : accountName(account);
      select.appendChild(option);
    });
    select.disabled = false;
    select.value = state.selectedAccountId;
    updateButtons();
  }

  async function loadAccounts() {
    try {
      const payload = await requestJson('/auto-join-groups/accounts');
      const accounts = Array.isArray(payload) ? payload : (Array.isArray(payload.accounts) ? payload.accounts : []);
      state.accounts = accounts.map(raw => ({
        id: String(raw && raw.id || ''),
        name: String(raw && (raw.name || raw.displayName) || ''),
        email: String(raw && raw.email || '')
      })).filter(account => account.id);
      renderAccounts();
      if (!state.accounts.length) setNotice('No saved accounts were returned by the Auto Join account endpoint.');
    } catch (error) {
      renderAccounts();
      setError(`Unable to load saved accounts: ${error.message}`);
    }
  }

  function selectedAccount() {
    return state.accounts.find(account => account.id === state.selectedAccountId) || null;
  }

  function fileExtension(file) {
    const name = String(file && file.name || '').toLowerCase();
    const dot = name.lastIndexOf('.');
    return dot >= 0 ? name.slice(dot) : '';
  }

  function setBusy(isBusy) {
    const fileInput = $('ajFileInput');
    const accountSelect = $('ajAccountSelect');
    const chooseButton = document.querySelector('[data-aj-action="choose-file"]');
    if (fileInput) fileInput.disabled = isBusy;
    if (accountSelect) accountSelect.disabled = isBusy;
    if (chooseButton) chooseButton.disabled = isBusy;
  }

  async function importFile(file) {
    if (!file) return;
    if (fileExtension(file) !== '.xlsx') {
      setError('Please choose an .xlsx file. Legacy .xls and .csv files are not supported by this isolated importer.');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError('The selected file is larger than the 4 MB frontend limit.');
      return;
    }
    state.file = file;
    state.runId = '';
    state.taskId = '';
    state.run = null;
    state.task = null;
    state.completionNotifiedRunId = '';
    if ($('ajStartIndex')) $('ajStartIndex').value = '1';
    text('ajFileName', file.name);
    state.preview = null;
    renderPreview();
    setBusy(true);
    setNotice('Reading the file and preparing an import preview. No Join task has started.');
    try {
      const form = new FormData();
      form.append('file', file, file.name);
      const payload = await requestJson('/auto-join-groups/import-preview', { method: 'POST', body: form });
      state.preview = normalizePreview(payload);
      persistPageState();
      renderPreview();
      updateButtons();
      setNotice('Import preview ready. Review the rows, then use Review and start.');
      if (typeof showToast === 'function') showToast('Import preview ready', 'ok');
    } catch (error) {
      state.preview = null;
      renderPreview();
      updateButtons();
      setError(`Import preview failed: ${error.message}`);
    } finally {
      setBusy(false);
    }
  }

  function asArray(value) { return Array.isArray(value) ? value : []; }

  function itemFrom(raw, index, category) {
    const source = raw && typeof raw === 'object' ? raw : { url: raw };
    return {
      itemId: String(source.itemId || source.id || (category === 'valid' ? `import-${index + 1}` : `${category}-${index + 1}`)),
      validNo: category === 'valid' ? Number(source.validNo || source.sourceNo || source.number || source.no || index + 1) : null,
      url: String(source.normalizedUrl || source.url || source.link || ''),
      normalizedUrl: String(source.normalizedUrl || source.url || source.link || ''),
      groupIdentity: String(source.groupIdentity || source.groupId || source.slug || ''),
      sourceWorksheet: String(source.sourceWorksheet || source.worksheet || source.sheet || ''),
      sourceCell: String(source.sourceCell || source.cell || ''),
      reason: String(source.reason || source.message || source.error || ''),
      category
    };
  }

  function normalizePreview(payload) {
    const root = payload && payload.preview && typeof payload.preview === 'object' ? payload.preview : (payload || {});
    const validRaw = asArray(root.validItems || root.items || root.links);
    const duplicateRaw = asArray(root.duplicateItems || root.duplicates);
    const invalidRaw = asArray(root.invalidItems || root.invalid || root.rejectedItems);
    const unsupportedRaw = asArray(root.unsupportedItems || root.unsupported);
    const counts = root.counts && typeof root.counts === 'object' ? root.counts : {};
    const validItems = validRaw.map((item, index) => itemFrom(item, index, 'valid'));
    const rows = validItems
      .concat(duplicateRaw.map((item, index) => itemFrom(item, index, 'duplicate')))
      .concat(unsupportedRaw.map((item, index) => itemFrom(item, index, 'unsupported')));
    return {
      previewId: String(root.previewId || root.importId || ''),
      worksheetsScanned: numberValue(counts.worksheetsScanned ?? root.worksheetCount ?? (Array.isArray(root.worksheetsScanned) ? root.worksheetsScanned.length : root.worksheetsScanned)),
      sourceCount: numberValue(counts.sourceCount ?? root.sourceCount ?? root.totalNonEmpty ?? root.totalCells ?? counts.nonEmpty),
      validCount: numberValue(counts.validUnique ?? counts.valid ?? root.validUniqueCount ?? root.validCount ?? validItems.length),
      duplicateCount: numberValue(counts.duplicates ?? root.duplicateCount ?? duplicateRaw.length),
      invalidCount: numberValue(counts.invalid ?? counts.rejected ?? root.invalidCount ?? root.rejectedCount ?? invalidRaw.length + unsupportedRaw.length),
      validItems,
      rows,
      sourceFilename: String(root.sourceFilename || root.fileName || state.file && state.file.name || '')
    };
  }

  function statusLabel(value) {
    return String(value || 'unknown').replace(/[_-]+/g, ' ').replace(/\b\w/g, char => char.toUpperCase());
  }

  function statusClass(value) {
    const normalized = String(value || '').toLowerCase();
    if (normalized === 'reconciled') return 'aj-status-reconciled';
    if (normalized === 'data error') return 'aj-status-data-error';
    if (['joined', 'already_joined', 'completed', 'complete'].includes(normalized)) return 'aj-status-success';
    if (['approval_required', 'approval_pending', 'approval_submitted', 'approval-submitted', 'paused', 'checkpoint', 'verification_required', 'waiting_for_approval'].includes(normalized)) return 'aj-status-warning';
    if (['failed', 'cancelled', 'canceled', 'blocked', 'account_mismatch', 'identity_unconfirmed', 'navigation_failed'].includes(normalized)) return 'aj-status-danger';
    if (['running', 'resuming', 'starting'].includes(normalized)) return 'aj-status-running';
    return 'aj-status-idle';
  }

  function setStatusChip(id, value, fallback) {
    const node = $(id);
    if (!node) return;
    node.className = `aj-status-chip ${statusClass(value)}`;
    node.textContent = statusLabel(value || fallback || 'unknown');
  }

  function appendCell(row, value, className) {
    const cell = document.createElement('td');
    if (className) cell.className = className;
    cell.textContent = String(value ?? '');
    row.appendChild(cell);
    return cell;
  }

  function appendEmpty(tbody, colspan, message) {
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = colspan;
    cell.className = 'aj-empty-cell';
    cell.textContent = message;
    row.appendChild(cell);
    tbody.replaceChildren(row);
  }

  function renderPreview() {
    const preview = state.preview;
    syncSafetyCapInput();
    syncStartIndexInput();
    text('ajFileName', preview ? preview.sourceFilename : state.file?.name || 'No file selected');
    text('ajCountWorksheets', preview ? preview.worksheetsScanned : 0);
    text('ajCountValid', preview ? preview.validCount : 0);
    text('ajCountDuplicate', preview ? preview.duplicateCount : 0);
    text('ajCountInvalid', preview ? preview.invalidCount : 0);
    text('ajPreviewMeta', preview
      ? `${preview.sourceFilename || 'Imported file'} · ${preview.sourceCount} source values scanned${preview.invalidCount ? ` · ${preview.invalidCount} non-link values hidden` : ''}`
      : 'Choose a file to create an import preview.');
    renderEstimate();
    const tbody = $('ajPreviewBody');
    if (!tbody) return;
    if (!preview || !preview.rows.length) {
      appendEmpty(tbody, 6, preview ? 'No link rows were returned by the preview endpoint.' : 'No import preview yet.');
      return;
    }
    tbody.replaceChildren();
    preview.rows.forEach((item, index) => {
      const row = document.createElement('tr');
      appendCell(row, item.category === 'valid' ? (item.validNo || index + 1) : '—');
      const stateCell = appendCell(row, statusLabel(item.category));
      stateCell.className = item.category === 'valid' ? 'aj-state-valid' : item.category === 'duplicate' ? 'aj-state-duplicate' : 'aj-state-invalid';
      appendCell(row, item.normalizedUrl || '—');
      appendCell(row, item.groupIdentity || '—');
      appendCell(row, [item.sourceWorksheet, item.sourceCell].filter(Boolean).join(' · ') || '—');
      appendCell(row, item.reason || (item.category === 'valid' ? 'Ready' : 'Rejected by preview')); 
      tbody.appendChild(row);
    });
  }

  function validUniqueCount() {
    return state.preview ? state.preview.validItems.length : 0;
  }

  function safetyCapLimit() {
    return validUniqueCount() > 0 ? validUniqueCount() : 5000;
  }

  function minimumSafetyCap() {
    const count = validUniqueCount();
    return count >= DEFAULT_CAP ? DEFAULT_CAP : 1;
  }

  function safetyCap() {
    const input = $('ajSafetyCap');
    const raw = Math.floor(numberValue(input && input.value));
    const limit = safetyCapLimit();
    return Math.min(limit, Math.max(1, raw || Math.min(DEFAULT_CAP, limit)));
  }

  function startIndexLimit() {
    return validUniqueCount() > 0 ? validUniqueCount() : 1;
  }

  function startIndex() {
    const input = $('ajStartIndex');
    const raw = Math.floor(numberValue(input && input.value));
    return Math.min(startIndexLimit(), Math.max(1, raw || 1));
  }

  function syncStartIndexInput() {
    const input = $('ajStartIndex');
    if (!input) return;
    const count = validUniqueCount();
    input.min = '1';
    input.max = String(count > 0 ? count : 5000);
    if (!count || input.value === '') return;
    const raw = Number(input.value);
    if (!Number.isFinite(raw)) return;
    input.value = String(Math.min(count, Math.max(1, Math.floor(raw))));
  }

  function batchItems() {
    if (!state.preview) return [];
    const start = startIndex() - 1;
    return state.preview.validItems.slice(start, start + safetyCap());
  }

  function syncSafetyCapInput() {
    const input = $('ajSafetyCap');
    if (!input) return;
    const count = validUniqueCount();
    input.min = '1';
    input.max = String(count > 0 ? count : 5000);
    if (!count || input.value === '') return;
    const raw = Number(input.value);
    if (!Number.isFinite(raw)) return;
    input.value = String(Math.min(count, Math.max(1, Math.floor(raw))));
  }

  function setSafetyCap(value) {
    const input = $('ajSafetyCap');
    if (!input) return;
    const limit = safetyCapLimit();
    input.value = String(Math.min(limit, Math.max(1, Math.floor(Number(value) || 1))));
    renderEstimate();
    updateButtons();
  }

  function cooldownSeconds() {
    const input = $('ajCooldownSeconds');
    const raw = Math.floor(numberValue(input && input.value));
    return Math.min(3600, Math.max(MIN_COOLDOWN_SECONDS, raw || DEFAULT_COOLDOWN_SECONDS));
  }

  function batchCount() {
    return batchItems().length;
  }

  function formatDuration(seconds) {
    const totalSeconds = Math.max(0, Math.ceil(Number(seconds) || 0));
    if (totalSeconds < 60) return `${totalSeconds} sec`;
    const minutes = Math.floor(totalSeconds / 60);
    const remainingSeconds = totalSeconds % 60;
    if (minutes < 60) return remainingSeconds ? `${minutes} min ${remainingSeconds} sec` : `${minutes} min`;
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;
    return remainingMinutes ? `${hours} hr ${remainingMinutes} min` : `${hours} hr`;
  }

  function updateCurrentGroupDisplay() {
    const remainingMs = Math.max(0, state.cooldownUntil - Date.now());
    if (remainingMs > 0) {
      text('ajCurrentItem', `Cooldown per Group: ${formatDuration(Math.ceil(remainingMs / 1000))} remaining`);
      return;
    }
    text('ajCurrentItem', state.currentLabel || 'No current Group.');
  }

  function clearCooldownCountdown() {
    if (state.cooldownTimer) window.clearInterval(state.cooldownTimer);
    state.cooldownTimer = null;
    state.cooldownUntil = 0;
  }

  function setCooldownCountdown(until) {
    clearCooldownCountdown();
    const timestamp = Number(until) || 0;
    if (timestamp <= Date.now()) {
      updateCurrentGroupDisplay();
      return;
    }
    state.cooldownUntil = timestamp;
    updateCurrentGroupDisplay();
    state.cooldownTimer = window.setInterval(() => {
      if (Date.now() >= state.cooldownUntil) {
        clearCooldownCountdown();
      }
      updateCurrentGroupDisplay();
    }, 250);
  }

  function elapsedSecondsFor(run, task, status) {
    const startedAt = Date.parse(run?.startedAt || task?.startedAt || '');
    if (!Number.isFinite(startedAt)) return 0;
    const terminal = TERMINAL_STATES.has(String(status || '').toLowerCase());
    const paused = String(status || '').toLowerCase() === 'paused';
    const endAt = terminal
      ? Date.parse(run?.completedAt || task?.finishedAt || '') || Date.now()
      : paused
        ? Date.parse(run?.pausedAt || '') || Date.now()
        : Date.now();
    return Math.max(0, Math.ceil((endAt - startedAt) / 1000));
  }

  function refreshElapsedTime() {
    const status = String(state.run?.status || state.task?.status || '').toLowerCase();
    text('ajElapsedTime', `Elapsed: ${formatDuration(elapsedSecondsFor(state.run, state.task, status))}`);
  }

  function syncElapsedTimer(status, task) {
    if (state.elapsedTimer) window.clearInterval(state.elapsedTimer);
    state.elapsedTimer = null;
    state.task = task || state.task;
    refreshElapsedTime();
    const normalizedStatus = String(status || '').toLowerCase();
    if (normalizedStatus === 'running' && !TERMINAL_STATES.has(normalizedStatus)) {
      state.elapsedTimer = window.setInterval(refreshElapsedTime, 1000);
    }
  }

  function estimateSeconds(count, cooldown) {
    if (!count) return 0;
    const minimumCooldownWait = Math.max(0, count - 1) * cooldown;
    return count * ESTIMATED_PROCESSING_SECONDS_PER_GROUP + minimumCooldownWait;
  }

  function renderEstimate(estimatedSeconds) {
    syncSafetyCapInput();
    const count = batchCount();
    const cooldown = cooldownSeconds();
    const fallbackEstimate = estimateSeconds(count, cooldown);
    const serverEstimate = Number(estimatedSeconds);
    const totalEstimate = Number.isFinite(serverEstimate) && serverEstimate > 0 ? serverEstimate : fallbackEstimate;
    if (!count) {
      text('ajEstimateTime', 'Not available');
      text('ajEstimateNote', 'Import a file to calculate the valid batch estimate.');
      return;
    }
    const minimumCooldownWait = Math.max(0, count - 1) * cooldown;
    text('ajEstimateTime', `About ${formatDuration(totalEstimate)}`);
    text('ajEstimateNote', `Based on ${count} valid Group${count === 1 ? '' : 's'}, ${cooldown}s cooldown, and an app estimate of ${ESTIMATED_PROCESSING_SECONDS_PER_GROUP}s processing per Group. Minimum cooldown wait: ${formatDuration(minimumCooldownWait)}. Estimate only — Facebook timing is not guaranteed.`);
  }

  function updateButtons() {
    const hasPreview = Boolean(state.preview && state.preview.validItems.length);
    const runStatus = String(state.run?.status || '').toLowerCase();
    const taskStatus = String(state.task?.status || '').toLowerCase();
    const active = state.starting || Boolean(state.runId && state.run && !TERMINAL_STATES.has(runStatus) && !TERMINAL_STATES.has(taskStatus));
    const taskCanPause = !taskStatus || taskStatus === 'running';
    const taskCanResume = !taskStatus || taskStatus === 'paused';
    const setDisabled = (selector, disabled) => document.querySelectorAll(selector).forEach(node => { node.disabled = disabled; });
    const setupLocked = active;
    ['#ajAccountSelect', '#ajFileInput', '#ajSafetyCap', '#ajStartIndex', '#ajSkipPrivateGroup', '#ajCooldownSeconds', '[data-aj-action="choose-file"]']
      .forEach(selector => setDisabled(selector, setupLocked));
    const setupLockNote = $('ajSetupLockNote');
    if (setupLockNote) setupLockNote.hidden = !setupLocked;
    setDisabled('[data-aj-action="start-confirm"]', !hasPreview || !state.selectedAccountId || active);
    setDisabled('[data-aj-action="clear"]', !state.preview && !state.runId || active);
    setDisabled('[data-aj-action="pause-run"]', !active || runStatus !== 'running' || !taskCanPause);
    setDisabled('[data-aj-action="resume-run"]', !active || runStatus !== 'paused' || !taskCanResume);
    setDisabled('[data-aj-action="cancel-run"]', !active);
    setDisabled('[data-aj-action="export-run"]', !state.runId || state.exporting);
    const hasPending = Boolean(document.querySelector('#ajPendingBody input[type="checkbox"]:checked'));
    setDisabled('[data-aj-action="approve-pending"]', !state.runId || !hasPending || !active);
    setDisabled('[data-aj-action="set-safety-cap-min"]', !hasPreview || active);
    setDisabled('[data-aj-action="set-safety-cap-max"]', !hasPreview || active);
    const accountSelect = $('ajAccountSelect');
    if (accountSelect && state.runId) accountSelect.disabled = active;
  }

  function openConfirm() {
    if (!state.selectedAccountId) { setError('Choose a saved Facebook account before starting.'); return; }
    if (!state.preview || !state.preview.validItems.length) { setError('Import a file with at least one valid unique Facebook Group link first.'); return; }
    const account = selectedAccount();
    const summary = $('ajConfirmSummary');
    if (!summary) return;
    const entries = [
      ['Account', account ? accountName(account) : 'Selected saved account'],
      ['Email', account && account.email ? maskEmail(account.email) : 'Not displayed'],
      ['File', state.preview.sourceFilename || state.file && state.file.name || 'Imported file'],
      ['Valid unique links', state.preview.validCount],
      ['Start from Group #', startIndex()],
      ['This batch', batchCount()],
      ['Duplicates', state.preview.duplicateCount],
      ['Invalid / rejected', state.preview.invalidCount],
      ['Safety cap', safetyCap()],
      ['Skip private groups', $('ajSkipPrivateGroup')?.checked ? 'Yes' : 'No'],
      ['Cooldown', `${cooldownSeconds()} seconds`],
      ['Estimated completion', `About ${formatDuration(estimateSeconds(batchCount(), cooldownSeconds()))} (estimate only)`]
    ];
    summary.replaceChildren();
    entries.forEach(([label, value]) => {
      const dt = document.createElement('dt');
      dt.textContent = label;
      const dd = document.createElement('dd');
      dd.textContent = String(value);
      summary.append(dt, dd);
    });
    const modal = $('ajConfirmModal');
    if (modal) { modal.hidden = false; modal.querySelector('[data-aj-action="confirm-start"]')?.focus(); }
  }

  function closeConfirm() { const modal = $('ajConfirmModal'); if (modal) modal.hidden = true; }

  async function startRun() {
    closeConfirm();
    if (!state.preview || !state.selectedAccountId) return;
    const items = batchItems();
    state.starting = true;
    setBusy(true);
    updateButtons();
    setError('');
    setNotice('Starting the confirmed Auto Join task.');
    try {
      const payload = await requestJson('/auto-join-groups/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          previewId: state.preview.previewId || undefined,
          accountId: state.selectedAccountId,
          itemIds: items.map(item => item.itemId),
          safetyCap: safetyCap(),
          startIndex: startIndex(),
          skipPrivateGroup: Boolean($('ajSkipPrivateGroup')?.checked),
          cooldownSeconds: cooldownSeconds()
        })
      });
      state.runId = String(payload.runId || payload.run?.id || '');
      state.taskId = String(payload.taskId || payload.task?.id || '');
      state.run = payload.run || { status: payload.status || 'running', taskId: state.taskId, totalItems: payload.acceptedCount || items.length };
      persistPageState();
      if (!state.runId) throw new Error('The start response did not include runId.');
      renderRun(payload);
      updateButtons();
      startPolling();
      if (typeof showToast === 'function') showToast('Auto Join task started', 'ok');
    } catch (error) {
      setError(`Unable to start Auto Join: ${error.message}`);
      state.starting = false;
      updateButtons();
    } finally {
      setBusy(false);
      state.starting = false;
      updateButtons();
    }
  }

  function normalizeResult(raw, index) {
    const item = raw && typeof raw === 'object' ? raw : {};
    return {
      itemId: String(item.itemId || item.id || `result-${index + 1}`),
      sourceNo: item.sourceNo ?? item.sourceNumber ?? item.number ?? item.no ?? null,
      url: String(item.normalizedUrl || item.url || item.link || ''),
      groupName: String(item.groupName || item.groupIdentity || item.name || ''),
      source: [item.sourceWorksheet || item.worksheet || item.sheet, item.sourceCell || item.cell].filter(Boolean).join(' · '),
      state: String(item.state || item.status || 'unknown'),
      action: String(item.action || '—'),
      message: String(item.message || item.error || item.reason || ''),
      checkedAt: String(item.checkedAt || item.updatedAt || '')
    };
  }

  function runItems(runPayload) {
    const root = runPayload && runPayload.run && typeof runPayload.run === 'object' ? runPayload.run : (runPayload || {});
    return asArray(root.items || root.results || runPayload && runPayload.items).map(normalizeResult);
  }

  function summaryFrom(runPayload) {
    const root = runPayload && runPayload.run && typeof runPayload.run === 'object' ? runPayload.run : (runPayload || {});
    const source = root.reconciliation || root.summary || root.counts || root;
    return {
      accepted: numberValue(source.acceptedUnique ?? source.acceptedCount ?? root.acceptedCount),
      processed: numberValue(source.processedCount ?? source.processed ?? root.processedCount),
      notProcessed: numberValue(source.notProcessedCount ?? source.notProcessed ?? root.notProcessedCount),
      joined: numberValue(source.joinedCount ?? source.joined ?? root.joinedCount),
      alreadyJoined: numberValue(source.alreadyJoinedCount ?? source.alreadyJoined ?? root.alreadyJoinedCount),
      approvalPending: numberValue(source.approvalPendingCount ?? source.approvalPending ?? source.approval_required ?? root.approvalPendingCount),
      notFound: numberValue(source.notFoundCount ?? source.notFound ?? root.notFoundCount),
      failed: numberValue(source.failedCount ?? source.failed ?? root.failedCount) + numberValue(source.cancelledCount ?? source.cancelled ?? root.cancelledCount),
      ok: source.ok === undefined ? null : Boolean(source.ok),
      message: String(source.message || root.lastError || '')
    };
  }

  function renderResults(items) {
    const tbody = $('ajResultBody');
    if (!tbody) return;
    text('ajResultMeta', items.length ? `${items.length} result${items.length === 1 ? '' : 's'} recorded` : 'No results yet.');
    if (!items.length) { appendEmpty(tbody, 6, 'No run results yet.'); return; }
    tbody.replaceChildren();
    const runRoot = state.run && typeof state.run === 'object' ? state.run : {};
    const startIndex = Math.max(1, numberValue(runRoot.startIndex) || 1);
    items.forEach((item, index) => {
      const row = document.createElement('tr');
      const sourceNo = Number(item.sourceNo);
      const checkpoint = String(item.state || '').toLowerCase() === 'checkpoint';
      const action = checkpoint ? 'paused' : item.action;
      const message = checkpoint && /^Auto Join stopped: checkpoint$/i.test(item.message)
        ? 'Checkpoint detected; run paused for manual review'
        : item.message;
      appendCell(row, Number.isSafeInteger(sourceNo) && sourceNo > 0 ? sourceNo : startIndex + index);
      const stateCell = appendCell(row, statusLabel(item.state));
      stateCell.className = `aj-result-${statusClass(item.state).replace('aj-status-', '')}`;
      appendCell(row, item.groupName || item.url || '—');
      appendCell(row, action || '—');
      appendCell(row, message || '—');
      appendCell(row, item.checkedAt || '—');
      tbody.appendChild(row);
    });
  }

  function isFailureResult(item) {
    const normalized = String(item.state || '').toLowerCase();
    return FAILURE_STATES.has(normalized) || normalized.includes('fail');
  }

  function renderFailureLog(items, payload) {
    const tbody = $('ajFailureBody');
    if (!tbody) return;
    const root = payload && payload.run && typeof payload.run === 'object' ? payload.run : (payload || {});
    const persistedLogs = asArray(root.failureLogs).map((entry, index) => normalizeResult({
      itemId: entry.itemId || entry.id || `failure-${index + 1}`,
      normalizedUrl: entry.normalizedUrl,
      groupIdentity: entry.groupIdentity,
      state: entry.state,
      action: 'stopped',
      message: entry.message || entry.reason,
      checkedAt: entry.createdAt
    }, index));
    const failures = persistedLogs.length ? persistedLogs : items.filter(isFailureResult);
    const runStatus = String(root.status || payload && payload.status || '').toLowerCase();
    const runError = String(root.lastError || payload && payload.lastError || '').trim();
    if (!failures.length && runError && FAILURE_STATES.has(runStatus)) {
      failures.push({ itemId: 'run', checkedAt: root.completedAt || root.updatedAt || '', groupName: 'Auto Join run', state: runStatus, action: 'stopped', message: runError });
    }
    text('ajFailureMeta', `${failures.length} failure${failures.length === 1 ? '' : 's'}`);
    if (!failures.length) { appendEmpty(tbody, 5, 'No failure records yet.'); return; }
    tbody.replaceChildren();
    failures.forEach(item => {
      const row = document.createElement('tr');
      appendCell(row, item.checkedAt || '—');
      appendCell(row, item.groupName || item.url || '—');
      const stateCell = appendCell(row, statusLabel(item.state));
      stateCell.className = 'aj-result-danger';
      appendCell(row, item.action || '—');
      appendCell(row, item.message || 'Failure recorded without a message.');
      tbody.appendChild(row);
    });
  }

  function renderPending(items) {
    const tbody = $('ajPendingBody');
    if (!tbody) return;
    const pending = items.filter(item => PENDING_STATES.has(item.state.toLowerCase()));
    if (!pending.length) { appendEmpty(tbody, 5, 'No pending approval items.'); updateButtons(); return; }
    tbody.replaceChildren();
    pending.forEach(item => {
      const row = document.createElement('tr');
      const selectCell = document.createElement('td');
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.dataset.itemId = item.itemId;
      checkbox.setAttribute('aria-label', `Select ${item.groupName || item.url || 'pending group'}`);
      selectCell.appendChild(checkbox);
      row.appendChild(selectCell);
      appendCell(row, item.groupName || item.url || '—');
      appendCell(row, item.source || '—');
      appendCell(row, statusLabel(item.state));
      appendCell(row, item.message || 'Manual approval action required.');
      tbody.appendChild(row);
    });
    updateButtons();
  }

  function renderReconciliation(payload) {
    const summary = summaryFrom(payload);
    document.querySelectorAll('[data-aj-final-count]').forEach(node => {
      node.textContent = String(summary[node.dataset.ajFinalCount] || 0);
    });
    const status = payload && payload.reconciliation && payload.reconciliation.ok !== undefined
      ? payload.reconciliation.ok ? 'reconciled' : 'data error'
      : summary.ok === true ? 'reconciled' : summary.ok === false ? 'data error' : 'waiting';
    setStatusChip('ajReconciliationStatus', status, 'Waiting');
    const expected = summary.accepted;
    const actual = summary.processed + summary.notProcessed;
    const message = summary.ok === false
      ? summary.message || 'Data reconciliation error: the run totals do not reconcile.'
      : expected && expected !== actual
        ? `Data reconciliation error: ${actual} accounted for, expected ${expected}.`
        : summary.message || (expected ? 'Counts reconcile for the current run.' : 'A final summary will appear after a run is completed, cancelled or stopped.');
    text('ajReconciliationMessage', message);
  }

  function openCompletionModal(payload, status) {
    const modal = $('ajCompletionModal');
    const summary = $('ajCompletionSummary');
    if (!modal || !summary) return;
    const counts = summaryFrom(payload);
    const run = payload && payload.run && typeof payload.run === 'object' ? payload.run : (payload || {});
    const task = payload && payload.task && typeof payload.task === 'object' ? payload.task : {};
    const completed = status === 'completed';
    text('ajCompletionTitle', completed ? 'Auto Join completed' : 'Auto Join stopped');
    text('ajCompletionMessage', completed
      ? 'The Auto Join run has finished. Review the item results and failure log below.'
      : `The Auto Join run ended with status: ${statusLabel(status)}. Review the failure log before starting another run.`);
    const entries = [
      ['Status', statusLabel(status)],
      ['Processed', `${counts.processed} / ${counts.accepted}`],
      ['Joined', counts.joined],
      ['Already joined', counts.alreadyJoined],
      ['Approval pending', counts.approvalPending],
      ['Failed / cancelled', counts.failed],
      ['Not processed', counts.notProcessed],
      ['Elapsed', formatDuration(elapsedSecondsFor(run, task, status))],
    ];
    summary.replaceChildren();
    entries.forEach(([label, value]) => {
      const dt = document.createElement('dt');
      dt.textContent = label;
      const dd = document.createElement('dd');
      dd.textContent = String(value);
      summary.append(dt, dd);
    });
    modal.hidden = false;
    modal.querySelector('[data-aj-action="close-completion"]')?.focus();
  }

  function closeCompletionModal() {
    const modal = $('ajCompletionModal');
    if (modal) modal.hidden = true;
  }

  function openPauseModal(payload) {
    const modal = $('ajPauseModal');
    const summary = $('ajPauseSummary');
    if (!modal || !summary) return;
    const root = payload && payload.run && typeof payload.run === 'object' ? payload.run : (payload || {});
    const task = payload && payload.task && typeof payload.task === 'object' ? payload.task : {};
    const counts = summaryFrom(payload);
    text('ajPauseMessage', String(root.lastError || task.message || 'The Auto Join run is paused.'));
    const entries = [
      ['Processed', `${counts.processed} / ${counts.accepted}`],
      ['Joined', counts.joined],
      ['Failed / cancelled', counts.failed],
      ['Abnormal tabs', `${numberValue(root.abnormalTabCount ?? task.abnormalTabCount)} / ${numberValue(root.abnormalTabLimit ?? task.abnormalTabLimit) || 5}`],
    ];
    summary.replaceChildren();
    entries.forEach(([label, value]) => {
      const dt = document.createElement('dt');
      dt.textContent = label;
      const dd = document.createElement('dd');
      dd.textContent = String(value);
      summary.append(dt, dd);
    });
    const taskStatus = String(state.task?.status || task.status || '').toLowerCase();
    const canResume = String(state.run?.status || '').toLowerCase() === 'paused' && (!taskStatus || taskStatus === 'paused');
    const resumeButton = modal.querySelector('[data-aj-action="resume-from-pause"]');
    if (resumeButton) resumeButton.disabled = !canResume;
    modal.hidden = false;
    modal.querySelector('[data-aj-action="close-pause"]')?.focus();
  }

  function closePauseModal() {
    const modal = $('ajPauseModal');
    if (modal) modal.hidden = true;
  }

  function renderRun(payload) {
    const root = payload && payload.run && typeof payload.run === 'object' ? payload.run : (payload || {});
    const taskRoot = payload && payload.task && typeof payload.task === 'object' ? payload.task : {};
    const previousStatus = String(state.run?.status || '').toLowerCase();
    const rootStatus = String(root.status || payload && payload.status || 'unknown').toLowerCase();
    const taskStatus = String(taskRoot.status || '').toLowerCase();
    const status = TERMINAL_STATES.has(taskStatus) && !TERMINAL_STATES.has(rootStatus) ? taskStatus : rootStatus;
    state.run = { ...state.run, ...root, ...(status !== rootStatus ? { status } : {}) };
    state.taskId = String(root.taskId || payload && payload.taskId || state.taskId || '');
    const total = numberValue(root.totalItems ?? root.acceptedCount ?? (payload && payload.acceptedCount));
    const processed = numberValue(root.processedCount ?? root.processed ?? (payload && payload.processedCount));
    const current = root.currentItem || root.current || (payload && payload.currentItem) || taskRoot.currentItem;
    state.currentLabel = current && typeof current === 'object'
      ? `${current.number ? `Group #${current.number}: ` : ''}${current.groupName || current.url || current.label || 'Current Group is being checked.'}`
      : String(current || '');
    const cooldownUntil = Number(root.cooldownUntil || taskRoot.cooldownUntil || (payload && payload.cooldownUntil) || 0);
    const runtimeTask = taskRoot.status ? taskRoot : state.task;
    const progress = total ? Math.min(100, Math.round(processed / total * 100)) : 0;
    setStatusChip('ajRunStatus', status, 'Not started');
    text('ajProgressLabel', status === 'unknown' ? 'No active run' : statusLabel(status));
    text('ajProgressCount', `${processed} / ${total}`);
    text('ajAbnormalTabs', `Abnormal tabs: ${numberValue(root.abnormalTabCount ?? taskRoot.abnormalTabCount)} / ${numberValue(root.abnormalTabLimit ?? taskRoot.abnormalTabLimit) || 5}`);
    if (cooldownUntil > Date.now()) setCooldownCountdown(cooldownUntil);
    else { clearCooldownCountdown(); updateCurrentGroupDisplay(); }
    const bar = $('ajProgressBar');
    const track = document.querySelector('.aj-progress-track');
    if (bar) bar.style.width = `${progress}%`;
    if (track) { track.setAttribute('aria-valuemax', String(total)); track.setAttribute('aria-valuenow', String(processed)); }
    const items = runItems(payload);
    renderResults(items);
    renderFailureLog(items, payload);
    renderPending(items);
    renderEstimate(root.estimatedSeconds ?? (payload && payload.estimatedSeconds));
    renderReconciliation(payload);
    syncElapsedTimer(status, runtimeTask);
    updateButtons();
    persistPageState();
    const pauseMarker = `${state.runId}:paused:${root.pausedAt || taskRoot.pausedAt || 'active'}`;
    if (status === 'paused' && state.runId && state.pauseNotifiedKey !== pauseMarker) {
      state.pauseNotifiedKey = pauseMarker;
      openPauseModal(payload);
    }
    if (TERMINAL_STATES.has(status) && state.runId && state.completionNotifiedRunId !== state.runId && (!TERMINAL_STATES.has(previousStatus) || previousStatus !== status)) {
      state.completionNotifiedRunId = state.runId;
      openCompletionModal(payload, status);
    }
  }

  async function loadRun() {
    if (!state.runId) return;
    const payload = await requestJson(`/auto-join-groups/runs/${encodeURIComponent(state.runId)}`);
    renderRun(payload);
    if (state.taskId) await loadTask();
    const runStatus = String((payload.run || payload).status || '').toLowerCase();
    const taskStatus = String(payload.task?.status || '').toLowerCase();
    if (TERMINAL_STATES.has(runStatus) || TERMINAL_STATES.has(taskStatus)) stopPolling();
  }

  async function loadTask() {
    if (!state.taskId) return;
    const payload = await requestJson(`/tasks/${encodeURIComponent(state.taskId)}`);
    state.task = payload.task || payload;
    const taskStatus = String(state.task.status || '').toLowerCase();
    if (state.task.progress && !state.run) renderRun({ status: taskStatus, ...state.task });
  }

  async function pollOnce() {
    if (!state.runId || state.pollInFlight) return;
    state.pollInFlight = true;
    try { await loadRun(); } catch (error) { setError(`Unable to refresh Auto Join progress: ${error.message}`); }
    finally { state.pollInFlight = false; updateButtons(); }
  }

  function startPolling() {
    stopPolling();
    pollOnce();
    state.pollTimer = window.setInterval(pollOnce, 2500);
  }

  function stopPolling() {
    if (state.pollTimer) window.clearInterval(state.pollTimer);
    state.pollTimer = null;
  }

  async function controlRun(action) {
    if (!state.runId) return;
    const runStatus = String(state.run?.status || '').toLowerCase();
    const taskStatus = String(state.task?.status || '').toLowerCase();
    if (action === 'resume' && (runStatus !== 'paused' || (taskStatus && taskStatus !== 'paused'))) {
      setNotice('Resume is available only after the run and its task are both paused.');
      updateButtons();
      return;
    }
    if (action === 'resume') closePauseModal();
    try {
      const payload = await requestJson(`/auto-join-groups/runs/${encodeURIComponent(state.runId)}/${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      renderRun(payload);
      await pollOnce();
      if (typeof showToast === 'function') showToast(`${statusLabel(action)} requested`, 'ok');
    } catch (error) { setError(`Unable to ${action} the run: ${error.message}`); }
  }

  async function exportRun() {
    if (!state.runId || state.exporting) return;
    state.exporting = true;
    updateButtons();
    setNotice('Preparing the Auto Join CSV report.');
    try {
      const response = await fetch(`${API_PREFIX}runs/${encodeURIComponent(state.runId)}/export.csv`, {
        headers: { Accept: 'text/csv' },
      });
      if (!response.ok) {
        let message = `HTTP ${response.status}`;
        try {
          const payload = await response.json();
          message = String(payload.error || payload.message || message);
        } catch (_) {}
        throw new Error(message);
      }
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `auto-join-run-${state.runId}.csv`;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
      setNotice('CSV report download started.');
    } catch (error) {
      setError(`Unable to download the Auto Join CSV report: ${error.message}`);
    } finally {
      state.exporting = false;
      updateButtons();
    }
  }

  async function approvePending() {
    if (!state.runId) return;
    const itemIds = [...document.querySelectorAll('#ajPendingBody input[type="checkbox"]:checked')].map(input => String(input.dataset.itemId || '')).filter(Boolean);
    if (!itemIds.length) return;
    try {
      const payload = await requestJson(`/auto-join-groups/runs/${encodeURIComponent(state.runId)}/approve-pending`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ itemIds }) });
      renderRun(payload);
      await pollOnce();
    } catch (error) { setError(`Unable to continue the selected pending items: ${error.message}`); }
  }

  function clearPage() {
    const active = state.starting || (state.run && !TERMINAL_STATES.has(String(state.run.status || '').toLowerCase()));
    if (active) return;
    stopPolling();
    clearCooldownCountdown();
    if (state.elapsedTimer) window.clearInterval(state.elapsedTimer);
    state.elapsedTimer = null;
    state.file = null;
    state.preview = null;
    state.runId = '';
    state.taskId = '';
    state.run = null;
    state.task = null;
    state.currentLabel = '';
    state.completionNotifiedRunId = '';
    state.pauseNotifiedKey = '';
    state.starting = false;
    state.exporting = false;
    const input = $('ajFileInput');
    if (input) input.value = '';
    if ($('ajSafetyCap')) $('ajSafetyCap').value = '20';
    if ($('ajStartIndex')) $('ajStartIndex').value = '1';
    if ($('ajCooldownSeconds')) $('ajCooldownSeconds').value = String(DEFAULT_COOLDOWN_SECONDS);
    if ($('ajSkipPrivateGroup')) $('ajSkipPrivateGroup').checked = true;
    text('ajFileName', 'No file selected');
    text('ajProgressLabel', 'No active run');
    text('ajProgressCount', '0 / 0');
    text('ajAbnormalTabs', 'Abnormal tabs: 0 / 5');
    text('ajElapsedTime', 'Elapsed: 0 sec');
    text('ajCurrentItem', 'The current Group will appear here after a confirmed start.');
    const bar = $('ajProgressBar');
    const track = document.querySelector('.aj-progress-track');
    if (bar) bar.style.width = '0%';
    if (track) { track.setAttribute('aria-valuemax', '0'); track.setAttribute('aria-valuenow', '0'); }
    setStatusChip('ajRunStatus', '', 'Not started');
    renderPreview();
    renderResults([]);
    renderFailureLog([], {});
    renderPending([]);
    renderReconciliation({});
    closeConfirm();
    closeCompletionModal();
    closePauseModal();
    try { pageStorage()?.removeItem(PAGE_STATE_KEY); } catch (_) {}
    renderAccounts();
    setError('');
    setNotice('Auto Join page cleared. Existing run history and Facebook memberships were not deleted.');
    updateButtons();
  }

  function handleClick(event) {
    const button = event.target.closest('[data-aj-action]');
    if (!button || button.disabled) return;
    const action = button.dataset.ajAction;
    if (action === 'choose-file') $('ajFileInput')?.click();
    else if (action === 'scroll-top') window.scrollTo({ top: 0, behavior: 'smooth' });
    else if (action === 'scroll-bottom') window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' });
    else if (action === 'set-safety-cap-min') setSafetyCap(minimumSafetyCap());
    else if (action === 'set-safety-cap-max') setSafetyCap(validUniqueCount());
    else if (action === 'start-confirm') openConfirm();
    else if (action === 'close-confirm') closeConfirm();
    else if (action === 'confirm-start') startRun();
    else if (action === 'clear' || action === 'clear-preview') clearPage();
    else if (action === 'pause-run') controlRun('pause');
    else if (action === 'resume-run') controlRun('resume');
    else if (action === 'cancel-run') controlRun('cancel');
    else if (action === 'export-run') exportRun();
    else if (action === 'approve-pending') approvePending();
    else if (action === 'close-completion') closeCompletionModal();
    else if (action === 'close-pause') closePauseModal();
    else if (action === 'resume-from-pause') { closePauseModal(); controlRun('resume'); }
  }

  function setPageTitle() {
    const title = $('pageTitle');
    if (!title || typeof icon !== 'function') return;
    title.replaceChildren();
    title.insertAdjacentHTML('beforeend', icon('users', 16));
    title.appendChild(document.createTextNode(' Auto Join Groups'));
  }

  function init() {
    setPageTitle();
    window.addEventListener('pagehide', persistPageState);
    document.addEventListener('click', handleClick);
    $('ajFileInput')?.addEventListener('change', event => importFile(event.target.files && event.target.files[0]));
    $('ajAccountSelect')?.addEventListener('change', event => {
      state.selectedAccountId = String(event.target.value || '');
      setError('');
      persistPageState();
      updateButtons();
    });
    $('ajSafetyCap')?.addEventListener('input', () => { syncSafetyCapInput(); renderEstimate(); persistPageState(); updateButtons(); });
    $('ajSafetyCap')?.addEventListener('change', () => { syncSafetyCapInput(); renderEstimate(); persistPageState(); updateButtons(); });
    $('ajStartIndex')?.addEventListener('input', () => { syncStartIndexInput(); renderEstimate(); persistPageState(); updateButtons(); });
    $('ajStartIndex')?.addEventListener('change', () => { syncStartIndexInput(); renderEstimate(); persistPageState(); updateButtons(); });
    $('ajCooldownSeconds')?.addEventListener('input', () => { renderEstimate(); persistPageState(); });
    $('ajSkipPrivateGroup')?.addEventListener('change', () => { persistPageState(); updateButtons(); });
    $('ajPendingBody')?.addEventListener('change', updateButtons);
    $('ajConfirmModal')?.addEventListener('click', event => { if (event.target === $('ajConfirmModal')) closeConfirm(); });
    $('ajCompletionModal')?.addEventListener('click', event => { if (event.target === $('ajCompletionModal')) closeCompletionModal(); });
    $('ajPauseModal')?.addEventListener('click', event => { if (event.target === $('ajPauseModal')) closePauseModal(); });
    if (typeof subscribeAppState === 'function') {
      state.unsubscribe = subscribeAppState(event => {
        if (!event || event.type === 'auto-join-groups' || event.runId === state.runId || event.taskId === state.taskId) pollOnce();
      });
    }
    restorePageState();
    renderPreview();
    updateButtons();
    loadAccounts();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
