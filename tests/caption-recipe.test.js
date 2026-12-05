const assert = require('node:assert/strict');
const test = require('node:test');

const {
  buildCaptionRecipe,
  normalizeCaptionProfile,
  parseCaptionRecipe,
} = require('../src/tiktok-caption-settings');

const recipe = buildCaptionRecipe(
  'Write a short Malaysian Malay hook with a direct sales tone.',
  '{{opening}}\n\n{{tags}}\n\n{{actor_contact}}\n#RHMOTO\n#rhmotoripoh\n#rhmotortuaran'
);

test('Caption Recipe parses style, template and allowed variables', () => {
  const result = parseCaptionRecipe(recipe);
  assert.equal(result.captionPrompt, 'Write a short Malaysian Malay hook with a direct sales tone.');
  assert.equal(result.templateBody, '{{opening}}\n\n{{tags}}\n\n{{actor_contact}}\n#RHMOTO\n#rhmotoripoh\n#rhmotortuaran');
  assert.deepEqual(result.variables, ['opening', 'tags', 'actor_contact']);
  assert.equal(result.captionRecipe, recipe);
});

test('Caption Recipe rejects missing sections and opening variable', () => {
  assert.throws(() => parseCaptionRecipe('=== CAPTION STYLE ===\nStyle only'), /CAPTION TEMPLATE/);
  assert.throws(() => parseCaptionRecipe('=== CAPTION STYLE ===\nStyle\n\n=== CAPTION TEMPLATE ===\n{{tags}}'), /\{\{opening\}\}/);
});

test('Caption Recipe rejects unknown variables', () => {
  assert.throws(
    () => parseCaptionRecipe('=== CAPTION STYLE ===\nStyle\n\n=== CAPTION TEMPLATE ===\n{{opening}}\n{{phone_number}}'),
    /\{\{phone_number\}\}/
  );
});

test('Caption Recipe rejects removed split Actor variables', () => {
  const splitRecipe = recipe.replace('{{actor_contact}}', '{{actor_name}} - {{actorWhatsApp}}');
  assert.throws(() => parseCaptionRecipe(splitRecipe), /\{\{actor_name\}\}|\{\{actorWhatsApp\}\}/);
});

test('Caption Recipe accepts an AI response wrapped in a text code fence', () => {
  const result = parseCaptionRecipe('```text\n' + recipe + '\n```');
  assert.equal(result.captionRecipe, recipe);
});

test('legacy default actor contact migrates to the optional actor variable', () => {
  const profile = normalizeCaptionProfile({
    templateBody: recipe.replace('{{actor_contact}}', 'WAN- https://wa.me/601116498816'),
  });
  assert.match(profile.templateBody, /\{\{actor_contact\}\}/);
  assert.doesNotMatch(profile.templateBody, /601116498816/);
});

test('persisted split contact line migrates back to the legacy Actor variable', () => {
  const profile = normalizeCaptionProfile({
    templateBody: '{{opening}}\n📞 {{actor_contact}}',
    captionRecipe: '=== CAPTION STYLE ===\nStyle\n\n=== CAPTION TEMPLATE ===\n{{opening}}\n📞 {{actor_contact}}\n#RHMOTO\n#rhmotoripoh\n#rhmotortuaran',
  });
  assert.match(profile.templateBody, /📞 \{\{actor_contact\}\}/);
  assert.match(profile.captionRecipe, /📞 \{\{actor_contact\}\}/);
  assert.doesNotMatch(profile.templateBody, /actor_name|actorWhatsApp/);
  assert.doesNotMatch(profile.captionRecipe, /actor_name|actorWhatsApp/);
});
