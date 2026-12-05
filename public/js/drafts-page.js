// === public/js/drafts-page.js（草稿管理模块） ===
let draftCache = [], dmCurrent = null, dmAccounts = [], dmAllGroups = [], dmZoomIdx = 0, draftTab = 'group';
let dmReadOnly = false;
let draftsLoaded = false, draftsLoadError = null;
let draftUnread = { group: false, marketplace: false };
const DRAFT_SEEN_KEY = 'fb_drafts_seen_v1';

var esc = window.esc || (s => (s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'));
const isDraftVideo = n => /\.(mp4|webm|mov|mkv|avi)$/i.test(n || '');
const MONTHS_D = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
var tzLabel = window.tzLabel || (() => { const o = -new Date().getTimezoneOffset() / 60; return 'GMT' + (o >= 0 ? '+' : '') + o; });
const fmtDay = t => { const d = new Date(t); return isNaN(d) ? '' : d.getDate() + ' ' + MONTHS_D[d.getMonth()] + ' ' + d.getFullYear(); };
const mediaUrl = n => '/images/' + String(n || '').split('/').map(encodeURIComponent).join('/');

function markDraftMediaUnavailable(element){
  const parent = element && element.parentElement;
  if (!parent || parent.querySelector('.media-unavailable')) return;
  element.remove();
  parent.style.minWidth = parent.style.minWidth || '110px';
  parent.style.minHeight = parent.style.minHeight || '110px';
  const fallback = document.createElement('div');
  fallback.className = 'draft-post-card__placeholder media-unavailable';
  fallback.style.cssText = 'position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;color:var(--mut,rgba(128,128,128,.65));background:repeating-linear-gradient(135deg,rgba(128,128,128,.08),rgba(128,128,128,.08) 8px,transparent 8px,transparent 16px)';
  fallback.innerHTML = icon('image', 30) + '<small>Photo unavailable</small>';
  parent.appendChild(fallback);
}

function draftModeKey(d){ return d && d.mode === 'marketplace' ? 'marketplace' : 'group'; }
function draftIdsForMode(list, mode){
  return new Set((Array.isArray(list) ? list : [])
    .filter(d => draftModeKey(d) === mode)
    .map(d => String(d.id)));
}
function readDraftSeen(){
  try {
    const raw = JSON.parse(localStorage.getItem(DRAFT_SEEN_KEY) || '{}');
    return {
      group: new Set(Array.isArray(raw.group) ? raw.group.map(String) : []),
      marketplace: new Set(Array.isArray(raw.marketplace) ? raw.marketplace.map(String) : []),
      initialized: {
        group: Object.prototype.hasOwnProperty.call(raw, 'group'),
        marketplace: Object.prototype.hasOwnProperty.call(raw, 'marketplace')
      }
    };
  } catch (e) {
    return { group: new Set(), marketplace: new Set(), initialized: { group: false, marketplace: false } };
  }
}
function writeDraftSeen(seen){
  try {
    localStorage.setItem(DRAFT_SEEN_KEY, JSON.stringify({
      group: [...seen.group].slice(-500),
      marketplace: [...seen.marketplace].slice(-500)
    }));
  } catch (e) {}
}
function updateDraftUnreadUI(){
  const groupDot = document.getElementById('draftGroupDot');
  const marketDot = document.getElementById('draftMarketDot');
  if (groupDot) groupDot.hidden = !draftUnread.group;
  if (marketDot) marketDot.hidden = !draftUnread.marketplace;
}
function syncDraftUnread(nextDrafts){
  if (!document.getElementById('draftList')) return;
  const seen = readDraftSeen();
  ['group', 'marketplace'].forEach(mode => {
    const current = draftIdsForMode(nextDrafts, mode);
    // The first visit establishes a baseline instead of reporting all old drafts as new.
    if (!seen.initialized[mode]) {
      seen[mode] = new Set(current);
      seen.initialized[mode] = true;
      draftUnread[mode] = false;
      return;
    }
    draftUnread[mode] = [...current].some(id => !seen[mode].has(id));
    seen[mode] = new Set([...seen[mode]].filter(id => current.has(id)));
  });
  writeDraftSeen(seen);
  updateDraftUnreadUI();
}
function markDraftModeSeen(mode){
  const seen = readDraftSeen();
  seen.initialized[mode] = true;
  seen[mode] = new Set([...seen[mode], ...draftIdsForMode(draftCache, mode)]);
  draftUnread[mode] = false;
  writeDraftSeen(seen);
  updateDraftUnreadUI();
}

async function loadDraftsPage(){
  try {
    const response = await fetch('/drafts');
    if (!response.ok) throw new Error('HTTP ' + response.status + ' while loading drafts');
    const nextDrafts = await response.json();
    if (!Array.isArray(nextDrafts)) throw new Error('Invalid drafts response');
    draftCache = nextDrafts;
    if (typeof renderSchedules === 'function') renderSchedules();
    syncDraftUnread(nextDrafts);
    draftsLoadError = null;
    draftsLoaded = true;                 // 🌟 加载完才关 skeleton
    renderDrafts();
  } catch (e) {
    draftsLoadError = e;
    draftsLoaded = true;
    console.error('❌ Failed to load drafts:', e);
    renderDrafts();
  }
}

function retryDrafts(){
  draftsLoadError = null;
  draftsLoaded = false;
  renderDrafts();
  loadDraftsPage();
}

function draftSavedParts(d){
  const timestamp = draftTs(d);
  if (timestamp > 0) {
    const date = new Date(timestamp);
    return {
      day: fmtDay(timestamp),
      time: date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };
  }
  return { day: d.savedAt || 'Unknown date', time: '' };
}

function draftAccountLabel(d){
  if (!d || !d.account) return 'Account not selected';
  if (typeof d.account === 'object') return d.account.name || d.account.email || 'Account not selected';
  return String(d.account);
}

function setDraftTab(t){
  draftTab = t;
  markDraftModeSeen(t);
  document.getElementById('tabGroup').classList.toggle('on', t === 'group');
  document.getElementById('tabMarket').classList.toggle('on', t === 'marketplace');
  renderDrafts();
}

// [RULE: drafts.card-render]
function renderDrafts(){
  const el = document.getElementById('draftList');
  if (!el) return;
  if (draftsLoadError) {
    el.innerHTML = '<div role="alert" style="grid-column:1/-1;padding:24px;text-align:center;color:#d9534f;border:1px solid rgba(217,83,79,.35);border-radius:12px;background:rgba(217,83,79,.08)">' +
      '<b>' + icon('warn', 16) + ' Drafts failed to load</b><br><small style="display:block;margin:8px 0 14px;opacity:.8">Check that the worker is running, then try again.</small>' +
      '<button class="mini-btn" data-icon="refresh" style="background:#d9534f;color:#fff" onclick="retryDrafts()">Retry</button></div>';
    return;
  }
  if (!draftsLoaded) {
    el.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:14px;margin-top:12px';
    el.innerHTML = '<div class="skel" style="height:270px"></div><div class="skel" style="height:270px"></div><div class="skel" style="height:270px"></div><div class="skel" style="height:270px"></div>';
    return;
  }
  const busyIds = new Set(schedCache.filter(s => s.status === 'pending' || s.status === 'running').map(s => String(s.draftId)));
  const g = draftCache.filter(d => d.mode !== 'marketplace' && !busyIds.has(String(d.id)) && draftPass(d));
  const m = draftCache.filter(d => d.mode === 'marketplace' && !busyIds.has(String(d.id)) && draftPass(d));
  document.getElementById('cntGroup').textContent = g.length;
  document.getElementById('cntMarket').textContent = m.length;

  let list = draftTab === 'group' ? g : m;
  if (draftQuery) list = list.filter(d => (d.name || '').toLowerCase().includes(draftQuery));
  list = list.slice().sort((a, b) =>
    draftSortMode === 'old'  ? draftTs(a) - draftTs(b) :
    draftSortMode === 'name' ? (a.name || '').localeCompare(b.name || '') :
                               draftTs(b) - draftTs(a));

  const cnt = document.getElementById('draftCount');
  if (cnt) cnt.textContent = draftQuery ? list.length + ' result' + (list.length === 1 ? '' : 's') : '';

  el.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:14px;margin-top:12px';
  el.innerHTML = list.length ? list.map(d => {
    const cover = (d.images || [])[0];
    const vid = cover && isDraftVideo(cover);
    const isMp = d.mode === 'marketplace';
    const groups = Array.isArray(d.groups) ? d.groups : [];
    const saved = draftSavedParts(d);
    const planId = d.extra?.planId || '';
    const postType = isMp ? 'Marketplace listing' : 'Group post';
    const audience = isMp ? 'Marketplace' : (groups.length ? groups.length + ' group' + (groups.length === 1 ? '' : 's') : 'No groups selected');
    const mediaCount = Array.isArray(d.images) ? d.images.length : 0;
    const mediaLabel = mediaCount + ' image' + (mediaCount === 1 ? '' : 's');
    return `
    <article class="dcard draft-post-card" tabindex="0" role="button" aria-label="Edit draft: ${esc(d.name)}"
      onclick="${bulkMode ? 'bulkToggle(' + d.id + ')' : 'openDraft(' + d.id + ')'}"
      onkeydown="if(event.key==='Enter')${bulkMode ? 'bulkToggle(' + d.id + ')' : 'openDraft(' + d.id + ')'}">
      <div class="draft-post-card__media">
        ${cover
          ? (vid
            ? `<video src="${mediaUrl(cover)}" muted aria-label="Draft video" style="pointer-events:none"></video>`
            : `<img src="${mediaUrl(cover)}" alt="${esc(d.name || 'Draft media')}" onerror="this.onerror=null;markDraftMediaUnavailable(this)">`)
          : `<div class="draft-post-card__placeholder" aria-hidden="true">${icon(isMp ? 'cart' : 'pencil', 38)}<small>No images</small></div>`}
        ${bulkMode
          ? '<input type="checkbox" ' + (bulkSel.has(d.id) ? 'checked' : '') + ' onclick="event.stopPropagation();bulkToggle(' + d.id + ')" style="position:absolute;top:8px;left:8px;width:20px;height:20px;z-index:3">'
          : '<span class="edit-hint">' + icon('pencil', 10) + ' Edit</span>'}
        ${vid ? '<span class="draft-post-card__video">' + icon('play', 10) + ' VIDEO</span>' : ''}
        <span class="draft-post-card__type">${isMp ? icon('cart', 10) + ' Market' : icon('users', 10) + ' Group'}</span>
      </div>
      <div class="draft-post-card__body">
        <b class="draft-post-card__name" title="${esc(d.name)}">${esc(d.name)}</b>
        <div class="draft-post-card__meta"><span>${icon('calendar', 11)} ${saved.day}</span>${saved.time ? '<span>' + icon('clock', 11) + ' ' + saved.time + '</span>' : ''}</div>
        <div class="draft-post-card__details"><span>${icon(isMp ? 'cart' : 'users', 11)} ${esc(postType)}</span><span>${icon('user', 11)} ${esc(draftAccountLabel(d))}</span><span>${icon(isMp ? 'globe' : 'users', 11)} ${esc(audience)}</span><span>${icon('image', 11)} ${mediaLabel}</span></div>
        <div class="draft-post-card__status"><span class="draft-status">${icon('pencil', 12)} Draft</span></div>
        <div class="draft-post-card__actions">
          ${!bulkMode && planId ? '<button class="mini-btn" title="' + esc(typeof window.planPublishText === 'function' ? window.planPublishText('viewPlan') : 'Plan data') + '" aria-label="' + esc(typeof window.planPublishText === 'function' ? window.planPublishText('viewPlan') : 'Plan data') + '" onclick="event.stopPropagation();openDraftPlanRecords(\'' + esc(planId) + '\')">' + icon('board', 14) + ' ' + esc(typeof window.planPublishText === 'function' ? window.planPublishText('viewPlan') : 'Plan data') + '</button>' : ''}
          <button class="mini-btn btn-sched" title="Schedule this draft" aria-label="Schedule" onclick="event.stopPropagation();openSchedModal(${d.id})">${icon('clock', 14)} Schedule</button>
          <button class="mini-btn del" title="Delete this draft" aria-label="Delete" onclick="event.stopPropagation();delDraft(${d.id})">${icon('x', 14)}</button>
        </div>
      </div>
    </article>`;
  }).join('') : '<div style="grid-column:1/-1;padding:24px;text-align:center;opacity:.6">' + icon('search', 28) + '<br>No matching drafts found<br><small>Try a different keyword or clear the search</small></div>';
}

function openDraftPlanRecords(planId) {
  const value = String(planId || '').trim();
  if (!value) return;
  window.goPage('plan-publish-data.html?planId=' + encodeURIComponent(value));
}

async function dmSaveAll(fields){
  await fetch('/drafts/update', { method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ id: dmCurrent.id, ...fields }) });
  const c = draftCache.find(x => String(x.id) === String(dmCurrent.id));
  if (c) Object.assign(c, fields);
  renderDrafts();
}

async function openDraft(id, ro){
  const d = draftCache.find(x => String(x.id) === String(id));
  if (!d) return;
  dmCurrent = d;
  dmReadOnly = !!ro;
  const isMp = d.mode === 'marketplace';

  document.getElementById('dmIcon').innerHTML = icon(isMp ? 'cart' : 'pencil', 18);
  const tEl = document.getElementById('dmTitle');
  tEl.textContent = d.name;
  tEl.contentEditable = !dmReadOnly;
  document.getElementById('dmEditNameHint').style.display = dmReadOnly ? 'none' : '';

  document.getElementById('dmMeta').textContent = 'Saved: ' + d.savedAt +
    (dmReadOnly ? '  ·  View only (edit from Drafts)' : '');
  const scheduleLog = document.getElementById('dmScheduleFailureLog');
  if (scheduleLog) {
    const scheduleContext = d.__scheduleContext && typeof d.__scheduleContext === 'object' ? d.__scheduleContext : null;
    scheduleLog.dataset.scheduleId = scheduleContext ? String(scheduleContext.id) : '';
    if (scheduleContext && typeof window.loadScheduleFailureLog === 'function') window.loadScheduleFailureLog(scheduleLog, scheduleContext);
    else { scheduleLog.hidden = true; scheduleLog.innerHTML = ''; }
  }

  renderDmMedia();
  document.getElementById('dmMsgWrap').style.display = isMp ? 'none' : '';
  document.getElementById('dmGroupsWrap').style.display = isMp ? 'none' : '';
  const ew = document.getElementById('dmExtraWrap');
  ew.style.display = isMp ? 'block' : 'none';
  if (isMp) ew.innerHTML = mpFormHtml(d.extra || {});
  else {
    const ed = document.getElementById('dmMsg');
    ed.contentEditable = dmReadOnly ? 'false' : 'true';
    ed.style.pointerEvents = dmReadOnly ? 'none' : '';
    ed.style.opacity = dmReadOnly ? '.85' : '1';
    ed.innerHTML = d.messageHtml || esc(d.message) || '<small style="opacity:.5">(no message)</small>';
  }

  try {
    [dmAccounts, dmAllGroups] = await Promise.all([
      (await fetch('/accounts')).json(), (await fetch('/groups')).json()]);
  } catch (e) { dmAccounts = []; dmAllGroups = []; }
  const accSel = document.getElementById('dmAccount');
  accSel.disabled = dmReadOnly;
  accSel.replaceChildren();
  const availableAccounts = dmAccounts.filter(isPublisherAccountSelectable);
  availableAccounts.forEach(account => {
    const option = document.createElement('option');
    option.value = String(account.id);
    option.textContent = account.email ? `${account.name || account.fbName} (${account.email})` : (account.name || account.fbName);
    option.selected = !!(d.account && String(d.account.id) === String(account.id));
    accSel.appendChild(option);
  });
  if (!availableAccounts.length) {
    const option = document.createElement('option');
    option.value = '';
    option.textContent = 'No accounts';
    accSel.appendChild(option);
  }
  renderDmAccountPicker();
  if (!isMp) renderDmGroups();

  const ma = document.getElementById('dmMediaAdd'); if (ma) ma.style.display = dmReadOnly ? 'none' : '';
  const ab = document.getElementById('dmAddBtn');   if (ab) ab.style.display = dmReadOnly ? 'none' : '';
  document.getElementById('dmDel').style.display = dmReadOnly ? 'none' : '';

  const sb = document.getElementById('dmSchedule');
  const isSchedulePage = document.body && document.body.dataset.page === 'schedule';
  if (sb) {
    sb.style.display = dmReadOnly || isSchedulePage ? 'none' : '';
    sb.onclick = dmReadOnly || isSchedulePage ? null : scheduleDraftFromModal;
  }
  document.getElementById('dmLoad').style.display = dmReadOnly ? 'none' : '';
  document.getElementById('dmLoad').onclick = () => loadDraft(id);
  document.getElementById('dmDel').onclick = () => showConfirm({
    icon:'pencil', title:'Delete this draft?', msg:'This cannot be undone.', onYes: async () => {
      await fetch('/drafts/delete', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ id }) });
      closeDraftModal(); showToast('Draft deleted', 'ok'); loadDraftsPage();
    }});
  renderDmHints();
  document.getElementById('draftModal').style.display = 'flex';
}

// [RULE: drafts.schedule-action]
function scheduleDraftFromModal(){
  const current = dmCurrent;
  if (!current) return;
  const liveDraft = Array.isArray(draftCache) && draftCache.some(item => String(item.id) === String(current.id));
  if (!liveDraft) {
    showToast('This saved snapshot cannot be scheduled.', 'err');
    return;
  }
  closeDraftModal();
  openSchedModal(current.id);
}

let dmNameTimer = null;
function dmRenameAutosave(){
  clearTimeout(dmNameTimer);
  dmNameTimer = setTimeout(async () => {
    const name = (document.getElementById('dmTitle').textContent || '').trim() || 'Untitled';
    dmCurrent.name = name;
    await dmSaveAll({ name });
    showToast('Name saved', 'ok');
  }, 800);
}

function closeDraftModal(){
  dmCloseAccountMenu();
  document.getElementById('draftModal').style.display = 'none';
}
function loadDraft(id){
  const draft = draftCache.find(item => String(item.id) === String(id));
  const targetPage = draft && draft.mode === 'marketplace' ? 'marketplace.html' : 'publisher.html';
  location.href = targetPage + '?draft=' + encodeURIComponent(id);
}
function delDraft(id){
  showConfirm({ icon:'pencil', title:'Delete this draft?', msg:'This cannot be undone.', onYes: async () => {
    await fetch('/drafts/delete', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ id }) });
    showToast('Draft deleted', 'ok'); loadDraftsPage();
  }});
}

function mpFormHtml(x){
  x = { listingType: 'vehicle', ...(x || {}) };
  if (x.listingType !== 'item') x.listingType = 'vehicle';
  if (x.listingType === 'vehicle' && !x.vehicleType) x.vehicleType = 'Motorcycle';
  const VEH   = typeof VEHICLE_TYPE_DICT  !== 'undefined' ? VEHICLE_TYPE_DICT  : [];
  const FUEL  = typeof FUEL_TYPE_DICT     !== 'undefined' ? FUEL_TYPE_DICT     : [];
  const TRANS = typeof TRANSMISSION_DICT  !== 'undefined' ? TRANSMISSION_DICT  : [];
  const LOC   = typeof LOCATION_DICT      !== 'undefined' ? LOCATION_DICT      : [];
  const CATALOG = typeof MOTORCYCLE_MODEL_OPTIONS !== 'undefined' ? MOTORCYCLE_MODEL_OPTIONS : {};
  const BRANDS = Object.keys(CATALOG);
  const MODELS = CATALOG[x.make] || [];
  const dis = dmReadOnly ? 'disabled' : '';

  const sel = (k, label, arr) => `
    <div style="flex:1;min-width:150px"><small style="opacity:.6">${label}</small>
      <select data-k="${k}" ${dis} onchange="dmExtraAutosave()"
        style="width:100%;padding:8px 10px;border-radius:8px;border:1px solid rgba(128,128,128,.4);background:transparent;color:inherit;font-size:14px">
        <option value="">--</option>
        ${arr.map(t => `<option value="${esc(t)}" ${t === x[k] ? 'selected' : ''}>${esc(t)}</option>`).join('')}
      </select></div>`;
  const catalogSel = (k, label, arr, handler) => `
    <div style="flex:1;min-width:150px"><small style="opacity:.6">${label}</small>
      <select data-k="${k}" ${dis} onchange="${handler || 'dmExtraAutosave()'}"
        style="width:100%;padding:8px 10px;border-radius:8px;border:1px solid rgba(128,128,128,.4);background:transparent;color:inherit;font-size:14px">
        <option value="">Select ${label.toLowerCase()}...</option>
        ${arr.map(t => `<option value="${esc(t)}" ${t === x[k] ? 'selected' : ''}>${esc(t)}</option>`).join('')}
        ${x[k] && !arr.includes(x[k]) ? `<option value="${esc(x[k])}" selected>${esc(x[k])}</option>` : ''}
      </select></div>`;
  const inp = (k, label) => `
    <div style="flex:1;min-width:130px"><small style="opacity:.6">${label}</small>
      <input data-k="${k}" ${dis} value="${esc(x[k] || '')}" oninput="dmExtraAutosave()"
        style="width:100%;padding:8px 10px;border-radius:8px;border:1px solid rgba(128,128,128,.4);background:transparent;color:inherit;font-size:14px"></div>`;
  let yearOpts = '';
  for (let y = new Date().getFullYear() + 1; y >= 2000; y--)
    yearOpts += `<option value="${y}" ${String(y) === String(x.year) ? 'selected' : ''}>${y}</option>`;

  return `
  <b style="font-size:14px;opacity:.7">${icon('cart', 15)} LISTING DETAILS <small style="opacity:.5">(Edit directly · Auto-save)</small></b>
  <div style="display:flex;flex-wrap:wrap;gap:10px;margin:8px 0 14px">
    <div style="flex:1;min-width:150px"><small style="opacity:.6">Listing type</small>
      <select data-k="listingType" ${dis} onchange="dmExtraAutosave()"
        style="width:100%;padding:8px 10px;border-radius:8px;border:1px solid rgba(128,128,128,.4);background:transparent;color:inherit;font-size:14px">
        <option value="vehicle" ${x.listingType === 'vehicle' ? 'selected' : ''}>Vehicle</option>
        <option value="item" ${x.listingType === 'item' ? 'selected' : ''}>Item</option>
      </select></div>
    ${sel('vehicleType', 'Vehicle type', VEH)}
    <div style="flex:1;min-width:110px"><small style="opacity:.6">Year</small>
      <select data-k="year" ${dis} onchange="dmExtraAutosave()"
        style="width:100%;padding:8px 10px;border-radius:8px;border:1px solid rgba(128,128,128,.4);background:transparent;color:inherit;font-size:14px">
        <option value="">--</option>${yearOpts}
      </select></div>
    ${catalogSel('make', 'Make', BRANDS, 'dmMakeChange(this)')}
    ${catalogSel('model', 'Model', MODELS)}
    ${inp('mileage','Mileage')}
    ${sel('fuelType', 'Fuel type', FUEL)}
    ${sel('transmission', 'Transmission', TRANS)}
    ${inp('price','Price (RM)')}
    <div style="flex:1;min-width:200px"><small style="opacity:.6">${icon('mapPin', 13)} Location</small>
      <input data-k="location" list="dmLocList" ${dis} value="${esc(x.location || '')}" oninput="dmExtraAutosave()"
        style="width:100%;padding:8px 10px;border-radius:8px;border:1px solid rgba(128,128,128,.4);background:transparent;color:inherit;font-size:14px">
      <datalist id="dmLocList">${LOC.map(l => `<option value="${esc(l)}">`).join('')}</datalist></div>
    <div style="flex:1 1 100%"><small style="opacity:.6">${icon('pencil', 13)} Description</small>
      <textarea data-k="description" data-auto-grow ${dis} oninput="dmExtraAutosave()"
        style="width:100%;min-height:160px;border:1px solid rgba(128,128,128,.4);border-radius:10px;padding:10px;font-size:14px;line-height:1.6;background:transparent;color:inherit">${esc(x.description || '')}</textarea></div>
    <label style="flex:1 1 100%;display:flex;gap:8px;align-items:center;cursor:pointer">
      <input type="checkbox" data-k="promote" ${dis} ${x.promote ? 'checked' : ''} onchange="dmExtraAutosave()" style="width:18px;height:18px">
      <span>${icon('rocket', 14)} Promote listing after publish</span>
    </label>
  </div>`;
}

let dmExtraTimer = null;
function dmExtraAutosave(){
  clearTimeout(dmExtraTimer);
  dmExtraTimer = setTimeout(async () => {
    const x = {};
    document.querySelectorAll('#dmExtraWrap [data-k]').forEach(el => {
      x[el.dataset.k] = el.type === 'checkbox' ? el.checked : el.value;
    });
    dmCurrent.extra = x;
    dmCurrent.message = x.description || '';
    await dmSaveAll({ extra: x, message: dmCurrent.message });
    showToast('Listing saved', 'ok');
  }, 800);
}

// [RULE: drafts.account-picker]
// Keep the custom account picker and hidden native select synchronized so all
// existing draft account, group-filter and autosave logic keeps one value source.
function dmAccountLinkedCount(account){
  const accountId = String(account && account.id || '');
  return dmAllGroups.filter(group =>
    (group.accounts || []).map(String).includes(accountId)
  ).length;
}

function dmAccountMeta(account){
  return [account.email, dmAccountLinkedCount(account) + ' linked groups'].filter(Boolean).join(' · ');
}

function renderDmAccountPicker(){
  const picker = document.getElementById('dmAccountPicker');
  const button = document.getElementById('dmAccountButton');
  const label = document.getElementById('dmAccountLabel');
  const menu = document.getElementById('dmAccountMenu');
  const select = document.getElementById('dmAccount');
  if (!picker || !button || !label || !menu || !select) return;

  const current = dmAccounts.find(account => String(account.id) === String(select.value));
  label.replaceChildren();
  if (current) {
    const accountIcon = document.createElement('span');
    accountIcon.innerHTML = icon('user', 15);
    accountIcon.setAttribute('aria-hidden', 'true');
    const details = document.createElement('span');
    const name = document.createElement('b');
    name.textContent = current.name || 'Unnamed account';
    const meta = document.createElement('small');
    meta.textContent = dmAccountMeta(current);
    details.append(name, meta);
    label.append(accountIcon, details);
  } else {
    label.textContent = dmAccounts.some(isPublisherAccountSelectable) ? 'Select an account' : 'No accounts with saved login';
  }

  button.disabled = dmReadOnly || !current;
  button.setAttribute('aria-disabled', String(button.disabled));
  menu.replaceChildren();
  const availableAccounts = dmAccounts.filter(isPublisherAccountSelectable);
  if (!availableAccounts.length) {
    const empty = document.createElement('div');
    empty.className = 'draft-account-empty';
    empty.textContent = 'No accounts with saved login';
    menu.appendChild(empty);
    return;
  }

  availableAccounts.forEach(account => {
    const isActive = current && String(current.id) === String(account.id);
    const option = document.createElement('button');
    option.type = 'button';
    option.className = 'draft-account-option' + (isActive ? ' active' : '');
    option.setAttribute('role', 'option');
    option.setAttribute('aria-selected', String(!!isActive));
    const details = document.createElement('span');
    const name = document.createElement('b');
    name.textContent = account.name || 'Unnamed account';
    const meta = document.createElement('small');
    meta.textContent = dmAccountMeta(account);
    details.append(name, meta);
    option.appendChild(details);
    if (isActive) {
      const check = document.createElement('span');
      check.textContent = '✓';
      check.setAttribute('aria-hidden', 'true');
      option.appendChild(check);
    }
    option.addEventListener('click', () => dmSelectAccount(account.id));
    menu.appendChild(option);
  });
}

function dmToggleAccountMenu(){
  const picker = document.getElementById('dmAccountPicker');
  const button = document.getElementById('dmAccountButton');
  if (!picker || !button || button.disabled) return;
  const isOpen = picker.classList.toggle('is-open');
  button.setAttribute('aria-expanded', String(isOpen));
}

function dmCloseAccountMenu(){
  const picker = document.getElementById('dmAccountPicker');
  const button = document.getElementById('dmAccountButton');
  if (picker) picker.classList.remove('is-open');
  if (button) button.setAttribute('aria-expanded', 'false');
}

function dmSelectAccount(id){
  const select = document.getElementById('dmAccount');
  const account = dmAccounts.find(item => String(item.id) === String(id));
  if (!select || !account || dmReadOnly) return;
  select.value = String(account.id);
  dmCloseAccountMenu();
  dmChangeAccount(select.value);
}

async function dmChangeAccount(val){
  if (!dmCurrent || !val) return;
  const acc = dmAccounts.find(a => String(a.id) === String(val));
  dmCurrent.account = acc ? { id: acc.id, name: acc.name, fbName: acc.fbName || '', email: acc.email } : null;
  renderDmAccountPicker();
  if (dmCurrent.mode !== 'marketplace') renderDmGroups();
  await dmSaveAll({ account: dmCurrent.account });
  renderDmAccountPicker();
  showToast('Account → ' + (acc ? acc.name : 'none'), 'ok');
}

function renderDmMedia(){
  const list = dmCurrent.images || [];
  document.getElementById('dmImgCount').textContent = list.length;
  document.getElementById('dmImgs').innerHTML = list.map((n, i) => `
    <div style="position:relative;cursor:zoom-in" onclick="dmZoom(${i})">
      ${isDraftVideo(n)
        ? `<video src="${mediaUrl(n)}" muted style="width:110px;height:110px;object-fit:cover;border-radius:10px;pointer-events:none"></video>
           <span style="position:absolute;bottom:4px;left:6px;color:#fff;font-size:11px;font-weight:700;text-shadow:0 1px 3px #000">▶ VIDEO</span>`
        : `<img src="${mediaUrl(n)}" onerror="this.onerror=null;markDraftMediaUnavailable(this)" style="width:110px;height:110px;object-fit:cover;border-radius:10px">`}
      ${dmReadOnly ? '' : `<b data-icon="x" onclick="event.stopPropagation();dmRemoveMedia(${i})" title="Remove"
        style="position:absolute;top:-7px;right:-7px;width:22px;height:22px;border-radius:50%;background:#d9534f;color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;font-size:12px;box-shadow:0 2px 6px rgba(0,0,0,.3)"></b>`}
    </div>`).join('') || '<small style="opacity:.5">(no media — click ➕ Add)</small>';
}

async function dmAddMedia(input){
  const files = [...input.files]; if (!files.length) return;
  showToast('Uploading media...', '');
  for (const f of files) {
    const b64 = await new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result.split(',')[1]); r.readAsDataURL(f); });
    const r = await (await fetch('/upload', { method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ name: f.name, dataBase64: b64 }) })).json();
    if (r.success) (dmCurrent.images = dmCurrent.images || []).push(r.savedAs);
  }
  input.value = '';
  await dmSaveAll({ images: dmCurrent.images });
  renderDmMedia();
  showToast('Media added', 'ok');
}
async function dmRemoveMedia(i){
  dmCurrent.images.splice(i, 1);
  await dmSaveAll({ images: dmCurrent.images });
  renderDmMedia();
  showToast('Media removed', 'ok');
}

let dmMsgTimer = null;
function dmMsgAutosave(){
  clearTimeout(dmMsgTimer);
  dmMsgTimer = setTimeout(async () => {
    const el = document.getElementById('dmMsg');
    dmCurrent.message = el.innerText.trim();
    dmCurrent.messageHtml = el.innerHTML;
    await dmSaveAll({ message: dmCurrent.message, messageHtml: dmCurrent.messageHtml });
    showToast('Message saved', 'ok');
  }, 800);
}

function renderDmGroups(){
  const selVal = (document.getElementById('dmAccount') || {}).value || '';
  const accId = selVal || (dmCurrent.account ? String(dmCurrent.account.id) : '');
  const pool = accId ? dmAllGroups.filter(g => (g.accounts || []).map(String).includes(accId)) : [];
  const poolUrls = pool.map(g => g.url);
  const linked = (dmCurrent.groups || []).map(g => g.url);
  document.getElementById('dmGrpCount').textContent = linked.length;

  document.getElementById('dmGroups').innerHTML = (dmCurrent.groups || []).map((g, i) => {
    const ok = !accId || poolUrls.includes(g.url);
    return `
    <span ${ok ? '' : 'title="⚠️ Not linked to this account"'}
      style="${ok
        ? 'background:rgba(24,119,242,.15);border:1px solid rgba(24,119,242,.4);'
        : 'background:rgba(217,83,79,.18);border:1px solid rgba(217,83,79,.75);'}
        padding:4px 10px;border-radius:999px;font-size:13px;display:inline-flex;align-items:center;gap:6px;max-width:220px">
      ${icon('users', 13)} <span style="max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(g.name)}">${esc(g.name)}</span>
      ${dmReadOnly ? '' : `<b data-icon="x" style="cursor:pointer;color:#d9534f" title="Remove" onclick="dmRemoveGroup(${i})"></b>`}
    </span>`;
  }).join('') || '<small style="opacity:.5">(no groups)</small>';

  document.getElementById('dmAddBox').innerHTML = pool.map(g => `
    <label style="display:flex;align-items:center;gap:10px;padding:9px 6px;cursor:pointer;border-bottom:1px solid rgba(128,128,128,.15)">
      <input type="checkbox" data-url="${esc(g.url)}" data-name="${esc(g.name)}"
        ${linked.includes(g.url) ? 'checked' : ''} ${dmReadOnly ? 'disabled' : ''} onchange="dmToggleGroup(this)"
        style="width:18px;height:18px;flex:0 0 auto">
      <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(g.name)}">
        <b>${esc(g.name)}</b> <small style="opacity:.6">#${g.gid || ''}</small>
      </span>
    </label>`).join('') || '<small style="opacity:.5">No groups linked to this account</small>';
}

function dmToggleAdd(){
  const box = document.getElementById('dmAddBox');
  const btn = document.getElementById('dmAddBtn');
  if (box.style.display !== 'none') { box.style.display = 'none'; return; }
  box.style.display = 'block';
  const r = btn.getBoundingClientRect();
  if (window.innerHeight - r.bottom < 300) { box.style.top = 'auto'; box.style.bottom = 'calc(100% + 6px)'; }
  else { box.style.bottom = 'auto'; box.style.top = 'calc(100% + 6px)'; }
}
function dmToggleGroup(chk){
  const url = chk.dataset.url, name = chk.dataset.name;
  dmCurrent.groups = dmCurrent.groups || [];
  if (chk.checked) { if (!dmCurrent.groups.some(g => g.url === url)) dmCurrent.groups.push({ name, url }); }
  else dmCurrent.groups = dmCurrent.groups.filter(g => g.url !== url);
  dmSaveGroups();
}
async function dmRemoveGroup(i){ dmCurrent.groups.splice(i, 1); await dmSaveGroups(); }
async function dmSaveGroups(){
  await dmSaveAll({ groups: dmCurrent.groups });
  renderDmGroups();
  showToast('Groups updated', 'ok');
}
document.addEventListener('click', e => {
  const picker = document.getElementById('dmAccountPicker');
  if (picker && !picker.contains(e.target)) dmCloseAccountMenu();

  const box = document.getElementById('dmAddBox');
  if (!box || box.style.display === 'none') return;
  if (e.target.closest('#dmAddBox') || e.target.closest('#dmAddBtn')) return;
  box.style.display = 'none';
});

function dmZoom(i){ dmZoomIdx = i; document.getElementById('dmLightbox').style.display = 'flex'; dmZoomShow(); }
function dmZoomShow(){
  const list = dmCurrent.images || [];
  const n = list[dmZoomIdx];
  const vid = isDraftVideo(n);
  const im = document.getElementById('dmLightImg'), vd = document.getElementById('dmLightVid');
  im.style.display = vid ? 'none' : 'block';
  vd.style.display = vid ? 'block' : 'none';
  if (vid) { vd.src = mediaUrl(n); } else { im.src = mediaUrl(n); vd.pause(); vd.removeAttribute('src'); }
  document.getElementById('dmLightCount').textContent = (dmZoomIdx + 1) + ' / ' + list.length;
}
function dmZoomNav(d){
  const n = (dmCurrent.images || []).length; if (!n) return;
  dmZoomIdx = (dmZoomIdx + d + n) % n; dmZoomShow();
}
function dmCloseLightbox(){
  const box = document.getElementById('dmLightbox');
  const video = document.getElementById('dmLightVid');
  if (video) video.pause();
  if (box) box.style.display = 'none';
}

function dmMakeChange(select){
  const model = document.querySelector('#dmExtraWrap [data-k="model"]');
  const catalog = typeof MOTORCYCLE_MODEL_OPTIONS !== 'undefined' ? MOTORCYCLE_MODEL_OPTIONS : {};
  if (model) {
    const models = catalog[select.value] || [];
    model.innerHTML = '<option value="">Select model...</option>' + models.map(item =>
      '<option value="' + esc(item) + '">' + esc(item) + '</option>'
    ).join('');
    model.disabled = !!dmReadOnly || !select.value || !models.length;
  }
  dmExtraAutosave();
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') dmCloseAccountMenu();
  const box = document.getElementById('dmLightbox');
  if (!box || box.style.display !== 'flex') return;
  if (e.key === 'ArrowLeft') dmZoomNav(-1);
  if (e.key === 'ArrowRight') dmZoomNav(1);
  if (e.key === 'Escape') dmCloseLightbox();
});

function renderDmHints(){
  const el = document.getElementById('dmHints'); if (!el) return;
  const p = typeof getPrefs === 'function' ? getPrefs() : {};
  const chip = (txt, bg, fg) =>
    `<span style="background:${bg};color:${fg || '#fff'};padding:4px 12px;border-radius:999px;font-size:12px;font-weight:700">${txt}</span>`;
  el.innerHTML =
    chip((p.dryRun ? 'Test Mode ON · No publishing' : 'Live · Publishes'), p.dryRun ? '#ffd60a' : '#28a745', p.dryRun ? '#222' : '#fff') +
    chip('Wait ' + (typeof getWaitSec === 'function' ? getWaitSec() : 120) + 's', '#1877f2') +
    chip(p.closeTab ? 'Auto-Close Window ON' : 'Keep Window Open', '#666');
}

 let draftsConfirmCallback = null;
function showConfirm(o){
  draftsConfirmCallback = o.onYes;
  document.getElementById('cfIcon').innerHTML = (ICONS && ICONS[o.icon]) ? icon(o.icon, 46) : icon('trash', 46);

  document.getElementById('cfTitle').textContent = o.title || 'Are you sure?';
  document.getElementById('cfMsg').textContent = o.msg || '';
  const yes = document.getElementById('cfYes');
  yes.innerHTML = icon('trash', 15) + ' ' + (o.yesText || 'Delete').replace(/^[^A-Za-z]+/, '');
  yes.style.background = o.yesBg || '#d9534f';
  document.getElementById('cfModal').style.display = 'flex';
}
function closeConfirm(){ document.getElementById('cfModal').style.display = 'none'; draftsConfirmCallback = null; }
function cfDoYes(){ const f = draftsConfirmCallback; closeConfirm(); if (f) f(); }

(function(){
  const pt = document.getElementById('pageTitle');
  if (pt && /drafts\.html/.test(location.pathname)) pt.innerHTML = icon('pencil', 18) + ' Drafts';
  loadDraftsPage();
  if (document.getElementById('draftList') && typeof subscribeAppState === 'function') {
    subscribeAppState(event => {
      if (event && event.type === 'drafts') loadDraftsPage();
    });
  }
  if (typeof renderDmHints === 'function') renderDmHints();
})();

/* ===== 🔍 Saved Drafts 筛选 ===== */
let draftFilterMode = 'all';
function draftTs(d){
  const savedTs = Number(d && d.savedTs);
  if (Number.isFinite(savedTs) && savedTs >= 1e12) return savedTs;
  const idTs = Number(d && d.id);
  if (Number.isFinite(idTs) && idTs >= 1e12) return idTs;
  const raw = String(d && d.savedAt || '').trim();
  const isoTs = Date.parse(raw);
  if (Number.isFinite(isoTs)) return isoTs;
  const match = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:,\s*(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm))?/i);
  if (!match) return 0;
  let hours = Number(match[4] || 0);
  const meridiem = String(match[7] || '').toLowerCase();
  if (meridiem === 'pm' && hours < 12) hours += 12;
  if (meridiem === 'am' && hours === 12) hours = 0;
  return new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1]), hours, Number(match[5] || 0), Number(match[6] || 0)).getTime();
}
function setDraftFilter(mode){
  draftFilterMode = mode;
  document.querySelectorAll('#draftFilterBar [data-f]').forEach(function(b){
    b.classList.toggle('on', b.dataset.f === mode);
  });
  if (mode === 'range') openCal('df', 'dfRangeBtn'); else closeCal('df');
  dfUpdateLabel();
  renderDrafts();
}
function draftPass(d){
  const p = calState.df.pick;
  if (draftFilterMode !== 'range' || !p.a) return true;
  const ts = draftTs(d);
  const lo = Math.min(p.a, p.b || p.a), hi = Math.max(p.a, p.b || p.a) + 86399999;
  return ts >= lo && ts <= hi;
}
function dfUpdateLabel(){
  const el = document.getElementById('dfLabel'); if (!el) return;
  const p = calState.df.pick;
  if (draftFilterMode === 'range' && p.a) {
    el.textContent = new Date(Math.min(p.a, p.b || p.a)).toLocaleDateString() + (p.b ? ' → ' + new Date(Math.max(p.a, p.b || p.a)).toLocaleDateString() : ' → …');
    el.style.display = '';
  } else if (draftFilterMode === 'range') { el.textContent = 'Pick a range…'; el.style.display = ''; }
  else el.style.display = 'none';
}

let draftQuery = '', draftSortMode = 'new', bulkMode = false, bulkSel = new Set();
function bulkToggle(id){
  bulkSel.has(id) ? bulkSel.delete(id) : bulkSel.add(id);
  document.getElementById('bulkBar').style.display = bulkSel.size ? 'flex' : 'none';
  document.getElementById('bulkCnt').textContent = bulkSel.size + ' selected';
  renderDrafts();
}
function bulkDelete(){
  showConfirm({ icon:'trash', title:'Delete ' + bulkSel.size + ' drafts?', msg:'Existing schedules will be kept as read-only snapshots.', yesText:'Delete', onYes: async () => {
    for (const id of bulkSel) await fetch('/drafts/delete', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ id }) });
    showToast(bulkSel.size + ' drafts deleted', 'ok');
    bulkSel.clear(); loadDraftsPage();
  }});
}

function showUndoToast(msg, onUndo){
  const t = document.createElement('div');
  t.setAttribute('role', 'status');
  t.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);background:#242526;color:#fff;padding:12px 18px;border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,.4);z-index:800;display:flex;gap:14px;align-items:center;font-size:14px';
  t.innerHTML = '<span>' + msg + '</span><button style="background:#1877f2;color:#fff;border:none;border-radius:8px;padding:6px 14px;cursor:pointer;font-weight:700">Undo</button>';
  document.body.appendChild(t);
  const kill = () => t.remove();
  t.querySelector('button').onclick = () => { onUndo(); kill(); };
  setTimeout(kill, 6000);
}
