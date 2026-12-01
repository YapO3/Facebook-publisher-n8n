/* Keep the primary Schedule Post surface available before async page scripts finish loading. */
window.goPage = window.goPage || function (url) {
  if (typeof window.__navigateShell === 'function' && window.__navigateShell(url)) return;
  window.location.href = url;
};

// [RULE: ui.navigation-performance]
// Load independent page components concurrently, then preserve dependency order for scripts.
/* ===== 组件加载器（带防缓存 + 每页自定义脚本） ===== */
(async function () {
  const V = Date.now();
  const bust = u => u + (u.includes('?') ? '&' : '?') + 'v=' + V;
  const showLoadError = (message) => {
    let status = document.getElementById('loaderError');
    if (!status) {
      status = document.createElement('div');
      status.id = 'loaderError';
      status.className = 'loader-error';
      status.setAttribute('role', 'alert');
      const main = document.querySelector('main') || document.body;
      main.insertBefore(status, main.firstChild);
    }
    status.textContent = message;
  };
  const load = async (url) => {
    const response = await fetch(bust(url));
    if (!response.ok) throw new Error('HTTP ' + response.status);
    return response.text();
  };

  const loadedScripts = window.__publisherLoadedScripts || new Set();
  window.__publisherLoadedScripts = loadedScripts;
  window.__loadPublisherScript = async (source, options = {}) => {
    const key = String(source || '').split('?')[0];
    if (!key || (loadedScripts.has(key) && !options.force)) return true;
    return new Promise(resolve => {
      const script = document.createElement('script');
      const route = options.route ? '&route=' + encodeURIComponent(options.route) : '';
      script.src = bust(key) + route;
      script.onload = () => { loadedScripts.add(key); resolve(true); };
      script.onerror = () => { showLoadError('Unable to load page script: ' + key); resolve(false); };
      document.body.appendChild(script);
    });
  };

  const fill = async (slotId, list) => {
    const slot = document.getElementById(slotId);
    if (!slot || !list) return;
    const urls = list.split(/\s+/).filter(Boolean);
    const chunks = await Promise.all(urls.map(async u => {
      try { return await load(u); }
      catch (error) { showLoadError('Unable to load page component: ' + u); return ''; }
    }));
    slot.insertAdjacentHTML('beforeend', chunks.join(''));
  };

  await Promise.all([
    fill('slot-sidebar', document.body.dataset.sidebar),
    fill('slot-top', document.body.dataset.top),
    fill('slot-cards', document.body.dataset.cards),
    fill('slot-modals', document.body.dataset.modals)
  ]);

  const scripts = (document.body.dataset.scripts ||
    'js/emoji.js js/app.js js/dictionary.js js/marketplace.js js/guard.js js/theme.js')
    .split(/\s+/).filter(Boolean);

      if (!scripts.includes('js/icons.js')) scripts.unshift('js/icons.js');
      const iconsIndex = scripts.indexOf('js/icons.js');
      if (!scripts.includes('js/navigation.js')) scripts.splice(iconsIndex + 1, 0, 'js/navigation.js');
      
  for (const s of scripts) {
    await window.__loadPublisherScript(s);
  }
  await window.__loadPublisherScript('js/shell-router.js');
})();

