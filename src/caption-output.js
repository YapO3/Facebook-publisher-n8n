'use strict';

function stripJsonFence(value) {
  return String(value || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
}

function repairJsonControlCharacters(text) {
  let inString = false;
  let escaped = false;
  let output = '';
  for (const character of text) {
    if (character === '"' && !escaped) inString = !inString;
    if (inString && character.charCodeAt(0) < 0x20) {
      output += character === '\n' ? '\\n' : character === '\r' ? '\\r' : character === '\t' ? '\\t' : '';
    } else {
      output += character;
    }
    escaped = character === '\\' && !escaped;
    if (character !== '\\') escaped = false;
  }
  return output;
}

function extractMalformedOpening(value, templateBody = '') {
  const text = stripJsonFence(value);
  const openingStart = text.indexOf('"opening"');
  const arrayStart = openingStart >= 0 ? text.indexOf('[', openingStart) : -1;
  if (arrayStart < 0) return [];
  const suffix = String(templateBody || '').replace(/\{\{opening\}\}/g, '').replace(/\{\{(?:tag|tags|actor|actor_contact|actor_name|actorWhatsApp)\}\}/g, '');
  const marker = suffix.split(/\r?\n/).map(line => line.trim()).find(Boolean) || '';
  const values = [];
  let cursor = arrayStart + 1;
  while (values.length < 3 && cursor < text.length) {
    while (cursor < text.length && /[\s,]/.test(text[cursor])) cursor += 1;
    if (text[cursor] !== '"') break;
    const start = ++cursor;
    let escaped = false;
    let end = -1;
    for (; cursor < text.length; cursor += 1) {
      const character = text[cursor];
      if (character === '"' && !escaped) { end = cursor; break; }
      escaped = character === '\\' && !escaped;
      if (character !== '\\') escaped = false;
    }
    const raw = end >= 0 ? text.slice(start, end) : text.slice(start);
    const markerIndex = marker ? raw.indexOf(marker) : -1;
    values.push((markerIndex >= 0 ? raw.slice(0, markerIndex) : raw).replace(/\\n/g, '\n').trim());
    if (end < 0) break;
    cursor = end + 1;
  }
  return values.filter(Boolean);
}

function parseStructuredCaption(value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  const text = stripJsonFence(value);
  if (!text || !/^[{[]/.test(text)) return null;
  for (const candidate of [text, repairJsonControlCharacters(text)]) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch (_) {}
  }
  return null;
}

function cleanCaptionParagraphs(value) {
  const values = Array.isArray(value) ? value : String(value || '').split(/\r?\n{2,}/);
  return values.map(item => String(item || '').replace(/\r/g, '').replace(/\n/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean);
}

function cleanPlainCaption(value) {
  return String(value || '').replace(/\r/g, '').split('\n')
    .filter(line => !/->\s*exists in dict|let'?s double check|dict values:/i.test(line))
    .join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function normalizeCaptionTags(value) {
  return [...new Set((Array.isArray(value) ? value : String(value || '').split(/\s+/))
    .map(item => String(item || '').trim())
    .filter(Boolean)
    .map(item => item.startsWith('#') ? item : '#' + item))];
}

function renderGeneratedCaption(value, options = {}) {
  const parsed = parseStructuredCaption(value);
  const malformedOpening = parsed ? [] : extractMalformedOpening(value, options.templateBody);
  if (!parsed && !malformedOpening.length) return cleanPlainCaption(value);
  const marker = String(options.templateBody || '').replace(/\{\{opening\}\}/g, '').replace(/\{\{(?:tag|tags|actor|actor_contact|actor_name|actorWhatsApp)\}\}/g, '').split(/\r?\n/).map(line => line.trim()).find(Boolean) || '';
  const opening = cleanCaptionParagraphs(parsed?.opening || parsed?.variables?.opening || malformedOpening)
    .map(item => marker && item.includes(marker) ? item.slice(0, item.indexOf(marker)).trim() : item)
    .filter(Boolean);
  if (!opening.length) return String(value || '').trim();
  const templateBody = String(options.templateBody || '').trim();
  if (!templateBody) return opening.join('\n\n');
  const tags = normalizeCaptionTags(options.tags ?? parsed.tags).join(' ');
  const actorName = String(options.actorName || '').trim();
  const actorWhatsApp = String(options.actorWhatsApp || '').trim();
  const actorContact = String(options.actorContact || 'PM kami untuk maklumat lanjut.').trim();
  const replacements = {
    opening: opening.join('\n\n'),
    tag: tags,
    tags,
    actor: actorName,
    actor_contact: actorContact,
    actor_name: actorName,
    actorWhatsApp,
  };
  return templateBody.replace(/\{\{([A-Za-z0-9_]+)\}\}/g, (_, name) => Object.prototype.hasOwnProperty.call(replacements, name) ? replacements[name] : '')
    .replace(/(^|\n)([^\S\r\n]*📞)[ \t]*-[ \t]*/g, '$1$2 ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

module.exports = { parseStructuredCaption, renderGeneratedCaption, repairJsonControlCharacters };
