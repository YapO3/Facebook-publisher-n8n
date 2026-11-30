const assert = require('node:assert/strict');
const test = require('node:test');
const { groupAccountEligibility } = require('../src/group-lists');
const { summariseGroupResults } = require('../src/publish-result');

const groups = [
  { id: 'group-a', name: 'Linked Group', url: 'https://www.facebook.com/groups/11111/', accounts: ['account-a'] },
  { id: 'group-b', name: 'Unlinked Group', url: 'https://www.facebook.com/groups/22222/', accounts: ['account-b'] },
];

test('publisher group eligibility resolves IDs and URLs without changing account links', () => {
  assert.equal(groupAccountEligibility({ groupId: 'group-a' }, groups, 'account-a').linked, true);
  assert.equal(groupAccountEligibility({ id: 'group-b' }, groups, 'account-a').linked, false);
  assert.equal(groupAccountEligibility({ url: 'http://facebook.com/groups/22222' }, groups, 'account-a').linked, false);
  assert.deepEqual(groupAccountEligibility({ url: 'https://facebook.com/groups/33333' }, groups, 'account-a'), {
    known: false,
    linked: true,
    group: null,
  });
  assert.deepEqual(groups[0].accounts, ['account-a']);
});

test('skipped publisher groups are counted and make a successful batch partial', () => {
  const summary = summariseGroupResults([
    { status: 'posted' },
    { status: 'skipped' },
  ], 2);
  assert.equal(summary.status, 'partial');
  assert.equal(summary.counts.posted, 1);
  assert.equal(summary.counts.skipped, 1);
  assert.equal(summary.counts.total, 2);
});

test('a batch with only skipped groups is not reported as a successful publish', () => {
  const summary = summariseGroupResults([{ status: 'skipped' }, { status: 'skipped' }], 2);
  assert.equal(summary.status, 'failed');
  assert.equal(summary.counts.skipped, 2);
});

test('an upload-only batch is not reported as posted', () => {
  const summary = summariseGroupResults([{ status: 'uploaded' }, { status: 'uploaded' }], 2);
  assert.equal(summary.status, 'uploaded');
  assert.equal(summary.counts.uploaded, 2);
  assert.equal(summary.counts.posted, 0);
});
