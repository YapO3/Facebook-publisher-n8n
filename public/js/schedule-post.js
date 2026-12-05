/* 🌟 兜底：页面漏加载 drafts-page.js 时，看板依旧能渲染 */
window.esc      = window.esc      || function(s){ return (s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); };
window.isVideo  = window.isVideo  || function(n){ return /\.(mp4|webm|mov|mkv|avi)$/i.test(n || ''); };
window.fmtDay   = window.fmtDay   || function(t){ const d = new Date(t); return isNaN(d) ? '' : d.getDate() + ' ' + ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getMonth()] + ' ' + d.getFullYear(); };
window.tzLabel  = window.tzLabel  || function(){ const o = -new Date().getTimezoneOffset() / 60; return 'GMT' + (o >= 0 ? '+' : '') + o; };
window.draftCache  = window.draftCache  || [];
window.renderDrafts = window.renderDrafts || function(){};

// === public/js/schedule-post.js（排程管理模块 · 最终版） ===
let schedCache = [], schedDraftId = null, schedSnapshot = null, schedLast = '', schedulesLoaded = false;
const scheduleOptimisticItems = new Map();
let scheduleLoadError = null, timelineLoadError = null;
let scheduleFallbackTimer = null, timelineFallbackTimer = null;
let taskControlState = { paused: false, changedAt: null };
let scheduleSectionExpanded = { pending: false, running: false, done: false, failed: false, stopped: false };
let scheduleNotificationPrimed = false;
const scheduleNotificationStates = new Map();

function scheduleNotificationTitle(schedule) {
  return scheduleCardTitle(schedule);
}

// [RULE: drafts.schedule]
function notifyScheduleTransitions(schedules) {
  const nextStates = new Map();
  schedules.forEach(schedule => {
    const id = String(schedule.id);
    const status = scheduleEffectiveStatus(schedule);
    const previous = scheduleNotificationStates.get(id);
    nextStates.set(id, status);
    if (!scheduleNotificationPrimed || previous === status || typeof showToast !== 'function') return;
    const title = scheduleNotificationTitle(schedule);
    if (status === 'running') showToast('Schedule running: ' + title, 'ok');
    if (['done', 'finished', 'completed'].includes(status)) showToast('Schedule finished: ' + title, 'ok');
  });
  scheduleNotificationStates.clear();
  nextStates.forEach((status, id) => scheduleNotificationStates.set(id, status));
  scheduleNotificationPrimed = true;
}

function renderTaskControlButton(){
  const button = document.getElementById('taskPauseAllBtn');
  if (!button) return;
  const paused = !!taskControlState.paused;
  button.innerHTML = icon(paused ? 'play' : 'pause', 13) + (paused ? ' Resume all' : ' Pause all');
  button.title = paused ? 'Resume all paused and waiting tasks' : 'Pause all running and queued tasks';
  button.classList.toggle('is-paused', paused);
  button.setAttribute('aria-pressed', String(paused));
}

async function loadTaskControl(){
  try {
    const result = await fetchJson('/tasks/control');
    taskControlState = { paused: !!result.paused, changedAt: result.changedAt || null };
    renderTaskControlButton();
    if (schedulesLoaded) renderSchedules();
  } catch (error) {
    console.error('Failed to load task control state:', error);
  }
}

async function toggleAllTasksPause(){
  const button = document.getElementById('taskPauseAllBtn');
  if (button) button.disabled = true;
  try {
    const endpoint = taskControlState.paused ? '/tasks/resume-all' : '/tasks/pause-all';
    const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.error || 'Task control request failed');
    taskControlState = { paused: !!result.paused, changedAt: result.changedAt || null };
    renderTaskControlButton();
    showToast(taskControlState.paused ? 'All tasks paused at the next safe step' : 'All tasks resumed', 'ok');
    await loadSchedules();
  } catch (error) {
    showToast(error.message || 'Task control request failed', 'err');
  } finally {
    if (button) button.disabled = false;
  }
}

async function fetchJson(url){
  const response = await fetch(url);
  if (!response.ok) throw new Error('HTTP ' + response.status + ' while loading ' + url);
  return response.json();
}

function loadErrorHtml(label, retryName){
  return '<div role="alert" style="padding:24px;text-align:center;color:#d9534f;border:1px solid rgba(217,83,79,.35);border-radius:12px;background:rgba(217,83,79,.08)">' +
    '<b>' + icon('warn', 16) + ' ' + label + ' failed to load</b><br><small style="display:block;margin:8px 0 14px;opacity:.8">Check that the worker is running, then try again.</small>' +
    '<button class="mini-btn" data-icon="refresh" style="background:#d9534f;color:#fff" onclick="' + retryName + '()">Retry</button></div>';
}

function renderTimelineIfAvailable() {
  if (typeof renderTimeline !== 'function') return;
  try { renderTimeline(); } catch (error) { console.error('renderTimeline:', error); }
}

// [RULE: settings.schedule-card-size]
function applyScheduleCardSize(){
  if (!document.body || document.body.dataset.page !== 'schedule') return;
  document.body.classList.remove('schedule-cards-large');
  syncStoppedCardSize();
}

function syncStoppedCardSize(){
  if (!document.body || document.body.dataset.page !== 'schedule') return;
  const stoppedBody = document.querySelector('.schedule-column--stopped .schedule-column__body');
  if (!stoppedBody) return;

  const referenceCard = document.querySelector(
    '.schedule-column--pending .schedule-post-card, ' +
    '.schedule-column--running .schedule-post-card, ' +
    '.schedule-column--done .schedule-post-card, ' +
    '.schedule-column--failed .schedule-post-card'
  );
  let width = referenceCard ? referenceCard.getBoundingClientRect().width : 0;
  if (!width) {
    const referenceBody = document.querySelector('.schedule-column--pending .schedule-column__body');
    if (!referenceBody) return;
    const large = document.body.classList.contains('schedule-cards-large');
    const bodyWidth = referenceBody.getBoundingClientRect().width;
    if (large) {
      width = bodyWidth;
    } else {
      const gap = parseFloat(getComputedStyle(referenceBody).columnGap) || 6;
      width = (bodyWidth - gap) / 2;
    }
  }
  if (width > 0) stoppedBody.style.setProperty('--schedule-stopped-card-width', Math.round(width) + 'px');
}

// [RULE: ui.tiktok-post-page]
function schedulePendingLayoutRects(){
  const layout = document.querySelector('.schedule-post-layout');
  if (!layout || document.body?.dataset.pageLabel !== 'TikTok Post') return null;
  const selectors = [
    '.schedule-calendar-panel',
    '.schedule-column--pending',
    '.schedule-column--running',
    '.schedule-column--done'
  ];
  const rects = new Map();
  selectors.forEach(selector => {
    const element = layout.querySelector(selector);
    if (element) rects.set(selector, element.getBoundingClientRect());
  });
  return rects;
}

function animateSchedulePendingLayout(beforeRects){
  if (!beforeRects || !beforeRects.size || document.body?.dataset.pageLabel !== 'TikTok Post') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const layout = document.querySelector('.schedule-post-layout');
  if (!layout) return;
  const animate = () => {
    const moved = [];
    layout.classList.add('is-pending-layout-animating');
    beforeRects.forEach((before, selector) => {
      const element = layout.querySelector(selector);
      if (!element) return;
      const after = element.getBoundingClientRect();
      const x = before.left - after.left;
      const y = before.top - after.top;
      if (Math.abs(x) < 1 && Math.abs(y) < 1) return;
      moved.push({ element, transition: element.style.transition, transform: element.style.transform });
      if (typeof Element !== 'undefined' && typeof Element.prototype.animate === 'function') {
        element.animate([
          { transform: 'translate(' + x + 'px, ' + y + 'px)' },
          { transform: 'translate(0, 0)' }
        ], { duration: 360, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'none' });
        return;
      }
      element.style.transition = 'none';
      element.style.transform = 'translate(' + x + 'px, ' + y + 'px)';
      void element.offsetWidth;
      element.style.transition = 'transform 360ms cubic-bezier(.2,.8,.2,1)';
      element.style.transform = 'translate(0, 0)';
    });
    if (!moved.length) {
      layout.classList.remove('is-pending-layout-animating');
      return;
    }
    window.setTimeout(() => {
      moved.forEach(({ element, transition, transform }) => {
        element.style.transition = transition;
        element.style.transform = transform;
      });
      layout.classList.remove('is-pending-layout-animating');
    }, 390);
  };
  requestAnimationFrame(() => requestAnimationFrame(animate));
}

// Keep the Pending grid row based on Calendar content, not Pending card count.
function syncTikTokPendingHeight(){
  if (!document.body || document.body.dataset.pageLabel !== 'TikTok Post') return;
  const layout = document.querySelector('.schedule-post-layout');
  const calendar = layout?.querySelector('.schedule-calendar-panel');
  const pending = layout?.querySelector('.schedule-column--pending');
  if (!layout || !calendar || !pending) return;
  const expanded = !!scheduleSectionExpanded.pending;
  if (window.innerWidth <= 960 || expanded) {
    layout.style.removeProperty('--tiktok-calendar-row-height');
    pending.style.removeProperty('height');
    pending.style.removeProperty('max-height');
    return;
  }

  layout.style.removeProperty('--tiktok-calendar-row-height');
  pending.style.height = '0px';
  pending.style.maxHeight = '0px';
  const calendarHeight = Math.ceil(calendar.getBoundingClientRect().height);
  pending.style.height = calendarHeight + 'px';
  pending.style.maxHeight = calendarHeight + 'px';
  layout.style.setProperty('--tiktok-calendar-row-height', calendarHeight + 'px');
}

window.addEventListener('resize', syncStoppedCardSize);
window.addEventListener('resize', syncTikTokPendingHeight);

window.addEventListener('storage', event => {
  if (event.key === 'fb_prefs') applyScheduleCardSize();
});

async function openScheduledSchedule(scheduleId) {
  const schedule = schedCache.find(item => String(item.id) === String(scheduleId));
  if (!schedule) return;

  if (typeof openDraft !== 'function' && typeof window.__loadPublisherScript === 'function') {
    await window.__loadPublisherScript('js/drafts-page.js');
  }
  const cache = typeof draftCache !== 'undefined' && Array.isArray(draftCache) ? draftCache : null;
  const liveDraft = cache && cache.find(item => String(item.id) === String(schedule.draftId));
  const snapshot = schedule.snapshot;
  if (!cache || typeof openDraft !== 'function') {
    if (typeof showToast === 'function') showToast('This scheduled post has no viewable snapshot.', 'err');
    return;
  }

  // Keep the stored Draft unchanged, but show the schedule's current account
  // in the read-only modal so account renames are visible there too.
  if (liveDraft) {
    const account = schedule.currentAccount
      ? { ...schedule.currentAccount, name: schedule.currentAccount.fbName || schedule.currentAccount.name || '' }
      : liveDraft.account;
    const temporaryDraft = account ? { ...liveDraft, account } : { ...liveDraft };
    temporaryDraft.__scheduleContext = schedule;
    const temporaryId = `schedule-${schedule.id}`;
    temporaryDraft.id = temporaryId;
    cache.push(temporaryDraft);
    try {
      await openDraft(temporaryId, true);
    } finally {
      const index = cache.indexOf(temporaryDraft);
      if (index >= 0) cache.splice(index, 1);
    }
    return;
  }

  if (!snapshot || !snapshot.mode) {
    if (typeof showToast === 'function') showToast('This scheduled post has no viewable snapshot.', 'err');
    return;
  }

  const temporaryId = snapshot.id || schedule.draftId || `schedule-${schedule.id}`;
  const temporaryDraft = {
    ...snapshot,
    id: temporaryId,
    __scheduleContext: schedule,
    account: schedule.currentAccount
      ? { ...schedule.currentAccount, name: schedule.currentAccount.fbName || schedule.currentAccount.name || '' }
      : snapshot.account || null
  };
  const alreadyInCache = cache.some(item => String(item.id) === String(temporaryId));
  if (!alreadyInCache) cache.push(temporaryDraft);
  try {
    await openDraft(temporaryId, true);
  } finally {
    if (!alreadyInCache) {
      const index = cache.indexOf(temporaryDraft);
      if (index >= 0) cache.splice(index, 1);
    }
  }
}

function openScheduleCardDetails(scheduleId) {
  // [RULE: tiktok.pending-detail]
  if (document.body?.dataset.pageLabel === 'TikTok Post' && typeof window.openTikTokScheduleEditor === 'function') {
    const schedule = schedCache.find(item => String(item.id) === String(scheduleId));
    if (schedule?.snapshot?.mode === 'social' || (schedule?.snapshot?.mode === 'group' && schedule.snapshot.extra?.quickUploadPlatform === 'facebook')) {
      return window.openTikTokScheduleEditor(scheduleId);
    }
  }
  if (document.body?.dataset.page === 'social-publisher' && typeof openSocialScheduleDetails === 'function') {
    return openSocialScheduleDetails(scheduleId);
  }
  return openScheduledSchedule(scheduleId);
}

function retrySchedules(){
  scheduleLoadError = null;
  schedulesLoaded = false;
  renderSchedules();
  loadSchedules();
}

function retryTimeline(){
  timelineLoadError = null;
  loadTimeline();
}

var MONTHS_EN = window.__publisherMonthsEn || ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
window.__publisherMonthsEn = MONTHS_EN;
var dmy = window.__publisherDmy || (t => { const d = new Date(t); return d.getDate() + ' ' + MONTHS_EN[d.getMonth()] + ' ' + d.getFullYear(); });
window.__publisherDmy = dmy;

async function loadSchedules(){
  try {
    const j = await fetchJson('/schedules');
    if (!Array.isArray(j)) throw new Error('Invalid schedules response');
    scheduleLoadError = null;
    schedulesLoaded = true;   // 🌟 关 skeleton
    notifyScheduleTransitions(j);
    const sig = JSON.stringify(j);
    if (sig !== schedLast) {
      schedCache = j;
      try { renderSchedules(); } catch (e) { console.error('renderSchedules:', e); }
      try { renderDrafts(); } catch (e) { console.error('renderDrafts:', e); }
      renderTimelineIfAvailable();
      schedLast = sig;
    }
  } catch (e) {
    scheduleLoadError = e;
    schedulesLoaded = true;
    console.error('❌ Failed to load schedules:', e);
    renderSchedules();
  } finally {
    clearTimeout(scheduleFallbackTimer);
    scheduleFallbackTimer = setTimeout(loadSchedulesFallback, 30000);
  }
}

function loadSchedulesFallback(){
  if (document.hidden) {
    scheduleFallbackTimer = setTimeout(loadSchedulesFallback, 30000);
    return;
  }
  loadSchedules();
}

function scheduleCardTitle(schedule){
  // [RULE: schedule.card-title]
  const snapshot = schedule.snapshot || {};
  const sourceDraftId = schedule.draftId || snapshot.sourceDraftId || snapshot.id;
  const sourceDraft = typeof draftCache !== 'undefined' && Array.isArray(draftCache)
    ? draftCache.find(item => String(item.id) === String(sourceDraftId))
    : null;
  return String(sourceDraft?.name || snapshot.name || '(draft deleted)');
}

function scheduleWaitingLabel(schedule, runtime, recoveryWaiting){
  if (recoveryWaiting) return 'browser recovery required';
  if (runtime.waitingReason === 'social-window-opening') return 'Starting TikTok window';
  if (runtime.waitingReason === 'social-platform-check') return 'Waiting for TikTok check';
  if (runtime.nextStartAt) return '<span data-start-cd="' + schedule.id + '">' + cdText(Number(runtime.nextStartAt) - Date.now()) + '</span>';
  return 'After previous task';
}

// [RULE: schedule.running-card-progress]
function scheduleRunningLabel(schedule){
  const message = String(schedule?.runtime?.message || '').trim();
  return ['In progress - upload video', 'In progress - upload media', 'In progress - caption', 'In progress - post'].includes(message)
    ? message
    : 'In progress';
}

function schedulePendingLabel(schedule){
  if (schedule?.snapshot?.extra?.quickUploadNeedsManualTimeChange === true) return 'Change time to publish';
  if (Number(schedule?.runAt) <= Date.now()) {
    return taskControlState.paused ? 'Paused' : 'Waiting for scheduler';
  }
  return cdText(Number(schedule?.runAt) - Date.now());
}

function scheduleFailureReason(schedule, snapshot){
  const source = typeof snapshot === 'string'
    ? (() => { try { return JSON.parse(snapshot); } catch (e) { return {}; } })()
    : (snapshot || {});
  const direct = String(schedule?.error || source.error || schedule?.runtime?.error || '').trim();
  if (direct) return direct;
  const results = source.socialResults || source.extra?.socialResults || {};
  const reasons = Object.entries(results)
    .map(([platform, result]) => {
      const error = String(result?.error || '').trim();
      return error ? platform + ': ' + error : '';
    })
    .filter(Boolean);
  return reasons.join(' | ') || 'No failure reason was recorded.';
}

function scheduleHistoryExtra(item) {
  if (item?.extra && typeof item.extra === 'object') return item.extra;
  try { return JSON.parse(item?.extra || '{}') || {}; } catch (_) { return {}; }
}

function scheduleFailureLogEntries(schedule, historyRows = []) {
  const status = scheduleEffectiveStatus(schedule);
  const snapshot = schedule?.snapshot && typeof schedule.snapshot === 'object' ? schedule.snapshot : {};
  const entries = [];
  const seen = new Set();
  const add = (label, message, at = '') => {
    const text = String(message || '').trim();
    if (!text) return;
    const key = label + '|' + text;
    if (seen.has(key)) return;
    seen.add(key);
    entries.push({ label, message: text, at });
  };

  const directError = String(schedule?.error || snapshot.error || '').trim();
  if (directError) add(status === 'stopped' ? 'Stopped' : 'Failed', directError, schedule?.finishedAt || schedule?.runAt);
  const socialResults = snapshot.socialResults || snapshot.extra?.socialResults || {};
  Object.entries(socialResults).forEach(([platform, result]) => {
    if (result?.error) add(platform + ' failed', result.error, schedule?.finishedAt || schedule?.runAt);
  });
  if (status === 'stopped' && !directError) add('Stopped', 'Task stopped by user', schedule?.finishedAt || schedule?.runAt);

  const scheduleName = scheduleCardTitle(schedule);
  const scheduleTime = scheduleNumericTime(schedule?.finishedAt, scheduleNumericTime(schedule?.runAt));
  (Array.isArray(historyRows) ? historyRows : []).forEach(item => {
    const extra = scheduleHistoryExtra(item);
    const linked = String(extra.scheduleId || '') === String(schedule?.id || '');
    const itemTime = Date.parse(item?.at || '');
    const sameName = String(item?.name || '').trim() === String(scheduleName || '').trim();
    const nearSchedule = sameName && Number.isFinite(itemTime) && scheduleTime > 0 && Math.abs(itemTime - scheduleTime) <= 30 * 60 * 1000;
    if (!linked && !nearSchedule) return;
    const itemStatus = String(item?.status || '').toLowerCase();
    const itemSocialResults = extra.socialResults && typeof extra.socialResults === 'object' ? extra.socialResults : {};
    const hasFailure = ['failed', 'checkpoint', 'stopped'].includes(itemStatus) || String(item?.error || '').trim() || Object.values(itemSocialResults).some(result => String(result?.error || '').trim());
    if (!hasFailure) return;
    const label = itemStatus === 'stopped' ? 'Stopped attempt' : itemStatus === 'checkpoint' ? 'Checkpoint' : 'Failed attempt';
    add(label, item.error || (itemStatus === 'stopped' ? 'Task stopped by user' : 'The attempt did not complete successfully.'), item.at || '');
    Object.entries(itemSocialResults).forEach(([platform, result]) => {
      if (result?.error) add(platform + ' failed', result.error, item.at || '');
    });
  });
  return entries.sort((a, b) => Date.parse(b.at || '') - Date.parse(a.at || ''));
}

function renderScheduleFailureLog(target, schedule, historyRows = []) {
  if (!target || !schedule) return;
  const status = scheduleEffectiveStatus(schedule);
  const terminal = ['failed', 'stopped'].includes(status);
  target.hidden = !terminal;
  if (!terminal) {
    target.innerHTML = '';
    return;
  }
  const entries = scheduleFailureLogEntries(schedule, historyRows);
  const statusLabel = status === 'stopped' ? 'Stopped' : 'Failed';
  target.innerHTML = '<div class="schedule-failure-log__head"><span class="schedule-failure-log__title">' + icon('scroll', 14) + ' Failed log</span><span class="schedule-failure-log__status schedule-failure-log__status--' + status + '">' + statusLabel + '</span></div>' +
    (entries.length
      ? '<div class="schedule-failure-log__list">' + entries.map(entry => '<article class="schedule-failure-log__entry"><div class="schedule-failure-log__entry-head"><b>' + esc(entry.label) + '</b>' + (entry.at ? '<time>' + esc(new Date(entry.at).toLocaleString()) + '</time>' : '') + '</div><p>' + esc(entry.message) + '</p></article>').join('') + '</div>'
      : '<p class="schedule-failure-log__empty">No failed attempt was recorded for this schedule.</p>');
}

async function loadScheduleFailureLog(target, schedule) {
  if (!target || !schedule) return;
  if (!['failed', 'stopped'].includes(scheduleEffectiveStatus(schedule))) {
    target.hidden = true;
    target.innerHTML = '';
    return;
  }
  target.hidden = false;
  target.innerHTML = '<div class="schedule-failure-log__head"><span class="schedule-failure-log__title">' + icon('scroll', 14) + ' Failed log</span><span class="schedule-failure-log__status">Loading</span></div><p class="schedule-failure-log__empty">Loading execution history...</p>';
  try {
    const response = await fetch('/history');
    const rows = response.ok ? await response.json() : [];
    if (target.dataset.scheduleId && target.dataset.scheduleId !== String(schedule.id)) return;
    renderScheduleFailureLog(target, schedule, rows);
  } catch (_) {
    target.innerHTML = '<div class="schedule-failure-log__head"><span class="schedule-failure-log__title">' + icon('scroll', 14) + ' Failed log</span><span class="schedule-failure-log__status">Unavailable</span></div><p class="schedule-failure-log__empty">Execution history could not be loaded.</p>';
  }
}

window.renderScheduleFailureLog = renderScheduleFailureLog;
window.loadScheduleFailureLog = loadScheduleFailureLog;

function schedCard(s){
  // A schedule keeps a media snapshot so completed work remains visible even
  // when its original draft has since been deleted.
  const liveDraft = (typeof draftCache !== 'undefined') ? draftCache.find(x => String(x.id) === String(s.draftId)) : null;
  const d = liveDraft || s.snapshot || null;
  const cardTitle = scheduleCardTitle(s);
  const cover = d && (d.images || [])[0];
  const vid = cover && isVideo(cover);
  const isMp = d && d.mode === 'marketplace';
  const isSocial = d && d.mode === 'social';
  const isFacebookQuickUpload = d?.mode === 'group' && d?.extra?.quickUploadPlatform === 'facebook';
  const isScheduledFacebookHome = d?.mode === 'group';
  const platforms = isSocial ? (Array.isArray(d.platforms) ? d.platforms : (Array.isArray(d.extra?.platforms) ? d.extra.platforms : [])) : [];
  const socialLabel = platforms.includes('tiktok') && platforms.includes('facebook') ? 'TikTok + Facebook' : platforms.includes('tiktok') ? 'TikTok' : platforms.includes('facebook') ? 'Facebook' : 'Social';
  const groups = d && Array.isArray(d.groups) ? d.groups : [];
  const groupNames = groups.map(group => typeof group === 'object' ? (group.name || group.groupName || group.gid || group.url || '') : String(group || '')).map(name => String(name).trim()).filter(Boolean);
  const accountData = s.currentAccount || (d && d.account ? d.account : null);
  const account = accountData ? (typeof accountData === 'object' ? (accountData.fbName || accountData.name || accountData.email || '') : String(accountData)) : (isSocial ? platforms.join(', ') : '');
  const facebookDestination = isMp ? 'Marketplace' : (isScheduledFacebookHome ? 'Facebook Home/Page' : (groupNames.length > 1 ? groupNames.length + ' groups' : (groupNames[0] || (isFacebookQuickUpload ? 'Personal profile' : 'Group post'))));
  const details = isSocial
    ? '<span>' + icon('user', 11) + ' ' + esc(account || 'Account unavailable') + '</span>'
    : '<span>' + icon('user', 11) + ' ' + esc(account || 'Account unavailable') + '</span><span>' + icon(isMp ? 'cart' : 'users', 11) + ' ' + esc(facebookDestination) + '</span>';
  const currentStatus = scheduleEffectiveStatus(s);
  const retried = Number(s.retryCount || 0) > 0;
  const quickUpload = s.draftId == null && d?.extra?.quickUpload === true;
  const quickUploadPending = quickUpload && d?.extra?.quickUploadPending === true;
  const quickUploadError = String(s.error || d?.error || d?.extra?.quickUploadError || '').trim();
  const runtimeState = scheduleRuntimeState(s, currentStatus);
  const runtime = s.runtime || {};
  const failureReason = scheduleFailureReason(s, s.snapshot);
  const recoveryWaiting = Boolean(s.recoveryState) || ['browser-reconnect', 'browser-closed', 'process-restarted'].includes(runtime.waitingReason);
  const quickUploadCaptionRetrying = quickUpload && quickUploadPending && quickUploadError && typeof window.isQuickUploadCaptionRetrying === 'function' && window.isQuickUploadCaptionRetrying(s.id);
  const quickUploadFailureActions = quickUploadCaptionRetrying
    ? '<button class="mini-btn" style="background:#fd7e14;flex:1;color:#fff" title="Caption retry is running" aria-label="Retrying caption" disabled>' + icon('refresh', 13) + ' Retrying caption</button><button class="mini-btn del" title="Remove failed card" aria-label="Remove" onclick="event.stopPropagation();removeFailedQuickUpload(' + s.id + ')">' + icon('trash', 13) + ' Remove</button>'
    : '<button class="mini-btn" style="background:#fd7e14;flex:1;color:#fff" title="Regenerate caption" aria-label="Retry caption" onclick="event.stopPropagation();retryQuickUploadCaption(' + s.id + ')">' + icon('refresh', 13) + ' Retry caption</button><button class="mini-btn del" title="Remove failed card" aria-label="Remove" onclick="event.stopPropagation();removeFailedQuickUpload(' + s.id + ')">' + icon('trash', 13) + ' Remove</button>';
  const viewAction = 'data-schedule-view-id="' + esc(String(s.id)) + '" role="button" tabindex="0"';
  const viewTitle = d ? 'View scheduled post (read-only)' : 'Draft snapshot unavailable';
  const chipMap = {
    pending: quickUploadPending
      ? (quickUploadError
        ? '<span class="schedule-status schedule-status--failed" title="Background processing failed">' + icon('xCircle', 12) + ' Failed</span>'
        : '<span class="schedule-status schedule-status--waiting" title="This video is being uploaded and captioned in the background">' + icon('refresh', 12) + ' Preparing</span>')
      : taskControlState.paused && s.runAt <= Date.now()
      ? '<span class="schedule-status schedule-status--paused" title="Waiting for Resume all">' + icon('pause', 12) + ' Waiting · Paused</span>'
      : '<span class="schedule-status schedule-status--pending" title="The schedule is due but has not been claimed by the scheduler">' + icon('clock', 12) + ' Pending · <span data-cd="' + s.id + '">' + schedulePendingLabel(s) + '</span></span>',
    running: runtimeState === 'paused'
      ? '<span class="schedule-status schedule-status--paused" title="Paused by Pause all">' + icon('pause', 12) + ' Paused</span>'
      : runtimeState === 'pausing'
      ? '<span class="schedule-status schedule-status--waiting" title="The current step will finish before pausing">' + icon('pause', 12) + ' Pausing</span>'
      : runtimeState === 'waiting'
      ? '<span class="schedule-status schedule-status--waiting" title="' + (recoveryWaiting ? 'Browser/worker interruption detected; resume is required' : (runtime.waitingReason === 'account-spacing' ? 'Waiting for the account minimum interval' : runtime.waitingReason === 'social-window-opening' ? 'Starting the TikTok Profile Window' : runtime.waitingReason === 'social-platform-check' ? 'Waiting for TikTok content checks' : 'Waiting for the account queue')) + '">' + icon('clock', 12) + ' Waiting · ' + scheduleWaitingLabel(s, runtime, recoveryWaiting) + '</span>'
      : '<span class="schedule-status schedule-status--running" title="Task is actively publishing">' + icon('refresh', 12) + ' ' + esc(scheduleRunningLabel(s)) + '</span>',
    done:    '<span class="schedule-status schedule-status--done">' + icon('checkSquare', 12) + ' Completed</span>',
    failed:  '<span class="schedule-status schedule-status--failed">' + icon('xCircle', 12) + ' Failed</span>',
    stopped: '<span class="schedule-status schedule-status--stopped">' + icon('ban', 12) + ' Stopped</span>'
  };
  const actMap = {
    pending: quickUploadPending ? (quickUploadError ? quickUploadFailureActions : '') : (quickUpload ? '<button class="mini-btn" title="Edit title and caption" aria-label="Edit title and caption" onclick="event.stopPropagation();openTikTokScheduleEditor(' + s.id + ')">' + icon('pencil', 13) + ' Edit</button>' : '') + '<button class="mini-btn" title="Change publish time" aria-label="Change publish time" onclick="event.stopPropagation();openRescheduleModal(' + s.id + ')">' + icon('clock', 13) + ' Change time</button><button class="mini-btn del" title="Cancel this schedule" aria-label="Cancel" onclick="event.stopPropagation();delSchedule(' + s.id + ')">' + icon('x', 13) + ' Cancel</button>',
    running: (recoveryWaiting ? '<button class="mini-btn" style="background:#1877f2;flex:1;color:#fff" title="Resume frozen task" aria-label="Resume" onclick="event.stopPropagation();resumeFrozenSchedule(' + s.id + ')">' + icon('play', 13) + ' Resume</button>' : '') + '<button class="mini-btn" style="background:#d9534f;flex:1;color:#fff" title="Force stop" aria-label="Stop" onclick="event.stopPropagation();stopSchedule(' + s.id + ')">' + icon('ban', 13) + ' Stop</button>',
    failed:  '<button class="mini-btn" style="background:#fd7e14;flex:1;color:#fff" title="Retry schedule" aria-label="Retry schedule" onclick="event.stopPropagation();retrySchedule(' + s.id + ')">' + icon('refresh', 13) + ' Retry</button>',
    stopped: '<button class="mini-btn" style="background:#fd7e14;flex:1;color:#fff" title="Retry schedule" aria-label="Retry schedule" onclick="event.stopPropagation();retrySchedule(' + s.id + ')">' + icon('refresh', 13) + ' Retry</button>',
    done:    d ? '<button class="mini-btn btn-view" title="View (read-only)" aria-label="View" onclick="event.stopPropagation();openScheduleCardDetails(' + s.id + ')">' + icon('eye', 13) + ' View</button>' : ''
  };
  const actions = actMap[currentStatus] || '';
  const coverHtml = cover
    ? (vid
      ? '<video src="' + scheduleMediaUrl(cover) + '" muted aria-label="Scheduled post video" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none"></video>'
      : '<img src="' + scheduleMediaUrl(cover) + '" alt="' + esc(cardTitle || 'Scheduled post media') + '" onerror="this.onerror=null;this.remove()" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover">')
    : '<div class="schedule-post-card__placeholder" aria-hidden="true">' + (isMp ? icon('cart', 32) : icon('pencil', 32)) + '</div>';
  const errLine = currentStatus === 'failed' || (quickUploadPending && quickUploadError)
    ? '<small class="schedule-error" title="' + esc(failureReason) + '">' + icon('xCircle', 11) + esc(failureReason) + '</small>'
    : '';
  return '<article class="schedule-post-card' + (retried ? ' schedule-post-card--retried' : '') + '" ' + viewAction + ' title="' + viewTitle + '">' +
    '<div class="schedule-post-card__media">' + coverHtml +
      '<span class="schedule-post-card__type">' + (isSocial ? icon('globe', 10) + ' ' + socialLabel : (isMp ? icon('cart', 10) + ' Market' : (isScheduledFacebookHome ? icon('globe', 10) + ' Facebook' : (isFacebookQuickUpload ? icon('globe', 10) + ' Facebook' : icon('users', 10) + ' Group')))) + '</span></div>' +
    '<div class="schedule-post-card__body">' +
      '<b class="schedule-post-card__name" title="' + esc(cardTitle) + '">' + esc(cardTitle) + '</b>' +
      '<div class="schedule-post-card__meta"><span>' + icon('calendar', 11) + ' ' + fmtDay(s.runAt) + '</span><span>' + icon('clock', 11) + ' ' + new Date(s.runAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + '</span></div>' +
      '<div class="schedule-post-card__details">' + details + '</div>' +
      '<div class="schedule-post-card__status">' + (chipMap[currentStatus] || '') + '</div>' +
      errLine +
      '<div class="schedule-post-card__actions">' + actions + '</div></div></article>';
}

// Use delegated handlers because Schedule cards are rendered after the page
// scripts load. This keeps every status card viewable without relying on an
// inline handler being compiled before drafts-page.js becomes available.
(function installScheduleCardViewer(){
  document.addEventListener('click', event => {
    const card = event.target.closest?.('[data-schedule-view-id]');
    if (!card || event.target.closest?.('button,a,input,select,textarea')) return;
    openScheduleCardDetails(card.dataset.scheduleViewId);
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const card = event.target.closest?.('[data-schedule-view-id]');
    if (!card) return;
    event.preventDefault();
    openScheduleCardDetails(card.dataset.scheduleViewId);
  });
})();

function scheduleMediaUrl(filename){
  return '/images/' + String(filename || '').split('/').map(encodeURIComponent).join('/');
}

function cdText(ms){
  if (ms <= 0) return 'starting…';
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600),
        m = Math.floor(s % 3600 / 60), ss = s % 60;
  if (d >= 1) return d + 'd ' + h + 'h';
  if (h >= 1) return h + 'h ' + m + 'm';
  if (m >= 1) return m + 'm ' + ss + 's';
  return ss + 's';
}
setInterval(() => {
  document.querySelectorAll('[data-cd]').forEach(el => {
    const s = schedCache.find(x => String(x.id) === el.dataset.cd);
    if (!s) return;
    const left = s.runAt - Date.now();
    el.textContent = left <= 0
      ? (taskControlState.paused ? 'Paused' : 'Waiting for scheduler')
      : cdText(left);
    el.style.color = left < 60000 ? '#d9534f' : '#1877f2';
  });
  document.querySelectorAll('[data-start-cd]').forEach(el => {
    const s = schedCache.find(x => String(x.id) === el.dataset.startCd);
    const nextStartAt = Number(s?.runtime?.nextStartAt) || 0;
    if (!nextStartAt) return;
    const left = nextStartAt - Date.now();
    el.textContent = cdText(left);
    el.style.color = left < 60000 ? '#d9534f' : '#a65300';
  });
}, 1000);

// [RULE: schedule.calendar-day-filter]
let schedFilter = { mode: 'day', day: scheduleDateKey(new Date()) };
let scheduleCalendarState = {
  month: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  selectedDay: new Date(),
};

function setSchedFilter(mode){
  schedFilter.mode = mode;
  document.querySelectorAll('#schedFilterBar [data-f]').forEach(function(b){
    b.classList.toggle('on', b.dataset.f === mode);
  });
  if (mode === 'range') openCal('sf', 'sfRangeBtn'); else closeCal('sf');
  sfUpdateLabel();
  renderSchedules();
}
function schedPass(s){
  if (schedFilter.mode === 'day') {
    const date = new Date(Number(s.runAt));
    return !Number.isNaN(date.getTime()) && scheduleDateKey(date) === schedFilter.day;
  }
  const p = calState.sf.pick;
  if (schedFilter.mode !== 'range' || !p.a) return true;
  const lo = Math.min(p.a, p.b || p.a), hi = Math.max(p.a, p.b || p.a) + 86399999;
  return s.runAt >= lo && s.runAt <= hi;
}

let tiktokPlatformFilter = { tiktok: true, facebook: true };

function schedulePlatforms(schedule){
  const snapshot = schedule?.snapshot && typeof schedule.snapshot === 'object' ? schedule.snapshot : {};
  const extra = snapshot.extra && typeof snapshot.extra === 'object' ? snapshot.extra : {};
  if (snapshot.mode === 'social') {
    const platforms = Array.isArray(snapshot.platforms) && snapshot.platforms.length
      ? snapshot.platforms
      : (Array.isArray(extra.platforms) && extra.platforms.length ? extra.platforms : ['tiktok']);
    return platforms;
  }
  return ['marketplace', 'group'].includes(snapshot.mode) ? ['facebook'] : [];
}

function schedulePassTikTokPlatformFilter(schedule){
  if (document.body?.dataset.pageLabel !== 'TikTok Post') return true;
  return schedulePlatforms(schedule).some(platform => tiktokPlatformFilter[platform]);
}

function setTikTokPlatformFilter(platform, checked){
  if (!Object.prototype.hasOwnProperty.call(tiktokPlatformFilter, platform)) return;
  tiktokPlatformFilter[platform] = checked === true;
  renderSchedules();
}

function tiktokPendingPlatformFilter(){
  if (document.body?.dataset.pageLabel !== 'TikTok Post') return '';
  return '<span class="schedule-platform-filter" role="group" aria-label="Filter schedules by platform">' +
    '<label><input type="checkbox" value="tiktok" ' + (tiktokPlatformFilter.tiktok ? 'checked' : '') + ' onchange="setTikTokPlatformFilter(\'tiktok\', this.checked)"> TikTok</label>' +
    '<label><input type="checkbox" value="facebook" ' + (tiktokPlatformFilter.facebook ? 'checked' : '') + ' onchange="setTikTokPlatformFilter(\'facebook\', this.checked)"> Facebook</label>' +
    '</span>';
}

function scheduleDateKey(date){
  const value = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(value.getTime())) return '';
  return [value.getFullYear(), String(value.getMonth() + 1).padStart(2, '0'), String(value.getDate()).padStart(2, '0')].join('-');
}

function scheduleCalendarStatusCounts(items){
  const counts = { pending: 0, finished: 0, failed: 0, running: 0 };
  (Array.isArray(items) ? items : []).forEach(schedule => {
    const status = String(scheduleEffectiveStatus(schedule) || '').toLowerCase();
    if (status === 'pending') counts.pending += 1;
    else if (status === 'running') counts.running += 1;
    else if (['done', 'posted', 'test-filled'].includes(status)) counts.finished += 1;
    else if (['failed', 'checkpoint', 'stopped'].includes(status)) counts.failed += 1;
  });
  return counts;
}

function scheduleCalendarPlatformStatusCounts(items){
  const makeCounts = () => ({ pending: 0, finished: 0, failed: 0 });
  const counts = { tiktok: makeCounts(), facebook: makeCounts() };
  (Array.isArray(items) ? items : []).forEach(schedule => {
    const status = String(scheduleEffectiveStatus(schedule) || '').toLowerCase();
    const key = status === 'pending' ? 'pending'
      : ['done', 'posted', 'test-filled'].includes(status) ? 'finished'
        : ['failed', 'checkpoint', 'stopped'].includes(status) ? 'failed' : '';
    if (!key) return;
    const snapshot = schedule && schedule.snapshot && typeof schedule.snapshot === 'object' ? schedule.snapshot : {};
    const extra = snapshot.extra && typeof snapshot.extra === 'object' ? snapshot.extra : {};
    const platforms = snapshot.mode === 'social'
      ? (Array.isArray(snapshot.platforms) && snapshot.platforms.length ? snapshot.platforms : (Array.isArray(extra.platforms) && extra.platforms.length ? extra.platforms : ['tiktok']))
      : [];
    const isTikTok = platforms.includes('tiktok');
    const isFacebook = snapshot.mode === 'social'
      ? platforms.includes('facebook')
      : snapshot.mode === 'marketplace' || snapshot.mode === 'group';
    if (isTikTok) counts.tiktok[key] += 1;
    if (isFacebook) counts.facebook[key] += 1;
  });
  return counts;
}

function scheduleCalendarStatusBars(platformCounts){
  return [['tiktok', 'TikTok'], ['facebook', 'Facebook']].map(([platform, label]) => {
    const counts = platformCounts[platform] || { pending: 0, finished: 0, failed: 0 };
    const max = Math.max(counts.pending, counts.finished, counts.failed, 1);
    const bars = [['pending', counts.pending], ['finished', counts.finished], ['failed', counts.failed]].map(([key, count]) => {
      const width = count ? Math.max(8, Math.round(count / max * 100)) : 0;
      return '<span class="schedule-calendar-bar schedule-calendar-bar--' + key + '"><span class="schedule-calendar-bar__track"><span class="schedule-calendar-bar__fill" style="--schedule-calendar-bar-width:' + width + '%"></span></span><span class="schedule-calendar-bar__value">' + count + '</span></span>';
    }).join('');
    return '<span class="schedule-calendar-platform schedule-calendar-platform--' + platform + '"><b class="schedule-calendar-platform__label">' + label + '</b><span class="schedule-calendar-platform__bars">' + bars + '</span></span>';
  }).join('');
}

function renderScheduleCalendar(){
  const grid = document.getElementById('scheduleCalendarGrid');
  const title = document.getElementById('scheduleCalendarTitle');
  if (!grid || !title) return;
  const year = scheduleCalendarState.month.getFullYear();
  const month = scheduleCalendarState.month.getMonth();
  const firstDay = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const selectedKey = scheduleDateKey(scheduleCalendarState.selectedDay);
  const todayKey = scheduleDateKey(new Date());
  const byDay = {};
  schedCache.forEach(schedule => {
    const date = new Date(Number(schedule.runAt));
    if (!Number.isNaN(date.getTime()) && date.getFullYear() === year && date.getMonth() === month) {
      (byDay[date.getDate()] ||= []).push(schedule);
    }
  });
  title.textContent = scheduleCalendarState.month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  let html = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => '<div class="schedule-calendar__weekday">' + day + '</div>').join('');
  for (let index = 0; index < firstDay.getDay(); index++) html += '<div class="schedule-calendar__cell is-blank" aria-hidden="true"></div>';
  for (let day = 1; day <= daysInMonth; day++) {
    const key = scheduleDateKey(new Date(year, month, day));
    const items = byDay[day] || [];
    const counts = scheduleCalendarStatusCounts(items);
    const platformCounts = scheduleCalendarPlatformStatusCounts(items);
    const label = key + ', ' + items.length + ' schedules, ' + counts.pending + ' pending, ' + counts.running + ' running, ' + counts.finished + ' finished, ' + counts.failed + ' failed or stopped';
    html += '<button type="button" class="schedule-calendar__cell' + (key === selectedKey ? ' is-selected' : '') + (key === todayKey ? ' is-today' : '') + '" onclick="selectScheduleCalendarDate(\'' + key + '\')" aria-label="' + label + '"><span class="schedule-calendar__day"><span class="schedule-calendar__day-circle">' + day + '</span></span>' + (items.length ? '<span class="schedule-calendar-bars">' + scheduleCalendarStatusBars(platformCounts) + '</span>' : '') + '</button>';
  }
  const trailing = (7 - ((firstDay.getDay() + daysInMonth) % 7)) % 7;
  for (let index = 0; index < trailing; index++) html += '<div class="schedule-calendar__cell is-blank" aria-hidden="true"></div>';
  grid.innerHTML = html;
  const selectedTitle = document.getElementById('scheduleSelectedDayTitle');
  const selectedMeta = document.getElementById('scheduleSelectedDayMeta');
  const selectedItems = schedCache.filter(schedule => schedPass(schedule));
  if (selectedTitle) selectedTitle.textContent = scheduleCalendarState.selectedDay.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  if (selectedMeta) selectedMeta.textContent = selectedItems.length + ' scheduled post' + (selectedItems.length === 1 ? '' : 's') + ' selected';
  const selection = document.getElementById('scheduleCalendarSelection');
  if (selection) selection.textContent = 'Selected day: ' + scheduleCalendarState.selectedDay.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function selectScheduleCalendarDate(key){
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
  if (!match) return;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(date.getTime())) return;
  scheduleCalendarState.selectedDay = date;
  scheduleCalendarState.month = new Date(date.getFullYear(), date.getMonth(), 1);
  schedFilter = { mode: 'day', day: scheduleDateKey(date) };
  renderSchedules();
}

function changeScheduleCalendarMonth(delta){
  scheduleCalendarState.month = new Date(scheduleCalendarState.month.getFullYear(), scheduleCalendarState.month.getMonth() + Number(delta || 0), 1);
  renderScheduleCalendar();
}

function selectScheduleToday(){
  const today = new Date();
  scheduleCalendarState.selectedDay = today;
  scheduleCalendarState.month = new Date(today.getFullYear(), today.getMonth(), 1);
  schedFilter = { mode: 'day', day: scheduleDateKey(today) };
  renderSchedules();
}
function sfUpdateLabel(){
  const el = document.getElementById('sfLabel'); if (!el) return;
  const p = calState.sf.pick;
  if (schedFilter.mode === 'range' && p.a) {
    el.textContent = dmy(Math.min(p.a, p.b || p.a)) + (p.b ? ' → ' + dmy(Math.max(p.a, p.b || p.a)) : ' → …');
    el.style.display = '';
  } else if (schedFilter.mode === 'range') { el.textContent = 'Pick a range…'; el.style.display = ''; }
  else el.style.display = 'none';
}
function dfUpdateLabel(){
  const el = document.getElementById('dfLabel'); if (!el) return;
  const p = calState.df.pick;
  if (draftFilterMode === 'range' && p.a) {
    el.textContent = dmy(Math.min(p.a, p.b || p.a)) + (p.b ? ' → ' + dmy(Math.max(p.a, p.b || p.a)) : ' → …');
    el.style.display = '';
  } else if (draftFilterMode === 'range') { el.textContent = 'Pick a range…'; el.style.display = ''; }
  else el.style.display = 'none';
}

const sameDay = (a, b) => a && b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/* ===== 📅 通用日历引擎 ===== */
var calPopId = window.__publisherCalPopId || {};
Object.assign(calPopId, { sf: 'sfCalPop', tl: 'tlCalPop', df: 'dfCalPop', ht: 'htCalPop' });
window.__publisherCalPopId = calPopId;
var calState = window.__publisherCalState || {};
['sf', 'tl', 'df', 'ht'].forEach(which => {
  if (!calState[which]) calState[which] = { view: new Date(), pick: { a: null, b: null } };
});
window.__publisherCalState = calState;
function calNav(which, d){
  const st = calState[which];
  st.view = new Date(st.view.getFullYear(), st.view.getMonth() + d, 1);
  renderCal(which);
}
function calPickDay(which, y, m, d){
  const st = calState[which];
  const ts = new Date(y, m, d).getTime();
  if (!st.pick.a || (st.pick.a && st.pick.b)) st.pick = { a: ts, b: null };
  else st.pick.b = ts;
  renderCal(which);
  if (which === 'sf') { sfUpdateLabel(); renderSchedules(); }
  else if (which === 'tl') { tlUpdateLabel(); renderTimelineIfAvailable(); }
  else if (which === 'df') { dfUpdateLabel(); renderDrafts(); }
  else { htUpdateLabel(); renderHistory(); }
}
function openCal(which, btnId){
  const pop = document.getElementById(calPopId[which]); if (!pop) return;
  const r = document.getElementById(btnId).getBoundingClientRect();
  pop.style.display = 'block';
  pop.style.left = Math.max(8, Math.min(r.left, window.innerWidth - 320)) + 'px';
  let top = r.bottom + 8;
  if (top + pop.offsetHeight > window.innerHeight - 8) top = Math.max(8, r.top - pop.offsetHeight - 8);
  pop.style.top = top + 'px';
  renderCal(which);
}
function closeCal(which){
  const pop = document.getElementById(calPopId[which]); if (pop) pop.style.display = 'none';
}
function renderCal(which){
  const wrap = document.getElementById(calPopId[which]); if (!wrap) return;
  const st = calState[which];
  const y = st.view.getFullYear(), m = st.view.getMonth();
  const startDow = new Date(y, m, 1).getDay();
  const daysIn = new Date(y, m + 1, 0).getDate();
  const title = st.view.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const lo = st.pick.a && st.pick.b ? Math.min(st.pick.a, st.pick.b) : null;
  const hi = st.pick.a && st.pick.b ? Math.max(st.pick.a, st.pick.b) : null;
  const todayTs = new Date(new Date().setHours(0, 0, 0, 0)).getTime();
  let cells = '';
  for (let i = 0; i < startDow; i++) cells += '<span class="calendar-day calendar-day--blank" aria-hidden="true"></span>';
  for (let d = 1; d <= daysIn; d++) {
    const ts = new Date(y, m, d).getTime();
    const isEnd = ts === st.pick.a || ts === st.pick.b;
    const between = lo !== null && ts > lo && ts < hi;
    const classes = ['calendar-day'];
    if (isEnd) classes.push('is-selected');
    else if (between) classes.push('is-between');
    if (ts === todayTs) classes.push('is-today');
    cells += '<button class="' + classes.join(' ') + '" onclick="calPickDay(\'' + which + '\',' + y + ',' + m + ',' + d + ')" aria-label="' + d + ' ' + title + '">' + d + '</button>';
  }
  const label = st.pick.a
    ? dmy(st.pick.a) + (st.pick.b ? ' → ' + dmy(st.pick.b) : ' → …pick end')
    : 'Pick start & end date';
  wrap.innerHTML =
    '<div class="calendar-popover__head">' +
      '<button class="calendar-nav-btn" data-icon="chevronLeft" onclick="calNav(\'' + which + '\',-1)" aria-label="Previous month"></button>' +
      '<b>' + title + '</b>' +
      '<button class="calendar-nav-btn" data-icon="chevronRight" onclick="calNav(\'' + which + '\',1)" aria-label="Next month"></button>' +
    '</div>' +
    '<div class="calendar-grid">' +
      '<small class="calendar-weekday">Sun</small><small class="calendar-weekday">Mon</small><small class="calendar-weekday">Tue</small><small class="calendar-weekday">Wed</small><small class="calendar-weekday">Thu</small><small class="calendar-weekday">Fri</small><small class="calendar-weekday">Sat</small>' +
      cells +
    '</div>' +
    '<div class="calendar-popover__label">' + label + '</div>';
}
document.addEventListener('mousedown', function(e){
  [['sfCalPop','sfRangeBtn'],['tlCalPop','tlRangeBtn'],['dfCalPop','dfRangeBtn'],['htCalPop','htRangeBtn']].forEach(function(p){
    const pop = document.getElementById(p[0]);
    if (!pop || pop.style.display === 'none') return;
    if (e.target.closest('#' + p[0]) || e.target.closest('#' + p[1])) return;
    pop.style.display = 'none';
  });
});

/* ===== 看板 / 日历 ===== */
let schedView = 'board', calViewDate = new Date();
function setSchedView(v){
  schedView = v;
  document.querySelectorAll('[data-v]').forEach(b => {
    const active = b.dataset.v === v;
    b.classList.toggle('on', active);
    b.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  renderSchedules();
}
function calNavMonth(d){ calViewDate = new Date(calViewDate.getFullYear(), calViewDate.getMonth() + d, 1); renderSchedules(); }
function calToday(){ calViewDate = new Date(); renderSchedules(); }

function scheduleEffectiveStatus(s){
  return s.status;
}

function scheduleRuntimeState(s, effectiveStatus){
  if (effectiveStatus !== 'running') return effectiveStatus;
  if (s.runtime?.state === 'paused') return 'paused';
  if (s.runtime?.pauseRequested) return 'pausing';
  if (s.runtime?.state === 'waiting') return 'waiting';
  if (s.recoveryState || ['browser-reconnect', 'browser-closed', 'process-restarted'].includes(s.runtime?.waitingReason)) return 'waiting';
  return 'running';
}

function scheduleIsToday(timestamp){
  const date = new Date(timestamp);
  const today = new Date();
  return date.getFullYear() === today.getFullYear() && date.getMonth() === today.getMonth() && date.getDate() === today.getDate();
}

function scheduleCardColumnCount(key){
  const normalizedKey = String(key || '').toLowerCase();
  if (window.innerWidth <= 560) return 1;
  if (window.innerWidth <= 960) return 2;
  if (document.body?.dataset.pageLabel === 'TikTok Post') {
    if (normalizedKey === 'pending') return 1;
    if (normalizedKey === 'running') return 2;
    if (normalizedKey === 'done') return 4;
  }
  const large = document.body?.classList.contains('schedule-cards-large');
  return normalizedKey === 'failed' || normalizedKey === 'stopped' ? (large ? 3 : 6) : (large ? 1 : 2);
}

function scheduleMinimumVisible(key){
  const normalizedKey = String(key || '').toLowerCase();
  if (document.body?.dataset.pageLabel === 'TikTok Post') {
    const rows = normalizedKey === 'running' || normalizedKey === 'done' ? 1 : 2;
    return rows * scheduleCardColumnCount(normalizedKey);
  }
  const minimumRows = normalizedKey === 'failed' || normalizedKey === 'stopped' ? 1 : 2;
  return minimumRows * scheduleCardColumnCount(normalizedKey);
}

function scheduleVisibleItems(key, items){
  const normalizedKey = String(key || '').toLowerCase();
  if (document.body?.dataset.pageLabel === 'TikTok Post' && normalizedKey === 'pending') return items;
  if (scheduleSectionExpanded[normalizedKey]) return items;
  return items.slice(0, scheduleMinimumVisible(normalizedKey));
}

// [RULE: schedule.clear-terminal]
function scheduleClearDateKey(timestamp){
  const date = new Date(Number(timestamp));
  if (isNaN(date.getTime())) return '';
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return date.getFullYear() + '-' + month + '-' + day;
}

function scheduleClearScope(){
  return document.querySelector('input[name="schedule-clear-scope"]:checked')?.value || 'except-today';
}

function scheduleClearMatches(schedule, status, scope, day, from, to){
  if (schedule.status !== status) return false;
  const key = scheduleClearDateKey(schedule.runAt);
  if (!key) return false;
  if (scope === 'all') return true;
  if (scope === 'except-today') return !scheduleIsToday(schedule.runAt);
  if (scope === 'day') return Boolean(day) && key === day;
  if (scope === 'range') return Boolean(from && to) && key >= from && key <= to;
  return false;
}

function updateScheduleClearPreview(){
  const modal = document.getElementById('scheduleClearModal');
  const preview = document.getElementById('scheduleClearPreview');
  if (!modal || !preview) return;
  const status = modal.dataset.status || 'failed';
  const scope = scheduleClearScope();
  const day = document.getElementById('scheduleClearDay')?.value || '';
  const from = document.getElementById('scheduleClearFrom')?.value || '';
  const to = document.getElementById('scheduleClearTo')?.value || '';
  const invalidRange = scope === 'range' && from && to && from > to;
  const count = Array.isArray(schedCache)
    ? schedCache.filter(schedule => scheduleClearMatches(schedule, status, scope, day, from, to)).length
    : 0;
  preview.textContent = invalidRange
    ? 'The end date must be on or after the start date.'
    : 'Matching records: ' + count + '. Drafts, History and Timeline will not be deleted.';
}

function syncScheduleClearFields(){
  const scope = scheduleClearScope();
  const day = document.getElementById('scheduleClearDay');
  const from = document.getElementById('scheduleClearFrom');
  const to = document.getElementById('scheduleClearTo');
  if (day) day.disabled = scope !== 'day';
  if (from) from.disabled = scope !== 'range';
  if (to) to.disabled = scope !== 'range';
  updateScheduleClearPreview();
}

function openScheduleClearModal(status){
  const normalizedStatus = String(status || '').toLowerCase();
  if (!['failed', 'stopped'].includes(normalizedStatus)) return;
  const modal = document.getElementById('scheduleClearModal');
  if (!modal) return;
  modal.dataset.status = normalizedStatus;
  const title = document.getElementById('scheduleClearTitle');
  const subtitle = document.getElementById('scheduleClearSubtitle');
  if (title) title.textContent = normalizedStatus === 'failed' ? 'Clear Failed schedules' : 'Clear Stopped schedules';
  if (subtitle) subtitle.textContent = 'Only ' + normalizedStatus + ' schedules in this section will be removed.';
  document.querySelectorAll('input[name="schedule-clear-scope"]').forEach(input => { input.checked = input.value === 'except-today'; });
  ['scheduleClearDay', 'scheduleClearFrom', 'scheduleClearTo'].forEach(id => {
    const input = document.getElementById(id);
    if (input) input.value = '';
  });
  syncScheduleClearFields();
  modal.style.display = 'flex';
  document.getElementById('scheduleClearSubmit')?.focus();
}

function closeScheduleClearModal(){
  const modal = document.getElementById('scheduleClearModal');
  if (modal) modal.style.display = 'none';
}

async function confirmScheduleClear(){
  const modal = document.getElementById('scheduleClearModal');
  if (!modal) return;
  const status = modal.dataset.status || '';
  const scope = scheduleClearScope();
  const day = document.getElementById('scheduleClearDay')?.value || '';
  const from = document.getElementById('scheduleClearFrom')?.value || '';
  const to = document.getElementById('scheduleClearTo')?.value || '';
  if (scope === 'day' && !day) return showToast('Choose a day first', 'err');
  if (scope === 'range' && (!from || !to)) return showToast('Choose both range dates first', 'err');
  if (scope === 'range' && from > to) return showToast('The end date must be on or after the start date', 'err');
  const button = document.getElementById('scheduleClearSubmit');
  if (button) button.disabled = true;
  try {
    const response = await fetch('/schedules/clear-terminal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, scope, day, from, to })
    });
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.error || 'Schedule clear failed');
    closeScheduleClearModal();
    showToast('Cleared ' + (result.removed || 0) + ' ' + status + ' schedule(s)', 'ok');
    await loadSchedules();
  } catch (error) {
    showToast(error.message || 'Schedule clear failed', 'err');
  } finally {
    if (button) button.disabled = false;
  }
}

function scheduleNumericTime(value, fallback = 0){
  const numeric = Number(value);
  if (Number.isFinite(numeric) && numeric > 0) return numeric;
  const parsed = Date.parse(value || '');
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function scheduleFinishTime(schedule){
  return scheduleNumericTime(schedule.finishedAt, scheduleNumericTime(schedule.runAt));
}

function scheduleTerminalCompare(a, b){
  const aRetried = Number(a.retryCount || 0) > 0;
  const bRetried = Number(b.retryCount || 0) > 0;
  return Number(aRetried) - Number(bRetried)
    || scheduleFinishTime(b) - scheduleFinishTime(a)
    || Number(b.id) - Number(a.id);
}

function scheduleRunningPriority(schedule){
  const state = scheduleRuntimeState(schedule, 'running');
  if (state === 'running') return 0;
  if (state === 'pausing') return 1;
  if (state === 'paused') return 2;
  return 3;
}

function scheduleRunningTime(schedule){
  const state = scheduleRuntimeState(schedule, 'running');
  if (state === 'waiting' && schedule.runtime?.nextStartAt) return scheduleNumericTime(schedule.runtime.nextStartAt, scheduleNumericTime(schedule.runAt));
  return scheduleNumericTime(schedule.runtime?.startedAt, scheduleNumericTime(schedule.runAt));
}

function scheduleToggleSection(key){
  const normalizedKey = String(key || '').toLowerCase();
  const shouldAnimatePending = normalizedKey === 'pending'
    && document.body?.dataset.page === 'schedule'
    && document.body?.dataset.pageLabel === 'TikTok Post';
  const beforeRects = shouldAnimatePending ? schedulePendingLayoutRects() : null;
  scheduleSectionExpanded[normalizedKey] = !scheduleSectionExpanded[normalizedKey];
  if (document.body?.dataset.page === 'social-publisher' && typeof renderSocialDayDetails === 'function') {
    renderSocialDayDetails();
    return;
  }
  renderSchedules();
  if (shouldAnimatePending) animateSchedulePendingLayout(beforeRects);
}

function scheduleToggleFoot(key, total, shown){
  const normalizedKey = String(key || '').toLowerCase();
  const isTikTokPending = document.body?.dataset.pageLabel === 'TikTok Post' && normalizedKey === 'pending';
  if (total <= (isTikTokPending ? 1 : scheduleMinimumVisible(normalizedKey))) return '';
  const expanded = !!scheduleSectionExpanded[normalizedKey];
  const label = expanded ? 'Collapse' : 'Expand';
  const detail = expanded ? total + ' shown' : Math.max(0, total - shown) + ' more';
  const suffix = isTikTokPending ? '' : ' · ' + detail;
  return '<button type="button" class="schedule-section-toggle" onclick="event.stopPropagation();scheduleToggleSection(\'' + normalizedKey + '\')" aria-expanded="' + String(expanded) + '">' + icon(expanded ? 'chevronUp' : 'chevronDown', 12) + ' ' + label + suffix + '</button>';
}

// [RULE: schedule.social-add-schedule]
async function openScheduleSocialAdd(){
  if (typeof socialScheduleState === 'undefined' || typeof openSocialAddSchedule !== 'function') {
    return showToast('Social Add Schedule is unavailable', 'err');
  }
  socialScheduleState.selectedDay = new Date(scheduleCalendarState.selectedDay);
  try {
    const loadTime = document.body?.dataset.pageLabel === 'TikTok Post' && typeof loadTikTokPostSettings === 'function'
      ? loadTikTokPostSettings
      : loadSocialScheduleTime;
    if (typeof loadTime === 'function') await loadTime();
  } catch (error) {
    console.warn('Unable to load Social schedule time:', error);
  }
  await openSocialAddSchedule();
}

function renderScheduleSummary(filtered){
  const counts = { pending: 0, running: 0, done: 0, failed: 0, stopped: 0 };
  filtered.forEach(s => { const status = scheduleEffectiveStatus(s); if (counts[status] !== undefined) counts[status]++; });
  const summary = document.getElementById('schedSummary');
  if (summary) {
    const item = (label, value, iconName, state) => '<div class="schedule-summary-card schedule-summary-card--' + state + '">' +
      '<span class="schedule-summary-card__icon">' + icon(iconName, 15) + '</span><span><b>' + value + '</b><small>' + label + '</small></span></div>';
    summary.innerHTML = item('Pending', counts.pending, 'clock', 'pending') +
      item('Running', counts.running, 'refresh', 'running') +
      item('Completed', counts.done, 'checkSquare', 'done') +
      (counts.failed ? item('Failed', counts.failed, 'xCircle', 'failed') : '') +
      (counts.stopped ? item('Stopped', counts.stopped, 'ban', 'stopped') : '');
  }
  const line = document.getElementById('scheduleSummaryLine');
  if (line) line.textContent = filtered.length ? filtered.length + ' scheduled post' + (filtered.length === 1 ? '' : 's') + ' in this view' : 'No scheduled posts in this view.';
}

function renderTikTokQuickPlaceholders(){
  if (typeof renderSchedules === 'function') renderSchedules();
}

function addTikTokQuickPlaceholder(schedule){
  if (!schedule || schedule.id === undefined || schedule.id === null) return;
  scheduleOptimisticItems.set(String(schedule.id), schedule);
  renderTikTokQuickPlaceholders();
}

function updateTikTokQuickPlaceholder(id, patch){
  const key = String(id);
  const current = scheduleOptimisticItems.get(key);
  if (!current) return;
  const next = { ...current, ...(patch || {}) };
  if (patch?.snapshot) next.snapshot = { ...(current.snapshot || {}), ...patch.snapshot, extra: { ...(current.snapshot?.extra || {}), ...(patch.snapshot.extra || {}) } };
  scheduleOptimisticItems.set(key, next);
  renderTikTokQuickPlaceholders();
}

function removeTikTokQuickPlaceholder(id){
  scheduleOptimisticItems.delete(String(id));
  renderTikTokQuickPlaceholders();
}

window.addTikTokQuickPlaceholder = addTikTokQuickPlaceholder;
window.updateTikTokQuickPlaceholder = updateTikTokQuickPlaceholder;
window.removeTikTokQuickPlaceholder = removeTikTokQuickPlaceholder;

function renderSchedules(){
  const el = document.getElementById('schedList'); if (!el) return;
  if (scheduleLoadError) {
    el.innerHTML = loadErrorHtml('Scheduled posts', 'retrySchedules');
    return;
  }
  if (!schedulesLoaded) {
    el.innerHTML = '<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px"><div class="skel" style="height:220px"></div><div class="skel" style="height:220px"></div><div class="skel" style="height:220px"></div></div>';
    return;
  }
  const filtered = [...schedCache, ...scheduleOptimisticItems.values()].filter(s => schedPass(s) && schedulePassTikTokPlatformFilter(s));
  renderScheduleCalendar();
  renderScheduleSummary(filtered);
  const countEl = document.getElementById('schedCount');
  if (countEl) countEl.textContent = filtered.length;
  const cols = { pending: [], running: [], done: [], failed: [], stopped: [] };
  filtered.forEach(function(s){
    const eff = scheduleEffectiveStatus(s);
    (cols[eff] || cols.done).push(s);
  });
  // Running order reflects the real queue: active work first, then waiting or
  // paused work by its next/start time. Finished/failed/stopped order uses the
  // actual terminal time, falling back to runAt for legacy rows.
  cols.running.sort(function(a, b){
    return scheduleRunningPriority(a) - scheduleRunningPriority(b) || scheduleRunningTime(a) - scheduleRunningTime(b) || Number(a.id) - Number(b.id);
  });
  cols.done.sort(function(a, b){ return scheduleFinishTime(b) - scheduleFinishTime(a) || Number(b.id) - Number(a.id); });
  cols.failed.sort(scheduleTerminalCompare);
  cols.stopped.sort(scheduleTerminalCompare);
  const visibleDone = cols.done;
  const hiddenOlderDone = 0;
  const doneList = scheduleVisibleItems('done', visibleDone);
  const doneHasMore = visibleDone.length > scheduleMinimumVisible('done');
  const emptyTxt = {
    PENDING: icon('clock', 28) + '<br>No pending posts<br><small>Create one from a draft.</small>',
    RUNNING: icon('refresh', 28) + '<br>No active posts<br><small>Posts appear here when publishing starts.</small>',
    DONE: icon('checkSquare', 28) + '<br>No completed posts today<br><small>Completed posts from earlier days are hidden.</small>'
  };
  const col = function(title, key, ic, headerExtra, arr, foot){
    const isTikTokPending = key === 'PENDING' && document.body?.dataset.pageLabel === 'TikTok Post';
    const quickDropzone = isTikTokPending
      ? '<div id="tiktokQuickDropzone" class="tiktok-quick-dropzone" role="group" tabindex="0" aria-label="Video upload targets" hidden aria-hidden="true"><input id="tiktokQuickInput" type="file" accept="video/mp4,video/x-m4v,video/quicktime,video/webm,video/x-matroska,video/x-msvideo" multiple hidden><input id="facebookQuickInput" type="file" accept="video/mp4,video/x-m4v,video/quicktime,video/webm,video/x-matroska,video/x-msvideo" multiple hidden><div class="tiktok-quick-dropzone__target tiktok-quick-dropzone__target--facebook" data-quick-upload-platform="facebook" role="region" aria-label="Facebook upload target"><span class="tiktok-quick-dropzone__icon">F</span><span><strong>Drop videos here for Facebook</strong><small>Upload, generate caption and add a Facebook Pending post.</small></span></div><div class="tiktok-quick-dropzone__target tiktok-quick-dropzone__target--tiktok" data-quick-upload-platform="tiktok" role="region" aria-label="TikTok upload target"><span class="tiktok-quick-dropzone__icon">T</span><span><strong>Drop videos here for TikTok</strong><small>Upload, generate caption and add a TikTok Pending post.</small></span></div><div class="tiktok-quick-dropzone__target tiktok-quick-dropzone__target--both" data-quick-upload-platform="both" role="region" aria-label="TikTok and Facebook upload target"><span class="tiktok-quick-dropzone__icon">TF</span><span><strong>Drop videos here for TikTok + Facebook</strong><small>Upload once and add one TikTok Pending post plus one Facebook Pending post.</small></span></div><span id="tiktokQuickDropzoneStatus" class="tiktok-quick-dropzone__status" aria-live="polite">MP4, M4V, MOV, WEBM, MKV or AVI</span></div>'
      : '';
    const normalContent = arr.length
      ? arr.map(schedCard).join('')
      : (isTikTokPending
        ? '<div id="tiktokQuickNormalContent" style="padding:26px 10px;text-align:center;opacity:.5;font-size:12px;line-height:1.7">' + emptyTxt[key] + '</div>'
        : '<div style="padding:26px 10px;text-align:center;opacity:.5;font-size:12px;line-height:1.7">' + emptyTxt[key] + '</div>');
    const blockedNotice = isTikTokPending
      ? '<div id="tiktokQuickUploadBlockedNotice" class="tiktok-quick-upload-blocked-notice" role="status" hidden>TikTok publish time is still loading…</div>'
      : '';
    const pendingFooter = isTikTokPending && foot
      ? '<div class="schedule-column__footer">' + foot + '</div>'
      : '';
    return '<section class="schedule-column schedule-column--' + key.toLowerCase() + '">' +
      '<h3 class="schedule-column__title">' + ic + ' ' + title + (headerExtra || '') + '</h3>' +
      '<div class="schedule-column__body' + (isTikTokPending ? ' tiktok-pending-dropzone-area' : '') + '"' + (isTikTokPending ? ' id="tiktokQuickDropzoneArea"' : '') + '>' +
      quickDropzone + blockedNotice + normalContent +
      (isTikTokPending ? '' : (foot || '')) +
      '</div>' + pendingFooter + '</section>';
  };
  const doneFoot = (hiddenOlderDone || doneHasMore)
    ? '<small class="schedule-column__more">' + (hiddenOlderDone ? hiddenOlderDone + ' older completed hidden · ' : '') + (doneHasMore ? (scheduleSectionExpanded.done ? 'All today completed shown' : '+' + (visibleDone.length - doneList.length) + ' more visible') : 'See ' + icon('scroll', 11) + ' History') + '</small>' + scheduleToggleFoot('done', visibleDone.length, doneList.length)
    : '';
  const optionalCol = function(title, key, ic, arr){
    if (!arr.length) return '';
    const visible = scheduleVisibleItems(key, arr);
    return col(title, key, ic, ' <small style="opacity:.6">(' + arr.length + ')</small>', visible, scheduleToggleFoot(key, arr.length, visible.length));
  };
  const activeRunning = cols.running.filter(s => scheduleRuntimeState(s, 'running') === 'running').length;
  const pausedRunning = cols.running.filter(s => scheduleRuntimeState(s, 'running') === 'paused').length;
  const waitingRunning = cols.running.length - activeRunning - pausedRunning;
  const runningHeader = ' <small style="opacity:.6">(' + cols.running.length + ' · ' + activeRunning + ' active · ' + waitingRunning + ' waiting · ' + pausedRunning + ' paused)</small>';
  const pendingList = scheduleVisibleItems('pending', cols.pending);
  const runningList = scheduleVisibleItems('running', cols.running);
  const pendingAddButton = document.body?.dataset.pageLabel === 'TikTok Post'
    ? '<span class="schedule-pending-add-actions"><button type="button" class="schedule-pending-add-btn" title="Upload a TikTok video" aria-label="Add TikTok post" onclick="event.stopPropagation();openTikTokQuickFilePicker()">' + icon('plus', 11) + ' Add TikTok post</button><button type="button" class="schedule-pending-add-btn" title="Create a Facebook post manually" aria-label="Add Facebook post" onclick="event.stopPropagation();openFacebookManualPostModal()">' + icon('plus', 11) + ' Add Facebook post</button></span>'
    : '<button type="button" class="schedule-pending-add-btn" onclick="event.stopPropagation();openScheduleSocialAdd()">' + icon('plus', 11) + ' Add Schedule</button>';
  const pendingPlatformFilter = tiktokPendingPlatformFilter();
  el.innerHTML = '<div class="schedule-board">' +
    col('PENDING', 'PENDING', icon('clock', 13), pendingPlatformFilter + ' <small style="opacity:.6">(' + cols.pending.length + ')</small>' + pendingAddButton, pendingList, scheduleToggleFoot('pending', cols.pending.length, pendingList.length)) +
    col('RUNNING', 'RUNNING', icon('refresh', 13), runningHeader, runningList, scheduleToggleFoot('running', cols.running.length, runningList.length)) +
    col('FINISHED', 'DONE', icon('checkSquare', 13), '', doneList, doneFoot) +
    optionalCol('FAILED', 'FAILED', icon('xCircle', 13), cols.failed) +
    optionalCol('STOPPED', 'STOPPED', icon('ban', 13), cols.stopped) +
    '</div>';
  const layout = el.closest('.schedule-post-layout');
  if (layout) layout.classList.toggle('is-pending-expanded', document.body?.dataset.pageLabel === 'TikTok Post' && !!scheduleSectionExpanded.pending);
  if (typeof window.mountTikTokQuickDropzone === 'function') window.mountTikTokQuickDropzone();
  if (typeof window.mountFacebookQuickInput === 'function') window.mountFacebookQuickInput();
  syncTikTokPendingHeight();
  syncStoppedCardSize();
}

let calExpanded = {};
function calToggleMore(key){ calExpanded[key] = !calExpanded[key]; renderSchedules(); }

function renderCalView(){
  const y = calViewDate.getFullYear(), m = calViewDate.getMonth();
  const startDow = new Date(y, m, 1).getDay();
  const daysIn = new Date(y, m + 1, 0).getDate();
  const title = calViewDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const byDay = {};
  // Stopped schedules remain available in History, but should not appear in Calendar.
  schedCache.filter(s => s.status !== 'stopped' && schedPass(s)).forEach(s => {
    const t = new Date(s.runAt);
    if (t.getFullYear() === y && t.getMonth() === m) (byDay[t.getDate()] = byDay[t.getDate()] || []).push(s);
  });
  const blank = '<div style="min-height:96px;border:1px dashed rgba(128,128,128,.25);border-radius:10px;background:rgba(128,128,128,.03)"></div>';
  /* 🌟 AA 对比度配色（深字浅底 ≥4.5:1） */
  const chipSt = {
    pending: 'background:rgba(24,119,242,.14);color:#0b5cad',
    done:    'background:rgba(40,167,69,.14);color:#1e7e34',
    failed:  'background:rgba(217,83,79,.14);color:#b02a2a',
    stopped: 'background:rgba(128,128,128,.18);color:#555'
  };
  const MAXC = 3;
  let cells = '';
  for (let i = 0; i < startDow; i++) cells += blank;
  for (let d = 1; d <= daysIn; d++) {
    const items = byDay[d] || [];
    const today = sameDay(new Date(y, m, d), new Date());
    const key = y + '-' + m + '-' + d;
    const showAll = !!calExpanded[key];
      const visible = showAll ? items : items.slice(0, MAXC);
    const hidden = items.length - visible.length;
    cells += '<div style="min-height:96px;border:1px solid rgba(128,128,128,.2);border-radius:10px;padding:6px;background:rgba(128,128,128,.05);' + (today ? 'outline:2px solid #1877f2;' : '') + '">' +
      '<b style="font-size:11px;opacity:.6">' + d + '</b>' +
      visible.map(s => {
        const nm = scheduleCardTitle(s);
        const tm = new Date(s.runAt).toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' });
        return '<div role="button" tabindex="0" onclick="openScheduleCardDetails(' + s.id + ')" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();openScheduleCardDetails(' + s.id + ')}" title="View scheduled post (read-only)" aria-label="' + esc(nm) + ' ' + tm + '" style="margin-top:4px;font-size:10px;font-weight:600;padding:5px 6px;min-height:24px;border-radius:6px;cursor:pointer;' + (chipSt[s.status] || chipSt.pending) + ';overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + icon('clock', 10) + ' ' + tm + ' ' + esc(nm) + '</div>';
      }).join('') +
      (hidden > 0 ? '<button onclick="calToggleMore(\'' + key + '\')" style="margin-top:4px;width:100%;font-size:10px;font-weight:700;color:#0b5cad;background:rgba(24,119,242,.1);border:none;border-radius:6px;padding:5px 6px;min-height:24px;cursor:pointer">+' + hidden + ' more</button>' : '') +
      (showAll && items.length > MAXC ? '<button onclick="calToggleMore(\'' + key + '\')" style="margin-top:4px;width:100%;font-size:10px;font-weight:700;color:#555;background:rgba(128,128,128,.12);border:none;border-radius:6px;padding:5px 6px;min-height:24px;cursor:pointer">− collapse</button>' : '') +
      '</div>';
  }
  const trail = (7 - (startDow + daysIn) % 7) % 7;
  for (let i = 0; i < trail; i++) cells += blank;
  return '<div class="schedule-calendar">' +
    '<div class="schedule-calendar__head"><button class="sf-btn" onclick="calNavMonth(-1)" aria-label="Previous month">‹</button><button class="sf-btn schedule-calendar__today" onclick="calToday()">Today</button><b>' + title + '</b><button class="sf-btn" onclick="calNavMonth(1)" aria-label="Next month">›</button></div>' +
    '<div class="schedule-calendar__grid">' +
    '<small style="opacity:.65;text-align:center;font-weight:700">Sun</small><small style="opacity:.65;text-align:center;font-weight:700">Mon</small><small style="opacity:.65;text-align:center;font-weight:700">Tue</small><small style="opacity:.65;text-align:center;font-weight:700">Wed</small><small style="opacity:.65;text-align:center;font-weight:700">Thu</small><small style="opacity:.65;text-align:center;font-weight:700">Fri</small><small style="opacity:.65;text-align:center;font-weight:700">Sat</small>' +
    cells + '</div>' +
    '<div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap;margin-top:10px;font-size:11px;opacity:.9">' +
      '<span><i style="display:inline-block;width:10px;height:10px;border-radius:3px;background:rgba(24,119,242,.5);margin-right:5px"></i>Pending</span>' +
      '<span><i style="display:inline-block;width:10px;height:10px;border-radius:3px;background:rgba(40,167,69,.5);margin-right:5px"></i>Completed</span>' +
      '<span><i style="display:inline-block;width:10px;height:10px;border-radius:3px;background:rgba(217,83,79,.5);margin-right:5px"></i>Failed</span>' +
      '<span><i style="display:inline-block;width:10px;height:10px;border-radius:3px;background:rgba(128,128,128,.5);margin-right:5px"></i>Stopped</span>' +
      '<small style="opacity:.7">· Click a chip to view (read-only)</small>' +
    '</div></div>';
}

/* ===== 操作 ===== */
function createScheduledPost(){
  if (typeof goPage === 'function') goPage('publisher.html');
  else location.href = 'publisher.html';
}

function delSchedule(id){
  const s = schedCache.find(x => x.id === id);
  showConfirm({ icon:'clock', title:'Remove this schedule?', msg:'The draft itself will NOT be deleted.', yesText:'Remove', onYes: async () => {
    await fetch('/schedules/delete', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ id }) });
    showToast('Schedule removed', 'ok');
    if (s && typeof showUndoToast === 'function') {
      showUndoToast('Schedule removed', async () => {
        await fetch('/schedules', { method:'POST', headers:{'Content-Type':'application/json'},
          body: JSON.stringify({ draftId: s.draftId, runAt: s.runAt, waitSec: s.waitSec || (typeof getWaitSec === 'function' ? getWaitSec() : 60) }) });
        loadSchedules();
      });
    }
    loadSchedules();
  }});
}
function stopSchedule(id){
  showConfirm({ icon:'ban', title:'Force stop this task?', msg:'The task will be cancelled immediately and its automation page closed. Your control page will not be affected.', yesText:'Stop', onYes: async () => {
    await fetch('/schedules/stop', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ id }) });
    showToast('Task stopped', 'ok');
    loadSchedules();
  }});
}
function resumeFrozenSchedule(id){
  showConfirm({ icon:'play', title:'Resume frozen task?', msg:'Resume from the saved recovery point. Previously posted social platforms are skipped; verify any unknown result manually before continuing.', yesText:'Resume', onYes: async () => {
    const response = await fetch('/schedules/resume', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ id }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) return showToast(result.error || 'Frozen task could not be resumed', 'err');
    showToast('Frozen task resumed', 'ok');
    loadSchedules();
  }});
}
async function retrySchedule(id){
  // [RULE: schedule.retry-choice]
  const schedule = schedCache.find(item => String(item.id) === String(id));
  if (!schedule || !['failed', 'stopped'].includes(schedule.status)) {
    return showToast('Only failed or stopped schedules can be retried', 'err');
  }
  schedRetryChoiceId = String(schedule.id);
  const name = document.getElementById('scheduleRetryChoiceName');
  if (name) name.textContent = scheduleCardTitle(schedule);
  document.getElementById('scheduleRetryChoiceModal').style.display = 'flex';
}
let schedRetryChoiceId = null;
function closeRetryChoiceModal(){
  const modal = document.getElementById('scheduleRetryChoiceModal');
  if (modal) modal.style.display = 'none';
  schedRetryChoiceId = null;
}
function chooseRetryAtTime(){
  const id = schedRetryChoiceId;
  closeRetryChoiceModal();
  if (id !== null) openRetryModal(id);
}
async function retryScheduleNow(){
  const id = schedRetryChoiceId;
  if (id === null) return;
  const button = document.getElementById('scheduleRetryNowBtn');
  if (button) button.disabled = true;
  try {
    const response = await fetch('/schedules/retry', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ id, immediate:true })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) return showToast(result.error || 'Retry could not be queued', 'err');
    closeRetryChoiceModal();
    showToast('Retry queued to post now', 'ok');
    loadSchedules();
  } catch (error) {
    showToast(error.message || 'Retry could not be queued', 'err');
  } finally {
    if (button) button.disabled = false;
  }
}
function cleanOrphanSchedules(){
  showConfirm({ icon:'sparkles', title:'Clean invalid tasks?', msg:'Removes entries whose draft was deleted.', yesText:'Clean', yesBg:'#666', onYes: async () => {
    const r = await (await fetch('/schedules/clean', { method:'POST' })).json();
    showToast('Removed ' + (r.removed || 0) + ' orphaned', 'ok');
    loadSchedules();
  }});
}
function clearTimeline(){
  showConfirm({ icon:'trash', title:'Clear timeline history?', msg:'All publish records will be removed.', yesText:'Clear', yesBg:'#666', onYes: async () => {
    await fetch('/timeline/clear', { method:'POST' });
    showToast('Timeline cleared', 'ok');
    loadTimeline();
  }});
}

/* ===== ⏰ Schedule Modal ===== */
let smSel = { d: null, h: 9, m: 0 }, schedEditId = null, schedRetryId = null;
const smBtn = on => `padding:7px 10px;border-radius:10px;border:1px solid ${on ? '#1877f2' : 'rgba(128,128,128,.3)'};` +
  `background:${on ? '#1877f2' : 'transparent'};color:inherit;cursor:pointer;font-size:12px`;

function renderSmDates(){
  let html = '';
  for (let i = 0; i < 7; i++) {
    const dt = new Date(); dt.setDate(dt.getDate() + i);
    const label = i === 0 ? 'Today' : i === 1 ? 'Tmrw' : dt.toLocaleDateString(undefined, { weekday: 'short' });
    html += `<button onclick="smPickDate(${i})"
      style="${smBtn(sameDay(smSel.d, dt))};flex:1;min-width:0;transition:transform .15s,box-shadow .15s"
      onmouseover="this.style.transform='translateY(-2px)';this.style.boxShadow='0 4px 12px rgba(0,0,0,.2)'"
      onmouseout="this.style.transform='';this.style.boxShadow=''">
      <b>${label}</b><br><small>${dt.getDate()}/${dt.getMonth() + 1}</small></button>`;
  }
  document.getElementById('smDates').innerHTML = html;
}
function smPickDate(i){
  const dt = new Date(); dt.setDate(dt.getDate() + i);
  smSel.d = dt;
  document.getElementById('smDateCustom').value = '';
  renderSmDates(); smPreview();
}
function smPickCustom(v){
  if (!v) return;
  const dt = new Date(v + 'T00:00:00');
  if (isNaN(dt.getTime())) return;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  if (dt < today) {
    showToast('Cannot pick a past date', 'err');
    document.getElementById('smDateCustom').value = '';
    return;
  }
  smSel.d = dt; renderSmDates(); smPreview();
}

function wheelCol(title, items, selIdx, fn){
  const n = items.length;
  const rowH = 'height:46px;display:flex;align-items:center;justify-content:center;cursor:pointer;user-select:none';
  let rows = '';
  if (n <= 2) {
    for (let o = -2; o <= 2; o++) {
      const idx = selIdx + o;
      if (idx < 0 || idx >= n) { rows += `<div style="${rowH}">&nbsp;</div>`; continue; }
      const on = o === 0;
      rows += `<div class="sm-row" onclick="${fn}(${on ? 0 : o})" onwheel="event.preventDefault();${fn}(1)"
        style="${rowH};${on ? 'font-size:34px;font-weight:700' : 'font-size:24px;color:rgba(128,128,128,.5)'}">${items[idx]}</div>`;
    }
  } else {
    for (let o = -2; o <= 2; o++) {
      const idx = (((selIdx + o) % n) + n) % n;
      const st = o === 0
        ? 'font-size:34px;font-weight:700'
        : Math.abs(o) === 1
          ? 'font-size:24px;color:rgba(128,128,128,.55)'
          : 'font-size:18px;color:rgba(128,128,128,.3)';
      rows += `<div class="sm-row" onclick="${fn}(${o})" onwheel="event.preventDefault();${fn}(event.deltaY > 0 ? 1 : -1)"
        style="${rowH};${st}">${items[idx]}</div>`;
    }
  }
  return `<div style="flex:1"><b style="display:block;text-align:center;opacity:.6;margin-bottom:4px;font-size:12px">${title}</b>${rows}</div>`;
}
function renderSmTime(){
  const ap = ['AM', 'PM'];
  const apIdx = smSel.h < 12 ? 0 : 1;
  const hours = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
  const h12 = smSel.h % 12 === 0 ? 12 : smSel.h % 12;
  const mins = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));
  document.getElementById('smTime').innerHTML =
    wheelCol('AM/PM', ap, apIdx, 'smWheelAP') +
    wheelCol('HOUR', hours, h12 - 1, 'smWheelH') +
    wheelCol('MIN', mins, smSel.m, 'smWheelM');
}
function smWheelAP(d){
  const idx = (((smSel.h < 12 ? 0 : 1) + d) % 2 + 2) % 2;
  smSel.h = (smSel.h % 12) + (idx === 1 ? 12 : 0);
  renderSmTime(); smPreview();
}
function smWheelH(d){
  const h12 = smSel.h % 12 === 0 ? 12 : smSel.h % 12;
  const v = (((h12 - 1 + d) % 12) + 12) % 12 + 1;
  smSel.h = (smSel.h >= 12 ? 12 : 0) + (v === 12 ? 0 : v);
  renderSmTime(); smPreview();
}
function smWheelM(d){
  smSel.m = ((smSel.m + d) % 60 + 60) % 60;
  renderSmTime(); smPreview();
}
function smWhen(){
  const d = smSel.d || new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), smSel.h, smSel.m, 0, 0);
}
function smPreview(){
  const when = smWhen();
  const past = when.getTime() <= Date.now();
  const el = document.getElementById('smPreview');
  el.innerHTML = (past ? icon('warn', 15) : icon('zap', 15)) + ' ' + when.toLocaleString() + (past ? ' — already passed' : '');
  el.style.background = past ? 'rgba(217,83,79,.15)' : 'rgba(24,119,242,.12)';
  el.style.borderColor = past ? 'rgba(217,83,79,.6)' : 'rgba(24,119,242,.4)';
  el.style.color = past ? '#d9534f' : '';
}
function setScheduleModalMode(editing){
  const title = document.getElementById('smTitle');
  const button = document.getElementById('smConfirmBtn');
  const mode = editing === true ? 'reschedule' : (editing === 'retry' ? 'retry' : 'schedule');
  if (title) title.textContent = mode === 'reschedule' ? 'Change publish time' : (mode === 'retry' ? 'Set retry time' : 'Schedule');
  if (button) button.innerHTML = icon('check', 14) + (mode === 'reschedule' ? ' Save time' : (mode === 'retry' ? ' Queue retry' : ' Set'));
}
function openSchedModal(id, snapshot = null){
  schedEditId = null;
  schedRetryId = null;
  setScheduleModalMode('schedule');
  schedDraftId = id ?? null;
  schedSnapshot = snapshot && typeof snapshot === 'object' ? snapshot : null;
  const d = Array.isArray(draftCache) ? draftCache.find(x => String(x.id) === String(id)) : null;
  document.getElementById('smName').textContent = d?.name || schedSnapshot?.name || '';
  const now = new Date();
  smSel = { d: new Date(), h: now.getHours(), m: now.getMinutes() };
  const p2 = n => String(n).padStart(2, '0');
  const nw = new Date();
  document.getElementById('smDateCustom').min = nw.getFullYear() + '-' + p2(nw.getMonth() + 1) + '-' + p2(nw.getDate());
  renderSmDates(); renderSmTime(); smPreview();
  document.getElementById('schedModal').style.display = 'flex';
}
function openRescheduleModal(id){
  const schedule = schedCache.find(item => String(item.id) === String(id));
  if (!schedule || schedule.status !== 'pending') {
    return showToast('Only pending schedules can be changed', 'err');
  }
  const when = new Date(Number(schedule.runAt));
  if (isNaN(when.getTime())) return showToast('This schedule has an invalid publish time', 'err');
  schedEditId = String(schedule.id);
  schedRetryId = null;
  schedDraftId = null;
  schedSnapshot = null;
  setScheduleModalMode(true);
  document.getElementById('smName').textContent = scheduleCardTitle(schedule);
  smSel = { d: when, h: when.getHours(), m: when.getMinutes() };
  const p2 = n => String(n).padStart(2, '0');
  const dateInput = document.getElementById('smDateCustom');
  if (dateInput) {
    dateInput.min = p2(new Date().getFullYear()) + '-' + p2(new Date().getMonth() + 1) + '-' + p2(new Date().getDate());
    dateInput.value = when.getFullYear() + '-' + p2(when.getMonth() + 1) + '-' + p2(when.getDate());
  }
  renderSmDates(); renderSmTime(); smPreview();
  document.getElementById('schedModal').style.display = 'flex';
}
function openRetryModal(id){
  const schedule = schedCache.find(item => String(item.id) === String(id));
  if (!schedule || !['failed', 'stopped'].includes(schedule.status)) {
    return showToast('Only failed or stopped schedules can be retried', 'err');
  }
  const when = new Date(Date.now() + 5 * 60 * 1000);
  when.setSeconds(0, 0);
  schedRetryId = String(schedule.id);
  schedEditId = null;
  schedDraftId = null;
  schedSnapshot = null;
  setScheduleModalMode('retry');
  document.getElementById('smName').textContent = scheduleCardTitle(schedule);
  smSel = { d: when, h: when.getHours(), m: when.getMinutes() };
  const p2 = n => String(n).padStart(2, '0');
  const dateInput = document.getElementById('smDateCustom');
  if (dateInput) {
    const today = new Date();
    dateInput.min = today.getFullYear() + '-' + p2(today.getMonth() + 1) + '-' + p2(today.getDate());
    dateInput.value = when.getFullYear() + '-' + p2(when.getMonth() + 1) + '-' + p2(when.getDate());
  }
  renderSmDates(); renderSmTime(); smPreview();
  document.getElementById('schedModal').style.display = 'flex';
}
async function confirmSchedule(){
  const runAt = smWhen().getTime();
  if (runAt <= Date.now()) return showToast('This time already passed — pick a later one', 'err');
  const editing = !!schedEditId;
  const retrying = !!schedRetryId;
  const endpoint = editing ? '/schedules/reschedule' : (retrying ? '/schedules/retry' : '/schedules');
  const payload = editing ? { id: schedEditId, runAt } : (retrying ? { id: schedRetryId, runAt } : {
    ...(schedSnapshot ? { snapshot: schedSnapshot } : { draftId: schedDraftId }),
    runAt,
    waitSec: (typeof getWaitSec === 'function' ? getWaitSec() : 60)
  });
  const response = await fetch(endpoint, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(payload) });
  const result = await response.json();
  if (!response.ok || !result.success) {
    return showToast(result.error || (editing ? 'Schedule could not be updated' : (retrying ? 'Retry could not be queued' : 'Schedule could not be created')), 'err');
  }
  const publisherCallback = window.__publisherScheduleCreated;
  window.__publisherScheduleCreated = null;
  closeSchedModal();
  showToast(editing ? '⏰ Publish time updated → ' + new Date(runAt).toLocaleString() : (retrying ? '⏰ Retry queued → ' + new Date(runAt).toLocaleString() : '⏰ Scheduled → ' + new Date(runAt).toLocaleString()), 'ok');
  schedRetryId = null;
  schedEditId = null;
  loadSchedules();
  if (typeof publisherCallback === 'function') publisherCallback(result, runAt);
}
function closeSchedModal(){
  document.getElementById('schedModal').style.display = 'none';
  schedEditId = null;
  schedRetryId = null;
  schedSnapshot = null;
  if (window.__publisherScheduleCreated && typeof setPublishChoiceBusy === 'function') {
    setPublishChoiceBusy(false);
  }
}

(function smAnim(){
  if (document.getElementById('smAnimStyle')) return;
  const s = document.createElement('style');
  s.id = 'smAnimStyle';
  s.textContent = '@keyframes smSlide{from{transform:translateY(12px);opacity:.15}to{transform:none;opacity:1}}.sm-row{animation:smSlide .18s ease}';
  document.head.appendChild(s);
})();

/* ===== Timeline 数据 ===== */
let tlCache = [], tlLast = '';
async function loadTimeline(){
  try {
    const j = await fetchJson('/timeline');
    if (!Array.isArray(j)) throw new Error('Invalid timeline response');
    timelineLoadError = null;
    const sig = JSON.stringify(j);
    if (sig !== tlLast) { tlLast = sig; tlCache = j; renderTimelineIfAvailable(); }
  } catch (e) {
    timelineLoadError = e;
    console.error('❌ Failed to load timeline:', e);
    renderTimelineIfAvailable();
  } finally {
    clearTimeout(timelineFallbackTimer);
    timelineFallbackTimer = setTimeout(loadTimelineFallback, 30000);
  }
}

function loadTimelineFallback(){
  if (document.hidden) {
    timelineFallbackTimer = setTimeout(loadTimelineFallback, 30000);
    return;
  }
  loadTimeline();
}

(function subscribeToStateStream(){
  if (typeof subscribeAppState !== 'function') return;
  subscribeAppState(event => {
    if (!event || event.type === 'schedules' || event.type === 'drafts' || event.type === 'accounts' || event.type === 'tasks') {
      clearTimeout(scheduleFallbackTimer);
      loadSchedules();
    }
    if (!event || event.type === 'tasks') loadTaskControl();
    if (!event || event.type === 'timeline' || event.type === 'schedules') {
      clearTimeout(timelineFallbackTimer);
      loadTimeline();
    }
    if (event && event.type === 'drafts' && typeof loadDraftsPage === 'function') loadDraftsPage();
  });
})();

function setSchedulePageTitle(){
  if (!document.body || document.body.dataset.page !== 'schedule') return;
  const rawLabel = String(document.body.dataset.pageLabel || 'Scheduled Posts').trim() || 'Scheduled Posts';
  const label = rawLabel === 'TikTok Post' ? 'Schedule Post' : rawLabel;
  const pt = document.getElementById('pageTitle');
  if (pt) pt.innerHTML = icon('calendar', 18) + ' ' + label;
}

(function(){
  if (!document.body || document.body.dataset.page !== 'schedule') return;
  setSchedulePageTitle();
  applyScheduleCardSize();
  loadTaskControl();
  loadSchedules();
  loadTimeline();
})();
