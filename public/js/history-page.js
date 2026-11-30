// === public/js/history-page.js（只读历史快照） ===
let histCache = [], histFilterMode = 'all', histQuery = '', histAdminMode = false;
let histViewMode = localStorage.getItem('history_view_mode') === 'grid' ? 'grid' : 'list';
let histGroupsCache = [];
let histSelectedIds = new Set();
const historyMediaUrl = n => '/images/' + String(n || '').split('/').map(encodeURIComponent).join('/');

function parseHistoryJson(value, fallback) {
  try { return JSON.parse(value || '') ?? fallback; } catch (_) { return fallback; }
}

function historySafeFacebookPostUrl(value) {
  try {
    const parsed = new URL(String(value || '').trim());
    if (!['http:', 'https:'].includes(parsed.protocol)) return '';
    if (!(parsed.hostname === 'facebook.com' || parsed.hostname.endsWith('.facebook.com'))) return '';
    const standardPost = /\/(?:posts\/[^/?#]+|permalink\/[^/?#]+|permalink\.php|story\.php|photo\.php|videos\/[^/?#]+|share\/p\/[^/?#]+)(?:[/?#]|$)/i.test(parsed.pathname + parsed.search);
    const groupMultiPermalink = /^\/groups\/[^/?#]+\/?$/i.test(parsed.pathname) && /^[0-9,]+$/.test(parsed.searchParams.get('multi_permalinks') || '');
    return standardPost || groupMultiPermalink ? parsed.toString() : '';
  } catch (_) {
    return '';
  }
}

async function copyHistoryPostUrl(event, button) {
  event.stopPropagation();
  const url = String(button?.dataset?.historyCopyUrl || '').trim();
  if (!url) return;
  try {
    await navigator.clipboard.writeText(url);
  } catch (_) {
    const input = document.createElement('textarea');
    input.value = url;
    input.style.position = 'fixed';
    input.style.opacity = '0';
    document.body.appendChild(input);
    input.select();
    document.execCommand('copy');
    input.remove();
  }
  if (typeof showToast === 'function') showToast('Facebook Group post URL copied', 'ok');
}

// [RULE: publisher.group-lists]
function historyFailure(item) {
  return item.status === 'failed' || item.status === 'checkpoint' || (item.status !== 'partial' && !!String(item.error || '').trim());
}

function historyRetryable(item) {
  return historyFailure(item) || !!item.dryRun || item.status === 'test-filled' || item.status === 'ready_for_group_selection';
}

function historyGroupSignature(item) {
  const stable = {
    mode: item.mode || '',
    source: item.source || '',
    name: item.name || '',
    account: item.account || '',
    message: item.message || '',
    excerpt: item.excerpt || '',
    images: parseHistoryJson(item.images, []),
    groups: parseHistoryJson(item.groups, []),
    extra: parseHistoryJson(item.extra, null)
  };
  return JSON.stringify(stable, (_, value) => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').toLowerCase() : value);
}

function buildHistoryGroups(items) {
  const grouped = [];
  const bySignature = new Map();
  const retryWindow = 15 * 60 * 1000;
  items.forEach(item => {
    const signature = historyGroupSignature(item);
    const candidates = bySignature.get(signature) || [];
    const timestamp = new Date(item.at).getTime();
    const group = candidates.find(candidate => {
      const closeToExisting = candidate.items.some(existing => Math.abs(timestamp - new Date(existing.at).getTime()) <= retryWindow);
      return closeToExisting && (historyRetryable(item) || candidate.items.some(historyRetryable));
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
    group.items.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
    group.primary = group.items.find(item => item.status === 'posted') || group.items[0];
    group.hasRetry = group.items.length > 1;
  });
  return grouped;
}

function historyGroupStatusChip(group) {
  const posted = group.items.find(item => item.status === 'posted');
  return histStatusChip(posted || group.primary);
}

function historyGroupLogLabel(group) {
  return group.hasRetry ? icon('scroll', 11) + ' Log · ' + group.items.length + ' attempts' : icon('scroll', 11) + ' Log';
}

async function loadHistory(){
  try { 
    const responses = await Promise.all([fetch('/history'), fetch('/settings/admin')]);
    if (!responses[0].ok) throw new Error('HTTP ' + responses[0].status + ' while loading history');
    histCache = await responses[0].json();
    const availableIds = new Set(histCache.map(item => String(item.id)));
    histSelectedIds = new Set([...histSelectedIds].filter(id => availableIds.has(id)));
    histAdminMode = responses[1].ok ? !!(await responses[1].json()).on : false;
    renderHistory(); 
  } catch (e) { 
    console.error('loadHistory error:', e); 
  }
}

function syncHistoryAdminUI(){
  const clearButton = document.getElementById('histClearAllBtn');
  if (clearButton) clearButton.style.display = histAdminMode ? '' : 'none';
}

function syncHistoryViewUI(){
  document.querySelectorAll('#histViewToggle [data-view]').forEach(function(button){
    const active = button.dataset.view === histViewMode;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}

function syncHistorySelectionUI() {
  const count = histSelectedIds.size;
  const button = document.getElementById('histCompareBtn');
  const countNode = document.getElementById('histCompareCount');
  if (button) button.disabled = count === 0;
  if (countNode) countNode.textContent = String(count);
  document.querySelectorAll('[data-history-select]').forEach(input => {
    input.checked = histSelectedIds.has(String(input.dataset.historySelect));
  });
}

function toggleHistorySelection(id, checked) {
  const key = String(id || '').trim();
  if (!key) return;
  if (checked) histSelectedIds.add(key); else histSelectedIds.delete(key);
  syncHistorySelectionUI();
}

function openSelectedCompareData() {
  const ids = [...histSelectedIds].filter(Boolean);
  if (!ids.length) return;
  const destination = 'compare-data.html?historyIds=' + encodeURIComponent(ids.join(','));
  if (typeof window.goPage === 'function') window.goPage(destination);
  else window.location.href = destination;
}

function setHistView(mode){
  histViewMode = mode === 'grid' ? 'grid' : 'list';
  localStorage.setItem('history_view_mode', histViewMode);
  syncHistoryViewUI();
  renderHistory();
}

function setHistFilter(mode){
  histFilterMode = mode;
  document.querySelectorAll('#histFilterBar [data-f]').forEach(function(b){
    b.classList.toggle('on', b.dataset.f === mode);
  });
  if (mode === 'range') openCal('ht', 'htRangeBtn'); else closeCal('ht');
  htUpdateLabel();
  renderHistory();
}

function setHistSearch(value){
  histQuery = String(value || '').trim().toLowerCase();
  const clear = document.getElementById('histSearchClear');
  if (clear) clear.classList.toggle('is-visible', !!histQuery);
  renderHistory();
}

function clearHistSearch(){
  const input = document.getElementById('histSearch');
  if (input) input.value = '';
  setHistSearch('');
  if (input) input.focus();
}

function histMatches(item){
  if (!histQuery) return true;
  const searchable = [
    item.name, item.message, item.excerpt, item.account,
    item.status, item.mode, item.source, item.error, item.at,
    new Date(item.at).toLocaleString()
  ].filter(Boolean).join(' ').toLowerCase();
  return searchable.includes(histQuery);
}

function htPass(item){
  const p = calState.ht.pick;
  if (histFilterMode !== 'range' || !p.a) return true;
  const ts = new Date(item.at).getTime();
  const lo = Math.min(p.a, p.b || p.a), hi = Math.max(p.a, p.b || p.a) + 86399999;
  return ts >= lo && ts <= hi;
}

function htUpdateLabel(){
  const el = document.getElementById('htLabel'); if (!el) return;
  const p = calState.ht.pick;
  if (histFilterMode === 'range' && p.a) {
    el.textContent = dmy(Math.min(p.a, p.b || p.a)) + (p.b ? ' → ' + dmy(Math.max(p.a, p.b || p.a)) : ' → …');
    el.style.display = '';
  } else if (histFilterMode === 'range') { 
    el.textContent = 'Pick a range…'; 
    el.style.display = ''; 
  } else {
    el.style.display = 'none'; 
  }
}

function clearHistConfirm(){
  if (!histAdminMode) return showToast('Admin Mode is required to delete history', 'err');
  showConfirm({ 
    icon:'trash', 
    title:'Clear all history?', 
    msg:'This cannot be undone.', 
    yesText:'Clear', 
    yesBg:'#d9534f', 
    onYes: async () => {
      const response = await fetch('/history/clear', { method:'POST' });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        return showToast(data.error || 'Unable to clear history', 'err');
      }
      showToast('History cleared', 'ok');
      loadHistory();
    }
  });
}

function delHistItem(id){
  if (!histAdminMode) return showToast('Admin Mode is required to delete history', 'err');
  showConfirm({ 
    icon:'trash', 
    title:'Delete this record?', 
    msg:'Only removes the history entry.', 
    yesText:'Delete', 
    onYes: async () => {
      const response = await fetch('/history/delete', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ id }) });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        return showToast(data.error || 'Unable to delete history record', 'err');
      }
      showToast('Record deleted', 'ok');
      loadHistory();
    }
  });
}

/* ===== 📜 History 状态徽章 ===== */
function histStatusChip(item){
  const c = (txt, st) => '<span class="history-chip ' + st + '">' + txt + '</span>';
  if (item.status === 'uploaded')    return c(icon('upload', 10) + ' UPLOADED · NOT PUBLISHED', 'history-chip--test');
  if (item.status === 'test-filled') return c(icon('warn', 10) + ' TEST · NOT PUBLISHED', 'history-chip--test');
  if (item.status === 'ready_for_group_selection') return c(icon('users', 10) + ' PENDING', 'history-chip--ready');
  if (item.status === 'failed')      return c(icon('xCircle', 10) + ' FAILED', 'history-chip--failed');
  if (item.status === 'partial')     return c(icon('warn', 10) + ' PARTIAL', 'history-chip--partial');
  if (item.status === 'checkpoint')  return c(icon('ban', 10) + ' BLOCKED', 'history-chip--checkpoint');
  return c(icon('checkCircle', 10) + ' SUCCESS', 'history-chip--posted');
}

function exportHistoryCsv(){
  window.location.href = '/history/export.csv';
}

function historyResult(item) {
  if (item.status === 'posted') return { label: 'Success', className: 'history-result--success', iconName: 'checkCircle' };
  if (item.status === 'uploaded') return { label: 'Media uploaded · Not published', className: 'history-result--test', iconName: 'upload' };
  if (item.status === 'partial') return { label: 'Partial · some groups skipped or failed', className: 'history-result--partial', iconName: 'warn' };
  if (historyFailure(item)) return { label: 'Failed', className: 'history-result--failed', iconName: 'xCircle' };
  if (item.status === 'test-filled') return { label: 'Test only · Not published', className: 'history-result--test', iconName: 'warn' };
  if (item.status === 'ready_for_group_selection') return { label: 'Pending', className: 'history-result--pending', iconName: 'clock' };
  return { label: 'Blocked', className: 'history-result--failed', iconName: 'ban' };
}

function historyPublishedAt(item) {
  const dt = new Date(item.at);
  return dmy(dt) + ' · ' + dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' (' + tzLabel() + ')';
}

// [RULE: history.record]
function scrollHistoryTo(position) {
  const scrollRoot = document.scrollingElement || document.documentElement;
  const top = position === 'bottom'
    ? Math.max(0, scrollRoot.scrollHeight - window.innerHeight)
    : 0;
  window.scrollTo({ top, behavior: 'smooth' });
}

// [RULE: ui.consistency]
function setHistoryPageTitle() {
  const pageTitle = document.getElementById('pageTitle');
  if (pageTitle) pageTitle.innerHTML = icon('scroll', 18) + ' History';
}

// [RULE: history.record]
/* ===== 📜 History 渲染（完整最终版） ===== */
function renderHistory(){
  const el = document.getElementById('histList'); if (!el) return;
  syncHistoryAdminUI();
  syncHistoryViewUI();
  el.classList.toggle('is-grid', histViewMode === 'grid');
  const list = histCache.filter(item => htPass(item) && histMatches(item));
  const groups = buildHistoryGroups(list);
  histGroupsCache = groups;
  document.getElementById('histCount').textContent = groups.length;
  const resultMeta = document.getElementById('histResultMeta');
  if (resultMeta) {
    const groupedSuffix = list.length > groups.length ? ' · ' + list.length + ' attempts' : '';
    resultMeta.textContent = 'Showing ' + groups.length + ' of ' + histCache.length + ' entr' + (histCache.length === 1 ? 'y' : 'ies') + groupedSuffix;
  }
  if (!groups.length) {
    const filtered = !!histQuery || (histFilterMode === 'range' && calState.ht.pick.a);
    el.innerHTML = '<div class="card history-empty">' +
      '<span class="history-empty-icon">' + icon(filtered ? 'search' : 'folder', 52) + '</span>' +
      '<b>' + (filtered ? 'No matching records' : 'No history yet') + '</b>' +
      '<small>' + (filtered ? 'Try another search term or date range.' : 'Publish records will appear here after your next post.') + '</small></div>';
    return;
  }
  const chip = (txt, st) => '<span class="history-chip ' + st + '">' + txt + '</span>';
  el.innerHTML = groups.map((group, groupIndex) => {
    const item = group.primary;
    let imgs = [];
    try { imgs = JSON.parse(item.images || '[]'); } catch (e) {}
    const cover = imgs[0];
    const vid = cover && isVideo(cover);
    const dt = new Date(item.at);
    const isMp = item.mode === 'marketplace';
    const isSocial = item.mode === 'social';
    const isAuto = item.source === 'auto';
    const result = historyResult(item);
    return `
    <article class="history-record"
      onclick="openHistView(${item.id})" title="View (read-only)">
      <div class="history-record-inner">
        <label class="history-select-control" onclick="event.stopPropagation()" title="Select for Compare Data">
          <input type="checkbox" data-history-select="${item.id}" ${histSelectedIds.has(String(item.id)) ? 'checked' : ''} onchange="toggleHistorySelection(${item.id}, this.checked)" aria-label="Select ${esc(item.name || 'History record')} for Compare Data">
          <span aria-hidden="true"></span>
        </label>
        ${cover
          ? `<div class="history-cover">${vid
            ? `<video src="${historyMediaUrl(cover)}" muted style="pointer-events:none"></video>`
            : `<img src="${historyMediaUrl(cover)}" onerror="this.remove()">`}</div>`
          : `<div class="history-cover"><span style="opacity:.45">${isMp ? icon('cart', 34) : isSocial ? icon('globe', 34) : icon('pencil', 34)}</span></div>`}
        <div class="history-record-body">
          <div class="history-record-title-row">
            <b class="history-record-title" title="${esc(item.name)}">${esc(item.name)}</b>
          </div>
          <div class="history-record-tags">
            <div class="history-record-tag-row">${chip(isMp ? icon('cart', 10) + ' Marketplace' : isSocial ? icon('globe', 10) + ' TikTok' : icon('users', 10) + ' Group Post', isMp ? 'history-chip--marketplace' : isSocial ? 'history-chip--source' : 'history-chip--group')}</div>
            <div class="history-record-tag-row">${chip(isAuto ? icon('zap', 10) + ' Schedule Auto' : icon('cursor', 10) + ' Manual', 'history-chip--source')}</div>
          </div>
          <div class="history-meta">
            <span class="history-published-at">${icon('clock', 11)} <b>Published:</b> ${historyPublishedAt(item)}</span>
            <span class="history-result ${result.className}">${icon(result.iconName, 11)} <b>Result:</b> ${result.label}</span>
            ${item.account ? '<span>' + icon('user', 11) + ' ' + esc(item.account) + '</span>' : ''}
          </div>
          ${item.error ? '<small class="history-error">' + icon('xCircle', 11) + ' ' + esc(item.error) + '</small>' : ''}
          <div class="history-flags">
            ${historyGroupStatusChip(group)}
            ${group.hasRetry ? chip(icon('refresh', 10) + ' ' + group.items.length + ' attempts', 'history-chip--source') : ''}
            ${chip(item.dryRun ? icon('warn', 10) + ' Test Mode' : icon('zap', 10) + ' Live', item.dryRun ? 'history-chip--test' : 'history-chip--live')}
            ${chip(icon('clock', 10) + ' Wait ' + item.waitSec + 's', 'history-chip--group')}
          </div>
        </div>
        <div class="history-record-actions">
          <button class="history-log-btn" type="button" title="View attempt log" onclick="event.stopPropagation();openHistLog(${groupIndex})">${historyGroupLogLabel(group)}</button>
          ${histAdminMode ? `<button class="mini-btn del history-delete" title="Delete record" aria-label="Delete" onclick="event.stopPropagation();delHistItem(${item.id})">${icon('x', 14)}</button>` : ''}
        </div>
      </div>
    </article>`;
  }).join('');
  syncHistorySelectionUI();
}

/* ===== 🔍 History 查看窗（Read-only Review） ===== */
function marketplaceDetails(item, extra) {
  const source = extra && typeof extra === 'object' ? extra : {};
  const value = key => source[key] !== undefined ? source[key] : item[key];
  return {
    accountEmail: source.accountEmail || item.accountEmail || '',
    listingType: value('listingType'), vehicleType: value('vehicleType'), year: value('year'),
    make: value('make'), model: value('model'), mileage: value('mileage'),
    fuelType: value('fuelType'), transmission: value('transmission'),
    price: value('price'), location: value('location'), description: value('description'),
    promote: source.promote !== undefined ? source.promote : item.promote
  };
}

function historyHoverControlHtml(controlHtml, text) {
  return '<div class="history-hover-control">' + controlHtml +
    '<span class="history-hover-control-viewport" aria-hidden="true"><span class="history-hover-control-track">' +
    esc(text || '') + '</span></span></div>';
}

// [RULE: publisher.group-lists]
function renderHistoryGroupTargets(groups, groupResults, isMarketplace) {
  const targets = Array.isArray(groups) ? groups : [];
  const results = Array.isArray(groupResults) ? groupResults : [];
  document.getElementById('hvGrpCount').textContent = targets.length;
  const groupResultFor = group => {
    const id = String(group.id || group.groupId || '');
    const url = String(group.url || group.groupUrl || '').trim().toLowerCase().replace(/\/+$/, '').replace(/^https?:\/\/(www\.)?/, '');
    const name = String(group.name || group.group || group.groupName || '').trim().toLowerCase();
    return results.find(result => id && String(result.id || result.groupId || '') === id)
      || results.find(result => url && String(result.url || result.groupUrl || '').trim().toLowerCase().replace(/\/+$/, '').replace(/^https?:\/\/(www\.)?/, '') === url)
      || results.find(result => name && String(result.name || result.group || result.groupName || '').trim().toLowerCase() === name)
      || null;
  };
  const labels = { posted: 'Posted', uploaded: 'Uploaded · not published', 'test-filled': 'Test only', failed: 'Failed', checkpoint: 'Checkpoint', skipped: 'Skipped' };
  const colors = { posted: '#1e7e34', uploaded: '#9a6b00', 'test-filled': '#9a6b00', failed: '#b02a2a', checkpoint: '#c75c00', skipped: '#9a6b00' };
  document.getElementById('hvGroups').innerHTML = targets.map(group => {
    const name = String(group.name || group.group || group.groupName || 'Unknown group');
    const result = groupResultFor(group);
    const state = result?.status || (isMarketplace ? 'selected' : '');
    const stateLabel = labels[state] || (state === 'selected' ? 'Selected' : '');
    const detail = result?.error ? ' title="' + esc(result.error) + '"' : '';
    const status = stateLabel ? '<small' + detail + ' style="font-size:10px;font-weight:700;color:' + (colors[state] || 'var(--mut)') + '">' + esc(stateLabel) + '</small>' : '';
    const postUrl = historySafeFacebookPostUrl(result?.postUrl || group.postUrl || '');
    const postActions = postUrl
      ? '<span class="history-target-actions" onclick="event.stopPropagation()"><a class="history-link-action" href="' + esc(postUrl) + '" target="_blank" rel="noopener noreferrer">Open post</a><button type="button" class="history-link-action" data-history-copy-url="' + esc(postUrl) + '" onclick="copyHistoryPostUrl(event, this)">Copy URL</button></span>'
      : '';
    return '<span style="background:rgba(24,119,242,.15);border:1px solid rgba(24,119,242,.4);padding:4px 10px;border-radius:999px;font-size:13px;display:inline-flex;align-items:center;gap:6px;max-width:100%;flex-wrap:wrap">' +
      icon('users', 11) + '<span style="max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="' + esc(name) + '">' + esc(name) + '</span>' + status + postActions + '</span>';
  }).join('') || '<small style="opacity:.5">(no groups)</small>';
}

function setupHistoryHoverMarquees(root) {
  if (!root) return;
  root.querySelectorAll('.history-hover-control').forEach(control => {
    const viewport = control.querySelector('.history-hover-control-viewport');
    const track = control.querySelector('.history-hover-control-track');
    const nativeControl = control.querySelector('input, select');
    if (!viewport || !track || !nativeControl) return;

    const text = nativeControl.tagName === 'SELECT'
      ? (nativeControl.selectedOptions[0] ? nativeControl.selectedOptions[0].textContent.trim() : '')
      : nativeControl.value;
    track.textContent = text;
    nativeControl.title = text;

    const viewportStyle = getComputedStyle(viewport);
    const contentWidth = viewport.clientWidth -
      parseFloat(viewportStyle.paddingLeft) - parseFloat(viewportStyle.paddingRight);
    const overflowDistance = Math.max(0, track.scrollWidth - contentWidth);
    const distance = overflowDistance ? overflowDistance + 4 : 0;
    control.style.setProperty('--history-marquee-distance', distance + 'px');
    control.style.setProperty('--history-marquee-duration', Math.max(3, Math.min(12, 2 + distance * 0.04)) + 's');
    control.classList.toggle('is-overflow', overflowDistance > 1);
  });
}

function mpReadonlyHtml(x){
  const VEH = typeof VEHICLE_TYPE_DICT !== 'undefined' ? VEHICLE_TYPE_DICT : [];
  const FUEL = typeof FUEL_TYPE_DICT !== 'undefined' ? FUEL_TYPE_DICT : [];
  const TRANS = typeof TRANSMISSION_DICT !== 'undefined' ? TRANSMISSION_DICT : [];
  const LOC = typeof LOCATION_DICT !== 'undefined' ? LOCATION_DICT : [];
  const CATALOG = typeof MOTORCYCLE_MODEL_OPTIONS !== 'undefined' ? MOTORCYCLE_MODEL_OPTIONS : {};
  const BRANDS = Object.keys(CATALOG);
  const MODELS = CATALOG[x.make] || [];
  const ro = 'disabled aria-disabled="true" tabindex="-1"';
  const selectStyle = 'width:100%;padding:8px 10px;border-radius:8px;border:1px solid rgba(128,128,128,.4);background:transparent;color:inherit;font-size:14px';
  const inputStyle = selectStyle;
  const sel = (key, label, values) => `
    <div style="flex:1;min-width:150px"><small style="opacity:.6">${label}</small>
      ${historyHoverControlHtml(`<select data-history-k="${key}" ${ro} style="${selectStyle}">
        <option value="">--</option>
        ${values.map(value => `<option value="${esc(value)}" ${value === x[key] ? 'selected' : ''}>${esc(value)}</option>`).join('')}
      </select>`, values.includes(x[key]) ? x[key] : '')}</div>`;
  const catalogSel = (key, label, values) => `
    <div style="flex:1;min-width:150px"><small style="opacity:.6">${label}</small>
      ${historyHoverControlHtml(`<select data-history-k="${key}" ${ro} style="${selectStyle}">
        <option value="">Select ${label.toLowerCase()}...</option>
        ${values.map(value => `<option value="${esc(value)}" ${value === x[key] ? 'selected' : ''}>${esc(value)}</option>`).join('')}
        ${x[key] && !values.includes(x[key]) ? `<option value="${esc(x[key])}" selected>${esc(x[key])}</option>` : ''}
      </select>`, x[key] || '')}</div>`;
  const inp = (key, label) => `
    <div style="flex:1;min-width:130px"><small style="opacity:.6">${label}</small>
      ${historyHoverControlHtml(`<input data-history-k="${key}" ${ro} value="${esc(x[key] || '')}" style="${inputStyle}">`, x[key] || '')}</div>`;
  let yearOpts = '';
  for (let year = new Date().getFullYear() + 1; year >= 2000; year--)
    yearOpts += `<option value="${year}" ${String(year) === String(x.year) ? 'selected' : ''}>${year}</option>`;

  return `
  <div class="history-marketplace-form">
      <b style="font-size:14px;opacity:.7">${icon('cart', 15)} LISTING DETAILS <small style="opacity:.5">(Read-only snapshot)</small></b>
      <div style="display:flex;flex-wrap:wrap;gap:10px;margin:8px 0 14px">
        <div style="flex:1;min-width:150px"><small style="opacity:.6">Listing type</small>
        ${historyHoverControlHtml(`<select data-history-k="listingType" ${ro} style="${selectStyle}">
          <option value="vehicle" ${x.listingType === 'vehicle' ? 'selected' : ''}>Vehicle</option>
          <option value="item" ${x.listingType === 'item' ? 'selected' : ''}>Item</option>
        </select>`, x.listingType === 'item' ? 'Item' : 'Vehicle')}</div>
        ${sel('vehicleType', 'Vehicle type', VEH)}
        <div style="flex:1;min-width:110px"><small style="opacity:.6">Year</small>
        ${historyHoverControlHtml(`<select data-history-k="year" ${ro} style="${selectStyle}">
          <option value="">--</option>${yearOpts}
        </select>`, x.year || '')}</div>
      ${catalogSel('make', 'Make', BRANDS)}
      ${catalogSel('model', 'Model', MODELS)}
      ${inp('mileage', 'Mileage')}
      ${sel('fuelType', 'Fuel type', FUEL)}
      ${sel('transmission', 'Transmission', TRANS)}
      ${inp('price', 'Price (RM)')}
      <div style="flex:1;min-width:200px"><small style="opacity:.6">${icon('mapPin', 13)} Location</small>
        ${historyHoverControlHtml(`<input data-history-k="location" ${ro} value="${esc(x.location || '')}" style="${inputStyle}">`, x.location || '')}
      </div>
      <div style="flex:1 1 100%"><small style="opacity:.6">${icon('pencil', 13)} Description</small>
        <textarea data-history-k="description" ${ro} style="width:100%;min-height:160px;border:1px solid rgba(128,128,128,.4);border-radius:10px;padding:10px;font-size:14px;line-height:1.6;background:transparent;color:inherit">${esc(x.description || '')}</textarea>
      </div>
      <label style="flex:1 1 100%;display:flex;gap:8px;align-items:center;cursor:default">
        <input type="checkbox" data-history-k="promote" ${ro} ${x.promote ? 'checked' : ''} style="width:18px;height:18px">
        <span>${icon('rocket', 14)} Promote listing after publish</span>
      </label>
    </div>
  </div>`;
}

function openHistView(id){
  const item = histCache.find(x => x.id === id); if (!item) return;
  const imgs = JSON.parse(item.images || '[]');
  const groups = JSON.parse(item.groups || '[]');
  const extra = JSON.parse(item.extra || 'null');
  const groupResults = Array.isArray(extra?.groupResults) ? extra.groupResults : [];
  const dt = new Date(item.at);
  const isMp = item.mode === 'marketplace';
  const isSocial = item.mode === 'social';

  document.getElementById('hvIcon').innerHTML = icon(isMp ? 'cart' : isSocial ? 'globe' : 'pencil', 18);
  document.getElementById('hvTitle').textContent = item.name;
  document.getElementById('hvStatus').innerHTML = histStatusChip(item);
  const result = historyResult(item);
  document.getElementById('hvMeta').innerHTML = icon('clock', 11) + ' <b>Published:</b> ' + historyPublishedAt(item) +
    ' · ' + icon(result.iconName, 11) + ' <b>Result:</b> <span class="' + result.className + '">' + result.label + '</span>' +
    (item.account ? ' · ' + icon('user', 11) + ' ' + esc(item.account) : '');

  const c = (txt, bg, fg) => '<span style="background:' + bg + ';color:' + fg + ';padding:4px 12px;border-radius:999px;font-size:12px;font-weight:700">' + txt + '</span>';
  let hints = item.dryRun ? c('Test Mode · No publishing', '#ffd60a', '#222') : c('Live · Publishes', '#28a745', '#fff');
  hints += c('Wait ' + item.waitSec + 's', '#1877f2', '#fff');
  hints += item.source === 'auto' ? c('Schedule Auto', '#666', '#fff') : c('Manual', '#666', '#fff');
  if (item.error) hints += c(esc(item.error), 'rgba(217,83,79,.15)', '#b02a2a');
  document.getElementById('hvHints').innerHTML = hints;

  document.getElementById('hvImgCount').textContent = imgs.length;
  document.getElementById('hvImgs').innerHTML = imgs.map(n => {
    const media = isVideo(n)
      ? '<video src="' + historyMediaUrl(n) + '" controls style="width:110px;height:110px;object-fit:cover;border-radius:10px"></video>'
      : '<img src="' + historyMediaUrl(n) + '" onerror="this.remove()" style="width:110px;height:110px;object-fit:cover;border-radius:10px">';
    return isMp ? '<div style="position:relative">' + media + '</div>' : media;
  }).join('') || '<small style="opacity:.5">(no media)</small>';

  const marketplaceExtra = isMp ? marketplaceDetails(item, extra) : null;
  const socialResult = extra?.socialResults?.tiktok;
  const accountText = isMp && marketplaceExtra.accountEmail && item.account
    ? item.account + ' (' + marketplaceExtra.accountEmail + ')'
    : item.account || '(not recorded)';
  const accountBox = document.getElementById('hvAccount');
  accountBox.classList.toggle('history-marketplace-account', isMp);
  accountBox.innerHTML = isMp
    ? historyHoverControlHtml('<select disabled aria-disabled="true" tabindex="-1" style="display:block;width:100%;margin:8px 0 14px;padding:10px 12px;border-radius:10px;border:1px solid rgba(128,128,128,.4);background:transparent;color:inherit;font-size:15px"><option>' + esc(accountText) + '</option></select>', accountText)
    : '';
  if (!isMp) accountBox.textContent = accountText;

  const viewLayout = document.querySelector('#histModal .history-view-layout');
  if (viewLayout) viewLayout.classList.toggle('history-marketplace-view-layout', isMp);
  document.getElementById('histModal').classList.toggle('history-marketplace-view-modal', isMp);
  document.getElementById('hvMsgWrap').style.display = isMp ? 'none' : '';
  document.getElementById('hvGroupsWrap').style.display = isMp && !groupResults.length ? 'none' : '';
  const ew = document.getElementById('hvExtraWrap');
  ew.style.display = isMp || isSocial ? 'block' : 'none';
  if (isMp) {
    ew.innerHTML = mpReadonlyHtml(marketplaceExtra);
    if (groupResults.length) renderHistoryGroupTargets(groups, groupResults, true);
    requestAnimationFrame(() => {
      setupHistoryHoverMarquees(accountBox);
      setupHistoryHoverMarquees(ew);
    });
  } else if (isSocial) {
    ew.innerHTML = '<b style="font-size:14px;opacity:.7">TikTok RESULT</b><div style="border:1px solid rgba(128,128,128,.3);border-radius:10px;padding:12px;margin:8px 0 14px;white-space:pre-wrap;line-height:1.6;font-size:14px">' + esc(socialActivityResultText(socialResult, item)) + '</div>';
    document.getElementById('hvMsg').textContent = item.message || item.excerpt || '(no caption)';
    renderHistoryGroupTargets(groups, groupResults, false);
  } else {
    document.getElementById('hvMsg').textContent = item.message || item.excerpt || '(no message)';
    renderHistoryGroupTargets(groups, groupResults, false);
  }
  document.getElementById('histModal').style.display = 'flex';
}

function socialActivityResultText(result, item) {
  const value = result && typeof result === 'object' ? result : {};
  const lines = ['Status: ' + (value.status || item.status || 'unknown')];
  if (value.postUrl) lines.push('Post URL: ' + value.postUrl);
  if (value.error || item.error) lines.push('Error: ' + (value.error || item.error));
  return lines.join('\n');
}

function openHistLog(groupIndex){
  const group = histGroupsCache[groupIndex];
  const modal = document.getElementById('histLogModal');
  const list = document.getElementById('histLogList');
  if (!group || !modal || !list) return;
  const item = group.primary || group.items[0];
  const title = document.getElementById('histLogTitle');
  const meta = document.getElementById('histLogMeta');
  if (title) title.textContent = item.name || 'Publish attempt log';
  if (meta) meta.textContent = (item.account ? item.account + ' · ' : '') + group.items.length + ' attempt' + (group.items.length === 1 ? '' : 's');
  const attempts = [...group.items].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
  list.innerHTML = attempts.map((attempt, index) => {
    const dt = new Date(attempt.at);
    const status = histStatusChip(attempt);
    const result = historyResult(attempt);
    const details = [
      attempt.source === 'auto' ? 'Schedule Auto' : 'Manual',
      attempt.account || '',
      attempt.dryRun ? 'Test Mode' : 'Live',
      attempt.waitSec ? 'Wait ' + attempt.waitSec + 's' : ''
    ].filter(Boolean).join(' · ');
    const error = attempt.error ? '<div class="history-log-error">' + icon('xCircle', 12) + ' ' + esc(attempt.error) + '</div>' : '';
    const logState = attempt.status === 'posted'
      ? 'is-success'
      : attempt.status === 'test-filled' || attempt.dryRun
        ? 'is-test'
        : historyRetryable(attempt) ? 'is-failure' : 'is-pending';
    const process = attempt.message || attempt.excerpt || '';
    return '<article class="history-log-entry ' + logState + '">' +
      '<div class="history-log-entry-head"><b>Attempt ' + (index + 1) + '</b><span>' + status + '</span></div>' +
      '<div class="history-log-entry-time">' + icon('clock', 11) + ' ' + dmy(dt) + ' · ' + dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) + '</div>' +
      '<div class="history-log-entry-details"><b>Result:</b> ' + esc(result.label) + ' · ' + esc(details) + '</div>' +
      (process ? '<div class="history-log-entry-details"><b>Process:</b> ' + esc(process) + '</div>' : '') + error +
      '</article>';
  }).join('');
  modal.style.display = 'flex';
}

function closeHistLog(){
  const modal = document.getElementById('histLogModal');
  if (modal) modal.style.display = 'none';
}
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeHistLog(); });

function closeHistView(){ const m = document.getElementById('histModal'); if (m) m.style.display = 'none'; }
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeHistView(); });

function closeHistView(){ 
  const m = document.getElementById('histModal');
  if(m) m.style.display = 'none'; 
}

document.addEventListener('keydown', e => { 
  if (e.key === 'Escape') closeHistView(); 
});

if (typeof subscribeAppState === 'function') {
  subscribeAppState(event => {
    if (event && event.type === 'settings') loadHistory();
  });
}

/* ===== Init ===== */
(function(){ 
  setHistoryPageTitle();
  loadHistory(); 
})();
