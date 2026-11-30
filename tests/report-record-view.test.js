const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const read = relativePath => fs.readFileSync(path.join(__dirname, '..', relativePath), 'utf8');

test('Reports record results use History media and expose a read-only detail view', () => {
  const script = read('public/js/report.js');
  const partial = read('public/partials/report.html');
  const css = read('public/css/report.css');

  assert.match(script, /function reportMediaList/);
  assert.match(script, /function reportBuildRecordGroups/);
  assert.match(script, /Log · ' \+ group\.items\.length \+ ' attempts/);
  assert.match(script, /data-report-record-id/);
  assert.match(script, /function reportOpenRecord/);
  assert.match(script, /reportRecordModalMedia/);
  assert.match(partial, /id="reportRecordModal"/);
  assert.match(partial, /data-report-modal-close/);
  assert.doesNotMatch(partial, /reportRecordModalSource/);
  assert.doesNotMatch(partial, /reportRecordModalWait/);
  assert.match(css, /.report-record-media/);
  assert.match(css, /.report-record-modal/);
});

test('record cards keep spacing and do not render Wait labels', () => {
  const script = read('public/js/report.js');
  const css = read('public/css/report.css');

  assert.doesNotMatch(script, /report-record-wait/);
  assert.match(css, /\.report-record-list \{ gap: 12px; \}/);
});

test('Reports record cards support keyboard activation and modal dismissal', () => {
  const script = read('public/js/report.js');

  assert.match(script, /event.key === 'Enter' || event.key === ' '/);
  assert.match(script, /event.key === 'Escape'/);
  assert.match(script, /data-report-modal-close/);
});
