const zlib = require('node:zlib');

function escapeXml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function columnName(index) {
  let value = Number(index) + 1;
  let result = '';
  while (value > 0) {
    const remainder = (value - 1) % 26;
    result = String.fromCharCode(65 + remainder) + result;
    value = Math.floor((value - 1) / 26);
  }
  return result;
}

function cellXml(value, rowIndex, columnIndex) {
  const reference = `${columnName(columnIndex)}${rowIndex + 1}`;
  return `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
}

function worksheetXml(rows) {
  const body = rows.map((row, rowIndex) => `<row r="${rowIndex + 1}">${row.map((value, columnIndex) => cellXml(value, rowIndex, columnIndex)).join('')}</row>`).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${body}</sheetData></worksheet>`;
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function uint16(value) { const buffer = Buffer.alloc(2); buffer.writeUInt16LE(value, 0); return buffer; }
function uint32(value) { const buffer = Buffer.alloc(4); buffer.writeUInt32LE(value >>> 0, 0); return buffer; }

function zipStore(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8');
    const data = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(String(entry.data), 'utf8');
    const checksum = crc32(data);
    const local = Buffer.concat([
      uint32(0x04034b50), uint16(20), uint16(0), uint16(0), uint16(0), uint16(0), uint32(checksum), uint32(data.length), uint32(data.length), uint16(name.length), uint16(0), name, data,
    ]);
    const central = Buffer.concat([
      uint32(0x02014b50), uint16(20), uint16(20), uint16(0), uint16(0), uint16(0), uint16(0), uint32(checksum), uint32(data.length), uint32(data.length), uint16(name.length), uint16(0), uint16(0), uint16(0), uint16(0), uint32(0), uint32(offset), name,
    ]);
    localParts.push(local);
    centralParts.push(central);
    offset += local.length;
  }
  const centralDirectory = Buffer.concat(centralParts);
  const locals = Buffer.concat(localParts);
  const end = Buffer.concat([
    uint32(0x06054b50), uint16(0), uint16(0), uint16(entries.length), uint16(entries.length), uint32(centralDirectory.length), uint32(locals.length), uint16(0),
  ]);
  return Buffer.concat([locals, centralDirectory, end]);
}

function workbookXml(sheetNames) {
  const sheets = sheetNames.map((name, index) => `<sheet name="${escapeXml(name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets}</sheets></workbook>`;
}

function workbookRelationships(sheetCount) {
  const relationships = Array.from({ length: sheetCount }, (_, index) => `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relationships}</Relationships>`;
}

function reportSheets(run) {
  const items = Array.isArray(run?.items) ? run.items : [];
  const failures = Array.isArray(run?.failureLogs) ? run.failureLogs : [];
  const summary = [
    ['Field', 'Value'],
    ['Run ID', run?.id || run?.runId || ''],
    ['Source file', run?.sourceFilename || ''],
    ['Status', run?.status || ''],
    ['Selected account ID', run?.selectedAccountId || ''],
    ['Start from Group #', run?.startIndex || 1],
    ['Safety cap', run?.safetyCap || ''],
    ['Total items', run?.totalItems || items.length],
    ['Processed', run?.processedCount || 0],
    ['Joined', run?.joinedCount || 0],
    ['Already joined', run?.alreadyJoinedCount || 0],
    ['Approval pending', run?.approvalPendingCount || 0],
    ['Failed', run?.failedCount || 0],
    ['Not found', run?.notFoundCount || 0],
    ['Not processed', run?.notProcessedCount || 0],
    ['Started at', run?.startedAt || ''],
    ['Completed at', run?.completedAt || ''],
    ['Last error', run?.lastError || ''],
  ];
  const startIndex = Math.max(1, Number(run?.startIndex) || 1);
  const itemRows = [['No.', 'Group', 'Normalized URL', 'State', 'Action', 'Message', 'Checked at'], ...items.map((item, index) => {
    const checkpoint = String(item.state || '').toLowerCase() === 'checkpoint';
    const action = checkpoint ? 'paused' : item.action || '';
    const message = checkpoint && /^Auto Join stopped: checkpoint$/i.test(String(item.message || ''))
      ? 'Checkpoint detected; run paused for manual review'
      : item.message || '';
    return [Number(item.sourceNo) > 0 ? item.sourceNo : startIndex + index, item.groupIdentity || '', item.normalizedUrl || '', item.state || '', action, message, item.checkedAt || ''];
  })];
  const failureRows = [['No.', 'Group', 'Normalized URL', 'State', 'Reason', 'Message', 'Created at'], ...failures.map((failure, index) => [index + 1, failure.groupIdentity || '', failure.normalizedUrl || '', failure.state || '', failure.reason || '', failure.message || '', failure.createdAt || ''])];
  return [
    { name: 'Summary', rows: summary },
    { name: 'Item Results', rows: itemRows },
    { name: 'Failure Log', rows: failureRows },
  ];
}

function escapeCsv(value) {
  const text = String(value == null ? '' : value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function createAutoJoinReportCsv(run) {
  const sections = reportSheets(run).map(sheet => {
    const rows = [[sheet.name], ...sheet.rows];
    return rows.map(row => row.map(escapeCsv).join(',')).join('\r\n');
  });
  return Buffer.from(`\uFEFF${sections.join('\r\n\r\n')}\r\n`, 'utf8');
}

function createAutoJoinReportXlsx(run) {
  const sheets = reportSheets(run);
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, index) => `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`;
  const entries = [
    { name: '[Content_Types].xml', data: contentTypes },
    { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: 'xl/workbook.xml', data: workbookXml(sheets.map(sheet => sheet.name)) },
    { name: 'xl/_rels/workbook.xml.rels', data: workbookRelationships(sheets.length) },
    ...sheets.map((sheet, index) => ({ name: `xl/worksheets/sheet${index + 1}.xml`, data: worksheetXml(sheet.rows) })),
  ];
  return zipStore(entries);
}

module.exports = { createAutoJoinReportCsv, createAutoJoinReportXlsx, reportSheets };
