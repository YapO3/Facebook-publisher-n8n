const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULT_TIKTOK_CAPTION_PROFILE,
  normalizeCaptionProfile,
  normalizeTikTokCaptionSettings,
  publicProviderCatalog,
} = require('../src/tiktok-caption-settings');

test('TikTok caption settings keep safe defaults and reject unsupported providers', () => {
  const profile = normalizeCaptionProfile({
    videoEvidenceProvider: 'claude',
    captionProvider: 'deepseek',
    responseFormat: 'text',
    faceThreshold: 9,
    captionMaxOutputTokens: 0,
  });
  assert.equal(profile.videoEvidenceProvider, DEFAULT_TIKTOK_CAPTION_PROFILE.videoEvidenceProvider);
  assert.equal(profile.captionProvider, 'deepseek');
  assert.equal(profile.responseFormat, 'json');
  assert.equal(profile.faceThreshold, DEFAULT_TIKTOK_CAPTION_PROFILE.faceThreshold);
  assert.equal(profile.captionMaxOutputTokens, DEFAULT_TIKTOK_CAPTION_PROFILE.captionMaxOutputTokens);
});

test('TikTok caption settings preserve the configured video analysis prompt', () => {
  const profile = normalizeCaptionProfile({ videoAnalysisPrompt: 'custom visual evidence prompt' });
  assert.equal(profile.videoAnalysisPrompt, 'custom visual evidence prompt');
});

test('TikTok caption settings expose separate video and caption provider capabilities', () => {
  const catalog = publicProviderCatalog();
  assert.equal(catalog.find(item => item.id === 'gemini').video, true);
  assert.equal(catalog.find(item => item.id === 'claude').video, false);
  assert.equal(catalog.find(item => item.id === 'claude').text, true);
});

test('TikTok caption settings select the active profile without exposing secrets', () => {
  const result = normalizeTikTokCaptionSettings({
    activeCaptionProfileId: 'custom',
    captionProfiles: [
      { id: 'default', name: 'Default' },
      { id: 'custom', name: 'Custom', captionProvider: 'claude', apiKey: 'must-not-survive' },
    ],
  });
  assert.equal(result.activeCaptionProfileId, 'custom');
  assert.equal(result.captionProfile.captionProvider, 'claude');
  assert.equal(Object.prototype.hasOwnProperty.call(result.captionProfile, 'apiKey'), false);
});
