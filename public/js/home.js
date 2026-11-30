// === Home publishing overview ===
const pt = document.getElementById('pageTitle');
if (pt) pt.innerHTML = icon('home', 18) + ' Overview';
const nh = document.getElementById('navHomeBtn');
if (nh) nh.classList.add('active');

const HOME_DAY_COUNT = 7;
let homeActivities = [];
let homeOperationalData = null;
let homeActivityDataReady = false;

function homeEscape(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function homeOperationalDate(value) {
  const date = new Date(Number(value) || value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function homeIsToday(value) {
  const date = homeOperationalDate(value);
  return !!date && homeDateKey(date) === homeDateKey(new Date());
}

function homeTaskNeedsAttention(task) {
  const status = String(task?.status || '').toLowerCase();
  return ['failed', 'cancelled', 'paused'].includes(status) || !!String(task?.error || '').trim();
}

function renderHomeOperationalSummary() {
  const data = homeOperationalData;
  const schedules = data?.schedules;
  const tasks = data?.tasks;
  const windows = data?.windows;
  const today = document.getElementById('homeTodaySchedules');
  const running = document.getElementById('homeRunningTasks');
  const failed = document.getElementById('homeFailedTasks');
  const health = document.getElementById('homeWindowHealth');
  const healthHint = document.getElementById('homeWindowHealthHint');
  if (today) today.textContent = Array.isArray(schedules) ? schedules.filter(item => homeIsToday(item.runAt)).length.toLocaleString() : '—';
  if (running) running.textContent = Array.isArray(tasks) ? tasks.filter(item => ['queued', 'running'].includes(String(item.status || '').toLowerCase()) || String(item.executionState || '').toLowerCase() === 'waiting').length.toLocaleString() : '—';
  if (failed) failed.textContent = homeActivityDataReady
    ? homeActivities.filter(item => item.status === 'failed' || item.status === 'checkpoint' || String(item.error || '').trim()).length.toLocaleString()
    : '—';
  if (health) {
    if (!Array.isArray(windows)) health.textContent = '—';
    else {
      const configured = windows.filter(item => item.enabled !== false && item.profileConfigured).length;
      health.textContent = configured + '/' + windows.length;
      if (healthHint) healthHint.textContent = windows.length ? 'Configured and identity-ready windows' : 'No Account Windows configured';
    }
  }

  const attention = [];
  if (![schedules, tasks, windows].every(Array.isArray)) attention.push({ label: 'Status', text: 'Some operational data could not be loaded.', action: 'Refresh Overview' });
  if (Array.isArray(windows)) windows.filter(item => item.enabled !== false && !item.profileConfigured).forEach(item => attention.push({ label: 'Account Window', text: (item.name || item.accountId || 'Saved account') + ': ' + (item.profileError || 'Configuration is not valid'), action: 'Configure' }));
  if (Array.isArray(schedules)) schedules.filter(item => ['waiting', 'paused', 'failed', 'stopped'].includes(String(item.status || '').toLowerCase()) || String(item.recoveryState || '').trim()).slice(0, 8).forEach(item => attention.push({ label: 'Schedule', text: 'Schedule #' + item.id + ' is ' + (item.recoveryState || item.status), action: 'Review Queue' }));
  if (Array.isArray(tasks)) tasks.filter(homeTaskNeedsAttention).slice(0, 8).forEach(item => attention.push({ label: 'Task', text: (item.type || 'Task') + ' is ' + (item.status || 'unknown') + (item.error ? ': ' + item.error : ''), action: 'Review task' }));
  const attentionEl = document.getElementById('homeNeedsAttention');
  if (attentionEl) attentionEl.innerHTML = attention.length
    ? attention.slice(0, 5).map(item => '<div class="home-attention-item"><span class="home-attention-dot"></span><div><strong>' + homeEscape(item.label) + '</strong><span>' + homeEscape(item.text) + '</span><small>' + homeEscape(item.action) + '</small></div></div>').join('')
    : '<div class="home-empty-state">No current items require attention.</div>';
  const recentEl = document.getElementById('homeRecentTasks');
  if (recentEl) {
    if (!Array.isArray(tasks)) recentEl.innerHTML = '<div class="home-empty-state">Task status is unavailable.</div>';
    else if (!tasks.length) recentEl.innerHTML = '<div class="home-empty-state">No worker tasks in the current session.</div>';
    else recentEl.innerHTML = tasks.slice(0, 6).map(item => '<div class="home-recent-item"><strong>' + homeEscape(item.type || 'Task') + '</strong><span>' + homeEscape(item.status || 'unknown') + '</span><small>' + homeEscape(item.message || item.error || 'No status message') + '</small></div>').join('');
  }
}

async function loadHomeOperationalSummary() {
  const attention = document.getElementById('homeNeedsAttention');
  if (attention) attention.textContent = 'Loading operational status…';
  const requests = await Promise.allSettled(['/schedules', '/tasks', '/account-windows'].map(url => fetch(url, { cache: 'no-store' })));
  const values = await Promise.all(requests.map(async result => {
    if (result.status !== 'fulfilled' || !result.value.ok) return null;
    try { return await result.value.json(); } catch (_) { return null; }
  }));
  homeOperationalData = {
    schedules: Array.isArray(values[0]) ? values[0] : null,
    tasks: Array.isArray(values[1]) ? values[1] : null,
    windows: Array.isArray(values[2]?.windows) ? values[2].windows : null
  };
  renderHomeOperationalSummary();
}

function homeDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return year + '-' + month + '-' + day;
}

function homeDate(item) {
  const raw = item && item.at;
  const value = typeof raw === 'number' || /^\d{10,}$/.test(String(raw || ''))
    ? Number(raw)
    : raw;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function homeStartOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function isHomeTestRecord(item) {
  return item && (item.status === 'test-filled' || Number(item.dryRun) === 1);
}

function isHomeLiveRecord(item) {
  return item && item.status === 'posted' && !isHomeTestRecord(item);
}

function isHomeActivityRecord(item) {
  return !!homeDate(item);
}

function homeActivityType(item) {
  if (isHomeTestRecord(item)) return 'test';
  if (isHomeLiveRecord(item)) return 'live';
  return 'other';
}

function homeNamesMatch(historyItem, timelineItem) {
  const historyName = String(historyItem.name || '').trim();
  const timelineName = String(timelineItem.name || '').trim();
  return historyName === timelineName ||
    historyName.startsWith(timelineName + ' →') ||
    timelineName.startsWith(historyName + ' →');
}

function isLegacyTimelineRecord(timelineItem, historyItems) {
  const timelineDate = homeDate(timelineItem);
  if (!timelineDate) return false;
  return !historyItems.some(historyItem => {
    const historyDate = homeDate(historyItem);
    if (!historyDate) return false;
    if (String(historyItem.mode || '') !== String(timelineItem.mode || '')) return false;
    if (String(historyItem.status || '') !== String(timelineItem.status || '')) return false;
    if (Math.abs(historyDate.getTime() - timelineDate.getTime()) > 5 * 60 * 1000) return false;
    return homeNamesMatch(historyItem, timelineItem);
  });
}

function buildHomeActivities(historyItems, timelineItems) {
  const history = historyItems.map(item => ({ ...item, __source: 'history' }));
  const legacyTimeline = timelineItems
    .filter(item => isLegacyTimelineRecord(item, historyItems))
    .map(item => ({ ...item, __source: 'timeline', dryRun: isHomeTestRecord(item) ? 1 : 0 }));
  return history.concat(legacyTimeline).filter(isHomeActivityRecord);
}

function homeDays() {
  const today = homeStartOfDay(new Date());
  return Array.from({ length: HOME_DAY_COUNT }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (HOME_DAY_COUNT - 1 - index));
    return date;
  });
}

function homeFormatDay(date) {
  return date.toLocaleDateString([], { weekday: 'short' });
}

function renderHomeStats() {
  const days = homeDays();
  const counts = days.map(day => {
    const key = homeDateKey(day);
    return homeActivities.reduce((result, item) => {
      const date = homeDate(item);
      if (!date || homeDateKey(date) !== key) return result;
      result[homeActivityType(item)] += 1;
      result.total += 1;
      return result;
    }, { live: 0, test: 0, other: 0, total: 0 });
  });
  const total = homeActivities.length;
  const weekTotal = counts.reduce((sum, count) => sum + count.total, 0);
  const liveTotal = homeActivities.filter(isHomeLiveRecord).length;

  document.getElementById('homeTotalPosts').textContent = total.toLocaleString();
  document.getElementById('homeWeekPosts').textContent = weekTotal.toLocaleString();
  document.getElementById('homeLivePosts').textContent = liveTotal.toLocaleString();

  const state = document.getElementById('homeChartState');
  state.textContent = total
    ? 'Live, test and other publishing activity'
    : 'No publishing records yet';
  state.classList.remove('is-error');

  renderHomeChart(days, counts);
}

function renderHomeChart(days, counts) {
  const chart = document.getElementById('homePostChart');
  if (!chart) return;

  const width = 760;
  const height = 270;
  const left = 42;
  const right = 16;
  const top = 18;
  const bottom = 42;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const max = Math.max(...counts.map(count => count.total), 1);
  const slot = plotWidth / days.length;
  const barWidth = Math.min(58, slot * .56);
  const gridValues = [max, Math.ceil(max / 2), 0]
    .filter((value, index, values) => values.indexOf(value) === index);
  const grid = gridValues.map(value => {
    const y = top + plotHeight - (value / max) * plotHeight;
    return '<line class="home-chart-grid" x1="' + left + '" y1="' + y + '" x2="' + (width - right) + '" y2="' + y + '"></line>' +
      '<text class="home-chart-axis" x="' + (left - 10) + '" y="' + (y + 4) + '" text-anchor="end">' + value + '</text>';
  }).join('');
  const bars = counts.map((count, index) => {
    const x = left + slot * index + (slot - barWidth) / 2;
    const types = [
      { key: 'other', label: 'Other', className: 'home-chart-bar--other' },
      { key: 'test', label: 'Test Mode', className: 'home-chart-bar--test' },
      { key: 'live', label: 'Live', className: 'home-chart-bar--live' }
    ];
    let offset = 0;
    const segments = types.map(type => {
      const value = count[type.key] || 0;
      const segmentHeight = (value / max) * plotHeight;
      const y = top + plotHeight - offset - segmentHeight;
      offset += segmentHeight;
      return value ? '<rect class="home-chart-bar ' + type.className + '" x="' + x + '" y="' + y + '" width="' + barWidth + '" height="' + segmentHeight + '" rx="' + (offset >= (count.total / max) * plotHeight - 1 ? 8 : 0) + '"></rect>' : '';
    }).join('');
    const dateLabel = days[index].toLocaleDateString([], { month: 'short', day: 'numeric' });
    const title = dateLabel + ': ' + count.total + ' record' + (count.total === 1 ? '' : 's') +
      ' (' + count.live + ' live, ' + count.test + ' test, ' + count.other + ' other)';
    return '<g>' +
      '<title>' + title + '</title>' +
      segments +
      '<text class="home-chart-value" x="' + (x + barWidth / 2) + '" y="' + (count.total ? top + plotHeight - (count.total / max) * plotHeight - 8 : top + plotHeight - 8) + '" text-anchor="middle">' + count.total + '</text>' +
      '<text class="home-chart-label" x="' + (x + barWidth / 2) + '" y="' + (height - 15) + '" text-anchor="middle">' + homeFormatDay(days[index]) + '</text>' +
      '<text class="home-chart-label" x="' + (x + barWidth / 2) + '" y="' + (height - 2) + '" text-anchor="middle">' + dateLabel + '</text>' +
      '</g>';
  }).join('');

  chart.innerHTML = '<svg viewBox="0 0 ' + width + ' ' + height + '" aria-hidden="true">' + grid + bars + '</svg>';
}

async function loadHomeStats() {
  const state = document.getElementById('homeChartState');
  if (state) {
    state.textContent = 'Loading post activity…';
    state.classList.remove('is-error');
  }
  try {
    const responses = await Promise.all([fetch('/history'), fetch('/timeline')]);
    if (responses.some(response => !response.ok)) throw new Error('Unable to load publishing records');
    const historyItems = await responses[0].json();
    const timelineItems = await responses[1].json();
    homeActivities = buildHomeActivities(
      Array.isArray(historyItems) ? historyItems : [],
      Array.isArray(timelineItems) ? timelineItems : []
    );
    homeActivityDataReady = true;
    renderHomeStats();
    renderHomeOperationalSummary();
  } catch (error) {
    console.error('Failed to load home post activity:', error);
    if (state) {
      state.textContent = 'Unable to load post activity. Click Refresh to try again.';
      state.classList.add('is-error');
    }
    homeActivityDataReady = false;
    renderHomeOperationalSummary();
  }
}

loadHomeStats();
loadHomeOperationalSummary();
if (typeof subscribeAppState === 'function') {
  subscribeAppState(event => {
    if (!event || ['timeline', 'history', 'schedules', 'tasks', 'account-windows'].includes(event.type)) {
      loadHomeStats();
      loadHomeOperationalSummary();
    }
  });
}
