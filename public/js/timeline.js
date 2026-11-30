// === public/js/timeline.js（横向 v6 · 错误显形） ===
let tlFilterMode = 'all';
function setTlFilter(mode){
  tlFilterMode = mode;
  document.querySelectorAll('#tlFilterBar [data-f]').forEach(function(b){
    b.classList.toggle('on', b.dataset.f === mode);
  });
  if (mode === 'range') openCal('tl', 'tlRangeBtn'); else closeCal('tl');
  if (typeof tlUpdateLabel === 'function') tlUpdateLabel();
  renderTimeline();
}
function tlPass(s){
  const p = (typeof calState !== 'undefined') ? calState.tl.pick : null;
  if (!p || tlFilterMode !== 'range' || !p.a) return true;
  const lo = Math.min(p.a, p.b || p.a), hi = Math.max(p.a, p.b || p.a) + 86399999;
  return s.runAt >= lo && s.runAt <= hi;
}

function renderTimeline(){
  const el = document.getElementById('tlList'); if (!el) return;
  if (typeof timelineLoadError !== 'undefined' && timelineLoadError) {
    el.innerHTML = loadErrorHtml('Timeline', 'retryTimeline');
    return;
  }
  try {
    const items = (typeof schedCache !== 'undefined' ? schedCache : []).filter(tlPass).sort((a, b) => a.runAt - b.runAt);
    document.getElementById('tlCount').textContent = items.length;
    const now = Date.now();

    const groups = [];
    items.forEach(function(s){
      const t = new Date(s.runAt);
      const k = t.toDateString() + '|' + t.getHours() + ':' + t.getMinutes();
      const g = groups.find(x => x.key === k);
      if (g) g.items.push(s); else groups.push({ key: k, items: [s] });
    });

    const card = function(s){
      const d = (typeof draftCache !== 'undefined') ? draftCache.find(x => String(x.id) === String(s.draftId)) : null;
      const isMp = d && d.mode === 'marketplace';
      const stTxt = {
        running: icon('refresh', 10) + ' posting now',
        done:    icon('checkSquare', 10) + ' posted',
        failed:  icon('xCircle', 10) + ' failed',
        stopped: icon('ban', 10) + ' stopped'
      }[s.status];
      let what = '';
      if (d && isMp) what = icon('cart', 10) + ' Listing' + (d.extra && d.extra.price ? ' · RM' + esc(String(d.extra.price)) : '');
      else if (d) what = icon('users', 10) + ' ' + d.groups.length + ' group' + (d.groups.length === 1 ? '' : 's');
      const statusLine = s.status === 'pending'
        ? '<b data-cd="' + s.id + '" style="color:#1877f2">' + icon('clock', 10) + cdText(s.runAt - now) + '</b>'
        : stTxt;
      const openAction = typeof openScheduledSchedule === 'function'
        ? 'openScheduledSchedule(' + s.id + ')'
        : 'openDraft(' + s.draftId + ', true)';
      return '<div role="button" tabindex="0" style="border:1px solid rgba(128,128,128,.25);border-radius:8px;padding:6px 8px;background:rgba(128,128,128,.06);cursor:pointer" onclick="' + openAction + '" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();' + openAction + '}" title="View (read-only)">' +
        '<b style="display:block;font-size:11px;line-height:1.3;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(d ? d.name : '(draft deleted)') + '</b>' +
        (what ? '<small style="opacity:.7;display:block;margin-top:2px;font-size:10px">' + what + '</small>' : '') +
        '<small style="display:block;margin-top:2px;font-size:10px">' + statusLine + '</small></div>';
    };

    const node = function(g){
      const t = new Date(g.items[0].runAt);
      const hm = t.toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' });
      const ds = t.getDate() + ' ' + MONTHS_EN[t.getMonth()];
      const dots = g.items.map(function(s){
        const dot = { pending:icon('clock',10), running:icon('refresh',10), done:icon('checkSquare',10), failed:icon('x',10), stopped:icon('ban',10) }[s.status] || icon('clock',10);
        const bg  = { pending:'#1877f2', running:'#17a2b8', done:'#28a745', failed:'#d9534f', stopped:'#666' }[s.status] || '#666';
        return '<span style="width:18px;height:18px;border-radius:50%;background:' + bg + ';color:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 2px rgba(128,128,128,.15)">' + dot + '</span>';
      }).join('');
      return '<div style="flex:0 0 180px;width:180px">' +
        '<div style="text-align:center;font-weight:700;font-size:12px">' + hm + (g.items.length > 1 ? ' <small style="opacity:.6;font-size:9px">×' + g.items.length + '</small>' : '') + '</div>' +
        '<div style="text-align:center;font-size:9px;opacity:.6">' + ds + '</div>' +
        '<div style="height:24px;display:flex;align-items:center;justify-content:center;gap:3px">' + dots + '</div>' +
        '<div style="display:flex;flex-direction:column;gap:6px;margin:8px 6px 0">' + g.items.map(card).join('') + '</div></div>';
    };

    const nowNode = '<div id="tlNow" style="flex:0 0 70px;width:70px">' +
      '<div style="text-align:center;font-weight:800;font-size:11px;color:#d9534f">NOW</div>' +
      '<div style="text-align:center;font-size:9px;opacity:.6">' + new Date().toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' }) + '</div>' +
      '<div style="height:24px;display:flex;align-items:center;justify-content:center">' +
      '<span class="tl-pulse" style="width:13px;height:13px;border-radius:50%;background:#d9534f"></span></div></div>';

    const idx = groups.findIndex(function(g){ return g.items[0].runAt > now; });
    const before = idx === -1 ? groups : groups.slice(0, idx);
    const after  = idx === -1 ? [] : groups.slice(idx);

    el.innerHTML = '<div id="tlScroll" style="overflow-x:auto;width:100%;min-width:0;cursor:grab;position:relative">' +
      '<div style="display:flex;align-items:flex-start;width:max-content;position:relative;padding:10px 16px 8px">' +
      '<div style="position:absolute;left:0;right:0;top:47px;height:2px;background:linear-gradient(90deg,rgba(40,167,69,.45),rgba(217,83,79,.6),rgba(24,119,242,.5))"></div>' +
      before.map(node).join('') + nowNode + after.map(node).join('') +
      '</div></div>';

    const sc = document.getElementById('tlScroll');
    const mk = document.getElementById('tlNow');
    if (sc && mk) sc.scrollLeft = Math.max(0, mk.offsetLeft - sc.clientWidth / 2);
  } catch (e) {
    console.error('❌ renderTimeline failed:', e);
    el.innerHTML = '<div role="alert" style="padding:20px;text-align:center;color:#d9534f;opacity:.85">' + icon('warn', 16) + ' Timeline render error — see console</div>';
  }
}

function tlScrollBy(d){
  const sc = document.getElementById('tlScroll');
  if (sc) sc.scrollBy({ left: d, behavior: 'smooth' });
}

/* 滚轮横滚 */
(function tlWheel(){
  document.addEventListener('wheel', function(e){
    const sc = document.getElementById('tlScroll');
    if (!sc || !sc.contains(e.target)) return;
    if (Math.abs(e.deltaY) >= Math.abs(e.deltaX)) { e.preventDefault(); sc.scrollLeft += e.deltaY; }
  }, { passive: false });
})();

/* 拖拽滚动 */
(function tlDrag(){
  let down = false, startX = 0, startL = 0;
  document.addEventListener('pointerdown', function(e){
    const sc = document.getElementById('tlScroll'); if (!sc || !sc.contains(e.target)) return;
    if (e.target.closest('button')) return;
    down = true; startX = e.clientX; startL = sc.scrollLeft;
  });
  document.addEventListener('pointermove', function(e){
    if (!down) return;
    const sc = document.getElementById('tlScroll'); if (!sc) return;
    sc.scrollLeft = startL - (e.clientX - startX);
  });
  document.addEventListener('pointerup', function(){ down = false; });
})();

/* NOW 脉冲 */
(function tlAnim(){
  if (document.getElementById('tlAnimStyle')) return;
  const s = document.createElement('style');
  s.id = 'tlAnimStyle';
  s.textContent = '@keyframes tlPulse{0%{box-shadow:0 0 0 0 rgba(217,83,79,.5)}100%{box-shadow:0 0 0 14px rgba(217,83,79,0)}}.tl-pulse{animation:tlPulse 1.5s infinite}';
  document.head.appendChild(s);
})();
