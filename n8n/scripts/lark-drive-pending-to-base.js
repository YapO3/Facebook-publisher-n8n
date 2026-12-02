'use strict';

// [RULE: lark-drive.pending-to-base]

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = process.env.N8N_PROJECT_ROOT || path.resolve(__dirname, '..');
const TEMP_ROOT = path.join(ROOT, 'temp', 'pending-drive-to-base');
const LOCK_PATH = path.join(ROOT, 'temp', 'pending-drive-to-base.lock');
const MAX_BATCH_SIZE = 200;

const FIELD_NAMES = Object.freeze({
  id: 'ID',
  theme: 'THEME',
  motorModel: 'MOTOR MODEL',
  sa: 'SA',
  title: 'TITLE',
  editedDate: 'EDITED DATE',
  driveLink: 'DRIVE LINK',
  video: 'VIDEO',
  thumbnail: 'THUMBNAIL',
  status: 'STATUS',
});

function requiredEnv(name) {
  const value = String(process.env[name] || '').trim();
  if (!value) throw new Error(`${name} is not configured.`);
  return value;
}

function runLark(args) {
  const command = process.platform === 'win32' ? (process.env.ComSpec || 'cmd.exe') : 'lark-cli';
  const commandArgs = process.platform === 'win32'
    ? ['/d', '/s', '/c', ['lark-cli.cmd', ...args].map((value) => {
      const text = String(value);
      return /[\s"]/.test(text) ? `"${text.replace(/"/g, '\\"')}"` : text;
    }).join(' ')]
    : args;

  let output;
  try {
    output = execFileSync(command, commandArgs, {
      cwd: ROOT,
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
      windowsHide: true,
    });
  } catch (error) {
    const stderr = String(error?.stderr || '').trim();
    throw new Error(stderr || 'Lark CLI command failed.');
  }

  let response;
  try {
    response = JSON.parse(output);
  } catch {
    throw new Error('Lark CLI returned an unreadable JSON response.');
  }
  if (response?.ok !== true) {
    throw new Error(response?.error?.message || 'Lark CLI returned an error.');
  }
  return response;
}

function parseFilename(filename) {
  const basename = path.basename(String(filename || '').trim());
  if (!/\.mp4$/i.test(basename)) return { error: 'Only .mp4 files are accepted.' };

  const stem = basename.slice(0, -4).trim();
  const parts = stem.split('_').map((part) => part.trim());
  if (parts.length !== 4 || parts.some((part) => !part)) {
    return { error: 'Expected THEME_MOTOR MODEL_SA_TITLE.mp4 with exactly four non-empty sections.' };
  }

  return {
    theme: parts[0].toUpperCase(),
    motorModel: parts[1],
    sa: parts[2],
    title: parts[3],
  };
}

function normalizeLink(value) {
  if (Array.isArray(value)) return normalizeLink(value[0]);
  if (value && typeof value === 'object') return normalizeLink(value.text || value.url || value.link || '');
  const text = String(value || '').trim();
  const markdown = text.match(/^\[[^\]]*\]\((https?:\/\/[^)]+)\)$/i);
  return markdown ? markdown[1] : text;
}

function driveTokenFromLink(value) {
  const link = normalizeLink(value);
  if (!link) return '';
  try {
    const url = new URL(link);
    const segments = url.pathname.split('/').filter(Boolean);
    return segments.at(-1) || link;
  } catch {
    return link;
  }
}

function configFromEnvironment() {
  return {
    folderToken: requiredEnv('N8N_LARK_PENDING_DRIVE_FOLDER_TOKEN'),
    baseToken: requiredEnv('N8N_LARK_PENDING_BASE_TOKEN'),
    tableId: requiredEnv('N8N_LARK_PENDING_TABLE_ID'),
    setStatus: String(process.env.N8N_LARK_PENDING_SET_STATUS || 'true').toLowerCase() !== 'false',
  };
}

function malaysiaDateStamp(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kuala_Lumpur',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.filter((part) => part.type !== 'literal').map((part) => [part.type, part.value]));
  return `${values.year}${values.month}${values.day}`;
}

function pendingUploadDate(file) {
  const raw = file?.created_time ?? file?.createdTime ?? file?.create_time ?? '';
  const numeric = Number(raw);
  if (!Number.isFinite(numeric) || numeric <= 0) return '';
  const date = new Date(numeric > 1e12 ? numeric : numeric * 1000);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kuala_Lumpur',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.filter((part) => part.type !== 'literal').map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day} ${values.hour}:${values.minute}`;
}

function nextRecordId(records, date = new Date()) {
  const stamp = malaysiaDateStamp(date);
  const prefix = `RHM_${stamp}_`;
  let max = 0;
  for (const record of records) {
    const id = normalizeLink(record[FIELD_NAMES.id]);
    const match = id.match(new RegExp(`^${prefix}(\\d+)$`, 'i'));
    if (match) max = Math.max(max, Number(match[1]));
  }
  return `${prefix}${String(max + 1).padStart(3, '0')}`;
}

function fieldSchema(config) {
  const response = runLark([
    'base', '+field-list',
    '--base-token', config.baseToken,
    '--table-id', config.tableId,
    '--format', 'json',
    '--as', 'user',
  ]);
  const fields = Array.isArray(response.data?.fields) ? response.data.fields : [];
  const byName = new Map(fields.map((field) => [String(field.name || '').trim().toUpperCase(), field]));
  const resolved = {};
  for (const [key, name] of Object.entries(FIELD_NAMES)) {
    if (!config.setStatus && key === 'status') continue;
    const field = byName.get(name);
    if (!field) throw new Error(`Required Base field is missing: ${name}.`);
    resolved[key] = field;
  }
  if (resolved.theme.type !== 'select') throw new Error('THEME must be a single-select field.');
  if (resolved.theme.multiple === true) throw new Error('THEME must allow only one option.');
  if (!['text', 'select'].includes(resolved.sa.type)) throw new Error('SA must be a text or single-select field.');
  if (resolved.sa.type === 'select' && resolved.sa.multiple === true) throw new Error('SA must allow only one option.');
  if (resolved.id.type !== 'text') throw new Error('ID must be a text field.');
  if (resolved.editedDate.type !== 'datetime') throw new Error('EDITED DATE must be a datetime field.');
  if (resolved.video.type !== 'attachment') throw new Error('VIDEO must be an attachment field.');
  if (resolved.thumbnail.type !== 'attachment') throw new Error('THUMBNAIL must be an attachment field.');
  const tableResponse = runLark([
    'base', '+table-get',
    '--base-token', config.baseToken,
    '--table-id', config.tableId,
    '--format', 'json',
    '--as', 'user',
  ]);
  if (tableResponse.data?.table?.primary_field && tableResponse.data.table.primary_field !== resolved.id.id) {
    throw new Error('ID must remain the primary Base field.');
  }
  return resolved;
}

function resolveSelectOptionName(field, value) {
  const key = String(value || '').trim().toLocaleUpperCase();
  if (!key) return '';
  const option = (Array.isArray(field?.options) ? field.options : [])
    .find((candidate) => String(candidate?.name || '').trim().toLocaleUpperCase() === key);
  return String(option?.name || '').trim();
}

function listDriveFiles(folderToken) {
  const files = [];
  let pageToken = '';
  do {
    const args = [
      'drive', 'files', 'list',
      '--folder-token', folderToken,
      '--page-size', '200',
      '--format', 'json',
    ];
    if (pageToken) args.push('--page-token', pageToken);
    const response = runLark(args);
    const data = response.data || {};
    files.push(...(Array.isArray(data.files) ? data.files : []));
    if (!data.has_more) break;
    const next = String(data.next_page_token || '').trim();
    if (!next || next === pageToken) throw new Error('Drive pagination returned no usable next_page_token.');
    pageToken = next;
  } while (true);
  return files;
}

function listBaseRecords(config) {
  const records = [];
  let offset = 0;
  do {
    const response = runLark([
      'base', '+record-list',
      '--base-token', config.baseToken,
      '--table-id', config.tableId,
      '--format', 'json',
      '--limit', String(MAX_BATCH_SIZE),
      '--offset', String(offset),
      '--as', 'user',
    ]);
    const data = response.data || {};
    const rows = Array.isArray(data.data) ? data.data : [];
    const fieldNames = Array.isArray(data.fields) ? data.fields : [];
    const recordIds = Array.isArray(data.record_id_list) ? data.record_id_list : [];
    const page = rows.map((row, index) => {
      if (!Array.isArray(row)) return row;
      const record = { record_id: recordIds[index] || '' };
      fieldNames.forEach((fieldName, fieldIndex) => { record[fieldName] = row[fieldIndex] ?? null; });
      return record;
    });
    records.push(...page);
    if (!data.has_more) break;
    const nextOffset = Number.isInteger(data.next_offset) ? data.next_offset : offset + page.length;
    if (nextOffset <= offset) throw new Error('Base pagination returned no usable next_offset.');
    offset = nextOffset;
  } while (true);
  return records;
}

function ensureTempRoot() {
  fs.mkdirSync(TEMP_ROOT, { recursive: true });
}

function acquireLock() {
  ensureTempRoot();
  try {
    const fd = fs.openSync(LOCK_PATH, 'wx');
    fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }), 'utf8');
    return fd;
  } catch (error) {
    if (error?.code !== 'EEXIST') throw error;
    try {
      const age = Date.now() - fs.statSync(LOCK_PATH).mtimeMs;
      if (age > 15 * 60 * 1000) {
        fs.rmSync(LOCK_PATH, { force: true });
        const fd = fs.openSync(LOCK_PATH, 'wx');
        fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }), 'utf8');
        return fd;
      }
    } catch (staleError) {
      if (staleError?.code !== 'ENOENT') throw staleError;
    }
    return null;
  }
}

function releaseLock(fd) {
  if (fd === null || fd === undefined) return;
  try { fs.closeSync(fd); } finally { fs.rmSync(LOCK_PATH, { force: true }); }
}

function writeJsonFile(value, filename) {
  const file = path.join(TEMP_ROOT, filename);
  fs.writeFileSync(file, JSON.stringify(value), 'utf8');
  return file;
}

function findRecordId(value) {
  if (!value || typeof value !== 'object') return '';
  if (typeof value.record_id === 'string') return value.record_id;
  if (typeof value.recordId === 'string') return value.recordId;
  for (const child of Object.values(value)) {
    const found = findRecordId(child);
    if (found) return found;
  }
  return '';
}

function createRecord(config, values) {
  const filename = `create-${process.pid}-${Date.now()}.json`;
  const file = writeJsonFile({ create_records: [values] }, filename);
  try {
    const response = runLark([
      'base', '+record-batch-create',
      '--base-token', config.baseToken,
      '--table-id', config.tableId,
      '--json', `@${file}`,
      '--format', 'json',
      '--as', 'user',
    ]);
    const recordId = findRecordId(response);
    if (recordId) return recordId;
    const records = listBaseRecords(config);
    const created = records.find((record) => normalizeLink(record[FIELD_NAMES.driveLink]) === normalizeLink(values[config.schema.driveLink.id]));
    if (created?.record_id) return created.record_id;
    throw new Error('Lark Base did not return the new record ID.');
  } finally {
    fs.rmSync(file, { force: true });
  }
}

function updateRecord(config, recordId, values) {
  const filename = `update-${process.pid}-${Date.now()}.json`;
  const file = writeJsonFile({ update_records: { [recordId]: values } }, filename);
  try {
    return runLark([
      'base', '+record-batch-update',
      '--base-token', config.baseToken,
      '--table-id', config.tableId,
      '--json', `@${file}`,
      '--format', 'json',
      '--as', 'user',
    ]);
  } finally {
    fs.rmSync(file, { force: true });
  }
}

function hasAttachments(value) {
  if (Array.isArray(value)) return value.length > 0;
  return Boolean(value && typeof value === 'object');
}

function buildFinalFilename(title) {
  const normalized = String(title || '').trim();
  if (!normalized) throw new Error('TITLE must be non-empty before renaming the Drive file.');
  return `${normalized}.mp4`;
}

function renameDriveFile(fileToken, title) {
  return runLark([
    'drive', '+update-title',
    '--token', String(fileToken),
    '--type', 'file',
    '--title', buildFinalFilename(title),
    '--as', 'user',
  ]);
}

function verifyBaseAttachments(config, recordId, schema) {
  const record = listBaseRecords(config).find((candidate) => candidate.record_id === recordId);
  if (!record) throw new Error(`Lark Base record ${recordId} was not found after attachment upload.`);
  if (!hasAttachments(record[schema.video.name || FIELD_NAMES.video])) {
    throw new Error(`Lark Base VIDEO attachment is not available for record ${recordId}.`);
  }
  if (!hasAttachments(record[schema.thumbnail.name || FIELD_NAMES.thumbnail])) {
    throw new Error(`Lark Base THUMBNAIL attachment is not available for record ${recordId}.`);
  }
  return record;
}

function safeFilename(value, fallback) {
  const sanitized = String(value || fallback).replace(/[^a-zA-Z0-9._-]+/g, '_');
  return sanitized || fallback;
}

function downloadVideo(config, file, runDir) {
  const filename = safeFilename(`${file.token}-${file.name}`, `${file.token}.mp4`);
  const relativePath = path.relative(ROOT, path.join(runDir, filename));
  runLark([
    'drive', '+download',
    '--file-token', String(file.token),
    '--output', relativePath,
    '--overwrite',
    '--format', 'json',
  ]);
  return path.join(ROOT, relativePath);
}

function generateThumbnail(videoPath, thumbnailPath) {
  const ffmpeg = String(process.env.FFMPEG_PATH || 'ffmpeg').trim() || 'ffmpeg';
  try {
    execFileSync(ffmpeg, [
      '-y',
      '-i', videoPath,
      '-frames:v', '1',
      '-vf', 'scale=640:-2',
      '-q:v', '2',
      thumbnailPath,
    ], { cwd: ROOT, stdio: 'ignore', windowsHide: true });
  } catch {
    throw new Error('FFmpeg could not generate the video thumbnail.');
  }
  if (!fs.existsSync(thumbnailPath) || fs.statSync(thumbnailPath).size === 0) {
    throw new Error('FFmpeg returned no thumbnail file.');
  }
}

function uploadAttachment(config, recordId, fieldId, filePath) {
  return runLark([
    'base', '+record-upload-attachment',
    '--base-token', config.baseToken,
    '--table-id', config.tableId,
    '--record-id', recordId,
    '--field-id', fieldId,
    '--file', path.relative(ROOT, filePath),
    '--format', 'json',
    '--as', 'user',
  ]);
}

function processCandidate(config, schema, candidate, existingRecord) {
  const runDir = path.join(TEMP_ROOT, `run-${process.pid}-${Date.now()}`);
  fs.mkdirSync(runDir, { recursive: true });
  let videoPath = '';
  let thumbnailPath = '';
  const existingId = existingRecord?.record_id || '';
  const recordId = existingId || createRecord({ ...config, schema }, candidate.values);
  try {
    if (!existingId && !recordId) throw new Error('Base record ID is missing after create.');
    if (existingId && !existingRecord?.[FIELD_NAMES.id]) {
      updateRecord(config, recordId, { [schema.id.id]: candidate.file.token });
    }
    if (existingId && !existingRecord?.[FIELD_NAMES.editedDate]) {
      updateRecord(config, recordId, { [schema.editedDate.id]: candidate.values[schema.editedDate.id] });
    }
    videoPath = downloadVideo(config, candidate.file, runDir);
    if (!hasAttachments(existingRecord?.[FIELD_NAMES.video])) {
      uploadAttachment(config, recordId, schema.video.id, videoPath);
    }
    if (!hasAttachments(existingRecord?.[FIELD_NAMES.thumbnail])) {
      thumbnailPath = path.join(runDir, `${safeFilename(candidate.file.token, 'video')}.jpg`);
      generateThumbnail(videoPath, thumbnailPath);
      uploadAttachment(config, recordId, schema.thumbnail.id, thumbnailPath);
    }
    verifyBaseAttachments(config, recordId, schema);
    const renamedTo = buildFinalFilename(candidate.values[schema.title.id]);
    renameDriveFile(candidate.file.token, candidate.values[schema.title.id]);
    return { name: candidate.name, recordId, created: !existingId, renamed: true, renamedTo };
  } finally {
    fs.rmSync(runDir, { recursive: true, force: true });
  }
}

function buildValues(file, parsed, schema, setStatus, recordId) {
  const values = {
    [schema.id.id]: recordId,
    [schema.theme.id]: [parsed.theme],
    [schema.motorModel.id]: parsed.motorModel,
    [schema.sa.id]: schema.sa.type === 'select' ? [parsed.sa] : parsed.sa,
    [schema.title.id]: parsed.title,
    [schema.editedDate.id]: pendingUploadDate(file),
    [schema.driveLink.id]: String(file.url || '').trim(),
  };
  if (setStatus) values[schema.status.id] = ['PENDING'];
  return values;
}

function syncPendingFiles({ dryRun = false } = {}) {
  const config = configFromEnvironment();
  const lock = acquireLock();
  if (lock === null) return { success: true, mode: dryRun ? 'dry-run' : 'sync', skipped: [], created: [], locked: true };

  try {
    const schema = fieldSchema(config);
    const driveFiles = listDriveFiles(config.folderToken);
    const records = listBaseRecords(config);
    const allowedThemes = new Set((schema.theme.options || []).map((option) => String(option.name || '').trim().toUpperCase()));
    const existingByKey = new Map(records.map((record) => [driveTokenFromLink(record[FIELD_NAMES.driveLink]), record]).filter(([key]) => key));
    const seenKeys = new Set();
    const skipped = [];
    const candidates = [];
    const recoveries = [];
    let nextId = nextRecordId(records);

    for (const file of driveFiles) {
      const name = String(file.name || '').trim();
      if (file.type !== 'file') {
        skipped.push({ name, reason: 'Not a file.' });
        continue;
      }
      const parsed = parseFilename(name);
      if (parsed.error) {
        skipped.push({ name, reason: parsed.error });
        continue;
      }
      if (!allowedThemes.has(parsed.theme)) {
        skipped.push({ name, reason: `THEME option is not configured in Base: ${parsed.theme}.` });
        continue;
      }
      if (schema.sa.type === 'select') {
        const canonicalSa = resolveSelectOptionName(schema.sa, parsed.sa);
        if (!canonicalSa) {
          skipped.push({ name, reason: `SA option is not configured in Base: ${parsed.sa}.` });
          continue;
        }
        parsed.sa = canonicalSa;
      }
      if (!pendingUploadDate(file)) {
        skipped.push({ name, reason: 'Drive file has no valid created_time upload date.' });
        continue;
      }
      const link = String(file.url || '').trim();
      if (!link) {
        skipped.push({ name, reason: 'Drive file has no URL.' });
        continue;
      }
      const key = driveTokenFromLink(file.token || link);
      if (seenKeys.has(key)) {
        skipped.push({ name, reason: 'Duplicate Drive file in the current scan.' });
        continue;
      }
      seenKeys.add(key);
      const existingRecord = existingByKey.get(key);
      const candidateId = nextId;
      nextId = nextRecordId([...records, ...candidates.map((item) => ({ [FIELD_NAMES.id]: item.id }))]);
      const candidate = { id: candidateId, name, file, values: buildValues(file, parsed, schema, config.setStatus, candidateId) };
      if (existingRecord) recoveries.push({ candidate, existingRecord });
      else candidates.push(candidate);
    }

    const created = [];
    const recovered = [];
    const errors = [];
    if (!dryRun) {
      for (const candidate of candidates) {
        try { created.push(processCandidate(config, schema, candidate, null)); }
        catch (error) { errors.push({ name: candidate.name, reason: String(error.message || error) }); }
      }
      for (const recovery of recoveries) {
        try { recovered.push(processCandidate(config, schema, recovery.candidate, recovery.existingRecord)); }
        catch (error) { errors.push({ name: recovery.candidate.name, reason: String(error.message || error) }); }
      }
    }
    return {
      success: errors.length === 0,
      mode: dryRun ? 'dry-run' : 'sync',
      locked: false,
      filesSeen: driveFiles.length,
      candidates: candidates.length,
      created,
      recoveries: recoveries.length,
      recovered,
      skipped,
      errors,
      statusApplied: config.setStatus,
    };
  } finally {
    releaseLock(lock);
  }
}

function main() {
  const dryRun = process.argv.includes('--dry-run');
  try {
    process.stdout.write(`${JSON.stringify(syncPendingFiles({ dryRun }))}\n`);
  } catch (error) {
    process.stdout.write(`${JSON.stringify({ success: false, error: String(error.message || error) })}\n`);
    process.exitCode = 1;
  }
}

if (require.main === module) main();

module.exports = {
  FIELD_NAMES,
  buildValues,
  buildFinalFilename,
  pendingUploadDate,
  driveTokenFromLink,
  nextRecordId,
  normalizeLink,
  parseFilename,
  resolveSelectOptionName,
  syncPendingFiles,
};
