// === public/js/marketplace.js ===
/* ===== Marketplace 模式切换 + 发布 ===== */
let currentMode = 'post';
let marketplaceStep = 'account';
let marketplaceAccounts = [];
let marketplaceAccountsLoaded = false;
let marketplaceAccountId = '';
let marketplaceAllowedGroupUrls = null;
let marketplaceDetailsExpanded = false;

function isSharedPublisherWorkspace(){
  return document.body?.dataset.publisherShared === 'true';
}

function setMarketplaceDetailsExpanded(expanded) {
  marketplaceDetailsExpanded = Boolean(expanded);
  const marketCard = document.getElementById('marketCard');
  if (marketCard) {
    marketCard.style.display = currentMode === 'market' && marketplaceDetailsExpanded ? '' : 'none';
    if (marketplaceDetailsExpanded) marketCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  return marketplaceDetailsExpanded;
}
window.setMarketplaceDetailsExpanded = setMarketplaceDetailsExpanded;
window.isMarketplaceDetailsExpanded = () => marketplaceDetailsExpanded;

function toast(msg){
  try { log('⚠️ ' + msg, 'err'); } catch (e) {}
  let t = document.getElementById('toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'toast';
    t.style.cssText = 'position:fixed;top:20px;left:50%;transform:translateX(-50%);background:#d9534f;color:#fff;padding:10px 18px;border-radius:8px;z-index:9999;font-size:14px;box-shadow:0 4px 14px rgba(0,0,0,.5)';
    document.body.appendChild(t);
  }
  t.innerHTML = icon('warn', 16) + ' ' + msg;
  t.style.display = 'block';
  clearTimeout(t._h);
  t._h = setTimeout(() => { t.style.display = 'none'; }, 3500);
}

function setMode(m){
  currentMode = m;
  if (isSharedPublisherWorkspace()) {
    marketplaceStep = 'post';
    window.marketplaceStep = marketplaceStep;
    document.body.classList.remove('marketplace-account-first');
    setMarketplaceDetailsExpanded(m === 'market' && marketplaceDetailsExpanded);
    const pt = document.getElementById('pageTitle');
    if (pt) pt.textContent = m === 'market' ? 'Marketplace Post' : 'Group Post';
    if (typeof updatePublisherUI === 'function') updatePublisherUI();
    return;
  }
  const isPost = (m === 'post');
  marketplaceStep = isPost ? 'post' : 'account';
  window.marketplaceStep = marketplaceStep;
  document.body.classList.toggle('marketplace-account-first', !isPost);

  document.querySelectorAll('.post-only').forEach(el => el.style.display = isPost ? '' : 'none');
  const accountIntro = document.getElementById('marketplaceAccountIntro');
  const accountTaskbar = document.getElementById('marketplaceAccountTaskbar');
  if (accountIntro) accountIntro.hidden = isPost;
  if (accountTaskbar) accountTaskbar.hidden = true;
  const mc = document.getElementById('marketCard'); if(mc) mc.style.display = isPost ? 'none' : 'none';
  const wr = document.getElementById('waitRow'); if(wr) wr.style.display = isPost ? '' : 'none';
  const groupStep = document.getElementById('marketplaceGroupStep');
  if (groupStep) groupStep.hidden = true;
  const publishCard = document.getElementById('publishCard');
  if (publishCard) publishCard.style.display = isPost ? '' : 'none';
  const pb = document.getElementById('publishBtn');
  if (pb) {
    pb.style.display = isPost ? '' : 'none';
    pb.innerHTML = icon(isPost ? 'rocket' : 'chevronRight', 15) + ' ' + (isPost ? 'Start Publishing' : 'Next');
  }

  document.getElementById('modePostBtn')?.classList.toggle('active', isPost);
  document.getElementById('modeMarketBtn')?.classList.toggle('active', !isPost);
  const pt = document.getElementById('pageTitle');
  if (pt) pt.innerHTML = icon(isPost ? 'pencil' : 'cart', 18) + ' ' + (isPost ? 'Group Post' : 'Marketplace');

  log(isPost ? '📝 Mode: Group Post' : '🛒 Mode: Marketplace', 'wait');
}

function startPublish(){
  const publishButton = document.getElementById('publishBtn');
  const directMode = publishButton?.dataset.directMode || '';
  if (publishButton) delete publishButton.dataset.directMode;
  if (isSharedPublisherWorkspace() && currentMode === 'market') return publishSharedMarketplace(directMode);
  if (currentMode === 'market') {
    if (marketplaceStep === 'details') return showMarketplaceGroupStep();
    return publishMarket(directMode);
  }
  return publish(directMode);
}

function publishSharedMarketplace(directMode){
  return publishMarket(directMode);
}

function renderMarketplaceAccounts(){
  const label = document.getElementById('marketplaceAccountLabel');
  const taskbarLabel = document.getElementById('marketplaceAccountTaskbarLabel');
  const menu = document.getElementById('marketplaceAccountMenu');
  const current = marketplaceAccounts.find(account => String(account.id) === String(marketplaceAccountId));
  const linkedCount = account => Array.isArray(groups)
    ? groups.filter(group => (group.accounts || []).map(String).includes(String(account.id))).length
    : 0;
  const accountMeta = account => [account.email, linkedCount(account) + ' linked groups'].filter(Boolean).join(' · ');
  const text = current ? current.name : 'Select an account';
  if (label) label.innerHTML = current
    ? `${icon('user', 15)} <span><b>${escapeMarketplaceHtml(current.name || current.fbName)}</b><small style="display:block;opacity:.65;font-weight:400">${escapeMarketplaceHtml(accountMeta(current))}</small></span>`
    : 'No accounts with saved login';
  if (taskbarLabel) taskbarLabel.textContent = text;
  if (menu) {
    menu.innerHTML = marketplaceAccounts.length
      ? marketplaceAccounts.map(account => `<div class="accdd-item ${String(account.id) === String(marketplaceAccountId) ? 'active' : ''}" onclick="selectMarketplaceAccount('${account.id}')"><span style="flex:1"><b>${escapeMarketplaceHtml(account.name || account.fbName)}</b><small style="display:block;opacity:.7">${escapeMarketplaceHtml(accountMeta(account))}</small></span>${String(account.id) === String(marketplaceAccountId) ? '✓' : ''}</div>`).join('')
      : '<div class="accdd-item">No accounts</div>';
  }
  const next = document.getElementById('marketplaceAccountNextBtn');
  if (next) next.disabled = !current;
  window.marketplaceAccountName = current ? current.name : '';
}

function toggleMarketplaceAccountMenu(){
  const menu = document.getElementById('marketplaceAccountMenu');
  if (menu) menu.style.display = menu.style.display === 'block' ? 'none' : 'block';
}

function closeMarketplaceAccountMenu(){
  const menu = document.getElementById('marketplaceAccountMenu');
  if (menu) menu.style.display = 'none';
}

function selectMarketplaceAccount(id){
  const account = marketplaceAccounts.find(item => String(item.id) === String(id));
  if (!account) return;
  marketplaceAccountId = String(account.id);
  window.marketplaceAccountId = marketplaceAccountId;
  renderMarketplaceAccounts();
  closeMarketplaceAccountMenu();
  marketplaceAllowedGroupUrls = new Set();
  if (typeof renderGroups === 'function') renderGroups();
  loadMarketplaceAccountGroups();
}

async function loadMarketplaceAccounts(){
  marketplaceAccountsLoaded = false;
  marketplaceAllowedGroupUrls = new Set();
  if (typeof renderGroups === 'function') renderGroups();
  try {
    const response = await fetch('/accounts');
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const accounts = await response.json();
    marketplaceAccounts = (Array.isArray(accounts) ? accounts : []).filter(isPublisherAccountSelectable);
    marketplaceAccountsLoaded = true;
    const draftTargetId = String(window.__marketplaceDraftAccountId || '');
    const sharedAccountId = isSharedPublisherWorkspace() && typeof accSelId !== 'undefined' ? String(accSelId || '') : '';
    if (draftTargetId) {
      marketplaceAccountId = marketplaceAccounts.some(account => String(account.id) === draftTargetId) ? draftTargetId : '';
    } else if (sharedAccountId && marketplaceAccounts.some(account => String(account.id) === sharedAccountId)) {
      marketplaceAccountId = sharedAccountId;
    } else if (!marketplaceAccounts.some(account => String(account.id) === String(marketplaceAccountId))) {
      const active = marketplaceAccounts.find(account => account.active) || marketplaceAccounts[0];
      marketplaceAccountId = active ? String(active.id) : '';
    }
    window.marketplaceAccountId = marketplaceAccountId;
    renderMarketplaceAccounts();
    await loadMarketplaceAccountGroups();
  } catch (error) {
    marketplaceAccountsLoaded = true;
    console.warn('Marketplace accounts failed to load:', error.message);
    renderMarketplaceAccounts();
  }
}

async function marketplaceNextFromAccount(){
  const selected = marketplaceAccounts.find(account => String(account.id) === String(marketplaceAccountId));
  if (!selected) return toast('Please select an account first.');
  const button = document.getElementById('marketplaceAccountNextBtn');
  if (button) button.disabled = true;
  try {
    // Account selection only sets the publishing target. The publish task
    // performs the actual account switch and identity verification.
    showMarketplaceDetailsStep();
    await loadMarketplaceAccountGroups();
  } catch (error) {
    toast(error.message || 'Unable to select account');
  } finally {
    renderMarketplaceAccounts();
  }
}

function showMarketplaceDetailsStep(){
  marketplaceStep = 'details';
  window.marketplaceStep = marketplaceStep;
  document.body.classList.remove('marketplace-account-first');
  const intro = document.getElementById('marketplaceAccountIntro');
  const taskbar = document.getElementById('marketplaceAccountTaskbar');
  if (intro) intro.hidden = true;
  if (taskbar) taskbar.hidden = false;
  const marketCard = document.getElementById('marketCard');
  const publishCard = document.getElementById('publishCard');
  if (marketCard) marketCard.style.display = '';
  if (publishCard) publishCard.style.display = '';
  const button = document.getElementById('publishBtn');
  if (button) {
    button.style.display = '';
    button.innerHTML = icon('chevronRight', 15) + ' Next';
    button.title = 'Continue to group selection';
  }
  if (typeof updatePublisherUI === 'function') updatePublisherUI();
  if (marketCard) marketCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function backToMarketplaceAccount(){
  marketplaceStep = 'account';
  window.marketplaceStep = marketplaceStep;
  document.body.classList.add('marketplace-account-first');
  const intro = document.getElementById('marketplaceAccountIntro');
  const taskbar = document.getElementById('marketplaceAccountTaskbar');
  if (intro) intro.hidden = false;
  if (taskbar) taskbar.hidden = true;
  const marketCard = document.getElementById('marketCard');
  const groupStep = document.getElementById('marketplaceGroupStep');
  const publishCard = document.getElementById('publishCard');
  if (marketCard) marketCard.style.display = 'none';
  if (groupStep) groupStep.hidden = true;
  if (publishCard) publishCard.style.display = 'none';
  const button = document.getElementById('publishBtn');
  if (button) button.style.display = 'none';
  if (typeof updatePublisherUI === 'function') updatePublisherUI();
  const accountStep = document.getElementById('marketplaceAccountStep');
  if (accountStep) accountStep.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function marketplacePrevious(){
  if (marketplaceStep === 'groups') backToMarketplaceDetails();
  else if (marketplaceStep === 'details') backToMarketplaceAccount();
}

function selectedMarketplaceGroups(){
  const selected = [...document.querySelectorAll('#groups .gchk:checked')].map(box => {
    const group = Array.isArray(groups)
      ? groups.find(item => String(item.id) === String(box.dataset.groupId)) || groups.find(item => String(item.url) === String(box.dataset.groupUrl || box.value))
      : null;
    const row = box.closest('.group-row');
    return {
      id: group ? group.id : (row ? row.dataset.gid : ''),
      gid: group ? group.gid : '',
      name: group ? group.name : (row?.querySelector('.gname')?.textContent || box.value),
      url: group ? group.url : (box.dataset.groupUrl || box.value),
      sectionId: group ? group.sectionId : null,
      folderId: group ? group.folderId : null,
      placement: typeof groupPlacementLabel === 'function' && group ? groupPlacementLabel(group) : 'Section: Unassigned · Folder: Unfiled'
    };
  });
  return [...new Map(selected.map(group => [String(group.url), group])).values()];
}

function getMarketplaceRenderableGroups(){
  const currentList = window.publisherGroupListState?.current;
  if (currentList) {
    const allowedIds = new Set((currentList.groupIds || []).map(String));
    return groups.filter(group => allowedIds.has(String(group.id)));
  }
  if (document.body?.dataset.page !== 'market' || !(marketplaceAllowedGroupUrls instanceof Set)) return groups;
  return groups.filter(group => marketplaceAllowedGroupUrls.has(String(group.url)));
}
window.getMarketplaceRenderableGroups = getMarketplaceRenderableGroups;

function applyMarketplaceAccountGroupFilter(){
  if (!marketplaceAllowedGroupUrls) return;
  renderMarketplaceAccounts();
  if (typeof renderGroups === 'function') renderGroups();
  if (typeof syncSelectAll === 'function') syncSelectAll();
  if (typeof updatePublisherUI === 'function') updatePublisherUI();
}

async function loadMarketplaceAccountGroups(){
  try {
    const groupsResponse = await fetch('/groups');
    if (!groupsResponse.ok) return;
    const savedGroups = await groupsResponse.json();
    marketplaceAllowedGroupUrls = new Set((Array.isArray(savedGroups) ? savedGroups : [])
      .filter(group => (group.accounts || []).map(String).includes(marketplaceAccountId))
      .map(group => String(group.url)));
    applyMarketplaceAccountGroupFilter();
  } catch (error) {
    console.warn('Marketplace account group filter failed:', error.message);
  }
}

document.addEventListener('publisher:account-changed', event => {
  if (!isSharedPublisherWorkspace() || currentMode !== 'market') return;
  const accountId = String(event.detail?.accountId || '');
  if (!accountId) return;
  marketplaceAccountId = accountId;
  window.marketplaceAccountId = accountId;
  marketplaceAllowedGroupUrls = new Set();
  loadMarketplaceAccountGroups();
});

function showMarketplaceGroupStep(){
  if (!validateMarket()) return toast('Please fix the highlighted fields');
  if (!uploaded || !uploaded.length) return toast('Please upload at least one photo or video.');

  marketplaceStep = 'groups';
  window.marketplaceStep = marketplaceStep;
  const marketCard = document.getElementById('marketCard');
  const groupStep = document.getElementById('marketplaceGroupStep');
  if (marketCard) marketCard.style.display = 'none';
  if (groupStep) {
    groupStep.hidden = false;
    groupStep.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  const button = document.getElementById('publishBtn');
  if (button) {
    button.innerHTML = icon('rocket', 15) + ' Publish';
    button.title = 'Publish to Marketplace and any selected groups';
  }
  if (typeof updatePublisherUI === 'function') updatePublisherUI();
  log('👥 Groups are optional. Select groups to cross-post, or click Publish for Marketplace only.', 'wait');
}

function backToMarketplaceDetails(){
  marketplaceStep = 'details';
  window.marketplaceStep = marketplaceStep;
  const marketCard = document.getElementById('marketCard');
  const groupStep = document.getElementById('marketplaceGroupStep');
  if (marketCard) marketCard.style.display = '';
  if (groupStep) groupStep.hidden = true;
  const button = document.getElementById('publishBtn');
  if (button) button.innerHTML = icon('chevronRight', 15) + ' Next';
  if (typeof updatePublisherUI === 'function') updatePublisherUI();
  if (marketCard) marketCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function publishMarket(directMode){
  const get = id => (document.getElementById(id)?.value || '').trim();
  const chosenGroups = selectedMarketplaceGroups();
  if (typeof validateMarket === 'function' && !validateMarket()) {
    if (isSharedPublisherWorkspace() && currentMode === 'market') setMarketplaceDetailsExpanded(true);
    return toast('Please fix the highlighted fields');
  }
  if (!uploaded || !uploaded.length) return toast('Please upload at least one photo or video.');
  return directMode && typeof choosePublishMode === 'function'
    ? choosePublishMode(directMode)
    : openPublishChoice('marketplace');
}

/* ===== 初始化下拉 ===== */
function escapeMarketplaceHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[character]));
}

function closeMarketLocationMenu(){
  const menu = document.getElementById('mpLocationMenu');
  const input = document.getElementById('mpLocation');
  const toggle = document.querySelector('.mp-location-toggle');
  if (menu) menu.hidden = true;
  if (input) input.setAttribute('aria-expanded', 'false');
  if (toggle) toggle.setAttribute('aria-expanded', 'false');
}

function renderMarketLocationMenu(query = ''){
  const menu = document.getElementById('mpLocationMenu');
  if (!menu) return;
  const needle = String(query || '').trim().toLowerCase();
  const locations = [...new Set(Array.isArray(LOCATION_DICT) ? LOCATION_DICT : [])]
    .filter(location => !needle || location.toLowerCase().includes(needle));
  menu.innerHTML = locations.length
    ? locations.map(location => `<button type="button" class="mp-location-option" role="option" data-location="${escapeMarketplaceHtml(location)}">${icon('mapPin', 14)}<span>${escapeMarketplaceHtml(location)}</span></button>`).join('')
    : '<div class="mp-location-empty">No matching locations</div>';
  menu.querySelectorAll('[data-location]').forEach(option => option.addEventListener('click', () => {
    const input = document.getElementById('mpLocation');
    if (input) {
      input.value = option.dataset.location || '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    closeMarketLocationMenu();
  }));
}

function openMarketLocationMenu(){
  const menu = document.getElementById('mpLocationMenu');
  const input = document.getElementById('mpLocation');
  const toggle = document.querySelector('.mp-location-toggle');
  if (!menu || !input) return;
  renderMarketLocationMenu(input.value);
  menu.hidden = false;
  input.setAttribute('aria-expanded', 'true');
  if (toggle) toggle.setAttribute('aria-expanded', 'true');
}

function toggleMarketLocationMenu(){
  const menu = document.getElementById('mpLocationMenu');
  if (menu?.hidden) openMarketLocationMenu();
  else closeMarketLocationMenu();
}

function initMarketLocationPicker(){
  const input = document.getElementById('mpLocation');
  const picker = document.getElementById('mpLocationPicker');
  if (!input || !picker || picker.dataset.ready) return;
  picker.dataset.ready = '1';
  input.addEventListener('focus', () => openMarketLocationMenu());
  input.addEventListener('input', () => openMarketLocationMenu());
  input.addEventListener('keydown', event => {
    if (event.key === 'Escape') return closeMarketLocationMenu();
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      openMarketLocationMenu();
      picker.querySelector('.mp-location-option')?.focus();
    }
    if (event.key === 'Enter' && !document.getElementById('mpLocationMenu')?.hidden) {
      const first = picker.querySelector('.mp-location-option');
      if (first) { event.preventDefault(); first.click(); }
    }
  });
  picker.addEventListener('keydown', event => {
    if (!event.target.matches('.mp-location-option')) return;
    if (event.key === 'Escape') { closeMarketLocationMenu(); input.focus(); }
  });
  document.addEventListener('click', event => {
    if (!event.target.closest('#mpLocationPicker')) closeMarketLocationMenu();
  });
}

/* ===== Consistent Marketplace select pickers ===== */
const MARKET_SELECT_CONFIG = {
  mpVehicleType: { icon: 'car', label: 'Vehicle type' },
  mpYear: { icon: 'calendar', label: 'Year' },
  mpMake: { icon: 'board', label: 'Make / Brand' },
  mpModel: { icon: 'board', label: 'Model' },
  mpFuelType: { icon: 'settings', label: 'Fuel type' },
  mpTransmission: { icon: 'settings', label: 'Transmission' }
};
const marketSelectPickers = new Map();

function closeMarketSelectMenus(except = null){
  marketSelectPickers.forEach(state => {
    if (state !== except) {
      state.menu.hidden = true;
      state.control.setAttribute('aria-expanded', 'false');
    }
  });
}

function renderMarketSelectMenu(state){
  const select = state.select;
  state.menu.innerHTML = '';
  Array.from(select.options).forEach(option => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'mp-select-option';
    item.role = 'option';
    item.dataset.value = option.value;
    const optionIcon = document.createElement('span');
    optionIcon.className = 'mp-select-option-icon';
    optionIcon.innerHTML = icon(state.config.icon, 14);
    const optionLabel = document.createElement('span');
    optionLabel.textContent = option.textContent.trim();
    item.append(optionIcon, optionLabel);
    item.disabled = option.disabled;
    item.setAttribute('aria-selected', String(option.value === select.value));
    if (option.value === select.value) item.classList.add('is-selected');
    item.addEventListener('click', () => {
      if (item.disabled) return;
      select.value = item.dataset.value || '';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      refreshMarketSelect(state.id);
      closeMarketSelectMenus();
      state.control.focus();
    });
    state.menu.appendChild(item);
  });
}

function refreshMarketSelect(id){
  const state = marketSelectPickers.get(id);
  if (!state) return;
  const select = state.select;
  const selected = Array.from(select.options).find(option => option.value === select.value);
  state.value.textContent = selected?.textContent.trim() || state.config.label;
  state.control.classList.toggle('has-value', Boolean(select.value));
  state.control.disabled = select.disabled;
  state.control.setAttribute('aria-disabled', String(select.disabled));
  renderMarketSelectMenu(state);
}

function toggleMarketSelectMenu(id){
  const state = marketSelectPickers.get(id);
  if (!state || state.select.disabled) return;
  const opening = state.menu.hidden;
  closeMarketSelectMenus(opening ? state : null);
  state.menu.hidden = !opening;
  state.control.setAttribute('aria-expanded', String(opening));
  if (opening) {
    const selected = state.menu.querySelector('.is-selected');
    selected?.scrollIntoView({ block: 'nearest' });
  }
}

function enhanceMarketSelect(id){
  const select = document.getElementById(id);
  const config = MARKET_SELECT_CONFIG[id];
  if (!select || !config) return;
  if (marketSelectPickers.has(id)) {
    refreshMarketSelect(id);
    return;
  }

  const wrapper = document.createElement('div');
  wrapper.className = 'mp-select-picker';
  wrapper.dataset.selectId = id;
  select.parentNode.insertBefore(wrapper, select);
  wrapper.appendChild(select);
  select.classList.add('mp-select-native');
  select.setAttribute('aria-hidden', 'true');
  select.tabIndex = -1;

  const control = document.createElement('button');
  control.type = 'button';
  control.className = 'mp-select-control';
  control.setAttribute('aria-haspopup', 'listbox');
  control.setAttribute('aria-controls', `${id}Menu`);
  control.setAttribute('aria-expanded', 'false');
  control.setAttribute('aria-label', config.label);
  control.innerHTML = `<span class="mp-select-leading" aria-hidden="true">${icon(config.icon, 15)}</span><span class="mp-select-value"></span><span class="mp-select-chevron" aria-hidden="true">${icon('chevronDown', 15)}</span>`;

  const menu = document.createElement('div');
  menu.id = `${id}Menu`;
  menu.className = 'mp-select-menu';
  menu.setAttribute('role', 'listbox');
  menu.hidden = true;
  wrapper.append(control, menu);

  const state = { id, select, config, wrapper, control, value: control.querySelector('.mp-select-value'), menu };
  marketSelectPickers.set(id, state);
  control.addEventListener('click', () => toggleMarketSelectMenu(id));
  control.addEventListener('keydown', event => {
    if (['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault();
      toggleMarketSelectMenu(id);
      if (!menu.hidden) {
        const selected = menu.querySelector('.is-selected') || menu.querySelector('.mp-select-option:not(:disabled)');
        selected?.focus();
      }
    }
    if (event.key === 'Escape') closeMarketSelectMenus();
  });
  select.addEventListener('change', () => refreshMarketSelect(id));
  refreshMarketSelect(id);
}

function initMarketSelectPickers(){
  Object.keys(MARKET_SELECT_CONFIG).forEach(enhanceMarketSelect);
  if (document.body.dataset.marketSelectPickersReady) return;
  document.body.dataset.marketSelectPickersReady = '1';
  document.addEventListener('click', event => {
    if (!event.target.closest('.mp-select-picker')) closeMarketSelectMenus();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') closeMarketSelectMenus();
  });
}

function syncMotorcycleModelOptions(){
  const brand = document.getElementById('mpMake');
  const model = document.getElementById('mpModel');
  if (!brand || !model) return;
  const previous = model.value;
  const models = MOTORCYCLE_MODEL_OPTIONS[brand.value] || [];
  model.innerHTML = '<option value="">Select model...</option>' + models.map(item => `<option value="${escapeMarketplaceHtml(item)}">${escapeMarketplaceHtml(item)}</option>`).join('');
  model.disabled = !brand.value || !models.length;
  if (models.includes(previous)) model.value = previous;
  refreshMarketSelect('mpModel');
}

function initMotorcycleCatalog(){
  const brand = document.getElementById('mpMake');
  const model = document.getElementById('mpModel');
  if (!brand || !model || typeof MOTORCYCLE_MODEL_OPTIONS === 'undefined') return;
  const brands = Object.keys(MOTORCYCLE_MODEL_OPTIONS);
  brand.innerHTML = '<option value="">Select brand...</option>' + brands.map(item => `<option value="${escapeMarketplaceHtml(item)}">${escapeMarketplaceHtml(item)}</option>`).join('');
  syncMotorcycleModelOptions();
  if (!brand.dataset.ready) {
    brand.dataset.ready = '1';
    brand.addEventListener('change', () => syncMotorcycleModelOptions());
  }
  refreshMarketSelect('mpMake');
}

function initYearSelect(){
  const sel = document.getElementById('mpYear');
  if (!sel) return;
  let html = '<option value="">--</option>';
  const top = new Date().getFullYear() + 1;
  for (let y = top; y >= 1901; y--) html += `<option value="${y}">${y}</option>`;
  sel.innerHTML = html;
}

function resetMarketSelectPickers(){
  marketSelectPickers.clear();
}

function initDictionaries(){
  initMarketLocationPicker();
  initMotorcycleCatalog();

  const vt = document.getElementById('mpVehicleType');
  if (vt && typeof VEHICLE_TYPE_DICT !== "undefined") {
    vt.innerHTML = '<option value="">-- select --</option>' + VEHICLE_TYPE_DICT.map(t => `<option value="${t}">${t}</option>`).join("");
    const motorcycle = [...vt.options].find(option => option.value.toLowerCase() === 'motorcycle');
    if (motorcycle) vt.value = motorcycle.value;
  }

  const ft = document.getElementById('mpFuelType');
  if (ft && typeof FUEL_TYPE_DICT !== "undefined")
    ft.innerHTML = '<option value="">-- select --</option>' + FUEL_TYPE_DICT.map(t => `<option value="${t}">${t}</option>`).join("");

  const tr = document.getElementById('mpTransmission');
  if (tr && typeof TRANSMISSION_DICT !== "undefined")
    tr.innerHTML = '<option value="">-- select --</option>' + TRANSMISSION_DICT.map(t => `<option value="${t}">${t}</option>`).join("");

  initMarketSelectPickers();
}

function mountMarketplacePage(){
  if (!document.body || !['post', 'market'].includes(document.body.dataset.page)) return;
  const sharedMarketplace = isSharedPublisherWorkspace()
    && document.body.dataset.publisherChannel === 'marketplace';
  if (isSharedPublisherWorkspace() && !sharedMarketplace) {
    setMode('post');
    return;
  }
  if (sharedMarketplace) setMarketplaceDetailsExpanded(false);
  resetMarketSelectPickers();
  initYearSelect();
  initDictionaries();
  // New Marketplace listings start as Vehicle for sale; an explicit Item choice remains available.
  const listingType = document.getElementById('mpType');
  if (listingType) listingType.value = 'vehicle';
  const vehicleType = document.getElementById('mpVehicleType');
  if (vehicleType && !vehicleType.value) {
    const motorcycle = [...vehicleType.options].find(option => option.value.toLowerCase() === 'motorcycle');
    if (motorcycle) vehicleType.value = motorcycle.value;
  }
  const mode = sharedMarketplace
    ? 'market'
    : (new URLSearchParams(location.search).get('mode') || document.body.dataset.page);
  setMode(mode === 'market' ? 'market' : 'post');
  syncMarketVisibility();
  loadMarketplaceAccounts();
}
window.mountMarketplacePage = mountMarketplacePage;

/* ===== 仿 FB 错误 UI ===== */
function setFieldError(el, msg) {
    if (!el) return;
    clearFieldError(el);
    const picker = el.closest('.mp-select-picker');
    const visualEl = picker?.querySelector('.mp-select-control') || el;
    const wrap = el.closest('.mp-location-picker') || picker || el.parentElement;
    wrap.style.position = "relative";
    visualEl.style.border = "2px solid #e41e3f";
    visualEl.style.borderRadius = "9px";
    const fieldIcon = document.createElement("span");
    fieldIcon.className = "fld-err-icon";
    fieldIcon.innerHTML = icon('warn', 16);
    if (picker)
        fieldIcon.style.cssText = "position:absolute;right:43px;top:12px;font-size:19px;color:#e41e3f;pointer-events:none";
    else {
        const inset = el.tagName === 'SELECT' ? 30 : 26;
        fieldIcon.style.cssText = `position:absolute;left:${el.offsetLeft + el.offsetWidth - inset}px;` +
            `top:${el.offsetTop + el.offsetHeight / 2 - 11}px;font-size:19px;color:#e41e3f;pointer-events:none`;
    }
    const m = document.createElement("div");
    m.className = "fld-err-msg";
    m.textContent = msg;
    m.style.cssText = "color:#999;font-size:12px;margin-top:4px";
    wrap.appendChild(fieldIcon);
    wrap.appendChild(m);
}

function clearFieldError(el) {
    if (!el) return;
    const picker = el.closest('.mp-select-picker');
    const visualEl = picker?.querySelector('.mp-select-control');
    const wrap = el.closest('.mp-location-picker') || picker || el.parentElement;
    wrap.querySelectorAll(".fld-err-icon,.fld-err-msg").forEach(n => n.remove());
    el.style.border = "";
    el.style.borderRadius = "";
    if (visualEl) {
        visualEl.style.border = "";
        visualEl.style.borderRadius = "";
    }
}

/* ===== 发布前全字段校验 ===== */
function validateMarket() {
    let firstBad = null;
    const check = (el, ok, msg) => {
        if (ok) clearFieldError(el);
        else { setFieldError(el, msg); if (!firstBad) firstBad = el; }
    };
    const val = id => (document.getElementById(id)?.value || '').trim();

    const isVehicle = document.getElementById('mpType')?.value === 'vehicle';
    const isMoto = isVehicle && document.getElementById('mpVehicleType')?.value === 'Motorcycle';

    check(document.getElementById('mpLocation'), val('mpLocation') !== '', "Please enter a valid location.");

    if (isVehicle) {
        check(document.getElementById('mpVehicleType'), val('mpVehicleType') !== '', "Please select a vehicle type.");
        check(document.getElementById('mpYear'), val('mpYear') !== '', "Please select your vehicle's year.");
        check(document.getElementById('mpMake'), val('mpMake') !== '', "Please add your vehicle's make.");
        check(document.getElementById('mpModel'), val('mpModel') !== '', "Please add your vehicle's model.");
        if (isMoto) {
            check(document.getElementById('mpFuelType'), val('mpFuelType') !== '', "Please select a fuel type.");
            check(document.getElementById('mpTransmission'), val('mpTransmission') !== '', "Please select a transmission.");
            const m = parseInt(val('mpMileage'), 10);
            if (val('mpMileage') === '')
                check(document.getElementById('mpMileage'), false, "Please add your vehicle's mileage.");
            else
                check(document.getElementById('mpMileage'), !isNaN(m) && m >= 300 && m <= 1000000,
                    "Please add a mileage between 300 and 1,000,000 miles.");
        } else {
            clearFieldError(document.getElementById('mpMileage'));
            clearFieldError(document.getElementById('mpFuelType'));
            clearFieldError(document.getElementById('mpTransmission'));
        }
    }

    const prEl = document.getElementById('mpPrice');
    const prVal = val('mpPrice');
    const prNum = parseFloat(prVal);
    if (prVal === '') check(prEl, false, "Please enter a price.");
    else check(prEl, !isNaN(prNum) && prNum >= 0, "Price cannot be negative.");

    check(document.getElementById('mpDesc'), val('mpDesc') !== '', "Please add a description.");

    if (firstBad) firstBad.scrollIntoView({ behavior: "smooth", block: "center" });
    return !firstBad;
}

/* ===== 实时校验 / 自动清错 ===== */
(function attachClearOnError(){
    ['mpLocation','mpVehicleType','mpYear','mpMake','mpModel','mpDesc','mpFuelType','mpTransmission'].forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        el.addEventListener('input',  () => clearFieldError(el));
        el.addEventListener('change', () => clearFieldError(el));
    });
})();

(function attachMileageLive(){
    const mg = document.getElementById('mpMileage');
    if (!mg) return;
    mg.addEventListener('input', () => {
        const v = mg.value.trim();
        if (v === '') { clearFieldError(mg); return; }
        const m = parseInt(v, 10);
        if (isNaN(m) || m < 300 || m > 1000000)
            setFieldError(mg, "Please add a mileage between 300 and 1,000,000 miles.");
        else clearFieldError(mg);
    });
})();

(function attachPriceLive(){
    const pr = document.getElementById('mpPrice');
    if (!pr) return;
    pr.addEventListener('input', () => {
        const v = pr.value.trim();
        if (v === '') { clearFieldError(pr); return; }
        const n = parseFloat(v);
        if (isNaN(n) || n < 0) setFieldError(pr, "Price cannot be negative.");
        else clearFieldError(pr);
    });
})();

/* ===== 纯数字 / 无前导0 / 限长度 ===== */
(function attachDigitsOnly(){
    const maxLen = { 'mpPrice': 8, 'mpMileage': 7 };
    Object.keys(maxLen).forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        const len = maxLen[id];
        el.addEventListener('keydown', e => {
            if (['+','-','e','E','.'].includes(e.key)) e.preventDefault();
        });
        el.addEventListener('input', () => {
            let clean = el.value.replace(/[^0-9]/g, '').replace(/^0+/, '');
            if (clean.length > len) clean = clean.slice(0, len);
            if (clean !== el.value) el.value = clean;
        });
    });
})();

/* ===== 显隐联动 ===== */
function syncMarketVisibility(){
  syncMotorcycleModelOptions();
  const isV = document.getElementById('mpType')?.value === 'vehicle';
  document.querySelectorAll('#mpTypeChoices [data-value]').forEach(btn => {
    const active = btn.dataset.value === (isV ? 'vehicle' : 'item');
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-checked', String(active));
  });
  document.querySelectorAll('#marketCard .vehicle-only').forEach(el => el.style.display = isV ? '' : 'none');
  const ah = document.getElementById('aboutHeader');
  if (ah) ah.innerHTML = isV ? icon('car', 15) + ' About this vehicle' : icon('mapPin', 15) + ' Location';
  const isMoto = isV && document.getElementById('mpVehicleType')?.value === 'Motorcycle';
  const details = document.getElementById('mpDetailsSection');
  if (details) details.style.display = isMoto ? '' : 'none';
  document.querySelectorAll('#marketCard .moto-only').forEach(el => el.style.display = isMoto ? '' : 'none');
  const mg = document.getElementById('mpMileage');
  if (mg) mg.parentElement.style.display = isMoto ? '' : 'none';
}

function selectListingType(value){
  const select = document.getElementById('mpType');
  if (!select) return;
  select.value = value === 'item' ? 'item' : 'vehicle';
  onTypeChange();
}

function onTypeChange(){
  syncMarketVisibility();
  if (typeof updatePublisherUI === 'function') updatePublisherUI();
}

function onVehicleTypeChange(){ syncMarketVisibility(); }

document.getElementById('mpType')?.addEventListener('change', syncMarketVisibility);
document.getElementById('mpVehicleType')?.addEventListener('change', syncMarketVisibility);

(function initPageMode(){
  mountMarketplacePage();
  const groupRoot = document.getElementById('groups');
  if (groupRoot) new MutationObserver(() => {
    if (marketplaceAllowedGroupUrls) {
      syncSelectAll();
      if (typeof updatePublisherUI === 'function') updatePublisherUI();
    }
  }).observe(groupRoot, { childList: true, subtree: true });
  document.addEventListener('click', event => {
    if (!event.target.closest('#marketplaceAccountPicker') && !event.target.closest('#marketplaceAccountMenu')) closeMarketplaceAccountMenu();
  });
  if (typeof subscribeAppState === 'function') subscribeAppState(event => {
    if (event && event.type === 'accounts') loadMarketplaceAccounts();
  });
})();

