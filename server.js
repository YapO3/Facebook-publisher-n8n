// === server.js（完整最终版：含实时 TestMode + 1秒巡检 + 强停 + tmp 中转 + History 修复） ===
const express = require("express");
const http = require("node:http");
const https = require("node:https");
const path = require("path");
const fs = require("fs");
const { createHash, randomUUID, timingSafeEqual } = require("crypto");
require("dotenv").config();

const isPkg = typeof process.pkg !== "undefined";
const BASE_DIR = isPkg ? process.cwd() : __dirname;
const PERSONAL_POST_URL = 'https://www.facebook.com/';
// [RULE: advanced-tools.plugin-boundary]
const ADVANCED_TOOLS_DIR = path.join(BASE_DIR, "plugins", "advanced-tools");
const ADVANCED_TOOLS_PUBLIC_DIR = path.join(ADVANCED_TOOLS_DIR, "public");
const ADVANCED_TOOLS_SRC_DIR = path.join(ADVANCED_TOOLS_DIR, "src");
const ADVANCED_TOOLS_DATA_DIR = path.join(ADVANCED_TOOLS_DIR, "data");

const { postToFacebookGroup, postToFacebookScheduledHome, postToMarketplace, initBrowser } = require(path.join(BASE_DIR, "src", "facebook"));
const { closeBrowser, getContext, newPageSafe, getPrimaryFacebookPage, getFocusedPage } = require(path.join(BASE_DIR, "src", "browser"));
const { PROFILE_DIR } = require(path.join(BASE_DIR, "src", "config"));
const accounts = require(path.join(BASE_DIR, "src", "accounts"));
const { detectCurrentName } = require(path.join(BASE_DIR, "src", "switch-account"));
const { ensureAccountReady, autoLoginAccount, inspectFacebookManualGate } = require(path.join(BASE_DIR, "src", "account-session"));
const { discoverFacebookGroups } = require(path.join(BASE_DIR, "src", "facebook-groups"));
const { inspectGroupPage, joinFacebookGroup, leaveFacebookGroup, dismissOptionalParticipantQuestions } = require(path.join(BASE_DIR, "src", "facebook-group-join"));
const { inspectAccountStatus } = require(path.join(BASE_DIR, "src", "account-status"));
const {
  DEFAULT_MIN_PASTE_COOLDOWN_SEC,
  normalizePasteCooldownSec,
  createPasteCooldown,
} = require(path.join(BASE_DIR, "src", "paste-cooldown"));
const { normalizeInputMode } = require(path.join(BASE_DIR, "src", "input-mode"));
const {
  AUTO_JOIN_TASK_TYPE,
  runAutoJoinGroups,
} = require(path.join(ADVANCED_TOOLS_SRC_DIR, "auto-join-groups-task"));
const { previewXlsx, XlsxImportError } = require(path.join(ADVANCED_TOOLS_SRC_DIR, "auto-join-groups-import"));
const { createAutoJoinReportCsv } = require(path.join(ADVANCED_TOOLS_SRC_DIR, "auto-join-groups-export"));
const { createStore: createAutoJoinGroupsStore } = require(path.join(ADVANCED_TOOLS_SRC_DIR, "auto-join-groups-store"));
const { createAdaptiveProgress } = require(path.join(BASE_DIR, "src", "adaptive-progress"));
const { createAccountWindowManager } = require(path.join(BASE_DIR, "src", "account-window-manager"));
const { createSocialWindowManager } = require(path.join(BASE_DIR, "src", "social-window-manager"));
const { publishSocialPlatform } = require(path.join(BASE_DIR, "src", "social-publisher"));
const { createAutoRegisterWindowManager } = require(path.join(ADVANCED_TOOLS_SRC_DIR, "auto-register", "auto-register-window"));
const { mapPublishResult, summariseGroupResults } = require(path.join(BASE_DIR, "src", "publish-result"));
const { groupAccountEligibility } = require(path.join(BASE_DIR, "src", "group-lists"));
const { normalizeMarketplaceInput, marketplaceMissingFields } = require(path.join(BASE_DIR, "src", "marketplace"));
const { validateMediaUpload, MAX_VIDEO_MB } = require(path.join(BASE_DIR, "src", "media-validation"));
const { createLocalDatabaseStore } = require(path.join(BASE_DIR, "src", "local-database"));
const { createMySqlLocalDatabase } = require(path.join(BASE_DIR, "src", "mysql-local-database"));
const { createLarkBaseSync } = require(path.join(BASE_DIR, "src", "lark-base-sync"));
const { createLarkPrimaryRuntime, hydrateRuntimeDatabase, buildPrimaryData, refreshPrimaryRuntime } = require(path.join(BASE_DIR, "src", "lark-base-primary"));
const { acquireStartupLock } = require(path.join(BASE_DIR, "src", "startup-lock"));
const { claimPendingSchedule, scheduleNeedsManualTimeChange, scheduleNeedsCaptionGeneration } = require(path.join(BASE_DIR, "src", "schedule-claim"));
const {
  DEFAULT_TIKTOK_CAPTION_PROFILE,
  buildCaptionRecipe,
  normalizeCaptionProfile,
  normalizeTikTokCaptionSettings,
  parseCaptionRecipe,
  publicProviderCatalog,
} = require(path.join(BASE_DIR, "src", "tiktok-caption-settings"));
const { renderGeneratedCaption } = require(path.join(BASE_DIR, "src", "caption-output"));
const { expandCaptionTagAncestors, injectExpandedCaptionTags } = require(path.join(BASE_DIR, "src", "caption-tag-tree"));

const normUrl = u => (u || "").trim().toLowerCase().replace(/\/+$/, "").replace(/^https?:\/\/(www\.)?/, "");

let startupLock = null;
try {
  startupLock = acquireStartupLock(path.join(BASE_DIR, 'logs', 'server-startup.lock'));
} catch (error) {
  console.error(`❌ ${error.message}`);
  process.exit(2);
}
process.on('exit', () => startupLock?.release());

const app = express();
const PORT = process.env.PORT || 3000;
const HTTP_REQUEST_TIMEOUT_MS = 15 * 60 * 1000;
const CAPTION_WEBHOOK_TIMEOUT_MS = HTTP_REQUEST_TIMEOUT_MS;
const N8N_CAPTION_WEBHOOK_URL = String(process.env.N8N_CAPTION_WEBHOOK_URL || '').trim();
const N8N_CAPTION_WEBHOOK_SECRET = String(process.env.N8N_CAPTION_WEBHOOK_SECRET || '').trim();
const CAPTION_TEMPLATE_DIR = path.resolve(String(process.env.N8N_CAPTION_TEMPLATE_DIR || path.join(BASE_DIR, 'n8n', 'prompts', 'caption-templates')).trim());
const DEFAULT_CAPTION_TEMPLATE_ID = 'rh-motor-sales.md';
const MAX_CAPTION_TEMPLATE_BYTES = 128 * 1024;
const MAX_CAPTION_TEMPLATE_URL_LENGTH = 2048;
const CAPTION_RECIPE_HANDBOOK_PATH = path.join(BASE_DIR, 'n8n', 'prompts', 'caption-recipe-handbook.md');
const MAX_CAPTION_RECIPE_HANDBOOK_BYTES = 128 * 1024;
const CAPTION_JOB_TTL_MS = 30 * 60 * 1000;
const CAPTION_JOB_POLLING_MINIMUM = 180;
const captionJobs = new Map();
const LAUNCH_MODE = String(process.env.PUBLISHER_LAUNCH_MODE || 'web').trim().toLowerCase() === 'desktop' ? 'desktop' : 'web';
const OPEN_FACEBOOK_ON_WEB_START = !/^(0|false|off|no|disabled)$/i.test(String(process.env.PUBLISHER_OPEN_FACEBOOK ?? 'true').trim());
const LOCAL_DATABASE_ONLY = /^(1|true|yes|on)$/i.test(String(process.env.LOCAL_DATABASE_ONLY || '').trim());
const LOCAL_DATABASE_MYSQL = LOCAL_DATABASE_ONLY && /^(1|true|yes|on)$/i.test(String(process.env.LOCAL_DATABASE_MYSQL || '').trim());
const PUBLISHER_SCHEDULER_MODE = String(process.env.PUBLISHER_SCHEDULER_MODE || 'internal').trim().toLowerCase() === 'external' ? 'external' : 'internal';
const PUBLISHER_SCHEDULER_SECRET = String(process.env.PUBLISHER_SCHEDULER_SECRET || '');
const SHARED_LOCAL_MYSQL_DATABASE = String(process.env.MYSQL_DATABASE || 'fb_publisher').trim().toLowerCase() === 'fb_publisher';

if (PUBLISHER_SCHEDULER_MODE === 'external' && LOCAL_DATABASE_MYSQL && SHARED_LOCAL_MYSQL_DATABASE) {
  console.error('❌ External scheduler mode requires an isolated MYSQL_DATABASE; refusing to start with shared fb_publisher data.');
  process.exit(2);
}
const ACCOUNT_WINDOWS_FILE = path.join(BASE_DIR, 'data', 'account-windows.json');
let larkBaseSync = null;
let localDatabaseStore = null;
let mysqlLocalStore = null;
let larkPrimaryData = null;
let larkPrimaryReady = false;
let larkPrimaryError = null;
let runtimeDb = null;
let larkPrimaryRemote = null;
let larkBackgroundPromise = null;
let larkBackgroundState = { status: LAUNCH_MODE === 'desktop' ? 'pending' : 'not_applicable', scopes: ['publishingWork', 'history', 'motorImage'] };
let larkRemotePullTimer = null;
let larkRemotePullInFlight = null;
let larkRemotePullState = { status: 'pending', scopes: ['groups', 'accounts', 'publishingWork'], lastAttemptAt: null, lastSuccessAt: null, lastError: null, lastReason: null, counts: null };
const accountWindowManager = createAccountWindowManager({
  baseDir: BASE_DIR,
  accountsProvider: () => accounts.ensureSeed(PORT),
  runtimeDataSource: {
    load: () => {
      if (larkPrimaryData) return larkPrimaryData.windows.map(window => ({ ...window }));
      if (!LOCAL_DATABASE_ONLY) return [];
      try {
        const value = JSON.parse(fs.readFileSync(ACCOUNT_WINDOWS_FILE, 'utf8'));
        return Array.isArray(value) ? value : [];
      } catch (_) {
        return [];
      }
    },
    save: next => {
      if (larkPrimaryData) {
        larkPrimaryData.windows = Array.isArray(next) ? next.map(window => ({ ...window })) : [];
        if (larkBaseSync) larkBaseSync.queueAutoSync(['accounts'], 'account-windows-runtime-write');
        return;
      }
      if (LOCAL_DATABASE_ONLY) {
        fs.mkdirSync(path.dirname(ACCOUNT_WINDOWS_FILE), { recursive: true });
        fs.writeFileSync(ACCOUNT_WINDOWS_FILE, JSON.stringify(Array.isArray(next) ? next : [], null, 2));
      }
    },
  },
});
const socialWindowManager = createSocialWindowManager({ baseDir: BASE_DIR });
const autoRegisterWindowManager = createAutoRegisterWindowManager({ baseDir: BASE_DIR });
const MAX_JSON_BODY_MB = Math.ceil(MAX_VIDEO_MB * 1.4 + 5);
app.use(express.json({ limit: `${MAX_JSON_BODY_MB}mb` }));
app.get('/runtime-info', (req, res) => res.json({ success: true, mode: LAUNCH_MODE, port: Number(PORT), autoFacebook: LAUNCH_MODE === 'web' && OPEN_FACEBOOK_ON_WEB_START }));

function requireExternalScheduler(req, res, next) {
  if (PUBLISHER_SCHEDULER_MODE !== 'external') {
    return res.status(409).json({ success: false, code: 'external_scheduler_disabled', error: 'External scheduler mode is disabled' });
  }
  const supplied = String(req.get('x-publisher-scheduler-secret') || '');
  const expected = Buffer.from(PUBLISHER_SCHEDULER_SECRET);
  const actual = Buffer.from(supplied);
  if (!expected.length || expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return res.status(401).json({ success: false, code: 'scheduler_unauthorized', error: 'Invalid scheduler authentication' });
  }
  next();
}

// [RULE: auto-join.feature-flag]
const AUTO_JOIN_GROUPS_ENABLED = !/^(0|false|off|no|disabled)$/i.test(String(process.env.AUTO_JOIN_GROUPS_ENABLED ?? "true").trim());
const AUTO_JOIN_GROUPS_MAX_REQUEST_BYTES = 4 * 1024 * 1024;
const AUTO_JOIN_GROUPS_DEFAULT_CAP = Math.min(5000, Math.max(1, Number(process.env.AUTO_JOIN_GROUPS_SAFETY_CAP) || 20));
const AUTO_JOIN_GROUPS_MIN_COOLDOWN_SECONDS = 5;
const AUTO_JOIN_GROUPS_DEFAULT_COOLDOWN_SECONDS = Math.min(3600, Math.max(AUTO_JOIN_GROUPS_MIN_COOLDOWN_SECONDS, Number(process.env.AUTO_JOIN_GROUPS_COOLDOWN_SECONDS) || 5));
const AUTO_JOIN_GROUPS_ESTIMATED_PROCESSING_SECONDS = 8;
let autoJoinGroupsStore = null;
function getAutoJoinGroupsStore() {
  if (!autoJoinGroupsStore) {
    autoJoinGroupsStore = createAutoJoinGroupsStore({ dbPath: path.join(ADVANCED_TOOLS_DATA_DIR, "auto-join-groups.db") });
  }
  return autoJoinGroupsStore;
}
function autoJoinDisabled(res) {
  return res.status(503).json({
    success: false,
    disabled: true,
    code: "auto_join_groups_disabled",
    error: "Auto Join Groups is disabled by AUTO_JOIN_GROUPS_ENABLED.",
  });
}

function parseAutoJoinBoolean(value, fallback = true) {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value === "boolean") return value;
  if (/^(1|true|yes|on)$/i.test(String(value).trim())) return true;
  if (/^(0|false|no|off)$/i.test(String(value).trim())) return false;
  return null;
}

function requestedAutoJoinCooldown(value, fallback = AUTO_JOIN_GROUPS_DEFAULT_COOLDOWN_SECONDS) {
  if (value === undefined || value === null || value === "") return fallback;
  const seconds = Number(value);
  return Number.isInteger(seconds) && seconds >= AUTO_JOIN_GROUPS_MIN_COOLDOWN_SECONDS && seconds <= 3600 ? seconds : null;
}

function estimateAutoJoinSeconds(itemCount, cooldownSeconds) {
  const count = Math.max(0, Number(itemCount) || 0);
  const cooldown = Math.max(AUTO_JOIN_GROUPS_MIN_COOLDOWN_SECONDS, Number(cooldownSeconds) || AUTO_JOIN_GROUPS_DEFAULT_COOLDOWN_SECONDS);
  return Math.ceil(count * AUTO_JOIN_GROUPS_ESTIMATED_PROCESSING_SECONDS + Math.max(0, count - 1) * cooldown);
}

function readAutoJoinMultipart(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const contentType = String(req.headers["content-type"] || "");
    const match = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
    if (!/^multipart\/form-data/i.test(contentType) || !match) {
      reject(Object.assign(new Error("Auto Join expects multipart/form-data with an Excel file field"), { code: "invalid_multipart" }));
      return;
    }
    const boundary = Buffer.from(`--${match[1] || match[2].trim()}`);
    const chunks = [];
    let total = 0;
    let settled = false;
    const fail = error => {
      if (settled) return;
      settled = true;
      reject(error);
    };
    req.on("data", chunk => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        fail(Object.assign(new Error("The Auto Join upload exceeds the 4 MB limit"), { code: "upload_too_large" }));
        req.destroy();
        return;
      }
      chunks.push(Buffer.from(chunk));
    });
    req.on("error", fail);
    req.on("end", () => {
      if (settled) return;
      try {
        const body = Buffer.concat(chunks);
        const parts = [];
        let cursor = 0;
        while (cursor < body.length) {
          const start = body.indexOf(boundary, cursor);
          if (start < 0) break;
          const partStart = start + boundary.length;
          if (body.subarray(partStart, partStart + 2).toString() === "--") break;
          const headerStart = partStart + 2;
          const headerEnd = body.indexOf(Buffer.from("\r\n\r\n"), headerStart);
          if (headerEnd < 0) break;
          const nextBoundary = body.indexOf(boundary, headerEnd + 4);
          if (nextBoundary < 0) break;
          const headers = body.subarray(headerStart, headerEnd).toString("utf8");
          const content = body.subarray(headerEnd + 4, Math.max(headerEnd + 4, nextBoundary - 2));
          const disposition = headers.match(/content-disposition:\s*form-data\s*;([^\r\n]*)/i)?.[1] || "";
          const name = disposition.match(/(?:^|;)\s*name="([^"]*)"/i)?.[1] || "";
          const filename = disposition.match(/(?:^|;)\s*filename="([^"]*)"/i)?.[1] || "";
          if (name === "file" && filename) parts.push({ filename, buffer: content });
          cursor = nextBoundary;
        }
        const file = parts[0];
        if (!file) throw Object.assign(new Error("The upload did not contain a file field"), { code: "missing_file" });
        resolve(file);
      } catch (error) {
        fail(error);
      }
    });
  });
}

/* ===== SSE 实时日志 ===== */
const sseClients = new Set();
app.get("/logs-stream", (req, res) => {
  res.set({ "Content-Type": "text/event-stream", "Cache-Control": "no-cache", "Connection": "keep-alive" });
  res.flushHeaders();
  sseClients.add(res);
  req.on("close", () => sseClients.delete(res));
});

/* ===== SSE application state changes ===== */
const stateClients = new Set();
const LARK_SYNC_SCOPE_BY_STATE = Object.freeze({
  groups: ['groups'],
  accounts: ['accounts'],
  'account-windows': ['accounts'],
  drafts: ['publishingWork'],
  schedules: ['publishingWork'],
  history: ['history'],
  timeline: ['history'],
});
app.get("/state-stream", (req, res) => {
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    "Connection": "keep-alive",
    "X-Accel-Buffering": "no"
  });
  res.flushHeaders();
  res.write('retry: 5000\n\n');
  stateClients.add(res);
  req.on("close", () => stateClients.delete(res));
});

function broadcastState(type, options = {}) {
  const payload = JSON.stringify({ type, at: Date.now() });
  for (const client of stateClients) {
    try { client.write('data: ' + payload + '\n\n'); }
    catch (e) { stateClients.delete(client); }
  }
  const syncScopes = LARK_SYNC_SCOPE_BY_STATE[type];
  if (options.queueSync !== false && larkBaseSync && syncScopes) larkBaseSync.queueAutoSync(syncScopes, `state:${type}`);
  if (options.queueMySql !== false && mysqlLocalStore && syncScopes) mysqlLocalStore.queueSync();
}

const stateHeartbeat = setInterval(() => {
  for (const client of stateClients) {
    try { client.write(': keep-alive\n\n'); }
    catch (e) { stateClients.delete(client); }
  }
}, 25000);
if (stateHeartbeat.unref) stateHeartbeat.unref();

const origLog = console.log.bind(console);
console.log = (...args) => {
  origLog(...args);
  const line = args.map(a => (typeof a === "string") ? a : JSON.stringify(a)).join(" ");
  for (const c of sseClients) c.write(`data: ${JSON.stringify(line)}\n\n`);
};

/* ===== 静态资源 + 封面 404 修复 ===== */
const UPLOADS_DIR = path.join(BASE_DIR, "uploads");
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
const DEALERSHIP_DIR = path.join(UPLOADS_DIR, "dealership");
if (!fs.existsSync(DEALERSHIP_DIR)) fs.mkdirSync(DEALERSHIP_DIR, { recursive: true });
const VIDEO_UPLOAD_DIR = path.join(UPLOADS_DIR, "video");
if (!fs.existsSync(VIDEO_UPLOAD_DIR)) fs.mkdirSync(VIDEO_UPLOAD_DIR, { recursive: true });
// [RULE: ai-caption.face-recognition]
const CAPTION_ACTOR_FACE_DIR = path.join(UPLOADS_DIR, 'actor-faces');
if (!fs.existsSync(CAPTION_ACTOR_FACE_DIR)) fs.mkdirSync(CAPTION_ACTOR_FACE_DIR, { recursive: true });
const CAPTION_FACE_TEMP_DIR = path.join(BASE_DIR, 'n8n', 'temp', 'local-subtitles');
fs.mkdirSync(CAPTION_FACE_TEMP_DIR, { recursive: true });
const uploadAliasCache = new Map();
function findUploadAlias(originalName) {
  const target = String(originalName || '').trim();
  if (!target || target.includes('/') || target.includes('\\')) return null;
  if (uploadAliasCache.has(target)) return uploadAliasCache.get(target);
  const matches = [];
  const walk = (directory, depth = 0) => {
    if (depth > 3) return;
    let entries = [];
    try { entries = fs.readdirSync(directory, { withFileTypes: true }); } catch (_) { return; }
    for (const entry of entries) {
      const candidate = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(candidate, depth + 1);
      else if (entry.name === target || entry.name.endsWith(`_${target}`)) matches.push(candidate);
    }
  };
  walk(UPLOADS_DIR);
  const result = matches.sort((left, right) => fs.statSync(right).mtimeMs - fs.statSync(left).mtimeMs)[0] || null;
  if (result) uploadAliasCache.set(target, result);
  return result;
}
app.use(express.static(ADVANCED_TOOLS_PUBLIC_DIR));
app.use(express.static(path.join(BASE_DIR, "public")));
app.use("/images", express.static(UPLOADS_DIR));
app.use('/images', (req, res, next) => {
  let relative;
  try { relative = decodeURIComponent(req.path.replace(/^\/+/, '')).replace(/\\/g, '/'); }
  catch (e) { return next(); }
  if (!relative || relative.includes('\0') || path.posix.isAbsolute(relative) || relative.split('/').includes('..')) return next();
  const root = path.resolve(UPLOADS_DIR);
  const requested = path.resolve(root, relative);
  const insideRoot = path.relative(root, requested);
  if (!insideRoot || insideRoot.startsWith('..' + path.sep) || path.isAbsolute(insideRoot)) return next();
  if (fs.existsSync(requested)) return res.sendFile(requested);

  // Drafts saved during the upload handoff may contain the promoted basename
  // while the source is still in uploads/tmp. Promote it on first read.
  if (!relative.includes('/')) {
    const temporary = path.join(UPLOADS_DIR, 'tmp', relative);
    if (fs.existsSync(temporary)) {
      try { fs.copyFileSync(temporary, requested); } catch (e) {}
      if (fs.existsSync(requested)) return res.sendFile(requested);
      return res.sendFile(temporary);
    }
    const alias = findUploadAlias(relative);
    if (alias) return res.sendFile(alias);
  }
  next();
});

/* ===== Google Sheet motor list ===== */
const MOTOR_SHEET_ID = process.env.MOTOR_SHEET_ID || '1-ZH0qiFzHHrbBQrNZ6NAHSbDuXfSS4v9K19-jIgqZSw';
const MOTOR_SHEET_GID = process.env.MOTOR_SHEET_GID || '0';
const MOTOR_SHEET_CACHE_MS = 2 * 60 * 1000;
const MOTOR_IMAGE_ROOT = process.env.MOTOR_IMAGE_ROOT || 'D:\\ALL BRAND MOTOR PICTURE';
const MOTOR_SHEET_LOCAL_PATH = path.join(ADVANCED_TOOLS_PUBLIC_DIR, 'data', 'motor-list-local.json');
const MOTOR_SHEET_FALLBACK_PATH = path.join(ADVANCED_TOOLS_PUBLIC_DIR, 'data', 'motor-list-fallback.json');
let motorSheetCache = { fetchedAt: 0, data: null };

function readMotorSheetLocalCache() {
  if (larkPrimaryData?.motorCache) return larkPrimaryData.motorCache;
  try {
    const local = JSON.parse(fs.readFileSync(MOTOR_SHEET_LOCAL_PATH, 'utf8'));
    if (!Array.isArray(local.columns) || !Array.isArray(local.rows) || !local.columns.length) return null;
    return local;
  } catch (error) {
    console.error('❌ Failed to read local motor list cache:', error.message);
    return null;
  }
}

function readMotorSheetFallback() {
  try {
    const fallback = JSON.parse(fs.readFileSync(MOTOR_SHEET_FALLBACK_PATH, 'utf8'));
    if (!Array.isArray(fallback.columns) || !Array.isArray(fallback.rows)) return null;
    return fallback;
  } catch (error) {
    console.error('❌ Failed to read motor list fallback cache:', error.message);
    return null;
  }
}

function parseCsvRows(csv) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < csv.length; i++) {
    const ch = csv[i];
    if (ch === '"') {
      if (quoted && csv[i + 1] === '"') { cell += '"'; i++; }
      else quoted = !quoted;
    } else if (ch === ',' && !quoted) {
      row.push(cell); cell = '';
    } else if (ch === '\n' && !quoted) {
      row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(values => values.some(value => String(value || '').trim() !== ''));
}

function parseMotorSheetCsv(csv) {
  const rawRows = parseCsvRows(String(csv || ''));
  if (!rawRows.length) return { columns: [], rows: [] };
  const usedKeys = new Set();
  const columns = rawRows.shift().map((label, index) => {
    const cleanLabel = String(label || '').trim() || `Column ${index + 1}`;
    let key = cleanLabel.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || `column_${index + 1}`;
    let suffix = 2;
    while (usedKeys.has(key)) key = `${key}_${suffix++}`;
    usedKeys.add(key);
    return { label: cleanLabel, key };
  });
  const rows = rawRows.map(values => Object.fromEntries(columns.map((column, index) => [column.key, String(values[index] || '').trim()])));
  return { columns, rows };
}

app.get('/api/motor-list', async (req, res) => {
  const forceRefresh = req.query.refresh === '1';

  // The local Excel snapshot is the stable default source. Use refresh=1 to
  // explicitly try the Google Sheet and obtain the newest online data.
  const local = readMotorSheetLocalCache();
  if (!forceRefresh && local) {
    return res.json({
      ...local,
      success: true,
      source: 'Local Excel cache',
      sourceFile: 'Harga Motor.xlsx'
    });
  }

  if (!forceRefresh && motorSheetCache.data && Date.now() - motorSheetCache.fetchedAt < MOTOR_SHEET_CACHE_MS) {
    return res.json({ success: true, source: 'Google Sheets', fetchedAt: new Date(motorSheetCache.fetchedAt).toISOString(), ...motorSheetCache.data });
  }
  try {
    const exportUrl = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(MOTOR_SHEET_ID)}/export?format=csv&gid=${encodeURIComponent(MOTOR_SHEET_GID)}`;
    const response = await fetch(exportUrl, { headers: { 'User-Agent': 'FB-Group-Publisher/1.0' } });
    if (!response.ok) throw new Error(`Google Sheet returned HTTP ${response.status}`);
    const csv = await response.text();
    const contentType = response.headers.get('content-type') || '';
    if (/text\/html/i.test(contentType) || /<html[\s>]/i.test(csv.slice(0, 500))) {
      throw new Error('Google Sheet is not publicly readable');
    }
    const data = parseMotorSheetCsv(csv);
    motorSheetCache = { fetchedAt: Date.now(), data };
    res.json({ success: true, source: 'Google Sheets', fetchedAt: new Date(motorSheetCache.fetchedAt).toISOString(), ...data });
  } catch (e) {
    console.error('❌ Failed to load Google Sheet motor list:', e.message);
    // Keep the List page usable when Google export is temporarily unavailable.
    if (local) {
      return res.json({
        ...local,
        success: true,
        source: 'Local Excel cache',
        sourceFile: 'Harga Motor.xlsx',
        stale: true,
        warning: 'Google Sheet is temporarily unavailable. Showing the local Excel snapshot.'
      });
    }
    if (motorSheetCache.data) {
      return res.json({
        success: true,
        source: 'Google Sheets stale cache',
        stale: true,
        warning: 'Google Sheet is temporarily unavailable. Showing the last successfully loaded data.',
        fetchedAt: new Date(motorSheetCache.fetchedAt).toISOString(),
        ...motorSheetCache.data
      });
    }
    const fallback = readMotorSheetFallback();
    if (fallback) {
      return res.json({
        ...fallback,
        warning: 'Google Sheet is temporarily unavailable. Showing the local fallback snapshot.'
      });
    }
    res.status(502).json({
      success: false,
      error: 'Unable to load the Google Sheet. Check that it is shared for viewing, then retry.',
      details: e.message
    });
  }
});

function resolveMotorImagePath(rawPath) {
  const raw = String(rawPath || '').trim();
  if (!raw || !/^[A-Za-z]:[\\/]/.test(raw)) return null;
  const root = path.resolve(MOTOR_IMAGE_ROOT);
  const candidate = path.resolve(raw.replace(/[\\/]+/g, path.sep));
  const relative = path.relative(root, candidate);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) return null;
  if (!/\.(png|jpe?g|webp|gif|bmp)$/i.test(candidate)) return null;
  return fs.existsSync(candidate) ? candidate : null;
}

app.get('/api/motor-image', (req, res) => {
  const filePath = resolveMotorImagePath(req.query.path);
  if (!filePath) return res.status(404).send('Motor image not found');
  res.sendFile(filePath);
});

function normaliseMotorDirectoryName(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function findMotorDirectory(parentPath, targetName) {
  if (!fs.existsSync(parentPath)) return null;
  const target = normaliseMotorDirectoryName(targetName);
  if (!target) return null;
  const entry = fs.readdirSync(parentPath, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .find(entry => normaliseMotorDirectoryName(entry.name) === target);
  return entry ? path.join(parentPath, entry.name) : null;
}

function collectMotorImageFiles(directoryPath, result = []) {
  if (!directoryPath || result.length >= 20) return result;
  let entries = [];
  try { entries = fs.readdirSync(directoryPath, { withFileTypes: true }); } catch (error) { return result; }
  for (const entry of entries) {
    if (result.length >= 20) break;
    const filePath = path.join(directoryPath, entry.name);
    if (entry.isDirectory()) collectMotorImageFiles(filePath, result);
    else if (entry.isFile() && /\.(png|jpe?g|webp|gif|bmp)$/i.test(entry.name)) result.push(filePath);
  }
  return result;
}

app.get('/api/motor-images', (req, res) => {
  const brandDirectory = findMotorDirectory(MOTOR_IMAGE_ROOT, req.query.brand);
  const modelDirectory = brandDirectory ? findMotorDirectory(brandDirectory, req.query.model) : null;
  if (!modelDirectory) return res.json({ success: true, images: [] });

  const publicImages = collectMotorImageFiles(modelDirectory).map(filePath => ({
    label: path.relative(modelDirectory, filePath).split(path.sep).join(' / '),
    path: filePath,
    url: '/api/motor-image?path=' + encodeURIComponent(filePath)
  }));
  res.json({ success: true, images: publicImages });
});

const POSTER_OUTPUT_DIR = path.join(UPLOADS_DIR, 'posters');
if (!fs.existsSync(POSTER_OUTPUT_DIR)) fs.mkdirSync(POSTER_OUTPUT_DIR, { recursive: true });

function cleanPosterValue(value) {
  return String(value ?? '').trim();
}

function safePosterFileName(value) {
  return cleanPosterValue(value)
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'poster';
}

function posterSourceForN8n(item) {
  if (!item || typeof item !== 'object') return null;
  const rawPath = cleanPosterValue(item.path || item.localPath);
  const publicBaseUrl = cleanPosterValue(process.env.PUBLIC_BASE_URL || 'http://host.docker.internal:3000');
  const result = {
    label: cleanPosterValue(item.label),
    url: cleanPosterValue(item.url)
  };
  if (rawPath && /^[A-Za-z]:[\\/]/.test(rawPath)) {
    result.path = rawPath;
    result.fetchUrl = `${publicBaseUrl}/api/motor-image?path=${encodeURIComponent(rawPath)}`;
  }
  return result;
}

// [RULE: ai-caption.webhook]
const SOCIAL_IMAGE_EXTENSIONS = /\.(png|jpe?g|webp|gif)$/i;
const SOCIAL_VIDEO_EXTENSIONS = /\.(mp4|m4v|mov|webm|mkv|avi)$/i;

function resolveCaptionMediaReference(value) {
  const reference = String(value || '').trim().replace(/\\/g, '/');
  const parts = reference.split('/');
  if (!reference || reference.includes('\0') || path.posix.isAbsolute(reference) || parts.includes('..')) {
    throw new Error('AI caption media must be an uploaded project file.');
  }
  const candidate = path.resolve(UPLOADS_DIR, reference);
  const relative = path.relative(path.resolve(UPLOADS_DIR), candidate);
  if (!relative || relative.startsWith('..' + path.sep) || path.isAbsolute(relative) || !fs.existsSync(candidate)) {
    throw new Error('AI caption media file is missing from the worker uploads directory.');
  }
  const name = path.basename(candidate);
  const kind = SOCIAL_VIDEO_EXTENSIONS.test(name) ? 'video' : SOCIAL_IMAGE_EXTENSIONS.test(name) ? 'image' : '';
  if (!kind) throw new Error('AI caption media must be a supported image or video file.');
  return { reference, name, kind };
}

function captionMediaUrl(reference) {
  const publicBaseUrl = cleanPosterValue(process.env.PUBLIC_BASE_URL || `http://127.0.0.1:${PORT}`).replace(/\/+$/, '');
  return `${publicBaseUrl}/images/${String(reference).split('/').map(encodeURIComponent).join('/')}`;
}

function normalizeCaptionPlatforms(value) {
  const values = Array.isArray(value) ? value : String(value || '').split(',');
  return [...new Set(values.map(item => String(item).trim().toLowerCase()).filter(item => ['tiktok', 'facebook', 'threads'].includes(item)))];
}

// [RULE: ai-caption.templates]
function parseCaptionTemplate(raw, id) {
  const text = String(raw || '').replace(/^\uFEFF/, '');
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  const frontMatter = {};
  const body = match ? match[2].trim() : text.trim();
  if (match) {
    for (const line of match[1].split(/\r?\n/)) {
      const separator = line.indexOf(':');
      if (separator < 1) continue;
      const key = line.slice(0, separator).trim();
      const value = line.slice(separator + 1).trim();
      if (!key || !value) continue;
      if (value.startsWith('[') && value.endsWith(']')) {
        try { frontMatter[key] = JSON.parse(value); continue; } catch (_) { /* use scalar fallback */ }
      }
      frontMatter[key] = value.replace(/^(['"])(.*)\1$/, '$2');
    }
  }
  if (!body) throw new Error(`Caption template ${id} is empty.`);
  const fixedTags = Array.isArray(frontMatter.fixed_tags)
    ? frontMatter.fixed_tags.map(tag => String(tag).trim()).filter(Boolean)
    : String(frontMatter.fixed_tags || '').split(',').map(tag => tag.trim()).filter(Boolean);
  return {
    id,
    name: String(frontMatter.name || id.replace(/\.md$/i, '')).trim(),
    description: String(frontMatter.description || '').trim(),
    googleMapsUrl: String(body.match(/RH RIDER HUB MOTOR \(M\) SDN BHD\r?\n(https?:\/\/[^\s]+)/i)?.[1] || '').trim(),
    fixedTags,
    body,
  };
}

function captionTemplatePath(id) {
  const safeId = String(id || '').trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*\.md$/i.test(safeId) || path.basename(safeId) !== safeId) {
    throw new Error('Invalid caption template.');
  }
  const candidate = path.resolve(CAPTION_TEMPLATE_DIR, safeId);
  const relative = path.relative(CAPTION_TEMPLATE_DIR, candidate);
  if (!relative || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) throw new Error('Invalid caption template.');
  return candidate;
}

function readCaptionTemplate(id) {
  const filename = String(id || '').trim();
  const filePath = captionTemplatePath(filename);
  const stat = fs.statSync(filePath);
  if (!stat.isFile() || stat.size > MAX_CAPTION_TEMPLATE_BYTES) throw new Error('Caption template is missing or too large.');
  const fileTemplate = parseCaptionTemplate(fs.readFileSync(filePath, 'utf8'), filename);
  const profile = typeof SETTINGS !== 'undefined' ? SETTINGS.captionProfile : null;
  if (!profile || filename !== DEFAULT_CAPTION_TEMPLATE_ID || !String(profile.templateBody || '').trim()) return fileTemplate;
  const body = String(profile.templateBody).trim();
  const googleMapsUrl = String(profile.templateGoogleMapsUrl || body.match(/RH RIDER HUB MOTOR \(M\) SDN BHD\r?\n(https?:\/\/[^\s]+)/i)?.[1] || '').trim();
  return {
    ...fileTemplate,
    name: String(profile.templateName || fileTemplate.name).trim(),
    description: String(profile.templateDescription || fileTemplate.description).trim(),
    googleMapsUrl,
    fixedTags: Array.isArray(profile.templateFixedTags) ? profile.templateFixedTags : fileTemplate.fixedTags,
    body,
  };
}

function readCaptionRecipeHandbook() {
  const stat = fs.statSync(CAPTION_RECIPE_HANDBOOK_PATH);
  if (!stat.isFile() || stat.size > MAX_CAPTION_RECIPE_HANDBOOK_BYTES) throw new Error('Caption Recipe handbook is missing or too large.');
  return fs.readFileSync(CAPTION_RECIPE_HANDBOOK_PATH, 'utf8').replace(/^\uFEFF/, '').trim();
}

function captionRecipeSnapshot(profile, templateBody) {
  return buildCaptionRecipe(profile?.captionPrompt, templateBody || profile?.templateBody || '');
}

function normalizeCaptionTemplateGoogleMapsUrl(value) {
  const url = String(value || '').trim();
  if (!url || url.length > MAX_CAPTION_TEMPLATE_URL_LENGTH || /[\r\n]/.test(url)) {
    throw new Error('Google Maps link is required and must be 2048 characters or fewer.');
  }
  let parsed;
  try { parsed = new URL(url); } catch (_) { throw new Error('Google Maps link must be a valid URL.'); }
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Google Maps link must use HTTP or HTTPS.');
  return url;
}

function normalizeCaptionActorName(value) {
  const name = String(value || '').trim();
  if (!name || name.length > 100 || /[\r\n]/.test(name)) throw new Error('Actor name is required and must be 100 characters or fewer.');
  return name;
}

function normalizeCaptionActorContact(value) {
  const contact = String(value || '').trim();
  if (!contact || contact.length > MAX_CAPTION_TEMPLATE_URL_LENGTH || /[\r\n]/.test(contact)) throw new Error('Contact information is required and must be 2048 characters or fewer.');
  return contact;
}

function isUnknownCaptionActor(actor) {
  return String(actor?.name || '').trim().toLowerCase() === 'unknown';
}

function replaceGenericCaptionContact(value, actorContact) {
  const caption = String(value || '').trim();
  const contact = String(actorContact || '').trim();
  if (!caption || !contact) return caption;
  return caption.replace(/(📞\s*)PM kami untuk maklumat lanjut\.?/gi, `$1${contact}`);
}

// [RULE: ai-caption.face-recognition]
function captionActorFaceFilePath(relativeName) {
  const raw = String(relativeName || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!/^actor-faces\/[A-Za-z0-9][A-Za-z0-9._-]*\.(?:png|jpe?g|webp)$/i.test(raw)) return null;
  const candidate = path.resolve(UPLOADS_DIR, raw);
  const relative = path.relative(path.resolve(CAPTION_ACTOR_FACE_DIR), candidate);
  if (!relative || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) return null;
  return candidate;
}

// [RULE: ai-caption.face-recognition]
function captionActorFaceUrl(relativeName) {
  const filePath = captionActorFaceFilePath(relativeName);
  if (!filePath || !fs.existsSync(filePath)) return '';
  return '/images/' + path.relative(UPLOADS_DIR, filePath).split(path.sep).map(encodeURIComponent).join('/');
}

function normalizeCaptionTag(value) {
  const tag = String(value || '').trim().replace(/^#+/, '');
  if (!tag || tag.length > 99 || /[\r\n]/.test(tag) || !/^[\p{L}\p{N}_-]+$/u.test(tag)) {
    throw new Error('Tag is required and may contain only letters, numbers, underscores or hyphens.');
  }
  return '#' + tag;
}

function captionTemplateForActor(template, actor) {
  const actorName = normalizeCaptionActorName(actor.name);
  const contact = normalizeCaptionActorContact(actor.whatsappUrl);
  const whatsappLine = /(\bWAN-\s*)[^\r\n]+/i;
  const body = template.body.includes('{{actor_contact}}')
    ? template.body.replace(/\{\{actor_contact\}\}/g, `WAN- ${actorName} - ${contact}`)
    : whatsappLine.test(template.body)
      ? template.body.replace(whatsappLine, `${actorName} - ${contact}`)
      : template.body;
  return {
    ...template,
    body: body.replace(/\{\{actor\}\}/g, actorName),
    actorId: actor.id,
    actorName: actor.name,
  };
}

function updateCaptionTemplateGoogleMapsUrl(id, value) {
  const filename = String(id || '').trim();
  const filePath = captionTemplatePath(filename);
  const googleMapsUrl = normalizeCaptionTemplateGoogleMapsUrl(value);
  const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
  const updated = raw.replace(/(RH RIDER HUB MOTOR \(M\) SDN BHD\r?\n)https?:\/\/[^\s]+/i, (_, prefix) => prefix + googleMapsUrl);
  if (updated === raw) throw new Error('Caption template Google Maps link is missing.');
  const current = readCaptionTemplate(filename);
  const profile = normalizeCaptionProfile({
    ...(SETTINGS.captionProfile || {}),
    templateName: current.name,
    templateDescription: current.description,
    templateBody: current.body.replace(/(RH RIDER HUB MOTOR \(M\) SDN BHD\r?\n)https?:\/\/[^\s]+/i, (_, prefix) => prefix + googleMapsUrl),
    templateGoogleMapsUrl: googleMapsUrl,
  });
  SETTINGS.captionProfile = profile;
  SETTINGS.captionProfiles = SETTINGS.captionProfiles.map(item => item.id === profile.id ? profile : item);
  SETTINGS.activeCaptionProfileId = profile.id;
  saveSettings();
  return readCaptionTemplate(filename);
}

function captionMediaPayload(input) {
  const media = Array.isArray(input?.media) ? input.media : [];
  if (!media.length || media.length > 10) throw new Error('AI caption requires 1 to 10 media files.');
  const resolved = media.map(item => resolveCaptionMediaReference(typeof item === 'string' ? item : item?.reference || item?.filename));
  const kinds = new Set(resolved.map(item => item.kind));
  if (kinds.has('image') && kinds.has('video')) throw new Error('AI Social Content cannot mix photos and videos.');
  return {
    media: resolved.map(item => ({ ...item, url: captionMediaUrl(item.reference) })),
    platforms: normalizeCaptionPlatforms(input?.platforms),
  };
}

function validateSocialMediaReferences(value) {
  const media = Array.isArray(value) ? value : [];
  if (!media.length || media.length > 10) throw new Error('Social content requires 1 to 10 media files.');
  const resolved = media.map(item => resolveCaptionMediaReference(typeof item === 'string' ? item : item?.reference || item?.filename));
  const kinds = new Set(resolved.map(item => item.kind));
  if (kinds.has('image') && kinds.has('video')) throw new Error('Social content cannot mix photos and videos.');
  return resolved;
}

// [RULE: ai-caption.templates]
app.get('/api/ai-caption-template', (req, res) => {
  try {
    const template = readCaptionTemplate(DEFAULT_CAPTION_TEMPLATE_ID);
    res.json({ id: template.id, name: template.name, description: template.description, googleMapsUrl: template.googleMapsUrl });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message || 'Unable to load caption template' });
  }
});

// [RULE: ai-caption.templates]
app.post('/api/ai-caption-template', (req, res) => {
  try {
    const template = updateCaptionTemplateGoogleMapsUrl(DEFAULT_CAPTION_TEMPLATE_ID, req.body?.googleMapsUrl);
    res.json({ success: true, id: template.id, name: template.name, description: template.description, googleMapsUrl: template.googleMapsUrl });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message || 'Unable to save caption template' });
  }
});

// [RULE: ai-caption.templates]
app.get('/api/ai-caption-prompt-handbook', (req, res) => {
  try {
    res.json({ success: true, content: readCaptionRecipeHandbook() });
  } catch (error) {
    res.status(503).json({ success: false, error: 'Caption Recipe handbook is unavailable' });
  }
});

// [RULE: ai-caption.actors]
app.get('/api/caption-actors', async (req, res) => {
  try {
    if (!mysqlLocalStore) return res.status(503).json({ success: false, error: 'Caption actor database is unavailable' });
    res.json({ actors: await mysqlLocalStore.listCaptionActors() });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message || 'Unable to load caption actors' });
  }
});

// [RULE: ai-caption.actors]
app.post('/api/caption-actors', async (req, res) => {
  try {
    if (!mysqlLocalStore) return res.status(503).json({ success: false, error: 'Caption actor database is unavailable' });
    const existingActor = req.body?.id ? await mysqlLocalStore.getCaptionActor(req.body.id) : null;
    const requestedName = normalizeCaptionActorName(req.body?.name);
    if (existingActor && isUnknownCaptionActor(existingActor) && requestedName !== 'unknown') {
      return res.status(400).json({ success: false, error: 'The unknown Actor name is locked; only its contact can be changed.' });
    }
    if ((!existingActor || !isUnknownCaptionActor(existingActor)) && requestedName.toLowerCase() === 'unknown') {
      return res.status(400).json({ success: false, error: 'The name unknown is reserved for the protected fallback Actor.' });
    }
    const actor = await mysqlLocalStore.saveCaptionActor({
      id: req.body?.id,
      name: requestedName,
      whatsappUrl: normalizeCaptionActorContact(req.body?.whatsappUrl),
    });
    if (!actor) return res.status(404).json({ success: false, error: 'Caption actor was not found' });
    res.json({ success: true, actor });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message || 'Unable to save caption actor' });
  }
});

// [RULE: ai-caption.actors]
app.delete('/api/caption-actors/:id', async (req, res) => {
  try {
    if (!mysqlLocalStore) return res.status(503).json({ success: false, error: 'Caption actor database is unavailable' });
    const actor = await mysqlLocalStore.getCaptionActor(req.params.id);
    if (!actor) return res.status(404).json({ success: false, error: 'Caption actor was not found' });
    if (isUnknownCaptionActor(actor)) return res.status(400).json({ success: false, error: 'The unknown Actor cannot be deleted.' });
    const faces = await mysqlLocalStore.listCaptionActorFaces(req.params.id);
    for (const face of faces) {
      const facePath = captionActorFaceFilePath(face.imagePath);
      if (facePath && fs.existsSync(facePath)) {
        fs.unlinkSync(facePath);
      }
    }
    const deleted = await mysqlLocalStore.deleteCaptionActor(actor.id);
    if (!deleted) return res.status(404).json({ success: false, error: 'Caption actor was not found' });
    res.json({ success: true });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message || 'Unable to delete caption actor' });
  }
});

// [RULE: ai-caption.face-recognition]
app.get('/api/caption-actors/:id/faces', async (req, res) => {
  try {
    if (!mysqlLocalStore) return res.status(503).json({ success: false, error: 'Caption actor database is unavailable' });
    const actor = await mysqlLocalStore.getCaptionActor(req.params.id);
    if (!actor) return res.status(404).json({ success: false, error: 'Caption actor was not found' });
    const faces = await mysqlLocalStore.listCaptionActorFaces(actor.id);
    res.json({ actor, faces: faces.map(face => ({ ...face, url: captionActorFaceUrl(face.imagePath) })) });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message || 'Unable to load Actor face examples' });
  }
});

// [RULE: ai-caption.face-recognition]
app.post('/api/caption-actors/:id/faces', async (req, res) => {
  let savedPath = '';
  try {
    if (!mysqlLocalStore) return res.status(503).json({ success: false, error: 'Caption actor database is unavailable' });
    const actor = await mysqlLocalStore.getCaptionActor(req.params.id);
    if (!actor) return res.status(404).json({ success: false, error: 'Caption actor was not found' });
    if (isUnknownCaptionActor(actor)) return res.status(400).json({ success: false, error: 'The unknown Actor has no editable face photos.' });
    const name = String(req.body?.name || '').trim();
    const dataBase64 = String(req.body?.dataBase64 || '').trim();
    if (!name || !dataBase64) return res.status(400).json({ success: false, error: 'Face image name and data are required' });
    if (path.basename(name) !== name || name.includes('..')) return res.status(400).json({ success: false, error: 'Invalid Actor face image name' });
    const media = validateMediaUpload(name, dataBase64);
    if (!['.png', '.jpg', '.jpeg', '.webp'].includes(media.extension.toLowerCase())) {
      return res.status(415).json({ success: false, error: 'Actor face must be a PNG, JPG or WEBP image' });
    }
    if (media.buffer.length > 8 * 1024 * 1024) {
      return res.status(413).json({ success: false, error: 'Actor face image must be 8 MB or smaller' });
    }
    const safeName = `${actor.id}-${Date.now()}-${media.safeName}`;
    savedPath = `actor-faces/${safeName}`;
    const filePath = captionActorFaceFilePath(savedPath);
    if (!filePath) return res.status(400).json({ success: false, error: 'Invalid Actor face image path' });
    fs.writeFileSync(filePath, media.buffer);
    const face = await mysqlLocalStore.saveCaptionActorFace({ actorId: actor.id, imagePath: savedPath });
    if (!face) throw new Error('Unable to save Actor face example');
    res.json({ success: true, actor, face: { ...face, url: captionActorFaceUrl(face.imagePath) } });
  } catch (error) {
    if (savedPath) {
      const filePath = captionActorFaceFilePath(savedPath);
      if (filePath && fs.existsSync(filePath)) { try { fs.unlinkSync(filePath); } catch (_) {} }
    }
    const status = error.code === 'media_too_large' ? 413 : error.code === 'unsupported_media_type' || error.code === 'media_signature_mismatch' ? 415 : 400;
    res.status(status).json({ success: false, error: error.message || 'Unable to save Actor face example' });
  }
});

// [RULE: ai-caption.face-recognition]
app.delete('/api/caption-actor-faces/:id', async (req, res) => {
  try {
    if (!mysqlLocalStore) return res.status(503).json({ success: false, error: 'Caption actor database is unavailable' });
    const face = await mysqlLocalStore.getCaptionActorFace(req.params.id);
    if (!face) return res.status(404).json({ success: false, error: 'Actor face example was not found' });
    const actor = await mysqlLocalStore.getCaptionActor(face.actorId);
    if (isUnknownCaptionActor(actor)) return res.status(400).json({ success: false, error: 'The unknown Actor has no editable face photos.' });
    const filePath = captionActorFaceFilePath(face.imagePath);
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
    const deleted = await mysqlLocalStore.deleteCaptionActorFace(face.id);
    if (!deleted) return res.status(404).json({ success: false, error: 'Actor face example was not found' });
    res.json({ success: true });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message || 'Unable to delete Actor face example' });
  }
});

// [RULE: ai-caption.tags]
app.get('/api/caption-tags', async (req, res) => {
  try {
    if (!mysqlLocalStore) return res.status(503).json({ success: false, error: 'Caption tag database is unavailable' });
    res.json({ tags: await mysqlLocalStore.listCaptionTags() });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message || 'Unable to load caption tags' });
  }
});

// [RULE: ai-caption.tags]
app.post('/api/caption-tags', async (req, res) => {
  try {
    if (!mysqlLocalStore) return res.status(503).json({ success: false, error: 'Caption tag database is unavailable' });
    const tag = await mysqlLocalStore.saveCaptionTag({ id: req.body?.id, tag: normalizeCaptionTag(req.body?.tag) });
    if (!tag) return res.status(404).json({ success: false, error: 'Caption tag was not found' });
    res.json({ success: true, tag });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message || 'Unable to save caption tag' });
  }
});

// [RULE: ai-caption.tags]
app.delete('/api/caption-tags/:id', async (req, res) => {
  try {
    if (!mysqlLocalStore) return res.status(503).json({ success: false, error: 'Caption tag database is unavailable' });
    const deleted = await mysqlLocalStore.deleteCaptionTag(req.params.id);
    if (!deleted) return res.status(404).json({ success: false, error: 'Caption tag was not found' });
    res.json({ success: true });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message || 'Unable to delete caption tag' });
  }
});

// [RULE: ai-caption.tag-connections]
app.get('/api/caption-tag-connections', async (req, res) => {
  try {
    if (!mysqlLocalStore) return res.status(503).json({ success: false, error: 'Caption tag database is unavailable' });
    res.json({ connections: await mysqlLocalStore.listCaptionTagConnections() });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message || 'Unable to load caption tag connections' });
  }
});

// [RULE: ai-caption.tag-connections]
app.post('/api/caption-tag-connections', async (req, res) => {
  res.status(410).json({ success: false, error: 'Undirected tag connections are retired; use the one-parent tag tree.' });
});

// [RULE: ai-caption.tag-connections]
app.delete('/api/caption-tag-connections/:tagId/:connectedTagId', async (req, res) => {
  try {
    if (!mysqlLocalStore) return res.status(503).json({ success: false, error: 'Caption tag database is unavailable' });
    const deleted = await mysqlLocalStore.deleteCaptionTagConnection({ tagId: req.params.tagId, connectedTagId: req.params.connectedTagId });
    if (!deleted) return res.status(404).json({ success: false, error: 'Caption tag connection was not found' });
    res.json({ success: true });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message || 'Unable to delete caption tag connection' });
  }
});

// [RULE: ai-caption.tag-tree]
app.get('/api/caption-tag-tree', async (req, res) => {
  try {
    if (!mysqlLocalStore) return res.status(503).json({ success: false, error: 'Caption tag database is unavailable' });
    res.json({ nodes: await mysqlLocalStore.listCaptionTagTree() });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message || 'Unable to load caption tag tree' });
  }
});

// [RULE: ai-caption.tag-tree]
app.post('/api/caption-tag-tree', async (req, res) => {
  try {
    if (!mysqlLocalStore) return res.status(503).json({ success: false, error: 'Caption tag database is unavailable' });
    res.json({ success: true, nodes: await mysqlLocalStore.saveCaptionTagTree(req.body?.nodes) });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message || 'Unable to save caption tag tree' });
  }
});

function captionRequestError(message, statusCode = 400, code = '') {
  return Object.assign(new Error(message), { statusCode, ...(code ? { code } : {}) });
}

function requestCaptionWebhook(url, options = {}) {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const transport = target.protocol === 'https:' ? https : http;
    const body = String(options.body || '');
    const headers = {
      ...(options.headers || {}),
      'Content-Length': Buffer.byteLength(body),
    };
    let settled = false;
    let timeout = null;
    const finish = (handler, value) => {
      if (settled) return;
      settled = true;
      if (timeout) clearTimeout(timeout);
      handler(value);
    };
    const request = transport.request(target, {
      method: options.method || 'GET',
      headers,
    }, response => {
      const chunks = [];
      response.setEncoding('utf8');
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => {
        const status = Number(response.statusCode || 0);
        finish(resolve, {
          ok: status >= 200 && status < 300,
          status,
          text: async () => chunks.join(''),
        });
      });
      response.on('error', error => finish(reject, error));
    });
    timeout = setTimeout(() => {
      const error = new Error(`Caption webhook request timed out after ${CAPTION_WEBHOOK_TIMEOUT_MS / 1000} seconds`);
      error.code = 'TIMEOUT';
      request.destroy(error);
    }, CAPTION_WEBHOOK_TIMEOUT_MS);
    request.on('error', error => finish(reject, error));
    if (body) request.write(body);
    request.end();
  });
}

// [RULE: ai-caption.generation]
async function generateAiCaption(input = {}) {
  if (!N8N_CAPTION_WEBHOOK_URL) throw captionRequestError('N8N_CAPTION_WEBHOOK_URL is not configured', 503, 'caption_webhook_not_configured');
  if (!mysqlLocalStore) throw captionRequestError('Caption actor database is unavailable', 503);
  const payload = captionMediaPayload(input);
  const template = readCaptionTemplate(DEFAULT_CAPTION_TEMPLATE_ID);
  const captionProfile = normalizeCaptionProfile(SETTINGS.captionProfile || DEFAULT_TIKTOK_CAPTION_PROFILE);
  const autoActor = input?.autoActor === true;
  const actor = autoActor ? null : await mysqlLocalStore.getCaptionActor(input?.actorId);
  if (!autoActor && !actor) throw captionRequestError('A valid caption actor is required', 400);
  const [tagDictionary, tagTree] = await Promise.all([
    mysqlLocalStore.listCaptionTags(),
    mysqlLocalStore.listCaptionTagTree(),
  ]);
  const captionProfileForN8n = {
    ...captionProfile,
    filePollingLimit: Math.max(CAPTION_JOB_POLLING_MINIMUM, Number(captionProfile.filePollingLimit) || CAPTION_JOB_POLLING_MINIMUM),
    templateBody: template.body,
    templateName: template.name,
    templateDescription: template.description,
    templateGoogleMapsUrl: template.googleMapsUrl,
    templateFixedTags: template.fixedTags,
  };
  const requestBody = JSON.stringify({
    media: payload.media.map(item => ({ url: item.url, name: item.name, kind: item.kind })),
    platforms: payload.platforms,
    style: captionProfile.style || captionProfile.language || 'rh-malaysian-malay',
    autoActor,
    captionProfile: captionProfileForN8n,
    n8nProjectRoot: path.join(BASE_DIR, 'n8n'),
    publisherProjectRoot: BASE_DIR,
    template: { ...(actor ? captionTemplateForActor(template, actor) : template), tagDictionary: tagDictionary.map(item => item.tag) },
  });
  let response;
  let result = {};
  let caption = '';
  const maxAttempts = autoActor ? 1 : 2;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    response = await requestCaptionWebhook(N8N_CAPTION_WEBHOOK_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(N8N_CAPTION_WEBHOOK_SECRET ? { 'X-Caption-Webhook-Secret': N8N_CAPTION_WEBHOOK_SECRET } : {}),
      },
      body: requestBody,
    });
    const responseText = await response.text();
    try { result = JSON.parse(responseText); } catch (_) { result = {}; }
    caption = String(result.caption || '').trim();
    if (response.ok && result.success !== false && caption) break;
    if (attempt === 0 && (!response.ok || !caption)) await new Promise(resolve => setTimeout(resolve, 300));
  }
  const script = String(result.script || '').trim();
  if ((!response.ok || result.success === false || !caption) && !script) {
    throw captionRequestError(result.error || 'n8n did not return a caption', 502);
  }
  const actorMatch = result.actorMatch && typeof result.actorMatch === 'object'
    ? {
      status: String(result.actorMatch.status || 'unknown').trim() || 'unknown',
      actorId: result.actorMatch.actorId === null || result.actorMatch.actorId === undefined || result.actorMatch.actorId === '' ? null : (Number.isSafeInteger(Number(result.actorMatch.actorId)) ? Number(result.actorMatch.actorId) : null),
      actorName: String(result.actorMatch.actorName || '').trim(),
      confidence: Number.isFinite(Number(result.actorMatch.confidence)) ? Number(result.actorMatch.confidence) : 0,
      ...(result.actorMatch.reason ? { reason: String(result.actorMatch.reason).trim() } : {}),
    }
    : undefined;
  const shouldUseUnknownActor = autoActor && (actorMatch?.status === 'unknown' || !actorMatch?.actorName);
  const unknownActor = shouldUseUnknownActor ? await mysqlLocalStore.getUnknownCaptionActor() : null;
  if (shouldUseUnknownActor && !unknownActor) throw captionRequestError('The protected unknown Actor is missing', 503);
  const captionActorName = actor
    ? normalizeCaptionActorName(actor.name)
    : actorMatch?.status === 'matched' && actorMatch.actorName ? normalizeCaptionActorName(actorMatch.actorName) : '';
  const actorWhatsApp = actor
    ? normalizeCaptionActorContact(actor.whatsappUrl)
    : actorMatch?.status === 'matched' && actorMatch.actorName && result.actorMatch.actorWhatsApp
      ? normalizeCaptionActorContact(result.actorMatch.actorWhatsApp)
      : unknownActor
        ? normalizeCaptionActorContact(unknownActor.whatsappUrl)
        : '';
  const actorContact = captionActorName && actorWhatsApp
    ? `${captionActorName} - ${actorWhatsApp}`
    : actorWhatsApp || 'PM kami untuk maklumat lanjut.';
  // [RULE: ai-caption.tag-tree]
  const selectedTags = Array.isArray(result.tags) ? result.tags : [];
  const expandedTags = expandCaptionTagAncestors(selectedTags, tagDictionary, tagTree);
  const captionWithAncestors = injectExpandedCaptionTags(caption, selectedTags, expandedTags);
  const captionWithActorContact = unknownActor ? replaceGenericCaptionContact(captionWithAncestors, actorContact) : captionWithAncestors;
  const captionSource = result?.opening || result?.variables?.opening ? result : captionWithActorContact;
  const renderedCaption = renderGeneratedCaption(captionSource, {
    templateBody: template.body,
    tags: expandedTags,
    actorName: captionActorName,
    actorContact,
  });
  const safeCaption = renderedCaption || caption || 'Jom singgah ke RH Motor untuk melihat pilihan kenderaan yang sesuai.';
  return {
    success: true,
    title: String(result.title || '').trim(),
    caption: safeCaption,
    ...(script ? { script } : {}),
    ...(actorMatch ? { actorMatch } : {}),
    ...(result.templateId ? { templateId: String(result.templateId).trim() } : { templateId: template.id }),
    ...(Array.isArray(result.tags) ? { tags: expandedTags } : {}),
    provider: captionProfile.captionProvider,
    model: String(result.model || result.geminiModelUsed || captionProfile.captionModel),
    fallbackUsed: result.fallbackUsed === true,
    captionProfileId: captionProfile.id,
    captionProfileVersion: captionProfile.version,
  };
}

function cleanupCaptionJobs() {
  const cutoff = Date.now() - CAPTION_JOB_TTL_MS;
  for (const [jobId, job] of captionJobs) {
    if (job.updatedAt < cutoff) captionJobs.delete(jobId);
  }
}

function reconcileQuickUploadSchedule(scheduleId, quickUploadToken, result = null, errorMessage = '') {
  const id = Number(scheduleId);
  if (!Number.isSafeInteger(id) || id <= 0) return false;
  const row = db.prepare('SELECT id, status, snapshot FROM schedules WHERE id=?').get(id);
  if (!row || row.status !== 'pending') return false;
  let snapshot;
  try { snapshot = JSON.parse(row.snapshot || '{}'); } catch (_) { snapshot = null; }
  if (!snapshot?.extra?.quickUpload || snapshot.extra.quickUploadPending !== true) return false;
  const expectedToken = String(snapshot.extra.quickUploadToken || '').trim();
  if (expectedToken && String(quickUploadToken || '').trim() !== expectedToken) return false;

  if (errorMessage) {
    const message = String(errorMessage).trim().slice(0, 1000);
    snapshot.error = message;
    snapshot.extra = { ...(snapshot.extra || {}), quickUploadError: message };
  } else {
    const caption = String(result?.caption || '').trim();
    if (!caption) throw new Error('AI caption generation returned no caption');
    const script = String(result?.script || '').trim();
    const title = String(result?.title || '').trim()
      || script.split(/\r?\n/).map(line => line.trim()).find(Boolean)
      || caption.split(/\r?\n/).map(line => line.trim()).find(Boolean)
      || (snapshot.extra.quickUploadPlatform === 'facebook' ? 'Facebook Group Post' : 'TikTok Social Post');
    snapshot.name = title.slice(0, 100);
    snapshot.message = caption.slice(0, 2200);
    snapshot.messageHtml = '';
    delete snapshot.error;
    snapshot.extra = {
      ...(snapshot.extra || {}),
      quickUploadPending: false,
      quickUploadError: '',
      aiGenerated: true,
      ...(script ? { script } : {}),
      ...(result?.actorMatch ? { actorMatch: result.actorMatch } : {}),
      ...(result?.templateId ? { templateId: result.templateId } : {}),
      ...(Array.isArray(result?.tags) ? { tags: result.tags } : {}),
      ...(result?.captionProfileId ? { captionProfileId: result.captionProfileId } : {}),
      ...(result?.captionProfileVersion ? { captionProfileVersion: result.captionProfileVersion } : {}),
    };
  }
  const updated = db.prepare("UPDATE schedules SET snapshot=? WHERE id=? AND status='pending'")
    .run(JSON.stringify(snapshot), id);
  if (updated.changes) broadcastState('schedules');
  return updated.changes === 1;
}

function queueCaptionJob(input) {
  cleanupCaptionJobs();
  const key = String(input?.idempotencyKey || '').trim().slice(0, 200);
  if (key) {
    const existing = [...captionJobs.values()].find(job => job.key === key && job.updatedAt >= Date.now() - CAPTION_JOB_TTL_MS);
    if (existing) return existing;
  }
  const job = {
    id: randomUUID(),
    key,
    status: 'queued',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    result: null,
    error: '',
    scheduleId: input?.scheduleId,
    quickUploadToken: input?.quickUploadToken,
  };
  captionJobs.set(job.id, job);
  Promise.resolve().then(async () => {
    job.status = 'running';
    job.updatedAt = Date.now();
    job.result = await generateAiCaption(input);
    reconcileQuickUploadSchedule(job.scheduleId, job.quickUploadToken, job.result);
    job.status = 'succeeded';
    job.updatedAt = Date.now();
  }).catch(error => {
    job.status = 'failed';
    job.error = String(error?.message || error || 'AI caption generation failed').slice(0, 1000);
    job.updatedAt = Date.now();
    try { reconcileQuickUploadSchedule(job.scheduleId, job.quickUploadToken, null, job.error); } catch (reconcileError) { console.error('Quick-upload schedule reconciliation failed:', reconcileError.message); }
    console.error('AI caption job failed:', job.error);
  });
  return job;
}

function publicCaptionJob(job) {
  return {
    success: job.status !== 'failed',
    jobId: job.id,
    status: job.status,
    ...(job.status === 'succeeded' ? { result: job.result } : {}),
    ...(job.status === 'failed' ? { error: job.error } : {}),
  };
}

// [RULE: ai-caption.generation]
app.post('/api/ai-caption', async (req, res) => {
  try {
    res.json(await generateAiCaption(req.body || {}));
  } catch (error) {
    const status = error.statusCode || (error.name === 'AbortError' || error.code === 'TIMEOUT' ? 504 : 400);
    console.error('AI caption generation failed:', error.message);
    res.status(status).json({ success: false, ...(error.code ? { code: error.code } : {}), error: error.message || 'AI caption generation failed' });
  }
});

// [RULE: ai-caption.generation]
app.post('/api/ai-caption/jobs', (req, res) => {
  try {
    const input = req.body || {};
    if (!N8N_CAPTION_WEBHOOK_URL) {
      reconcileQuickUploadSchedule(input.scheduleId, input.quickUploadToken, null, 'N8N_CAPTION_WEBHOOK_URL is not configured');
      return res.status(503).json({ success: false, code: 'caption_webhook_not_configured', error: 'N8N_CAPTION_WEBHOOK_URL is not configured' });
    }
    if (!mysqlLocalStore) {
      reconcileQuickUploadSchedule(input.scheduleId, input.quickUploadToken, null, 'Caption actor database is unavailable');
      return res.status(503).json({ success: false, error: 'Caption actor database is unavailable' });
    }
    const job = queueCaptionJob(input);
    res.status(202).json({ success: true, jobId: job.id, status: job.status });
  } catch (error) {
    res.status(error.statusCode || 400).json({ success: false, error: error.message || 'Unable to queue AI caption generation' });
  }
});

// [RULE: ai-caption.generation]
app.get('/api/ai-caption/jobs/:jobId', (req, res) => {
  cleanupCaptionJobs();
  const job = captionJobs.get(String(req.params.jobId || '').trim());
  if (!job) return res.status(404).json({ success: false, error: 'AI caption job was not found or has expired' });
  res.json(publicCaptionJob(job));
});

// [RULE: poster.generate]
app.post('/api/poster-generate', async (req, res) => {
  try {
    const webhookUrl = cleanPosterValue(process.env.N8N_POSTER_WEBHOOK_URL);
    const webhookSecret = cleanPosterValue(process.env.N8N_WEBHOOK_SECRET);
    if (!webhookUrl) {
      return res.status(503).json({ success: false, error: 'N8N_POSTER_WEBHOOK_URL is not configured' });
    }

    const body = req.body || {};
    if (!cleanPosterValue(body.brand) || !cleanPosterValue(body.model)) {
      return res.status(400).json({ success: false, error: 'Brand and model are required' });
    }

    const includeLogo = Boolean(body.includeLogo);
    const dealership = getDealershipSettings();
    if (includeLogo && !dealership.ready) {
      return res.status(400).json({ success: false, error: 'Configure both dealership logo and phone number in Settings before including them' });
    }
    const publicBaseUrl = cleanPosterValue(process.env.PUBLIC_BASE_URL || 'http://host.docker.internal:3000').replace(/\/+$/, '');
    const dealershipLogoUrl = includeLogo ? publicBaseUrl + dealership.logoUrl : '';
    const dealershipLogoData = includeLogo ? dealershipLogoDataUrl(SETTINGS.dealershipLogo) : '';
    const brandingInstructions = includeLogo
      ? [
          'MANDATORY BRANDING REQUIREMENTS - DO NOT OMIT:',
          'Use the supplied dealership logo image in the final poster itself.',
          `Render this exact phone number character-for-character: ${dealership.phone}`,
          'Place the logo and phone number together in a clean, high-contrast footer/contact area.',
          'The logo and phone number must be baked into the returned image, not placed only in the caption, metadata, or response text.',
          'Do not redraw, replace, abbreviate, crop, hide, or invent either branding element.',
          'Before returning the image, verify that both the complete logo and the exact phone number are visible and readable.'
        ].join(' ')
      : '';
    const geminiPrompt = [
      `Create the final motorcycle advertising poster for ${cleanPosterValue(body.brand)} ${cleanPosterValue(body.model)}.`,
      cleanPosterValue(body.color) ? `Selected color: ${cleanPosterValue(body.color)}.` : '',
      cleanPosterValue(body.price) ? `Price: ${cleanPosterValue(body.price)}.` : '',
      cleanPosterValue(body.posterStyle || 'modern') ? `Visual style: ${cleanPosterValue(body.posterStyle || 'modern')}.` : '',
      includeLogo ? brandingInstructions : 'Do not add dealership logo or phone number because dealership branding is disabled.',
      'Return the finished poster image as the primary output.'
    ].filter(Boolean).join('\n');

    const payload = {
      motorId: cleanPosterValue(body.motorId),
      brand: cleanPosterValue(body.brand),
      model: cleanPosterValue(body.model),
      color: cleanPosterValue(body.color),
      price: cleanPosterValue(body.price),
      posterStyle: cleanPosterValue(body.posterStyle || 'modern'),
      includeLogo,
      dealershipLogoUrl,
      dealershipPhone: includeLogo ? dealership.phone : '',
      dealershipLogoDataUrl: dealershipLogoData,
      brandingInstructions,
      geminiPrompt,
      prompt: geminiPrompt,
      imagePrompt: geminiPrompt,
      brandingRequired: includeLogo,
      branding: includeLogo ? {
        required: true,
        phone: dealership.phone,
        logoUrl: dealershipLogoUrl,
        logoDataUrl: dealershipLogoData,
        instructions: brandingInstructions
      } : {
        required: false,
        phone: '',
        logoUrl: '',
        logoDataUrl: '',
        instructions: ''
      },
      dealership: includeLogo ? {
        logoUrl: dealershipLogoUrl,
        logoDataUrl: dealershipLogoData,
        phone: dealership.phone,
        instructions: brandingInstructions
      } : null,
      sourceImages: Array.isArray(body.sourceImages)
        ? body.sourceImages.slice(0, 8).map(posterSourceForN8n).filter(Boolean)
        : []
    };

    let response;
    try {
      response = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(webhookSecret ? { 'X-Poster-Webhook-Secret': webhookSecret } : {})
        },
        body: JSON.stringify(payload)
      });
    } catch (webhookError) {
      console.error('n8n poster webhook unavailable:', webhookError.message);
      return res.status(503).json({
        success: false,
        error: 'Unable to connect to n8n poster webhook. Start n8n or update N8N_POSTER_WEBHOOK_URL.',
        details: webhookError.message
      });
    }
    const responseText = await response.text();
    let result;
    try { result = JSON.parse(responseText); }
    catch { result = { success: false, error: 'n8n returned invalid JSON', raw: responseText.slice(0, 500) }; }

    if (!response.ok || !result.success) {
      console.error('n8n poster generation failed:', response.status, result);
      return res.status(502).json({ success: false, error: result.error || 'n8n poster generation failed', details: result });
    }

    let posterUrl = cleanPosterValue(result.posterUrl);
    if (result.posterBase64) {
      const base64Data = String(result.posterBase64).replace(/^data:image\/\w+;base64,/, '');
      const extension = base64Data.startsWith('/9j/')
        ? 'jpg'
        : base64Data.startsWith('iVBORw0KGgo')
          ? 'png'
          : 'bin';
      const fileName = `${Date.now()}-${safePosterFileName(payload.brand)}-${safePosterFileName(payload.model)}.${extension}`;
      const filePath = path.join(POSTER_OUTPUT_DIR, fileName);
      fs.writeFileSync(filePath, Buffer.from(base64Data, 'base64'));
      posterUrl = `/images/posters/${encodeURIComponent(fileName)}`;
    }

    res.json({
      success: true,
      posterUrl,
      caption: cleanPosterValue(result.caption),
      motor: payload
    });
  } catch (error) {
    console.error('Poster generation error:', error);
    res.status(500).json({ success: false, error: error.message || 'Poster generation failed' });
  }
});

// [RULE: poster.store]
app.post('/api/poster-store/brand', (req, res) => {
  try {
    const rawName = cleanPosterValue(req.body?.fileName);
    const fileName = path.basename(rawName);
    if (!rawName || fileName !== rawName || !/^[a-zA-Z0-9_-]+\.(?:png|jpe?g|webp)$/i.test(fileName)) {
      return res.status(400).json({ success: false, error: 'Invalid poster file name' });
    }

    const target = path.resolve(POSTER_OUTPUT_DIR, fileName);
    const relative = path.relative(path.resolve(POSTER_OUTPUT_DIR), target);
    if (relative.startsWith('..') || path.isAbsolute(relative) || !fs.existsSync(target)) {
      return res.status(404).json({ success: false, error: 'Poster file not found' });
    }

    const dataUrl = cleanPosterValue(req.body?.posterBase64);
    const match = dataUrl.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/i);
    if (!match) return res.status(400).json({ success: false, error: 'Invalid branded poster data' });

    const extension = path.extname(fileName).toLowerCase();
    const mimeExtension = match[1].toLowerCase() === 'jpeg' ? '.jpg' : '.' + match[1].toLowerCase();
    const normalizedExtension = extension === '.jpeg' ? '.jpg' : extension;
    if (normalizedExtension !== mimeExtension) {
      return res.status(400).json({ success: false, error: 'Branded poster format does not match the saved file' });
    }

    fs.writeFileSync(target, Buffer.from(match[2], 'base64'));
    res.json({
      success: true,
      url: `/images/posters/${encodeURIComponent(fileName)}`,
      size: fs.statSync(target).size
    });
  } catch (error) {
    console.error('Branded poster save failed:', error);
    res.status(500).json({ success: false, error: 'Unable to save branded poster' });
  }
});

app.get('/api/poster-store', (req, res) => {
  try {
    const files = fs.readdirSync(POSTER_OUTPUT_DIR)
      .filter(name => /\.(png|jpe?g|webp)$/i.test(name))
      .map(name => {
        const filePath = path.join(POSTER_OUTPUT_DIR, name);
        const stat = fs.statSync(filePath);
        return { name, url: `/images/posters/${encodeURIComponent(name)}`, createdAt: stat.mtime.toISOString(), size: stat.size };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ success: true, posters: files });
  } catch (error) {
    console.error('Poster store load failed:', error);
    res.status(500).json({ success: false, error: 'Unable to load poster store' });
  }
});

/* 🌟 ===== tmp 中转目录 ===== */
const TMP_DIR = path.join(UPLOADS_DIR, "tmp");
if (!fs.existsSync(TMP_DIR)) fs.mkdirSync(TMP_DIR, { recursive: true });
try {
  fs.readdirSync(TMP_DIR).forEach(f => {
    const p = path.join(TMP_DIR, f);
    if (Date.now() - fs.statSync(p).mtimeMs > 12 * 3600 * 1000) fs.unlinkSync(p);
  });
} catch (e) {}

/* ===== 🧪 Test Mode 服务器状态 ===== */
const SETTINGS_FILE = path.join(BASE_DIR, "data", "settings.json");
const MIN_ACCOUNT_SWITCH_COOLDOWN_SEC = 60;
const DEFAULT_ACCOUNT_SWITCH_COOLDOWN_SEC = 60;
const DEFAULT_WAIT_SEC = 180;
const DEFAULT_SOCIAL_SCHEDULE_TIME = '09:00';
const FIXED_FACEBOOK_QUICK_UPLOAD_EMAIL = 'Tangshang0826@outlook.com';
const DEFAULT_TIKTOK_CONTENT_CHECK_WAIT_SEC = 180;
const MIN_TIKTOK_CONTENT_CHECK_WAIT_SEC = 10;
const MAX_TIKTOK_CONTENT_CHECK_WAIT_SEC = 1800;

function normalizeAccountSwitchCooldownSec(value) {
  const numeric = Number(value);
  return Number.isSafeInteger(numeric) && numeric >= MIN_ACCOUNT_SWITCH_COOLDOWN_SEC ? numeric : 0;
}

function normalizeSocialScheduleTime(value) {
  const text = String(value || '').trim();
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(text) ? text : '';
}

function normalizeTikTokContentCheckWaitSec(value) {
  const numeric = Number(value);
  return Number.isSafeInteger(numeric) && numeric >= MIN_TIKTOK_CONTENT_CHECK_WAIT_SEC && numeric <= MAX_TIKTOK_CONTENT_CHECK_WAIT_SEC
    ? numeric
    : 0;
}

let SETTINGS = {
  testMode: false,
  adminMode: false,
  closeTab: true,
  dealershipLogo: '',
  dealershipPhone: '',
  inputMode: 'type',
  pasteCooldownSec: DEFAULT_MIN_PASTE_COOLDOWN_SEC,
  nextPasteAllowedAtMs: 0,
  accountSwitchCooldownSec: DEFAULT_ACCOUNT_SWITCH_COOLDOWN_SEC,
  accountSwitchNextAllowedAtMs: 0,
  socialScheduleTime: DEFAULT_SOCIAL_SCHEDULE_TIME,
    tiktokScheduleTime: DEFAULT_SOCIAL_SCHEDULE_TIME,
    facebookScheduleTime: DEFAULT_SOCIAL_SCHEDULE_TIME,
    facebookGroupIds: [],
    tiktokSkipContentCheckLite: false,
    tiktokContentCheckWaitSec: DEFAULT_TIKTOK_CONTENT_CHECK_WAIT_SEC,
    activeCaptionProfileId: DEFAULT_TIKTOK_CAPTION_PROFILE.id,
    captionProfiles: [DEFAULT_TIKTOK_CAPTION_PROFILE],
};
try {
  SETTINGS = Object.assign({
    testMode: false,
    adminMode: false,
    closeTab: true,
    dealershipLogo: '',
    dealershipPhone: '',
    inputMode: 'type',
    pasteCooldownSec: DEFAULT_MIN_PASTE_COOLDOWN_SEC,
    nextPasteAllowedAtMs: 0,
    accountSwitchCooldownSec: DEFAULT_ACCOUNT_SWITCH_COOLDOWN_SEC,
    accountSwitchNextAllowedAtMs: 0,
    socialScheduleTime: DEFAULT_SOCIAL_SCHEDULE_TIME,
    tiktokScheduleTime: DEFAULT_SOCIAL_SCHEDULE_TIME,
    facebookScheduleTime: DEFAULT_SOCIAL_SCHEDULE_TIME,
    facebookGroupIds: [],
    tiktokSkipContentCheckLite: false,
    tiktokContentCheckWaitSec: DEFAULT_TIKTOK_CONTENT_CHECK_WAIT_SEC,
    activeCaptionProfileId: DEFAULT_TIKTOK_CAPTION_PROFILE.id,
    captionProfiles: [DEFAULT_TIKTOK_CAPTION_PROFILE],
  }, JSON.parse(fs.readFileSync(SETTINGS_FILE, "utf8")));
} catch (e) {}
SETTINGS.inputMode = normalizeInputMode(SETTINGS.inputMode);
SETTINGS.pasteCooldownSec = normalizePasteCooldownSec(SETTINGS.pasteCooldownSec) || DEFAULT_MIN_PASTE_COOLDOWN_SEC;
SETTINGS.nextPasteAllowedAtMs = Math.max(0, Number(SETTINGS.nextPasteAllowedAtMs) || 0);
SETTINGS.accountSwitchCooldownSec = normalizeAccountSwitchCooldownSec(SETTINGS.accountSwitchCooldownSec) || DEFAULT_ACCOUNT_SWITCH_COOLDOWN_SEC;
SETTINGS.accountSwitchNextAllowedAtMs = Math.max(0, Number(SETTINGS.accountSwitchNextAllowedAtMs) || 0);
SETTINGS.socialScheduleTime = normalizeSocialScheduleTime(SETTINGS.socialScheduleTime) || DEFAULT_SOCIAL_SCHEDULE_TIME;
SETTINGS.tiktokScheduleTime = normalizeSocialScheduleTime(SETTINGS.tiktokScheduleTime) || SETTINGS.socialScheduleTime;
SETTINGS.facebookScheduleTime = normalizeSocialScheduleTime(SETTINGS.facebookScheduleTime) || DEFAULT_SOCIAL_SCHEDULE_TIME;
SETTINGS.facebookGroupIds = Array.isArray(SETTINGS.facebookGroupIds)
  ? [...new Set(SETTINGS.facebookGroupIds.map(value => String(value).trim()).filter(Boolean))]
  : [];
SETTINGS.tiktokSkipContentCheckLite = SETTINGS.tiktokSkipContentCheckLite === true;
SETTINGS.tiktokContentCheckWaitSec = normalizeTikTokContentCheckWaitSec(SETTINGS.tiktokContentCheckWaitSec) || DEFAULT_TIKTOK_CONTENT_CHECK_WAIT_SEC;
const normalizedTikTokCaptionSettings = normalizeTikTokCaptionSettings(SETTINGS);
SETTINGS.activeCaptionProfileId = normalizedTikTokCaptionSettings.activeCaptionProfileId;
SETTINGS.captionProfiles = normalizedTikTokCaptionSettings.captionProfiles;
SETTINGS.captionProfile = normalizedTikTokCaptionSettings.captionProfile;

function tiktokPostSettingsSnapshot() {
  let captionTemplate = null;
  try {
    const template = readCaptionTemplate(DEFAULT_CAPTION_TEMPLATE_ID);
    captionTemplate = {
      id: template.id,
      name: template.name,
      description: template.description,
      googleMapsUrl: template.googleMapsUrl,
      fixedTags: template.fixedTags,
      body: template.body,
    };
  } catch (_) {}
  const publicProfile = profile => {
    if (!profile || typeof profile !== 'object') return profile;
    const { localWhisperModelPath, localFfmpegPath, ...safeProfile } = profile;
    return {
      ...safeProfile,
      captionRecipe: captionRecipeSnapshot(profile, profile.templateBody || captionTemplate?.body || ''),
    };
  };
  return {
    skipContentCheckLite: SETTINGS.tiktokSkipContentCheckLite,
    contentCheckWaitSec: SETTINGS.tiktokContentCheckWaitSec,
    activeCaptionProfileId: SETTINGS.activeCaptionProfileId,
    captionProfiles: SETTINGS.captionProfiles.map(publicProfile),
    captionProfile: publicProfile(SETTINGS.captionProfile),
    captionProfileVersion: Number(SETTINGS.captionProfile?.version || 1),
    providerCatalog: publicProviderCatalog(),
    captionTemplate,
  };
}

// [RULE: settings.facebook-post]
function facebookQuickUploadAccounts() {
  return accounts.ensureSeed(PORT).filter(account =>
    account
    && account.id !== undefined
    && account.id !== null
    && String(account.id).trim()
    && String(account.name || account.fbName || '').trim()
  );
}

function facebookQuickUploadAccount(accountId = SETTINGS.facebookAccountId) {
  const availableAccounts = facebookQuickUploadAccounts();
  const requestedId = String(accountId || '').trim();
  if (requestedId) return availableAccounts.find(account => String(account.id) === requestedId) || null;
  return availableAccounts.find(account => String(account.email || '').trim().toLowerCase() === FIXED_FACEBOOK_QUICK_UPLOAD_EMAIL.toLowerCase()) || null;
}

function facebookQuickUploadGroupSnapshot(account = facebookQuickUploadAccount()) {
  const accountId = account ? String(account.id) : '';
  return loadGroups()
    .filter(group => accountId && Array.isArray(group.accounts) && group.accounts.map(String).includes(accountId))
    .map(group => ({ id: String(group.id), gid: String(group.gid || ''), name: String(group.name || ''), url: String(group.url || '') }));
}

function facebookQuickUploadSettingsSnapshot() {
  const account = facebookQuickUploadAccount();
  const groups = facebookQuickUploadGroupSnapshot(account);
  const availableIds = new Set(groups.map(group => group.id));
  const groupIds = SETTINGS.facebookGroupIds.filter(id => availableIds.has(String(id)));
  const availableAccounts = facebookQuickUploadAccounts().map(item => {
    const configuration = accountWindowManager.configurationState(item.id);
    return {
      id: item.id,
      name: item.name || '',
      fbName: item.fbName || '',
      email: item.email || '',
      windowConfigured: Boolean(configuration?.exists && configuration?.enabled),
    };
  });
  const configuration = account ? accountWindowManager.configurationState(account.id) : null;
  return {
    facebookScheduleTime: SETTINGS.facebookScheduleTime,
    facebookAccountId: account ? String(account.id) : '',
    facebookAccounts: availableAccounts,
    facebookAccount: account ? {
      id: account.id,
      name: account.name || '',
      fbName: account.fbName || '',
      email: account.email || '',
      windowConfigured: Boolean(configuration?.exists && configuration?.enabled),
    } : { email: FIXED_FACEBOOK_QUICK_UPLOAD_EMAIL, windowConfigured: false },
    facebookGroupIds: groupIds,
    facebookGroups: groups,
  };
}
let accountSwitchInProgress = false;
let activeAccountSwitchTask = null;

function saveSettings() {
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(SETTINGS, null, 2));
}

const pasteCooldown = createPasteCooldown({
  getCooldownSec: () => SETTINGS.pasteCooldownSec,
  getNextPasteAllowedAtMs: () => SETTINGS.nextPasteAllowedAtMs,
  setNextPasteAllowedAtMs: value => { SETTINGS.nextPasteAllowedAtMs = Math.max(0, Number(value) || 0); },
  persist: saveSettings,
});

function inputBehaviorSnapshot() {
  const status = pasteCooldown.getStatus();
  return {
    success: true,
    mode: normalizeInputMode(SETTINGS.inputMode),
    pasteCooldownSec: SETTINGS.pasteCooldownSec,
    minPasteCooldownSec: DEFAULT_MIN_PASTE_COOLDOWN_SEC,
    serverNowMs: Date.now(),
    nextPasteAllowedAtMs: status.nextPasteAllowedAtMs,
    remainingSec: status.remainingSec,
  };
}

app.get("/settings/testmode", (req, res) => res.json({ on: !!SETTINGS.testMode }));
app.get("/settings/admin", (req, res) => res.json({ on: !!SETTINGS.adminMode }));
// [RULE: settings.close-tab]
app.get("/settings/close-tab", (req, res) => res.json({ on: SETTINGS.closeTab !== false }));
app.post("/settings/close-tab", (req, res) => {
  const on = !!req.body?.on;
  if (SETTINGS.closeTab !== on) {
    SETTINGS.closeTab = on;
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(SETTINGS, null, 2));
    broadcastState('settings');
  }
  res.json({ success: true, on });
});

// [RULE: settings.social-schedule]
app.get('/settings/social-schedule', (req, res) => res.json({ success: true, time: SETTINGS.socialScheduleTime }));
app.post('/settings/social-schedule', (req, res) => {
  const time = normalizeSocialScheduleTime(req.body?.time);
  if (!time) return res.status(400).json({ success: false, error: 'time must use HH:MM in 24-hour format' });
  try {
    SETTINGS.socialScheduleTime = time;
    saveSettings();
    broadcastState('settings');
    res.json({ success: true, time });
  } catch (error) {
    console.error('Social schedule setting save failed:', error);
    res.status(500).json({ success: false, error: 'Unable to save Social Post schedule time' });
  }
});

// [RULE: settings.tiktok-post]
app.get('/settings/tiktok-post', (req, res) => res.json({
  success: true,
  time: SETTINGS.tiktokScheduleTime,
  ...tiktokPostSettingsSnapshot(),
  ...facebookQuickUploadSettingsSnapshot(),
}));
app.post('/settings/tiktok-post', (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const requestedFacebookAccountId = body.facebookAccountId === undefined ? undefined : String(body.facebookAccountId || '').trim();
  const time = body.time === undefined ? SETTINGS.tiktokScheduleTime : normalizeSocialScheduleTime(body.time);
  const facebookScheduleTime = body.facebookScheduleTime === undefined
    ? SETTINGS.facebookScheduleTime
    : normalizeSocialScheduleTime(body.facebookScheduleTime);
  const facebookGroupIds = body.facebookGroupIds === undefined
    ? SETTINGS.facebookGroupIds
    : (Array.isArray(body.facebookGroupIds) ? [...new Set(body.facebookGroupIds.map(value => String(value).trim()).filter(Boolean))] : null);
  const skipContentCheckLite = body.skipContentCheckLite === undefined
    ? SETTINGS.tiktokSkipContentCheckLite
    : body.skipContentCheckLite;
  const contentCheckWaitSec = body.contentCheckWaitSec === undefined
    ? SETTINGS.tiktokContentCheckWaitSec
    : normalizeTikTokContentCheckWaitSec(body.contentCheckWaitSec);
  if (!time) return res.status(400).json({ success: false, error: 'time must use HH:MM in 24-hour format' });
  if (!facebookScheduleTime) return res.status(400).json({ success: false, error: 'facebookScheduleTime must use HH:MM in 24-hour format' });
  if (!facebookGroupIds) return res.status(400).json({ success: false, error: 'facebookGroupIds must be an array' });
  if (typeof skipContentCheckLite !== 'boolean') return res.status(400).json({ success: false, error: 'skipContentCheckLite must be boolean' });
  if (!contentCheckWaitSec) return res.status(400).json({ success: false, error: `contentCheckWaitSec must be an integer between ${MIN_TIKTOK_CONTENT_CHECK_WAIT_SEC} and ${MAX_TIKTOK_CONTENT_CHECK_WAIT_SEC}` });
  try {
    const facebookAccount = facebookQuickUploadAccount(requestedFacebookAccountId);
    if (!facebookAccount) return res.status(400).json({ success: false, code: 'FACEBOOK_ACCOUNT_NOT_FOUND', error: 'Select a valid Facebook account' });
    const availableFacebookGroups = facebookQuickUploadGroupSnapshot(facebookAccount);
    const availableFacebookGroupIds = new Set(availableFacebookGroups.map(group => group.id));
    const invalidFacebookGroup = facebookGroupIds.find(id => !availableFacebookGroupIds.has(String(id)));
    if (invalidFacebookGroup) return res.status(400).json({ success: false, error: 'Selected Facebook Group is not linked to the selected Facebook account' });
    const hasCaptionSettings = Object.prototype.hasOwnProperty.call(body, 'captionProfile')
      || Object.prototype.hasOwnProperty.call(body, 'captionProfiles')
      || Object.prototype.hasOwnProperty.call(body, 'activeCaptionProfileId')
      || Object.prototype.hasOwnProperty.call(body, 'captionRecipe');
    let captionSettingsInput = body;
    const requestedRecipe = Object.prototype.hasOwnProperty.call(body, 'captionRecipe')
      ? body.captionRecipe
      : body.captionProfile?.captionRecipe;
    if (requestedRecipe !== undefined) {
      const parsedRecipe = parseCaptionRecipe(requestedRecipe);
      const activeId = String(body.activeCaptionProfileId || body.captionProfile?.id || SETTINGS.activeCaptionProfileId).trim();
      const currentProfiles = Array.isArray(body.captionProfiles) ? body.captionProfiles.map(profile => ({ ...profile })) : null;
      const baseProfile = body.captionProfile && typeof body.captionProfile === 'object'
        ? body.captionProfile
        : currentProfiles?.find(profile => String(profile.id) === activeId) || SETTINGS.captionProfile;
      const nextProfile = {
        ...baseProfile,
        captionPrompt: parsedRecipe.captionPrompt,
        templateBody: parsedRecipe.templateBody,
        captionRecipe: parsedRecipe.captionRecipe,
      };
      captionSettingsInput = {
        ...body,
        activeCaptionProfileId: activeId,
        captionProfile: nextProfile,
        ...(currentProfiles
          ? { captionProfiles: currentProfiles.map(profile => String(profile.id) === activeId ? nextProfile : profile) }
          : {}),
      };
    }
    const captionSettings = hasCaptionSettings
      ? normalizeTikTokCaptionSettings({
        activeCaptionProfileId: captionSettingsInput.activeCaptionProfileId,
        captionProfiles: captionSettingsInput.captionProfiles,
        captionProfile: captionSettingsInput.captionProfile,
      })
      : normalizeTikTokCaptionSettings(SETTINGS);
    const activeProfile = captionSettings.captionProfile;
    if (activeProfile.templateBody && !activeProfile.templateBody.includes('{{opening}}')) {
      return res.status(400).json({ success: false, error: 'Caption template must include the {{opening}} variable' });
    }
    SETTINGS.tiktokScheduleTime = time;
    SETTINGS.facebookScheduleTime = facebookScheduleTime;
    SETTINGS.facebookAccountId = String(facebookAccount.id);
    SETTINGS.facebookGroupIds = facebookGroupIds;
    SETTINGS.tiktokSkipContentCheckLite = skipContentCheckLite;
    SETTINGS.tiktokContentCheckWaitSec = contentCheckWaitSec;
    SETTINGS.activeCaptionProfileId = captionSettings.activeCaptionProfileId;
    SETTINGS.captionProfiles = captionSettings.captionProfiles;
    SETTINGS.captionProfile = activeProfile;
    saveSettings();
    broadcastState('settings');
    res.json({ success: true, time, skipContentCheckLite, contentCheckWaitSec, ...tiktokPostSettingsSnapshot(), ...facebookQuickUploadSettingsSnapshot() });
  } catch (error) {
    console.error('TikTok Post setting save failed:', error);
    res.status(error.code === 'invalid_caption_recipe' ? 400 : 500).json({
      success: false,
      error: error.code === 'invalid_caption_recipe' ? error.message : 'Unable to save TikTok Post settings',
    });
  }
});

// [RULE: settings.input-behavior]
app.get('/settings/input-behavior', (req, res) => res.json(inputBehaviorSnapshot()));
app.post('/settings/input-behavior', (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const hasMode = Object.prototype.hasOwnProperty.call(body, 'mode');
  const hasCooldown = Object.prototype.hasOwnProperty.call(body, 'pasteCooldownSec');
  if (!hasMode && !hasCooldown) return res.status(400).json({ success: false, error: 'Input mode or paste cooldown is required' });

  if (hasMode) {
    const mode = String(body.mode || '').toLowerCase();
    if (!['type', 'paste'].includes(mode)) return res.status(400).json({ success: false, error: 'mode must be type or paste' });
    SETTINGS.inputMode = mode;
  }
  if (hasCooldown) {
    const cooldownSec = normalizePasteCooldownSec(body.pasteCooldownSec);
    if (!cooldownSec) return res.status(400).json({ success: false, error: `pasteCooldownSec must be an integer of at least ${DEFAULT_MIN_PASTE_COOLDOWN_SEC} seconds` });
    SETTINGS.pasteCooldownSec = cooldownSec;
  }
  try {
    saveSettings();
    broadcastState('settings');
    res.json(inputBehaviorSnapshot());
  } catch (error) {
    console.error('Input behavior settings save failed:', error);
    res.status(500).json({ success: false, error: 'Unable to save input behavior settings' });
  }
});

function accountSwitchCooldownSnapshot() {
  const nextAllowedAtMs = Math.max(0, Number(SETTINGS.accountSwitchNextAllowedAtMs) || 0);
  const remainingSec = Math.max(0, Math.ceil((nextAllowedAtMs - Date.now()) / 1000));
  return {
    success: true,
    accountSwitchCooldownSec: SETTINGS.accountSwitchCooldownSec,
    minAccountSwitchCooldownSec: MIN_ACCOUNT_SWITCH_COOLDOWN_SEC,
    serverNowMs: Date.now(),
    nextAccountSwitchAllowedAtMs: nextAllowedAtMs,
    remainingSec,
  };
}

// [RULE: settings.account-switch-cooldown]
app.get('/settings/account-switch-cooldown', (req, res) => res.json(accountSwitchCooldownSnapshot()));
app.post('/settings/account-switch-cooldown', (req, res) => {
  const value = normalizeAccountSwitchCooldownSec(req.body?.accountSwitchCooldownSec);
  if (!value) {
    return res.status(400).json({ success: false, error: `accountSwitchCooldownSec must be an integer of at least ${MIN_ACCOUNT_SWITCH_COOLDOWN_SEC} seconds` });
  }
  try {
    SETTINGS.accountSwitchCooldownSec = value;
    saveSettings();
    broadcastState('settings');
    res.json(accountSwitchCooldownSnapshot());
  } catch (error) {
    console.error('Account switch cooldown settings save failed:', error);
    res.status(500).json({ success: false, error: 'Unable to save account switch cooldown' });
  }
});

function dealershipLogoPath(relativeName) {
  const raw = String(relativeName || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!/^dealership\/(?:logo\.)?(?:png|jpe?g|webp|gif)$/i.test(raw)) return null;
  const candidate = path.resolve(UPLOADS_DIR, raw);
  const root = path.resolve(DEALERSHIP_DIR);
  const relative = path.relative(root, candidate);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) return null;
  return candidate;
}

function dealershipLogoUrl(relativeName) {
  const filePath = dealershipLogoPath(relativeName);
  if (!filePath || !fs.existsSync(filePath)) return '';
  const relative = path.relative(UPLOADS_DIR, filePath).split(path.sep).map(encodeURIComponent).join('/');
  return '/images/' + relative;
}

function dealershipLogoDataUrl(relativeName) {
  const filePath = dealershipLogoPath(relativeName);
  if (!filePath || !fs.existsSync(filePath)) return '';
  const extension = path.extname(filePath).toLowerCase();
  const mime = extension === '.png'
    ? 'image/png'
    : extension === '.webp'
      ? 'image/webp'
      : extension === '.gif'
        ? 'image/gif'
        : 'image/jpeg';
  return `data:${mime};base64,${fs.readFileSync(filePath).toString('base64')}`;
}

function getDealershipSettings() {
  const phone = cleanPosterValue(SETTINGS.dealershipPhone);
  const logoUrl = dealershipLogoUrl(SETTINGS.dealershipLogo);
  return { logoUrl, phone, ready: !!logoUrl && !!phone };
}

function validDealershipPhone(value) {
  const phone = cleanPosterValue(value);
  return /^[+0-9()\-\s]{7,25}$/.test(phone) && (phone.match(/\d/g) || []).length >= 7;
}

function removeDealershipLogoFiles() {
  for (const extension of ['png', 'jpg', 'jpeg', 'webp', 'gif']) {
    const filePath = path.join(DEALERSHIP_DIR, 'logo.' + extension);
    try { if (fs.existsSync(filePath)) fs.unlinkSync(filePath); } catch (error) { console.warn('Unable to remove old dealership logo:', error.message); }
  }
}

function decodeDealershipLogo(dataBase64, name) {
  const raw = String(dataBase64 || '').trim();
  const match = raw.match(/^data:image\/(png|jpe?g|webp|gif);base64,(.+)$/i);
  const encoded = match ? match[2] : raw;
  const extension = (match ? match[1] : path.extname(String(name || '')).replace(/^\./, '')).toLowerCase().replace('jpeg', 'jpg');
  if (!['png', 'jpg', 'webp', 'gif'].includes(extension)) throw new Error('Logo must be PNG, JPG, WEBP, or GIF');
  const buffer = Buffer.from(encoded, 'base64');
  if (!buffer.length || buffer.length > 8 * 1024 * 1024) throw new Error('Logo must be between 1 byte and 8 MB');
  return { buffer, extension };
}

// [RULE: settings.dealership]
app.get('/settings/dealership', (req, res) => {
  res.json(getDealershipSettings());
});

app.post('/settings/dealership', (req, res) => {
  try {
    const phone = cleanPosterValue(req.body?.phone);
    if (!validDealershipPhone(phone)) return res.status(400).json({ success: false, error: 'Enter a valid dealership phone number' });
    const logoDataBase64 = String(req.body?.logoDataBase64 || '').trim();
    if (logoDataBase64) {
      const logo = decodeDealershipLogo(logoDataBase64, req.body?.logoName);
      removeDealershipLogoFiles();
      const fileName = 'logo.' + logo.extension;
      fs.writeFileSync(path.join(DEALERSHIP_DIR, fileName), logo.buffer);
      SETTINGS.dealershipLogo = 'dealership/' + fileName;
    }
    if (!dealershipLogoUrl(SETTINGS.dealershipLogo)) {
      return res.status(400).json({ success: false, error: 'Upload a dealership logo before saving' });
    }
    SETTINGS.dealershipPhone = phone;
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(SETTINGS, null, 2));
    broadcastState('settings');
    res.json({ success: true, ...getDealershipSettings() });
  } catch (error) {
    console.error('Dealership settings save failed:', error);
    res.status(400).json({ success: false, error: error.message || 'Unable to save dealership settings' });
  }
});

/* ===== Base64 上传 / 删除 ===== */
// [RULE: media.upload]
app.post("/upload", (req, res) => {
  try {
    const { name, dataBase64 } = req.body;
    if (!name || !dataBase64) return res.status(400).json({ success: false, error: "Missing data" });
    const media = validateMediaUpload(name, dataBase64);
    const folder = String(req.body.folder || 'tmp').trim().toLowerCase();
    if (!['tmp', 'video'].includes(folder)) return res.status(400).json({ success: false, error: 'Invalid upload folder' });
    const idempotencyKey = String(req.body.idempotencyKey || '').trim();
    if (idempotencyKey && !/^[A-Za-z0-9._:-]{1,200}$/.test(idempotencyKey)) return res.status(400).json({ success: false, error: 'Invalid upload idempotency key' });
    const prefix = idempotencyKey
      ? `bridge-${createHash('sha256').update(idempotencyKey).digest('hex').slice(0, 24)}_`
      : `${Date.now()}_`;
    const finalName = folder + '/' + prefix + media.safeName;
    const filePath = path.join(UPLOADS_DIR, finalName);
    if (!fs.existsSync(filePath)) fs.writeFileSync(filePath, media.buffer);
    console.log("📤 Uploaded media:", finalName);
    res.json({ success: true, savedAs: finalName, source: `uploads/${finalName}`, storage: 'local-project' });
  } catch (e) {
    const status = e.code === 'media_too_large' ? 413 : e.code === 'unsupported_media_type' || e.code === 'media_signature_mismatch' ? 415 : 400;
    res.status(status).json({ success: false, error: e.message });
  }
});

app.post("/upload/delete", (req, res) => {
  try {
    const filename = typeof req.body.filename === "string" ? req.body.filename.trim() : "";
    const root = path.resolve(UPLOADS_DIR);
    const parts = filename.split(/[\\/]+/);
    if (!filename || filename.includes("\0") || path.isAbsolute(filename) ||
        path.posix.isAbsolute(filename) || /^[A-Za-z]:[\\/]/.test(filename) ||
        parts.includes("..")) {
      return res.status(400).json({ success: false, error: "Invalid upload path" });
    }

    const filePath = path.resolve(root, filename);
    const relative = path.relative(root, filePath);
    if (!relative || relative.startsWith(".." + path.sep) || path.isAbsolute(relative)) {
      return res.status(400).json({ success: false, error: "Invalid upload path" });
    }
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    res.json({ success: true });
  } catch (e) { res.json({ success: false, error: e.message }); }
});

/* ===== 群组管理 ===== */
const GROUPS_FILE = path.join(BASE_DIR, "data", "groups.json");
const GROUP_SECTIONS_FILE = path.join(BASE_DIR, "data", "group-sections.json");
const GROUP_FOLDERS_FILE = path.join(BASE_DIR, "data", "group-folders.json");
const loadGroups = () => {
  if (LOCAL_DATABASE_ONLY && localDatabaseStore) return localDatabaseStore.groups.load();
  if (larkPrimaryData) return larkPrimaryData.groups.map(group => ({ ...group, accounts: Array.isArray(group.accounts) ? [...group.accounts] : [] }));
  try { return JSON.parse(fs.readFileSync(GROUPS_FILE, "utf8")); } catch (e) { return []; }
};
const saveGroups = g => {
  if (LOCAL_DATABASE_ONLY && localDatabaseStore) {
    localDatabaseStore.groups.save(g);
    return;
  }
  if (larkPrimaryData) {
    larkPrimaryData.groups = Array.isArray(g) ? g.map(group => ({ ...group, accounts: Array.isArray(group.accounts) ? [...group.accounts] : [] })) : [];
    if (larkBaseSync) larkBaseSync.queueAutoSync(['groups'], 'groups-file-write');
    return;
  }
  fs.writeFileSync(GROUPS_FILE, JSON.stringify(g, null, 2));
  if (larkBaseSync) larkBaseSync.queueAutoSync(['groups'], 'groups-file-write');
};
const rememberDeletedGroups = groups => {
  if (!larkPrimaryData || !Array.isArray(groups) || !groups.length) return;
  const byId = new Map((Array.isArray(larkPrimaryData.groupTombstones) ? larkPrimaryData.groupTombstones : [])
    .map(group => [String(group.id), group]));
  groups.forEach(group => byId.set(String(group.id), { ...group, status: 'Deleted' }));
  larkPrimaryData.groupTombstones = [...byId.values()];
};
const rememberDeletedDirectoryRows = (type, rows) => {
  if (!larkPrimaryData || !Array.isArray(rows) || !rows.length) return;
  const tombstoneKey = type === 'section' ? 'sectionTombstones' : 'folderTombstones';
  const byId = new Map((Array.isArray(larkPrimaryData[tombstoneKey]) ? larkPrimaryData[tombstoneKey] : [])
    .map(item => [String(item.id), item]));
  rows.forEach(item => byId.set(String(item.id), { ...item, status: 'Deleted' }));
  larkPrimaryData[tombstoneKey] = [...byId.values()];
};
const loadGroupSections = () => {
  if (larkPrimaryData) return larkPrimaryData.sections.map(section => ({ ...section }));
  try {
    const sections = JSON.parse(fs.readFileSync(GROUP_SECTIONS_FILE, "utf8"));
    return Array.isArray(sections) ? sections : [];
  } catch (e) { return []; }
};
const saveGroupSections = sections => {
  if (larkPrimaryData) {
    larkPrimaryData.sections = Array.isArray(sections) ? sections.map(section => ({ ...section })) : [];
    if (larkBaseSync) larkBaseSync.queueAutoSync(['groups'], 'group-sections-file-write');
    return;
  }
  fs.writeFileSync(GROUP_SECTIONS_FILE, JSON.stringify(sections, null, 2));
  if (larkBaseSync) larkBaseSync.queueAutoSync(['groups'], 'group-sections-file-write');
};
const loadGroupFolders = () => {
  if (larkPrimaryData) return larkPrimaryData.folders.map(folder => ({ ...folder }));
  try {
    const folders = JSON.parse(fs.readFileSync(GROUP_FOLDERS_FILE, "utf8"));
    return Array.isArray(folders) ? folders : [];
  } catch (e) { return []; }
};
const saveGroupFolders = folders => {
  if (larkPrimaryData) {
    larkPrimaryData.folders = Array.isArray(folders) ? folders.map(folder => ({ ...folder })) : [];
    if (larkBaseSync) larkBaseSync.queueAutoSync(['groups'], 'group-folders-file-write');
    return;
  }
  fs.writeFileSync(GROUP_FOLDERS_FILE, JSON.stringify(folders, null, 2));
  if (larkBaseSync) larkBaseSync.queueAutoSync(['groups'], 'group-folders-file-write');
};
const normalizeFolderId = value => value === null || value === undefined || value === "" ? null : String(value);
const folderNameTaken = (folders, name, parentId, excludeId = null, sectionId = null) => folders.some(folder =>
  String(folder.id) !== String(excludeId) &&
  normalizeFolderId(folder.parentId) === parentId &&
  (sectionId === null || normalizeFolderId(folder.sectionId) === sectionId) &&
  String(folder.name || "").trim().toLowerCase() === name.toLowerCase()
);
const isFolderDescendant = (folders, candidateId, ancestorId) => {
  let currentId = normalizeFolderId(candidateId);
  const visited = new Set();
  while (currentId && !visited.has(currentId)) {
    if (currentId === normalizeFolderId(ancestorId)) return true;
    visited.add(currentId);
    const current = folders.find(folder => String(folder.id) === currentId);
    currentId = current ? normalizeFolderId(current.parentId) : null;
  }
  return false;
};
const folderSubtreeIds = (folders, rootId) => {
  const ids = new Set([normalizeFolderId(rootId)]);
  let changed = true;
  while (changed) {
    changed = false;
    folders.forEach(folder => {
      if (ids.has(normalizeFolderId(folder.parentId)) && !ids.has(normalizeFolderId(folder.id))) {
        ids.add(normalizeFolderId(folder.id));
        changed = true;
      }
    });
  }
  return ids;
};
const resolveGroupPlacement = (rawSectionId, rawFolderId) => {
  const sections = loadGroupSections();
  const folders = loadGroupFolders();
  let sectionId = normalizeFolderId(rawSectionId);
  const folderId = normalizeFolderId(rawFolderId);
  if (sectionId && !sections.some(section => String(section.id) === sectionId))
    return { error: "Section not found" };
  if (folderId) {
    const folder = folders.find(item => String(item.id) === folderId);
    if (!folder) return { error: "Folder not found" };
    const folderSectionId = normalizeFolderId(folder.sectionId);
    if (sectionId && folderSectionId !== sectionId) return { error: "Folder belongs to another section" };
    sectionId = folderSectionId;
  }
  return { sectionId, folderId };
};

app.get("/group-sections", (req, res) => res.json(loadGroupSections()));
app.post("/group-sections", (req, res) => {
  const name = String(req.body.name || "").trim();
  if (!name) return res.json({ success: false, error: "Section name is required" });
  const sections = loadGroupSections();
  if (sections.some(section => String(section.name || "").trim().toLowerCase() === name.toLowerCase()))
    return res.json({ success: false, error: "A section with this name already exists" });
  const section = { id: `section-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, name, order: sections.length };
  sections.push(section);
  saveGroupSections(sections);
  if (sections.length === 1) {
    const folders = loadGroupFolders();
    const groups = loadGroups();
    let folderChanged = false;
    let groupChanged = false;
    folders.forEach(folder => {
      if (!normalizeFolderId(folder.sectionId)) { folder.sectionId = section.id; folderChanged = true; }
    });
    groups.forEach(group => {
      if (group.folderId && !normalizeFolderId(group.sectionId)) { group.sectionId = section.id; groupChanged = true; }
    });
    if (folderChanged) saveGroupFolders(folders);
    if (groupChanged) saveGroups(groups);
  }
  if (typeof broadcastState === "function") broadcastState("groups");
  res.json({ success: true, sections });
});
app.post("/group-sections/update", (req, res) => {
  const sections = loadGroupSections();
  const id = normalizeFolderId(req.body.id);
  const section = sections.find(item => String(item.id) === id);
  const name = String(req.body.name || "").trim();
  if (!section) return res.json({ success: false, error: "Section not found" });
  if (!name) return res.json({ success: false, error: "Section name is required" });
  if (sections.some(item => String(item.id) !== id && String(item.name || "").trim().toLowerCase() === name.toLowerCase()))
    return res.json({ success: false, error: "A section with this name already exists" });
  section.name = name;
  saveGroupSections(sections);
  if (typeof broadcastState === "function") broadcastState("groups");
  res.json({ success: true, sections });
});
app.post("/group-sections/reorder", (req, res) => {
  const requestedIds = Array.isArray(req.body.ids) ? req.body.ids.map(normalizeFolderId).filter(Boolean) : [];
  const sections = loadGroupSections();
  const byId = new Map(sections.map(section => [String(section.id), section]));
  const reordered = [];
  requestedIds.forEach(id => {
    const section = byId.get(id);
    if (section && !reordered.includes(section)) reordered.push(section);
  });
  sections.forEach(section => {
    if (!reordered.includes(section)) reordered.push(section);
  });
  reordered.forEach((section, index) => { section.order = index; });
  saveGroupSections(reordered);
  if (typeof broadcastState === "function") broadcastState("groups");
  res.json({ success: true, sections: reordered });
});
app.post("/group-sections/batch-update", (req, res) => {
  const sections = loadGroupSections();
  const requested = Array.isArray(req.body.sections) ? req.body.sections : [];
  const deletedIds = new Set(Array.isArray(req.body.deletedIds) ? req.body.deletedIds.map(normalizeFolderId).filter(Boolean) : []);
  const byId = new Map(sections.map(section => [String(section.id), section]));
  const names = new Set();
  const ordered = [];
  for (const item of requested) {
    const id = normalizeFolderId(item.id);
    const section = byId.get(id);
    const name = String(item.name || "").trim();
    if (!section || deletedIds.has(id)) return res.json({ success: false, error: "Invalid section list" });
    if (!name) return res.json({ success: false, error: "Section name is required" });
    if (names.has(name.toLowerCase())) return res.json({ success: false, error: "Section names must be unique" });
    names.add(name.toLowerCase());
    section.name = name;
    ordered.push(section);
  }
  sections.forEach(section => {
    const id = String(section.id);
    if (!deletedIds.has(id) && !ordered.includes(section)) ordered.push(section);
  });
  const invalidDeleted = [...deletedIds].some(id => !byId.has(id));
  if (invalidDeleted) return res.json({ success: false, error: "Section not found" });
  const groups = loadGroups();
  const allFolders = loadGroupFolders();
  rememberDeletedDirectoryRows('section', sections.filter(section => deletedIds.has(String(section.id))));
  rememberDeletedDirectoryRows('folder', allFolders.filter(folder => deletedIds.has(normalizeFolderId(folder.sectionId))));
  groups.forEach(group => {
    if (deletedIds.has(normalizeFolderId(group.sectionId))) {
      group.sectionId = null;
      group.folderId = null;
    }
  });
  const folders = allFolders.filter(folder => !deletedIds.has(normalizeFolderId(folder.sectionId)));
  ordered.forEach((section, index) => { section.order = index; });
  saveGroupSections(ordered);
  saveGroupFolders(folders);
  saveGroups(groups);
  if (typeof broadcastState === "function") broadcastState("groups");
  res.json({ success: true, sections: ordered, folders, groups });
});
app.post("/group-sections/delete", (req, res) => {
  const id = normalizeFolderId(req.body.id);
  const sections = loadGroupSections();
  if (!sections.some(section => String(section.id) === id)) return res.json({ success: false, error: "Section not found" });
  rememberDeletedDirectoryRows('section', sections.filter(section => String(section.id) === id));
  const allFolders = loadGroupFolders();
  rememberDeletedDirectoryRows('folder', allFolders.filter(folder => normalizeFolderId(folder.sectionId) === id));
  const groups = loadGroups();
  groups.forEach(group => {
    if (normalizeFolderId(group.sectionId) === id) {
      group.sectionId = null;
      group.folderId = null;
    }
  });
  const folders = allFolders.filter(folder => normalizeFolderId(folder.sectionId) !== id);
  saveGroupSections(sections.filter(section => String(section.id) !== id));
  saveGroupFolders(folders);
  saveGroups(groups);
  if (typeof broadcastState === "function") broadcastState("groups");
  res.json({ success: true, sections: loadGroupSections(), folders, groups });
});

app.get("/group-folders", (req, res) => res.json(loadGroupFolders()));
app.post("/group-folders", (req, res) => {
  const name = String(req.body.name || "").trim();
  let parentId = normalizeFolderId(req.body.parentId);
  let sectionId = normalizeFolderId(req.body.sectionId);
  if (!name) return res.json({ success: false, error: "Folder name is required" });
  const folders = loadGroupFolders();
  if (!sectionId || !loadGroupSections().some(section => String(section.id) === sectionId))
    return res.json({ success: false, error: "Choose a valid section first" });
  if (parentId && !folders.some(folder => String(folder.id) === parentId))
    return res.json({ success: false, error: "Parent folder not found" });
  if (parentId) {
    const parent = folders.find(folder => String(folder.id) === parentId);
    if (normalizeFolderId(parent.sectionId) !== sectionId)
      return res.json({ success: false, error: "Parent folder belongs to another section" });
  }
  if (folderNameTaken(folders, name, parentId, null, sectionId))
    return res.json({ success: false, error: "A folder with this name already exists here" });
  const folder = { id: `folder-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, name, parentId, sectionId };
  folders.push(folder);
  saveGroupFolders(folders);
  if (typeof broadcastState === "function") broadcastState("groups");
  res.json({ success: true, folders });
});
app.post("/group-folders/update", (req, res) => {
  const folders = loadGroupFolders();
  const id = normalizeFolderId(req.body.id);
  const folder = folders.find(item => String(item.id) === id);
  const name = String(req.body.name || "").trim();
  const parentId = normalizeFolderId(req.body.parentId);
  const sectionId = normalizeFolderId(req.body.sectionId);
  if (!folder) return res.json({ success: false, error: "Folder not found" });
  if (!name) return res.json({ success: false, error: "Folder name is required" });
  if (!sectionId || !loadGroupSections().some(section => String(section.id) === sectionId))
    return res.json({ success: false, error: "Choose a valid section first" });
  if (parentId === id || isFolderDescendant(folders, parentId, id))
    return res.json({ success: false, error: "A folder cannot be moved inside itself" });
  if (parentId && !folders.some(item => String(item.id) === parentId))
    return res.json({ success: false, error: "Parent folder not found" });
  if (parentId) {
    const parent = folders.find(item => String(item.id) === parentId);
    if (normalizeFolderId(parent.sectionId) !== sectionId)
      return res.json({ success: false, error: "Parent folder belongs to another section" });
  }
  if (folderNameTaken(folders, name, parentId, id, sectionId))
    return res.json({ success: false, error: "A folder with this name already exists here" });
  const sectionChanged = normalizeFolderId(folder.sectionId) !== sectionId;
  folder.name = name;
  folder.parentId = parentId;
  folder.sectionId = sectionId;
  if (sectionChanged) {
    const subtreeIds = folderSubtreeIds(folders, id);
    folders.forEach(item => {
      if (subtreeIds.has(normalizeFolderId(item.id))) item.sectionId = sectionId;
    });
    const groups = loadGroups();
    groups.forEach(group => {
      if (subtreeIds.has(normalizeFolderId(group.folderId))) group.sectionId = sectionId;
    });
    saveGroups(groups);
  }
  saveGroupFolders(folders);
  if (typeof broadcastState === "function") broadcastState("groups");
  res.json({ success: true, folders });
});
app.post("/group-folders/delete", (req, res) => {
  const folders = loadGroupFolders();
  const id = normalizeFolderId(req.body.id);
  const folder = folders.find(item => String(item.id) === id);
  if (!folder) return res.json({ success: false, error: "Folder not found" });
  rememberDeletedDirectoryRows('folder', [folder]);
  const parentId = normalizeFolderId(folder.parentId);
  folders.forEach(item => {
    if (normalizeFolderId(item.parentId) === id) item.parentId = parentId;
  });
  const groups = loadGroups();
  groups.forEach(group => {
    delete group.folderRole;
    delete group.folderParentId;
    if (normalizeFolderId(group.folderId) === id) group.folderId = parentId;
  });
  saveGroupFolders(folders.filter(item => String(item.id) !== id));
  saveGroups(groups);
  if (typeof broadcastState === "function") broadcastState("groups");
  res.json({ success: true, folders: loadGroupFolders(), groups });
});
app.post("/groups/move", (req, res) => {
  const groups = loadGroups();
  const group = groups.find(item => String(item.id) === String(req.body.id));
  const folderId = normalizeFolderId(req.body.folderId);
  let sectionId = normalizeFolderId(req.body.sectionId);
  if (!group) return res.json({ success: false, error: "Group not found" });
  const sections = loadGroupSections();
  const folders = loadGroupFolders();
  if (sectionId && !sections.some(section => String(section.id) === sectionId))
    return res.json({ success: false, error: "Section not found" });
  if (folderId) {
    const folder = folders.find(item => String(item.id) === folderId);
    if (!folder) return res.json({ success: false, error: "Folder not found" });
    const folderSectionId = normalizeFolderId(folder.sectionId);
    if (sectionId && folderSectionId !== sectionId)
      return res.json({ success: false, error: "Folder belongs to another section" });
    sectionId = folderSectionId;
  }
  delete group.folderRole;
  delete group.folderParentId;
  group.sectionId = sectionId;
  group.folderId = folderId;
  saveGroups(groups);
  if (typeof broadcastState === "function") broadcastState("groups");
  res.json({ success: true, groups });
});
app.post("/groups/bulk-move", (req, res) => {
  const ids = new Set(Array.isArray(req.body.ids) ? req.body.ids.map(String) : []);
  if (!ids.size) return res.json({ success: false, error: "Choose at least one group" });
  const sections = loadGroupSections();
  const folders = loadGroupFolders();
  let sectionId = normalizeFolderId(req.body.sectionId);
  const folderId = normalizeFolderId(req.body.folderId);
  if (sectionId && !sections.some(section => String(section.id) === sectionId))
    return res.json({ success: false, error: "Section not found" });
  if (folderId) {
    const folder = folders.find(item => String(item.id) === folderId);
    if (!folder) return res.json({ success: false, error: "Folder not found" });
    const folderSectionId = normalizeFolderId(folder.sectionId);
    if (sectionId && folderSectionId !== sectionId)
      return res.json({ success: false, error: "Folder belongs to another section" });
    sectionId = folderSectionId;
  }
  const groups = loadGroups();
  let changed = 0;
  groups.forEach(group => {
    if (!ids.has(String(group.id))) return;
    delete group.folderRole;
    delete group.folderParentId;
    group.sectionId = sectionId;
    group.folderId = folderId;
    changed += 1;
  });
  if (!changed) return res.json({ success: false, error: "No matching groups found" });
  saveGroups(groups);
  if (typeof broadcastState === "function") broadcastState("groups");
  res.json({ success: true, changed, groups });
});
app.post("/groups/copy", (req, res) => {
  const ids = [...new Set(Array.isArray(req.body.ids) ? req.body.ids.map(String) : [])];
  if (!ids.length) return res.json({ success: false, error: "Choose at least one group" });

  const placement = resolveGroupPlacement(req.body.sectionId, req.body.folderId);
  if (placement.error) return res.json({ success: false, error: placement.error });

  const resolutions = req.body.resolutions && typeof req.body.resolutions === "object"
    ? req.body.resolutions : {};
  const groups = loadGroups();
  const sources = ids.map(id => groups.find(group => String(group.id) === id)).filter(Boolean);
  if (!sources.length) return res.json({ success: false, error: "No matching groups found" });

  const samePlacement = group => normalizeFolderId(group.sectionId) === placement.sectionId &&
    normalizeFolderId(group.folderId) === placement.folderId;
  const sameGroup = (source, candidate) => {
    const sourceUrl = normUrl(source.url);
    const candidateUrl = normUrl(candidate.url);
    return (sourceUrl && candidateUrl && sourceUrl === candidateUrl) ||
      String(source.name || "").trim().toLowerCase() === String(candidate.name || "").trim().toLowerCase();
  };
  const summary = group => ({ id: group.id, name: group.name || "Untitled group", gid: group.gid || "", url: group.url || "" });
  const nextId = () => {
    let id = Date.now();
    while (groups.some(group => String(group.id) === String(id))) id += 1;
    return id;
  };
  const conflicts = [];
  const copied = [];
  const replaced = [];
  const skipped = [];

  sources.forEach(source => {
    const duplicate = groups.find(candidate => samePlacement(candidate) && sameGroup(source, candidate));
    if (duplicate) {
      const resolution = String(resolutions[String(source.id)] || "").toLowerCase();
      if (resolution === "skip") {
        skipped.push({ source: summary(source), existing: summary(duplicate) });
        return;
      }
      if (resolution === "replace") {
        const replacement = { ...source, id: duplicate.id, sectionId: placement.sectionId, folderId: placement.folderId };
        delete replacement.folderRole;
        delete replacement.folderParentId;
        Object.assign(duplicate, replacement);
        replaced.push({ source: summary(source), existing: summary(duplicate) });
        return;
      }
      conflicts.push({ source: summary(source), existing: summary(duplicate) });
      return;
    }

    const copy = { ...source, id: nextId(), sectionId: placement.sectionId, folderId: placement.folderId };
    if (Array.isArray(source.accounts)) copy.accounts = [...source.accounts];
    delete copy.folderRole;
    delete copy.folderParentId;
    groups.push(copy);
    copied.push(summary(copy));
  });

  if (copied.length || replaced.length) {
    saveGroups(groups);
    if (typeof broadcastState === "function") broadcastState("groups");
  }
  res.json({ success: true, copied, replaced, skipped, conflicts });
});
app.post("/groups/bulk-delete", (req, res) => {
  const ids = new Set(Array.isArray(req.body.ids) ? req.body.ids.map(String) : []);
  if (!ids.size) return res.json({ success: false, error: "Choose at least one group" });
  const groups = loadGroups();
  rememberDeletedGroups(groups.filter(group => ids.has(String(group.id))));
  const remaining = groups.filter(group => !ids.has(String(group.id)));
  const deleted = groups.length - remaining.length;
  if (!deleted) return res.json({ success: false, error: "No matching groups found" });
  saveGroups(remaining);
  if (typeof broadcastState === "function") broadcastState("groups");
  res.json({ success: true, deleted, groups: remaining });
});
// [RULE: groups.manage]
app.get("/groups", (req, res) => res.json(loadGroups()));
// [RULE: publisher.group-lists]
function publisherGroupListsForAccount(accountId) {
  const account = accounts.ensureSeed(PORT).find(item => String(item.id) === String(accountId));
  if (!account) return null;
  const savedGroups = loadGroups();
  const allGroupIds = savedGroups
    .filter(group => (Array.isArray(group.accounts) ? group.accounts : []).map(String).includes(String(account.id)))
    .map(group => String(group.id));
  const accountName = account.name || account.fbName || account.email || String(account.id);
  const builtin = {
    id: `account:${account.id}`,
    name: `${accountName} - All Groups`,
    accountId: String(account.id),
    builtIn: true,
    canDelete: false,
    groupIds: allGroupIds,
    groupCount: allGroupIds.length,
  };
  const customLists = db.prepare('SELECT id, name, createdAt FROM group_lists ORDER BY createdAt ASC, id ASC').all();
  const memberships = db.prepare('SELECT listId, groupId FROM group_list_groups ORDER BY position ASC, groupId ASC').all();
  const knownIds = new Set(savedGroups.map(group => String(group.id)));
  return [builtin, ...customLists.map(list => {
    const groupIds = memberships
      .filter(item => String(item.listId) === String(list.id) && knownIds.has(String(item.groupId)))
      .map(item => String(item.groupId));
    return { id: String(list.id), name: String(list.name), accountId: null, builtIn: false, canDelete: true, groupIds, groupCount: groupIds.length };
  })];
}

app.get('/group-lists', (req, res) => {
  const accountId = String(req.query.accountId || '').trim();
  if (!accountId) return res.status(400).json({ success: false, error: 'Account ID is required' });
  const lists = publisherGroupListsForAccount(accountId);
  if (!lists) return res.status(404).json({ success: false, error: 'Account not found' });
  res.json({ success: true, lists });
});

app.post('/group-lists', async (req, res) => {
  const body = req.body || {};
  const name = String(body.name || '').trim();
  const accountId = String(body.accountId || '').trim();
  const sourceListId = String(body.sourceListId || '').trim();
  const groupIds = Array.isArray(body.groupIds) ? [...new Set(body.groupIds.map(value => String(value || '').trim()).filter(Boolean))] : [];
  if (!name || name.length > 100) return res.status(400).json({ success: false, error: 'List name must contain 1 to 100 characters' });
  if (!accountId || !sourceListId) return res.status(400).json({ success: false, error: 'Account and source list are required' });
  if (!groupIds.length) return res.status(400).json({ success: false, error: 'Select at least one group to copy' });
  const availableLists = publisherGroupListsForAccount(accountId);
  if (!availableLists) return res.status(404).json({ success: false, error: 'Account not found' });
  const sourceList = availableLists.find(list => String(list.id) === sourceListId);
  if (!sourceList) return res.status(400).json({ success: false, error: 'The source list is unavailable' });
  const allowedGroupIds = new Set(sourceList.groupIds.map(String));
  if (groupIds.some(id => !allowedGroupIds.has(id))) {
    return res.status(400).json({ success: false, error: 'Groups can only be copied from the currently open list' });
  }
  const id = `custom:${require('crypto').randomUUID()}`;
  const createdAt = new Date().toISOString();
  const insertList = db.prepare('INSERT INTO group_lists (id, name, createdAt) VALUES (?, ?, ?)');
  const insertGroup = db.prepare('INSERT INTO group_list_groups (listId, groupId, position) VALUES (?, ?, ?)');
  db.transaction(() => {
    insertList.run(id, name, createdAt);
    groupIds.forEach((groupId, position) => insertGroup.run(id, groupId, position));
  })();
  if (mysqlLocalStore) await mysqlLocalStore.queueSync();
  broadcastState('group-lists');
  const lists = publisherGroupListsForAccount(accountId);
  res.status(201).json({ success: true, list: lists.find(list => list.id === id) });
});

app.delete('/group-lists/:id', async (req, res) => {
  const id = String(req.params.id || '').trim();
  if (!id || id.startsWith('account:')) return res.status(409).json({ success: false, error: 'An account all-groups list cannot be deleted' });
  const existing = db.prepare('SELECT id FROM group_lists WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ success: false, error: 'Custom group list not found' });
  db.transaction(() => {
    db.prepare('DELETE FROM group_list_groups WHERE listId = ?').run(id);
    db.prepare('DELETE FROM group_lists WHERE id = ?').run(id);
  })();
  if (mysqlLocalStore) await mysqlLocalStore.queueSync();
  broadcastState('group-lists');
  res.json({ success: true, id });
});

app.post("/groups", (req, res) => {
  const g = loadGroups();
  const name = (req.body.name || "").trim();
  const url = (req.body.url || "").trim();
  if (!name || !url) return res.json({ success: false, error: "Name & URL required" });
  if (g.some(x => (x.name || "").trim().toLowerCase() === name.toLowerCase()))
    return res.json({ success: false, error: "A group with this NAME already exists" });
  if (g.some(x => normUrl(x.url) === normUrl(url)))
    return res.json({ success: false, error: "A group with this URL already exists" });
  const placement = resolveGroupPlacement(req.body.sectionId, req.body.folderId);
  if (placement.error) return res.json({ success: false, error: placement.error });
  g.push({ id: Date.now(), gid: ((url.match(/groups\/(\d+)/) || [])[1]) || "", name, url, sectionId: placement.sectionId, folderId: placement.folderId });
  saveGroups(g);
  broadcastState("groups");
  res.json({ success: true, groups: g });
});
app.post("/groups/reorder", (req, res) => {
  const { ids } = req.body;
  const g = loadGroups();
  const map = new Map(g.map(x => [String(x.id), x]));
  const reordered = (ids || []).map(id => map.get(String(id))).filter(Boolean);
  g.forEach(x => { if (!reordered.includes(x)) reordered.push(x); });
  saveGroups(reordered);
  broadcastState("groups");
  res.json({ success: true, groups: reordered });
});
app.post("/groups/delete", (req, res) => {
  let g = loadGroups();
  const deletedId = String(req.body.id);
  rememberDeletedGroups(g.filter(group => String(group.id) === deletedId));
  g.forEach(item => {
    if (String(item.folderParentId || "") === deletedId) {
      delete item.folderRole;
      delete item.folderParentId;
    }
  });
  g = g.filter(x => String(x.id) !== deletedId);
  saveGroups(g);
  broadcastState("groups");
  res.json({ success: true, groups: g });
});
app.post("/groups/update", (req, res) => {
  const g = loadGroups();
  const item = g.find(x => String(x.id) === String(req.body.id));
  if (!item) return res.json({ success: false, error: "Not found" });
  const name = (req.body.name || "").trim();
  const url = (req.body.url || "").trim();
  if (!name || !url) return res.json({ success: false, error: "Name & URL required" });
  if (g.some(x => String(x.id) !== String(req.body.id) && (x.name || "").trim().toLowerCase() === name.toLowerCase()))
    return res.json({ success: false, error: "A group with this NAME already exists" });
  if (g.some(x => String(x.id) !== String(req.body.id) && normUrl(x.url) === normUrl(url)))
    return res.json({ success: false, error: "A group with this URL already exists" });
  const placement = resolveGroupPlacement(req.body.sectionId !== undefined ? req.body.sectionId : item.sectionId, req.body.folderId !== undefined ? req.body.folderId : item.folderId);
  if (placement.error) return res.json({ success: false, error: placement.error });
  item.name = name; item.url = url; item.gid = ((url.match(/groups\/(\d+)/) || [])[1]) || "";
  item.sectionId = placement.sectionId;
  item.folderId = placement.folderId;
  saveGroups(g);
  broadcastState("groups");
  res.json({ success: true });
});
app.post("/groups/link", (req, res) => {
  const g = loadGroups();
  const accountId = String(req.body.accountId);
  const groupIds = (req.body.groupIds || []).map(String);
  g.forEach(item => {
    const arr = (item.accounts || []).map(String).filter(x => x !== accountId);
    if (groupIds.includes(String(item.id))) arr.push(accountId);
    item.accounts = arr;
  });
  saveGroups(g);
  broadcastState("groups");
  res.json({ success: true });
});

function addAccountGroupLink(accountId, groupId) {
  const groups = loadGroups();
  const group = groups.find(item => String(item.id) === String(groupId));
  if (!group) return { success: false, error: "Group not found" };
  if (!Array.isArray(group.accounts)) group.accounts = [];
  const accountKey = String(accountId);
  const alreadyLinked = group.accounts.map(String).includes(accountKey);
  if (!alreadyLinked) {
    group.accounts.push(accountKey);
    saveGroups(groups);
    broadcastState("groups");
  }
  return { success: true, alreadyLinked, group };
}

function removeAccountGroupLink(accountId, groupId) {
  const groups = loadGroups();
  const group = groups.find(item => String(item.id) === String(groupId));
  if (!group) return { success: false, error: "Group not found" };
  const accountKey = String(accountId);
  const previous = Array.isArray(group.accounts) ? group.accounts.map(String) : [];
  const next = previous.filter(item => item !== accountKey);
  const removed = next.length !== previous.length;
  if (removed) {
    group.accounts = next;
    saveGroups(groups);
    broadcastState("groups");
  }
  return { success: true, removed, group };
}

function updateGroupBatchProgress(control, index, total, stage, message, start = 18, end = 94) {
  const offsets = { start: 0, navigate: 0.08, loaded: 0.22, inspect: 0.40, state: 0.50, action: 0.66, verify: 0.82, verified: 0.94, complete: 1 };
  const safeTotal = Math.max(1, Number(total) || 1);
  const offset = Object.prototype.hasOwnProperty.call(offsets, stage) ? offsets[stage] : 0;
  const progress = Number(start) + ((Number(index) || 0) + offset) / safeTotal * (Number(end) - Number(start));
  control.setProgress(Math.round(progress), message);
}

// [RULE: groups.account-linking]
app.post("/groups/link-auto", (req, res) => {
  const list = accounts.ensureSeed(PORT);
  const accountId = req.body && req.body.accountId;
  const account = list.find(item => String(item.id) === String(accountId));
  if (!account) return res.status(404).json({ success: false, error: "Account not found" });

  const requestedIds = Array.isArray(req.body.groupIds) ? [...new Set(req.body.groupIds.map(String))] : [];
  if (!requestedIds.length) return res.status(400).json({ success: false, error: "Select at least one group" });
  const savedGroups = loadGroups();
  const selectedGroups = requestedIds.map(id => savedGroups.find(group => String(group.id) === id)).filter(Boolean);
  if (!selectedGroups.length) return res.status(400).json({ success: false, error: "Selected groups were not found" });

  const taskKey = "account:" + account.id;
  const existingTask = [...taskRegistry.values()].find(task =>
    task.type === "account-group-link" && task.accountKey === taskKey && ["queued", "running"].includes(task.status)
  );
  if (existingTask) return res.json({ success: true, taskId: existingTask.id, status: existingTask.status });

  let task;
  task = createTask("account-group-link", taskKey, async control => {
    control.setProgress(2, "Opening the account's isolated Facebook Window");
    const runtime = await requireAccountWindow(account, 'group linking', task.id);
    const keepControlPageVisible = async () => {};
    const bootstrapPage = runtime.primaryPage;
    control.setProgress(6, "Preparing the account Window page");
    control.setProgress(10, "Preparing Facebook account");
    task.pendingJoinPages = new Map();
    const successful = [];
    const pendingApproval = [];
    const approvalSubmitted = [];
    const notFound = [];
    const failed = [];

    try {
      await keepControlPageVisible();
      control.addDetail("Preparing " + (account.name || account.email || account.id) + " for group linking");
      const readiness = await ensureAccountReady({
        account,
        page: bootstrapPage,
        control,
        purpose: "account-group-linking",
        restoreControlPage: keepControlPageVisible,
        allowSwitch: false,
        broadcastState
      });
      if (!readiness.ready) {
        control.addDetail(readiness.message || "Facebook account identity could not be confirmed", "error");
        return { success: false, accountId: account.id, error: readiness.message || "Facebook account identity could not be confirmed", status: readiness.status };
      }
      await keepControlPageVisible();
      control.throwIfCancelled();
      await control.waitIfPaused("account preparation");
      control.setProgress(18, "Facebook account is ready; starting group checks");

      for (let index = 0; index < selectedGroups.length; index += 1) {
        control.throwIfCancelled();
        const group = selectedGroups[index];
        const groupName = group.name || group.gid || group.url || "Unnamed group";
        updateGroupBatchProgress(control, index, selectedGroups.length, "start", "Checking group " + (index + 1) + "/" + selectedGroups.length);
        control.addDetail("Opening " + groupName);
        await keepControlPageVisible();
        const page = await runtime.context.newPage();
        control.registerPage(page);
        await keepControlPageVisible();
        let result;
        try {
          result = await joinFacebookGroup(page, {
            url: group.url,
            onStage: (stage, message) => updateGroupBatchProgress(control, index, selectedGroups.length, stage, groupName + ": " + message),
            keepForeground: keepControlPageVisible
          });
        } catch (error) {
          result = { state: "unknown", reason: "navigation_failed", message: error.message };
        }
        await control.waitIfPaused("group check");
        await keepControlPageVisible();
        const summary = { id: group.id, name: groupName, url: group.url, reason: result.reason || "" };
        if (result.state === "joined") {
          const link = addAccountGroupLink(account.id, group.id);
          if (!link.success) {
            await page.close().catch(() => {});
            failed.push({ ...summary, reason: "local_link_failed", message: link.error });
            updateGroupBatchProgress(control, index, selectedGroups.length, "complete", "Finished group " + (index + 1) + "/" + selectedGroups.length + ": " + groupName);
            continue;
          }
          successful.push({ ...summary, action: link.alreadyLinked ? "already_linked" : "linked" });
          control.addDetail(groupName + (link.alreadyLinked ? " was already linked; record kept" : " is joined; account link saved"), "success");
          await page.close().catch(() => {});
        } else if (result.state === "approval_required") {
          control.unregisterPage(page);
          task.pendingJoinPages.set(String(group.id), { page, group });
          pendingApproval.push({ ...summary, reason: result.reason || "approval_required", message: "Facebook requires approval before joining" });
          control.addDetail(groupName + " requires approval; left open without clicking Join", "info");
        } else if (result.state === "approval_submitted") {
          approvalSubmitted.push({ ...summary, reason: result.reason || "approval_request_pending", message: result.message || "Join request submitted; waiting for administrator approval" });
          control.addDetail(groupName + " has a pending join request; waiting for administrator approval", "info");
          await page.close().catch(() => {});
        } else if (result.state === "not_found") {
          notFound.push({ ...summary, reason: result.reason || "group_not_found", message: result.message || "Group is unavailable" });
          control.addDetail(groupName + " was not found or is unavailable", "error");
          await page.close().catch(() => {});
        } else {
          failed.push({ ...summary, reason: result.reason || "unknown", message: result.message || "Join result was not confirmed" });
          control.addDetail(groupName + ": " + (result.message || "Join result was not confirmed"), "error");
          // A click may open membership questions or another Facebook review step.
          // Keep that page available for manual completion instead of discarding it.
          if (!["join_result_not_confirmed", "approval_button_not_found"].includes(result.reason)) {
            await page.close().catch(() => {});
          }
        }
        updateGroupBatchProgress(control, index, selectedGroups.length, "complete", "Finished group " + (index + 1) + "/" + selectedGroups.length + ": " + groupName);
      }

      control.setProgress(98, "Group linking finished");
      control.addDetail("Joined or already-member groups saved: " + successful.length, successful.length ? "success" : "info");
      control.addDetail("Join requests already submitted and waiting for approval: " + approvalSubmitted.length, approvalSubmitted.length ? "info" : "success");
      control.addDetail("Groups waiting for user approval: " + pendingApproval.length, pendingApproval.length ? "info" : "success");
      if (notFound.length) control.addDetail("Unavailable groups: " + notFound.length, "error");
      if (failed.length) control.addDetail("Unconfirmed group results: " + failed.length, "error");
      return {
        success: true,
        accountId: account.id,
        selectedCount: selectedGroups.length,
        successful,
        approvalSubmitted,
        pendingApproval,
        notFound,
        failed
      };
    } finally {
      accountWindowManager.release(account.id, task.id);
      await keepControlPageVisible();
    }
  }, { skipBrowserResource: true });
  res.json({ success: true, taskId: task.id, status: task.status });
});

// [RULE: groups.account-leaving]
app.post("/groups/leave-auto", (req, res) => {
  const list = accounts.ensureSeed(PORT);
  const accountId = req.body && req.body.accountId;
  const account = list.find(item => String(item.id) === String(accountId));
  if (!account) return res.status(404).json({ success: false, error: "Account not found" });

  const requestedIds = Array.isArray(req.body.groupIds) ? [...new Set(req.body.groupIds.map(String))] : [];
  if (!requestedIds.length) return res.status(400).json({ success: false, error: "Select at least one linked group" });
  const savedGroups = loadGroups();
  const selectedGroups = requestedIds.map(id => savedGroups.find(group => String(group.id) === id)).filter(Boolean);
  if (selectedGroups.length !== requestedIds.length) return res.status(400).json({ success: false, error: "One or more selected groups were not found" });
  const accountKey = String(account.id);
  if (selectedGroups.some(group => !(Array.isArray(group.accounts) ? group.accounts : []).map(String).includes(accountKey))) {
    return res.status(400).json({ success: false, error: "Leave can only be requested for groups already linked to this account" });
  }

  const taskKey = "account:" + account.id;
  const existingTask = [...taskRegistry.values()].find(task =>
    task.type === "account-group-leave" && task.accountKey === taskKey && ["queued", "running"].includes(task.status)
  );
  if (existingTask) return res.json({ success: true, taskId: existingTask.id, status: existingTask.status });

  let task;
  task = createTask("account-group-leave", taskKey, async control => {
    control.setProgress(2, "Opening the account's isolated Facebook Window");
    const runtime = await requireAccountWindow(account, 'group leaving', task.id);
    const keepControlPageVisible = async () => {};
    const bootstrapPage = runtime.primaryPage;
    control.setProgress(6, "Preparing the account Window page");
    control.setProgress(10, "Preparing Facebook account");
    const left = [];
    const notMember = [];
    const requestPending = [];
    const notFound = [];
    const failed = [];

    try {
      await keepControlPageVisible();
      control.addDetail("Preparing " + (account.name || account.email || account.id) + " for leaving groups");
      const readiness = await ensureAccountReady({
        account,
        page: bootstrapPage,
        control,
        purpose: "account-group-leaving",
        restoreControlPage: keepControlPageVisible,
        allowSwitch: false,
        broadcastState
      });
      if (!readiness.ready) {
        control.addDetail(readiness.message || "Facebook account identity could not be confirmed", "error");
        return { success: false, accountId: account.id, error: readiness.message || "Facebook account identity could not be confirmed", status: readiness.status };
      }
      await keepControlPageVisible();
      control.throwIfCancelled();
      await control.waitIfPaused("account preparation");
      control.setProgress(18, "Facebook account is ready; starting group checks");

      for (let index = 0; index < selectedGroups.length; index += 1) {
        control.throwIfCancelled();
        const group = selectedGroups[index];
        const groupName = group.name || group.gid || group.url || "Unnamed group";
        updateGroupBatchProgress(control, index, selectedGroups.length, "start", "Leaving group " + (index + 1) + "/" + selectedGroups.length);
        control.addDetail("Opening " + groupName);
        await keepControlPageVisible();
        const page = await runtime.context.newPage();
        control.registerPage(page);
        await keepControlPageVisible();
        let result;
        try {
          result = await leaveFacebookGroup(page, {
            url: group.url,
            onStage: (stage, message) => updateGroupBatchProgress(control, index, selectedGroups.length, stage, groupName + ": " + message),
            keepForeground: keepControlPageVisible
          });
        } catch (error) {
          result = { state: "unknown", reason: "navigation_failed", message: error.message };
        }
        await control.waitIfPaused("group leave check");
        await keepControlPageVisible();
        const summary = { id: group.id, name: groupName, url: group.url, reason: result.reason || "" };

        if (result.state === "left" || result.state === "not_member") {
          const unlink = removeAccountGroupLink(account.id, group.id);
          if (!unlink.success) {
            failed.push({ ...summary, reason: "local_link_failed", message: unlink.error });
            await page.close().catch(() => {});
            updateGroupBatchProgress(control, index, selectedGroups.length, "complete", "Finished group " + (index + 1) + "/" + selectedGroups.length + ": " + groupName);
            continue;
          }
          const item = { ...summary, action: unlink.removed ? "unlinked" : "already_unlinked", message: result.message };
          (result.state === "left" ? left : notMember).push(item);
          control.addDetail(groupName + (result.state === "left" ? " was left; account link removed" : " was already not joined; stale account link removed"), "success");
          await page.close().catch(() => {});
        } else if (result.state === "request_pending") {
          requestPending.push({ ...summary, message: result.message || "Join request is still waiting for administrator approval" });
          control.addDetail(groupName + " has a pending join request; it was not cancelled", "info");
          await page.close().catch(() => {});
        } else if (result.state === "not_found") {
          notFound.push({ ...summary, message: result.message || "Group is unavailable" });
          control.addDetail(groupName + " was not found or is unavailable", "error");
          await page.close().catch(() => {});
        } else {
          failed.push({ ...summary, message: result.message || "Leave result was not confirmed" });
          control.addDetail(groupName + ": " + (result.message || "Leave result was not confirmed"), "error");
          // Keep an unconfirmed Facebook page available for manual review.
        }
        updateGroupBatchProgress(control, index, selectedGroups.length, "complete", "Finished group " + (index + 1) + "/" + selectedGroups.length + ": " + groupName);
      }

      control.setProgress(98, "Group leaving finished");
      control.addDetail("Groups left successfully: " + left.length, left.length ? "success" : "info");
      control.addDetail("Local links removed because the account was already not a member: " + notMember.length, notMember.length ? "info" : "success");
      if (requestPending.length) control.addDetail("Pending join requests left unchanged: " + requestPending.length, "info");
      if (notFound.length) control.addDetail("Unavailable groups: " + notFound.length, "error");
      if (failed.length) control.addDetail("Unconfirmed leave results: " + failed.length, "error");
      return { success: true, accountId: account.id, selectedCount: selectedGroups.length, left, notMember, requestPending, notFound, failed };
    } finally {
      accountWindowManager.release(account.id, task.id);
      await keepControlPageVisible();
    }
  }, { skipBrowserResource: true });
  res.json({ success: true, taskId: task.id, status: task.status });
});

function groupIdentity(value) {
  const url = normUrl(value && value.url);
  const match = url.match(/(?:^|\/)groups\/([^/?#]+)/i);
  return {
    url,
    gid: String(value && value.gid || (match ? match[1] : '')).trim().toLowerCase(),
    name: String(value && value.name || '').trim().toLowerCase()
  };
}

function groupPlacementLabel(group) {
  const section = loadGroupSections().find(item => String(item.id) === String(group.sectionId));
  const folder = loadGroupFolders().find(item => String(item.id) === String(group.folderId));
  if (!section) return 'Unassigned groups';
  return section.name + (folder ? ' / ' + folder.name : ' / Unfiled');
}

// [RULE: accounts.group-sync]
function syncDiscoveredGroups(accountId, discovered) {
  const accountKey = String(accountId);
  const groups = loadGroups();
  const added = [];
  const linked = [];
  const alreadyLinked = [];
  const nameUpdates = [];
  const existing = [];
  const discoveredGroupIds = new Set();
  const seen = new Set();
  let groupsChanged = false;

  const nextId = () => {
    let id = Date.now();
    while (groups.some(group => String(group.id) === String(id))) id += 1;
    return id;
  };

  for (const source of Array.isArray(discovered) ? discovered : []) {
    const identity = groupIdentity(source);
    if (!identity.url || !identity.name) continue;
    const sourceKey = identity.url || identity.gid || identity.name;
    if (seen.has(sourceKey)) continue;
    seen.add(sourceKey);

    let group = groups.find(candidate => {
      const candidateIdentity = groupIdentity(candidate);
      return (identity.url && candidateIdentity.url === identity.url) ||
        (identity.gid && candidateIdentity.gid === identity.gid) ||
        (!identity.url && !identity.gid && identity.name && candidateIdentity.name === identity.name);
    });

    if (!group) {
      group = {
        id: nextId(),
        gid: String(source.gid || identity.gid || '').trim(),
        name: String(source.name || '').trim(),
        url: String(source.url || '').trim(),
        accounts: [accountKey],
        sectionId: null,
        folderId: null
      };
      groups.push(group);
      groupsChanged = true;
      discoveredGroupIds.add(String(group.id));
      added.push({ id: group.id, name: group.name, url: group.url, location: 'Unassigned groups' });
      linked.push({ id: group.id, name: group.name, location: 'Unassigned groups' });
      continue;
    }

    discoveredGroupIds.add(String(group.id));
    if (!group.url && source.url) { group.url = source.url; groupsChanged = true; }
    if (!group.gid && (source.gid || identity.gid)) { group.gid = source.gid || identity.gid; groupsChanged = true; }
    if (source.name && (source.nameVerified || !group.name)) {
      const previousName = group.name;
      group.name = source.name;
      groupsChanged = true;
      if (previousName && previousName !== source.name) nameUpdates.push({ id: group.id, from: previousName, to: source.name });
    }
    if (!Array.isArray(group.accounts)) group.accounts = [];
    const location = groupPlacementLabel(group);
    existing.push({ id: group.id, name: group.name, location });
    if (group.accounts.map(String).includes(accountKey)) {
      alreadyLinked.push({ id: group.id, name: group.name, location });
    } else {
      group.accounts.push(accountKey);
      groupsChanged = true;
      linked.push({ id: group.id, name: group.name, location });
    }
  }

  const stale = groups
    .filter(group => Array.isArray(group.accounts) && group.accounts.map(String).includes(accountKey) && !discoveredGroupIds.has(String(group.id)))
    .map(group => ({
      id: group.id,
      name: group.name,
      url: group.url,
      location: groupPlacementLabel(group)
    }));

  if (groupsChanged) {
    saveGroups(groups);
    broadcastState('groups');
  }
  return {
    found: added.length + existing.length,
    scanned: added.length + existing.length,
    matched: existing.length,
    newLinks: Math.max(0, linked.length - added.length),
    nameUpdates,
    stale,
    added,
    linked,
    alreadyLinked,
    totalGroups: groups.length
  };
}

/* ===== 按账号任务队列 ===== */
class TaskCancelledError extends Error {
  constructor() {
    super("Task cancelled");
    this.name = "TaskCancelledError";
  }
}

class TaskTimeoutError extends Error {
  constructor(label, timeoutMs) {
    super(`${label} timed out after ${Math.round(timeoutMs / 1000)} seconds`);
    this.name = "TaskTimeoutError";
  }
}

// A closed Playwright page/context is a recoverable interruption, not a
// Facebook publish failure. Keep scheduled work frozen so it can be resumed
// explicitly after the browser/session is available again.
function isRecoverableBrowserInterruption(error) {
  const message = String(error?.message || error || '');
  return /Target page, context or browser has been closed|browser(?: context)? has been closed|page has been closed|navigation failed because page was closed|target closed|browser disconnected|connection closed/i.test(message);
}

function freezeScheduleForRecovery(scheduleId, recoveryState) {
  if (!scheduleId) return false;
  const result = db.prepare(`UPDATE schedules
    SET status='running', recoveryState=?, recoveryAt=?
    WHERE id=? AND status='running'`).run(
      String(recoveryState || 'browser-closed'), Date.now(), scheduleId
    );
  if (result.changes) broadcastState('schedules');
  return Boolean(result.changes);
}

let taskSequence = 0;
const taskRegistry = new Map();
const autoJoinTaskIds = new Map();
const accountQueues = new Map();
const accountLastPostAt = new Map();
const allTasksPauseState = { paused: false, changedAt: null };
let browserResourceTail = Promise.resolve();

function nowIso() { return new Date().toISOString(); }

function currentAccountKey() {
  const list = accounts.ensureSeed(PORT);
  const active = list.find(a => Number(a.currentPort) === Number(PORT));
  return active ? `account:${active.id}` : "browser";
}

function accountKey(value) {
  const source = value && typeof value === "object" ? value : {};
  const id = source.accountId ?? source.account?.id;
  if (id !== undefined && id !== null && String(id).trim()) return `account:${String(id)}`;
  const email = source.account?.email || source.email;
  if (email) return `account:${String(email).trim().toLowerCase()}`;
  return currentAccountKey();
}

// [RULE: accounts.session-dispatch]
function resolveTaskAccount(value) {
  const source = value && typeof value === "object" ? value : {};
  const list = accounts.ensureSeed(PORT);
  const id = source.accountId ?? source.account?.id;
  if (id !== undefined && id !== null && String(id).trim()) {
    return list.find(account => String(account.id) === String(id)) || null;
  }
  const email = source.email || source.account?.email;
  if (email) {
    const normalizedEmail = String(email).trim().toLowerCase();
    return list.find(account => String(account.email || "").trim().toLowerCase() === normalizedEmail) || null;
  }
  return null;
}

function normalizeWaitSec(value, fallback = DEFAULT_WAIT_SEC) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Math.min(3600, Math.max(10, Math.floor(numeric))) : fallback;
}

async function waitForAccountSpacing(accountQueueKey, waitSec, control) {
  let lastPostAt = accountLastPostAt.get(accountQueueKey) || 0;
  if (!lastPostAt && typeof db !== 'undefined') {
    const accountId = String(accountQueueKey || '').replace(/^account:/, '');
    try {
      lastPostAt = Number(db.prepare('SELECT lastPostAt FROM account_post_state WHERE accountId = ?').get(accountId)?.lastPostAt) || 0;
      if (lastPostAt) accountLastPostAt.set(accountQueueKey, lastPostAt);
    } catch (e) {}
  }
  const remaining = lastPostAt + (waitSec * 1000) - Date.now();
  if (remaining <= 0) {
    control.setExecutionState?.('running', { waitingReason: null, nextStartAt: null });
    return;
  }
  control.setExecutionState?.('waiting', {
    waitingReason: 'account-spacing',
    nextStartAt: Date.now() + remaining
  });
  const seconds = Math.ceil(remaining / 1000);
  control.addDetail(`Waiting ${seconds}s for the previous post on this account to reach the ${waitSec}s minimum interval`);
  await control.wait(remaining);
  control.setExecutionState?.('running', { waitingReason: null, nextStartAt: null });
}

function markAccountPost(accountQueueKey) {
  const lastPostAt = Date.now();
  accountLastPostAt.set(accountQueueKey, lastPostAt);
  const accountId = String(accountQueueKey || '').replace(/^account:/, '');
  try {
    db.prepare(`INSERT INTO account_post_state (accountId, lastPostAt) VALUES (?, ?)
      ON CONFLICT(accountId) DO UPDATE SET lastPostAt = excluded.lastPostAt`).run(accountId, lastPostAt);
    if (larkBaseSync) larkBaseSync.queueAutoSync(['accounts'], 'account-post-state');
  } catch (e) {
    console.warn('⚠️ Could not persist account post spacing state: ' + e.message);
  }
}

async function resolvePublishTaskAccount(body, control, purpose) {
  const account = resolveTaskAccount(body);
  if (!account) {
    return { ready: false, error: "A valid target account is required before Facebook automation can start." };
  }

  const suppliedPage = body.accountWindowPage && !body.accountWindowPage.isClosed?.() ? body.accountWindowPage : null;
  if (!suppliedPage) {
    return { ready: false, error: "A configured account window page is required for every Facebook publish task." };
  }
  control.throwIfCancelled();
  await control.waitIfPaused(`${purpose || 'publish'} preparation`);
  control.addDetail('Facebook identity check skipped; continuing with the selected Account Window.', 'info');
  return {
    ready: true,
    account,
    readiness: {
      ready: true,
      accountId: account.id,
      matched: false,
      switched: false,
      verified: false,
      status: 'identity_check_skipped',
    },
  };
}

function taskSnapshot(task) {
  return {
    taskId: task.id,
    type: task.type,
    accountKey: task.accountKey,
    status: task.status,
    progress: task.progress,
    message: task.message,
    cancelRequested: task.cancelRequested,
    pauseRequested: Boolean(task.pauseRequested),
    globalPaused: allTasksPauseState.paused,
    createdAt: task.createdAt,
    startedAt: task.startedAt || null,
    finishedAt: task.finishedAt || null,
    updatedAt: task.updatedAt,
    error: task.error || null,
    currentItem: task.currentItem || null,
    cooldownUntil: task.cooldownUntil || null,
    cooldownRemainingMs: task.cooldownUntil ? Math.max(0, Number(task.cooldownUntil) - Date.now()) : 0,
    abnormalTabCount: Number(task.abnormalTabCount) || 0,
    abnormalTabLimit: Number(task.abnormalTabLimit) || 5,
    executionState: task.executionState || null,
    waitingReason: task.waitingReason || null,
    nextStartAt: task.nextStartAt || null,
    scheduleId: task.scheduleId || null,
    details: Array.isArray(task.details) ? task.details : [],
  };
}

function updateTask(task, patch) {
  Object.assign(task, patch, { updatedAt: nowIso() });
}

// [RULE: drafts.schedule-completion]
// Reconcile the persisted Schedule from the terminal task state independently
// of browser-window release bookkeeping.
function finalizeScheduleRow(scheduleId, taskStatus, response) {
  if (!scheduleId || response?.recoverable) return;
  const current = db.prepare('SELECT status FROM schedules WHERE id=?').get(scheduleId);
  if (!current || current.status === 'stopped') return;
  const nextStatus = taskStatus === 'completed' && response?.success !== false
    ? 'done'
    : taskStatus === 'cancelled'
      ? 'stopped'
      : 'failed';
  db.prepare('UPDATE schedules SET status=?, finishedAt=? WHERE id=? AND status=?')
    .run(nextStatus, Date.now(), scheduleId, current.status);
  broadcastState('schedules');
}

function createTask(type, key, worker, metadata = {}) {
  const id = `${Date.now()}-${++taskSequence}`;
  const task = {
    id, type, accountKey: key, worker,
    status: "queued", progress: 0, message: "Queued",
    cancelRequested: false, error: null,
    executionState: metadata.executionState || 'queued',
    waitingReason: metadata.waitingReason || null,
    accountCheckMode: metadata.accountCheckMode || null,
    nextStartAt: null,
    scheduleId: metadata.scheduleId || null,
    skipBrowserResource: Boolean(metadata.skipBrowserResource),
    currentItem: null,
    cooldownUntil: null,
    abnormalTabCount: 0,
    abnormalTabLimit: 5,
    details: [],
    pages: new Map(),
    control: null,
    createdAt: nowIso(), updatedAt: nowIso(),
    promise: null, resolve: null, manualResumeResolve: null,
  };
  task.promise = new Promise(resolve => { task.resolve = resolve; });
  taskRegistry.set(id, task);
  if (!accountQueues.has(key)) accountQueues.set(key, { running: false, items: [] });
  accountQueues.get(key).items.push(task);
  pumpAccountQueue(key);
  return task;
}

async function acquireBrowserResource() {
  let release;
  const previous = browserResourceTail;
  browserResourceTail = new Promise(resolve => { release = resolve; });
  await previous;
  return release;
}

function taskControl(task) {
  const closeRegisteredPages = async ({ force = false } = {}) => {
    const pages = [...task.pages.entries()]
      .filter(([, metadata]) => force || metadata.closeOnStop !== false)
      .map(([page]) => page);
    await Promise.all(pages.map(page => page.close().catch(() => {})));
  };
  const control = {
    setProgress(progress, message) {
      updateTask(task, { progress: Math.max(0, Math.min(100, Number(progress) || 0)), ...(message ? { message } : {}) });
    },
    addDetail(message, type = "info") {
      const text = String(message || '').trim();
      if (!text) return;
      task.details.push({ at: nowIso(), message: text, type });
      updateTask(task, {});
    },
    isCancelled() { return task.cancelRequested; },
    isPaused() { return allTasksPauseState.paused; },
    async waitIfPaused(label = "") {
      this.throwIfCancelled();
      if (!allTasksPauseState.paused) {
        if (task.pauseResumeState) {
          const restore = task.pauseResumeState;
          task.pauseResumeState = null;
          updateTask(task, {
            executionState: restore.executionState || "running",
            waitingReason: restore.waitingReason || null,
            nextStartAt: restore.nextStartAt || null,
            message: restore.message || "Running"
          });
          if (task.scheduleId) broadcastState('schedules');
        }
        return;
      }
      if (!task.pauseResumeState) {
        task.pauseResumeState = {
          executionState: task.executionState || "running",
          waitingReason: task.waitingReason || null,
          nextStartAt: task.nextStartAt || null,
          message: task.message || "Running"
        };
      }
      task.pauseRequested = true;
      updateTask(task, {
        executionState: "paused",
        waitingReason: "global-pause",
        message: label ? `Paused after ${label}` : "Paused"
      });
      if (task.scheduleId) broadcastState('schedules');
      while (allTasksPauseState.paused) {
        this.throwIfCancelled();
        await new Promise(resolve => setTimeout(resolve, 250));
      }
      task.pauseRequested = false;
      await this.waitIfPaused(label);
    },
    setExecutionState(state, patch = {}) {
      updateTask(task, {
        executionState: state,
        ...patch
      });
      if (task.scheduleId) broadcastState('schedules');
    },
    registerPage(page, options = {}) {
      if (!page) return;
      task.pages.set(page, { closeOnStop: options.closeOnStop !== false });
      if (task.cancelRequested) void page.close().catch(() => {});
    },
    unregisterPage(page) {
      if (page) task.pages.delete(page);
    },
    async forceStop() {
      task.cancelRequested = true;
      if (task.manualResumeResolve) {
        const resume = task.manualResumeResolve;
        task.manualResumeResolve = null;
        resume();
      }
      // Explicit Stop must interrupt the current browser operation even when
      // the task is using a shared Account/Social Window primary page. The
      // browser context remains alive; its manager recreates a page on demand.
      await closeRegisteredPages({ force: true });
    },
    async closePages() {
      await closeRegisteredPages();
    },
    throwIfCancelled() {
      if (task.cancelRequested) throw new TaskCancelledError();
    },
    async wait(ms) {
      const end = Date.now() + Math.max(0, Number(ms) || 0);
      while (Date.now() < end) {
        this.throwIfCancelled();
        await this.waitIfPaused("timed wait");
        await new Promise(resolve => setTimeout(resolve, Math.min(500, end - Date.now())));
      }
    },
    async waitForManualAction(message) {
      this.throwIfCancelled();
      await this.waitIfPaused('manual Facebook verification');
      task.pauseRequested = true;
      updateTask(task, {
        executionState: 'paused',
        waitingReason: 'manual-facebook-verification',
        message: message || 'Complete the Facebook step in the Account Window, then click Done.',
      });
      await new Promise(resolve => { task.manualResumeResolve = resolve; });
      task.manualResumeResolve = null;
      this.throwIfCancelled();
      task.pauseRequested = false;
      updateTask(task, {
        executionState: 'running',
        waitingReason: null,
        message: 'Checking the Facebook session after manual verification...',
      });
      await this.waitIfPaused('manual Facebook verification');
    },
    resumeManualAction() {
      if (task.status !== 'running' || task.waitingReason !== 'manual-facebook-verification' || !task.manualResumeResolve) return false;
      const resume = task.manualResumeResolve;
      task.manualResumeResolve = null;
      resume();
      return true;
    },
  };
  task.control = control;
  return control;
}

async function executeTask(task, resourceAlreadyAcquired = false) {
  let release = null;
  try {
    if (task.cancelRequested) throw new TaskCancelledError();
    if (!resourceAlreadyAcquired && !task.skipBrowserResource) release = await acquireBrowserResource();
    if (task.cancelRequested) throw new TaskCancelledError();
    const control = taskControl(task);
    await control.waitIfPaused("task start");
    updateTask(task, {
      status: "running",
      startedAt: nowIso(),
      message: "Running",
      executionState: "running",
      waitingReason: null,
      nextStartAt: null
    });
    if (task.scheduleId) broadcastState('schedules');
    const response = await task.worker(control);
    if (task.cancelRequested) throw new TaskCancelledError();
    task.response = response || { success: true };
    if (task.response.recoverable && task.scheduleId) {
      updateTask(task, {
        status: "running",
        message: task.response.error || "Waiting for browser to reconnect",
        error: task.response.error || "Browser/page closed unexpectedly",
        executionState: "waiting",
        waitingReason: "browser-reconnect",
        nextStartAt: null,
        finishedAt: null,
      });
      freezeScheduleForRecovery(task.scheduleId, task.response.recoveryState);
    } else {
      updateTask(task, {
        status: task.response.success === false ? "failed" : "completed",
        progress: 100,
        message: task.response.success === false ? "Failed" : "Completed",
        currentItem: null,
        cooldownUntil: null,
        finishedAt: nowIso(),
      });
    }
  } catch (e) {
    const cancelled = e instanceof TaskCancelledError || task.cancelRequested;
    const recoverable = !cancelled && Boolean(task.scheduleId) && isRecoverableBrowserInterruption(e);
    if (recoverable) {
      const message = "Browser/page closed unexpectedly; task is frozen and waiting for resume";
      updateTask(task, {
        status: "running",
        message,
        error: message,
        executionState: "waiting",
        waitingReason: "browser-reconnect",
        nextStartAt: null,
        finishedAt: null,
      });
      task.response = { success: false, recoverable: true, recoveryState: "browser-closed", error: message };
      freezeScheduleForRecovery(task.scheduleId, "browser-closed");
    } else {
      updateTask(task, {
        status: cancelled ? "cancelled" : "failed",
        progress: cancelled ? task.progress : 100,
        message: cancelled ? "Cancelled" : "Failed",
        error: cancelled ? "Task cancelled" : e.message,
        currentItem: null,
        cooldownUntil: null,
        finishedAt: nowIso(),
      });
      task.response = { success: false, error: task.error };
    }
  } finally {
    if (task.type === "switch-account") {
      accountSwitchInProgress = false;
      if (activeAccountSwitchTask?.taskId === task.id) activeAccountSwitchTask = null;
    }
    if (release) release();
    const response = task.response || { success: false, error: task.error || "Task failed" };
    try { finalizeScheduleRow(task.scheduleId, task.status, response); }
    catch (error) { console.error('❌ Schedule completion reconciliation failed:', error.message); }
    task.resolve({ ...response, ...taskSnapshot(task), error: response.error || task.error || null });
    task.pages.clear();
    task.control = null;
    // Do not retain request closures (which may contain account credentials)
    // after the task has finished.
    task.worker = null;
  }
}

function pumpAccountQueue(key) {
  const queue = accountQueues.get(key);
  if (!queue || queue.running) return;
  queue.running = true;
  (async () => {
    let release = null;
    try {
      // Keep the browser session on one account for the batch already queued
      // for that account. This prevents another account switch from landing
      // between two consecutive posts for the same account.
      release = queue.items.some(item => !item.skipBrowserResource) ? await acquireBrowserResource() : null;
      const batch = queue.items.splice(0);
      for (const task of batch) await executeTask(task, true);
    } finally {
      if (release) release();
      queue.running = false;
      if (queue.items.length) pumpAccountQueue(key);
      else accountQueues.delete(key);
    }
  })().catch(e => console.log("❌ Task queue failed:", e.message));
}

function cancelTask(id) {
  const task = taskRegistry.get(String(id));
  if (!task) return null;
  if (["completed", "failed", "cancelled"].includes(task.status)) return task;
  task.cancelRequested = true;
  updateTask(task, { message: "Cancellation requested" });
  if (task.control?.forceStop) void task.control.forceStop().catch(() => {});
  return task;
}

function setAllTasksPaused(paused) {
  allTasksPauseState.paused = Boolean(paused);
  allTasksPauseState.changedAt = Date.now();
  for (const task of taskRegistry.values()) {
    if (["completed", "failed", "cancelled"].includes(task.status)) continue;
    task.pauseRequested = allTasksPauseState.paused;
    if (allTasksPauseState.paused && task.status === "queued") {
      updateTask(task, {
        executionState: "paused",
        waitingReason: "global-pause",
        message: "Paused before task start"
      });
    }
  }
  broadcastState("tasks");
  broadcastState("schedules");
  return {
    paused: allTasksPauseState.paused,
    changedAt: allTasksPauseState.changedAt
  };
}

app.get("/tasks", (req, res) => {
  const list = [...taskRegistry.values()]
    .filter(t => !req.query.accountKey || t.accountKey === String(req.query.accountKey))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json(list.map(taskSnapshot));
});
app.get("/tasks/control", (req, res) => res.json({
  success: true,
  paused: allTasksPauseState.paused,
  changedAt: allTasksPauseState.changedAt
}));
app.post("/tasks/pause-all", (req, res) => {
  res.json({ success: true, ...setAllTasksPaused(true) });
});
app.post("/tasks/resume-all", (req, res) => {
  res.json({ success: true, ...setAllTasksPaused(false) });
});
app.get("/tasks/:id", (req, res) => {
  const task = taskRegistry.get(String(req.params.id));
  if (!task) return res.status(404).json({ success: false, error: "Task not found" });
  const finished = ["completed", "failed", "cancelled"].includes(task.status);
    const result = ["switch-account", "check-account-name", "account-status", "account-group-link", "account-group-approval", "account-group-leave"].includes(task.type) && finished ? (task.response || null) : null;
  res.json({ success: true, ...taskSnapshot(task), result });
});
app.post("/tasks/:id/cancel", (req, res) => {
  const task = cancelTask(req.params.id);
  if (!task) return res.status(404).json({ success: false, error: "Task not found" });
  res.json({ success: true, ...taskSnapshot(task) });
});
app.post("/tasks/:id/resume", (req, res) => {
  const task = taskRegistry.get(String(req.params.id));
  if (!task) return res.status(404).json({ success: false, error: "Task not found" });
  if (task.type !== 'check-account-name' || task.waitingReason !== 'manual-facebook-verification') {
    return res.status(409).json({ success: false, error: 'This account task is not waiting for manual Facebook verification.' });
  }
  if (!task.control?.resumeManualAction?.()) {
    return res.status(409).json({ success: false, error: 'The manual verification step is already resuming or no longer available.' });
  }
  res.json({ success: true, ...taskSnapshot(task) });
});
app.post("/tasks/cancel", (req, res) => {
  const task = cancelTask(req.body.taskId);
  if (!task) return res.status(404).json({ success: false, error: "Task not found" });
  res.json({ success: true, ...taskSnapshot(task) });
});

// [RULE: groups.account-linking]
app.post("/tasks/:id/join-pending", (req, res) => {
  const sourceTask = taskRegistry.get(String(req.params.id));
  if (!sourceTask) return res.status(404).json({ success: false, error: "Task not found" });
  if (sourceTask.type !== "account-group-link") return res.status(400).json({ success: false, error: "This task has no pending group approvals" });
  if (!["completed", "failed"].includes(sourceTask.status)) return res.status(409).json({ success: false, error: "Group checking is still in progress" });

  const pendingPages = sourceTask.pendingJoinPages instanceof Map ? sourceTask.pendingJoinPages : new Map();
  const sourceAccountId = String(sourceTask.accountKey || "").replace(/^account:/, "");
  const sourceAccount = accounts.ensureSeed(PORT).find(account => String(account.id) === sourceAccountId);
  if (!sourceAccount) return res.status(400).json({ success: false, error: "The source task account is no longer available" });
  const requestedIds = Array.isArray(req.body && req.body.groupIds) ? [...new Set(req.body.groupIds.map(String))] : [];
  const entries = requestedIds.map(id => ({ id, pending: pendingPages.get(id) })).filter(item => item.pending);
  if (!entries.length) return res.status(400).json({ success: false, error: "Select at least one pending group" });

  const existingApproval = sourceTask.pendingApprovalTaskId && taskRegistry.get(sourceTask.pendingApprovalTaskId);
  if (existingApproval && ["queued", "running"].includes(existingApproval.status)) {
    return res.json({ success: true, taskId: existingApproval.id, status: existingApproval.status });
  }

  let approvalTask;
  approvalTask = createTask("account-group-approval", sourceTask.accountKey, async control => {
    const runtime = await requireAccountWindow(sourceAccount, 'approved group actions', approvalTask.id);
    const keepControlPageVisible = async () => {};
    await keepControlPageVisible();
    const bootstrapPage = runtime.primaryPage;
    const successful = [];
    const requested = [];
    const failed = [];
    try {
      await keepControlPageVisible();
      control.setProgress(6, "Preparing the Facebook account for approved group actions");
      const readiness = await ensureAccountReady({
        account: sourceAccount,
        page: bootstrapPage,
        control,
        purpose: "account-group-approval",
        restoreControlPage: async () => {},
        allowSwitch: false,
        broadcastState
      });
      if (!readiness.ready) {
        control.addDetail(readiness.message || "Facebook account identity could not be confirmed; no Join control was clicked", "error");
        return { success: false, sourceTaskId: sourceTask.id, error: readiness.message || "Facebook account identity could not be confirmed", status: readiness.status, successful, requested, failed };
      }
      await keepControlPageVisible();
      control.throwIfCancelled();
      await control.waitIfPaused("account preparation");
      control.setProgress(18, "Facebook account is ready; starting approved group actions");
      for (let index = 0; index < entries.length; index += 1) {
        control.throwIfCancelled();
        const item = entries[index];
        const group = item.pending.group;
        const groupName = group.name || group.gid || group.url || "Unnamed group";
        updateGroupBatchProgress(control, index, entries.length, "start", "Joining approved group " + (index + 1) + "/" + entries.length, 8, 94);
        control.addDetail("Submitting join request for " + groupName);
        await keepControlPageVisible();
        let result;
        try {
          result = await joinFacebookGroup(item.pending.page, {
            url: group.url,
            approvalGranted: true,
            onStage: (stage, message) => updateGroupBatchProgress(control, index, entries.length, stage, groupName + ": " + message, 8, 94),
            keepForeground: keepControlPageVisible
          });
        } catch (error) {
          result = { state: "unknown", reason: "approval_navigation_failed", message: error.message };
        }
        await control.waitIfPaused("approved group action");
        await keepControlPageVisible();

        if (result.state === "joined") {
          const link = addAccountGroupLink(sourceTask.accountKey.replace(/^account:/, ""), group.id);
          if (link.success) {
            successful.push({ id: group.id, name: groupName, url: group.url, reason: result.reason || "joined_after_approval" });
            await item.pending.page.close().catch(() => {});
            pendingPages.delete(item.id);
            control.addDetail(groupName + " joined; account link saved", "success");
          } else {
            failed.push({ id: group.id, name: groupName, url: group.url, reason: "local_link_failed", message: link.error });
          }
        } else if (result.state === "approval_submitted") {
          requested.push({ id: group.id, name: groupName, url: group.url, reason: result.reason || "approval_request_submitted", message: result.message });
          await item.pending.page.close().catch(() => {});
          pendingPages.delete(item.id);
          control.addDetail(groupName + " join request submitted; Facebook approval is still pending", "info");
        } else {
          failed.push({ id: group.id, name: groupName, url: group.url, reason: result.reason || "approval_join_failed", message: result.message || "Join request was not confirmed" });
          control.addDetail(groupName + ": " + (result.message || "Join request was not confirmed"), "error");
        }
        updateGroupBatchProgress(control, index, entries.length, "complete", "Finished approved group " + (index + 1) + "/" + entries.length + ": " + groupName, 8, 94);
      }
      control.setProgress(98, "Approved group actions finished");
      return { success: true, sourceTaskId: sourceTask.id, successful, requested, failed };
    } finally {
      accountWindowManager.release(sourceAccount.id, approvalTask.id);
      await keepControlPageVisible();
      sourceTask.pendingApprovalTaskId = null;
    }
  }, { skipBrowserResource: true });
  sourceTask.pendingApprovalTaskId = approvalTask.id;
  res.json({ success: true, taskId: approvalTask.id, status: approvalTask.status });
});

// [RULE: auto-join.api]
app.use("/auto-join-groups", (req, res, next) => {
  if (Number(req.headers["content-length"] || 0) > AUTO_JOIN_GROUPS_MAX_REQUEST_BYTES) {
    return res.status(413).json({ success: false, error: "Auto Join request exceeds the 4 MB payload limit" });
  }
  next();
});

function autoJoinRunResponse(runId) {
  const store = getAutoJoinGroupsStore();
  const normalizedRunId = Number(runId);
  if (!Number.isSafeInteger(normalizedRunId) || normalizedRunId <= 0) return null;
  const run = store.getRun(normalizedRunId);
  if (!run) return null;
  const taskId = autoJoinTaskIds.get(String(run.id));
  const liveTask = taskId ? taskRegistry.get(String(taskId)) : null;
  return { ...run, runId: String(run.id), taskId: taskId || null, task: liveTask ? taskSnapshot(liveTask) : null };
}

function autoJoinTaskForRun(run) {
  const taskId = run ? autoJoinTaskIds.get(String(run.id)) : null;
  return taskId ? taskRegistry.get(String(taskId)) : null;
}

function parseAutoJoinRunId(value) {
  const runId = Number(value);
  return Number.isSafeInteger(runId) && runId > 0 ? runId : null;
}

// [RULE: auto-join.feature-flag]
app.get("/auto-join-groups/status", (req, res) => {
  res.json({
    success: true,
    enabled: AUTO_JOIN_GROUPS_ENABLED,
    disabled: !AUTO_JOIN_GROUPS_ENABLED,
    taskType: AUTO_JOIN_TASK_TYPE,
    safetyCap: AUTO_JOIN_GROUPS_DEFAULT_CAP,
    defaultCooldownSeconds: AUTO_JOIN_GROUPS_DEFAULT_COOLDOWN_SECONDS,
    minimumCooldownSeconds: AUTO_JOIN_GROUPS_MIN_COOLDOWN_SECONDS,
    defaultSkipPrivateGroup: true,
    estimatedProcessingSecondsPerGroup: AUTO_JOIN_GROUPS_ESTIMATED_PROCESSING_SECONDS,
  });
});

// [RULE: auto-join.accounts]
app.get("/auto-join-groups/accounts", (req, res) => {
  if (!AUTO_JOIN_GROUPS_ENABLED) return autoJoinDisabled(res);
  const safeAccounts = accounts.ensureSeed(PORT).map(account => ({
    id: String(account.id || ""),
    name: String(account.name || account.fbName || account.displayName || "Saved account"),
    email: String(account.email || "")
  })).filter(account => account.id);
  res.json({ success: true, accounts: safeAccounts });
});

// [RULE: auto-join.import-preview]
app.post("/auto-join-groups/import-preview", async (req, res) => {
  if (!AUTO_JOIN_GROUPS_ENABLED) return autoJoinDisabled(res);
  try {
    const upload = await readAutoJoinMultipart(req, AUTO_JOIN_GROUPS_MAX_REQUEST_BYTES);
    const preview = previewXlsx(upload.buffer, { fileName: upload.filename, maxBytes: AUTO_JOIN_GROUPS_MAX_REQUEST_BYTES });
    const run = getAutoJoinGroupsStore().createRun({
      sourceFilename: preview.fileName,
      selectedAccountId: "pending",
      status: "preview",
      safetyCap: AUTO_JOIN_GROUPS_DEFAULT_CAP,
      skipPrivateGroup: true,
      cooldownSeconds: AUTO_JOIN_GROUPS_DEFAULT_COOLDOWN_SECONDS,
      estimatedSeconds: estimateAutoJoinSeconds(preview.items.length, AUTO_JOIN_GROUPS_DEFAULT_COOLDOWN_SECONDS),
    });
    const store = getAutoJoinGroupsStore();
    store.insertItems(run.id, preview.items);
    store.updateRun(run.id, {
      totalItems: preview.items.length,
      acceptedCount: preview.items.length,
      rejectedCount: Number(preview.counts.invalid || 0) + Number(preview.counts.unsupported || 0),
      notProcessedCount: preview.items.length,
    });
    const storedRun = store.getRun(run.id);
    const normalizedPreview = {
      ...preview,
      previewId: String(run.id),
      sourceFilename: preview.fileName,
      sourceCount: Number(preview.counts.nonEmpty || 0),
      worksheetCount: Array.isArray(preview.worksheetsScanned) ? preview.worksheetsScanned.length : 0,
      validItems: preview.items,
      duplicateItems: preview.duplicates,
      invalidItems: preview.invalid,
      unsupportedItems: preview.unsupported,
    };
    res.status(201).json({ success: true, runId: String(run.id), previewId: String(run.id), status: storedRun.status, preview: normalizedPreview, isolation: "independent_auto_join_database" });
  } catch (error) {
    const status = ["upload_too_large"].includes(error.code) ? 413 : 422;
    const code = error instanceof XlsxImportError ? error.code : (error.code || "invalid_workbook");
    res.status(status).json({ success: false, code, error: error.message || "Workbook preview failed" });
  }
});

function parseAutoJoinAccount(body) {
  const accountId = body && body.accountId;
  if (accountId === undefined || accountId === null || !String(accountId).trim()) return null;
  return accounts.ensureSeed(PORT).find(account => String(account.id) === String(accountId)) || null;
}

function requestedAutoJoinCap(value, fallback, maximum = 5000) {
  if (value === undefined || value === null || value === "") return fallback;
  const cap = Number(value);
  return Number.isInteger(cap) && cap >= 1 && cap <= maximum ? cap : null;
}

function requestedAutoJoinStart(value, fallback = 1, maximum = 5000) {
  if (value === undefined || value === null || value === "") return fallback;
  const start = Number(value);
  return Number.isInteger(start) && start >= 1 && start <= maximum ? start : null;
}

// [RULE: auto-join.task]
app.post("/auto-join-groups/start", (req, res) => {
  if (!AUTO_JOIN_GROUPS_ENABLED) return autoJoinDisabled(res);
  const body = req.body && typeof req.body === "object" ? req.body : {};
  if (body.password || body.otp || body.cookie || body.token || body.email) {
    return res.status(400).json({ success: false, error: "Auto Join start accepts only a saved accountId; credentials are not accepted" });
  }
  const store = getAutoJoinGroupsStore();
  const previewRunId = parseAutoJoinRunId(body.previewId ?? body.runId);
  if (!previewRunId) return res.status(400).json({ success: false, error: "A valid Auto Join previewId is required" });
  const previewRun = store.getRun(previewRunId);
  if (!previewRun) return res.status(404).json({ success: false, error: "Auto Join preview not found" });
  if (previewRun.status !== "preview") return res.status(409).json({ success: false, error: "Only a preview run can be started" });
  const account = parseAutoJoinAccount(body);
  if (!account) return res.status(404).json({ success: false, error: "Account not found" });
  const validUniqueCount = previewRun.items.length;
  if (!validUniqueCount) return res.status(400).json({ success: false, error: "The preview contains no valid unique Group links" });
  const startIndex = requestedAutoJoinStart(body.startIndex, 1, validUniqueCount);
  if (!startIndex) return res.status(400).json({ success: false, error: `startIndex must be an integer between 1 and ${validUniqueCount}` });
  const safetyCap = requestedAutoJoinCap(
    body.safetyCap,
    Math.min(previewRun.safetyCap || AUTO_JOIN_GROUPS_DEFAULT_CAP, validUniqueCount),
    validUniqueCount,
  );
  if (!safetyCap) return res.status(400).json({ success: false, error: `safetyCap must be an integer between 1 and ${validUniqueCount} (the Valid unique count)` });
  const skipPrivateGroup = parseAutoJoinBoolean(body.skipPrivateGroup, true);
  if (skipPrivateGroup === null) return res.status(400).json({ success: false, error: "skipPrivateGroup must be a boolean" });
  const cooldownSeconds = requestedAutoJoinCooldown(body.cooldownSeconds, AUTO_JOIN_GROUPS_DEFAULT_COOLDOWN_SECONDS);
  if (!cooldownSeconds) return res.status(400).json({ success: false, error: `cooldownSeconds must be an integer between ${AUTO_JOIN_GROUPS_MIN_COOLDOWN_SECONDS} and 3600` });
  const batchItems = previewRun.items.slice(startIndex - 1, startIndex - 1 + safetyCap);
  const requestedItemIds = Array.isArray(body.itemIds) ? [...new Set(body.itemIds.map(String).filter(Boolean))] : [];
  const selectedItems = requestedItemIds.length
    ? batchItems.filter((item, index) => requestedItemIds.includes(String(item.id)) || requestedItemIds.includes(`import-${startIndex + index}`) || requestedItemIds.includes(`valid-${startIndex + index}`) || requestedItemIds.includes(String(item.normalizedUrl)))
    : batchItems;
  if (!selectedItems.length) return res.status(400).json({ success: false, error: "Select at least one valid Group link before starting" });
  if (selectedItems.length > safetyCap) return res.status(409).json({ success: false, code: "safety_cap_exceeded", error: `Select a batch of at most ${safetyCap} Groups before starting` });
  const taskKey = `account:${account.id}`;
  const existingTask = [...taskRegistry.values()].find(task => task.type === AUTO_JOIN_TASK_TYPE && task.accountKey === taskKey && ["queued", "running", "paused"].includes(task.status));
  if (existingTask) return res.status(409).json({ success: false, code: "account_task_running", error: "An Auto Join task is already running for this saved account", taskId: existingTask.id });
  const run = store.createRun({
    sourceFilename: previewRun.sourceFilename,
    selectedAccountId: String(account.id),
    status: "queued",
    safetyCap,
    startIndex,
    totalItems: selectedItems.length,
    acceptedCount: selectedItems.length,
    notProcessedCount: selectedItems.length,
    skipPrivateGroup,
    cooldownSeconds,
    estimatedSeconds: estimateAutoJoinSeconds(selectedItems.length, cooldownSeconds),
  });
  store.insertItems(run.id, selectedItems);

  let task;
  task = createTask(AUTO_JOIN_TASK_TYPE, taskKey, async control => {
    const cooldownMs = cooldownSeconds * 1000;
    const runtime = await requireAccountWindow(account, 'Auto Join', task.id);
    try {
      const accountWindowBrowserApi = {
        initBrowser: async () => runtime.context,
        newPageSafe: async () => runtime.context.newPage(),
        getFocusedPage: async () => null,
      };
      return await runAutoJoinGroups({
      control,
      runId: run.id,
      account,
      store: getAutoJoinGroupsStore(),
      browserApi: accountWindowBrowserApi,
      groupJoinApi: { inspectGroupPage, joinFacebookGroup, dismissOptionalParticipantQuestions },
      identityVerifier: async (selectedAccount, page) => {
        const { verifyAccountIdentity } = require(path.join(BASE_DIR, "src", "account-session"));
        return verifyAccountIdentity(selectedAccount, page);
      },
      pauseRequested: () => Boolean(task.autoJoinPauseRequested || allTasksPauseState.paused),
       onCurrentItem: current => {
         const startIndex = Math.max(1, Number(run.startIndex) || 1);
         const number = startIndex + Number(current.index || 0);
         updateTask(task, {
           currentItem: { ...current, number },
           cooldownUntil: null,
           message: `Checking Group #${number} (${Number(current.index || 0) + 1}/${current.total})`,
         });
       },
      onCooldownStart: cooldown => updateTask(task, {
        currentItem: null,
        cooldownUntil: cooldown.cooldownUntil,
        message: `Cooldown before next Group (${Math.ceil(cooldown.durationMs / 1000)} seconds)`,
      }),
      onCooldownEnd: () => updateTask(task, {
        cooldownUntil: null,
        message: task.status === "paused" ? "Cooldown complete; click Resume to continue" : "Preparing next Group",
      }),
      onAbnormalTab: event => updateTask(task, {
        abnormalTabCount: event.count,
        abnormalTabLimit: event.limit,
        message: `Abnormal tab ${event.count}/${event.limit}; kept open for inspection`,
      }),
      onAutoPause: message => {
        task.autoJoinPauseRequested = true;
        updateTask(task, { status: "paused", message });
      },
      onPauseChange: paused => {
        if (!paused && task.status === "paused") updateTask(task, { status: "running", message: "Running" });
      },
      safetyCap,
      cooldownMs,
      skipPrivateGroup,
      controlPageMatcher: page => page === runtime.primaryPage,
      });
    } finally {
      accountWindowManager.release(account.id, task.id);
    }
  });
  task.autoJoinRunId = run.id;
  task.autoJoinPauseRequested = false;
  autoJoinTaskIds.set(String(run.id), task.id);
  store.updateRun(run.id, { selectedAccountId: account.id, safetyCap, status: "queued", skipPrivateGroup, cooldownSeconds, estimatedSeconds: estimateAutoJoinSeconds(selectedItems.length, cooldownSeconds) });
  res.status(202).json({ success: true, taskId: task.id, runId: String(run.id), status: task.status, selectedCount: selectedItems.length, acceptedCount: selectedItems.length, rejectedCount: 0, validUniqueCount, startIndex, safetyCap, skipPrivateGroup, cooldownSeconds, estimatedSeconds: estimateAutoJoinSeconds(selectedItems.length, cooldownSeconds) });
});

// [RULE: auto-join.run-read]
app.get("/auto-join-groups/runs/:id", (req, res) => {
  if (!AUTO_JOIN_GROUPS_ENABLED) return autoJoinDisabled(res);
  const runId = parseAutoJoinRunId(req.params.id);
  if (!runId) return res.status(400).json({ success: false, error: "Invalid Auto Join run id" });
  const response = autoJoinRunResponse(runId);
  if (!response) return res.status(404).json({ success: false, error: "Auto Join run not found" });
  res.json({ success: true, ...response });
});

// [RULE: auto-join.export]
app.get("/auto-join-groups/runs/:id/export.csv", (req, res) => {
  if (!AUTO_JOIN_GROUPS_ENABLED) return autoJoinDisabled(res);
  const runId = parseAutoJoinRunId(req.params.id);
  if (!runId) return res.status(400).json({ success: false, error: "Invalid Auto Join run id" });
  const run = getAutoJoinGroupsStore().getRun(runId);
  if (!run) return res.status(404).json({ success: false, error: "Auto Join run not found" });
  const filename = `auto-join-run-${run.id}.csv`;
  const report = createAutoJoinReportCsv(run);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.send(report);
});

// [RULE: auto-join.pause-resume]
app.post("/auto-join-groups/runs/:id/pause", (req, res) => {
  if (!AUTO_JOIN_GROUPS_ENABLED) return autoJoinDisabled(res);
  const store = getAutoJoinGroupsStore();
  const runId = parseAutoJoinRunId(req.params.id);
  if (!runId) return res.status(400).json({ success: false, error: "Invalid Auto Join run id" });
  const run = store.getRun(runId);
  const task = autoJoinTaskForRun(run);
  if (!run || !task) return res.status(404).json({ success: false, error: "Running Auto Join task not found" });
  if (!["running", "paused"].includes(task.status)) return res.status(409).json({ success: false, error: "Only a running Auto Join task can be paused" });
  task.autoJoinPauseRequested = true;
  updateTask(task, { status: "paused", message: "Pause requested" });
  store.updateRun(run.id, { status: "paused", pausedAt: nowIso() });
  res.json({ success: true, ...autoJoinRunResponse(run.id) });
});

app.post("/auto-join-groups/runs/:id/resume", (req, res) => {
  if (!AUTO_JOIN_GROUPS_ENABLED) return autoJoinDisabled(res);
  const store = getAutoJoinGroupsStore();
  const runId = parseAutoJoinRunId(req.params.id);
  if (!runId) return res.status(400).json({ success: false, error: "Invalid Auto Join run id" });
  const run = store.getRun(runId);
  const task = autoJoinTaskForRun(run);
  if (!run || !task) return res.status(404).json({ success: false, error: "Paused Auto Join task not found" });
  if (task.status !== "paused") return res.status(409).json({ success: false, error: "Only a paused Auto Join task can be resumed" });
  if (task.cooldownUntil && Number(task.cooldownUntil) > Date.now()) {
    return res.status(409).json({ success: false, code: "cooldown_active", error: "Wait for the checkpoint cooldown to finish before resuming" });
  }
  task.autoJoinPauseRequested = false;
  updateTask(task, { status: "running", message: "Resuming" });
  store.updateRun(run.id, { status: "running", pausedAt: null });
  res.json({ success: true, ...autoJoinRunResponse(run.id) });
});

// [RULE: auto-join.cancel]
app.post("/auto-join-groups/runs/:id/cancel", (req, res) => {
  if (!AUTO_JOIN_GROUPS_ENABLED) return autoJoinDisabled(res);
  const store = getAutoJoinGroupsStore();
  const runId = parseAutoJoinRunId(req.params.id);
  if (!runId) return res.status(400).json({ success: false, error: "Invalid Auto Join run id" });
  const run = store.getRun(runId);
  if (!run) return res.status(404).json({ success: false, error: "Auto Join run not found" });
  const task = autoJoinTaskForRun(run);
  if (!task) {
    if (run.status === "preview") {
      store.markRemaining(run.id, "cancelled", "Cancelled by user");
      store.updateRun(run.id, { status: "cancelled", completedAt: nowIso() });
      return res.json({ success: true, ...autoJoinRunResponse(run.id) });
    }
    return res.status(409).json({ success: false, error: "The Auto Join task is no longer available in this server process" });
  }
  cancelTask(task.id);
  if (task.status === "queued") {
    store.markRemaining(run.id, "cancelled", "Cancelled before processing");
    store.updateRun(run.id, { status: "cancelled", completedAt: nowIso() });
  } else if (!["completed", "failed", "cancelled"].includes(task.status)) {
    store.updateRun(run.id, { status: "cancel_requested", lastError: "Cancellation requested" });
  }
  res.json({ success: true, ...autoJoinRunResponse(run.id) });
});

// [RULE: auto-join.approval]
app.post("/auto-join-groups/runs/:id/approve-pending", (req, res) => {
  if (!AUTO_JOIN_GROUPS_ENABLED) return autoJoinDisabled(res);
  const runId = parseAutoJoinRunId(req.params.id);
  if (!runId) return res.status(400).json({ success: false, error: "Invalid Auto Join run id" });
  const run = getAutoJoinGroupsStore().getRun(runId);
  if (!run) return res.status(404).json({ success: false, error: "Auto Join run not found" });
  const itemIds = Array.isArray(req.body?.itemIds) ? [...new Set(req.body.itemIds.map(String).filter(Boolean))] : [];
  if (!itemIds.length) return res.status(400).json({ success: false, error: "Select at least one pending Group" });
  return res.status(409).json({
    success: false,
    code: "manual_facebook_approval_required",
    error: "Facebook approval questions require manual review. No approval answer or Join click was performed by this endpoint.",
    runId: String(run.id),
    itemIds,
  });
});

// [RULE: media.persistence]
function promoteUploadReference(value){
  if (typeof value !== 'string') return value;
  const normalized = value.replace(/\\/g, '/');
  if (!/^tmp\/[^/]+$/.test(normalized)) return value;
  const from = path.join(UPLOADS_DIR, 'tmp', path.basename(normalized));
  const base = path.basename(normalized);
  const to = path.join(UPLOADS_DIR, base);
  try {
    if (!fs.existsSync(to) && fs.existsSync(from)) fs.copyFileSync(from, to);
  } catch (e) {}
  return fs.existsSync(to) ? base : value;
}

function promoteTmp(body){
  const walk = value => {
    if (Array.isArray(value)) {
      value.forEach((item, index) => { value[index] = walk(item); });
      return value;
    }
    if (value && typeof value === 'object') {
      Object.keys(value).forEach(key => { value[key] = walk(value[key]); });
      return value;
    }
    return promoteUploadReference(value);
  };
  return walk(body);
}

function promoteDraftImages(images){
  return (images || []).map(promoteUploadReference);
}

// [RULE: local-database.authority]
// Keep the stored file path and its origin together so a local image remains
// readable after the upload handoff and can be traced without Lark metadata.
function photoSourceRecords(images, suppliedSource = '') {
  const values = Array.isArray(images) ? images : [];
  return values.map((value, index) => {
    const file = String(value || '').replace(/\\/g, '/').replace(/^\/+/, '');
    const sourceValue = Array.isArray(suppliedSource) ? suppliedSource[index] : suppliedSource;
    const source = typeof sourceValue === 'string' ? sourceValue.trim().slice(0, 2000) : '';
    return {
      file,
      source: source || `uploads/${file}`,
      storage: 'local-project',
    };
  }).filter(item => item.file);
}

function attachAccountWindowPage(body, page) {
  Object.defineProperty(body, 'accountWindowPage', { value: page, enumerable: false, configurable: true });
  Object.defineProperty(body, 'page', { value: page, enumerable: false, configurable: true });
  return body;
}

// [RULE: account.windows]
async function requireAccountWindow(account, purpose, taskId) {
  if (!account) {
    throw Object.assign(new Error(`A valid target account is required before ${purpose}.`), {
      code: 'ACCOUNT_REQUIRED',
    });
  }
  const configuration = accountWindowManager.configurationState(account.id);
  if (!configuration.exists) {
    throw Object.assign(new Error(`No Account Window configuration exists for ${account.name || account.fbName || account.email || account.id}. Configure it before ${purpose}.`), {
      code: 'ACCOUNT_WINDOW_NOT_CONFIGURED',
    });
  }
  if (!configuration.enabled) {
    throw Object.assign(new Error(`The Account Window for ${account.name || account.fbName || account.email || account.id} is configured but disabled. Enable it before ${purpose}.`), {
      code: 'ACCOUNT_WINDOW_DISABLED',
    });
  }
  if (!configuration.valid) {
    throw Object.assign(new Error(`The Account Window configuration for ${account.name || account.fbName || account.email || account.id} is invalid: ${configuration.error || 'check the Profile path'}.`), {
      code: 'ACCOUNT_WINDOW_INVALID_CONFIG',
    });
  }
  const runtime = await accountWindowManager.acquire(account.id, taskId);
  if (!runtime?.primaryPage || runtime.primaryPage.isClosed?.()) {
    accountWindowManager.release(account.id, taskId);
    throw Object.assign(new Error('The configured Account Window opened without a usable Facebook page.'), {
      code: 'ACCOUNT_WINDOW_PAGE_UNAVAILABLE',
    });
  }
  return runtime;
}

// [RULE: publish.account-window-routing]
async function requirePublishAccountWindow(account, purpose, taskId) {
  return requireAccountWindow(account, purpose, taskId);
}

async function closePublishingAccountWindow(account, shouldClose, reason) {
  if (!shouldClose || !account) return;
  try {
    await accountWindowManager.close(account.id);
    console.log(`🪟 Auto-closed Account Window after ${reason || 'publishing'}`);
  } catch (error) {
    // A close failure must remain visible in the worker log without changing
    // the already-recorded publish result.
    console.error('❌ Auto-close Account Window failed: ' + error.message);
  }
}

async function executeAccountWindowPost(body, control, taskId) {
  const account = resolveTaskAccount(body);
  let runtime;
  try {
    runtime = await requirePublishAccountWindow(account, 'Facebook publishing', taskId);
  } catch (error) {
    control.addDetail?.(error.message, 'error');
    return { success: false, error: error.message, code: error.code || 'account_window_failed' };
  }
  control.addDetail?.('Facebook Account Window opened.', 'info');
  try {
    const workerBody = attachAccountWindowPage({ ...body }, runtime.primaryPage);
    return await executeFacebookPost(workerBody, control);
  } finally {
    accountWindowManager.release(account.id, taskId);
    await closePublishingAccountWindow(
      account,
      SETTINGS.closeTab !== false && !SETTINGS.testMode && !body.dryRun && !body.testMode && !control.isCancelled(),
      'publishing'
    );
  }
}

/* ===== 发布任务 ===== */
// [RULE: schedule.running-card-progress]
const FACEBOOK_POST_STAGE_PROGRESS = Object.freeze({
  'upload-video': { progress: 30, message: 'In progress - upload video' },
  'upload-media': { progress: 30, message: 'In progress - upload media' },
  caption: { progress: 60, message: 'In progress - caption' },
  post: { progress: 85, message: 'In progress - post' },
});

function updateFacebookPostStageProgress(control, step) {
  const stage = FACEBOOK_POST_STAGE_PROGRESS[String(step || '').trim()];
  if (!stage) return;
  control.setProgress(stage.progress, stage.message);
}

function withFacebookPostStageProgress(payload, control) {
  return {
    ...payload,
    onFacebookPostStep: step => updateFacebookPostStageProgress(control, step),
  };
}

async function executeFacebookPost(body, control) {
  body = body || {};
  control.setProgress(5, "Preparing post");
  body.inputMode = normalizeInputMode(SETTINGS.inputMode);
  body.pasteController = pasteCooldown;
  if (SETTINGS.testMode || body.testMode === true || body.testMode === "true") {
    body.autoPost = false;
    body.dryRun = true;
  }
  const baseStatus = body.dryRun ? 'test-filled' : 'posted';
  const accountSession = await resolvePublishTaskAccount(body, control, "facebook-post");
  control.throwIfCancelled();
  await control.waitIfPaused("account preparation");
  if (!accountSession.ready) {
    control.addDetail(accountSession.error, "error");
    return { success: false, error: accountSession.error };
  }
  const historyAccount = accountSession.account;
  body.accountId = historyAccount.id;
  // Keep the resolved account available to Marketplace profile recovery without
  // serializing credentials into History, Schedule or other body snapshots.
  Object.defineProperty(body, 'expectedAccount', {
    value: historyAccount,
    enumerable: false,
    configurable: true,
  });
  body.taskControl = control;
  promoteTmp(body);
  const savedGroupsForPublishing = loadGroups();
  const groupEligibility = group => groupAccountEligibility(group, savedGroupsForPublishing, historyAccount.id);
  const skippedGroup = group => ({
    name: group?.name || group?.group || 'Unknown group',
    url: group?.url || group?.groupUrl || '',
    postUrl: '',
    status: 'skipped',
    error: 'Skipped: this group is not linked to the selected account.',
  });

  if (body.mode === "marketplace") {
    const requestedGroups = Array.isArray(body.groups) ? body.groups : [];
    const skippedGroups = [];
    body.groups = requestedGroups.filter(group => {
      const eligibility = groupEligibility(group);
      if (eligibility.known && !eligibility.linked) {
        const item = skippedGroup(group);
        skippedGroups.push(item);
        control.addDetail(`Skipped ${item.name}: not linked to the selected account`, 'info');
        return false;
      }
      return true;
    });
    body.extra = buildMarketplaceHistoryExtra(body, historyAccount);
    if (skippedGroups.length) {
      body.extra.groupResults = skippedGroups;
      body.extra.groupCounts = { skipped: skippedGroups.length, requested: requestedGroups.length };
    }
    let status = baseStatus, err = '', result = null;
    try {
      result = await postToMarketplace(body);
      control.throwIfCancelled();
      const mapped = mapPublishResult(result, baseStatus);
      status = mapped.status;
      err = mapped.error;
      promoteTmp(body);
      control.setProgress(90, body.dryRun ? "Marketplace form filled in Test Mode" : "Marketplace listing published");
    } catch (e) {
      if (e instanceof TaskCancelledError || control.isCancelled()) throw new TaskCancelledError();
      status = 'failed'; err = e.message;
    }
    addTimeline('marketplace', (body.description || '').split('\n')[0], (body.description || '').slice(0, 80), body.images, status === 'posted' ? 'posted' : status);
    addHistory({ source:'manual', mode:'marketplace',
      name:(body.description || '').split('\n')[0] || 'Marketplace Listing',
      account: historyAccount ? (historyAccount.name || historyAccount.fbName || historyAccount.email || '') : '',
      excerpt:(body.description || '').slice(0, 80), message: body.description || '',
      images: body.images, extra: body.extra,
      groups: requestedGroups,
      status, error: err, dryRun: body.dryRun, waitSec: body.waitSec || 0,
      planPublications: [{ ...body, account: historyAccount, mode: 'marketplace', target: { name: 'Marketplace listing', url: '' }, postUrl: result?.postUrl || '', status, error: err, snapshot: planContentSnapshot(body) }] });
    if (status === 'failed') return { success: false, status, error: err, result };
    return { success: true, status, result };
  }

  const groups = Array.isArray(body.groups) ? body.groups : [];
  if (body.groupUrl || !groups.length) {
    const personalPost = !body.groupUrl;
    const targetUrl = body.groupUrl || PERSONAL_POST_URL;
    const historyGroups = personalPost ? [] : (Array.isArray(body.groups) && body.groups.length
      ? body.groups
      : (() => {
          const requestedUrl = String(targetUrl || '').trim();
          const savedGroup = savedGroupsForPublishing.find(group => normUrl(group.url) === normUrl(requestedUrl));
          return [{
            id: savedGroup ? String(savedGroup.id) : String(body.groupId || ''),
            groupId: savedGroup ? String(savedGroup.id) : String(body.groupId || ''),
            name: savedGroup ? (savedGroup.name || '') : (body.groupName || ''),
            url: savedGroup ? (savedGroup.url || requestedUrl) : requestedUrl
          }];
        })());
    let status = baseStatus, err = '', result = null;
    const directEligibility = personalPost ? null : groupEligibility({ groupId: body.groupId, url: targetUrl });
    const directWasSkipped = !!directEligibility?.known && !directEligibility.linked;
    if (directWasSkipped) {
      status = 'failed';
      err = skippedGroup(historyGroups[0]).error;
      control.addDetail(`Skipped ${historyGroups[0]?.name || targetUrl}: not linked to the selected account`, 'info');
    } else {
      try {
        result = await postToFacebookGroup(withFacebookPostStageProgress({ ...body, groupUrl: targetUrl, groupName: personalPost ? 'Personal profile' : body.groupName }, control));
        control.throwIfCancelled();
        const mapped = mapPublishResult(result, baseStatus);
        status = mapped.status;
        err = mapped.error;
        promoteTmp(body);
        control.setProgress(
          90,
          mapped.status === 'test-filled'
            ? 'Facebook caption ready; Test Mode prevented the final Post click'
            : (personalPost ? "Personal post completed" : "Group post completed")
        );
      } catch (e) {
        if (e instanceof TaskCancelledError || control.isCancelled()) throw new TaskCancelledError();
        status = 'failed'; err = e.message;
      }
    }
    addTimeline('group', (body.message || '').split('\n')[0], (body.message || '').slice(0, 80), body.images, status);
    const directGroupResult = personalPost ? null : {
      name: historyGroups[0]?.name || 'Unknown group',
      url: historyGroups[0]?.url || targetUrl,
      postUrl: result?.postUrl || '',
      status: directWasSkipped ? 'skipped' : status,
      error: err || ''
    };
    addHistory({ source:'manual', mode:'group',
      name:(body.message || '').split('\n')[0] || 'Group Post',
      account: historyAccount.name || historyAccount.fbName || historyAccount.email || '',
      excerpt:(body.message || '').slice(0, 80), message: body.message || '',
      images: body.images, extra: directGroupResult ? { groupResults: [directGroupResult], counts: { [directGroupResult.status]: 1, total: 1 } } : null,
      groups: historyGroups,
      status, error: err, dryRun: body.dryRun, waitSec: body.waitSec || 0,
      planPublications: [{ ...body, account: historyAccount, mode: 'group', target: { name: historyGroups[0]?.name || 'Personal profile', url: historyGroups[0]?.url || targetUrl }, postUrl: result?.postUrl, status: directWasSkipped ? 'skipped' : status, error: err, snapshot: planContentSnapshot(body) }] });
    if (status === 'failed') return { success: false, status, error: err, result };
    return { success: true, status, result };
  }

  const results = [];
  for (let i = 0; i < groups.length; i++) {
    control.throwIfCancelled();
    const g = groups[i];
    let st = baseStatus, er = '';
    control.setProgress(Math.round((i / groups.length) * 100), `Posting ${i + 1}/${groups.length}`);
    const eligibility = groupEligibility(g);
    if (eligibility.known && !eligibility.linked) {
      const skipped = skippedGroup(g);
      results.push({ group: skipped.name, url: skipped.url, postUrl: '', status: 'skipped', error: skipped.error });
      control.addDetail(`Skipped ${skipped.name}: not linked to the selected account`, 'info');
      continue;
    }
    console.log(`📨 Posting to "${g.name}" (${i + 1}/${groups.length})`);
    try {
       const r = await postToFacebookGroup(
         attachAccountWindowPage(withFacebookPostStageProgress({ ...body, groupUrl: g.url, taskControl: control }, control), body.accountWindowPage)
       );
      control.throwIfCancelled();
      const mapped = mapPublishResult(r, baseStatus);
      results.push({ group: g.name, url: g.url, postUrl: r?.postUrl || '', status: mapped.status, error: mapped.error || '' });
      if (mapped.status === 'checkpoint') { st = 'checkpoint'; er = mapped.error; }
      else if (mapped.status === 'failed') { st = 'failed'; er = mapped.error; }
    } catch (e) {
      if (e instanceof TaskCancelledError || control.isCancelled()) throw new TaskCancelledError();
      console.log(`❌ ${g.name}: ${e.message}`);
      results.push({ group: g.name, url: g.url, postUrl: '', status: "failed", error: e.message });
      st = 'failed'; er = e.message;
    }
    if (st === 'checkpoint') { console.log("🚨 账号被风控检查，停止后续群发布！"); break; }
    if (i < groups.length - 1) {
      const wait = normalizeWaitSec(body.waitSec);
      console.log(`⏳ Waiting ${wait}s...`);
      await control.wait(wait * 1000);
    }
  }
  promoteTmp(body);
  const summary = summariseGroupResults(results, groups.length, !!body.dryRun);
  const groupResults = results.map(item => ({ name: item.group, url: item.url || '', postUrl: item.postUrl || '', status: item.status, error: item.error || '' }));
  addTimeline('group', (body.message || '').split('\n')[0] || ('📨 ' + groups.length + ' groups'), (body.message || '').slice(0, 80), body.images, summary.status);
  addHistory({ source:'manual', mode:'group',
    name: (body.message || '').split('\n')[0] || 'Group Post',
    account: historyAccount.name || historyAccount.fbName || historyAccount.email || '',
    excerpt:(body.message || '').slice(0, 80), message: body.message || '',
    images: body.images, extra: { groupResults, counts: summary.counts }, groups,
    status: summary.status, error: groupResults.find(item => item.error)?.error || '', dryRun: body.dryRun, waitSec: body.waitSec || 0,
    planPublications: groupResults.map(item => ({ ...body, account: historyAccount, mode: 'group', target: { name: item.name, url: item.url }, postUrl: item.postUrl, status: item.status, error: item.error, snapshot: planContentSnapshot(body) })) });
  return { success: summary.status !== 'failed', status: summary.status, results, counts: summary.counts };
}

// [RULE: publish.dispatch]
app.post("/facebook-post", async (req, res) => {
  const body = req.body || {};
  let task;
  task = createTask("facebook-post", accountKey(body), control => executeAccountWindowPost(body, control, task.id), {
    skipBrowserResource: true,
  });
  res.json(await task.promise);
});

/* ===== Account browser windows ===== */
app.get('/account-windows', (req, res) => {
  res.json({ success: true, windows: accountWindowManager.configuredAccounts() });
});
app.post('/account-windows/configure', (req, res) => {
  try {
    const saved = accountWindowManager.configure(req.body || {});
    broadcastState('account-windows');
    res.json({ success: true, window: saved });
  } catch (error) { res.status(400).json({ success: false, error: error.message || 'Unable to save account window configuration' }); }
});
app.post('/account-windows/open', async (req, res) => {
  try {
    const runtime = await accountWindowManager.open(req.body?.accountId);
    res.json({ success: true, accountId: runtime.accountId, status: runtime.status });
  } catch (error) { res.status(409).json({ success: false, code: error.code || 'window_open_failed', error: error.message || 'Unable to open account window' }); }
});
app.post('/account-windows/focus', async (req, res) => {
  try {
    const runtime = await accountWindowManager.focus(req.body?.accountId);
    res.json({ success: true, accountId: runtime.accountId, status: runtime.status });
  } catch (error) { res.status(409).json({ success: false, code: error.code || 'window_focus_failed', error: error.message || 'Unable to focus account window' }); }
});
// [RULE: account.page-launcher]
app.post('/account-windows/navigate', async (req, res) => {
  try {
    const result = await accountWindowManager.navigate(req.body?.accountId, req.body?.url);
    broadcastState('account-windows');
    res.json({ success: true, accountId: result.accountId, status: result.status, url: result.url });
  } catch (error) { res.status(409).json({ success: false, code: error.code || 'profile_page_navigation_failed', error: error.message || 'Unable to open requested page' }); }
});
app.post('/account-windows/close', async (req, res) => {
  try { res.json({ success: true, window: await accountWindowManager.close(req.body?.accountId) }); }
  catch (error) { res.status(409).json({ success: false, code: error.code || 'window_close_failed', error: error.message || 'Unable to close account window' }); }
});

// [RULE: publish.social-window]
app.get('/social-windows', (req, res) => {
  res.json({ success: true, windows: socialWindowManager.configuredWindows() });
});
app.post('/social-windows/configure', (req, res) => {
  try {
    const windowConfig = socialWindowManager.configure(req.body || {});
    broadcastState('social-windows');
    res.json({ success: true, window: windowConfig });
  } catch (error) {
    res.status(400).json({ success: false, code: error.code || 'invalid_social_window_config', error: error.message || 'Unable to save social Profile Window configuration' });
  }
});
app.post('/social-windows/open', async (req, res) => {
  try {
    const runtime = await socialWindowManager.open(req.body?.key);
    res.json({ success: true, key: runtime.key, platform: runtime.platform, status: runtime.status });
  } catch (error) {
    res.status(409).json({ success: false, code: error.code || 'social_window_open_failed', error: error.message || 'Unable to open social Profile Window' });
  }
});
app.post('/social-windows/focus', async (req, res) => {
  try {
    const runtime = await socialWindowManager.focus(req.body?.key);
    res.json({ success: true, key: runtime.key, platform: runtime.platform, status: runtime.status });
  } catch (error) {
    res.status(409).json({ success: false, code: error.code || 'social_window_focus_failed', error: error.message || 'Unable to focus social Profile Window' });
  }
});
app.post('/social-windows/navigate', async (req, res) => {
  try {
    res.json({ success: true, ...(await socialWindowManager.navigate(req.body?.key, req.body?.url)) });
  } catch (error) {
    res.status(409).json({ success: false, code: error.code || 'social_window_navigation_failed', error: error.message || 'Unable to navigate social Profile Window' });
  }
});
app.post('/social-windows/close', async (req, res) => {
  try { res.json({ success: true, window: await socialWindowManager.close(req.body?.key) }); }
  catch (error) { res.status(409).json({ success: false, code: error.code || 'social_window_close_failed', error: error.message || 'Unable to close social Profile Window' }); }
});

// [RULE: marketplace.insights]
app.get('/marketplace-insights/status', (req, res) => {
  res.json({ success: true, ready: true });
});

app.post('/marketplace-insights/fetch', async (req, res) => {
  const body = req.body || {};
  const days = Number(body.days);
  const accountIds = [...new Set((Array.isArray(body.accountIds) ? body.accountIds : [])
    .map(value => String(value || '').trim()).filter(Boolean))];
  if (![7, 14, 30].includes(days)) {
    return res.status(400).json({ success: false, error: 'Choose a 7, 14 or 30 day period.' });
  }
  if (!accountIds.length || accountIds.length > 500) {
    return res.status(400).json({ success: false, error: 'Select between 1 and 500 accounts.' });
  }

  const savedAccounts = accounts.ensureSeed(PORT);
  const targets = accountIds.map(accountId => ({ accountId, account: savedAccounts.find(item => String(item.id) === accountId) }));
  const readAccount = async ({ accountId, account }) => {
    const displayName = String(account?.fbName || account?.name || account?.email || accountId).slice(0, 160);
    const result = {
      accountId, account: displayName, days, status: 'unavailable', fetchedAt: new Date().toISOString(),
      metrics: { listingClicks: null, listingSaves: null, listingShares: null, marketplaceFollowers: null }, error: '', errorCode: ''
    };
    if (!account) { result.status = 'failed'; result.errorCode = 'account_not_found'; return result; }
    if (!accountWindowManager.isConfigured(accountId)) {
      result.status = 'failed';
      result.errorCode = 'window_not_configured';
      return result;
    }

    const taskId = `marketplace-insights-${accountId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    let runtime;
    try {
      runtime = await accountWindowManager.acquire(accountId, taskId);
      const page = await runtime.context.newPage();
      await page.goto('https://www.facebook.com/marketplace/you/insights', { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForTimeout(1500);

      const loginVisible = await page.locator('#email, input[name="email"]').first().isVisible().catch(() => false);
      if (loginVisible || /\/login(?:\.php)?(?:[/?#]|$)/i.test(page.url())) {
        result.status = 'login_required';
        result.errorCode = 'login_required';
        return result;
      }
      if (/\/checkpoint\//i.test(page.url())) {
        result.status = 'checkpoint';
        result.errorCode = 'checkpoint';
        return result;
      }

      const insightsReady = await page.waitForFunction(() => {
        const text = String(document.body?.innerText || '');
        return /last\s+(7|14|30)\s+days/i.test(text)
          || /(clicks\s+on\s+listings|listing\s+saves|listing\s+shares|marketplace\s+followers)/i.test(text);
      }, null, { timeout: 15000 }).then(() => true).catch(() => false);
      if (!insightsReady) {
        result.status = 'unavailable';
        result.errorCode = 'insights_page_not_ready';
        return result;
      }

      const periodText = `Last ${days} days`;
      const periodPattern = /last\s+(7|14|30)\s+days/i;
      const rangeControl = page.locator('button,[role="button"],[aria-haspopup],[tabindex="0"]')
        .filter({ hasText: periodPattern }).first();
      const rangeText = page.getByText(periodPattern).last();
      let currentPeriod = await rangeControl.innerText().catch(() => '');
      if (!currentPeriod) currentPeriod = await rangeText.innerText().catch(() => '');
      if (!new RegExp(`last\\s+${days}\\s+days`, 'i').test(currentPeriod)) {
        const hasControl = await rangeControl.isVisible().catch(() => false);
        const hasVisibleText = await rangeText.isVisible().catch(() => false);
        if (!hasControl && !hasVisibleText) {
          // The Insights screen defaults to the 7-day view shown in Facebook's UI.
          // Do not block that default on a button role; 14/30 days still require an explicit selector.
          if (days === 7) currentPeriod = periodText;
          else {
            result.status = 'unavailable';
            result.errorCode = 'insights_selector_not_found';
            return result;
          }
        } else {
          if (hasControl) await rangeControl.click({ timeout: 10000 });
          else await rangeText.click({ timeout: 10000 });
        }
      }
      if (!new RegExp(`last\\s+${days}\\s+days`, 'i').test(currentPeriod)) {
        const option = page.getByText(new RegExp(`^${periodText}$`, 'i')).last();
        if (!await option.isVisible().catch(() => false)) {
          result.status = 'unavailable';
          result.errorCode = 'period_not_available';
          return result;
        }
        await option.click({ timeout: 10000 });
        await page.waitForTimeout(900);
      }

      result.metrics = await page.evaluate(() => {
        const aliases = {
          listingClicks: ['clicks on listings', 'listing clicks'],
          listingSaves: ['listing saves', 'saves on listings'],
          listingShares: ['listing shares', 'shares on listings'],
          marketplaceFollowers: ['marketplace followers']
        };
        const visible = element => {
          const rect = element.getBoundingClientRect();
          const style = getComputedStyle(element);
          return rect.width > 0 && rect.height > 0 && style.display !== 'none' && style.visibility !== 'hidden';
        };
        const output = Object.fromEntries(Object.keys(aliases).map(key => [key, null]));
        const elements = [...document.querySelectorAll('body *')].filter(element => visible(element)
          && element.children.length === 0 && String(element.textContent || '').trim().length < 100);
        for (const [key, labels] of Object.entries(aliases)) {
          const label = elements.find(element => labels.some(value => String(element.textContent || '').trim().toLowerCase() === value));
          if (!label) continue;
          let container = label.parentElement;
          for (let depth = 0; container && depth < 5; depth++, container = container.parentElement) {
            const text = String(container.innerText || '').trim();
            if (!text || text.length > 240 || !labels.some(value => text.toLowerCase().includes(value))) continue;
            const valueNodes = [...container.querySelectorAll('*')].filter(node => visible(node)
              && node.children.length === 0 && !labels.some(value => String(node.textContent || '').trim().toLowerCase() === value));
            const raw = valueNodes.map(node => String(node.textContent || '').trim())
              .find(value => /^\d[\d,.\s]*\s*[km]?$/i.test(value));
            if (raw) {
              const normalized = raw.replace(/[\s,]/g, '').toLowerCase();
              const multiplier = normalized.endsWith('k') ? 1000 : normalized.endsWith('m') ? 1000000 : 1;
              const parsed = Number(normalized.replace(/[km]$/, '')) * multiplier;
              if (Number.isFinite(parsed)) output[key] = parsed;
              break;
            }
          }
        }
        return output;
      });
      const foundCount = Object.values(result.metrics).filter(value => Number.isFinite(value)).length;
      result.status = foundCount === 4 ? 'fetched' : foundCount ? 'partial' : 'unavailable';
      if (foundCount < 4) result.errorCode = 'metrics_not_found';
    } catch (error) {
      result.status = error?.code === 'account_busy' ? 'busy' : 'failed';
      result.errorCode = error?.code === 'account_busy' ? 'account_busy' : 'fetch_failed';
    } finally {
      if (runtime) accountWindowManager.release(accountId, taskId);
    }
    result.fetchedAt = new Date().toISOString();
    return result;
  };
  const results = new Array(targets.length);
  let nextIndex = 0;
  const workers = Array.from({ length: Math.min(4, targets.length) }, async () => {
    while (nextIndex < targets.length) {
      const index = nextIndex++;
      results[index] = await readAccount(targets[index]);
    }
  });
  await Promise.all(workers);

  const successCount = results.filter(item => ['fetched', 'partial'].includes(item.status)).length;
  res.json({ success: true, days, fetchedAt: new Date().toISOString(), results,
    status: successCount === results.length ? 'complete' : successCount ? 'partial' : 'unavailable' });
});

/* ===== Auto Register browser window ===== */
app.get('/auto-register-window', (req, res) => {
  res.json({ success: true, window: autoRegisterWindowManager.snapshot() });
});
app.post('/auto-register-window/open', async (req, res) => {
  try { await autoRegisterWindowManager.open(req.body?.url); res.json({ success: true, window: autoRegisterWindowManager.snapshot() }); }
  catch (error) { res.status(409).json({ success: false, code: error.code || 'auto_register_window_open_failed', error: error.message || 'Unable to open Auto Register Window' }); }
});
app.post('/auto-register-window/focus', async (req, res) => {
  try { await autoRegisterWindowManager.focus(); res.json({ success: true, window: autoRegisterWindowManager.snapshot() }); }
  catch (error) { res.status(409).json({ success: false, code: error.code || 'auto_register_window_focus_failed', error: error.message || 'Unable to focus Auto Register Window' }); }
});
app.post('/auto-register-window/close', async (req, res) => {
  try { res.json({ success: true, window: await autoRegisterWindowManager.close() }); }
  catch (error) { res.status(409).json({ success: false, code: error.code || 'auto_register_window_close_failed', error: error.message || 'Unable to close Auto Register Window' }); }
});
app.post('/auto-register-window/fill', async (req, res) => {
  try {
    const result = await autoRegisterWindowManager.fillCurrentRow({ elements: req.body?.elements, row: req.body?.row });
    res.json({ success: true, result });
  } catch (error) {
    res.status(409).json({ success: false, code: error.code || 'auto_register_fill_failed', error: error.message || 'Unable to fill the current row' });
  }
});

/* ===== Accounts ===== */
// [RULE: accounts.setup-persistence]
// Keep optional Account Setup metadata local and out of normal account responses; credentials are never rendered by the list API.
function applyAccountSetupFields(account, body) {
  const source = body && typeof body === 'object' ? body : {};
  const fields = { notes: 'notes', twoFA: 'twoFA', cookie: 'cookie', proxy: 'proxy', userAgent: 'userAgent' };
  Object.entries(fields).forEach(([requestKey, accountKey]) => {
    if (!Object.prototype.hasOwnProperty.call(source, requestKey)) return;
    const value = typeof source[requestKey] === 'string' ? source[requestKey].trim().slice(0, 20000) : '';
    if (value) account[accountKey] = value;
    else delete account[accountKey];
  });
}

app.get("/accounts", (req, res) => {
  const list = accounts.ensureSeed(PORT);
  // Account Window profiles are generated from saved accounts; the Accounts UI does not edit this mapping.
  accountWindowManager.ensureForAccounts(list);
  res.json(list.map(a => ({
    id: a.id,
    name: a.name || '',
    email: a.email || '',
    fbName: a.fbName || '',
    notes: a.notes || '',
    windowConfigured: accountWindowManager.isConfigured(a.id),
    windowConfigPresent: accountWindowManager.configurationState(a.id).exists,
    windowEnabled: accountWindowManager.configurationState(a.id).enabled,
    current: Number(a.port) === Number(PORT) || a.id === 1 && list.length && Number(a.port || 3000) === Number(PORT),
    active: Number(a.currentPort) === Number(PORT),
  })));
});
app.post("/accounts", (req, res) => {
  const list = accounts.ensureSeed(PORT);
  const email = (req.body.email || "").trim();
  const name = (req.body.name || "").trim() || email.split("@")[0];
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  if (!email) return res.status(400).json({ success: false, error: "Email is required" });
  if (list.some(a => a.email === email)) return res.json({ success: false, error: "This email already exists" });
  const account = { id: Date.now(), name, email };
  if (password) account.password = password;
  applyAccountSetupFields(account, req.body);
  list.push(account);
  accounts.save(list);
  accountWindowManager.ensureForAccounts([account]);
  broadcastState('accounts');
  broadcastState('account-windows');
  res.json({ success: true, accountId: account.id });
});
// [RULE: accounts.soft-delete]
app.post("/accounts/delete", (req, res) => {
  let list = accounts.ensureSeed(PORT);
  const acc = list.find(a => String(a.id) === String(req.body.id));
  if (!acc) return res.json({ success: false, error: "Not found" });
  list = list.filter(a => String(a.id) !== String(req.body.id));
  accounts.save(list);
  // Lark-primary mode keeps Group links so changing Account Registry.Status
  // back to Active can restore the account with its previous associations.
  if (!larkPrimaryReady) {
    const g = loadGroups();
    let changed = false;
    g.forEach(item => {
      if (Array.isArray(item.accounts) && item.accounts.map(String).includes(String(req.body.id))) {
        item.accounts = item.accounts.map(String).filter(x => x !== String(req.body.id));
        changed = true;
      }
    });
    if (changed) saveGroups(g);
  }
  broadcastState('accounts');
  broadcastState('schedules');
  res.json({ success: true });
});
app.post("/accounts/update", (req, res) => {
  const list = accounts.ensureSeed(PORT);
  const acc = list.find(a => String(a.id) === String(req.body.id));
  if (!acc) return res.json({ success: false, error: "Not found" });
  const email = (req.body.email || "").trim();
  if (!email) return res.status(400).json({ success: false, error: "Email is required" });
  if (list.some(a => a.email === email && String(a.id) !== String(req.body.id)))
    return res.json({ success: false, error: "This email already exists" });
  acc.email = email;
  acc.name = (req.body.name || "").trim() || email.split("@")[0];
  if (Object.prototype.hasOwnProperty.call(req.body || {}, 'password')) {
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    if (password) acc.password = password;
    else delete acc.password;
  }
  applyAccountSetupFields(acc, req.body);
  accounts.save(list);
  accountWindowManager.ensureForAccounts([acc]);
  broadcastState('accounts');
  broadcastState('account-windows');
  broadcastState('schedules');
  res.json({ success: true });
});
app.get("/detect-account", async (req, res) => {
  const list = accounts.ensureSeed(PORT);
  const requestedId = String(req.query.accountId || '').trim();
  const openAccounts = list.filter(account => accountWindowManager.get(account.id));
  const target = requestedId
    ? list.find(account => String(account.id) === requestedId)
    : openAccounts.length === 1 ? openAccounts[0] : null;
  if (!target) {
    return res.status(400).json({ success: false, error: requestedId ? 'The selected account was not found.' : 'Select an account or keep exactly one Account Window open before detecting the Facebook name.' });
  }
  const task = createTask("detect-account", "account:" + target.id, async control => {
    control.setProgress(10, "Reading current Facebook account");
    const runtime = await requireAccountWindow(target, 'account detection', task.id);
    const taskPage = runtime.primaryPage;
    let name;
    try {
      await taskPage.goto("https://www.facebook.com/", { waitUntil: "domcontentloaded", timeout: 60000 });
      await control.waitIfPaused("account detection page");
      name = await detectCurrentName([target.fbName || ""].filter(Boolean), taskPage);
    } finally {
      accountWindowManager.release(target.id, task.id);
    }
    control.throwIfCancelled();
    if (!name) return { success: false, error: "Cannot read profile name (not logged in?)" };
    const latestList = accounts.ensureSeed(PORT);
    const match = latestList.find(account => String(account.id) === String(target.id));
    if (!match) return { success: false, detected: name, error: `The selected account was removed while detection was running.` };
    match.fbName = name;
    accounts.save(latestList);
    broadcastState('accounts');
    broadcastState('schedules');
    control.setProgress(90, "Account synchronized");
    return { success: true, detected: name, synced: match.name, accountId: match.id };
  });
  res.json(await task.promise);
});
// [RULE: accounts.switch]
async function handleAccountSwitchRequest(req, res) {
  const list = accounts.ensureSeed(PORT);
  const acc = list.find(a => String(a.id) === String(req.body.id));
  if (!acc) return res.json({ success: false, error: "Not found" });
  const taskKey = `account:${acc.id}`;
  const existingTask = [...taskRegistry.values()].find(task =>
    task.type === 'switch-account' && task.accountKey === taskKey && ['queued', 'running'].includes(task.status)
  );
  if (existingTask) return res.json({ success: true, taskId: existingTask.id, status: existingTask.status, reused: true });
  const allowNameUpdate = req.path === "/accounts/switch-account-page";
  let task;
  task = createTask("switch-account", taskKey, async control => {
    const runtime = await requireAccountWindow(acc, 'account switching', task.id);
    try {
      control.setProgress(5, `Preparing ${acc.name || acc.email || acc.id}`);
      const readiness = await ensureAccountReady({
        account: acc,
        page: runtime.primaryPage,
        control,
        purpose: "account-switch",
        restoreControlPage: async () => {},
        allowSwitch: false,
        allowNameUpdate,
        persistActiveAccountState: false,
        broadcastState
      });
      control.throwIfCancelled();
      if (!readiness.ready) {
        return { success: false, error: readiness.message || "Facebook account identity could not be confirmed", result: readiness };
      }
      control.setProgress(96, readiness.switched ? "Account Window session switched and verified" : "Account Window session verified");
      return { success: true, result: { ...readiness, accountWindow: true, switched: Boolean(readiness.switched) } };
    } finally {
      accountWindowManager.release(acc.id, task.id);
    }
  }, { skipBrowserResource: true });
  activeAccountSwitchTask = { taskId: task.id, accountId: String(acc.id) };
  res.json({ success: true, taskId: task.id, status: task.status });
}
app.post("/accounts/switch", handleAccountSwitchRequest);
app.post("/accounts/switch-account-page", handleAccountSwitchRequest);

async function waitForCompleteFacebookName(page, control, progress) {
  let refreshCount = 0;
  while (true) {
    control.throwIfCancelled();
    const gate = await inspectFacebookManualGate(page);
    if (gate.kind === 'restricted') throw new Error(gate.message);
    if (gate.kind === 'unavailable') throw new Error(gate.message);
    if (gate.kind === 'login' || gate.kind === 'verification') {
      await waitForManualAccountSession(page, control, gate.message);
      continue;
    }
    const detected = await detectCurrentName([], page).catch(() => null);
    if (detected) return detected;
    refreshCount += 1;
    const message = "Facebook profile is still loading; waiting 30 seconds before refresh (attempt " + refreshCount + ")";
    progress.update('name', message, .82);
    control.addDetail(message);
    await control.waitIfPaused("Facebook profile name refresh");
    await control.wait(30000);
    await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  }
}

// [RULE: accounts.check-name.home]
async function navigateCheckToFacebookHome(page, control, detail = "Account Check started from Facebook home") {
  control.throwIfCancelled();
  await page.goto(PERSONAL_POST_URL, { waitUntil: "domcontentloaded", timeout: 60000 });
  await control.waitIfPaused("account check home page");
  control.throwIfCancelled();
  control.addDetail(detail, "info");
}

// [RULE: accounts.check-name.manual-resume]
async function waitForManualAccountSession(page, control, initialMessage, requireDone = false, initialDetailAlreadyLogged = false) {
  let gate = await inspectFacebookManualGate(page);
  let mustWaitForDone = requireDone;
  while (mustWaitForDone || gate.kind !== 'ready') {
    control.throwIfCancelled();
    if (gate.kind === 'restricted') throw new Error(gate.message);
    if (gate.kind === 'unavailable') throw new Error(gate.message);

    const baseMessage = initialMessage || gate.message || 'Facebook requires a manual sign-in or verification.';
    const message = /click Done/i.test(baseMessage) ? baseMessage : `${baseMessage} Complete it in the selected Account Window, then click Done.`;
    await page.bringToFront().catch(() => {});
    if (!initialDetailAlreadyLogged) control.addDetail(message);
    await control.waitForManualAction(message);
    mustWaitForDone = false;
    initialMessage = '';
    initialDetailAlreadyLogged = false;
    gate = await inspectFacebookManualGate(page);
  }

  const accountId = String(control.accountId || '');
  if (accountId) {
    const prepared = await accountWindowManager.checkEnglishLanguage(accountId, { taskId: control.taskId });
    if (!prepared.ready) {
      throw new Error('Facebook Account language could not be confirmed as English; the account check stopped before reading the profile name.');
    }
  }
  await page.goto(PERSONAL_POST_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  gate = await inspectFacebookManualGate(page);
  if (gate.kind === 'restricted') throw new Error(gate.message);
  if (gate.kind !== 'ready') {
    await waitForManualAccountSession(page, control, gate.message);
  }
  control.addDetail('Manual sign-in/verification completed; continuing the account check from Facebook home.', 'success');
}

// [RULE: accounts.check-name]
app.post("/accounts/check-name", async (req, res) => {
  const list = accounts.ensureSeed(PORT);
  const acc = list.find(a => String(a.id) === String(req.body.id));
  if (!acc) return res.json({ success: false, error: "Not found" });
  const mode = req.body?.mode === "groups" ? "groups" : "account";
  const taskKey = "account:" + acc.id;
  const existingTask = [...taskRegistry.values()].find(task =>
    task.type === 'check-account-name'
      && task.accountKey === taskKey
      && task.accountCheckMode === mode
      && !["completed", "failed", "cancelled"].includes(task.status)
  );
  if (existingTask) return res.json({ success: true, taskId: existingTask.id, status: existingTask.status, reused: true });

  const task = createTask("check-account-name", taskKey, async control => {
    const runtime = await requireAccountWindow(acc, 'account checking', task.id);
    const taskPage = runtime.primaryPage;
    control.accountId = acc.id;
    control.taskId = task.id;
    let progress = null;
    try {
      progress = createAdaptiveProgress({
        stages: mode === 'groups'
          ? [
            'identity-check',
            'session',
            'name',
            'save-name',
            { id: 'groups', weight: 3 },
          ]
          : [
            'session',
            'name',
            'save-name',
          ],
        onProgress: (value, message) => control.setProgress(value, message),
      });
      await navigateCheckToFacebookHome(taskPage, control);
      let detectedName = "";
      let existingName = String(acc.fbName || "").trim();
      let nameUpdate = null;
      const saveDetectedFacebookName = detected => {
        const latestList = accounts.ensureSeed(PORT);
        const target = latestList.find(item => String(item.id) === String(acc.id));
        if (!target) throw new Error("The selected account no longer exists");
        const previousAccountName = String(target.name || '').trim();
        const accountNameUpdated = previousAccountName !== detected;
        progress.start('save-name', "Updating the Facebook name for this email account");
        if (accountNameUpdated && previousAccountName) {
          const aliases = Array.isArray(target.nameAliases) ? target.nameAliases : [];
          if (!aliases.some(alias => String(alias).trim().toLowerCase() === previousAccountName.toLowerCase())) aliases.push(previousAccountName);
          target.nameAliases = aliases.slice(-20);
        }
        target.name = detected;
        target.fbName = detected;
        latestList.forEach(item => {
          if (String(item.id) !== String(target.id) && Number(item.currentPort) === Number(PORT)) delete item.currentPort;
        });
        target.currentPort = Number(PORT);
        accounts.save(latestList);
        broadcastState('accounts');
        broadcastState('schedules');
        nameUpdate = {
          saved: true,
          updated: existingName !== detected,
          previous: existingName,
          current: detected,
          accountName: {
            updated: accountNameUpdated,
            previous: previousAccountName,
            current: detected,
          },
        };
        progress.complete('save-name', accountNameUpdated ? "Account name updated from the Facebook profile" : "Account and Facebook names confirmed");
        if (accountNameUpdated) {
          control.addDetail("Account name updated: " + (previousAccountName || "Not set") + " → " + detected, "success");
        } else {
          control.addDetail("Account name confirmed: " + detected, "success");
        }
        control.addDetail(nameUpdate.updated
          ? "Facebook name updated: " + (existingName || "Not set") + " → " + detected
          : "Facebook name confirmed: " + detected, "success");
      };

      let currentIdentity = null;
      let groupsLanguageReady = false;
      if (mode === 'groups') {
        const languageCheck = await accountWindowManager.checkEnglishLanguage(acc.id, { taskId: task.id });
        groupsLanguageReady = languageCheck.ready;
        if (!groupsLanguageReady && languageCheck.reason !== 'login_required') {
          throw new Error('Facebook Account language could not be confirmed as English; the Groups re-import stopped before reading account data.');
        }
        progress.start('identity-check', "Checking the saved Facebook identity");
        if (existingName && groupsLanguageReady) {
          const identityControl = Object.create(control);
          identityControl.setProgress = (value, message) => progress.update('identity-check', message, Math.max(0, Math.min(1, (Number(value) || 0) / 100)));
          currentIdentity = await ensureAccountReady({
            account: acc,
            page: taskPage,
            control: identityControl,
            purpose: "account-groups-check",
            restoreControlPage: async () => {},
            allowSwitch: false,
            broadcastState
          });
        }
        if (currentIdentity?.ready) {
          detectedName = currentIdentity.detectedName;
          if (!detectedName) throw new Error("The complete Facebook profile name could not be read; the account name was not updated");
          progress.complete('identity-check', "Facebook identity confirmed; account login skipped");
          control.addDetail("Groups check confirmed the selected Facebook account; logout/login was not needed", "success");
          saveDetectedFacebookName(detectedName);
        } else {
          progress.complete('identity-check', "Facebook identity needs an account check");
          control.addDetail("Groups check could not confirm the saved Facebook identity; running account check first");
        }
      }

      if (mode === 'account' || !currentIdentity?.ready) {
        progress.start('session', "Using the selected Account Window session");
        await control.waitIfPaused("account check preparation");
        control.throwIfCancelled();
        const login = await autoLoginAccount({ account: acc, page: taskPage, control });
        if (login.requiresManual) {
          if (login.reason === 'account_restricted' || login.reason === 'account_window_page_required') {
            throw new Error(login.message || 'Facebook did not allow the account check to continue.');
          }
          await waitForManualAccountSession(taskPage, control, login.message, true, true);
        }
        // Facebook settings are available only after login; normalize the account language before reading localized profile controls.
        const preparedWindow = await accountWindowManager.checkEnglishLanguage(acc.id, { taskId: task.id });
        if (!preparedWindow.ready) {
          throw new Error('Facebook Account language could not be confirmed as English; the account check stopped before reading the profile name.');
        }
        await navigateCheckToFacebookHome(taskPage, control, "Account Check is continuing from Facebook home before the name check");
        progress.start('name', "Reading the complete Facebook profile name");
        control.addDetail("Checking the Facebook identity already open in this Account Window");
        detectedName = await waitForCompleteFacebookName(taskPage, control, progress);
        if (!detectedName) {
          throw new Error("The complete Facebook profile name could not be read; the account name was not updated");
        }
        progress.complete('name', "Complete Facebook profile name detected");
        saveDetectedFacebookName(detectedName);
      }

      if (mode === 'account') {
        progress.finish("Account check completed");
        return {
          success: true,
          accountId: acc.id,
          checkMode: mode,
          detectedName,
          existingName,
          nameUpdate,
          groupSync: {},
          switched: false
        };
      }

      control.throwIfCancelled();
      await control.waitIfPaused("Facebook Groups check");
      progress.start('groups', "Starting Facebook Groups check");
      control.addDetail("Step 4: Checking Facebook Groups");

      const discovered = await discoverFacebookGroups({
        page: taskPage,
        throwIfCancelled: () => control.throwIfCancelled(),
        waitIfPaused: label => control.waitIfPaused(label),
        onProgress: update => {
          const fraction = Math.max(0, Math.min(1, (Number(update.progress) || 0) / 100));
          progress.update('groups', update.message, fraction);
          if (update.detail) control.addDetail(update.detail);
        }
      });
      control.throwIfCancelled();
      const verifiedGroupNames = discovered.filter(group => group.nameVerified).length;
      const unverifiedGroups = discovered.filter(group => !group.nameVerified);
      progress.complete('groups', "Facebook Groups checked; saving results");
      control.addDetail("Verified group names by opening each group: " + verifiedGroupNames + "/" + discovered.length, verifiedGroupNames === discovered.length ? "success" : "info");
      if (unverifiedGroups.length) {
        control.addDetail("Could not verify group names: " + unverifiedGroups.map(group => group.gid).join(", "));
      }
      control.addDetail("Saving " + discovered.length + " discovered group(s) into Groups");
      const groupSync = syncDiscoveredGroups(acc.id, discovered);
      groupSync.nameVerification = {
        total: discovered.length,
        verified: verifiedGroupNames,
        unverified: unverifiedGroups.map(group => ({ name: group.name, gid: group.gid, url: group.url }))
      };
      control.addDetail("Facebook groups scanned: " + groupSync.scanned);
      control.addDetail("Recorded groups matched: " + groupSync.matched, "success");
      if (groupSync.added.length) {
        control.addDetail("Added " + groupSync.added.length + " new group(s) to Groups → Unassigned groups", "success");
      }
      if (groupSync.newLinks) {
        control.addDetail("Created " + groupSync.newLinks + " new account link(s)", "success");
      }
      if (groupSync.alreadyLinked.length) {
        control.addDetail(groupSync.alreadyLinked.length + " existing account link(s) were already present");
      }

      progress.finish("Account and Groups check completed");
      control.addDetail("Groups sync completed; new groups are in Unassigned groups", "success");
      return {
        success: true,
        accountId: acc.id,
        checkMode: mode,
        detectedName,
        existingName,
        nameUpdate,
        groupSync,
        switched: false
      };
    } finally {
      progress?.stop?.();
      accountWindowManager.release(acc.id, task.id);
    }
  }, { skipBrowserResource: true, accountCheckMode: mode });
  res.json({ success: true, taskId: task.id, status: task.status });
});

// [RULE: accounts.status-check]
app.post("/accounts/status", (req, res) => {
  const list = accounts.ensureSeed(PORT);
  const accountId = req.body && req.body.id;
  const acc = list.find(a => String(a.id) === String(accountId));
  if (!acc) return res.status(404).json({ success: false, error: "Account not found" });

  const taskKey = "account:" + acc.id;
  const existingTask = [...taskRegistry.values()].find(task =>
    task.type === "account-status" && task.accountKey === taskKey && ["queued", "running"].includes(task.status)
  );
  if (existingTask) {
    return res.json({ success: true, taskId: existingTask.id, status: existingTask.status });
  }

  const task = createTask("account-status", taskKey, async control => {
    const runtime = await requireAccountWindow(acc, 'account status checking', task.id);
    const taskPage = runtime.primaryPage;

    try {
      control.setProgress(5, "Preparing read-only account status check");
      control.addDetail("Starting read-only Facebook account status check");
      control.throwIfCancelled();

      const readiness = await ensureAccountReady({
        account: acc,
        page: taskPage,
        control,
        purpose: "account-status",
        restoreControlPage: async () => {},
        allowSwitch: false,
        broadcastState
      });
      if (!readiness.ready) {
        control.addDetail(readiness.message || "Facebook account identity could not be confirmed", "error");
        return { success: false, accountId: acc.id, error: readiness.message || "Facebook account identity could not be confirmed", status: readiness.status };
      }
      control.throwIfCancelled();

      const result = await inspectAccountStatus({ account: acc, page: taskPage, control, verifiedSession: readiness, waitIfPaused: label => control.waitIfPaused(label) });
      control.throwIfCancelled();
      control.setProgress(96, result.success ? "Read-only account status check completed" : "Account status check completed with errors");
      if (result.evidencePath === "screenshot unavailable") control.addDetail("Evidence screenshot unavailable");
      else control.addDetail("Evidence screenshot saved");
      return result;
    } finally {
      accountWindowManager.release(acc.id, task.id);
    }
  }, { skipBrowserResource: true });

  res.json({ success: true, taskId: task.id, status: task.status });
});

// [RULE: accounts.confirm-check]
app.post("/accounts/set-name", (req, res) => {
  const list = accounts.ensureSeed(PORT);
  const acc = list.find(a => String(a.id) === String(req.body.id));
  if (!acc) return res.json({ success: false, error: "Not found" });
  const fbName = (req.body.fbName || "").trim();
  if (!fbName) return res.json({ success: false, error: "Facebook user name is required" });

  const removeIds = new Set(
    (Array.isArray(req.body.removeGroupIds) ? req.body.removeGroupIds : [])
      .map(value => String(value))
      .filter(Boolean)
      .slice(0, 500)
  );
  let removedLinks = 0;
  if (removeIds.size) {
    const groups = loadGroups();
    groups.forEach(group => {
      if (!removeIds.has(String(group.id)) || !Array.isArray(group.accounts)) return;
      const nextAccounts = group.accounts.map(String).filter(id => id !== String(acc.id));
      if (nextAccounts.length !== group.accounts.length) {
        group.accounts = nextAccounts;
        removedLinks += 1;
      }
    });
    if (removedLinks) {
      saveGroups(groups);
      broadcastState('groups');
    }
  }

  acc.fbName = fbName;
  accounts.save(list);
  broadcastState('accounts');
  broadcastState('schedules');
  res.json({ success: true, accountId: acc.id, fbName, removedLinks });
});

/* ===== 优雅关机 ===== */
app.get("/shutdown", (req, res) => {
  res.json({ success: true });
  setTimeout(async () => { await autoRegisterWindowManager.closeAll(); await accountWindowManager.closeAll(); await closeBrowser(); process.exit(0); }, 300);
});

/* ===== Drafts（SQLite 存储） ===== */
const Database = require('better-sqlite3');
const DB_FILE = process.env.PUBLISHER_DB_FILE || (LOCAL_DATABASE_MYSQL ? ':memory:' : path.join(BASE_DIR, 'publisher.db'));
const localDb = new Database(DB_FILE);
let db = localDb;

/* ===== SQLite schema migrations =====
 * Keep every schema change here. The migration table lets old installations
 * upgrade in order instead of silently ignoring ALTER TABLE failures.
 */
function hasColumn(tableName, columnName) {
  return db.prepare(`PRAGMA table_info(${tableName})`).all()
    .some(column => column.name === columnName);
}

function addColumnIfMissing(tableName, columnName, definition) {
  if (!hasColumn(tableName, columnName)) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition}`);
  }
}

function historyTimestamp(value) {
  const numeric = Number(value);
  const date = Number.isFinite(numeric) && numeric > 0 ? new Date(numeric) : new Date(value);
  return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
}

function historyMatchesTimeline(historyRow, timelineRow) {
  const historyDate = new Date(historyRow.at);
  const timelineDate = new Date(historyTimestamp(timelineRow.at));
  if (Number.isNaN(historyDate.getTime()) || Number.isNaN(timelineDate.getTime())) return false;
  if (String(historyRow.mode || '') !== String(timelineRow.mode || '')) return false;
  if (String(historyRow.status || '') !== String(timelineRow.status || '')) return false;
  if (Math.abs(historyDate.getTime() - timelineDate.getTime()) > 5 * 60 * 1000) return false;

  const historyName = String(historyRow.name || '').trim();
  const timelineName = String(timelineRow.name || '').trim();
  return historyName === timelineName || historyName.startsWith(timelineName + ' →');
}

function backfillHistoryFromTimeline() {
  const timelineRows = db.prepare('SELECT * FROM timeline ORDER BY at ASC').all();
  const historyRows = db.prepare('SELECT * FROM history ORDER BY id ASC').all();
  const matchedHistoryIndexes = new Set();
  const insert = db.prepare(`INSERT INTO history
    (at, source, mode, name, account, excerpt, message, images, extra, status, dryRun, waitSec, error, groups)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  let inserted = 0;

  for (const timelineRow of timelineRows) {
    const matchedIndex = historyRows.findIndex((historyRow, index) =>
      !matchedHistoryIndexes.has(index) && historyMatchesTimeline(historyRow, timelineRow)
    );
    if (matchedIndex >= 0) {
      matchedHistoryIndexes.add(matchedIndex);
      continue;
    }
    const status = timelineRow.status || 'posted';
    const images = typeof timelineRow.images === 'string'
      ? timelineRow.images
      : JSON.stringify(timelineRow.images || []);
    insert.run(
      historyTimestamp(timelineRow.at),
      'legacy-timeline',
      timelineRow.mode || 'group',
      timelineRow.name || '',
      timelineRow.account || '',
      timelineRow.excerpt || '',
      timelineRow.excerpt || '',
      images,
      '{}',
      status,
      status === 'test-filled' ? 1 : 0,
      0,
      '',
      '[]'
    );
    historyRows.push({
      at: historyTimestamp(timelineRow.at),
      mode: timelineRow.mode || 'group',
      name: timelineRow.name || '',
      status
    });
    matchedHistoryIndexes.add(historyRows.length - 1);
    inserted += 1;
  }

  if (inserted) console.log(`🗃️ Backfilled ${inserted} legacy timeline record(s) into history`);
}

function backfillMarketplaceHistorySnapshots() {
  const historyRows = db.prepare("SELECT id, name, images, extra FROM history WHERE mode='marketplace' ORDER BY id ASC").all();
  const draftRows = db.prepare("SELECT name, account, images, extra FROM drafts WHERE mode='marketplace' ORDER BY id DESC").all();
  const update = db.prepare('UPDATE history SET extra = ? WHERE id = ?');
  let updated = 0;

  for (const historyRow of historyRows) {
    const current = parseHistoryJsonValue(historyRow.extra, {});
    if (current.listingType || current.vehicleType || current.year || current.make || current.model || current.price || current.location) continue;

    const candidates = draftRows.filter(draft => String(draft.name || '').trim() === String(historyRow.name || '').trim());
    if (!candidates.length) continue;
    const historyImages = parseHistoryJsonValue(historyRow.images, []);
    const imageMatch = candidates.find(draft => {
      const draftImages = parseHistoryJsonValue(draft.images, []);
      return historyImages[0] && draftImages[0] && String(historyImages[0]) === String(draftImages[0]);
    });
    const source = imageMatch || candidates[0];
    const account = parseHistoryJsonValue(source.account, null);
    const extra = buildMarketplaceHistoryExtra({ extra: parseHistoryJsonValue(source.extra, {}) }, account);
    update.run(JSON.stringify(extra), historyRow.id);
    updated += 1;
  }

  if (updated) console.log(`🗃️ Backfilled ${updated} legacy Marketplace history snapshot(s)`);
}

function parseHistoryJsonValue(value, fallback) {
  try { return JSON.parse(value || '') ?? fallback; } catch (_) { return fallback; }
}

const migrations = [
  {
    version: 1,
    name: 'create_base_tables',
    up: () => db.exec(`
      CREATE TABLE IF NOT EXISTS drafts (
        id INTEGER PRIMARY KEY, savedAt TEXT, name TEXT, account TEXT,
        message TEXT, messageHtml TEXT, images TEXT, groups TEXT
      );
      CREATE TABLE IF NOT EXISTS schedules (
        id INTEGER PRIMARY KEY, draftId INTEGER, runAt INTEGER,
        status TEXT DEFAULT 'pending', createdAt TEXT
      );
      CREATE TABLE IF NOT EXISTS timeline (
        id INTEGER PRIMARY KEY, at INTEGER, mode TEXT, name TEXT,
        excerpt TEXT, images TEXT, status TEXT, account TEXT
      );
      CREATE TABLE IF NOT EXISTS history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        at TEXT, source TEXT, mode TEXT, name TEXT, account TEXT,
        excerpt TEXT, message TEXT, images TEXT, extra TEXT,
        status TEXT, dryRun INTEGER, waitSec INTEGER
      );
    `)
  },
  {
    version: 2,
    name: 'add_draft_mode_and_extra',
    up: () => {
      addColumnIfMissing('drafts', 'mode', "TEXT DEFAULT 'group'");
      addColumnIfMissing('drafts', 'extra', "TEXT DEFAULT '{}'");
    }
  },
  {
    version: 3,
    name: 'add_schedule_snapshot',
    up: () => addColumnIfMissing('schedules', 'snapshot', "TEXT DEFAULT '{}'")
  },
  {
    version: 4,
    name: 'add_history_error',
    up: () => {
      addColumnIfMissing('history', 'error', "TEXT DEFAULT ''");
      db.exec("UPDATE history SET error = '' WHERE error IS NULL");
    }
  },
  {
    version: 5,
    name: 'add_history_groups',
    up: () => {
      addColumnIfMissing('history', 'groups', "TEXT DEFAULT '[]'");
      db.exec("UPDATE history SET groups = '[]' WHERE groups IS NULL OR groups = ''");
    }
  },
  {
    version: 6,
    name: 'backfill_history_from_timeline',
    up: backfillHistoryFromTimeline
  },
  {
    version: 7,
    name: 'complete_timeline_history_backfill',
    up: backfillHistoryFromTimeline
  },
  {
    version: 8,
    name: 'backfill_marketplace_history_snapshots',
    up: backfillMarketplaceHistorySnapshots
  },
  {
    version: 9,
    name: 'add_schedule_wait_sec',
    up: () => addColumnIfMissing('schedules', 'waitSec', "INTEGER DEFAULT 180")
  },
  {
    version: 10,
    name: 'add_account_post_state',
    up: () => db.exec(`
      CREATE TABLE IF NOT EXISTS account_post_state (
        accountId TEXT PRIMARY KEY,
        lastPostAt INTEGER NOT NULL
      )
    `)
  },
  {
    version: 11,
    name: 'add_schedule_recovery_state',
    up: () => {
      addColumnIfMissing('schedules', 'recoveryState', "TEXT DEFAULT ''");
      addColumnIfMissing('schedules', 'recoveryAt', "INTEGER");
    }
  },
  {
    version: 12,
    name: 'add_schedule_finished_at',
    up: () => addColumnIfMissing('schedules', 'finishedAt', "INTEGER")
  },
  {
    version: 13,
    name: 'add_draft_status',
    up: () => {
      addColumnIfMissing('drafts', 'status', "TEXT DEFAULT 'Active'");
      db.exec("UPDATE drafts SET status = 'Active' WHERE status IS NULL OR trim(status) = ''");
    }
  },
  {
    version: 14,
    name: 'create_local_five_table_authority',
    up: () => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS groups (
          id TEXT PRIMARY KEY,
          group_name TEXT NOT NULL DEFAULT '',
          group_url TEXT NOT NULL DEFAULT '',
          gid TEXT NOT NULL DEFAULT '',
          account TEXT NOT NULL DEFAULT '[]',
          groups_list TEXT NOT NULL DEFAULT '',
          linked_account_name TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'Active',
          members TEXT,
          private INTEGER,
          type TEXT NOT NULL DEFAULT 'group',
          sectionId TEXT,
          folderId TEXT,
          payload TEXT NOT NULL DEFAULT '{}',
          updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS accounts (
          id TEXT PRIMARY KEY,
          fb_account TEXT NOT NULL DEFAULT '',
          password TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          proxy_agent TEXT NOT NULL DEFAULT '',
          two_fa_passkey TEXT NOT NULL DEFAULT '',
          cookie TEXT NOT NULL DEFAULT '',
          name TEXT NOT NULL DEFAULT '',
          email TEXT NOT NULL DEFAULT '',
          fb_name TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'Active',
          payload TEXT NOT NULL DEFAULT '{}',
          updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `);
      addColumnIfMissing('drafts', 'photoSource', "TEXT DEFAULT '[]'");
      addColumnIfMissing('history', 'photoSource', "TEXT DEFAULT '[]'");
    }
  },
  {
    version: 15,
    name: 'create_immutable_plan_publication_records',
    up: () => db.exec(`
      CREATE TABLE IF NOT EXISTS publish_plans (
        id TEXT PRIMARY KEY, sourceDraftId INTEGER UNIQUE, name TEXT NOT NULL DEFAULT '',
        createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL, currentVersionId TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'Active'
      );
      CREATE TABLE IF NOT EXISTS publish_plan_versions (
        id TEXT PRIMARY KEY, planId TEXT NOT NULL, versionNo INTEGER NOT NULL,
        createdAt TEXT NOT NULL, snapshot TEXT NOT NULL,
        UNIQUE(planId, versionNo)
      );
      CREATE INDEX IF NOT EXISTS idx_publish_plan_versions_plan ON publish_plan_versions(planId, versionNo);
      CREATE TABLE IF NOT EXISTS publish_results (
        id TEXT PRIMARY KEY, planId TEXT NOT NULL, versionId TEXT NOT NULL,
        historyId INTEGER, scheduleId INTEGER, accountId TEXT NOT NULL DEFAULT '',
        accountName TEXT NOT NULL DEFAULT '', publishedAt TEXT NOT NULL, mode TEXT NOT NULL DEFAULT 'group',
        targetName TEXT NOT NULL DEFAULT '', targetUrl TEXT NOT NULL DEFAULT '', postUrl TEXT NOT NULL DEFAULT '',
        linkStatus TEXT NOT NULL DEFAULT 'not_captured', status TEXT NOT NULL DEFAULT 'unknown',
        error TEXT NOT NULL DEFAULT '', snapshot TEXT NOT NULL DEFAULT '{}'
      );
      CREATE INDEX IF NOT EXISTS idx_publish_results_plan ON publish_results(planId, publishedAt);
      CREATE INDEX IF NOT EXISTS idx_publish_results_history ON publish_results(historyId);
      CREATE TABLE IF NOT EXISTS publish_metric_snapshots (
        id TEXT PRIMARY KEY, publicationId TEXT NOT NULL, fetchedAt TEXT NOT NULL,
        source TEXT NOT NULL DEFAULT 'account-window', status TEXT NOT NULL DEFAULT 'not_available',
        reactions INTEGER, comments INTEGER, shares INTEGER, views INTEGER, error TEXT NOT NULL DEFAULT ''
      );
      CREATE INDEX IF NOT EXISTS idx_publish_metrics_publication ON publish_metric_snapshots(publicationId, fetchedAt);
    `)
  },
  {
    version: 16,
    name: 'create_publisher_group_lists',
    up: () => db.exec(`
      CREATE TABLE IF NOT EXISTS group_lists (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        createdAt TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS group_list_groups (
        listId TEXT NOT NULL,
        groupId TEXT NOT NULL,
        position INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (listId, groupId)
      );
      CREATE INDEX IF NOT EXISTS idx_group_list_groups_group ON group_list_groups(groupId);
    `)
  },
  {
    version: 17,
    name: 'add_schedule_retry_relation',
    up: () => addColumnIfMissing('schedules', 'retryOf', 'INTEGER')
  }
];

db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  appliedAt TEXT NOT NULL
)`);

const appliedMigrations = new Set(
  db.prepare('SELECT version FROM schema_migrations ORDER BY version').all()
    .map(row => row.version)
);
const recordMigration = db.prepare(
  'INSERT INTO schema_migrations (version, name, appliedAt) VALUES (?, ?, ?)'
);

for (const migration of migrations) {
  if (appliedMigrations.has(migration.version)) continue;
  db.transaction(() => {
    migration.up();
    recordMigration.run(migration.version, migration.name, new Date().toISOString());
  })();
  console.log(`🗃️ Applied database migration ${migration.version}: ${migration.name}`);
}

let larkPrimaryReadyPromise;
if (LOCAL_DATABASE_ONLY) {
  localDatabaseStore = createLocalDatabaseStore(db);
  accounts.setRuntimeDataSource(localDatabaseStore.accounts);
  larkBackgroundState = { status: 'not_applicable', scopes: [] };
  larkRemotePullState = { status: 'disabled', scopes: [] };
  larkPrimaryReadyPromise = (async () => {
    if (LOCAL_DATABASE_MYSQL) {
      mysqlLocalStore = createMySqlLocalDatabase({ db });
      await mysqlLocalStore.initialize();
      await mysqlLocalStore.loadIntoRuntime();
      ensurePlansForExistingDrafts();
      await mysqlLocalStore.queueSync();
    } else {
      ensurePlansForExistingDrafts();
    }
    larkPrimaryReady = true;
    accountWindowManager.ensureForAccounts(accounts.ensureSeed(PORT));
    console.log(`🗃️ Local database mode active — ${LOCAL_DATABASE_MYSQL ? 'MySQL ' + (mysqlLocalStore?.database || process.env.MYSQL_DATABASE || 'fb_publisher') : 'SQLite'} is the data authority; Lark Base and Electron startup are disabled.`);
    return { db: localDb, runtimeDb: null, data: null, remote: {} };
  })();
} else {
  larkBaseSync = createLarkBaseSync({
    baseDir: BASE_DIR,
    dbProvider: () => db,
    dataProvider: () => larkPrimaryData,
  });

  larkPrimaryReadyPromise = createLarkPrimaryRuntime({
    localDb,
    larkBaseSync,
    onChange: scope => larkBaseSync.queueAutoSync([scope], `runtime:${scope}`),
    startupScopes: LAUNCH_MODE === 'desktop' ? ['groups', 'accounts', 'publishingWork'] : undefined,
  }).then(runtime => {
    larkPrimaryData = runtime.data;
    larkPrimaryRemote = runtime.remote;
    runtimeDb = runtime.runtimeDb;
    db = runtime.db;
    accounts.setRuntimeDataSource({
      load: () => accounts.activeAccounts(larkPrimaryData.accounts.map(account => ({ ...account }))),
      save: next => {
        larkPrimaryData.accounts = Array.isArray(next) ? next.map(account => ({ ...account })) : [];
        larkPrimaryData.accountRegistry = accounts.mergeAccountRegistry(larkPrimaryData.accountRegistry, larkPrimaryData.accounts);
        larkPrimaryData.accounts = accounts.activeAccounts(larkPrimaryData.accountRegistry);
        larkBaseSync.queueAutoSync(['accounts'], 'accounts-runtime-write');
      },
    });
    larkPrimaryReady = true;
    accountWindowManager.ensureForAccounts(accounts.ensureSeed(PORT));
    startLarkRemotePull();
    return runtime;
  }).catch(error => {
    larkPrimaryError = error;
    throw error;
  });
}

async function loadDeferredLarkRuntime() {
  if (LAUNCH_MODE !== 'desktop' || larkBackgroundPromise) return larkBackgroundPromise;
  larkBackgroundState = { status: 'loading', scopes: ['publishingWork', 'history', 'motorImage'], startedAt: new Date().toISOString() };
  larkBackgroundPromise = larkBaseSync.loadRemoteRecords(['publishingWork', 'history', 'motorImage'])
    .then(remote => {
      larkPrimaryRemote = { ...(larkPrimaryRemote || {}), ...remote };
      hydrateRuntimeDatabase(runtimeDb, remote, ['publishingWork', 'history']);
      const motorCache = buildPrimaryData({ motorImage: remote.motorImage }).motorCache;
      larkPrimaryData.motorCache = motorCache;
      larkBackgroundState = {
        status: 'ready',
        completedAt: new Date().toISOString(),
        counts: Object.fromEntries(Object.entries(remote).map(([scope, rows]) => [scope, Array.isArray(rows) ? rows.length : 0])),
      };
      for (const state of ['drafts', 'schedules', 'history', 'motor-list', 'overview']) broadcastState(state);
      return remote;
    })
    .catch(error => {
      larkBackgroundState = { status: 'error', completedAt: new Date().toISOString(), error: error.message };
      console.error('❌ Deferred Lark runtime load failed:', error.message);
      broadcastState('lark-base');
      return null;
    });
  return larkBackgroundPromise;
}

const LARK_REMOTE_RUNTIME_SCOPES = Object.freeze(['groups', 'accounts', 'publishingWork']);
const LARK_TERMINAL_SCHEDULE_STATUSES = new Set(['done', 'failed', 'stopped']);

// [RULE: lark-base.remote-runtime-control]
function remoteScheduleId(record) {
  const value = record?.['Schedule ID'] || record?.['Local Record ID'];
  const match = String(value || '').match(/(?:schedule:)?(\d+)$/i);
  return match ? match[1] : '';
}

function remoteScheduleStatus(record) {
  return String(record?.Status || '').trim().toLowerCase();
}

function runningScheduleIdsToPreserve(remote) {
  const rows = Array.isArray(remote?.publishingWork) ? remote.publishingWork : [];
  const remoteById = new Map(rows.filter(row => row?.['Record Type'] === 'Schedule').map(row => [remoteScheduleId(row), row]));
  const preserve = new Set();
  for (const [scheduleId, taskId] of scheduleTaskIds) {
    const remoteRow = remoteById.get(String(scheduleId));
    const status = remoteScheduleStatus(remoteRow);
    if (remoteRow && LARK_TERMINAL_SCHEDULE_STATUSES.has(status)) {
      cancelTask(taskId);
      continue;
    }
    preserve.add(String(scheduleId));
  }
  return preserve;
}

function notifyRemoteRuntimeRefresh(scopes) {
  const selected = new Set(scopes);
  if (selected.has('groups')) broadcastState('groups', { queueSync: false });
  if (selected.has('accounts')) {
    broadcastState('accounts', { queueSync: false });
    broadcastState('account-windows', { queueSync: false });
    broadcastState('groups', { queueSync: false });
  }
  if (selected.has('publishingWork')) {
    broadcastState('drafts', { queueSync: false });
    broadcastState('schedules', { queueSync: false });
    broadcastState('timeline', { queueSync: false });
  }
  broadcastState('lark-base', { queueSync: false });
}

async function refreshLarkRuntime({ reason = 'manual', scopes = LARK_REMOTE_RUNTIME_SCOPES, flushPending = false } = {}) {
  if (LOCAL_DATABASE_ONLY) return { success: true, skipped: true, mode: 'local-database', scopes: [] };
  if (!larkPrimaryReady || !larkBaseSync) throw new Error('Lark primary runtime is not ready');
  if (typeof larkBaseSync.reloadConfig === 'function') larkBaseSync.reloadConfig();
  const selectedScopes = [...new Set(scopes)].filter(scope => LARK_REMOTE_RUNTIME_SCOPES.includes(scope));
  if (!selectedScopes.length) throw new Error('No supported Lark runtime scopes selected');
  if (larkRemotePullInFlight) return larkRemotePullInFlight;

  if (flushPending && typeof larkBaseSync.flushAutoSync === 'function') {
    const flushed = await larkBaseSync.flushAutoSync();
    if (!flushed?.success) throw new Error(flushed?.error || 'Local Lark upload is still running; try Refresh again shortly.');
  }

  const autoSync = larkBaseSync.getAutoSyncState();
  const pendingSelectedScopes = autoSync.pendingScopes.filter(scope => selectedScopes.includes(scope));
  if (autoSync.running || pendingSelectedScopes.length) {
    larkRemotePullState = { ...larkRemotePullState, status: 'skipped', lastReason: 'local-sync-pending', lastError: null };
    return { success: true, skipped: true, reason: 'local-sync-pending', scopes: selectedScopes, pendingScopes: pendingSelectedScopes };
  }

  larkRemotePullInFlight = (async () => {
    larkRemotePullState = { ...larkRemotePullState, status: 'loading', lastAttemptAt: new Date().toISOString(), lastReason: reason, lastError: null };
    try {
      const remote = await larkBaseSync.loadRemoteRecords(selectedScopes);
      const preserveScheduleIds = selectedScopes.includes('publishingWork') ? runningScheduleIdsToPreserve(remote) : [];
      const refreshed = refreshPrimaryRuntime({
        runtimeDb,
        currentData: larkPrimaryData,
        remote,
        scopes: selectedScopes,
        preserveScheduleIds,
      });
      larkPrimaryData = refreshed.data;
      larkPrimaryRemote = { ...(larkPrimaryRemote || {}), ...remote };
      accountWindowManager.ensureForAccounts(accounts.ensureSeed(PORT));
      const counts = Object.fromEntries(Object.entries(remote).map(([scope, rows]) => [scope, Array.isArray(rows) ? rows.length : 0]));
      larkRemotePullState = { ...larkRemotePullState, status: 'ready', lastSuccessAt: new Date().toISOString(), lastError: null, counts };
      notifyRemoteRuntimeRefresh(selectedScopes);
      return { success: true, scopes: selectedScopes, counts, preservedRunningSchedules: [...preserveScheduleIds] };
    } catch (error) {
      larkRemotePullState = { ...larkRemotePullState, status: 'error', lastError: error.message };
      broadcastState('lark-base', { queueSync: false });
      throw error;
    } finally {
      larkRemotePullInFlight = null;
    }
  })();
  return larkRemotePullInFlight;
}

function startLarkRemotePull() {
  const config = larkBaseSync?.getRemotePullConfig?.();
  if (!config?.enabled) {
    larkRemotePullState = { ...larkRemotePullState, status: 'disabled' };
    return;
  }
  clearInterval(larkRemotePullTimer);
  larkRemotePullTimer = setInterval(() => {
    refreshLarkRuntime({ reason: 'interval' }).catch(error => console.warn('⚠️ Lark runtime refresh failed:', error.message));
  }, config.intervalMs);
  if (larkRemotePullTimer.unref) larkRemotePullTimer.unref();
  larkRemotePullState = { ...larkRemotePullState, status: 'ready', intervalMs: config.intervalMs };
}

function parseLarkBaseSyncRequest(body) {
  if (body === undefined || body === null) return { scopes: undefined, dryRun: false };
  if (typeof body !== 'object' || Array.isArray(body)) throw new Error('Request body must be an object');
  if (body.scopes !== undefined && !Array.isArray(body.scopes)) throw new Error('scopes must be an array');
  if (Array.isArray(body.scopes) && body.scopes.length > 10) throw new Error('Too many sync scopes');
  if (body.dryRun !== undefined && typeof body.dryRun !== 'boolean') throw new Error('dryRun must be boolean');
  return { scopes: body.scopes, dryRun: body.dryRun === true };
}

function parseLarkRuntimeReloadRequest(body) {
  if (body === undefined || body === null) return { scopes: [...LARK_REMOTE_RUNTIME_SCOPES] };
  if (typeof body !== 'object' || Array.isArray(body)) throw new Error('Request body must be an object');
  if (body.scopes !== undefined && !Array.isArray(body.scopes)) throw new Error('scopes must be an array');
  if (body.flushPending !== undefined && typeof body.flushPending !== 'boolean') throw new Error('flushPending must be boolean');
  const scopes = body.scopes === undefined ? [...LARK_REMOTE_RUNTIME_SCOPES] : [...new Set(body.scopes)];
  if (!scopes.length || scopes.some(scope => !LARK_REMOTE_RUNTIME_SCOPES.includes(scope))) {
    throw new Error('reload scopes must be groups, accounts or publishingWork');
  }
  return { scopes, flushPending: body.flushPending === true };
}

// [RULE: lark-base.sync]
app.get('/lark-base/status', async (req, res) => {
  if (LOCAL_DATABASE_ONLY) {
    return res.json({
      success: true,
      status: 'disabled',
      mode: 'local-database',
      primaryReady: larkPrimaryReady,
      primaryError: null,
      background: larkBackgroundState,
      remotePull: larkRemotePullState,
      message: LOCAL_DATABASE_MYSQL
        ? `Lark Base is disabled; MySQL database ${mysqlLocalStore?.database || process.env.MYSQL_DATABASE || 'fb_publisher'} is the data authority.`
        : 'Lark Base is disabled; local SQLite is the data authority.',
    });
  }
  const result = await larkBaseSync.status();
  const statusCode = ['connected', 'disabled'].includes(result.status) ? 200 : 503;
  res.status(statusCode).json({ success: result.status === 'connected', primaryReady: larkPrimaryReady, primaryError: larkPrimaryError?.message || null, background: larkBackgroundState, remotePull: larkRemotePullState, ...result });
});

app.post('/lark-base/reload', async (req, res) => {
  if (LOCAL_DATABASE_ONLY) return res.json({ success: true, skipped: true, mode: 'local-database', scopes: [] });
  let options;
  try {
    options = parseLarkRuntimeReloadRequest(req.body);
  } catch (error) {
    return res.status(400).json({ success: false, error: error.message });
  }
  try {
    const result = await refreshLarkRuntime({ reason: 'manual', scopes: options.scopes, flushPending: options.flushPending });
    return res.json(result);
  } catch (error) {
    return res.status(502).json({ success: false, error: error.message, remotePull: larkRemotePullState });
  }
});

app.post('/lark-base/sync', async (req, res) => {
  if (LOCAL_DATABASE_ONLY) return res.status(409).json({ success: false, mode: 'local-database', error: 'Lark Base sync is disabled in local database mode' });
  let options;
  try {
    options = parseLarkBaseSyncRequest(req.body);
  } catch (error) {
    return res.status(400).json({ success: false, error: error.message });
  }
  if (!options.dryRun && !SETTINGS.adminMode) {
    return res.status(403).json({ success: false, error: 'Admin Mode is off' });
  }
  try {
    const result = await larkBaseSync.sync(options);
    if (!result.success) return res.status(502).json(result);
    if (!options.dryRun) broadcastState('lark-base');
    return res.json(result);
  } catch (error) {
    return res.status(502).json({ success: false, error: error.message });
  }
});

function parseDraft(r){
  const extra = JSON.parse(r.extra || '{}');
  return {
    ...r,
    account: JSON.parse(r.account || 'null'),
    images: JSON.parse(r.images || '[]'),
    photoSource: JSON.parse(r.photoSource || '[]'),
    groups: JSON.parse(r.groups || '[]'),
    mode: r.mode || 'group',
    status: r.status || 'Active',
    extra,
    planId: extra.planId || '',
    planVersionId: extra.planVersionId || '',
  };
}

// [RULE: publish.plan-records]
function planContentSnapshot(value) {
  const source = value || {};
  const extra = source.extra && typeof source.extra === 'object' ? { ...source.extra } : {};
  delete extra.planId;
  delete extra.planVersionId;
  const account = source.account && typeof source.account === 'object' ? {
    id: String(source.account.id || ''), name: String(source.account.name || ''),
    fbName: String(source.account.fbName || ''), email: String(source.account.email || '')
  } : null;
  return {
    id: source.id ?? source.sourceDraftId ?? null,
    sourceDraftId: source.id ?? source.sourceDraftId ?? null,
    name: String(source.name || ''), mode: ['marketplace', 'social'].includes(source.mode) ? source.mode : 'group',
    message: String(source.message || ''), messageHtml: String(source.messageHtml || ''),
    images: Array.isArray(source.images) ? source.images : [],
    photoSource: Array.isArray(source.photoSource) ? source.photoSource : [],
    groups: Array.isArray(source.groups) ? source.groups : [], account, extra,
    ...(source.mode === 'social' ? {
      platforms: normalizeSocialPlatforms(source.platforms || extra.platforms),
      accountBindings: normalizeSocialBindings(source.accountBindings || extra.accountBindings),
      altText: String(source.altText || extra.altText || '').trim().slice(0, 500),
    } : {})
  };
}

function normalizeSocialPlatforms(value) {
  const source = Array.isArray(value) ? value : [];
  return [...new Set(source.map(item => String(item || '').trim().toLowerCase()).filter(item => ['tiktok', 'threads'].includes(item)))];
}

function normalizeSocialBindings(value) {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  return Object.fromEntries(normalizeSocialPlatforms(Object.keys(source)).map(platform => [platform, String(source[platform] || `${platform}-main`).trim()]));
}

// [RULE: facebook.quick-upload]
function isFacebookQuickUploadSnapshot(value) {
  return Boolean(value && value.mode === 'group' && value.extra?.quickUpload === true && value.extra?.quickUploadPlatform === 'facebook');
}

function normalizeFacebookQuickUploadSnapshot(snapshot) {
  const account = facebookQuickUploadAccount(snapshot?.account?.id);
  if (!account) throw Object.assign(new Error('Selected Facebook account is not configured'), { code: 'FACEBOOK_ACCOUNT_NOT_FOUND' });
  const selectedGroups = Array.isArray(snapshot.groups) ? snapshot.groups : [];
  const availableGroups = facebookQuickUploadGroupSnapshot(account);
  const byId = new Map(availableGroups.map(group => [String(group.id), group]));
  const groups = selectedGroups.map(group => byId.get(String(group?.id ?? group?.groupId ?? ''))).filter(Boolean);
  if (groups.length !== selectedGroups.length) {
    throw Object.assign(new Error('Selected Facebook Group is not linked to the selected Facebook account'), { code: 'FACEBOOK_GROUP_NOT_LINKED' });
  }
  return {
    ...snapshot,
    account: {
      id: account.id,
      name: account.name || '',
      fbName: account.fbName || '',
      email: account.email || '',
    },
    groups,
    extra: { ...(snapshot.extra || {}), quickUploadPlatform: 'facebook' },
  };
}

function socialScheduleTargets(value) {
  const platforms = normalizeSocialPlatforms(value?.platforms || value?.extra?.platforms);
  const accountBindings = normalizeSocialBindings(value?.accountBindings || value?.extra?.accountBindings);
  const resolvedPlatforms = platforms.length ? platforms : ['tiktok'];
  if (resolvedPlatforms.includes('tiktok') && !accountBindings.tiktok) accountBindings.tiktok = 'tiktok-chrome';
  return { platforms: resolvedPlatforms, accountBindings };
}

function isSocialSnapshot(value) {
  return Boolean(value && value.mode === 'social');
}

function socialSnapshotPlatforms(value) {
  return normalizeSocialPlatforms(value?.platforms || value?.extra?.platforms);
}

function persistSocialResults(schedule, snapshot, results) {
  const nextSnapshot = { ...(snapshot || {}), socialResults: { ...(snapshot?.socialResults || {}), ...results } };
  db.prepare('UPDATE schedules SET snapshot=? WHERE id=? AND status=?').run(JSON.stringify(nextSnapshot), schedule.id, 'running');
  return nextSnapshot;
}

function ensurePlanForDraft(draftId) {
  const row = db.prepare('SELECT * FROM drafts WHERE id = ?').get(draftId);
  if (!row) return null;
  const draft = parseDraft(row);
  let plan = db.prepare('SELECT * FROM publish_plans WHERE sourceDraftId = ?').get(Number(draft.id));
  if (!plan && draft.planId) plan = db.prepare('SELECT * FROM publish_plans WHERE id = ?').get(draft.planId);
  const now = new Date().toISOString();
  const snapshot = planContentSnapshot(draft);
  const snapshotJson = JSON.stringify(snapshot);
  let version = plan?.currentVersionId
    ? db.prepare('SELECT * FROM publish_plan_versions WHERE id = ?').get(plan.currentVersionId)
    : null;
  if (!plan) {
    plan = { id: randomUUID(), sourceDraftId: Number(draft.id), createdAt: now, status: 'Active' };
    db.prepare(`INSERT INTO publish_plans (id, sourceDraftId, name, createdAt, updatedAt, currentVersionId, status)
      VALUES (?, ?, ?, ?, ?, '', 'Active')`).run(plan.id, plan.sourceDraftId, draft.name || '', now, now);
  }
  if (!version || String(version.snapshot) !== snapshotJson) {
    const versionNo = Number(db.prepare('SELECT COALESCE(MAX(versionNo), 0) AS n FROM publish_plan_versions WHERE planId = ?').get(plan.id).n) + 1;
    version = { id: randomUUID(), planId: plan.id, versionNo, createdAt: now, snapshot: snapshotJson };
    db.prepare(`INSERT INTO publish_plan_versions (id, planId, versionNo, createdAt, snapshot) VALUES (?, ?, ?, ?, ?)`)
      .run(version.id, version.planId, version.versionNo, version.createdAt, version.snapshot);
    db.prepare('UPDATE publish_plans SET name = ?, updatedAt = ?, currentVersionId = ?, status = ? WHERE id = ?')
      .run(draft.name || '', now, version.id, draft.status === 'Deleted' ? 'Archived' : 'Active', plan.id);
  } else {
    db.prepare('UPDATE publish_plans SET name = ?, updatedAt = ?, status = ? WHERE id = ?')
      .run(draft.name || '', now, draft.status === 'Deleted' ? 'Archived' : 'Active', plan.id);
  }
  const extra = { ...draft.extra, planId: plan.id, planVersionId: version.id };
  if (JSON.stringify(extra) !== String(row.extra || '{}')) {
    db.prepare('UPDATE drafts SET extra = ? WHERE id = ?').run(JSON.stringify(extra), draft.id);
  }
  return { planId: plan.id, versionId: version.id, versionNo: version.versionNo };
}

function ensurePlansForExistingDrafts() {
  const rows = db.prepare('SELECT id FROM drafts ORDER BY id').all();
  rows.forEach(row => ensurePlanForDraft(row.id));
}

function planReference(value) {
  const source = value && typeof value === 'object' ? value : {};
  const planId = String(source.planId || '').trim();
  const versionId = String(source.planVersionId || source.versionId || '').trim();
  if (!planId || !versionId) return null;
  const version = db.prepare('SELECT id FROM publish_plan_versions WHERE id = ? AND planId = ?').get(versionId, planId);
  return version ? { planId, versionId } : null;
}

function safeFacebookPostUrl(value) {
  try {
    const parsed = new URL(String(value || '').trim());
    if (!['http:', 'https:'].includes(parsed.protocol)) return '';
    if (!(parsed.hostname === 'facebook.com' || parsed.hostname.endsWith('.facebook.com'))) return '';
    const standardPost = /\/(?:posts\/[^/?#]+|permalink\/[^/?#]+|permalink\.php|story\.php|photo\.php|videos\/[^/?#]+|share\/p\/[^/?#]+)(?:[/?#]|$)/i.test(parsed.pathname + parsed.search);
    const groupMultiPermalink = /^\/groups\/[^/?#]+\/?$/i.test(parsed.pathname) && /^[0-9,]+$/.test(parsed.searchParams.get('multi_permalinks') || '');
    if (!standardPost && !groupMultiPermalink) return '';
    return parsed.toString().slice(0, 2000);
  } catch (_) { return ''; }
}

function safeFacebookListingUrl(value) {
  try {
    const parsed = new URL(String(value || '').trim());
    if (!['http:', 'https:'].includes(parsed.protocol)) return '';
    if (!(parsed.hostname === 'facebook.com' || parsed.hostname.endsWith('.facebook.com'))) return '';
    if (!/\/marketplace\/(?:item|you\/selling)\/[^/?#]+(?:[/?#]|$)/i.test(parsed.pathname + parsed.search)) return '';
    return parsed.toString().slice(0, 2000);
  } catch (_) { return ''; }
}

function safeFacebookPublicationUrl(value, mode) {
  return safeFacebookPostUrl(value) || (mode === 'marketplace' ? safeFacebookListingUrl(value) : '');
}

function savePlanPublication(input) {
  const ref = planReference(input);
  if (!ref) return null;
  const now = new Date().toISOString();
  const id = randomUUID();
  const target = input.target && typeof input.target === 'object' ? input.target : {};
  const account = input.account && typeof input.account === 'object' ? input.account : {};
  const postUrl = safeFacebookPublicationUrl(input.postUrl, input.mode);
  const snapshot = input.snapshot && typeof input.snapshot === 'object' ? input.snapshot : {};
  const snapshotJson = JSON.stringify(snapshot);
  let usedVersion = db.prepare('SELECT id FROM publish_plan_versions WHERE planId = ? AND snapshot = ? ORDER BY versionNo DESC LIMIT 1')
    .get(ref.planId, snapshotJson);
  if (!usedVersion) {
    const versionNo = Number(db.prepare('SELECT COALESCE(MAX(versionNo), 0) AS n FROM publish_plan_versions WHERE planId = ?').get(ref.planId).n) + 1;
    usedVersion = { id: randomUUID() };
    db.prepare('INSERT INTO publish_plan_versions (id, planId, versionNo, createdAt, snapshot) VALUES (?, ?, ?, ?, ?)')
      .run(usedVersion.id, ref.planId, versionNo, now, snapshotJson);
  }
  db.prepare(`INSERT INTO publish_results
    (id, planId, versionId, historyId, scheduleId, accountId, accountName, publishedAt, mode, targetName, targetUrl, postUrl, linkStatus, status, error, snapshot)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, ref.planId, usedVersion.id, input.historyId ?? null, input.scheduleId ?? null,
      String(account.id || ''), String(account.name || account.fbName || ''),
      String(input.publishedAt || now), normalizeDraftMode(input.mode),
      String(target.name || ''), String(target.url || ''), postUrl, postUrl ? 'captured' : 'not_captured',
      String(input.status || 'unknown'), String(input.error || '').slice(0, 2000), snapshotJson);
  db.prepare('UPDATE publish_plans SET updatedAt = ? WHERE id = ?').run(now, ref.planId);
  return id;
}

function savePlanMetricSnapshot(publicationId, metric) {
  const id = randomUUID();
  db.prepare(`INSERT INTO publish_metric_snapshots
    (id, publicationId, fetchedAt, source, status, reactions, comments, shares, views, error)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, publicationId, new Date().toISOString(), 'account-window', metric.status,
      metric.reactions ?? null, metric.comments ?? null, metric.shares ?? null, metric.views ?? null,
      String(metric.error || '').slice(0, 1000));
  return id;
}

function normalizeDraftTitle(value) {
  return String(value || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

// [RULE: drafts.social-mode]
function normalizeDraftMode(value) {
  const mode = String(value || '').trim().toLowerCase();
  return ['marketplace', 'social'].includes(mode) ? mode : 'group';
}

function draftTitleTaken(name, excludeId = null) {
  const target = normalizeDraftTitle(name);
  if (!target) return false;
  return db.prepare('SELECT id, name FROM drafts').all().some(row =>
    String(row.id) !== String(excludeId ?? '') && normalizeDraftTitle(row.name) === target
  );
}

// [RULE: drafts.schedule]
app.get('/drafts', (req, res) => res.json(db.prepare("SELECT * FROM drafts WHERE status IS NULL OR status != 'Deleted' ORDER BY id DESC").all().map(parseDraft)));
app.get('/drafts/get', (req, res) => {
  const row = db.prepare("SELECT * FROM drafts WHERE id = ? AND (status IS NULL OR status != 'Deleted')").get(req.query.id);
  res.json(row ? parseDraft(row) : null);
});
app.post('/drafts', (req, res) => {
  const id = Date.now();
  const mode = normalizeDraftMode(req.body.mode);
  const name = String(req.body.name || '').trim() || (mode === 'social' ? '' : 'Draft ' + id);
  if (mode === 'social' && !name) return res.status(400).json({ success: false, error: 'A title is required for AI Social Content' });
  if (draftTitleTaken(name)) return res.status(409).json({ success: false, error: 'A Draft with this title already exists' });
  const images = promoteDraftImages(req.body.images);
  db.prepare(`INSERT INTO drafts
    (id, savedAt, name, account, message, messageHtml, images, photoSource, groups, mode, extra, status)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(id, new Date().toISOString(), name,
      JSON.stringify(req.body.account || null), req.body.message || '', req.body.messageHtml || '',
      JSON.stringify(images), JSON.stringify(photoSourceRecords(images, req.body.photoSource || req.body.imageSource)),
      JSON.stringify(req.body.groups || []), mode, JSON.stringify(req.body.extra || {}), 'Active');
  const plan = ensurePlanForDraft(id);
  broadcastState('drafts');
  res.json({ success: true, id, ...plan });
});
app.post('/drafts/delete', (req, res) => {
  const result = db.prepare("UPDATE drafts SET status = 'Deleted' WHERE id = ? AND (status IS NULL OR status != 'Deleted')").run(req.body.id);
  if (!result.changes) return res.json({ success: false, error: 'Draft not found or already deleted' });
  ensurePlanForDraft(req.body.id);
  broadcastState('drafts');
  const draft = db.prepare('SELECT extra FROM drafts WHERE id = ?').get(req.body.id);
  const extra = parseHistoryJsonValue(draft?.extra, {});
  res.json({ success: true, status: 'Deleted', planId: extra.planId || '' });
});
app.post('/schedules/clean', (req, res) => {
  const draftIds = new Set(db.prepare('SELECT id FROM drafts').all().map(r => r.id));
  const orphans = db.prepare('SELECT id, draftId, snapshot FROM schedules').all().filter(schedule => {
    if (schedule.draftId !== null && schedule.draftId !== undefined && draftIds.has(schedule.draftId)) return false;
    try { return !JSON.parse(schedule.snapshot || '{}')?.mode; } catch (error) { return true; }
  });
  orphans.forEach(s => db.prepare('DELETE FROM schedules WHERE id = ?').run(s.id));
  if (orphans.length) broadcastState('schedules');
  res.json({ success: true, removed: orphans.length });
});

// [RULE: schedule.clear-terminal]
function parseScheduleClearDate(value) {
  const text = String(value || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const [year, month, day] = text.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

app.post('/schedules/clear-terminal', (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const status = String(body.status || '').toLowerCase();
  const scope = String(body.scope || '').toLowerCase();
  if (!['failed', 'stopped'].includes(status)) {
    return res.status(400).json({ success: false, error: 'status must be failed or stopped' });
  }
  if (!['all', 'except-today', 'day', 'range'].includes(scope)) {
    return res.status(400).json({ success: false, error: 'scope must be all, except-today, day or range' });
  }

  let where = '';
  let dateParams = [];
  const today = new Date();
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const tomorrowStart = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1).getTime();
  if (scope === 'all') {
    where = '1=1';
  } else if (scope === 'except-today') {
    where = '(runAt < ? OR runAt >= ?)';
    dateParams = [todayStart, tomorrowStart];
  } else if (scope === 'day') {
    const start = parseScheduleClearDate(body.day);
    if (start === null) return res.status(400).json({ success: false, error: 'A valid day is required' });
    where = 'runAt >= ? AND runAt < ?';
    dateParams = [start, start + 86400000];
  } else {
    const from = parseScheduleClearDate(body.from);
    const to = parseScheduleClearDate(body.to);
    if (from === null || to === null) return res.status(400).json({ success: false, error: 'Valid start and end dates are required' });
    if (from > to) return res.status(400).json({ success: false, error: 'The end date must be on or after the start date' });
    where = 'runAt >= ? AND runAt < ?';
    dateParams = [from, to + 86400000];
  }

  const result = db.prepare(`DELETE FROM schedules WHERE status = ? AND ${where}`).run(status, ...dateParams);
  if (result.changes) broadcastState('schedules');
  res.json({ success: true, removed: result.changes, status, scope });
});

app.post('/timeline/clear', (req, res) => {
  db.prepare('DELETE FROM timeline').run();
  broadcastState('timeline');
  res.json({ success: true });
});
app.post('/drafts/update', (req, res) => {
  const row = db.prepare('SELECT * FROM drafts WHERE id = ?').get(req.body.id);
  if (!row) return res.json({ success: false, error: 'Not found' });
  const mode = req.body.mode !== undefined
    ? normalizeDraftMode(req.body.mode)
    : (row.mode || 'group');
  const name = req.body.name !== undefined ? String(req.body.name || '').trim() || (mode === 'social' ? '' : row.name) : row.name;
  if (mode === 'social' && !name) return res.status(400).json({ success: false, error: 'A title is required for AI Social Content' });
  if (draftTitleTaken(name, req.body.id)) return res.status(409).json({ success: false, error: 'A Draft with this title already exists' });
  const account = req.body.account !== undefined ? JSON.stringify(req.body.account) : row.account;
  const groups  = req.body.groups  !== undefined ? JSON.stringify(req.body.groups)  : row.groups;
  const promotedImages = req.body.images !== undefined ? promoteDraftImages(req.body.images) : null;
  const images  = promotedImages !== null ? JSON.stringify(promotedImages) : row.images;
  const photoSource = promotedImages !== null
    ? JSON.stringify(photoSourceRecords(promotedImages, req.body.photoSource || req.body.imageSource))
    : (row.photoSource || '[]');
  const message = req.body.message !== undefined ? req.body.message : row.message;
  const messageHtml = req.body.messageHtml !== undefined ? req.body.messageHtml : row.messageHtml;
  const existingExtra = parseHistoryJsonValue(row.extra, {});
  const extraValue = req.body.extra !== undefined && req.body.extra && typeof req.body.extra === 'object' && !Array.isArray(req.body.extra)
    ? { ...req.body.extra } : { ...existingExtra };
  for (const key of ['planId', 'planVersionId']) {
    if (!extraValue[key] && existingExtra[key]) extraValue[key] = existingExtra[key];
  }
  const extra = JSON.stringify(extraValue);
  const status = req.body.status !== undefined
    ? (String(req.body.status).trim().toLowerCase() === 'deleted' ? 'Deleted' : 'Active')
    : (row.status || 'Active');
  db.prepare('UPDATE drafts SET savedAt=?, name=?, mode=?, account=?, groups=?, images=?, photoSource=?, message=?, messageHtml=?, extra=?, status=? WHERE id=?')
    .run(new Date().toISOString(), name, mode, account, groups, images, photoSource, message, messageHtml, extra, status, req.body.id);
  const plan = ensurePlanForDraft(req.body.id);
  broadcastState('drafts');
  res.json({ success: true, status, ...plan });
});

/* ===== ⏰ Schedule 定时发布 ===== */
function scheduleSnapshot(draft) {
  if (!draft) return {};
  const plan = planReference(draft) || (draft.id ? ensurePlanForDraft(draft.id) : null);
  const account = draft.account && typeof draft.account === 'object'
    ? {
        id: draft.account.id,
        name: draft.account.name || '',
        fbName: draft.account.fbName || '',
        email: draft.account.email || ''
      }
    : null;
  const extra = draft.mode === 'marketplace'
    ? normalizeMarketplaceInput({ ...(draft.extra || {}), message: draft.message || '' })
    : (draft.extra || {});
  const snapshot = {
    id: draft.id ?? draft.sourceDraftId ?? null,
    name: draft.name || 'Untitled draft',
    account,
    message: draft.message || '',
    messageHtml: draft.messageHtml || '',
    images: draft.images || [],
    photoSource: draft.photoSource || photoSourceRecords(draft.images || []),
    groups: draft.groups || [],
    mode: draft.mode || 'group',
    extra,
    ...(plan ? { planId: plan.planId, planVersionId: plan.versionId } : {})
  };
  if (draft.mode === 'social') {
    const targets = socialScheduleTargets(draft);
    snapshot.platforms = targets.platforms;
    snapshot.accountBindings = targets.accountBindings;
    snapshot.altText = String(draft.altText || draft.extra?.altText || '').trim().slice(0, 500);
  }
  return snapshot;
}
function parseSchedule(row) {
  let snapshot = {};
  try { snapshot = JSON.parse(row.snapshot || '{}'); } catch (e) {}
  return { ...row, snapshot };
}

// Backfill snapshots for schedules created before this update, while their
// drafts are still available.
try {
  const missingSnapshots = db.prepare("SELECT id, draftId FROM schedules WHERE snapshot IS NULL OR snapshot = '' OR snapshot = '{}'").all();
  const draftById = db.prepare('SELECT * FROM drafts WHERE id = ?');
  const updateSnapshot = db.prepare('UPDATE schedules SET snapshot = ? WHERE id = ?');
  missingSnapshots.forEach(s => {
    const row = draftById.get(s.draftId);
    if (row) updateSnapshot.run(JSON.stringify(scheduleSnapshot(parseDraft(row))), s.id);
  });
} catch (e) {}

// [RULE: history.record]
// Recover group snapshots for matching scheduled history rows created before
// scheduled group persistence was wired into addHistory.
function backfillHistoryGroupsFromSchedules() {
  const safeJson = (value, fallback) => {
    try { return JSON.parse(value); } catch (e) { return fallback; }
  };
  const rows = db.prepare("SELECT id, at, source, mode, name, message, images, groups FROM history WHERE groups IS NULL OR groups = '' OR groups = '[]'").all();
  const schedules = db.prepare("SELECT runAt, snapshot FROM schedules WHERE snapshot IS NOT NULL AND snapshot <> '' AND snapshot <> '{}'").all();
  const update = db.prepare('UPDATE history SET groups = ? WHERE id = ?');
  let repaired = 0;

  for (const row of rows) {
    if (row.source !== 'auto') continue;
    const rowAt = Date.parse(row.at);
    if (!Number.isFinite(rowAt)) continue;
    const rowImages = safeJson(row.images || '[]', []);
    const matches = schedules.filter(schedule => {
      const snapshot = safeJson(schedule.snapshot, null);
      if (!snapshot || !Array.isArray(snapshot.groups) || !snapshot.groups.length) return false;
      if ((snapshot.mode || 'group') !== (row.mode || 'group')) return false;
      if (String(snapshot.name || '') !== String(row.name || '')) return false;
      if (String(snapshot.message || '') !== String(row.message || '')) return false;
      if (JSON.stringify(snapshot.images || []) !== JSON.stringify(rowImages)) return false;
      return Math.abs(rowAt - Number(schedule.runAt)) <= 10 * 60 * 1000;
    });
    if (matches.length === 1) {
      const snapshot = safeJson(matches[0].snapshot, null);
      update.run(JSON.stringify(snapshot.groups), row.id);
      repaired += 1;
    }
  }
  if (repaired) console.log('📜 History group snapshots backfilled: ' + repaired);
}

try { backfillHistoryGroupsFromSchedules(); } catch (e) { console.warn('History group backfill skipped: ' + e.message); }

// A process/browser restart is treated as an unsafe interruption. Preserve
// RUNNING rows and require an explicit resume, avoiding duplicate publishing
// when the previous process may have stopped after a partial Facebook action.
try {
  db.prepare(`UPDATE schedules
    SET recoveryState='process-restarted', recoveryAt=?
    WHERE status='running' AND COALESCE(recoveryState, '')=''`).run(Date.now());
} catch (e) {}

const scheduleTaskIds = new Map();

function recoverOrphanedRunningSchedules() {
  const rows = db.prepare("SELECT id FROM schedules WHERE status='running' AND COALESCE(recoveryState, '')=''").all();
  const orphaned = rows.filter(row => !scheduleTaskIds.has(String(row.id)));
  if (!orphaned.length) return;
  const update = db.prepare("UPDATE schedules SET recoveryState='process-restarted', recoveryAt=? WHERE id=? AND status='running' AND COALESCE(recoveryState, '')=''");
  const now = Date.now();
  orphaned.forEach(row => update.run(now, row.id));
  broadcastState('schedules');
  console.warn('⚠️ Marked orphaned running schedules for explicit recovery: ' + orphaned.length);
}

const scheduleRecoveryWatchdog = setInterval(() => {
  try { recoverOrphanedRunningSchedules(); } catch (error) { console.warn('⚠️ Schedule recovery check failed: ' + error.message); }
}, 5000);
if (scheduleRecoveryWatchdog.unref) scheduleRecoveryWatchdog.unref();

app.get('/schedules', (req, res) => {
  const rows = db.prepare('SELECT * FROM schedules ORDER BY runAt ASC').all();
  const retryCounts = new Map();
  rows.forEach(row => {
    if (row.retryOf === null || row.retryOf === undefined || row.retryOf === '') return;
    const key = String(row.retryOf);
    retryCounts.set(key, (retryCounts.get(key) || 0) + 1);
  });
  res.json(rows.map(row => {
  const schedule = parseSchedule(row);
  const taskId = scheduleTaskIds.get(String(schedule.id));
  const task = taskId ? taskRegistry.get(String(taskId)) : null;
  const recoveryState = String(schedule.recoveryState || '').trim();
  let accountSource = schedule.snapshot.account || null;
  let currentAccount = resolveTaskAccount({ account: accountSource });
  if (!accountSource && schedule.draftId) {
    const draftRow = db.prepare('SELECT account FROM drafts WHERE id=?').get(schedule.draftId);
    try {
      accountSource = JSON.parse(draftRow?.account || 'null');
      currentAccount = resolveTaskAccount({ account: accountSource });
    } catch (e) { accountSource = null; }
  }
  // Legacy snapshots may contain only a stale display name or an invalid
  // account reference. Use the linked draft only for the read-only display;
  // an existing valid snapshot account remains authoritative for execution.
  if (!currentAccount && schedule.draftId) {
    const draftRow = db.prepare('SELECT account FROM drafts WHERE id=?').get(schedule.draftId);
    try {
      const draftAccount = JSON.parse(draftRow?.account || 'null');
      currentAccount = resolveTaskAccount({ account: draftAccount });
    } catch (e) {}
  }
  const currentAccountView = currentAccount ? {
    id: currentAccount.id,
    name: currentAccount.name || '',
    fbName: currentAccount.fbName || '',
    email: currentAccount.email || '',
    active: Number(currentAccount.currentPort) === Number(PORT)
  } : null;
  return {
    ...schedule,
    retryCount: retryCounts.get(String(schedule.id)) || 0,
    currentAccount: currentAccountView,
    runtime: task ? {
      taskId: task.id,
      createdAt: task.createdAt || null,
      startedAt: task.startedAt || null,
      message: task.message || 'Running',
      state: task.executionState || (task.status === 'running' ? 'running' : 'queued'),
      pauseRequested: Boolean(task.pauseRequested),
      waitingReason: task.waitingReason || null,
      nextStartAt: task.nextStartAt || null,
      taskStatus: task.status
    } : recoveryState ? {
      taskId: null,
      createdAt: null,
      startedAt: null,
      state: 'waiting',
      pauseRequested: false,
      waitingReason: recoveryState,
      nextStartAt: null,
      taskStatus: 'running',
      recovery: true
    } : null
  };
  }));
});
app.post('/schedules', (req, res) => {
  const id = Date.now();
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const startImmediately = body.startImmediately === true;
  const draftId = body.draftId === undefined || body.draftId === null || body.draftId === '' ? null : Number(body.draftId);
  let parsedDraft;
  if (draftId !== null) {
    if (!Number.isSafeInteger(draftId) || draftId <= 0) {
      return res.status(400).json({ success: false, error: 'A valid Draft ID or publish snapshot is required' });
    }
    const draft = db.prepare("SELECT * FROM drafts WHERE id = ? AND (status IS NULL OR status != 'Deleted')").get(draftId);
    if (!draft) return res.status(404).json({ success: false, error: 'Draft not found' });
    parsedDraft = parseDraft(draft);
    if (parsedDraft.mode === 'social' && body.message !== undefined) {
      if (typeof body.message !== 'string') return res.status(400).json({ success: false, error: 'Schedule message must be text' });
      parsedDraft.message = body.message.slice(0, 2200);
      parsedDraft.messageHtml = '';
    }
    if (parsedDraft.mode === 'social') {
      const targets = socialScheduleTargets(parsedDraft);
      parsedDraft.platforms = targets.platforms;
      parsedDraft.accountBindings = targets.accountBindings;
    }
  } else {
    const input = body.snapshot;
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return res.status(400).json({ success: false, error: 'A publish snapshot is required' });
    }
    const mode = ['marketplace', 'social'].includes(input.mode) ? input.mode : (input.mode === 'group' ? 'group' : '');
    const facebookQuickUpload = input.mode === 'group' && input.extra?.quickUpload === true && input.extra?.quickUploadPlatform === 'facebook';
    const socialPlatforms = normalizeSocialPlatforms(input.platforms || input.extra?.platforms);
    if (!mode || (mode !== 'social' && !facebookQuickUpload && (!input.account || typeof input.account !== 'object' || !input.account.id))
      || (mode === 'social' && !socialPlatforms.length)) {
      return res.status(400).json({ success: false, error: mode === 'social' ? 'Select at least one social platform' : 'A valid publish mode and target account are required' });
    }
    const images = promoteDraftImages(Array.isArray(input.images) ? input.images : []);
    parsedDraft = {
      id: null,
      sourceDraftId: Number(input.sourceDraftId) || null,
      planId: String(input.planId || ''),
      planVersionId: String(input.planVersionId || ''),
      name: String(input.name || 'Scheduled publish').trim().slice(0, 100) || 'Scheduled publish',
      account: input.account || null,
      message: String(input.message || ''),
      messageHtml: String(input.messageHtml || ''),
      images,
      photoSource: photoSourceRecords(images, input.photoSource || input.imageSource),
      groups: Array.isArray(input.groups) ? input.groups : [],
      mode,
      platforms: socialPlatforms,
      accountBindings: normalizeSocialBindings(input.accountBindings || input.extra?.accountBindings),
      altText: String(input.altText || input.extra?.altText || '').trim().slice(0, 500),
      extra: input.extra && typeof input.extra === 'object' && !Array.isArray(input.extra) ? input.extra : {},
    };
    if (facebookQuickUpload) {
      try { parsedDraft = normalizeFacebookQuickUploadSnapshot(parsedDraft); }
      catch (error) { return res.status(400).json({ success: false, code: error.code || 'FACEBOOK_QUICK_UPLOAD_INVALID', error: error.message }); }
    }
  }
  if (parsedDraft.mode === 'marketplace') {
    const normalizedExtra = normalizeMarketplaceInput({ ...(parsedDraft.extra || {}), message: parsedDraft.message || '' });
    const missingFields = marketplaceMissingFields({ ...normalizedExtra, images: parsedDraft.images || [] });
    if (missingFields.length) {
      return res.json({ success: false, error: `Marketplace listing is incomplete: ${missingFields.join(', ')}` });
    }
    parsedDraft.extra = normalizedExtra;
  }
  if (parsedDraft.mode === 'social') {
    try { validateSocialMediaReferences(parsedDraft.images); }
    catch (error) { return res.status(400).json({ success: false, error: error.message }); }
  }
  const socialPlatforms = parsedDraft.mode === 'social'
    ? normalizeSocialPlatforms(parsedDraft.platforms || parsedDraft.extra?.platforms)
    : [];
  if (socialPlatforms.includes('tiktok')) {
    parsedDraft.extra = { ...(parsedDraft.extra || {}), tiktokCheckSettings: tiktokPostSettingsSnapshot() };
  }
  if (startImmediately && (parsedDraft.mode !== 'social' || socialPlatforms.length !== 1 || socialPlatforms[0] !== 'tiktok')) {
    return res.status(400).json({ success: false, error: 'Immediate start is available only for TikTok Social Post' });
  }
  const targetAccount = parsedDraft.mode === 'social' ? null : resolveTaskAccount({ account: parsedDraft.account });
  if (parsedDraft.mode === 'social') {
    const platforms = normalizeSocialPlatforms(parsedDraft.platforms || parsedDraft.extra?.platforms);
    const bindings = normalizeSocialBindings(parsedDraft.accountBindings || parsedDraft.extra?.accountBindings);
    if (!platforms.length) return res.json({ success: false, error: 'Select at least one social platform' });
    const missing = platforms.find(platform => !socialWindowManager.isConfigured(bindings[platform] || `${platform}-main`));
    if (missing) return res.json({ success: false, code: 'SOCIAL_WINDOW_NOT_CONFIGURED', error: `Configure and enable the ${missing} Profile Window before scheduling` });
  } else {
    if (!targetAccount) return res.json({ success: false, error: 'Select a valid Facebook account before scheduling' });
    if (!accountWindowManager.isConfigured(targetAccount.id)) {
      return res.json({
        success: false,
        code: 'ACCOUNT_WINDOW_NOT_CONFIGURED',
        error: 'Configure and enable this account\'s Account Window before scheduling a publish task',
      });
    }
  }
  const runAt = Number(req.body.runAt);
  if (!Number.isFinite(runAt) || runAt <= 0) return res.json({ success: false, error: 'A valid schedule time is required' });
  if (parsedDraft.extra?.quickUpload === true && runAt <= Date.now()) {
    parsedDraft.extra = { ...(parsedDraft.extra || {}), quickUploadNeedsManualTimeChange: true };
  }
  const waitSec = normalizeWaitSec(req.body.waitSec);
  const snapshot = scheduleSnapshot(parsedDraft);
  db.prepare('INSERT INTO schedules (id, draftId, runAt, waitSec, status, createdAt, snapshot) VALUES (?,?,?,?,?,?,?)')
    .run(id, draftId, runAt, waitSec, 'pending', new Date().toLocaleString(), JSON.stringify(snapshot));
  broadcastState('schedules');
  if (startImmediately) {
    if (!claimPendingSchedule(db, id)) {
      return res.status(409).json({ success: false, error: 'Schedule was already claimed' });
    }
    broadcastState('schedules');
    try {
      dispatchScheduledRow({ id, draftId, runAt, waitSec, status: 'running', snapshot: JSON.stringify(snapshot) });
    } catch (error) {
      db.prepare("UPDATE schedules SET status='failed', finishedAt=? WHERE id=? AND status='running'").run(Date.now(), id);
      broadcastState('schedules');
      return res.status(500).json({ success: false, error: error.message || 'Unable to start TikTok Schedule' });
    }
  }
  res.json({ success: true, id });
});
app.post('/schedules/delete', (req, res) => {
  const taskId = scheduleTaskIds.get(String(req.body.id));
  if (taskId) cancelTask(taskId);
  db.prepare('DELETE FROM schedules WHERE id = ?').run(req.body.id);
  broadcastState('schedules');
  res.json({ success: true });
});
app.post('/schedules/retry', (req, res) => {
  const id = req.body && req.body.id;
  const immediate = req.body?.immediate === true;
  const runAt = immediate ? Date.now() : Number(req.body && req.body.runAt);
  if (id === undefined || id === null || String(id).trim() === '') {
    return res.status(400).json({ success: false, error: 'A schedule ID is required' });
  }
  if (!Number.isFinite(runAt) || (!immediate && runAt <= Date.now())) {
    return res.status(400).json({ success: false, error: 'A future retry time is required' });
  }
  const current = db.prepare('SELECT id, draftId, runAt, waitSec, status, createdAt, snapshot FROM schedules WHERE id=?').get(id);
  if (!current) return res.status(404).json({ success: false, error: 'Schedule not found' });
  if (!['failed', 'stopped'].includes(current.status)) {
    return res.status(409).json({ success: false, error: 'Only failed or stopped schedules can be retried' });
  }
  const taskId = scheduleTaskIds.get(String(id));
  if (taskId) cancelTask(taskId);
  let retryId = Date.now();
  while (db.prepare('SELECT 1 FROM schedules WHERE id=?').get(retryId)) retryId += 1;
  db.prepare(`INSERT INTO schedules
    (id, draftId, runAt, waitSec, status, createdAt, snapshot, retryOf, recoveryState, recoveryAt, finishedAt)
    VALUES (?, ?, ?, ?, 'pending', ?, ?, ?, '', NULL, NULL)`)
    .run(retryId, current.draftId, runAt, current.waitSec, new Date().toLocaleString(), current.snapshot || '{}', current.id);
  if (immediate) {
    if (!claimPendingSchedule(db, retryId)) {
      return res.status(409).json({ success: false, error: 'Retry was already claimed' });
    }
    broadcastState('schedules');
    dispatchScheduledRow({
      id: retryId,
      draftId: current.draftId,
      runAt,
      waitSec: current.waitSec,
      status: 'running',
      snapshot: current.snapshot || '{}',
    });
  } else {
    broadcastState('schedules');
  }
  res.json({ success: true, id: retryId, retryOf: current.id, runAt, immediate, status: immediate ? 'running' : 'pending' });
});

app.post('/schedules/stop', (req, res) => {
  db.prepare("UPDATE schedules SET status='stopped', finishedAt=? WHERE id=?").run(Date.now(), req.body.id);
  broadcastState('schedules');
  const taskId = scheduleTaskIds.get(String(req.body.id));
  const task = taskId ? cancelTask(taskId) : null;
  res.json({ success: true, taskId: task ? task.id : null });
});

app.post('/schedules/resume', (req, res) => {
  const id = req.body && req.body.id;
  if (id === undefined || id === null || String(id).trim() === '') {
    return res.status(400).json({ success: false, error: 'A schedule ID is required' });
  }
  const current = db.prepare('SELECT status, recoveryState FROM schedules WHERE id=?').get(id);
  if (!current) return res.status(404).json({ success: false, error: 'Schedule not found' });
  if (current.status !== 'running' || !String(current.recoveryState || '').trim()) {
    return res.status(409).json({ success: false, error: 'Only a frozen running schedule can be resumed' });
  }
  const runAt = Date.now();
  db.prepare(`UPDATE schedules
    SET status='pending', runAt=?, recoveryState='', recoveryAt=NULL, finishedAt=NULL
    WHERE id=? AND status='running' AND COALESCE(recoveryState, '')<>''`).run(runAt, id);
  broadcastState('schedules');
  res.json({ success: true, id, runAt });
});

async function runScheduledWorkWithTimeout(work, control, label, timeoutMs = 10 * 60 * 1000) {
  let timer = null;
  let timedOut = false;
  try {
    return await Promise.race([
      Promise.resolve().then(work),
      new Promise((resolve, reject) => {
        timer = setTimeout(() => {
          timedOut = true;
          reject(new TaskTimeoutError(label, timeoutMs));
        }, timeoutMs);
      })
    ]);
  } catch (error) {
    if (timedOut && control && typeof control.closePages === 'function') {
      await control.closePages();
    }
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function recordScheduledHistory({ schedule, draft, snapshot, account, status, error, dryRun, waitSec, groupSummary, postUrl = '', facebookHomeFlow = false }) {
  const source = snapshot?.mode ? snapshot : (draft || snapshot || {});
  const mode = source.mode || 'group';
  const name = source.name || `Scheduled post #${schedule.id}`;
  const message = source.message || '';
  const images = Array.isArray(source.images) ? source.images : [];
  const accountName = account?.name || account?.fbName || account?.email
    || source.account?.name || source.account?.fbName || source.account?.email
    || (mode === 'social' ? socialSnapshotPlatforms(source).join(', ') : '');
  const socialResults = source.socialResults && typeof source.socialResults === 'object' ? source.socialResults : {};
  const extra = mode === 'social'
    ? { ...(source.extra || {}), platforms: socialSnapshotPlatforms(source), accountBindings: normalizeSocialBindings(source.accountBindings || source.extra?.accountBindings), socialResults }
    : mode === 'marketplace'
    ? {
        ...buildMarketplaceHistoryExtra({ ...(source.extra || {}), extra: source.extra || {} }, account),
        ...(groupSummary ? { groupResults: groupSummary.items, groupCounts: groupSummary.counts } : {}),
      }
    : {
        ...(source.extra || {}),
        ...(facebookHomeFlow ? { scheduledFacebookHome: true, scheduledDestination: 'Facebook Home/Page' } : {}),
        ...(groupSummary ? { groupResults: groupSummary.items, counts: groupSummary.counts } : {})
      };
  // Keep a non-sensitive link from a History row back to its Schedule card so
  // terminal details can expose the complete failed-attempt log.
  extra.scheduleId = schedule.id;
  const plan = planReference(source);
  const targetRows = mode === 'social'
    ? socialSnapshotPlatforms(source).map(platform => ({
        name: platform,
        url: '',
        status: socialResults[platform]?.status || status,
        error: socialResults[platform]?.error || error || '',
        postUrl: socialResults[platform]?.postUrl || '',
      }))
    : mode === 'marketplace'
    ? [{ name: 'Marketplace listing', url: '', status, error: error || '', postUrl }]
    : facebookHomeFlow
    ? [{ name: 'Facebook Home/Page', url: PERSONAL_POST_URL, status, error: error || '', postUrl }]
    : (Array.isArray(groupSummary?.items) && groupSummary.items.length
      ? groupSummary.items
      : (Array.isArray(source.groups) && source.groups.length
        ? source.groups.map(group => ({ name: group.name || '', url: group.url || '', status, error: error || '', postUrl: '' }))
        : [{ name: 'Personal profile', url: PERSONAL_POST_URL, status, error: error || '', postUrl }]));

  addTimeline(mode, name, message.slice(0, 80), images, status, accountName);
  const historyGroups = facebookHomeFlow ? [] : (source.groups || []);
  addHistory({ source: 'auto', mode, name, account: accountName,
    excerpt: message.slice(0, 80), message, images,
    groups: historyGroups, extra, status, error: error || '', dryRun, waitSec,
    planPublications: plan ? targetRows.map(target => ({
      ...plan, scheduleId: schedule.id, account: account || source.account, mode,
      target: { name: target.name || '', url: target.url || '' },
      postUrl: target.postUrl || '', status: target.status || status,
      error: target.error || '', snapshot: planContentSnapshot(source)
    })) : [] });
}

// [RULE: schedule.social-timeout-budget]
function scheduledTikTokTimeoutMs(options = {}) {
  const waitSec = normalizeTikTokContentCheckWaitSec(options?.contentCheckWaitSec)
    || DEFAULT_TIKTOK_CONTENT_CHECK_WAIT_SEC;
  return Math.max(10 * 60 * 1000, (waitSec + 10 * 60) * 1000);
}

async function runSchedule(s, control, accountQueueKey){
  const snapshot = parseSchedule(s).snapshot || {};
  const test = !!SETTINGS.testMode;
  const wait = normalizeWaitSec(s.waitSec);
  let liveDraft = null;
  let d = snapshot.mode ? snapshot : null;
  let scheduledAccount = null;
  let status = test ? 'test-filled' : 'posted';
  let err = '';
  let scheduledGroupSummary = null;
  let scheduledPostUrl = '';
  let keepAccountWindowOpen = false;
  let recoverableState = '';
  try {
    const row = db.prepare('SELECT * FROM drafts WHERE id = ?').get(s.draftId);
    if (row?.status === 'Deleted') throw new Error('Draft is marked Deleted and cannot be published');
    if (row) liveDraft = parseDraft(row);
    if (!row && !snapshot.mode) throw new Error('Draft missing');
    d = snapshot.mode ? snapshot : liveDraft;
    if (!d) throw new Error('Draft snapshot is unavailable');
    if (d.mode === 'marketplace') {
      d = { ...d, extra: normalizeMarketplaceInput({ ...(d.extra || {}), message: d.message || '' }) };
    }
    if (test) console.log('🧪 [schedule] Test mode ON — auto-fill only, NOT clicking Post');
    const body = { message: d.message, messageHtml: d.messageHtml, images: d.images,
      groups: d.groups || [],
      autoPost: !test, testMode: test, dryRun: test, closeTab: SETTINGS.closeTab !== false,
      keepCurrentPageActive: true, waitSec: wait, inputMode: normalizeInputMode(SETTINGS.inputMode),
      pasteController: pasteCooldown };
    if (d.mode === 'social') {
      const platforms = socialSnapshotPlatforms(d);
      const bindings = normalizeSocialBindings(d.accountBindings || d.extra?.accountBindings);
      if (!platforms.length) throw new Error('Social schedule has no supported platform target');
      if (!Array.isArray(d.images) || !d.images.length) throw new Error('Social schedule has no media');
      const results = { ...(d.socialResults || {}) };
      control.setProgress(10, 'Preparing social caption flow');
      await control.waitIfPaused('social preparation');
      for (let index = 0; index < platforms.length; index++) {
        const platform = platforms[index];
        const previous = results[platform];
        if (previous?.status === 'posted' || previous?.status === 'test-filled') continue;
        if (previous?.status === 'unknown') throw new Error(`${platform} publish result is unknown; verify the account manually before retrying`);
        control.throwIfCancelled();
        control.setProgress(10 + Math.round((index / platforms.length) * 80), `Entering caption on ${platform}`);
        const scheduledTimeoutMs = platform === 'tiktok'
          ? scheduledTikTokTimeoutMs(d.extra?.tiktokCheckSettings || tiktokPostSettingsSnapshot())
          : undefined;
        const result = await runScheduledWorkWithTimeout(
          () => publishSocialPlatform({
            manager: socialWindowManager,
            platform,
            accountKey: bindings[platform] || `${platform}-main`,
            media: d.images,
            caption: d.message || '',
            control,
            taskId: `schedule:${s.id}:${platform}`,
            dryRun: test,
            baseDir: BASE_DIR,
            tiktokOptions: platform === 'tiktok' ? (d.extra?.tiktokCheckSettings || tiktokPostSettingsSnapshot()) : undefined,
          }),
          control,
          `Scheduled ${platform} caption flow`,
          scheduledTimeoutMs
        );
        results[platform] = { status: result.status, postUrl: result.postUrl || '', error: result.error || '' };
        d = persistSocialResults(s, d, { [platform]: results[platform] });
        if (results[platform].postUrl && !scheduledPostUrl) scheduledPostUrl = results[platform].postUrl;
        if (result.status === 'checkpoint') {
          status = 'checkpoint';
          err = result.error || `${platform} requires manual verification`;
          recoverableState = 'social-checkpoint';
          control.addDetail(err, 'error');
          break;
        }
        if (result.status === 'unknown') {
          status = 'failed';
          err = result.error || `${platform} publish result is unknown`;
          break;
        }
      }
      const completed = platforms.map(platform => results[platform]?.status || 'failed');
      if (!recoverableState && status !== 'failed') {
        const failures = completed.filter(value => value === 'failed');
        const posted = completed.filter(value => value === 'posted');
        const captionReady = completed.filter(value => value === 'test-filled');
        status = failures.length
          ? posted.length ? 'partial' : 'failed'
          : captionReady.length
            ? posted.length ? 'partial' : 'test-filled'
            : 'posted';
        err = failures.length
          ? platforms.map(platform => results[platform]?.error).filter(Boolean).join(' | ')
          : '';
      }
      control.setProgress(90, 'TikTok Post clicked; flow ended');
    } else {
      scheduledAccount = resolveTaskAccount({ account: snapshot.account || d.account || liveDraft?.account });
      if (!scheduledAccount) throw new Error('Scheduled post has no valid target account');
      body.accountId = scheduledAccount.id;
      const scheduleTaskId = `schedule:${s.id}`;
      const runtime = await requirePublishAccountWindow(scheduledAccount, 'scheduled publishing', scheduleTaskId);
      attachAccountWindowPage(body, runtime.primaryPage);
      control.addDetail?.('Facebook step 1/6: Account Window opened.', 'info');
      const withAccountWindowPage = value => attachAccountWindowPage(value, body.accountWindowPage);

      control.setProgress(10, 'Running scheduled post');
      const readiness = await resolvePublishTaskAccount(body, control, 'scheduled-post');
      if (!readiness.ready) throw new Error(readiness.error);
      const savedGroupsForPublishing = loadGroups();
      await control.waitIfPaused('account preparation');
      await waitForAccountSpacing(accountQueueKey, wait, control);
      await control.waitIfPaused('account spacing');
      if (d.mode === 'marketplace') {
      const requestedGroups = Array.isArray(d.groups) ? d.groups : [];
      const skippedGroups = [];
      body.groups = requestedGroups.filter(group => {
        const eligibility = groupAccountEligibility(group, savedGroupsForPublishing, scheduledAccount.id);
        if (eligibility.known && !eligibility.linked) {
          const item = { name: group.name || group.group || 'Unknown group', url: group.url || '', postUrl: '', status: 'skipped', error: 'Skipped: this group is not linked to the selected account.' };
          skippedGroups.push(item);
          control.addDetail(`Skipped ${item.name}: not linked to the selected account`, 'info');
          return false;
        }
        return true;
      });
      if (skippedGroups.length) scheduledGroupSummary = summariseGroupResults(skippedGroups, requestedGroups.length, test);
      const result = await runScheduledWorkWithTimeout(
        () => postToMarketplace(withAccountWindowPage({ ...body, mode: 'marketplace', ...(d.extra || {}), expectedAccount: scheduledAccount, taskControl: control })),
        control,
        'Scheduled Marketplace post'
      );
      control.throwIfCancelled();
      const mapped = mapPublishResult(result, test ? 'test-filled' : 'posted');
      scheduledPostUrl = result?.postUrl || '';
      status = mapped.status;
      err = mapped.error;
      if (mapped.status === 'posted' || mapped.status === 'test-filled') markAccountPost(accountQueueKey);
      if (mapped.status === 'posted' || mapped.status === 'test-filled') control.setProgress(90, 'Scheduled marketplace post completed');
    } else {
      const r = await runScheduledWorkWithTimeout(
        () => postToFacebookScheduledHome(withAccountWindowPage(withFacebookPostStageProgress({
          ...body,
          groups: [],
          mode: 'group',
          expectedAccount: scheduledAccount,
          groupUrl: PERSONAL_POST_URL,
          groupName: 'Facebook Home/Page',
          taskControl: control,
        }, control))),
        control,
        'Scheduled Facebook Home/Page post'
      );
      control.throwIfCancelled();
      const mapped = mapPublishResult(r, test ? 'test-filled' : 'posted');
      scheduledPostUrl = r?.postUrl || '';
      if (mapped.status === 'posted' || mapped.status === 'test-filled') markAccountPost(accountQueueKey);
      status = mapped.status;
      err = mapped.error || '';
      if (mapped.status === 'posted' || mapped.status === 'test-filled') {
        control.setProgress(90, test ? 'Scheduled Facebook Home/Page ready' : 'Scheduled Facebook Home/Page post completed');
      }
      }
    }
  } catch (e) {
    if (e instanceof TaskCancelledError || control.isCancelled()) {
      status = 'stopped';
      err = 'Task stopped by user';
    } else if (e instanceof TaskTimeoutError) {
      status = 'failed';
      err = e.message;
      keepAccountWindowOpen = true;
    } else if (isRecoverableBrowserInterruption(e)) {
      return {
        success: false,
        recoverable: true,
        recoveryState: 'browser-closed',
        error: 'Browser/page closed unexpectedly; task is frozen and waiting for resume',
        scheduleId: s.id
      };
    } else {
      status = 'failed'; err = e.message;
    }
  }

  if (err) control.addDetail?.(err, 'error');
  recordScheduledHistory({
    schedule: s,
    draft: d,
    snapshot: isSocialSnapshot(d) ? d : snapshot,
    account: scheduledAccount,
    status,
    error: err,
    dryRun: test,
    waitSec: wait,
    groupSummary: scheduledGroupSummary,
    postUrl: scheduledPostUrl,
    facebookHomeFlow: d?.mode === 'group',
  });

  if (status === 'stopped') throw new TaskCancelledError();
  if (keepAccountWindowOpen) return { success: false, status: 'failed', timeout: true, error: err, scheduleId: s.id };
  if (recoverableState) return { success: false, recoverable: true, recoveryState: recoverableState, error: err || recoverableState, scheduleId: s.id };
  if (status === 'failed' || status === 'checkpoint') throw new Error(err || status);
  return { success: true, status, scheduleId: s.id };
}

function scheduleIdFromRequest(value) {
  const text = String(value ?? '').trim();
  if (!/^\d+$/.test(text)) return null;
  const id = Number(text);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

// [RULE: schedule.external-dispatch]
function scheduledTaskQueueKey(snapshot, scheduledAccount) {
  if (scheduledAccount) return `account:${scheduledAccount.id}`;
  const platform = socialSnapshotPlatforms(snapshot)[0] || 'social';
  const bindings = normalizeSocialBindings(snapshot?.accountBindings || snapshot?.extra?.accountBindings);
  return `social:${platform}:${bindings[platform] || `${platform}-main`}`;
}

function dispatchScheduledRow(s) {
  console.log('⏰ Running scheduled post #' + s.id);
  const snapshot = parseSchedule(s).snapshot || {};
  const draftRow = db.prepare('SELECT * FROM drafts WHERE id = ?').get(s.draftId);
  let draft = null;
  let draftAccount = null;
  if (draftRow) {
    try {
      draft = parseDraft(draftRow);
      draftAccount = draft.account;
    } catch (e) {}
  }
  const socialSchedule = isSocialSnapshot(snapshot);
  const scheduledAccount = resolveTaskAccount({ account: snapshot.account || draftAccount });
  if (!scheduledAccount && !socialSchedule) {
    const error = 'Scheduled post has no valid target account';
    recordScheduledHistory({
      schedule: s,
      draft,
      snapshot,
      status: 'failed',
      error,
      dryRun: !!SETTINGS.testMode,
      waitSec: normalizeWaitSec(s.waitSec),
    });
    db.prepare("UPDATE schedules SET status='failed', finishedAt=? WHERE id=? AND status='running'").run(Date.now(), s.id);
    broadcastState('schedules');
    console.log('❌ Scheduled post failed: ' + error);
    return { success: false, scheduleId: s.id, status: 'failed', error };
  }
  const accountQueueKey = scheduledTaskQueueKey(snapshot, scheduledAccount);
  const task = createTask(
    'scheduled-post',
    accountQueueKey,
    control => runSchedule(s, control, accountQueueKey),
    { scheduleId: String(s.id), executionState: 'waiting', waitingReason: 'account-queue', skipBrowserResource: true }
  );
  scheduleTaskIds.set(String(s.id), task.id);
  const scheduleTaskKey = `schedule:${s.id}`;
  task.promise.then(result => {
    scheduleTaskIds.delete(String(s.id));
    if (scheduledAccount) {
      try { accountWindowManager.release(scheduledAccount.id, scheduleTaskKey); }
      catch (error) { console.error('❌ Account Window release failed:', error.message); }
    }
    const currentStatus = db.prepare("SELECT status FROM schedules WHERE id=?").get(s.id)?.status;
    if (currentStatus === 'stopped' || result.status === 'cancelled') return;
    if (result.recoverable) {
      // The schedule was deliberately kept RUNNING for safe recovery. Do
      // not convert an unexpected browser/page interruption into Failed.
      taskRegistry.delete(task.id);
      broadcastState('schedules');
      console.log('⏸️ Scheduled post frozen; waiting for explicit resume');
      return;
    }
    void closePublishingAccountWindow(
      scheduledAccount,
      SETTINGS.closeTab !== false && !SETTINGS.testMode && !result.timeout && ['completed', 'failed'].includes(result.status),
      'scheduled publishing'
    );
    if (result.success) {
      db.prepare("UPDATE schedules SET status='done', finishedAt=? WHERE id=?").run(Date.now(), s.id);
      broadcastState('schedules');
      console.log('✅ Scheduled post done');
    } else {
      db.prepare("UPDATE schedules SET status='failed', finishedAt=? WHERE id=?").run(Date.now(), s.id);
      broadcastState('schedules');
      console.log('❌ Scheduled post failed: ' + (result.error || 'Task failed'));
    }
  }).catch(e => console.log('❌ Scheduled task bookkeeping failed: ' + e.message));
  return { success: true, scheduleId: s.id, status: 'running', taskId: task.id };
}

app.get('/scheduler/due', requireExternalScheduler, (req, res) => {
  const requestedLimit = Number(req.query.limit);
  const limit = Number.isSafeInteger(requestedLimit) ? Math.min(50, Math.max(1, requestedLimit)) : 20;
  const now = Date.now();
  const schedules = db.prepare("SELECT id, runAt, status, snapshot FROM schedules WHERE status='pending' AND runAt <= ? ORDER BY runAt ASC, id ASC LIMIT 50")
    .all(now)
    .filter(row => !scheduleNeedsManualTimeChange(db, row.id) && !scheduleNeedsCaptionGeneration(db, row.id))
    .slice(0, limit)
    .map(row => ({ id: row.id, runAt: row.runAt, status: row.status }));
  res.json({ success: true, mode: PUBLISHER_SCHEDULER_MODE, now, schedules });
});

app.post('/scheduler/dispatch', requireExternalScheduler, (req, res) => {
  const scheduleId = scheduleIdFromRequest(req.body?.scheduleId ?? req.body?.id);
  if (!scheduleId) return res.status(400).json({ success: false, code: 'invalid_schedule_id', error: 'A valid Schedule ID is required' });

  const existingTaskId = scheduleTaskIds.get(String(scheduleId));
  if (existingTaskId && taskRegistry.has(existingTaskId)) {
    return res.json({ success: true, scheduleId, taskId: existingTaskId, status: 'running', alreadyDispatched: true });
  }

  const current = db.prepare('SELECT id, draftId, runAt, status, snapshot, waitSec, recoveryState, recoveryAt, finishedAt FROM schedules WHERE id=?').get(scheduleId);
  if (!current) return res.status(404).json({ success: false, code: 'schedule_not_found', error: 'Schedule not found' });
  if (current.status !== 'pending') {
    const code = current.status === 'running' && String(current.recoveryState || '').trim() ? 'recovery_required' : 'already_claimed';
    return res.status(409).json({ success: false, code, scheduleId, status: current.status, recoveryState: current.recoveryState || '' });
  }
  if (Number(current.runAt) > Date.now()) {
    return res.status(409).json({ success: false, code: 'schedule_not_due', scheduleId, status: current.status, runAt: current.runAt });
  }
  if (scheduleNeedsManualTimeChange(db, scheduleId)) {
    return res.status(409).json({ success: false, code: 'schedule_requires_manual_time_change', scheduleId, status: current.status, runAt: current.runAt });
  }
  if (scheduleNeedsCaptionGeneration(db, scheduleId)) {
    return res.status(409).json({ success: false, code: 'schedule_waiting_for_caption', scheduleId, status: current.status, runAt: current.runAt });
  }
  if (!claimPendingSchedule(db, scheduleId)) {
    return res.status(409).json({ success: false, code: 'already_claimed', scheduleId });
  }
  broadcastState('schedules');
  return res.json(dispatchScheduledRow({ ...current, status: 'running' }));
});

app.get('/scheduler/status/:id', requireExternalScheduler, (req, res) => {
  const scheduleId = scheduleIdFromRequest(req.params.id);
  if (!scheduleId) return res.status(400).json({ success: false, code: 'invalid_schedule_id', error: 'A valid Schedule ID is required' });
  const schedule = db.prepare('SELECT id, runAt, status, recoveryState, recoveryAt, finishedAt FROM schedules WHERE id=?').get(scheduleId);
  if (!schedule) return res.status(404).json({ success: false, code: 'schedule_not_found', error: 'Schedule not found' });
  const taskId = scheduleTaskIds.get(String(scheduleId));
  const task = taskId ? taskRegistry.get(String(taskId)) : null;
  const taskState = task ? {
    status: task.status,
    progress: task.progress,
    message: task.message,
    error: task.error || null,
    executionState: task.executionState || null,
    waitingReason: task.waitingReason || null,
    updatedAt: task.updatedAt,
    finishedAt: task.finishedAt || null,
  } : null;
  res.json({
    success: true,
    scheduleId: schedule.id,
    runAt: schedule.runAt,
    status: schedule.status,
    recoveryState: schedule.recoveryState || '',
    recoveryAt: schedule.recoveryAt || null,
    finishedAt: schedule.finishedAt || null,
    taskId: taskId || null,
    task: taskState,
    terminal: ['done', 'failed', 'stopped'].includes(String(schedule.status || '').toLowerCase()),
  });
});

if (PUBLISHER_SCHEDULER_MODE === 'internal') {
  setInterval(async () => {
    if (allTasksPauseState.paused) return;
    // Failed tasks stay visible for inspection and are retried explicitly by the user.
    const due = db.prepare("SELECT * FROM schedules WHERE status='pending' AND runAt <= ?").all(Date.now());
    for (const s of due) {
      if (allTasksPauseState.paused) break;
      if (scheduleNeedsManualTimeChange(db, s.id) || scheduleNeedsCaptionGeneration(db, s.id) || !claimPendingSchedule(db, s.id)) continue;
      broadcastState('schedules');
      dispatchScheduledRow({ ...s, status: 'running' });
    }
  }, 1000);
}

app.post('/settings/testmode', (req, res) => {
  const on = !!req.body.on;
  if (on !== SETTINGS.testMode) {
    SETTINGS.testMode = on;
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(SETTINGS, null, 2));
    console.log('🧪 Test mode server state → ' + (on ? 'ON' : 'OFF'));
  }
  res.json({ success: true });
});

app.post('/settings/admin', (req, res) => {
  const on = !!req.body.on;
  if (on !== !!SETTINGS.adminMode) {
    SETTINGS.adminMode = on;
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(SETTINGS, null, 2));
    broadcastState('settings');
    console.log('🔐 Admin mode → ' + (on ? 'ON' : 'OFF'));
  }
  res.json({ success: true, on: !!SETTINGS.adminMode });
});

/* ===== 📅 Timeline 发布记录 ===== */
app.get('/timeline', (req, res) =>
  res.json(db.prepare('SELECT * FROM timeline ORDER BY at DESC LIMIT 100').all()));

function addTimeline(mode, name, excerpt, images, status, account){
  db.prepare('INSERT INTO timeline (id, at, mode, name, excerpt, images, status, account) VALUES (?,?,?,?,?,?,?,?)')
    .run(Date.now(), Date.now(), mode, name || '', excerpt || '', JSON.stringify(images || []), status || 'posted', account || '');
  broadcastState('timeline');
}

/* ===== 📜 History（只读快照） ===== */
// [RULE: history.record]
function compareDataHistoryIds(value) {
  const values = Array.isArray(value) ? value : String(value || '').split(',');
  return [...new Set(values.map(item => String(item || '').trim()).filter(item => /^\d+$/.test(item)))].slice(0, 50);
}

function compareDataNumber(value) {
  if (value === null || value === undefined || String(value).trim() === '') return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? Math.min(Math.round(number), 2147483647) : null;
}

function compareDataFacebookUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    const hostname = parsed.hostname.toLowerCase();
    if (!['http:', 'https:'].includes(parsed.protocol)) return '';
    if (!(hostname === 'facebook.com' || hostname.endsWith('.facebook.com'))) return '';
    return parsed.toString().slice(0, 2000);
  } catch (_) {
    return '';
  }
}

function normalizeCompareDataRow(row, index = 0) {
  const input = row && typeof row === 'object' ? row : {};
  return {
    id: String(input.id || `row-${index + 1}`).slice(0, 120),
    accountId: String(input.accountId || '').trim().slice(0, 120),
    account: String(input.account || '').trim().slice(0, 240),
    groupId: String(input.groupId || '').trim().slice(0, 191),
    group: String(input.group || input.groupName || '').trim().slice(0, 500),
    groupUrl: compareDataFacebookUrl(input.groupUrl),
    postUrl: compareDataFacebookUrl(input.postUrl),
    reactions: compareDataNumber(input.reactions),
    comments: compareDataNumber(input.comments),
    shares: compareDataNumber(input.shares),
    views: compareDataNumber(input.views),
    fetchStatus: String(input.fetchStatus || 'not_fetched').trim().slice(0, 40),
    fetchedAt: String(input.fetchedAt || '').trim().slice(0, 40),
    fetchError: String(input.fetchError || '').trim().slice(0, 500),
  };
}

function compareDataRowsFromHistory(historyRow) {
  const extra = parseHistoryJsonValue(historyRow?.extra, {});
  const saved = extra && extra.compareData && Array.isArray(extra.compareData.rows)
    ? extra.compareData.rows.map((row, index) => normalizeCompareDataRow(row, index))
    : [];
  if (saved.length) return saved;

  const groups = parseHistoryJsonValue(historyRow?.groups, []);
  const groupResults = extra && Array.isArray(extra.groupResults) ? extra.groupResults : [];
  const source = groupResults.length ? groupResults : (Array.isArray(groups) ? groups : []);
  const rows = source.length ? source : [{}];
  return rows.map((group, index) => normalizeCompareDataRow({
    id: `history-${historyRow.id}-${index + 1}`,
    accountId: extra.accountId || '',
    account: historyRow.account || '',
    groupId: group.id || group.groupId || '',
    group: group.name || group.group || group.groupName || '',
    groupUrl: group.url || group.groupUrl || '',
    fetchStatus: 'not_fetched',
  }, index));
}

function compareDataPayload(historyRow) {
  const extra = parseHistoryJsonValue(historyRow?.extra, {});
  const saved = extra && extra.compareData && typeof extra.compareData === 'object' ? extra.compareData : {};
  const rows = compareDataRowsFromHistory(historyRow);
  return {
    historyId: historyRow.id,
    updatedAt: saved.updatedAt || '',
    fetchedAt: saved.fetchedAt || '',
    source: saved.source || '',
    rows,
  };
}

function compareDataHistoryAccount(historyRow, row) {
  const list = accounts.ensureSeed(PORT);
  const accountId = String(row.accountId || '').trim();
  if (accountId) {
    const exact = list.find(account => String(account.id) === accountId);
    if (exact) return exact;
  }
  const wanted = String(row.account || historyRow.account || '').trim().toLowerCase();
  if (!wanted) return null;
  return list.find(account => [account.name, account.fbName, account.email, ...(Array.isArray(account.nameAliases) ? account.nameAliases : [])]
    .map(value => String(value || '').trim().toLowerCase())
    .includes(wanted)) || null;
}

function compareDataMetricNumber(value) {
  const match = String(value || '').replace(/,/g, '').trim().match(/^(\d+(?:\.\d+)?)([KMB])?$/i);
  if (!match) return null;
  const multiplier = { K: 1000, M: 1000000, B: 1000000000 }[String(match[2] || '').toUpperCase()] || 1;
  return Math.round(Number(match[1]) * multiplier);
}

function readCompareDataMetric(text, labels) {
  const number = '(\\d[\\d,.]*\\s*[KMB]?)';
  const label = '(?:' + labels.join('|') + ')';
  const before = new RegExp(number + '\\s*' + label, 'i').exec(text);
  const after = new RegExp(label + '\\s*' + number, 'i').exec(text);
  return compareDataMetricNumber(before?.[1] || after?.[1]);
}

async function readCompareDataMetrics(page) {
  await page.waitForTimeout(2500);
  const source = await page.evaluate(() => {
    const body = document.body?.innerText || '';
    const labels = [...document.querySelectorAll('[aria-label], [title]')]
      .map(node => node.getAttribute('aria-label') || node.getAttribute('title') || '')
      .filter(Boolean)
      .join('\n');
    return body + '\n' + labels;
  }).catch(() => '');
  const metrics = {
    reactions: readCompareDataMetric(source, ['reactions?', 'likes?', 'people reacted']),
    comments: readCompareDataMetric(source, ['comments?']),
    shares: readCompareDataMetric(source, ['shares?']),
    views: readCompareDataMetric(source, ['views?']),
  };
  const found = Object.values(metrics).some(value => value !== null);
  return { metrics, found };
}

function saveCompareDataRows(historyRow, rows, source = 'manual') {
  const current = parseHistoryJsonValue(historyRow.extra, {});
  const normalizedRows = (Array.isArray(rows) ? rows : []).slice(0, 200).map((row, index) => normalizeCompareDataRow(row, index));
  const now = new Date().toISOString();
  const compareData = {
    ...(current.compareData && typeof current.compareData === 'object' ? current.compareData : {}),
    updatedAt: now,
    source,
    rows: normalizedRows,
  };
  const nextExtra = { ...current, compareData };
  db.prepare('UPDATE history SET extra = ? WHERE id = ?').run(JSON.stringify(nextExtra), historyRow.id);
  return { ...historyRow, extra: JSON.stringify(nextExtra) };
}

app.get('/history/compare-data', (req, res) => {
  const ids = compareDataHistoryIds(req.query.ids);
  if (!ids.length) return res.status(400).json({ success: false, error: 'At least one History ID is required' });
  const placeholders = ids.map(() => '?').join(',');
  const rows = db.prepare(`SELECT * FROM history WHERE id IN (${placeholders}) ORDER BY at DESC, id DESC`).all(...ids);
  res.json({ success: true, records: rows.map(historyRow => ({ history: historyRow, compareData: compareDataPayload(historyRow) })) });
});

app.post('/history/compare-data/save', (req, res) => {
  const historyId = String(req.body?.historyId || '').trim();
  if (!/^\d+$/.test(historyId)) return res.status(400).json({ success: false, error: 'A valid History ID is required' });
  const historyRow = db.prepare('SELECT * FROM history WHERE id = ?').get(historyId);
  if (!historyRow) return res.status(404).json({ success: false, error: 'History record not found' });
  if (!Array.isArray(req.body?.rows)) return res.status(400).json({ success: false, error: 'Compare Data rows are required' });
  const updated = saveCompareDataRows(historyRow, req.body.rows, 'manual');
  broadcastState('history');
  res.json({ success: true, historyId: updated.id, compareData: compareDataPayload(updated) });
});

app.post('/history/compare-data/fetch', async (req, res) => {
  const ids = compareDataHistoryIds(req.body?.historyIds);
  if (!ids.length) return res.status(400).json({ success: false, error: 'At least one History ID is required' });
  const placeholders = ids.map(() => '?').join(',');
  const historyRows = db.prepare(`SELECT * FROM history WHERE id IN (${placeholders}) ORDER BY at DESC, id DESC`).all(...ids);
  const results = [];
  for (const historyRow of historyRows) {
    const rows = compareDataRowsFromHistory(historyRow);
    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index];
      if (!row.postUrl) {
        row.fetchStatus = 'not_fetched';
        row.fetchError = 'Add a Facebook Post URL before fetching this row.';
        results.push({ historyId: historyRow.id, row });
        continue;
      }
      const account = compareDataHistoryAccount(historyRow, row);
      if (!account || !accountWindowManager.isConfigured(account.id)) {
        row.fetchStatus = 'fetch_failed';
        row.fetchError = account ? 'The Account Window is not configured for this account.' : 'The account could not be matched to a saved account.';
        results.push({ historyId: historyRow.id, row });
        continue;
      }
      let taskId = `compare-data-${historyRow.id}-${index}-${Date.now()}`;
      try {
        const runtime = await accountWindowManager.acquire(account.id, taskId);
        const page = runtime.primaryPage;
        await page.goto(row.postUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
        const read = await readCompareDataMetrics(page);
        const now = new Date().toISOString();
        row.accountId = String(account.id);
        row.account = account.name || account.fbName || account.email || row.account;
        if (read.found) {
          Object.assign(row, read.metrics);
          row.fetchStatus = 'fetched';
          row.fetchedAt = now;
          row.fetchError = '';
        } else {
          row.fetchStatus = 'not_available';
          row.fetchError = 'No supported metrics were visible on the Facebook Post page.';
        }
      } catch (error) {
        row.fetchStatus = 'fetch_failed';
        row.fetchError = String(error.message || 'Facebook Post data could not be fetched').slice(0, 500);
      } finally {
        accountWindowManager.release(account.id, taskId);
      }
      results.push({ historyId: historyRow.id, row });
    }
  }
  const grouped = new Map();
  results.forEach(item => {
    if (!grouped.has(String(item.historyId))) grouped.set(String(item.historyId), []);
    grouped.get(String(item.historyId)).push(item.row);
  });
  const saved = [];
  for (const historyRow of historyRows) {
    const rows = grouped.get(String(historyRow.id)) || compareDataRowsFromHistory(historyRow);
    const current = parseHistoryJsonValue(historyRow.extra, {});
    const fetchedAt = rows.some(row => row.fetchStatus === 'fetched')
      ? new Date().toISOString()
      : String(current.compareData?.fetchedAt || '');
    const updated = saveCompareDataRows({ ...historyRow, extra: JSON.stringify({ ...current, compareData: { ...(current.compareData || {}), fetchedAt } }) }, rows, 'browser-readonly');
    saved.push({ history: updated, compareData: compareDataPayload(updated) });
  }
  broadcastState('history');
  res.json({ success: true, records: saved, results });
});

// [RULE: publish.plan-records]
app.get('/publish-plans', (req, res) => {
  const rows = db.prepare(`SELECT p.id, p.sourceDraftId, p.name, p.createdAt, p.updatedAt,
      p.currentVersionId, p.status,
      (SELECT COUNT(*) FROM publish_results r WHERE r.planId = p.id) AS publicationCount,
      (SELECT MAX(r.publishedAt) FROM publish_results r WHERE r.planId = p.id) AS lastPublishedAt
    FROM publish_plans p ORDER BY p.updatedAt DESC, p.id`).all();
  res.json({ success: true, plans: rows });
});

app.get('/publish-plans/:planId', (req, res) => {
  const plan = db.prepare('SELECT * FROM publish_plans WHERE id = ?').get(String(req.params.planId || ''));
  if (!plan) return res.status(404).json({ success: false, error: 'Publish plan not found' });
  const versions = db.prepare('SELECT * FROM publish_plan_versions WHERE planId = ? ORDER BY versionNo DESC').all(plan.id)
    .map(row => ({ ...row, snapshot: parseHistoryJsonValue(row.snapshot, {}) }));
  const publications = db.prepare('SELECT * FROM publish_results WHERE planId = ? ORDER BY publishedAt DESC, id DESC').all(plan.id)
    .map(row => {
      const metrics = db.prepare('SELECT * FROM publish_metric_snapshots WHERE publicationId = ? ORDER BY fetchedAt DESC, id DESC').all(row.id);
      return {
        ...row,
        snapshot: parseHistoryJsonValue(row.snapshot, {}),
        metrics,
        latestSuccessfulMetric: metrics.find(metric => metric.status === 'fetched') || null,
      };
    });
  res.json({ success: true, plan, versions, publications });
});

app.post('/publish-results/:publicationId/post-url', (req, res) => {
  const publication = db.prepare('SELECT id FROM publish_results WHERE id = ?').get(String(req.params.publicationId || ''));
  if (!publication) return res.status(404).json({ success: false, error: 'Publication record not found' });
  const raw = String(req.body?.postUrl || '').trim();
  const current = db.prepare('SELECT mode FROM publish_results WHERE id = ?').get(publication.id);
  const postUrl = raw ? safeFacebookPublicationUrl(raw, current.mode) : '';
  if (raw && !postUrl) return res.status(400).json({ success: false, error: 'Enter a valid Facebook Post URL' });
  db.prepare('UPDATE publish_results SET postUrl = ?, linkStatus = ? WHERE id = ?')
    .run(postUrl, postUrl ? 'manual' : 'not_captured', publication.id);
  if (mysqlLocalStore) mysqlLocalStore.queueSync();
  res.json({ success: true, postUrl, linkStatus: postUrl ? 'manual' : 'not_captured' });
});

app.post('/publish-results/:publicationId/fetch-metrics', async (req, res) => {
  const publication = db.prepare('SELECT * FROM publish_results WHERE id = ?').get(String(req.params.publicationId || ''));
  if (!publication) return res.status(404).json({ success: false, error: 'Publication record not found' });
  if (!publication.postUrl) return res.status(409).json({ success: false, error: 'Save the Facebook Post URL before fetching metrics' });
  const account = accounts.ensureSeed(PORT).find(item => String(item.id) === String(publication.accountId));
  if (!account) return res.status(409).json({ success: false, error: 'The saved publishing account is no longer available' });
  if (!accountWindowManager.isConfigured(account.id)) return res.status(409).json({ success: false, error: 'Configure this account Window before fetching metrics' });
  const taskId = `plan-metrics-${publication.id}-${Date.now()}`;
  let metric;
  try {
    const runtime = await accountWindowManager.acquire(account.id, taskId);
    try {
      await runtime.primaryPage.goto(publication.postUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
      const read = await readCompareDataMetrics(runtime.primaryPage);
      metric = read.found
        ? { ...read.metrics, status: 'fetched', error: '' }
        : { reactions: null, comments: null, shares: null, views: null, status: 'not_available', error: 'No supported metrics were visible on the Facebook Post page.' };
    } finally {
      accountWindowManager.release(account.id, taskId);
    }
  } catch (error) {
    metric = { reactions: null, comments: null, shares: null, views: null, status: 'fetch_failed', error: String(error.message || 'Facebook metrics could not be fetched').slice(0, 1000) };
  }
  savePlanMetricSnapshot(publication.id, metric);
  if (mysqlLocalStore) mysqlLocalStore.queueSync();
  res.json({ success: true, metric: db.prepare('SELECT * FROM publish_metric_snapshots WHERE publicationId = ? ORDER BY fetchedAt DESC, id DESC LIMIT 1').get(publication.id) });
});

app.get('/history', (req, res) => res.json(db.prepare('SELECT * FROM history ORDER BY id DESC').all()));
function historyCsvCell(value) {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}
app.get('/history/export.csv', (req, res) => {
  const rows = db.prepare('SELECT id, at, source, mode, name, account, excerpt, status, dryRun, waitSec, error, groups FROM history ORDER BY id DESC').all();
  const headers = ['ID', 'Timestamp', 'Source', 'Publish Type', 'Name', 'Account', 'Excerpt', 'Status', 'Test Mode', 'Wait Seconds', 'Error', 'Groups'];
  const lines = [headers, ...rows.map(row => [
    row.id, row.at, row.source, row.mode, row.name, row.account, row.excerpt, row.status,
    Number(row.dryRun) === 1 ? 'true' : 'false', row.waitSec, row.error, row.groups
  ])].map(row => row.map(historyCsvCell).join(','));
  const csv = '\ufeff' + lines.join('\r\n') + '\r\n';
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="publisher-history.csv"');
  res.send(csv);
});
function requireAdminMode(req, res, next) {
  if (!SETTINGS.adminMode) return res.status(403).json({ success: false, error: 'Admin Mode is off' });
  next();
}
app.post('/history/delete', requireAdminMode, (req, res) => { db.prepare('DELETE FROM history WHERE id = ?').run(req.body.id); res.json({ success: true }); });
app.post('/history/clear', requireAdminMode, (req, res) => { db.prepare('DELETE FROM history').run(); res.json({ success: true }); });

app.post('/schedules/reschedule', (req, res) => {
  const id = req.body && req.body.id;
  const runAt = Number(req.body && req.body.runAt);
  if (id === undefined || id === null || String(id).trim() === '') {
    return res.status(400).json({ success: false, error: 'A schedule ID is required' });
  }
  if (!Number.isFinite(runAt) || runAt <= Date.now()) {
    return res.status(400).json({ success: false, error: 'A future publish time is required' });
  }
  const current = db.prepare('SELECT status, snapshot FROM schedules WHERE id=?').get(id);
  if (!current) return res.status(404).json({ success: false, error: 'Schedule not found' });
  if (current.status !== 'pending') return res.status(409).json({ success: false, error: 'Only pending schedules can be changed' });
  let nextSnapshot = current.snapshot;
  try {
    const snapshot = JSON.parse(current.snapshot || '{}');
    if (snapshot.extra?.quickUploadNeedsManualTimeChange === true) {
      snapshot.extra = { ...snapshot.extra, quickUploadNeedsManualTimeChange: false };
      nextSnapshot = JSON.stringify(snapshot);
    }
  } catch (_) {}
  const result = db.prepare("UPDATE schedules SET runAt=?, status='pending', finishedAt=NULL, snapshot=? WHERE id=? AND status='pending'").run(runAt, nextSnapshot, id);
  if (!result.changes) {
    const schedule = db.prepare('SELECT status FROM schedules WHERE id=?').get(id);
    if (!schedule) return res.status(404).json({ success: false, error: 'Schedule not found' });
    return res.status(409).json({ success: false, error: 'Only pending schedules can be changed' });
  }
  broadcastState('schedules');
  res.json({ success: true, id, runAt });
});

// [RULE: schedule.pending-post-now]
app.post('/schedules/post-now', (req, res) => {
  const id = scheduleIdFromRequest(req.body?.id);
  if (!id) return res.status(400).json({ success: false, code: 'invalid_schedule_id', error: 'A valid Schedule ID is required' });
  const current = db.prepare('SELECT id, draftId, runAt, status, snapshot, waitSec, recoveryState, recoveryAt, finishedAt FROM schedules WHERE id=?').get(id);
  if (!current) return res.status(404).json({ success: false, code: 'schedule_not_found', error: 'Schedule not found' });
  if (current.status !== 'pending') return res.status(409).json({ success: false, code: 'not_pending', error: 'Only pending schedules can be posted now' });
  if (scheduleNeedsCaptionGeneration(db, id)) return res.status(409).json({ success: false, code: 'schedule_waiting_for_caption', error: 'Caption generation is still in progress' });

  const runAt = Date.now();
  let nextSnapshot = current.snapshot || '{}';
  try {
    const snapshot = JSON.parse(nextSnapshot);
    if (snapshot.extra?.quickUploadNeedsManualTimeChange === true) {
      snapshot.extra = { ...snapshot.extra, quickUploadNeedsManualTimeChange: false };
      nextSnapshot = JSON.stringify(snapshot);
    }
  } catch (_) {}
  const updated = db.prepare("UPDATE schedules SET runAt=?, status='pending', recoveryState='', recoveryAt=NULL, finishedAt=NULL, snapshot=? WHERE id=? AND status='pending'")
    .run(runAt, nextSnapshot, id);
  if (!updated.changes) return res.status(409).json({ success: false, code: 'already_claimed', error: 'Schedule was already claimed' });
  if (!claimPendingSchedule(db, id)) return res.status(409).json({ success: false, code: 'already_claimed', error: 'Schedule was already claimed' });
  broadcastState('schedules');
  try {
    return res.json(dispatchScheduledRow({ ...current, runAt, status: 'running', snapshot: nextSnapshot }));
  } catch (error) {
    db.prepare("UPDATE schedules SET status='failed', finishedAt=? WHERE id=? AND status='running'").run(Date.now(), id);
    broadcastState('schedules');
    return res.status(500).json({ success: false, error: error.message || 'Unable to start post now' });
  }
});

// [RULE: tiktok.pending-detail]
app.post('/schedules/update-content', (req, res) => {
  const id = Number(req.body?.id);
  const title = String(req.body?.title || '').trim();
  const message = String(req.body?.message || '').trim();
  if (!Number.isSafeInteger(id) || id <= 0) return res.status(400).json({ success: false, error: 'A valid schedule ID is required' });
  if (!title || title.length > 100) return res.status(400).json({ success: false, error: 'Title is required and must be 100 characters or fewer' });
  if (!message || message.length > 2200) return res.status(400).json({ success: false, error: 'Caption is required and must be 2200 characters or fewer' });
  const row = db.prepare('SELECT id, draftId, status, snapshot FROM schedules WHERE id=?').get(id);
  if (!row) return res.status(404).json({ success: false, error: 'Schedule not found' });
  if (row.status !== 'pending') return res.status(409).json({ success: false, error: 'Only Pending schedules can be edited' });
  let snapshot;
  try { snapshot = JSON.parse(row.snapshot || '{}'); } catch (_) { snapshot = null; }
  const editableQuickUpload = snapshot?.extra?.quickUpload === true
    && ((snapshot.mode === 'social' && Array.isArray(snapshot.platforms) && snapshot.platforms.includes('tiktok'))
      || isFacebookQuickUploadSnapshot(snapshot));
  if (!editableQuickUpload) {
    return res.status(409).json({ success: false, error: 'Only TikTok or Facebook Pending quick-upload schedules can be edited here' });
  }
  const hasTargetChange = ['platform', 'accountId', 'accountKey'].some(key => Object.prototype.hasOwnProperty.call(req.body || {}, key));
  if (hasTargetChange) {
    const targetPlatform = String(req.body?.platform || (isFacebookQuickUploadSnapshot(snapshot) ? 'facebook' : 'tiktok')).trim().toLowerCase();
    if (!['tiktok', 'facebook'].includes(targetPlatform)) return res.status(400).json({ success: false, error: 'Platform must be TikTok or Facebook' });
    if (targetPlatform === 'tiktok') {
      const accountKey = String(req.body?.accountKey || snapshot.accountBindings?.tiktok || snapshot.extra?.accountBindings?.tiktok || '').trim();
      const windowState = socialWindowManager.configurationState(accountKey);
      if (windowState.platform !== 'tiktok' || !windowState.exists || !windowState.enabled || !windowState.valid) {
        return res.status(400).json({ success: false, code: 'SOCIAL_WINDOW_NOT_CONFIGURED', error: 'Select a configured and enabled TikTok Profile Window' });
      }
      snapshot.mode = 'social';
      snapshot.account = null;
      snapshot.groups = [];
      snapshot.platforms = ['tiktok'];
      snapshot.accountBindings = { tiktok: accountKey };
      snapshot.extra = { ...(snapshot.extra || {}), quickUpload: true, quickUploadPlatform: 'tiktok', platforms: ['tiktok'], accountBindings: { tiktok: accountKey } };
    } else {
      const accountId = String(req.body?.accountId || snapshot.account?.id || '').trim();
      const account = facebookQuickUploadAccount(accountId);
      if (!account) return res.status(400).json({ success: false, code: 'FACEBOOK_ACCOUNT_NOT_FOUND', error: 'Select a valid Facebook account' });
      if (!accountWindowManager.isConfigured(account.id)) return res.status(400).json({ success: false, code: 'ACCOUNT_WINDOW_NOT_CONFIGURED', error: 'Configure and enable this Facebook account\'s Account Window before saving it as the target' });
      const switchingFromTikTok = !isFacebookQuickUploadSnapshot(snapshot);
      const accountChanged = String(snapshot.account?.id || '') !== String(account.id);
      snapshot = normalizeFacebookQuickUploadSnapshot({
        ...snapshot,
        mode: 'group',
        account,
        groups: switchingFromTikTok || accountChanged ? [] : (Array.isArray(snapshot.groups) ? snapshot.groups : []),
        extra: { ...(snapshot.extra || {}), quickUpload: true, quickUploadPlatform: 'facebook' },
      });
      delete snapshot.platforms;
      delete snapshot.accountBindings;
      if (snapshot.extra && typeof snapshot.extra === 'object') {
        delete snapshot.extra.platforms;
        delete snapshot.extra.accountBindings;
      }
    }
  }
  snapshot.name = title;
  snapshot.message = message;
  snapshot.messageHtml = '';
  if (snapshot.extra?.quickUploadPending === true) {
    snapshot.extra = { ...(snapshot.extra || {}), quickUploadPending: false };
  }
  const result = db.prepare("UPDATE schedules SET snapshot=? WHERE id=? AND status='pending'")
    .run(JSON.stringify(snapshot), id);
  if (!result.changes) return res.status(409).json({ success: false, error: 'Schedule changed before the edit was saved' });
  broadcastState('schedules');
  res.json({ success: true, id, title, message });
});

function addHistory(o){
  const images = Array.isArray(o.images) ? o.images : [];
  const inserted = db.prepare(`INSERT INTO history
    (at, source, mode, name, account, excerpt, message, images, photoSource, extra, status, dryRun, waitSec, error, groups)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    new Date().toISOString(), o.source || 'manual', o.mode || 'group',
    o.name || '', o.account || '', o.excerpt || '', o.message || '',
    JSON.stringify(images), JSON.stringify(photoSourceRecords(images, o.photoSource || o.imageSource)), JSON.stringify(o.extra || null),
    o.status || 'posted', o.dryRun ? 1 : 0, o.waitSec || 0, o.error || '',
    JSON.stringify(o.groups || []));
  const historyId = Number(inserted.lastInsertRowid);
  for (const publication of Array.isArray(o.planPublications) ? o.planPublications : []) {
    try { savePlanPublication({ ...publication, historyId }); }
    catch (error) { console.error('Plan publication record save failed:', error.message); }
  }
  if (larkBaseSync) larkBaseSync.queueAutoSync(['history'], 'history-write');
  if (mysqlLocalStore) mysqlLocalStore.queueSync();
  return historyId;
}

function resolveMarketplaceHistoryAccount(body) {
  const supplied = body && body.account && typeof body.account === 'object' ? body.account : null;
  if (supplied) return supplied;
  const accountId = body && body.accountId;
  if (accountId === undefined || accountId === null || String(accountId).trim() === '') return null;
  return accounts.ensureSeed(PORT).find(account => String(account.id) === String(accountId)) || null;
}

function buildMarketplaceHistoryExtra(body, account) {
  const source = body && body.extra && typeof body.extra === 'object' && !Array.isArray(body.extra)
    ? body.extra
    : {};
  const value = (key) => body && body[key] !== undefined ? body[key] : source[key];
  const listingType = value('listingType') || 'vehicle';
  return {
    ...source,
    accountEmail: source.accountEmail || (account && account.email) || '',
    listingType,
    vehicleType: listingType === 'item' ? '' : (value('vehicleType') || 'Motorcycle'),
    year: value('year') || '',
    make: value('make') || '',
    model: value('model') || '',
    mileage: value('mileage') || '',
    fuelType: value('fuelType') || '',
    transmission: value('transmission') || '',
    price: value('price') || '',
    location: value('location') || '',
    description: value('description') || '',
    promote: value('promote') === undefined ? false : !!value('promote')
  };
}

/* ===== 启动 ===== */
async function startServer() {
  try {
    await larkPrimaryReadyPromise;
    const httpServer = app.listen(PORT, () => {
      startupLock?.release();
      origLog(`🚀 Server running at http://localhost:${PORT}`);
      if (LAUNCH_MODE === 'web' && OPEN_FACEBOOK_ON_WEB_START) {
        initBrowser().catch(e => origLog("⚠️ Browser auto-launch failed:", e.message));
      } else if (LAUNCH_MODE === 'web') {
        origLog('🌐 Web Mode active — local control page launch requested; Facebook browser launch skipped.');
      } else {
        origLog('🖥️ Desktop Mode active — global browser launch deferred.');
        void loadDeferredLarkRuntime();
      }
    });
    httpServer.requestTimeout = HTTP_REQUEST_TIMEOUT_MS;
    httpServer.timeout = HTTP_REQUEST_TIMEOUT_MS;
  } catch (error) {
    startupLock?.release();
    const runtimeLabel = LOCAL_DATABASE_ONLY
      ? 'Local database runtime failed to initialize:'
      : 'Lark Base primary runtime failed to initialize:';
    origLog(`❌ ${runtimeLabel}`, error.message);
    process.exitCode = 1;
  }
}

void startServer();
