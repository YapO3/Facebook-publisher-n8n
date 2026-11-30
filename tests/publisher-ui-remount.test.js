const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

test('publisher UI script can be evaluated again in the same shared-shell document', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'publisher-ui.js'), 'utf8');
  const context = vm.createContext({
    window: {},
    document: { body: { dataset: { page: 'settings' } } },
  });

  assert.doesNotThrow(() => vm.runInContext(source, context));
  assert.doesNotThrow(() => vm.runInContext(source, context));
});
