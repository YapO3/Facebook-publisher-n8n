// [RULE: standalone.navigation]
// Keep the standalone copy limited to Schedule Post and its settings surface.
(function standaloneNavigation() {
  'use strict';

  const PAGE_INFO = Object.freeze({
    'schedule-post.html': { title: 'Schedule Post' },
    'tiktok-settings.html': { title: 'Schedule Post Settings' }
  });

  function currentFile() {
    return (location.pathname.split('/').pop() || 'schedule-post.html').toLowerCase();
  }

  function apply() {
    const file = currentFile();
    const info = PAGE_INFO[file];
    if (info) document.title = info.title + ' · FB Publisher SnapPost Ver';
    document.querySelectorAll('.side-nav [data-nav-url]').forEach(item => {
      const target = String(item.dataset.navUrl || '').split('?')[0];
      const selected = target === file || (file === 'tiktok-settings.html' && target === 'schedule-post.html');
      item.classList.toggle('active', selected);
      if (selected) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
      item.title = item.getAttribute('aria-label') || item.textContent.trim();
    });
  }

  window.__publisherNavigationState = Object.freeze({ pageInfo: PAGE_INFO, apply });
  window.addEventListener('popstate', apply);
  window.addEventListener('hashchange', apply);
  apply();
})();
