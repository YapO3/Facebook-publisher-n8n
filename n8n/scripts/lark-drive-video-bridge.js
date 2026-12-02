'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

// [RULE: lark-drive.base-video-intake]
// Keep Drive discovery, Base idempotency, media validation and folder routing in a testable script.
const ROOT = process.env.N8N_PROJECT_ROOT || path.resolve(__dirname, '..');
const TEMP_ROOT = path.join(ROOT, 'temp', 'drive-video');
const LARK_HOST = String(process.env.N8N_DRIVE_LARK_HOST || 'https://sjpuh3sxr622.jp.larksuite.com').replace(/\/$/, '');
const PUBLISHER_URL = String(process.env.N8N_DRIVE_PUBLISHER_URL || 'http://127.0.0.1:3011').replace(/\/$/, '');
const DRIVE_PROCESS_MODE = String(process.env.N8N_DRIVE_PROCESS_MODE || 'move-only').trim().toLowerCase();
const ALLOWED_EXTENSIONS = new Set(['.mp4', '.mov', '.m4v', '.webm']);
const THEMES = new Set([
  'COMPANY', 'PERSONAL', 'REVIEW', 'TOFU', 'TESTIMONY',
  'CONVERSION', 'ACCESSORIES', 'EDUCATIONAL', 'COMPARISON', 'BEAUTY SHOT',
]);

const { requestJson, requestCaptionJob, MAX_VIDEO_BYTES } = require('./lark-base-tiktok-bridge');

const FIELD_NAMES = Object.freeze({
  title: 'TITLE',
  driveLink: 'DRIVE LINK',
  folder: 'FOLDER',
  folderPath: 'FOLDER PATH',
  status: 'STATUS',
  theme: 'THEME',
  explanation: 'EXPLANATION',
  motorModel: 'MOTOR MODEL',
  driveFileToken: 'DRIVE FILE TOKEN',
  sourceHash: 'SOURCE HASH',
  automationStatus: 'AUTOMATION STATUS',
  lastError: 'LAST ERROR',
  caption: 'CAPTION',
  script: 'SCRIPT',
  tags: 'TAGS',
  actor: 'ACTOR',
  aiConfidence: 'AI CONFIDENCE',
  processedAt: 'PROCESSED AT',
});

const FOLDER_KEYS = Object.freeze({
  PENDING: 'pending',
  'COMPANY ACCOUNT': 'company',
  'PERSONAL ACCOUNT': 'personal',
  REVIEW: 'review',
  TOFU: 'tofu',
  CONVERSION: 'conversion',
  TESTIMONY: 'testimony',
  ACCESSORIES: 'accessories',
  EDUCATIONAL: 'educational',
  COMPARISON: 'comparison',
  'BEAUTY SHOT': 'beautyShot',
  POSTED: 'posted',
});

const FOLDER_ENV_KEYS = Object.freeze({
  PENDING: 'PENDING',
  'COMPANY ACCOUNT': 'COMPANY',
  'PERSONAL ACCOUNT': 'PERSONAL',
  REVIEW: 'REVIEW',
  TOFU: 'TOFU',
  CONVERSION: 'CONVERSION',
  TESTIMONY: 'TESTIMONY',
  ACCESSORIES: 'ACCESSORIES',
  EDUCATIONAL: 'EDUCATIONAL',
  COMPARISON: 'COMPARISON',
  'BEAUTY SHOT': 'BEAUTY_SHOT',
  POSTED: 'POSTED',
});

const THEME_FOLDER_NAME = Object.freeze({
  COMPANY: 'COMPANY ACCOUNT',
  PERSONAL: 'PERSONAL ACCOUNT',
  REVIEW: 'REVIEW',
  TOFU: 'TOFU',
  CONVERSION: 'CONVERSION',
  TESTIMONY: 'TESTIMONY',
  ACCESSORIES: 'ACCESSORIES',
  EDUCATIONAL: 'EDUCATIONAL',
  COMPARISON: 'COMPARISON',
  'BEAUTY SHOT': 'BEAUTY SHOT',
});

function requireEnv(name) {
  const value = String(process.env[name] || '').trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function getConfig() {
  const missing = [];
  const read = (name) => {
    const value = String(process.env[name] || '').trim();
    if (!value) missing.push(name);
    return value;
  };
  const baseToken = read('N8N_DRIVE_BASE_TOKEN');
  const tableId = read('N8N_DRIVE_TABLE_ID');
  const rootFolderToken = read('N8N_DRIVE_ROOT_FOLDER_TOKEN');
  const folderTokens = Object.fromEntries(Object.keys(FOLDER_KEYS).map((folder) => [folder, read(`N8N_DRIVE_${FOLDER_ENV_KEYS[folder]}_FOLDER_TOKEN`)]));
  const fieldIds = {
    title: read('N8N_DRIVE_TITLE_FIELD_ID'),
    driveLink: read('N8N_DRIVE_LINK_FIELD_ID'),
    folder: read('N8N_DRIVE_FOLDER_FIELD_ID'),
    folderPath: read('N8N_DRIVE_FOLDER_PATH_FIELD_ID'),
    status: read('N8N_DRIVE_STATUS_FIELD_ID'),
    theme: read('N8N_DRIVE_THEME_FIELD_ID'),
    explanation: read('N8N_DRIVE_EXPLANATION_FIELD_ID'),
    motorModel: read('N8N_DRIVE_MOTOR_MODEL_FIELD_ID'),
    driveFileToken: read('N8N_DRIVE_FILE_TOKEN_FIELD_ID'),
    sourceHash: read('N8N_DRIVE_SOURCE_HASH_FIELD_ID'),
    automationStatus: read('N8N_DRIVE_AUTOMATION_STATUS_FIELD_ID'),
    lastError: read('N8N_DRIVE_LAST_ERROR_FIELD_ID'),
    caption: read('N8N_DRIVE_CAPTION_FIELD_ID'),
    script: read('N8N_DRIVE_SCRIPT_FIELD_ID'),
    tags: read('N8N_DRIVE_TAGS_FIELD_ID'),
    actor: read('N8N_DRIVE_ACTOR_FIELD_ID'),
    aiConfidence: read('N8N_DRIVE_AI_CONFIDENCE_FIELD_ID'),
    processedAt: read('N8N_DRIVE_PROCESSED_AT_FIELD_ID'),
  };
  if (missing.length) throw new Error(`Drive/Base bridge configuration is incomplete: ${[...new Set(missing)].join(', ')}`);
  return { baseToken, tableId, rootFolderToken, folderTokens, fieldIds };
}

function ensureTemp() {
  fs.mkdirSync(TEMP_ROOT, { recursive: true });
}

function safeName(value, fallback = 'video.mp4') {
  const name = path.basename(String(value || fallback)).replace(/[^a-zA-Z0-9._ -]+/g, '_').trim();
  return name || fallback;
}

function clip(value, max = 10000) {
  const text = String(value ?? '').trim();
  return text.length > max ? `${text.slice(0, max - 3)}...` : text;
}

function cellText(value) {
  if (Array.isArray(value)) return String(value[0] || '').trim();
  return String(value ?? '').trim();
}

function extractUrl(value) {
  const text = String(value ?? '').trim();
  const markdown = text.match(/\]\((https?:\/\/[^)]+)\)/i);
  return markdown ? markdown[1] : text;
}

function fileUrl(file) {
  return String(file?.url || `${LARK_HOST}/file/${file?.token || ''}`).trim();
}

function folderUrl(token) {
  return `${LARK_HOST}/drive/folder/${token}`;
}

function quoteWindowsArg(value) {
  const text = String(value);
  if (!/[\s"&|<>^]/.test(text)) return text;
  return `"${text.replace(/"/g, '\\"')}"`;
}

function runCli(args) {
  const command = process.platform === 'win32' ? (process.env.ComSpec || 'cmd.exe') : 'lark-cli';
  const commandArgs = process.platform === 'win32'
    ? ['/d', '/s', '/c', ['lark-cli.cmd', ...args].map(quoteWindowsArg).join(' ')]
    : args;
  try {
    return execFileSync(command, commandArgs, {
      cwd: ROOT,
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
      windowsHide: true,
    }).trim();
  } catch (error) {
    const stdout = String(error?.stdout || '').trim();
    const stderr = String(error?.stderr || '').trim();
    let detail = stdout || stderr || String(error?.message || error);
    try {
      const parsed = JSON.parse(detail);
      detail = parsed?.error?.message || parsed?.message || detail;
    } catch (_) {}
    throw new Error(clip(detail, 1000));
  }
}

function runJson(args) {
  const raw = runCli(args);
  try {
    const parsed = JSON.parse(raw);
    if (parsed?.ok === false) throw new Error(parsed?.error?.message || 'Lark command failed.');
    return parsed;
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error(`Command returned invalid JSON: ${clip(raw, 500)}`);
    throw error;
  }
}

function driveArgs(command, extra = []) {
  return ['drive', command, ...extra, '--as', 'user'];
}

function baseArgs(config, command, extra = []) {
  return ['base', command, '--base-token', config.baseToken, '--table-id', config.tableId, ...extra, '--as', 'user'];
}

function relativeTempPath(name) {
  ensureTemp();
  return `./temp/drive-video/${name}`;
}

function writeJsonTemp(value, prefix) {
  const filename = `${prefix}-${Date.now()}-${process.pid}.json`;
  const relative = relativeTempPath(filename);
  fs.writeFileSync(path.join(ROOT, relative.replace(/^\.\//, '')), JSON.stringify(value), 'utf8');
  return relative;
}

function removeTemp(relative) {
  if (!relative) return;
  try { fs.rmSync(path.join(ROOT, relative.replace(/^\.\//, '')), { force: true }); } catch (_) {}
}

function readNdjson(relative) {
  const absolute = path.join(ROOT, relative.replace(/^\.\//, ''));
  return fs.readFileSync(absolute, 'utf8').split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line));
}

function withLock(name, fn) {
  ensureTemp();
  const lockPath = path.join(TEMP_ROOT, `${name}.lock`);
  let fd;
  try { fd = fs.openSync(lockPath, 'wx'); } catch (_) { return { success: true, skipped: true, reason: 'lock_exists' }; }
  try { return fn(); } finally { try { fs.closeSync(fd); } catch (_) {} try { fs.rmSync(lockPath, { force: true }); } catch (_) {} }
}

async function withAsyncLock(name, fn) {
  ensureTemp();
  const lockPath = path.join(TEMP_ROOT, `${name}.lock`);
  let fd;
  try { fd = fs.openSync(lockPath, 'wx'); } catch (_) { return { success: true, skipped: true, reason: 'lock_exists' }; }
  try { return await fn(); } finally { try { fs.closeSync(fd); } catch (_) {} try { fs.rmSync(lockPath, { force: true }); } catch (_) {} }
}

function listDriveFolder(folderToken) {
  const files = [];
  let pageToken = '';
  for (;;) {
    const args = ['list', '--folder-token', folderToken, '--page-size', '200', '--format', 'json'];
    if (pageToken) args.push('--page-token', pageToken);
    const response = runJson(driveArgs('files', args));
    const page = response?.data || {};
    files.push(...(Array.isArray(page.files) ? page.files : []));
    if (!page.has_more) break;
    if (!page.next_page_token) throw new Error(`Drive folder pagination returned no next_page_token: ${folderToken}`);
    pageToken = page.next_page_token;
  }
  return files;
}

function listPendingFiles(config) {
  return listDriveFolder(config.folderTokens.PENDING).filter((file) => {
    if (file.type !== 'file') return false;
    return ALLOWED_EXTENSIONS.has(path.extname(String(file.name || '')).toLowerCase());
  });
}

function recordList(config) {
  const relative = relativeTempPath(`records-${Date.now()}-${process.pid}.ndjson`);
  try {
    const manifest = runJson(baseArgs(config, '+record-list', ['--format', 'ndjson', '--output', relative, '--limit', '2000', '--overwrite']));
    if (manifest?.has_more) throw new Error('Base record list exceeds 2000 rows; pagination must be added before processing continues.');
    return readNdjson(relative);
  } finally {
    removeTemp(relative);
    removeTemp(relative.replace(/\.ndjson$/, '.manifest.json'));
  }
}

function findRecordId(response) {
  if (!response || typeof response !== 'object') return '';
  if (typeof response.record_id === 'string') return response.record_id;
  for (const child of Object.values(response)) {
    const result = findRecordId(child);
    if (result) return result;
  }
  return '';
}

function writeBase(config, command, payload) {
  const relative = writeJsonTemp(payload, command.replace(/[^a-z0-9]+/gi, '-').toLowerCase());
  try { return runJson(baseArgs(config, command, ['--json', `@${relative}`, '--format', 'json'])); }
  finally { removeTemp(relative); }
}

function createRecord(config, values) {
  const response = writeBase(config, '+record-batch-create', { create_records: [values] });
  const id = findRecordId(response);
  if (!id) throw new Error('Base did not return the created record ID.');
  return id;
}

function updateRecord(config, recordId, values) {
  return writeBase(config, '+record-batch-update', { update_records: { [recordId]: values } });
}

function findExistingRecord(records, file, config) {
  const url = fileUrl(file);
  const filename = String(file.name || '').trim();
  const token = String(file.token || '').trim();
  return records.find((record) => String(record[FIELD_NAMES.driveFileToken] || '').trim() === token)
    || records.find((record) => extractUrl(record[FIELD_NAMES.driveLink]) === url)
    || records.find((record) => String(record[FIELD_NAMES.title] || '').trim() === filename && ['PENDING', ''].includes(cellText(record[FIELD_NAMES.folder])));
}

function buildInitialValues(config, file) {
  const f = config.fieldIds;
  return {
    [f.title]: String(file.name || 'video.mp4'),
    [f.driveLink]: fileUrl(file),
    [f.folder]: ['PENDING'],
    [f.folderPath]: folderUrl(config.folderTokens.PENDING),
    [f.status]: ['PENDING'],
    [f.driveFileToken]: String(file.token),
    [f.automationStatus]: ['DISCOVERED'],
    [f.lastError]: null,
  };
}

function buildProcessValues(config, file, sourceHash, caption) {
  const f = config.fieldIds;
  const actor = caption?.actorMatch?.status === 'matched'
    ? String(caption.actorMatch.actorName || '').trim()
    : String(caption?.actor || '').trim();
  const tags = Array.isArray(caption?.tags) ? caption.tags.filter(Boolean).join(' ') : String(caption?.tags || '').trim();
  const confidence = Number(caption?.confidence);
  const values = {
    [f.title]: clip(caption?.title || file.name || 'Video', 100),
    [f.driveLink]: fileUrl(file),
    [f.folder]: ['PENDING'],
    [f.folderPath]: folderUrl(config.folderTokens.PENDING),
    [f.status]: ['PENDING'],
    [f.driveFileToken]: String(file.token),
    [f.sourceHash]: sourceHash,
    [f.automationStatus]: ['PROCESSING'],
    [f.lastError]: null,
    [f.caption]: clip(caption?.caption || '', 2200),
    [f.script]: clip(caption?.script || '', 10000),
    [f.tags]: clip(tags, 2000),
    [f.actor]: clip(actor, 300),
  };
  if (Number.isFinite(confidence)) values[f.aiConfidence] = Math.max(0, Math.min(1, confidence));
  return values;
}

function buildFailureValues(config, message) {
  const f = config.fieldIds;
  return {
    [f.status]: ['PENDING'],
    [f.automationStatus]: ['FAILED'],
    [f.lastError]: clip(message, 1000),
  };
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

function probeVideo(filePath) {
  const ffprobe = process.env.FFPROBE_PATH || 'ffprobe';
  try {
    const output = execFileSync(ffprobe, ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'default=nw=1:nk=1', filePath], { encoding: 'utf8', windowsHide: true });
    if (!String(output).split(/\r?\n/).map((line) => line.trim()).includes('video')) throw new Error('No video stream found.');
  } catch (error) {
    throw new Error(`Video validation failed: ${clip(error?.message || error, 500)}`);
  }
}

function downloadFile(config, file) {
  const extension = path.extname(String(file.name || '.mp4')).toLowerCase() || '.mp4';
  const basename = safeName(`${file.token}-${Date.now()}${extension}`);
  const relative = relativeTempPath(basename);
  runJson(driveArgs('+download', ['--file-token', String(file.token), '--output', relative, '--overwrite']));
  const absolute = path.join(ROOT, relative.replace(/^\.\//, ''));
  const stat = fs.statSync(absolute);
  if (!stat.size) throw new Error('Downloaded video is empty.');
  if (stat.size > MAX_VIDEO_BYTES) throw new Error(`Video exceeds the current ${Math.round(MAX_VIDEO_BYTES / 1024 / 1024)} MB limit.`);
  if (!ALLOWED_EXTENSIONS.has(extension)) throw new Error(`Unsupported video extension: ${extension}`);
  probeVideo(absolute);
  return { relative, absolute, sourceHash: sha256File(absolute) };
}

function loadRetryState() {
  ensureTemp();
  const file = path.join(TEMP_ROOT, 'retry-state.json');
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return {}; }
}

function saveRetryState(state) {
  ensureTemp();
  fs.writeFileSync(path.join(TEMP_ROOT, 'retry-state.json'), JSON.stringify(state, null, 2), 'utf8');
}

function retryAllowed(token) {
  if (isMoveOnlyMode()) return true;
  const state = loadRetryState()[token];
  return !state || Number(state.nextRetryAt || 0) <= Date.now();
}

function noteFailure(token) {
  const state = loadRetryState();
  const previous = state[token] || { attempts: 0 };
  const attempts = Number(previous.attempts || 0) + 1;
  state[token] = { attempts, nextRetryAt: Date.now() + Math.min(15 * 60 * 1000, 10000 * (2 ** Math.min(attempts - 1, 5))) };
  saveRetryState(state);
}

function isMoveOnlyMode(mode = DRIVE_PROCESS_MODE) {
  return ['move-only', 'move_only', 'moveonly', 'skip-generation', 'skip_generation'].includes(String(mode || '').trim().toLowerCase());
}

function clearFailure(token) {
  const state = loadRetryState();
  if (state[token]) { delete state[token]; saveRetryState(state); }
}

function themeFolder(config, theme) {
  const folderName = THEME_FOLDER_NAME[theme];
  if (!folderName || !config.folderTokens[folderName]) throw new Error(`No target folder configured for theme: ${theme}`);
  return { name: folderName, token: config.folderTokens[folderName], url: folderUrl(config.folderTokens[folderName]) };
}

function parseClassification(value) {
  const raw = String(value || '').replace(/[\u0000-\u001F\u007F]/g, '').trim();
  let parsed = null;
  for (const candidate of [raw, raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)]) {
    if (!candidate || !candidate.startsWith('{')) continue;
    try { parsed = JSON.parse(candidate); break; } catch (_) {}
  }
  if (!parsed || typeof parsed !== 'object') throw new Error('Theme classifier returned invalid JSON.');
  const theme = String(parsed.theme || '').trim().toUpperCase();
  if (!THEMES.has(theme)) throw new Error(`Theme classifier returned an unsupported theme: ${theme || '(empty)'}`);
  const confidence = Number(parsed.confidence);
  return {
    theme,
    confidence: Number.isFinite(confidence) ? Math.max(0, Math.min(1, confidence)) : 0,
    reason: clip(parsed.reason || parsed.explanation || '', 1000),
    motorModel: clip(parsed.motorModel || parsed.model || '', 300),
  };
}

function markFailure(config, recordId, token, error) {
  if (recordId) {
    try { updateRecord(config, recordId, buildFailureValues(config, error)); } catch (_) {}
  }
  if (token) noteFailure(token);
}

async function scan() {
  const config = getConfig();
  return withLock('scan', () => {
    const files = listPendingFiles(config);
    const records = recordList(config);
    const candidates = files.filter((file) => {
      if (!file.token || !retryAllowed(String(file.token))) return false;
      const record = findExistingRecord(records, file, config);
      const status = cellText(record?.[FIELD_NAMES.automationStatus]);
      const folder = cellText(record?.[FIELD_NAMES.folder]);
      return !(status === 'CATEGORIZED' && folder !== 'PENDING');
    }).map((file) => ({
      token: String(file.token),
      name: String(file.name || 'video.mp4'),
      url: fileUrl(file),
      modifiedTime: String(file.modified_time || ''),
      size: Number(file.size || 0) || null,
    }));
    return { success: true, candidates, scanned: files.length };
  });
}

async function processFile(token) {
  const config = getConfig();
  return withAsyncLock(`file-${String(token).replace(/[^a-zA-Z0-9_-]/g, '_')}`, async () => {
    let recordId = '';
    let downloaded = null;
    try {
      const findPendingFile = () => listPendingFiles(config).find((item) => String(item.token) === String(token));
      let file = findPendingFile();
      for (let attempt = 1; !file && attempt <= 3; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 500));
        file = findPendingFile();
      }
      if (!file) return { success: true, skipped: true, reason: 'file_not_in_pending', fileToken: token };
      const records = recordList(config);
      const existing = findExistingRecord(records, file, config);
      recordId = String(existing?.record_id || '');
      if (!recordId) recordId = createRecord(config, buildInitialValues(config, file));
      else updateRecord(config, recordId, buildInitialValues(config, file));

      if (isMoveOnlyMode()) {
        updateRecord(config, recordId, {
          [config.fieldIds.automationStatus]: ['PROCESSING'],
          [config.fieldIds.lastError]: null,
        });
        clearFailure(String(file.token));
        return {
          success: true,
          stage: 'awaiting_classification',
          generationSkipped: true,
          fileToken: String(file.token),
          recordId,
          name: String(file.name || ''),
          driveLink: fileUrl(file),
          sourceHash: '',
          title: String(file.name || 'Video'),
          script: '',
          caption: '',
          tags: [],
          actor: null,
          confidence: 0,
        };
      }

      downloaded = downloadFile(config, file);
      updateRecord(config, recordId, { [config.fieldIds.sourceHash]: downloaded.sourceHash, [config.fieldIds.automationStatus]: ['PROCESSING'], [config.fieldIds.lastError]: null });

      const upload = await requestJson(`${PUBLISHER_URL}/upload`, {
        operation: 'Publisher Drive video upload',
        retries: 2,
        retryDelayMs: 1500,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: safeName(file.name),
          dataBase64: fs.readFileSync(downloaded.absolute).toString('base64'),
          folder: 'video',
          idempotencyKey: `drive-${file.token}-${downloaded.sourceHash}`,
        }),
      });
      if (!upload?.savedAs) throw new Error('Publisher did not return a saved video reference.');
      const caption = await requestCaptionJob({ media: [{ reference: upload.savedAs }], platforms: ['tiktok'], autoActor: true }, `drive-caption-${file.token}-${downloaded.sourceHash}`);
      updateRecord(config, recordId, buildProcessValues(config, file, downloaded.sourceHash, caption));
      clearFailure(String(file.token));
      return {
        success: true,
        stage: 'awaiting_classification',
        fileToken: String(file.token),
        recordId,
        name: String(file.name || ''),
        driveLink: fileUrl(file),
        sourceHash: downloaded.sourceHash,
        title: clip(caption?.title || file.name || 'Video', 100),
        script: clip(caption?.script || '', 10000),
        caption: clip(caption?.caption || '', 2200),
        tags: Array.isArray(caption?.tags) ? caption.tags : [],
        actor: caption?.actorMatch || caption?.actor || null,
        confidence: Number(caption?.confidence || 0),
      };
    } catch (error) {
      const message = clip(error?.message || error, 1000);
      markFailure(config, recordId, token, message);
      return { success: false, stage: 'failed', fileToken: String(token), recordId, error: message };
    } finally {
      if (downloaded?.relative) removeTemp(downloaded.relative);
    }
  });
}

async function finalize(payload) {
  const config = getConfig();
  const fileToken = String(payload?.fileToken || '').trim();
  const recordId = String(payload?.recordId || '').trim();
  const theme = String(payload?.theme || '').trim().toUpperCase();
  try {
    if (!fileToken || !recordId) throw new Error('Finalization requires fileToken and recordId.');
    if (!THEMES.has(theme)) throw new Error(clip(payload.reason || `Unsupported theme: ${theme || '(empty)'}`, 1000));
    const target = themeFolder(config, theme);
    const pendingFiles = listPendingFiles(config);
    const fileInPending = pendingFiles.find((file) => String(file.token) === fileToken);
    if (fileInPending) {
      runJson(driveArgs('+move', ['--file-token', fileToken, '--type', 'file', '--folder-token', target.token]));
    }
    const targetFiles = listDriveFolder(target.token);
    if (!targetFiles.some((file) => String(file.token) === fileToken)) throw new Error(`Drive move verification failed for ${fileToken}.`);
    const f = config.fieldIds;
    updateRecord(config, recordId, {
      [f.theme]: [theme],
      [f.explanation]: clip(payload.reason || 'Theme selected from video evidence.', 1000),
      [f.motorModel]: clip(payload.motorModel || '', 300) || null,
      [f.aiConfidence]: Number.isFinite(Number(payload.confidence)) ? Math.max(0, Math.min(1, Number(payload.confidence))) : 0,
      [f.folder]: [target.name],
      [f.folderPath]: target.url,
      [f.status]: ['CATEGORIZED'],
      [f.automationStatus]: ['CATEGORIZED'],
      [f.lastError]: null,
      [f.processedAt]: new Date().toISOString().slice(0, 16).replace('T', ' '),
    });
    clearFailure(fileToken);
    return { success: true, stage: 'categorized', fileToken, recordId, theme, folder: target.name, folderPath: target.url };
  } catch (error) {
    const message = clip(error?.message || error, 1000);
    if (recordId) markFailure(config, recordId, fileToken, message);
    return { success: false, stage: 'finalize_failed', fileToken, recordId, theme, error: message };
  }
}

async function reconcile() {
  const config = getConfig();
  const records = recordList(config);
  const locations = new Map();
  for (const [folder, token] of Object.entries(config.folderTokens)) {
    if (!token) continue;
    for (const file of listDriveFolder(token)) locations.set(String(file.token), { folder, path: folderUrl(token) });
  }
  let updated = 0;
  for (const record of records) {
    const token = String(record[FIELD_NAMES.driveFileToken] || '').trim();
    const location = locations.get(token);
    if (!record.record_id || !location || cellText(record[FIELD_NAMES.folder]) === location.folder) continue;
    updateRecord(config, record.record_id, { [config.fieldIds.folder]: [location.folder], [config.fieldIds.folderPath]: location.path });
    updated += 1;
  }
  return { success: true, reconciled: updated, records: records.length, files: locations.size };
}

async function main() {
  const command = process.argv[2];
  if (command === 'scan') return scan();
  if (command === 'process') return processFile(process.argv[3]);
  if (command === 'finalize') return finalize(JSON.parse(Buffer.from(process.argv[3] || '', 'base64').toString('utf8')));
  if (command === 'reconcile') return reconcile();
  throw new Error('Usage: lark-drive-video-bridge.js <scan|process|finalize|reconcile> [argument]');
}

if (require.main === module) {
  Promise.resolve(main()).then((result) => process.stdout.write(`${JSON.stringify(result)}\n`)).catch((error) => process.stdout.write(`${JSON.stringify({ success: false, stage: 'failed', error: clip(error?.message || error, 1000) })}\n`));
}

module.exports = {
  ALLOWED_EXTENSIONS,
  FIELD_NAMES,
  FOLDER_KEYS,
  THEMES,
  THEME_FOLDER_NAME,
  buildInitialValues,
  buildProcessValues,
  extractUrl,
  findExistingRecord,
  folderUrl,
  isMoveOnlyMode,
  parseClassification,
  safeName,
  themeFolder,
};
