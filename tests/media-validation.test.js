const assert = require('node:assert/strict');
const test = require('node:test');

test('default video limit accepts the 118 MiB quick-upload video size', () => {
  const previous = process.env.PUBLISHER_MAX_VIDEO_MB;
  delete process.env.PUBLISHER_MAX_VIDEO_MB;
  const modulePath = require.resolve('../src/media-validation');
  delete require.cache[modulePath];
  const { validateMediaUpload, MAX_VIDEO_MB } = require('../src/media-validation');
  try {
    assert.equal(MAX_VIDEO_MB, 150);
    const buffer = Buffer.alloc(118 * 1024 * 1024);
    buffer.write('ftyp', 4, 'ascii');
    assert.doesNotThrow(() => validateMediaUpload('quick-upload.MOV', buffer.toString('base64')));
  } finally {
    if (previous === undefined) delete process.env.PUBLISHER_MAX_VIDEO_MB;
    else process.env.PUBLISHER_MAX_VIDEO_MB = previous;
    delete require.cache[modulePath];
  }
});
