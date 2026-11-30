// === public/js/groups-page.js ===
let grpCache = [];
let groupsPageLoading = true;
let groupsPageMounted = false;
let groupsPageStateUnsubscribe = null;
let sectionCache = [];
let folderCache = [];
let selectedGroupIds = new Set();
let selectedSectionId = '__all__';
let selectedFolderId = null;
let linkSearchQuery = '';
let groupCopyIds = [];
let groupCopyConflictState = null;
const normUrl = u => (u || '').trim().toLowerCase().replace(/\/+$/, '').replace(/^https?:\/\/(www\.)?/, '');
const escapeGroupHtml = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
async function readApiJson(response, fallback = 'Server request failed'){
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch (error) {
    if (response.status === 404) throw new Error('This server is still using an older version. Restart node server.js and refresh the page.');
    throw new Error(`${fallback} (${response.status})`);
  }
}
function setGroupsLoading(loading, options = {}) {
  const count = document.getElementById('grpCount');
  const indicator = document.getElementById('groupsLoadingState');
  const list = document.getElementById('groupsContent') || document.getElementById('grpList');
  const isError = Boolean(options.error);
  const message = options.message || 'Loading groups…';
  if (count) {
    count.textContent = loading ? (grpCache.length ? grpCache.length : '…') : (isError && !grpCache.length ? '—' : grpCache.length);
    count.classList.toggle('is-loading', loading);
    count.classList.toggle('is-error', isError);
    count.setAttribute('aria-label', loading ? 'Loading group count' : isError ? 'Group count unavailable' : `${grpCache.length} groups`);
  }
  if (indicator) {
    indicator.hidden = !loading && !isError;
    indicator.classList.toggle('is-error', isError);
    indicator.innerHTML = isError
      ? `<span>${escapeGroupHtml(message)}</span><button type="button" class="groups-loading-retry" onclick="loadGroupsPage()">Retry</button>`
      : `<span class="groups-loading-spinner" aria-hidden="true"></span> ${escapeGroupHtml(message)}`;
  }
  if (list) {
    list.setAttribute('aria-busy', String(loading));
    list.setAttribute('aria-label', loading ? 'Loading groups' : 'Groups and folders');
    if (loading && !grpCache.length) {
      list.innerHTML = '<div class="groups-master-detail groups-master-detail-loading" aria-label="Loading groups"><div class="groups-loading-sidebar"><span></span><span></span><span></span><span></span></div><div class="groups-loading-content"><span></span><span></span><span></span><span></span></div></div>';
      document.getElementById('groupsBulkbar')?.setAttribute('hidden', '');
    }
  }
}
function folderKey(value){ return value === null || value === undefined || value === '' ? null : String(value); }
function folderChildren(parentId, source = folderCache){
  return source.filter(folder => folderKey(folder.parentId) === folderKey(parentId));
}
function directFolderGroups(folderId, source = grpCache){
  return source.filter(group => folderKey(group.folderId) === folderKey(folderId));
}
function folderDepth(folderId){
  let depth = 0;
  let current = folderCache.find(folder => String(folder.id) === String(folderId));
  const visited = new Set();
  while (current && current.parentId && !visited.has(String(current.id))) {
    depth += 1;
    visited.add(String(current.id));
    current = folderCache.find(folder => String(folder.id) === String(current.parentId));
  }
  return depth;
}
function folderDescendant(folderId, ancestorId){
  let current = folderCache.find(folder => String(folder.id) === String(folderId));
  const visited = new Set();
  while (current && !visited.has(String(current.id))) {
    if (String(current.id) === String(ancestorId)) return true;
    visited.add(String(current.id));
    current = folderCache.find(folder => String(folder.id) === String(current.parentId));
  }
  return false;
}
function sectionName(sectionId){
  const section = sectionCache.find(item => String(item.id) === String(sectionId));
  return section ? section.name : 'Unassigned';
}
function currentSectionGroups(){
  if (selectedSectionId === '__all__') return grpCache;
  if (selectedSectionId === '__unassigned__') return grpCache.filter(group => !folderKey(group.sectionId));
  return grpCache.filter(group => String(group.sectionId) === String(selectedSectionId));
}
function currentSectionFolders(){
  if (selectedSectionId === '__all__') return folderCache;
  if (selectedSectionId === '__unassigned__') return [];
  return folderCache.filter(folder => String(folder.sectionId) === String(selectedSectionId));
}
function selectSection(sectionId){
  selectedSectionId = sectionId;
  selectedFolderId = defaultFolderId();
  renderSections();
  renderGroupsPage();
}

// [RULE: groups.sections]
// Section tabs remain clickable, while real sections can be reordered after a short press-and-hold.
let sectionDragState = null;
let sectionDragSuppressClick = false;

function sectionDragTabs(el){
  return [...el.querySelectorAll('[data-section-reorder]')];
}

function clearSectionDragState(){
  if (!sectionDragState) return;
  window.clearTimeout(sectionDragState.timer);
  sectionDragState.el.querySelectorAll('.is-drop-before, .is-drop-after').forEach(item => item.classList.remove('is-drop-before', 'is-drop-after'));
  try { sectionDragState.tab.releasePointerCapture(sectionDragState.pointerId); } catch (e) {}
  sectionDragState = null;
}

function cancelSectionDrag(){
  const state = sectionDragState;
  if (!state) return;
  const wasActive = state.active;
  clearSectionDragState();
  state.tab.classList.remove('is-dragging');
  state.el.classList.remove('is-reordering');
  if (wasActive) {
    sectionDragSuppressClick = false;
    renderSections();
  }
}

function sectionOrderFromTabs(el){
  return sectionDragTabs(el).map(tab => tab.dataset.sectionSelect).filter(Boolean);
}

async function persistDraggedSectionOrder(el, originalOrder){
  const ids = sectionOrderFromTabs(el);
  if (!ids.length || ids.join('|') === originalOrder.join('|')) return;
  try {
    const response = await fetch('/group-sections/reorder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids })
    });
    const result = await readApiJson(response, 'Unable to reorder sections');
    if (!response.ok || !result.success) throw new Error(result.error || 'Unable to reorder sections');
    sectionCache = Array.isArray(result.sections)
      ? result.sections.slice().sort((a, b) => Number(a.order || 0) - Number(b.order || 0))
      : sectionCache;
    renderSections();
    if (typeof showToast === 'function') showToast('Section order saved', 'ok');
  } catch (error) {
    renderSections();
    if (typeof showToast === 'function') showToast(error.message || 'Unable to reorder sections', 'error');
    else console.error(error);
  }
}

let sectionContextMenuId = null;

function closeSectionContextMenu(){
  const menu = document.getElementById('sectionContextMenu');
  if (menu) menu.hidden = true;
  sectionContextMenuId = null;
}

function openSectionContextMenu(sectionId, clientX, clientY){
  const menu = document.getElementById('sectionContextMenu');
  if (!menu) return;
  sectionContextMenuId = String(sectionId);
  menu.hidden = false;
  const width = menu.offsetWidth || 170;
  const height = menu.offsetHeight || 42;
  menu.style.left = `${Math.max(8, Math.min(clientX, window.innerWidth - width - 8))}px`;
  menu.style.top = `${Math.max(8, Math.min(clientY, window.innerHeight - height - 8))}px`;
}

async function deleteContextSection(){
  const sectionId = sectionContextMenuId;
  closeSectionContextMenu();
  if (sectionId) await deleteSectionInline(sectionId);
}

function moveActiveSectionDrag(event){
  const state = sectionDragState;
  if (!state || state.pointerId !== event.pointerId) return;
  const distance = Math.hypot(event.clientX - state.startX, event.clientY - state.startY);
  if (!state.active && distance > 8) {
    clearSectionDragState();
    return;
  }
  if (!state.active) return;
  event.preventDefault();
  const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-section-reorder]');
  if (!target || target === state.tab || target.parentElement !== state.el) return;
  state.el.querySelectorAll('.is-drop-before, .is-drop-after').forEach(item => item.classList.remove('is-drop-before', 'is-drop-after'));
  const rect = target.getBoundingClientRect();
  const dropAfter = event.clientX >= rect.left + rect.width / 2;
  target.classList.add(dropAfter ? 'is-drop-after' : 'is-drop-before');
  if (dropAfter) target.after(state.tab);
  else target.before(state.tab);
}

async function finishSectionDrag(event, cancelled = false){
  const state = sectionDragState;
  if (!state || state.pointerId !== event.pointerId) return;
  const wasActive = state.active;
  const originalOrder = state.originalOrder;
  if (wasActive) event.preventDefault();
  clearSectionDragState();
  state.tab.classList.remove('is-dragging');
  state.el.classList.remove('is-reordering');
  if (!wasActive) return;
  sectionDragSuppressClick = true;
  window.setTimeout(() => { sectionDragSuppressClick = false; }, 250);
  if (cancelled) {
    renderSections();
    return;
  }
  await persistDraggedSectionOrder(state.el, originalOrder);
}

function bindSectionReordering(el){
  sectionDragTabs(el).forEach(tab => {
    tab.title = 'Click to open · press and hold to reorder · right-click to delete';
    tab.addEventListener('pointerdown', event => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      clearSectionDragState();
      const originalOrder = sectionOrderFromTabs(el);
      const state = sectionDragState = {
        el,
        tab,
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        originalOrder,
        active: false,
        timer: window.setTimeout(() => {
          if (sectionDragState !== state) return;
          state.active = true;
          sectionDragSuppressClick = true;
          el.classList.add('is-reordering');
          tab.classList.add('is-dragging');
        }, 420)
      };
    });
    tab.addEventListener('contextmenu', event => {
      event.preventDefault();
      event.stopPropagation();
      openSectionContextMenu(tab.dataset.sectionSelect, event.clientX, event.clientY);
    });
    tab.addEventListener('click', event => {
      if (sectionDragSuppressClick) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      selectSection(tab.dataset.sectionSelect);
    });
  });
  if (!el.dataset.sectionPointerBound) {
    el.dataset.sectionPointerBound = '1';
    window.addEventListener('pointermove', moveActiveSectionDrag, { passive: false });
    window.addEventListener('pointerup', event => finishSectionDrag(event), { passive: false });
    window.addEventListener('pointercancel', event => finishSectionDrag(event, true), { passive: false });
  }
  const menu = document.getElementById('sectionContextMenu');
  if (menu && !menu.dataset.bound) {
    menu.dataset.bound = '1';
    menu.querySelector('[data-section-context-delete]')?.addEventListener('click', deleteContextSection);
    document.addEventListener('pointerdown', event => {
      if (!event.target.closest('#sectionContextMenu, [data-section-reorder]')) closeSectionContextMenu();
    });
    window.addEventListener('scroll', closeSectionContextMenu, true);
  }
}

function renderSections(){
  const el = document.getElementById('sectionTabs');
  if (!el) return;
  const tabs = [
    `<button type="button" role="tab" aria-selected="${selectedSectionId === '__all__'}" class="groups-section-tab ${selectedSectionId === '__all__' ? 'is-active' : ''}" data-section-select="__all__">${icon('board', 15)}<span>All groups</span><b>${grpCache.length}</b></button>`,
    `<button type="button" role="tab" aria-selected="${selectedSectionId === '__unassigned__'}" class="groups-section-tab ${selectedSectionId === '__unassigned__' ? 'is-active' : ''}" data-section-select="__unassigned__" data-section-drop="__unassigned__">${icon('folder', 15)}<span>Unassigned</span><b>${grpCache.filter(group => !folderKey(group.sectionId)).length}</b></button>`
  ];
  sectionCache.forEach(section => {
    const count = grpCache.filter(group => String(group.sectionId) === String(section.id)).length;
    tabs.push(`<button type="button" role="tab" aria-selected="${String(selectedSectionId) === String(section.id)}" class="groups-section-tab ${String(selectedSectionId) === String(section.id) ? 'is-active' : ''}" data-section-select="${escapeGroupHtml(section.id)}" data-section-drop="${escapeGroupHtml(section.id)}" data-section-reorder="true">${icon('board', 15)}<span title="${escapeGroupHtml(section.name)}">${escapeGroupHtml(section.name)}</span><b>${count}</b></button>`);
  });
  el.innerHTML = tabs.join('');
  el.querySelectorAll('[data-section-select]:not([data-section-reorder])').forEach(tab => tab.addEventListener('click', () => selectSection(tab.dataset.sectionSelect)));
  bindSectionReordering(el);
  bindGroupSectionDropTargets(el);
  if (!el.dataset.horizontalScrollBound) {
    el.dataset.horizontalScrollBound = '1';
    el.addEventListener('wheel', event => {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      const canScroll = el.scrollWidth > el.clientWidth;
      if (!canScroll) return;
      event.preventDefault();
      el.scrollLeft += event.deltaY;
    }, { passive: false });
  }
}

async function loadGroupsPage(){
  const list = document.getElementById('groupsContent') || document.getElementById('grpList');
  groupsPageLoading = true;
  setGroupsLoading(true);
  try {
    const [groupsResult, sectionsResult, foldersResult] = await Promise.allSettled([
      fetch('/groups', { cache: 'no-store' }),
      fetch('/group-sections', { cache: 'no-store' }),
      fetch('/group-folders', { cache: 'no-store' })
    ]);
    if (groupsResult.status === 'rejected') throw groupsResult.reason || new Error('Groups request failed');
    const groupsResponse = groupsResult.value;
    if (!groupsResponse.ok) throw new Error(`Groups request failed: ${groupsResponse.status}`);
    const groups = await groupsResponse.json();
    if (!Array.isArray(groups)) throw new Error('Groups response is not an array');
    grpCache = groups;
    if (sectionsResult.status === 'fulfilled' && sectionsResult.value.ok) {
      const sections = await sectionsResult.value.json();
      sectionCache = Array.isArray(sections) ? sections.slice().sort((a, b) => Number(a.order || 0) - Number(b.order || 0)) : [];
    } else sectionCache = [];
    if (foldersResult.status === 'fulfilled' && foldersResult.value.ok) {
      const folders = await foldersResult.value.json();
      folderCache = Array.isArray(folders) ? folders : [];
    } else folderCache = [];
    if (selectedSectionId !== '__all__' && selectedSectionId !== '__unassigned__' && !sectionCache.some(section => String(section.id) === String(selectedSectionId))) selectedSectionId = '__all__';
    groupsPageLoading = false;
    setGroupsLoading(false);
    renderSections();
    renderGroupsPage();
  } catch (e) {
    groupsPageLoading = false;
    if (list && !grpCache.length) {
      setGroupsLoading(false, { error: true, message: 'Unable to load groups' });
      list.innerHTML = '<div class="groups-load-error"><strong>Unable to load groups</strong><span>Check that the server is running, then refresh this page.</span></div>';
    } else {
      setGroupsLoading(false, { error: true, message: 'Unable to refresh groups' });
    }
    console.error('Unable to load groups:', e);
  } finally {
    list?.removeAttribute('aria-busy');
  }
}

async function refreshGroupsFromSource() {
  const button = document.getElementById('groupsRefreshBtn');
  if (button) { button.disabled = true; button.innerHTML = `${icon('refresh', 14)} <span>Refreshing…</span>`; }
  let remoteError = null;
  try {
    const response = await fetch('/lark-base/reload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scopes: ['groups'], flushPending: true }),
    });
    const result = await readApiJson(response, 'Unable to refresh Groups from Lark Base');
    if (!response.ok || !result.success) throw new Error(result.error || 'Unable to refresh Groups from Lark Base');
    await loadGroupsPage();
    if (typeof showToast === 'function') showToast(result.skipped ? 'Groups refresh skipped because a local upload is still pending.' : 'Groups refreshed from Lark Base.', result.skipped ? 'err' : 'ok');
  } catch (error) {
    remoteError = error;
    await loadGroupsPage();
    if (typeof showToast === 'function') showToast('Local Groups refreshed, but Lark Base refresh failed: ' + error.message, 'err');
  } finally {
    if (button) { button.disabled = false; button.innerHTML = `${icon('refresh', 14)} <span>Refresh</span>`; }
  }
  return { success: !remoteError, error: remoteError?.message || null };
}

// [RULE: groups.master-detail]
function currentGroupSearchQuery(){
  return (document.getElementById('grpSearch')?.value || '').trim().toLowerCase();
}
function groupMatchesSearch(group, query = currentGroupSearchQuery()){
  return !query || (group.name || '').toLowerCase().includes(query) || String(group.gid || '').toLowerCase().includes(query) || (group.url || '').toLowerCase().includes(query);
}
function folderGroups(folderId, source = currentSectionGroups()){
  const folders = currentSectionFolders();
  if (String(folderId) === '__unfiled__') {
    const folderIds = new Set(folders.map(folder => String(folder.id)));
    return source.filter(group => !folderKey(group.folderId) || !folderIds.has(String(group.folderId)));
  }
  return source.filter(group => folderKey(group.folderId) === String(folderId));
}
function flattenedFolderItems(source = currentSectionFolders()){
  const items = [];
  const visited = new Set();
  function visit(folder, depth){
    const id = String(folder.id);
    if (visited.has(id)) return;
    visited.add(id);
    items.push({ type: 'folder', folder, depth });
    folderChildren(id, source).forEach(child => visit(child, depth + 1));
  }
  folderChildren(null, source).forEach(folder => visit(folder, 0));
  source.forEach(folder => visit(folder, folder.parentId ? 1 : 0));
  return items;
}
function folderNavigationItems(){
  const query = currentGroupSearchQuery();
  const items = flattenedFolderItems().map(item => ({
    ...item,
    groups: folderGroups(item.folder.id).filter(group => groupMatchesSearch(group, query))
  }));
  const unfiled = folderGroups('__unfiled__').filter(group => groupMatchesSearch(group, query));
  if (unfiled.length || !items.length || selectedSectionId === '__unassigned__') items.push({ type: 'unfiled', id: '__unfiled__', name: 'Unassigned groups', depth: 0, groups: unfiled });
  return items;
}
function defaultFolderId(){
  const items = folderNavigationItems();
  return items.find(item => item.type === 'folder')?.folder?.id?.toString() || '__unfiled__';
}
function ensureSelectedFolder(){
  const items = folderNavigationItems();
  if (!selectedFolderId || !items.some(item => String(item.type === 'folder' ? item.folder.id : item.id) === String(selectedFolderId))) selectedFolderId = defaultFolderId();
}
function selectFolder(folderId){
  selectedFolderId = String(folderId);
  renderGroupsPage();
  document.querySelector(`#grpList [data-folder-select="${CSS.escape(selectedFolderId)}"]`)?.scrollIntoView({ block: 'nearest' });
}
function renderGroupsPage(){
  const el = document.getElementById('groupsContent') || document.getElementById('grpList'); if (!el) return;
  if (groupsPageLoading && !grpCache.length) {
    setGroupsLoading(true);
    return;
  }
  document.getElementById('grpCount').textContent = grpCache.length;
  ensureSelectedFolder();
  const query = currentGroupSearchQuery();
  const folderItems = folderNavigationItems();
  const activeFolder = folderItems.find(item => String(item.type === 'folder' ? item.folder.id : item.id) === String(selectedFolderId)) || folderItems[0];
  if (activeFolder) selectedFolderId = String(activeFolder.type === 'folder' ? activeFolder.folder.id : activeFolder.id);
  const visibleGroups = (activeFolder?.groups || []).filter(group => groupMatchesSearch(group, query));
  const folderName = activeFolder?.type === 'folder' ? activeFolder.folder.name || 'Untitled folder' : 'Unassigned groups';
  const folderLabel = escapeGroupHtml(folderName);
  const emptyFolderDrop = !query && !visibleGroups.length ? ` data-empty-folder-drop="${escapeGroupHtml(selectedFolderId)}"` : '';
  const resultCount = document.getElementById('grpResultCount');
  if (resultCount) resultCount.textContent = query || selectedSectionId !== '__all__' ? `${visibleGroups.length} shown` : '';

  function groupRowHtml(group){
    const no = grpCache.findIndex(item => item.id === group.id) + 1;
    const gid = group.gid || ((group.url || '').match(/groups\/(\d+)/) || [])[1] || '—';
    const linked = Array.isArray(group.accounts) ? group.accounts.length : 0;
    const name = escapeGroupHtml(group.name || 'Untitled group');
    const url = escapeGroupHtml(group.url || '');
    const safeId = escapeGroupHtml(gid);
    const assignedFolder = folderCache.find(folder => String(folder.id) === String(group.folderId));
    const assignedSection = sectionName(group.sectionId);
    const placement = assignedFolder ? `${escapeGroupHtml(assignedSection)} · ${escapeGroupHtml(assignedFolder.name)}` : `${escapeGroupHtml(assignedSection)} · Unfiled`;
    const menuItems = `${url ? `<button type="button" data-group-open="${escapeGroupHtml(group.id)}">${icon('globe', 14)} Open Facebook Group</button>` : ''}<button type="button" data-group-edit="${escapeGroupHtml(group.id)}">${icon('pencil', 14)} Edit group</button><button type="button" data-group-copy="${escapeGroupHtml(group.id)}">${icon('copy', 14)} Copy to...</button><button type="button" data-group-folder="${escapeGroupHtml(group.id)}">${icon('folder', 14)} Move to folder</button>${assignedFolder ? `<button type="button" data-group-unfolder="${escapeGroupHtml(group.id)}">${icon('x', 14)} Remove from folder</button>` : ''}<span class="groups-menu-separator"></span><button type="button" data-group-delete="${escapeGroupHtml(group.id)}">${icon('trash', 14)} Delete group</button>`;
    const selected = selectedGroupIds.has(String(group.id));
    return `<div class="groups-table groups-table-row groups-detail-row is-draggable ${selected ? 'is-selected' : ''}" draggable="true" data-id="${escapeGroupHtml(group.id)}">
      <div class="groups-select-cell"><input type="checkbox" class="group-select-checkbox" data-group-select="${escapeGroupHtml(group.id)}" ${selected ? 'checked' : ''} aria-label="Select ${name}"><span class="groups-index">${String(no).padStart(2, '0')}</span></div>
      <div class="groups-name-cell"><div class="groups-name-line"><span class="groups-tree-spacer"></span><strong title="${name}">${name}</strong></div><small class="groups-placement">${placement}</small></div>
      <div class="groups-id-cell"><code>#${safeId}</code>${url ? `<small><a href="${url}" target="_blank" rel="noopener">Open group ↗</a></small>` : ''}</div>
      <div class="groups-account-cell" title="Linked accounts"><span class="groups-account-count">${icon('users', 14)} ${linked}<span>${linked === 1 ? 'account' : 'accounts'}</span></span></div>
      <div class="groups-actions"><div class="groups-menu-wrap"><button type="button" class="groups-action-btn groups-menu-trigger" data-icon="moreVertical" data-group-menu-toggle="${escapeGroupHtml(group.id)}" aria-label="More actions for ${name}" aria-haspopup="menu" aria-expanded="false"></button><div class="groups-menu" data-group-menu="${escapeGroupHtml(group.id)}" role="menu" hidden>${menuItems}</div></div></div>
    </div>`;
  }

  function folderItemHtml(item){
    const id = item.type === 'folder' ? String(item.folder.id) : String(item.id);
    const name = item.type === 'folder' ? item.folder.name || 'Untitled folder' : item.name;
    const selected = id === String(selectedFolderId);
    const folder = item.type === 'folder' ? item.folder : null;
    const contextAttribute = folder ? ` data-folder-context="${escapeGroupHtml(id)}"` : '';
    return `<div class="groups-folder-item ${selected ? 'is-selected' : ''} ${item.type === 'unfiled' ? 'is-unfiled' : ''}" style="--folder-depth:${item.depth}" data-folder-item="${escapeGroupHtml(id)}" data-folder-drop="${escapeGroupHtml(id)}" data-folder-has-groups="${item.groups.length > 0 ? 'true' : 'false'}"${contextAttribute}><button type="button" class="groups-folder-select" data-folder-select="${escapeGroupHtml(id)}" role="tab" aria-selected="${selected}" aria-controls="groups-detail-panel-${escapeGroupHtml(id)}"><span class="groups-folder-icon">${icon(item.type === 'unfiled' ? 'inbox' : 'folder', 16)}</span><span class="groups-folder-name" title="${escapeGroupHtml(name)}">${escapeGroupHtml(name)}</span><span class="groups-folder-count">${item.groups.length}</span></button></div>`;
  }

  const folderItemsHtml = folderItems.map(folderItemHtml).join('');
  const detailRows = visibleGroups.map(groupRowHtml).join('');
  const detailEmpty = query ? 'No groups match your search.' : `No groups in ${folderLabel}.`;
  el.innerHTML = `<div class="groups-master-detail">
    <aside class="groups-folder-nav" aria-label="Folders"><div class="groups-folder-nav-head"><span>Folders</span><div class="groups-folder-nav-tools"><small>${folderItems.length} available</small><button type="button" class="groups-folder-create" data-folder-create aria-label="Create folder" title="Create folder">${icon('plus', 15)}</button></div></div><div class="groups-folder-list" role="tablist" aria-label="Group folders">${folderItemsHtml || '<div class="groups-folder-empty">No folders yet.</div>'}</div></aside>
    <section id="groups-detail-panel-${escapeGroupHtml(selectedFolderId)}" class="groups-detail-panel" role="tabpanel" aria-labelledby="groups-folder-tab-${escapeGroupHtml(selectedFolderId)}"><div class="groups-detail-head"><div><span class="groups-detail-eyebrow">Selected folder</span><h3>${folderLabel}</h3></div><span class="groups-detail-count">${visibleGroups.length} ${visibleGroups.length === 1 ? 'group' : 'groups'}</span></div><div class="groups-detail-list${emptyFolderDrop ? ' is-empty-folder-drop-zone' : ''}"${emptyFolderDrop}>${detailRows || `<div class="groups-detail-empty"><span class="groups-detail-empty-icon">${icon('users', 24)}</span><strong>${detailEmpty}</strong><small>${query ? 'Try another search term.' : 'Add a Group or choose another Folder.'}</small></div>`}</div></section>
  </div>`;
  el.querySelectorAll('[data-folder-select]').forEach(button => {
    button.id = `groups-folder-tab-${button.dataset.folderSelect}`;
    button.addEventListener('click', event => { event.stopPropagation(); selectFolder(button.dataset.folderSelect); });
  });
  el.querySelector('[data-folder-create]')?.addEventListener('click', event => { event.stopPropagation(); openFolderModal(); });
  bindFolderContextMenus();
  bindGroupMenus();
  bindGroupSelections();
  bindGroupDragSources();
  bindGroupFolderDropTargets();
  bindEmptyFolderDropTarget();
  applyGroupDragMode();
  updateBulkBar();
}

function visibleGroupIds(){
  return folderGroups(selectedFolderId).filter(group => groupMatchesSearch(group)).map(group => String(group.id));
}
function bindGroupSelections(){
  document.querySelectorAll('#grpList [data-group-select]').forEach(input => input.addEventListener('change', () => {
    const id = String(input.dataset.groupSelect);
    if (input.checked) selectedGroupIds.add(id); else selectedGroupIds.delete(id);
    updateBulkBar();
  }));
}
// [RULE: groups.bulk-selection]
function updateBulkBar(){
  const bar = document.getElementById('groupsBulkbar');
  if (!bar) return;
  const visible = visibleGroupIds();
  const selectedVisible = visible.filter(id => selectedGroupIds.has(id));
  bar.hidden = selectedGroupIds.size === 0;
  const actions = bar.querySelector('.groups-bulk-actions');
  if (actions) actions.hidden = selectedGroupIds.size === 0;
  const clear = bar.querySelector('.groups-bulk-clear');
  if (clear) clear.hidden = selectedGroupIds.size === 0;
  const count = document.getElementById('groupsSelectedCount');
  if (count) count.textContent = `${selectedGroupIds.size} selected`;
  const selectAll = document.getElementById('groupsSelectAll');
  if (selectAll) {
    selectAll.disabled = visible.length === 0;
    selectAll.checked = visible.length > 0 && selectedVisible.length === visible.length;
    selectAll.indeterminate = selectedVisible.length > 0 && selectedVisible.length < visible.length;
  }
}
function clearGroupSelection(){
  selectedGroupIds.clear();
  renderGroupsPage();
}

let folderContextMenuId = null;
function closeFolderContextMenu(){
  const menu = document.getElementById('folderContextMenu');
  if (menu) menu.hidden = true;
  folderContextMenuId = null;
}
function openFolderContextMenu(folderId, clientX, clientY){
  const menu = document.getElementById('folderContextMenu');
  if (!menu) return;
  folderContextMenuId = String(folderId);
  menu.hidden = false;
  const width = menu.offsetWidth || 160;
  const height = menu.offsetHeight || 42;
  menu.style.left = `${Math.max(8, Math.min(clientX, window.innerWidth - width - 8))}px`;
  menu.style.top = `${Math.max(8, Math.min(clientY, window.innerHeight - height - 8))}px`;
}
function editContextFolder(){
  const folderId = folderContextMenuId;
  closeFolderContextMenu();
  if (folderId) openFolderModal(null, folderId);
}
function addContextSubfolder(){
  const folderId = folderContextMenuId;
  closeFolderContextMenu();
  if (folderId) openFolderModal(folderId);
}
async function deleteContextFolder(){
  const folderId = folderContextMenuId;
  closeFolderContextMenu();
  if (folderId) await deleteFolder(folderId);
}
function bindFolderContextMenus(){
  const list = document.getElementById('grpList');
  if (!list) return;
  list.querySelectorAll('[data-folder-context]').forEach(folder => folder.addEventListener('contextmenu', event => {
    event.preventDefault();
    event.stopPropagation();
    openFolderContextMenu(folder.dataset.folderContext, event.clientX, event.clientY);
  }));
  const menu = document.getElementById('folderContextMenu');
  if (menu && !menu.dataset.bound) {
    menu.dataset.bound = '1';
    menu.querySelector('[data-folder-context-add]')?.addEventListener('click', addContextSubfolder);
    menu.querySelector('[data-folder-context-edit]')?.addEventListener('click', editContextFolder);
    menu.querySelector('[data-folder-context-delete]')?.addEventListener('click', deleteContextFolder);
    document.addEventListener('pointerdown', event => {
      if (!event.target.closest('#folderContextMenu, [data-folder-context]')) closeFolderContextMenu();
    });
    window.addEventListener('scroll', closeFolderContextMenu, true);
  }
}

// [RULE: groups.context-menu]
// A right-click on any group row opens the same existing action menu as the row settings button.
function bindGroupMenus(){
  const list = document.getElementById('grpList');
  if (!list) return;
  list.querySelectorAll('[data-group-menu-toggle]').forEach(button => button.addEventListener('click', event => {
    event.stopPropagation();
    const menu = list.querySelector(`[data-group-menu="${CSS.escape(button.dataset.groupMenuToggle)}"]`);
      const shouldOpen = menu ? menu.hidden : false;
    list.querySelectorAll('.groups-menu').forEach(item => { item.hidden = true; });
    list.querySelectorAll('.groups-menu').forEach(item => { item.classList.remove('is-open-up'); });
    list.querySelectorAll('[data-group-menu-toggle]').forEach(item => item.setAttribute('aria-expanded', 'false'));
    if (menu && shouldOpen) {
      menu.hidden = false;
      button.setAttribute('aria-expanded', 'true');
      const buttonRect = button.getBoundingClientRect();
      const menuRect = menu.getBoundingClientRect();
      const spaceBelow = window.innerHeight - buttonRect.bottom;
      const spaceAbove = buttonRect.top;
      const openUp = spaceBelow < menuRect.height + 12 && spaceAbove >= menuRect.height + 12;
      menu.classList.toggle('is-open-up', openUp);
    }
  }));
  list.querySelectorAll('.groups-table-row[data-id]').forEach(row => row.addEventListener('contextmenu', event => {
    event.preventDefault();
    const trigger = row.querySelector('[data-group-menu-toggle]');
    if (trigger) trigger.click();
  }));
  list.querySelectorAll('[data-group-folder]').forEach(button => button.addEventListener('click', event => {
    event.stopPropagation();
    closeGroupMenus();
    openGroupFolderModal(button.dataset.groupFolder);
  }));
  list.querySelectorAll('[data-group-copy]').forEach(button => button.addEventListener('click', event => {
    event.stopPropagation();
    closeGroupMenus();
    openGroupCopyModal([button.dataset.groupCopy]);
  }));
  list.querySelectorAll('[data-group-open]').forEach(button => button.addEventListener('click', event => {
    event.stopPropagation();
    const group = grpCache.find(item => String(item.id) === String(button.dataset.groupOpen));
    closeGroupMenus();
    if (group?.url) window.open(group.url, '_blank', 'noopener');
  }));
  list.querySelectorAll('[data-group-unfolder]').forEach(button => button.addEventListener('click', event => {
    event.stopPropagation();
    closeGroupMenus();
    saveGroupFolder(button.dataset.groupUnfolder, null);
  }));
  list.querySelectorAll('[data-group-edit]').forEach(button => button.addEventListener('click', () => openGrpModal(button.dataset.groupEdit)));
  list.querySelectorAll('[data-group-delete]').forEach(button => button.addEventListener('click', () => delGroup(button.dataset.groupDelete)));
}

function closeGroupMenus(){
  document.querySelectorAll('#grpList .groups-menu').forEach(menu => { menu.hidden = true; });
  document.querySelectorAll('#grpList [data-group-menu-toggle]').forEach(button => button.setAttribute('aria-expanded', 'false'));
}

document.addEventListener('click', event => {
  if (!event.target.closest('.groups-menu-wrap')) closeGroupMenus();
});
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  if (folderContextMenuId) return closeFolderContextMenu();
  const visible = id => {
    const el = document.getElementById(id);
    return el && getComputedStyle(el).display !== 'none';
  };
  if (visible('linkModal')) return closeLinkModal();
  if (visible('sectionAddModal')) return closeSectionAddModal();
  if (visible('sectionManagerModal')) return closeSectionManager();
  if (visible('bulkMoveModal')) return closeBulkMoveModal();
  if (visible('groupFolderModal')) return closeGroupFolderModal();
  if (visible('folderModal')) return closeFolderModal();
  if (visible('grpDelModal')) return closeGrpDelModal();
  if (visible('grpModal')) return closeGrpModal();
});

async function moveGroup(idx, dir){
  const j = idx + dir;
  if (j < 0 || j >= grpCache.length) return;
  [grpCache[idx], grpCache[j]] = [grpCache[j], grpCache[idx]];
  await fetch('/groups/reorder', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ ids: grpCache.map(g => g.id) }) });
  renderGroupsPage();
}

function openGrpModal(id){
  const edit = id && grpCache.find(g => String(g.id) === String(id));
  document.getElementById('grpModalTitle').innerHTML = edit ? icon('pencil', 18) + ' Edit Group' : icon('plus', 18) + ' Add Group';
  document.getElementById('grpEditId').value = edit ? edit.id : '';
  document.getElementById('grpName').value = edit ? (edit.name || '') : '';
  document.getElementById('grpUrl').value = edit ? (edit.url || '') : '';
  document.getElementById('grpNameErr').style.display = 'none';
  document.getElementById('grpUrlErr').style.display = 'none';
  document.getElementById('grpPlacementErr').style.display = 'none';
  const sectionValue = edit
    ? (edit.sectionId || '')
    : (selectedSectionId !== '__all__' && selectedSectionId !== '__unassigned__' ? selectedSectionId : (sectionCache[0]?.id || ''));
  document.getElementById('grpSection').innerHTML = '<option value="">Unassigned</option>' + sectionCache.map(section => `<option value="${escapeGroupHtml(section.id)}">${escapeGroupHtml(section.name)} · Section</option>`).join('');
  document.getElementById('grpSection').value = sectionValue;
  document.getElementById('grpFolder').innerHTML = folderOptionsHtml(null, edit ? edit.folderId : null, true, sectionValue || '__unassigned__');
  document.getElementById('grpSection').onchange = () => {
    document.getElementById('grpFolder').innerHTML = folderOptionsHtml(null, null, true, document.getElementById('grpSection').value || '__unassigned__');
  };
  document.getElementById('grpModal').style.display = 'flex';
  setTimeout(() => document.getElementById('grpName').focus(), 50);
}
function closeGrpModal(){ document.getElementById('grpModal').style.display = 'none'; }

async function saveGroup(){
  const id = document.getElementById('grpEditId').value;
  const name = document.getElementById('grpName').value.trim();
  const url = document.getElementById('grpUrl').value.trim();
  const sectionId = document.getElementById('grpSection').value || null;
  const folderId = document.getElementById('grpFolder').value || null;
  let ok = true;
  if (!name) { document.getElementById('grpNameErr').style.display = 'block'; ok = false; }
  else document.getElementById('grpNameErr').style.display = 'none';
  if (!/^https?:\/\/(www\.)?facebook\.com\/groups\/.+/i.test(url)) { document.getElementById('grpUrlErr').style.display = 'block'; ok = false; }
  else document.getElementById('grpUrlErr').style.display = 'none';
  if (!ok) return;

  const payload = { name, url, sectionId, folderId };
    // 🌟 查重：名字 / 网址 都不允许重复（编辑时排除自己）
  const dupName = grpCache.some(g => String(g.id) !== String(id) && (g.name || '').trim().toLowerCase() === name.toLowerCase());
  const dupUrl  = grpCache.some(g => String(g.id) !== String(id) && normUrl(g.url) === normUrl(url));
  if (dupName) {
    const e = document.getElementById('grpNameErr');
    e.textContent = 'This group name already exists'; e.style.display = 'block'; return;
  }
  if (dupUrl) {
    const e = document.getElementById('grpUrlErr');
    e.textContent = 'This group URL already exists'; e.style.display = 'block'; return;
  }

  if (id) payload.id = id;
  const r = await (await fetch(id ? '/groups/update' : '/groups', {
    method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(payload)
  })).json();
  if (!r.success) {
    const error = document.getElementById('grpPlacementErr');
    error.textContent = r.error || 'Unable to save group placement';
    error.style.display = 'block';
    return;
  }
  closeGrpModal();
  await loadGroupsPage();
  if (typeof showToast === 'function') showToast(id ? 'Group updated' : 'Group added', 'ok');
}

let pendingGrpDel = null;
function delGroup(id){
  const g = grpCache.find(x => String(x.id) === String(id));
  pendingGrpDel = id;
  document.getElementById('grpDelMsg').innerHTML =
    `Delete “<b>${escapeGroupHtml(g ? g.name : 'this group')}</b>”?<br><small style="opacity:.7">Publishing history will be kept, but this group will no longer be available as a destination.</small>`;
  document.getElementById('grpDelModal').style.display = 'flex';
}
function closeGrpDelModal(){ document.getElementById('grpDelModal').style.display = 'none'; pendingGrpDel = null; }
async function confirmGrpDel(){
  if (pendingGrpDel == null) return;
  await fetch('/groups/delete', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ id: pendingGrpDel }) });
  closeGrpDelModal();
  loadGroupsPage();
}

function folderOptionsHtml(excludeId = null, selectedId = null, includeUnfiled = false, sectionId = selectedSectionId){
  const options = includeUnfiled ? ['<option value="">Unfiled</option>'] : ['<option value="">Main folder</option>'];
  const source = sectionId === '__unassigned__' ? [] : sectionId === '__all__' ? folderCache : folderCache.filter(folder => String(folder.sectionId) === String(sectionId));
  function addOptions(parentId, depth = 0){
    folderChildren(parentId, source).forEach(folder => {
      if (String(folder.id) === String(excludeId) || folderDescendant(folder.id, excludeId)) return;
      const selected = selectedId !== null && String(selectedId) === String(folder.id) ? ' selected' : '';
      options.push(`<option value="${escapeGroupHtml(folder.id)}"${selected}>${'— '.repeat(depth)}${escapeGroupHtml(folder.name || 'Untitled folder')}</option>`);
      addOptions(folder.id, depth + 1);
    });
  }
  addOptions(null);
  return options.join('');
}

function openFolderModal(parentId = null, folderId = null){
  const edit = folderId ? folderCache.find(folder => String(folder.id) === String(folderId)) : null;
  document.getElementById('folderModalTitle').innerHTML = edit ? icon('pencil', 18) + ' Edit folder' : parentId ? icon('folder', 18) + ' Create subfolder' : icon('folder', 18) + ' Create main folder';
  document.getElementById('folderEditId').value = edit ? edit.id : '';
  document.getElementById('folderName').value = edit ? (edit.name || '') : '';
  const defaultSection = edit ? edit.sectionId : (selectedSectionId !== '__all__' && selectedSectionId !== '__unassigned__' ? selectedSectionId : (sectionCache[0] ? sectionCache[0].id : ''));
  document.getElementById('folderSection').innerHTML = sectionCache.map(section => `<option value="${escapeGroupHtml(section.id)}" ${String(defaultSection) === String(section.id) ? 'selected' : ''}>${escapeGroupHtml(section.name)}</option>`).join('');
  document.getElementById('folderParent').innerHTML = folderOptionsHtml(edit ? edit.id : null, edit ? edit.parentId : parentId, false, defaultSection);
  document.getElementById('folderSection').onchange = () => {
    document.getElementById('folderParent').innerHTML = folderOptionsHtml(edit ? edit.id : null, null, false, document.getElementById('folderSection').value);
  };
  document.getElementById('folderNameErr').style.display = 'none';
  document.getElementById('folderModal').style.display = 'flex';
  setTimeout(() => document.getElementById('folderName').focus(), 50);
}

function closeFolderModal(){ document.getElementById('folderModal').style.display = 'none'; }

async function saveFolder(){
  const id = document.getElementById('folderEditId').value;
  const name = document.getElementById('folderName').value.trim();
  const sectionId = document.getElementById('folderSection').value || null;
  const parentId = document.getElementById('folderParent').value || null;
  const error = document.getElementById('folderNameErr');
  if (!name || !sectionId) {
    error.textContent = 'Folder name and section are required';
    error.style.display = 'block';
    return;
  }
  try {
    const response = await fetch(id ? '/group-folders/update' : '/group-folders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: id || undefined, name, sectionId, parentId })
    });
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.error || `Folder save failed (${response.status})`);
    if (!id && Array.isArray(result.folders)) {
      const created = result.folders.find(folder => String(folder.name).trim() === name && folderKey(folder.parentId) === folderKey(parentId) && folderKey(folder.sectionId) === folderKey(sectionId));
      if (created) selectedFolderId = String(created.id);
    }
    closeFolderModal();
    await loadGroupsPage();
  } catch (saveError) {
    error.textContent = saveError.message || 'Unable to save folder';
    error.style.display = 'block';
  }
}

async function deleteFolder(folderId){
  const folder = folderCache.find(item => String(item.id) === String(folderId));
  if (!folder) return;
  const children = folderChildren(folderId).length;
  const message = children ? `Delete “${folder.name}”? Its subfolders will move to the parent folder.` : `Delete “${folder.name}”? Groups inside it will become unfiled.`;
  if (!window.confirm(message)) return;
  const response = await fetch('/group-folders/delete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: folderId }) });
  const result = await response.json();
  if (!response.ok || !result.success) return alert(result.error || 'Unable to delete folder');
  await loadGroupsPage();
}

function openGroupFolderModal(groupId){
  const group = grpCache.find(item => String(item.id) === String(groupId));
  if (!group) return;
  document.getElementById('groupFolderGroupId').value = group.id;
  document.getElementById('groupFolderGroupName').textContent = group.name || 'Untitled group';
  const groupSection = folderKey(group.sectionId) || (sectionCache[0] ? sectionCache[0].id : '__unassigned__');
  document.getElementById('groupSectionSelect').innerHTML = `<option value="">Unassigned</option>` + sectionCache.map(section => `<option value="${escapeGroupHtml(section.id)}" ${String(groupSection) === String(section.id) ? 'selected' : ''}>${escapeGroupHtml(section.name)}</option>`).join('');
  document.getElementById('groupFolderSelect').innerHTML = folderOptionsHtml(null, group.folderId, true, groupSection);
  document.getElementById('groupSectionSelect').onchange = () => {
    const nextSection = document.getElementById('groupSectionSelect').value || '__unassigned__';
    document.getElementById('groupFolderSelect').innerHTML = folderOptionsHtml(null, null, true, nextSection);
  };
  document.getElementById('groupFolderErr').style.display = 'none';
  document.getElementById('groupFolderModal').style.display = 'flex';
}

function closeGroupFolderModal(){ document.getElementById('groupFolderModal').style.display = 'none'; }

async function saveGroupFolder(groupId = null, folderId = undefined){
  const id = groupId || document.getElementById('groupFolderGroupId').value;
  const selectedFolderId = folderId === undefined ? (document.getElementById('groupFolderSelect').value || null) : folderId;
  const selectedSectionId = document.getElementById('groupSectionSelect')?.value || null;
  try {
    const response = await fetch('/groups/move', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, sectionId: selectedSectionId, folderId: selectedFolderId })
    });
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.error || `Folder assignment failed (${response.status})`);
    closeGroupFolderModal();
    await loadGroupsPage();
  } catch (saveError) {
    const error = document.getElementById('groupFolderErr');
    if (error) { error.textContent = saveError.message || 'Unable to assign folder'; error.style.display = 'block'; }
    else alert(saveError.message || 'Unable to assign folder');
  }
}

function openSectionManager(){
  updateSectionManagerStatus('');
  renderSectionManager();
  document.getElementById('sectionManagerModal').style.display = 'flex';
  setTimeout(() => document.querySelector('#sectionManagerList input')?.focus(), 50);
}
function closeSectionManager(){ document.getElementById('sectionManagerModal').style.display = 'none'; }
function updateSectionManagerStatus(text){
  const status = document.getElementById('sectionManagerStatus');
  if (status) status.textContent = text || '';
}
function renderSectionManager(){
  const el = document.getElementById('sectionManagerList');
  if (!el) return;
  const rows = sectionCache.length ? sectionCache.map((section, index) => `
    <div class="section-manager-row" data-section-manager-row="${escapeGroupHtml(section.id)}">
      <div class="section-manager-order" aria-label="Reorder section">
        <button type="button" data-section-up="${escapeGroupHtml(section.id)}" ${index === 0 ? 'disabled' : ''} aria-label="Move section up">${icon('chevronUp', 14)}</button>
        <button type="button" data-section-down="${escapeGroupHtml(section.id)}" ${index === sectionCache.length - 1 ? 'disabled' : ''} aria-label="Move section down">${icon('chevronDown', 14)}</button>
      </div>
      <input type="text" value="${escapeGroupHtml(section.name || '')}" maxlength="80" data-section-name="${escapeGroupHtml(section.id)}" aria-label="Section name">
      <button type="button" class="section-manager-delete" data-section-delete="${escapeGroupHtml(section.id)}" aria-label="Delete section">${icon('trash', 14)}</button>
    </div>`).join('') : '<div class="groups-manager-empty">No sections yet.</div>';
  el.innerHTML = rows;
  el.querySelectorAll('[data-section-name]').forEach(input => input.addEventListener('change', () => saveSectionNameInline(input.dataset.sectionName, input.value)));
  el.querySelectorAll('[data-section-up]').forEach(button => button.addEventListener('click', () => reorderSectionInline(button.dataset.sectionUp, -1)));
  el.querySelectorAll('[data-section-down]').forEach(button => button.addEventListener('click', () => reorderSectionInline(button.dataset.sectionDown, 1)));
  el.querySelectorAll('[data-section-delete]').forEach(button => button.addEventListener('click', () => deleteSectionInline(button.dataset.sectionDelete)));
}

function openSectionAddModal(){
  const input = document.getElementById('sectionAddName');
  const status = document.getElementById('sectionAddStatus');
  if (input) input.value = '';
  if (status) status.textContent = '';
  document.getElementById('sectionAddModal').style.display = 'flex';
  setTimeout(() => input?.focus(), 50);
}
function closeSectionAddModal(){ document.getElementById('sectionAddModal').style.display = 'none'; }
function updateSectionAddStatus(text){
  const status = document.getElementById('sectionAddStatus');
  if (status) status.textContent = text || '';
}
async function saveNewSection(){
  const input = document.getElementById('sectionAddName');
  const name = input?.value.trim() || '';
  if (!name) return updateSectionAddStatus('Section name is required');
  updateSectionAddStatus('Adding section…');
  try {
    const response = await fetch('/group-sections', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) });
    const result = await readApiJson(response, 'Unable to add section');
    if (!response.ok || !result.success) throw new Error(result.error || 'Unable to add section');
    const created = Array.isArray(result.sections) ? result.sections.find(section => String(section.name).trim().toLowerCase() === name.toLowerCase()) : null;
    if (created) selectedSectionId = String(created.id);
    await loadGroupsPage();
    closeSectionAddModal();
  } catch (error) { updateSectionAddStatus(error.message || 'Unable to add section'); }
}
async function saveSectionNameInline(sectionId, value){
  const name = String(value || '').trim();
  if (!name) return updateSectionManagerStatus('Section name is required');
  updateSectionManagerStatus('Saving…');
  try {
    const response = await fetch('/group-sections/update', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: sectionId, name }) });
    const result = await readApiJson(response, 'Unable to rename section');
    if (!response.ok || !result.success) throw new Error(result.error || 'Unable to rename section');
    await loadGroupsPage();
    renderSectionManager();
    updateSectionManagerStatus('Saved');
  } catch (error) { updateSectionManagerStatus(error.message || 'Unable to rename section'); }
}
async function reorderSectionInline(sectionId, direction){
  const index = sectionCache.findIndex(section => String(section.id) === String(sectionId));
  const target = index + direction;
  if (index < 0 || target < 0 || target >= sectionCache.length) return;
  const ids = sectionCache.map(section => section.id);
  [ids[index], ids[target]] = [ids[target], ids[index]];
  updateSectionManagerStatus('Saving order…');
  try {
    const response = await fetch('/group-sections/reorder', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }) });
    const result = await readApiJson(response, 'Unable to reorder sections');
    if (!response.ok || !result.success) throw new Error(result.error || 'Unable to reorder sections');
    await loadGroupsPage();
    renderSectionManager();
    updateSectionManagerStatus('Saved');
  } catch (error) { updateSectionManagerStatus(error.message || 'Unable to reorder sections'); }
}
async function deleteSectionInline(sectionId){
  const section = sectionCache.find(item => String(item.id) === String(sectionId));
  if (!section || !window.confirm(`Delete “${section.name}” section? Groups will move to Unassigned and folders in this section will be removed.`)) return;
  updateSectionManagerStatus('Deleting…');
  try {
    const response = await fetch('/group-sections/delete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: sectionId }) });
    const result = await readApiJson(response, 'Unable to delete section');
    if (!response.ok || !result.success) throw new Error(result.error || 'Unable to delete section');
    if (String(selectedSectionId) === String(sectionId)) selectedSectionId = '__all__';
    await loadGroupsPage();
    renderSectionManager();
    updateSectionManagerStatus('Section deleted');
  } catch (error) { updateSectionManagerStatus(error.message || 'Unable to delete section'); }
}

function openBulkMoveModal(){
  if (!selectedGroupIds.size) return;
  const sectionSelect = document.getElementById('bulkGroupSection');
  const folderSelect = document.getElementById('bulkGroupFolder');
  if (!sectionSelect || !folderSelect) return;
  sectionSelect.innerHTML = '<option value="">Unassigned</option>' + sectionCache.map(section => `<option value="${escapeGroupHtml(section.id)}">${escapeGroupHtml(section.name)}</option>`).join('');
  sectionSelect.value = selectedSectionId !== '__all__' && selectedSectionId !== '__unassigned__'
    ? selectedSectionId
    : (sectionCache[0]?.id || '');
  folderSelect.innerHTML = folderOptionsHtml(null, null, true, sectionSelect.value || '__unassigned__');
  sectionSelect.onchange = () => { folderSelect.innerHTML = folderOptionsHtml(null, null, true, sectionSelect.value || '__unassigned__'); };
  document.getElementById('bulkMoveErr').style.display = 'none';
  document.getElementById('bulkMoveModal').style.display = 'flex';
}
function closeBulkMoveModal(){ document.getElementById('bulkMoveModal').style.display = 'none'; }
async function saveBulkMove(){
  const sectionId = document.getElementById('bulkGroupSection').value || null;
  const folderId = document.getElementById('bulkGroupFolder').value || null;
  const error = document.getElementById('bulkMoveErr');
  try {
    const response = await fetch('/groups/bulk-move', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: [...selectedGroupIds], sectionId, folderId }) });
    const result = await readApiJson(response, 'Unable to move groups');
    if (!response.ok || !result.success) throw new Error(result.error || 'Unable to move groups');
    closeBulkMoveModal();
    clearGroupSelection();
    await loadGroupsPage();
  } catch (e) { error.textContent = e.message || 'Unable to move groups'; error.style.display = 'block'; }
}

function copyDestinationSectionOptions(selectedId = ''){
  return '<option value="">Unassigned</option>' + sectionCache.map(section =>
    `<option value="${escapeGroupHtml(section.id)}" ${String(selectedId) === String(section.id) ? 'selected' : ''}>${escapeGroupHtml(section.name || 'Untitled section')}</option>`
  ).join('');
}

function updateCopyDestinationFolders(selectedId = null){
  const sectionId = document.getElementById('copyGroupSection')?.value || '__unassigned__';
  const folder = document.getElementById('copyGroupFolder');
  if (folder) folder.innerHTML = folderOptionsHtml(null, selectedId, true, sectionId);
}

function openGroupCopyModal(ids = []){
  const validIds = [...new Set(ids.map(String))].filter(id => grpCache.some(group => String(group.id) === id));
  if (!validIds.length) return;
  groupCopyIds = validIds;
  const firstGroup = grpCache.find(group => String(group.id) === validIds[0]);
  const defaultSection = firstGroup && folderKey(firstGroup.sectionId) && sectionCache.some(section => String(section.id) === String(firstGroup.sectionId))
    ? firstGroup.sectionId : (sectionCache[0]?.id || '');
  const summary = document.getElementById('groupCopySummary');
  const section = document.getElementById('copyGroupSection');
  if (!section) return;
  if (summary) summary.textContent = `${validIds.length} group${validIds.length === 1 ? '' : 's'} selected. Choose a different section or folder for the copied group${validIds.length === 1 ? '' : 's'}.`;
  section.innerHTML = copyDestinationSectionOptions(defaultSection);
  section.onchange = () => updateCopyDestinationFolders(null);
  updateCopyDestinationFolders(null);
  document.getElementById('groupCopyErr').style.display = 'none';
  document.getElementById('groupCopyModal').style.display = 'flex';
}

function openBulkCopyModal(){ openGroupCopyModal([...selectedGroupIds]); }
function closeGroupCopyModal(){ document.getElementById('groupCopyModal').style.display = 'none'; }

async function requestGroupCopy(ids, sectionId, folderId, resolutions = {}){
  const response = await fetch('/groups/copy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids, sectionId, folderId, resolutions })
  });
  const result = await readApiJson(response, 'Unable to copy groups');
  if (!response.ok || !result.success) throw new Error(result.error || 'Unable to copy groups');
  return result;
}

function copyResultMessage(result){
  const copied = Array.isArray(result.copied) ? result.copied.length : 0;
  const replaced = Array.isArray(result.replaced) ? result.replaced.length : 0;
  const skipped = Array.isArray(result.skipped) ? result.skipped.length : 0;
  const parts = [];
  if (copied) parts.push(`${copied} copied`);
  if (replaced) parts.push(`${replaced} replaced`);
  if (skipped) parts.push(`${skipped} skipped`);
  return parts.join(' · ') || 'No groups changed';
}

async function submitGroupCopy(){
  const error = document.getElementById('groupCopyErr');
  const sectionId = document.getElementById('copyGroupSection')?.value || null;
  const folderId = document.getElementById('copyGroupFolder')?.value || null;
  if (folderId && !sectionId) {
    error.textContent = 'Choose a section before choosing a folder.';
    error.style.display = 'block';
    return;
  }
  try {
    const result = await requestGroupCopy(groupCopyIds, sectionId, folderId);
    closeGroupCopyModal();
    if (Array.isArray(result.conflicts) && result.conflicts.length) {
      openGroupCopyConflictModal({ ids: result.conflicts.map(item => String(item.source.id)), sectionId, folderId, conflicts: result.conflicts });
      if (typeof showToast === 'function' && (result.copied?.length || result.replaced?.length)) showToast(`${copyResultMessage(result)}. Resolve the duplicates below.`, 'ok');
      return;
    }
    selectedGroupIds.clear();
    await loadGroupsPage();
    if (typeof showToast === 'function') showToast(copyResultMessage(result), 'ok');
  } catch (e) {
    error.textContent = e.message || 'Unable to copy groups';
    error.style.display = 'block';
  }
}

function openGroupCopyConflictModal(state){
  groupCopyConflictState = state;
  const list = document.getElementById('groupCopyConflictList');
  if (!list) return;
  list.innerHTML = state.conflicts.map((item, index) => {
    const sourceId = String(item.source.id);
    const radioName = `copy-conflict-${index}`;
    return `<div class="group-copy-conflict-row">
      <div class="group-copy-conflict-info">
        <strong>${escapeGroupHtml(item.source.name || 'Untitled group')}</strong>
        <small>Source · #${escapeGroupHtml(item.source.gid || '—')}</small>
        <small>${escapeGroupHtml(item.source.url || '')}</small>
      </div>
      <div class="group-copy-conflict-existing">
        <span>Already in destination</span>
        <strong>${escapeGroupHtml(item.existing.name || 'Untitled group')}</strong>
        <small>#${escapeGroupHtml(item.existing.gid || '—')}</small>
      </div>
      <div class="group-copy-conflict-choice" role="group" aria-label="Duplicate action for ${escapeGroupHtml(item.source.name || 'group')}">
        <label><input type="radio" name="${radioName}" value="replace"> Replace</label>
        <label><input type="radio" name="${radioName}" value="skip" checked> Skip</label>
      </div>
      <input type="hidden" data-copy-conflict-source="${escapeGroupHtml(sourceId)}">
    </div>`;
  }).join('');
  document.getElementById('groupCopyConflictErr').style.display = 'none';
  document.getElementById('groupCopyConflictModal').style.display = 'flex';
}

function closeGroupCopyConflictModal(){
  document.getElementById('groupCopyConflictModal').style.display = 'none';
  groupCopyConflictState = null;
}

function setCopyConflictResolution(value){
  document.querySelectorAll('#groupCopyConflictList input[type="radio"]').forEach(input => { input.checked = input.value === value; });
}

async function submitCopyConflictChoices(){
  const state = groupCopyConflictState;
  if (!state) return;
  const resolutions = {};
  state.conflicts.forEach((item, index) => {
    const choice = document.querySelector(`input[name="copy-conflict-${index}"]:checked`);
    resolutions[String(item.source.id)] = choice ? choice.value : 'skip';
  });
  const error = document.getElementById('groupCopyConflictErr');
  try {
    const result = await requestGroupCopy(state.ids, state.sectionId, state.folderId, resolutions);
    if (Array.isArray(result.conflicts) && result.conflicts.length) {
      openGroupCopyConflictModal({ ...state, conflicts: result.conflicts, ids: result.conflicts.map(item => String(item.source.id)) });
      return;
    }
    closeGroupCopyConflictModal();
    selectedGroupIds.clear();
    await loadGroupsPage();
    if (typeof showToast === 'function') showToast(copyResultMessage(result), 'ok');
  } catch (e) {
    error.textContent = e.message || 'Unable to continue copying groups';
    error.style.display = 'block';
  }
}

async function deleteSelectedGroups(){
  if (!selectedGroupIds.size || !window.confirm(`Delete ${selectedGroupIds.size} selected group(s)? Posting history is kept.`)) return;
  const response = await fetch('/groups/bulk-delete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: [...selectedGroupIds] }) });
  const result = await readApiJson(response, 'Unable to delete groups');
  if (!response.ok || !result.success) return alert(result.error || 'Unable to delete groups');
  clearGroupSelection();
  await loadGroupsPage();
}

function mountGroupsPage() {
  if (!document.getElementById('viewGroups') || groupsPageMounted) return;
  groupsPageMounted = true;
  const pt = document.getElementById('pageTitle'); if (pt) pt.innerHTML = icon('users', 18) + ' Groups';
  document.getElementById('navGroupsBtn')?.classList.add('active');
  loadGroupsPage();
  if (typeof subscribeAppState === 'function') {
    groupsPageStateUnsubscribe = subscribeAppState(event => {
      if (!event || event.type === 'groups') loadGroupsPage();
    });
  }
  let initialTab = 'groups';
  try { initialTab = localStorage.getItem('groups-active-tab') === 'links' ? 'links' : 'groups'; } catch (e) {}
  switchTab(initialTab);
  document.getElementById('groupsSelectAll')?.addEventListener('change', event => {
    const ids = visibleGroupIds();
    ids.forEach(id => event.target.checked ? selectedGroupIds.add(id) : selectedGroupIds.delete(id));
    renderGroupsPage();
  });
  document.getElementById('grpUrl')?.addEventListener('input', event => {
    const value = event.target.value.trim();
    const error = document.getElementById('grpUrlErr');
    if (!value || /^https?:\/\/(www\.)?facebook\.com\/groups\/.+/i.test(value)) {
      error.style.display = 'none';
    } else {
      error.textContent = 'Enter a valid Facebook Group URL';
      error.style.display = 'block';
    }
  });
}
function unmountGroupsPage(event) {
  const route = event?.detail?.route;
  if (route && route.file !== 'groups.html') return;
  if (!groupsPageMounted) return;
  groupsPageMounted = false;
  groupsPageStateUnsubscribe?.();
  groupsPageStateUnsubscribe = null;
}
document.addEventListener('publisher:route-unmount', unmountGroupsPage);
if (document.body.dataset.page === 'groups') mountGroupsPage();

/* ===== 🌟 Tab 切换 ===== */
let accCache2 = [];
async function switchTab(name){
  const tabName = name === 'links' ? 'links' : 'groups';
  const isGroups = tabName === 'groups';
  try { localStorage.setItem('groups-active-tab', tabName); } catch (e) {}
  document.getElementById('viewGroups').style.display = isGroups ? 'block' : 'none';
  document.getElementById('viewLinks').style.display = isGroups ? 'none' : 'block';
  document.getElementById('tabGroups').classList.toggle('is-active', isGroups);
  document.getElementById('tabLinks').classList.toggle('is-active', !isGroups);
  document.getElementById('tabGroups').setAttribute('aria-selected', String(isGroups));
  document.getElementById('tabLinks').setAttribute('aria-selected', String(!isGroups));
  if (!isGroups) await loadLinks();
}

async function loadLinks(){
  try {
    const [accs, groups, sections, folders] = await Promise.all([
      (await fetch('/accounts')).json(),
      (await fetch('/groups')).json(),
      (await fetch('/group-sections')).json(),
      (await fetch('/group-folders')).json(),
    ]);
    accCache2 = Array.isArray(accs) ? accs : [];
    grpCache = Array.isArray(groups) ? groups : [];
    sectionCache = Array.isArray(sections) ? sections.slice().sort((a, b) => Number(a.order || 0) - Number(b.order || 0)) : [];
    folderCache = Array.isArray(folders) ? folders : [];
    renderLinks();
  } catch (e) {}
}

// [RULE: groups.account-search]
function fitAccountLinkTagPreviews(){
  document.querySelectorAll('.groups-link-preview').forEach(preview => {
    const tags = [...preview.querySelectorAll('.groups-link-pill')];
    const overflow = preview.querySelector('.groups-link-overflow');
    if (!tags.length || !overflow) return;
    tags.forEach(tag => { tag.hidden = false; });
    overflow.hidden = true;
    preview.classList.remove('has-overflow');
    const maxHeight = Number.parseFloat(getComputedStyle(preview).maxHeight) || preview.clientHeight;
    const firstOverflowIndex = tags.findIndex(tag => tag.offsetTop + tag.offsetHeight > maxHeight + 1);
    if (firstOverflowIndex < 0) return;
    tags.slice(firstOverflowIndex).forEach(tag => { tag.hidden = true; });
    const hiddenCount = tags.length - firstOverflowIndex;
    overflow.textContent = `+${hiddenCount}`;
    overflow.setAttribute('aria-label', `Show all ${tags.length} linked groups`);
    overflow.hidden = false;
    preview.classList.add('has-overflow');
  });
}
function scheduleAccountLinkTagPreviewFit(){
  if (!window.__accountLinkPreviewResizeBound) {
    window.__accountLinkPreviewResizeBound = true;
    window.addEventListener('resize', () => window.requestAnimationFrame(fitAccountLinkTagPreviews));
  }
  window.requestAnimationFrame(fitAccountLinkTagPreviews);
}
function renderLinks(){
  const el = document.getElementById('linkList'); if (!el) return;
  const query = (document.getElementById('linkAccountSearch')?.value || '').trim().toLowerCase();
  const savedAccounts = accCache2.filter(isPublisherAccountSelectable);
  const accs = savedAccounts.filter(account => {
    if (!query) return true;
    return String(account.name || '').toLowerCase().includes(query) || String(account.fbName || '').toLowerCase().includes(query);
  });
  el.innerHTML = accs.length ? accs.map(a => {
    const linked = grpCache.filter(g => (g.accounts || []).map(String).includes(String(a.id)));
    const accountName = escapeGroupHtml(a.name || 'Unnamed account');
    const email = escapeGroupHtml(a.email || '');
    return `
    <div class="groups-link-row">
      <div class="groups-link-account"><strong title="${accountName}">${accountName}</strong><small>${email}</small></div>
      <div class="groups-link-pills">
        ${linked.length
          ? `<div class="groups-link-preview">
              ${linked.map(g => `<span class="groups-link-pill" title="${escapeGroupHtml(g.name)}">${icon('users', 13)} ${escapeGroupHtml(g.name)}</span>`).join('')}
              <button type="button" class="groups-link-overflow" onclick="openLinkModal(${Number(a.id)})" aria-label="Show all ${linked.length} linked groups" hidden></button>
            </div>`
          : '<span class="groups-link-none">No linked groups · This account cannot publish to a Group yet.</span>'}
        <small class="groups-link-total">${linked.length} ${linked.length === 1 ? 'group' : 'groups'} linked</small>
      </div>
      <div class="groups-link-action"><button class="groups-action-btn edit" data-icon="settings" onclick="openLinkModal(${Number(a.id)})">Manage</button></div>
    </div>`;
  }).join('') : `<div class="groups-empty"><strong>${savedAccounts.length ? 'No accounts match your search.' : 'No saved accounts'}</strong><span>${savedAccounts.length ? 'Try another account name.' : 'Add an account with a saved login before creating links.'}</span></div>`;
  scheduleAccountLinkTagPreviewFit();
}

/* ===== 🔗 连接弹窗 ===== */
let linkAccountId = null;
let linkAddSelection = new Set();
let linkLeaveSelection = new Set();
function openLinkModal(accountId){
  if (groupLinkState && String(groupLinkState.accountId) === String(accountId) && (!groupLinkState.finished || groupLinkState.result?.pendingApproval?.length)) {
    showGroupLinkProgress();
    pollGroupLinkTask();
    return;
  }
  linkAccountId = accountId;
  linkSearchQuery = '';
  linkAddSelection = new Set();
  linkLeaveSelection = new Set();
  const acc = accCache2.find(a => String(a.id) === String(accountId));
  document.getElementById('linkModalTitle').innerHTML = icon('settings', 18) + ' Manage Groups <small class="link-account-context">Account: ' + escapeGroupHtml(acc ? acc.name : '') + '</small>';
  document.getElementById('linkGroupSearch').value = '';
  renderLinkModalTree(false);
  document.getElementById('linkGroupSearch').oninput = event => { linkSearchQuery = event.target.value.trim().toLowerCase(); renderLinkModalTree(); };
  document.getElementById('linkModal').style.display = 'flex';
  setTimeout(() => document.getElementById('linkGroupSearch').focus(), 50);
}
function captureLinkTreeExpansion(){
  return new Set([...document.querySelectorAll('#linkGroupList .groups-link-tree-body')]
    .filter(body => !body.hidden)
    .map(body => body.id));
}
function restoreLinkTreeExpansion(expandedIds){
  expandedIds.forEach(id => {
    const body = document.getElementById(id);
    if (!body) return;
    body.hidden = false;
    const button = document.querySelector(`[data-link-section-toggle="${CSS.escape(id)}"], [data-link-folder-toggle="${CSS.escape(id)}"]`);
    if (button) {
      button.setAttribute('aria-expanded', 'true');
      const chevron = button.querySelector('.ic');
      if (chevron) chevron.outerHTML = icon('chevronDown', 14);
    }
  });
}
function renderLinkModalTree(preserveExpansion = true){
  const expandedIds = preserveExpansion ? captureLinkTreeExpansion() : new Set();
  document.getElementById('linkGroupList').innerHTML = renderLinkGroupTree(linkAccountId, linkSearchQuery);
  document.querySelectorAll('#linkGroupList [data-link-section-toggle], #linkGroupList [data-link-folder-toggle]').forEach(button => button.addEventListener('click', () => {
    const targetId = button.dataset.linkSectionToggle || button.dataset.linkFolderToggle;
    const body = document.getElementById(targetId);
    if (!body) return;
    body.hidden = !body.hidden;
    button.setAttribute('aria-expanded', String(!body.hidden));
    const chevron = button.querySelector('.ic');
    if (chevron) chevron.outerHTML = icon(body.hidden ? 'chevronRight' : 'chevronDown', 14);
  }));
  document.querySelectorAll('#linkGroupList .linkchk').forEach(input => input.addEventListener('change', () => handleLinkCheckboxChange(input)));
  restoreLinkTreeExpansion(expandedIds);
  renderQuickGroupSelection();
  updateLinkSelectionSummary();
}
function handleLinkCheckboxChange(input){
  const groupId = String(input.value);
  const selection = input.dataset.linked === 'true' ? linkLeaveSelection : linkAddSelection;
  if (input.checked) selection.add(groupId);
  else selection.delete(groupId);
  renderLinkModalTree();
}
function renderQuickGroupSelection(){
  const el = document.getElementById('linkQuickSelectionList');
  if (!el) return;
  const linked = grpCache.filter(group => (group.accounts || []).map(String).includes(String(linkAccountId)));
  const selectedToAdd = grpCache.filter(group => linkAddSelection.has(String(group.id)));
  const quickGroups = [...new Map([...linked, ...selectedToAdd].map(group => [String(group.id), group])).values()];
  if (!quickGroups.length) {
    el.innerHTML = '<span class="link-quick-selection-empty">No linked or selected groups yet.</span>';
    return;
  }
  el.innerHTML = quickGroups.map(group => {
    const id = String(group.id);
    const isLinked = linked.some(item => String(item.id) === id);
    const willLeave = linkLeaveSelection.has(id);
    const willAdd = linkAddSelection.has(id);
    const state = willLeave ? 'leave' : (willAdd ? 'add' : 'linked');
    const marker = willLeave ? '−' : '✓';
    const label = willLeave ? 'Will leave' : (willAdd ? 'Will add' : 'Linked');
    return `<button type="button" class="link-quick-selection-item is-${state}" onclick="toggleQuickGroup('${escapeGroupHtml(id)}')"><span class="link-quick-selection-marker" aria-hidden="true">${marker}</span><span class="link-quick-selection-name"><strong>${escapeGroupHtml(group.name || 'Untitled group')}</strong><small>${label} · #${escapeGroupHtml(group.gid || '')}</small></span></button>`;
  }).join('');
}
function toggleQuickGroup(groupId){
  const group = grpCache.find(item => String(item.id) === String(groupId));
  if (!group) return;
  const isLinked = (group.accounts || []).map(String).includes(String(linkAccountId));
  const selection = isLinked ? linkLeaveSelection : linkAddSelection;
  if (selection.has(String(groupId))) selection.delete(String(groupId));
  else selection.add(String(groupId));
  renderLinkModalTree();
}
function linkFolderGroups(folderId){
  return grpCache.filter(group => folderKey(group.folderId) === String(folderId));
}
function linkGroupMatchesSearch(group){
  if (!linkSearchQuery) return true;
  const query = String(linkSearchQuery).toLowerCase();
  return (group.name || '').toLowerCase().includes(query) || String(group.gid || '').toLowerCase().includes(query);
}
function linkUnfiledGroups(sectionId){
  const sectionGroups = String(sectionId) === '__unassigned__'
    ? grpCache.filter(group => !folderKey(group.sectionId))
    : grpCache.filter(group => String(group.sectionId) === String(sectionId));
  const sectionFolders = folderCache.filter(folder => String(sectionId) !== '__unassigned__' && String(folder.sectionId) === String(sectionId));
  const folderIds = new Set(sectionFolders.map(folder => String(folder.id)));
  return sectionGroups.filter(group => !folderKey(group.folderId) || !folderIds.has(String(group.folderId)));
}
function linkGroupIsSelected(group){
  const groupId = String(group.id);
  const linked = (group.accounts || []).map(String).includes(String(linkAccountId));
  return (linked ? linkLeaveSelection : linkAddSelection).has(groupId);
}
function toggleLinkFolderSelection(folderId){
  const groups = linkFolderGroups(folderId).filter(linkGroupMatchesSearch);
  if (!groups.length) return;
  const shouldSelect = groups.some(group => !linkGroupIsSelected(group));
  groups.forEach(group => {
    const groupId = String(group.id);
    const linked = (group.accounts || []).map(String).includes(String(linkAccountId));
    const selection = linked ? linkLeaveSelection : linkAddSelection;
    if (shouldSelect) selection.add(groupId);
    else selection.delete(groupId);
  });
  renderLinkModalTree();
}
function toggleLinkUnfiledSelection(sectionId){
  const groups = linkUnfiledGroups(sectionId).filter(linkGroupMatchesSearch);
  if (!groups.length) return;
  const shouldSelect = groups.some(group => !linkGroupIsSelected(group));
  groups.forEach(group => {
    const groupId = String(group.id);
    const linked = (group.accounts || []).map(String).includes(String(linkAccountId));
    const selection = linked ? linkLeaveSelection : linkAddSelection;
    if (shouldSelect) selection.add(groupId);
    else selection.delete(groupId);
  });
  renderLinkModalTree();
}
function updateLinkSelectionSummary(){
  const addSelected = linkAddSelection.size;
  const leaveSelected = linkLeaveSelection.size;
  const count = document.getElementById('linkSelectedCount');
  const text = document.getElementById('linkSelectionText');
  if (count) count.textContent = `${addSelected + leaveSelected} selected`;
  if (text) text.textContent = addSelected || leaveSelected
    ? `${addSelected} to add · ${leaveSelected} to leave`
    : 'Select unlinked groups to add, or linked groups to leave.';
  const addButton = document.getElementById('linkAddButton');
  const leaveButton = document.getElementById('linkLeaveButton');
  if (addButton) addButton.disabled = addSelected === 0;
  if (leaveButton) leaveButton.disabled = leaveSelected === 0;
}
function setLinkTreeExpanded(expanded){
  document.querySelectorAll('#linkGroupList .groups-link-tree-body').forEach(body => {
    body.hidden = !expanded;
    const button = document.querySelector(`[data-link-section-toggle="${CSS.escape(body.id)}"], [data-link-folder-toggle="${CSS.escape(body.id)}"]`);
    if (button) {
      button.setAttribute('aria-expanded', String(expanded));
      const chevron = button.querySelector('.ic');
      if (chevron) chevron.outerHTML = icon(expanded ? 'chevronDown' : 'chevronRight', 14);
    }
  });
}
function renderLinkGroupTree(accountId){
  if (!grpCache.length) return '<small class="groups-link-tree-empty">No groups yet.</small>';
  const sections = sectionCache.map(section => ({ id: String(section.id), name: section.name || 'Untitled section' }));
  sections.push({ id: '__unassigned__', name: 'Unassigned' });
  function groupCheckbox(group){
    if (!linkGroupMatchesSearch(group)) return '';
    const groupId = String(group.id);
    const linked = (group.accounts || []).map(String).includes(String(accountId));
    const selected = linked ? linkLeaveSelection.has(groupId) : linkAddSelection.has(groupId);
    const stateClass = linked && selected ? 'is-to-leave' : (!linked && selected ? 'is-to-add' : '');
    const marker = linked && selected ? '−' : (linked || selected ? '✓' : '□');
    const status = linked && selected ? ' · Will leave' : (linked ? ' · Already linked' : (selected ? ' · Will add' : ''));
    return `<label class="groups-link-group ${linked ? 'is-linked' : ''} ${stateClass}"><input type="checkbox" class="linkchk" data-linked="${linked ? 'true' : 'false'}" value="${escapeGroupHtml(group.id)}" ${selected ? 'checked' : ''}><span class="groups-link-state" aria-hidden="true">${marker}</span><span><strong>${escapeGroupHtml(group.name || 'Untitled group')}</strong><small>#${escapeGroupHtml(group.gid || '')}${status}</small></span></label>`;
  }
  function folderBlock(folder, sectionGroups, depth){
    const childFolders = folderChildren(folder.id, folderCache.filter(item => String(item.sectionId) === String(folder.sectionId)));
    const directGroups = sectionGroups.filter(group => folderKey(group.folderId) === folderKey(folder.id));
    const visibleGroups = directGroups.filter(linkGroupMatchesSearch);
    const bodyId = `link-folder-body-${escapeGroupHtml(folder.id)}`;
    const renderedGroups = visibleGroups.map(groupCheckbox).join('');
    const renderedChildren = childFolders.map(child => folderBlock(child, sectionGroups, depth + 1)).join('');
    if (!renderedGroups && !renderedChildren) return '';
    const folderGroupsSelected = visibleGroups.length && visibleGroups.every(linkGroupIsSelected);
    return `<div class="groups-link-folder" style="--link-depth:${depth}">
      <div class="groups-link-folder-heading"><button type="button" class="groups-link-tree-toggle groups-link-folder-toggle" data-link-folder-toggle="${bodyId}" aria-expanded="false">${icon('chevronRight', 14)}<span class="groups-link-tree-folder-icon">${icon('folder', 16)}</span><strong>${escapeGroupHtml(folder.name || 'Untitled folder')}</strong><small>${visibleGroups.length} groups</small></button>${visibleGroups.length ? `<button type="button" class="groups-link-scope-select ${folderGroupsSelected ? 'is-selected' : ''}" onclick="event.stopPropagation(); toggleLinkFolderSelection('${escapeGroupHtml(folder.id)}')">${folderGroupsSelected ? 'Clear all' : 'Select all'}</button>` : ''}</div>
      <div id="${bodyId}" class="groups-link-tree-body" hidden>${renderedGroups}${renderedChildren}</div>
    </div>`;
  }
  return `<div class="groups-link-tree">${sections.map(section => {
    const sectionGroups = section.id === '__unassigned__' ? grpCache.filter(group => !folderKey(group.sectionId)) : grpCache.filter(group => String(group.sectionId) === section.id);
    const visibleSectionGroups = sectionGroups.filter(linkGroupMatchesSearch);
    const sectionFolders = folderCache.filter(folder => section.id !== '__unassigned__' && String(folder.sectionId) === section.id);
    const rootFolders = folderChildren(null, sectionFolders);
    const folderGroups = new Set(sectionFolders.map(folder => String(folder.id)));
    const unfiledGroups = sectionGroups.filter(group => !folderKey(group.folderId) || !folderGroups.has(String(group.folderId)));
    const visibleUnfiledGroups = unfiledGroups.filter(linkGroupMatchesSearch);
    const renderedUnfiled = visibleUnfiledGroups.map(groupCheckbox).join('');
    const renderedFolders = rootFolders.map(folder => folderBlock(folder, sectionGroups, 0)).join('');
    if (linkSearchQuery && !renderedUnfiled && !renderedFolders) return '';
    const bodyId = `link-section-body-${escapeGroupHtml(section.id)}`;
    const unfiledGroupsSelected = visibleUnfiledGroups.length && visibleUnfiledGroups.every(linkGroupIsSelected);
    return `<div class="groups-link-section">
      <button type="button" class="groups-link-tree-toggle groups-link-section-toggle" data-link-section-toggle="${bodyId}" aria-expanded="false">${icon('chevronRight', 15)}<span class="groups-link-tree-folder-icon">${icon('board', 17)}</span><strong>${escapeGroupHtml(section.name)}</strong><small>${visibleSectionGroups.length} groups</small></button>
      <div id="${bodyId}" class="groups-link-tree-body" hidden>
        <div class="groups-link-folder groups-link-unfiled-folder">
          <div class="groups-link-folder-heading"><button type="button" class="groups-link-tree-toggle groups-link-folder-toggle" data-link-folder-toggle="${bodyId}-unfiled" aria-expanded="false">${icon('chevronRight', 14)}<span class="groups-link-tree-folder-icon">${icon('folder', 16)}</span><strong>Unfiled groups</strong><small>${visibleUnfiledGroups.length} groups</small></button>${visibleUnfiledGroups.length ? `<button type="button" class="groups-link-scope-select ${unfiledGroupsSelected ? 'is-selected' : ''}" onclick="event.stopPropagation(); toggleLinkUnfiledSelection('${escapeGroupHtml(section.id)}')">${unfiledGroupsSelected ? 'Clear all' : 'Select all'}</button>` : ''}</div>
          <div id="${bodyId}-unfiled" class="groups-link-tree-body" hidden>${renderedUnfiled || '<small class="groups-link-tree-empty">No unfiled groups</small>'}</div>
        </div>
        ${renderedFolders}
      </div>
    </div>`;
  }).join('')}</div>`;
}
function closeLinkModal(){ document.getElementById('linkModal').style.display = 'none'; linkAccountId = null; linkSearchQuery = ''; linkAddSelection = new Set(); linkLeaveSelection = new Set(); }

let groupLinkState = null;
let groupLinkKeyHandler = null;
let groupLinkProgressFrame = 0;
let groupLinkProgressDisplayed = 0;
let groupLinkProgressTarget = 0;
function groupLinkElement(id){ return document.getElementById(id); }
function groupLinkTerminal(status){ return ['completed', 'failed', 'cancelled'].includes(status); }
function resetGroupLinkProgressAnimation(){
  if (groupLinkProgressFrame) cancelAnimationFrame(groupLinkProgressFrame);
  groupLinkProgressFrame = 0;
  groupLinkProgressDisplayed = 0;
  groupLinkProgressTarget = 0;
}
function paintGroupLinkProgress(progress){
  const bar = groupLinkElement('groupLinkProgressBar');
  if (bar) bar.style.width = progress + '%';
  const percent = groupLinkElement('groupLinkProgressPercent');
  if (percent) percent.textContent = Math.round(progress) + '%';
}
function animateGroupLinkProgress(){
  if (groupLinkProgressFrame) return;
  const tick = () => {
    const distance = groupLinkProgressTarget - groupLinkProgressDisplayed;
    if (Math.abs(distance) <= 0.08 || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
      groupLinkProgressDisplayed = groupLinkProgressTarget;
      groupLinkProgressFrame = 0;
      paintGroupLinkProgress(groupLinkProgressDisplayed);
      return;
    }
    groupLinkProgressDisplayed += Math.max(0.08, Math.min(1.2, distance * 0.09));
    paintGroupLinkProgress(groupLinkProgressDisplayed);
    groupLinkProgressFrame = requestAnimationFrame(tick);
  };
  groupLinkProgressFrame = requestAnimationFrame(tick);
}
function renderGroupLinkDetails(details){
  const el = groupLinkElement('groupLinkProgressDetails');
  if (!el) return;
  el.innerHTML = (Array.isArray(details) ? details : []).slice(-80).map(item => `<div class="group-link-detail ${escapeGroupHtml(item.type || '')}"><span>${escapeGroupHtml(item.message || '')}</span></div>`).join('');
  el.scrollTop = el.scrollHeight;
}
function setGroupLinkProgress(snapshot){
  const progress = Math.max(0, Math.min(100, Number(snapshot?.progress) || 0));
  groupLinkProgressTarget = Math.max(groupLinkProgressTarget, progress);
  const bar = groupLinkElement('groupLinkProgressBar');
  if (bar) { bar.classList.toggle('is-active', !groupLinkTerminal(snapshot?.status) && progress < 100); bar.classList.toggle('is-complete', snapshot?.status === 'completed' || progress >= 100); }
  animateGroupLinkProgress();
  const text = groupLinkElement('groupLinkProgressText'); if (text) text.textContent = snapshot?.message || 'Working...';
  const current = groupLinkElement('groupLinkProgressCurrent'); if (current) current.textContent = snapshot?.message || 'Working...';
  renderGroupLinkDetails(snapshot?.details || []);
}
function groupLinkItemHtml(item, className){
  return `<div class="group-link-result-item ${className || ''}"><strong>${escapeGroupHtml(item.name || item.gid || item.url || 'Unnamed group')}</strong><small>${escapeGroupHtml(item.message || item.reason || '')}</small></div>`;
}
function renderGroupLinkResult(result){
  const isLeaving = groupLinkState?.action === 'leave';
  const pending = Array.isArray(result?.pendingApproval) ? result.pendingApproval : [];
  const section = groupLinkElement('groupLinkPendingSection');
  const list = groupLinkElement('groupLinkPendingList');
  if (section) section.hidden = isLeaving || !pending.length;
  if (list) list.innerHTML = pending.map(item => `<label class="group-link-pending-item"><input type="checkbox" class="group-link-pending-check" value="${escapeGroupHtml(item.id)}" checked><span><strong>${escapeGroupHtml(item.name || item.gid || 'Unnamed group')}</strong><small>${escapeGroupHtml(item.message || 'Facebook approval is required')}</small></span></label>`).join('');
  const detailItems = isLeaving ? [
    ...(result?.left || []).map(item => groupLinkItemHtml(item, 'is-success')),
    ...(result?.notMember || []).map(item => groupLinkItemHtml(item, 'is-success')),
    ...(result?.requestPending || []).map(item => groupLinkItemHtml(item, 'is-pending')),
    ...(result?.notFound || []).map(item => groupLinkItemHtml(item, 'is-error')),
    ...(result?.failed || []).map(item => groupLinkItemHtml(item, 'is-error'))
  ] : [
    ...(result?.successful || []).map(item => groupLinkItemHtml(item, 'is-success')),
    ...(result?.approvalSubmitted || []).map(item => groupLinkItemHtml(item, 'is-pending')),
    ...(result?.notFound || []).map(item => groupLinkItemHtml(item, 'is-error')),
    ...(result?.failed || []).map(item => groupLinkItemHtml(item, 'is-error'))
  ];
  const details = groupLinkElement('groupLinkProgressDetails');
  if (details && detailItems.length) { details.innerHTML = detailItems.join(''); details.scrollTop = details.scrollHeight; }
  const approve = groupLinkElement('groupLinkApprove');
  if (approve) approve.hidden = isLeaving || !pending.length || Boolean(groupLinkState?.approvalTaskId);
}
function showGroupLinkProgress(account){
  const modal = groupLinkElement('groupLinkProgressModal');
  if (!modal) return;
  const accountRecord = account || accCache2.find(item => String(item.id) === String(groupLinkState?.accountId));
  const title = groupLinkElement('groupLinkProgressTitle');
  if (title) title.textContent = groupLinkState?.action === 'leave' ? 'Leaving selected groups' : 'Adding account links';
  const label = groupLinkElement('groupLinkProgressAccount');
  if (label && accountRecord) label.textContent = 'Account: ' + (accountRecord.name || accountRecord.email || accountRecord.id);
  modal.style.display = 'flex';
  document.body.style.overflow = 'hidden';
  if (!groupLinkKeyHandler) {
    groupLinkKeyHandler = event => {
      if (!groupLinkState || event.key === 'Tab') return;
      event.preventDefault();
      event.stopPropagation();
    };
    document.addEventListener('keydown', groupLinkKeyHandler, true);
  }
  if (groupLinkState?.taskSnapshot) setGroupLinkProgress(groupLinkState.taskSnapshot);
  renderGroupLinkResult(groupLinkState?.result || {});
}
function exitGroupLinkProgress(){
  const modal = groupLinkElement('groupLinkProgressModal');
  if (modal) modal.style.display = 'none';
  if (groupLinkKeyHandler) { document.removeEventListener('keydown', groupLinkKeyHandler, true); groupLinkKeyHandler = null; }
  document.body.style.overflow = '';
  if (groupLinkState && !groupLinkState.finished && typeof showToast === 'function') showToast(groupLinkState.action === 'leave' ? 'Group leaving continues in the background' : 'Group linking continues in the background', 'ok');
}
function finishGroupLinkTask(snapshot){
  if (!groupLinkState) return;
  groupLinkState.finished = true;
  groupLinkState.status = snapshot?.status || 'failed';
  groupLinkState.taskSnapshot = snapshot;
  groupLinkState.result = snapshot?.result || groupLinkState.result || {};
  setGroupLinkProgress(snapshot);
  const error = groupLinkElement('groupLinkProgressError');
  const approve = groupLinkElement('groupLinkApprove');
  if (groupLinkState.status === 'completed' && snapshot?.result?.success !== false) {
    if (error) { error.hidden = true; error.textContent = ''; }
    renderGroupLinkResult(groupLinkState.result);
    if (approve) approve.hidden = groupLinkState.action === 'leave' || !(groupLinkState.result?.pendingApproval?.length) || Boolean(groupLinkState.approvalTaskId);
    loadLinks();
    renderGroupsPage();
  } else {
    if (error) { error.hidden = false; error.textContent = snapshot?.error || snapshot?.result?.error || 'Group linking failed'; }
    if (approve) approve.hidden = true;
  }
}
async function pollGroupLinkTask(){
  if (!groupLinkState?.taskId) return;
  try {
    const response = await fetch('/tasks/' + encodeURIComponent(groupLinkState.approvalTaskId || groupLinkState.taskId), { cache: 'no-store' });
    if (!response.ok) throw new Error('Unable to read group linking progress');
    const snapshot = await response.json();
    groupLinkState.taskSnapshot = snapshot;
    groupLinkState.status = snapshot.status;
    setGroupLinkProgress(snapshot);
    if (groupLinkTerminal(snapshot.status)) {
      if (groupLinkState.approvalTaskId) {
        const approvalResult = snapshot.result || {};
        const approvedIds = new Set([...(approvalResult.successful || []), ...(approvalResult.requested || [])].map(item => String(item.id)));
        const current = groupLinkState.result || {};
        current.successful = [...(current.successful || []), ...(approvalResult.successful || [])];
        current.approvalSubmitted = [...(current.approvalSubmitted || []), ...(approvalResult.requested || [])];
        current.pendingApproval = (current.pendingApproval || []).filter(item => !approvedIds.has(String(item.id)));
        current.failed = [...(current.failed || []), ...(approvalResult.failed || [])];
        groupLinkState.result = current;
        groupLinkState.approvalTaskId = null;
        groupLinkState.finished = true;
        finishGroupLinkTask({ ...snapshot, status: 'completed', progress: 100, message: 'Approved group actions finished', result: current });
      } else finishGroupLinkTask(snapshot);
      return;
    }
    groupLinkState.finished = false;
    setTimeout(pollGroupLinkTask, 650);
  } catch (error) {
    finishGroupLinkTask({ status: 'failed', progress: 100, message: 'Unable to read group linking progress', error: error.message, result: { success: false, error: error.message }, details: [] });
  }
}
async function startAccountGroupLinking(){
  const ids = [...document.querySelectorAll('#linkGroupList .linkchk:checked:not([data-linked="true"])')].map(input => input.value);
  if (!ids.length) { if (typeof showToast === 'function') showToast('Select at least one new group', 'err'); return; }
  const account = accCache2.find(item => String(item.id) === String(linkAccountId));
  if (!account) { if (typeof showToast === 'function') showToast('Account not found', 'err'); return; }
  resetGroupLinkProgressAnimation();
  groupLinkState = { action: 'link', accountId: String(linkAccountId), taskId: null, approvalTaskId: null, finished: false, status: 'queued', result: null, taskSnapshot: null };
  closeLinkModal();
  showGroupLinkProgress(account);
  try {
    const response = await fetch('/groups/link-auto', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accountId: account.id, groupIds: ids }) });
    const accepted = await readApiJson(response, 'Unable to start group linking');
    if (!accepted.success || !accepted.taskId) throw new Error(accepted.error || 'Unable to start group linking');
    groupLinkState.taskId = accepted.taskId;
    groupLinkState.taskSnapshot = { status: accepted.status || 'queued', progress: 0, message: 'Group linking queued...', details: [] };
    setGroupLinkProgress(groupLinkState.taskSnapshot);
    pollGroupLinkTask();
  } catch (error) {
    finishGroupLinkTask({ status: 'failed', progress: 100, message: 'Unable to start group linking', error: error.message, result: { success: false, error: error.message }, details: [] });
  }
}
// [RULE: ui.consistency]
let groupLeaveConfirmation = null;
function openGroupLeaveConfirmation(account, ids){
  groupLeaveConfirmation = { account, ids: [...ids], previousOverflow: document.body.style.overflow };
  const message = document.getElementById('groupLeaveConfirmMessage');
  if (message) message.textContent = `Leave ${ids.length} selected Facebook group${ids.length === 1 ? '' : 's'} and remove the local account links after Facebook confirms?`;
  const modal = document.getElementById('groupLeaveConfirmModal');
  if (modal) modal.style.display = 'flex';
  document.body.style.overflow = 'hidden';
  setTimeout(() => document.getElementById('groupLeaveConfirmCancel')?.focus(), 0);
}
function cancelGroupLeaveConfirmation(){
  const modal = document.getElementById('groupLeaveConfirmModal');
  if (modal) modal.style.display = 'none';
  const previousOverflow = groupLeaveConfirmation?.previousOverflow || '';
  groupLeaveConfirmation = null;
  document.body.style.overflow = previousOverflow;
}
function confirmGroupLeave(){
  const request = groupLeaveConfirmation;
  cancelGroupLeaveConfirmation();
  if (request) runAccountGroupLeaving(request.account, request.ids);
}
function startAccountGroupLeaving(){
  const ids = [...document.querySelectorAll('#linkGroupList .linkchk:checked[data-linked="true"]')].map(input => input.value);
  if (!ids.length) return typeof showToast === 'function' ? showToast('Select at least one linked group to leave', 'err') : undefined;
  const account = accCache2.find(item => String(item.id) === String(linkAccountId));
  if (!account) return typeof showToast === 'function' ? showToast('Account not found', 'err') : undefined;
  openGroupLeaveConfirmation(account, ids);
}
async function runAccountGroupLeaving(account, ids){
  resetGroupLinkProgressAnimation();
  groupLinkState = { action: 'leave', accountId: String(account.id), taskId: null, approvalTaskId: null, finished: false, status: 'queued', result: null, taskSnapshot: null };
  closeLinkModal();
  showGroupLinkProgress(account);
  try {
    const response = await fetch('/groups/leave-auto', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accountId: account.id, groupIds: ids }) });
    const accepted = await readApiJson(response, 'Unable to start group leaving');
    if (!accepted.success || !accepted.taskId) throw new Error(accepted.error || 'Unable to start group leaving');
    groupLinkState.taskId = accepted.taskId;
    groupLinkState.taskSnapshot = { status: accepted.status || 'queued', progress: 0, message: 'Group leaving queued...', details: [] };
    setGroupLinkProgress(groupLinkState.taskSnapshot);
    pollGroupLinkTask();
  } catch (error) {
    finishGroupLinkTask({ status: 'failed', progress: 100, message: 'Unable to start group leaving', error: error.message, result: { success: false, error: error.message }, details: [] });
  }
}
async function approvePendingGroupLinks(){
  if (!groupLinkState?.taskId || groupLinkState.approvalTaskId) return;
  const ids = [...document.querySelectorAll('#groupLinkPendingList .group-link-pending-check:checked')].map(input => input.value);
  if (!ids.length) return typeof showToast === 'function' ? showToast('Select at least one group requiring approval', 'err') : undefined;
  const button = groupLinkElement('groupLinkApprove');
  if (button) { button.disabled = true; button.hidden = true; }
  resetGroupLinkProgressAnimation();
  try {
    const response = await fetch('/tasks/' + encodeURIComponent(groupLinkState.taskId) + '/join-pending', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ groupIds: ids }) });
    const accepted = await readApiJson(response, 'Unable to start approved group join');
    if (!accepted.success || !accepted.taskId) throw new Error(accepted.error || 'Unable to start approved group join');
    groupLinkState.approvalTaskId = accepted.taskId;
    groupLinkState.finished = false;
    groupLinkState.taskSnapshot = { status: accepted.status || 'queued', progress: 0, message: 'Approved group join queued...', details: [] };
    setGroupLinkProgress(groupLinkState.taskSnapshot);
    pollGroupLinkTask();
  } catch (error) {
    if (button) { button.disabled = false; button.hidden = false; }
    const box = groupLinkElement('groupLinkProgressError');
    if (box) { box.hidden = false; box.textContent = error.message; }
  }
}

// [RULE: groups.drag-drop]
/* ===== 🎛 Group drag-and-drop: click and drag are distinguished by the pointer threshold ===== */
let groupDragState = null;
let groupSectionOpenTimer = null;
let groupSectionOpenId = null;
let groupFolderOpenTimer = null;
let groupFolderOpenId = null;

function grpRows(){ return [...document.querySelectorAll('#grpList .groups-table-row[data-id]')]; }

function applyGroupDragMode(){
  grpRows().forEach(row => {
    row.draggable = false;
    row.setAttribute('aria-grabbed', 'false');
    row.style.cursor = 'grab';
    row.style.touchAction = 'pan-y';
  });
}

function clearGroupDropFeedback(){
  document.querySelectorAll('#grpList .is-group-drop-target, #grpList .is-group-folder-open-target, #grpList .is-group-drop-before, #grpList .is-group-drop-after, #sectionTabs .is-group-drop-target')
    .forEach(element => element.classList.remove('is-group-drop-target', 'is-group-folder-open-target', 'is-group-drop-before', 'is-group-drop-after'));
}

function clearGroupSectionOpenTimer(){
  if (groupSectionOpenTimer) window.clearTimeout(groupSectionOpenTimer);
  groupSectionOpenTimer = null;
  groupSectionOpenId = null;
}

function clearGroupFolderOpenTimer(){
  if (groupFolderOpenTimer) window.clearTimeout(groupFolderOpenTimer);
  groupFolderOpenTimer = null;
  groupFolderOpenId = null;
}

function groupDragId(event){
  const id = groupDragState?.id || event.dataTransfer?.getData('text/plain');
  return id && grpCache.some(group => String(group.id) === String(id)) ? String(id) : null;
}

function makeGroupDragImage(row){
  const preview = document.createElement('div');
  preview.className = 'groups-drag-preview';
  const name = row.querySelector('.groups-name-cell strong')?.textContent?.trim() || 'Untitled group';
  const placement = row.querySelector('.groups-placement')?.textContent?.trim() || '';
  preview.innerHTML = `<span class="groups-drag-preview-grip" aria-hidden="true">⋮⋮</span><span class="groups-drag-preview-body"><strong>${escapeGroupHtml(name)}</strong><small>${escapeGroupHtml(placement)}</small></span>`;
  preview.style.position = 'fixed';
  preview.style.left = '-10000px';
  preview.style.top = '-10000px';
  preview.style.pointerEvents = 'none';
  document.body.appendChild(preview);
  return preview;
}

function markGroupDragTarget(target, className = 'is-group-drop-target'){
  clearGroupDropFeedback();
  target?.classList.add(className);
}

function scheduleGroupSectionOpen(sectionId){
  if (!groupDragState || String(sectionId) === String(selectedSectionId)) return;
  if (groupSectionOpenId === String(sectionId) && groupSectionOpenTimer) return;
  clearGroupSectionOpenTimer();
  groupSectionOpenId = String(sectionId);
  groupSectionOpenTimer = window.setTimeout(() => {
    groupSectionOpenTimer = null;
    if (!groupDragState || !groupSectionOpenId) return;
    selectedSectionId = groupSectionOpenId;
    selectedFolderId = null;
    renderSections();
    renderGroupsPage();
  }, 520);
}

function scheduleGroupFolderOpen(folderId){
  if (!groupDragState || String(folderId) === String(selectedFolderId)) return;
  if (groupFolderOpenId === String(folderId) && groupFolderOpenTimer) return;
  clearGroupFolderOpenTimer();
  groupFolderOpenId = String(folderId);
  groupFolderOpenTimer = window.setTimeout(() => {
    groupFolderOpenTimer = null;
    if (!groupDragState || !groupFolderOpenId) return;
    selectedFolderId = groupFolderOpenId;
    renderGroupsPage();
  }, 520);
}

function groupDropPlacement(folderId = selectedFolderId){
  const normalizedFolderId = folderId === '__unfiled__' ? null : folderId;
  if (normalizedFolderId) {
    const folder = folderCache.find(item => String(item.id) === String(normalizedFolderId));
    return { sectionId: folder?.sectionId || null, folderId: normalizedFolderId };
  }
  return {
    sectionId: selectedSectionId === '__all__' || selectedSectionId === '__unassigned__' ? null : selectedSectionId,
    folderId: null,
  };
}

async function persistDraggedGroupOrderForTarget(state, target){
  const group = grpCache.find(item => String(item.id) === String(state?.id));
  if (!group) return;
  const placement = groupDropPlacement();
  const placementChanged = folderKey(group.folderId) !== folderKey(placement.folderId) ||
    folderKey(group.sectionId) !== folderKey(placement.sectionId);
  if (placementChanged) {
    const moveResponse = await fetch('/groups/move', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: group.id, sectionId: placement.sectionId, folderId: placement.folderId })
    });
    const moveResult = await readApiJson(moveResponse, 'Unable to assign folder');
    if (!moveResponse.ok || !moveResult.success) throw new Error(moveResult.error || 'Unable to assign folder');
  }
  const visibleIds = grpRows().map(row => String(row.dataset.id));
  if (!visibleIds.length) return;
  const orderedVisibleIds = visibleIds.filter(id => id !== String(state.id));
  const targetIndex = target?.rowId ? orderedVisibleIds.indexOf(String(target.rowId)) : -1;
  const insertionIndex = targetIndex < 0
    ? orderedVisibleIds.length
    : target.before ? targetIndex : targetIndex + 1;
  orderedVisibleIds.splice(Math.max(0, Math.min(insertionIndex, orderedVisibleIds.length)), 0, String(state.id));
  const visibleSet = new Set(orderedVisibleIds);
  let visibleIndex = 0;
  const ids = grpCache.map(group => visibleSet.has(String(group.id)) ? orderedVisibleIds[visibleIndex++] : group.id);
  const response = await fetch('/groups/reorder', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids })
  });
  const result = await readApiJson(response, 'Unable to save order');
  if (!response.ok || !result.success) throw new Error(result.error || 'Unable to save order');
}

async function moveDraggedGroupTo(sectionId, folderId, id = groupDragState?.id){
  if (!id) return;
  try {
    const response = await fetch('/groups/move', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, sectionId, folderId })
    });
    const result = await readApiJson(response, 'Unable to assign folder');
    if (!response.ok || !result.success) throw new Error(result.error || 'Unable to assign folder');
    await loadGroupsPage();
    if (typeof showToast === 'function') showToast('Order saved', 'ok');
  } catch (error) {
    if (typeof showToast === 'function') showToast(error.message || 'Unable to assign folder', 'err');
    await loadGroupsPage();
  }
}

function bindGroupDragSources(){
  grpRows().forEach(row => {
    row.draggable = false;
    row.setAttribute('aria-grabbed', groupDragState?.id === String(row.dataset.id) ? 'true' : 'false');
  });
}

function groupPointerDown(event){
  if (event.button !== undefined && event.button !== 0) return;
  if (event.target.closest('button, input, a')) return;
  const row = event.target.closest('#grpList .groups-table-row[data-id]');
  if (!row || groupDragState) return;
  event.preventDefault();
  groupDragState = {
    id: String(row.dataset.id),
    row,
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    offsetX: event.clientX - row.getBoundingClientRect().left,
    offsetY: event.clientY - row.getBoundingClientRect().top,
    active: false,
    dropCommitted: false,
    target: null,
    dragImage: null,
  };
}

function groupPointerMove(event){
  const state = groupDragState;
  if (!state || state.pointerId !== event.pointerId) return;
  if (!state.active) {
    if (Math.hypot(event.clientX - state.startX, event.clientY - state.startY) < 6) return;
    state.active = true;
    window.getSelection?.()?.removeAllRanges();
    state.dragImage = makeGroupDragImage(state.row);
    state.row.classList.add('is-group-dragging');
    state.row.setAttribute('aria-grabbed', 'true');
    document.body.classList.add('is-group-dragging');
  }
  event.preventDefault();
  window.getSelection?.()?.removeAllRanges();
  const previewRect = state.dragImage.getBoundingClientRect();
  const left = Math.min(event.clientX + 16, Math.max(12, window.innerWidth - previewRect.width - 12));
  const top = Math.min(event.clientY + 16, Math.max(12, window.innerHeight - previewRect.height - 12));
  state.dragImage.style.left = `${left}px`;
  state.dragImage.style.top = `${top}px`;

  const under = document.elementFromPoint(event.clientX, event.clientY);
  const section = under?.closest('#sectionTabs [data-section-drop]');
  const folder = under?.closest('#grpList [data-folder-drop]');
  const emptyFolder = under?.closest('#grpList [data-empty-folder-drop]');
  const row = under?.closest('#grpList .groups-table-row[data-id]');
  const detailList = under?.closest('#grpList .groups-detail-list');
  clearGroupDropFeedback();
  state.target = null;

  if (section) {
    clearGroupFolderOpenTimer();
    markGroupDragTarget(section);
    scheduleGroupSectionOpen(section.dataset.sectionDrop);
    state.target = { type: 'section', sectionId: section.dataset.sectionDrop };
    return;
  }
  clearGroupSectionOpenTimer();
  if (folder) {
    if (folder.dataset.folderHasGroups === 'true') {
      markGroupDragTarget(folder, 'is-group-folder-open-target');
      scheduleGroupFolderOpen(folder.dataset.folderDrop);
    } else {
      clearGroupFolderOpenTimer();
      markGroupDragTarget(folder);
      state.target = { type: 'folder', folderId: folder.dataset.folderDrop };
      scheduleGroupFolderOpen(folder.dataset.folderDrop);
    }
    return;
  }
  clearGroupFolderOpenTimer();
  if (emptyFolder) {
    markGroupDragTarget(emptyFolder);
    state.target = { type: 'empty', folderId: emptyFolder.dataset.emptyFolderDrop };
    return;
  }
  if (row && String(row.dataset.id) !== String(state.id)) {
    const rect = row.getBoundingClientRect();
    const before = event.clientY < rect.top + rect.height / 2;
    markGroupDragTarget(row, before ? 'is-group-drop-before' : 'is-group-drop-after');
    state.target = { type: 'row', rowId: String(row.dataset.id), before };
    return;
  }
  if (detailList) {
    const detailRows = [...detailList.querySelectorAll('.groups-detail-row[data-id]')]
      .filter(item => String(item.dataset.id) !== String(state.id));
    if (!detailRows.length) {
      markGroupDragTarget(detailList);
      state.target = { type: 'empty', folderId: detailList.dataset.emptyFolderDrop || selectedFolderId };
      return;
    }
    const nearest = detailRows.reduce((best, candidate) => {
      const rect = candidate.getBoundingClientRect();
      const distance = Math.abs(event.clientY - (rect.top + rect.height / 2));
      return !best || distance < best.distance ? { candidate, distance } : best;
    }, null)?.candidate;
    if (nearest) {
      const rect = nearest.getBoundingClientRect();
      const before = event.clientY < rect.top + rect.height / 2;
      markGroupDragTarget(nearest, before ? 'is-group-drop-before' : 'is-group-drop-after');
      state.target = { type: 'row', rowId: String(nearest.dataset.id), before };
    }
  }
}

async function finishGroupPointerDrag(event, cancelled = false){
  const state = groupDragState;
  if (!state || state.pointerId !== event.pointerId) return;
  if (!state.active) {
    groupDragState = null;
    return;
  }
  event.preventDefault();
  state.dropCommitted = !cancelled && Boolean(state.target);
  const target = state.target;
  state.row.classList.remove('is-group-dragging');
  state.row.setAttribute('aria-grabbed', 'false');
  state.dragImage?.remove();
  clearGroupSectionOpenTimer();
  clearGroupFolderOpenTimer();
  clearGroupDropFeedback();
  document.body.classList.remove('is-group-dragging');
  groupDragState = null;
  if (!state.dropCommitted) return;
  try {
    if (target.type === 'row') {
      groupDragState = state;
      await persistDraggedGroupOrderForTarget(state, target);
      groupDragState = null;
      if (typeof showToast === 'function') showToast('Order saved', 'ok');
    } else if (target.type === 'section') {
      await moveDraggedGroupTo(target.sectionId === '__unassigned__' ? null : target.sectionId, null, state.id);
    } else {
      await moveDraggedGroupTo(
        target.type === 'folder' || target.type === 'empty' ? groupDropPlacement(target.folderId).sectionId : null,
        target.type === 'folder' || target.type === 'empty' ? groupDropPlacement(target.folderId).folderId : null,
        state.id
      );
    }
  } catch (error) {
    groupDragState = null;
    if (typeof showToast === 'function') showToast(error.message || 'Unable to save order', 'err');
    await loadGroupsPage();
  }
}

if (!window.__groupsPointerDragBound) {
  window.__groupsPointerDragBound = true;
  document.addEventListener('pointerdown', groupPointerDown);
  window.addEventListener('pointermove', groupPointerMove, { passive: false });
  window.addEventListener('pointerup', event => finishGroupPointerDrag(event), { passive: false });
  window.addEventListener('pointercancel', event => finishGroupPointerDrag(event, true), { passive: false });
}

function bindGroupFolderDropTargets(){
  document.querySelectorAll('#grpList [data-folder-drop]').forEach(target => {
    target.addEventListener('dragover', event => {
      const id = groupDragId(event);
      if (!id) return;
      event.preventDefault();
      event.stopPropagation();
      event.dataTransfer.dropEffect = 'move';
      clearGroupSectionOpenTimer();
      if (target.dataset.folderHasGroups === 'true') {
        markGroupDragTarget(target, 'is-group-folder-open-target');
        scheduleGroupFolderOpen(target.dataset.folderDrop);
        return;
      }
      clearGroupFolderOpenTimer();
      markGroupDragTarget(target);
    });
    target.addEventListener('dragleave', event => {
      if (!event.relatedTarget || !target.contains(event.relatedTarget)) target.classList.remove('is-group-drop-target');
    });
    target.addEventListener('drop', event => {
      const id = groupDragId(event);
      if (!id) return;
      event.preventDefault();
      event.stopPropagation();
      if (target.dataset.folderHasGroups === 'true') return;
      clearGroupDropFeedback();
      const folderId = target.dataset.folderDrop === '__unfiled__' ? null : target.dataset.folderDrop;
      const sectionId = folderId
        ? folderCache.find(folder => String(folder.id) === String(folderId))?.sectionId || null
        : selectedSectionId === '__unassigned__' ? null : selectedSectionId === '__all__' ? null : selectedSectionId;
      moveDraggedGroupTo(sectionId, folderId);
    });
  });
}

function bindEmptyFolderDropTarget(){
  document.querySelectorAll('#grpList [data-empty-folder-drop]').forEach(target => {
    target.addEventListener('dragover', event => {
      const id = groupDragId(event);
      if (!id) return;
      event.preventDefault();
      event.stopPropagation();
      event.dataTransfer.dropEffect = 'move';
      clearGroupSectionOpenTimer();
      clearGroupFolderOpenTimer();
      markGroupDragTarget(target);
    });
    target.addEventListener('dragleave', event => {
      if (!event.relatedTarget || !target.contains(event.relatedTarget)) target.classList.remove('is-group-drop-target');
    });
    target.addEventListener('drop', event => {
      const id = groupDragId(event);
      if (!id) return;
      event.preventDefault();
      event.stopPropagation();
      clearGroupDropFeedback();
      const placement = groupDropPlacement(target.dataset.emptyFolderDrop);
      moveDraggedGroupTo(placement.sectionId, placement.folderId);
    });
  });
}

function bindGroupSectionDropTargets(el){
  el.querySelectorAll('[data-section-drop]').forEach(target => {
    target.addEventListener('dragover', event => {
      const id = groupDragId(event);
      if (!id) return;
      event.preventDefault();
      event.stopPropagation();
      event.dataTransfer.dropEffect = 'move';
      clearGroupFolderOpenTimer();
      markGroupDragTarget(target);
      scheduleGroupSectionOpen(target.dataset.sectionDrop);
    });
    target.addEventListener('dragleave', event => {
      if (!event.relatedTarget || !target.contains(event.relatedTarget)) {
        target.classList.remove('is-group-drop-target');
        if (groupSectionOpenId === String(target.dataset.sectionDrop)) clearGroupSectionOpenTimer();
      }
    });
    target.addEventListener('drop', event => {
      const id = groupDragId(event);
      if (!id) return;
      event.preventDefault();
      event.stopPropagation();
      clearGroupSectionOpenTimer();
      clearGroupFolderOpenTimer();
      clearGroupDropFeedback();
      const sectionId = target.dataset.sectionDrop === '__unassigned__' ? null : target.dataset.sectionDrop;
      moveDraggedGroupTo(sectionId, null);
    });
  });
}

window.addEventListener('blur', () => {
  clearGroupSectionOpenTimer();
  clearGroupDropFeedback();
  cancelSectionDrag();
});
