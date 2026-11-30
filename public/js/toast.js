// === public/js/toast.js（上方中间通知，10 秒自动消散） ===
// [RULE: ui.toast]
(function(){
  const st = document.getElementById('toastCss') || document.createElement('style');
  st.id = 'toastCss';
  st.textContent = `
    #toastBox { position:fixed; top:18px; left:50%; z-index:9999; display:flex; flex-direction:column; gap:10px; align-items:stretch; width:min(420px, calc(100vw - 24px)); transform:translateX(-50%); pointer-events:none; }
    .toast { min-width:0; max-width:420px; padding:12px 16px; border-radius:12px; background:var(--toast-bg, rgba(31,36,48,.92)); color:var(--toast-text, #eee);
      box-shadow:0 6px 24px rgba(0,0,0,.4); font-size:14px; line-height:1.5; display:flex; gap:10px; align-items:flex-start;
      border-left:4px solid #1877f2; cursor:pointer; pointer-events:auto; animation:toastIn .5s cubic-bezier(.2,.8,.2,1) both; }
    .toast.ok  { border-left-color:#2ecc71; }
    .toast.err { border-left-color:#ff5b5b; }
    .toast.out { animation:toastOut .7s ease forwards; pointer-events:none; }
    @keyframes toastIn { from { opacity:0; transform:translateY(-14px) scale(.98); } to { opacity:1; transform:translateY(0) scale(1); } }
    @keyframes toastOut { from { opacity:1; transform:translateY(0) scale(1); } to { opacity:0; transform:translateY(-10px) scale(.98); } }
    @media (prefers-reduced-motion: reduce) {
      .toast { animation:none; }
      .toast.out { opacity:0; transform:none; }
    }
  `;
  if (!st.parentNode) document.head.appendChild(st);
  const box = document.getElementById('toastBox') || document.createElement('div');
  box.id = 'toastBox';
  if (!box.parentNode) document.body.appendChild(box);

  function toastBackgroundWithOpacity(opacity) {
    const value = '1f2430';
    const alpha = Math.max(0.2, Math.min(1, Number(opacity) || 0.92));
    return 'rgba(' + parseInt(value.slice(0, 2), 16) + ',' + parseInt(value.slice(2, 4), 16) + ',' + parseInt(value.slice(4, 6), 16) + ',' + alpha + ')';
  }

  function readToastPreferences() {
    if (typeof window.getPrefs === 'function') return window.getPrefs();
    try { return JSON.parse(localStorage.getItem('fb_prefs') || '{}'); } catch (_) { return {}; }
  }

  window.applyToastPreferences = function(prefs) {
    const source = prefs || readToastPreferences();
    const background = toastBackgroundWithOpacity(source.toastOpacity);
    box.style.setProperty('--toast-bg', background);
    box.style.removeProperty('--toast-text');
    box.querySelectorAll('.toast').forEach(toast => {
      toast.style.backgroundColor = background;
      toast.style.removeProperty('color');
    });
  };
  window.applyToastPreferences();

  const dismiss = toast => {
    if (!toast || toast.classList.contains('out')) return;
    clearTimeout(Number(toast.dataset.toastTimer || 0));
    toast.classList.add('out');
    setTimeout(() => toast.remove(), 720);
  };

  window.showToast = function(msg, type){
    window.applyToastPreferences();
    const key = String(msg) + '|' + String(type || '');
    const existing = [...box.children].find(item => item.dataset.toastKey === key && !item.classList.contains('out'));
    if (existing) {
      existing.dataset.toastHits = String(Number(existing.dataset.toastHits || 1) + 1);
      existing.querySelector('span').textContent = msg;
      clearTimeout(Number(existing.dataset.toastTimer || 0));
      existing.dataset.toastTimer = String(setTimeout(() => dismiss(existing), 10000));
      return;
    }
    while ([...box.children].filter(item => !item.classList.contains('out')).length >= 3) {
      const oldest = [...box.children].find(item => !item.classList.contains('out'));
      if (!oldest) break;
      dismiss(oldest);
    }
    const t = document.createElement('div');
    t.className = 'toast ' + (type || '');
    t.dataset.toastKey = key;
    const iconName = type === 'ok' ? 'checkCircle' : type === 'err' ? 'xCircle' : 'info';
    t.innerHTML = icon(iconName, 16);
    const text = document.createElement('span');
    text.textContent = String(msg);
    t.appendChild(text);
    t.onclick = () => dismiss(t);     // 点击提前关闭
    box.appendChild(t);
    t.dataset.toastTimer = String(setTimeout(() => dismiss(t), 10000)); // 10 秒自动消散
  };
})();
