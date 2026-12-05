// [RULE: ui.social-publisher]
const socialImageExtension = /\.(png|jpe?g|webp|gif)$/i;
const socialVideoExtension = /\.(mp4|m4v|mov|webm|mkv|avi)$/i;
const socialEscape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const socialQuery = selector => document.querySelector(selector);
let socialDrafts = [];
let socialActivityState = { schedules: [], history: [] };
let socialScheduleState = {
  schedules: [],
  month: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  selectedDay: new Date(),
  time: '09:00',
  addDate: null,
};
let socialScheduleCountdownTimer = null;

function parseSocialActivityJson(value, fallback = {}) {
  if (value && typeof value === 'object') return value;
  try { return JSON.parse(value || '') ?? fallback; } catch (_) { return fallback; }
}

function isTikTokSocialActivity(value) {
  if (!value) return false;
  const snapshot = parseSocialActivityJson(value.snapshot, value);
  if (snapshot.mode !== 'social') return false;
  const platforms = Array.isArray(snapshot.platforms) ? snapshot.platforms : snapshot.extra?.platforms;
  return !Array.isArray(platforms) || platforms.length === 0 || platforms.includes('tiktok');
}

function socialActivityStatus(status) {
  return { posted: 'Published', 'test-filled': 'Caption ready · not published', done: 'Done', running: 'Running', pending: 'Pending', failed: 'Failed', checkpoint: 'Checkpoint', stopped: 'Stopped' }[status] || status || 'Unknown';
}

function socialActivityTime(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Unknown time' : date.toLocaleString();
}

function renderSocialActivity() {
  const logs = document.querySelector('#socialActivityLogs');
  const history = document.querySelector('#socialActivityHistory');
  if (!logs || !history) return;
  const scheduleItems = socialActivityState.schedules.slice(0, 12);
  logs.innerHTML = scheduleItems.length ? scheduleItems.map(item => {
    const snapshot = parseSocialActivityJson(item.snapshot, {});
    const result = snapshot.socialResults?.tiktok || {};
    const error = result.error || snapshot.error || '';
    const runtime = item.runtime || {};
    const runtimeText = runtime.state ? `Runtime: ${runtime.state}${runtime.waitingReason ? ` · ${runtime.waitingReason}` : ''}` : '';
    return `<details class="social-activity-item"><summary>${socialEscape(snapshot.name || 'TikTok Social Post')} · ${socialEscape(socialActivityStatus(item.status))}</summary><div class="social-activity-meta"><span>${socialEscape(socialActivityTime(Number(item.runAt)))}</span><span>TikTok: ${socialEscape(socialActivityStatus(result.status || item.status))}</span>${runtimeText ? `<span>${socialEscape(runtimeText)}</span>` : ''}</div>${error ? `<div class="social-activity-error">${socialEscape(error)}</div>` : '<div class="social-activity-meta">No error recorded.</div>'}</details>`;
  }).join('') : '<div class="social-activity-empty">No TikTok caption execution log yet.</div>';
  const historyItems = socialActivityState.history.slice(0, 12);
  history.innerHTML = historyItems.length ? historyItems.map(item => {
    const extra = parseSocialActivityJson(item.extra, {});
    const result = extra.socialResults?.tiktok || {};
    const error = result.error || item.error || '';
    return `<details class="social-activity-item"><summary>${socialEscape(item.name || 'TikTok Social Post')} · ${socialEscape(socialActivityStatus(item.status))}</summary><div class="social-activity-meta"><span>${socialEscape(socialActivityTime(item.at))}</span><span>${socialEscape(item.source === 'auto' ? 'Schedule Auto' : 'Manual')}</span><span>TikTok: ${socialEscape(socialActivityStatus(result.status || item.status))}</span></div>${error ? `<div class="social-activity-error">${socialEscape(error)}</div>` : '<div class="social-activity-meta">Video published confirmation verified.</div>'}</details>`;
  }).join('') : '<div class="social-activity-empty">No TikTok caption history yet.</div>';
}

async function loadSocialActivity() {
  const [scheduleResponse, historyResponse] = await Promise.all([fetch('/schedules'), fetch('/history')]);
  if (!scheduleResponse.ok || !historyResponse.ok) throw new Error('Unable to load TikTok activity');
  const schedules = await scheduleResponse.json();
  const history = await historyResponse.json();
  socialActivityState = {
    schedules: (Array.isArray(schedules) ? schedules : []).filter(isTikTokSocialActivity).sort((a, b) => Number(b.runAt) - Number(a.runAt)),
    history: (Array.isArray(history) ? history : []).filter(isTikTokSocialActivity).sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()),
  };
  renderSocialActivity();
}

function socialDateKey(date) {
  const value = date instanceof Date ? date : new Date(date);
  return [value.getFullYear(), String(value.getMonth() + 1).padStart(2, '0'), String(value.getDate()).padStart(2, '0')].join('-');
}

function socialDateFromKey(key) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.getFullYear() === Number(match[1]) && date.getMonth() === Number(match[2]) - 1 && date.getDate() === Number(match[3]) ? date : null;
}

function socialScheduleDate(schedule) {
  const date = new Date(Number(schedule?.runAt));
  return Number.isNaN(date.getTime()) ? null : date;
}

function socialScheduleTitle(schedule) {
  const snapshot = parseSocialActivityJson(schedule?.snapshot, {});
  return snapshot.name || (schedule?.draftId ? `Draft ${schedule.draftId}` : 'TikTok Social Post');
}

function socialScheduleStatus(status) {
  return { pending: 'Scheduled', running: 'Running', done: 'Completed', posted: 'Posted', failed: 'Failed', checkpoint: 'Checkpoint', stopped: 'Stopped', 'test-filled': 'Test filled' }[status] || status || 'Unknown';
}

function socialScheduleColumn(status) {
  const value = String(status || '').toLowerCase();
  if (['done', 'posted', 'test-filled'].includes(value)) return 'done';
  if (['pending', 'running', 'failed', 'stopped'].includes(value)) return value;
  if (['checkpoint', 'partial'].includes(value)) return 'failed';
  return 'failed';
}

function socialScheduleSnapshot(schedule) {
  return parseSocialActivityJson(schedule?.snapshot, {});
}

function socialScheduleMediaUrl(reference) {
  return '/images/' + String(reference || '').split('/').map(encodeURIComponent).join('/');
}

function socialSchedulePlatform(snapshot) {
  const platforms = Array.isArray(snapshot?.platforms) ? snapshot.platforms : snapshot?.extra?.platforms;
  return Array.isArray(platforms) && platforms.length ? String(platforms[0]) : 'tiktok';
}

function socialScheduleAccount(schedule, snapshot, platform) {
  return schedule?.currentAccount?.name || schedule?.currentAccount?.fbName || snapshot?.account?.name || platform;
}

function socialScheduleCardStatus(status) {
  return { pending: 'Pending', running: 'Running', done: 'Completed', failed: 'Failed', stopped: 'Stopped' }[socialScheduleColumn(status)] || 'Failed';
}

function socialScheduleCountdownText(runAt, now = Date.now()) {
  const remaining = Number(runAt) - now;
  if (!Number.isFinite(remaining)) return 'Start time unavailable';
  if (remaining <= 0) return 'Starting…';
  const totalSeconds = Math.ceil(remaining / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const clock = [hours, minutes, seconds].map(value => String(value).padStart(2, '0')).join(':');
  return days ? `Starts in ${days}d ${clock}` : `Starts in ${clock}`;
}

function socialScheduleCountdownMarkup(schedule) {
  if (String(schedule?.status || '').toLowerCase() !== 'pending') return '';
  return `<span data-social-countdown="${socialEscape(schedule.id)}" data-run-at="${socialEscape(schedule.runAt)}">${socialEscape(socialScheduleCountdownText(schedule.runAt))}</span>`;
}

function updateSocialScheduleCountdowns() {
  document.querySelectorAll('[data-social-countdown]').forEach(element => {
    element.textContent = socialScheduleCountdownText(element.dataset.runAt);
  });
}

function startSocialScheduleCountdowns() {
  if (socialScheduleCountdownTimer) return;
  socialScheduleCountdownTimer = setInterval(updateSocialScheduleCountdowns, 1000);
  updateSocialScheduleCountdowns();
}

function socialDraftMedia(draft) {
  return Array.isArray(draft?.images) ? draft.images.filter(Boolean) : [];
}

function socialDraftPreviewHtml(draft) {
  const media = socialDraftMedia(draft);
  const title = draft?.name || `Draft ${draft?.id || ''}`;
  if (!media.length) return '<div class="social-day-empty">No media in this content.</div>';
  return media.map(reference => {
    const url = socialScheduleMediaUrl(reference);
    return `<div class="social-detail-modal__media-item">${socialVideoExtension.test(String(reference)) ? `<video src="${url}" controls preload="metadata" aria-label="Social content video"></video>` : `<img src="${url}" alt="${socialEscape(title)}">`}</div>`;
  }).join('');
}

function socialCalendarStatusCounts(items) {
  const counts = { pending: 0, finished: 0, failed: 0 };
  (Array.isArray(items) ? items : []).forEach(item => {
    const status = String(item?.status || '').toLowerCase();
    if (status === 'pending') counts.pending += 1;
    else if (['done', 'posted', 'test-filled'].includes(status)) counts.finished += 1;
    else if (['failed', 'checkpoint', 'stopped'].includes(status)) counts.failed += 1;
  });
  return counts;
}

function socialCalendarStatusBars(counts) {
  const max = Math.max(counts.pending, counts.finished, counts.failed, 1);
  return [
    ['pending', counts.pending],
    ['finished', counts.finished],
    ['failed', counts.failed]
  ].map(([key, count]) => {
    const width = count ? Math.max(8, Math.round(count / max * 100)) : 0;
    return `<span class="social-calendar-bar social-calendar-bar--${key}"><span class="social-calendar-bar__track"><span class="social-calendar-bar__fill" style="--social-calendar-bar-width:${width}%"></span></span><span class="social-calendar-bar__value">${count}</span></span>`;
  }).join('');
}

function renderSocialScheduleCalendar() {
  const grid = socialQuery('#socialCalendarGrid');
  const title = socialQuery('#socialCalendarTitle');
  if (!grid || !title) return;
  const year = socialScheduleState.month.getFullYear();
  const month = socialScheduleState.month.getMonth();
  title.textContent = socialScheduleState.month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const byDay = {};
  socialScheduleState.schedules.forEach(schedule => {
    const date = socialScheduleDate(schedule);
    if (date && date.getFullYear() === year && date.getMonth() === month) {
      (byDay[date.getDate()] ||= []).push(schedule);
    }
  });
  let html = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => `<div class="social-calendar-weekday">${day}</div>`).join('');
  for (let index = 0; index < new Date(year, month, 1).getDay(); index++) html += '<div class="social-calendar-cell is-blank" aria-hidden="true"></div>';
  const selectedKey = socialDateKey(socialScheduleState.selectedDay);
  const todayKey = socialDateKey(new Date());
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  for (let day = 1; day <= daysInMonth; day++) {
    const key = socialDateKey(new Date(year, month, day));
    const items = byDay[day] || [];
    const counts = socialCalendarStatusCounts(items);
    const bars = items.length ? `<span class="social-calendar-bars">${socialCalendarStatusBars(counts)}</span>` : '';
    const label = `${key}, ${items.length} schedules, ${counts.pending} pending, ${counts.finished} finished, ${counts.failed} failed or stopped`;
    html += `<button type="button" class="social-calendar-cell${key === selectedKey ? ' is-selected' : ''}${key === todayKey ? ' is-today' : ''}" onclick="selectSocialCalendarDate('${key}')" aria-label="${label}"><span class="social-calendar-day"><span class="social-calendar-day__circle">${day}</span></span>${bars}</button>`;
  }
  const trailing = (7 - ((new Date(year, month, 1).getDay() + daysInMonth) % 7)) % 7;
  for (let index = 0; index < trailing; index++) html += '<div class="social-calendar-cell is-blank" aria-hidden="true"></div>';
  grid.innerHTML = html;
  const label = socialQuery('#socialScheduleTimeLabel');
  if (label) label.textContent = `Daily publish time: ${socialScheduleState.time}`;
  renderSocialDayDetails();
}

function renderSocialScheduleCard(schedule, columnKey) {
  const when = socialScheduleDate(schedule);
  const snapshot = socialScheduleSnapshot(schedule);
  const media = Array.isArray(snapshot.images) ? snapshot.images.filter(Boolean) : [];
  const cover = media[0];
  const platform = socialSchedulePlatform(snapshot);
  const platformLabel = platform === 'tiktok' ? 'TikTok' : platform === 'facebook' ? 'Facebook' : 'Social';
  const account = socialScheduleAccount(schedule, snapshot, platform);
  const openAction = `openSocialScheduleDetails('${socialEscape(schedule.id)}')`;
  const title = socialScheduleTitle(schedule);
  const coverHtml = cover
    ? (socialVideoExtension.test(String(cover))
      ? `<video src="${socialScheduleMediaUrl(cover)}" muted preload="metadata" aria-label="Scheduled Social Post video"></video>`
      : `<img src="${socialScheduleMediaUrl(cover)}" alt="${socialEscape(title)}">`)
    : '<div class="schedule-post-card__placeholder">No media</div>';
  const statusIcons = { pending: 'clock', running: 'refresh', done: 'checkSquare', failed: 'xCircle', stopped: 'ban' };
  const statusClasses = { pending: 'schedule-status--pending', running: 'schedule-status--running', done: 'schedule-status--done', failed: 'schedule-status--failed', stopped: 'schedule-status--stopped' };
  const statusLabels = { pending: 'Pending', running: 'In progress', done: 'Completed', failed: 'Failed', stopped: 'Stopped' };
  const statusIcon = typeof icon === 'function' ? icon(statusIcons[columnKey] || 'clock', 12) : '';
  const status = `<span class="schedule-status ${statusClasses[columnKey] || 'schedule-status--failed'}">${statusIcon} ${statusLabels[columnKey] || 'Unknown'}${columnKey === 'pending' ? ' · ' + socialScheduleCountdownMarkup(schedule) : ''}</span>`;
  const error = columnKey === 'failed' && schedule.error
    ? `<small class="schedule-error" title="${socialEscape(schedule.error)}">${socialEscape(schedule.error)}</small>`
    : '';
  const view = `<button type="button" class="mini-btn btn-view" title="View (read-only)" aria-label="View" onclick="event.stopPropagation();${openAction}">${typeof icon === 'function' ? icon('eye', 13) : ''} View</button>`;
  const retriedClass = Number(schedule.retryCount || 0) > 0 ? ' schedule-post-card--retried' : '';
  return `<article class="schedule-post-card${retriedClass}" tabindex="0" role="button" aria-label="View ${socialEscape(title)}" onclick="${openAction}" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();${openAction}}"><div class="schedule-post-card__media">${coverHtml}<span class="schedule-post-card__type">${typeof icon === 'function' ? icon('globe', 10) : ''} ${platformLabel}</span></div><div class="schedule-post-card__body"><strong class="schedule-post-card__name" title="${socialEscape(title)}">${socialEscape(title)}</strong><div class="schedule-post-card__meta"><span>${typeof icon === 'function' ? icon('calendar', 11) : ''} ${socialEscape(when.toLocaleDateString([], { day: '2-digit', month: 'short', year: 'numeric' }))}</span><span>${typeof icon === 'function' ? icon('clock', 11) : ''} ${socialEscape(when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))}</span></div><div class="schedule-post-card__details"><span>${typeof icon === 'function' ? icon('globe', 11) : ''} Social post</span><span>${typeof icon === 'function' ? icon('user', 11) : ''} ${socialEscape(account)}</span><span>${typeof icon === 'function' ? icon('globe', 11) : ''} ${socialEscape(platform)}</span><span>Schedule #${socialEscape(schedule.id)}</span></div><div class="schedule-post-card__status">${status}</div>${error}<div class="schedule-post-card__actions">${view}</div></div></article>`;
}

function renderSocialDayDetails() {
  const title = socialQuery('#socialSelectedDayTitle');
  const meta = socialQuery('#socialSelectedDayMeta');
  const details = socialQuery('#socialDayDetails');
  if (!title || !meta || !details) return;
  const date = socialScheduleState.selectedDay;
  const key = socialDateKey(date);
  const rows = socialScheduleState.schedules.filter(schedule => {
    const scheduleDate = socialScheduleDate(schedule);
    return scheduleDate && socialDateKey(scheduleDate) === key;
  });
  title.textContent = date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  meta.textContent = `${rows.length} scheduled post${rows.length === 1 ? '' : 's'} · fixed publish time ${socialScheduleState.time}`;
  const columns = [
    { key: 'pending', label: 'PENDING', icon: 'clock' },
    { key: 'running', label: 'RUNNING', icon: 'refresh' },
    { key: 'done', label: 'FINISHED', icon: 'checkSquare' },
    { key: 'failed', label: 'FAILED', icon: 'xCircle' },
    { key: 'stopped', label: 'STOPPED', icon: 'ban' },
  ];
  if (typeof schedCache !== 'undefined') schedCache = socialScheduleState.schedules;
  const grouped = Object.fromEntries(columns.map(column => [column.key, []]));
  const effectiveStatus = schedule => typeof scheduleEffectiveStatus === 'function' ? scheduleEffectiveStatus(schedule) : socialScheduleColumn(schedule.status);
  rows.forEach(schedule => (grouped[effectiveStatus(schedule)] || grouped.done).push(schedule));
  if (typeof scheduleRunningPriority === 'function') grouped.running.sort((a, b) => scheduleRunningPriority(a) - scheduleRunningPriority(b) || Number(a.runAt) - Number(b.runAt) || Number(a.id) - Number(b.id));
  ['done', 'failed', 'stopped'].forEach(key => {
    if (['failed', 'stopped'].includes(key) && typeof scheduleTerminalCompare === 'function') grouped[key].sort(scheduleTerminalCompare);
    else if (typeof scheduleFinishTime === 'function') grouped[key].sort((a, b) => scheduleFinishTime(b) - scheduleFinishTime(a) || Number(b.id) - Number(a.id));
    else grouped[key].sort((a, b) => Number(a.runAt) - Number(b.runAt));
  });
  details.className = 'schedule-board';
  const renderColumn = column => {
    const items = grouped[column.key];
    const visible = typeof scheduleVisibleItems === 'function' ? scheduleVisibleItems(column.key, items) : items;
    const cards = visible.length ? visible.map(schedule => typeof schedCard === 'function' ? schedCard(schedule) : renderSocialScheduleCard(schedule, column.key)).join('') : `<div style="padding:26px 10px;text-align:center;opacity:.5;font-size:12px;line-height:1.7">No ${column.label.toLowerCase()} posts.</div>`;
    const headingIcon = typeof icon === 'function' ? icon(column.icon, 13) : '';
    const countText = column.key === 'running' && typeof scheduleRuntimeState === 'function'
      ? `(${items.length} · ${items.filter(item => scheduleRuntimeState(item, 'running') === 'running').length} active · ${items.filter(item => scheduleRuntimeState(item, 'running') === 'waiting').length} waiting · ${items.filter(item => scheduleRuntimeState(item, 'running') === 'paused').length} paused)`
      : `(${items.length})`;
    const clearButton = '';
    const foot = typeof scheduleToggleFoot === 'function' ? scheduleToggleFoot(column.key, items.length, visible.length) : '';
    return `<section class="schedule-column schedule-column--${column.key}"><h3 class="schedule-column__title">${headingIcon} ${column.label} <small style="opacity:.6">${countText}</small>${clearButton}</h3><div class="schedule-column__body">${cards}${foot}</div></section>`;
  };
  details.innerHTML = columns.slice(0, 3).map(renderColumn).concat(columns.slice(3).filter(column => grouped[column.key].length).map(renderColumn)).join('');
}

function openSocialScheduleDetails(scheduleId) {
  const schedule = socialScheduleState.schedules.find(item => String(item.id) === String(scheduleId));
  const modal = socialQuery('#socialScheduleDetailModal');
  if (!schedule || !modal) return;
  const snapshot = socialScheduleSnapshot(schedule);
  const media = Array.isArray(snapshot.images) ? snapshot.images.filter(Boolean) : [];
  const platform = socialSchedulePlatform(snapshot);
  const account = socialScheduleAccount(schedule, snapshot, platform);
  const when = socialScheduleDate(schedule);
  const title = socialScheduleTitle(schedule);
  const statusKey = socialScheduleColumn(schedule.status);
  const mediaTarget = socialQuery('#socialScheduleDetailMedia');
  const statusTarget = socialQuery('#socialScheduleDetailStatus');
  socialQuery('#socialScheduleDetailTitle').textContent = title;
  socialQuery('#socialScheduleDetailMeta').textContent = `Schedule #${schedule.id} · View only`;
  socialQuery('#socialScheduleDetailMediaTitle').textContent = `IMAGES / VIDEOS (${media.length})`;
  socialQuery('#socialScheduleDetailAccount').textContent = account;
  socialQuery('#socialScheduleDetailSchedule').textContent = when ? `${when.toLocaleDateString()} ${when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Unknown time';
  socialQuery('#socialScheduleDetailPlatform').textContent = platform;
  socialQuery('#socialScheduleDetailMessage').textContent = snapshot.message || '(no message)';
  const failureLog = socialQuery('#socialScheduleFailureLog');
  if (failureLog) {
    failureLog.dataset.scheduleId = String(schedule.id);
    if (typeof window.loadScheduleFailureLog === 'function') window.loadScheduleFailureLog(failureLog, schedule);
  }
  statusTarget.className = `social-detail-modal__status social-detail-modal__status--${statusKey}`;
  statusTarget.textContent = socialScheduleCardStatus(schedule.status);
  mediaTarget.className = `social-detail-modal__media-list${media.length === 1 ? ' is-single' : ''}`;
  mediaTarget.innerHTML = media.length ? media.map(reference => {
    const url = socialScheduleMediaUrl(reference);
    return `<div class="social-detail-modal__media-item">${socialVideoExtension.test(String(reference)) ? `<video src="${url}" controls preload="metadata" aria-label="Scheduled Social Post video"></video>` : `<img src="${url}" alt="${socialEscape(title)}">`}</div>`;
  }).join('') : '<div class="social-day-empty">No media snapshot.</div>';
  modal.hidden = false;
}

function closeSocialScheduleDetails() {
  const modal = socialQuery('#socialScheduleDetailModal');
  if (!modal) return;
  modal.querySelectorAll('video').forEach(video => { video.pause(); video.removeAttribute('src'); video.load(); });
  modal.hidden = true;
}

async function loadSocialScheduleTime() {
  const response = await fetch('/settings/social-schedule');
  if (!response.ok) throw new Error('Unable to load Social Post schedule time');
  const result = await response.json();
  socialScheduleState.time = result.time || '09:00';
  renderSocialScheduleCalendar();
}

async function loadSocialSchedules() {
  const response = await fetch('/schedules');
  if (!response.ok) throw new Error('Unable to load Social Post schedules');
  const rows = await response.json();
  socialScheduleState.schedules = (Array.isArray(rows) ? rows : []).filter(isTikTokSocialActivity);
  renderSocialScheduleCalendar();
}

function setSocialTab(tab) {
  const schedule = tab === 'schedule';
  document.querySelectorAll('[data-social-tab]').forEach(button => button.classList.toggle('is-active', button.dataset.socialTab === tab));
  const postPanel = socialQuery('#socialPostTab');
  const schedulePanel = socialQuery('#socialScheduleTab');
  if (postPanel) postPanel.hidden = schedule;
  if (schedulePanel) schedulePanel.hidden = !schedule;
  if (schedule) {
    renderSocialScheduleCalendar();
    loadSocialSchedules().catch(error => showToast(error.message || 'Unable to load schedules', 'error'));
  }
}

function selectSocialCalendarDate(key) {
  const date = socialDateFromKey(key);
  if (!date) return;
  socialScheduleState.selectedDay = date;
  socialScheduleState.month = new Date(date.getFullYear(), date.getMonth(), 1);
  renderSocialScheduleCalendar();
}

function changeSocialCalendarMonth(delta) {
  socialScheduleState.month = new Date(socialScheduleState.month.getFullYear(), socialScheduleState.month.getMonth() + Number(delta || 0), 1);
  renderSocialScheduleCalendar();
}

function selectSocialToday() {
  const today = new Date();
  socialScheduleState.selectedDay = today;
  socialScheduleState.month = new Date(today.getFullYear(), today.getMonth(), 1);
  renderSocialScheduleCalendar();
}

function openSocialScheduleSettings() {
  const input = socialQuery('#socialScheduleTime');
  const modal = socialQuery('#socialScheduleSettingsModal');
  if (input) input.value = socialScheduleState.time;
  if (modal) modal.hidden = false;
}

function closeSocialScheduleSettings() {
  const modal = socialQuery('#socialScheduleSettingsModal');
  if (modal) modal.hidden = true;
}

async function saveSocialScheduleSettings() {
  const input = socialQuery('#socialScheduleTime');
  const time = input?.value || '';
  if (!/^\d{2}:\d{2}$/.test(time)) return showToast('Choose a valid daily publish time', 'error');
  const response = await fetch('/settings/social-schedule', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ time }) });
  const result = await response.json();
  if (!response.ok || result.success === false) return showToast(result.error || 'Unable to save schedule time', 'error');
  socialScheduleState.time = result.time || time;
  closeSocialScheduleSettings();
  renderSocialScheduleCalendar();
  showToast('Social Post schedule time saved', 'ok');
}

async function openSocialAddSchedule() {
  const modal = socialQuery('#socialAddScheduleModal');
  const select = socialQuery('#socialScheduleDraftSelect');
  if (!modal || !select) return;
  const date = socialScheduleAddDate();
  socialScheduleState.addDate = date;
  modal.hidden = false;
  const hint = socialQuery('#socialAddScheduleHint');
  if (hint) hint.textContent = `Select the content to publish on ${date.toLocaleDateString()} at ${socialScheduleState.time}.`;
  select.innerHTML = socialDrafts.length ? `<option value="">Select content…</option>${socialDrafts.map(draft => `<option value="${socialEscape(draft.id)}">${socialEscape(draft.name || `Draft ${draft.id}`)} · ${socialEscape(socialDraftMedia(draft).length + ' media item(s)')}</option>`).join('')}` : '<option value="">Loading social Drafts…</option>';
  renderSocialAddSchedulePreview();
  resizeSocialScheduleMessage();
  if (!socialDrafts.length) {
    await loadSocialDrafts().catch(() => {});
    select.innerHTML = socialDrafts.length ? `<option value="">Select content…</option>${socialDrafts.map(draft => `<option value="${socialEscape(draft.id)}">${socialEscape(draft.name || `Draft ${draft.id}`)} · ${socialEscape(socialDraftMedia(draft).length + ' media item(s)')}</option>`).join('')}` : '<option value="">No social Draft is available.</option>';
    renderSocialAddSchedulePreview();
  }
}

function socialScheduleAddDate() {
  const selected = new Date(socialScheduleState.selectedDay.getFullYear(), socialScheduleState.selectedDay.getMonth(), socialScheduleState.selectedDay.getDate());
  const [hours, minutes] = socialScheduleState.time.split(':').map(Number);
  const selectedRunAt = new Date(selected.getFullYear(), selected.getMonth(), selected.getDate(), hours, minutes, 0, 0).getTime();
  if (socialDateKey(selected) === socialDateKey(new Date()) && selectedRunAt <= Date.now()) selected.setDate(selected.getDate() + 1);
  return selected;
}

function closeSocialAddSchedule() {
  const modal = socialQuery('#socialAddScheduleModal');
  if (modal) modal.hidden = true;
}

function resizeSocialScheduleMessage() {
  const message = socialQuery('#socialAddScheduleMessage');
  if (!message) return;
  message.style.height = 'auto';
  message.style.height = `${message.scrollHeight}px`;
}

function renderSocialAddSchedulePreview() {
  const select = socialQuery('#socialScheduleDraftSelect');
  const selected = select ? socialDrafts.find(draft => String(draft.id) === String(select.value)) : null;
  const media = socialDraftMedia(selected);
  const mediaTarget = socialQuery('#socialAddScheduleMedia');
  if (mediaTarget) {
    mediaTarget.className = `social-detail-modal__media-list${media.length <= 1 ? ' is-single' : ''}`;
    mediaTarget.innerHTML = selected ? socialDraftPreviewHtml(selected) : '<div class="social-day-empty">Select content to preview.</div>';
  }
  const mediaTitle = socialQuery('#socialAddScheduleMediaTitle');
  if (mediaTitle) mediaTitle.textContent = selected ? `CONTENT PREVIEW · ${selected.name || `Draft ${selected.id}`}` : 'CONTENT PREVIEW';
  const selectedLabel = socialQuery('#socialAddScheduleSelection');
  if (selectedLabel) selectedLabel.textContent = selected ? `Selected: ${selected.name || `Draft ${selected.id}`}` : 'No content selected';
  const message = socialQuery('#socialAddScheduleMessage');
  if (message) {
    message.value = selected?.message || '';
    resizeSocialScheduleMessage();
  }
  const schedule = socialQuery('#socialAddScheduleSchedule');
  const date = socialScheduleState.addDate || socialScheduleState.selectedDay;
  if (schedule) schedule.textContent = `${date.toLocaleDateString()} ${socialScheduleState.time} · fixed daily publish time`;
}

async function createSocialSchedules() {
  const selectedId = Number(socialQuery('#socialScheduleDraftSelect')?.value);
  const ids = Number.isSafeInteger(selectedId) ? [selectedId] : [];
  if (!ids.length) return showToast('Select one Social Draft', 'error');
  const date = socialScheduleState.addDate || socialScheduleAddDate();
  const [hours, minutes] = socialScheduleState.time.split(':').map(Number);
  const runAt = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hours, minutes, 0, 0).getTime();
  if (!Number.isFinite(runAt) || runAt <= Date.now()) return showToast('Choose a future date or update the fixed publish time', 'error');
  const button = socialQuery('#socialAddScheduleModal .social-button.primary');
  if (button) button.disabled = true;
  let created = 0;
  try {
    const message = socialQuery('#socialAddScheduleMessage');
    for (const draftId of ids) {
      const response = await fetch('/schedules', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ draftId, message: message?.value ?? '', runAt, waitSec: 180 }) });
      const result = await response.json();
      if (!response.ok || result.success === false) throw new Error(result.error || 'Schedule creation failed');
      created += 1;
    }
    closeSocialAddSchedule();
    socialScheduleState.selectedDay = date;
    socialScheduleState.month = new Date(date.getFullYear(), date.getMonth(), 1);
    socialScheduleState.addDate = null;
    await loadSocialSchedules();
    await loadSocialActivity().catch(() => {});
    if (typeof loadSchedules === 'function') await loadSchedules();
    showToast(`${created} Social Post schedule${created === 1 ? '' : 's'} added`, 'ok');
  } catch (error) {
    showToast(created ? `${created} schedule${created === 1 ? '' : 's'} added; ${error.message}` : (error.message || 'Schedule creation failed'), 'error');
    await loadSocialSchedules().catch(() => {});
  } finally {
    if (button) button.disabled = false;
  }
}

function socialMediaDrafts(rows) {
  return (Array.isArray(rows) ? rows : []).filter(row => String(row.mode || '').toLowerCase() === 'social' || (Array.isArray(row.images) && row.images.some(file => socialVideoExtension.test(String(file || '')))));
}

async function loadSocialDrafts() {
  const select = socialQuery('#socialDraft');
  const response = await fetch('/drafts');
  const rows = await response.json();
  socialDrafts = socialMediaDrafts(rows);
  if (!select) return;
  select.innerHTML = socialDrafts.length
    ? '<option value="">Select a social draft…</option>' + socialDrafts.map(row => `<option value="${socialEscape(row.id)}">${socialEscape(row.name || `Draft ${row.id}`)}</option>`).join('')
    : '<option value="">No social draft found</option>';
  select.addEventListener('change', () => { const selected = socialDrafts.find(row => String(row.id) === String(select.value)); if (selected) socialQuery('#socialCaption').value = selected.message || ''; });
}

async function loadSocialWindows() {
  const target = socialQuery('#socialWindows');
  if (!target) return;
  const response = await fetch('/social-windows');
  const result = await response.json();
  target.innerHTML = (result.windows || []).filter(item => String(item.key) === 'tiktok-chrome').map(item => `<div class="social-window"><div><strong>TikTok · Chrome</strong><small>${socialEscape(item.key)} · ${item.enabled ? 'enabled' : 'disabled'}</small></div><button type="button" class="social-button secondary" data-open-social-window="${socialEscape(item.key)}">Open Window</button></div>`).join('');
  target.querySelectorAll('[data-open-social-window]').forEach(button => button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      const response = await fetch('/social-windows/open', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: button.dataset.openSocialWindow }) });
      const result = await response.json();
      if (!response.ok || result.success === false) throw new Error(result.error || 'Unable to open Profile Window');
      showToast('Profile Window opened. Log in manually if needed.', 'ok');
    } catch (error) { showToast(error.message || 'Unable to open Profile Window', 'error'); }
    button.disabled = false;
  }));
}

async function submitTikTokPost(event) {
  event.preventDefault();
  const selected = socialDrafts.find(row => String(row.id) === String(socialQuery('#socialDraft').value));
  const runAt = Date.now();
  if (!selected) return showToast('Select a social draft first', 'error');
  const media = Array.isArray(selected.images) ? selected.images.filter(file => socialVideoExtension.test(String(file || '')) || socialImageExtension.test(String(file || ''))) : [];
  const response = await fetch('/schedules', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ runAt, startImmediately: true, waitSec: 180, snapshot: { mode: 'social', name: selected.name || `Social post ${selected.id}`, message: socialQuery('#socialCaption').value.trim() || selected.message || '', images: media, platforms: ['tiktok'], accountBindings: { tiktok: 'tiktok-chrome' }, extra: { platforms: ['tiktok'], accountBindings: { tiktok: 'tiktok-chrome' }, aiGenerated: selected.extra?.aiGenerated === true } } }) });
  const result = await response.json();
  if (!response.ok || result.success === false) return showToast(result.error || 'Schedule creation failed', 'error');
  socialQuery('#socialPostForm').reset();
  showToast('TikTok Post task started; check Activity for the result', 'ok');
}

function mountSocialPublisher() {
  if (!socialQuery('#socialPostForm') || socialQuery('#socialPostForm').dataset.mounted === 'true') return;
  socialQuery('#socialPostForm').dataset.mounted = 'true';
  startSocialScheduleCountdowns();
  socialQuery('#pageTitle').innerHTML = (window.icon ? icon('globe', 18) : '') + ' Social Post';
  socialQuery('#socialPostForm').addEventListener('submit', submitTikTokPost);
  loadSocialDrafts().catch(error => showToast(error.message || 'Unable to load video drafts', 'error'));
  loadSocialWindows().catch(error => showToast(error.message || 'Unable to load Profile Windows', 'error'));
  loadSocialScheduleTime().catch(error => showToast(error.message || 'Unable to load Social Post schedule time', 'error'));
  loadSocialSchedules().catch(error => showToast(error.message || 'Unable to load Social Post schedules', 'error'));
  loadSocialActivity().catch(error => {
    const message = error.message || 'Unable to load TikTok activity';
    document.querySelector('#socialActivityLogs')?.replaceChildren(Object.assign(document.createElement('div'), { className: 'social-activity-empty', textContent: message }));
    document.querySelector('#socialActivityHistory')?.replaceChildren(Object.assign(document.createElement('div'), { className: 'social-activity-empty', textContent: message }));
  });
  if (typeof subscribeAppState === 'function') subscribeAppState(event => {
    if (!event || ['schedules', 'history', 'timeline'].includes(event.type)) {
      loadSocialActivity().catch(() => {});
      if (!event || event.type === 'schedules') loadSocialSchedules().catch(() => {});
    }
  });
}

window.mountSocialPublisher = mountSocialPublisher;
if (document.body.dataset.page === 'social-publisher') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountSocialPublisher, { once: true });
  else mountSocialPublisher();
}
