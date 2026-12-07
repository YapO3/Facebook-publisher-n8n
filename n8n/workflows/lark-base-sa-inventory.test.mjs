import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildFieldUpdatePayload,
  existingFolderNames,
  fieldOptionNames,
  missingNames,
  normalizeName,
  uniqueNames,
} from '../scripts/lark-base-sa-inventory.js';

const root = path.resolve(import.meta.dirname, '..');
const workflow = JSON.parse(fs.readFileSync(path.join(root, 'workflows', 'lark-base-sa-inventory.json'), 'utf8'));

test('SA inventory workflow runs every 30 seconds and has valid connections', () => {
  assert.equal(workflow.name, 'Lark Base SA Inventory to Drive Folders');
  assert.equal(workflow.nodes.find((node) => node.name === 'Every 30 Seconds').parameters.rule.interval[0].secondsInterval, 30);
  assert.equal(workflow.nodes.find((node) => node.name === 'Sync SA Inventory').type, 'n8n-nodes-base.executeCommand');
  for (const [source, groups] of Object.entries(workflow.connections)) {
    for (const group of groups.main || []) {
      for (const connection of group) assert.ok(workflow.nodes.some((node) => node.name === connection.node), `${source} points to a missing node`);
    }
  }
});

test('SA names are trimmed and deduplicated case-insensitively', () => {
  assert.equal(normalizeName({ name: ' AINA ' }), 'AINA');
  assert.deepEqual(uniqueNames(['AIMAN', ' aiman ', '', null, 'AINA']), ['AIMAN', 'AINA']);
});

test('missing options preserve existing option configuration', () => {
  const field = {
    name: 'SA',
    type: 'select',
    multiple: false,
    default_value: null,
    options: [{ name: 'AINA', hue: 'Orange', lightness: 'Lighter' }],
  };
  assert.deepEqual(fieldOptionNames(field), ['AINA']);
  assert.deepEqual(missingNames(['AINA', 'AIMAN'], fieldOptionNames(field)), ['AIMAN']);
  const payload = buildFieldUpdatePayload(field, ['AINA', 'AIMAN']);
  assert.equal(payload.type, 'select');
  assert.equal(payload.options[0].hue, 'Orange');
  assert.deepEqual(payload.options.map((option) => option.name), ['AINA', 'AIMAN']);
});

test('folder checks are restricted to direct folder children', () => {
  assert.deepEqual(existingFolderNames([
    { type: 'folder', name: 'AIMAN' },
    { type: 'file', name: 'AIMAN.mp4' },
    { type: 'folder', name: ' AINA ' },
  ]), ['AIMAN', 'AINA']);
});
