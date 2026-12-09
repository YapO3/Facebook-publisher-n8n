'use strict';

// [RULE: lark-base.sa-inventory]

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const ROOT = process.env.N8N_PROJECT_ROOT || path.resolve(__dirname, '..');
const TEMP_ROOT = path.join(ROOT, 'temp', 'sa-inventory');
const LOCK_PATH = path.join(ROOT, 'temp', 'sa-inventory.lock');
const MAX_BATCH_SIZE = 200;
const OPTION_HUES = Object.freeze(['Red', 'Orange', 'Yellow', 'Green', 'Turquoise', 'Blue', 'Purple', 'Carmine', 'Wathet']);

function requiredEnv(name) {
  const value = String(process.env[name] || '').trim();
  if (!value) throw new Error(`${name} is not configured.`);
  return value;
}

function optionValue(name) {
  const index = process.argv.indexOf(name);
  if (index >= 0) return String(process.argv[index + 1] || '').trim();
  const prefix = `${name}=`;
  const inline = process.argv.find((argument) => argument.startsWith(prefix));
  return inline ? inline.slice(prefix.length).trim() : '';
}

function runLark(args) {
  const command = process.platform === 'win32' ? (process.env.ComSpec || 'cmd.exe') : 'lark-cli';
  const profile = optionValue('--profile');
  const cliArgs = profile ? ['--profile', profile, ...args] : args;
  const commandArgs = process.platform === 'win32'
    ? ['/d', '/s', '/c', ['lark-cli.cmd', ...cliArgs].map((value) => {
      const text = String(value);
      return /[\s"]/.test(text) ? `"${text.replace(/"/g, '\\"')}"` : text;
    }).join(' ')]
    : cliArgs;

  let output;
  try {
    output = execFileSync(command, commandArgs, {
      cwd: ROOT,
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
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

function configFromEnvironment() {
  const foldersOnly = process.argv.includes('--folders-only');
  return {
    baseToken: optionValue('--base-token') || requiredEnv('N8N_LARK_SA_BASE_TOKEN'),
    inventoryTableId: optionValue('--inventory-table-id') || requiredEnv('N8N_LARK_SA_INVENTORY_TABLE_ID'),
    editedTableId: optionValue('--edited-table-id') || (foldersOnly ? '' : requiredEnv('N8N_LARK_SA_EDITED_TABLE_ID')),
    personalFolderToken: optionValue('--personal-folder-token') || requiredEnv('N8N_LARK_SA_PERSONAL_FOLDER_TOKEN'),
    companyFolderToken: optionValue('--company-folder-token') || requiredEnv('N8N_LARK_SA_COMPANY_FOLDER_TOKEN'),
    postedPersonalFolderToken: optionValue('--posted-personal-folder-token') || requiredEnv('N8N_LARK_SA_POSTED_PERSONAL_FOLDER_TOKEN'),
    postedCompanyFolderToken: optionValue('--posted-company-folder-token') || requiredEnv('N8N_LARK_SA_POSTED_COMPANY_FOLDER_TOKEN'),
  };
}

function fieldGet(config, tableId) {
  const response = runLark([
    'base', '+field-get',
    '--base-token', config.baseToken,
    '--table-id', tableId,
    '--field-id', 'SA',
    '--format', 'json',
    '--as', 'user',
  ]);
  const field = response.data?.field;
  if (!field) throw new Error(`SA field is missing from table ${tableId}.`);
  return field;
}

function normalizeName(value) {
  if (Array.isArray(value)) return value.flatMap(normalizeName);
  if (value && typeof value === 'object') return normalizeName(value.name || value.text || value.value || '');
  return String(value || '').trim();
}

function uniqueNames(values) {
  const names = [];
  const seen = new Set();
  for (const value of values) {
    const name = normalizeName(value);
    if (!name) continue;
    const key = name.toLocaleUpperCase();
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  return names;
}

function listInventoryRecords(config) {
  const response = runLark([
    'base', '+record-list',
    '--base-token', config.baseToken,
    '--table-id', config.inventoryTableId,
    '--field-id', 'SA',
    '--format', 'json',
    '--limit', String(MAX_BATCH_SIZE),
    '--as', 'user',
  ]);
  const data = response.data || {};
  const fieldNames = Array.isArray(data.fields) ? data.fields : [];
  const saIndex = Math.max(0, fieldNames.indexOf('SA'));
  const rows = Array.isArray(data.data) ? data.data : [];
  const recordIds = Array.isArray(data.record_id_list) ? data.record_id_list : [];
  return rows.map((row, index) => ({
    record_id: recordIds[index] || '',
    SA: Array.isArray(row) ? row[saIndex] ?? null : row?.SA ?? null,
  }));
}

function fieldOptionNames(field) {
  return uniqueNames((Array.isArray(field.options) ? field.options : []).map((option) => option?.name));
}

function buildFieldUpdatePayload(field, names) {
  const existingOptions = Array.isArray(field.options) ? field.options : [];
  const existingByKey = new Map(existingOptions.map((option) => [String(option.name || '').trim().toLocaleUpperCase(), option]));
  const allNames = uniqueNames([...existingOptions.map((option) => option?.name), ...names]);
  return {
    name: field.name || 'SA',
    type: 'select',
    multiple: false,
    default_value: field.default_value ?? null,
    options: allNames.map((name, index) => {
      const current = existingByKey.get(name.toLocaleUpperCase());
      return current || { name, hue: OPTION_HUES[index % OPTION_HUES.length], lightness: 'Lighter' };
    }),
  };
}

function missingNames(names, existingNames) {
  const existing = new Set(existingNames.map((name) => String(name).trim().toLocaleUpperCase()));
  return names.filter((name) => !existing.has(name.toLocaleUpperCase()));
}

function listFolderItems(folderToken) {
  const items = [];
  let pageToken = '';
  do {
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
    if (!next || next === pageToken) throw new Error('Drive folder pagination returned no usable next_page_token.');
    pageToken = next;
  } while (true);
  return items;
}

function existingFolderNames(items) {
  return uniqueNames(items.filter((item) => item?.type === 'folder').map((item) => item?.name));
}

function writeJsonFile(value, filename) {
  fs.mkdirSync(TEMP_ROOT, { recursive: true });
  const file = path.join(TEMP_ROOT, filename);
  fs.writeFileSync(file, JSON.stringify(value), 'utf8');
  return file;
}

function stateFilePath(config) {
  const profile = optionValue('--profile') || 'default';
  const key = crypto.createHash('sha256')
    .update(`${profile}:${config.baseToken}:${config.inventoryTableId}`)
    .digest('hex')
    .slice(0, 16);
  return path.join(TEMP_ROOT, `known-sa-names-${key}.json`);
}

function readKnownNames(config) {
  const file = stateFilePath(config);
  if (!fs.existsSync(file)) return null;
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`The SA inventory state file is invalid: ${error.message}`);
  }
  if (!Array.isArray(parsed?.names)) throw new Error('The SA inventory state file has no names array.');
  return new Set(uniqueNames(parsed.names).map((name) => name.toLocaleUpperCase()));
}

function writeKnownNames(config, names) {
  fs.mkdirSync(TEMP_ROOT, { recursive: true });
  fs.writeFileSync(stateFilePath(config), JSON.stringify({ names: uniqueNames(names) }), 'utf8');
}

function updateEditedOptions(config, field, names, dryRun) {
  const missing = missingNames(names, fieldOptionNames(field));
  if (missing.length === 0) return { added: [], updated: false };
  if (dryRun) return { added: missing, updated: false, dryRun: true };
  const file = writeJsonFile(buildFieldUpdatePayload(field, names), `field-update-${process.pid}-${Date.now()}.json`);
  try {
    runLark([
      'base', '+field-update',
      '--base-token', config.baseToken,
      '--table-id', config.editedTableId,
      '--field-id', field.id,
      '--json', `@${path.relative(ROOT, file)}`,
      '--format', 'json',
      '--as', 'user',
      '--yes',
    ]);
  } finally {
    fs.rmSync(file, { force: true });
  }
  return { added: missing, updated: true };
}

function ensureFolders(names, parents, dryRun) {
  const created = [];
  const existing = [];
  const errors = [];
  for (const parent of parents) {
    let items;
    try {
      items = listFolderItems(parent.token);
    } catch (error) {
      errors.push({ parent: parent.label, name: '', error: String(error.message || error) });
      continue;
    }
    const current = new Set(existingFolderNames(items).map((name) => name.toLocaleUpperCase()));
    for (const name of names) {
      if (current.has(name.toLocaleUpperCase())) {
        existing.push({ parent: parent.label, name });
        continue;
      }
      if (dryRun) {
        created.push({ parent: parent.label, name, dryRun: true });
        current.add(name.toLocaleUpperCase());
        continue;
      }
      try {
        const response = runLark([
          'drive', '+create-folder',
          '--folder-token', parent.token,
          '--name', name,
          '--format', 'json',
          '--as', 'user',
        ]);
        created.push({ parent: parent.label, name, data: response.data || {} });
        current.add(name.toLocaleUpperCase());
      } catch (error) {
        errors.push({ parent: parent.label, name, error: String(error.message || error) });
      }
    }
  }
  return { created, existing, errors };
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

function syncSaInventory({ dryRun = false } = {}) {
  const config = configFromEnvironment();
  const foldersOnly = process.argv.includes('--folders-only');
  const newOnly = process.argv.includes('--new-only');
  const lock = acquireLock();
  if (lock === null) return { success: true, mode: dryRun ? 'dry-run' : 'sync', locked: true };
  try {
    if (!foldersOnly) {
      const inventoryField = fieldGet(config, config.inventoryTableId);
      const editedField = fieldGet(config, config.editedTableId);
      if (!['text', 'select'].includes(inventoryField.type)) throw new Error('SA INVENTORY.SA must be a text or select field.');
      if (editedField.type !== 'select' || editedField.multiple === true) throw new Error('EDITED.SA must be a single-select field.');
    }

    const names = uniqueNames(listInventoryRecords(config).map((record) => record.SA));
    const knownNames = newOnly ? readKnownNames(config) : null;
    if (newOnly && knownNames === null && !dryRun) {
      writeKnownNames(config, names);
      return {
        success: true,
        mode: 'sync',
        newOnly: true,
        seeded: true,
        names,
        options: { added: [], updated: false, skipped: 'folders-only' },
        folders: { created: [], existing: [] },
        errors: [],
      };
    }
    const namesToCreate = newOnly && knownNames
      ? names.filter((name) => !knownNames.has(name.toLocaleUpperCase()))
      : names;
    const options = foldersOnly
      ? { added: [], updated: false, skipped: 'folders-only' }
      : updateEditedOptions(config, fieldGet(config, config.editedTableId), names, dryRun);
    const folders = ensureFolders(newOnly ? namesToCreate : names, [
      { label: 'PERSONAL ACCOUNT', token: config.personalFolderToken },
      { label: 'COMPANY ACCOUNT', token: config.companyFolderToken },
      { label: 'POSTED/PERSONAL ACCOUNT', token: config.postedPersonalFolderToken },
      { label: 'POSTED/COMPANY ACCOUNT', token: config.postedCompanyFolderToken },
    ], dryRun);
    if (newOnly && knownNames && folders.errors.length === 0 && !dryRun) {
      writeKnownNames(config, [...knownNames, ...namesToCreate]);
    }
    return {
      success: folders.errors.length === 0,
      mode: dryRun ? 'dry-run' : 'sync',
      newOnly,
      locked: false,
      names,
      namesToCreate,
      options,
      folders: { created: folders.created, existing: folders.existing },
      errors: folders.errors,
    };
  } finally {
    releaseLock(lock);
  }
}

function main() {
  try {
    process.stdout.write(`${JSON.stringify(syncSaInventory({ dryRun: process.argv.includes('--dry-run') }))}\n`);
  } catch (error) {
    process.stdout.write(`${JSON.stringify({ success: false, error: String(error.message || error) })}\n`);
    process.exitCode = 1;
  }
}

if (require.main === module) main();

module.exports = {
  buildFieldUpdatePayload,
  existingFolderNames,
  fieldOptionNames,
  missingNames,
  normalizeName,
  syncSaInventory,
  uniqueNames,
};
