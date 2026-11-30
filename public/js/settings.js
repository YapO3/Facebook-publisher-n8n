// === public/js/settings.js ===
function flashSaved(){
  const s = document.getElementById('prefSaved');
  if (s) { s.style.opacity = 1; clearTimeout(s._h); s._h = setTimeout(() => s.style.opacity = 0, 1200); }
}

// [RULE: settings.preferences]
function renderToastPreferences(prefs = getPrefs()) {
  const opacity = document.getElementById('setToastOpacity');
  const opacityValue = document.getElementById('setToastOpacityValue');
  const safeOpacity = Math.max(0.2, Math.min(1, Number(prefs.toastOpacity) || 0.92));
  if (opacity && document.activeElement !== opacity) opacity.value = String(safeOpacity);
  if (opacityValue) opacityValue.textContent = Math.round(safeOpacity * 100) + '%';
  if (typeof applyToastPreferences === 'function') applyToastPreferences(prefs);
}

function onToastPreferenceChange() {
  const opacity = document.getElementById('setToastOpacity');
  const prefs = savePrefs({
    toastOpacity: Math.max(0.2, Math.min(1, Number(opacity?.value) || 0.92))
  });
  renderToastPreferences(prefs);
  flashSaved();
}

let dealershipSettings = { logoUrl: '', phone: '', ready: false };
function setDealershipSettingsStatus(message, isError) {
  const el = document.getElementById('dealershipSettingsStatus');
  if (!el) return;
  el.textContent = message;
  el.style.color = isError ? '#d9534f' : '';
}

function renderDealershipLogo(url) {
  const preview = document.getElementById('dealershipLogoPreview');
  if (!preview) return;
  if (!url) {
    preview.textContent = 'No logo uploaded';
    preview.style.opacity = '.7';
    return;
  }
  preview.style.opacity = '1';
  preview.innerHTML = '<img src="' + String(url).replace(/"/g, '&quot;') + '" alt="Dealership logo" style="display:block;max-width:100%;max-height:120px;object-fit:contain;border-radius:8px">';
}

async function loadDealershipSettings() {
  try {
    const response = await fetch('/settings/dealership', { cache: 'no-store' });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    dealershipSettings = await response.json();
    const phone = document.getElementById('setDealershipPhone');
    if (phone) phone.value = dealershipSettings.phone || '';
    renderDealershipLogo(dealershipSettings.logoUrl || '');
    setDealershipSettingsStatus(dealershipSettings.ready ? 'Configured' : 'Logo and phone are required', !dealershipSettings.ready);
  } catch (error) {
    setDealershipSettingsStatus('Unable to load dealership details', true);
    console.error('Failed to load dealership settings:', error);
  }
}

function previewDealershipLogo(input) {
  const file = input?.files?.[0];
  if (!file) {
    renderDealershipLogo(dealershipSettings.logoUrl || '');
    return;
  }
  if (!/^image\/(png|jpeg|webp|gif)$/i.test(file.type) || file.size > 8 * 1024 * 1024) {
    input.value = '';
    setDealershipSettingsStatus('Choose a PNG, JPG, WEBP, or GIF image up to 8 MB', true);
    return;
  }
  const preview = document.getElementById('dealershipLogoPreview');
  if (!preview) return;
  const objectUrl = URL.createObjectURL(file);
  preview.style.opacity = '1';
  preview.innerHTML = '<img src="' + objectUrl + '" alt="New dealership logo" style="display:block;max-width:100%;max-height:120px;object-fit:contain;border-radius:8px">';
  setDealershipSettingsStatus('New logo selected. Click Save Dealership Details.', false);
}

function readDealershipLogo(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Unable to read logo file'));
    reader.readAsDataURL(file);
  });
}

async function saveDealershipSettings() {
  const phoneInput = document.getElementById('setDealershipPhone');
  const logoInput = document.getElementById('setDealershipLogo');
  const button = document.getElementById('saveDealershipBtn');
  const phone = String(phoneInput?.value || '').trim();
  const validPhone = /^[+0-9()\-\s]{7,25}$/.test(phone) && (phone.match(/\d/g) || []).length >= 7;
  if (!validPhone) {
    setDealershipSettingsStatus('Enter a valid phone number', true);
    phoneInput?.focus();
    return;
  }
  if (!dealershipSettings.logoUrl && !logoInput?.files?.[0]) {
    setDealershipSettingsStatus('Upload a dealership logo before saving', true);
    return;
  }
  if (button) { button.disabled = true; button.textContent = 'Saving...'; }
  try {
    const file = logoInput?.files?.[0];
    const response = await fetch('/settings/dealership', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone,
        logoName: file?.name || '',
        logoDataBase64: file ? await readDealershipLogo(file) : ''
      })
    });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.error || 'Unable to save dealership details');
    dealershipSettings = data;
    if (logoInput) logoInput.value = '';
    renderDealershipLogo(data.logoUrl || '');
    setDealershipSettingsStatus('Configured and saved', false);
    flashSaved();
  } catch (error) {
    setDealershipSettingsStatus(error.message || 'Unable to save dealership details', true);
    showToast(error.message || 'Unable to save dealership details', 'err');
  } finally {
    if (button) { button.disabled = false; button.innerHTML = icon('check', 14) + ' Save Dealership Details'; }
  }
}

/* 进入页面时：把已保存的设置回显到控件上 */
function syncPrefsUI(){
  const p = getPrefs();
  const d = document.getElementById('setDryRunChk'); if (d) d.checked = !!p.dryRun;
  const c = document.getElementById('setCloseTabChk'); if (c) c.checked = !!p.closeTab;
  const l = document.getElementById('setLiveLogChk'); if (l) l.checked = p.liveLog !== false;
  renderToastPreferences(p);
  syncAdminModeUI();
  loadDealershipSettings();
}

window.addEventListener('storage', event => {
  if (event.key !== 'fb_prefs') return;
  renderToastPreferences(getPrefs());
});

async function syncAdminModeUI(){
  const el = document.getElementById('setAdminModeChk');
  if (!el) return;
  try {
    const response = await fetch('/settings/admin');
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const data = await response.json();
    el.checked = !!data.on;
  } catch (error) {
    el.checked = false;
    console.error('Failed to load Admin Mode:', error);
  }
}

async function onAdminModeChange(){
  const el = document.getElementById('setAdminModeChk');
  if (!el) return;
  const on = !!el.checked;
  el.disabled = true;
  try {
    const response = await fetch('/settings/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ on })
    });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.error || 'Unable to save Admin Mode');
    el.checked = !!data.on;
    flashSaved();
  } catch (error) {
    el.checked = !on;
    showToast(error.message || 'Unable to save Admin Mode', 'err');
  } finally {
    el.disabled = false;
  }
}

(function(){
  const pt = document.getElementById('pageTitle'); if (pt) pt.innerHTML = icon('settings', 18) + ' Settings';
  const ns = document.getElementById('navSettingsBtn'); if (ns) ns.classList.add('active');
  syncPrefsUI();   // 🌟 进入页面立即回显
})();
