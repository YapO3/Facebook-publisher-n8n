const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const projectRoot = path.join(__dirname, '..');

test('Scheduled page uses the full calendar as its day filter', () => {
  const partial = fs.readFileSync(path.join(projectRoot, 'public', 'partials', 'schedule.html'), 'utf8');
  const shell = fs.readFileSync(path.join(projectRoot, 'public', 'schedule.html'), 'utf8');
  const page = fs.readFileSync(path.join(projectRoot, 'public', 'js', 'schedule-post.js'), 'utf8');
  const socialPage = fs.readFileSync(path.join(projectRoot, 'public', 'js', 'social-publisher.js'), 'utf8');
  const css = fs.readFileSync(path.join(projectRoot, 'public', 'css', 'schedule.css'), 'utf8');
  const rules = fs.readFileSync(path.join(projectRoot, 'CODE_RULES.md'), 'utf8');

  assert.match(partial, /id="scheduleCalendarGrid"/);
  assert.match(partial, /onclick="changeScheduleCalendarMonth\(-1\)"/);
  assert.match(partial, /onclick="selectScheduleToday\(\)"/);
  assert.match(partial, /id="socialAddScheduleModal"/);
  assert.doesNotMatch(partial, /id="schedSummary"/);
  assert.doesNotMatch(partial, /scheduleCardLargeChk/);
  assert.doesNotMatch(partial, /id="schedFilterBar"/);
  assert.doesNotMatch(partial, /data-v="board"/);
  assert.match(shell, /js\/schedule-post\.js js\/social-publisher\.js/);
  assert.match(page, /function renderScheduleCalendar/);
  assert.match(page, /function selectScheduleCalendarDate/);
  assert.match(page, /function scheduleCalendarStatusBars/);
  assert.match(page, /function scheduleCalendarPlatformStatusCounts/);
  assert.match(page, /\[\['tiktok', 'TikTok'\], \['facebook', 'Facebook'\]\]/);
  assert.match(page, /function openScheduleSocialAdd/);
  assert.match(page, /schedule-pending-add-btn/);
  assert.match(page, /document\.body\.classList\.remove\('schedule-cards-large'\)/);
  assert.match(page, /schedFilter = \{ mode: 'day'/);
  assert.match(page, /renderScheduleCalendar\(\);/);
  assert.match(page, /const doneHasMore = visibleDone\.length > scheduleMinimumVisible\('done'\)/);
  assert.match(page, /scheduleToggleFoot\('done', visibleDone\.length, doneList\.length\)/);
  assert.match(socialPage, /if \(!select\) return;/);
  assert.match(socialPage, /if \(typeof loadSchedules === 'function'\) await loadSchedules\(\);/);
  assert.match(css, /schedule-calendar-bar--pending/);
  assert.match(css, /schedule-calendar-bar--finished/);
  assert.match(css, /schedule-calendar-bar--failed/);
  assert.match(css, /schedule-calendar-platform \{/);
  assert.match(css, /schedule-calendar-bars[^\n]*grid-template-columns: repeat\(2/);
  assert.match(css, /schedule-calendar-platform__label/);
  assert.match(css, /schedule-pending-add-btn/);
  assert.match(css, /social-detail-modal__box/);
  assert.match(rules, /## \[RULE: schedule\.calendar-day-filter\]/);
  assert.match(rules, /## \[RULE: schedule\.social-add-schedule\]/);
});

test('Facebook Running cards show upload, caption and Post stages', () => {
  const page = fs.readFileSync(path.join(projectRoot, 'public', 'js', 'schedule-post.js'), 'utf8');
  const server = fs.readFileSync(path.join(projectRoot, 'server.js'), 'utf8');
  const rules = fs.readFileSync(path.join(projectRoot, 'CODE_RULES.md'), 'utf8');
  const start = page.indexOf('function scheduleRunningLabel');
  const end = page.indexOf('function schedulePendingLabel', start);
  const context = {};
  vm.runInNewContext(page.slice(start, end) + '\nthis.label = scheduleRunningLabel;', context);

  assert.equal(context.label({ runtime: { message: 'In progress - upload video' } }), 'In progress - upload video');
  assert.equal(context.label({ runtime: { message: 'In progress - caption' } }), 'In progress - caption');
  assert.equal(context.label({ runtime: { message: 'In progress - post' } }), 'In progress - post');
  assert.equal(context.label({ runtime: { message: 'Running' } }), 'In progress');
  assert.match(page, /scheduleRunningLabel\(s\)/);
  assert.match(server, /message: task\.message \|\| 'Running'/);
  assert.match(server, /'upload-video': \{ progress: 30, message: 'In progress - upload video' \}/);
  assert.match(server, /caption: \{ progress: 60, message: 'In progress - caption' \}/);
  assert.match(server, /post: \{ progress: 85, message: 'In progress - post' \}/);
  assert.match(rules, /## \[RULE: schedule\.running-card-progress\]/);
});

test('calendar platform bars classify TikTok and Facebook schedule snapshots', () => {
  const page = fs.readFileSync(path.join(projectRoot, 'public', 'js', 'schedule-post.js'), 'utf8');
  const start = page.indexOf('function scheduleCalendarPlatformStatusCounts');
  const end = page.indexOf('function scheduleCalendarStatusBars', start);
  const context = { scheduleEffectiveStatus: schedule => schedule.status };
  vm.runInNewContext(page.slice(start, end) + '\nthis.counts = scheduleCalendarPlatformStatusCounts;', context);

  const counts = context.counts([
    { status: 'pending', snapshot: { mode: 'social', platforms: ['tiktok'] } },
    { status: 'done', snapshot: { mode: 'marketplace' } },
    { status: 'pending', snapshot: { mode: 'group' } },
    { status: 'failed', snapshot: { mode: 'social', platforms: ['tiktok', 'facebook'] } },
  ]);

  assert.deepEqual(JSON.parse(JSON.stringify(counts.tiktok)), { pending: 1, finished: 0, failed: 1 });
  assert.deepEqual(JSON.parse(JSON.stringify(counts.facebook)), { pending: 1, finished: 1, failed: 1 });
});

test('TikTok Post platform filters classify and hide selected schedule platforms', () => {
  const page = fs.readFileSync(path.join(projectRoot, 'public', 'js', 'schedule-post.js'), 'utf8');
  const start = page.indexOf('let tiktokPlatformFilter');
  const end = page.indexOf('function scheduleDateKey', start);
  const context = { document: { body: { dataset: { pageLabel: 'TikTok Post' } } }, renderSchedules() {} };
  vm.runInNewContext(page.slice(start, end) + '\nthis.platforms = schedulePlatforms; this.matches = schedulePassTikTokPlatformFilter; this.set = setTikTokPlatformFilter;', context);

  const tiktok = { snapshot: { mode: 'social', platforms: ['tiktok'] } };
  const facebook = { snapshot: { mode: 'group' } };
  assert.deepEqual(JSON.parse(JSON.stringify(context.platforms(tiktok))), ['tiktok']);
  assert.deepEqual(JSON.parse(JSON.stringify(context.platforms(facebook))), ['facebook']);
  assert.equal(context.matches(tiktok), true);
  assert.equal(context.matches(facebook), true);
  context.set('tiktok', false);
  assert.equal(context.matches(tiktok), false);
  assert.equal(context.matches(facebook), true);
  context.set('facebook', false);
  assert.equal(context.matches(facebook), false);
});

test('Schedule Post has a canonical route and preserves the legacy Schedule contract', () => {
  const page = fs.readFileSync(path.join(projectRoot, 'public', 'tiktok-post.html'), 'utf8');
  const canonicalPage = fs.readFileSync(path.join(projectRoot, 'public', 'schedule-post.html'), 'utf8');
  const sidebar = fs.readFileSync(path.join(projectRoot, 'public', 'partials', 'sidebar.html'), 'utf8');
  const navigation = fs.readFileSync(path.join(projectRoot, 'public', 'js', 'navigation.js'), 'utf8');
  const router = fs.readFileSync(path.join(projectRoot, 'public', 'js', 'shell-router.js'), 'utf8');
  const title = fs.readFileSync(path.join(projectRoot, 'public', 'js', 'schedule-post.js'), 'utf8');
  const theme = fs.readFileSync(path.join(projectRoot, 'public', 'js', 'theme.js'), 'utf8');
  const scheduleScript = fs.readFileSync(path.join(projectRoot, 'public', 'js', 'schedule-post.js'), 'utf8');
  const scheduleCss = fs.readFileSync(path.join(projectRoot, 'public', 'css', 'schedule.css'), 'utf8');
  const settingsPartial = fs.readFileSync(path.join(projectRoot, 'public', 'partials', 'tiktok-post.html'), 'utf8');
  const settingsScript = fs.readFileSync(path.join(projectRoot, 'public', 'js', 'tiktok-post.js'), 'utf8');
  const server = fs.readFileSync(path.join(projectRoot, 'server.js'), 'utf8');

  assert.match(page, /<title>Schedule Post · FB Publisher SnapPost Ver<\/title>/);
  assert.match(canonicalPage, /<title>Schedule Post · FB Publisher SnapPost Ver<\/title>/);
  assert.match(page, /data-page="schedule"\s+data-page-label="TikTok Post"/);
  assert.match(page, /data-cards="partials\/schedule\.html"/);
  assert.match(page, /data-modals="partials\/modals\.html partials\/tiktok-post\.html(?: partials\/social-ai-modal\.html)?"/);
  assert.match(page, /js\/theme\.js js\/tiktok-post\.js/);
  assert.match(sidebar, /data-nav-url="schedule-post\.html"/);
  assert.doesNotMatch(sidebar, /data-nav-url="tiktok-post\.html"/);
  assert.match(navigation, /'schedule-post\.html': \{ module: 'queue', tab: 'schedule-post', title: 'Schedule Post' \}/);
  assert.match(navigation, /'tiktok-post\.html': \{ module: 'queue', tab: 'schedule-post', title: 'Schedule Post' \}/);
  assert.match(router, /'schedule\.html', 'schedule-post\.html', 'tiktok-post\.html'/);
  assert.match(router, /'tiktok-post\.html': \['setSchedulePageTitle', 'mountTikTokPost', 'loadTaskControl', 'loadSchedules', 'loadTimeline'\]/);
  assert.match(title, /function setSchedulePageTitle\(\)/);
  assert.match(theme, /'Schedule Post', 'schedule-post\.html'/);
  assert.match(settingsPartial, /id="tiktokSkipContentCheckLite"[^>]*onchange="syncTikTokPostSettingsForm\(this\.checked\)"/);
  assert.match(settingsPartial, /id="tiktokContentCheckWaitSec"/);
  assert.match(settingsPartial, /id="tiktokContentCheckTimeoutHelp"/);
  assert.match(settingsScript, /function syncTikTokPostSettingsForm\(skipOverride\)/);
  assert.match(settingsScript, /typeof skipOverride === 'boolean' \? skipOverride/);
  assert.match(settingsScript, /waitField\.hidden = skipContentCheckLite/);
  assert.match(settingsScript, /actions\.replaceChildren\(\)/);
  assert.match(settingsScript, /settingsButton\.textContent = '⚙ Settings'/);
  assert.match(settingsScript, /fetch\('\/settings\/tiktok-post'/);
  assert.match(title, /loadTikTokPostSettings/);
  assert.match(scheduleScript, /dataset\.pageLabel === 'TikTok Post'/);
  assert.match(scheduleScript, /function tiktokPendingPlatformFilter\(\)/);
  assert.match(scheduleScript, /value="tiktok"/);
  assert.match(scheduleScript, /value="facebook"/);
  assert.match(scheduleScript, /schedPass\(s\) && schedulePassTikTokPlatformFilter\(s\)/);
  assert.match(scheduleScript, /if \(normalizedKey === 'pending'\) return 1/);
  assert.match(scheduleScript, /if \(normalizedKey === 'running'\) return 2;/);
  assert.match(scheduleScript, /if \(normalizedKey === 'done'\) return 4;/);
  assert.match(scheduleCss, /data-page-label="TikTok Post"/);
  assert.match(scheduleCss, /schedule-platform-filter/);
  assert.match(scheduleCss, /"pending running"/);
  assert.match(scheduleCss, /"pending done"/);
  assert.match(scheduleCss, /data-page-label="TikTok Post"\][\s\S]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(server, /app\.get\('\/settings\/tiktok-post'/);
  assert.match(server, /tiktokCheckSettings: tiktokPostSettingsSnapshot\(\)/);
  assert.match(server, /tiktokOptions: platform === 'tiktok'/);
});

test('Schedule Post places Pending beside the calendar and keeps the queue sections below', () => {
  const scheduleCss = fs.readFileSync(path.join(projectRoot, 'public', 'css', 'schedule.css'), 'utf8');
  const schedulePage = fs.readFileSync(path.join(projectRoot, 'public', 'js', 'schedule-post.js'), 'utf8');
  const partial = fs.readFileSync(path.join(projectRoot, 'public', 'partials', 'schedule.html'), 'utf8');
  assert.match(partial, /class="schedule-post-layout"[\s\S]*class="schedule-calendar-panel"[\s\S]*id="schedList"/);
  assert.match(scheduleCss, /\.schedule-post-layout\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1\.15fr\)\s+minmax\(0,\s*1\.15fr\)\s+minmax\(280px,\s*0\.5fr\)/s);
  assert.match(scheduleCss, /\.schedule-calendar-panel\s*\{[^}]*grid-column:\s*1\s*\/\s*span\s*2/);
  assert.match(scheduleCss, /\.schedule-column--pending\s*\{[^}]*grid-column:\s*3/);
  assert.match(
    scheduleCss,
    /\.schedule-column--pending \.schedule-column__title\s*\{[^}]*flex:\s*0 0 auto;[^}]*flex-wrap:\s*wrap[^}]*align-content:\s*flex-start;[^}]*column-gap:\s*2px[^}]*row-gap:\s*6px[^}]*min-height:\s*60px[^}]*box-sizing:\s*border-box;/s,
  );
  assert.match(scheduleCss, /\.schedule-column--pending \.schedule-pending-add-actions\s*\{[^}]*flex:\s*0 0 100%[^}]*margin-left:\s*0/s);
  assert.match(scheduleCss, /\.schedule-platform-filter\s*\{[^}]*gap:\s*4px[^}]*margin-left:\s*2px[^}]*font-size:\s*9px/s);
  assert.match(scheduleCss, /\.schedule-platform-filter label\s*\{[^}]*gap:\s*2px/s);
  assert.match(scheduleCss, /\.schedule-column--running\s*\{[^}]*grid-column:\s*1/);
  assert.match(scheduleCss, /\.schedule-column--done\s*\{[^}]*grid-column:\s*2\s*\/\s*span\s*2/);
  assert.match(
    scheduleCss,
    /\.schedule-column--pending \.schedule-column__body\s*\{[^}]*overflow-y:\s*auto\s*;/s,
  );
  assert.match(
    scheduleCss,
    /\.schedule-column--running \.schedule-column__body,[\s\S]*\.schedule-column--done \.schedule-column__body\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/s,
  );
  assert.match(scheduleCss, /\.schedule-column--running \.schedule-post-card,[\s\S]*\.schedule-column--done \.schedule-post-card\s*\{[^}]*width:\s*100%/s);
  assert.match(scheduleCss, /\.schedule-column--done \.schedule-column__body\s*\{[^}]*grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/s);
  assert.match(schedulePage, /if \(document\.body\?\.dataset\.pageLabel === 'TikTok Post' && normalizedKey === 'pending'\) return items;/);
  assert.doesNotMatch(schedulePage, /if \(document\.body\?\.dataset\.pageLabel === 'TikTok Post' && normalizedKey === 'pending'\) return '';/);
  assert.match(schedulePage, /function schedulePendingLayoutRects\(\)/);
  assert.match(schedulePage, /function animateSchedulePendingLayout\(beforeRects\)/);
  assert.match(schedulePage, /prefers-reduced-motion/);
  assert.match(schedulePage, /element\.style\.transition = 'transform 360ms/);
  assert.match(schedulePage, /layout\.classList\.toggle\('is-pending-expanded'/);
  assert.match(schedulePage, /function syncTikTokPendingHeight\(\)/);
  assert.match(schedulePage, /pending\.style\.height = '0px'/);
  assert.match(schedulePage, /layout\.style\.setProperty\('--tiktok-calendar-row-height', calendarHeight \+ 'px'\)/);
  assert.match(scheduleCss, /grid-template-rows:\s*var\(--tiktok-calendar-row-height, auto\) auto/);
  assert.match(scheduleCss, /\.schedule-column--pending\s*\{[^}]*height:\s*100%;[^}]*max-height:\s*100%;[^}]*overflow:\s*hidden;/s);
  assert.match(scheduleCss, /\.schedule-column--pending \.schedule-column__body\s*\{[^}]*max-height:\s*100%;[^}]*overflow-y:\s*auto/s);
  assert.match(scheduleCss, /\.schedule-post-layout\.is-pending-expanded\s*\{[^}]*grid-template-rows:\s*auto auto auto/s);
  assert.match(scheduleCss, /\.is-pending-expanded \.schedule-column--pending\s*\{[^}]*grid-column:\s*1 \/ -1[^}]*grid-row:\s*2/s);
  assert.match(scheduleCss, /\.is-pending-expanded \.schedule-column--pending \.schedule-column__body\s*\{[^}]*grid-template-columns:\s*repeat\(6,\s*minmax\(0,\s*1fr\)\)/s);
  assert.match(scheduleCss, /\.is-pending-expanded \.schedule-column--pending \.schedule-column__body\s*\{[^}]*box-sizing:\s*border-box;[^}]*width:\s*100%;[^}]*min-width:\s*0;/s);
  assert.match(scheduleCss, /\.is-pending-expanded \.schedule-column--pending \.tiktok-pending-dropzone-area\s*\{[^}]*width:\s*100%;[^}]*min-width:\s*0;[^}]*overflow:\s*visible;/s);
  assert.match(scheduleCss, /\.is-pending-expanded \.schedule-column--pending \.schedule-post-card\s*\{[^}]*width:\s*100%;[^}]*max-width:\s*none;/s);
  assert.match(scheduleCss, /\.is-pending-expanded \.schedule-column--pending \.schedule-column__body\s*\{[^}]*align-self:\s*start;[^}]*height:\s*max-content;[^}]*grid-auto-rows:\s*max-content;/s);
  assert.match(scheduleCss, /\.is-pending-expanded \.schedule-column--pending \.schedule-section-toggle\s*\{[^}]*align-self:\s*start;[^}]*margin-top:\s*0/s);
  assert.match(schedulePage, /const pendingFooter = isTikTokPending && foot\s*\?/);
  assert.match(schedulePage, /const pendingDropzoneArea = isTikTokPending/);
  assert.match(schedulePage, /<div class="schedule-column__footer">/);
  assert.match(scheduleCss, /\.schedule-column--pending \.schedule-column__footer\s*\{[^}]*flex:\s*0 0 auto;[^}]*display:\s*flex/s);
  assert.match(scheduleCss, /\.schedule-column--pending \.schedule-column__footer \.schedule-section-toggle\s*\{[^}]*width:\s*100%;[^}]*margin-top:\s*0/s);
  assert.match(scheduleCss, /\.is-pending-expanded \.schedule-column--running\s*\{[^}]*grid-column:\s*1[^}]*grid-row:\s*3/s);
  assert.match(scheduleCss, /\.is-pending-expanded \.schedule-column--done\s*\{[^}]*grid-column:\s*2 \/ span 2[^}]*grid-row:\s*3/s);
  assert.match(scheduleCss, /@media \(max-width: 960px\)[\s\S]*\.is-pending-expanded \.schedule-column--pending \.schedule-column__body\s*\{[^}]*grid-template-columns:\s*repeat\(2/s);
  assert.match(scheduleCss, /@media \(max-width: 560px\)[\s\S]*\.is-pending-expanded \.schedule-column--pending \.schedule-column__body\s*\{[^}]*grid-template-columns:\s*1fr/s);
  assert.match(scheduleCss, /@media \(max-width: 960px\)[\s\S]*\.schedule-post-layout\s*\{\s*display:\s*block/);
  assert.match(schedulePage, /if \(normalizedKey === 'pending'\) return 1/);
  assert.match(schedulePage, /if \(normalizedKey === 'running'\) return 2;/);
  assert.match(schedulePage, /if \(normalizedKey === 'done'\) return 4;/);
});

test('TikTok Pending restores the shared Expand/Collapse control', () => {
  const page = fs.readFileSync(path.join(projectRoot, 'public', 'js', 'schedule-post.js'), 'utf8');
  const start = page.indexOf('function scheduleToggleFoot');
  const end = page.indexOf('// [RULE: schedule.social-add-schedule]', start);
  const context = {
    document: { body: { dataset: { pageLabel: 'TikTok Post' } } },
    scheduleSectionExpanded: { pending: false },
    icon: () => '',
  };
  vm.runInNewContext(page.slice(start, end) + '\nthis.toggle = scheduleToggleFoot;', context);

  const collapsed = context.toggle('pending', 4, 4);
  assert.match(collapsed, /Expand/);
  assert.match(collapsed, /aria-expanded="false"/);

  context.scheduleSectionExpanded.pending = true;
  const expanded = context.toggle('pending', 4, 4);
  assert.match(expanded, /Collapse/);
  assert.match(expanded, /aria-expanded="true"/);

  const emptyExpanded = context.toggle('pending', 0, 0);
  assert.match(emptyExpanded, /Collapse/);
  assert.match(emptyExpanded, /aria-expanded="true"/);
});

test('TikTok Pending keeps the quick dropzone outside the scrolling card body', () => {
  const page = fs.readFileSync(path.join(projectRoot, 'public', 'js', 'schedule-post.js'), 'utf8');
  const css = fs.readFileSync(path.join(projectRoot, 'public', 'css', 'schedule.css'), 'utf8');
  const rules = fs.readFileSync(path.join(projectRoot, 'CODE_RULES.md'), 'utf8');

  assert.match(
    page,
    /const pendingDropzoneArea = isTikTokPending[\s\S]*quickDropzone[\s\S]*schedule-column__body/,
  );
  assert.doesNotMatch(
    page,
    /'<div class="schedule-column__body' \+ \(isTikTokPending \? ' tiktok-pending-dropzone-area' : ''\)/,
  );
  assert.match(
    css,
    /\.tiktok-pending-dropzone-area\s*\{[^}]*position:\s*relative;[^}]*display:\s*flex;[^}]*flex:\s*1 1 auto;[^}]*min-height:\s*0;/s,
  );
  assert.ok(css.includes('.tiktok-pending-dropzone-area > .schedule-column__body{flex:1 1 auto;min-height:0}'));
  assert.match(css, /\.schedule-column--pending \.schedule-column__body\s*\{[^}]*overflow-y:\s*auto;/s);
  assert.match(rules, /Dropzone must be rendered in a non-scrolling wrapper around the TikTok Pending body/);
});

test('terminal Schedule Post cards keep history and expose a read-only failed log', () => {
  const scheduleScript = fs.readFileSync(path.join(projectRoot, 'public', 'js', 'schedule-post.js'), 'utf8');
  const draftsScript = fs.readFileSync(path.join(projectRoot, 'public', 'js', 'drafts-page.js'), 'utf8');
  const tiktokScript = fs.readFileSync(path.join(projectRoot, 'public', 'js', 'tiktok-post.js'), 'utf8');
  const socialScript = fs.readFileSync(path.join(projectRoot, 'public', 'js', 'social-publisher.js'), 'utf8');
  const server = fs.readFileSync(path.join(projectRoot, 'server.js'), 'utf8');
  const modal = fs.readFileSync(path.join(projectRoot, 'public', 'partials', 'modals.html'), 'utf8');
  const tiktokPartial = fs.readFileSync(path.join(projectRoot, 'public', 'partials', 'tiktok-post.html'), 'utf8');
  const socialPartial = fs.readFileSync(path.join(projectRoot, 'public', 'partials', 'social-publisher.html'), 'utf8');
  const shellCss = fs.readFileSync(path.join(projectRoot, 'public', 'css', 'design-v2-shell.css'), 'utf8');
  const scheduleCss = fs.readFileSync(path.join(projectRoot, 'public', 'css', 'schedule.css'), 'utf8');

  assert.match(scheduleScript, /function scheduleFailureLogEntries\(schedule, historyRows = \[\]\)/);
  assert.match(scheduleScript, /function loadScheduleFailureLog\(target, schedule\)/);
  assert.match(scheduleScript, /const terminal = \['failed', 'stopped'\]\.includes\(status\)/);
  assert.match(scheduleScript, /if \(!\['failed', 'stopped'\]\.includes\(scheduleEffectiveStatus\(schedule\)\)\)/);
  assert.match(scheduleScript, /failed:\s+'<button[^\n]*Retry schedule/);
  assert.match(scheduleScript, /stopped:\s+'<button[^\n]*Retry schedule/);
  const terminalActions = scheduleScript.slice(scheduleScript.indexOf('failed:'), scheduleScript.indexOf('done:', scheduleScript.indexOf('failed:')));
  assert.doesNotMatch(terminalActions, /delSchedule|schedule-clear-btn/);
  assert.match(server, /extra\.scheduleId = schedule\.id/);
  assert.match(draftsScript, /loadScheduleFailureLog\(scheduleLog, scheduleContext\)/);
  assert.match(tiktokScript, /loadScheduleFailureLog\(failureLog, schedule\)/);
  assert.match(socialScript, /loadScheduleFailureLog\(failureLog, schedule\)/);
  assert.match(modal, /id="dmScheduleFailureLog" class="schedule-failure-log"/);
  assert.match(tiktokPartial, /id="tiktokScheduleFailureLog" class="schedule-failure-log"/);
  assert.match(socialPartial, /id="socialScheduleFailureLog" class="schedule-failure-log"/);
  assert.match(shellCss, /\.design-v2-topbar[\s\S]*background:\s*var\(--shell-surface\)/);
  assert.match(tiktokPartial, /\.tiktok-settings-page-back button[\s\S]*border:1px solid #cbd5e1/);
  assert.match(scheduleCss, /\.schedule-failure-log\s*\{/);
});
