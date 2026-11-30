const path = require('node:path');
const zlib = require('node:zlib');

const DEFAULT_MAX_BYTES = 25 * 1024 * 1024;
const DEFAULT_MAX_UNCOMPRESSED_BYTES = 100 * 1024 * 1024;
const ZIP_EOCD_SIGNATURE = 0x06054b50;
const ZIP_CENTRAL_SIGNATURE = 0x02014b50;
const ZIP_LOCAL_SIGNATURE = 0x04034b50;

class XlsxImportError extends Error {
  constructor(message, code = 'invalid_xlsx') {
    super(message);
    this.name = 'XlsxImportError';
    this.code = code;
  }
}

function decodeXml(value) {
  return String(value || '')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#([0-9]+);/g, (_, number) => String.fromCodePoint(parseInt(number, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function parseAttributes(source) {
  const attributes = {};
  const pattern = /([A-Za-z_][\w:.-]*)\s*=\s*("[\s\S]*?"|'[\s\S]*?')/g;
  let match;
  while ((match = pattern.exec(source))) {
    attributes[match[1]] = decodeXml(match[2].slice(1, -1));
  }
  return attributes;
}

function collectTags(xml, tagName) {
  const pattern = new RegExp(`<${tagName}\\b([\\s\\S]*?)(?:\\/>|>([\\s\\S]*?)<\\/${tagName}>)`, 'gi');
  const tags = [];
  let match;
  while ((match = pattern.exec(xml))) {
    tags.push({ attributes: parseAttributes(match[1]), body: match[2] || '' });
  }
  return tags;
}

function firstTagText(xml, tagName) {
  const match = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i').exec(xml);
  return match ? decodeXml(match[1].replace(/<[^>]+>/g, '')).trim() : '';
}

function allTagText(xml, tagName) {
  const pattern = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'gi');
  const values = [];
  let match;
  while ((match = pattern.exec(xml))) values.push(decodeXml(match[1].replace(/<[^>]+>/g, '')));
  return values.join('');
}

function normalizeZipPath(value, base = '') {
  const raw = String(value || '').replace(/\\/g, '/');
  const joined = raw.startsWith('/') ? raw.slice(1) : path.posix.join(base, raw);
  const normalized = path.posix.normalize(joined).replace(/^\.\//, '');
  if (!normalized || normalized === '.' || normalized.startsWith('../') || normalized.includes('/../')) {
    throw new XlsxImportError('Unsafe path in XLSX package', 'unsafe_package_path');
  }
  return normalized;
}

function findEndOfCentralDirectory(buffer) {
  const minimum = 22;
  const start = Math.max(0, buffer.length - (0xffff + minimum));
  for (let offset = buffer.length - minimum; offset >= start; offset -= 1) {
    if (buffer.readUInt32LE(offset) === ZIP_EOCD_SIGNATURE) return offset;
  }
  throw new XlsxImportError('XLSX ZIP end record was not found', 'invalid_zip');
}

function readZipEntries(buffer, maxUncompressedBytes) {
  const eocd = findEndOfCentralDirectory(buffer);
  const diskNumber = buffer.readUInt16LE(eocd + 4);
  const centralDisk = buffer.readUInt16LE(eocd + 6);
  const entryCount = buffer.readUInt16LE(eocd + 10);
  const centralSize = buffer.readUInt32LE(eocd + 12);
  const centralOffset = buffer.readUInt32LE(eocd + 16);
  if (diskNumber !== 0 || centralDisk !== 0 || entryCount === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) {
    throw new XlsxImportError('Unsupported ZIP64 or multi-disk XLSX package', 'unsupported_zip');
  }
  if (centralOffset + centralSize > buffer.length) throw new XlsxImportError('Invalid XLSX central directory', 'invalid_zip');

  const entries = new Map();
  let offset = centralOffset;
  let totalUncompressed = 0;
  for (let index = 0; index < entryCount; index += 1) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== ZIP_CENTRAL_SIGNATURE) {
      throw new XlsxImportError('Invalid XLSX central directory entry', 'invalid_zip');
    }
    const flags = buffer.readUInt16LE(offset + 8);
    const compression = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const uncompressedSize = buffer.readUInt32LE(offset + 24);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLength);
    offset += 46 + nameLength + extraLength + commentLength;
    if (flags & 0x1) throw new XlsxImportError('Encrypted XLSX packages are not supported', 'unsupported_encryption');
    if (uncompressedSize > maxUncompressedBytes || totalUncompressed + uncompressedSize > maxUncompressedBytes) {
      throw new XlsxImportError('XLSX uncompressed size exceeds the safety limit', 'xlsx_too_large');
    }
    if (localOffset + 30 > buffer.length || buffer.readUInt32LE(localOffset) !== ZIP_LOCAL_SIGNATURE) {
      throw new XlsxImportError('Invalid XLSX local file header', 'invalid_zip');
    }
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    if (dataStart + compressedSize > buffer.length) throw new XlsxImportError('Invalid XLSX file data range', 'invalid_zip');
    const compressed = buffer.subarray(dataStart, dataStart + compressedSize);
    let contents;
    try {
      if (compression === 0) contents = Buffer.from(compressed);
      else if (compression === 8) contents = zlib.inflateRawSync(compressed);
      else throw new XlsxImportError(`Unsupported ZIP compression method: ${compression}`, 'unsupported_compression');
    } catch (error) {
      if (error instanceof XlsxImportError) throw error;
      throw new XlsxImportError('Could not decompress XLSX entry', 'invalid_zip');
    }
    if (contents.length > maxUncompressedBytes || totalUncompressed + contents.length > maxUncompressedBytes) {
      throw new XlsxImportError('XLSX uncompressed size exceeds the safety limit', 'xlsx_too_large');
    }
    totalUncompressed += contents.length;
    entries.set(normalizeZipPath(name), contents);
  }
  return entries;
}

function readPackageXml(entries, packagePath) {
  const contents = entries.get(packagePath);
  if (!contents) throw new XlsxImportError(`Missing XLSX part: ${packagePath}`, 'missing_part');
  return contents.toString('utf8');
}

function parseSharedStrings(entries) {
  const contents = entries.get('xl/sharedStrings.xml');
  if (!contents) return [];
  return collectTags(contents.toString('utf8'), 'si').map(si => allTagText(si.body, 't'));
}

function resolveRelationshipTarget(sourcePath, target) {
  const sourceDirectory = path.posix.dirname(sourcePath);
  return normalizeZipPath(target, sourceDirectory);
}

function relationshipOwnerPath(relationshipPath) {
  const relsDirectory = path.posix.dirname(relationshipPath);
  const relsFilename = path.posix.basename(relationshipPath);
  if (relsDirectory.endsWith('/_rels') && relsFilename.endsWith('.rels')) {
    return path.posix.join(relsDirectory.slice(0, -'/_rels'.length), relsFilename.slice(0, -'.rels'.length));
  }
  return relationshipPath;
}

function parseRelationships(entries, relationshipPath) {
  const contents = entries.get(relationshipPath);
  if (!contents) return new Map();
  const ownerPath = relationshipOwnerPath(relationshipPath);
  const relationships = new Map();
  for (const relationship of collectTags(contents.toString('utf8'), 'Relationship')) {
    const { Id, Target, TargetMode } = relationship.attributes;
    if (!Id || !Target || String(TargetMode || '').toLowerCase() === 'external') {
      if (Id && Target) relationships.set(Id, Target);
      continue;
    }
    relationships.set(Id, resolveRelationshipTarget(ownerPath, Target));
  }
  return relationships;
}

function parseWorkbook(entries) {
  const workbookPath = 'xl/workbook.xml';
  const workbook = readPackageXml(entries, workbookPath);
  const workbookRelationships = parseRelationships(entries, 'xl/_rels/workbook.xml.rels');
  const sheets = [];
  for (const sheet of collectTags(workbook, 'sheet')) {
    const name = sheet.attributes.name || `Sheet${sheets.length + 1}`;
    const relationshipId = sheet.attributes['r:id'] || sheet.attributes['relationships:id'];
    const target = relationshipId ? workbookRelationships.get(relationshipId) : null;
    if (!target) continue;
    const sheetPath = target.startsWith('xl/') ? target : resolveRelationshipTarget(workbookPath, target);
    sheets.push({ name: decodeXml(name), path: normalizeZipPath(sheetPath) });
  }
  if (!sheets.length) {
    for (const packagePath of entries.keys()) {
      if (/^xl\/worksheets\/sheet[^/]+\.xml$/i.test(packagePath)) {
        sheets.push({ name: packagePath.split('/').pop().replace(/\.xml$/i, ''), path: packagePath });
      }
    }
    sheets.sort((a, b) => a.path.localeCompare(b.path));
  }
  if (!sheets.length) throw new XlsxImportError('No worksheets were found in the XLSX package', 'missing_worksheets');
  return sheets;
}

function getWorksheetRelationships(entries, worksheetPath) {
  const directory = path.posix.dirname(worksheetPath);
  const filename = path.posix.basename(worksheetPath);
  return parseRelationships(entries, `${directory}/_rels/${filename}.rels`);
}

function readCellValue(cell, sharedStrings) {
  const type = String(cell.attributes.t || '').toLowerCase();
  const formula = firstTagText(cell.body, 'f');
  let value = '';
  if (type === 'inlinestr') value = allTagText(cell.body, 't');
  else {
    const raw = firstTagText(cell.body, 'v');
    if (type === 's') {
      const index = Number(raw);
      value = Number.isInteger(index) && sharedStrings[index] != null ? sharedStrings[index] : '';
    } else if (type === 'b') value = raw === '1' ? 'TRUE' : 'FALSE';
    else value = raw;
  }
  return { value: String(value || '').trim(), formula };
}

function extractFormulaHyperlink(formula) {
  const source = decodeXml(formula).trim();
  if (!/^=?HYPERLINK\s*\(/i.test(source)) return '';
  const opening = source.indexOf('(');
  if (opening < 0) return '';
  let index = opening + 1;
  while (/\s/.test(source[index] || '')) index += 1;
  if (source[index] === '"') {
    index += 1;
    let target = '';
    while (index < source.length) {
      if (source[index] === '"') {
        if (source[index + 1] === '"') {
          target += '"';
          index += 2;
          continue;
        }
        break;
      }
      target += source[index];
      index += 1;
    }
    return target.trim();
  }
  if (source[index] === "'") {
    index += 1;
    const end = source.indexOf("'", index);
    return end >= 0 ? source.slice(index, end).trim() : '';
  }
  const end = source.slice(index).search(/[,;]/);
  return (end >= 0 ? source.slice(index, index + end) : source.slice(index)).trim();
}

function classifyFacebookUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return { type: 'empty', reason: 'empty_cell' };
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return { type: 'invalid', reason: 'not_a_url' };
  }
  if (!['http:', 'https:'].includes(parsed.protocol.toLowerCase())) {
    return { type: 'invalid', reason: 'unsupported_protocol' };
  }
  const hostname = parsed.hostname.toLowerCase();
  if (!['facebook.com', 'www.facebook.com'].includes(hostname)) {
    return { type: 'invalid', reason: 'not_facebook_url' };
  }
  const pathMatch = parsed.pathname.replace(/\/+$/, '').match(/^\/groups\/([^/]+)$/i);
  if (!pathMatch) return { type: 'unsupported', reason: 'unsupported_facebook_url' };
  let identityPart;
  try {
    identityPart = decodeURIComponent(pathMatch[1]);
  } catch {
    return { type: 'invalid', reason: 'invalid_group_path' };
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(identityPart)) {
    return { type: 'invalid', reason: 'invalid_group_identity' };
  }
  const isNumericId = /^\d+$/.test(identityPart);
  const normalizedIdentity = isNumericId ? identityPart : identityPart.toLowerCase();
  return {
    type: 'valid',
    normalizedUrl: `https://facebook.com/groups/${normalizedIdentity}`,
    groupIdentity: `${isNumericId ? 'id' : 'slug'}:${normalizedIdentity}`
  };
}

function safeFileName(value) {
  const source = String(value == null ? '' : value).trim();
  const basename = source.split(/[\\/]/).pop() || 'import.xlsx';
  const cleaned = basename.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 255).trim();
  return cleaned || 'import.xlsx';
}

function getCandidate(cell, hyperlinkTarget, sharedStrings) {
  const { value, formula } = readCellValue(cell, sharedStrings || []);
  const formulaTarget = extractFormulaHyperlink(formula);
  return {
    value: hyperlinkTarget || formulaTarget || value,
    displayValue: value,
    sourceType: hyperlinkTarget ? 'worksheet_hyperlink' : formulaTarget ? 'hyperlink_formula' : 'cell_value'
  };
}

// [RULE: auto-join.import]
function previewXlsx(input, options = {}) {
  const fileName = safeFileName(options.fileName || (input && input.fileName) || 'import.xlsx');
  if (!fileName.toLowerCase().endsWith('.xlsx')) {
    throw new XlsxImportError('Only .xlsx files are supported', 'unsupported_file_type');
  }
  const source = Buffer.isBuffer(input)
    ? input
    : input && Buffer.isBuffer(input.buffer)
      ? input.buffer
      : null;
  if (!source) throw new TypeError('previewXlsx expects an XLSX Buffer');
  const maxBytes = Number.isSafeInteger(options.maxBytes) && options.maxBytes > 0 ? options.maxBytes : DEFAULT_MAX_BYTES;
  if (source.length > maxBytes) throw new XlsxImportError('XLSX file exceeds the size limit', 'xlsx_too_large');

  const entries = readZipEntries(source, Number.isSafeInteger(options.maxUncompressedBytes) && options.maxUncompressedBytes > 0
    ? options.maxUncompressedBytes
    : DEFAULT_MAX_UNCOMPRESSED_BYTES);
  const sharedStrings = parseSharedStrings(entries);
  const worksheets = parseWorkbook(entries);
  const result = {
    fileName,
    worksheetsScanned: worksheets.map(sheet => sheet.name),
    counts: { totalCells: 0, nonEmpty: 0, valid: 0, duplicate: 0, invalid: 0, unsupported: 0, empty: 0 },
    items: [],
    duplicates: [],
    invalid: [],
    unsupported: [],
    empty: [],
    warnings: []
  };
  const seen = new Set();

  for (const worksheet of worksheets) {
    const worksheetXml = entries.get(worksheet.path);
    if (!worksheetXml) {
      result.warnings.push(`Worksheet could not be read: ${worksheet.name}`);
      continue;
    }
    const relationships = getWorksheetRelationships(entries, worksheet.path);
    const hyperlinkByCell = new Map();
    for (const hyperlink of collectTags(worksheetXml.toString('utf8'), 'hyperlink')) {
      const ref = hyperlink.attributes.ref;
      if (!ref) continue;
      const target = hyperlink.attributes.location || relationships.get(hyperlink.attributes['r:id']);
      if (target) hyperlinkByCell.set(ref, decodeXml(target));
    }

    for (const cell of collectTags(worksheetXml.toString('utf8'), 'c')) {
      const sourceCell = cell.attributes.r || '';
      const candidate = getCandidate(cell, hyperlinkByCell.get(sourceCell), sharedStrings);
      result.counts.totalCells += 1;
      const displayValue = candidate.displayValue || candidate.value;
      const classification = classifyFacebookUrl(candidate.value);
      if (classification.type === 'empty') {
        result.counts.empty += 1;
        result.empty.push({ sourceWorksheet: worksheet.name, sourceCell, originalValue: displayValue, reason: classification.reason });
        continue;
      }
      result.counts.nonEmpty += 1;
      if (classification.type === 'valid') {
        if (seen.has(classification.normalizedUrl)) {
          result.counts.duplicate += 1;
          result.duplicates.push({
            sourceWorksheet: worksheet.name,
            sourceCell,
            originalValue: displayValue,
            normalizedUrl: classification.normalizedUrl,
            groupIdentity: classification.groupIdentity,
            sourceType: candidate.sourceType,
            reason: 'duplicate_normalized_group_url'
          });
          continue;
        }
        seen.add(classification.normalizedUrl);
        result.counts.valid += 1;
        result.items.push({
          normalizedUrl: classification.normalizedUrl,
          groupIdentity: classification.groupIdentity,
          sourceWorksheet: worksheet.name,
          sourceCell,
          originalValue: displayValue,
          sourceType: candidate.sourceType
        });
        continue;
      }

      result.counts[classification.type] += 1;
      result[classification.type].push({
        sourceWorksheet: worksheet.name,
        sourceCell,
        originalValue: displayValue,
        sourceType: candidate.sourceType,
        reason: classification.reason
      });
    }
  }

  return result;
}

module.exports = {
  XlsxImportError,
  classifyFacebookUrl,
  previewXlsx,
  parseXlsx: previewXlsx,
  DEFAULT_MAX_BYTES,
  DEFAULT_MAX_UNCOMPRESSED_BYTES
};
