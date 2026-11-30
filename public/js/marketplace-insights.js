// [RULE: marketplace.insights]
(function () {
  'use strict';

  const model = { accounts: [], windows: [], selected: new Set(), results: [], days: 7, busy: false, mounted: false, backendReady: false };
  const metricKeys = ['listingClicks', 'listingSaves', 'listingShares', 'marketplaceFollowers'];
  const metricLabels = { listingClicks: 'clicks', listingSaves: 'saves', listingShares: 'shares', marketplaceFollowers: 'followers' };
  const statusKeys = ['fetched', 'partial', 'unavailable', 'failed', 'busy', 'login_required', 'checkpoint'];
  const copy = {
    noAccounts:'No saved accounts are available.', accountReady:'Account Window ready', windowMissing:'Account Window not configured',
    combinedObserved:'Combined values from available accounts', clicks:'Clicks on listings', saves:'Listing saves', shares:'Listing shares', followers:'Marketplace followers',
    fetched:'Fetched', partial:'Partially available', unavailable:'Unavailable', failed:'Failed', busy:'Account busy', login_required:'Login required', checkpoint:'Verification required',
    notRead:'Not available', chartTitle:'{metric} by account', complete:'Insights fetched for {count} account(s).',
    periodLabel:'Period: Last {days} days', exportPdf:'Export PDF',
    partialResult:'Fetched insights for {count} account(s); some values or accounts are unavailable.', noneFetched:'No metrics could be read. Check each account status below.',
    accountsLoading:'Loading accounts…', accountsError:'Accounts could not be loaded. Refresh to try again.', choosePrompt:'Choose accounts to begin.',
    selectRequired:'Select at least one account.', fetching:'Fetching selected accounts…', fetch:'Fetch selected accounts', backendRestart:'Restart the local server to activate Marketplace Insights fetching.', errorGeneric:'Marketplace Insights could not be read.',
    errorNotFound:'Saved account not found.', errorWindow:'Configure and enable this account Window first.',
    errorLogin:'Log in to Facebook manually in this account Window, then fetch again.',
    errorCheckpoint:'Complete Facebook verification manually in this account Window, then fetch again.',
    errorSelector:'The Facebook Insights date selector was not found.', errorPeriod:'Facebook did not offer this period.',
    errorPageNotReady:'Facebook Marketplace Insights did not finish loading. Reopen the account Window and fetch again.',
    errorBusy:'This account Window is busy with another task.', errorRead:'Facebook opened Insights, but the metric values could not be read from the visible page.'
  };
  const $ = id => document.getElementById(id);
  const t = (key, vars) => String(copy[key] || key).replace(/\{(\w+)\}/g, (_, name) => String(vars?.[name] ?? ''));
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

  function accountLabel(account) {
    return String(account.fbName || account.name || account.email || account.id || '').trim() || 'Unnamed account';
  }

  function renderSelectedCount() {
    const count = $('miSelectedCount');
    if (count) count.textContent = String(model.selected.size);
    const fetch = $('miFetch');
    if (fetch) fetch.disabled = model.busy || !model.selected.size || !model.backendReady;
  }

  function windowFor(id) { return model.windows.find(item => String(item.accountId) === String(id)); }

  function renderAccounts() {
    const root = $('miAccountList');
    if (!root) return;
    if (!model.accounts.length) {
      root.innerHTML = '<div class="mi-empty">' + escapeHtml(t('noAccounts')) + '</div>';
      renderSelectedCount();
      return;
    }
    root.innerHTML = model.accounts.map(account => {
      const id = String(account.id);
      const win = windowFor(id);
      const configured = !!(win && win.enabled !== false && win.profileConfigured !== false);
      const label = accountLabel(account);
      const initials = [...label].slice(0, 1).join('').toUpperCase();
      return '<label class="mi-account-option' + (model.selected.has(id) ? ' is-selected' : '') + '">' +
        '<input type="checkbox" data-mi-account="' + escapeHtml(id) + '"' + (model.selected.has(id) ? ' checked' : '') + '>' +
        '<span class="mi-avatar" aria-hidden="true">' + escapeHtml(initials) + '</span>' +
        '<span class="mi-account-copy"><b>' + escapeHtml(label) + '</b><small>' + escapeHtml(configured ? t('accountReady') : t('windowMissing')) + '</small></span>' +
        '<span class="mi-account-mark" aria-hidden="true">✓</span></label>';
    }).join('');
    renderSelectedCount();
  }

  function setState(message, error) {
    const state = $('miState');
    if (!state) return;
    state.textContent = message;
    state.classList.toggle('is-error', !!error);
  }

  function formatNumber(value) {
    return Number.isFinite(value) ? new Intl.NumberFormat('en-US').format(value) : '—';
  }

  function formatTime(value) {
    const date = new Date(value || '');
    return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
  }

  function metricValue(result, key) {
    const value = result?.metrics?.[key];
    return Number.isFinite(value) ? value : null;
  }

  function observedMetricCount(result) {
    return metricKeys.reduce((count, key) => count + (Number.isFinite(metricValue(result, key)) ? 1 : 0), 0);
  }

  function observedMetricTotal(result) {
    return metricKeys.reduce((total, key) => total + (metricValue(result, key) ?? 0), 0);
  }

  function compareAccountResults(left, right) {
    return observedMetricTotal(right) - observedMetricTotal(left)
      || observedMetricCount(right) - observedMetricCount(left)
      || String(left.account || '').localeCompare(String(right.account || ''));
  }

  function compareMetricResults(key) {
    return (left, right) => {
      const leftValue = metricValue(left, key);
      const rightValue = metricValue(right, key);
      if (leftValue === null && rightValue !== null) return 1;
      if (leftValue !== null && rightValue === null) return -1;
      return (rightValue ?? 0) - (leftValue ?? 0)
        || String(left.account || '').localeCompare(String(right.account || ''));
    };
  }

  function statusText(result) {
    const key = statusKeys.includes(result.status) ? result.status : 'failed';
    const errorKeys = {
      account_not_found: 'errorNotFound', window_not_configured: 'errorWindow', login_required: 'errorLogin',
      checkpoint: 'errorCheckpoint', insights_selector_not_found: 'errorSelector', period_not_available: 'errorPeriod',
      insights_page_not_ready: 'errorPageNotReady', account_busy: 'errorBusy', metrics_not_found: 'errorRead', fetch_failed: 'errorGeneric'
    };
    const detail = result.errorCode && errorKeys[result.errorCode] ? t(errorKeys[result.errorCode]) : '';
    return { label: t(key), detail };
  }

  function renderResults() {
    const section = $('miResults');
    const cards = $('miMetricCards');
    const charts = $('miCharts');
    const body = $('miTableBody');
    if (!section || !cards || !charts || !body) return;
    section.hidden = !model.results.length;
    if (!model.results.length) return;

    const fetchedCount = model.results.filter(row => ['fetched', 'partial'].includes(row.status)).length;
    $('miUpdated').textContent = formatTime(model.results.reduce((latest, row) => row.fetchedAt > latest ? row.fetchedAt : latest, ''));
    const reportPeriod = $('miReportPeriod');
    if (reportPeriod) reportPeriod.textContent = t('periodLabel', { days: model.days });
    cards.innerHTML = metricKeys.map((key, index) => {
      const values = model.results.map(row => metricValue(row, key)).filter(Number.isFinite);
      const total = values.length ? values.reduce((sum, value) => sum + value, 0) : null;
      return '<article class="card mi-metric-card mi-color-' + index + '"><span>' + escapeHtml(t(metricLabels[key])) + '</span><strong>' + formatNumber(total) + '</strong><small>' + escapeHtml(t('combinedObserved')) + '</small></article>';
    }).join('');

    charts.innerHTML = metricKeys.map((key, index) => {
      const values = model.results.map(row => metricValue(row, key));
      const max = Math.max(0, ...values.filter(Number.isFinite));
      const hasObserved = values.some(Number.isFinite);
      const rows = [...model.results].sort(compareMetricResults(key)).map(row => {
        const value = metricValue(row, key);
        const width = value !== null && max > 0 ? Math.max(2, value / max * 100) : 0;
        return '<div class="mi-bar-row"><div class="mi-bar-label"><span title="' + escapeHtml(row.account) + '">' + escapeHtml(row.account) + '</span><b>' + formatNumber(value) + '</b></div><div class="mi-bar-track"><span class="mi-bar-fill mi-color-' + index + '" style="width:' + width + '%"></span></div></div>';
      }).join('');
      return '<article class="card mi-chart-card"><h3>' + escapeHtml(t('chartTitle', { metric: t(metricLabels[key]) })) + '</h3>' + (hasObserved ? rows : '<div class="mi-chart-empty">' + escapeHtml(t('notRead')) + '</div>') + '</article>';
    }).join('');

    body.innerHTML = [...model.results].sort(compareAccountResults).map(row => {
      const status = statusText(row);
      const statusClass = row.status === 'fetched' ? 'is-good' : ['partial', 'login_required', 'checkpoint', 'busy'].includes(row.status) ? 'is-warning' : 'is-muted';
      return '<tr><td><strong>' + escapeHtml(row.account) + '</strong></td>' +
        metricKeys.map(key => '<td class="mi-number">' + formatNumber(metricValue(row, key)) + '</td>').join('') +
        '<td><span class="mi-status ' + statusClass + '">' + escapeHtml(status.label) + '</span>' + (status.detail ? '<small class="mi-row-detail">' + escapeHtml(status.detail) + '</small>' : '') + '</td>' +
        '<td class="mi-time">' + formatTime(row.fetchedAt) + '</td></tr>';
    }).join('');

    const errorDetails = [...new Set(model.results.map(row => statusText(row).detail).filter(Boolean))];
    const stateMessage = fetchedCount === model.results.length
      ? t('complete', { count: fetchedCount })
      : fetchedCount ? t('partialResult', { count: fetchedCount })
        : errorDetails.length === 1 ? errorDetails[0] : t('noneFetched');
    setState(stateMessage, !fetchedCount);
  }

  async function loadAccounts() {
    setState(t('accountsLoading'));
    try {
      const [accountsResponse, windowsResponse, featureResponse] = await Promise.all([fetch('/accounts'), fetch('/account-windows'), fetch('/marketplace-insights/status')]);
      if (!accountsResponse.ok || !windowsResponse.ok) throw new Error('load');
      const accountData = await accountsResponse.json();
      const windowData = await windowsResponse.json();
      const featureData = featureResponse.ok ? await featureResponse.json().catch(() => ({})) : {};
      model.backendReady = featureData.ready === true;
      model.accounts = Array.isArray(accountData) ? accountData : Array.isArray(accountData.accounts) ? accountData.accounts : [];
      model.windows = Array.isArray(windowData.windows) ? windowData.windows : [];
      model.selected = new Set([...model.selected].filter(id => model.accounts.some(account => String(account.id) === id)));
      renderAccounts();
      setState(!model.backendReady ? t('backendRestart') : model.accounts.length ? t('choosePrompt') : t('noAccounts'), !model.backendReady);
    } catch (_) {
      model.accounts = [];
      model.backendReady = false;
      renderAccounts();
      setState(t('accountsError'), true);
    }
  }

  async function fetchSelected() {
    if (model.busy || !model.backendReady) return;
    const accountIds = [...model.selected];
    if (!accountIds.length) { setState(t('selectRequired'), true); return; }
    model.busy = true;
    model.days = Number($('miDays')?.value || 7);
    renderSelectedCount();
    setState(t('fetching'));
    try {
      const response = await fetch('/marketplace-insights/fetch', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountIds, days: model.days })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !Array.isArray(data.results)) throw new Error(data.error || t('errorGeneric'));
      model.results = data.results;
      renderResults();
    } catch (error) {
      setState(error.message || t('errorGeneric'), true);
    } finally {
      model.busy = false;
      const button = $('miFetch');
      if (button) button.textContent = t('fetch');
      renderSelectedCount();
    }
  }

  function bindControls() {
    const controls = [
      ['miSelectAll', 'selectAll'], ['miClearSelection', 'clearSelection'],
      ['miRefreshAccounts', 'refreshAccounts'], ['miFetch', 'fetch'], ['miExportPdf', 'exportPdf']
    ];
    controls.forEach(([id, action]) => {
      const element = $(id);
      if (!element || element.dataset.miBound === '1') return;
      if (action === 'selectAll') element.addEventListener('click', selectAll);
      if (action === 'clearSelection') element.addEventListener('click', clearSelection);
      if (action === 'refreshAccounts') element.addEventListener('click', loadAccounts);
      if (action === 'fetch') element.addEventListener('click', fetchSelected);
      if (action === 'exportPdf') element.addEventListener('click', () => window.print());
      if (action === 'exportPdf') element.textContent = t('exportPdf');
      element.dataset.miBound = '1';
    });
  }

  function mountMarketplaceInsights() {
    if (!model.mounted) {
      model.mounted = true;
      document.addEventListener('change', onChange);
    }
    bindControls();
    renderAccounts();
    renderResults();
    loadAccounts();
  }

  function onChange(event) {
    const input = event.target.closest('[data-mi-account]');
    if (!input) return;
    const id = String(input.dataset.miAccount);
    if (input.checked) model.selected.add(id); else model.selected.delete(id);
    renderAccounts();
  }
  function selectAll() { model.accounts.forEach(account => model.selected.add(String(account.id))); renderAccounts(); }
  function clearSelection() { model.selected.clear(); renderAccounts(); }
  window.mountMarketplaceInsights = mountMarketplaceInsights;
  window.registerPublisherRoute?.('marketplace-insights.html', { mount: mountMarketplaceInsights });
  if (!window.__publisherShellReady) mountMarketplaceInsights();
})();
