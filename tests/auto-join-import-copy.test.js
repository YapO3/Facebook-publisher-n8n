const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const partialPath = path.join(__dirname, '..', 'plugins', 'advanced-tools', 'public', 'partials', 'auto-join-groups.html');

test('Auto Join Excel helper text explains the accepted workbook contents', () => {
  const partial = fs.readFileSync(partialPath, 'utf8');

  assert.match(partial, /Only \.xlsx files are supported\./);
  assert.match(partial, /only needs to include Facebook Group URLs; other information is allowed\./);
  assert.match(partial, /Maximum file size: 4 MB\./);
});
