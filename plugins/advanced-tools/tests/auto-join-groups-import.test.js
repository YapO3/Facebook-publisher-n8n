const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { previewXlsx } = require('../src/auto-join-groups-import');
const { createStore } = require('../src/auto-join-groups-store');
const { createAutoJoinReportCsv, reportSheets } = require('../src/auto-join-groups-export');

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const [name, value] of Object.entries(entries)) {
    const nameBuffer = Buffer.from(name, 'utf8');
    const data = Buffer.from(value, 'utf8');
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(0, 6);
    header.writeUInt16LE(0, 8);
    header.writeUInt16LE(0, 10);
    header.writeUInt16LE(0, 12);
    header.writeUInt32LE(crc32(data), 14);
    header.writeUInt32LE(data.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(nameBuffer.length, 26);
    header.writeUInt16LE(0, 28);
    localParts.push(header, nameBuffer, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc32(data), 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuffer.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBuffer);
    offset += header.length + nameBuffer.length + data.length;
  }

  const centralDirectory = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(Object.keys(entries).length, 8);
  eocd.writeUInt16LE(Object.keys(entries).length, 10);
  eocd.writeUInt32LE(centralDirectory.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, centralDirectory, eocd]);
}

function fixtureXlsx() {
  const workbook = `<?xml version="1.0"?><workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Links &amp; Main" sheetId="1" r:id="rId1"/><sheet name="Second" sheetId="2" r:id="rId2"/></sheets></workbook>`;
  const workbookRels = `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml" Type="worksheet"/><Relationship Id="rId2" Target="worksheets/sheet2.xml" Type="worksheet"/></Relationships>`;
  const sharedStrings = `<?xml version="1.0"?><sst><si><t>https://www.facebook.com/groups/12345/</t></si></sst>`;
  const sheet1 = `<?xml version="1.0"?><worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="A2" t="inlineStr"><is><t>Linked group</t></is></c><c r="A3"><f>HYPERLINK("https://facebook.com/groups/my-bike-group/?__tn__=x","Join")</f><v>Join</v></c><c r="A4" t="inlineStr"><is><t>not a URL</t></is></c><c r="A5" t="inlineStr"><is><t>https://facebook.com/profile.php?id=1</t></is></c><c r="A6"></c></row></sheetData><hyperlinks><hyperlink ref="A2" r:id="rId1"/></hyperlinks></worksheet>`;
  const sheet1Rels = `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="https://www.facebook.com/groups/12345/?__tn__=x" TargetMode="External"/></Relationships>`;
  const sheet2 = `<?xml version="1.0"?><worksheet><sheetData><row r="1"><c r="B1" t="s"><v>0</v></c><c r="B2" t="inlineStr"><is><t>https://facebook.com/groups/Second_Group/</t></is></c></row></sheetData></worksheet>`;
  return makeZip({
    '[Content_Types].xml': '<Types/>',
    'xl/workbook.xml': workbook,
    'xl/_rels/workbook.xml.rels': workbookRels,
    'xl/sharedStrings.xml': sharedStrings,
    'xl/worksheets/sheet1.xml': sheet1,
    'xl/worksheets/_rels/sheet1.xml.rels': sheet1Rels,
    'xl/worksheets/sheet2.xml': sheet2
  });
}

test('previewXlsx scans worksheets and classifies links without a dependency', () => {
  const preview = previewXlsx(fixtureXlsx(), { fileName: 'C:\\imports\\groups.xlsx' });
  assert.deepEqual(preview.worksheetsScanned, ['Links & Main', 'Second']);
  assert.deepEqual(preview.counts, {
    totalCells: 8,
    nonEmpty: 7,
    valid: 3,
    duplicate: 2,
    invalid: 1,
    unsupported: 1,
    empty: 1
  });
  assert.deepEqual(preview.items.map(item => item.normalizedUrl), [
    'https://facebook.com/groups/12345',
    'https://facebook.com/groups/my-bike-group',
    'https://facebook.com/groups/second_group'
  ]);
  assert.equal(preview.duplicates.length, 2);
  assert.equal(preview.duplicates[0].sourceWorksheet, 'Links & Main');
  assert.equal(preview.duplicates[1].sourceWorksheet, 'Second');
  assert.equal(preview.fileName, 'groups.xlsx');
  assert.equal(preview.invalid[0].reason, 'not_a_url');
  assert.equal(preview.unsupported[0].reason, 'unsupported_facebook_url');
});

test('store creates an isolated schema and supports CRUD operations', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'auto-join-store-'));
  const dbPath = path.join(tempDir, 'auto-join-groups.db');
  const store = createStore({ dbPath });
  try {
    const run = store.createRun({ sourceFilename: 'C:\\imports\\groups.xlsx', selectedAccountId: 'account-1' });
    assert.equal(run.sourceFilename, 'groups.xlsx');
    assert.equal(run.startIndex, 1);
    const inserted = store.insertItems(run.id, [{
      normalizedUrl: 'https://facebook.com/groups/12345',
      groupIdentity: 'id:12345',
      sourceWorksheet: 'Sheet1',
      sourceCell: 'A1'
    }]);
    assert.equal(inserted.length, 1);
    const updatedItem = store.updateItem(inserted[0].id, { state: 'joined', action: 'join_confirmed', message: 'Joined' });
    assert.equal(updatedItem.state, 'joined');
    const updatedRun = store.updateRun(run.id, { status: 'completed', processedCount: 1, joinedCount: 1, skipPrivateGroup: false });
    assert.equal(updatedRun.status, 'completed');
    assert.equal(updatedRun.skipPrivateGroup, false);
    assert.equal(store.getRun(run.id).joinedCount, 1);
    assert.equal(store.listItems(run.id)[0].action, 'join_confirmed');
    assert.equal(store.deleteRun(run.id), true);
    assert.equal(store.getRun(run.id), null);
    assert.equal(fs.existsSync(dbPath), true);
  } finally {
    store.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('exports a readable CSV report with summary, item results and failure log sections', () => {
  const buffer = createAutoJoinReportCsv({
    id: 7,
    sourceFilename: 'groups.xlsx',
    selectedAccountId: 'account-1',
    startIndex: 3,
    status: 'completed',
    safetyCap: 2,
    totalItems: 1,
    processedCount: 1,
    joinedCount: 1,
    items: [{ normalizedUrl: 'https://facebook.com/groups/12345', groupIdentity: 'id:12345', state: 'joined', action: 'join', message: 'Joined', checkedAt: '2026-09-01T00:00:00.000Z' }],
    failureLogs: [{ normalizedUrl: 'https://facebook.com/groups/67890', groupIdentity: 'id:67890', state: 'failed', reason: 'example', message: 'Failure', createdAt: '2026-09-01T00:00:01.000Z' }],
  });

  assert.equal(Buffer.isBuffer(buffer), true);
  assert.equal(buffer.subarray(0, 3).toString('utf8'), '\uFEFF');
  const csv = buffer.toString('utf8');
  assert.match(csv, /Summary\r\nField,Value/);
  assert.match(csv, /Item Results\r\nNo\.,Group/);
  assert.match(csv, /Failure Log\r\nNo\.,Group/);
  assert.equal(reportSheets({ startIndex: 102, items: [{ sourceNo: 102 }, { sourceNo: 103 }] })[1].rows[1][0], 102);
});
