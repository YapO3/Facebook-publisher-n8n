import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  FIELD_NAMES,
  resolveTarget,
} from '../scripts/lark-base-drive-folder-sync.js';

const root = path.resolve(import.meta.dirname, '..');
const workflow = JSON.parse(fs.readFileSync(path.join(root, 'workflows', 'lark-base-drive-folder-sync.json'), 'utf8'));

const folders = {
  pending: 'pending',
  posted: 'posted',
  remarkFolders: { CONVERSION: 'conversion', TESTIMONY: 'testimony', ACCESSORIES: 'accessories' },
  accountFolders: {
    'COMPANY ACCOUNT': new Map([['AINA', 'company-aina']]),
    'PERSONAL ACCOUNT': new Map([['AINA', 'personal-aina']]),
  },
  postedRemarkFolders: { CONVERSION: 'posted-conversion', TESTIMONY: 'posted-testimony', ACCESSORIES: 'posted-accessories' },
  postedAccountFolders: {
    'COMPANY ACCOUNT': new Map([['AINA', 'posted-company-aina']]),
    'PERSONAL ACCOUNT': new Map([['AINA', 'posted-personal-aina']]),
  },
};

test('Base-to-Drive folder workflow has a 30-second schedule and valid connections', () => {
  assert.equal(workflow.name, 'Lark Base to Drive Folder Sync');
  assert.equal(workflow.nodes.find((node) => node.name === 'Every 30 Seconds').parameters.rule.interval[0].secondsInterval, 30);
  assert.equal(workflow.nodes.find((node) => node.name === 'Sync Base Drive Folder Locations').type, 'n8n-nodes-base.executeCommand');
  for (const [source, groups] of Object.entries(workflow.connections)) {
    for (const group of groups.main || []) {
      for (const connection of group) assert.ok(workflow.nodes.some((node) => node.name === connection.node), `${source} points to a missing node`);
    }
  }
});

test('non-posted remark routes to the top-level remark folder', () => {
  assert.deepEqual(resolveTarget({ STATUS: ['PENDING'], REMARK: ['CONVERSION'], SA: 'AINA' }, folders), {
    folderToken: 'conversion',
    route: 'CONVERSION',
  });
});

test('non-posted account remark routes through the SA folder', () => {
  assert.deepEqual(resolveTarget({ STATUS: ['CATAGORIZED'], REMARK: ['PERSONAL ACCOUNT'], SA: 'AINA' }, folders), {
    folderToken: 'personal-aina',
    route: 'PERSONAL ACCOUNT/AINA',
  });
});

test('posted remark routes under POSTED and preserves account SA nesting', () => {
  assert.deepEqual(resolveTarget({ STATUS: ['POSTED'], REMARK: ['COMPANY ACCOUNT'], SA: 'AINA' }, folders), {
    folderToken: 'posted-company-aina',
    route: 'POSTED/COMPANY ACCOUNT/AINA',
  });
  assert.deepEqual(resolveTarget({ STATUS: ['POSTED'], REMARK: ['ACCESSORIES'], SA: 'AINA' }, folders), {
    folderToken: 'posted-accessories',
    route: 'POSTED/ACCESSORIES',
  });
});

test('blank non-posted remark returns the file to PENDING', () => {
  assert.deepEqual(resolveTarget({ STATUS: ['PENDING'], REMARK: [], SA: 'AINA' }, folders), {
    folderToken: 'pending',
    route: 'PENDING',
  });
});

test('unsupported posted record without remark is rejected', () => {
  assert.throws(() => resolveTarget({ STATUS: ['POSTED'], REMARK: [], SA: 'AINA' }, folders), /requires REMARK/);
  assert.equal(FIELD_NAMES.driveLink, 'DRIVE LINK');
});

test('folder sync source contract keeps DRIVE LINK as the field to update after a verified move', () => {
  assert.equal(FIELD_NAMES.driveLink, 'DRIVE LINK');
  assert.equal(FIELD_NAMES.status, 'STATUS');
  assert.equal(FIELD_NAMES.remark, 'REMARK');
});
