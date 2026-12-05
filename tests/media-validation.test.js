const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

test('default video limit is 300 MB and accepts the 118 MiB quick-upload video size', () => {
  const previous = process.env.PUBLISHER_MAX_VIDEO_MB;
  delete process.env.PUBLISHER_MAX_VIDEO_MB;
  const modulePath = require.resolve('../src/media-validation');
  delete require.cache[modulePath];
  const { validateMediaUpload, MAX_VIDEO_MB } = require('../src/media-validation');
  try {
    assert.equal(MAX_VIDEO_MB, 300);
    assert.equal(require('../src/media-validation').MAX_VIDEO_BYTES, 300 * 1024 * 1024);
    const buffer = Buffer.alloc(118 * 1024 * 1024);
    buffer.write('ftyp', 4, 'ascii');
    assert.doesNotThrow(() => validateMediaUpload('quick-upload.MOV', buffer.toString('base64')));
  } finally {
    if (previous === undefined) delete process.env.PUBLISHER_MAX_VIDEO_MB;
    else process.env.PUBLISHER_MAX_VIDEO_MB = previous;
    delete require.cache[modulePath];
  }
});

test('Publisher caption and web server requests use a fifteen-minute timeout', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(source, /const HTTP_REQUEST_TIMEOUT_MS = 15 \* 60 \* 1000/);
  assert.match(source, /const CAPTION_WEBHOOK_TIMEOUT_MS = HTTP_REQUEST_TIMEOUT_MS/);
  assert.match(source, /function requestCaptionWebhook\(url, options = \{\}\)/);
  assert.match(source, /setTimeout\(\(\) => \{/);
  assert.match(source, /requestCaptionWebhook\(N8N_CAPTION_WEBHOOK_URL/);
  assert.match(source, /httpServer\.requestTimeout = HTTP_REQUEST_TIMEOUT_MS/);
  assert.match(source, /httpServer\.timeout = HTTP_REQUEST_TIMEOUT_MS/);
});
