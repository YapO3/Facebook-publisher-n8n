// [RULE: ui.navigation-shell]
// Keep the application shell mounted while replacing only route-owned content.
(function shellRouter() {
  'use strict';

  const SCROLL_STORAGE_KEY = 'fb_shell_scroll_v1';
  const ROUTE_FILES = new Set([
    'index.html', 'publisher.html', 'marketplace.html', 'drafts.html', 'schedule.html', 'schedule-post.html', 'tiktok-post.html', 'tiktok-settings.html',
    'history.html', 'report.html', 'accounts.html', 'account-windows.html', 'groups.html',
    'accounts_setup.html', 'content-library.html', 'compare-data.html', 'marketplace-insights.html', 'plan-publish-data.html',
    'auto-join-groups.html', 'social-publisher.html', 'list.html', 'poster-store.html', 'poster-generator.html'
  ]);
  let navigationSerial = 0;
  let activeRequest = null;
  const lifecycle = window.__publisherRouteLifecycle || {
    hooks: new Map(),
    current: null
  };
  window.__publisherRouteLifecycle = lifecycle;

  try { history.scrollRestoration = 'manual'; } catch (_) {}

  function routeKey(url) {
    const value = new URL(url || location.href, location.href);
    return value.pathname + value.search + value.hash;
  }

  function routeFor(url) {
    const value = new URL(url || location.href, location.href);
    const file = (value.pathname.split('/').pop() || 'index.html').toLowerCase();
    if (value.origin !== location.origin || !ROUTE_FILES.has(file)) return null;
    const pageInfo = window.__publisherNavigationState?.pageInfo?.[file] || {};
    return { url: value, file, info: pageInfo };
  }

  if (!lifecycle.current) lifecycle.current = routeFor(location.href);

  function readScrollPositions() {
    try {
      const value = JSON.parse(sessionStorage.getItem(SCROLL_STORAGE_KEY) || '{}');
      return value && typeof value === 'object' ? value : {};
    } catch (_) {
      return {};
    }
  }

  function scrollContainers() {
    return [...document.querySelectorAll('[data-scroll-container], [data-scroll-region]')]
      .filter(element => element.id);
  }

  function saveCurrentScroll() {
    const positions = readScrollPositions();
    positions[routeKey()] = {
      x: window.scrollX,
      y: window.scrollY,
      containers: Object.fromEntries(scrollContainers().map(element => [element.id, {
        x: element.scrollLeft,
        y: element.scrollTop
      }]))
    };
    try { sessionStorage.setItem(SCROLL_STORAGE_KEY, JSON.stringify(positions)); } catch (_) {}
  }

  function restoreRouteScroll(route) {
    const saved = readScrollPositions()[routeKey(route.url.href)];
    if (!saved || !Number.isFinite(Number(saved.x)) || !Number.isFinite(Number(saved.y))) return;
    window.scrollTo(Number(saved.x), Number(saved.y));
    Object.entries(saved.containers || {}).forEach(([id, position]) => {
      const element = document.getElementById(id);
      if (!element) return;
      if (Number.isFinite(Number(position.x))) element.scrollLeft = Number(position.x);
      if (Number.isFinite(Number(position.y))) element.scrollTop = Number(position.y);
    });
  }

  function runUnmount(route) {
    const publisherCleanup = window.__publisherUiCleanup;
    if (typeof publisherCleanup === 'function') {
      try { publisherCleanup(); } catch (error) { console.error('Publisher UI cleanup failed:', error); }
      window.__publisherUiCleanup = null;
    }
    if (['post', 'market'].includes(document.body?.dataset.page) && typeof window.resetPublisherComposerState === 'function') {
      window.resetPublisherComposerState();
    }
    if (!lifecycle.current) return;
    document.dispatchEvent(new CustomEvent('publisher:route-unmount', { detail: { route: lifecycle.current } }));
    const cleanup = lifecycle.hooks.get(lifecycle.current.file)?.unmount;
    if (typeof cleanup === 'function') {
      try { cleanup(); } catch (error) { console.error('Route cleanup failed:', error); }
    }
    lifecycle.current = null;
  }

  function runMount(route) {
    lifecycle.current = route;
    document.dispatchEvent(new CustomEvent('publisher:route-mounted', { detail: { route: route.file } }));
    const mount = lifecycle.hooks.get(route.file)?.mount;
    if (typeof mount === 'function') {
      try { mount(route); } catch (error) { console.error('Route mount failed:', error); }
    }
    const remount = {
      'index.html': ['loadHomeStats', 'loadHomeOperationalSummary'],
      'report.html': ['loadReport'],
      'drafts.html': ['loadDraftsPage', 'renderDmHints'],
      'schedule.html': ['setSchedulePageTitle', 'loadTaskControl', 'loadSchedules', 'loadTimeline'],
      'schedule-post.html': ['setSchedulePageTitle', 'mountTikTokPost', 'loadTaskControl', 'loadSchedules', 'loadTimeline'],
      'tiktok-post.html': ['setSchedulePageTitle', 'mountTikTokPost', 'loadTaskControl', 'loadSchedules', 'loadTimeline'],
      'tiktok-settings.html': ['mountTikTokPost'],
      'history.html': ['loadHistory'],
      'accounts.html': ['loadAccounts', 'loadAccountsSwitchCooldown', 'loadAccountReadiness'],
      'groups.html': ['mountGroupsPage'],
      'content-library.html': ['mountContentLibrary'],
      'accounts_setup.html': ['mountAccountSetup'],
      'compare-data.html': ['mountCompareData'],
      'marketplace-insights.html': ['mountMarketplaceInsights'],
      'plan-publish-data.html': ['mountPlanPublishData'],
      'account-windows.html': ['mountAccountWindowsPage'],
      'list.html': ['loadMotorList'],
      'poster-store.html': ['loadPosterStore'],
      'poster-generator.html': ['bindPosterGeneratorButton', 'loadPosterDealershipSettings'],
      'publisher.html': ['mountPublisherApp', 'mountAccountStep', 'mountMarketplacePage'],
      'marketplace.html': ['mountPublisherApp', 'mountAccountStep', 'mountMarketplacePage'],
      'social-publisher.html': ['mountSocialPublisher']
    }[route.file] || [];
    remount.forEach(name => {
      const fn = window[name];
      if (typeof fn !== 'function') return;
      try {
        if (name === 'loadMotorList') fn(false);
        else fn();
      } catch (error) { console.error('Route data remount failed:', name, error); }
    });
  }

  window.registerPublisherRoute = function registerPublisherRoute(file, hooks) {
    if (!file || !hooks || typeof hooks !== 'object') return () => {};
    lifecycle.hooks.set(String(file).split('/').pop().toLowerCase(), hooks);
    return () => lifecycle.hooks.delete(String(file).split('/').pop().toLowerCase());
  };

  function showRouteError(message) {
    let status = document.getElementById('shellRouteError');
    if (!status) {
      status = document.createElement('div');
      status.id = 'shellRouteError';
      status.className = 'loader-error';
      status.setAttribute('role', 'alert');
      const main = document.querySelector('.main-area, .main-content, main');
      if (main) main.insertBefore(status, main.firstChild);
    }
    if (status) status.textContent = message;
  }

  async function loadText(url, signal) {
    const response = await fetch(url, { cache: 'no-store', signal });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    return response.text();
  }

  async function loadPartials(list, baseUrl, signal) {
    const urls = String(list || '').split(/\s+/).filter(Boolean);
    const chunks = await Promise.all(urls.map(url => loadText(new URL(url, baseUrl).href, signal)));
    return chunks.join('');
  }

  async function loadRouteSlot(targetBody, targetMain, slotId, baseUrl, signal) {
    const declared = targetBody.dataset[slotId === 'slot-cards' ? 'cards' : 'modals'];
    if (declared) return loadPartials(declared, baseUrl, signal);
    return targetMain.querySelector('#' + slotId)?.innerHTML || '';
  }

  // [RULE: ui.task-dock]
  function detachPersistentTaskWidgets() {
    const widgets = [...document.querySelectorAll('[data-persistent-task-widget][data-task-active="true"]')];
    widgets.forEach(widget => widget.remove());
    return widgets;
  }

  function attachPersistentTaskWidgets(widgets) {
    widgets.forEach(widget => {
      const duplicate = document.querySelector('[data-persistent-task-widget][id="' + widget.id + '"]');
      if (duplicate) duplicate.remove();
      document.body.appendChild(widget);
    });
  }

  function ensureRouteStyles(doc, baseUrl) {
    doc.querySelectorAll('link[rel="stylesheet"][href]').forEach(source => {
      const href = new URL(source.getAttribute('href'), baseUrl).href;
      const exists = [...document.querySelectorAll('link[rel="stylesheet"][href]')]
        .some(link => link.href === href);
      if (!exists) {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = href;
        document.head.appendChild(link);
      }
    });
  }

  function applyRouteShell(targetBody, targetMain, route) {
    const persistentClasses = [...document.body.classList].filter(name => ['light', 'dark', 'rail'].includes(name));
    document.body.className = [...new Set([...targetBody.classList, ...persistentClasses])].join(' ');
    if (targetBody.dataset.page) document.body.dataset.page = targetBody.dataset.page;
    ['publisherShared', 'publisherChannel', 'pageLabel'].forEach(key => {
      if (targetBody.dataset[key] !== undefined) document.body.dataset[key] = targetBody.dataset[key];
      else delete document.body.dataset[key];
    });
    const currentMain = document.querySelector('.main-area, .main-content, main');
    if (currentMain && targetMain) currentMain.className = targetMain.className;
    const title = route.info?.title || targetBody.ownerDocument?.title || document.title;
    if (title) document.title = title;
  }

  async function mountRoute(route, targetUrl, serial, options) {
    const controller = new AbortController();
    activeRequest = controller;
    try {
      const documentText = await loadText(targetUrl.href, controller.signal);
      if (serial !== navigationSerial) return;
      const parsed = new DOMParser().parseFromString(documentText, 'text/html');
      const targetBody = parsed.body;
      const targetMain = parsed.querySelector('main');
      if (!targetBody || !targetMain) throw new Error('Target page has no usable content shell');
      ensureRouteStyles(parsed, targetUrl.href);
      const cards = await loadRouteSlot(targetBody, targetMain, 'slot-cards', targetUrl.href, controller.signal);
      const modals = await loadRouteSlot(targetBody, targetMain, 'slot-modals', targetUrl.href, controller.signal);
      if (serial !== navigationSerial) return;

      const cardsSlot = document.getElementById('slot-cards');
      let modalsSlot = document.getElementById('slot-modals');
      if (!modalsSlot && targetBody.dataset.modals) {
        modalsSlot = document.createElement('div');
        modalsSlot.id = 'slot-modals';
        (document.querySelector('.app-shell') || document.body).appendChild(modalsSlot);
      }
      if (!cardsSlot) throw new Error('Current page has no route content slot');
      const persistentTaskWidgets = detachPersistentTaskWidgets();
      runUnmount(route);
      cardsSlot.innerHTML = cards;
      if (modalsSlot) modalsSlot.innerHTML = modals;
      attachPersistentTaskWidgets(persistentTaskWidgets);
      applyRouteShell(targetBody, targetMain, route);
      document.querySelector('.module-tabs')?.remove();

      const scripts = String(targetBody.dataset.scripts || '').split(/\s+/).filter(Boolean);
      for (const script of scripts) {
        if (serial !== navigationSerial) return;
        const force = script.split('?')[0] === 'js/publisher-ui.js';
        await window.__loadPublisherScript(script, { force, route: route.file });
      }
      if (serial !== navigationSerial) return;
      // Route partials are inserted before page scripts run, so re-apply
      // browser-local visibility preferences to newly mounted Live Log cards.
      window.applyLiveLogVisibility?.();
      window.__publisherNavigationState?.apply?.();
      runMount(route);
      restoreRouteScroll(route);
    } catch (error) {
      if (error.name === 'AbortError' || serial !== navigationSerial) return;
      if (!options.popstate) history.replaceState(history.state, '', options.previousUrl);
      showRouteError('Unable to load this page. Please try again.');
      const errorStatus = document.getElementById('shellRouteError');
      if (errorStatus) errorStatus.dataset.error = error.message || String(error);
      console.error('Shell route load failed:', error);
    } finally {
      if (activeRequest === controller) activeRequest = null;
    }
  }

  function navigate(url, options = {}) {
    const route = routeFor(url);
    if (!route || !document.getElementById('slot-cards')) return false;
    const targetUrl = route.url;
    const previousUrl = routeKey();
    if (targetUrl.href === location.href && !options.popstate) return true;
    // A popstate event already points at the destination entry. Browsers may
    // update scrollY before dispatching popstate, so saving here would replace
    // the destination's remembered position with that transient value.
    if (!options.popstate) saveCurrentScroll();
    navigationSerial += 1;
    activeRequest?.abort();
    if (!options.popstate) history.pushState({ shell: true }, '', targetUrl.pathname + targetUrl.search + targetUrl.hash);
    void mountRoute(route, targetUrl, navigationSerial, { ...options, previousUrl });
    return true;
  }

  window.__navigateShell = url => navigate(url);
  window.addEventListener('popstate', () => navigate(location.href, { popstate: true }));
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href]');
    if (!link || event.defaultPrevented || link.target || link.hasAttribute('download') || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const route = routeFor(link.href);
    if (!route) return;
    event.preventDefault();
    if (typeof window.goPage === 'function') window.goPage(link.href);
    else navigate(link.href);
  }, true);
  window.__publisherShellReady = true;
})();
