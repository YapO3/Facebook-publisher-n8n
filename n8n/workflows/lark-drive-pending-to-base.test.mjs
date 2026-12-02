import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  FIELD_NAMES,
  buildValues,
  buildFinalFilename,
  pendingUploadDate,
  driveTokenFromLink,
  nextRecordId,
  parseFilename,
  resolveSelectOptionName,
} from '../scripts/lark-drive-pending-to-base.js';

const root = path.resolve(import.meta.dirname, '..');
const workflow = JSON.parse(fs.readFileSync(path.join(root, 'workflows', 'lark-drive-pending-to-base.json'), 'utf8'));

test('pending Drive-to-Base workflow has a 30-second schedule and valid connections', () => {
  assert.equal(workflow.name, 'Lark Drive PENDING to Base Metadata Sync');
  assert.equal(workflow.nodes.find((node) => node.name === 'Every 30 Seconds').parameters.rule.interval[0].secondsInterval, 30);
  assert.equal(workflow.nodes.find((node) => node.name === 'Sync PENDING Drive Files to Base').type, 'n8n-nodes-base.executeCommand');
  for (const [source, groups] of Object.entries(workflow.connections)) {
    for (const group of groups.main || []) {
      for (const connection of group) assert.ok(workflow.nodes.some((node) => node.name === connection.node), `${source} points to a missing node`);
    }
  }
});

test('filename parser maps the four naming sections', () => {
  assert.deepEqual(parseFilename('COMPANY_YAMAHA NVX_John_Raya Promo.mp4'), {
    theme: 'COMPANY',
    motorModel: 'YAMAHA NVX',
    sa: 'John',
    title: 'Raya Promo',
  });
  assert.match(parseFilename('COMPANY_ONLY_THREE.mp4').error, /exactly four/);
  assert.match(parseFilename('COMPANY_MODEL_SA_TITLE.mov').error, /Only \.mp4/);
});

test('value builder uses Base field IDs and sets Pending status', () => {
  const schema = {
    id: { id: 'id-id' },
    theme: { id: 'theme-id' },
    motorModel: { id: 'model-id' },
    sa: { id: 'sa-id', type: 'text' },
    title: { id: 'title-id' },
    editedDate: { id: 'edited-date-id' },
    driveLink: { id: 'link-id' },
    video: { id: 'video-id' },
    thumbnail: { id: 'thumbnail-id' },
    status: { id: 'status-id' },
  };
  assert.deepEqual(buildValues({ url: 'https://example.larksuite.com/drive/file/file-token', created_time: '1796184960' }, {
    theme: 'COMPANY', motorModel: 'YAMAHA NVX', sa: 'John', title: 'Raya Promo',
  }, schema, true, 'RHM_20261202_001'), {
    'id-id': 'RHM_20261202_001',
    'theme-id': ['COMPANY'],
    'model-id': 'YAMAHA NVX',
    'sa-id': 'John',
    'title-id': 'Raya Promo',
    'edited-date-id': '2026-12-02 12:16',
    'link-id': 'https://example.larksuite.com/drive/file/file-token',
    'status-id': ['PENDING'],
  });
});

test('value builder writes a single-select SA as one option value', () => {
  const schema = {
    id: { id: 'id-id' },
    theme: { id: 'theme-id' },
    motorModel: { id: 'model-id' },
    sa: { id: 'sa-id', type: 'select' },
    title: { id: 'title-id' },
    editedDate: { id: 'edited-date-id' },
    driveLink: { id: 'link-id' },
    status: { id: 'status-id' },
  };
  assert.deepEqual(buildValues({ url: 'https://example.larksuite.com/drive/file/file-token', created_time: '1796184960' }, {
    theme: 'CONVERSION', motorModel: 'AVETA VANGUARD 180', sa: 'MUIZ', title: 'MUIZ bajet',
  }, schema, true, 'RHM_20261202_001'), {
    'id-id': 'RHM_20261202_001',
    'theme-id': ['CONVERSION'],
    'model-id': 'AVETA VANGUARD 180',
    'sa-id': ['MUIZ'],
    'title-id': 'MUIZ bajet',
    'edited-date-id': '2026-12-02 12:16',
    'link-id': 'https://example.larksuite.com/drive/file/file-token',
    'status-id': ['PENDING'],
  });
});

test('single-select SA matching is case-insensitive and rejects unknown options', () => {
  const field = { options: [{ name: 'MUIZ' }, { name: 'AINA' }] };
  assert.equal(resolveSelectOptionName(field, 'muiz'), 'MUIZ');
  assert.equal(resolveSelectOptionName(field, 'unknown'), '');
});

test('Drive link identity is stable for duplicate checks', () => {
  assert.equal(driveTokenFromLink('https://example.larksuite.com/drive/file/abc123'), 'abc123');
  assert.equal(driveTokenFromLink(''), '');
  assert.equal(FIELD_NAMES.driveLink, 'DRIVE LINK');
});

test('EDITED DATE uses the PENDING upload timestamp in Malaysia time', () => {
  assert.equal(pendingUploadDate({ created_time: '1796184960' }), '2026-12-02 12:16');
  assert.equal(pendingUploadDate({ created_time: 'not-a-timestamp' }), '');
});

test('ID uses the RHM date and zero-padded daily counter format', () => {
  assert.equal(nextRecordId([], new Date('2026-12-02T01:00:00.000Z')), 'RHM_20261202_001');
  assert.equal(nextRecordId([{ ID: 'RHM_20261202_001' }, { ID: 'RHM_20261202_007' }], new Date('2026-12-02T01:00:00.000Z')), 'RHM_20261202_008');
});

test('final Drive filename uses the Base TITLE with the mp4 extension', () => {
  assert.equal(buildFinalFilename('Raya Promo'), 'Raya Promo.mp4');
  assert.equal(buildFinalFilename('  Raya Promo  '), 'Raya Promo.mp4');
  assert.throws(() => buildFinalFilename(''), /TITLE must be non-empty/);
});
