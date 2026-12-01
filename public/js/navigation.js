// [RULE: ui.navigation-ia]
// Keep module navigation, legacy URL compatibility and tab state in one shared controller.
(function navigationController() {
  'use strict';

  // [RULE: ui.navigation-ia]
  // Keep the retained page surfaces visible in the shared sidebar. Legacy pages
  // remain directly routable for compatibility but are not exposed as active navigation.
  const NAVIGATION_POLICY = Object.freeze({
    visible: Object.freeze([
      'schedule-post.html', 'accounts_setup.html', 'content-library.html', 'publisher.html',
      'social-publisher.html', 'schedule.html', 'history.html', 'report.html', 'auto-join-groups.html'
    ]),
    unused: Object.freeze([
      'index.html', 'marketplace.html', 'drafts.html', 'tiktok-post.html', 'tiktok-settings.html',
      'marketplace-insights.html', 'compare-data.html', 'plan-publish-data.html', 'accounts.html',
      'account-windows.html', 'groups.html', 'list.html', 'poster-store.html', 'poster-generator.html', 'settings.html'
    ])
  });

  const PRIMARY_NAV_COPY = Object.freeze({
    en: Object.freeze({ schedule: 'Schedule' }),
    ms: Object.freeze({ schedule: 'Jadual' }),
    zh: Object.freeze({ schedule: '日程' })
  });

  // [RULE: ui.sidebar-addition-auto-join]
  // Auto Join remains a visible Advanced Tools entry and direct-routable page.

  const TAB_CONFIG = {
    'create-post': [
      { id: 'group', label: 'Group Post', url: 'publisher.html', icon: 'pencil' },
      { id: 'marketplace', label: 'Marketplace Post', url: 'marketplace.html', icon: 'cart' }
    ],
    'history-insights': [
      { id: 'history', label: 'History', url: 'history.html', icon: 'clock' },
      { id: 'insights', label: 'Insights', url: 'report.html', icon: 'board' },
      { id: 'marketplace-insights', label: 'Marketplace Insights', url: 'marketplace-insights.html', icon: 'board' },
      { id: 'plan-data', label: 'Plan Data', url: 'plan-publish-data.html', icon: 'board' }
    ],
    manage: [
      { id: 'accounts', label: 'Accounts', url: 'accounts.html', icon: 'user' },
      { id: 'groups', label: 'Groups', url: 'groups.html', icon: 'users' }
    ],
    settings: [
      { id: 'safety', label: 'Safety', url: 'settings.html', icon: 'lock' },
      { id: 'appearance', label: 'Appearance', url: 'settings.html', icon: 'sun' },
      { id: 'business', label: 'Business', url: 'settings.html', icon: 'image' }
    ]
  };

  const PAGE_INFO = {
    'index.html': { module: 'overview', tab: 'overview', title: 'Dashboard' },
    'publisher.html': { module: 'create-post', tab: 'group', title: 'Group Publishing' },
    'marketplace.html': { module: 'create-post', tab: 'marketplace', title: 'Marketplace Publishing' },
    'drafts.html': { module: 'queue', tab: 'drafts', title: 'Drafts' },
    'schedule.html': { module: 'queue', tab: 'scheduled', title: 'Scheduled Posts' },
    'schedule-post.html': { module: 'queue', tab: 'schedule-post', title: 'Schedule Post' },
    'tiktok-post.html': { module: 'queue', tab: 'schedule-post', title: 'Schedule Post' },
    'tiktok-settings.html': { module: 'queue', tab: 'schedule-post', title: 'Schedule Post Settings' },
    'history.html': { module: 'history-insights', tab: 'history', title: 'Publication History' },
    'report.html': { module: 'history-insights', tab: 'insights', title: 'Performance Report' },
    'marketplace-insights.html': { module: 'history-insights', tab: 'marketplace-insights', title: 'Marketplace Performance' },
    'compare-data.html': { module: 'history-insights', tab: 'insights', title: 'Data Comparison' },
    'plan-publish-data.html': { module: 'history-insights', tab: 'plan-data', title: 'Publishing Plan Data' },
    'accounts.html': { module: 'manage', tab: 'accounts', title: 'Account Management' },
    'accounts_setup.html': { module: 'account-setup', tab: 'accounts-setup', title: 'Account Setup' },
    'account-windows.html': { module: 'manage', tab: 'account-windows', title: 'Account Windows' },
    'groups.html': { module: 'manage', tab: 'groups', title: 'Group Management' },
    'content-library.html': { module: 'content-library', tab: 'content-library', title: 'Content Library' },
    'social-publisher.html': { module: 'social-publisher', tab: 'social-publisher', title: 'Social Post' },
    'auto-join-groups.html': { module: 'advanced-tools', tab: 'auto-join', title: 'Auto Join Groups' },
    'list.html': { module: 'advanced-tools', tab: 'motor-list', title: 'Motorcycle List' },
    'poster-store.html': { module: 'advanced-tools', tab: 'poster-store', title: 'Poster Store' },
    'poster-generator.html': { module: 'advanced-tools', tab: 'poster-generator', title: 'Poster Generator' },
    'settings.html': { module: 'settings', tab: 'safety', title: 'Safety Settings' }
  };

  function currentFile() {
    return (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  }

  function navigationLocale() {
    let saved = '';
    try { saved = localStorage.getItem('publisherLanguage') || ''; } catch (_) {}
    const candidate = String(new URLSearchParams(location.search).get('lang') || saved || 'en').toLowerCase();
    if (candidate.startsWith('zh')) return 'zh';
    if (candidate.startsWith('ms')) return 'ms';
    return 'en';
  }

  function renderPrimaryNavigation() {
    const nav = document.querySelector('[data-primary-navigation]');
    if (!nav) return;
    const copy = PRIMARY_NAV_COPY[navigationLocale()] || PRIMARY_NAV_COPY.en;
    const file = currentFile();
    nav.querySelectorAll('[data-nav-key]').forEach(item => {
      const key = item.dataset.navKey;
      const label = item.querySelector('[data-nav-label]');
      if (label) label.textContent = copy[key] || PRIMARY_NAV_COPY.en[key] || key;
      const selected = key === 'schedule' && ['schedule-post.html', 'schedule.html', 'tiktok-post.html'].includes(file);
      item.classList.toggle('is-active', selected);
      if (selected) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
    });
    if (window.icon) nav.querySelectorAll('[data-icon]').forEach(el => {
      if (el.dataset.iconDone) return;
      el.dataset.iconDone = '1';
      el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon, 15));
    });
  }

  function readTab() {
    const requested = new URLSearchParams(location.search).get('tab');
    const info = PAGE_INFO[currentFile()];
    if (!requested) return info?.tab || '';
    if (info?.module === 'settings' && TAB_CONFIG.settings.some(item => item.id === requested)) return requested;
    if (requested === info?.tab) return requested;
    return info?.tab || '';
  }

  function normalizeTabUrl() {
    const requested = new URLSearchParams(location.search).get('tab');
    const canonical = readTab();
    if (!requested || !canonical || requested === canonical) return;
    const url = new URL(location.href);
    url.searchParams.set('tab', canonical);
    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  }

  function isCurrentItem(item) {
    const info = PAGE_INFO[currentFile()];
    if (item.dataset.navModule) return item.dataset.navModule === info?.module;
    const target = String(item.dataset.navUrl || '').split('?')[0];
    const samePage = target === currentFile()
      || (['tiktok-post.html', 'tiktok-settings.html'].includes(currentFile()) && target === 'schedule-post.html')
      || (currentFile() === 'tiktok-settings.html' && target === 'tiktok-post.html');
    if (!samePage) return false;
    const itemTab = item.dataset.navTab;
    return !itemTab || itemTab === readTab();
  }

  function renderSidebar() {
    const nav = document.querySelector('.side-nav');
    if (!nav) return;
    const activeItems = [...nav.querySelectorAll('[data-nav-url]')].filter(isCurrentItem);
    nav.querySelectorAll('[data-nav-url]').forEach(item => {
      const selected = activeItems.includes(item);
      item.classList.toggle('active', selected);
      if (selected) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
      item.title = item.getAttribute('aria-label') || item.textContent.trim();
    });
    nav.querySelectorAll('.side-nav-collapse').forEach(item => {
      item.title = item.getAttribute('aria-label') || item.textContent.trim();
    });
  }

  function setSettingsSections() {
    if (currentFile() !== 'settings.html') return;
    const sections = [...document.querySelectorAll('.mp-section')];
    sections.forEach((section, index) => {
      if (!section.dataset.navSettingSection) section.dataset.navSettingSection = index === 2 ? 'business' : index === 3 ? 'appearance' : 'safety';
    });
    const scaleCard = [...document.querySelectorAll('.main-area .card')].find(card => card.querySelector('#uiScaleRange'));
    if (scaleCard) scaleCard.dataset.navSettingSection = 'appearance';
    const tab = ['safety', 'appearance', 'business'].includes(readTab()) ? readTab() : 'safety';
    document.querySelectorAll('[data-nav-setting-section]').forEach(section => {
      section.hidden = section.dataset.navSettingSection !== tab;
    });
    const title = document.getElementById('pageTitle');
    if (title && window.icon) title.innerHTML = icon(tab === 'business' ? 'image' : tab === 'appearance' ? 'sun' : 'lock', 18) + ' Settings · ' + tab.charAt(0).toUpperCase() + tab.slice(1);
    document.title = 'Settings · ' + tab.charAt(0).toUpperCase() + tab.slice(1) + ' · FB Publisher SnapPost Ver';
  }

  function tabHref(item) {
    const url = new URL(item.url, location.href);
    if (item.id && item.url === 'settings.html') url.searchParams.set('tab', item.id);
    else if (item.id) url.searchParams.set('tab', item.id);
    return url.pathname.split('/').pop() + (url.search || '');
  }

  function navigateTab(event, item) {
    event.preventDefault();
    const destination = tabHref(item);
    if (item.url === 'settings.html' && currentFile() === 'settings.html') {
      history.pushState({ navTab: item.id }, '', destination);
      apply();
      return false;
    }
    if (typeof window.goPage === 'function') window.goPage(destination);
    else location.href = destination;
    return false;
  }

  function renderTabs() {
    const info = PAGE_INFO[currentFile()];
    const tabs = info && TAB_CONFIG[info.module];
    const top = document.querySelector('.main-top');
    if (!tabs || !top) return;
    const existing = document.querySelector('.module-tabs');
    if (existing) {
      const selected = [...existing.querySelectorAll('[role="tab"]')].find(item => item.dataset.navTab === readTab());
      existing.querySelectorAll('[role="tab"]').forEach(item => {
        const isSelected = item === selected;
        item.classList.toggle('is-active', isSelected);
        item.setAttribute('aria-selected', String(isSelected));
        item.tabIndex = isSelected ? 0 : -1;
      });
      const panel = top.closest('main');
      if (panel && selected) panel.setAttribute('aria-labelledby', selected.id);
      return;
    }
    const list = document.createElement('div');
    list.className = 'module-tabs';
    list.setAttribute('role', 'tablist');
    list.setAttribute('aria-label', info.module.replace('-', ' ') + ' tabs');
    tabs.forEach(item => {
      const button = document.createElement('a');
      button.className = 'module-tab';
      button.href = tabHref(item);
      button.setAttribute('role', 'tab');
      button.id = 'module-tab-' + info.module + '-' + item.id;
      button.dataset.navTab = item.id;
      button.setAttribute('aria-controls', 'module-panel-' + info.module);
      button.innerHTML = '<span data-icon="' + item.icon + '"></span><span>' + item.label + '</span>';
      const selected = item.id === readTab();
      button.classList.toggle('is-active', selected);
      button.setAttribute('aria-selected', String(selected));
      button.tabIndex = selected ? 0 : -1;
      button.addEventListener('click', event => navigateTab(event, item));
      button.addEventListener('keydown', event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const all = [...list.querySelectorAll('[role="tab"]')];
        const index = all.indexOf(button);
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? all.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + all.length) % all.length;
        all[next].focus();
      });
      list.appendChild(button);
    });
    top.insertAdjacentElement('afterend', list);
    const panel = top.closest('main');
    if (panel) {
      panel.id = 'module-panel-' + info.module;
      panel.setAttribute('role', 'tabpanel');
      const selected = list.querySelector('[aria-selected="true"]');
      if (selected) panel.setAttribute('aria-labelledby', selected.id);
    }
    if (window.icon) list.querySelectorAll('[data-icon]').forEach(el => { if (!el.dataset.iconDone) { el.dataset.iconDone = '1'; el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon, 15)); } });
  }

  function apply() {
    normalizeTabUrl();
    renderPrimaryNavigation();
    renderSidebar();
    renderTabs();
    setSettingsSections();
    const info = PAGE_INFO[currentFile()];
    if (currentFile() === 'marketplace-insights.html') {
      const title = document.getElementById('pageTitle');
      if (title) title.textContent = 'Marketplace Insights';
    }
    if (info && currentFile() !== 'settings.html') document.title = info.title + ' · FB Publisher SnapPost Ver';
  }

  window.addEventListener('popstate', apply);
  window.addEventListener('hashchange', apply);
  window.__publisherNavigationState = { pageInfo: PAGE_INFO, tabConfig: TAB_CONFIG, policy: NAVIGATION_POLICY, apply };
  apply();
})();
