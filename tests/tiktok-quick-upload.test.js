const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('TikTok Pending quick upload stays on the direct Schedule path', () => {
  const schedulePage = read('public/js/schedule-post.js');
  const tiktokPage = read('public/js/tiktok-post.js');
  const scheduleCss = read('public/css/schedule.css');
  const tiktokPartial = read('public/partials/tiktok-post.html');
  const server = read('server.js');
  assert.match(schedulePage, /id="tiktokQuickDropzone"/);
  assert.match(schedulePage, /id="tiktokQuickDropzone"[^>]*hidden/);
  assert.match(schedulePage, /id="tiktokQuickDropzoneArea"/);
  assert.match(schedulePage, /id="tiktokQuickNormalContent"/);
  assert.match(schedulePage, /mountTikTokQuickDropzone/);
  assert.match(tiktokPage, /tiktokQuickIsFileDrag/);
  assert.match(tiktokPage, /tiktokQuickToggleDropzone/);
  assert.match(tiktokPage, /function tiktokQuickSyncDropzoneViewport\(\)/);
  assert.match(tiktokPage, /window\.innerHeight - Math\.max\(areaRect\.top, 0\) - 12/);
  assert.match(tiktokPage, /zone\.style\.bottom = 'auto'/);
  assert.match(scheduleCss, /tiktok-quick-dropzone\{position:absolute;inset:0 auto auto 0/);
  assert.match(tiktokPage, /fetch\('\/upload'/);
  assert.match(tiktokPage, /folder: 'video'/);
  assert.match(tiktokPage, /fetch\('\/api\/ai-caption\/jobs'/);
  assert.match(tiktokPage, /tiktokQuickCaptionJob/);
  assert.match(tiktokPage, /quickUpload: true/);
  assert.match(tiktokPage, /accountBindings: \{ tiktok: 'tiktok-chrome' \}/);
  assert.match(tiktokPage, /fetch\('\/schedules'/);
  assert.match(tiktokPage, /tiktokQuickScheduleTargetDate/);
  assert.match(tiktokPage, /tiktokQuickSchedulePlan\(facebook \? settings\.facebookScheduleTime : settings\.time, placeholder\.targetDate\)/);
  assert.match(tiktokPage, /quickUploadNeedsManualTimeChange/);
  assert.doesNotMatch(tiktokPage, /quickUploadRolledToTomorrow|showTikTokQuickRolloverNotice/);
  assert.doesNotMatch(schedulePage, /tiktokQuickRolloverNotice|Upload is disabled for this day/);
  assert.match(tiktokPage, /tiktokQuickUploadIsBlocked/);
  assert.doesNotMatch(tiktokPage, /fetch\('\/drafts/);
  assert.doesNotMatch(tiktokPage, /AiSocialContent/);
  assert.match(tiktokPage, /tiktokQuickCreatePlaceholder/);
  assert.match(tiktokPage, /videos\.forEach/);
  assert.match(tiktokPage, /tiktokQuickUploadState\.jobs/);
  assert.doesNotMatch(tiktokPage, /tiktokQuickUploadState\.busy/);
  assert.match(schedulePage, /scheduleOptimisticItems/);
  assert.match(schedulePage, /addTikTokQuickPlaceholder/);
  assert.doesNotMatch(schedulePage, /title="Upload a TikTok video"[^>]*[^\n]*openTikTokQuickFilePicker\(\)/);
  assert.match(schedulePage, /title="Create a Facebook post manually"[^>]*aria-label="Add post"[^>]*[^\n]*openFacebookManualPostModal\(\)/);
  assert.match(tiktokPage, /platforms: \[platform\]/);
  assert.match(tiktokPage, /quickUploadPlatform: platform/);
  assert.match(tiktokPage, /mode: facebook \? 'group' : 'social'/);
  assert.match(tiktokPage, /createFacebookQuickSchedule/);
  assert.match(tiktokPage, /quickUploadPending: true/);
  assert.match(tiktokPage, /scheduleId, quickUploadToken/);
  assert.match(server, /function reconcileQuickUploadSchedule/);
  assert.match(server, /quickUploadPending: false/);
  assert.doesNotMatch(schedulePage, /title="Upload a TikTok video"[^\n]*openTikTokAiPostModal\(\)/);
  assert.match(tiktokPartial, /id="tiktokScheduleEditModal"/);
  assert.match(server, /app\.post\('\/schedules\/update-content'/);
  assert.match(server, /Only TikTok or Facebook Pending quick-upload schedules can be edited here/);
  assert.match(server, /const maxAttempts = autoActor \? 1 : 2/);
  assert.match(server, /app\.get\('\/api\/ai-caption\/jobs\/:jobId'/);
});

test('Add post opens a blank manual Facebook modal without changing Facebook quick-upload', () => {
  const schedulePage = read('public/js/schedule-post.js');
  const tiktokPage = read('public/js/tiktok-post.js');
  const partial = read('public/partials/tiktok-post.html');
  const css = read('public/css/schedule.css');
  assert.match(schedulePage, /aria-label="Add post"[^>]*[^\n]*openFacebookManualPostModal\(\)/);
  assert.doesNotMatch(schedulePage, /aria-label="Add TikTok post"/);
  assert.doesNotMatch(schedulePage, /title="Create a Facebook post manually"[^\n]*openFacebookQuickFilePicker\(\)/);
  assert.match(tiktokPage, /function openFacebookManualPostModal\(\)/);
  assert.match(tiktokPage, /function saveFacebookManualPost\(\)/);
  assert.match(tiktokPage, /Select one media file only/);
  assert.match(tiktokPage, /facebook-manual-post-media--selected/);
  assert.match(tiktokPage, /folder: 'tmp'/);
  assert.match(tiktokPage, /manualPost: true/);
  assert.match(tiktokPage, /fetch\('\/schedules'/);
  assert.match(partial, /id="facebookManualPostModal"/);
  assert.match(partial, /id="facebookManualPostDropzone"/);
  assert.match(partial, /id="facebookManualPostPlatform"/);
  assert.match(partial, /id="facebookManualPostAccount"/);
  assert.match(partial, /id="facebookManualPostMessage"/);
  assert.match(partial, /id="facebookManualPostInput"[^>]*accept="[^"]+"(?![^>]*multiple)/);
  assert.match(css, /\.facebook-manual-post-dropzone\{/);
  assert.match(css, /\.facebook-manual-post-media__item/);
  assert.match(tiktokPage, /function createFacebookQuickSchedule\(file, placeholder\)/);
});

test('TikTok Pending Dropzone keeps its drag-state text readable over cards', () => {
  const css = read('public/css/schedule.css');
  assert.match(css, /\.tiktok-quick-dropzone\.is-dragging\{[^}]*background:rgba\(226,234,248,\.96\)/);
});

test('Shared quick-upload dropzone does not route Facebook input clicks to TikTok', () => {
  const tiktokPage = read('public/js/tiktok-post.js');
  assert.match(tiktokPage, /const facebookInput = document\.querySelector\('#facebookQuickInput'\)/);
  assert.match(tiktokPage, /event\.target !== input && event\.target !== facebookInput/);
});

test('Pending drag overlay separates TikTok and Facebook targets', () => {
  const schedulePage = read('public/js/schedule-post.js');
  const tiktokPage = read('public/js/tiktok-post.js');
  const scheduleCss = read('public/css/schedule.css');
  assert.match(schedulePage, /data-quick-upload-platform="tiktok"/);
  assert.match(schedulePage, /data-quick-upload-platform="facebook"/);
  assert.match(schedulePage, /data-quick-upload-platform="both"/);
  assert.match(schedulePage, /Drop videos here for TikTok/);
  assert.match(schedulePage, /Drop videos here for Facebook/);
  assert.match(schedulePage, /Drop videos here for TikTok \+ Facebook/);
  const targetOrder = [...schedulePage.matchAll(/data-quick-upload-platform="(facebook|tiktok|both)"/g)].map(match => match[1]);
  assert.deepEqual(targetOrder, ['facebook', 'tiktok', 'both']);
  assert.match(scheduleCss, /\.tiktok-quick-dropzone\{grid-template-columns:minmax\(0,1fr\);grid-template-rows:repeat\(3,minmax\(0,1fr\)\) auto\}/);
  assert.match(scheduleCss, /\.tiktok-quick-dropzone__target--facebook\{grid-column:1;grid-row:1\}/);
  assert.match(scheduleCss, /\.tiktok-quick-dropzone__target--tiktok\{grid-column:1;grid-row:2\}/);
  assert.match(scheduleCss, /\.tiktok-quick-dropzone__target--both\{grid-column:1;grid-row:3\}/);
  assert.match(tiktokPage, /closest\('\[data-quick-upload-platform\]'\)/);
  assert.match(tiktokPage, /platform === 'both' \? \['tiktok', 'facebook'\]/);
});

test('TikTok Pending detail edits Pending content, platform and account targets', () => {
  const tiktokPage = read('public/js/tiktok-post.js');
  const schedulePage = read('public/js/schedule-post.js');
  const scheduleCss = read('public/css/schedule.css');
  const autoGrow = read('public/js/auto-grow.js');
  const tiktokPartial = read('public/partials/tiktok-post.html');
  const server = read('server.js');
  assert.match(schedulePage, /\[RULE: tiktok\.pending-detail\]/);
  assert.match(schedulePage, /schedule\?\.snapshot\?\.mode === 'social' \|\|/);
  assert.match(tiktokPage, /isFacebook = snapshot\.mode === 'group'/);
  assert.match(tiktokPage, /const editable = schedule\.status === 'pending'/);
  assert.match(tiktokPage, /name\.readOnly = !editable/);
  assert.match(tiktokPage, /message\.readOnly = !editable/);
  assert.match(tiktokPage, /tiktokScheduleEditDetails/);
  assert.match(tiktokPage, /changeTikTokScheduleTimeFromDetail/);
  assert.match(tiktokPage, /autoGrowTextarea/);
  assert.match(autoGrow, /const targetHeight = Math\.max\(el\.scrollHeight, 120\) \+ 'px';\s*if \(el\.style\.height === targetHeight\) return;/);
  assert.match(schedulePage, /const facebookDestination =/);
  assert.match(schedulePage, /const details = isSocial/);
  assert.match(tiktokPage, /save\.hidden = !editable/);
  assert.match(tiktokPartial, /id="tiktokScheduleEditHelp"/);
  assert.match(tiktokPartial, /id="tiktokScheduleEditTime"/);
  assert.match(tiktokPartial, /data-auto-grow/);
  assert.match(tiktokPartial, /id="tiktokScheduleEditGroups"/);
  assert.match(tiktokPartial, /id="tiktokScheduleEditPlatform"/);
  assert.match(tiktokPartial, /id="tiktokScheduleEditAccount"/);
  assert.match(tiktokPartial, /tabindex="0" aria-label="Scheduled post details"/);
  assert.match(scheduleCss, /tiktok-schedule-edit-field textarea\{min-height:120px;resize:none;overflow:hidden/);
  assert.match(scheduleCss, /tiktok-schedule-edit-grid\{[^}]*align-items:start/);
  assert.match(scheduleCss, /tiktok-schedule-edit-box\{[^}]*display:flex[^}]*flex-direction:column[^}]*overflow:hidden/);
  assert.match(scheduleCss, /tiktok-schedule-edit-grid\{[^}]*flex:1 1 auto[^}]*grid-template-rows:minmax\(0,1fr\)[^}]*min-height:0/);
  assert.match(scheduleCss, /tiktok-schedule-edit-grid > div:nth-child\(2\)\{[^}]*height:100%[^}]*overflow:auto/);
  assert.match(tiktokPage, /modal\.hidden = false;\s*modal\.querySelector\('\.tiktok-schedule-edit-grid > div:nth-child\(2\)'\)\?\.focus\(\{ preventScroll: true \}\)/);
  assert.match(scheduleCss, /caret-color:transparent;pointer-events:none/);
  assert.match(tiktokPage, /controls preload="metadata"/);
  assert.match(tiktokPage, /title: name, message/);
  assert.match(server, /row\.status !== 'pending'/);
  assert.match(server, /editableQuickUpload/);
  assert.match(server, /isFacebookQuickUploadSnapshot\(snapshot\)/);
  assert.match(server, /snapshot\.name = title/);
  assert.match(server, /snapshot\.message = message/);
  assert.match(server, /const hasTargetChange/);
  assert.match(server, /SOCIAL_WINDOW_NOT_CONFIGURED/);
  assert.match(server, /FACEBOOK_ACCOUNT_NOT_FOUND/);
  assert.match(tiktokPage, /fetch\('\/social-windows'\)/);
  assert.match(tiktokPage, /fetch\('\/accounts'\)/);
  assert.match(tiktokPage, /accountKey: account/);
  assert.match(tiktokPage, /accountId: account/);
  assert.match(server, /WHERE id=\? AND status='pending'/);
});

test('Change time saves Pending detail content before opening the reschedule modal', async () => {
  const source = read('public/js/tiktok-post.js');
  const start = source.indexOf('async function changeTikTokScheduleTimeFromDetail()');
  const end = source.indexOf('async function saveTikTokScheduleEditor()', start);
  assert.ok(start >= 0 && end > start);
  const context = {
    document: {
      querySelector(selector) {
        return selector === '#tiktokScheduleEditModal' ? { dataset: { scheduleId: '42' } } : null;
      },
    },
    events: [],
    saveTikTokScheduleEditor: async () => {
      context.events.push('save');
      await Promise.resolve();
      return true;
    },
    closeTikTokScheduleEditor() {
      context.events.push('close');
    },
    openRescheduleModal(id) {
      context.events.push(`open:${id}`);
    },
  };
  vm.runInNewContext(`${source.slice(start, end)}; globalThis.changeTikTokScheduleTimeFromDetail = changeTikTokScheduleTimeFromDetail;`, context);
  await context.changeTikTokScheduleTimeFromDetail();
  assert.deepEqual(context.events, ['save', 'open:42']);
});

test('Change time does not open the reschedule modal when Pending detail save fails', async () => {
  const source = read('public/js/tiktok-post.js');
  const start = source.indexOf('async function changeTikTokScheduleTimeFromDetail()');
  const end = source.indexOf('async function saveTikTokScheduleEditor()', start);
  const context = {
    document: {
      querySelector: selector => selector === '#tiktokScheduleEditModal' ? { dataset: { scheduleId: '42' } } : null,
    },
    events: [],
    saveTikTokScheduleEditor: async () => {
      context.events.push('save');
      return false;
    },
    closeTikTokScheduleEditor: () => context.events.push('close'),
    openRescheduleModal: () => context.events.push('open'),
  };
  vm.runInNewContext(`${source.slice(start, end)}; globalThis.changeTikTokScheduleTimeFromDetail = changeTikTokScheduleTimeFromDetail;`, context);
  await context.changeTikTokScheduleTimeFromDetail();
  assert.deepEqual(context.events, ['save']);
});

test('Pending detail exposes Post now beside Change time and dispatches only after saving', async () => {
  const source = read('public/js/tiktok-post.js');
  const partial = read('public/partials/tiktok-post.html');
  const server = read('server.js');
  const start = source.indexOf('async function postTikTokScheduleNowFromDetail()');
  const end = source.indexOf('async function saveTikTokScheduleEditor()', start);
  assert.ok(start >= 0 && end > start);
  assert.match(partial, /id="tiktokScheduleEditTime"[\s\S]*id="tiktokScheduleEditPostNow"[\s\S]*id="tiktokScheduleEditSave"/);
  assert.match(server, /app\.post\('\/schedules\/post-now'/);
  assert.match(server, /schedule\.pending-post-now/);
  const context = {
    document: {
      querySelector(selector) {
        if (selector === '#tiktokScheduleEditModal') return { dataset: { scheduleId: '42' } };
        if (selector === '#tiktokScheduleEditPostNow') return { disabled: false, classList: { add: () => {}, remove: () => {} } };
        return null;
      },
    },
    events: [],
    saveTikTokScheduleEditor: async () => { context.events.push('save'); return true; },
    fetch: async (url, options) => { context.events.push(`fetch:${url}:${options.body}`); return { ok: true, json: async () => ({ success: true }) }; },
    tiktokQuickJson: async response => response.json(),
    closeTikTokScheduleEditor: () => context.events.push('close'),
    loadSchedules: async () => context.events.push('load'),
    showToast: () => context.events.push('toast'),
  };
  vm.runInNewContext(`${source.slice(start, end)}; globalThis.postTikTokScheduleNowFromDetail = postTikTokScheduleNowFromDetail;`, context);
  await context.postTikTokScheduleNowFromDetail();
  assert.equal(context.events[0], 'save');
  assert.match(context.events[1], /^fetch:\/schedules\/post-now:/);
  assert.deepEqual(context.events.slice(2), ['close', 'load', 'toast']);
});

test('TikTok quick upload preserves the selected future calendar day', () => {
  const source = read('public/js/tiktok-post.js');
  const start = source.indexOf('function tiktokQuickSchedulePlan');
  const end = source.indexOf('async function tiktokQuickJson', start);
  const context = { Date };
  vm.runInNewContext(source.slice(start, end) + '; globalThis.tiktokQuickNextRunAt = tiktokQuickNextRunAt; globalThis.tiktokQuickSchedulePlan = tiktokQuickSchedulePlan;', context);
  const runAt = new Date(context.tiktokQuickNextRunAt('15:50', new Date(2099, 11, 31)));
  assert.equal(runAt.getFullYear(), 2099);
  assert.equal(runAt.getMonth(), 11);
  assert.equal(runAt.getDate(), 31);
  assert.equal(runAt.getHours(), 15);
  assert.equal(runAt.getMinutes(), 50);
  const pastPlan = context.tiktokQuickSchedulePlan('15:50', new Date(2000, 0, 1));
  assert.equal(pastPlan.runAt, new Date(2000, 0, 1, 15, 50).getTime());
  assert.equal(pastPlan.needsManualTimeChange, true);
});

test('quick upload exposes a useful message when the server returns a non-JSON 413', async () => {
  const source = read('public/js/tiktok-post.js');
  const start = source.indexOf('async function tiktokQuickJson');
  const end = source.indexOf('function tiktokQuickNextPlaceholderId', start);
  const context = { window: {} };
  vm.runInNewContext(`${source.slice(start, end)}; globalThis.tiktokQuickJson = tiktokQuickJson;`, context);
  await assert.rejects(
    () => context.tiktokQuickJson({ ok: false, status: 413, text: async () => '<html>Payload Too Large</html>' }, 'Video upload failed'),
    /server request limit/
  );
});

test('failed quick-upload cards expose caption retry and remove actions', () => {
  const schedulePage = read('public/js/schedule-post.js');
  const tiktokPage = read('public/js/tiktok-post.js');
  assert.match(schedulePage, /quickUploadPending && quickUploadError/);
  assert.match(schedulePage, /retryQuickUploadCaption\(/);
  assert.match(schedulePage, /removeFailedQuickUpload\(/);
  assert.match(tiktokPage, /function retryQuickUploadCaption\(/);
  assert.match(tiktokPage, /\/api\/ai-caption\/jobs/);
  assert.match(tiktokPage, /quickUploadToken/);
  assert.match(tiktokPage, /function removeFailedQuickUpload\(/);
  assert.doesNotMatch(tiktokPage, /retrySchedule\(scheduleId\)/);
});

test('caption retry reuses the failed Schedule media and token without creating a retry Schedule', async () => {
  const source = read('public/js/tiktok-post.js');
  const start = source.indexOf('const quickUploadCaptionRetryIds');
  const end = source.indexOf('function tiktokQuickNextPlaceholderId', start);
  const calls = [];
  const events = [];
  const context = {
    window: {},
    schedCache: [{
      id: 42,
      status: 'pending',
      error: 'fetch failed',
      snapshot: {
        images: ['video/failed.MOV'],
        extra: { quickUpload: true, quickUploadPending: true, quickUploadPlatform: 'facebook', quickUploadToken: 'quick-token-42', quickUploadError: 'fetch failed' },
      },
    }],
    tiktokQuickCaptionJob: async (...args) => { calls.push(args); return { title: 'Recovered title' }; },
    renderSchedules: () => events.push('render'),
    loadSchedules: async () => events.push('load'),
    showToast: message => events.push(message),
  };
  vm.runInNewContext(`${source.slice(start, end)}; globalThis.retryQuickUploadCaption = retryQuickUploadCaption;`, context);
  await context.retryQuickUploadCaption(42);
  assert.equal(calls.length, 1);
  assert.equal(JSON.stringify(calls[0][0]), JSON.stringify({ media: [{ reference: 'video/failed.MOV' }], platforms: ['facebook'], autoActor: true }));
  assert.equal(calls[0][2], 42);
  assert.equal(calls[0][3], 'quick-token-42');
  assert.deepEqual(events, ['render', 'Regenerating caption…', 'Caption regenerated', 'load', 'render']);
});
