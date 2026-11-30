const Database = require('better-sqlite3');

// [RULE: lark-base.primary-runtime]

function parseJson(value, fallback) {
  try {
    const parsed = JSON.parse(value || '');
    return parsed === undefined || parsed === null ? fallback : parsed;
  } catch (error) {
    return fallback;
  }
}

function statusValue(value) {
  return Array.isArray(value) ? text(value[0]) : text(value);
}

function directoryStatus(value) {
  const normalized = statusValue(value).trim().toLowerCase();
  return normalized === 'inactive' ? 'Inactive' : normalized === 'deleted' ? 'Deleted' : 'Active';
}

function numericId(value) {
  const parsed = Number(String(value ?? '').replace(/^(draft|schedule):/, ''));
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function epoch(value) {
  if (value === undefined || value === null || value === '') return null;
  const parsed = typeof value === 'number' ? value : Date.parse(String(value));
  return Number.isFinite(parsed) ? parsed : null;
}

function text(value) {
  return value === undefined || value === null ? '' : String(value);
}

function stableNumericId(value, prefix = 'record') {
  const direct = Number(String(value ?? '').replace(/^(draft|schedule|history):/i, ''));
  if (Number.isSafeInteger(direct) && direct > 0) return direct;
  const source = `${prefix}:${text(value)}`;
  let hash = 2166136261;
  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return 100000000 + (hash >>> 0) % 1900000000;
}

function stableStringId(prefix, value) {
  return `${prefix}-${stableNumericId(value, prefix)}`;
}

function displayOrderValue(value) {
  if (value === undefined || value === null || text(value).trim() === '') return null;
  const order = Number(value);
  return Number.isFinite(order) ? order : null;
}

function accountSnapshot(record) {
  const id = text(record['account id'] || record['Account ID']);
  const label = text(record.account || record.Account);
  return JSON.stringify({ id, name: label, fbName: '' });
}

function listField(record, field) {
  return text(record[field]).split(/\r?\n/).map(value => value.trim()).filter(Boolean);
}

function legacyArray(record, field) {
  return parseJson(record[field], []);
}

function normalizedImages(record) {
  const names = listField(record, 'Image Names');
  if (names.length) return names;
  const attachments = Array.isArray(record.image) ? record.image
    .map(item => item && typeof item === 'object' ? item.name : '')
    .filter(Boolean)
    .map(String) : [];
  return attachments;
}

function normalizedGroups(record) {
  if (record.groups !== undefined) return listField(record, 'groups').map(name => ({ id: '', gid: '', name, url: '', sectionId: null, folderId: null, placement: '' }));
  const names = listField(record, 'Group Names');
  const urls = listField(record, 'Group URLs');
  const ids = listField(record, 'Group IDs');
  const gids = listField(record, 'Facebook Group IDs');
  const sectionIds = listField(record, 'Group Section IDs');
  const folderIds = listField(record, 'Group Folder IDs');
  const placements = listField(record, 'Group Placements');
  const count = Math.max(names.length, urls.length, ids.length, gids.length, sectionIds.length, folderIds.length, placements.length);
  if (!count) return legacyArray(record, 'Group Refs JSON');
  return Array.from({ length: count }, (_, index) => ({
    id: ids[index] || '',
    gid: gids[index] || '',
    name: names[index] || '',
    url: urls[index] || '',
    sectionId: sectionIds[index] || null,
    folderId: folderIds[index] || null,
    placement: placements[index] || '',
  })).filter(group => group.id || group.gid || group.name || group.url);
}

function normalizedExtra(record) {
  const extra = {};
  let hasNormalizedValue = false;
  const fields = [
    ['listing type', 'listingType'], ['brand', 'make'], ['model', 'model'], ['year', 'year'],
    ['mileage', 'mileage'], ['price', 'price'], ['location', 'location'], ['description', 'description'],
  ];
  fields.forEach(([field, key]) => {
    const value = text(record[field]);
    if (value) {
      extra[key] = value;
      hasNormalizedValue = true;
    }
  });
  if (record['Promote After Publish'] === true || text(record['Promote After Publish']).toLowerCase() === 'true') {
    extra.promote = record['Promote After Publish'] === true || text(record['Promote After Publish']).toLowerCase() === 'true';
  }
  if (Object.keys(extra).length) hasNormalizedValue = true;
  if (hasNormalizedValue) return extra;
  return parseJson(record['Extra JSON'], {});
}

function snapshotFromRecord(record, draftId = null) {
  const legacy = parseJson(record['Snapshot JSON'], {});
  return {
    ...legacy,
    id: draftId || numericId(record.draft_id) || legacy.id || null,
    name: text(record.title || record['Draft Name']) || text(legacy.name),
    account: parseJson(accountSnapshot(record), null),
    message: text(record.message || record.Message) || text(legacy.message),
    messageHtml: text(record['Message HTML']) || text(legacy.messageHtml),
    images: normalizedImages(record),
    groups: normalizedGroups(record),
    mode: ['marketplace', 'social'].includes(text(record.mode || record.Mode || legacy.mode || 'group').toLowerCase()) ? text(record.mode || record.Mode || legacy.mode || 'group').toLowerCase() : 'group',
    savedAt: text(record.upload_date || legacy.savedAt),
    status: text(record.status || legacy.status || 'Active'),
    extra: normalizedExtra(record),
  };
}

function hydrateRuntimeDatabase(runtimeDb, remote, scopes = ['publishingWork', 'history', 'accounts']) {
  const selectedScopes = new Set(scopes);
  const insertDraft = runtimeDb.prepare(`INSERT OR REPLACE INTO drafts
    (id, savedAt, name, account, message, messageHtml, images, groups, mode, extra, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const insertSchedule = runtimeDb.prepare(`INSERT OR REPLACE INTO schedules
    (id, draftId, runAt, status, createdAt, snapshot, waitSec, recoveryState, recoveryAt, finishedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const insertHistory = runtimeDb.prepare(`INSERT OR REPLACE INTO history
    (id, at, source, mode, name, account, excerpt, message, images, extra, status, dryRun, waitSec, groups, error)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const insertTimeline = runtimeDb.prepare(`INSERT OR REPLACE INTO timeline
    (id, at, mode, name, excerpt, images, status, account)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  const insertPostState = runtimeDb.prepare(`INSERT OR REPLACE INTO account_post_state
    (accountId, lastPostAt) VALUES (?, ?)`);

  const drafts = Array.isArray(remote.drafts) ? remote.drafts : [];
  const schedules = Array.isArray(remote.schedules) ? remote.schedules : [];
  const history = Array.isArray(remote.history) ? remote.history : [];

  if (selectedScopes.has('publishingWork')) for (const record of drafts) {
    const id = stableNumericId(record.draft_id || record.record_id || record.title, 'draft');
    const snapshot = snapshotFromRecord(record);
    insertDraft.run(
      id,
      text(record.upload_date || snapshot.savedAt),
      text(record.title),
      snapshot.account ? JSON.stringify(snapshot.account) : '',
      ['group', 'social'].includes(snapshot.mode) ? text(record.description || record.message) : '',
      '',
      JSON.stringify(snapshot.images),
      JSON.stringify(snapshot.groups),
      snapshot.mode,
      JSON.stringify(snapshot.extra),
      String(snapshot.status || 'Active').toLowerCase() === 'deleted' ? 'Deleted' : 'Active'
    );
  }

  if (selectedScopes.has('publishingWork')) for (const record of schedules) {
    const id = stableNumericId(record.record_id || record.title, 'schedule');
    const snapshot = snapshotFromRecord(record);
    // The simplified Schedule schema has no status/draft ID. Treat imported
    // rows as stopped so a restart never replays an old Facebook action.
    insertSchedule.run(id, null, epoch(record.schedule), 'stopped', text(record.schedule), JSON.stringify(snapshot), null, '', null, null);
  }

  if (selectedScopes.has('history')) for (const record of history) {
    const id = stableNumericId(record.record_id || `${record.title}:${record['published at']}`, 'history');
    const at = text(record['published at']);
    const modeValue = text(record.mode).toLowerCase();
    const mode = ['marketplace', 'social'].includes(modeValue) ? modeValue : 'group';
    const excerpt = text(record.message || record.description).slice(0, 80);
    insertHistory.run(
      id,
      at,
      '',
      mode,
      text(record.title),
      text(record.account),
      excerpt,
      text(record.message),
      JSON.stringify(normalizedImages(record)),
      JSON.stringify(normalizedExtra(record)),
      text(record.status || 'posted'),
      0,
      0,
      JSON.stringify(normalizedGroups(record)),
      text(record.error)
    );
    insertTimeline.run(id, epoch(at) || Date.now(), mode, text(record.title), excerpt, JSON.stringify(normalizedImages(record)), text(record.status || 'posted'), text(record.account));
  }
  return runtimeDb;
}

function createRuntimeDatabase(localDb, remote) {
  const runtimeDb = new Database(':memory:');
  const schemas = localDb.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL ORDER BY name").all();
  for (const schema of schemas) runtimeDb.exec(schema.sql);
  return hydrateRuntimeDatabase(runtimeDb, remote);
}

function tableFromSql(sql) {
  const match = String(sql).match(/\b(?:FROM|INTO|UPDATE|TABLE)\s+[`"]?([A-Za-z_][A-Za-z0-9_]*)/i);
  return match ? match[1].toLowerCase() : '';
}

function scopeFromSql(sql) {
  const table = tableFromSql(sql);
  if (['drafts', 'schedules'].includes(table)) return 'publishingWork';
  if (['history', 'timeline'].includes(table)) return 'history';
  if (table === 'account_post_state') return 'accounts';
  return null;
}

function createWriteThroughDatabase(runtimeDb, onChange) {
  return new Proxy(runtimeDb, {
    get(target, property) {
      if (property !== 'prepare') {
        const value = Reflect.get(target, property, target);
        return typeof value === 'function' ? value.bind(target) : value;
      }
      return sql => {
        const statement = target.prepare(sql);
        const scope = scopeFromSql(sql);
        return new Proxy(statement, {
          get(inner, key) {
            if (key === 'run') {
              return (...args) => {
                const result = inner.run(...args);
                if (scope && result.changes) onChange(scope);
                return result;
              };
            }
            const value = Reflect.get(inner, key, inner);
            return typeof value === 'function' ? value.bind(inner) : value;
          },
        });
      };
    },
  });
}

function buildPrimaryData(remote) {
  const accountRows = (Array.isArray(remote.accounts) ? remote.accounts : [])
    .map(record => {
      const label = text(record['fb account']).trim();
      if (!label) return null;
      return { id: stableStringId('account', label.toLowerCase()), name: label, fbName: label, email: label.includes('@') ? label : '', password: '', status: 'Active' };
    })
    .filter(Boolean);
  const accountByLabel = new Map();
  accountRows.forEach(account => [account.id, account.name, account.fbName, account.email].filter(Boolean).forEach(key => accountByLabel.set(String(key).trim().toLowerCase(), account.id)));
  const groups = (Array.isArray(remote.groups) ? remote.groups : []).map(record => {
    const labels = listField(record, 'linked account name');
    if (!labels.length) labels.push(...listField(record, 'account'));
    const accounts = [...new Set(labels.map(value => accountByLabel.get(value.toLowerCase()) || value).filter(Boolean))];
    const url = text(record['group URL']).trim();
    return {
      id: stableStringId('group', url || record['group name']),
      gid: (url.match(/groups\/([0-9]+)/i) || [])[1] || '',
      name: text(record['group name']),
      url,
      sectionId: null,
      sectionName: '',
      folderId: null,
      folderName: '',
      order: null,
      status: 'Active',
      accounts,
    };
  }).filter(group => group.name || group.url);
  return {
    accounts: accountRows,
    accountRegistry: accountRows,
    windows: [],
    sections: [],
    sectionTombstones: [],
    folders: [],
    folderTombstones: [],
    groups,
    groupTombstones: [],
    motorCache: { success: true, source: 'Local motor cache; no Motor table configured', stale: false, fetchedAt: new Date().toISOString(), columns: [], rows: [] },
  };
}

// [RULE: lark-base.remote-runtime-control]
function replaceRuntimeRows(runtimeDb, remote, scopes = [], { preserveScheduleIds = [] } = {}) {
  const selectedScopes = new Set(scopes);
  const preserved = new Set([...preserveScheduleIds].map(value => String(value)));
  const hydrationRemote = { ...remote };
  const replace = runtimeDb.transaction(() => {
    if (selectedScopes.has('publishingWork')) {
      runtimeDb.prepare('DELETE FROM drafts').run();
      if (preserved.size) {
        const placeholders = [...preserved].map(() => '?').join(',');
        runtimeDb.prepare(`DELETE FROM schedules WHERE id NOT IN (${placeholders})`).run(...preserved);
      } else {
        runtimeDb.prepare('DELETE FROM schedules').run();
      }
    }
    if (selectedScopes.has('history')) {
      runtimeDb.prepare('DELETE FROM history').run();
      runtimeDb.prepare('DELETE FROM timeline').run();
    }
    if (selectedScopes.has('accounts')) runtimeDb.prepare('DELETE FROM account_post_state').run();
    hydrateRuntimeDatabase(runtimeDb, hydrationRemote, scopes);
  });
  replace();
  return runtimeDb;
}

// [RULE: lark-base.remote-runtime-control]
function refreshPrimaryRuntime({ runtimeDb, currentData, remote, scopes = [], preserveScheduleIds = [] }) {
  const selectedScopes = new Set(scopes);
  const previous = currentData || {};
  const rebuilt = buildPrimaryData(remote || {});
  const nextData = { ...previous };
  if (selectedScopes.has('groups')) {
    nextData.groups = rebuilt.groups;
    nextData.groupTombstones = rebuilt.groupTombstones;
    nextData.sections = rebuilt.sections;
    nextData.sectionTombstones = rebuilt.sectionTombstones;
    nextData.folders = rebuilt.folders;
    nextData.folderTombstones = rebuilt.folderTombstones;
  }
  if (selectedScopes.has('accounts')) {
    const previousById = new Map((Array.isArray(previous.accounts) ? previous.accounts : [])
      .map(account => [String(account.id), account]));
    nextData.accounts = rebuilt.accounts.map(account => {
      const prior = previousById.get(String(account.id));
      return prior && prior.currentPort !== undefined
        ? { ...account, currentPort: prior.currentPort }
        : account;
    });
    nextData.accountRegistry = rebuilt.accountRegistry;
    nextData.windows = rebuilt.windows;
  }
  replaceRuntimeRows(runtimeDb, remote || {}, scopes, { preserveScheduleIds });
  return { data: nextData, runtimeDb };
}

async function createLarkPrimaryRuntime({ localDb, larkBaseSync, onChange, startupScopes }) {
  const startupOnly = Array.isArray(startupScopes) && startupScopes.length > 0;
  const scopes = startupOnly ? startupScopes : ['groups', 'accounts', 'publishingWork', 'history'];
  const remote = await larkBaseSync.loadRemoteRecords(scopes, startupOnly ? { startupCritical: true } : undefined);
  const data = buildPrimaryData(remote);
  const runtimeDb = createRuntimeDatabase(localDb, remote);
  const db = createWriteThroughDatabase(runtimeDb, onChange);
  return { db, data, remote, runtimeDb };
}

module.exports = {
  createLarkPrimaryRuntime,
  createRuntimeDatabase,
  hydrateRuntimeDatabase,
  createWriteThroughDatabase,
  buildPrimaryData,
  replaceRuntimeRows,
  refreshPrimaryRuntime,
};
