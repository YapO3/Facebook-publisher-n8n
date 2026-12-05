// === public/js/prefs.js ===
// [RULE: settings.schedule-card-size]
const DEFAULT_WAIT_SEC = 180;
const DEFAULT_PREFS = {
  dryRun: false,
  closeTab: true,
  waitSec: DEFAULT_WAIT_SEC,
  liveLog: true,
  scheduleCardLarge: false,
  toastOpacity: 0.92
};
function getPrefs() {
  try {
    const prefs = Object.assign({}, DEFAULT_PREFS, JSON.parse(localStorage.getItem('fb_prefs') || '{}'));
    prefs.waitSec = DEFAULT_WAIT_SEC;
    return prefs;
  } catch (e) { return Object.assign({}, DEFAULT_PREFS); }
}
function savePrefs(patch) {
  const p = Object.assign(getPrefs(), patch || {});
  p.waitSec = DEFAULT_WAIT_SEC;
  localStorage.setItem('fb_prefs', JSON.stringify(p));
  if (patch && Object.prototype.hasOwnProperty.call(patch, 'closeTab')) syncCloseTabPreference(p.closeTab);
  if (patch && Object.prototype.hasOwnProperty.call(patch, 'dryRun')) syncTestModePreference(p.dryRun);
  if (typeof applyLiveLogVisibility === 'function') applyLiveLogVisibility();
  if (typeof applyScheduleCardSize === 'function') applyScheduleCardSize();
  if (typeof applyToastPreferences === 'function') applyToastPreferences(p);
  return p;
}
function getWaitSec() {
  return DEFAULT_WAIT_SEC;
}

function applyLiveLogVisibility() {
  const visible = getPrefs().liveLog !== false;
  document.querySelectorAll('[data-live-log]').forEach(el => {
    el.style.display = visible ? '' : 'none';
  });
  document.body.classList.toggle('live-log-hidden', !visible);
}

function syncCloseTabPreference(on) {
  fetch('/settings/close-tab', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ on: !!on }) }).catch(() => {});
}

function syncTestModePreference(on) {
  fetch('/settings/testmode', { method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ on: !!on }) }).catch(() => {});
}

/* The server value is authoritative; do not overwrite it from a stale local default. */
async function syncServerTestMode() {
  try {
    const response = await fetch('/settings/testmode');
    if (!response.ok) return;
    const data = await response.json();
    if (typeof data.on !== 'boolean') return;
    const prefs = getPrefs();
    if (prefs.dryRun !== data.on) {
      prefs.dryRun = data.on;
      localStorage.setItem('fb_prefs', JSON.stringify(prefs));
    }
    const control = document.getElementById('setDryRunChk');
    if (control) control.checked = data.on;
    if (typeof refreshPrefHint === 'function') refreshPrefHint();
  } catch (e) {}
}

applyLiveLogVisibility();
syncServerTestMode();

window.addEventListener('storage', event => {
  if (event.key !== 'fb_prefs') return;
  applyLiveLogVisibility();
  if (typeof applyScheduleCardSize === 'function') applyScheduleCardSize();
});

try {
  if (localStorage.getItem('fb_prefs')) syncCloseTabPreference(getPrefs().closeTab);
} catch (e) {}
