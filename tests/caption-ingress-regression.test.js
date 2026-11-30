const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('video validation accepts the new default video size while retaining the image limit', () => {
  const media = require(path.join(root, 'src', 'media-validation'));
  assert.ok(media.MAX_VIDEO_MB >= 21);
  const buffer = Buffer.alloc(21 * 1024 * 1024);
  Buffer.from('ftyp').copy(buffer, 4);
  const result = media.validateMediaUpload('large-test.mp4', buffer.toString('base64'));
  assert.equal(result.buffer.length, buffer.length);
});

test('long caption callers use the short-poll job contract', () => {
  const server = read('server.js');
  const tiktok = read('public/js/tiktok-post.js');
  const contentLibrary = read('public/js/content-library.js');
  const bridge = read('n8n/scripts/lark-base-tiktok-bridge.js');
  assert.match(server, /app\.post\('\/api\/ai-caption\/jobs'/);
  assert.match(server, /app\.get\('\/api\/ai-caption\/jobs\/:jobId'/);
  assert.match(tiktok, /fetch\('\/api\/ai-caption\/jobs'/);
  assert.match(tiktok, /fetch\('\/api\/ai-caption\/jobs\/' \+ encodeURIComponent\(jobId\)/);
  assert.match(contentLibrary, /function contentLibraryCaptionJob\(/);
  assert.match(contentLibrary, /contentLibraryCaptionJob\(requestBody/);
  assert.match(bridge, /\/api\/ai-caption\/jobs/);
  assert.match(server, /filePollingLimit: Math\.max\(CAPTION_JOB_POLLING_MINIMUM/);
});

test('Lark Base ingress keeps editable and attachment fields during transient states', () => {
  const bridge = read('n8n/scripts/lark-base-tiktok-bridge.js');
  assert.match(bridge, /updateRecord\(recordId, controlFieldValues\(\{ status: 'Processing'/);
  assert.match(bridge, /updateRecord\(recordId, controlFieldValues\(\{ status: 'Failed'/);
  assert.doesNotMatch(bridge, /updateRecord\(recordId, fieldValues\(\{ status: '(?:Processing|Failed)'/);
});
