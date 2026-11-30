import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import bridge from '../scripts/lark-base-tiktok-bridge.js';

const root = path.resolve(import.meta.dirname, '..');
const readJson = (name) => JSON.parse(fs.readFileSync(path.join(root, 'workflows', name), 'utf8'));

test('Lark Base bridge workflows are valid and do not edit TikTok UI files', () => {
  const ingress = readJson('lark-base-tiktok-ingress.json');
  const poll = readJson('lark-base-tiktok-poll.json');
  assert.equal(ingress.nodes.find((node) => node.name === 'Lark Base Webhook').parameters.path, 'lark-base-tiktok-ingest');
  assert.equal(ingress.name, 'Lark Base Auto Post Pending Ingress');
  assert.equal(poll.name, 'Lark Base Auto Post Pending Poll');
  assert.equal(poll.nodes.find((node) => node.name === 'Every 30 Seconds').parameters.rule.interval[0].secondsInterval, 30);
  assert.equal(fs.existsSync(path.join(root, '..', 'public', 'schedule-post.html')), true);
  assert.equal(fs.existsSync(path.join(root, '..', 'public', 'tiktok-post.html')), true);
  assert.equal(fs.existsSync(path.join(root, '..', 'public', 'js', 'tiktok-post.js')), true);
  assert.match(fs.readFileSync(path.join(root, 'scripts', 'lark-base-tiktok-bridge.js'), 'utf8'), /MAX_VIDEO_BYTES/);
  assert.match(fs.readFileSync(path.join(root, 'scripts', 'lark-base-tiktok-bridge.js'), 'utf8'), /MAX_VIDEO_MB/);
  assert.match(fs.readFileSync(path.join(root, 'scripts', 'lark-base-tiktok-bridge.js'), 'utf8'), /api\/ai-caption\/jobs/);
  assert.match(fs.readFileSync(path.join(root, 'scripts', 'lark-base-tiktok-bridge.js'), 'utf8'), /quickUploadPending: false/);
  assert.match(fs.readFileSync(path.join(root, 'scripts', 'lark-base-tiktok-bridge.js'), 'utf8'), /N8N_LARK_PUBLISH_AT_FIELD_ID/);
  assert.match(fs.readFileSync(path.join(root, 'scripts', 'lark-base-tiktok-bridge.js'), 'utf8'), /scheduleNeedsVideo/);
  assert.match(fs.readFileSync(path.join(root, 'scripts', 'lark-base-tiktok-bridge.js'), 'utf8'), /schedules\/reschedule/);
  assert.match(fs.readFileSync(path.join(root, 'scripts', 'lark-base-tiktok-bridge.js'), 'utf8'), /baseBaselineInitialized/);
  assert.match(fs.readFileSync(path.join(root, 'scripts', 'lark-base-tiktok-bridge.js'), 'utf8'), /scheduleStatusBackfill/);
  assert.match(fs.readFileSync(path.join(root, 'scripts', 'lark-base-tiktok-bridge.js'), 'utf8'), /scheduleStatusLabel/);
  assert.match(fs.readFileSync(path.join(root, 'scripts', 'lark-base-tiktok-bridge.js'), 'utf8'), /editableSchedule = String\(schedule\.status/);
  assert.match(fs.readFileSync(path.join(root, 'scripts', 'lark-base-tiktok-bridge.js'), 'utf8'), /--limit', '200'/);
  assert.match(fs.readFileSync(path.join(root, 'scripts', 'lark-base-tiktok-bridge.js'), 'utf8'), /N8N_LARK_SYNC_DETAIL_FIELD_ID/);
  assert.match(fs.readFileSync(path.join(root, 'scripts', 'lark-base-tiktok-bridge.js'), 'utf8'), /N8N_LARK_PLATFORM_FIELD_ID/);
});

test('an explicit future Publish At wins over the fixed daily fallback', () => {
  const requested = '2099-11-25T17:20:00.000+08:00';
  assert.equal(bridge.scheduleTime({ time: '17:20' }, requested), Date.parse(requested));
  assert.throws(() => bridge.scheduleTime({ time: '17:20' }, '2020-01-01T17:20:00.000+08:00'), /future/);
  assert.ok(bridge.scheduleTime({ time: '23:59' }) > Date.now());
});
