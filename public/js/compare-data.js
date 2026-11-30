// [RULE: history.compare-data]
// Read and explicitly refresh saved Compare Data snapshots linked to History records.
const compareDataModel = {
  ids: [],
  records: [],
  rows: [],
  busy: false,
};
let compareDataMounted = false;

function compareDataEsc(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

function compareDataJson(value, fallback) {
  try { return JSON.parse(value || '') ?? fallback; } catch (_) { return fallback; }
}

function compareDataMetric(value) {
  return value === null || value === undefined || value === '' ? null : Number(value);
}

function compareDataTotal(row) {
  const values = [row.reactions, row.comments, row.shares].map(compareDataMetric);
  return values.some(value => value === null || !Number.isFinite(value)) ? null : values.reduce((sum, value) => sum + value, 0);
}

function compareDataFormatNumber(value) {
  return value === null || value === undefined || value === '' || !Number.isFinite(Number(value)) ? '—' : Number(value).toLocaleString();
}

function compareDataFormatDate(value) {
  if (!value) return 'Not fetched';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Not fetched' : date.toLocaleString([], { dateStyle: 'short', timeStyle: 'short' });
}

function compareDataStatus(row) {
  const status = String(row.fetchStatus || 'not_fetched').toLowerCase();
  const labels = {
    fetched: ['Fetched', 'is-fetched'],
    fetch_failed: ['Fetch failed', 'is-failed'],
    not_available: ['Not available', 'is-failed'],
  };
  const [label, className] = labels[status] || ['Not fetched', 'is-pending'];
  return '<span class="compare-data-status ' + className + '" title="' + compareDataEsc(row.fetchError || '') + '">' + label + '</span>';
}

function compareDataRecordTitle(record) {
  return String(record?.history?.name || 'Untitled History record').trim() || 'Untitled History record';
}

function compareDataFlattenRows() {
  return compareDataModel.records.flatMap(record => {
    const history = record.history || {};
    const data = record.compareData || {};
    const rows = Array.isArray(data.rows) ? data.rows : [];
    return rows.map((row, index) => ({
      key: String(history.id) + ':' + String(row.id || index),
      historyId: String(history.id),
      historyName: compareDataRecordTitle(record),
      row: { ...row },
    }));
  });
}

function compareDataSetState(message, isError = false) {
  const state = document.getElementById('compareDataState');
  if (!state) return;
  state.textContent = message;
  state.classList.toggle('is-error', Boolean(isError));
}

function compareDataRenderSummary() {
  const rows = compareDataModel.rows;
  const fetched = rows.filter(item => item.row.fetchStatus === 'fetched').length;
  const total = rows.reduce((sum, item) => {
    const value = compareDataTotal(item.row);
    return value === null ? sum : sum + value;
  }, 0);
  document.getElementById('compareDataRecordCount').textContent = String(compareDataModel.records.length);
  document.getElementById('compareDataRowCount').textContent = String(rows.length);
  document.getElementById('compareDataFetchedCount').textContent = String(fetched);
  document.getElementById('compareDataInteractionTotal').textContent = fetched ? total.toLocaleString() : '—';
  const fetchedAt = compareDataModel.records.map(record => record.compareData?.fetchedAt).filter(Boolean).sort().pop();
  document.getElementById('compareDataUpdatedAt').textContent = fetchedAt ? 'Last fetched ' + compareDataFormatDate(fetchedAt) : 'Not fetched yet';
  document.getElementById('compareDataSelectionMeta').textContent = compareDataModel.records.length
    ? compareDataModel.records.length + ' History record' + (compareDataModel.records.length === 1 ? '' : 's') + ' · saved values only until Fetch Latest Data is used'
    : 'No History records selected.';
  document.getElementById('compareDataRecordChips').innerHTML = compareDataModel.records.map(record =>
    '<span class="compare-data-record-chip">#' + compareDataEsc(record.history?.id) + ' · ' + compareDataEsc(compareDataRecordTitle(record)) + '</span>'
  ).join('');
}

function compareDataRenderTable() {
  const body = document.getElementById('compareDataTableBody');
  if (!body) return;
  if (!compareDataModel.rows.length) {
    body.innerHTML = '<tr><td colspan="11" class="compare-data-empty">No comparison rows are available for the selected History records.</td></tr>';
    return;
  }
  body.innerHTML = compareDataModel.rows.map(item => {
    const row = item.row;
    const total = compareDataTotal(row);
    return '<tr data-compare-row="' + compareDataEsc(item.key) + '">' +
      '<td><b>#' + compareDataEsc(item.historyId) + '</b><small>' + compareDataEsc(item.historyName) + '</small></td>' +
      '<td>' + compareDataEsc(row.account || 'Unassigned') + '</td>' +
      '<td>' + compareDataEsc(row.group || 'Personal / no Group') + '</td>' +
      '<td><input class="compare-data-url" data-compare-field="postUrl" value="' + compareDataEsc(row.postUrl || '') + '" placeholder="Paste Facebook Post URL" aria-label="Facebook Post URL"></td>' +
      ['reactions', 'comments', 'shares', 'views'].map(field => '<td><input class="compare-data-number" type="number" min="0" step="1" data-compare-field="' + field + '" value="' + (row[field] === null || row[field] === undefined ? '' : compareDataEsc(row[field])) + '" aria-label="' + field + '"></td>').join('') +
      '<td class="compare-data-total">' + compareDataFormatNumber(total) + '</td>' +
      '<td>' + compareDataStatus(row) + (row.fetchError ? '<small class="compare-data-error">' + compareDataEsc(row.fetchError) + '</small>' : '') + '</td>' +
      '<td class="compare-data-date">' + compareDataEsc(compareDataFormatDate(row.fetchedAt)) + '</td>' +
      '</tr>';
  }).join('');
}

function compareDataRender() {
  compareDataModel.rows = compareDataFlattenRows();
  compareDataRenderSummary();
  compareDataRenderTable();
  if (typeof renderIcons === 'function') renderIcons(document);
}

function compareDataUpdateRow(input) {
  const rowElement = input.closest('[data-compare-row]');
  const item = compareDataModel.rows.find(value => value.key === rowElement?.dataset.compareRow);
  if (!item) return;
  const field = input.dataset.compareField;
  if (!field) return;
  item.row[field] = input.type === 'number' ? (input.value === '' ? null : Math.max(0, Number(input.value))) : input.value.trim();
  const totalCell = rowElement.querySelector('.compare-data-total');
  if (totalCell) totalCell.textContent = compareDataFormatNumber(compareDataTotal(item.row));
}

function compareDataRowsForRecord(historyId) {
  return compareDataModel.rows.filter(item => item.historyId === String(historyId)).map(item => item.row);
}

async function compareDataSave(showMessage = true) {
  if (compareDataModel.busy) return false;
  compareDataModel.busy = true;
  const saveButton = document.getElementById('compareDataSaveBtn');
  if (saveButton) saveButton.disabled = true;
  try {
    for (const record of compareDataModel.records) {
      const response = await fetch('/history/compare-data/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ historyId: record.history.id, rows: compareDataRowsForRecord(record.history.id) }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) throw new Error(result.error || 'Unable to save Compare Data');
    }
    if (showMessage && typeof showToast === 'function') showToast('Compare Data saved', 'ok');
    return true;
  } catch (error) {
    compareDataSetState(error.message || 'Unable to save Compare Data', true);
    if (showMessage && typeof showToast === 'function') showToast(error.message || 'Unable to save Compare Data', 'err');
    return false;
  } finally {
    compareDataModel.busy = false;
    if (saveButton) saveButton.disabled = false;
  }
}

async function compareDataFetchLatest() {
  if (compareDataModel.busy || !compareDataModel.records.length) return;
  const saved = await compareDataSave(false);
  if (!saved) return;
  compareDataModel.busy = true;
  const fetchButton = document.getElementById('compareDataFetchBtn');
  if (fetchButton) fetchButton.disabled = true;
  compareDataSetState('Fetching requested Facebook Post data…');
  try {
    const response = await fetch('/history/compare-data/fetch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ historyIds: compareDataModel.ids }),
    });
    const result = await response.json().catch(() => ({}));
    if (!compareDataMounted) return;
    if (!response.ok || !result.success) throw new Error(result.error || 'Unable to fetch Compare Data');
    compareDataModel.records = Array.isArray(result.records) ? result.records : [];
    compareDataSetState('Fetch completed. Saved values will be used until the next manual fetch.');
    compareDataRender();
    if (typeof showToast === 'function') showToast('Compare Data fetched and saved', 'ok');
  } catch (error) {
    compareDataSetState(error.message || 'Unable to fetch Compare Data', true);
    if (typeof showToast === 'function') showToast(error.message || 'Unable to fetch Compare Data', 'err');
  } finally {
    compareDataModel.busy = false;
    if (fetchButton) fetchButton.disabled = false;
    const saveButton = document.getElementById('compareDataSaveBtn');
    if (saveButton) saveButton.disabled = false;
  }
}

async function loadCompareData() {
  const params = new URLSearchParams(window.location.search);
  compareDataModel.ids = [...new Set(String(params.get('historyIds') || '').split(',').map(value => value.trim()).filter(value => /^\d+$/.test(value)))].slice(0, 50);
  if (!compareDataModel.ids.length) {
    compareDataSetState('Select one or more History records before opening Compare Data.', true);
    return;
  }
  try {
    const response = await fetch('/history/compare-data?ids=' + encodeURIComponent(compareDataModel.ids.join(',')), { cache: 'no-store' });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) throw new Error(result.error || 'Unable to load Compare Data');
    compareDataModel.records = Array.isArray(result.records) ? result.records : [];
    compareDataSetState('Saved Compare Data loaded. No Facebook fetch was performed.');
    compareDataRender();
  } catch (error) {
    if (!compareDataMounted) return;
    compareDataSetState(error.message || 'Unable to load Compare Data', true);
  }
}

function handleCompareDataInput(event) {
  if (event.target.matches('[data-compare-field]')) compareDataUpdateRow(event.target);
}
function mountCompareData() {
  const saveButton = document.getElementById('compareDataSaveBtn');
  const fetchButton = document.getElementById('compareDataFetchBtn');
  if (!saveButton || !fetchButton || compareDataMounted) return;
  compareDataMounted = true;
  document.addEventListener('input', handleCompareDataInput);
  saveButton.addEventListener('click', handleCompareDataSave);
  fetchButton.addEventListener('click', compareDataFetchLatest);
  const title = document.getElementById('pageTitle');
  if (title) title.innerHTML = (typeof icon === 'function' ? icon('board', 18) : '') + ' Compare Data';
  loadCompareData();
}
function handleCompareDataSave() { compareDataSave(true); }
function unmountCompareData(event) {
  const route = event?.detail?.route;
  if (route && route.file !== 'compare-data.html') return;
  if (!compareDataMounted) return;
  compareDataMounted = false;
  document.removeEventListener('input', handleCompareDataInput);
}
document.addEventListener('publisher:route-unmount', unmountCompareData);
if (document.body.dataset.page === 'compare-data') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountCompareData, { once: true });
  else mountCompareData();
}
