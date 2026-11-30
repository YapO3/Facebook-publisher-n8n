/* Shared UI behavior for Group Post and Marketplace pages. */
(function publisherUiModule() {
if (typeof window.__publisherUiCleanup === 'function') window.__publisherUiCleanup();
const PUBLISHER_UI_COPY = {
  en: {
    marketplaceAccountStep: '1. Select Account and Groups',
    marketplaceContentStep: '2. Marketplace Listing',
    marketplacePublishStep: '3. Post Now / Save Schedule',
    marketplaceContentHint: 'Choose saved content to load its listing details, description and photos.',
  },
  ms: {
    marketplaceAccountStep: '1. Pilih Akaun dan Kumpulan',
    marketplaceContentStep: '2. Butiran Marketplace',
    marketplacePublishStep: '3. Terbitkan Sekarang / Simpan Jadual',
    marketplaceContentHint: 'Pilih kandungan tersimpan untuk memuatkan butiran penyenaraian, penerangan dan foto.',
  },
};

function publisherUiLocale() {
  const query = new URLSearchParams(location.search).get('lang');
  let saved = '';
  try { saved = localStorage.getItem('publisherLanguage') || ''; } catch (_) {}
  const candidate = String(query || saved || navigator.language || document.documentElement.lang || 'en').toLowerCase();
  return candidate.startsWith('ms') ? 'ms' : 'en';
}

function publisherUiText(key) {
  const locale = publisherUiLocale();
  return PUBLISHER_UI_COPY[locale]?.[key] || PUBLISHER_UI_COPY.en[key] || key;
}

(function () {
  const body = document.body;
  if (!body || !['post', 'market'].includes(body.dataset.page)) return;

  const cleanupHandlers = [];
  const listen = (target, type, handler, options) => {
    target.addEventListener(type, handler, options);
    cleanupHandlers.push(() => target.removeEventListener(type, handler, options));
  };
  let groupObserver = null;
  let uiInterval = null;
  let currentPublisherTab = 0;
  let groupPage = 1;
  let contentQuery = '';
  let contentSort = 'date-desc';
  const groupsPerPage = 16;

  const isMarket = body.dataset.page === 'market';
  const sharedPublisher = body.dataset.publisherShared === 'true';
  const modeKey = isMarket ? 'market' : 'post';
  const recoveryKey = 'publisher_marketplace_recent_' + modeKey;
  body.classList.add('publisher-page');

  const getUploaded = () => (typeof uploaded !== 'undefined' && Array.isArray(uploaded)) ? uploaded : [];
  const getMessage = () => {
    const editor = document.getElementById('editor');
    return editor ? editor.innerText.replace(/\u00a0/g, ' ').trim() : '';
  };
  const value = id => (document.getElementById(id)?.value || '').trim();

  function buildProgress() {
    if (document.getElementById('publisherProgress')) return;
    const slot = document.getElementById('slot-cards');
    if (!slot || !slot.parentNode) return;
    const steps = isMarket
      ? [
          [publisherUiText('marketplaceAccountStep'), 'publisherTab1'],
          [publisherUiText('marketplaceContentStep'), 'publisherTab2'],
          [publisherUiText('marketplacePublishStep'), 'publisherTab3']
        ]
      : [
          ['1. Select Groups to Post', 'publisherTab1'],
          ['2. Select General Content', 'publisherTab2'],
          ['3. Post Now / Save Schedule', 'publisherTab3']
        ];
    const nav = document.createElement('nav');
    nav.id = 'publisherProgress';
    nav.className = 'publisher-tab-nav';
    nav.setAttribute('aria-label', 'Publishing progress');
    nav.innerHTML = steps.map((step, index) =>
      '<button type="button" class="progress-step" data-index="' + index + '" data-target="' + step[1] + '" data-number="' + (index + 1) + '">' + step[0] + '</button>'
    ).join('');
    nav.addEventListener('click', event => {
      const button = event.target.closest('.progress-step');
      if (button) setPublisherTab(Number(button.dataset.index));
    });
    slot.parentNode.insertBefore(nav, slot);
    const tabs = document.createElement('div');
    tabs.id = 'publisherTabs';
    tabs.innerHTML = '<section id="publisherTab1" class="publisher-tab-panel"></section>' +
      '<section id="publisherTab2" class="publisher-tab-panel"></section>' +
      '<section id="publisherTab3" class="publisher-tab-panel"></section>';
    slot.parentNode.insertBefore(tabs, slot);
    const move = (id, target) => {
      const element = document.getElementById(id);
      if (element) document.getElementById(target).appendChild(element);
    };
    move('accountStepCard', 'publisherTab1');
    move('groupsCard', 'publisherTab1');
    if (isMarket) move('marketCard', 'publisherTab2');
    move('publishCard', 'publisherTab3');
    setupContentPicker();
    setupPostSettings();
    setupTabActions();
    setPublisherTab(0);
  }

  function setPublisherTab(index) {
    currentPublisherTab = Math.max(0, Math.min(2, Number(index) || 0));
    document.querySelectorAll('.publisher-tab-panel').forEach((panel, panelIndex) => {
      panel.hidden = panelIndex !== currentPublisherTab;
    });
    document.querySelectorAll('#publisherProgress .progress-step').forEach((button, buttonIndex) => {
      button.classList.toggle('is-current', buttonIndex === currentPublisherTab);
      button.setAttribute('aria-current', buttonIndex === currentPublisherTab ? 'step' : 'false');
    });
    document.body.dataset.publisherTab = String(currentPublisherTab + 1);
  }

  // [RULE: publisher.group-lists]
  function handleFirstTabNext() {
    const totalGroups = new Set((window.publisherGroupListState?.current?.groupIds || []).map(String)).size;
    const selectedGroups = selectedGroupsInOpenList();
    if (selectedGroups.length > 1 && selectedGroups.length < totalGroups) {
      openGroupListDialog('next-confirm');
      return;
    }
    setPublisherTab(1);
  }

  function setupContentPicker() {
    const panel = document.getElementById('publisherTab2');
    if (!panel || document.getElementById('postContentPicker')) return;
    const contentLabel = isMarket ? 'Marketplace Content' : 'General Content';
    const contentPlaceholder = 'Select ' + (isMarket ? 'marketplace' : 'general') + ' content...';
    const contentSearchPlaceholder = 'Search ' + (isMarket ? 'marketplace' : 'general') + ' content...';
    const contentHint = isMarket ? publisherUiText('marketplaceContentHint') : 'Choose saved content to load its description and photos.';
    const picker = document.createElement('div');
    picker.id = 'postContentPicker';
    picker.className = 'post-content-picker';
    picker.innerHTML = '<div class="post-content-picker__left">' +
      '<label for="generalContentTrigger">' + contentLabel + '</label>' +
      '<div class="publisher-content-picker" id="publisherContentPicker">' +
      '<button type="button" class="publisher-content-picker__trigger" id="generalContentTrigger" aria-haspopup="listbox" aria-expanded="false"><span id="generalContentTriggerLabel">' + contentPlaceholder + '</span><span data-icon="chevronDown"></span></button>' +
      '<div class="publisher-content-picker__menu" id="generalContentMenu" role="listbox" hidden>' +
      '<div class="publisher-content-picker__toolbar"><input id="generalContentSearch" type="search" placeholder="' + contentSearchPlaceholder + '" aria-label="Search ' + contentLabel + '"><select id="generalContentSort" aria-label="Sort ' + contentLabel + '"><option value="date-desc">Upload date ↓</option><option value="date-asc">Upload date ↑</option><option value="name-asc">Name A–Z</option><option value="name-desc">Name Z–A</option></select></div>' +
      '<div id="generalContentOptions" class="publisher-content-picker__options"></div>' +
      '</div></div>' +
      '<select id="generalContentSelect" hidden><option value="">' + contentPlaceholder + '</option></select>' +
      '<p class="post-content-picker__hint">' + contentHint + '</p>' +
      '</div>' +
      '<div class="post-content-preview" id="postContentPreview">' +
      '<div class="post-content-preview__heading">' + contentLabel + ' Preview</div>' +
      '<div id="postPreviewDescription" class="post-content-preview__description">No content selected.</div>' +
      '<div id="postPreviewPhotos" class="post-content-preview__photos"></div>' +
      '</div>';
    panel.insertBefore(picker, panel.firstChild);
    panel.querySelector('#messageCard')?.classList.add('publisher-source-card');
    const select = picker.querySelector('#generalContentSelect');
    const trigger = picker.querySelector('#generalContentTrigger');
    const menu = picker.querySelector('#generalContentMenu');
    const search = picker.querySelector('#generalContentSearch');
    const sort = picker.querySelector('#generalContentSort');
    const closeMenu = () => {
      menu.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
    };
    listen(trigger, 'click', event => {
      event.stopPropagation();
      menu.hidden = !menu.hidden;
      trigger.setAttribute('aria-expanded', String(!menu.hidden));
      if (!menu.hidden) search.focus();
    });
    listen(search, 'input', () => {
      contentQuery = search.value.trim().toLowerCase();
      renderContentOptions();
    });
    listen(sort, 'change', () => {
      contentSort = sort.value;
      renderContentOptions();
    });
    listen(document, 'click', event => {
      if (!picker.contains(event.target)) closeMenu();
    });
    listen(document, 'keydown', event => {
      if (event.key === 'Escape') closeMenu();
    });
    listen(menu, 'click', event => {
      const option = event.target.closest('[data-content-id]');
      if (!option) return;
      select.value = option.dataset.contentId;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      closeMenu();
    });
    listen(select, 'change', () => {
      const draft = window.__publisherGeneralContent?.find(item => String(item.id) === select.value);
      if (draft) applyGeneralContent(draft);
    });
    loadGeneralContent();
  }

  function contentName(item) {
    return item.name || item.message?.split('\n')[0] || ('Draft ' + item.id);
  }

  function contentDate(item) {
    return item.upload_date || item.uploadDate || item.savedAt || item.createdAt || item.updatedAt || '';
  }

  function renderContentOptions() {
    const options = document.getElementById('generalContentOptions');
    if (!options) return;
    const rows = (window.__publisherGeneralContent || [])
      .filter(item => !contentQuery || (contentName(item) + ' ' + (item.message || '')).toLowerCase().includes(contentQuery))
      .slice()
      .sort((left, right) => {
        if (contentSort.startsWith('name')) {
          const result = contentName(left).localeCompare(contentName(right), undefined, { numeric: true, sensitivity: 'base' });
          return contentSort === 'name-asc' ? result : -result;
        }
        const leftDate = Date.parse(contentDate(left)) || Number(left.id) || 0;
        const rightDate = Date.parse(contentDate(right)) || Number(right.id) || 0;
        const result = leftDate - rightDate || contentName(left).localeCompare(contentName(right), undefined, { numeric: true, sensitivity: 'base' });
        return contentSort === 'date-asc' ? result : -result;
      });
    options.innerHTML = rows.length
      ? rows.map(item => '<button type="button" class="publisher-content-picker__option" data-content-id="' + String(item.id).replace(/"/g, '&quot;') + '"><span>' + escapePickerText(contentName(item)) + '</span><small>' + escapePickerText(contentDate(item) || '—') + '</small></button>').join('')
      : '<small class="publisher-content-picker__empty">No saved content found.</small>';
  }

  async function loadGeneralContent() {
    try {
      const response = await fetch('/drafts', { cache: 'no-store' });
      const drafts = await response.json();
      const rows = Array.isArray(drafts)
        ? drafts.filter(item => item && (isMarket ? item.mode === 'marketplace' : item.mode !== 'marketplace'))
        : [];
      window.__publisherGeneralContent = rows;
      const select = document.getElementById('generalContentSelect');
      if (select) select.innerHTML = '<option value="">Select content...</option>' + rows.map(item => '<option value="' + String(item.id).replace(/"/g, '&quot;') + '">' + escapePickerText(contentName(item)) + '</option>').join('');
      renderContentOptions();
    } catch (error) {
      const select = document.getElementById('generalContentSelect');
      if (select) select.innerHTML = '<option value="">Unable to load saved content</option>';
      const options = document.getElementById('generalContentOptions');
      if (options) options.innerHTML = '<small class="publisher-content-picker__empty">Unable to load saved content.</small>';
      console.warn('General content could not be loaded:', error.message);
    }
  }

  function escapePickerText(value) {
    return String(value || '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
  }

  function setupTabActions() {
    const first = document.getElementById('publisherTab1');
    const second = document.getElementById('publisherTab2');
    if (!first || !second) return;
    first.insertAdjacentHTML('beforeend', '<div class="publisher-tab-actions publisher-tab-actions--right"><button type="button" class="primary-btn" data-tab-action="next">Next</button></div>');
    second.insertAdjacentHTML('beforeend', '<div class="publisher-tab-actions"><button type="button" class="secondary-btn" data-tab-action="previous">Previous</button><button type="button" class="primary-btn" data-tab-action="next">Next</button></div>');
    first.querySelector('[data-tab-action="next"]').addEventListener('click', handleFirstTabNext);
    second.querySelector('[data-tab-action="previous"]').addEventListener('click', () => setPublisherTab(0));
    second.querySelector('[data-tab-action="next"]').addEventListener('click', () => setPublisherTab(2));
  }

  function applyGeneralContent(draft) {
    window.__publisherPlanReference = draft ? {
      planId: draft.extra?.planId ? String(draft.extra.planId) : '',
      planVersionId: draft.extra?.planVersionId ? String(draft.extra.planVersionId) : '',
      sourceDraftId: draft.id,
      sourceDraftName: String(draft.name || '')
    } : null;
    const editor = document.getElementById('editor');
    const triggerLabel = document.getElementById('generalContentTriggerLabel');
    if (triggerLabel) triggerLabel.textContent = contentName(draft);
    if (isMarket) {
      applyMarketplaceContent(draft);
    } else {
      const message = String(draft.message || '');
      const messageHtml = String(draft.messageHtml || escapePickerText(message).replace(/\n/g, '<br>'));
      window.__publisherPostContent = { message, messageHtml };
      if (editor) editor.innerHTML = messageHtml;
    }
    if (Array.isArray(draft.images) && typeof uploaded !== 'undefined') {
      uploaded.length = 0;
      draft.images.forEach(image => uploaded.push(image));
      if (typeof renderThumbs === 'function') renderThumbs();
    }
    renderContentPreview(draft, draft.images || []);
    if (typeof dirty !== 'undefined') dirty = true;
    updatePublisherUI();
  }

  function applyMarketplaceContent(draft) {
    const extra = draft?.extra && typeof draft.extra === 'object' ? draft.extra : {};
    const listingType = String(extra.listingType || 'vehicle').toLowerCase() === 'item' ? 'item' : 'vehicle';
    if (typeof selectListingType === 'function') selectListingType(listingType);

    const setValue = (id, value) => {
      const field = document.getElementById(id);
      if (!field) return;
      const next = value === undefined || value === null ? '' : String(value);
      if (field.tagName === 'SELECT' && next && ![...field.options].some(option => option.value === next)) {
        const option = field.ownerDocument.createElement('option');
        option.value = next;
        option.textContent = next;
        field.add(option);
      }
      field.value = next;
      if (id !== 'mpPrice') field.dispatchEvent(new Event('input', { bubbles: true }));
      field.dispatchEvent(new Event('change', { bubbles: true }));
    };

    setValue('mpVehicleType', listingType === 'vehicle' ? (extra.vehicleType || 'Motorcycle') : '');
    setValue('mpLocation', extra.location);
    setValue('mpYear', extra.year);
    setValue('mpMake', extra.make || extra.brand || '');
    setValue('mpModel', extra.model);
    setValue('mpMileage', extra.mileage);
    setValue('mpFuelType', extra.fuelType);
    setValue('mpTransmission', extra.transmission);
    setValue('mpPrice', extra.price);
    setValue('mpDesc', extra.description || draft.message || '');

    const promote = document.getElementById('mpPromote');
    if (promote) {
      promote.checked = Boolean(extra.promote);
      promote.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  const publisherVideoExtension = /\.(?:mp4|m4v|mov|webm|mkv|avi)$/i;

  function isPublisherVideo(filename) {
    return publisherVideoExtension.test(String(filename || ''));
  }

  function createPublisherPreviewMedia(filename, alt) {
    const video = isPublisherVideo(filename);
    const media = document.createElement(video ? 'video' : 'img');
    media.src = typeof uploadMediaUrl === 'function' ? uploadMediaUrl(filename) : '/images/' + encodeURIComponent(filename);
    if (video) {
      media.muted = true;
      media.playsInline = true;
      media.preload = 'auto';
      media.setAttribute('aria-label', alt);
    } else {
      media.alt = alt;
    }
    return media;
  }

  function showPublisherPreviewFallback(media, className) {
    const fallback = document.createElement('div');
    fallback.className = className;
    fallback.textContent = media.tagName === 'VIDEO' ? 'Video unavailable' : 'Photo unavailable';
    media.replaceWith(fallback);
  }

  // [RULE: ui.publisher-workspace]
  function renderContentPreview(draft, images) {
    const text = document.getElementById('postPreviewDescription');
    const photos = document.getElementById('postPreviewPhotos');
    if (isMarket) {
      renderMarketplacePreview(draft, images);
      return;
    }
    const description = typeof draft === 'string' ? draft : draft?.message || '';
    if (text) text.textContent = description || 'No description selected.';
    if (!photos) return;
    photos.innerHTML = '';
    (Array.isArray(images) ? images : []).forEach(filename => {
      const media = createPublisherPreviewMedia(filename, isPublisherVideo(filename) ? 'Post video' : 'Post photo');
      media.addEventListener('error', () => showPublisherPreviewFallback(media, 'post-content-preview__missing'), { once: true });
      photos.appendChild(media);
    });
  }

  function renderMarketplacePreview(draft, images) {
    const preview = document.getElementById('postContentPreview');
    if (!preview) return;
    const extra = draft?.extra && typeof draft.extra === 'object' ? draft.extra : {};
    const description = extra.description || draft?.message || '';
    const title = draft?.name || description.split('\n')[0] || 'Marketplace listing';
    const location = extra.location || 'Location not set';
    const numericPrice = Number(String(extra.price ?? '').replace(/,/g, '').trim());
    const price = Number.isFinite(numericPrice) && numericPrice > 0
      ? 'RM ' + numericPrice.toLocaleString('en-MY')
      : 'Price not set';
    const safe = value => escapePickerText(value);
    const imageList = Array.isArray(images) ? images : [];
    const firstImage = imageList[0];
    const imageUrl = firstImage
      ? (typeof uploadMediaUrl === 'function' ? uploadMediaUrl(firstImage) : '/images/' + encodeURIComponent(firstImage))
      : '';
    preview.innerHTML = '<div class="post-content-preview__heading">Marketplace Preview</div>' +
      '<article class="marketplace-preview-card">' +
      '<div class="marketplace-preview-card__body">' +
      '<div class="marketplace-preview-card__media">' + (imageUrl ? '' : '<div class="marketplace-preview-card__missing">No media</div>') +
      '<span class="marketplace-preview-card__count">' + imageList.length + ' media</span></div>' +
      '<div class="marketplace-preview-card__details"><strong>' + safe(price) + '</strong><h3>' + safe(title) + '</h3><p class="marketplace-preview-card__location">' + safe(location) + '</p></div>' +
      '</div><p class="marketplace-preview-card__description">' + safe(description || 'No description selected.') + '</p>' +
      '<div class="marketplace-preview-card__actions"><button type="button" disabled aria-label="Like preview">♡ <span>Like</span></button><button type="button" disabled aria-label="Comment preview">◯ <span>Comment</span></button><button type="button" disabled aria-label="Share preview">↗ <span>Share</span></button></div>' +
      '</article>';
    if (firstImage && imageUrl) {
      const mediaSlot = preview.querySelector('.marketplace-preview-card__media');
      const media = createPublisherPreviewMedia(firstImage, isPublisherVideo(firstImage) ? 'Marketplace video preview' : 'Marketplace listing preview');
      media.addEventListener('error', () => showPublisherPreviewFallback(media, 'marketplace-preview-card__missing'), { once: true });
      mediaSlot?.prepend(media);
    }
  }

  function setupPostSettings() {
    const panel = document.getElementById('publisherTab3');
    if (!panel || document.getElementById('postSettingsPanel')) return;
    const settings = document.createElement('div');
    settings.id = 'postSettingsPanel';
    settings.className = 'post-settings-panel';
    settings.innerHTML = '<h2>Basic Settings</h2>' +
      '<div class="post-settings-grid">' +
      '<label class="post-setting-check"><input id="setCloseTabChk" type="checkbox"><span>Auto-close window after posting</span></label>' +
      '<label class="post-setting-check"><input id="setPasteModeChk" type="checkbox"><span>Paste mode <small>(off: Typing)</small></span><strong id="inputModeLabel">Typing</strong></label>' +
      '</div>' +
      '<label class="post-setting-check"><input id="autoScreenshot" type="checkbox"><span>Auto Screenshot</span></label>' +
      '<h2>Post Mode</h2>' +
      '<div class="post-mode-grid"><button type="button" class="post-mode-card is-selected" data-post-mode="now"><b>Post Now</b><span>Publish to each selected group now.</span></button><button type="button" class="post-mode-card" data-post-mode="schedule"><b>Schedule Execution</b><span>Choose a date and time before publishing.</span></button></div>' +
      '<div class="publisher-tab-actions"><button type="button" class="secondary-btn" data-tab-action="previous">Previous</button><button type="button" class="primary-btn" data-tab-action="submit">Submit</button></div>';
    panel.insertBefore(settings, panel.firstChild);
    if (!document.getElementById('publishBtn')) {
      const publishHook = document.createElement('button');
      publishHook.id = 'publishBtn';
      publishHook.type = 'button';
      publishHook.hidden = true;
      publishHook.onclick = () => {
        if (typeof startPublish === 'function') startPublish();
      };
      panel.appendChild(publishHook);
    }
    panel.querySelectorAll('[data-post-mode]').forEach(button => button.addEventListener('click', () => {
      panel.querySelectorAll('[data-post-mode]').forEach(item => item.classList.toggle('is-selected', item === button));
    }));
    panel.querySelector('[data-tab-action="previous"]').addEventListener('click', () => setPublisherTab(1));
    panel.querySelector('[data-tab-action="submit"]').addEventListener('click', () => {
      const publish = document.getElementById('publishBtn');
      if (!publish) {
        showToast('Publishing is unavailable. Reload the page and try again.', 'err');
        return;
      }
      if (publish.disabled) {
        const reason = String(publish.title || '').replace(/^Complete:\s*/i, '').trim();
        showToast(reason ? 'Complete: ' + reason : 'Complete the required fields before submitting.', 'err');
        return;
      }
      publish.dataset.directMode = panel.querySelector('.post-mode-card.is-selected')?.dataset.postMode || 'now';
      publish.click();
    });
    panel.querySelector('#autoScreenshot').checked = localStorage.getItem('publisherAutoScreenshot') === 'true';
    panel.querySelector('#autoScreenshot').addEventListener('change', event => localStorage.setItem('publisherAutoScreenshot', String(event.target.checked)));
    setupPublishPreferenceControls(panel);
  }

  async function setupPublishPreferenceControls(panel) {
    // [RULE: ui.publisher-publish-settings]
    const prefs = typeof getPrefs === 'function' ? getPrefs() : {};
    const bindToggle = (id, key, endpoint, payload, read) => {
      const control = panel.querySelector('#' + id);
      if (!control) return;
      control.checked = !!prefs[key];
      listen(control, 'change', async () => {
        const next = control.checked;
        control.disabled = true;
        try {
          if (endpoint) {
            const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload(next)) });
            const data = await response.json();
            if (!response.ok || data.success === false) throw new Error(data.error || 'Unable to save setting');
            if (read) control.checked = read(data);
          }
          if (typeof savePrefs === 'function') savePrefs({ [key]: control.checked });
        } catch (error) {
          control.checked = !next;
          if (typeof showToast === 'function') showToast(error.message || 'Unable to save setting', 'err');
        } finally { control.disabled = false; }
      });
    };

    // [RULE: settings.close-tab]
    bindToggle('setCloseTabChk', 'closeTab', '/settings/close-tab', on => ({ on }), data => !!data.on);

    const [closeTab, inputBehavior] = await Promise.all([
      fetch('/settings/close-tab', { cache: 'no-store' }).then(response => response.json()).catch(() => null),
      fetch('/settings/input-behavior', { cache: 'no-store' }).then(response => response.json()).catch(() => null)
    ]);
    const closeToggle = panel.querySelector('#setCloseTabChk');
    if (closeToggle && typeof closeTab?.on === 'boolean') closeToggle.checked = closeTab.on;
    const pasteToggle = panel.querySelector('#setPasteModeChk');
    const pasteLabel = panel.querySelector('#inputModeLabel');
    if (inputBehavior?.success) {
      pasteToggle.checked = inputBehavior.mode === 'paste';
      pasteLabel.textContent = inputBehavior.mode === 'paste' ? 'Paste' : 'Typing';
    }
    // [RULE: settings.input-behavior]
    listen(pasteToggle, 'change', async () => {
      const mode = pasteToggle.checked ? 'paste' : 'type';
      pasteToggle.disabled = true;
      try {
        const response = await fetch('/settings/input-behavior', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode }) });
        const data = await response.json();
        if (!response.ok || !data.success) throw new Error(data.error || 'Unable to save input mode');
        pasteLabel.textContent = data.mode === 'paste' ? 'Paste' : 'Typing';
      } catch (error) { pasteToggle.checked = !pasteToggle.checked; showToast(error.message, 'err'); }
      finally { pasteToggle.disabled = false; }
    });
  }

  function setupStickyActions() {
    if (document.getElementById('stickyActionBar')) return;
    const publish = document.getElementById('publishBtn');
    if (!publish) return;
    const bar = document.createElement('div');
    bar.id = 'stickyActionBar';
    bar.innerHTML = '<div id="stickyActionStatus" class="sticky-action-status"><strong>Ready to publish</strong><span>Check the required fields below.</span></div><div class="sticky-action-actions"></div>';
    const actions = bar.querySelector('.sticky-action-actions');
    if (isMarket && !sharedPublisher) {
      const previous = document.createElement('button');
      previous.type = 'button';
      previous.id = 'marketplacePreviousBtn';
      previous.className = 'secondary-btn marketplace-previous-action';
      previous.innerHTML = icon('chevronLeft', 15) + ' Previous';
      previous.onclick = () => marketplacePrevious();
      previous.style.display = 'none';
      actions.appendChild(previous);
    }
    actions.appendChild(publish);
    document.body.appendChild(bar);
  }

  function setupMediaDropzone() {
    const zone = document.getElementById('mediaDropzone');
    if (!zone || zone.dataset.ready) return;
    zone.dataset.ready = '1';
    ['dragenter', 'dragover'].forEach(type => zone.addEventListener(type, event => {
      event.preventDefault();
      zone.classList.add('is-dragging');
    }));
    ['dragleave', 'drop'].forEach(type => zone.addEventListener(type, event => {
      event.preventDefault();
      zone.classList.remove('is-dragging');
    }));
    zone.addEventListener('drop', event => {
      if (typeof handleMediaFiles === 'function') handleMediaFiles(event.dataTransfer.files);
    });
    zone.addEventListener('keydown', event => {
      if ((event.key === 'Enter' || event.key === ' ') && event.target === zone) {
        event.preventDefault();
        document.getElementById('files')?.click();
      }
    });
  }

  function updateMediaCount() {
    const count = document.getElementById('mediaCount');
    if (count) count.textContent = getUploaded().length + ' / 20 files';
  }

  function updateGroupUI() {
    const rows = [...document.querySelectorAll('#groups .group-row')]
      .filter(row => row.style.display !== 'none' && row.dataset.publisherSearchMatch !== 'false');
    const boxes = rows.map(row => row.querySelector('.gchk')).filter(Boolean);
    const selected = boxes.filter(box => box.checked).length;
    const counter = document.getElementById('groupSelectedCount');
    if (counter) counter.textContent = selected + ' selected';
    const empty = document.getElementById('groupEmptyState');
    if (empty) {
      const noGroups = !rows.length && boxes.length === 0;
      const accountHint = document.getElementById('accFilterHint');
      const accountHintVisible = accountHint && accountHint.style.display !== 'none';
      empty.hidden = !noGroups || !!accountHintVisible;
        if (noGroups) {
          const currentList = window.publisherGroupListState?.current;
          if (currentList) {
            const hasSearch = !!(document.getElementById('groupSearch')?.value || '').trim();
            empty.innerHTML = hasSearch
              ? '<strong>' + icon('search', 16) + ' No groups match your search.</strong><span>Try another group name.</span>'
              : '<strong>' + icon('users', 16) + ' No groups in this list.</strong><span>Choose another list or add groups to this list.</span>';
          } else {
            const noAccountGroups = isMarket && window.marketplaceAccountName;
            const safeAccountName = String(window.marketplaceAccountName || '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
            empty.innerHTML = isMarket
              ? '<strong>' + icon('users', 16) + (noAccountGroups ? ' No groups linked to ' + safeAccountName + '.</strong>' : ' No groups selected.</strong>') + '<span>Groups are optional. You can still publish to Marketplace only.</span><div class="empty-state-actions"><button type="button" class="secondary-btn" onclick="goPage(\'groups.html\')">' + icon('link', 13) + ' Manage Groups</button></div>'
              : (noAccountGroups
                ? '<strong>' + icon('users', 16) + ' No groups linked to ' + safeAccountName + '.</strong><span>Groups are optional. You can still publish to your personal profile.</span><div class="empty-state-actions"><button type="button" class="secondary-btn" onclick="goPage(\'groups.html\')">' + icon('link', 13) + ' Manage Groups</button></div>'
                : '<strong>' + icon('users', 16) + ' No groups are available yet.</strong><span>Groups are optional. You can still publish to your personal profile.</span><div class="empty-state-actions"><button type="button" class="secondary-btn" onclick="goPage(\'groups.html\')">' + icon('link', 13) + ' Manage Account Links</button><button type="button" class="secondary-btn" onclick="accDDToggle()">' + icon('user', 13) + ' Change Account</button></div>');
          }
      }
    }
    renderGroupListControls();
  }

  function applyGroupSearch() {
    const query = (document.getElementById('groupSearch')?.value || '').trim().toLowerCase();
    document.querySelectorAll('#groups .group-row').forEach(row => {
      const name = (row.querySelector('.gname')?.textContent || row.textContent || '').toLowerCase();
      row.dataset.publisherSearchMatch = String(!query || name.includes(query));
    });
    applyPublisherGroupPagination(true);
    updateGroupUI();
  }

  // [RULE: publisher.group-lists]
  function applyPublisherGroupPagination(resetToFirst = false) {
    const allRows = [...document.querySelectorAll('#groups .group-row')];
    const matchingRows = allRows.filter(row => row.style.display !== 'none' && row.dataset.publisherSearchMatch !== 'false');
    const total = matchingRows.length;
    const totalPages = Math.max(1, Math.ceil(total / groupsPerPage));
    if (resetToFirst) groupPage = 1;
    groupPage = Math.max(1, Math.min(groupPage, totalPages));
    const start = (groupPage - 1) * groupsPerPage;
    const pageRows = new Set(matchingRows.slice(start, start + groupsPerPage));
    allRows.forEach(row => {
      const matchesList = row.style.display !== 'none';
      const matchesSearch = row.dataset.publisherSearchMatch !== 'false';
      row.hidden = !(matchesList && matchesSearch && pageRows.has(row));
    });

    const pagination = document.getElementById('groupPagination');
    const previous = document.getElementById('groupPagePrevious');
    const next = document.getElementById('groupPageNext');
    const info = document.getElementById('groupPageInfo');
    if (pagination) pagination.hidden = total <= groupsPerPage;
    if (previous) previous.disabled = groupPage <= 1;
    if (next) next.disabled = groupPage >= totalPages;
    if (info) {
      const first = total ? start + 1 : 0;
      const last = Math.min(start + groupsPerPage, total);
      info.textContent = `Showing ${first}–${last} of ${total} groups · Page ${groupPage} of ${totalPages}`;
    }
    if (typeof syncSelectAll === 'function') syncSelectAll();
  }

  window.applyPublisherGroupPagination = applyPublisherGroupPagination;

  function rememberGroups() {
    const account = typeof accSelId !== 'undefined' ? String(accSelId || 'default') : 'default';
    const listId = window.publisherGroupListState?.current?.id || 'account:' + account;
    localStorage.setItem('publisherGroups_' + account + '_' + listId, JSON.stringify([...document.querySelectorAll('#groups .gchk:checked')].map(box => box.dataset.groupKey || box.value)));
  }

  function restoreGroups() {
    const account = typeof accSelId !== 'undefined' ? String(accSelId || 'default') : 'default';
    const currentList = window.publisherGroupListState?.current;
    const listId = currentList?.id || 'account:' + account;
    let saved;
    try {
      const stored = localStorage.getItem('publisherGroups_' + account + '_' + listId)
        || (currentList?.builtIn ? localStorage.getItem('publisherGroups_' + account) : null);
      saved = JSON.parse(stored || 'null');
    } catch (_) { saved = null; }
    if (!Array.isArray(saved) || !saved.length) return;
    const allowedIds = currentList ? new Set((currentList.groupIds || []).map(String)) : null;
    document.querySelectorAll('#groups .gchk').forEach(box => {
      const key = String(box.dataset.groupKey || box.value);
      box.checked = (!allowedIds || allowedIds.has(String(box.dataset.groupId || key)))
        && (saved.includes(key) || saved.includes(box.dataset.groupUrl || box.value));
    });
    if (typeof syncSelectAll === 'function') syncSelectAll();
    updateGroupUI();
  }

  // [RULE: publisher.group-lists]
  function renderGroupListControls() {
    const search = document.getElementById('groupListSearch');
    const toggle = document.getElementById('groupListToggle');
    const currentLabel = document.getElementById('groupListCurrentLabel');
    const menu = document.getElementById('groupListMenu');
    const options = document.getElementById('groupListOptions');
    const create = document.getElementById('createGroupListBtn');
    const remove = document.getElementById('deleteGroupListBtn');
    const state = window.publisherGroupListState;
    if (!toggle || !options || !state) return;
    const query = String(search?.value || '').trim().toLocaleLowerCase();
    if (search) search.disabled = state.loading || !!state.error;
    const lists = Array.isArray(state.lists) ? state.lists : [];
    const current = lists.find(list => String(list.id) === String(state.current?.id));
    toggle.disabled = state.loading || !!state.error || !lists.length;
    toggle.title = state.error || '';
    currentLabel.textContent = state.loading ? 'Loading lists…'
      : state.error ? 'Could not load lists'
        : current?.name || 'Select group list';

    options.replaceChildren();
    const appendMessage = message => {
      const empty = document.createElement('div');
      empty.className = 'group-list-empty';
      empty.setAttribute('role', 'status');
      empty.textContent = message;
      options.appendChild(empty);
    };
    if (state.loading) {
      appendMessage('Loading lists…');
    } else if (state.error) {
      appendMessage(state.error);
    } else if (!lists.length) {
      appendMessage('No group lists available');
    } else {
      const matches = lists.filter(list => !query || String(list.name || '').toLocaleLowerCase().includes(query));
      const currentMatches = matches.some(list => String(list.id) === String(current?.id));
      const renderOption = (list, isCurrentOption = false) => {
        const option = document.createElement('button');
        option.type = 'button';
        option.className = 'group-list-option' + (String(list.id) === String(current?.id) ? ' is-current' : '');
        option.setAttribute('role', 'option');
        option.setAttribute('aria-selected', String(String(list.id) === String(current?.id)));
        option.dataset.groupListId = String(list.id);
        const name = document.createElement('span');
        name.className = 'group-list-option__name';
        name.textContent = list.name || 'Untitled list';
        option.appendChild(name);
        if (isCurrentOption) {
          const badge = document.createElement('small');
          badge.className = 'group-list-option__current';
          badge.textContent = 'Current';
          option.appendChild(badge);
        }
        options.appendChild(option);
      };
      if (current && !currentMatches) renderOption(current, true);
      matches.forEach(list => renderOption(list));
      if (!matches.length) appendMessage('No matching lists');
    }
    if (menu) toggle.setAttribute('aria-expanded', String(!menu.hidden));
    if (create) create.disabled = state.loading || !!state.error || !document.querySelector('#groups .gchk:checked');
    if (remove) remove.disabled = state.loading || !!state.error || !state.current?.canDelete;
  }

  function setGroupListMenuOpen(open) {
    const toggle = document.getElementById('groupListToggle');
    const menu = document.getElementById('groupListMenu');
    if (!toggle || !menu) return;
    menu.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) document.getElementById('groupListSearch')?.focus();
  }

  function chooseGroupList(listId) {
    setGroupListMenuOpen(false);
    window.selectPublisherGroupList?.(listId);
    document.getElementById('groupListToggle')?.focus();
  }

  function selectedGroupsInOpenList() {
    const allowedIds = new Set((window.publisherGroupListState?.current?.groupIds || []).map(String));
    return [...document.querySelectorAll('#groups .gchk:checked')]
      .map(box => {
        const id = String(box.dataset.groupId || '');
        const row = box.closest('.group-row');
        return id && allowedIds.has(id) ? { id, name: row?.querySelector('.gname')?.textContent?.trim() || 'Untitled group' } : null;
      })
      .filter(Boolean);
  }

  function renderSelectedGroupPreview(groups) {
    const preview = document.getElementById('groupListSelectedPreview');
    if (!preview) return;
    preview.replaceChildren();
    preview.hidden = !groups.length;
    if (!groups.length) return;
    const list = document.createElement('ul');
    groups.forEach(group => {
      const item = document.createElement('li');
      item.textContent = group.name;
      list.appendChild(item);
    });
    preview.appendChild(list);
  }

  function openGroupListDialog(mode) {
    const dialog = document.getElementById('groupListDialog');
    const title = document.getElementById('groupListDialogTitle');
    const message = document.getElementById('groupListDialogMessage');
    const label = document.getElementById('groupListNameLabel');
    const input = document.getElementById('groupListNameInput');
    const confirm = document.getElementById('groupListDialogConfirm');
    const cancel = document.getElementById('groupListDialogCancel');
    const secondary = document.getElementById('groupListDialogSecondary');
    const state = window.publisherGroupListState;
    if (!dialog || !state?.current) return;
    dialog.dataset.mode = mode;
    dialog.dataset.listId = String(state.current.id);
    dialog.dataset.accountId = String(typeof accSelId !== 'undefined' ? accSelId : '');
    if (mode === 'create' || mode === 'next-confirm') {
      const selectedGroups = selectedGroupsInOpenList();
      const selectedIds = selectedGroups.map(group => group.id);
      if (!selectedIds.length) return showToast('Select at least one group first.', 'err');
      dialog.dataset.groupIds = JSON.stringify(selectedIds);
      if (mode === 'next-confirm') {
        title.textContent = 'Save these groups as a new list?';
        message.textContent = 'Create a reusable list from the selected groups before continuing to Step 2?';
        renderSelectedGroupPreview(selectedGroups);
        label.hidden = true;
        input.hidden = true;
        input.required = false;
        input.value = '';
        cancel.textContent = 'Stay on this step';
        secondary.hidden = false;
        secondary.textContent = 'Continue without saving';
        confirm.textContent = 'Create list';
      } else {
        title.textContent = 'Create group list';
        message.textContent = 'Copy ' + selectedIds.length + ' selected group' + (selectedIds.length === 1 ? '' : 's') + ' from “' + state.current.name + '”. The groups will remain in the original list.';
        renderSelectedGroupPreview([]);
        label.hidden = false;
        input.hidden = false;
        input.required = true;
        input.value = '';
        cancel.textContent = 'Cancel';
        secondary.hidden = true;
        confirm.textContent = 'Create list';
      }
    } else {
      if (!state.current.canDelete) return showToast('The account all-groups list cannot be deleted.', 'err');
      dialog.dataset.groupIds = '';
      title.textContent = 'Delete group list?';
      message.textContent = 'Delete “' + state.current.name + '”? The groups themselves will not be deleted.';
      renderSelectedGroupPreview([]);
      label.hidden = true;
      input.hidden = true;
      input.required = false;
      input.value = '';
      cancel.textContent = 'Cancel';
      secondary.hidden = true;
      confirm.textContent = 'Delete list';
    }
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    if (mode === 'create') input.focus();
    else confirm.focus();
  }

  async function confirmGroupListDialog() {
    const dialog = document.getElementById('groupListDialog');
    const confirm = document.getElementById('groupListDialogConfirm');
    if (!dialog || !confirm) return;
    const state = window.publisherGroupListState;
    const mode = dialog.dataset.mode;
    const accountId = dialog.dataset.accountId;
    const sourceListId = dialog.dataset.listId;
    if (!state?.current || String(state.current.id) !== sourceListId) {
      dialog.close?.();
      return showToast('The open group list changed. Please try again.', 'err');
    }
    confirm.disabled = true;
    try {
      if (mode === 'next-confirm') {
        const title = document.getElementById('groupListDialogTitle');
        const message = document.getElementById('groupListDialogMessage');
        const label = document.getElementById('groupListNameLabel');
        const input = document.getElementById('groupListNameInput');
        const secondary = document.getElementById('groupListDialogSecondary');
        dialog.dataset.mode = 'next-name';
        title.textContent = 'Name the new group list';
        message.textContent = 'The selected groups will be copied. The original list and this post selection will remain unchanged.';
        label.hidden = false;
        input.hidden = false;
        input.required = true;
        input.value = '';
        document.getElementById('groupListDialogCancel').textContent = 'Cancel';
        secondary.hidden = true;
        confirm.textContent = 'Create list & continue';
        input.focus();
        return;
      }

      if (mode === 'create' || mode === 'next-name') {
        const continueToStepTwo = mode === 'next-name';
        const name = document.getElementById('groupListNameInput')?.value.trim() || '';
        if (!name) return showToast('Enter a list name.', 'err');
        const groupIds = JSON.parse(dialog.dataset.groupIds || '[]');
        const response = await fetch('/group-lists', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, accountId, sourceListId, groupIds })
        });
        const result = await response.json();
        if (!response.ok || !result.success || !result.list?.id) throw new Error(result.error || 'Could not create group list');
        dialog.close?.();
        if (continueToStepTwo) {
          await window.reloadPublisherGroupLists?.();
          const selectedIds = new Set(groupIds.map(String));
          document.querySelectorAll('#groups .gchk').forEach(box => { box.checked = selectedIds.has(String(box.dataset.groupId || '')); });
          if (typeof syncSelectAll === 'function') syncSelectAll();
          rememberGroups();
          setPublisherTab(1);
          showToast('Group list created. Continuing to Step 2 with the selected groups.', 'ok');
        } else {
          await window.reloadPublisherGroupLists?.({ selectId: result.list.id });
          document.querySelectorAll('#groups .gchk').forEach(box => { box.checked = false; });
          showToast('Group list created. The original list was not changed.', 'ok');
        }
      } else if (mode === 'delete') {
        const response = await fetch('/group-lists/' + encodeURIComponent(sourceListId), { method: 'DELETE' });
        const result = await response.json();
        if (!response.ok || !result.success) throw new Error(result.error || 'Could not delete group list');
        dialog.close?.();
        await window.reloadPublisherGroupLists?.({ selectId: 'account:' + accountId });
        showToast('Group list deleted. The groups themselves were kept.', 'ok');
      }
    } catch (error) {
      showToast(error.message || 'Group list request failed.', 'err');
    } finally {
      confirm.disabled = false;
      renderGroupListControls();
      applyGroupSearch();
      updatePublisherUI();
    }
  }

  function updateCounts() {
    const editor = document.getElementById('editor');
    const messageCount = document.getElementById('messageCount');
    if (messageCount) messageCount.textContent = getMessage().length + ' characters';
    const descriptionCount = document.getElementById('marketDescCount');
    if (descriptionCount) descriptionCount.textContent = value('mpDesc').length + ' characters';
    updateMediaCount();
    updateGroupUI();
    if (editor) editor.setAttribute('aria-label', 'Post message editor');
  }

  function marketReady() {
    const account = typeof accSelId !== 'undefined' && !!accSelId;
    const type = value('mpType') || 'vehicle';
    const photos = getUploaded().length > 0;
    const location = !!value('mpLocation');
    const price = !!value('mpPrice');
    const desc = !!value('mpDesc');
    const vehicle = type !== 'item';
    const vehicleType = value('mpVehicleType') || 'Motorcycle';
    const motorcycle = vehicle && vehicleType.toLowerCase() === 'motorcycle';
    const details = location && (!vehicle || (!!value('mpVehicleType') && !!value('mpYear') && !!value('mpMake') && !!value('mpModel')));
    const motorcycleDetails = !motorcycle || (!!value('mpMileage') && !!value('mpFuelType') && !!value('mpTransmission'));
    return {
      ready: account && photos && details && motorcycleDetails && price && desc,
      missing: [
        !account && 'account',
        !photos && 'at least 1 photo',
        !details && 'vehicle details',
        motorcycle && !motorcycleDetails && 'motorcycle details',
        !price && 'price',
        !desc && 'description'
      ].filter(Boolean)
    };
  }

  function postReady() {
    const account = typeof accSelId !== 'undefined' && !!accSelId;
    const groupsSelected = document.querySelectorAll('#groups .gchk:checked').length > 0;
    const content = !!getMessage() || getUploaded().length > 0;
    return { ready: account && content, missing: [!account && 'account', !content && 'message or media'].filter(Boolean), account, groupsSelected, content };
  }

  window.updatePublisherUI = function () {
    const marketGroups = document.querySelectorAll('#groups .gchk:checked').length;
    const inMarketAccountStep = isMarket && window.marketplaceStep === 'account';
    const inMarketGroupStep = isMarket && window.marketplaceStep === 'groups';
    const state = sharedPublisher
      ? (isMarket ? marketReady() : postReady())
      : inMarketAccountStep
      ? { ready: false, missing: ['account'] }
      : inMarketGroupStep
      ? { ready: true, missing: [] }
      : (isMarket ? marketReady() : postReady());
    const publish = document.getElementById('publishBtn');
    if (publish) {
      publish.disabled = !state.ready;
      publish.title = state.ready ? (inMarketGroupStep ? 'Publish to Marketplace and any selected groups' : (isMarket ? 'Continue to optional group selection' : 'Start publishing')) : 'Complete: ' + state.missing.join(', ');
      publish.setAttribute('aria-disabled', String(!state.ready));
    }
    const previous = document.getElementById('marketplacePreviousBtn');
    if (previous) previous.style.display = isMarket && !inMarketAccountStep ? '' : 'none';
    const req = document.getElementById('publishRequirements');
    if (req) {
      req.classList.toggle('is-ready', state.ready);
      req.textContent = state.ready ? 'All required information is ready.' : 'Still needed: ' + state.missing.join(' · ');
    }
    const status = document.getElementById('stickyActionStatus');
    if (status) {
      const hasDirty = typeof dirty !== 'undefined' && dirty;
      status.classList.toggle('is-dirty', hasDirty);
      status.innerHTML = '<strong>' + (hasDirty ? 'Unsaved changes' : (state.ready ? (inMarketGroupStep ? 'Ready to publish' : (isMarket ? 'Ready for Next' : 'Ready to publish')) : 'Complete the required fields')) + '</strong><span>' + (state.ready ? (inMarketGroupStep ? 'The listing will be published to Marketplace and any selected groups.' : (isMarket ? 'The next step lets you optionally choose groups.' : 'Your post is ready for review.')) : 'Still needed: ' + state.missing.join(' · ')) + '</span>';
    }
    renderProgress(state);
    updateCounts();
  };

  function renderProgress(state) {
    const nav = document.getElementById('publisherProgress');
    if (!nav) return;
    nav.querySelectorAll('.progress-step').forEach((step, index) => {
      step.classList.toggle('is-current', index === currentPublisherTab);
      step.classList.toggle('is-complete', index < currentPublisherTab);
      step.classList.remove('is-warning');
      step.setAttribute('aria-current', index === currentPublisherTab ? 'step' : 'false');
    });
  }

  window.toggleMoreFormatting = function () {
    const more = document.getElementById('advancedFormat');
    const button = document.getElementById('moreFormatBtn');
    if (!more || !button) return;
    more.hidden = !more.hidden;
    button.setAttribute('aria-expanded', String(!more.hidden));
    button.innerHTML = icon(more.hidden ? 'chevronDown' : 'chevronUp', 13) + (more.hidden ? ' More' : ' Less');
  };

  window.clearPostMessage = function () {
    const editor = document.getElementById('editor');
    if (!editor || !getMessage()) return;
    showConfirm({ icon: 'trash', title: 'Clear this message?', msg: 'The current message will be removed.', yesText: 'Clear', onYes: () => { editor.innerHTML = ''; if (typeof dirty !== 'undefined') dirty = true; updatePublisherUI(); } });
  };

  function restoreMarketFields() {
    if (isMarket) {
      localStorage.removeItem(recoveryKey);
      localStorage.removeItem('publisherGroups_default');
    }
  }

  function rememberMarketFields(event) {
    // Marketplace fields intentionally remain in memory only for the current page.
  }

  buildProgress();
  setupStickyActions();
  setupMediaDropzone();
  restoreMarketFields();

  listen(document, 'input', event => {
    if (event.target.matches('#editor, #mpDesc, #mpLocation, #mpMake, #mpModel, #mpPrice')) {
      if (typeof dirty !== 'undefined') dirty = true;
      rememberMarketFields(event);
      updatePublisherUI();
    }
  }, true);
  listen(document, 'change', event => {
    if (event.target.matches('#mpType, #mpVehicleType, #mpYear, #mpMake, #mpModel, #mpFuelType, #mpTransmission, #mpPromote')) {
      rememberMarketFields(event);
      updatePublisherUI();
    }
    if (event.target.matches('#groups .gchk')) { rememberGroups(); updatePublisherUI(); }
    if (!isMarket && event.target.matches('#selectAll')) { rememberGroups(); updatePublisherUI(); }
  }, true);
  const groupSearch = document.getElementById('groupSearch');
  if (groupSearch) listen(groupSearch, 'input', applyGroupSearch);
  const groupListSearch = document.getElementById('groupListSearch');
  if (groupListSearch) listen(groupListSearch, 'input', renderGroupListControls);
  const groupListToggle = document.getElementById('groupListToggle');
  const groupListPicker = document.getElementById('groupListPicker');
  const groupListDialog = document.getElementById('groupListDialog');
  const groupListOptions = document.getElementById('groupListOptions');
  listen(document.getElementById('groupPagePrevious'), 'click', () => {
    groupPage = Math.max(1, groupPage - 1);
    applyPublisherGroupPagination();
    updateGroupUI();
  });
  listen(document.getElementById('groupPageNext'), 'click', () => {
    groupPage += 1;
    applyPublisherGroupPagination();
    updateGroupUI();
  });
  listen(groupListToggle, 'click', () => setGroupListMenuOpen(document.getElementById('groupListMenu')?.hidden));
  listen(groupListToggle, 'keydown', event => {
    if (event.key !== 'ArrowDown') return;
    event.preventDefault();
    setGroupListMenuOpen(true);
  });
  listen(groupListOptions, 'click', event => {
    const option = event.target.closest ? event.target.closest('[data-group-list-id]') : null;
    if (option) chooseGroupList(option.dataset.groupListId);
  });
  listen(document, 'click', event => {
    if (groupListPicker && !groupListPicker.contains(event.target)) setGroupListMenuOpen(false);
  });
  listen(document, 'keydown', event => {
    if (event.key !== 'Escape' || document.getElementById('groupListMenu')?.hidden) return;
    setGroupListMenuOpen(false);
    groupListToggle?.focus();
  });
  listen(document.getElementById('createGroupListBtn'), 'click', () => openGroupListDialog('create'));
  listen(document.getElementById('deleteGroupListBtn'), 'click', () => openGroupListDialog('delete'));
  listen(document.getElementById('groupListDialogConfirm'), 'click', confirmGroupListDialog);
  listen(document.getElementById('groupListDialogCancel'), 'click', () => groupListDialog?.close?.());
  listen(document.getElementById('groupListDialogSecondary'), 'click', () => {
    if (groupListDialog?.dataset.mode !== 'next-confirm') return;
    groupListDialog.close?.();
    setPublisherTab(1);
  });
  listen(document.getElementById('groupListNameInput'), 'keydown', event => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    document.getElementById('groupListDialogConfirm')?.click();
  });
  listen(groupListDialog, 'click', event => { if (event.target === groupListDialog) groupListDialog.close?.(); });
  listen(window, 'publisher:grouplists-loaded', () => {
    renderGroupListControls();
    restoreGroups();
    applyGroupSearch();
    updatePublisherUI();
  });
  listen(window, 'publisher:grouplist-changed', () => {
    renderGroupListControls();
    restoreGroups();
    applyGroupSearch();
    updatePublisherUI();
  });

  listen(document, 'click', event => {
    const button = event.target.closest ? event.target.closest('#publishBtn') : null;
    if (!button || button.disabled || button.dataset.testConfirmed === '1') return;
    const prefs = typeof getPrefs === 'function' ? getPrefs() : { dryRun: false };
    if (!prefs.dryRun) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    showConfirm({
      icon: 'warn',
      title: 'Test Mode is ON',
      msg: 'This will fill in the form but will NOT publish to Facebook. Continue?',
      yesText: 'Continue in Test Mode',
      yesBg: '#fd7e14',
      onYes: () => {
        button.dataset.testConfirmed = '1';
        button.click();
        setTimeout(() => { delete button.dataset.testConfirmed; }, 250);
      }
    });
  }, true);

  const groupRoot = document.getElementById('groups');
  if (groupRoot) {
    groupObserver = new MutationObserver(() => { restoreGroups(); applyGroupSearch(); updatePublisherUI(); });
    groupObserver.observe(groupRoot, { childList: true, subtree: true });
  }
  uiInterval = setInterval(updatePublisherUI, 900);
  updatePublisherUI();

  window.__publisherUiCleanup = () => {
    cleanupHandlers.splice(0).forEach(cleanup => cleanup());
    groupObserver?.disconnect();
    groupObserver = null;
    if (uiInterval) clearInterval(uiInterval);
    uiInterval = null;
    document.getElementById('stickyActionBar')?.remove();
    document.getElementById('publisherProgress')?.remove();
    document.getElementById('publisherTabs')?.remove();
  };
})();
})();
