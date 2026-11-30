const crypto = require("crypto");
const path = require("path");
const Database = require("better-sqlite3");

const AUTO_JOIN_TASK_TYPE = "auto-join-groups";
const DEFAULT_DATABASE_PATH = path.join(__dirname, "..", "data", "auto-join-groups.db");
const MAX_IMPORT_CELLS = 20000;
const MAX_IMPORT_ITEMS = 5000;
const MAX_SOURCE_TEXT_LENGTH = 4096;
const MIN_COOLDOWN_SECONDS = 5;
const MAX_COOLDOWN_SECONDS = 3600;
const MAX_GROUP_REFRESH_RETRIES = 3;
const RUN_STATUSES = new Set([
  "preview", "queued", "running", "paused", "completed", "cancelled",
  "cancel_requested", "stopped_checkpoint", "stopped_safety", "account_mismatch", "failed"
]);

function cleanText(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function nowIso() {
  return new Date().toISOString();
}

function safeFilename(value) {
  const name = path.basename(cleanText(value));
  if (!name || name !== cleanText(value) || name.length > 180 || /[\u0000-\u001f]/.test(name)) {
    throw new Error("A safe import filename is required");
  }
  if (!/\.(xlsx|xls|csv)$/i.test(name)) {
    throw new Error("Only .xlsx, .xls or .csv imports are supported");
  }
  return name;
}

function normaliseFacebookGroupUrl(value) {
  const raw = cleanText(value);
  if (!raw || raw.length > MAX_SOURCE_TEXT_LENGTH) return null;
  let parsed;
  try {
    parsed = new URL(raw.match(/https?:\/\/[^\s"'<>]+/i)?.[0] || raw);
  } catch (error) {
    return null;
  }
  if (!/^https?:$/i.test(parsed.protocol) || !/^(?:www\.)?facebook\.com$/i.test(parsed.hostname)) return null;
  const parts = parsed.pathname.split("/").filter(Boolean);
  if (parts.length !== 2 || parts[0].toLowerCase() !== "groups") return null;
  const identityPart = decodeURIComponent(parts[1]).trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(identityPart)) return null;
  const normalizedPart = identityPart.toLowerCase();
  const groupIdentity = /^\d+$/.test(normalizedPart) ? `id:${normalizedPart}` : `slug:${normalizedPart}`;
  return {
    normalizedUrl: `https://www.facebook.com/groups/${encodeURIComponent(normalizedPart)}`,
    groupIdentity,
    groupId: /^\d+$/.test(normalizedPart) ? normalizedPart : "",
    groupSlug: /^\d+$/.test(normalizedPart) ? "" : normalizedPart,
  };
}

function isFacebookUrl(value) {
  try {
    const parsed = new URL(cleanText(value));
    return /^(?:www\.)?facebook\.com$/i.test(parsed.hostname);
  } catch (error) {
    return false;
  }
}

function formulaUrl(value) {
  const formula = cleanText(value);
  if (!/^=?HYPERLINK\s*\(/i.test(formula)) return "";
  const match = formula.match(/HYPERLINK\s*\(\s*["']([^"']+)["']/i);
  return match ? match[1] : "";
}

function cellValue(cell) {
  if (cell === null || cell === undefined) return "";
  if (typeof cell !== "object") return String(cell);
  const hyperlink = cell.hyperlink;
  const hyperlinkTarget = typeof hyperlink === "string" ? hyperlink : hyperlink && (hyperlink.target || hyperlink.url);
  return cleanText(hyperlinkTarget || cell.target || formulaUrl(cell.formula) || cell.value || cell.text || cell.displayValue || "");
}

function sourceCell(cell, rowIndex, columnIndex) {
  if (cell && typeof cell === "object" && cell.address) return cleanText(cell.address);
  let column = "";
  let n = Number(columnIndex) + 1;
  while (n > 0) {
    const remainder = (n - 1) % 26;
    column = String.fromCharCode(65 + remainder) + column;
    n = Math.floor((n - 1) / 26);
  }
  return `${column}${Number(rowIndex) + 1}`;
}

function worksheetEntries(worksheet) {
  const entries = [];
  const cells = Array.isArray(worksheet?.cells) ? worksheet.cells : null;
  if (cells) {
    cells.forEach((cell, index) => entries.push({ cell, rowIndex: cell?.row ?? index, columnIndex: cell?.column ?? 0 }));
    return entries;
  }
  const matrix = Array.isArray(worksheet?.values) ? worksheet.values : (Array.isArray(worksheet?.rows) ? worksheet.rows : []);
  matrix.forEach((row, rowIndex) => {
    if (Array.isArray(row)) row.forEach((cell, columnIndex) => entries.push({ cell, rowIndex, columnIndex }));
    else if (row && typeof row === "object") Object.entries(row).forEach(([key, cell], columnIndex) => entries.push({ cell, rowIndex, columnIndex: cell?.column ?? columnIndex, key }));
  });
  return entries;
}

function hashValue(value) {
  return crypto.createHash("sha256").update(String(value || "")).digest("hex");
}

function workbookSheets(workbook) {
  if (Array.isArray(workbook?.worksheets)) return workbook.worksheets;
  if (Array.isArray(workbook?.sheets)) return workbook.sheets;
  return [];
}

function previewWorkbook({ fileName, workbook, maxItems = MAX_IMPORT_ITEMS } = {}) {
  const safeName = safeFilename(fileName);
  const worksheets = workbookSheets(workbook);
  if (!worksheets.length) throw new Error("The workbook has no readable worksheets");
  const limitedItems = Math.min(MAX_IMPORT_ITEMS, Math.max(1, Number(maxItems) || MAX_IMPORT_ITEMS));
  const seen = new Map();
  const items = [];
  const invalid = [];
  const unsupported = [];
  let totalNonEmptyValues = 0;
  let hyperlinkCells = 0;
  let emptyValues = 0;
  let scannedCells = 0;

  for (const worksheet of worksheets) {
    const worksheetName = cleanText(worksheet?.name) || `Sheet ${worksheets.indexOf(worksheet) + 1}`;
    for (const entry of worksheetEntries(worksheet)) {
      scannedCells += 1;
      if (scannedCells > MAX_IMPORT_CELLS) throw new Error(`Workbook exceeds the ${MAX_IMPORT_CELLS} cell safety limit`);
      const rawCell = entry.cell;
      const hyperlink = rawCell && typeof rawCell === "object" && rawCell.hyperlink;
      if (hyperlink || (rawCell && typeof rawCell === "object" && rawCell.formula)) hyperlinkCells += 1;
      const candidate = cellValue(rawCell);
      const cellRef = sourceCell(rawCell, entry.rowIndex, entry.columnIndex);
      if (!candidate) {
        emptyValues += 1;
        continue;
      }
      totalNonEmptyValues += 1;
      const normalized = normaliseFacebookGroupUrl(candidate);
      if (!normalized) {
        const target = isFacebookUrl(candidate) ? unsupported : invalid;
        target.push({ worksheet: worksheetName, cell: cellRef, value: candidate.slice(0, MAX_SOURCE_TEXT_LENGTH) });
        continue;
      }
      if (seen.has(normalized.groupIdentity)) {
        seen.get(normalized.groupIdentity).duplicateCount += 1;
        continue;
      }
      if (items.length >= limitedItems) throw new Error(`Workbook exceeds the ${limitedItems} unique Group import limit`);
      const item = {
        itemId: `import-${items.length + 1}`,
        normalizedUrl: normalized.normalizedUrl,
        groupIdentity: normalized.groupIdentity,
        groupId: normalized.groupId,
        groupSlug: normalized.groupSlug,
        sourceWorksheet: worksheetName,
        sourceCell: cellRef,
        originalValueHash: hashValue(candidate),
        duplicateCount: 0,
      };
      seen.set(normalized.groupIdentity, item);
      items.push(item);
    }
  }
  const duplicateCount = items.reduce((sum, item) => sum + item.duplicateCount, 0);
  return {
    sourceFilename: safeName,
    worksheetsScanned: worksheets.length,
    scannedCells,
    totalNonEmptyValues,
    hyperlinkCells,
    emptyValues,
    validCount: items.length,
    duplicateCount,
    invalidCount: invalid.length,
    unsupportedFacebookCount: unsupported.length,
    warning: invalid.length || unsupported.length ? "Some cells were rejected and will not be processed" : "",
    items: items.map(({ duplicateCount: ignored, ...item }) => item),
    invalid,
    unsupported,
  };
}

function createAutoJoinGroupsImporter({ parseWorkbook } = {}) {
  const parser = typeof parseWorkbook === "function"
    ? parseWorkbook
    : async input => input.workbook;
  return {
    async preview(input = {}) {
      const workbook = await parser(input);
      if (!workbook || typeof workbook !== "object") {
        const error = new Error("A normalized workbook is required; inject an .xlsx parser before sending binary files");
        error.code = "workbook_parser_required";
        throw error;
      }
      return previewWorkbook({ ...input, workbook });
    },
  };
}

function createAutoJoinGroupsStore({ databasePath = DEFAULT_DATABASE_PATH, DatabaseImpl = Database } = {}) {
  const db = new DatabaseImpl(databasePath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(`
    CREATE TABLE IF NOT EXISTS auto_join_runs (
      id TEXT PRIMARY KEY,
      task_id TEXT,
      source_filename TEXT NOT NULL,
      account_id TEXT,
      status TEXT NOT NULL,
      safety_cap INTEGER NOT NULL DEFAULT 20,
      skip_private_group INTEGER NOT NULL DEFAULT 1,
      cooldown_seconds INTEGER NOT NULL DEFAULT 5,
      estimated_seconds INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      started_at TEXT,
      paused_at TEXT,
      completed_at TEXT,
      updated_at TEXT NOT NULL,
      last_error TEXT
    );
    CREATE TABLE IF NOT EXISTS auto_join_items (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL,
      normalized_url TEXT NOT NULL,
      group_identity TEXT NOT NULL,
      group_id TEXT,
      group_slug TEXT,
      source_worksheet TEXT NOT NULL,
      source_cell TEXT NOT NULL,
      original_value_hash TEXT,
      state TEXT NOT NULL DEFAULT 'not_processed',
      action TEXT,
      message TEXT,
      checked_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(run_id, group_identity)
    );
    CREATE TABLE IF NOT EXISTS auto_join_import_sources (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL,
      source_filename TEXT NOT NULL,
      worksheets_scanned INTEGER NOT NULL DEFAULT 0,
      source_item_count INTEGER NOT NULL DEFAULT 0,
      valid_count INTEGER NOT NULL DEFAULT 0,
      duplicate_count INTEGER NOT NULL DEFAULT 0,
      invalid_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_auto_join_items_run_id ON auto_join_items(run_id);
  `);

  const existingRunColumns = new Set(db.prepare("PRAGMA table_info(auto_join_runs)").all().map(column => column.name));
  for (const [column, definition] of [
    ["skip_private_group", "INTEGER NOT NULL DEFAULT 1"],
    ["cooldown_seconds", "INTEGER NOT NULL DEFAULT 5"],
    ["estimated_seconds", "INTEGER NOT NULL DEFAULT 0"],
  ]) {
    if (!existingRunColumns.has(column)) db.exec(`ALTER TABLE auto_join_runs ADD COLUMN ${column} ${definition}`);
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS auto_join_failure_logs (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL,
      item_id TEXT,
      group_identity TEXT,
      normalized_url TEXT,
      state TEXT NOT NULL,
      reason TEXT NOT NULL,
      message TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (run_id) REFERENCES auto_join_runs(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_auto_join_failure_logs_run_id ON auto_join_failure_logs(run_id, created_at);
  `);

  const runColumns = new Set(["task_id", "account_id", "status", "safety_cap", "skip_private_group", "cooldown_seconds", "estimated_seconds", "started_at", "paused_at", "completed_at", "updated_at", "last_error"]);
  function assertStatus(status) {
    if (!RUN_STATUSES.has(String(status))) throw new Error("Invalid Auto Join run status");
  }
  function normaliseStoredCooldown(value) {
    const seconds = Number(value);
    if (!Number.isInteger(seconds) || seconds < MIN_COOLDOWN_SECONDS || seconds > MAX_COOLDOWN_SECONDS) {
      throw new RangeError("cooldownSeconds must be an integer between 5 and 3600");
    }
    return seconds;
  }
  function listFailureLogs(runId, options = {}) {
    const limit = Math.min(5000, Math.max(1, Number(options.limit) || 5000));
    const offset = Math.max(0, Number(options.offset) || 0);
    return db.prepare("SELECT * FROM auto_join_failure_logs WHERE run_id = ? ORDER BY created_at ASC, id ASC LIMIT ? OFFSET ?")
      .all(String(runId), limit, offset)
      .map(row => ({
        id: row.id,
        runId: row.run_id,
        itemId: row.item_id || null,
        groupIdentity: row.group_identity || null,
        normalizedUrl: row.normalized_url || null,
        state: row.state,
        reason: row.reason,
        message: row.message || "",
        createdAt: row.created_at,
      }));
  }
  function addFailureLog(runId, input = {}) {
    if (runId && typeof runId === "object" && !Array.isArray(runId)) {
      input = runId;
      runId = input.runId;
    }
    if (!db.prepare("SELECT id FROM auto_join_runs WHERE id = ?").get(String(runId))) throw new Error("Run not found");
    const log = input && typeof input === "object" && !Array.isArray(input) ? input : {};
    const id = `${String(runId)}-failure-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
    db.prepare("INSERT INTO auto_join_failure_logs (id, run_id, item_id, group_identity, normalized_url, state, reason, message, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, String(runId), log.itemId == null ? null : String(log.itemId), log.groupIdentity == null ? null : String(log.groupIdentity), log.normalizedUrl == null ? null : String(log.normalizedUrl), String(log.state || "failed"), String(log.reason || "unknown"), String(log.message || ""), nowIso());
    return listFailureLogs(runId).at(-1) || null;
  }
  function getRun(runId) {
    const run = db.prepare("SELECT * FROM auto_join_runs WHERE id = ?").get(String(runId));
    if (!run) return null;
    const items = db.prepare("SELECT id AS itemId, normalized_url AS normalizedUrl, group_identity AS groupIdentity, group_id AS groupId, group_slug AS groupSlug, source_worksheet AS sourceWorksheet, source_cell AS sourceCell, state, action, message, checked_at AS checkedAt, created_at AS createdAt, updated_at AS updatedAt FROM auto_join_items WHERE run_id = ? ORDER BY rowid").all(String(runId));
    const counts = db.prepare("SELECT state, COUNT(*) AS count FROM auto_join_items WHERE run_id = ? GROUP BY state").all(String(runId));
    const byState = Object.fromEntries(counts.map(row => [row.state, Number(row.count)]));
    return {
      runId: run.id,
      taskId: run.task_id || null,
      sourceFilename: run.source_filename,
      accountId: run.account_id || null,
      status: run.status,
      safetyCap: run.safety_cap,
      skipPrivateGroup: Boolean(run.skip_private_group),
      cooldownSeconds: Number(run.cooldown_seconds),
      estimatedSeconds: Number(run.estimated_seconds),
      createdAt: run.created_at,
      startedAt: run.started_at || null,
      pausedAt: run.paused_at || null,
      completedAt: run.completed_at || null,
      updatedAt: run.updated_at,
      lastError: run.last_error || null,
      selectedCount: items.length,
      processedCount: items.filter(item => !["not_processed", "processing"].includes(item.state)).length,
      notProcessedCount: byState.not_processed || 0,
      joinedCount: byState.joined || 0,
      alreadyJoinedCount: byState.already_joined || 0,
      approvalPendingCount: (byState.approval_required || 0) + (byState.approval_submitted || 0),
      failedCount: (byState.failed || 0) + (byState.invalid_link || 0) + (byState.not_found || 0),
      cancelledCount: byState.cancelled || 0,
      failureLogs: listFailureLogs(runId),
      items,
    };
  }
  return {
    databasePath,
    createRun({ runId, sourceFilename, accountId = null, safetyCap = 20, skipPrivateGroup = true, cooldownSeconds = 5, estimatedSeconds = 0, preview }) {
      const id = String(runId || `${Date.now()}-${crypto.randomBytes(5).toString("hex")}`);
      const timestamp = nowIso();
      const safeName = safeFilename(sourceFilename || preview?.sourceFilename);
      const cap = Math.min(5000, Math.max(1, Number(safetyCap) || 20));
      const privateGroupSetting = normaliseBoolean(skipPrivateGroup, "skipPrivateGroup", true) ? 1 : 0;
      const cooldown = normaliseStoredCooldown(cooldownSeconds);
      const estimate = Number(estimatedSeconds);
      if (!Number.isSafeInteger(estimate) || estimate < 0) throw new TypeError("estimatedSeconds must be a non-negative integer");
      db.prepare("INSERT INTO auto_join_runs (id, source_filename, account_id, status, safety_cap, skip_private_group, cooldown_seconds, estimated_seconds, created_at, updated_at) VALUES (?, ?, ?, 'preview', ?, ?, ?, ?, ?, ?)").run(id, safeName, accountId == null ? null : String(accountId), cap, privateGroupSetting, cooldown, estimate, timestamp, timestamp);
      const items = Array.isArray(preview?.items) ? preview.items : [];
      const insertItem = db.prepare("INSERT INTO auto_join_items (id, run_id, normalized_url, group_identity, group_id, group_slug, source_worksheet, source_cell, original_value_hash, state, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'not_processed', ?, ?)");
      const insertSource = db.prepare("INSERT INTO auto_join_import_sources (id, run_id, source_filename, worksheets_scanned, source_item_count, valid_count, duplicate_count, invalid_count, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
      const transaction = db.transaction(() => {
        items.forEach((item, index) => insertItem.run(
          `${id}-${String(item.itemId || index + 1)}`, id, String(item.normalizedUrl), String(item.groupIdentity), String(item.groupId || ""), String(item.groupSlug || ""), String(item.sourceWorksheet || ""), String(item.sourceCell || ""), String(item.originalValueHash || ""), timestamp, timestamp
        ));
        insertSource.run(`${id}-source`, id, safeName, Number(preview?.worksheetsScanned) || 0, Number(preview?.totalNonEmptyValues) || 0, Number(preview?.validCount) || items.length, Number(preview?.duplicateCount) || 0, Number(preview?.invalidCount) || 0, timestamp);
      });
      transaction();
      return getRun(id);
    },
    updateRun(runId, patch = {}) {
      const aliases = { taskId: "task_id", accountId: "account_id", safetyCap: "safety_cap", skipPrivateGroup: "skip_private_group", cooldownSeconds: "cooldown_seconds", estimatedSeconds: "estimated_seconds", startedAt: "started_at", pausedAt: "paused_at", completedAt: "completed_at", updatedAt: "updated_at", lastError: "last_error" };
      const entries = Object.entries(patch)
        .map(([key, value]) => [aliases[key] || key, value])
        .filter(([key]) => runColumns.has(key));
      if (patch.status !== undefined) assertStatus(patch.status);
      if (!entries.length) return getRun(runId);
      const values = [];
      const assignments = entries.map(([key, value]) => {
        const column = key.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`);
        if (key === "skip_private_group") values.push(normaliseBoolean(value, "skipPrivateGroup", true) ? 1 : 0);
        else if (key === "cooldown_seconds") values.push(normaliseStoredCooldown(value));
        else if (key === "estimated_seconds") {
          const estimate = Number(value);
          if (!Number.isSafeInteger(estimate) || estimate < 0) throw new TypeError("estimatedSeconds must be a non-negative integer");
          values.push(estimate);
        } else values.push(value == null ? null : String(value));
        return `${column} = ?`;
      });
      values.push(nowIso(), String(runId));
      db.prepare(`UPDATE auto_join_runs SET ${assignments.join(", ")}, updated_at = ? WHERE id = ?`).run(...values);
      return getRun(runId);
    },
    updateItem(runId, itemId, patch = {}) {
      const allowed = new Set(["state", "action", "message", "checkedAt"]);
      const entries = Object.entries(patch).filter(([key]) => allowed.has(key));
      if (!entries.length) return;
      const values = [];
      const assignments = entries.map(([key, value]) => {
        const column = key.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`);
        values.push(value == null ? null : String(value));
        return `${column} = ?`;
      });
      values.push(nowIso(), String(itemId), String(runId));
      db.prepare(`UPDATE auto_join_items SET ${assignments.join(", ")}, updated_at = ? WHERE id = ? AND run_id = ?`).run(...values);
    },
    markRemaining(runId, state = "not_processed", message = "Not processed") {
      db.prepare("UPDATE auto_join_items SET state = ?, message = ?, updated_at = ? WHERE run_id = ? AND state IN ('not_processed', 'processing')").run(state, message, nowIso(), String(runId));
    },
    addFailureLog,
    listFailureLogs,
    getRun,
    deleteRun(runId) {
      const transaction = db.transaction(() => {
        db.prepare("DELETE FROM auto_join_failure_logs WHERE run_id = ?").run(String(runId));
        db.prepare("DELETE FROM auto_join_items WHERE run_id = ?").run(String(runId));
        db.prepare("DELETE FROM auto_join_import_sources WHERE run_id = ?").run(String(runId));
        return db.prepare("DELETE FROM auto_join_runs WHERE id = ?").run(String(runId)).changes > 0;
      });
      return transaction();
    },
    close() { db.close(); },
  };
}

function normaliseRunnerResult(result = {}) {
  const state = String(result.state || "unknown");
  if (state === "skipped_private") return { state: "skipped_private", action: "skipped" };
  if (state === "checkpoint") return { state: "checkpoint", action: "stopped" };
  if (state === "verification") return { state: "verification_required", action: "stopped" };
  if (state === "account_mismatch") return { state: "account_mismatch", action: "stopped" };
  if (state === "joined" && result.reason === "already_member") return { state: "already_joined", action: "none" };
  if (state === "joined") return { state: "joined", action: "join" };
  if (state === "approval_required") return { state: "approval_required", action: "none" };
  if (state === "approval_submitted") return { state: "approval_submitted", action: "request_submitted" };
  if (state === "not_found") return { state: "not_found", action: "none" };
  if (state === "verification_required") return { state: "verification_required", action: "stopped" };
  if (state === "error" && result.reason === "account_mismatch") return { state: "account_mismatch", action: "stopped" };
  return { state: state === "unknown" || state === "error" ? "failed" : state, action: "none" };
}

function normaliseBoolean(value, fieldName, fallback) {
  if (value === undefined || value === null) return fallback;
  if (typeof value === "boolean") return value;
  if (/^(1|true|yes|on)$/i.test(String(value).trim())) return true;
  if (/^(0|false|no|off)$/i.test(String(value).trim())) return false;
  throw new TypeError(`${fieldName} must be a boolean`);
}

function resolveCooldownSeconds(run, cooldownSeconds, cooldownMs) {
  const candidate = cooldownSeconds !== undefined && cooldownSeconds !== null
    ? cooldownSeconds
    : run.cooldownSeconds !== undefined && run.cooldownSeconds !== null
      ? run.cooldownSeconds
      : cooldownMs !== undefined && cooldownMs !== null
        ? Number(cooldownMs) / 1000
        : 5;
  const seconds = Number(candidate);
  if (!Number.isInteger(seconds) || seconds < 5 || seconds > 3600) {
    throw new RangeError("cooldownSeconds must be an integer between 5 and 3600");
  }
  return seconds;
}

function failureLogState(result, normalized, signal) {
  const rawState = String(result?.state || "").toLowerCase();
  const reason = String(result?.reason || "").toLowerCase();
  if (rawState === "not_found" || normalized.state === "not_found") return "not_found";
  if (rawState === "account_mismatch" || normalized.state === "account_mismatch" || reason === "account_mismatch") return "account_mismatch";
  if (rawState === "verification_required" || normalized.state === "verification_required" || /verification|identity/.test(reason)) return "verification";
  if (rawState === "checkpoint" || normalized.state === "checkpoint" || signal === "checkpoint") return "checkpoint";
  if (rawState === "unknown") return "unknown";
  if (normalized.state === "failed" || rawState === "failed" || rawState === "error") return "failed";
  return "";
}

function recordFailureLog(store, runId, item, result, normalized, signal) {
  const state = failureLogState(result, normalized, signal);
  if (!state || typeof store.addFailureLog !== "function") return null;
  return store.addFailureLog(runId, {
    itemId: item?.itemId ?? item?.id ?? null,
    groupIdentity: item?.groupIdentity,
    normalizedUrl: item?.normalizedUrl,
    state,
    reason: String(result?.reason || signal || normalized.state || state),
    message: cleanText(result?.message || `Auto Join ${state}`),
  });
}

async function visiblePageText(page) {
  return cleanText(await page.locator("body").innerText({ timeout: 5000 }).catch(() => ""));
}

async function refreshGroupPage(page, url) {
  if (typeof page.reload === "function") {
    await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  } else if (typeof page.goto === "function") {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
  }
  if (typeof page.waitForTimeout === "function") await page.waitForTimeout(1800);
}

async function membershipQuestionEvidence(page) {
  const text = await page.locator('form, [role="dialog"], [role="alertdialog"], [aria-modal="true"], input, textarea, [contenteditable="true"]')
    .evaluateAll(elements => elements.map(element => {
      let node = element;
      let value = '';
      for (let depth = 0; node && depth < 4; depth += 1, node = node.parentElement) {
        value += ` ${node.innerText || node.getAttribute?.('aria-label') || ''}`;
      }
      return value;
    }).join(' '))
    .catch(() => '');
  return /membership\s+question|questions?\s+(?:to|before).*join|(?:answer|submit).*question.*(?:join|group)|questions?.*(?:answer|submit)|why\s+do\s+you\s+want\s+to\s+join|加入(?:小组)?问题|成员问题|请回答.*(?:加入|问题)/i.test(text);
}

function safetySignal(result, bodyText, membershipQuestionVisible = false) {
  const reason = String(result?.reason || "").toLowerCase();
  const text = `${reason} ${String(result?.message || "")} ${bodyText || ""}`.toLowerCase();
  if (/checkpoint|unusual activity|confirm your identity|identity verification|security check|验证码|验证身份|异常活动/.test(text)) return "checkpoint";
  if (membershipQuestionVisible || /membership_question|membership question|加入(?:小组)?问题|成员问题/.test(`${reason} ${String(result?.message || '')}`.toLowerCase())) return "membership_question";
  if (/membership_state_not_detected|join_result_not_confirmed|approval_button_not_found/.test(reason)) return "facebook_ui_changed";
  return "";
}

async function runAutoJoinGroups({
  control,
  runId,
  account,
  store,
  browserApi,
  groupJoinApi,
  identityVerifier,
  pauseRequested = () => false,
  onPauseChange,
  safetyCap = 20,
  cooldownMs,
  cooldownSeconds,
  skipPrivateGroup,
  onCurrentItem,
  onCooldownStart,
  onCooldownEnd,
  onAbnormalTab,
  onAutoPause,
  controlPageMatcher = page => /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//i.test(page.url()),
} = {}) {
  if (!control || !store || !browserApi || !groupJoinApi?.joinFacebookGroup || !groupJoinApi?.inspectGroupPage || typeof identityVerifier !== "function") {
    throw new Error("Auto Join runner dependencies are incomplete");
  }
  const run = store.getRun(runId);
  if (!run) throw new Error("Auto Join run not found");
  const effectiveCooldownSeconds = resolveCooldownSeconds(run, cooldownSeconds, cooldownMs);
  const effectiveSkipPrivateGroup = normaliseBoolean(
    skipPrivateGroup,
    "skipPrivateGroup",
    run.skipPrivateGroup === undefined || run.skipPrivateGroup === null ? true : Boolean(run.skipPrivateGroup)
  );
  const effectiveCooldownMs = effectiveCooldownSeconds * 1000;
  const items = run.items.slice(0, Math.min(Number(safetyCap) || 20, Number(run.safetyCap) || 20));
  const context = await browserApi.initBrowser();
  const controlPage = context.pages().find(controlPageMatcher);
  const userForegroundPage = typeof browserApi.getFocusedPage === "function"
    ? await browserApi.getFocusedPage().catch(() => null)
    : null;
  const preserveUserPage = async () => {};
  const createWorkerPage = () => browserApi.newPageSafe({
    keepCurrentPageActive: true,
    foregroundPage: userForegroundPage,
    backgroundTab: true,
  });
  if (!controlPage) {
    store.markRemaining(runId, "not_processed", "Auto Join control page is not available");
    store.addFailureLog?.(runId, {
      state: "failed",
      reason: "control_page_unavailable",
      message: "Auto Join control page is not available",
    });
    store.updateRun(runId, { status: "failed", completedAt: nowIso(), lastError: "Auto Join control page is not available" });
    return { success: false, status: "failed", error: "Auto Join control page is not available; worker tabs were not opened" };
  }
  let workerPage = await createWorkerPage();
  control.registerPage?.(workerPage);
  let abnormalTabCount = 0;
  let pauseRecordedAt = null;
  try {
    store.updateRun(runId, { status: "running", startedAt: run.startedAt || nowIso(), accountId: account.id });
    control.setProgress(5, "Preparing the current Facebook account identity");
    await workerPage.goto("https://www.facebook.com/", { waitUntil: "domcontentloaded", timeout: 60000 });
    await control.wait(800);
    const identity = await identityVerifier(account, workerPage);
    if (!identity?.verified) {
      store.addFailureLog?.(runId, {
        state: identity?.detectedName ? "account_mismatch" : "verification",
        reason: identity?.detectedName ? "account_mismatch" : "identity_not_confirmed",
        message: identity?.detectedName
          ? "The selected account does not match the current Facebook identity"
          : "The current Facebook identity could not be confirmed",
      });
      store.markRemaining(runId, "not_processed", identity?.detectedName ? "Selected account does not match the current Facebook identity" : "Current Facebook identity could not be confirmed");
      store.updateRun(runId, { status: "account_mismatch", completedAt: nowIso(), lastError: "The selected account does not match the current Facebook identity" });
      control.addDetail("Auto Join stopped before any Join action because the Facebook identity was not confirmed", "error");
      return { success: false, status: "account_mismatch", error: "The selected account does not match the current Facebook identity" };
    }
    control.addDetail("Current Facebook identity verified; automatic account switching is disabled", "success");
    for (let index = 0; index < items.length; index += 1) {
      while (pauseRequested()) {
        onPauseChange?.(true);
        pauseRecordedAt = pauseRecordedAt || store.getRun(runId)?.pausedAt || nowIso();
        store.updateRun(runId, { status: "paused", pausedAt: pauseRecordedAt });
        control.setProgress(Math.round(10 + (index / Math.max(1, items.length)) * 85), "Paused by user");
        await control.wait(500);
      }
      onPauseChange?.(false);
      pauseRecordedAt = null;
      store.updateRun(runId, { status: "running", pausedAt: null });
      control.throwIfCancelled();
      const item = items[index];
      const label = item.groupIdentity || item.normalizedUrl;
      onCurrentItem?.({ index, total: items.length, itemId: item.itemId, label });
      const progress = Math.round(10 + (index / Math.max(1, items.length)) * 85);
      const sourceNo = Math.max(1, Number(run.startIndex) || 1) + index;
      control.setProgress(progress, `Checking Group #${sourceNo} (${index + 1}/${items.length})`);
      store.updateItem(runId, item.itemId, { state: "processing", action: "inspect", message: "Opening Facebook Group" });
      if (!workerPage || workerPage.isClosed()) {
        workerPage = await createWorkerPage();
        control.registerPage?.(workerPage);
      }
      const page = workerPage;
      let result = null;
      let bodyText = "";
      let normalized = { state: "failed", action: "none" };
      let signal = "";
      let joinActionAttempted = false;
      let lastJoinResult = null;
      for (let refreshAttempt = 0; refreshAttempt <= MAX_GROUP_REFRESH_RETRIES; refreshAttempt += 1) {
        try {
          if (refreshAttempt === 0) {
            if (typeof page.goto === "function") {
              await page.goto(item.normalizedUrl, { waitUntil: "domcontentloaded", timeout: 60000 });
              if (typeof page.waitForTimeout === "function") await page.waitForTimeout(1800);
            }
          } else {
            control.addDetail(`${label}: refreshing Group page (${refreshAttempt}/${MAX_GROUP_REFRESH_RETRIES})`, "info");
            await refreshGroupPage(page, item.normalizedUrl);
          }
          const inspected = await groupJoinApi.inspectGroupPage(page);
          if (effectiveSkipPrivateGroup && inspected?.reason === "private_group_approval") {
            result = {
              state: "skipped_private",
              reason: "private_group_approval",
              message: "Skipped private group because skipPrivateGroup is enabled",
            };
          } else if (inspected?.state === "joined") {
            const participantQuestionsDismissed = typeof groupJoinApi.dismissOptionalParticipantQuestions === "function"
              ? await groupJoinApi.dismissOptionalParticipantQuestions(page).catch(() => false)
              : false;
            const joinedAfterAction = joinActionAttempted;
            result = {
              ...inspected,
              state: joinedAfterAction ? "joined" : inspected.state,
              reason: joinedAfterAction ? "joined_after_join_result_recheck" : inspected.reason,
              keepTabOpen: participantQuestionsDismissed,
              message: participantQuestionsDismissed
                ? "Already joined; optional Participant questions were left unanswered after clicking Not Now"
                : joinedAfterAction
                  ? "Joined successfully after refreshing the Group page"
                  : inspected.message,
            };
          } else if (inspected?.state === "joinable" && !joinActionAttempted) {
            joinActionAttempted = true;
            result = await groupJoinApi.joinFacebookGroup(page, {
              url: item.normalizedUrl,
              onStage: (stage, message) => control.setProgress(Math.min(94, progress + (stage === "verify" ? 3 : 1)), `${label}: ${message}`),
              keepForeground: preserveUserPage,
            });
            lastJoinResult = result;
          } else if (inspected?.state === "joinable" && joinActionAttempted) {
            result = {
              ...(lastJoinResult || {}),
              state: "unknown",
              reason: lastJoinResult?.reason || "join_result_not_confirmed",
              message: lastJoinResult?.message || "Facebook still shows Join after the previous Join attempt",
            };
          } else {
            result = inspected;
          }
          bodyText = await visiblePageText(page);
        } catch (error) {
          result = { state: "unknown", reason: "navigation_failed", message: "Facebook navigation failed" };
        }
        normalized = normaliseRunnerResult(result);
        const membershipQuestionVisible = await membershipQuestionEvidence(page);
        signal = safetySignal(result, bodyText, membershipQuestionVisible);
        const hardSafetySignal = signal === "checkpoint" || signal === "membership_question" || ["verification_required", "account_mismatch"].includes(normalized.state);
        const stableResult = ["joined", "already_joined", "skipped_private", "approval_required", "approval_submitted"].includes(normalized.state);
        const retryableResult = signal === "facebook_ui_changed"
          || ["failed", "not_found"].includes(normalized.state)
          || String(result?.reason || "").toLowerCase() === "navigation_failed";
        if (hardSafetySignal || stableResult || !retryableResult || refreshAttempt >= MAX_GROUP_REFRESH_RETRIES) break;
      }
      const message = cleanText(result?.message || normalized.state);
      recordFailureLog(store, runId, item, result, normalized, signal);
      store.updateItem(runId, item.itemId, {
        state: signal === "checkpoint" ? "checkpoint" : signal === "membership_question" ? "failed" : normalized.state,
        action: signal === "checkpoint" ? "paused" : signal ? "stopped" : normalized.action,
        message: signal === "checkpoint"
          ? "Paused for Facebook checkpoint review; this Group was not reported as joined"
          : signal === "membership_question" ? `Auto Join stopped: ${signal}` : message,
        checkedAt: nowIso(),
      });
      const hardSafetyStop = signal === "checkpoint"
        || signal === "membership_question"
        || ["verification_required", "account_mismatch"].includes(normalized.state);
      if (hardSafetyStop) {
        control.unregisterPage?.(page);
        workerPage = null;
        if (signal === "checkpoint" && typeof onAutoPause === "function") {
          const pauseMessage = "Paused for Facebook checkpoint review; inspect the kept tab, wait for the cooldown, then Resume manually";
          const cooldownUntil = Date.now() + effectiveCooldownMs;
          onCooldownStart?.({ durationMs: effectiveCooldownMs, cooldownUntil, nextIndex: index, total: items.length, reason: "checkpoint" });
          store.updateRun(runId, { status: "paused", pausedAt: nowIso(), lastError: pauseMessage });
          onAutoPause(pauseMessage);
          while (pauseRequested() || Date.now() < cooldownUntil) {
            onPauseChange?.(true);
            await control.wait(500);
          }
          onCooldownEnd?.();
          onPauseChange?.(false);
          continue;
        }
        store.markRemaining(runId, "not_processed", `Not processed after ${signal || normalized.state}`);
        const status = signal === "checkpoint" ? "stopped_checkpoint" : "stopped_safety";
        store.updateRun(runId, { status, completedAt: nowIso(), lastError: `Auto Join stopped: ${signal || normalized.state}` });
        control.addDetail(`Auto Join stopped after ${label}: ${signal || normalized.state}`, "error");
        return { success: false, status, error: `Auto Join stopped: ${signal || normalized.state}` };
      }
      const abnormalTab = signal === "facebook_ui_changed"
        || ["failed", "not_found"].includes(normalized.state)
        || String(result?.reason || "").toLowerCase() === "navigation_failed";
      let reachedAbnormalTabLimit = false;
      const keepTabOpen = result?.keepTabOpen === true;
      if (keepTabOpen) {
        control.unregisterPage?.(page);
        workerPage = null;
        control.addDetail(`${label}: optional Participant questions detected; Not Now was clicked and the tab was kept open`, "success");
      } else if (abnormalTab) {
        abnormalTabCount += 1;
        control.unregisterPage?.(page);
        workerPage = null;
        onAbnormalTab?.({ count: abnormalTabCount, limit: 5, label, reason: signal || result?.reason || normalized.state });
        control.addDetail(`${label}: abnormal tab kept open (${abnormalTabCount}/5) — ${message || normalized.state}`, "error");
        if (abnormalTabCount > 5) {
          reachedAbnormalTabLimit = true;
          const pauseMessage = "Paused after more than 5 abnormal tabs; abnormal tabs were left open for manual inspection";
          store.updateRun(runId, { status: "paused", pausedAt: nowIso(), lastError: pauseMessage });
          onAutoPause?.(pauseMessage);
          while (pauseRequested()) {
            onPauseChange?.(true);
            await control.wait(500);
          }
          onPauseChange?.(false);
        }
      } else {
        control.addDetail(`${label}: ${normalized.state}`, normalized.state === "joined" || normalized.state === "already_joined" ? "success" : "info");
      }
      if (!reachedAbnormalTabLimit && index < items.length - 1 && normalized.state !== "already_joined") {
        const cooldownUntil = Date.now() + effectiveCooldownMs;
        onCooldownStart?.({ durationMs: effectiveCooldownMs, cooldownUntil, nextIndex: index + 1, total: items.length });
        await control.wait(effectiveCooldownMs);
        onCooldownEnd?.();
      }
    }
    store.updateRun(runId, { status: "completed", completedAt: nowIso(), lastError: null });
    control.setProgress(98, "Auto Join Groups finished");
    return { success: true, status: "completed", run: store.getRun(runId) };
  } catch (error) {
    if (control.isCancelled?.()) {
      store.markRemaining(runId, "cancelled", "Cancelled by user");
      store.updateRun(runId, { status: "cancelled", completedAt: nowIso(), lastError: "Cancelled by user" });
      throw error;
    }
    store.markRemaining(runId, "not_processed", "Not processed after task failure");
    store.addFailureLog?.(runId, {
      state: "failed",
      reason: "task_failed",
      message: "Auto Join task failed",
    });
    store.updateRun(runId, { status: "failed", completedAt: nowIso(), lastError: "Auto Join task failed" });
    throw error;
  } finally {
    if (workerPage) {
      control.unregisterPage?.(workerPage);
      await workerPage.close().catch(() => {});
    }
  }
}

module.exports = {
  AUTO_JOIN_TASK_TYPE,
  DEFAULT_DATABASE_PATH,
  MAX_IMPORT_CELLS,
  MAX_IMPORT_ITEMS,
  createAutoJoinGroupsImporter,
  createAutoJoinGroupsStore,
  normaliseFacebookGroupUrl,
  previewWorkbook,
  runAutoJoinGroups,
};
