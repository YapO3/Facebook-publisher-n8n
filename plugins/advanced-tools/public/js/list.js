// === public/js/list.js ===
let motorListLoaded = false;
let motorListColumns = [];
let motorListSourceRows = [];
let motorListAllRows = [];
let motorListRows = [];
let motorListDuplicateCount = 0;
let motorListBrandColumn = null;
let motorListActiveBrand = '';

function escapeMotorListHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

function setMotorListStatus(message, isError) {
  const el = document.getElementById('listStatus');
  if (!el) return;
  el.textContent = message;
  el.style.color = isError ? '#d9534f' : '';
}

function findMotorListColumn(columns, patterns) {
  return columns.find(column => patterns.some(pattern => pattern.test(column.label) || pattern.test(column.key))) || null;
}

function motorListDisplayColumns(columns) {
  return [
    { label: 'ID', patterns: [/^id$/i, /motor[_ ]?id/i, /product[_ ]?id/i] },
    { label: 'Brand', patterns: [/^brand$/i, /^make$/i, /manufacturer/i, /jenama/i] },
    { label: 'Model', patterns: [/^model$/i, /motor[_ ]?name/i, /nama/i] },
    { label: 'Price', patterns: [/price/i, /harga/i, /monthly/i, /installment/i, /ansuran/i, /bulan/i] }
  ].map(definition => ({
    label: definition.label,
    source: findMotorListColumn(columns, definition.patterns)
  }));
}

function normaliseMotorListValue(value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

function dedupeMotorListRows(rows, columns) {
  const displayColumns = motorListDisplayColumns(columns);
  const brandColumn = displayColumns.find(column => column.label === 'Brand')?.source;
  const modelColumn = displayColumns.find(column => column.label === 'Model')?.source;

  // Keep the original rows when the sheet does not have recognisable Brand/Model columns.
  if (!brandColumn || !modelColumn) return rows;

  const seen = new Set();
  return rows.filter(row => {
    const brand = normaliseMotorListValue(row[brandColumn.key]);
    const model = normaliseMotorListValue(row[modelColumn.key]);

    // Do not merge incomplete rows because they may contain useful source data.
    if (!brand || !model) return true;

    const key = `${brand}::${model}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function populateMotorListBrandFilter() {
  const select = document.getElementById('listBrandFilter');
  if (!select) return;

  const currentValue = motorListActiveBrand;
  const values = new Map();
  motorListAllRows.forEach(row => {
    const brand = String(motorListBrandColumn ? row[motorListBrandColumn.key] : '').trim().replace(/\s+/g, ' ');
    if (!brand) return;
    const key = normaliseMotorListValue(brand);
    if (!values.has(key)) values.set(key, brand);
  });

  const options = [...values.entries()]
    .sort((left, right) => left[1].localeCompare(right[1], undefined, { sensitivity: 'base' }))
    .map(([value, label]) => '<option value="' + escapeMotorListHtml(value) + '">' + escapeMotorListHtml(label) + '</option>')
    .join('');
  select.innerHTML = '<option value="">All brands</option>' + options;
  select.value = values.has(currentValue) ? currentValue : '';
  select.disabled = !motorListBrandColumn || values.size === 0;
}

function renderMotorListTable() {
  const wrap = document.getElementById('listTableWrap');
  if (!wrap) return;
  const rows = motorListActiveBrand && motorListBrandColumn
    ? motorListAllRows.filter(row => normaliseMotorListValue(row[motorListBrandColumn.key]) === motorListActiveBrand)
    : motorListAllRows;
  motorListRows = rows;
  if (!motorListColumns.length) {
    wrap.innerHTML = '<div style="padding:32px 8px;text-align:center;opacity:.6">The Google Sheet is empty.</div>';
    return;
  }
  const displayColumns = motorListDisplayColumns(motorListColumns);
  const head = displayColumns.map(column => '<th style="padding:10px 8px;text-align:left;white-space:nowrap">' + column.label + '</th>').join('') + '<th style="padding:10px 8px;text-align:right;white-space:nowrap">Action</th>';
  const body = rows.length
    ? rows.map((row, index) => '<tr style="border-top:1px solid rgba(128,128,128,.18)">' + displayColumns.map(column => '<td style="padding:10px 8px;vertical-align:top">' + escapeMotorListHtml(column.source ? row[column.source.key] : '') + '</td>').join('') + '<td style="padding:10px 8px;text-align:right;vertical-align:top"><button type="button" class="motor-create-btn" data-row-index="' + index + '" data-icon="sparkles">Create</button></td></tr>').join('')
    : '<tr><td colspan="' + (displayColumns.length + 1) + '" style="padding:32px 8px;text-align:center;opacity:.6">No rows found.</td></tr>';
  wrap.innerHTML = '<table style="width:100%;border-collapse:collapse;min-width:680px"><thead><tr style="border-bottom:1px solid rgba(128,128,128,.25)">' + head + '</tr></thead><tbody>' + body + '</tbody></table>';
  wrap.querySelectorAll('.motor-create-btn').forEach(button => {
    button.addEventListener('click', () => createPosterFromMotor(Number(button.dataset.rowIndex)));
  });
}

function updateMotorListFilterStatus() {
  const status = document.getElementById('listStatus');
  if (!status || !motorListLoaded) return;
  const duplicateHint = motorListDuplicateCount
    ? ` · ${motorListDuplicateCount} duplicate${motorListDuplicateCount === 1 ? '' : 's'} hidden`
    : '';
  status.textContent = motorListActiveBrand
    ? `${motorListRows.length} of ${motorListAllRows.length} rows shown${duplicateHint}`
    : `${motorListRows.length} unique rows loaded${duplicateHint}`;
}

function filterMotorListByBrand() {
  const select = document.getElementById('listBrandFilter');
  motorListActiveBrand = normaliseMotorListValue(select ? select.value : '');
  renderMotorListTable();
  updateMotorListFilterStatus();
}

function renderMotorList(data) {
  const columns = Array.isArray(data.columns) ? data.columns : [];
  const sourceRows = Array.isArray(data.rows) ? data.rows : [];
  const rows = dedupeMotorListRows(sourceRows, columns);
  const displayColumns = motorListDisplayColumns(columns);
  motorListColumns = columns;
  motorListSourceRows = sourceRows;
  motorListAllRows = rows;
  motorListRows = rows;
  motorListDuplicateCount = sourceRows.length - rows.length;
  motorListBrandColumn = displayColumns.find(column => column.label === 'Brand')?.source || null;
  motorListActiveBrand = '';
  populateMotorListBrandFilter();
  renderMotorListTable();
}

function createPosterFromMotor(index) {
  const row = motorListRows[index];
  if (!row) return;
  try {
    sessionStorage.setItem('posterGeneratorMotor', JSON.stringify({
      row,
      columns: motorListColumns,
      // Keep the compact table deduplicated, but pass every source row so
      // Poster Generator can offer all colour variants for this motor.
      rows: motorListSourceRows.length ? motorListSourceRows : motorListRows,
      selectedAt: Date.now()
    }));
    window.location.href = 'poster-generator.html';
  } catch (error) {
    console.error('❌ Failed to prepare poster generator:', error);
    if (typeof showToast === 'function') showToast('Unable to open Poster Generator', 'err');
  }
}

async function loadMotorList(forceRefresh) {
  const button = document.getElementById('listRefreshBtn');
  if (button) button.disabled = true;
  setMotorListStatus('Loading…');
  try {
    const url = '/api/motor-list' + (forceRefresh ? '?refresh=1' : '');
    const response = await fetch(url);
    const responseText = await response.text();
    let payload = {};
    try { payload = responseText ? JSON.parse(responseText) : {}; } catch (e) {
      if (!response.ok) throw new Error(`Server route unavailable (HTTP ${response.status}). Restart the FB Publisher server.`);
      throw new Error('The server returned an invalid response.');
    }
    if (!response.ok || !payload.success) throw new Error(payload.error || 'Failed to load Google Sheet');
    renderMotorList(payload);
    motorListLoaded = true;
    const duplicateHint = motorListDuplicateCount
      ? ` · ${motorListDuplicateCount} duplicate${motorListDuplicateCount === 1 ? '' : 's'} hidden`
      : '';
    const sourceHint = payload.stale ? ' · fallback snapshot' : '';
    setMotorListStatus(`${motorListRows.length} unique rows loaded${duplicateHint}${sourceHint}`);
    const status = document.getElementById('listStatus');
    if (status) status.title = payload.warning || '';
  } catch (error) {
    console.error('❌ Failed to load motor list:', error);
    const wrap = document.getElementById('listTableWrap');
    const hint = /Server route unavailable/i.test(error.message)
      ? 'Restart the FB Publisher server, then try again.'
      : 'Make sure the Sheet is shared for viewing, then try again.';
    if (wrap) wrap.innerHTML = '<div role="alert" style="padding:24px;text-align:center;color:#d9534f;border:1px solid rgba(217,83,79,.35);border-radius:12px;background:rgba(217,83,79,.08)"><b>Google Sheet failed to load</b><br><small style="display:block;margin:8px 0 14px;opacity:.85">' + hint + '</small><button type="button" onclick="loadMotorList(true)" style="background:#d9534f;color:#fff">Retry</button></div>';
    setMotorListStatus('Load failed', true);
  } finally {
    if (button) button.disabled = false;
  }
}

loadMotorList(false);
