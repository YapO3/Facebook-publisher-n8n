// === public/js/auto-grow.js ===
(function(){
  function resize(el){
    if (!el) return;
    const targetHeight = Math.max(el.scrollHeight, 120) + 'px';
    if (el.style.height === targetHeight) return;
    el.style.height = 'auto';
    el.style.height = targetHeight;
  }

  window.autoGrowTextarea = resize;

  function scan(){
    document.querySelectorAll('textarea[data-auto-grow]').forEach(resize);
  }

  document.addEventListener('input', event => {
    if (event.target && event.target.matches('textarea[data-auto-grow]')) resize(event.target);
  });

  scan();
  if (document.body) {
    new MutationObserver(scan).observe(document.body, { childList:true, subtree:true });
  }
})();
