const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { requestJson, findRecordId, scheduleNeedsVideo, editableRecordSnapshot, editableFieldsChanged, syncSnapshotFields, syncBaseEditToSchedule, schedulePlatform, scheduleStatusLabel, isSyncableSchedule, isQuickUploadSchedule, isScheduleBackfillCandidate, buildPendingScheduleSnapshot, buildFacebookPendingScheduleSnapshot, AUTO_POST_SYSTEM_NAME, SYNC_DIRECTION, normalizeSyncOrigin, syncDetailForOrigin, syncDetailForDirection, syncFromForDirection, syncChange, syncChanges, acquirePollLock } = require('../n8n/scripts/lark-base-tiktok-bridge');

test('bridge errors identify the Publisher operation instead of returning bare fetch failed', async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => { throw new TypeError('fetch failed'); };
  try {
    await assert.rejects(
      () => requestJson('http://127.0.0.1:3011/api/ai-caption', { method: 'POST', operation: 'Publisher caption generation' }),
      /Publisher caption generation.*fetch failed/,
    );
  } finally {
    global.fetch = originalFetch;
  }
});

test('bridge extracts record IDs from nested Lark responses', () => {
  assert.equal(findRecordId({ data: { records: [{ record_id: 'rec_created' }] } }), 'rec_created');
});

test('bridge retries a transient caption connection failure', async () => {
  const originalFetch = global.fetch;
  let attempts = 0;
  global.fetch = async () => {
    attempts += 1;
    if (attempts === 1) throw new TypeError('fetch failed');
    return new Response(JSON.stringify({ success: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  try {
    const result = await requestJson('http://127.0.0.1:3011/api/ai-caption', { operation: 'Publisher caption generation', retries: 1, retryDelayMs: 0 });
    assert.equal(result.success, true);
    assert.equal(attempts, 2);
  } finally {
    global.fetch = originalFetch;
  }
});

test('bridge uploads a missing video for an existing linked schedule', () => {
  assert.equal(scheduleNeedsVideo({ Video: [] }, { snapshot: { images: ['video/example.mp4'] } }), true);
  assert.equal(scheduleNeedsVideo({ Video: [{ file_token: 'already-there' }] }, { snapshot: { images: ['video/example.mp4'] } }), false);
});

test('bridge detects only edited Base content and publish time fields', () => {
  const previous = editableRecordSnapshot({ Title: 'Old title', Caption: 'Old caption', 'Publish At': '2026-11-22T17:20:00+08:00' });
  const current = editableRecordSnapshot({ Title: 'Old title', Caption: 'New caption', 'Publish At': '2026-11-23T18:30:00+08:00' });
  assert.deepEqual(editableFieldsChanged(current, previous), ['caption', 'publishAt']);
});

test('bridge sends Base caption and publish time edits to the Pending schedule', async () => {
  const originalFetch = global.fetch;
  const calls = [];
  global.fetch = async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body) });
    return new Response(JSON.stringify({ success: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const runAt = Date.now() + 3600000;
  const schedule = { id: 123, runAt: runAt - 60000, status: 'pending', snapshot: { name: 'Old title', message: 'Old caption', accountBindings: { tiktok: 'tiktok-chrome' }, extra: {} } };
  try {
    await syncBaseEditToSchedule({ Title: 'New title', Caption: 'New caption', 'Publish At': new Date(runAt).toISOString() }, schedule, ['title', 'caption', 'publishAt']);
    assert.deepEqual(calls.map((call) => new URL(call.url).pathname), ['/schedules/update-content', '/schedules/reschedule']);
    assert.equal(calls[0].body.message, 'New caption');
    assert.equal(calls[1].body.runAt, runAt);
    assert.equal(schedule.snapshot.message, 'New caption');
    assert.equal(schedule.runAt, runAt);
  } finally {
    global.fetch = originalFetch;
  }
});

test('bridge maps TikTok and Facebook schedules to the Base Platform field', () => {
  assert.equal(schedulePlatform({ snapshot: { platforms: ['tiktok'] } }), 'TikTok');
  assert.equal(schedulePlatform({ snapshot: { mode: 'group', extra: { quickUpload: true, quickUploadPlatform: 'facebook' } } }), 'Facebook');
  assert.equal(isSyncableSchedule({ snapshot: { platforms: ['facebook'] } }), true);
  assert.equal(isSyncableSchedule({ snapshot: { mode: 'group' } }), false);
});

test('bridge uses Auto Post as the system name while reading legacy origins', () => {
  assert.equal(AUTO_POST_SYSTEM_NAME, 'Auto Post');
  assert.equal(normalizeSyncOrigin('TikTok Post'), 'Auto Post');
  assert.equal(normalizeSyncOrigin('Lark Base'), 'Lark Base');
  assert.equal(syncDetailForOrigin('Auto Post', 'TikTok'), 'Auto Post → Lark Base');
  assert.equal(syncDetailForOrigin('Lark Base', 'TikTok'), 'Lark Base → Auto Post');
});

test('bridge uses the current operation direction instead of historical Sync Origin', () => {
  assert.equal(syncDetailForDirection(SYNC_DIRECTION.AUTO_POST_TO_LARK_BASE, 'TikTok'), 'Auto Post → Lark Base');
  assert.equal(syncDetailForDirection(SYNC_DIRECTION.LARK_BASE_TO_AUTO_POST, 'TikTok'), 'Lark Base → Auto Post');
  assert.equal(syncDetailForDirection('auto-post-to-lark-base', 'Facebook'), 'Auto Post → Lark Base');
});

test('bridge stores the current writer and actual before/after values', () => {
  assert.equal(syncFromForDirection(SYNC_DIRECTION.AUTO_POST_TO_LARK_BASE), 'Auto Post');
  assert.equal(syncFromForDirection(SYNC_DIRECTION.LARK_BASE_TO_AUTO_POST), 'Lark Base');
  assert.deepEqual(syncChange('Status', 'Pending', 'Remove'), { syncBefore: 'Status: Pending', syncAfter: 'Status: Remove' });
  assert.deepEqual(syncChanges(['caption', 'publishAt'], { caption: 'Old caption', publishAt: 1790000000000 }, { caption: 'New caption', publishAt: 1790003600000 }), {
    syncBefore: 'Caption: Old caption | Publish At: 2026-09-21 22:13',
    syncAfter: 'Caption: New caption | Publish At: 2026-09-21 23:13',
  });
  assert.deepEqual(syncSnapshotFields({ title: 'Old title', caption: 'Same' }, { title: 'New title', caption: 'Same' }), ['title']);
});

test('bridge preserves Publisher lifecycle status for quick-upload rows', () => {
  assert.equal(scheduleStatusLabel({ status: 'pending' }), 'Pending');
  assert.equal(scheduleStatusLabel({ status: 'running' }), 'Running');
  assert.equal(scheduleStatusLabel({ status: 'done' }), 'Finished');
  assert.equal(scheduleStatusLabel({ status: 'stopped' }), 'Remove');
  assert.equal(scheduleStatusLabel({ status: 'failed' }), 'Failed');
  assert.equal(isQuickUploadSchedule({ snapshot: { extra: { quickUpload: true, quickUploadPlatform: 'tiktok' } } }), true);
  assert.equal(isQuickUploadSchedule({ snapshot: { platforms: ['tiktok'] } }), false);
});

test('bridge can rebuild a TikTok Pending snapshot from a retained Base row', () => {
  const snapshot = buildPendingScheduleSnapshot({
    record_id: 'rec_restore',
    Title: 'Restore this post',
    Caption: 'Restored caption',
    Script: 'Restored script',
    actor: 'Aiman',
    tags: 'motor #ipoh',
  }, 'video/restored.mp4');
  assert.equal(snapshot.name, 'Restore this post');
  assert.equal(snapshot.message, 'Restored caption');
  assert.deepEqual(snapshot.images, ['video/restored.mp4']);
  assert.equal(snapshot.extra.larkBaseRecordId, 'rec_restore');
  assert.equal(snapshot.extra.quickUploadPlatform, 'tiktok');
  assert.deepEqual(snapshot.extra.tags, ['motor', '#ipoh']);
});

test('bridge can build a Facebook Pending snapshot from the configured Publisher target', () => {
  const snapshot = buildFacebookPendingScheduleSnapshot({
    record_id: 'rec_facebook_restore',
    Title: 'Facebook restore',
    Caption: 'Facebook caption',
    Script: 'Facebook script',
    actor: 'Aiman',
    tags: '#motor #ipoh',
  }, 'video/facebook.mp4', {
    facebookAccount: { id: 'account-1', name: 'RH Motor', fbName: 'RH Motor', email: 'rh@example.test', windowConfigured: true },
    facebookGroupIds: ['group-1'],
    facebookGroups: [{ id: 'group-1', gid: 'gid-1', name: 'RH Motor Group', url: 'https://facebook.example/group' }],
  });

  assert.equal(snapshot.mode, 'group');
  assert.deepEqual(snapshot.account, { id: 'account-1', name: 'RH Motor', fbName: 'RH Motor', email: 'rh@example.test' });
  assert.deepEqual(snapshot.groups, [{ id: 'group-1', gid: 'gid-1', name: 'RH Motor Group', url: 'https://facebook.example/group' }]);
  assert.equal(snapshot.extra.quickUploadPlatform, 'facebook');
  assert.equal(snapshot.extra.larkBaseRecordId, 'rec_facebook_restore');
});

test('bridge backfills an unlinked quick-upload schedule after the one-time status backfill', () => {
  const schedule = {
    id: 1796029328330,
    status: 'pending',
    snapshot: { extra: { quickUpload: true, quickUploadPlatform: 'facebook' } },
  };

  assert.equal(isScheduleBackfillCandidate(schedule, {
    since: 1796029909613,
    statusBackfillNeeded: false,
    linkedScheduleIds: new Set(),
  }), true);
  assert.equal(isScheduleBackfillCandidate({ ...schedule, status: 'done' }, {
    since: 1796029909613,
    statusBackfillNeeded: false,
    linkedScheduleIds: new Set(),
  }), false);
});

test('bridge source contains the cancel/remove and Base-delete control paths', () => {
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'n8n', 'scripts', 'lark-base-tiktok-bridge.js'), 'utf8');
  assert.match(source, /schedules\/delete/);
  assert.match(source, /linkedRecordSchedules/);
  assert.match(source, /currentBaseStatus === 'Remove'/);
  assert.match(source, /restorePendingSchedule/);
  assert.match(source, /syncFrom: process\.env\.N8N_LARK_SYNC_DETAIL_FIELD_ID/);
  assert.match(source, /N8N_LARK_SYNC_BEFORE_FIELD_ID/);
  assert.match(source, /N8N_LARK_SYNC_AFTER_FIELD_ID/);
  assert.doesNotMatch(source, /N8N_LARK_SYNC_FROM_FIELD_ID/);
  assert.doesNotMatch(source, /N8N_LARK_SYNC_COLUMN_FIELD_ID/);
  assert.match(source, /syncFrom: AUTO_POST_SYSTEM_NAME/);
  assert.match(source, /syncFrom: 'Lark Base'/);
  assert.doesNotMatch(source, /syncChange\('Schedule', '(?:Base|Previous)', 'Auto Post'\)/);
});

test('bridge recovers a poll lock left by a dead process', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'lark-poll-lock-'));
  const lock = path.join(directory, 'poll.lock');
  try {
    fs.writeFileSync(lock, JSON.stringify({ pid: 99999999, createdAt: new Date().toISOString() }), 'utf8');
    assert.equal(acquirePollLock(lock), true);
    assert.equal(JSON.parse(fs.readFileSync(lock, 'utf8')).pid, process.pid);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
