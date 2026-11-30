// === History page support: calendar, formatting, media and confirmation helpers ===
var MONTHS_EN = window.__publisherMonthsEn || ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
window.__publisherMonthsEn = MONTHS_EN;

var esc = function(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

var dmy = window.__publisherDmy || function(value) {
  var date = new Date(value);
  return date.getDate() + ' ' + MONTHS_EN[date.getMonth()] + ' ' + date.getFullYear();
};
window.__publisherDmy = dmy;

var isVideo = function(fileName) {
  return /\.(mp4|mkv|mov|webm|avi|m4v)$/i.test(String(fileName || ''));
};

var tzLabel = function() {
  var offset = -new Date().getTimezoneOffset() / 60;
  return 'GMT' + (offset >= 0 ? '+' : '') + offset;
};

var calPopId = window.__publisherCalPopId || {};
calPopId.ht = 'htCalPop';
window.__publisherCalPopId = calPopId;
var calState = window.__publisherCalState || {};
if (!calState.ht) calState.ht = { view: new Date(), pick: { a: null, b: null } };
window.__publisherCalState = calState;

function calNav(which, direction) {
  var state = calState[which];
  if (!state) return;
  state.view = new Date(state.view.getFullYear(), state.view.getMonth() + direction, 1);
  renderCal(which);
}

function calPickDay(which, year, month, day) {
  var state = calState[which];
  if (!state) return;
  var timestamp = new Date(year, month, day).getTime();
  if (!state.pick.a || (state.pick.a && state.pick.b)) {
    state.pick = { a: timestamp, b: null };
  } else {
    state.pick.b = timestamp;
  }
  renderCal(which);
  if (which === 'ht') {
    htUpdateLabel();
    renderHistory();
  }
}

function openCal(which, buttonId) {
  var pop = document.getElementById(calPopId[which]);
  var button = document.getElementById(buttonId);
  if (!pop || !button) return;
  var rect = button.getBoundingClientRect();
  pop.style.display = 'block';
  pop.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - 320)) + 'px';
  var top = rect.bottom + 8;
  if (top + pop.offsetHeight > window.innerHeight - 8) {
    top = Math.max(8, rect.top - pop.offsetHeight - 8);
  }
  pop.style.top = top + 'px';
  renderCal(which);
}

function closeCal(which) {
  var pop = document.getElementById(calPopId[which]);
  if (pop) pop.style.display = 'none';
}

function renderCal(which) {
  var wrap = document.getElementById(calPopId[which]);
  var state = calState[which];
  if (!wrap || !state) return;

  var year = state.view.getFullYear();
  var month = state.view.getMonth();
  var startDay = new Date(year, month, 1).getDay();
  var daysInMonth = new Date(year, month + 1, 0).getDate();
  var title = state.view.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  var low = state.pick.a && state.pick.b ? Math.min(state.pick.a, state.pick.b) : null;
  var high = state.pick.a && state.pick.b ? Math.max(state.pick.a, state.pick.b) : null;
  var today = new Date();
  var todayTimestamp = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  var cells = '';

  for (var blank = 0; blank < startDay; blank++) {
    cells += '<span class="calendar-day calendar-day--blank" aria-hidden="true"></span>';
  }
  for (var day = 1; day <= daysInMonth; day++) {
    var timestamp = new Date(year, month, day).getTime();
    var isEnd = timestamp === state.pick.a || timestamp === state.pick.b;
    var isBetween = low !== null && timestamp > low && timestamp < high;
    var classes = ['calendar-day'];
    if (isEnd) classes.push('is-selected');
    else if (isBetween) classes.push('is-between');
    if (timestamp === todayTimestamp) classes.push('is-today');
    cells += '<button class="' + classes.join(' ') + '" onclick="calPickDay(\'' + which + '\',' + year + ',' + month + ',' + day + ')" aria-label="' + day + ' ' + title + '">' + day + '</button>';
  }

  var label = state.pick.a
    ? dmy(state.pick.a) + (state.pick.b ? ' → ' + dmy(state.pick.b) : ' → …pick end')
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
  if (typeof renderIcons === 'function') renderIcons(wrap);
}

document.addEventListener('mousedown', function(event) {
  var pop = document.getElementById('htCalPop');
  if (!pop || pop.style.display === 'none') return;
  if (event.target.closest('#htCalPop') || event.target.closest('#htRangeBtn')) return;
  pop.style.display = 'none';
});

var historyConfirmCallback = null;
function showConfirm(options) {
  historyConfirmCallback = options.onYes;
  var iconName = options.icon || 'trash';
  var iconMap = typeof ICONS !== 'undefined' ? ICONS : null;
  document.getElementById('cfIcon').innerHTML = iconMap && iconMap[iconName]
    ? icon(iconName, 46)
    : icon('trash', 46);
  document.getElementById('cfTitle').textContent = options.title || 'Are you sure?';
  document.getElementById('cfMsg').textContent = options.msg || '';
  var yes = document.getElementById('cfYes');
  yes.innerHTML = icon('trash', 15) + ' ' + (options.yesText || 'Delete').replace(/^[^A-Za-z]+/, '');
  yes.style.background = options.yesBg || '#d9534f';
  document.getElementById('cfModal').style.display = 'flex';
}

function closeConfirm() {
  var modal = document.getElementById('cfModal');
  if (modal) modal.style.display = 'none';
  historyConfirmCallback = null;
}

function cfDoYes() {
  var callback = historyConfirmCallback;
  closeConfirm();
  if (callback) callback();
}
