'use strict';

// [RULE: lark-base.drive-folder-sync]

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = process.env.N8N_PROJECT_ROOT || path.resolve(__dirname, '..');
const TEMP_ROOT = path.join(ROOT, 'temp', 'base-drive-folder-sync');
const LOCK_PATH = path.join(ROOT, 'temp', 'base-drive-folder-sync.lock');
const MAX_BATCH_SIZE = 200;
const VERIFY_ATTEMPTS = 5;
const VERIFY_DELAY_MS = 750;

const FIELD_NAMES = Object.freeze({
  driveLink: 'DRIVE LINK',
  status: 'STATUS',
  remark: 'REMARK',
  sa: 'SA',
});

const ACCOUNT_REMARKS = new Set(['COMPANY ACCOUNT', 'PERSONAL ACCOUNT']);
const REMARK_FOLDERS = new Set(['CONVERSION', 'TESTIMONY', 'ACCESSORIES']);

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
  if (response?.ok !== true) throw new Error(response?.error?.message || 'Lark CLI returned an error.');
  return response;
}

function normalizeName(value) {
  if (Array.isArray(value)) return normalizeName(value[0]);
  if (value && typeof value === 'object') return normalizeName(value.name || value.text || value.value || value.url || '');
  return String(value || '').trim();
}

function normalizeKey(value) {
  return normalizeName(value).toLocaleUpperCase();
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
    baseToken: requiredEnv('N8N_LARK_PENDING_BASE_TOKEN'),
    tableId: requiredEnv('N8N_LARK_PENDING_TABLE_ID'),
    parentFolderToken: requiredEnv('N8N_LARK_PENDING_DRIVE_PARENT_FOLDER_TOKEN'),
    pendingFolderToken: requiredEnv('N8N_LARK_PENDING_DRIVE_FOLDER_TOKEN'),
    personalFolderToken: requiredEnv('N8N_LARK_SA_PERSONAL_FOLDER_TOKEN'),
    companyFolderToken: requiredEnv('N8N_LARK_SA_COMPANY_FOLDER_TOKEN'),
    postedPersonalFolderToken: requiredEnv('N8N_LARK_SA_POSTED_PERSONAL_FOLDER_TOKEN'),
    postedCompanyFolderToken: requiredEnv('N8N_LARK_SA_POSTED_COMPANY_FOLDER_TOKEN'),
  };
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
    const field = byName.get(name);
    if (!field) throw new Error(`Required Base field is missing: ${name}.`);
    resolved[key] = field;
  }
  if (!['text', 'select'].includes(resolved.sa.type)) throw new Error('SA must be a text or single-select field.');
  if (resolved.status.type !== 'select' || resolved.status.multiple === true) throw new Error('STATUS must be a single-select field.');
  if (resolved.remark.type !== 'select' || resolved.remark.multiple === true) throw new Error('REMARK must be a single-select field.');
  if (resolved.driveLink.type !== 'text') throw new Error('DRIVE LINK must be a text field.');
  return resolved;
}

function listFolderItems(folderToken) {
  const items = [];
  let pageToken = '';
  do {
    // lark-cli 1.0.98 accepts the flat files-list flags reliably through Windows cmd.
    const args = [
      'drive', 'files', 'list',
      '--folder-token', folderToken,
      '--page-size', '200',
      '--format', 'json',
      '--as', 'user',
    ];
    if (pageToken) args.push('--page-token', pageToken);
    const response = runLark(args);
    const data = response.data || {};
    items.push(...(Array.isArray(data.files) ? data.files : []));
    if (!data.has_more) break;
    const next = String(data.next_page_token || '').trim();
    if (!next || next === pageToken) throw new Error(`Drive folder pagination failed for ${folderToken}.`);
    pageToken = next;
  } while (true);
  return items;
}

function folderMap(items) {
  return new Map(items
    .filter((item) => item?.type === 'folder' && item.token)
    .map((item) => [normalizeKey(item.name), item]));
}

function requiredFolder(map, name, location) {
  const folder = map.get(normalizeKey(name));
  if (!folder) throw new Error(`Required Drive folder is missing: ${location}/${name}.`);
  return folder;
}

function buildFolderTree(config, records = []) {
  const rootItems = listFolderItems(config.parentFolderToken);
  const root = folderMap(rootItems);
  const pending = requiredFolder(root, 'PENDING', 'root');
  const posted = requiredFolder(root, 'POSTED', 'root');
  if (pending.token !== config.pendingFolderToken) throw new Error('Configured PENDING folder is not inside the configured Drive parent.');

  const remarkFolders = {};
  for (const name of REMARK_FOLDERS) remarkFolders[name] = requiredFolder(root, name, 'root').token;

  const accountRoots = {
    'COMPANY ACCOUNT': requiredFolder(root, 'COMPANY ACCOUNT', 'root').token,
    'PERSONAL ACCOUNT': requiredFolder(root, 'PERSONAL ACCOUNT', 'root').token,
  };
  const accountFolders = {};
  const neededNonPostedAccounts = new Set(records
    .filter((record) => normalizeKey(record[FIELD_NAMES.status]) !== 'POSTED')
    .map((record) => normalizeKey(record[FIELD_NAMES.remark])));
  for (const [remark, token] of Object.entries(accountRoots)) {
    accountFolders[remark] = neededNonPostedAccounts.has(remark)
      ? new Map([...folderMap(listFolderItems(token))].map(([key, item]) => [key, item.token]))
      : new Map();
  }

  const postedFolders = folderMap(listFolderItems(posted.token));
  const postedRemarkFolders = {};
  for (const name of REMARK_FOLDERS) postedRemarkFolders[name] = requiredFolder(postedFolders, name, 'POSTED').token;

  const postedAccountFolders = {};
  for (const [remark, expectedToken] of Object.entries({
    'COMPANY ACCOUNT': config.postedCompanyFolderToken,
    'PERSONAL ACCOUNT': config.postedPersonalFolderToken,
  })) {
    const folder = requiredFolder(postedFolders, remark, 'POSTED');
    if (folder.token !== expectedToken) throw new Error(`Configured POSTED/${remark} folder is not inside POSTED.`);
    const needed = records.some((record) => normalizeKey(record[FIELD_NAMES.status]) === 'POSTED'
      && normalizeKey(record[FIELD_NAMES.remark]) === remark);
    postedAccountFolders[remark] = needed
      ? new Map([...folderMap(listFolderItems(folder.token))].map(([key, item]) => [key, item.token]))
      : new Map();
  }

  const allFolders = new Set([
    config.parentFolderToken,
    pending.token,
    posted.token,
    ...Object.values(remarkFolders),
    ...Object.values(accountRoots),
    ...Object.values(postedRemarkFolders),
    ...Object.values(accountFolders).flatMap((folders) => [...folders.values()]),
    ...Object.values(postedAccountFolders).flatMap((folders) => [...folders.values()]),
  ]);

  return {
    pending: pending.token,
    posted: posted.token,
    remarkFolders,
    accountRoots,
    accountFolders,
    postedRemarkFolders,
    postedAccountFolders,
    allFolders: [...allFolders],
  };
}

function resolveTarget(record, folders) {
  const status = normalizeKey(record[FIELD_NAMES.status]);
  const remark = normalizeKey(record[FIELD_NAMES.remark]);
  const sa = normalizeKey(record[FIELD_NAMES.sa]);

  if (!remark) {
    if (status === 'POSTED') throw new Error('POSTED record requires REMARK before Drive routing.');
    return { folderToken: folders.pending, route: 'PENDING' };
  }

  if (!ACCOUNT_REMARKS.has(remark) && !REMARK_FOLDERS.has(remark)) {
    throw new Error(`Unsupported REMARK option for Drive routing: ${remark}.`);
  }

  if (ACCOUNT_REMARKS.has(remark)) {
    if (!sa) throw new Error(`${remark} routing requires SA.`);
    const accountFolders = status === 'POSTED' ? folders.postedAccountFolders[remark] : folders.accountFolders[remark];
    const folderToken = accountFolders?.get(sa);
    if (!folderToken) throw new Error(`SA folder is missing for ${status === 'POSTED' ? 'POSTED/' : ''}${remark}/${sa}.`);
    return { folderToken, route: `${status === 'POSTED' ? 'POSTED/' : ''}${remark}/${sa}` };
  }

  const folderToken = status === 'POSTED' ? folders.postedRemarkFolders[remark] : folders.remarkFolders[remark];
  if (!folderToken) throw new Error(`Drive folder is missing for ${status === 'POSTED' ? 'POSTED/' : ''}${remark}.`);
  return { folderToken, route: `${status === 'POSTED' ? 'POSTED/' : ''}${remark}` };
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

function acquireLock() {
  fs.mkdirSync(path.dirname(LOCK_PATH), { recursive: true });
  try {
    const fd = fs.openSync(LOCK_PATH, 'wx');
    fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }), 'utf8');
    return fd;
  } catch (error) {
    if (error?.code !== 'EEXIST') throw error;
    return null;
  }
}

function releaseLock(fd) {
  if (fd === null || fd === undefined) return;
  try { fs.closeSync(fd); } finally { fs.rmSync(LOCK_PATH, { force: true }); }
}

function writeJsonFile(value, filename) {
  fs.mkdirSync(TEMP_ROOT, { recursive: true });
  const file = path.join(TEMP_ROOT, filename);
  fs.writeFileSync(file, JSON.stringify(value), 'utf8');
  return file;
}

function updateDriveLink(config, schema, recordId, driveLink) {
  const file = writeJsonFile({
    update_records: {
      [recordId]: { [schema.driveLink.id]: driveLink },
    },
  }, `drive-link-update-${process.pid}-${Date.now()}.json`);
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

function moveFile(fileToken, folderToken) {
  return runLark([
    'drive', '+move',
    '--file-token', fileToken,
    '--type', 'file',
    '--folder-token', folderToken,
    '--as', 'user',
  ]);
}

function wait(milliseconds) {
  execFileSync(process.execPath, ['-e', `setTimeout(() => {}, ${milliseconds})`], { windowsHide: true });
}

function verifyFileInFolder(fileToken, folderToken) {
  for (let attempt = 1; attempt <= VERIFY_ATTEMPTS; attempt += 1) {
    const found = listFolderItems(folderToken).find((item) => item?.type === 'file' && item.token === fileToken);
    if (found) return found;
    if (attempt < VERIFY_ATTEMPTS) wait(VERIFY_DELAY_MS);
  }
  return null;
}

function syncRecord(config, schema, record, folders, currentParents, dryRun) {
  const fileToken = driveTokenFromLink(record[FIELD_NAMES.driveLink]);
  if (!fileToken) return { skipped: true, recordId: record.record_id || '', reason: 'Record has no DRIVE LINK.' };
  const target = resolveTarget(record, folders);
  const alreadyInTarget = listFolderItems(target.folderToken).some((item) => item?.type === 'file' && item.token === fileToken);
  if (alreadyInTarget) {
    return { recordId: record.record_id || '', fileToken, route: target.route, moved: false, verified: true };
  }
  if (dryRun) {
    return { recordId: record.record_id || '', fileToken, route: target.route, moved: false, dryRun: true };
  }
  moveFile(fileToken, target.folderToken);
  const verifiedFile = verifyFileInFolder(fileToken, target.folderToken);
  if (!verifiedFile) {
    throw new Error(`Drive move returned but verification failed for route ${target.route}.`);
  }
  const canonicalLink = normalizeLink(verifiedFile.url);
  if (!canonicalLink) throw new Error(`Drive move verified but returned no canonical URL for ${fileToken}.`);
  updateDriveLink(config, schema, record.record_id, canonicalLink);
  return {
    recordId: record.record_id || '',
    fileToken,
    route: target.route,
    moved: true,
    verified: true,
    driveLinkUpdated: true,
    driveLink: canonicalLink,
  };
}

function syncBaseDriveFolders({ dryRun = false } = {}) {
  const config = configFromEnvironment();
  const lock = acquireLock();
  if (lock === null) return { success: true, mode: dryRun ? 'dry-run' : 'sync', locked: true, moved: [], errors: [] };

  try {
    const schema = fieldSchema(config);
    const records = listBaseRecords(config);
    const folders = buildFolderTree(config, records);

    const moved = [];
    const skipped = [];
    const errors = [];
    for (const record of records) {
      try {
        const result = syncRecord(config, schema, record, folders, null, dryRun);
        if (result.skipped) skipped.push(result);
        else moved.push(result);
      } catch (error) {
        errors.push({ recordId: record.record_id || '', driveLink: normalizeLink(record[FIELD_NAMES.driveLink]), reason: String(error.message || error) });
      }
    }

    return {
      success: errors.length === 0,
      mode: dryRun ? 'dry-run' : 'sync',
      locked: false,
      recordsSeen: records.length,
      moved,
      skipped,
      errors,
    };
  } finally {
    releaseLock(lock);
  }
}

function main() {
  try {
    process.stdout.write(`${JSON.stringify(syncBaseDriveFolders({ dryRun: process.argv.includes('--dry-run') }))}\n`);
  } catch (error) {
    process.stdout.write(`${JSON.stringify({ success: false, error: String(error.message || error) })}\n`);
    process.exitCode = 1;
  }
}

if (require.main === module) main();

module.exports = {
  ACCOUNT_REMARKS,
  FIELD_NAMES,
  REMARK_FOLDERS,
  buildFolderTree,
  driveTokenFromLink,
  normalizeKey,
  normalizeLink,
  normalizeName,
  resolveTarget,
  syncBaseDriveFolders,
};
