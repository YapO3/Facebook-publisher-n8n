// === public/js/drafts.js（?draft= 自动载入，支持 Group & Marketplace） ===

async function buildCurrentDraftPayload() {
  // 🌟 自动判断当前是 Group 还是 Marketplace
  const mode = (typeof currentMode !== 'undefined' && currentMode === 'market') ? 'marketplace' : 'group';
  const sharedPublisher = document.body?.dataset.publisherShared === 'true';
  const ed = document.getElementById('editor');
  
  // 收集图片（通用）
  const galleryImages = typeof galItems === 'function' && document.getElementById('thumbs')
    ? galItems().map(i => decodeURIComponent(i.src.split('/images/')[1] || '')).filter(Boolean)
    : [];
  const images = galleryImages.length
    ? galleryImages
    : (typeof uploaded !== 'undefined' && Array.isArray(uploaded) ? [...uploaded] : []);
  let payload;

  if (mode === 'marketplace') {
    // ===== 🛒 Marketplace 收集逻辑 =====
    const v = id => { const el = document.getElementById(id); return el ? el.value.trim() : ''; };
    const listingType = v('mpType') || 'vehicle';
    const extra = {
      listingType, vehicleType: listingType === 'item' ? '' : (v('mpVehicleType') || 'Motorcycle'), location: v('mpLocation'),
      year: v('mpYear'), make: v('mpMake'), model: v('mpModel'), mileage: v('mpMileage'),
      fuelType: v('mpFuelType'), transmission: v('mpTransmission'), price: v('mpPrice'),
      description: v('mpDesc'), promote: document.getElementById('mpPromote')?.checked || false,
    };
    if (!extra.description && !images.length) throw new Error('Nothing to save');
    
    let acc = null;
    if (sharedPublisher && typeof accSelId !== 'undefined' && Array.isArray(accStepList)) {
      acc = accStepList.find(a => String(a.id) === String(accSelId)) || null;
    }
    if (typeof marketplaceAccounts !== 'undefined' && typeof marketplaceAccountId !== 'undefined') {
      acc = acc || marketplaceAccounts.find(a => String(a.id) === String(marketplaceAccountId)) || null;
    }
    if (!acc && !sharedPublisher) {
      try { acc = ((await (await fetch('/accounts')).json()).find(a => a.active)) || null; } catch (e) {}
    }

    payload = {
      mode,
      extra,
      images,
      groups: typeof selectedMarketplaceGroups === 'function' ? selectedMarketplaceGroups() : [],
      message: extra.description,
      messageHtml: (extra.description || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\n/g,'<br>'),
      name: ((extra.year + ' ' + extra.make + ' ' + extra.model).trim() || extra.description.split('\n')[0] || 'Marketplace Draft').slice(0, 40),
      account: acc ? { id: acc.id, name: acc.name, fbName: acc.fbName || '', email: acc.email } : null,
    };
  } else {
    // ===== 👥 Group Post 收集逻辑 =====
    const message = ed ? ed.innerText.replace(/\u00a0/g, ' ').trim() : String(window.__publisherPostContent?.message || '').trim();
    if (!message && !images.length) throw new Error('Nothing to save');
    
    const groups = [...document.querySelectorAll('.gchk:checked')].map(c => {
      const row = (typeof rowOf === 'function') ? rowOf(c) : c.parentElement;
      return { name: ((row.querySelector('.gname') || {}).textContent || '').trim(), url: c.dataset.groupUrl || c.value, groupId: c.dataset.groupId || '' };
    });
    const acc = (typeof accStepList !== 'undefined') ? accStepList.find(a => String(a.id) === String(accSelId)) : null;
    
    payload = { 
      mode, 
      name: (message.split('\n')[0] || 'Draft').slice(0, 40),
      message, 
      messageHtml: ed ? ed.innerHTML : String(window.__publisherPostContent?.messageHtml || ''), 
      images, 
      groups,
      account: acc ? { id: acc.id, name: acc.name, fbName: acc.fbName || '', email: acc.email } : null 
    };
  }

  const planRef = window.__publisherPlanReference;
  if (planRef) {
    if (planRef.planId && planRef.planVersionId) {
      payload.planId = String(planRef.planId);
      payload.planVersionId = String(planRef.planVersionId);
    }
    payload.sourceDraftId = Number(planRef.sourceDraftId) || null;
    if (String(planRef.sourceDraftName || '').trim()) payload.name = String(planRef.sourceDraftName).trim().slice(0, 100);
  }
  return payload;
}

/* 📤 从 ?draft=id 自动载入草稿到 Publisher 页 */
(function checkLoad(){
  const m = location.search.match(/draft=(\d+)/);
  if (!m) return;
  history.replaceState(null, '', location.pathname);
  
  (async () => {
    const d = await (await fetch('/drafts/get?id=' + m[1])).json();
    if (!d) { showToast('Draft not found', 'err'); return; }
    window.__publisherPlanReference = {
      planId: d.extra?.planId ? String(d.extra.planId) : '',
      planVersionId: d.extra?.planVersionId ? String(d.extra.planVersionId) : '',
      sourceDraftId: d.id,
      sourceDraftName: String(d.name || '')
    };

    // 1. 还原图片（Group 和 Marketplace 通用）
    if (typeof uploaded !== 'undefined' && Array.isArray(uploaded) &&
        (uploaded.length === 0 || typeof uploaded[0] === 'string')) {
      (d.images || []).forEach(n => { if (!uploaded.includes(n)) uploaded.push(n); });
      if (typeof renderThumbs === 'function') renderThumbs();
      if (typeof buildGallery === 'function') buildGallery();
    }

    // 2. 根据 mode 还原表单字段
    if (d.mode === 'marketplace') {
      // ===== 🛒 Marketplace 还原 =====
      window.__marketplaceDraftAccountId = d.account ? String(d.account.id) : '';
      if (typeof setMode === 'function') setMode('market');
      const x = d.extra || {};
      const setV = (id, val, fireChange = true) => {
        const el = document.getElementById(id);
        if (!el || val === undefined || val === '') return;
        el.value = val;
        if (fireChange) el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      
      const listingType = x.listingType === 'item' ? 'item' : 'vehicle';
      if (typeof selectListingType === 'function') selectListingType(listingType);
      else setV('mpType', listingType);
      setV('mpVehicleType', listingType === 'vehicle' ? (x.vehicleType || 'Motorcycle') : x.vehicleType); 
      setV('mpLocation', x.location);
      setV('mpYear', x.year); 
      setV('mpMake', x.make); 
      setV('mpModel', x.model, false); 
      setV('mpMileage', x.mileage);
      setV('mpFuelType', x.fuelType); 
      setV('mpTransmission', x.transmission); 
      setV('mpPrice', x.price);
      setV('mpDesc', x.description);
      
      const pr = document.getElementById('mpPromote'); 
      if (pr) pr.checked = !!x.promote;

      // [RULE: drafts.marketplace-account-restore]
      // Marketplace accounts load asynchronously after this draft request.
      // Wait for the list, then restore the draft target without switching Facebook.
      if (d.account && typeof marketplaceAccounts !== 'undefined') {
        const restoreMarketplaceAccount = () => {
          const account = marketplaceAccounts.find(item => String(item.id) === String(d.account.id));
          if (!account) {
            if (typeof marketplaceAccountsLoaded !== 'undefined' && !marketplaceAccountsLoaded) return false;
            marketplaceAccountId = '';
            window.marketplaceAccountId = '';
            if (typeof renderMarketplaceAccounts === 'function') renderMarketplaceAccounts();
            return true;
          }
          marketplaceAccountId = String(account.id);
          window.marketplaceAccountId = marketplaceAccountId;
          if (typeof renderMarketplaceAccounts === 'function') renderMarketplaceAccounts();
          if (typeof loadMarketplaceAccountGroups === 'function') loadMarketplaceAccountGroups();
          return true;
        };
        if (!restoreMarketplaceAccount()) {
          const timer = setInterval(() => {
            if (restoreMarketplaceAccount()) clearInterval(timer);
          }, 200);
          setTimeout(() => clearInterval(timer), 6000);
        }
      }
      
      if (typeof syncMarketVisibility === 'function') syncMarketVisibility();
      showToast('Marketplace Draft loaded', 'ok');
      
    } else {
      // ===== 👥 Group Post 还原 =====
      const ed = document.getElementById('editor');
      const message = String(d.message || '');
      const messageHtml = String(d.messageHtml || message.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>'));
      window.__publisherPostContent = { message, messageHtml };
      if (ed) ed.innerHTML = messageHtml;

      // 还原群和账户（需要等 DOM 渲染完）
      const markGroups = () => {
        const t = setInterval(() => {
          const boxes = document.querySelectorAll('.gchk');
          if (!boxes.length) return;
          boxes.forEach(c => { c.checked = (d.groups || []).some(g => (g.groupId && String(g.groupId) === String(c.dataset.groupId)) || (!g.groupId && g.url === (c.dataset.groupUrl || c.value))); });
          if (typeof syncSelectAll === 'function') syncSelectAll();
          clearInterval(t);
        }, 300);
        setTimeout(() => clearInterval(t), 6000);
      };
      
      if (d.account && typeof accStepList !== 'undefined') {
        const t = setInterval(() => {
          if (accStepList.some(a => String(a.id) === String(d.account.id))) {
            accSelId = String(d.account.id);
            if (typeof renderAccDD === 'function') renderAccDD();
            if (typeof applyGroupFilter === 'function') applyGroupFilter();
            clearInterval(t); 
            markGroups();
          }
        }, 200);
        setTimeout(() => { clearInterval(t); markGroups(); }, 6000);
      } else {
        markGroups();
      }
      showToast('Group Draft loaded', 'ok');
    }
  })();
})();

