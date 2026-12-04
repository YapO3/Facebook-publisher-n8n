const test = require('node:test');
const assert = require('node:assert/strict');
const { renderGeneratedCaption } = require('../src/caption-output');

test('structured AI caption keeps only rendered caption content', () => {
  const raw = '{ "type": "audience_use_case", "opening": [ "Hook paragraph", "Evidence paragraph\n😎\n\nTunggu apa lagi! PM kami."';
  const caption = renderGeneratedCaption(raw, {
    templateBody: '{{opening}}\n😎\n\nTunggu apa lagi! PM kami.\n\n{{tags}}\n\n{{actor_contact}}',
    tags: ['#motor'],
    actorContact: 'NAUFAL - https://wa.me/60123456789',
  });
  assert.equal(caption, 'Hook paragraph\n\nEvidence paragraph\n😎\n\nTunggu apa lagi! PM kami.\n\n#motor\n\nNAUFAL - https://wa.me/60123456789');
  assert.doesNotMatch(caption, /openingAnalysis|audience_use_case/);
});

test('plain caption removes model diagnostic noise', () => {
  const caption = renderGeneratedCaption('"#rhmotoripoh" -> exists in dict "#wmoto" -> exists in dict\n\n😎\n\nTunggu apa lagi!');
  assert.equal(caption, '😎\n\nTunggu apa lagi!');
});

test('split Actor variables omit the unknown name but keep its contact', () => {
  const caption = renderGeneratedCaption({ opening: ['Hook paragraph'] }, {
    templateBody: '{{opening}}\n📞 {{actor_name}} - {{actorWhatsApp}}',
    actorName: '',
    actorWhatsApp: '011-1670 8816',
  });
  assert.equal(caption, 'Hook paragraph\n📞 011-1670 8816');
});
