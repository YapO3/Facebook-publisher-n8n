const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');

const DEFAULT_DB_FILE = process.env.AUTO_JOIN_GROUPS_DB_FILE
  || path.join(__dirname, '..', 'data', 'auto-join-groups.db');
const MIN_COOLDOWN_SECONDS = 5;
const MAX_COOLDOWN_SECONDS = 3600;

const RUN_COLUMNS = Object.freeze({
  sourceFilename: 'source_filename',
  selectedAccountId: 'selected_account_id',
  status: 'status',
  safetyCap: 'safety_cap',
  startIndex: 'start_index',
  startedAt: 'started_at',
  pausedAt: 'paused_at',
  completedAt: 'completed_at',
  totalItems: 'total_items',
  acceptedCount: 'accepted_count',
  rejectedCount: 'rejected_count',
  skipPrivateGroup: 'skip_private_group',
  cooldownSeconds: 'cooldown_seconds',
  estimatedSeconds: 'estimated_seconds',
  processedCount: 'processed_count',
  joinedCount: 'joined_count',
  alreadyJoinedCount: 'already_joined_count',
  approvalPendingCount: 'approval_pending_count',
  approvalSubmittedCount: 'approval_submitted_count',
  notFoundCount: 'not_found_count',
  failedCount: 'failed_count',
  cancelledCount: 'cancelled_count',
  notProcessedCount: 'not_processed_count',
  lastError: 'last_error'
});

const ITEM_COLUMNS = Object.freeze({
  normalizedUrl: 'normalized_url',
  groupIdentity: 'group_identity',
  sourceWorksheet: 'source_worksheet',
  sourceCell: 'source_cell',
  state: 'state',
  action: 'action',
  message: 'message',
  checkedAt: 'checked_at'
});

const RUN_DEFAULTS = Object.freeze({
  status: 'draft',
  safetyCap: null,
  startIndex: 1,
  startedAt: null,
  pausedAt: null,
  completedAt: null,
  totalItems: 0,
  acceptedCount: 0,
  rejectedCount: 0,
  skipPrivateGroup: true,
  cooldownSeconds: MIN_COOLDOWN_SECONDS,
  estimatedSeconds: 0,
  processedCount: 0,
  joinedCount: 0,
  alreadyJoinedCount: 0,
  approvalPendingCount: 0,
  approvalSubmittedCount: 0,
  notFoundCount: 0,
  failedCount: 0,
  cancelledCount: 0,
  notProcessedCount: 0,
  lastError: ''
});

function nowIso() {
  return new Date().toISOString();
}

function asNonEmptyString(value, fieldName, maxLength = 500) {
  const text = String(value == null ? '' : value).trim();
  if (!text) throw new TypeError(`${fieldName} must be a non-empty string`);
  if (text.length > maxLength) throw new RangeError(`${fieldName} is too long`);
  return text;
}

function asOptionalString(value, fieldName, maxLength = 500) {
  if (value == null || value === '') return null;
  const text = String(value).trim();
  if (text.length > maxLength) throw new RangeError(`${fieldName} is too long`);
  return text || null;
}

function asSafeText(value, fieldName, maxLength = 500) {
  if (value == null) return '';
  const text = String(value).trim();
  if (text.length > maxLength) throw new RangeError(`${fieldName} is too long`);
  return text;
}

function asNonNegativeInteger(value, fieldName, fallback = 0) {
  if (value == null || value === '') return fallback;
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 0) {
    throw new TypeError(`${fieldName} must be a non-negative integer`);
  }
  return number;
}

function asBoolean(value, fieldName, fallback = false) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'boolean') return value;
  if (/^(1|true|yes|on)$/i.test(String(value).trim())) return true;
  if (/^(0|false|no|off)$/i.test(String(value).trim())) return false;
  throw new TypeError(`${fieldName} must be a boolean`);
}

function asCooldownSeconds(value, fieldName, fallback = MIN_COOLDOWN_SECONDS) {
  const seconds = asNonNegativeInteger(value, fieldName, fallback);
  if (seconds < MIN_COOLDOWN_SECONDS || seconds > MAX_COOLDOWN_SECONDS) {
    throw new RangeError(`${fieldName} must be an integer between ${MIN_COOLDOWN_SECONDS} and ${MAX_COOLDOWN_SECONDS}`);
  }
  return seconds;
}

function asId(value, fieldName) {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number <= 0) {
    throw new TypeError(`${fieldName} must be a positive integer`);
  }
  return number;
}

function sanitizeSourceFilename(value) {
  const raw = String(value == null ? '' : value).trim();
  const base = raw.split(/[\\/]/).pop() || 'import.xlsx';
  const safe = base.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 255).trim();
  return safe || 'import.xlsx';
}

function mapRun(row) {
  if (!row) return null;
  return {
    id: row.id,
    runId: row.id,
    sourceFilename: row.source_filename,
    selectedAccountId: row.selected_account_id,
    status: row.status,
    safetyCap: row.safety_cap,
    startIndex: row.start_index == null ? 1 : Number(row.start_index),
    startedAt: row.started_at,
    pausedAt: row.paused_at,
    completedAt: row.completed_at,
    totalItems: row.total_items,
    acceptedCount: row.accepted_count,
    rejectedCount: row.rejected_count,
    skipPrivateGroup: Boolean(row.skip_private_group),
    cooldownSeconds: row.cooldown_seconds == null ? MIN_COOLDOWN_SECONDS : Number(row.cooldown_seconds),
    estimatedSeconds: row.estimated_seconds == null ? 0 : Number(row.estimated_seconds),
    processedCount: row.processed_count,
    joinedCount: row.joined_count,
    alreadyJoinedCount: row.already_joined_count,
    approvalPendingCount: row.approval_pending_count,
    approvalSubmittedCount: row.approval_submitted_count,
    notFoundCount: row.not_found_count,
    failedCount: row.failed_count,
    cancelledCount: row.cancelled_count,
    notProcessedCount: row.not_processed_count,
    lastError: row.last_error,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function mapFailureLog(row) {
  if (!row) return null;
  return {
    id: row.id,
    runId: row.run_id,
    itemId: row.item_id,
    groupIdentity: row.group_identity,
    normalizedUrl: row.normalized_url,
    state: row.state,
    reason: row.reason,
    message: row.message,
    createdAt: row.created_at,
  };
}

function mapItem(row) {
  if (!row) return null;
  return {
    id: row.id,
    itemId: row.id,
    runId: row.run_id,
    normalizedUrl: row.normalized_url,
    groupIdentity: row.group_identity,
    sourceWorksheet: row.source_worksheet,
    sourceCell: row.source_cell,
    state: row.state,
    action: row.action,
    message: row.message,
    checkedAt: row.checked_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function createStore(options = {}) {
  const requestedPath = options.dbPath || DEFAULT_DB_FILE;
  if (typeof requestedPath !== 'string' || !requestedPath.trim()) {
    throw new TypeError('dbPath must be a non-empty string');
  }

  const dbPath = path.resolve(requestedPath);
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const DatabaseImpl = options.DatabaseImpl || Database;
  const db = new DatabaseImpl(dbPath);
  db.pragma('foreign_keys = ON');
  db.exec(`
    CREATE TABLE IF NOT EXISTS auto_join_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_filename TEXT NOT NULL DEFAULT '',
      selected_account_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft',
      safety_cap INTEGER,
      start_index INTEGER NOT NULL DEFAULT 1,
      skip_private_group INTEGER NOT NULL DEFAULT 1,
      cooldown_seconds INTEGER NOT NULL DEFAULT 5,
      estimated_seconds INTEGER NOT NULL DEFAULT 0,
      started_at TEXT,
      paused_at TEXT,
      completed_at TEXT,
      total_items INTEGER NOT NULL DEFAULT 0,
      accepted_count INTEGER NOT NULL DEFAULT 0,
      rejected_count INTEGER NOT NULL DEFAULT 0,
      processed_count INTEGER NOT NULL DEFAULT 0,
      joined_count INTEGER NOT NULL DEFAULT 0,
      already_joined_count INTEGER NOT NULL DEFAULT 0,
      approval_pending_count INTEGER NOT NULL DEFAULT 0,
      approval_submitted_count INTEGER NOT NULL DEFAULT 0,
      not_found_count INTEGER NOT NULL DEFAULT 0,
      failed_count INTEGER NOT NULL DEFAULT 0,
      cancelled_count INTEGER NOT NULL DEFAULT 0,
      not_processed_count INTEGER NOT NULL DEFAULT 0,
      last_error TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS auto_join_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id INTEGER NOT NULL,
      normalized_url TEXT NOT NULL,
      group_identity TEXT NOT NULL,
      source_worksheet TEXT NOT NULL DEFAULT '',
      source_cell TEXT NOT NULL DEFAULT '',
      state TEXT NOT NULL DEFAULT 'pending',
      action TEXT NOT NULL DEFAULT '',
      message TEXT NOT NULL DEFAULT '',
      checked_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (run_id) REFERENCES auto_join_runs(id) ON DELETE CASCADE,
      UNIQUE (run_id, normalized_url)
    );

    CREATE TABLE IF NOT EXISTS auto_join_import_sources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id INTEGER NOT NULL,
      source_filename TEXT NOT NULL,
      worksheets_scanned INTEGER NOT NULL DEFAULT 0,
      source_item_count INTEGER NOT NULL DEFAULT 0,
      valid_count INTEGER NOT NULL DEFAULT 0,
      duplicate_count INTEGER NOT NULL DEFAULT 0,
      invalid_count INTEGER NOT NULL DEFAULT 0,
      unsupported_count INTEGER NOT NULL DEFAULT 0,
      empty_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (run_id) REFERENCES auto_join_runs(id) ON DELETE CASCADE
    );
  `);

  // [RULE: auto-join.persistence]
  // Additive, idempotent migrations keep existing Auto Join runs readable and never touch Publisher data.
  const existingRunColumns = new Set(db.prepare('PRAGMA table_info(auto_join_runs)').all().map(column => column.name));
  const runMigrations = [
    ['start_index', 'INTEGER NOT NULL DEFAULT 1'],
    ['skip_private_group', 'INTEGER NOT NULL DEFAULT 1'],
    ['cooldown_seconds', 'INTEGER NOT NULL DEFAULT 5'],
    ['estimated_seconds', 'INTEGER NOT NULL DEFAULT 0'],
  ];
  for (const [column, definition] of runMigrations) {
    if (!existingRunColumns.has(column)) db.exec(`ALTER TABLE auto_join_runs ADD COLUMN ${column} ${definition}`);
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS auto_join_failure_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id INTEGER NOT NULL,
      item_id INTEGER,
      group_identity TEXT,
      normalized_url TEXT,
      state TEXT NOT NULL,
      reason TEXT NOT NULL,
      message TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (run_id) REFERENCES auto_join_runs(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_auto_join_failure_logs_run_id
      ON auto_join_failure_logs(run_id, id);
  `);

  const selectRun = db.prepare('SELECT * FROM auto_join_runs WHERE id = ?');
  const selectItem = db.prepare('SELECT * FROM auto_join_items WHERE id = ?');

  // [RULE: auto-join.persistence]
  function createRun(input = {}) {
    const selectedAccountId = asNonEmptyString(input.selectedAccountId, 'selectedAccountId', 200);
    const values = {
      ...RUN_DEFAULTS,
      ...input,
      sourceFilename: sanitizeSourceFilename(input.sourceFilename),
      selectedAccountId,
      status: asNonEmptyString(input.status || RUN_DEFAULTS.status, 'status', 80),
      safetyCap: input.safetyCap == null ? null : asNonNegativeInteger(input.safetyCap, 'safetyCap'),
      startIndex: asNonNegativeInteger(input.startIndex, 'startIndex', RUN_DEFAULTS.startIndex),
      skipPrivateGroup: asBoolean(input.skipPrivateGroup, 'skipPrivateGroup', RUN_DEFAULTS.skipPrivateGroup),
      cooldownSeconds: asCooldownSeconds(input.cooldownSeconds, 'cooldownSeconds', RUN_DEFAULTS.cooldownSeconds),
      estimatedSeconds: asNonNegativeInteger(input.estimatedSeconds, 'estimatedSeconds', RUN_DEFAULTS.estimatedSeconds),
      startedAt: asOptionalString(input.startedAt, 'startedAt', 80),
      pausedAt: asOptionalString(input.pausedAt, 'pausedAt', 80),
      completedAt: asOptionalString(input.completedAt, 'completedAt', 80),
      lastError: asSafeText(input.lastError, 'lastError', 2000)
    };

    for (const field of Object.keys(RUN_DEFAULTS)) {
      if (field.endsWith('At') || field === 'safetyCap' || field === 'lastError' || field === 'status' || field === 'skipPrivateGroup' || field === 'cooldownSeconds') continue;
      if (field === 'estimatedSeconds') continue;
      values[field] = asNonNegativeInteger(values[field], field);
    }

    const createdAt = nowIso();
    const result = db.prepare(`
      INSERT INTO auto_join_runs (
        source_filename, selected_account_id, status, safety_cap, start_index, skip_private_group,
        cooldown_seconds, estimated_seconds, started_at, paused_at, completed_at,
        total_items, accepted_count, rejected_count, processed_count,
        joined_count, already_joined_count, approval_pending_count, approval_submitted_count,
        not_found_count, failed_count, cancelled_count, not_processed_count, last_error,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      values.sourceFilename,
      values.selectedAccountId,
      values.status,
      values.safetyCap,
      values.startIndex,
      values.skipPrivateGroup ? 1 : 0,
      values.cooldownSeconds,
      values.estimatedSeconds,
      values.startedAt,
      values.pausedAt,
      values.completedAt,
      values.totalItems,
      values.acceptedCount,
      values.rejectedCount,
      values.processedCount,
      values.joinedCount,
      values.alreadyJoinedCount,
      values.approvalPendingCount,
      values.approvalSubmittedCount,
      values.notFoundCount,
      values.failedCount,
      values.cancelledCount,
      values.notProcessedCount,
      values.lastError,
      createdAt,
      createdAt
    );

    return mapRun(selectRun.get(result.lastInsertRowid));
  }

  // [RULE: auto-join.persistence]
  function insertItems(runId, items) {
    const normalizedRunId = asId(runId, 'runId');
    if (!Array.isArray(items)) throw new TypeError('items must be an array');
    if (!selectRun.get(normalizedRunId)) throw new Error('Run not found');

    const insert = db.prepare(`
      INSERT OR IGNORE INTO auto_join_items (
        run_id, normalized_url, group_identity, source_worksheet, source_cell,
        state, action, message, checked_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const transaction = db.transaction((rows) => {
      const createdAt = nowIso();
      for (const item of rows) {
        if (!item || typeof item !== 'object') throw new TypeError('Each item must be an object');
        const normalizedUrl = asNonEmptyString(item.normalizedUrl, 'normalizedUrl', 2000);
        const groupIdentity = asNonEmptyString(item.groupIdentity, 'groupIdentity', 300);
        insert.run(
          normalizedRunId,
          normalizedUrl,
          groupIdentity,
          asSafeText(item.sourceWorksheet, 'sourceWorksheet', 255),
          asSafeText(item.sourceCell, 'sourceCell', 80),
          asSafeText(item.state || 'pending', 'state', 80),
          asSafeText(item.action, 'action', 120),
          asSafeText(item.message, 'message', 2000),
          asOptionalString(item.checkedAt, 'checkedAt', 80),
          createdAt,
          createdAt
        );
      }
    });
    transaction(items);
    return listItems(normalizedRunId);
  }

  // [RULE: auto-join.persistence]
  function updateItem(runIdOrItemId, itemIdOrPatch = {}, maybePatch) {
    const hasRunScope = maybePatch !== undefined;
    const normalizedRunId = hasRunScope ? asId(runIdOrItemId, 'runId') : null;
    const normalizedItemId = asId(hasRunScope ? itemIdOrPatch : runIdOrItemId, 'itemId');
    const patch = hasRunScope ? maybePatch : itemIdOrPatch;
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
      throw new TypeError('patch must be an object');
    }

    const assignments = [];
    const parameters = [];
    for (const [field, column] of Object.entries(ITEM_COLUMNS)) {
      if (!Object.prototype.hasOwnProperty.call(patch, field)) continue;
      const value = field === 'normalizedUrl'
        ? asNonEmptyString(patch[field], field, 2000)
        : field === 'checkedAt'
          ? asOptionalString(patch[field], field, 80)
          : asSafeText(patch[field], field, field === 'message' ? 2000 : 500);
      assignments.push(`${column} = ?`);
      parameters.push(value);
    }
    if (!assignments.length) return mapItem(selectItem.get(normalizedItemId));

    assignments.push('updated_at = ?');
    parameters.push(nowIso(), normalizedItemId);
    const where = hasRunScope ? ' WHERE id = ? AND run_id = ?' : ' WHERE id = ?';
    if (hasRunScope) parameters.push(normalizedRunId);
    db.prepare(`UPDATE auto_join_items SET ${assignments.join(', ')}${where}`).run(...parameters);
    return mapItem(selectItem.get(normalizedItemId));
  }

  // [RULE: auto-join.persistence]
  function addFailureLog(runId, input = {}) {
    if (runId && typeof runId === 'object' && !Array.isArray(runId)) {
      input = runId;
      runId = input.runId;
    }
    const normalizedRunId = asId(runId, 'runId');
    if (!selectRun.get(normalizedRunId)) throw new Error('Run not found');
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw new TypeError('failure log must be an object');
    }
    const itemId = input.itemId == null || input.itemId === '' ? null : asId(input.itemId, 'itemId');
    if (itemId != null && !db.prepare('SELECT id FROM auto_join_items WHERE id = ? AND run_id = ?').get(itemId, normalizedRunId)) {
      throw new Error('Item not found for run');
    }
    const result = db.prepare(`
      INSERT INTO auto_join_failure_logs (
        run_id, item_id, group_identity, normalized_url, state, reason, message, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      normalizedRunId,
      itemId,
      asOptionalString(input.groupIdentity, 'groupIdentity', 300),
      asOptionalString(input.normalizedUrl, 'normalizedUrl', 2000),
      asNonEmptyString(input.state, 'state', 80),
      asNonEmptyString(input.reason, 'reason', 160),
      asSafeText(input.message, 'message', 2000),
      nowIso()
    );
    return mapFailureLog(db.prepare('SELECT * FROM auto_join_failure_logs WHERE id = ?').get(result.lastInsertRowid));
  }

  // [RULE: auto-join.persistence]
  function listFailureLogs(runId, options = {}) {
    const normalizedRunId = asId(runId, 'runId');
    const limit = Math.min(asNonNegativeInteger(options.limit, 'limit', 5000), 5000) || 5000;
    const offset = asNonNegativeInteger(options.offset, 'offset', 0);
    return db.prepare(`
      SELECT * FROM auto_join_failure_logs
      WHERE run_id = ?
      ORDER BY id ASC
      LIMIT ? OFFSET ?
    `).all(normalizedRunId, limit, offset).map(mapFailureLog);
  }

  // [RULE: auto-join.persistence]
  function getRun(runId) {
    const normalizedRunId = asId(runId, 'runId');
    const run = mapRun(selectRun.get(normalizedRunId));
    if (!run) return null;
    const items = listItems(normalizedRunId, { limit: 5000 });
    const counts = items.reduce((result, item) => {
      result[item.state] = (result[item.state] || 0) + 1;
      return result;
    }, {});
    const startIndex = Math.max(1, Number(run.startIndex) || 1);
    run.items = items.map((item, index) => ({ ...item, sourceNo: startIndex + index }));
    run.totalItems = items.length || run.totalItems;
    run.acceptedCount = items.length || run.acceptedCount;
    run.processedCount = items.filter(item => !['pending', 'not_processed', 'processing'].includes(item.state)).length;
    run.joinedCount = counts.joined || 0;
    run.alreadyJoinedCount = counts.already_joined || 0;
    run.approvalPendingCount = counts.approval_required || counts.approval_pending || 0;
    run.approvalSubmittedCount = counts.approval_submitted || 0;
    run.notFoundCount = counts.not_found || 0;
    run.failedCount = (counts.failed || 0) + (counts.invalid_link || 0);
    run.cancelledCount = counts.cancelled || 0;
    run.notProcessedCount = (counts.pending || 0) + (counts.not_processed || 0) + (counts.processing || 0);
    run.selectedCount = items.length;
    run.failureLogs = listFailureLogs(normalizedRunId);
    return run;
  }

  // [RULE: auto-join.persistence]
  function listItems(runId, options = {}) {
    const normalizedRunId = asId(runId, 'runId');
    const limit = Math.min(asNonNegativeInteger(options.limit, 'limit', 1000), 5000) || 1000;
    const offset = asNonNegativeInteger(options.offset, 'offset', 0);
    const parameters = [normalizedRunId];
    let where = 'run_id = ?';
    if (options.state != null && String(options.state).trim()) {
      where += ' AND state = ?';
      parameters.push(asNonEmptyString(options.state, 'state', 80));
    }
    parameters.push(limit, offset);
    return db.prepare(`
      SELECT * FROM auto_join_items
      WHERE ${where}
      ORDER BY id ASC
      LIMIT ? OFFSET ?
    `).all(...parameters).map(mapItem);
  }

  // [RULE: auto-join.persistence]
  function updateRun(runId, patch = {}) {
    const normalizedRunId = asId(runId, 'runId');
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
      throw new TypeError('patch must be an object');
    }

    const normalizedPatch = { ...patch };
    if (normalizedPatch.accountId !== undefined && normalizedPatch.selectedAccountId === undefined) {
      normalizedPatch.selectedAccountId = normalizedPatch.accountId;
    }
    const assignments = [];
    const parameters = [];
    for (const [field, column] of Object.entries(RUN_COLUMNS)) {
      if (!Object.prototype.hasOwnProperty.call(normalizedPatch, field)) continue;
      let value;
      if (field === 'sourceFilename') value = sanitizeSourceFilename(normalizedPatch[field]);
      else if (field === 'selectedAccountId') value = asNonEmptyString(normalizedPatch[field], field, 200);
      else if (field === 'status') value = asNonEmptyString(normalizedPatch[field], field, 80);
      else if (field.endsWith('At')) value = asOptionalString(normalizedPatch[field], field, 80);
      else if (field === 'lastError') value = asSafeText(normalizedPatch[field], field, 2000);
      else if (field === 'safetyCap') value = normalizedPatch[field] == null ? null : asNonNegativeInteger(normalizedPatch[field], field);
      else if (field === 'skipPrivateGroup') value = asBoolean(normalizedPatch[field], field) ? 1 : 0;
      else if (field === 'cooldownSeconds') value = asCooldownSeconds(normalizedPatch[field], field);
      else value = asNonNegativeInteger(normalizedPatch[field], field);
      assignments.push(`${column} = ?`);
      parameters.push(value);
    }
    if (!assignments.length) return getRun(normalizedRunId);

    assignments.push('updated_at = ?');
    parameters.push(nowIso(), normalizedRunId);
    db.prepare(`UPDATE auto_join_runs SET ${assignments.join(', ')} WHERE id = ?`).run(...parameters);
    return getRun(normalizedRunId);
  }

  // [RULE: auto-join.persistence]
  function markRemaining(runId, state = 'not_processed', message = 'Not processed') {
    const normalizedRunId = asId(runId, 'runId');
    db.prepare("UPDATE auto_join_items SET state = ?, message = ?, updated_at = ? WHERE run_id = ? AND state IN ('pending', 'not_processed', 'processing')")
      .run(asSafeText(state, 'state', 80), asSafeText(message, 'message', 2000), nowIso(), normalizedRunId);
    return getRun(normalizedRunId);
  }

  // [RULE: auto-join.persistence]
  function deleteRun(runId) {
    const result = db.prepare('DELETE FROM auto_join_runs WHERE id = ?').run(asId(runId, 'runId'));
    return result.changes > 0;
  }

  return {
    dbPath,
    createRun,
    insertItems,
    updateItem,
    getRun,
    listItems,
    addFailureLog,
    listFailureLogs,
    updateRun,
    markRemaining,
    deleteRun,
    close: () => db.close()
  };
}

module.exports = {
  createStore,
};
