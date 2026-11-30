const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const projectRoot = path.join(__dirname, '..');
const publisherUi = fs.readFileSync(path.join(projectRoot, 'public', 'js', 'publisher-ui.js'), 'utf8');
const publisherCss = fs.readFileSync(path.join(projectRoot, 'public', 'css', 'publisher-marketplace.css'), 'utf8');

test('Publisher content previews render saved videos as video media', () => {
  assert.match(publisherUi, /const publisherVideoExtension = \/\\\.\(\?:mp4\|m4v\|mov\|webm\|mkv\|avi\)/);
  assert.match(publisherUi, /document\.createElement\(video \? 'video' : 'img'\)/);
  assert.match(publisherUi, /media\.preload = 'auto'/);
  assert.match(publisherUi, /marketplace-preview-card__missing/);
  assert.match(publisherCss, /post-content-preview__photos video/);
  assert.match(publisherCss, /marketplace-preview-card__media video/);
});
