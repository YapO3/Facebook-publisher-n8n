const assert = require('node:assert/strict');
const test = require('node:test');

const { profileNameFromMenuText } = require('../src/switch-account');

test('ignores keyboard shortcut labels when reading a Facebook profile name', () => {
  assert.equal(profileNameFromMenuText('CTRL B\nTang Shang Shang'), 'Tang Shang Shang');
});

test('does not use a saved shortcut label as an identity candidate', () => {
  assert.equal(profileNameFromMenuText('CTRL B\nTang Shang Shang', ['CTRL B']), 'Tang Shang Shang');
});
