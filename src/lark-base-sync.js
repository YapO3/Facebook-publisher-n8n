const fs = require('fs');
const path = require('path');
const { exec, execFile } = require('child_process');
const { loadLarkBaseConfig, resolveLarkChannelEnvironment } = require('./lark-base-config');

// [RULE: lark-base.sync]

const SENSITIVE_KEY_PATTERN = /pass(word)?|email|token|secret|cookie|credential|otp|profile(path)?|currentport|refresh|access/i;
const TABLE_SPECS = Object.freeze([
  {
    scope: 'publishingWork', configKey: 'draft', recordKey: 'drafts', keyField: 'draft_id', label: 'Draft',
    fields: ['draft_id', 'title', 'mode', 'description', 'image', 'listing type', 'price', 'brand', 'model', 'year', 'mileage', 'location', 'upload_date', 'status'],
    writeFields: ['draft_id', 'title', 'mode', 'description', 'listing type', 'price', 'brand', 'model', 'year', 'mileage', 'location', 'upload_date', 'status'],
    attachmentField: 'image',
    allowDuplicateKeys: true,
  },
  {
    scope: 'publishingWork', configKey: 'schedule', recordKey: 'schedules', keyField: 'title', label: 'Schedule',
    fields: ['title', 'account', 'groups', 'schedule'],
    allowDuplicateKeys: true,
  },
  {
    scope: 'groups', configKey: 'groups', recordKey: 'groups', keyField: 'group name', label: 'Groups',
    fields: ['group name', 'group URL', 'account', 'groups list', 'linked account name', 'status', 'members', 'private', 'type'],
    writeFields: ['group name', 'group URL', 'account', 'groups list', 'linked account name', 'status', 'type'],
    allowDuplicateKeys: true,
  },
  {
    scope: 'accounts', configKey: 'account', recordKey: 'accounts', keyField: 'fb account', label: 'Account',
    fields: ['fb account', 'password', 'notes', 'proxy agent', '2fa passkey', 'cookie'],
    writeFields: ['fb account', 'notes', 'proxy agent'],
  },
  {
    scope: 'history', configKey: 'history', recordKey: 'history', keyField: 'title', label: 'History', hasLastSynced: false,
    fields: ['title', 'mode', 'account', 'groups', 'status', 'message', 'description', 'image', 'listing type', 'price', 'location', 'published at', 'error'],
    writeFields: ['title', 'mode', 'account', 'groups', 'status', 'message', 'description', 'listing type', 'price', 'location', 'published at', 'error'],
    attachmentField: 'image',
    allowDuplicateKeys: true,
  },
]);

const SCOPE_ALIASES = Object.freeze({
  group: 'groups',
  groups: 'groups',
  account: 'accounts',
  accounts: 'accounts',
  work: 'publishingWork',
  publishing: 'publishingWork',
  publishingwork: 'publishingWork',
  history: 'history',
  draft: 'publishingWork',
  drafts: 'publishingWork',
  schedule: 'publishingWork',
  schedules: 'publishingWork',
});

function isSensitiveKey(key) {
  return SENSITIVE_KEY_PATTERN.test(String(key || ''));
}

function redactSensitiveValue(value) {
  if (Array.isArray(value)) return value.map(redactSensitiveValue);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !isSensitiveKey(key))
      .map(([key, child]) => [key, redactSensitiveValue(child)])
  );
}

function safeJsonText(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'string') {
    try {
      return JSON.stringify(redactSensitiveValue(JSON.parse(value)));
    } catch (error) {
      return value;
    }
  }
  return JSON.stringify(redactSensitiveValue(value));
}

function safeText(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'object') return safeJsonText(value);
  return String(value);
}

function displayOrderValue(value) {
  if (value === undefined || value === null || String(value).trim() === '') return null;
  const order = Number(value);
  return Number.isFinite(order) ? order : null;
}

function normalizeDirectoryStatus(value, fallback = 'Active') {
  const normalized = String(value || '').trim().toLowerCase();
  return normalized === 'inactive' ? 'Inactive' : normalized === 'deleted' ? 'Deleted' : normalized === 'active' ? 'Active' : fallback;
}

function parseDateValue(value) {
  if (typeof value === 'number') return new Date(value < 1e12 ? value * 1000 : value);
  const text = String(value ?? '').trim();
  const localMatch = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:,\s*|\s+)(\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?\s*(am|pm)?$/i);
  if (localMatch) {
    const [, dayText, monthText, yearText, hourText, minuteText, secondText = '0', millisecondText = '0', period] = localMatch;
    const year = Number(yearText);
    const month = Number(monthText);
    const day = Number(dayText);
    let hour = Number(hourText);
    const minute = Number(minuteText);
    const second = Number(secondText);
    const millisecond = Number(millisecondText.padEnd(3, '0'));
    const calendarCheck = new Date(Date.UTC(year, month - 1, day));
    if (calendarCheck.getUTCFullYear() !== year || calendarCheck.getUTCMonth() !== month - 1 || calendarCheck.getUTCDate() !== day || minute > 59 || second > 59 || millisecond > 999) return new Date(NaN);
    if (period) {
      if (hour < 1 || hour > 12) return new Date(NaN);
      hour = hour % 12 + (period.toLowerCase() === 'pm' ? 12 : 0);
    } else if (hour > 23) {
      return new Date(NaN);
    }
    return new Date(`${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')}.${String(millisecond).padStart(3, '0')}+08:00`);
  }
  return new Date(text);
}

function dateCell(value) {
  if (value === undefined || value === null || value === '') return null;
  const date = parseDateValue(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kuala_Lumpur',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const mapped = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${mapped.year}-${mapped.month}-${mapped.day} ${mapped.hour}:${mapped.minute}`;
}

function compactRecord(record) {
  return Object.fromEntries(Object.entries(record).filter(([, value]) => value !== undefined && value !== null && value !== ''));
}

function sanitizeRecordForUpload(record) {
  const allowedFields = arguments.length > 1 && Array.isArray(arguments[1]) ? new Set(arguments[1]) : null;
  const source = record && typeof record === 'object' ? record : {};
  const keys = allowedFields ? [...allowedFields] : Object.keys(source);
  return Object.fromEntries(keys
    .filter(key => ((key === 'Email' || (key === 'Password' && allowedFields?.has('Password')) || !isSensitiveKey(key))) && (!allowedFields || allowedFields.has(key)))
    .map(key => {
      const value = source[key];
      if (Array.isArray(value)) return [key, value];
      if (value === undefined || value === null || value === '') return [key, ''];
      return [key, typeof value === 'object' ? safeJsonText(value) : value];
    }));
}

function normalizeMotorPart(value) {
  return String(value || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function motorBusinessKey(brand, model, color) {
  return `motor:${normalizeMotorPart(brand)}|${normalizeMotorPart(model)}|${normalizeMotorPart(color)}`;
}

function readJson(baseDir, relativePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(path.join(baseDir, relativePath), 'utf8'));
  } catch (error) {
    return fallback;
  }
}

function parseSnapshot(value) {
  try {
    const parsed = JSON.parse(value || '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (error) {
    return {};
  }
}

function accountLabel(value) {
  const parsed = typeof value === 'string' ? parseSnapshot(value) : value;
  if (parsed && typeof parsed === 'object') {
    const label = [parsed.name, parsed.fbName].filter(Boolean).map(String).join(' / ');
    if (label) return label;
  }
  return safeText(value);
}

function accountIdValue(value) {
  const parsed = typeof value === 'string' ? parseSnapshot(value) : value;
  return parsed && parsed.id !== undefined && parsed.id !== null ? String(parsed.id) : null;
}

function parseArrayValue(value) {
  if (Array.isArray(value)) return value;
  if (value === undefined || value === null || value === '') return [];
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      return value.split(/\r?\n/).map(item => item.trim()).filter(Boolean);
    }
  }
  return [];
}

function readableList(values, property) {
  return parseArrayValue(values).map(value => {
    if (value && typeof value === 'object') return String(value[property] ?? '').trim();
    return String(value ?? '').trim();
  }).filter(Boolean);
}

function imageReferences(images) {
  return parseArrayValue(images).map(value => String(value ?? '').trim()).filter(Boolean);
}

function groupReferences(groups) {
  return parseArrayValue(groups).filter(group => group && typeof group === 'object');
}

function normalizedGroups(groups) {
  const refs = groupReferences(groups);
  return {
    'Group IDs': refs.map(group => group.id).filter(value => value !== undefined && value !== null).map(String).join('\n'),
    'Facebook Group IDs': refs.map(group => group.gid).filter(value => value !== undefined && value !== null).map(String).join('\n'),
    'Group Names': refs.map(group => group.name).filter(Boolean).map(String).join('\n'),
    'Group URLs': refs.map(group => group.url).filter(Boolean).map(String).join('\n'),
    'Group Section IDs': refs.map(group => group.sectionId).filter(value => value !== undefined && value !== null).map(String).join('\n'),
    'Group Folder IDs': refs.map(group => group.folderId).filter(value => value !== undefined && value !== null).map(String).join('\n'),
    'Group Placements': refs.map(group => group.placement).filter(Boolean).map(String).join('\n'),
  };
}

function normalizedExtra(extra) {
  const source = extra && typeof extra === 'object' && !Array.isArray(extra) ? extra : {};
  return {
    'Listing Type': source.listingType,
    'Vehicle Type': source.vehicleType,
    Year: source.year,
    Make: source.make,
    Model: source.model,
    Mileage: source.mileage,
    'Fuel Type': source.fuelType,
    Transmission: source.transmission,
    Price: source.price,
    Location: source.location,
    Description: source.description,
    'Promote After Publish': source.promote === undefined ? false : Boolean(source.promote),
  };
}

function normalizedMedia(images) {
  const refs = imageReferences(images);
  return {
    'Image Names': refs.join('\n'),
    __attachmentRefs: refs,
  };
}

function normalizedPublishingFields({ images = [], groups = [], extra = {} } = {}) {
  return {
    ...normalizedMedia(images),
    ...normalizedGroups(groups),
    ...normalizedExtra(extra),
  };
}

function buildLocalRecords({ baseDir, db, dataProvider = () => null, now = new Date() }) {
  const provided = dataProvider?.() || {};
  const accounts = Array.isArray(provided.accounts) ? provided.accounts : readJson(baseDir, path.join('data', 'accounts.json'), []);
  const groups = Array.isArray(provided.groups) ? provided.groups : readJson(baseDir, path.join('data', 'groups.json'), []);
  const accountRegistry = Array.isArray(provided.accountRegistry) ? provided.accountRegistry : accounts;
  const accountNameById = new Map(accountRegistry.map(account => [String(account.id), account.email || account.fbName || account.name || '']));
  const drafts = db.prepare('SELECT * FROM drafts ORDER BY id ASC').all();
  const schedules = db.prepare('SELECT * FROM schedules ORDER BY id ASC').all();
  const history = db.prepare('SELECT * FROM history ORDER BY id ASC').all();
  // [RULE: drafts.social-mode]
  const normalizeMode = value => { const mode = String(value || '').trim().toLowerCase(); return mode === 'marketplace' ? 'marketplace' : mode === 'social' ? 'social' : 'groups'; };
  const numberValue = value => {
    if (value === undefined || value === null || value === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  };
  const groupRefsText = value => parseArrayValue(value)
    .map(item => item && typeof item === 'object' ? (item.name || item.url || '') : item)
    .map(item => String(item || '').trim())
    .filter(Boolean)
    .join('\n');
  const accountNamesText = value => readableList(value)
    .map(accountId => accountNameById.get(accountId) || accountId)
    .filter(Boolean)
    .join('\n');
  const extraValue = (extra, key, fallback = null) => extra && extra[key] !== undefined && extra[key] !== '' ? extra[key] : fallback;
  const allowedHistoryStatuses = new Set(['posted', 'partial', 'failed', 'checkpoint', 'test-filled', 'stopped']);

  const draftRecords = drafts.map(draft => {
    const extra = parseSnapshot(draft.extra);
    const mode = normalizeMode(draft.mode);
    return compactRecord({
      draft_id: safeText(draft.id),
      title: safeText(draft.name || `${mode} draft ${draft.id}`),
      mode: [mode],
      description: safeText(mode === 'marketplace' ? extraValue(extra, 'description', draft.message) : draft.message),
      ...normalizedMedia(draft.images),
      'listing type': safeText(extraValue(extra, 'listingType')),
      price: numberValue(extraValue(extra, 'price')),
      brand: safeText(extraValue(extra, 'make', extraValue(extra, 'brand'))),
      model: safeText(extraValue(extra, 'model')),
      year: numberValue(extraValue(extra, 'year')),
      mileage: numberValue(extraValue(extra, 'mileage')),
      location: safeText(extraValue(extra, 'location')),
      upload_date: dateCell(draft.savedAt || draft.createdAt),
      status: [String(draft.status || 'Active').trim().toLowerCase() === 'deleted' ? 'Deleted' : 'Active'],
    });
  });

  const scheduleRecords = schedules.map(schedule => {
    const snapshot = parseSnapshot(schedule.snapshot);
    return compactRecord({
      title: safeText(snapshot.name || `Schedule ${schedule.id}`),
      account: safeText(accountLabel(snapshot.account)),
      groups: safeText(groupRefsText(snapshot.groups)),
      schedule: dateCell(schedule.runAt),
    });
  });

  const groupRecords = groups.map(group => compactRecord({
    'group name': safeText(group.name),
    'group URL': safeText(group.url),
    account: safeText(readableList(group.accounts).join('\n')),
    'groups list': safeText(group.name),
    'linked account name': safeText(accountNamesText(group.accounts)),
    // Local Group Directory data does not prove Facebook membership.
    status: ['no join'],
    type: 'group',
  }));

  const accountRecords = accountRegistry.map(account => compactRecord({
    'fb account': safeText(account.email || account.fbName || account.name),
    notes: safeText(account.notes),
    'proxy agent': safeText(account.proxy || account.proxyAgent),
  }));

  const historyRecords = history.map(row => {
    const extra = parseSnapshot(row.extra);
    const mode = normalizeMode(row.mode);
    const status = String(row.status || '').trim().toLowerCase();
    return compactRecord({
      title: safeText(row.name),
      mode: [mode],
      account: safeText(row.account),
      groups: safeText(groupRefsText(row.groups)),
      status: allowedHistoryStatuses.has(status) ? [status] : null,
      message: safeText(['groups', 'social'].includes(mode) ? row.message : null),
      description: safeText(mode === 'marketplace' ? extraValue(extra, 'description', row.message) : null),
      ...normalizedMedia(row.images),
      'listing type': safeText(extraValue(extra, 'listingType')),
      price: numberValue(extraValue(extra, 'price')),
      location: safeText(extraValue(extra, 'location')),
      'published at': dateCell(row.at),
      error: safeText(row.error),
    });
  });

  return { drafts: draftRecords, schedules: scheduleRecords, groups: groupRecords, accounts: accountRecords, history: historyRecords };
}

function normalizeScopes(scopes) {
  if (scopes === undefined || scopes === null || (Array.isArray(scopes) && scopes.length === 0)) {
    return [...new Set(TABLE_SPECS.map(spec => spec.scope))];
  }
  if (!Array.isArray(scopes)) throw new Error('scopes must be an array');
  const normalized = [...new Set(scopes.map(scope => SCOPE_ALIASES[String(scope || '').trim().toLowerCase()]).filter(Boolean))];
  if (!normalized.length || normalized.length !== new Set(scopes).size) throw new Error('scopes contains an unsupported value');
  return normalized;
}

function parseCliOutput(stdout) {
  const text = String(stdout || '').trim();
  if (!text) throw new Error('lark-cli returned no JSON output');
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error('lark-cli returned invalid JSON output');
  }
}

function cliErrorFrom(error, stdout, stderr) {
  const parsed = [stdout, stderr].map(value => {
    try { return parseCliOutput(value); } catch (parseError) { return null; }
  }).find(value => value && typeof value === 'object');
  const message = parsed?.error?.message || String(stderr || '').trim() || error?.message || 'lark-cli command failed';
  const wrapped = new Error(message.slice(0, 500));
  wrapped.code = error?.code || parsed?.error?.code || 'LARK_CLI_ERROR';
  return wrapped;
}

function quoteWindowsShellArg(value) {
  const text = String(value);
  if (/^[A-Za-z0-9_./:=@+,-]+$/.test(text)) return text;
  return `"${text.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/g, '$1$1')}"`;
}

function createLarkBaseSync({ baseDir = process.cwd(), db, dbProvider, dataProvider, config, execFileImpl = execFile, execImpl = exec } = {}) {
  if ((!db && !dbProvider) || (db && typeof db.prepare !== 'function') || (dbProvider && typeof dbProvider !== 'function')) throw new Error('A readonly-capable local database handle is required');
  const suppliedConfig = config || null;
  let resolvedConfig = suppliedConfig || loadLarkBaseConfig({ baseDir });
  const getDb = () => dbProvider ? dbProvider() : db;
  let syncInFlight = null;
  let autoTimer = null;
  let retryTimer = null;
  let autoRunning = false;
  const pendingScopes = new Set();
  let lastAutoSync = null;
  let lastAutoError = null;
  let lastAutoReason = '';
  let userAuthorizationPromise = null;

  const wait = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

  function reloadConfig() {
    if (!suppliedConfig) {
      resolvedConfig = loadLarkBaseConfig({ baseDir });
      userAuthorizationPromise = null;
    }
    return { ...resolvedConfig, tables: { ...(resolvedConfig.tables || {}) } };
  }

  function runCli(args) {
    return new Promise((resolve, reject) => {
      const isWindows = process.platform === 'win32';
      const command = [resolvedConfig.cliPath, ...args].map(quoteWindowsShellArg).join(' ');
      const callback = (error, stdout, stderr) => {
        let parsed;
        try { parsed = parseCliOutput(stdout); } catch (parseError) {
          if (error) return reject(cliErrorFrom(error, stdout, stderr));
          return reject(parseError);
        }
        if (error || parsed?.ok === false) return reject(cliErrorFrom(error, stdout, stderr));
        resolve(parsed);
      };
      const commandOptions = {
        cwd: baseDir,
        encoding: 'utf8',
        timeout: resolvedConfig.timeoutMs,
        windowsHide: true,
        maxBuffer: 16 * 1024 * 1024,
        env: {
          ...process.env,
          ...resolveLarkChannelEnvironment({ env: {
            ...process.env,
            ...(resolvedConfig.larkChannel || {}),
            LARK_CHANNEL_PROFILE: resolvedConfig.larkChannelProfile || process.env.LARK_CHANNEL_PROFILE,
            LARK_CHANNEL_HOME: resolvedConfig.larkChannelHome || process.env.LARK_CHANNEL_HOME,
            LARKSUITE_CLI_CONFIG_DIR: resolvedConfig.larkCliConfigDir || process.env.LARKSUITE_CLI_CONFIG_DIR,
            LARK_CHANNEL_CONFIG: resolvedConfig.cliConfigPath || process.env.LARK_CHANNEL_CONFIG,
          } }),
        },
      };
      if (isWindows) execImpl(command, commandOptions, callback);
      else execFileImpl(resolvedConfig.cliPath, args, commandOptions, callback);
    });
  }

  function ensureConfigured() {
    if (!resolvedConfig.enabled) throw new Error('Lark Base sync is disabled');
    if (!resolvedConfig.baseToken) throw new Error('Lark Base token is not configured');
    for (const spec of TABLE_SPECS) {
      if (!resolvedConfig.tables[spec.configKey]) throw new Error(`${spec.label} table is not configured`);
    }
  }

  function verifyUserAuthorization() {
    if (!userAuthorizationPromise) {
      userAuthorizationPromise = (async () => {
        let lastError = null;
        for (let attempt = 1; attempt <= 3; attempt += 1) {
          try {
            const result = await runCli(['auth', 'status', '--json', '--verify']);
            const user = result?.identities?.user;
            if (!user || user.status !== 'ready' || !['valid', 'ready'].includes(String(user.tokenStatus || '').toLowerCase())) {
              throw new Error(`Lark user authorization is not ready (${user?.status || 'missing'}).`);
            }
            return result;
          } catch (error) {
            lastError = error;
            if (attempt < 3) await wait(750);
          }
        }
        throw lastError || new Error('Lark user authorization is not ready (unknown).');
      })().catch(error => {
        userAuthorizationPromise = null;
        throw error;
      });
    }
    return userAuthorizationPromise;
  }

  async function status() {
    if (!resolvedConfig.enabled) return { status: 'disabled', enabled: false, autoSync: getAutoSyncState() };
    if (!resolvedConfig.baseToken) return { status: 'not_configured', enabled: false, error: 'Lark Base token is not configured', autoSync: getAutoSyncState() };
    try {
      await verifyUserAuthorization();
      const result = await runCli(['base', '+base-get', '--base-token', resolvedConfig.baseToken, '--as', resolvedConfig.as, '--format', 'json']);
      const base = result?.data?.base;
      if (!base) throw new Error('Lark Base response did not include base metadata');
      return {
        status: 'connected',
        enabled: true,
        identity: result.identity || resolvedConfig.as,
        name: base.name,
        revision: base.revision,
        timezone: base.time_zone,
        configuredTables: TABLE_SPECS.map(spec => ({ scope: spec.scope, name: spec.label })),
        autoSync: getAutoSyncState(),
      };
    } catch (error) {
      return { status: 'unavailable', enabled: true, error: error.message, autoSync: getAutoSyncState() };
    }
  }

  function relativePath(filePath) {
    const relative = path.relative(baseDir, filePath).replace(/\\/g, '/');
    if (!relative || relative.startsWith('../') || path.isAbsolute(relative)) throw new Error('Unsafe Lark sync artifact path');
    return relative;
  }

  async function readExistingKeys(spec, runDir, options = {}) {
    const artifactName = String(options.artifactName || `${spec.scope}-${spec.configKey}-existing`).replace(/[^A-Za-z0-9_-]/g, '-');
    const outputPath = path.join(runDir, `${artifactName}.ndjson`);
    const queryArgs = [];
    if (options.filterJson) queryArgs.push('--filter-json', typeof options.filterJson === 'string' ? options.filterJson : JSON.stringify(options.filterJson));
    if (options.sortJson) queryArgs.push('--sort-json', typeof options.sortJson === 'string' ? options.sortJson : JSON.stringify(options.sortJson));
    if (Number.isInteger(options.limit) && options.limit > 0) queryArgs.push('--limit', String(options.limit));
    let result;
    try {
      result = await runCli([
        'base', '+record-list', '--base-token', resolvedConfig.baseToken, '--table-id', resolvedConfig.tables[spec.configKey],
        ...(spec.readFields || spec.fields).flatMap(field => ['--field-id', field]), ...queryArgs,
        '--as', resolvedConfig.as, '--format', 'ndjson', '--output', relativePath(outputPath), '--overwrite'
      ]);
    } catch (error) {
      throw new Error(`${spec.label} record-list failed: ${error.message}`);
    }
    const records = fs.readFileSync(outputPath, 'utf8').split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
    const byKey = new Map();
    const byKeyAll = new Map();
    let duplicateKeys = 0;
    for (const record of records) {
      const key = String(record[spec.keyField] || '').trim();
      if (!key) continue;
      const entries = byKeyAll.get(key) || [];
      if (entries.length) duplicateKeys += 1;
      const entry = { recordId: record.record_id, record };
      entries.push(entry);
      byKeyAll.set(key, entries);
      if (!byKey.has(key)) byKey.set(key, entry);
    }
    return { byKey, byKeyAll, records, existingCount: records.length, duplicateKeys, manifest: result };
  }

  async function writeBatch(spec, runDir, index, type, payload) {
    const filename = path.join(runDir, `${spec.scope}-${type}-${String(index).padStart(3, '0')}.json`);
    fs.writeFileSync(filename, JSON.stringify(payload));
    try {
      return await runCli([
        'base', type === 'create' ? '+record-batch-create' : '+record-batch-update',
        '--base-token', resolvedConfig.baseToken, '--table-id', resolvedConfig.tables[spec.configKey],
        '--json', `@${relativePath(filename)}`, '--as', resolvedConfig.as, '--format', 'json'
      ]);
    } catch (error) {
      const itemCount = type === 'create' ? payload.create_records?.length : Object.keys(payload.update_records || {}).length;
      const artifactHint = process.env.LARK_BASE_KEEP_SYNC_ARTIFACTS === '1' ? ` [artifact: ${relativePath(filename)}]` : '';
      throw new Error(`${spec.label} ${type} batch ${index} failed (${itemCount} records): ${error.message}${artifactHint}`);
    }
  }

  function safeAttachmentFile(baseDir, reference) {
    const value = String(reference || '').trim().replace(/\\/g, '/');
    if (!value || value.startsWith('/') || /^[A-Za-z]:\//.test(value)) return null;
    const parts = value.split('/').filter(Boolean);
    if (!parts.length || parts.includes('..')) return null;
    const candidates = [path.resolve(baseDir, 'uploads', ...parts)];
    if (parts[0] !== 'tmp') candidates.push(path.resolve(baseDir, 'uploads', 'tmp', ...parts));
    return candidates.find(candidate => {
      const relative = path.relative(path.resolve(baseDir, 'uploads'), candidate);
      return relative && !relative.startsWith('..') && !path.isAbsolute(relative) && fs.existsSync(candidate);
    }) || null;
  }

  function attachmentNames(record, field) {
    return new Set((Array.isArray(record?.[field]) ? record[field] : [])
      .map(item => item && typeof item === 'object' ? item.name : '')
      .filter(Boolean)
      .map(String));
  }

  function localUploadForName(name) {
    const target = path.basename(String(name || '').trim());
    if (!target || target === '.' || target === '..') return null;
    const direct = path.join(baseDir, 'uploads', target);
    if (fs.existsSync(direct)) return direct;
    const temporary = path.join(baseDir, 'uploads', 'tmp', target);
    return fs.existsSync(temporary) ? temporary : null;
  }

  async function hydrateRemoteAttachments(spec, records, runDir) {
    if (!spec.attachmentField || !Array.isArray(records)) return { downloaded: 0, skipped: 0, failed: [] };
    const summary = { downloaded: 0, skipped: 0, failed: [] };
    const outputDir = fs.mkdtempSync(path.join(runDir, 'attachments-'));
    for (const record of records) {
      const attachments = Array.isArray(record?.[spec.attachmentField]) ? record[spec.attachmentField] : [];
      for (const attachment of attachments) {
        const name = path.basename(String(attachment?.name || '').trim());
        const fileToken = String(attachment?.file_token || '').trim();
        if (!name || !fileToken) continue;
        if (localUploadForName(name)) { summary.skipped += 1; continue; }
        try {
          const result = await runCli([
            'base', '+record-download-attachment', '--base-token', resolvedConfig.baseToken,
            '--table-id', resolvedConfig.tables[spec.configKey], '--record-id', record.record_id,
            '--file-token', fileToken, '--output', relativePath(outputDir), '--as', resolvedConfig.as, '--format', 'json'
          ]);
          const downloaded = result?.data?.downloaded?.find(item => item.file_token === fileToken)?.saved_path;
          if (!downloaded || !fs.existsSync(downloaded)) throw new Error('Attachment download returned no local file');
          fs.copyFileSync(downloaded, path.join(baseDir, 'uploads', name));
          summary.downloaded += 1;
        } catch (error) {
          summary.failed.push({ recordId: record.record_id, name, error: error.message });
        }
      }
    }
    return summary;
  }

  async function syncAttachments(spec, records, existing, runDir, dryRun) {
    const summary = { candidates: 0, uploaded: 0, missing: [], skippedExisting: 0 };
    if (!spec.attachmentField) return summary;
    const occurrenceByKey = new Map();
    for (const input of records) {
      const key = String(input[spec.keyField] || '').trim();
      const occurrence = occurrenceByKey.get(key) || 0;
      occurrenceByKey.set(key, occurrence + 1);
      const refs = Array.isArray(input.__attachmentRefs) ? input.__attachmentRefs : [];
      if (!refs.length) continue;
      const target = spec.allowDuplicateKeys
        ? existing.byKeyAll.get(key)?.[occurrence]
        : existing.byKey.get(key);
      if (!target) continue;
      const remoteNames = attachmentNames(target.record, spec.attachmentField);
      const files = [];
      for (const ref of refs) {
        summary.candidates += 1;
        const file = safeAttachmentFile(baseDir, ref);
        if (!file) {
          summary.missing.push(ref);
          continue;
        }
        const name = path.basename(file);
        if (remoteNames.has(name)) {
          summary.skippedExisting += 1;
          continue;
        }
        files.push(path.relative(baseDir, file).replace(/\\/g, '/'));
        remoteNames.add(name);
      }
      if (dryRun || !files.length) continue;
      for (const file of files) {
        const args = [
          'base', '+record-upload-attachment', '--base-token', resolvedConfig.baseToken,
          '--table-id', resolvedConfig.tables[spec.configKey], '--record-id', target.recordId,
          '--field-id', spec.attachmentField, '--as', resolvedConfig.as, '--format', 'json',
          '--file', file,
        ];
        await runCli(args);
        summary.uploaded += 1;
      }
    }
    return summary;
  }

  async function syncTable(spec, records, runDir, dryRun, { skipAttachments = false } = {}) {
    const existing = await readExistingKeys(spec, runDir);
    const creates = [];
    const updates = [];
    let skipped = 0;
    const localKeys = new Set();
    const occurrenceByKey = new Map();
    for (const input of records) {
      const record = sanitizeRecordForUpload(input, spec.writeFields || spec.fields);
      if (spec.attachmentField) delete record[spec.attachmentField];
      const key = String(record[spec.keyField] || '').trim();
      if (!key) { skipped += 1; continue; }
      const occurrence = occurrenceByKey.get(key) || 0;
      occurrenceByKey.set(key, occurrence + 1);
      if (!spec.allowDuplicateKeys && localKeys.has(key)) { skipped += 1; continue; }
      localKeys.add(key);
      const existingId = spec.allowDuplicateKeys
        ? existing.byKeyAll.get(key)?.[occurrence]
        : existing.byKey.get(key);
      if (existingId && !recordsEqual(record, existingId.record)) {
        updates.push([existingId.recordId, withSyncMetadata(spec, record)]);
      } else if (!existingId) {
        creates.push(withSyncMetadata(spec, record));
      }
    }
    if (!dryRun) {
      for (let i = 0; i < updates.length; i += 25) {
        const updateRecords = Object.fromEntries(updates.slice(i, i + 25));
        await writeBatch(spec, runDir, Math.floor(i / 25) + 1, 'update', { update_records: updateRecords });
      }
      for (let i = 0; i < creates.length; i += 25) {
        await writeBatch(spec, runDir, Math.floor(i / 25) + 1, 'create', { create_records: creates.slice(i, i + 25) });
      }
    }
    let verification = { verified: true, mismatches: [] };
    if (!dryRun && (updates.length || creates.length)) {
      const expected = [];
      const expectedOccurrences = new Map();
      for (const [, record] of updates) {
        const key = String(record[spec.keyField]);
        const occurrence = expectedOccurrences.get(key) || 0;
        expectedOccurrences.set(key, occurrence + 1);
        expected.push({ key, occurrence, record });
      }
      for (const record of creates) {
        const key = String(record[spec.keyField]);
        const occurrence = expectedOccurrences.get(key) || 0;
        expectedOccurrences.set(key, occurrence + 1);
        expected.push({ key, occurrence, record });
      }
      for (let attempt = 1; attempt <= 3; attempt += 1) {
        if (attempt > 1) await wait(500);
        const verifiedExisting = await readExistingKeys(spec, runDir, { artifactName: `${spec.scope}-verify-${attempt}` });
        let mismatches;
        if (spec.allowDuplicateKeys) {
          const available = new Map();
          for (const item of verifiedExisting.records) {
            const signature = recordSignature(spec, item);
            available.set(signature, (available.get(signature) || 0) + 1);
          }
          mismatches = expected.filter(item => {
            const signature = recordSignature(spec, item.record);
            const count = available.get(signature) || 0;
            if (count > 0) {
              available.set(signature, count - 1);
              return false;
            }
            return true;
          }).map(item => `${item.key}#${item.occurrence + 1}`);
        } else {
          mismatches = expected
            .filter(item => !verifiedExisting.byKeyAll.get(item.key)?.[item.occurrence] || !recordsEqual(item.record, verifiedExisting.byKeyAll.get(item.key)[item.occurrence].record))
            .map(item => `${item.key}#${item.occurrence + 1}`);
        }
        if (!mismatches.length) {
          verification = { verified: true, mismatches: [] };
          break;
        }
        verification = { verified: false, mismatches };
      }
      if (!verification.verified) {
        throw new Error(`${spec.label} upload read-back mismatch for ${verification.mismatches.slice(0, 10).join(', ')}`);
      }
    }
    const attachmentExisting = (!dryRun && (updates.length || creates.length))
      ? await readExistingKeys(spec, runDir)
      : existing;
    const attachments = skipAttachments
      ? { candidates: 0, uploaded: 0, missing: [], skippedExisting: 0, skippedByOption: true }
      : await syncAttachments(spec, records, attachmentExisting, runDir, dryRun);
    return {
      scope: spec.scope,
      table: spec.label,
      existing: existing.existingCount,
      local: records.length,
      created: creates.length,
      updated: updates.length,
      skipped,
      duplicateExistingKeys: existing.duplicateKeys,
      verification,
      attachments,
      dryRun,
    };
  }

  function canonicalCell(field, value) {
    if (value === undefined || value === null || value === '') return '';
    if (/At$|Checked$|Synced$|schedule$|published at$/i.test(field)) return dateCell(value) || String(value);
    if (/url$/i.test(field)) {
      const url = String(value).match(/^\[[^\]]*\]\((.+)\)$/);
      return (url ? url[1] : String(value)).trim().replace(/\/$/, '').toLowerCase();
    }
    if (Array.isArray(value)) return JSON.stringify(value.map(item => String(item)));
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
  }

  function recordsEqual(local, remote) {
    return Object.keys(local)
      .filter(field => field !== 'Last Synced')
      .every(field => canonicalCell(field, local[field]) === canonicalCell(field, remote?.[field]));
  }

  function recordSignature(spec, record) {
    return (spec.writeFields || spec.fields)
      .map(field => `${field}=${canonicalCell(field, record?.[field])}`)
      .join('\u001f');
  }

  function withSyncMetadata(spec, record) {
    return spec.hasLastSynced
      ? { ...record, 'Last Synced': dateCell(new Date()) }
      : record;
  }

  async function sync({ scopes, dryRun = false, skipAttachments = false } = {}) {
    ensureConfigured();
    const selectedScopes = normalizeScopes(scopes);
    const connection = await status();
    if (connection.status !== 'connected') throw new Error(connection.error || `Lark Base is ${connection.status}`);
    const workDir = path.join(baseDir, 'work');
    fs.mkdirSync(workDir, { recursive: true });
    const runDir = fs.mkdtempSync(path.join(workDir, 'lark-base-sync-'));
    try {
      const records = buildLocalRecords({ baseDir, db: getDb(), dataProvider });
      const results = [];
      const errors = [];
      for (const spec of TABLE_SPECS.filter(item => selectedScopes.includes(item.scope))) {
        try {
          results.push(await syncTable(spec, records[spec.recordKey], runDir, dryRun, { skipAttachments }));
        } catch (error) {
          errors.push({ scope: spec.scope, table: spec.label, error: error.message });
        }
      }
      return { success: errors.length === 0, dryRun, scopes: selectedScopes, results, errors };
    } finally {
      if (process.env.LARK_BASE_KEEP_SYNC_ARTIFACTS !== '1') fs.rmSync(runDir, { recursive: true, force: true });
    }
  }

  async function loadRemoteRecords(scopes, options = {}) {
    ensureConfigured();
    const selectedScopes = normalizeScopes(scopes);
    const connection = await status();
    if (connection.status !== 'connected') throw new Error(connection.error || `Lark Base is ${connection.status}`);
    const workDir = path.join(baseDir, 'work');
    fs.mkdirSync(workDir, { recursive: true });
    const runDir = fs.mkdtempSync(path.join(workDir, 'lark-base-read-'));
    try {
      const selectedSpecs = TABLE_SPECS.filter(item => selectedScopes.includes(item.scope));
      const loaded = await Promise.all(selectedSpecs.map(async spec => {
        const result = await readExistingKeys(spec, runDir);
        if (spec.attachmentField) await hydrateRemoteAttachments(spec, result.records, runDir);
        return [spec.recordKey, result.records];
      }));
      return Object.fromEntries(loaded);
    } finally {
      fs.rmSync(runDir, { recursive: true, force: true });
    }
  }

  function syncOnce(options) {
    if (!syncInFlight) {
      syncInFlight = sync(options).finally(() => { syncInFlight = null; });
    }
    return syncInFlight;
  }

  function getAutoSyncState() {
    return {
      enabled: resolvedConfig.enabled && resolvedConfig.autoSyncEnabled !== false,
      running: autoRunning,
      pendingScopes: [...pendingScopes],
      lastReason: lastAutoReason || null,
      lastSuccessAt: lastAutoSync,
      lastError: lastAutoError,
    };
  }

  function getRemotePullConfig() {
    return {
      enabled: resolvedConfig.enabled && resolvedConfig.remotePullEnabled !== false,
      intervalMs: resolvedConfig.remotePullIntervalMs,
    };
  }

  function armAutoTimer(delayMs) {
    clearTimeout(autoTimer);
    autoTimer = setTimeout(() => {
      autoTimer = null;
      flushAutoSync().catch(() => {});
    }, delayMs);
    if (autoTimer.unref) autoTimer.unref();
  }

  function queueAutoSync(scopes, reason = '') {
    if (!resolvedConfig.enabled || resolvedConfig.autoSyncEnabled === false) {
      return { queued: false, reason: 'disabled', state: getAutoSyncState() };
    }
    const selected = normalizeScopes(scopes);
    selected.forEach(scope => pendingScopes.add(scope));
    lastAutoReason = String(reason || '').slice(0, 120);
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    armAutoTimer(resolvedConfig.autoSyncDebounceMs);
    return { queued: true, scopes: selected, state: getAutoSyncState() };
  }

  async function flushAutoSync() {
    if (autoRunning) {
      if (pendingScopes.size) armAutoTimer(resolvedConfig.autoSyncDebounceMs);
      return { success: false, running: true, pendingScopes: [...pendingScopes] };
    }
    const scopes = [...pendingScopes];
    pendingScopes.clear();
    if (!scopes.length) return { success: true, scopes: [] };
    autoRunning = true;
    try {
      const result = await syncOnce({ scopes });
      if (!result.success) {
        const failedScopes = [...new Set(result.errors.map(item => item.scope).filter(Boolean))];
        const error = result.errors.map(item => `${item.scope}: ${item.error}`).join('; ') || 'Lark Base auto-sync failed';
        lastAutoError = error;
        failedScopes.forEach(scope => pendingScopes.add(scope));
        return { success: false, scopes: failedScopes, error, result };
      }
      lastAutoSync = new Date().toISOString();
      lastAutoError = null;
      return { success: true, scopes, result };
    } catch (error) {
      lastAutoError = error.message;
      scopes.forEach(scope => pendingScopes.add(scope));
      retryTimer = setTimeout(() => {
        retryTimer = null;
        flushAutoSync().catch(() => {});
      }, resolvedConfig.autoSyncRetryMs);
      if (retryTimer.unref) retryTimer.unref();
      return { success: false, scopes, error: error.message };
    } finally {
      autoRunning = false;
      if (pendingScopes.size && !retryTimer) armAutoTimer(resolvedConfig.autoSyncDebounceMs);
    }
  }

  return { status, sync: syncOnce, normalizeScopes, buildLocalRecords, loadRemoteRecords, queueAutoSync, flushAutoSync, reloadConfig, getAutoSyncState, getRemotePullConfig };
}

module.exports = {
  TABLE_SPECS,
  buildLocalRecords,
  createLarkBaseSync,
  dateCell,
  isSensitiveKey,
  motorBusinessKey,
  normalizeDirectoryStatus,
  normalizeScopes,
  redactSensitiveValue,
  sanitizeRecordForUpload,
  safeJsonText,
  quoteWindowsShellArg,
};
