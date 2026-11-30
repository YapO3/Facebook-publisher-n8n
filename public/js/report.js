// [RULE: report.account-results]
// Read-only account report built from the persisted Accounts and History APIs.
const reportModel = {
  accounts: [],
  history: [],
  accountKeyByHistoryId: new Map(),
  recordGroups: [],
  selected: 'all',
  days: 'all',
  mode: 'all'
};

const REPORT_STATUS = [
  { key: 'posted', label: 'Posted', color: '#2ecc71', className: 'posted' },
  { key: 'uploaded', label: 'Uploaded · Not published', color: '#f2c94c', className: 'test' },
  { key: 'test', label: 'Test Mode', color: '#f2c94c', className: 'test' },
  { key: 'failed', label: 'Failed', color: '#e45b59', className: 'failed' },
  { key: 'checkpoint', label: 'Checkpoint', color: '#f28c28', className: 'checkpoint' },
  { key: 'other', label: 'Other', color: '#8793a5', className: 'other' }
];

function reportEsc(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

function reportJson(value, fallback) {
  if (Array.isArray(value) || (value && typeof value === 'object')) return value;
  try { return JSON.parse(value || '') ?? fallback; } catch (_) { return fallback; }
}

function reportMediaList(item) {
  const images = reportJson(item?.images, []);
  return Array.isArray(images) ? images.filter(Boolean) : [];
}

function reportMediaUrl(value) {
  const raw = String(value || '');
  if (/^data:/i.test(raw) || /^https?:\/\//i.test(raw)) return raw;
  return '/images/' + raw.split('/').filter(Boolean).map(encodeURIComponent).join('/');
}

function reportIsVideo(value) {
  return /\.(mp4|mkv|mov|webm|avi|m4v)$/i.test(String(value || ''));
}

function reportDate(item) {
  const raw = item && item.at;
  const date = new Date(typeof raw === 'number' || /^\d{10,}$/.test(String(raw || '')) ? Number(raw) : raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

function reportAccountLabel(account) {
  return String(account?.name || account?.fbName || account?.email || '').trim() || 'Unnamed account';
}

function reportHistoryAccountName(item) {
  return String(item?.account || '').trim() || 'Unassigned / legacy record';
}

function reportAccountNames(account) {
  return [account?.name, account?.fbName, account?.email].map(value => String(value || '').trim().toLowerCase()).filter(Boolean);
}

function reportStatus(item) {
  const raw = String(item?.status || '').trim().toLowerCase();
  if (raw === 'posted') return REPORT_STATUS[0];
  if (raw === 'uploaded') return REPORT_STATUS[1];
  if (raw === 'test-filled' || Number(item?.dryRun) === 1) return REPORT_STATUS[2];
  if (raw === 'checkpoint') return REPORT_STATUS[4];
  if (raw === 'failed' || String(item?.error || '').trim()) return REPORT_STATUS[3];
  return REPORT_STATUS[5];
}

function reportModeLabel(item) {
  return String(item?.mode || '').toLowerCase() === 'marketplace' ? 'Marketplace' : 'Group Post';
}

function reportModeKey(item) {
  return String(item?.mode || '').toLowerCase() === 'marketplace' ? 'marketplace' : 'group';
}

function reportFormatDate(date) {
  return date ? date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) : 'Unknown date';
}

function reportFormatTime(date) {
  return date ? date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
}

function reportGroups(item) {
  const groups = reportJson(item?.groups, []);
  return Array.isArray(groups) ? groups : [];
}

function reportHistoryRetryable(item) {
  return reportStatus(item).key !== 'posted';
}

function reportHistoryGroupSignature(item) {
  const stable = {
    mode: item?.mode || '',
    source: item?.source || '',
    name: item?.name || '',
    account: item?.account || '',
    message: item?.message || '',
    excerpt: item?.excerpt || '',
    images: reportMediaList(item),
    groups: reportGroups(item),
    extra: reportJson(item?.extra, null)
  };
  return JSON.stringify(stable, (_, value) => typeof value === 'string'
    ? value.trim().replace(/\s+/g, ' ').toLowerCase()
    : value);
}

function reportBuildRecordGroups(items) {
  const grouped = [];
  const bySignature = new Map();
  const retryWindow = 15 * 60 * 1000;
  items.forEach(item => {
    const signature = reportHistoryGroupSignature(item);
    const candidates = bySignature.get(signature) || [];
    const timestamp = reportDate(item)?.getTime() || 0;
    const group = candidates.find(candidate => {
      const closeToExisting = candidate.items.some(existing => {
        const existingTimestamp = reportDate(existing)?.getTime() || 0;
        return Math.abs(timestamp - existingTimestamp) <= retryWindow;
      });
      return closeToExisting && (reportHistoryRetryable(item) || candidate.items.some(reportHistoryRetryable));
    });
    if (group) {
      group.items.push(item);
      return;
    }
    const next = { signature, items: [item] };
    grouped.push(next);
    candidates.push(next);
    bySignature.set(signature, candidates);
  });
  grouped.forEach(group => {
    group.items.sort((left, right) => (reportDate(right)?.getTime() || 0) - (reportDate(left)?.getTime() || 0));
    group.primary = group.items.find(item => reportStatus(item).key === 'posted') || group.items[0];
    group.hasRetry = group.items.length > 1;
  });
  return grouped;
}

function reportBuildAccounts() {
  const models = reportModel.accounts.map(account => ({
    key: 'account:' + String(account.id),
    label: reportAccountLabel(account),
    account,
    history: []
  }));
  const byName = new Map();
  models.forEach(model => reportAccountNames(model.account).forEach(name => byName.set(name, model)));
  const unknown = new Map();

  reportModel.accountKeyByHistoryId = new Map();
  reportModel.history.forEach(item => {
    const rawName = reportHistoryAccountName(item);
    const match = byName.get(rawName.toLowerCase());
    const model = match || (() => {
      const key = 'history:' + rawName.toLowerCase();
      if (!unknown.has(key)) unknown.set(key, { key, label: rawName, account: null, history: [] });
      return unknown.get(key);
    })();
    model.history.push(item);
    reportModel.accountKeyByHistoryId.set(String(item.id), model.key);
  });
  return models.concat([...unknown.values()]).sort((a, b) => {
    const countDiff = b.history.length - a.history.length;
    return countDiff || a.label.localeCompare(b.label);
  });
}

function reportDatePass(date) {
  if (reportModel.days === 'all') return true;
  const days = Number(reportModel.days);
  if (!date || !Number.isFinite(days)) return false;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (days - 1));
  return date >= start;
}

function reportVisibleHistory() {
  return reportModel.history.filter(item => {
    if (reportModel.selected !== 'all' && reportModel.accountKeyByHistoryId.get(String(item.id)) !== reportModel.selected) return false;
    if (reportModel.mode !== 'all' && reportModeKey(item) !== reportModel.mode) return false;
    return reportDatePass(reportDate(item));
  }).sort((a, b) => (reportDate(b)?.getTime() || 0) - (reportDate(a)?.getTime() || 0));
}

function reportStats(items) {
  const result = { total: items.length, posted: 0, uploaded: 0, test: 0, failed: 0, checkpoint: 0, other: 0 };
  items.forEach(item => { result[reportStatus(item).key] += 1; });
  const liveAttempts = result.posted + result.failed + result.checkpoint;
  result.successRate = liveAttempts ? Math.round((result.posted / liveAttempts) * 100) : null;
  return result;
}

function reportChip(status) {
  return '<span class="report-status-chip report-status-chip--' + status.className + '">' + reportEsc(status.label) + '</span>';
}

function reportRenderAccounts() {
  const list = document.getElementById('reportAccountList');
  if (!list) return;
  const models = reportBuildAccounts();
  const filteredForAccount = items => items.filter(item => reportDatePass(reportDate(item)) && (reportModel.mode === 'all' || reportModeKey(item) === reportModel.mode));
  const filteredHistoryCount = filteredForAccount(reportModel.history).length;
  document.getElementById('reportAccountCount').textContent = models.length.toLocaleString();
  const allItems = '<button type="button" class="report-account-option' + (reportModel.selected === 'all' ? ' is-active' : '') + '" data-report-account="all">' +
    '<span class="report-account-avatar">∑</span><span class="report-account-copy"><b>All accounts</b><small>' + filteredHistoryCount.toLocaleString() + ' records</small></span><span class="report-account-arrow">›</span></button>';
  const accountItems = models.map(model => {
    const stats = reportStats(filteredForAccount(model.history));
    const label = reportEsc(model.label);
    return '<button type="button" class="report-account-option' + (reportModel.selected === model.key ? ' is-active' : '') + '" data-report-account="' + reportEsc(model.key) + '">' +
      '<span class="report-account-avatar">' + reportEsc(model.label.slice(0, 1).toUpperCase()) + '</span>' +
      '<span class="report-account-copy"><b title="' + label + '">' + label + '</b><small>' + stats.total.toLocaleString() + ' records · ' + stats.posted.toLocaleString() + ' posted</small></span><span class="report-account-arrow">›</span></button>';
  }).join('');
  list.innerHTML = allItems + (accountItems || '<div class="report-empty">No saved accounts or historical account names found.</div>');
}

function reportSetText(id, value) {
  const element = document.getElementById(id);
  if (element) element.textContent = value;
}

function reportRenderSummary(items) {
  const stats = reportStats(items);
  reportSetText('reportTotal', stats.total.toLocaleString());
  reportSetText('reportPosted', stats.posted.toLocaleString());
  reportSetText('reportFailed', (stats.failed + stats.checkpoint).toLocaleString());
  reportSetText('reportSuccessRate', stats.successRate === null ? '—' : stats.successRate + '%');
  reportSetText('reportDonutTotal', stats.total.toLocaleString());
  const selected = reportModel.selected === 'all' ? null : reportBuildAccounts().find(item => item.key === reportModel.selected);
  reportSetText('reportSelectedName', selected?.label || 'All accounts');
  reportSetText('reportSelectedMeta', selected ? (selected.account ? 'Saved account · read-only report' : 'Historical account name · read-only') : 'Combined view of persisted History records.');
}

function reportRenderDonut(items) {
  const stats = reportStats(items);
  const donut = document.getElementById('reportDonut');
  const legend = document.getElementById('reportLegend');
  let cursor = 0;
  const segments = REPORT_STATUS.filter(status => stats[status.key]).map(status => {
    const start = (cursor / Math.max(stats.total, 1)) * 100;
    cursor += stats[status.key];
    return status.color + ' ' + start + '% ' + ((cursor / Math.max(stats.total, 1)) * 100) + '%';
  });
  donut.style.background = stats.total ? 'conic-gradient(' + segments.join(', ') + ')' : 'conic-gradient(var(--bd) 0 100%)';
  donut.setAttribute('aria-label', 'Result mix: ' + REPORT_STATUS.map(status => status.label + ' ' + stats[status.key]).join(', '));
  legend.innerHTML = REPORT_STATUS.map(status => '<div class="report-legend-row"><span><i style="background:' + status.color + '"></i>' + reportEsc(status.label) + '</span><b>' + stats[status.key].toLocaleString() + '</b></div>').join('');
}

function reportRenderBars(items) {
  const stats = reportStats(items);
  const statusBars = document.getElementById('reportStatusBars');
  const maxStatus = Math.max(...REPORT_STATUS.map(status => stats[status.key]), 1);
  statusBars.innerHTML = REPORT_STATUS.map(status => '<div class="report-bar-row"><div class="report-bar-label"><span>' + reportEsc(status.label) + '</span><b>' + stats[status.key].toLocaleString() + '</b></div><div class="report-bar-track"><i class="report-bar-fill report-bar-fill--' + status.className + '" style="width:' + ((stats[status.key] / maxStatus) * 100) + '%"></i></div></div>').join('');

  const modes = [
    { key: 'group', label: 'Group Post', className: 'group', count: items.filter(item => reportModeKey(item) === 'group').length },
    { key: 'marketplace', label: 'Marketplace', className: 'marketplace', count: items.filter(item => reportModeKey(item) === 'marketplace').length }
  ];
  const maxMode = Math.max(...modes.map(mode => mode.count), 1);
  document.getElementById('reportModeBars').innerHTML = modes.map(mode => '<div class="report-bar-row"><div class="report-bar-label"><span>' + reportEsc(mode.label) + '</span><b>' + mode.count.toLocaleString() + '</b></div><div class="report-bar-track"><i class="report-bar-fill report-bar-fill--' + mode.className + '" style="width:' + ((mode.count / maxMode) * 100) + '%"></i></div></div>').join('');
}

function reportDayKey(date) {
  return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
}

function reportRenderTrend(items) {
  const days = reportModel.days === 'all' ? 7 : Math.min(Number(reportModel.days), 30);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const values = Array.from({ length: days }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (days - 1 - index));
    const key = reportDayKey(date);
    const counts = { posted: 0, uploaded: 0, test: 0, failed: 0, checkpoint: 0, other: 0 };
    items.forEach(item => { if (reportDate(item) && reportDayKey(reportDate(item)) === key) counts[reportStatus(item).key] += 1; });
    return { date, counts, total: Object.values(counts).reduce((sum, value) => sum + value, 0) };
  });
  const max = Math.max(...values.map(value => value.total), 1);
  document.getElementById('reportTrend').innerHTML = values.map(value => {
    const title = reportFormatDate(value.date) + ': ' + value.total + ' record' + (value.total === 1 ? '' : 's');
    const segments = REPORT_STATUS.map(status => value.counts[status.key] ? '<i class="report-trend-segment report-trend-segment--' + status.className + '" style="height:' + ((value.counts[status.key] / max) * 100) + '%"></i>' : '').join('');
    return '<div class="report-trend-column" title="' + reportEsc(title) + '"><div class="report-trend-bar">' + segments + '</div><b>' + (days > 14 ? value.date.getDate() : value.date.toLocaleDateString([], { weekday: 'short' })) + '</b><small>' + value.date.toLocaleDateString([], { month: 'short', day: 'numeric' }) + '</small></div>';
  }).join('');
}

// [RULE: report.records]
function reportRenderRecords(items) {
  const list = document.getElementById('reportRecords');
  const groups = reportBuildRecordGroups(items);
  reportModel.recordGroups = groups;
  reportSetText('reportRecordMeta', groups.length
    ? 'Showing the latest ' + Math.min(groups.length, 50).toLocaleString() + ' of ' + groups.length.toLocaleString() + ' task groups · ' + items.length.toLocaleString() + ' attempts'
    : 'No records match the current filters');
  if (!items.length) {
    list.innerHTML = '<div class="report-empty report-empty--large"><span data-icon="folder"></span><b>No matching publish results</b><small>Try another account, period or publish type.</small></div>';
    if (typeof renderIcons === 'function') renderIcons(list);
    return;
  }
  list.innerHTML = groups.slice(0, 50).map(group => {
    const item = group.primary;
    const date = reportDate(item);
    const status = reportStatus(item);
    const groups = reportGroups(item);
    const media = reportMediaList(item);
    const cover = media[0];
    const groupNames = groups.map(group => group?.name || group?.url).filter(Boolean).slice(0, 3).join(', ');
    const target = groupNames || (reportModeKey(item) === 'marketplace' ? 'Marketplace listing' : 'No group snapshot');
    const error = String(item.error || '').trim();
    const coverHtml = cover
      ? reportIsVideo(cover)
        ? '<video src="' + reportEsc(reportMediaUrl(cover)) + '" muted aria-label="Record video thumbnail"></video>'
        : '<img src="' + reportEsc(reportMediaUrl(cover)) + '" alt="" onerror="this.onerror=null;this.closest(\'.report-record-media\').classList.add(\'is-missing\');this.remove()">'
      : '<span class="report-record-media-placeholder" aria-hidden="true">' + (typeof icon === 'function' ? icon(reportModeKey(item) === 'marketplace' ? 'cart' : 'pencil', 27) : '▣') + '</span>';
    const attemptLog = group.hasRetry ? '<span class="report-record-log-hint">' + (typeof icon === 'function' ? icon('scroll', 11) : '▤') + ' Log · ' + group.items.length + ' attempts</span>' : '';
    return '<article class="report-record-row" data-report-record-id="' + reportEsc(item.id) + '" role="button" tabindex="0" title="Open record details">' +
      '<div class="report-record-media">' + coverHtml + '</div>' +
      '<div class="report-record-copy"><div class="report-record-title"><b>' + reportEsc(item.name || 'Untitled post') + '</b>' + reportChip(status) + '</div><div class="report-record-meta"><span>' + reportEsc(reportModeLabel(item)) + '</span><span>' + reportEsc(item.source === 'auto' ? 'Schedule Auto' : 'Manual') + '</span><span>' + reportEsc(reportFormatDate(date) + (date ? ' · ' + reportFormatTime(date) : '')) + '</span></div><small title="' + reportEsc(target) + '">' + reportEsc(target) + (groups.length > 3 ? ' +' + (groups.length - 3) + ' more' : '') + '</small>' + (error ? '<em>' + reportEsc(error) + '</em>' : '') + '</div>' +
      '<div class="report-record-side">' + attemptLog + '<span class="report-record-open-hint">View details ›</span></div></article>';
  }).join('');
}

function reportSetModalText(id, value) {
  const element = document.getElementById(id);
  if (element) element.textContent = value || '—';
}

function reportOpenRecord(id) {
  const recordGroup = reportModel.recordGroups.find(group => String(group.primary?.id) === String(id))
    || { primary: reportModel.history.find(row => String(row.id) === String(id)), items: [] };
  const item = recordGroup.primary;
  const modal = document.getElementById('reportRecordModal');
  if (!item || !modal) return;
  const date = reportDate(item);
  const media = reportMediaList(item);
  const groups = reportGroups(item);
  const status = reportStatus(item);
  const target = groups.map(group => group?.name || group?.url).filter(Boolean).join(', ')
    || (reportModeKey(item) === 'marketplace' ? 'Marketplace listing' : 'No group snapshot');

  reportSetModalText('reportRecordModalTitle', item.name || 'Untitled post');
  reportSetModalText('reportRecordModalMeta', reportFormatDate(date) + (date ? ' · ' + reportFormatTime(date) : '') + ' · ' + status.label);
  reportSetModalText('reportRecordModalAccount', reportHistoryAccountName(item));
  reportSetModalText('reportRecordModalMode', reportModeLabel(item));
  reportSetModalText('reportRecordModalDate', date ? reportFormatDate(date) + ' · ' + reportFormatTime(date) : 'Unknown date');
  reportSetModalText('reportRecordModalTarget', target);
  reportSetModalText('reportRecordModalStatus', status.label);
  reportSetModalText('reportRecordModalMessage', item.message || item.excerpt || '(no message)');

  const mediaRoot = document.getElementById('reportRecordModalMedia');
  if (mediaRoot) {
    mediaRoot.innerHTML = media.length ? media.map((value, index) => {
      const url = reportEsc(reportMediaUrl(value));
      return reportIsVideo(value)
        ? '<video src="' + url + '" controls preload="metadata" aria-label="Record video ' + (index + 1) + '"></video>'
        : '<a href="' + url + '" target="_blank" rel="noopener noreferrer" title="Open image in a new tab"><img src="' + url + '" alt="Record image ' + (index + 1) + '" onerror="this.closest(\'a\').remove()"></a>';
    }).join('') : '<div class="report-record-modal-empty">No images or videos</div>';
  }
  const error = document.getElementById('reportRecordModalError');
  if (error) {
    error.hidden = !String(item.error || '').trim();
    error.textContent = String(item.error || '').trim();
  }
  const attemptsWrap = document.getElementById('reportRecordModalAttemptsWrap');
  const attemptsRoot = document.getElementById('reportRecordModalAttempts');
  const attempts = recordGroup.items.length > 1 ? recordGroup.items : [];
  if (attemptsWrap && attemptsRoot) {
    attemptsWrap.hidden = !attempts.length;
    attemptsRoot.innerHTML = attempts.map((attempt, index) => {
      const attemptDate = reportDate(attempt);
      const attemptStatus = reportStatus(attempt);
      const attemptError = String(attempt.error || '').trim();
      return '<article class="report-record-attempt">' +
        '<div><b>Attempt ' + (index + 1) + '</b><span class="report-status-chip report-status-chip--' + attemptStatus.className + '">' + reportEsc(attemptStatus.label) + '</span></div>' +
        '<small>' + reportEsc(attemptDate ? reportFormatDate(attemptDate) + ' · ' + reportFormatTime(attemptDate) : 'Unknown date') + '</small>' +
        (attemptError ? '<em>' + reportEsc(attemptError) + '</em>' : '') +
        '</article>';
    }).join('');
  }
  modal.hidden = false;
  document.body.classList.add('report-record-modal-open');
}

function reportCloseRecord() {
  const modal = document.getElementById('reportRecordModal');
  if (modal) modal.hidden = true;
  document.body.classList.remove('report-record-modal-open');
}

function reportRender() {
  reportRenderAccounts();
  const items = reportVisibleHistory();
  reportRenderSummary(items);
  reportRenderDonut(items);
  reportRenderBars(items);
  reportRenderTrend(items);
  reportRenderRecords(items);
  if (typeof renderIcons === 'function') renderIcons(document);
  const state = document.getElementById('reportState');
  state.textContent = reportModel.history.length ? 'Report data loaded from persisted History.' : 'No persisted History records yet.';
  state.classList.remove('is-error');
}

async function loadReport() {
  const state = document.getElementById('reportState');
  if (state) { state.textContent = 'Loading account reports…'; state.classList.remove('is-error'); }
  try {
    const responses = await Promise.all([fetch('/accounts', { cache: 'no-store' }), fetch('/history', { cache: 'no-store' })]);
    if (responses.some(response => !response.ok)) throw new Error('Unable to load Accounts or History');
    const accounts = await responses[0].json();
    const history = await responses[1].json();
    reportModel.accounts = Array.isArray(accounts) ? accounts : [];
    reportModel.history = Array.isArray(history) ? history : [];
    reportSetText('reportUpdatedAt', 'Updated ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    reportRender();
  } catch (error) {
    console.error('Failed to load account reports:', error);
    if (state) { state.textContent = 'Unable to load report data. Click Refresh to try again.'; state.classList.add('is-error'); }
  }
}

function reportSelectAccount(key) {
  reportModel.selected = key || 'all';
  reportRender();
}

document.addEventListener('click', event => {
  const accountButton = event.target.closest('[data-report-account]');
  if (accountButton) reportSelectAccount(accountButton.dataset.reportAccount);
  const record = event.target.closest('[data-report-record-id]');
  if (record) reportOpenRecord(record.dataset.reportRecordId);
  if (event.target.closest('[data-report-modal-close]') || event.target.id === 'reportRecordModal') reportCloseRecord();
  if (event.target.closest('[data-report-refresh]')) loadReport();
});

document.addEventListener('keydown', event => {
  const record = event.target.closest('[data-report-record-id]');
  if (record && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault();
    reportOpenRecord(record.dataset.reportRecordId);
  }
  if (event.key === 'Escape') reportCloseRecord();
});

document.addEventListener('change', event => {
  if (event.target.id === 'reportDaysFilter') { reportModel.days = event.target.value; reportRender(); }
  if (event.target.id === 'reportModeFilter') { reportModel.mode = event.target.value; reportRender(); }
});

const reportPageTitle = document.getElementById('pageTitle');
if (reportPageTitle) reportPageTitle.innerHTML = icon('board', 18) + ' Reports';
if (typeof subscribeAppState === 'function') {
  subscribeAppState(event => { if (!event || ['history', 'accounts', 'timeline'].includes(event.type)) loadReport(); });
}
loadReport();
