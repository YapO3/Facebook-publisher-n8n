// === public/js/account-step.js（v4：自定义下拉 + 群过滤 + 行交互） ===
let accIdMap = {}, accGidMap = {}, accStepList = [];
let accSelId = '';
// [RULE: publisher.group-lists]
window.publisherGroupListState = window.publisherGroupListState || { lists: [], current: null, loading: true, error: '' };

async function reloadPublisherGroupLists(options = {}) {
  const state = window.publisherGroupListState;
  const accountId = String(accSelId || '');
  if (!accountId) {
    state.lists = [];
    state.current = null;
    state.loading = false;
    window.dispatchEvent(new CustomEvent('publisher:grouplists-loaded'));
    return;
  }
  state.loading = true;
  try {
    const response = await fetch('/group-lists?accountId=' + encodeURIComponent(accountId), { cache: 'no-store' });
    const result = await response.json();
    if (!response.ok || !result.success || !Array.isArray(result.lists)) throw new Error(result.error || 'Could not load group lists');
    state.lists = result.lists;
    const previous = state.current;
    const preserveCustom = previous && !previous.builtIn && state.lists.some(list => String(list.id) === String(previous.id));
    const storageKey = 'publisherGroupList_' + accountId;
    const remembered = options.selectId || (preserveCustom ? previous.id : localStorage.getItem(storageKey));
    state.current = state.lists.find(list => String(list.id) === String(remembered))
      || state.lists.find(list => list.builtIn)
      || state.lists[0]
      || null;
    if (state.current) localStorage.setItem(storageKey, String(state.current.id));
    state.loading = false;
    state.error = '';
    if (typeof renderGroups === 'function') renderGroups();
    else applyGroupFilter();
    window.dispatchEvent(new CustomEvent('publisher:grouplists-loaded'));
  } catch (error) {
    state.loading = false;
    state.error = error.message || 'Could not load group lists';
    window.dispatchEvent(new CustomEvent('publisher:grouplists-loaded'));
  }
}

function selectPublisherGroupList(listId) {
  const state = window.publisherGroupListState;
  const selected = state.lists.find(list => String(list.id) === String(listId));
  if (!selected || String(selected.id) === String(state.current?.id)) return;
  state.current = selected;
  localStorage.setItem('publisherGroupList_' + String(accSelId), String(selected.id));
  document.querySelectorAll('#groups .gchk').forEach(box => { box.checked = false; });
  const search = document.getElementById('groupSearch');
  if (search) search.value = '';
  if (typeof renderGroups === 'function') renderGroups();
  else applyGroupFilter();
  window.dispatchEvent(new CustomEvent('publisher:grouplist-changed', { detail: { listId: String(selected.id) } }));
}

window.reloadPublisherGroupLists = reloadPublisherGroupLists;
window.selectPublisherGroupList = selectPublisherGroupList;

function rowOf(c){
  let el = c.parentElement;
  for (let i = 0; i < 4 && el; i++) {
    if ((el.dataset && el.dataset.fbgid) || /groups\/\d+/.test(el.textContent || '')) return el;
    el = el.parentElement;
  }
  return c.parentElement;
}
function rowGid(el){
  if (el && el.dataset && el.dataset.fbgid) return el.dataset.fbgid;
  const m = ((el && el.textContent) || '').match(/groups\/(\d+)/);
  return m ? m[1] : '';
}

/* ===== 自定义下拉 ===== */
function renderAccDD(){
  const label = document.getElementById('accDDLabel');
  const list = document.getElementById('accDDList');
  const cur = accStepList.find(a => String(a.id) === accSelId);
  const linkedCount = account => Object.values(accIdMap).filter(ids => ids.includes(String(account.id))).length;
  const accountName = account => account.name || account.fbName || String(account.id);
  const accountMeta = account => [account.email, linkedCount(account) + ' linked groups'].filter(Boolean).join(' · ');
  if (label) label.innerHTML = cur
    ? `${icon('user', 15)} <span><b>${accountName(cur)}</b><small style="display:block;opacity:.65;font-weight:400">${accountMeta(cur)}</small></span>`
    : 'No accounts with saved login';
  if (list) list.innerHTML = accStepList.map(a => `
    <div class="accdd-item ${String(a.id) === accSelId ? 'active' : ''}" onclick="accPick('${a.id}')">
      <span style="flex:1"><b>${accountName(a)}</b><small style="display:block;opacity:.7">${accountMeta(a)}</small></span>
      ${String(a.id) === accSelId ? '✓' : ''}
    </div>`).join('') || '<div class="accdd-item">No accounts</div>';
}
function accDDToggle(){
  const list = document.getElementById('accDDList');
  list.style.display = list.style.display === 'block' ? 'none' : 'block';
}
function accPick(id){
  accSelId = String(id);
  localStorage.setItem('publisherAccountId', accSelId);
  document.getElementById('accDDList').style.display = 'none';
  renderAccDD();
  applyGroupFilter();
  document.dispatchEvent(new CustomEvent('publisher:account-changed', { detail: { accountId: accSelId } }));
  reloadPublisherGroupLists();
}
document.addEventListener('click', e => {
  const dd = document.getElementById('accDD');
  const list = document.getElementById('accDDList');
  if (dd && list && !dd.contains(e.target)) list.style.display = 'none';
});

/* ===== 初始化 ===== */
async function initAccountStep(){
  try {
    const [accs, groups] = await Promise.all([
      (await fetch('/accounts')).json(),
      (await fetch('/groups')).json(),
    ]);
    accStepList = accs.filter(isPublisherAccountSelectable);
    accIdMap = {}; accGidMap = {};
    groups.forEach(g => {
      const linked = (g.accounts || []).map(String);
      accIdMap[String(g.id)] = linked;
      const gid = g.gid || ((g.url || '').match(/groups\/(\d+)/) || [])[1] || '';
      if (gid && !accGidMap[gid]) accGidMap[gid] = linked;
    });

    if (!document.getElementById('accDDBtn')) return;
    const active = accs.find(a => a.active);
    const remembered = localStorage.getItem('publisherAccountId');
    if (!accSelId || !accStepList.some(a => String(a.id) === accSelId)) {
      accSelId = (remembered && accStepList.some(a => String(a.id) === remembered))
        ? remembered
        : (active && accStepList.some(a => String(a.id) === String(active.id)))
        ? String(active.id)
        : (accStepList[0] ? String(accStepList[0].id) : '');
    }
    renderAccDD();
    applyGroupFilter();
    await reloadPublisherGroupLists();
    document.dispatchEvent(new CustomEvent('publisher:account-changed', { detail: { accountId: accSelId } }));
    enhanceGroupRows();
  } catch (e) { console.log('⚠️ account-step init error:', e.message); }
}

/* ===== 按账户过滤群 ===== */
function applyGroupFilter(){
  const accId = accSelId;
  const selectedList = window.publisherGroupListState?.current;
  const selectedGroupIds = selectedList ? new Set((selectedList.groupIds || []).map(String)) : null;
  let visible = 0;
  document.querySelectorAll('.gchk').forEach(c => {
    const row = rowOf(c);
    const linked = accIdMap[String(c.dataset.groupId || '')] || accIdMap[String(c.value)] || accGidMap[rowGid(row)] || [];
    const groupId = String(c.dataset.groupId || '');
    const show = selectedGroupIds ? selectedGroupIds.has(groupId) : (!accId || linked.includes(accId));
    row.style.display = show ? '' : 'none';
    if (!show && c.checked) c.checked = false;
    if (show) visible++;
  });

  let hint = document.getElementById('accFilterHint');
  if (!hint) {
    hint = document.createElement('div');
    hint.id = 'accFilterHint';
    hint.style.cssText = 'padding:16px;text-align:center;opacity:.7;font-size:13.5px;line-height:1.7;display:none';
    const grpBox = document.getElementById('groups');
    if (grpBox) grpBox.parentNode.insertBefore(hint, grpBox.nextSibling);
  }
  hint.style.display = selectedGroupIds || visible ? 'none' : 'block';
  hint.className = 'empty-state';
  hint.innerHTML = '<strong>' + icon('info', 16) + ' No groups are linked to this account.</strong>' +
    '<span>Link a group before publishing this post.</span>' +
    '<div class="empty-state-actions"><button type="button" class="secondary-btn" onclick="goPage(\'groups.html\')">' + icon('link', 13) + ' Manage Account Links</button>' +
    '<button type="button" class="secondary-btn" onclick="accDDToggle()">' + icon('user', 13) + ' Change Account</button></div>';

  if (typeof window.applyPublisherGroupPagination === 'function') window.applyPublisherGroupPagination(true);
  if (typeof syncSelectAll === 'function') syncSelectAll();
}

/* ===== 行交互：点行打勾 / Ctrl+Click 链接开群 ===== */
function enhanceGroupRows(){
  document.querySelectorAll('.gchk').forEach(c => {
    const row = rowOf(c);
    if (!row || row.dataset.enhanced) return;
    row.dataset.enhanced = '1';
    row.style.cursor = 'pointer';
    row.title = 'Click = check/uncheck';

    const urlEl = row.querySelector('a[href*="groups/"]') || row.querySelector('small');
    if (urlEl) {
      const href = (urlEl.getAttribute && urlEl.getAttribute('href')) || (urlEl.textContent.match(/https?:\/\/\S+/) || [''])[0];
      const m = (href || '').match(/groups\/(\d+)/);
      if (m) row.dataset.fbgid = m[1];
      if (m) urlEl.textContent = '#' + m[1];
      urlEl.style.cssText = 'cursor:default;opacity:.6;font-size:15px;flex:0 1 auto;min-width:0;' +
        'margin-left:auto;max-width:50%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
      urlEl.title = (href || '') + '  (Ctrl+Click to open)';
      urlEl.addEventListener('click', e => {
        e.preventDefault(); e.stopPropagation();
        if (e.ctrlKey && href) window.open(href, '_blank');
      });
    }

    row.addEventListener('click', e => {
      if (e.target === c) return;
      if (e.target.closest('a,button,input,small')) return;
      c.checked = !c.checked;
      c.dispatchEvent(new Event('change', { bubbles: true }));
    });
  });
}

/* ===== 挂钩 app.js ===== */
if (typeof renderGroups === 'function') {
  const _rg = renderGroups;
  renderGroups = function(...args){
    const r = _rg(...args);
    applyGroupFilter();
    enhanceGroupRows();
    return r;
  };
}
if (typeof toggleAll === 'function') {
  toggleAll = function(checked){
    document.querySelectorAll('.gchk').forEach(c => {
      const row = rowOf(c);
      if (!row || row.style.display === 'none' || row.dataset.publisherSearchMatch === 'false') { c.checked = false; return; }
      c.checked = checked;
    });
    if (typeof syncSelectAll === 'function') syncSelectAll();
    if (typeof updatePublisherUI === 'function') updatePublisherUI();
  };
}

window.mountAccountStep = initAccountStep;

(function wait(){
  if (typeof renderGroups === 'function' && document.getElementById('accDDBtn')) initAccountStep();
  else setTimeout(wait, 100);
})();

/* ===== 发布守卫：确认目标账号已配置 Account Window，再交给服务器发布 ===== */
let pubGuardBusy = false, pubGuardSkip = false;
document.addEventListener('click', async e => {
  const btn = e.target.closest ? e.target.closest('#publishBtn') : null;
  if (!btn || pubGuardSkip) return;
  if (!document.getElementById('accDDBtn')) return;      // 只在 Group Post 页生效
  e.preventDefault();
  e.stopImmediatePropagation();                          // 先拦住 app.js 的发布
  if (pubGuardBusy) return;
  pubGuardBusy = true;
  try {
    const sel = accSelId;
    if (!sel) throw new Error('Please select an account first (Step 1)');

    const windowsResponse = await fetch('/account-windows');
    const windowsPayload = await windowsResponse.json();
    const accountWindow = Array.isArray(windowsPayload?.windows)
      ? windowsPayload.windows.find(item => String(item.accountId) === String(sel))
      : null;
    if (!windowsResponse.ok || !accountWindow || accountWindow.enabled === false || accountWindow.profileConfigured !== true) {
      throw new Error('Configure and enable this account\'s Account Window before publishing.');
    }

    // The server opens or reuses the selected account's Window primary page.
    showToast('Account Window ready. Starting publish...', 'ok');
    pubGuardSkip = true;
    btn.click();
  } catch (err) {
      showToast(err.message, 'err');
  } finally {
    pubGuardBusy = false;
    setTimeout(() => { pubGuardSkip = false; }, 100);
  }
}, true);

/* ===== 🧪 出口拦截：Test Mode ON → 强制不发布（无视 app.js 发什么） ===== */
(function(){
  const _fetch = window.fetch.bind(window);
  window.fetch = function(input, init){
    try {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      if (/\/facebook-post/.test(url) && init && init.body) {
        const body = JSON.parse(init.body);
        const item = [...document.querySelectorAll('.pref-item')]
          .find(el => /Test Mode/i.test(el.textContent || ''));
        const val = item && item.querySelector('.p-value');
        const testOn = val ? /ON/i.test(val.textContent || '') : false;
        if (testOn) { body.autoPost = false; body.testMode = true; }   // 🌟 刹车踩死
        if (typeof accSelId !== 'undefined' && accSelId) body.accountId = accSelId;
        init = { ...init, body: JSON.stringify(body) };
      }
    } catch (e) {}
    return _fetch(input, init);
  };
})();
