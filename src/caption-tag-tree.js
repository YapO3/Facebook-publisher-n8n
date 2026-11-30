'use strict';

function normalizeTagKey(value) {
  return String(value || '').trim().replace(/^#+/, '').replace(/[^\p{L}\p{N}_-]+/gu, '').toLowerCase();
}

function normalizeTagValue(value) {
  const tag = String(value || '').trim().replace(/^#+/, '').replace(/[^\p{L}\p{N}_-]+/gu, '');
  return tag ? `#${tag}` : '';
}

// [RULE: ai-caption.tag-tree]
function expandCaptionTagAncestors(selectedTags, dictionary = [], tree = []) {
  const selected = Array.isArray(selectedTags) ? selectedTags : String(selectedTags || '').split(/\s+/);
  const entries = (Array.isArray(dictionary) ? dictionary : [])
    .map(item => ({
      id: Number(item?.id),
      tag: normalizeTagValue(item?.tag ?? item),
    }))
    .filter(item => item.tag && Number.isSafeInteger(item.id) && item.id > 0);
  const entryByKey = new Map();
  entries.forEach(entry => {
    const key = normalizeTagKey(entry.tag);
    if (!entryByKey.has(key)) entryByKey.set(key, []);
    entryByKey.get(key).push(entry);
  });
  const parentById = new Map((Array.isArray(tree) ? tree : []).map(node => [
    Number(node?.tagId),
    node?.parentId === null || node?.parentId === undefined || node?.parentId === '' ? null : Number(node.parentId),
  ]).filter(([id, parentId]) => Number.isSafeInteger(id) && id > 0 && (parentId === null || (Number.isSafeInteger(parentId) && parentId > 0))));
  const entryById = new Map(entries.map(entry => [entry.id, entry]));
  const result = [];
  const seenTags = new Set();
  const add = value => {
    const tag = normalizeTagValue(value);
    const key = normalizeTagKey(tag);
    if (!tag || seenTags.has(key)) return;
    seenTags.add(key);
    result.push(tag);
  };
  const addAncestors = entry => {
    const chain = [];
    const seenIds = new Set([entry.id]);
    let parentId = parentById.get(entry.id) ?? null;
    while (parentId !== null && !seenIds.has(parentId)) {
      seenIds.add(parentId);
      const parent = entryById.get(parentId);
      if (parent) chain.push(parent);
      parentId = parentById.get(parentId) ?? null;
    }
    chain.reverse().forEach(parent => add(parent.tag));
  };

  selected.forEach(value => {
    const tag = normalizeTagValue(value);
    const matches = entryByKey.get(normalizeTagKey(tag)) || [];
    if (!matches.length) {
      add(tag);
      return;
    }
    matches.forEach(entry => addAncestors(entry));
    add(tag);
  });
  return result;
}

function injectExpandedCaptionTags(caption, selectedTags, expandedTags) {
  const text = String(caption || '').trim();
  const selectedKeys = new Set((Array.isArray(selectedTags) ? selectedTags : [])
    .map(normalizeTagKey)
    .filter(Boolean));
  const expanded = (Array.isArray(expandedTags) ? expandedTags : []).map(normalizeTagValue).filter(Boolean);
  if (!text || !selectedKeys.size || !expanded.length) return text;
  const expandedKeys = new Set(expanded.map(normalizeTagKey));

  const hashtagPattern = /#[\p{L}\p{N}_-]+/gu;
  const lines = text.split('\n');
  const tagLineIndex = lines.findIndex(line => [...line.matchAll(hashtagPattern)].some(match => selectedKeys.has(normalizeTagKey(match[0]))));
  const expandedText = expanded.join(' ');
  if (tagLineIndex < 0) return `${text}\n\n${expandedText}`.trim();

  const line = lines[tagLineIndex];
  const cleanedLine = line.replace(hashtagPattern, token => expandedKeys.has(normalizeTagKey(token)) ? '' : token).replace(/\s{2,}/g, ' ').trim();
  lines[tagLineIndex] = [cleanedLine, expandedText].filter(Boolean).join(' ');
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

module.exports = { expandCaptionTagAncestors, injectExpandedCaptionTags, normalizeTagKey, normalizeTagValue };
