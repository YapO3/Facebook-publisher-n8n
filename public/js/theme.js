// === public/js/theme.js ===
const THEME_KEY = 'fb_theme';   // 🌟 全站统一只用这一个键

// [RULE: ui.off]
// Use the server's existing graceful shutdown endpoint so the worker and its
// scoped browser processes are closed without navigating to a 404 page.
function stopControlServer(button){
  let modal = document.getElementById('offConfirmModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'offConfirmModal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.innerHTML = '<div class="modal-box off-confirm-box">' +
      '<div id="offConfirmIcon" class="off-confirm-icon"></div>' +
      '<b id="offConfirmTitle">Turn off the system?</b>' +
      '<small id="offConfirmMsg">The worker and browser automation will be closed.</small>' +
      '<div class="off-confirm-actions"><button id="offConfirmYes" type="button"></button><button id="offConfirmCancel" type="button">Cancel</button></div>' +
      '</div>';
    document.body.appendChild(modal);
    modal.querySelector('#offConfirmCancel').onclick = () => { modal.style.display = 'none'; };
  }
  const yes = modal.querySelector('#offConfirmYes');
  const cancel = modal.querySelector('#offConfirmCancel');
  modal.querySelector('#offConfirmIcon').innerHTML = icon('power', 46);
  modal.querySelector('#offConfirmTitle').textContent = 'Turn off the system?';
  modal.querySelector('#offConfirmMsg').textContent = 'The worker and browser automation will be closed.';
  yes.innerHTML = icon('power', 15) + ' Turn Off';
  yes.style.background = '#d9534f';
  yes.disabled = false;
  cancel.disabled = false;
  modal.style.display = 'flex';
  yes.onclick = () => {
    yes.disabled = true;
    cancel.disabled = true;
    modal.querySelector('#offConfirmIcon').innerHTML = icon('refresh', 46);
    modal.querySelector('#offConfirmIcon').firstElementChild.classList.add('is-restarting');
    modal.querySelector('#offConfirmTitle').textContent = 'Turning off system…';
    modal.querySelector('#offConfirmMsg').textContent = 'Please wait while the worker is shutting down.';
    yes.innerHTML = 'Closing…';
    setTimeout(() => {
      fetch('/shutdown', { method: 'GET', keepalive: true })
        .catch(() => {})
        .finally(() => { document.body.innerHTML = '<div style="padding:40px;font:16px system-ui">Worker is off.</div>'; });
    }, 5000);
  };
}

function applyTheme(t){
  const isLight = t === 'light';
  document.documentElement.setAttribute('data-theme', isLight ? 'light' : 'dark');
  document.documentElement.style.colorScheme = isLight ? 'light' : 'dark';
  document.body.classList.toggle('light', isLight);
  document.body.classList.toggle('dark', !isLight);
  localStorage.setItem(THEME_KEY, t);

  // 顶栏切换按钮（如果有）
  const b = document.getElementById('themeBtn');
  if (b) b.innerHTML = icon(t === 'light' ? 'moon' : 'sun', 16);

  // Settings 页的 Dark / Light 按钮高亮（如果有）
  const d = document.getElementById('themeDarkBtn');
  const l = document.getElementById('themeLightBtn');
  if (d) d.classList.toggle('active', t === 'dark');
  if (l) l.classList.toggle('active', t === 'light');
}

function toggleTheme(){ applyTheme((localStorage.getItem(THEME_KEY) || 'light') === 'dark' ? 'light' : 'dark'); }
function setTheme(t){ applyTheme(t); }      // 别名：兼容旧调用
function setThemeAll(t){ applyTheme(t); }   // 别名：Settings 页 onclick 在用

// 每个页面加载时立即应用已保存的主题
applyTheme(localStorage.getItem(THEME_KEY) || 'light');

/* ===== 🔠 全局 UI 缩放（自由调整整个系统大小） ===== */
function uiScaleGet(){ return parseInt(localStorage.getItem('uiScale') || '100', 10); }
function uiScaleApply(v){
  document.body.style.zoom = v / 100;
  document.documentElement.style.setProperty('--zoomInv', (100 / v).toFixed(4));  // 🌟 高度补偿系数
  const el = document.getElementById('uiScaleVal'); if (el) el.textContent = v + '%';
  const rg = document.getElementById('uiScaleRange'); if (rg) rg.value = v;
}
function uiScaleSet(v){
  v = Math.min(140, Math.max(90, parseInt(v, 10) || 100));
  localStorage.setItem('uiScale', String(v));
  uiScaleApply(v);
}
function uiScaleBy(d){ uiScaleSet(uiScaleGet() + d); }
(function(){ uiScaleApply(uiScaleGet()); })();

/* ===== 👤 Switch 下拉显示当前账户 ===== */
(function fixSwitch(){
  function run(){
    const sel = document.querySelector('#slot-top select, header select, .topbar select');
    if (!sel) return setTimeout(run, 800);
    fetch('/accounts').then(r => r.json()).then(list => {
      const cur = list.find(a => a.active) || list.find(a => a.current);
      if (!cur) return;
      const ph = sel.querySelector('option[value=""]') || sel.options[0];
      if (ph) ph.innerHTML = icon('user', 14) + ' ' + esc(cur.name);
    }).catch(() => {});
  }
  run();
})();

/* ===== Sidebar rail ===== */
function toggleRail(){
  const isRail = !document.body.classList.contains('rail');
  document.body.classList.toggle('rail', isRail);
  document.documentElement.classList.toggle('rail-preload', isRail);
  localStorage.setItem('fb_rail', isRail ? '1' : '0');
}
(function applySavedRail(){
  const isRail = localStorage.getItem('fb_rail') === '1';
  document.body.classList.toggle('rail', isRail);
  document.documentElement.classList.toggle('rail-preload', isRail);
})();

/* ===== ⌘K 全局搜索 ===== */
(function palette(){
  let box;
  // [RULE: ui.navigation-ia] Keep global page search aligned with the visible Navigator.
  const PAGES = [
    ['calendar', 'Schedule Post', 'schedule-post.html'],
    ['user', 'Account Setup', 'accounts_setup.html'],
    ['folder', 'Content Library', 'content-library.html'],
    ['pencil', 'Posting', 'publisher.html'],
    ['globe', 'Social Post', 'social-publisher.html'],
    ['calendar', 'Scheduled', 'schedule.html'],
    ['clock', 'History', 'history.html'],
    ['board', 'Insights', 'report.html'],
    ['users', 'Auto Join Groups', 'auto-join-groups.html']
  ];
  function build(){
    if (box) return box;
    box = document.createElement('div');
    box.id = 'cmdk';
    box.style.cssText = 'display:none;position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:700;align-items:flex-start;justify-content:center;padding-top:12vh';
    box.innerHTML = '<div class="modal-box" style="width:560px;max-width:94%;overflow:hidden">' +
      '<input id="cmdkIn" placeholder="Search pages, drafts, actions… (Esc close)" aria-label="Global search" style="width:100%;padding:14px 16px;border:none;outline:none;background:transparent;color:inherit;font-size:15px;border-bottom:1px solid rgba(128,128,128,.3)">' +
      '<div id="cmdkList" style="max-height:320px;overflow-y:auto;padding:6px"></div></div>';
    document.body.appendChild(box);
    document.getElementById('cmdkIn').addEventListener('input', renderCmdk);
    box.addEventListener('mousedown', e => { if (e.target === box) hideCmdk(); });
    return box;
  }
  function items(q){
    q = (q || '').toLowerCase();
    const pages = PAGES.filter(p => p[1].toLowerCase().includes(q)).map(p => ({ i: p[0], t: p[1], run: () => typeof goPage === 'function' ? goPage(p[2]) : (location.href = p[2]) }));
    let drafts = [];
    if (typeof draftCache !== 'undefined') drafts = draftCache.filter(d => (d.name || '').toLowerCase().includes(q)).slice(0, 6)
      .map(d => ({ i: 'pencil', t: d.name, run: () => { location.href = 'schedule.html'; setTimeout(() => typeof openDraft === 'function' && openDraft(d.id), 700); } }));
    const acts = [];
    if ('toggle theme'.includes(q)) acts.push({ i: 'sun', t: 'Toggle theme', run: () => typeof toggleTheme === 'function' && toggleTheme() });
    return pages.concat(drafts, acts);
  }
  function renderCmdk(){
    const q = document.getElementById('cmdkIn').value;
    window._cmdkItems = items(q);
    document.getElementById('cmdkList').innerHTML = window._cmdkItems.map((it, i) =>
      '<div style="padding:10px 14px;border-radius:10px;cursor:pointer;font-size:14px;display:flex;align-items:center;gap:8px" onmouseover="this.style.background=\'rgba(24,119,242,.15)\'" onmouseout="this.style.background=\'\'" onclick="cmdkPick(' + i + ')">' + icon(it.i || 'info', 15) + '<span>' + esc(it.t) + '</span></div>'
    ).join('') || '<div style="padding:16px;text-align:center;opacity:.5">No results</div>';
  }
  window.cmdkPick = i => { const it = (window._cmdkItems || [])[i]; hideCmdk(); if (it) it.run(); };
  window.showCmdk = () => { build(); box.style.display = 'flex'; document.getElementById('cmdkIn').value = ''; renderCmdk(); document.getElementById('cmdkIn').focus(); };
  window.hideCmdk = () => { if (box) box.style.display = 'none'; };
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (e.shiftKey) { showCmdk(); return; }
      const ds = document.getElementById('draftSearch');
      if (ds) ds.focus(); else showCmdk();
    }
    if (e.key === 'Escape') hideCmdk();
  });
})();

/* ===== 💬 截断文字自动 tooltip ===== */
document.addEventListener('mouseover', function(e){
  const el = e.target.closest('b, small, span');
  if (!el || el.title || el.children.length) return;
  if (el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 2) el.title = el.textContent.trim();
});

/* ===== 🧹 顶栏：主题钮图标化 ===== */
(function topbarCleanup(){
  let tries = 0;
  function run(){
    const top = document.getElementById('slot-top') || document.querySelector('.topbar');
    if (!top) { if (tries++ < 20) setTimeout(run, 400); return; }
    const tb = top.querySelector('#themeBtn');
    if (tb && !tb.dataset.fixed) {
      tb.dataset.fixed = '1';
      tb.title = 'Toggle light / dark theme';
      tb.setAttribute('aria-label', 'Toggle theme');
      const paint = () => { tb.innerHTML = document.body.classList.contains('light') ? icon('moon', 16) : icon('sun', 16); };
      paint();
      tb.addEventListener('click', () => setTimeout(paint, 60));
    }
  }
  run();
})();

