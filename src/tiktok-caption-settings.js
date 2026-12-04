const DEFAULT_VIDEO_ANALYSIS_PROMPT = [
  'Analyze this motorcycle sales video for downstream caption generation.',
  'Return JSON only with exactly this shape: {"title":"","script":"","subtitleScript":""}.',
  'title: write one concise title based only on motorcycle brand, model, use case or other evidence visible or spoken in the video.',
  'script: transcribe spoken words in the original language, preserving motorcycle brands, model names, numbers and prices exactly as heard. If speech is absent or unclear, write a concise factual visual description in the video language covering only clearly visible motorcycles, brands, models, readable words or numbers, people, actions and showroom/product context. Never leave script empty and never return the phrase No spoken transcript or visible text detected.',
  'subtitleScript: extract readable text visibly rendered in video frames, including hard subtitles, motorcycle brands, model names and numbers. Do not guess unreadable text; it may be empty only when script contains another reliable visual or spoken evidence source.',
  'Do not write a final caption, sales claims, contact details or a summary outside these evidence fields.',
].join('\n');

const DEFAULT_CAPTION_PROMPT = [
  'Generate only the dynamic opening for a RH Motor Malaysian Malay TikTok caption.',
  'Return JSON only with type, opening, openingAnalysis, tags, evidence and confidence.',
  'Write a natural, conversational opening based on the strongest specific point in the spoken transcript or visible product evidence. Use 1 to 3 short paragraphs as needed; do not force a hook/context/value formula, generic question or fixed sentence pattern.',
  'Preserve the original Malaysian Malay voice where possible and rewrite naturally instead of summarizing the whole transcript or listing every model.',
  'Use only facts explicitly supported by the transcript or visible product text.',
  'Never invent price, stock, loan approval, warranty, promotion, performance, delivery promise, contact, phone number or address.',
  'Choose tags only from the approved tag dictionary and return an empty list when no tag is supported.',
].join('\n');

const DEFAULT_FALLBACK_OPENING = [
  'Ada yang sedang cari motor yang sesuai untuk kegunaan harian?',
  'Jom tengok video ini untuk faham apa yang sedang dikongsikan.',
  'Tonton sampai habis dan PM kami untuk maklumat lanjut.',
];

const CAPTION_RECIPE_STYLE_MARKER = '=== CAPTION STYLE ===';
const CAPTION_RECIPE_TEMPLATE_MARKER = '=== CAPTION TEMPLATE ===';
const CAPTION_RECIPE_VARIABLES = new Set(['opening', 'tag', 'tags', 'actor', 'actor_contact', 'actor_name', 'actorWhatsApp']);
const CAPTION_RECIPE_FIXED_TAGS = ['#RHMOTO', '#rhmotoripoh', '#rhmotortuaran'];

function invalidCaptionRecipe(message) {
  const error = new Error(message);
  error.code = 'invalid_caption_recipe';
  return error;
}

function buildCaptionRecipe(captionPrompt, templateBody) {
  const style = String(captionPrompt || '').replace(/\r/g, '').trim();
  const body = String(templateBody || '').replace(/\r/g, '').trim();
  if (!style || !body) return '';
  return `${CAPTION_RECIPE_STYLE_MARKER}\n${style}\n\n${CAPTION_RECIPE_TEMPLATE_MARKER}\n${body}`;
}

function parseCaptionRecipe(value) {
  const text = String(value || '').replace(/^```(?:text|markdown)?\s*/i, '').replace(/\s*```$/i, '').replace(/\r/g, '').trim();
  if (!text) throw invalidCaptionRecipe('Caption Recipe is required.');
  const styleMarkerCount = (text.match(new RegExp(`^${CAPTION_RECIPE_STYLE_MARKER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'gm')) || []).length;
  const templateMarkerCount = (text.match(new RegExp(`^${CAPTION_RECIPE_TEMPLATE_MARKER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'gm')) || []).length;
  const styleStart = text.indexOf(CAPTION_RECIPE_STYLE_MARKER);
  const templateStart = text.indexOf(CAPTION_RECIPE_TEMPLATE_MARKER);
  if (styleStart !== 0 || templateStart <= styleStart || styleMarkerCount !== 1 || templateMarkerCount !== 1) {
    throw invalidCaptionRecipe(`Caption Recipe must contain exactly one ${CAPTION_RECIPE_STYLE_MARKER} section followed by exactly one ${CAPTION_RECIPE_TEMPLATE_MARKER} section.`);
  }
  const captionPrompt = text.slice(styleStart + CAPTION_RECIPE_STYLE_MARKER.length, templateStart).trim();
  const templateBody = text.slice(templateStart + CAPTION_RECIPE_TEMPLATE_MARKER.length).trim();
  if (!captionPrompt) throw invalidCaptionRecipe('Caption Recipe style instructions are required.');
  if (!templateBody) throw invalidCaptionRecipe('Caption Recipe template is required.');
  const variables = [...new Set([...templateBody.matchAll(/\{\{([A-Za-z0-9_]+)\}\}/g)].map(match => match[1]))];
  const unknown = variables.filter(name => !CAPTION_RECIPE_VARIABLES.has(name));
  if (unknown.length) throw invalidCaptionRecipe(`Caption Recipe contains unsupported variable(s): ${unknown.map(name => `{{${name}}}`).join(', ')}`);
  if (!variables.includes('opening')) throw invalidCaptionRecipe('Caption Recipe template must include {{opening}}.');
  const missingFixedTags = CAPTION_RECIPE_FIXED_TAGS.filter(tag => !templateBody.includes(tag));
  if (missingFixedTags.length) throw invalidCaptionRecipe(`Caption Recipe must keep the fixed hashtag(s): ${missingFixedTags.join(', ')}`);
  return {
    captionPrompt,
    templateBody,
    variables,
    captionRecipe: buildCaptionRecipe(captionPrompt, templateBody),
  };
}

const DEFAULT_TIKTOK_CAPTION_PROFILE = {
  id: 'gemini-video-default',
  name: 'Gemini Video + Gemini Caption',
  version: 1,
  videoEvidenceProvider: 'gemini',
  videoEvidenceCredentialRef: 'gemini-default',
  videoEvidenceModel: 'gemini-3.6-flash',
  videoEvidenceFallbackModels: ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'],
  videoAnalysisPrompt: DEFAULT_VIDEO_ANALYSIS_PROMPT,
  videoAnalysisTemperature: 0.1,
  captionProvider: 'gemini',
  captionCredentialRef: 'gemini-default',
  captionModel: 'gemini-3.6-flash',
  captionFallbackModels: ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'],
  captionPrompt: DEFAULT_CAPTION_PROMPT,
  captionRecipe: '',
  captionTemperature: 0.2,
  captionMaxOutputTokens: 1024,
  responseFormat: 'json',
  style: 'rh-malaysian-malay',
  language: 'Malaysian Malay',
  templateName: 'RH Motor Fixed Structure',
  templateDescription: 'RH Motor Malaysian Malay caption with a fixed sales structure and transcript-based variables.',
  templateBody: '',
  templateGoogleMapsUrl: '',
  templateFixedTags: [],
  fallbackOpening: DEFAULT_FALLBACK_OPENING,
  autoActor: true,
  faceMaxFrames: 12,
  faceThreshold: 0.363,
  filePollingLimit: 180,
  filePollingIntervalSeconds: 5,
  localWhisperModel: 'small',
  localAsrLanguage: 'auto',
  ocrLanguage: 'en-US',
  whisperQueueSeconds: 30,
  localWhisperModelPath: '',
  localFfmpegPath: '',
  retryCount: 1,
};

const PROVIDER_CATALOG = [
  { id: 'gemini', label: 'Gemini', video: true, text: true, json: true, credentialRefs: ['gemini-default'] },
  { id: 'local', label: 'Local ASR/OCR', video: true, text: false, json: true, credentialRefs: [] },
  { id: 'claude', label: 'Claude', video: false, text: true, json: true, credentialRefs: ['claude-default'] },
  { id: 'deepseek', label: 'DeepSeek', video: false, text: true, json: true, credentialRefs: ['deepseek-default'] },
  { id: 'openai-compatible', label: 'OpenAI-compatible', video: false, text: true, json: true, credentialRefs: ['openai-compatible-default'] },
  { id: 'codex-compatible', label: 'Codex-compatible', video: false, text: true, json: true, credentialRefs: ['codex-default'] },
];

const PROMPT_MAX_LENGTH = 64 * 1024;
const MODEL_MAX_LENGTH = 120;
const PROFILE_MAX_LENGTH = 100;

function stringValue(value, fallback = '') {
  const text = String(value ?? '').trim();
  return text || fallback;
}

function boundedNumber(value, min, max, fallback) {
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric >= min && numeric <= max ? numeric : fallback;
}

function boundedInteger(value, min, max, fallback) {
  const numeric = Number(value);
  return Number.isSafeInteger(numeric) && numeric >= min && numeric <= max ? numeric : fallback;
}

function modelList(value, fallback) {
  const values = Array.isArray(value) ? value : String(value ?? '').split(',');
  const result = [...new Set(values.map(item => String(item).trim()).filter(item => item && item.length <= MODEL_MAX_LENGTH))].slice(0, 8);
  return result.length ? result : [...fallback];
}

function promptValue(value, fallback) {
  const text = stringValue(value, fallback);
  return text.length <= PROMPT_MAX_LENGTH ? text : fallback;
}

function normalizeFallbackOpening(value) {
  const values = Array.isArray(value) ? value : DEFAULT_FALLBACK_OPENING;
  const result = values.map(item => String(item ?? '').replace(/\r/g, '').trim()).filter(Boolean).slice(0, 3);
  return result.length === 3 ? result : [...DEFAULT_FALLBACK_OPENING];
}

function normalizeProvider(value, fallback, capability) {
  const provider = stringValue(value, fallback).toLowerCase();
  return PROVIDER_CATALOG.some(item => item.id === provider && (!capability || item[capability] === true)) ? provider : fallback;
}

function migrateLegacyActorContactPlaceholder(value) {
  return String(value || '').replace(/📞[ \t]*\{\{actor_contact\}\}/g, '📞 {{actor_name}} - {{actorWhatsApp}}');
}

function normalizeCaptionProfile(input = {}, fallback = DEFAULT_TIKTOK_CAPTION_PROFILE) {
  const source = input && typeof input === 'object' ? input : {};
  const normalizedTemplateBody = migrateLegacyActorContactPlaceholder(promptValue(source.templateBody, fallback.templateBody))
    .replace(/WAN-\s+https:\/\/wa\.me\/601116498816\b/i, '{{actor_contact}}');
  const result = {
    id: stringValue(source.id, fallback.id).slice(0, PROFILE_MAX_LENGTH),
    name: stringValue(source.name, fallback.name).slice(0, PROFILE_MAX_LENGTH),
    version: boundedInteger(source.version, 1, 2147483647, fallback.version),
    videoEvidenceProvider: normalizeProvider(source.videoEvidenceProvider, fallback.videoEvidenceProvider, 'video'),
    videoEvidenceCredentialRef: stringValue(source.videoEvidenceCredentialRef, fallback.videoEvidenceCredentialRef).slice(0, PROFILE_MAX_LENGTH),
    videoEvidenceModel: stringValue(source.videoEvidenceModel, fallback.videoEvidenceModel).slice(0, MODEL_MAX_LENGTH),
    videoEvidenceFallbackModels: modelList(source.videoEvidenceFallbackModels, fallback.videoEvidenceFallbackModels),
    videoAnalysisPrompt: promptValue(source.videoAnalysisPrompt, fallback.videoAnalysisPrompt),
    videoAnalysisTemperature: boundedNumber(source.videoAnalysisTemperature, 0, 2, fallback.videoAnalysisTemperature),
    captionProvider: normalizeProvider(source.captionProvider, fallback.captionProvider, 'text'),
    captionCredentialRef: stringValue(source.captionCredentialRef, fallback.captionCredentialRef).slice(0, PROFILE_MAX_LENGTH),
    captionModel: stringValue(source.captionModel, fallback.captionModel).slice(0, MODEL_MAX_LENGTH),
    captionFallbackModels: modelList(source.captionFallbackModels, fallback.captionFallbackModels),
    captionPrompt: promptValue(source.captionPrompt, fallback.captionPrompt),
    captionRecipe: migrateLegacyActorContactPlaceholder(promptValue(source.captionRecipe, fallback.captionRecipe || '')),
    captionTemperature: boundedNumber(source.captionTemperature, 0, 2, fallback.captionTemperature),
    captionMaxOutputTokens: boundedInteger(source.captionMaxOutputTokens, 1, 32768, fallback.captionMaxOutputTokens),
    responseFormat: 'json',
    style: 'rh-malaysian-malay',
    language: 'Malaysian Malay',
    templateName: stringValue(source.templateName, fallback.templateName).slice(0, PROFILE_MAX_LENGTH),
    templateDescription: stringValue(source.templateDescription, fallback.templateDescription).slice(0, 500),
    templateBody: normalizedTemplateBody,
    templateGoogleMapsUrl: stringValue(source.templateGoogleMapsUrl, fallback.templateGoogleMapsUrl).slice(0, 2048),
    templateFixedTags: Array.isArray(source.templateFixedTags)
      ? [...new Set(source.templateFixedTags.map(item => String(item).trim()).filter(Boolean))].slice(0, 30)
      : [...fallback.templateFixedTags],
    fallbackOpening: normalizeFallbackOpening(source.fallbackOpening),
    autoActor: source.autoActor !== false,
    faceMaxFrames: boundedInteger(source.faceMaxFrames, 2, 60, fallback.faceMaxFrames),
    faceThreshold: boundedNumber(source.faceThreshold, 0.1, 1, fallback.faceThreshold),
    filePollingLimit: boundedInteger(source.filePollingLimit, 180, 600, Math.max(180, fallback.filePollingLimit)),
    filePollingIntervalSeconds: boundedInteger(source.filePollingIntervalSeconds, 1, 60, fallback.filePollingIntervalSeconds),
    localWhisperModel: stringValue(source.localWhisperModel, fallback.localWhisperModel).slice(0, PROFILE_MAX_LENGTH),
    localAsrLanguage: stringValue(source.localAsrLanguage, fallback.localAsrLanguage).slice(0, PROFILE_MAX_LENGTH),
    ocrLanguage: stringValue(source.ocrLanguage, fallback.ocrLanguage).slice(0, PROFILE_MAX_LENGTH),
    whisperQueueSeconds: boundedInteger(source.whisperQueueSeconds, 1, 600, fallback.whisperQueueSeconds),
    localWhisperModelPath: stringValue(source.localWhisperModelPath, fallback.localWhisperModelPath).slice(0, 1024),
    localFfmpegPath: stringValue(source.localFfmpegPath, fallback.localFfmpegPath).slice(0, 1024),
    retryCount: boundedInteger(source.retryCount, 0, 3, fallback.retryCount),
  };
  if (result.videoEvidenceProvider === 'local') result.videoEvidenceCredentialRef = '';
  return result;
}

function normalizeTikTokCaptionSettings(input = {}) {
  const source = input && typeof input === 'object' ? input : {};
  const profiles = Array.isArray(source.captionProfiles) && source.captionProfiles.length
    ? source.captionProfiles.map(profile => normalizeCaptionProfile(profile))
    : [normalizeCaptionProfile(source.captionProfile)];
  const activeId = stringValue(source.activeCaptionProfileId, profiles[0].id);
  const active = profiles.find(profile => profile.id === activeId) || profiles[0];
  return {
    activeCaptionProfileId: active.id,
    captionProfiles: profiles,
    captionProfile: active,
  };
}

function publicProviderCatalog() {
  return PROVIDER_CATALOG.map(provider => ({ ...provider, credentialRefs: [...provider.credentialRefs] }));
}

module.exports = {
  DEFAULT_CAPTION_PROMPT,
  DEFAULT_FALLBACK_OPENING,
  DEFAULT_TIKTOK_CAPTION_PROFILE,
  DEFAULT_VIDEO_ANALYSIS_PROMPT,
  CAPTION_RECIPE_STYLE_MARKER,
  CAPTION_RECIPE_TEMPLATE_MARKER,
  CAPTION_RECIPE_VARIABLES,
  CAPTION_RECIPE_FIXED_TAGS,
  buildCaptionRecipe,
  parseCaptionRecipe,
  PROVIDER_CATALOG,
  normalizeCaptionProfile,
  normalizeTikTokCaptionSettings,
  publicProviderCatalog,
};
