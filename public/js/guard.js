// === public/js/guard.js（v2：刷新也走自定义弹窗） ===
let dirty = false;
document.addEventListener('input', e => {
  if (e.target.closest && (e.target.closest('#marketCard') || e.target.closest('#editor'))) dirty = true;
}, true);

// 关浏览器/刷新时原生警告（只兜底“关标签页”，键盘刷新被下面拦截）
window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

/* 🌟 拦截 F5 / Ctrl+R / Ctrl+F5 → 弹自定义好看弹窗 */
document.addEventListener('keydown', e => {
  const isReload = e.key === 'F5' || ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 'r');
  if (!isReload || !dirty) return;          // 没内容时照常秒刷
  e.preventDefault();                       // 阻止原生刷新（原生弹窗就不会出现）
  if (typeof showConfirm === 'function') {
    showConfirm({ icon:'refresh', title:'Reload this page?', msg:'Unpublished content will be lost.', yesText:'Reload', onYes: () => {
      dirty = false;
      location.reload();
    }});
  }
}, true);

window.goPage = function goPage(url){
  const navigate = () => {
    if (typeof window.__navigateShell === 'function' && window.__navigateShell(url)) return;
    location.href = url;
  };
  if (dirty && typeof showConfirm === 'function') {
    showConfirm({ icon:'warn', title:'Leave this page?', msg:'Unpublished content will be lost.', yesText:'Leave', onYes: () => {
      dirty = false;
      navigate();
    }});
  } else {
    navigate();
  }
}
