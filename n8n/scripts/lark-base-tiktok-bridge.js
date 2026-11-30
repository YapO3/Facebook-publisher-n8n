'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const BASE_URL = 'http://127.0.0.1:3011';
const TABLE_ID = process.env.N8N_LARK_TABLE_ID;
const BASE_TOKEN = process.env.N8N_LARK_BASE_TOKEN;
const VIDEO_FIELD = process.env.N8N_LARK_VIDEO_FIELD_ID;
const ROOT = process.env.N8N_PROJECT_ROOT || path.resolve(__dirname, '..');
const PUBLISHER_ROOT = process.env.PUBLISHER_PROJECT_ROOT || path.resolve(ROOT, '..');
const { renderGeneratedCaption } = require(path.join(PUBLISHER_ROOT, 'src', 'caption-output'));
const { MAX_VIDEO_MB, MAX_VIDEO_BYTES } = require(path.join(PUBLISHER_ROOT, 'src', 'media-validation'));
const TEMP_ROOT = path.join(ROOT, 'temp', 'local-subtitles');
const fields = {
  title: process.env.N8N_LARK_TITLE_FIELD_ID,
  script: process.env.N8N_LARK_SCRIPT_FIELD_ID,
  caption: process.env.N8N_LARK_CAPTION_FIELD_ID,
  actor: process.env.N8N_LARK_ACTOR_FIELD_ID,
  tags: process.env.N8N_LARK_TAGS_FIELD_ID,
  status: process.env.N8N_LARK_SYNC_STATUS_FIELD_ID,
  scheduleId: process.env.N8N_LARK_SCHEDULE_ID_FIELD_ID,
  origin: process.env.N8N_LARK_ORIGIN_FIELD_ID,
  error: process.env.N8N_LARK_ERROR_FIELD_ID,
  syncedAt: process.env.N8N_LARK_SYNCED_AT_FIELD_ID,
  publishAt: process.env.N8N_LARK_PUBLISH_AT_FIELD_ID,
  syncFrom: process.env.N8N_LARK_SYNC_DETAIL_FIELD_ID,
  syncBefore: process.env.N8N_LARK_SYNC_BEFORE_FIELD_ID,
  syncAfter: process.env.N8N_LARK_SYNC_AFTER_FIELD_ID,
  platform: process.env.N8N_LARK_PLATFORM_FIELD_ID,
};
const readColumns = {
  title: 'Title',
  script: 'Script',
  caption: 'Caption',
  tags: 'tags',
  actor: 'actor',
  status: 'Sync Status',
  origin: 'Sync Origin',
  scheduleId: 'Publisher Schedule ID',
  error: 'Last Error',
  publishAt: 'Publish At',
  syncFrom: 'Sync From',
  platform: 'Platform',
};
const AUTO_POST_SYSTEM_NAME = 'Auto Post';
const LEGACY_AUTO_POST_ORIGINS = new Set(['TikTok', 'TikTok Post']);
const SYNC_DIRECTION = Object.freeze({
  LARK_BASE_TO_AUTO_POST: 'Lark Base → Auto Post',
  AUTO_POST_TO_LARK_BASE: 'Auto Post → Lark Base',
});

function normalizeSyncOrigin(value) {
  return String(value || '').trim() === 'Lark Base' ? 'Lark Base' : AUTO_POST_SYSTEM_NAME;
}

function isAutoPostOrigin(value) {
  const origin = String(value || '').trim();
  return origin === AUTO_POST_SYSTEM_NAME || LEGACY_AUTO_POST_ORIGINS.has(origin);
}

function syncDetailForOrigin(origin, platform = '') {
  return normalizeSyncOrigin(origin) === 'Lark Base'
    ? SYNC_DIRECTION.LARK_BASE_TO_AUTO_POST
    : SYNC_DIRECTION.AUTO_POST_TO_LARK_BASE;
}

function syncDetailForDirection(direction, platform = '') {
  if (direction === SYNC_DIRECTION.LARK_BASE_TO_AUTO_POST || direction === 'lark-base-to-auto-post') {
    return SYNC_DIRECTION.LARK_BASE_TO_AUTO_POST;
  }
  if (direction === SYNC_DIRECTION.AUTO_POST_TO_LARK_BASE || direction === 'auto-post-to-lark-base') {
    return SYNC_DIRECTION.AUTO_POST_TO_LARK_BASE;
  }
  throw new Error(`Unsupported sync direction: ${String(direction || '')}`);
}

function syncFromForDirection(direction) {
  if (direction === SYNC_DIRECTION.LARK_BASE_TO_AUTO_POST || direction === 'lark-base-to-auto-post') return 'Lark Base';
  if (direction === SYNC_DIRECTION.AUTO_POST_TO_LARK_BASE || direction === 'auto-post-to-lark-base') return AUTO_POST_SYSTEM_NAME;
  throw new Error(`Unsupported sync direction: ${String(direction || '')}`);
}

function syncValueText(value) {
  if (value === null || value === undefined || String(value).trim() === '') return '(empty)';
  if (typeof value === 'number' && Number.isFinite(value) && value > 100000000000) return publishAtText(value);
  const text = String(value).replace(/\s+/g, ' ').trim();
  return text.length > 160 ? `${text.slice(0, 157)}...` : text;
}

function syncChange(column, before = '', after = '') {
  const label = String(column || 'Record').trim() || 'Record';
  return {
    syncBefore: `${label}: ${syncValueText(before)}`,
    syncAfter: `${label}: ${syncValueText(after)}`,
  };
}

function syncChanges(fieldsChanged, before, after) {
  const fieldsList = Array.isArray(fieldsChanged) ? fieldsChanged : [];
  return {
    syncBefore: fieldsList.map(field => syncChange(syncColumnLabel(field), before?.[field], '').syncBefore).join(' | '),
    syncAfter: fieldsList.map(field => syncChange(syncColumnLabel(field), '', after?.[field]).syncAfter).join(' | '),
  };
}

function syncColumnLabel(field) {
  return ({ title: 'Title', caption: 'Caption', publishAt: 'Publish At', platform: 'Platform', script: 'Script', tags: 'Tags', actor: 'Actor', status: 'Status', scheduleId: 'Schedule ID', schedule: 'Schedule', record: 'Record', video: 'Video' })[field] || String(field || 'Record');
}

function assertConfig() {
  if (!BASE_TOKEN || !TABLE_ID || !VIDEO_FIELD || Object.values(fields).some((value) => !value)) {
    throw new Error('Lark Base bridge environment is incomplete.');
  }
}

function ensureTemp() { fs.mkdirSync(TEMP_ROOT, { recursive: true }); }

function safeName(value, fallback = 'video.mp4') {
  const name = path.basename(String(value || fallback)).replace(/[^a-zA-Z0-9._-]+/g, '_');
  return name || fallback;
}

function tempFile(prefix, extension = '.json') {
  ensureTemp();
  return path.join(TEMP_ROOT, `${prefix}-${Date.now()}-${process.pid}${extension}`);
}

function runLark(args) {
  const command = process.platform === 'win32' ? (process.env.ComSpec || 'cmd.exe') : 'lark-cli';
  const commandArgs = process.platform === 'win32'
    ? ['/d', '/s', '/c', ['lark-cli.cmd', ...args].map((value) => {
      const text = String(value);
      return /[\s"]/.test(text) ? `"${text.replace(/"/g, '\\"')}"` : text;
    }).join(' ')]
    : args;
  const output = execFileSync(command, commandArgs, { cwd: ROOT, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, windowsHide: true });
  try { return JSON.parse(output); } catch { throw new Error('Lark CLI returned an unreadable response.'); }
}

function larkArgs(command, extra = []) {
  return ['base', command, '--base-token', BASE_TOKEN, '--table-id', TABLE_ID, '--as', 'user', ...extra];
}

function writeJson(value, prefix) {
  const file = tempFile(prefix);
  fs.writeFileSync(file, JSON.stringify(value), 'utf8');
  return file;
}

function readNdjson(file) {
  return fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line));
}

function recordGet(recordId) {
  const file = tempFile('lark-record', '.ndjson');
  runLark(larkArgs('+record-get', ['--record-id', recordId, '--format', 'ndjson', '--output', file, '--overwrite']));
  const records = readNdjson(file);
  fs.rmSync(file, { force: true });
  return records[0] || null;
}

function recordList() {
  const file = tempFile('lark-records', '.ndjson');
  // shortcut: current lark-cli accepts at most 200 records, add paging before the Base exceeds one page.
  runLark(larkArgs('+record-list', ['--format', 'ndjson', '--limit', '200', '--output', file, '--overwrite']));
  const records = readNdjson(file);
  fs.rmSync(file, { force: true });
  return records;
}

function updateRecord(recordId, values) {
  const file = writeJson({ update_records: { [recordId]: values } }, 'lark-update');
  try { return runLark(larkArgs('+record-batch-update', ['--json', `@${file}`, '--format', 'json'])); }
  finally { fs.rmSync(file, { force: true }); }
}

function findRecordId(value) {
  if (!value || typeof value !== 'object') return '';
  if (typeof value.record_id === 'string') return value.record_id;
  for (const child of Object.values(value)) {
    const found = findRecordId(child);
    if (found) return found;
  }
  return '';
}

function createRecord(values) {
  const file = writeJson({ create_records: [values] }, 'lark-create');
  try {
    const response = runLark(larkArgs('+record-batch-create', ['--json', `@${file}`, '--format', 'json']));
    const recordId = findRecordId(response);
    if (recordId) return recordId;
    const scheduleId = String(values[fields.scheduleId] || '').trim();
    if (scheduleId) {
      const created = recordList().find((record) => String(record[readColumns.scheduleId] || '').trim() === scheduleId);
      if (created?.record_id) return created.record_id;
    }
    throw new Error('Lark Base did not return the new record ID.');
  } finally { fs.rmSync(file, { force: true }); }
}

function larkTimestamp() {
  const date = new Date(Date.now() + 8 * 60 * 60 * 1000);
  const pad = (number) => String(number).padStart(2, '0');
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
}

function publishAtText(runAt) {
  const parts = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(Number(runAt)));
  const values = Object.fromEntries(parts.filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day} ${values.hour}:${values.minute}`;
}

function fieldValues({ status, origin, error = null, scheduleId = null, title = null, script = null, caption = null, actor = null, tags = null, publishAt = null, syncFrom = null, syncBefore = null, syncAfter = null, platform = null }) {
  return {
    [fields.status]: status ? [status] : null,
    [fields.origin]: origin ? [origin] : null,
    [fields.error]: error,
    [fields.scheduleId]: scheduleId,
    [fields.title]: title,
    [fields.script]: script,
    [fields.caption]: caption,
    [fields.actor]: actor,
    [fields.tags]: tags,
    [fields.syncedAt]: larkTimestamp(),
    [fields.publishAt]: publishAt,
    [fields.syncFrom]: syncFrom,
    [fields.syncBefore]: syncBefore,
    [fields.syncAfter]: syncAfter,
    [fields.platform]: platform ? [platform] : null,
  };
}

function controlFieldValues({ status, origin, error, scheduleId, publishAt, syncFrom, syncBefore, syncAfter, platform, syncedAt = true } = {}) {
  const values = {};
  if (status !== undefined) values[fields.status] = status ? [status] : null;
  if (origin !== undefined) values[fields.origin] = origin ? [origin] : null;
  if (error !== undefined) values[fields.error] = error;
  if (scheduleId !== undefined) values[fields.scheduleId] = scheduleId;
  if (publishAt !== undefined) values[fields.publishAt] = publishAt === null ? null : publishAtText(publishAt);
  if (syncFrom !== undefined) values[fields.syncFrom] = syncFrom || null;
  if (syncBefore !== undefined) values[fields.syncBefore] = syncBefore;
  if (syncAfter !== undefined) values[fields.syncAfter] = syncAfter;
  if (platform !== undefined) values[fields.platform] = platform ? [platform] : null;
  if (syncedAt) values[fields.syncedAt] = larkTimestamp();
  return values;
}

function isTransientFetchError(error) {
  return /fetch failed|ECONNRESET|ECONNREFUSED|ECONNABORTED|ETIMEDOUT|socket hang up|network|returned HTTP (?:502|503|504)/i.test(String(error?.message || error));
}

async function requestJson(url, options = {}) {
  const { operation = `${options.method || 'GET'} ${new URL(url).pathname}`, retries = 0, retryDelayMs = 1000, ...requestOptions } = options;
  let lastError = null;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const response = await fetch(url, { ...requestOptions, headers: { ...(requestOptions.headers || {}), Accept: 'application/json' } });
      const text = await response.text();
      let body;
      try { body = text ? JSON.parse(text) : {}; } catch { body = { raw: text.slice(0, 500) }; }
      if (!response.ok) throw new Error(`${operation} returned HTTP ${response.status}: ${body.error || body.message || 'request failed'}`);
      return body;
    } catch (error) {
      lastError = error;
      if (attempt < retries && isTransientFetchError(error)) {
        await new Promise(resolve => setTimeout(resolve, retryDelayMs * (attempt + 1)));
        continue;
      }
      throw new Error(`${operation} failed: ${String(error?.message || error).slice(0, 500)}`);
    }
  }
  throw new Error(`${operation} failed: ${String(lastError?.message || lastError || 'request failed').slice(0, 500)}`);
}

async function requestCaptionJob(body, idempotencyKey) {
  const queued = await requestJson(`${BASE_URL}/api/ai-caption/jobs`, {
    operation: 'Publisher caption job queue',
    retries: 2,
    retryDelayMs: 1500,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, idempotencyKey }),
  });
  const jobId = String(queued?.jobId || '').trim();
  if (!jobId) throw new Error('Publisher did not return an AI caption job ID.');
  const deadline = Date.now() + 20 * 60 * 1000;
  while (Date.now() < deadline) {
    const job = await requestJson(`${BASE_URL}/api/ai-caption/jobs/${encodeURIComponent(jobId)}`, {
      operation: 'Publisher caption job status',
      retries: 2,
      retryDelayMs: 1000,
    });
    if (job.status === 'succeeded' && job.result) return job.result;
    if (job.status === 'failed') throw new Error(job.error || 'Publisher AI caption job failed.');
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
  throw new Error('Publisher AI caption job exceeded the 20 minute wait limit.');
}

function scheduleTime(settings, requestedPublishAt = null) {
  const requestedText = cellText(requestedPublishAt).trim();
  if (requestedText) {
    const requestedTime = publishAtMs(requestedPublishAt);
    if (!Number.isFinite(requestedTime)) throw new Error('Publish At must be a valid date and time.');
    if (requestedTime <= Date.now()) throw new Error('Publish At must be in the future.');
    return requestedTime;
  }
  const match = String(settings?.time || '').match(/^(\d{1,2}):(\d{2})$/);
  const hour = match ? Math.min(23, Number(match[1])) : 9;
  const minute = match ? Math.min(59, Number(match[2])) : 0;
  const now = new Date();
  const local = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  const target = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), hour - 8, minute));
  if (target.getTime() <= now.getTime()) target.setUTCDate(target.getUTCDate() + 1);
  return target.getTime();
}

function tagsText(tags) { return Array.isArray(tags) ? tags.filter(Boolean).join(' ') : String(tags || ''); }

function cellText(value) { return Array.isArray(value) ? String(value[0] || '') : String(value || ''); }

function publishAtMs(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
  const parsed = Date.parse(cellText(value).trim());
  return Number.isFinite(parsed) ? parsed : NaN;
}

function editableRecordSnapshot(record) {
  const publishAt = publishAtMs(record?.[readColumns.publishAt]);
  return {
    title: cellText(record?.[readColumns.title]).trim(),
    caption: cellText(record?.[readColumns.caption]).trim(),
    publishAt: Number.isFinite(publishAt) ? publishAt : null,
    platform: cellText(record?.[readColumns.platform]).trim(),
  };
}

function editableFieldsChanged(current, previous) {
  if (!previous) return [];
  return ['title', 'caption', 'publishAt', 'platform'].filter((field) => Object.prototype.hasOwnProperty.call(previous, field) && current[field] !== previous[field]);
}

function recordSyncSnapshot(record) {
  return {
    ...editableRecordSnapshot(record),
    script: cellText(record?.[readColumns.script]).trim(),
    tags: cellText(record?.[readColumns.tags]).trim(),
    actor: cellText(record?.[readColumns.actor]).trim(),
    status: cellText(record?.[readColumns.status]).trim(),
    scheduleId: cellText(record?.[readColumns.scheduleId]).trim(),
  };
}

function scheduleSyncSnapshot(schedule, settings) {
  const snapshot = schedule?.snapshot || {};
  const extra = snapshot.extra || {};
  return {
    ...scheduleEditableSnapshot(schedule, settings),
    script: String(extra.script || '').trim(),
    tags: tagsText(extra.tags),
    actor: String(extra.actorMatch?.actorName || extra.actor || '').trim(),
    status: scheduleStatusLabel(schedule) || 'Pending',
    scheduleId: String(schedule?.id || '').trim(),
  };
}

function syncSnapshotFields(before, after) {
  return ['title', 'caption', 'publishAt', 'platform', 'script', 'tags', 'actor', 'status', 'scheduleId']
    .filter((field) => before?.[field] !== after?.[field]);
}

function sameEditableSnapshot(left, right) {
  return editableFieldsChanged(left, right).length === 0;
}

function scheduleNeedsVideo(record, schedule) {
  return (!Array.isArray(record?.Video) || record.Video.length === 0) && Boolean(schedule?.snapshot?.images?.[0]);
}

function keepFirstVideoAttachment(recordId, attachments) {
  const values = Array.isArray(attachments) ? attachments : [];
  const extraTokens = values.slice(1).map(item => String(item?.file_token || '').trim()).filter(Boolean);
  if (!extraTokens.length) return values;
  const args = ['--record-id', recordId, '--field-id', VIDEO_FIELD, '--yes'];
  for (const token of extraTokens) args.push('--file-token', token);
  runLark(larkArgs('+record-remove-attachment', args));
  return values.slice(0, 1);
}

async function ingress(payload) {
  assertConfig();
  ensureTemp();
  const recordId = String(payload?.record_id || '').trim();
  if (!recordId) throw new Error('Webhook payload is missing record_id.');
  let videoPath = '';
  let requestedPlatform = 'TikTok';
  try {
    const record = recordGet(recordId);
    const currentStatus = cellText(record?.['Sync Status']);
    const currentOrigin = cellText(record?.['Sync Origin']);
    if (isAutoPostOrigin(currentOrigin) || ['Processing', 'Pending'].includes(currentStatus)) {
      return { success: true, skipped: true, recordId, reason: 'record_already_owned_by_sync' };
    }
    requestedPlatform = cellText(record?.[readColumns.platform]).trim() || 'TikTok';
    if (!['TikTok', 'Facebook'].includes(requestedPlatform)) throw new Error('Platform must be TikTok or Facebook.');
    const platformKey = requestedPlatform.toLowerCase();
    updateRecord(recordId, controlFieldValues({ status: 'Processing', origin: 'Lark Base', error: null, platform: requestedPlatform, syncFrom: 'Lark Base', ...syncChange('Status', currentStatus, 'Processing') }));
    const attachments = keepFirstVideoAttachment(recordId, Array.isArray(record?.Video) ? record.Video : []);
    if (!attachments.length) throw new Error('Video is required.');
    const attachment = attachments[0];
    const filename = safeName(attachment.name, 'lark-video.mp4');
    videoPath = path.join(TEMP_ROOT, `lark-ingress-${Date.now()}-${filename}`);
    runLark(larkArgs('+record-download-attachment', ['--record-id', recordId, '--file-token', attachment.file_token, '--output', videoPath, '--overwrite', '--format', 'json']));
    const stat = fs.statSync(videoPath);
    if (stat.size > MAX_VIDEO_BYTES) throw new Error(`Video exceeds the current ${MAX_VIDEO_MB} MB Publisher upload limit.`);
    const upload = await requestJson(`${BASE_URL}/upload`, { operation: `Publisher ${requestedPlatform} video upload`, retries: 2, retryDelayMs: 1500, method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: filename, dataBase64: fs.readFileSync(videoPath).toString('base64'), folder: 'video', idempotencyKey: `lark-${platformKey}-${recordId}-${attachment.file_token}` }) });
    const caption = await requestCaptionJob({ media: [{ reference: upload.savedAs }], platforms: [platformKey], autoActor: true }, `lark-${platformKey}-caption-${recordId}-${attachment.file_token}`);
    const settings = await requestJson(`${BASE_URL}/settings/tiktok-post`, { operation: 'Publisher TikTok settings read', retries: 2 });
    const actor = caption.actorMatch?.actorName || caption.actor || '';
    const tags = tagsText(caption.tags);
    const actorContact = caption.actorMatch?.status === 'matched' && caption.actorMatch.actorName && caption.actorMatch.actorWhatsApp
      ? `${caption.actorMatch.actorName} - ${caption.actorMatch.actorWhatsApp}`
      : 'PM kami untuk maklumat lanjut.';
    const message = renderGeneratedCaption(caption.caption, {
      templateBody: settings.captionTemplate?.body || settings.captionProfile?.templateBody,
      tags: caption.tags,
      actorContact,
    });
    const runAt = scheduleTime(settings, record?.[readColumns.publishAt]);
    const generatedRecord = {
      ...record,
      record_id: recordId,
      Title: String(caption.title || record.Title || filename).slice(0, 100),
      Caption: message.slice(0, 2200),
      Script: String(caption.script || ''),
      actor: actor,
      tags,
    };
    const snapshot = requestedPlatform === 'Facebook'
      ? buildFacebookPendingScheduleSnapshot(generatedRecord, upload.savedAs, settings)
      : {
        name: generatedRecord.Title,
        account: null,
        message: generatedRecord.Caption,
        messageHtml: '',
        images: [upload.savedAs],
        groups: [],
        mode: 'social',
        platforms: ['tiktok'],
        accountBindings: { tiktok: 'tiktok-chrome' },
        extra: { quickUpload: true, quickUploadPending: false, aiGenerated: true, larkBaseRecordId: recordId, quickUploadPlatform: 'tiktok', quickUploadNeedsManualTimeChange: false, script: generatedRecord.Script, actorMatch: caption.actorMatch || null, templateId: caption.templateId || null, captionProfileId: caption.captionProfileId || null, captionProfileVersion: caption.captionProfileVersion || null, tags: Array.isArray(caption.tags) ? caption.tags : [], platforms: ['tiktok'], accountBindings: { tiktok: 'tiktok-chrome' } },
      };
    snapshot.extra = { ...(snapshot.extra || {}), aiGenerated: true, actorMatch: caption.actorMatch || null, templateId: caption.templateId || null, captionProfileId: caption.captionProfileId || null, captionProfileVersion: caption.captionProfileVersion || null };
    let scheduled;
    try {
      scheduled = await requestJson(`${BASE_URL}/schedules`, { operation: `Publisher ${requestedPlatform} Pending schedule creation`, method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ runAt, waitSec: 60, snapshot }) });
    } catch (error) {
      const existing = await requestJson(`${BASE_URL}/schedules`, { operation: 'Publisher schedule recovery read', retries: 1 });
      scheduled = Array.isArray(existing) ? existing.find(item => String(item?.snapshot?.extra?.larkBaseRecordId || '') === recordId) : null;
      if (!scheduled) throw error;
    }
    if (!scheduled?.id) throw new Error(scheduled.error || `Publisher rejected the ${requestedPlatform} Pending schedule.`);
    updateRecord(recordId, fieldValues({ status: 'Pending', origin: 'Lark Base', error: null, scheduleId: String(scheduled.id), title: snapshot.name, script: snapshot.extra.script, caption: snapshot.message, actor, tags, publishAt: publishAtText(runAt), platform: requestedPlatform, syncFrom: 'Lark Base', ...syncChange('Status', 'Processing', 'Pending') }));
    return { success: true, recordId, scheduleId: String(scheduled.id), status: 'Pending' };
  } catch (error) {
    const message = String(error?.message || error).slice(0, 1000);
    try { updateRecord(recordId, controlFieldValues({ status: 'Failed', origin: 'Lark Base', error: message, platform: requestedPlatform, syncFrom: 'Lark Base', ...syncChange('Status', 'Processing', 'Failed') })); } catch { /* preserve the original failure */ }
    return { success: false, recordId, status: 'Failed', error: message };
  } finally { if (videoPath) fs.rmSync(videoPath, { force: true }); }
}

function schedulePlatform(schedule) {
  const snapshot = schedule?.snapshot || {};
  const platforms = Array.isArray(snapshot.platforms) ? snapshot.platforms : snapshot.extra?.platforms;
  if (Array.isArray(platforms) && platforms.includes('facebook')) return 'Facebook';
  if (Array.isArray(platforms) && platforms.includes('tiktok')) return 'TikTok';
  if (snapshot.extra?.quickUploadPlatform === 'facebook') return 'Facebook';
  if (snapshot.extra?.quickUploadPlatform === 'tiktok') return 'TikTok';
  return '';
}

function isSyncableSchedule(schedule) {
  return Boolean(schedulePlatform(schedule));
}

function isQuickUploadSchedule(schedule) {
  const extra = schedule?.snapshot?.extra || {};
  return extra.quickUpload === true || ['tiktok', 'facebook'].includes(String(extra.quickUploadPlatform || '').toLowerCase());
}

function isScheduleBackfillCandidate(schedule, { since = 0, statusBackfillNeeded = false, linkedScheduleIds = new Set() } = {}) {
  if (!isSyncableSchedule(schedule)) return false;
  const status = String(schedule?.status || '').toLowerCase();
  if (!['pending', 'done', 'finished'].includes(status)) return false;
  const scheduleId = String(schedule?.id || '').trim();
  const linked = linkedScheduleIds instanceof Set ? linkedScheduleIds.has(scheduleId) : false;
  const isNewSinceCursor = Number(schedule?.id) > Number(since);
  const needsStatusBackfill = statusBackfillNeeded && isQuickUploadSchedule(schedule);
  const isUnlinkedPending = !linked && status === 'pending' && isQuickUploadSchedule(schedule);
  return isNewSinceCursor || needsStatusBackfill || isUnlinkedPending;
}

function scheduleStatusLabel(schedule) {
  const status = String(schedule?.status || '').toLowerCase();
  return ({ pending: 'Pending', running: 'Running', done: 'Finished', finished: 'Finished', stopped: 'Remove', failed: 'Failed' })[status] || '';
}

function baseStatus(record) {
  return cellText(record?.[readColumns.status]).trim();
}

function buildPendingScheduleSnapshot(record, mediaReference) {
  const recordId = String(record?.record_id || '').trim();
  const title = cellText(record?.[readColumns.title]).trim();
  const caption = cellText(record?.[readColumns.caption]).trim();
  const script = cellText(record?.[readColumns.script]).trim();
  if (!recordId || !title || !caption) throw new Error('Pending Base restore requires Record ID, Title and Caption.');
  return {
    name: title.slice(0, 100),
    account: null,
    message: caption.slice(0, 2200),
    messageHtml: '',
    images: [mediaReference],
    groups: [],
    mode: 'social',
    platforms: ['tiktok'],
    accountBindings: { tiktok: 'tiktok-chrome' },
    extra: {
      quickUpload: true,
      quickUploadPending: false,
      aiGenerated: false,
      larkBaseRecordId: recordId,
      quickUploadPlatform: 'tiktok',
      quickUploadNeedsManualTimeChange: false,
      script,
      actor: cellText(record?.[readColumns.actor]).trim(),
      tags: cellText(record?.[readColumns.tags]).trim().split(/\s+/).filter(Boolean),
      platforms: ['tiktok'],
      accountBindings: { tiktok: 'tiktok-chrome' },
    },
  };
}

function facebookPendingTarget(settings) {
  const configuredAccount = settings?.facebookAccount && typeof settings.facebookAccount === 'object' ? settings.facebookAccount : null;
  const accounts = Array.isArray(settings?.facebookAccounts) ? settings.facebookAccounts : [];
  const accountId = String(configuredAccount?.id || settings?.facebookAccountId || '').trim();
  const account = accounts.find(item => String(item?.id || '') === accountId) || configuredAccount;
  if (!accountId || !account) throw new Error('Publisher Facebook account is not configured for Lark Base sync.');
  if (account.windowConfigured === false) throw new Error('The configured Publisher Facebook Account Window is unavailable.');

  const selectedGroupIds = [...new Set((Array.isArray(settings?.facebookGroupIds) ? settings.facebookGroupIds : [])
    .map(value => String(value || '').trim()).filter(Boolean))];
  const availableGroups = Array.isArray(settings?.facebookGroups) ? settings.facebookGroups : [];
  const groupById = new Map(availableGroups.map(group => [String(group?.id || '').trim(), group]));
  const groups = selectedGroupIds.map(id => groupById.get(id)).filter(Boolean).map(group => ({
    id: String(group.id),
    gid: String(group.gid || ''),
    name: String(group.name || ''),
    url: String(group.url || ''),
  }));
  if (groups.length !== selectedGroupIds.length) throw new Error('A configured Facebook Group is no longer available for the selected account.');
  return {
    account: {
      id: accountId,
      name: String(account.name || ''),
      fbName: String(account.fbName || ''),
      email: String(account.email || ''),
    },
    groups,
  };
}

function buildFacebookPendingScheduleSnapshot(record, mediaReference, settings) {
  const recordId = String(record?.record_id || '').trim();
  const title = cellText(record?.[readColumns.title]).trim();
  const caption = cellText(record?.[readColumns.caption]).trim();
  const script = cellText(record?.[readColumns.script]).trim();
  if (!recordId || !title || !caption) throw new Error('Facebook Pending restore requires Record ID, Title and Caption.');
  const target = facebookPendingTarget(settings);
  return {
    name: title.slice(0, 100),
    account: target.account,
    message: caption.slice(0, 2200),
    messageHtml: '',
    images: [mediaReference],
    groups: target.groups,
    mode: 'group',
    extra: {
      quickUpload: true,
      quickUploadPending: false,
      aiGenerated: false,
      larkBaseRecordId: recordId,
      quickUploadPlatform: 'facebook',
      quickUploadNeedsManualTimeChange: false,
      accountId: target.account.id,
      script,
      actor: cellText(record?.[readColumns.actor]).trim(),
      tags: cellText(record?.[readColumns.tags]).trim().split(/\s+/).filter(Boolean),
    },
  };
}

function scheduleFields(schedule, settings = null, origin = AUTO_POST_SYSTEM_NAME, change = null) {
  const snapshot = schedule.snapshot || {};
  const extra = snapshot.extra || {};
  const actor = extra.actorMatch?.actorName || extra.actor || '';
  const status = scheduleStatusLabel(schedule) || 'Pending';
  const actorContact = extra.actorMatch?.status === 'matched' && extra.actorMatch.actorName && extra.actorMatch.actorWhatsApp
    ? `${extra.actorMatch.actorName} - ${extra.actorMatch.actorWhatsApp}`
    : 'PM kami untuk maklumat lanjut.';
  const caption = renderGeneratedCaption(snapshot.message, { templateBody: settings?.captionTemplate?.body || settings?.captionProfile?.templateBody, tags: extra.tags, actorContact });
  const platform = schedulePlatform(schedule) || 'TikTok';
  const normalizedOrigin = normalizeSyncOrigin(origin);
  const metadata = change || syncChanges(['title', 'caption', 'publishAt', 'platform'], {}, scheduleEditableSnapshot(schedule, settings));
  return fieldValues({ status, origin: normalizedOrigin, error: ['Failed', 'Stopped'].includes(status) ? String(schedule.error || '').slice(0, 1000) : null, scheduleId: String(schedule.id), title: String(snapshot.name || '').slice(0, 100), script: String(extra.script || ''), caption, actor, tags: tagsText(extra.tags), publishAt: publishAtText(schedule.runAt), platform, syncFrom: AUTO_POST_SYSTEM_NAME, ...metadata });
}

function scheduleEditableSnapshot(schedule, settings) {
  const snapshot = schedule?.snapshot || {};
  const extra = snapshot.extra || {};
  const caption = renderGeneratedCaption(snapshot.message, { templateBody: settings?.captionTemplate?.body || settings?.captionProfile?.templateBody, tags: extra.tags });
  const runAt = Number(schedule?.runAt);
  return {
    title: String(snapshot.name || '').trim(),
    caption: String(caption || '').trim(),
    publishAt: Number.isFinite(runAt) ? runAt : null,
    platform: schedulePlatform(schedule) || 'TikTok',
  };
}

function scheduleRecordNeedsRefresh(record, schedule, settings) {
  const expected = scheduleFields(schedule, settings, normalizeSyncOrigin(cellText(record?.[readColumns.origin])));
  const current = editableRecordSnapshot(record);
  const expectedEditable = scheduleEditableSnapshot(schedule, settings);
  const platform = schedulePlatform(schedule) || 'TikTok';
  const expectedSyncFrom = syncFromForDirection(SYNC_DIRECTION.AUTO_POST_TO_LARK_BASE);
  const status = scheduleStatusLabel(schedule) || 'Pending';
  const currentError = cellText(record?.[readColumns.error]).trim();
  const expectedError = ['Failed', 'Stopped'].includes(status) ? String(schedule?.error || '').slice(0, 1000) : '';
  return !sameEditableSnapshot(current, expectedEditable)
    || cellText(record?.[readColumns.script]) !== String(expected[fields.script] || '')
    || cellText(record?.[readColumns.tags]) !== String(expected[fields.tags] || '')
    || cellText(record?.[readColumns.actor]) !== String(expected[fields.actor] || '')
    || cellText(record?.[readColumns.status]) !== status
    || currentError !== expectedError
    || cellText(record?.[readColumns.scheduleId]) !== String(schedule?.id || '')
    || cellText(record?.[readColumns.platform]) !== platform
    || cellText(record?.[readColumns.syncFrom]) !== expectedSyncFrom;
}

async function normalizeScheduleCaption(schedule, settings) {
  const snapshot = schedule?.snapshot || {};
  const normalizedCaption = renderGeneratedCaption(snapshot.message, { templateBody: settings?.captionTemplate?.body || settings?.captionProfile?.templateBody, tags: snapshot.extra?.tags });
  if (!normalizedCaption || normalizedCaption === String(snapshot.message || '') || schedule.status !== 'pending') return schedule;
  const platform = schedulePlatform(schedule) || 'TikTok';
  const target = platform === 'Facebook'
    ? { platform: 'facebook', accountId: snapshot.account?.id || snapshot.extra?.accountId }
    : { platform: 'tiktok', accountKey: snapshot.accountBindings?.tiktok || snapshot.extra?.accountBindings?.tiktok || 'tiktok-chrome' };
  await requestJson(`${BASE_URL}/schedules/update-content`, { operation: 'Publisher schedule caption update', retries: 2, retryDelayMs: 1000, method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: schedule.id, title: snapshot.name || `${platform} Social Post`, message: normalizedCaption.slice(0, 2200), ...target }) });
  schedule.snapshot = { ...snapshot, message: normalizedCaption, extra: { ...(snapshot.extra || {}), quickUploadPending: false } };
  return schedule;
}

function scheduleTargetPayload(platform, snapshot, settings = null) {
  return platform === 'Facebook'
    ? { platform: 'facebook', accountId: snapshot.account?.id || snapshot.extra?.accountId || facebookPendingTarget(settings).account.id }
    : { platform: 'tiktok', accountKey: snapshot.accountBindings?.tiktok || snapshot.extra?.accountBindings?.tiktok || 'tiktok-chrome' };
}

// [RULE: lark-base.pending-bridge]
async function syncBaseEditToSchedule(record, schedule, changedFields, settings = null) {
  const current = editableRecordSnapshot(record);
  const snapshot = schedule.snapshot || {};
  const platform = schedulePlatform(schedule) || 'TikTok';
  const targetPlatform = current.platform || platform;
  const platformChanged = changedFields.includes('platform') && targetPlatform !== platform;
  if (platformChanged && !['TikTok', 'Facebook'].includes(targetPlatform)) throw new Error('Platform must be TikTok or Facebook.');
  if (changedFields.includes('publishAt') && (!Number.isFinite(current.publishAt) || current.publishAt <= Date.now())) {
    throw new Error('Publish At must be a valid future date and time.');
  }
  if (changedFields.includes('title') || changedFields.includes('caption') || platformChanged) {
    if (!current.title || !current.caption) throw new Error('Title and Caption are required to update the TikTok Pending schedule.');
    await requestJson(`${BASE_URL}/schedules/update-content`, {
      operation: 'Publisher TikTok schedule content update',
      retries: 2,
      retryDelayMs: 1000,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: schedule.id,
        title: current.title,
        message: current.caption,
        ...scheduleTargetPayload(targetPlatform, snapshot, settings),
      }),
    });
    const extra = { ...(snapshot.extra || {}), quickUploadPending: false, quickUploadPlatform: targetPlatform.toLowerCase() };
    const nextSnapshot = targetPlatform === 'Facebook'
      ? { ...snapshot, ...facebookPendingTarget(settings), mode: 'group', name: current.title, message: current.caption, messageHtml: '', extra: { ...extra, quickUploadPlatform: 'facebook' } }
      : { ...snapshot, mode: 'social', name: current.title, message: current.caption, messageHtml: '', platforms: ['tiktok'], accountBindings: { tiktok: snapshot.accountBindings?.tiktok || snapshot.extra?.accountBindings?.tiktok || 'tiktok-chrome' }, extra: { ...extra, platforms: ['tiktok'], accountBindings: { tiktok: snapshot.accountBindings?.tiktok || snapshot.extra?.accountBindings?.tiktok || 'tiktok-chrome' }, quickUploadPlatform: 'tiktok' } };
    schedule.snapshot = nextSnapshot;
  }
  if (changedFields.includes('publishAt')) {
    await requestJson(`${BASE_URL}/schedules/reschedule`, {
      operation: 'Publisher TikTok schedule time update',
      retries: 2,
      retryDelayMs: 1000,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: schedule.id, runAt: current.publishAt }),
    });
    schedule.runAt = current.publishAt;
  }
  return schedule;
}

async function uploadScheduleVideo(recordId, reference) {
  const relative = String(reference || '').replace(/^\/+/, '');
  if (!relative || !relative.startsWith('video/')) return false;
  const target = path.join(TEMP_ROOT, `lark-poll-${Date.now()}-${safeName(path.basename(relative))}`);
  const url = `${BASE_URL}/images/${relative.split('/').map(encodeURIComponent).join('/')}`;
  let buffer;
  let lastError;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Publisher media download failed (${response.status}).`);
      buffer = Buffer.from(await response.arrayBuffer());
      break;
    } catch (error) {
      lastError = error;
      if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)));
    }
  }
  if (!buffer) throw new Error(`Publisher media download failed: ${String(lastError?.message || lastError || 'unknown error')}`);
  if (buffer.length > MAX_VIDEO_BYTES) throw new Error(`Scheduled video exceeds the current ${MAX_VIDEO_MB} MB Base sync limit.`);
  fs.writeFileSync(target, buffer);
  try { runLark(larkArgs('+record-upload-attachment', ['--record-id', recordId, '--field-id', VIDEO_FIELD, '--file', target, '--format', 'json'])); }
  finally { fs.rmSync(target, { force: true }); }
  return true;
}

async function uploadBaseVideoForRestore(record, attachment) {
  const recordId = String(record?.record_id || '').trim();
  const fileToken = String(attachment?.file_token || '').trim();
  if (!recordId || !fileToken) throw new Error('Pending Base restore requires a valid Video attachment.');
  const filename = safeName(attachment?.name, 'lark-video.mp4');
  const target = path.join(TEMP_ROOT, `lark-restore-${Date.now()}-${filename}`);
  try {
    runLark(larkArgs('+record-download-attachment', ['--record-id', recordId, '--file-token', fileToken, '--output', target, '--overwrite', '--format', 'json']));
    const stat = fs.statSync(target);
    if (stat.size > MAX_VIDEO_BYTES) throw new Error(`Video exceeds the current ${MAX_VIDEO_MB} MB Publisher upload limit.`);
    const upload = await requestJson(`${BASE_URL}/upload`, {
      operation: 'Publisher Base restore video upload',
      retries: 2,
      retryDelayMs: 1500,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: filename,
        dataBase64: fs.readFileSync(target).toString('base64'),
        folder: 'video',
        idempotencyKey: `lark-restore-${recordId}-${fileToken}`,
      }),
    });
    const savedAs = String(upload?.savedAs || '').trim();
    if (!savedAs) throw new Error('Publisher did not return the restored video path.');
    return savedAs;
  } finally {
    fs.rmSync(target, { force: true });
  }
}

async function deletePublisherSchedule(scheduleId) {
  const id = String(scheduleId || '').trim();
  if (!id) return { success: true, skipped: true };
  return requestJson(`${BASE_URL}/schedules/delete`, {
    operation: 'Publisher schedule removal',
    retries: 2,
    retryDelayMs: 1000,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id }),
  });
}

async function restorePendingSchedule(record, settings) {
  const requestedPlatform = cellText(record?.[readColumns.platform]).trim() || 'TikTok';
  if (!['TikTok', 'Facebook'].includes(requestedPlatform)) throw new Error('Platform must be TikTok or Facebook.');
  const attachments = keepFirstVideoAttachment(record.record_id, Array.isArray(record.Video) ? record.Video : []);
  if (!attachments.length) throw new Error('Pending Base restore requires a Video attachment.');
  const mediaReference = await uploadBaseVideoForRestore(record, attachments[0]);
  const runAt = scheduleTime(settings, record?.[readColumns.publishAt]);
  const snapshot = requestedPlatform === 'Facebook'
    ? buildFacebookPendingScheduleSnapshot(record, mediaReference, settings)
    : buildPendingScheduleSnapshot(record, mediaReference);
  let scheduled;
  try {
    scheduled = await requestJson(`${BASE_URL}/schedules`, {
      operation: 'Publisher Pending schedule restore',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ runAt, waitSec: 60, snapshot }),
    });
  } catch (error) {
    const existing = await requestJson(`${BASE_URL}/schedules`, { operation: 'Publisher schedule restore recovery read', retries: 1 });
    scheduled = Array.isArray(existing)
      ? existing.find(item => String(item?.snapshot?.extra?.larkBaseRecordId || '') === String(record.record_id))
      : null;
    if (!scheduled) throw error;
  }
  if (!scheduled?.id) throw new Error(scheduled?.error || 'Publisher rejected the restored Pending schedule.');
  return {
    schedule: {
      ...scheduled,
      id: String(scheduled.id),
      runAt,
      status: 'pending',
      snapshot,
    },
    snapshot,
  };
}

const POLL_LOCK_MAX_AGE_MS = 10 * 60 * 1000;

function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === 'EPERM';
  }
}

function acquirePollLock(lock) {
  const lockData = JSON.stringify({ pid: process.pid, createdAt: new Date().toISOString() });
  try {
    fs.writeFileSync(lock, lockData, { flag: 'wx', encoding: 'utf8' });
    return true;
  } catch (error) {
    if (error?.code !== 'EEXIST') throw error;
  }
  let existing = null;
  let ageMs = Number.POSITIVE_INFINITY;
  try {
    const stat = fs.statSync(lock);
    ageMs = Date.now() - stat.mtimeMs;
    existing = JSON.parse(fs.readFileSync(lock, 'utf8'));
  } catch { /* malformed or unavailable locks are handled by age */ }
  const ownerAlive = isProcessAlive(Number(existing?.pid));
  const hasOwnerPid = Number.isInteger(Number(existing?.pid)) && Number(existing.pid) > 0;
  if (ownerAlive || (!hasOwnerPid && ageMs < POLL_LOCK_MAX_AGE_MS)) return false;
  try { fs.rmSync(lock, { force: true }); } catch { return false; }
  try {
    fs.writeFileSync(lock, lockData, { flag: 'wx', encoding: 'utf8' });
    return true;
  } catch { return false; }
}

async function poll() {
  assertConfig();
  ensureTemp();
  const lock = path.join(TEMP_ROOT, 'lark-base-tiktok-poll.lock');
  if (!acquirePollLock(lock)) return { success: true, skipped: true, reason: 'poll_already_running' };
  const stateFile = path.join(TEMP_ROOT, 'lark-base-tiktok-poll-state.json');
  try {
    const schedules = await requestJson(`${BASE_URL}/schedules`, { operation: 'Publisher schedule list', retries: 2 });
    const settings = await requestJson(`${BASE_URL}/settings/tiktok-post`, { operation: 'Publisher TikTok settings read', retries: 2 });
    let state = {};
    if (fs.existsSync(stateFile)) {
      try { state = JSON.parse(fs.readFileSync(stateFile, 'utf8')) || {}; } catch { state = {}; }
    }
    const since = Number(state.since || Date.now());
    const baselineReady = state.baseBaselineInitialized === true;
    const statusBackfillNeeded = state.scheduleStatusBackfill !== true;
    const baseSnapshots = state.baseRecords && typeof state.baseRecords === 'object' ? { ...state.baseRecords } : {};
    const linkedRecordSchedules = state.linkedRecordSchedules && typeof state.linkedRecordSchedules === 'object' ? { ...state.linkedRecordSchedules } : {};
    const baseStatuses = state.baseStatuses && typeof state.baseStatuses === 'object' ? { ...state.baseStatuses } : {};
    const records = recordList();
    for (const record of records) {
      if (Array.isArray(record.Video) && record.Video.length > 1) {
        record.Video = keepFirstVideoAttachment(record.record_id, record.Video);
      }
    }
    const schedulesById = new Map((Array.isArray(schedules) ? schedules : []).filter(isSyncableSchedule).map(schedule => [String(schedule.id), schedule]));
    const repairedScheduleIds = new Set();
    const recordsById = new Map(records.map(record => [String(record.record_id), record]));
    const knownBaseRecordIds = new Set([...Object.keys(baseSnapshots), ...Object.keys(linkedRecordSchedules)]);
    let removedLocal = 0;
    let restored = 0;
    let deletedByBase = 0;

    for (const [recordId, scheduleId] of Object.entries(linkedRecordSchedules)) {
      if (recordsById.has(recordId)) continue;
      const schedule = schedulesById.get(String(scheduleId));
      if (schedule) {
        await deletePublisherSchedule(schedule.id);
        schedulesById.delete(String(schedule.id));
        repairedScheduleIds.add(String(schedule.id));
        deletedByBase += 1;
      }
      delete linkedRecordSchedules[recordId];
      delete baseSnapshots[recordId];
      delete baseStatuses[recordId];
    }
    for (const schedule of Array.isArray(schedules) ? schedules : []) {
      const linkedRecordId = String(schedule?.snapshot?.extra?.larkBaseRecordId || '').trim();
      if (!linkedRecordId || recordsById.has(linkedRecordId) || !knownBaseRecordIds.has(linkedRecordId)) continue;
      await deletePublisherSchedule(schedule.id);
      schedulesById.delete(String(schedule.id));
      repairedScheduleIds.add(String(schedule.id));
      deletedByBase += 1;
      delete linkedRecordSchedules[linkedRecordId];
      delete baseSnapshots[linkedRecordId];
      delete baseStatuses[linkedRecordId];
    }
    for (const record of records) {
      const scheduleId = String(record[readColumns.scheduleId] || '').trim();
      let schedule = schedulesById.get(scheduleId);
      const currentBaseStatus = baseStatus(record);
      const previousBaseStatus = String(baseStatuses[record.record_id] || '').trim();
      const baseStatusChangedToPending = currentBaseStatus === 'Pending' && previousBaseStatus !== '' && previousBaseStatus !== 'Pending';
      if (!schedule) {
        if (currentBaseStatus === 'Pending' && scheduleId && baseStatusChangedToPending) {
          try {
            const restoredSchedule = await restorePendingSchedule(record, settings);
            schedule = restoredSchedule.schedule;
            schedulesById.set(String(schedule.id), schedule);
            updateRecord(record.record_id, controlFieldValues({ status: 'Pending', origin: 'Lark Base', error: null, scheduleId: String(schedule.id), publishAt: schedule.runAt, platform: schedulePlatform(schedule) || cellText(record[readColumns.platform]) || 'TikTok', syncFrom: 'Lark Base', ...syncChange('Status', previousBaseStatus || currentBaseStatus, 'Pending') }));
            linkedRecordSchedules[record.record_id] = String(schedule.id);
            baseSnapshots[record.record_id] = editableRecordSnapshot(record);
            baseStatuses[record.record_id] = 'Pending';
            repairedScheduleIds.add(String(schedule.id));
            restored += 1;
          } catch (error) {
            updateRecord(record.record_id, controlFieldValues({ status: 'Failed', origin: 'Lark Base', error: String(error?.message || error).slice(0, 1000), scheduleId, platform: cellText(record[readColumns.platform]) || 'TikTok', syncFrom: 'Lark Base', ...syncChange('Status', currentBaseStatus, 'Failed') }));
            baseStatuses[record.record_id] = 'Failed';
          }
          continue;
        }
        if (scheduleId && currentBaseStatus !== 'Remove') {
          const platform = cellText(record[readColumns.platform]) || 'TikTok';
          updateRecord(record.record_id, controlFieldValues({ status: 'Remove', origin: normalizeSyncOrigin(cellText(record[readColumns.origin])), error: null, scheduleId, platform, syncFrom: AUTO_POST_SYSTEM_NAME, ...syncChange('Status', currentBaseStatus, 'Remove') }));
          removedLocal += 1;
          baseStatuses[record.record_id] = 'Remove';
        }
        if (scheduleId) linkedRecordSchedules[record.record_id] = scheduleId;
        baseSnapshots[record.record_id] = editableRecordSnapshot(record);
        if (!baseStatuses[record.record_id]) baseStatuses[record.record_id] = currentBaseStatus;
        continue;
      }
      if (currentBaseStatus === 'Remove') {
        try {
          await deletePublisherSchedule(schedule.id);
          schedulesById.delete(scheduleId);
          repairedScheduleIds.add(scheduleId);
          updateRecord(record.record_id, controlFieldValues({ status: 'Remove', origin: normalizeSyncOrigin(cellText(record[readColumns.origin])), error: null, scheduleId, platform: schedulePlatform(schedule) || cellText(record[readColumns.platform]) || 'TikTok', syncFrom: 'Lark Base', ...syncChange('Status', previousBaseStatus || currentBaseStatus, 'Remove') }));
          removedLocal += 1;
          baseStatuses[record.record_id] = 'Remove';
        } catch (error) {
          updateRecord(record.record_id, controlFieldValues({ status: 'Remove', error: String(error?.message || error).slice(0, 1000), syncFrom: 'Lark Base', ...syncChange('Status', previousBaseStatus || currentBaseStatus, 'Remove') }));
          baseStatuses[record.record_id] = 'Remove';
        }
        linkedRecordSchedules[record.record_id] = scheduleId;
        baseSnapshots[record.record_id] = editableRecordSnapshot(record);
        continue;
      }
      const localStatus = String(schedule.status || '').toLowerCase();
      if (currentBaseStatus === 'Pending' && baseStatusChangedToPending && !['pending', 'running'].includes(localStatus)) {
        repairedScheduleIds.add(scheduleId);
        try {
          await deletePublisherSchedule(schedule.id);
          schedulesById.delete(scheduleId);
          const restoredSchedule = await restorePendingSchedule(record, settings);
          schedule = restoredSchedule.schedule;
          schedulesById.set(String(schedule.id), schedule);
          updateRecord(record.record_id, controlFieldValues({ status: 'Pending', origin: 'Lark Base', error: null, scheduleId: String(schedule.id), publishAt: schedule.runAt, platform: schedulePlatform(schedule) || cellText(record[readColumns.platform]) || 'TikTok', syncFrom: 'Lark Base', ...syncChange('Status', previousBaseStatus || currentBaseStatus, 'Pending') }));
          linkedRecordSchedules[record.record_id] = String(schedule.id);
          baseSnapshots[record.record_id] = editableRecordSnapshot(record);
          baseStatuses[record.record_id] = 'Pending';
          repairedScheduleIds.add(String(schedule.id));
          restored += 1;
        } catch (error) {
          updateRecord(record.record_id, controlFieldValues({ status: 'Failed', origin: 'Lark Base', error: String(error?.message || error).slice(0, 1000), scheduleId, platform: schedulePlatform(schedule) || cellText(record[readColumns.platform]) || 'TikTok', syncFrom: 'Lark Base', ...syncChange('Status', currentBaseStatus, 'Failed') }));
          baseStatuses[record.record_id] = 'Failed';
        }
        continue;
      }
      const previous = state.baseRecords?.[record.record_id];
      const current = editableRecordSnapshot(record);
      const currentSyncSnapshot = recordSyncSnapshot(record);
      const scheduleSyncState = scheduleSyncSnapshot(schedule, settings);
      const changedFields = baselineReady ? editableFieldsChanged(current, previous) : [];
      const baseEditChange = syncChanges(changedFields, previous, current);
      let baseEditSynced = false;
      let rowUpdated = false;
      let scheduleRefreshApplied = false;
      const editableSchedule = String(schedule.status || '').toLowerCase() === 'pending';
      let nextBaseStatus = currentBaseStatus;
      if (changedFields.length > 0 && editableSchedule) {
        try {
          await syncBaseEditToSchedule(record, schedule, changedFields, settings);
          updateRecord(record.record_id, controlFieldValues({
            status: 'Pending',
            origin: cellText(record[readColumns.origin]) || 'Lark Base',
            error: null,
            scheduleId: String(schedule.id),
            publishAt: schedule.runAt,
            platform: schedulePlatform(schedule) || 'TikTok',
            syncFrom: 'Lark Base',
            ...baseEditChange,
          }));
          baseEditSynced = true;
          rowUpdated = true;
          nextBaseStatus = 'Pending';
        } catch (error) {
          try {
            updateRecord(record.record_id, controlFieldValues({ status: 'Failed', origin: 'Lark Base', error: String(error?.message || error).slice(0, 1000), platform: schedulePlatform(schedule) || 'TikTok', syncFrom: 'Lark Base', ...syncChange('Status', currentBaseStatus, 'Failed') }));
            nextBaseStatus = 'Failed';
          } catch { /* preserve the original Base-to-Publisher failure */ }
        }
      } else if (changedFields.length > 0) {
        updateRecord(record.record_id, scheduleFields(schedule, settings, normalizeSyncOrigin(cellText(record[readColumns.origin])), syncChanges(syncSnapshotFields(currentSyncSnapshot, scheduleSyncState), currentSyncSnapshot, scheduleSyncState)));
        rowUpdated = true;
        scheduleRefreshApplied = true;
        baseSnapshots[record.record_id] = scheduleEditableSnapshot(schedule, settings);
        nextBaseStatus = scheduleStatusLabel(schedule) || 'Pending';
      } else {
        await normalizeScheduleCaption(schedule, settings);
        if (baselineReady && scheduleRecordNeedsRefresh(record, schedule, settings)) {
          const refreshedScheduleState = scheduleSyncSnapshot(schedule, settings);
          updateRecord(record.record_id, scheduleFields(schedule, settings, normalizeSyncOrigin(cellText(record[readColumns.origin])), syncChanges(syncSnapshotFields(currentSyncSnapshot, refreshedScheduleState), currentSyncSnapshot, refreshedScheduleState)));
          rowUpdated = true;
          scheduleRefreshApplied = true;
          baseSnapshots[record.record_id] = scheduleEditableSnapshot(schedule, settings);
          nextBaseStatus = scheduleStatusLabel(schedule) || 'Pending';
        }
      }
      if (scheduleNeedsVideo(record, schedule)) {
        await uploadScheduleVideo(record.record_id, schedule.snapshot.images[0]);
        rowUpdated = true;
      }
      if (rowUpdated && !baseEditSynced && !scheduleRecordNeedsRefresh(record, schedule, settings)) {
        updateRecord(record.record_id, controlFieldValues({ syncedAt: true }));
      }
      if (baseEditSynced) baseSnapshots[record.record_id] = current;
      else if (changedFields.length > 0) baseSnapshots[record.record_id] = previous || current;
      else if (!scheduleRefreshApplied) baseSnapshots[record.record_id] = current;
      linkedRecordSchedules[record.record_id] = scheduleId;
      baseStatuses[record.record_id] = nextBaseStatus;
      repairedScheduleIds.add(scheduleId);
    }
    const newBaseRecords = records.filter((record) => cellText(record['Sync Status']) === 'New' && !isAutoPostOrigin(record['Sync Origin']) && Array.isArray(record.Video) && record.Video.length > 0).slice(0, 3);
    const baseIngress = [];
    for (const record of newBaseRecords) baseIngress.push(await ingress({ record_id: record.record_id }));
    if (!baselineReady) {
      fs.writeFileSync(stateFile, JSON.stringify({ since, initializedAt: new Date().toISOString(), baseBaselineInitialized: true, scheduleStatusBackfill: true, baseRecords: baseSnapshots, baseStatuses, linkedRecordSchedules }), 'utf8');
      return { success: true, baseline: true, synced: 0, restored, removedLocal, deletedByBase, baseIngress };
    }
    const bySchedule = new Map(records.map((record) => [String(record[readColumns.scheduleId] || ''), record]).filter(([id]) => id));
    const candidates = (Array.isArray(schedules) ? schedules : []).filter(schedule => isScheduleBackfillCandidate(schedule, {
      since,
      statusBackfillNeeded,
      linkedScheduleIds: new Set(bySchedule.keys()),
    }));
    let synced = 0;
    let failed = 0;
    for (const schedule of candidates) {
      const scheduleId = String(schedule.id);
      if (repairedScheduleIds.has(scheduleId)) continue;
      let record = bySchedule.get(scheduleId);
      let recordId = record?.record_id;
      try {
        if (!recordId) {
          const reusable = records.find((item) => !item[readColumns.scheduleId] && !item[readColumns.title] && (!item.Video || item.Video.length === 0));
          recordId = reusable?.record_id || createRecord(scheduleFields(schedule));
          record = reusable || { record_id: recordId, Video: [] };
        }
        await normalizeScheduleCaption(schedule, settings);
        updateRecord(recordId, scheduleFields(schedule, settings));
        if (scheduleNeedsVideo(record, schedule)) await uploadScheduleVideo(recordId, schedule.snapshot.images[0]);
        baseSnapshots[recordId] = scheduleEditableSnapshot(schedule, settings);
        linkedRecordSchedules[recordId] = String(schedule.id);
        baseStatuses[recordId] = scheduleStatusLabel(schedule) || 'Pending';
        synced += 1;
      } catch (error) {
        failed += 1;
        if (recordId) {
          try {
            const origin = normalizeSyncOrigin(cellText(record?.[readColumns.origin]));
            const platform = schedulePlatform(schedule) || 'TikTok';
            updateRecord(recordId, controlFieldValues({ status: 'Failed', origin, error: String(error?.message || error).slice(0, 1000), scheduleId, publishAt: schedule.runAt, platform, syncFrom: AUTO_POST_SYSTEM_NAME, ...syncChange('Status', '', 'Failed') }));
          } catch { /* preserve the original schedule sync failure */ }
        }
      }
    }
    fs.writeFileSync(stateFile, JSON.stringify({ since: Date.now(), lastRunAt: new Date().toISOString(), baseBaselineInitialized: true, scheduleStatusBackfill: true, baseRecords: baseSnapshots, baseStatuses, linkedRecordSchedules }), 'utf8');
    return { success: true, synced, failed, restored, removedLocal, deletedByBase, candidates: candidates.length, baseIngress };
  } finally { fs.rmSync(lock, { force: true }); }
}

async function main() {
  const command = process.argv[2];
  if (command === 'ingress') return ingress(JSON.parse(Buffer.from(process.argv[3] || '', 'base64').toString('utf8')));
  if (command === 'poll') return poll();
  throw new Error('Usage: lark-base-tiktok-bridge.js <ingress|poll> [base64-payload]');
}

if (require.main === module) {
  main().then((result) => process.stdout.write(`${JSON.stringify(result)}\n`)).catch((error) => process.stdout.write(`${JSON.stringify({ success: false, status: 'Failed', error: String(error?.message || error).slice(0, 1000) })}\n`));
}

module.exports = { requestJson, requestCaptionJob, findRecordId, fieldValues, controlFieldValues, AUTO_POST_SYSTEM_NAME, SYNC_DIRECTION, normalizeSyncOrigin, syncDetailForOrigin, syncDetailForDirection, syncFromForDirection, syncValueText, syncChange, syncChanges, acquirePollLock, MAX_VIDEO_MB, MAX_VIDEO_BYTES, scheduleNeedsVideo, editableRecordSnapshot, editableFieldsChanged, recordSyncSnapshot, scheduleSyncSnapshot, syncSnapshotFields, sameEditableSnapshot, syncBaseEditToSchedule, schedulePlatform, scheduleStatusLabel, isQuickUploadSchedule, isScheduleBackfillCandidate, isSyncableSchedule, scheduleTime, buildPendingScheduleSnapshot, buildFacebookPendingScheduleSnapshot, facebookPendingTarget, baseStatus };
