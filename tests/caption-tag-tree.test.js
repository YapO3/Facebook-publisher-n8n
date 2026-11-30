const assert = require('node:assert/strict');
const test = require('node:test');

const { expandCaptionTagAncestors, injectExpandedCaptionTags } = require('../src/caption-tag-tree');

const dictionary = [
  { id: 1, tag: '#fyp' },
  { id: 2, tag: '#rhmotoripoh' },
  { id: 3, tag: '#ariic' },
  { id: 4, tag: '#gobi250' },
];
const tree = [
  { tagId: 1, parentId: null },
  { tagId: 2, parentId: 1 },
  { tagId: 3, parentId: 2 },
  { tagId: 4, parentId: 3 },
];

test('Caption tag selection includes every ancestor from root to selected tag', () => {
  assert.deepEqual(
    expandCaptionTagAncestors(['#gobi250'], dictionary, tree),
    ['#fyp', '#rhmotoripoh', '#ariic', '#gobi250'],
  );
});

test('Caption tag ancestor expansion deduplicates selected and parent tags', () => {
  assert.deepEqual(
    expandCaptionTagAncestors(['#gobi250', '#ariic'], dictionary, tree),
    ['#fyp', '#rhmotoripoh', '#ariic', '#gobi250'],
  );
});

test('Expanded tags replace the generated tag block without duplicating hashtags', () => {
  const caption = injectExpandedCaptionTags(
    'Gobi 250 sesuai untuk kegunaan harian.\n\n#gobi250',
    ['#gobi250'],
    ['#fyp', '#rhmotoripoh', '#ariic', '#gobi250'],
  );
  assert.equal(caption, 'Gobi 250 sesuai untuk kegunaan harian.\n\n#fyp #rhmotoripoh #ariic #gobi250');
});
