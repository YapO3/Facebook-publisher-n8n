// [RULE: ui.tiktok-post-page]
const tiktokPostDefaults = { time: '09:00', facebookScheduleTime: '09:00', facebookAccountId: '', facebookAccounts: [], facebookGroupIds: [], facebookGroups: [], facebookAccount: null, skipContentCheckLite: false, contentCheckWaitSec: 180 };
const tiktokPostCopy = {
  en: { addPost: 'Add TikTok post', addFacebookPost: 'Add Facebook post', addPostTitle: 'Create a TikTok post with AI', aiUnavailable: 'AI Post is unavailable', settingsTitle: 'Schedule Post Settings', settingsSubtitle: 'Configure publishing, AI caption generation and TikTok content.', tiktokPlatform: 'TikTok', tiktokProfileWindow: 'TikTok Profile Window', openProfileWindow: 'Open Profile Window', profileWindowLoading: 'Loading Profile Window…', profileWindowReady: 'Ready: {profile}', profileWindowOpen: 'Profile Window is already open.', profileWindowNotConfigured: 'TikTok Profile Window is not configured.', profileWindowDisabled: 'TikTok Profile Window is disabled.', profileWindowUnavailable: 'TikTok Profile Window is unavailable.', profileWindowOpened: 'TikTok Profile Window opened. Log in manually if needed.', profileWindowFocused: 'TikTok Profile Window focused.', openProfileWindowFailed: 'Unable to open TikTok Profile Window', facebookPlatform: 'Facebook', facebookAccount: 'Facebook account', facebookFixedPublishTime: 'Facebook fixed publish time', facebookGroups: 'Facebook Groups', facebookGroupHelp: "Select one or more Groups. If none is selected, the video is published to the account's personal profile.", publishSection: 'Publish settings', fixedPublishTime: 'Fixed publish time', skipContentCheck: 'Skip Content check lite', contentCheckWait: 'Content check lite wait limit (seconds)', workflowSection: 'AI workflow profile', profile: 'Active profile', videoProvider: 'Video evidence provider', captionProvider: 'Caption provider', videoCredential: 'Video credential reference', captionCredential: 'Caption credential reference', videoModel: 'Video model', captionModel: 'Caption model', videoFallback: 'Video fallback models', captionFallback: 'Caption fallback models', credentialHelp: 'Credentials stay in the server or n8n credential store. This page only selects a credential reference.', promptSection: 'Prompt settings', videoPrompt: 'Video analysis prompt', captionPrompt: 'Caption generation prompt', style: 'Language and style', fallbackOpening: 'Fallback opening (three paragraphs)', promptSafety: 'Evidence-only safety rules and the required JSON response remain enforced by the server/workflow.', templateSection: 'Caption template', templateName: 'Template name', templateDescription: 'Template description', googleMaps: 'Google Maps link', templateBody: 'Caption body', actorsSection: 'Actors', tagsSection: 'Tags', autoActor: 'Automatically recognize the main Actor', faceFrames: 'Face recognition max frames', faceThreshold: 'Face recognition threshold', actorList: 'Actors', actorUrl: 'Contact', actorContact: 'Contact information', actorHelp: 'Each Actor supplies the contact information used during generation.', tagDictionary: 'Approved tag dictionary', tagHelp: 'Only supported tags can be selected by the caption workflow.', advancedSection: 'Advanced settings', videoTemperature: 'Video temperature', captionTemperature: 'Caption temperature', maxTokens: 'Max output tokens', retryCount: 'Retry count', pollLimit: 'File polling limit', pollInterval: 'Polling interval (seconds)', asrLanguage: 'Local ASR language', ocrLanguage: 'OCR language', whisperQueue: 'Whisper queue seconds', runtimePaths: 'Runtime paths and credentials remain server-managed and are not editable in the browser.', testSection: 'Test and preview', testVideo: 'Test video', testProvider: 'Provider status', transcriptPreview: 'Transcript / OCR preview', captionPreview: 'Final caption preview', testProviderButton: 'Test provider connection', testCaptionButton: 'Test caption generation', cancel: 'Cancel', testSettings: 'Test configuration', saveSettings: 'Save settings' },
  ms: { addPost: 'Tambah post TikTok', addFacebookPost: 'Tambah post Facebook', addPostTitle: 'Cipta post TikTok dengan AI', aiUnavailable: 'AI Post tidak tersedia', settingsTitle: 'Tetapan TikTok Post', settingsSubtitle: 'Konfigurasikan penerbitan, penjanaan kapsyen AI dan kandungan TikTok.', tiktokPlatform: 'TikTok', tiktokProfileWindow: 'TikTok Profile Window', openProfileWindow: 'Buka Profile Window', profileWindowLoading: 'Memuatkan Profile Window…', profileWindowReady: 'Sedia: {profile}', profileWindowOpen: 'Profile Window sudah dibuka.', profileWindowNotConfigured: 'TikTok Profile Window belum dikonfigurasikan.', profileWindowDisabled: 'TikTok Profile Window dilumpuhkan.', profileWindowUnavailable: 'TikTok Profile Window tidak tersedia.', profileWindowOpened: 'TikTok Profile Window dibuka. Log masuk secara manual jika perlu.', profileWindowFocused: 'TikTok Profile Window difokuskan.', openProfileWindowFailed: 'TikTok Profile Window tidak dapat dibuka', facebookPlatform: 'Facebook', facebookAccount: 'Akaun Facebook', facebookFixedPublishTime: 'Masa penerbitan tetap Facebook', facebookGroups: 'Kumpulan Facebook', facebookGroupHelp: 'Pilih satu atau lebih kumpulan. Jika tiada dipilih, video diterbitkan ke profil peribadi akaun.', publishSection: 'Tetapan penerbitan', fixedPublishTime: 'Masa penerbitan tetap', skipContentCheck: 'Langkau Content check lite', contentCheckWait: 'Had menunggu Content check lite (saat)', workflowSection: 'Profil aliran kerja AI', profile: 'Profil aktif', videoProvider: 'Provider bukti video', captionProvider: 'Provider kapsyen', videoCredential: 'Rujukan credential video', captionCredential: 'Rujukan credential kapsyen', videoModel: 'Model video', captionModel: 'Model kapsyen', videoFallback: 'Model sandaran video', captionFallback: 'Model sandaran kapsyen', credentialHelp: 'Credential kekal dalam server atau n8n credential store. Halaman ini hanya memilih rujukan credential.', promptSection: 'Tetapan prompt', videoPrompt: 'Prompt analisis video', captionPrompt: 'Prompt penjanaan kapsyen', style: 'Bahasa dan gaya', fallbackOpening: 'Opening sandaran (tiga perenggan)', promptSafety: 'Peraturan keselamatan berasaskan bukti dan JSON wajib masih dikuatkuasakan oleh server/workflow.', templateSection: 'Template kapsyen', templateName: 'Nama template', templateDescription: 'Penerangan template', googleMaps: 'Pautan Google Maps', templateBody: 'Badan kapsyen', actorsSection: 'Actor', tagsSection: 'Tag', autoActor: 'Kenal pasti Actor utama secara automatik', faceFrames: 'Frame maksimum pengecaman wajah', faceThreshold: 'Ambang pengecaman wajah', actorList: 'Actor', actorUrl: 'Contact', actorContact: 'Maklumat hubungan', actorHelp: 'Setiap Actor menyediakan maklumat hubungan untuk penjanaan.', tagDictionary: 'Kamus tag diluluskan', tagHelp: 'Hanya tag yang disokong boleh dipilih oleh workflow kapsyen.', advancedSection: 'Tetapan lanjutan', videoTemperature: 'Suhu video', captionTemperature: 'Suhu kapsyen', maxTokens: 'Token output maksimum', retryCount: 'Bilangan cubaan semula', pollLimit: 'Had polling fail', pollInterval: 'Selang polling (saat)', asrLanguage: 'Bahasa ASR tempatan', ocrLanguage: 'Bahasa OCR', whisperQueue: 'Saat queue Whisper', runtimePaths: 'Laluan runtime dan credential diuruskan oleh server dan tidak boleh diedit dalam browser.', testSection: 'Uji dan pratonton', testVideo: 'Video ujian', testProvider: 'Status provider', transcriptPreview: 'Pratonton transkrip / OCR', captionPreview: 'Pratonton kapsyen akhir', testProviderButton: 'Uji sambungan provider', testCaptionButton: 'Uji penjanaan kapsyen', cancel: 'Batal', testSettings: 'Uji konfigurasi', saveSettings: 'Simpan tetapan' },
};
tiktokPostCopy.en.fixedHashtags = 'Fixed hashtags';
tiktokPostCopy.en.templateVariables = 'Allowed variables: {{opening}}, {{tag}}, {{actor}} and {{actor_contact}}. {{tags}} is also supported for older templates.';
tiktokPostCopy.ms.fixedHashtags = 'Hashtag tetap';
tiktokPostCopy.ms.templateVariables = 'Variable dibenarkan: {{opening}}, {{tag}}, {{actor}} dan {{actor_contact}}. {{tags}} juga disokong untuk template lama.';
tiktokPostCopy.zh = { fixedHashtags: '固定标签', templateVariables: '可用变量：{{opening}}、{{tag}}、{{actor}} 和 {{actor_contact}}。旧模板也兼容 {{tags}}。' };
tiktokPostCopy.en.captionRecipe = 'Caption Recipe';
tiktokPostCopy.ms.captionRecipe = 'Resipi kapsyen';
tiktokPostCopy.en.viewHandbook = 'View handbook';
tiktokPostCopy.ms.viewHandbook = 'Lihat handbook';
tiktokPostCopy.en.copyPromptForAI = 'Copy prompt for AI';
tiktokPostCopy.ms.copyPromptForAI = 'Salin prompt untuk AI';
tiktokPostCopy.en.copyCurrentRecipe = 'Copy current recipe';
tiktokPostCopy.ms.copyCurrentRecipe = 'Salin resipi semasa';
tiktokPostCopy.en.whisperModel = 'Local Whisper model';
tiktokPostCopy.ms.whisperModel = 'Model Whisper tempatan';
tiktokPostCopy.en.backToTikTok = 'Back to Schedule Post';
tiktokPostCopy.ms.backToTikTok = 'Kembali ke Schedule Post';
tiktokPostCopy.en.autoSaving = 'Saving automatically…';
tiktokPostCopy.en.autoSaved = 'Saved automatically';
tiktokPostCopy.ms.autoSaving = 'Menyimpan secara automatik…';
tiktokPostCopy.ms.autoSaved = 'Disimpan secara automatik';
tiktokPostCopy.en.facebookNoGroups = 'No Facebook Groups are linked to the selected account.';
tiktokPostCopy.en.facebookReady = 'Ready: {account}';
tiktokPostCopy.en.facebookWindowNotConfigured = 'Account Window is not configured for {account}.';
tiktokPostCopy.en.facebookNoAccount = 'No Facebook account is selected.';
tiktokPostCopy.ms.facebookNoGroups = 'Tiada Facebook Group yang dipautkan kepada akaun yang dipilih.';
tiktokPostCopy.ms.facebookReady = 'Sedia: {account}';
tiktokPostCopy.ms.facebookWindowNotConfigured = 'Account Window belum dikonfigurasikan untuk {account}.';
tiktokPostCopy.ms.facebookNoAccount = 'Tiada akaun Facebook dipilih.';
tiktokPostCopy.en.effectiveConfig = 'Current n8n configuration snapshot';
tiktokPostCopy.ms.effectiveConfig = 'Snapshot konfigurasi n8n semasa';
tiktokPostCopy.en.pendingPlatform = 'Publishing platform';
tiktokPostCopy.en.pendingAccount = 'Publishing account';
tiktokPostCopy.en.pendingHelp = 'Only Pending title, caption, platform and account can be changed. The fixed publish time and video remain unchanged.';
tiktokPostCopy.en.pendingReadOnlyHelp = 'This schedule is no longer Pending. Title, caption, platform, account, publish time and video are read-only.';
tiktokPostCopy.en.pendingUpdated = 'Pending post updated';
tiktokPostCopy.en.noFacebookAccount = 'No Facebook account available';
tiktokPostCopy.en.noTikTokWindow = 'No TikTok Profile Window available';
tiktokPostCopy.ms.pendingPlatform = 'Platform penerbitan';
tiktokPostCopy.ms.pendingAccount = 'Akaun penerbitan';
tiktokPostCopy.ms.pendingHelp = 'Hanya title, kapsyen, platform dan akaun Pending boleh diubah. Masa penerbitan tetap dan video kekal sama.';
tiktokPostCopy.ms.pendingReadOnlyHelp = 'Jadual ini bukan lagi Pending. Title, kapsyen, platform, akaun, masa penerbitan dan video adalah baca sahaja.';
tiktokPostCopy.ms.pendingUpdated = 'Post Pending dikemas kini';
tiktokPostCopy.ms.noFacebookAccount = 'Tiada akaun Facebook tersedia';
tiktokPostCopy.ms.noTikTokWindow = 'Tiada TikTok Profile Window tersedia';

const tiktokSettingHelpCopy = {
  en: {
    time: 'Daily fixed time used by TikTok quick upload and schedules. Use 24-hour HH:MM.',
    skipCheck: 'Skip Content check lite when enabled. TikTok will only wait for Music copyright check.',
    waitLimit: 'Maximum seconds to wait for Content check lite. When it expires, the worker uses the Post now flow.',
    profile: 'The saved profile version sent to n8n for the next caption request.',
    videoProvider: 'Reads video binary and extracts transcript/OCR evidence. Only video-capable providers belong here.',
    captionProvider: 'Generates title/opening/tags JSON from transcript/OCR. The active Gemini workflow currently supports Gemini.',
    credential: 'Reference only. Select the server/n8n credential name; never paste an API key here.',
    model: 'The provider model ID used for this stage. It must be available to the selected credential.',
    fallback: 'Models tried from left to right after a provider/model error. Separate model IDs with commas.',
    videoPrompt: 'Instructions sent to the video-analysis stage. Keep the JSON contract and evidence-only rules.',
    captionPrompt: 'Instructions sent to the caption-generation stage. It controls the opening, type, evidence and approved tags.',
    style: 'Language, tone and platform style added to the n8n request, for example Malaysian Malay / TikTok.',
    fallbackOpening: 'Safe three-paragraph opening used when AI cannot return a valid three-paragraph opening.',
    templateName: 'Display name for the caption template. It is also used as the generated content title fallback.',
    templateDescription: 'Internal explanation of what this template is for.',
    maps: 'Showroom location link inserted into the fixed contact block.',
    fixedTags: 'Fixed hashtags kept with the template. Use commas; evidence-based tags are handled separately by n8n.',
    templateBody: 'Fixed caption structure. {{opening}} and {{tag}} come from the script and approved tags; {{actor}} and {{actor_contact}} come from the recognized Actor record. {{tags}} remains supported for older templates.',
    autoActor: 'Use face samples and video frames to select the Actor contact block automatically.',
    faceFrames: 'Number of video frames sampled for face matching. Higher values can improve coverage but take longer.',
    faceThreshold: 'Face-match strictness. Higher is stricter and reduces false matches but may return unknown more often.',
    temperature: 'Creativity control. Lower values are more consistent; higher values are more varied.',
    maxTokens: 'Maximum JSON output size from the caption model. Too low may truncate the response.',
    retry: 'Profile retry setting. The active Gemini workflow primarily uses the ordered model fallback list.',
    pollLimit: 'Maximum number of Gemini File status checks before the video processing is considered failed.',
    pollInterval: 'Seconds between Gemini File status checks.',
    asrLanguage: 'Whisper speech language hint. Used only by the Local ASR/OCR workflow.',
    ocrLanguage: 'OCR language hint. Used only by the Local ASR/OCR workflow.',
    whisperModel: 'Local Whisper model size. Larger models can improve transcription but need more time/resources.',
    whisperQueue: 'Seconds reserved for the local Whisper queue to avoid overlapping transcription jobs.',
    testVideo: 'Temporary test upload used only for caption testing. It does not create a Schedule or publish.',
    providerStatus: 'Shows whether the selected provider combination has a supported n8n adapter.',
    transcript: 'Evidence returned by video analysis or local ASR/OCR.',
    finalCaption: 'Caption rendered from the template and the generated opening/tags.',
    testActions: 'Tests only configuration/provider/caption generation. It never creates a Schedule or publishes to TikTok.',
  },
};
tiktokSettingHelpCopy.zh = { templateBody: '固定 Caption 结构。{{opening}} 和 {{tag}} 根据视频脚本及已批准的标签生成；{{actor}} 和 {{actor_contact}} 来自识别到的 Actor 资料。旧模板继续兼容 {{tags}}。' };

const tiktokSettingHelpFields = {
  tiktokScheduleTime: 'time', tiktokSkipContentCheckLite: 'skipCheck', tiktokContentCheckWaitSec: 'waitLimit',
  tiktokCaptionProfile: 'profile', tiktokVideoProvider: 'videoProvider', tiktokCaptionProvider: 'captionProvider',
  tiktokVideoCredentialRef: 'credential', tiktokCaptionCredentialRef: 'credential', tiktokVideoModel: 'model', tiktokCaptionModel: 'model',
  tiktokVideoFallbackModels: 'fallback', tiktokCaptionFallbackModels: 'fallback', tiktokVideoAnalysisPrompt: 'videoPrompt',
  tiktokCaptionPrompt: 'captionPrompt', tiktokCaptionStyle: 'style', tiktokFallbackOpening: 'fallbackOpening',
  tiktokTemplateName: 'templateName', tiktokTemplateDescription: 'templateDescription', tiktokTemplateGoogleMapsUrl: 'maps',
  tiktokFixedHashtags: 'fixedTags', tiktokTemplateBody: 'templateBody', tiktokAutoActor: 'autoActor',
  tiktokFaceMaxFrames: 'faceFrames', tiktokFaceThreshold: 'faceThreshold', tiktokVideoTemperature: 'temperature',
  tiktokCaptionTemperature: 'temperature', tiktokCaptionMaxOutputTokens: 'maxTokens', tiktokRetryCount: 'retry',
  tiktokFilePollingLimit: 'pollLimit', tiktokFilePollingIntervalSeconds: 'pollInterval', tiktokLocalAsrLanguage: 'asrLanguage',
  tiktokOcrLanguage: 'ocrLanguage', tiktokLocalWhisperModel: 'whisperModel', tiktokWhisperQueueSeconds: 'whisperQueue',
  tiktokTestVideoInput: 'testVideo', tiktokTestProviderStatus: 'providerStatus', tiktokTestTranscriptPreview: 'transcript', tiktokTestCaptionPreview: 'finalCaption',
};
tiktokSettingHelpFields.tiktokCaptionRecipe = 'captionRecipe';
tiktokSettingHelpCopy.en.captionRecipe = 'One editable Recipe controls the caption opening and final layout. Use the handbook buttons to copy the Recipe to another AI and paste back a complete replacement.';

function tiktokSettingHelpText(key) {
  const locale = tiktokPostLocale();
  return tiktokSettingHelpCopy[locale]?.[key] || tiktokSettingHelpCopy.en[key] || key;
}

function applyTikTokSettingHelp() {
  Object.entries(tiktokSettingHelpFields).forEach(([id, key]) => {
    const field = document.querySelector('#' + id);
    const container = field?.closest('.tiktok-settings-field, .tiktok-settings-switch');
    if (!container) return;
    let help = container.querySelector('.tiktok-setting-description');
    if (!help) {
      help = document.createElement('small');
      help.className = 'tiktok-setting-description';
      container.appendChild(help);
    }
    help.textContent = tiktokSettingHelpText(key);
  });
  document.querySelectorAll('[data-tiktok-help]').forEach(element => { element.textContent = tiktokSettingHelpText(element.dataset.tiktokHelp); });
}

function autoSizeTikTokTextarea(textarea) {
  if (!textarea) return;
  textarea.style.height = 'auto';
  textarea.style.height = `${textarea.scrollHeight}px`;
}

function bindTikTokTextareaAutoSize() {
  document.querySelectorAll('#tiktokCaptionSettingsForm textarea').forEach(textarea => {
    textarea.style.resize = 'none';
    textarea.style.overflowY = 'hidden';
    if (textarea.dataset.tiktokAutoSize !== 'true') {
      textarea.addEventListener('input', () => autoSizeTikTokTextarea(textarea));
      textarea.dataset.tiktokAutoSize = 'true';
    }
    autoSizeTikTokTextarea(textarea);
  });
}

function selectTikTokSettingsTab(tabKey, shouldFocus = false) {
  const tabs = [...document.querySelectorAll('[data-tiktok-settings-tab]')];
  const activeTab = tabs.find(tab => tab.dataset.tiktokSettingsTab === tabKey) || tabs[0];
  if (!activeTab) return;
  const activeKey = activeTab.dataset.tiktokSettingsTab;
  tabs.forEach(tab => {
    const isActive = tab === activeTab;
    tab.classList.toggle('is-active', isActive);
    tab.setAttribute('aria-selected', String(isActive));
    tab.tabIndex = isActive ? 0 : -1;
  });
  document.querySelectorAll('[data-tiktok-settings-panel]').forEach(panel => {
    panel.hidden = panel.dataset.tiktokSettingsPanel !== activeKey;
  });
  bindTikTokTextareaAutoSize();
  if (shouldFocus) activeTab.focus();
}

function bindTikTokSettingsTabs() {
  const tabs = [...document.querySelectorAll('[data-tiktok-settings-tab]')];
  if (!tabs.length) return;
  tabs.forEach((tab, index) => {
    if (tab.dataset.tiktokTabsBound === 'true') return;
    tab.addEventListener('click', () => selectTikTokSettingsTab(tab.dataset.tiktokSettingsTab));
    tab.addEventListener('keydown', event => {
      if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const currentIndex = tabs.indexOf(tab);
      const nextIndex = event.key === 'Home' ? 0
        : event.key === 'End' ? tabs.length - 1
          : (currentIndex + (event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1) + tabs.length) % tabs.length;
      selectTikTokSettingsTab(tabs[nextIndex].dataset.tiktokSettingsTab, true);
    });
    tab.dataset.tiktokTabsBound = 'true';
    if (index === 0 && !tabs.some(item => item.classList.contains('is-active'))) tab.classList.add('is-active');
  });
  selectTikTokSettingsTab(tabs.find(tab => tab.classList.contains('is-active'))?.dataset.tiktokSettingsTab || tabs[0].dataset.tiktokSettingsTab);
}

function selectTikTokSettingsPlatform(platform, shouldFocus = false) {
  const tabs = [...document.querySelectorAll('[data-tiktok-platform-tab]')];
  const activeTab = tabs.find(tab => tab.dataset.tiktokPlatformTab === platform) || tabs[0];
  if (!activeTab) return;
  const activePlatform = activeTab.dataset.tiktokPlatformTab;
  tabs.forEach(tab => {
    const active = tab === activeTab;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
  });
  document.querySelectorAll('[data-tiktok-platform-panel]').forEach(panel => {
    panel.hidden = panel.dataset.tiktokPlatformPanel !== activePlatform;
  });
  if (shouldFocus) activeTab.focus();
}

function bindTikTokSettingsPlatforms() {
  const tabs = [...document.querySelectorAll('[data-tiktok-platform-tab]')];
  tabs.forEach((tab, index) => {
    if (tab.dataset.tiktokPlatformTabsBound === 'true') return;
    tab.addEventListener('click', () => selectTikTokSettingsPlatform(tab.dataset.tiktokPlatformTab));
    tab.addEventListener('keydown', event => {
      if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const currentIndex = tabs.indexOf(tab);
      const nextIndex = event.key === 'Home' ? 0
        : event.key === 'End' ? tabs.length - 1
          : (currentIndex + (event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1) + tabs.length) % tabs.length;
      selectTikTokSettingsPlatform(tabs[nextIndex].dataset.tiktokPlatformTab, true);
    });
    tab.dataset.tiktokPlatformTabsBound = 'true';
    if (index === 0 && !tabs.some(item => item.classList.contains('is-active'))) tab.classList.add('is-active');
  });
  selectTikTokSettingsPlatform(tabs.find(tab => tab.classList.contains('is-active'))?.dataset.tiktokPlatformTab || tabs[0]?.dataset.tiktokPlatformTab || 'tiktok');
}

function tiktokPostLocale() {
  let saved = '';
  try { saved = localStorage.getItem('publisherLanguage') || ''; } catch (_) {}
  const candidate = String(new URLSearchParams(location.search).get('lang') || saved || navigator.language || 'en').toLowerCase();
  return candidate.startsWith('ms') ? 'ms' : candidate.startsWith('zh') ? 'zh' : 'en';
}

function tiktokPostText(key) {
  return tiktokPostCopy[tiktokPostLocale()]?.[key] || tiktokPostCopy.en[key] || key;
}

function applyTikTokSettingsLocale() {
  document.querySelectorAll('[data-tiktok-text]').forEach(element => {
    const value = tiktokPostText(element.dataset.tiktokText);
    if (value) element.textContent = value;
  });
  applyTikTokSettingHelp();
}

function tiktokCaptionProfileValue() {
  const settings = tiktokPostSettingsValue();
  return settings.captionProfile || settings.captionProfiles?.find(item => item.id === settings.activeCaptionProfileId) || {};
}

const tiktokCaptionRecipeStyleMarker = '=== CAPTION STYLE ===';
const tiktokCaptionRecipeTemplateMarker = '=== CAPTION TEMPLATE ===';
const tiktokCaptionRecipeVariables = new Set(['opening', 'tag', 'tags', 'actor', 'actor_contact']);
const tiktokCaptionRecipeFixedTags = ['#RHMOTO', '#rhmotoripoh', '#rhmotortuaran'];

function tiktokBuildCaptionRecipe(profile, templateBody = '') {
  const style = String(profile?.captionPrompt || '').replace(/\r/g, '').trim();
  const body = String(templateBody || profile?.templateBody || '').replace(/\r/g, '').trim();
  return style && body
    ? `${tiktokCaptionRecipeStyleMarker}\n${style}\n\n${tiktokCaptionRecipeTemplateMarker}\n${body}`
    : '';
}

function parseTikTokCaptionRecipe(value) {
  const text = String(value || '').replace(/^```(?:text|markdown)?\s*/i, '').replace(/\s*```$/i, '').replace(/\r/g, '').trim();
  const styleStart = text.indexOf(tiktokCaptionRecipeStyleMarker);
  const templateStart = text.indexOf(tiktokCaptionRecipeTemplateMarker);
  if (styleStart !== 0 || templateStart <= styleStart) return { valid: false, error: 'Recipe must contain CAPTION STYLE followed by CAPTION TEMPLATE.' };
  const captionPrompt = text.slice(styleStart + tiktokCaptionRecipeStyleMarker.length, templateStart).trim();
  const templateBody = text.slice(templateStart + tiktokCaptionRecipeTemplateMarker.length).trim();
  if (!captionPrompt || !templateBody) return { valid: false, error: 'Both Recipe sections are required.' };
  const variables = [...new Set([...templateBody.matchAll(/\{\{([A-Za-z0-9_]+)\}\}/g)].map(match => match[1]))];
  const unknown = variables.filter(name => !tiktokCaptionRecipeVariables.has(name));
  if (unknown.length) return { valid: false, error: `Unsupported variable(s): ${unknown.map(name => `{{${name}}}`).join(', ')}` };
  if (!variables.includes('opening')) return { valid: false, error: 'Recipe template must include {{opening}}.' };
  const missingFixedTags = tiktokCaptionRecipeFixedTags.filter(tag => !templateBody.includes(tag));
  if (missingFixedTags.length) return { valid: false, error: `Keep fixed hashtags: ${missingFixedTags.join(', ')}` };
  return { valid: true, text, captionPrompt, templateBody, variables };
}

function tiktokSetSelectOptions(select, values, selected, labels = {}) {
  if (!select) return;
  select.innerHTML = values.map(value => `<option value="${String(value).replace(/"/g, '&quot;')}">${String(labels[value] || value).replace(/[&<>]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[char]))}</option>`).join('');
  select.value = selected;
}

function syncTikTokProviderOptions() {
  const settings = tiktokPostSettingsValue();
  const catalog = Array.isArray(settings.providerCatalog) ? settings.providerCatalog : [];
  const videoProviders = catalog.filter(item => item.video).map(item => item.id);
  const captionProviders = catalog.filter(item => item.text).map(item => item.id);
  const labels = Object.fromEntries(catalog.map(item => [item.id, item.label]));
  tiktokSetSelectOptions(document.querySelector('#tiktokVideoProvider'), videoProviders, tiktokCaptionProfileValue().videoEvidenceProvider, labels);
  tiktokSetSelectOptions(document.querySelector('#tiktokCaptionProvider'), captionProviders, tiktokCaptionProfileValue().captionProvider, labels);
  const profileOptions = Array.isArray(settings.captionProfiles) ? settings.captionProfiles : [];
  tiktokSetSelectOptions(document.querySelector('#tiktokCaptionProfile'), profileOptions.map(item => item.id), settings.activeCaptionProfileId, Object.fromEntries(profileOptions.map(item => [item.id, item.name])));
  const profile = tiktokCaptionProfileValue();
  const provider = catalog.find(item => item.id === profile.captionProvider);
  const videoProvider = catalog.find(item => item.id === profile.videoEvidenceProvider);
  const status = document.querySelector('#tiktokProviderCapability');
  if (status) status.textContent = provider && videoProvider ? `${videoProvider.label} → ${provider.label} · JSON output required${videoProvider.id === 'gemini' && provider.id === 'gemini' ? '' : ' · adapter unavailable'}` : 'Provider capability information is unavailable.';
}

function renderTikTokEffectiveConfig() {
  const settings = tiktokPostSettingsValue();
  const profile = tiktokCaptionProfileValue();
  const target = document.querySelector('#tiktokEffectiveConfigPreview');
  const status = document.querySelector('#tiktokEffectiveConfigStatus');
  if (!target) return;
  const catalog = Array.isArray(settings.providerCatalog) ? settings.providerCatalog : [];
  const videoProvider = catalog.find(item => item.id === profile.videoEvidenceProvider);
  const captionProvider = catalog.find(item => item.id === profile.captionProvider);
  const ready = Boolean(profile.id && Array.isArray(settings.captionProfiles));
  const snapshot = {
    source: 'server profile snapshot',
    profile: {
      id: profile.id || '',
      name: profile.name || '',
      version: Number(profile.version || settings.captionProfileVersion || 0),
      videoEvidence: { provider: profile.videoEvidenceProvider || '', credentialReference: profile.videoEvidenceCredentialRef || '', model: profile.videoEvidenceModel || '', fallbackModels: profile.videoEvidenceFallbackModels || [] },
      captionGeneration: { provider: profile.captionProvider || '', credentialReference: profile.captionCredentialRef || '', model: profile.captionModel || '', fallbackModels: profile.captionFallbackModels || [] },
      prompts: { videoAnalysis: profile.videoAnalysisPrompt || '', captionGeneration: profile.captionPrompt || '' },
      style: { language: profile.language || '', style: profile.style || '' },
      template: { name: profile.templateName || '', description: profile.templateDescription || '', googleMapsUrl: profile.templateGoogleMapsUrl || '', fixedHashtags: profile.templateFixedTags || [], body: profile.templateBody || settings.captionTemplate?.body || '' },
      actor: { autoRecognition: profile.autoActor === true, maxFrames: profile.faceMaxFrames, threshold: profile.faceThreshold },
      advanced: { videoTemperature: profile.videoAnalysisTemperature, captionTemperature: profile.captionTemperature, maxOutputTokens: profile.captionMaxOutputTokens, retryCount: profile.retryCount, filePollingLimit: profile.filePollingLimit, filePollingIntervalSeconds: profile.filePollingIntervalSeconds, localWhisperModel: profile.localWhisperModel, localAsrLanguage: profile.localAsrLanguage, ocrLanguage: profile.ocrLanguage, whisperQueueSeconds: profile.whisperQueueSeconds, responseFormat: profile.responseFormat || 'json' },
    },
    publish: { fixedTime: settings.time || '', skipContentCheckLite: settings.skipContentCheckLite === true, contentCheckWaitSec: Number(settings.contentCheckWaitSec || 0) },
    adapter: { video: videoProvider ? (videoProvider.video ? 'video-capable' : 'not video-capable') : 'unknown', caption: captionProvider ? (captionProvider.text ? 'text-capable' : 'not text-capable') : 'unknown', currentWorkflow: videoProvider?.id === 'gemini' && captionProvider?.id === 'gemini' ? 'Gemini video adapter' : 'adapter unavailable' },
  };
  target.textContent = JSON.stringify(snapshot, null, 2);
  if (status) status.textContent = ready
    ? `Profile ${snapshot.profile.id} · version ${snapshot.profile.version} · this snapshot is sent to n8n for the next caption request.`
    : 'The server did not return the full caption profile. Restart the Publisher server before editing or testing the n8n configuration.';
  status?.classList.toggle('is-error', !ready);
}

function fillTikTokCaptionSettingsForm() {
  const settings = tiktokPostSettingsValue();
  const profile = tiktokCaptionProfileValue();
  const set = (id, value) => { const element = document.querySelector(id); if (element) element.value = value ?? ''; };
  const check = (id, value) => { const element = document.querySelector(id); if (element) element.checked = value === true; };
  syncTikTokProviderOptions();
  set('#tiktokVideoModel', profile.videoEvidenceModel);
  set('#tiktokCaptionModel', profile.captionModel);
  set('#tiktokVideoCredentialRef', profile.videoEvidenceCredentialRef);
  set('#tiktokCaptionCredentialRef', profile.captionCredentialRef);
  set('#tiktokVideoFallbackModels', (profile.videoEvidenceFallbackModels || []).join(', '));
  set('#tiktokCaptionFallbackModels', (profile.captionFallbackModels || []).join(', '));
  set('#tiktokCaptionRecipe', profile.captionRecipe || tiktokBuildCaptionRecipe(profile, settings.captionTemplate?.body));
  check('#tiktokAutoActor', profile.autoActor !== false);
  set('#tiktokFaceMaxFrames', profile.faceMaxFrames);
  set('#tiktokFaceThreshold', profile.faceThreshold);
  set('#tiktokVideoTemperature', profile.videoAnalysisTemperature);
  set('#tiktokCaptionTemperature', profile.captionTemperature);
  set('#tiktokCaptionMaxOutputTokens', profile.captionMaxOutputTokens);
  set('#tiktokRetryCount', profile.retryCount);
  set('#tiktokFilePollingLimit', profile.filePollingLimit);
  set('#tiktokFilePollingIntervalSeconds', profile.filePollingIntervalSeconds);
  set('#tiktokLocalAsrLanguage', profile.localAsrLanguage);
  set('#tiktokOcrLanguage', profile.ocrLanguage);
  set('#tiktokLocalWhisperModel', profile.localWhisperModel);
  set('#tiktokWhisperQueueSeconds', profile.whisperQueueSeconds);
  renderTikTokEffectiveConfig();
  bindTikTokTextareaAutoSize();
}

async function loadCaptionRecipeHandbook() {
  if (window.tiktokCaptionRecipeHandbook) return window.tiktokCaptionRecipeHandbook;
  const response = await fetch('/api/ai-caption-prompt-handbook', { cache: 'no-store' });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.content) throw new Error(result.error || 'Unable to load Caption Recipe handbook');
  window.tiktokCaptionRecipeHandbook = String(result.content);
  const target = document.querySelector('#captionRecipeHandbookContent');
  if (target) target.textContent = window.tiktokCaptionRecipeHandbook;
  return window.tiktokCaptionRecipeHandbook;
}

async function copyTikTokText(value, successMessage) {
  const text = String(value || '');
  if (!text) throw new Error('There is nothing to copy.');
  try {
    await navigator.clipboard.writeText(text);
  } catch (_) {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    if (!document.execCommand('copy')) throw new Error('Clipboard access was denied.');
    textarea.remove();
  }
  if (typeof showToast === 'function') showToast(successMessage, 'ok');
}

async function copyCaptionRecipeForAI() {
  const handbook = await loadCaptionRecipeHandbook();
  const recipe = String(document.querySelector('#tiktokCaptionRecipe')?.value || '').trim();
  const prompt = handbook
    .replace('{{CURRENT_CAPTION_RECIPE}}', recipe)
    .replace('{{DESIRED_CHANGES}}', 'Describe the caption style or template changes you want here.');
  await copyTikTokText(prompt, 'AI editing prompt copied');
}

function bindCaptionRecipeActions() {
  const viewButton = document.querySelector('#viewCaptionRecipeHandbookButton');
  const panel = document.querySelector('#captionRecipeHandbookPanel');
  if (viewButton && viewButton.dataset.bound !== 'true') {
    viewButton.addEventListener('click', async () => {
      const shouldShow = panel?.hidden !== false;
      if (panel) panel.hidden = !shouldShow;
      if (shouldShow) {
        try { await loadCaptionRecipeHandbook(); } catch (error) { if (typeof showToast === 'function') showToast(error.message, 'error'); }
      }
    });
    viewButton.dataset.bound = 'true';
  }
  const aiButton = document.querySelector('#copyCaptionRecipeForAIButton');
  if (aiButton && aiButton.dataset.bound !== 'true') {
    aiButton.addEventListener('click', () => copyCaptionRecipeForAI().catch(error => { if (typeof showToast === 'function') showToast(error.message, 'error'); }));
    aiButton.dataset.bound = 'true';
  }
  const recipeButton = document.querySelector('#copyCaptionRecipeButton');
  if (recipeButton && recipeButton.dataset.bound !== 'true') {
    recipeButton.addEventListener('click', () => copyTikTokText(document.querySelector('#tiktokCaptionRecipe')?.value, 'Current Recipe copied').catch(error => { if (typeof showToast === 'function') showToast(error.message, 'error'); }));
    recipeButton.dataset.bound = 'true';
  }
}

function tiktokPostSettingsValue() {
  return { ...(window.tiktokPostSettings || tiktokPostDefaults) };
}

function syncTikTokPostSettingsForm(skipOverride) {
  applyTikTokSettingsLocale();
  bindTikTokTextareaAutoSize();
  const settings = tiktokPostSettingsValue();
  const skipContentCheckLite = typeof skipOverride === 'boolean' ? skipOverride : settings.skipContentCheckLite === true;
  const time = document.querySelector('#tiktokScheduleTime');
  const skip = document.querySelector('#tiktokSkipContentCheckLite');
  const wait = document.querySelector('#tiktokContentCheckWaitSec');
  const waitField = document.querySelector('#tiktokContentCheckWaitField');
  const timeoutHelp = document.querySelector('#tiktokContentCheckTimeoutHelp');
  const policy = document.querySelector('#tiktokContentCheckPolicy');
  if (time) time.value = settings.time;
  if (skip) skip.checked = skipContentCheckLite;
  if (wait) { wait.value = settings.contentCheckWaitSec; wait.disabled = skipContentCheckLite; }
  if (waitField) waitField.hidden = skipContentCheckLite;
  if (timeoutHelp) timeoutHelp.hidden = skipContentCheckLite;
  if (policy) policy.textContent = skipContentCheckLite
    ? (tiktokPostLocale() === 'ms' ? 'TikTok hanya menunggu Music copyright check, kemudian klik Post.' : 'TikTok will wait for Music copyright check only, then click Post.')
    : (tiktokPostLocale() === 'ms' ? 'TikTok akan menunggu Music copyright check dan Content check lite sebelum menerbitkan.' : 'TikTok will wait for Music copyright check and Content check lite before posting.');
  syncFacebookPostSettingsForm(settings);
}

function syncFacebookPostSettingsForm(settings = tiktokPostSettingsValue()) {
  const account = settings.facebookAccount || {};
  const accountField = document.querySelector('#facebookQuickUploadAccount');
  const time = document.querySelector('#facebookScheduleTime');
  const accounts = Array.isArray(settings.facebookAccounts) ? settings.facebookAccounts : [];
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  if (accountField) {
    accountField.innerHTML = accounts.map(item => {
      const label = item.name || item.fbName || item.email || item.id;
      const suffix = item.email && label !== item.email ? ` · ${item.email}` : '';
      return `<option value="${escapeHtml(item.id)}">${escapeHtml(label + suffix)}</option>`;
    }).join('');
    accountField.value = String(settings.facebookAccountId || account.id || '');
    accountField.disabled = accounts.length === 0;
    if (accountField.dataset.accountChangeBound !== 'true') {
      accountField.addEventListener('change', () => {
        document.querySelectorAll('#facebookGroupList [data-facebook-group-id]').forEach(input => { input.checked = false; });
        scheduleTikTokSettingsAutoSave();
      });
      accountField.dataset.accountChangeBound = 'true';
    }
  }
  if (time) time.value = /^\d{2}:\d{2}$/.test(settings.facebookScheduleTime || '') ? settings.facebookScheduleTime : '09:00';
  const list = document.querySelector('#facebookGroupList');
  if (list) {
    const selected = new Set((Array.isArray(settings.facebookGroupIds) ? settings.facebookGroupIds : []).map(String));
    const groups = Array.isArray(settings.facebookGroups) ? settings.facebookGroups : [];
    list.innerHTML = groups.length
      ? groups.map(group => `<label class="facebook-group-option"><input type="checkbox" data-facebook-group-id="${String(group.id).replace(/"/g, '&quot;')}"${selected.has(String(group.id)) ? ' checked' : ''}><span>${String(group.name || group.gid || group.id).replace(/[&<>]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[char]))}</span></label>`).join('')
      : `<span class="facebook-group-empty">${tiktokPostText('facebookNoGroups')}</span>`;
    list.querySelectorAll('[data-facebook-group-id]').forEach(input => input.addEventListener('change', scheduleTikTokSettingsAutoSave));
  }
  const readiness = document.querySelector('#facebookSettingsReadiness');
  if (readiness) {
    readiness.textContent = account.email
      ? tiktokPostText(account.windowConfigured ? 'facebookReady' : 'facebookWindowNotConfigured').replace('{account}', account.email)
      : tiktokPostText('facebookNoAccount');
    readiness.classList.toggle('is-error', account.windowConfigured !== true);
  }
}

async function loadTikTokPostSettings() {
  const response = await fetch('/settings/tiktok-post');
  if (!response.ok) throw new Error('Unable to load TikTok Post settings');
  const result = await response.json();
  window.tiktokPostSettings = {
    ...result,
    time: /^\d{2}:\d{2}$/.test(result.time) ? result.time : tiktokPostDefaults.time,
    facebookScheduleTime: /^\d{2}:\d{2}$/.test(result.facebookScheduleTime) ? result.facebookScheduleTime : tiktokPostDefaults.facebookScheduleTime,
    facebookAccountId: result.facebookAccountId ? String(result.facebookAccountId) : '',
    facebookAccounts: Array.isArray(result.facebookAccounts) ? result.facebookAccounts : [],
    facebookGroupIds: Array.isArray(result.facebookGroupIds) ? result.facebookGroupIds.map(String) : [],
    facebookGroups: Array.isArray(result.facebookGroups) ? result.facebookGroups : [],
    facebookAccount: result.facebookAccount || null,
    skipContentCheckLite: result.skipContentCheckLite === true,
    contentCheckWaitSec: Number.isInteger(Number(result.contentCheckWaitSec)) ? Number(result.contentCheckWaitSec) : tiktokPostDefaults.contentCheckWaitSec,
  };
  if (typeof socialScheduleState !== 'undefined') socialScheduleState.time = window.tiktokPostSettings.time;
  syncTikTokPostSettingsForm();
  fillTikTokCaptionSettingsForm();
  if (typeof loadCaptionActors === 'function') loadCaptionActors().catch(() => {});
  if (typeof loadCaptionTags === 'function') loadCaptionTags().catch(() => {});
  tiktokQuickSyncUploadAvailability();
  return window.tiktokPostSettings;
}

function openTikTokPostSettings() {
  if (document.body?.dataset.page === 'schedule') {
    const destination = 'tiktok-settings.html';
    if (typeof window.goPage === 'function') window.goPage(destination);
    else window.location.href = destination;
    return;
  }
  syncTikTokPostSettingsForm();
  fillTikTokCaptionSettingsForm();
  if (typeof loadCaptionActors === 'function') loadCaptionActors().catch(() => {});
  if (typeof loadCaptionTags === 'function') loadCaptionTags().catch(() => {});
  const modal = document.querySelector('#tiktokPostSettingsModal');
  if (modal) modal.hidden = false;
}

function closeTikTokPostSettings() {
  if (document.body?.dataset.page === 'tiktok-settings') {
    if (typeof window.goPage === 'function') window.goPage('schedule-post.html');
    else window.location.href = 'schedule-post.html';
    return;
  }
  const modal = document.querySelector('#tiktokPostSettingsModal');
  if (modal) modal.hidden = true;
}

function mountTikTokSettingsSurface() {
  const surface = document.querySelector('#tiktokPostSettingsModal');
  if (!surface) return;
  const accountSetupHost = document.querySelector('#facebookAccountSetupSurface');
  const accountSetupSurface = document.querySelector('#accountSetupSurface');
  if (accountSetupHost && accountSetupSurface && accountSetupSurface.parentElement !== accountSetupHost) {
    accountSetupHost.appendChild(accountSetupSurface);
  }
  surface.hidden = false;
  surface.classList.add('tiktok-settings-page-host');
  surface.removeAttribute('role');
  surface.removeAttribute('aria-modal');
  surface.querySelector('.tiktok-settings-close')?.remove();
  const backButton = surface.querySelector('.tiktok-settings-page-back button');
  if (backButton) {
    backButton.textContent = tiktokPostText('backToTikTok');
    if (backButton.dataset.tiktokBound !== 'true') {
      backButton.addEventListener('click', () => closeTikTokPostSettings());
      backButton.dataset.tiktokBound = 'true';
    }
  }
}

function setTikTokProfileWindowStatus(message, error = false) {
  const status = document.querySelector('#tiktokProfileWindowStatus');
  if (!status) return;
  status.textContent = message;
  status.classList.toggle('is-error', error);
}

async function loadTikTokProfileWindow() {
  const button = document.querySelector('#openTikTokProfileWindowButton');
  const card = document.querySelector('#tiktokProfileWindowCard');
  if (!button || !card) return null;
  const key = String(card.dataset.socialWindowKey || 'tiktok-chrome');
  button.disabled = true;
  button.dataset.windowOpen = 'false';
  try {
    const response = await fetch('/social-windows', { cache: 'no-store' });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.success === false || !Array.isArray(result.windows)) throw new Error(tiktokPostText('profileWindowUnavailable'));
    const profileWindow = result.windows.find(item => String(item.key) === key && String(item.platform || '').toLowerCase() === 'tiktok');
    if (!profileWindow) {
      setTikTokProfileWindowStatus(tiktokPostText('profileWindowNotConfigured'), true);
      return null;
    }
    if (profileWindow.enabled === false || profileWindow.valid !== true) {
      setTikTokProfileWindowStatus(profileWindow.enabled === false ? tiktokPostText('profileWindowDisabled') : tiktokPostText('profileWindowNotConfigured'), true);
      return profileWindow;
    }
    const windowOpen = profileWindow.windowOpen === true;
    button.dataset.windowOpen = String(windowOpen);
    button.disabled = false;
    setTikTokProfileWindowStatus(windowOpen
      ? tiktokPostText('profileWindowOpen')
      : tiktokPostText('profileWindowReady').replace('{profile}', key));
    return profileWindow;
  } catch (_) {
    setTikTokProfileWindowStatus(tiktokPostText('profileWindowUnavailable'), true);
    return null;
  }
}

async function openTikTokProfileWindow() {
  const button = document.querySelector('#openTikTokProfileWindowButton');
  const card = document.querySelector('#tiktokProfileWindowCard');
  if (!button || !card || button.disabled) return;
  const key = String(card.dataset.socialWindowKey || 'tiktok-chrome');
  const wasOpen = button.dataset.windowOpen === 'true';
  button.disabled = true;
  try {
    const response = await fetch(`/social-windows/${wasOpen ? 'focus' : 'open'}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.success === false) throw new Error(result.error || tiktokPostText('openProfileWindowFailed'));
    showToast(tiktokPostText(wasOpen ? 'profileWindowFocused' : 'profileWindowOpened'), 'ok');
  } catch (error) {
    showToast(error.message || tiktokPostText('openProfileWindowFailed'), 'error');
  } finally {
    await loadTikTokProfileWindow();
  }
}

function mountTikTokProfileWindowAction() {
  const button = document.querySelector('#openTikTokProfileWindowButton');
  if (!button || button.dataset.tiktokBound === 'true') return;
  setTikTokProfileWindowStatus(tiktokPostText('profileWindowLoading'));
  button.addEventListener('click', openTikTokProfileWindow);
  button.dataset.tiktokBound = 'true';
  void loadTikTokProfileWindow();
}

function mountTikTokAiSocialModal() {
  const form = document.querySelector('#socialCopyForm');
  if (!form) return;
  form.dataset.tiktokAutoActor = 'true';
  if (form.dataset.tiktokAiMounted === 'true') return;
  form.dataset.tiktokAiMounted = 'true';
  const notice = document.querySelector('#socialCopyModal .cl-notice p');
  if (notice) notice.textContent = 'Upload one video to automatically detect the Actor and generate the script and caption.';
  if (typeof ensureSocialTitleField === 'function') ensureSocialTitleField();
  if (typeof ensureSocialRegenerateButton === 'function') ensureSocialRegenerateButton();
  document.querySelector('#regenerateSocialCaptionButton')?.remove();
  document.querySelectorAll('#socialCopyModal [data-close-library-modal]').forEach(button => button.addEventListener('click', () => closeLibraryModal(button.dataset.closeLibraryModal)));
  if (typeof saveSocialCopy === 'function') form.addEventListener('submit', saveSocialCopy);
  document.querySelectorAll('#aiSocialScript, #aiSocialCaption').forEach(field => field.addEventListener('input', resizeSocialCaption));
  if (typeof wireLibraryUpload === 'function') wireLibraryUpload('socialImageInput', 'socialImages', 1);
  if (typeof resetLibraryForm === 'function') resetLibraryForm('#socialCopyForm', 'socialImages');
  if (!window.__tiktokAiEscapeBound) {
    window.__tiktokAiEscapeBound = true;
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && document.body?.dataset.page === 'schedule') closeLibraryModal('socialCopyModal');
      if (event.key === 'Escape' && document.body?.dataset.page === 'schedule') closeTikTokScheduleEditor();
      if (event.key === 'Escape' && document.body?.dataset.page === 'schedule') closeFacebookManualPostModal();
    });
  }
}

function openTikTokAiPostModal() {
  if (typeof resetLibraryForm !== 'function' || typeof openLibraryModal !== 'function') return showToast(tiktokPostText('aiUnavailable'), 'err');
  resetLibraryForm('#socialCopyForm', 'socialImages');
  openLibraryModal('socialCopyModal');
}

// [RULE: facebook.manual-pending-create]
const facebookManualPostState = window.__facebookManualPostState || (window.__facebookManualPostState = { media: [], mounted: false, busy: false });
if (!Array.isArray(facebookManualPostState.media)) facebookManualPostState.media = [];
const facebookManualPostMediaExtension = /\.(png|jpe?g|webp|gif|mp4|m4v|mov|webm|mkv|avi)$/i;
const facebookManualPostVideoExtension = /\.(mp4|m4v|mov|webm|mkv|avi)$/i;

function facebookManualPostSetError(message) {
  const target = document.querySelector('#facebookManualPostError');
  if (!target) return;
  target.textContent = String(message || '');
  target.hidden = !message;
}

function facebookManualPostResetMedia() {
  facebookManualPostState.media.forEach(item => { if (item.url) URL.revokeObjectURL(item.url); });
  facebookManualPostState.media = [];
  const input = document.querySelector('#facebookManualPostInput');
  if (input) input.value = '';
  facebookManualPostRenderMedia();
}

function facebookManualPostRenderMedia() {
  const target = document.querySelector('#facebookManualPostMedia');
  if (!target) return;
  target.replaceChildren();
  if (!facebookManualPostState.media.length) {
    const empty = document.createElement('span');
    empty.className = 'facebook-manual-post-media__empty';
    empty.textContent = 'No media selected';
    target.appendChild(empty);
    return;
  }
  facebookManualPostState.media.forEach((item, index) => {
    const card = document.createElement('div');
    card.className = 'facebook-manual-post-media__item';
    const media = document.createElement(facebookManualPostVideoExtension.test(item.file.name) ? 'video' : 'img');
    media.src = item.url;
    media.alt = item.file.name;
    if (media.tagName === 'VIDEO') {
      media.controls = true;
      media.preload = 'metadata';
    }
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'facebook-manual-post-media__remove';
    remove.setAttribute('aria-label', `Remove ${item.file.name}`);
    remove.textContent = '×';
    remove.addEventListener('click', () => {
      const [removed] = facebookManualPostState.media.splice(index, 1);
      if (removed?.url) URL.revokeObjectURL(removed.url);
      facebookManualPostRenderMedia();
    });
    const label = document.createElement('small');
    label.textContent = item.file.name;
    card.append(media, remove, label);
    target.appendChild(card);
  });
}

function facebookManualPostAcceptFiles(files) {
  const selected = Array.from(files || []);
  const invalid = selected.find(file => !facebookManualPostMediaExtension.test(file.name));
  if (invalid) return facebookManualPostSetError(`Unsupported media file: ${invalid.name}`);
  if (!selected.length) return;
  if (facebookManualPostState.media.length + selected.length > 10) {
    return facebookManualPostSetError('Select up to 10 media files');
  }
  selected.forEach(file => facebookManualPostState.media.push({ file, url: URL.createObjectURL(file) }));
  facebookManualPostSetError('');
  facebookManualPostRenderMedia();
}

function facebookManualPostSettingsGroups(settings, accountId) {
  if (String(settings?.facebookAccountId || '') !== String(accountId || '')) return [];
  const selectedIds = new Set((Array.isArray(settings?.facebookGroupIds) ? settings.facebookGroupIds : []).map(String));
  return (Array.isArray(settings?.facebookGroups) ? settings.facebookGroups : []).filter(group => selectedIds.has(String(group.id)));
}

function facebookManualPostSyncDestination() {
  const platform = document.querySelector('#facebookManualPostPlatform')?.value === 'tiktok' ? 'tiktok' : 'facebook';
  const accountId = String(document.querySelector('#facebookManualPostAccount')?.value || '');
  const destination = document.querySelector('#facebookManualPostDestination');
  if (!destination) return;
  if (platform === 'tiktok') {
    destination.textContent = 'TikTok Profile Window';
    return;
  }
  const groups = facebookManualPostSettingsGroups(window.tiktokPostSettings, accountId);
  destination.textContent = groups.length > 1 ? `${groups.length} groups` : (groups[0]?.name || 'Personal profile');
}

function facebookManualPostRenderAccounts(selectedValue = '') {
  const select = document.querySelector('#facebookManualPostAccount');
  const platform = document.querySelector('#facebookManualPostPlatform')?.value === 'tiktok' ? 'tiktok' : 'facebook';
  if (!select) return;
  const settings = tiktokPostSettingsValue();
  const source = platform === 'facebook'
    ? (Array.isArray(settings.facebookAccounts) ? settings.facebookAccounts : [])
    : tiktokScheduleTargetState.socialWindows.filter(item => item.platform === 'tiktok' && item.enabled && item.valid);
  select.replaceChildren();
  source.forEach(item => {
    const option = document.createElement('option');
    option.value = platform === 'facebook' ? String(item.id || '') : String(item.key || '');
    option.textContent = platform === 'facebook'
      ? String(item.name || item.fbName || item.email || item.id || '')
      : String(item.label || item.key || 'TikTok Profile Window');
    if (option.value) select.appendChild(option);
  });
  if (!select.options.length) {
    const option = document.createElement('option');
    option.value = '';
    option.textContent = platform === 'facebook' ? tiktokPostText('noFacebookAccount') : tiktokPostText('noTikTokWindow');
    select.appendChild(option);
  }
  const preferred = String(selectedValue || (platform === 'facebook' ? settings.facebookAccountId || settings.facebookAccount?.id || '' : 'tiktok-chrome'));
  if ([...select.options].some(option => option.value === preferred)) select.value = preferred;
  else if (select.options.length) select.selectedIndex = 0;
  select.disabled = source.length === 0;
  facebookManualPostSyncDestination();
}

async function openFacebookManualPostModal() {
  const modal = document.querySelector('#facebookManualPostModal');
  const form = document.querySelector('#facebookManualPostForm');
  if (!modal || !form) return;
  try {
    if (!window.tiktokPostSettings) await loadTikTokPostSettings();
    await loadTikTokScheduleTargetOptions();
  } catch (error) {
    return showToast(error.message || 'Facebook settings are unavailable', 'error');
  }
  form.reset();
  facebookManualPostResetMedia();
  facebookManualPostSetError('');
  const platform = document.querySelector('#facebookManualPostPlatform');
  if (platform) platform.value = 'facebook';
  facebookManualPostRenderAccounts();
  modal.hidden = false;
  document.querySelector('#facebookManualPostName')?.focus();
}

function closeFacebookManualPostModal() {
  const modal = document.querySelector('#facebookManualPostModal');
  if (facebookManualPostState.busy) return;
  facebookManualPostResetMedia();
  document.querySelector('#facebookManualPostForm')?.reset();
  facebookManualPostSetError('');
  if (modal) modal.hidden = true;
}

async function saveFacebookManualPost() {
  if (facebookManualPostState.busy) return;
  const platform = document.querySelector('#facebookManualPostPlatform')?.value === 'tiktok' ? 'tiktok' : 'facebook';
  const accountId = String(document.querySelector('#facebookManualPostAccount')?.value || '').trim();
  const name = String(document.querySelector('#facebookManualPostName')?.value || '').trim();
  const message = String(document.querySelector('#facebookManualPostMessage')?.value || '').trim();
  const settings = tiktokPostSettingsValue();
  const media = facebookManualPostState.media.map(item => item.file);
  if (!media.length) return facebookManualPostSetError('Select at least one image or video');
  if (!name || name.length > 100) return facebookManualPostSetError('Title is required and must be 100 characters or fewer');
  if (!message || message.length > 2200) return facebookManualPostSetError('Caption is required and must be 2200 characters or fewer');
  if (!accountId) return facebookManualPostSetError('Select a publishing account');
  if (platform === 'tiktok' && media.some(file => !facebookManualPostVideoExtension.test(file.name))) {
    return facebookManualPostSetError('TikTok manual posts require video media');
  }
  const button = document.querySelector('#facebookManualPostSave');
  facebookManualPostState.busy = true;
  button?.classList.add('is-saving');
  if (button) button.disabled = true;
  facebookManualPostSetError('');
  try {
    const uploaded = [];
    for (let index = 0; index < media.length; index += 1) {
      const file = media[index];
      const response = await fetch('/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: file.name, dataBase64: await tiktokQuickFileBase64(file), folder: 'tmp', idempotencyKey: `manual-post-${Date.now()}-${index}` }),
      });
      const result = await tiktokQuickJson(response, 'Media upload failed');
      uploaded.push(result.savedAs);
    }
    const targetDate = tiktokQuickScheduleTargetDate();
    const schedulePlan = tiktokQuickSchedulePlan(platform === 'facebook' ? settings.facebookScheduleTime : settings.time, targetDate);
    const account = platform === 'facebook'
      ? (settings.facebookAccounts || []).find(item => String(item.id) === accountId) || null
      : null;
    const groups = platform === 'facebook' ? facebookManualPostSettingsGroups(settings, accountId) : [];
    const snapshot = {
      id: null,
      name,
      account,
      message,
      messageHtml: '',
      images: uploaded,
      groups,
      mode: platform === 'facebook' ? 'group' : 'social',
      extra: { manualPost: true, manualPostPlatform: platform },
      ...(platform === 'tiktok' ? { platforms: ['tiktok'], accountBindings: { tiktok: accountId } } : {}),
    };
    const response = await fetch('/schedules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ runAt: schedulePlan.runAt, waitSec: 60, snapshot }),
    });
    await tiktokQuickJson(response, 'Schedule creation failed');
    facebookManualPostState.busy = false;
    closeFacebookManualPostModal();
    if (typeof loadSchedules === 'function') await loadSchedules();
    showToast('Post added to Pending', 'ok');
  } catch (error) {
    facebookManualPostSetError(error.message || 'Unable to create the Pending post');
  } finally {
    facebookManualPostState.busy = false;
    button?.classList.remove('is-saving');
    if (button) button.disabled = false;
  }
}

function mountFacebookManualPostModal() {
  const form = document.querySelector('#facebookManualPostForm');
  const dropzone = document.querySelector('#facebookManualPostDropzone');
  const input = document.querySelector('#facebookManualPostInput');
  const platform = document.querySelector('#facebookManualPostPlatform');
  const account = document.querySelector('#facebookManualPostAccount');
  if (!form || !dropzone || !input || !platform || !account || form.dataset.facebookManualBound === 'true') return;
  facebookManualPostState.mounted = true;
  form.dataset.facebookManualBound = 'true';
  form.addEventListener('submit', event => { event.preventDefault(); void saveFacebookManualPost(); });
  platform.addEventListener('change', async () => {
    if (platform.value === 'tiktok') await loadTikTokScheduleTargetOptions();
    facebookManualPostRenderAccounts();
  });
  account.addEventListener('change', facebookManualPostSyncDestination);
  input.addEventListener('change', () => { facebookManualPostAcceptFiles(input.files); input.value = ''; });
  dropzone.addEventListener('click', () => input.click());
  dropzone.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); input.click(); }
  });
  ['dragenter', 'dragover'].forEach(type => dropzone.addEventListener(type, event => {
    event.preventDefault();
    dropzone.classList.add('is-dragging');
  }));
  ['dragleave', 'drop'].forEach(type => dropzone.addEventListener(type, event => {
    event.preventDefault();
    dropzone.classList.remove('is-dragging');
  }));
  dropzone.addEventListener('drop', event => facebookManualPostAcceptFiles(event.dataTransfer?.files));
}

// [RULE: tiktok.quick-upload]
const tiktokQuickUploadState = window.__tiktokQuickUploadState || (window.__tiktokQuickUploadState = { jobs: new Map(), sequence: 0, editId: null });
if (!(tiktokQuickUploadState.jobs instanceof Map)) tiktokQuickUploadState.jobs = new Map();
if (!Number.isInteger(tiktokQuickUploadState.sequence)) tiktokQuickUploadState.sequence = 0;
const tiktokQuickVideoExtension = /\.(mp4|m4v|mov|webm|mkv|avi)$/i;

function tiktokQuickStatus(text, isError = false) {
  const target = document.querySelector('#tiktokQuickDropzoneStatus');
  if (!target) return;
  target.textContent = text;
  target.classList.toggle('is-error', isError);
}

function tiktokQuickIsFileDrag(event) {
  return Array.from(event.dataTransfer?.types || []).includes('Files');
}

function tiktokQuickSyncDropzoneViewport() {
  const zone = document.querySelector('#tiktokQuickDropzone');
  const area = document.querySelector('#tiktokQuickDropzoneArea');
  if (!zone || !area) return;
  const areaRect = area.getBoundingClientRect();
  const available = Math.max(0, window.innerHeight - Math.max(areaRect.top, 0) - 12);
  const height = Math.min(areaRect.height, available);
  zone.style.height = `${Math.round(height)}px`;
  zone.style.bottom = 'auto';
}

function tiktokQuickToggleDropzone(visible) {
  const zone = document.querySelector('#tiktokQuickDropzone');
  const normal = document.querySelector('#tiktokQuickNormalContent');
  if (zone) {
    tiktokQuickSyncDropzoneViewport();
    zone.hidden = !visible;
    zone.setAttribute('aria-hidden', String(!visible));
  }
  if (normal) normal.hidden = visible;
}

function tiktokQuickFileBase64(file) {
  if (typeof fileBase64 === 'function') return fileBase64(file);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function tiktokQuickScheduleTargetDate() {
  if (typeof scheduleCalendarState !== 'undefined' && scheduleCalendarState.selectedDay instanceof Date && !Number.isNaN(scheduleCalendarState.selectedDay.getTime())) {
    return new Date(scheduleCalendarState.selectedDay);
  }
  return new Date();
}

function tiktokQuickSchedulePlan(time, targetDate) {
  const match = /^(\d{2}):(\d{2})$/.exec(String(time || ''));
  if (!match) throw new Error('TikTok fixed publish time is unavailable');
  const now = new Date();
  const target = targetDate instanceof Date && !Number.isNaN(targetDate.getTime()) ? targetDate : now;
  const requestedAt = new Date(target.getFullYear(), target.getMonth(), target.getDate(), Number(match[1]), Number(match[2]), 0, 0);
  return { runAt: requestedAt.getTime(), needsManualTimeChange: requestedAt.getTime() <= now.getTime() };
}

function tiktokQuickUploadIsBlocked() {
  return !window.tiktokPostSettings;
}

function openTikTokQuickFilePicker() {
  if (tiktokQuickUploadIsBlocked()) return tiktokQuickShowUploadBlockedNotice();
  document.querySelector('#tiktokQuickInput')?.click();
}

function tiktokQuickUploadBlockReason() {
  return 'TikTok publish time is still loading…';
}

function tiktokQuickShowUploadBlockedNotice() {
  const notice = document.querySelector('#tiktokQuickUploadBlockedNotice');
  if (notice) { notice.textContent = tiktokQuickUploadBlockReason(); notice.hidden = false; }
  tiktokQuickToggleDropzone(false);
  tiktokQuickStatus(tiktokQuickUploadBlockReason(), true);
}

function tiktokQuickSyncUploadAvailability() {
  const zone = document.querySelector('#tiktokQuickDropzone');
  const input = document.querySelector('#tiktokQuickInput');
  const blocked = tiktokQuickUploadIsBlocked();
  const notice = document.querySelector('#tiktokQuickUploadBlockedNotice');
  if (zone) {
    zone.classList.toggle('is-disabled', blocked);
    zone.setAttribute('aria-disabled', String(blocked));
    zone.tabIndex = blocked ? -1 : 0;
  }
  if (input) input.disabled = blocked;
  if (notice) {
    notice.textContent = tiktokQuickUploadBlockReason();
    notice.hidden = !blocked || !window.tiktokPostSettings;
  }
  if (blocked) {
    zone?.classList.remove('is-dragging');
    tiktokQuickToggleDropzone(false);
  }
}

function tiktokQuickNextRunAt(time, targetDate) {
  return tiktokQuickSchedulePlan(time, targetDate).runAt;
}

async function tiktokQuickJson(response, fallback) {
  const raw = await response.text().catch(() => '');
  let result = {};
  try { result = raw ? JSON.parse(raw) : {}; } catch (_) {}
  if (response.status === 413) throw new Error(result.error || 'Video upload exceeds the server request limit. Choose a smaller video or increase PUBLISHER_MAX_VIDEO_MB.');
  if (!response.ok || result.success === false) throw new Error(result.error || fallback);
  return result;
}

async function tiktokQuickCaptionJob(body, idempotencyKey, scheduleId = null, quickUploadToken = '') {
  const queuedResponse = await fetch('/api/ai-caption/jobs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, idempotencyKey, scheduleId, quickUploadToken }),
  });
  const queued = await tiktokQuickJson(queuedResponse, 'Caption generation could not be queued');
  const jobId = String(queued.jobId || '').trim();
  if (!jobId) throw new Error('Caption generation did not return a job ID');
  const deadline = Date.now() + 20 * 60 * 1000;
  while (Date.now() < deadline) {
    const statusResponse = await fetch('/api/ai-caption/jobs/' + encodeURIComponent(jobId), { cache: 'no-store' });
    const job = await tiktokQuickJson(statusResponse, 'Caption job status could not be read');
    if (job.status === 'succeeded' && job.result) return job.result;
    if (job.status === 'failed') throw new Error(job.error || 'Caption generation failed');
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
  throw new Error('Caption generation exceeded the 20 minute wait limit; the Pending video card was kept for review');
}

const quickUploadCaptionRetryIds = window.__quickUploadCaptionRetryIds || (window.__quickUploadCaptionRetryIds = new Set());

function isQuickUploadCaptionRetrying(scheduleId) {
  return quickUploadCaptionRetryIds.has(String(scheduleId));
}

async function retryQuickUploadCaption(scheduleId) {
  const schedule = typeof schedCache !== 'undefined' ? schedCache.find(item => String(item.id) === String(scheduleId)) : null;
  const snapshot = schedule?.snapshot;
  const quickUploadPending = snapshot?.extra?.quickUpload === true && snapshot.extra.quickUploadPending === true;
  const error = String(schedule?.error || snapshot?.error || snapshot?.extra?.quickUploadError || '').trim();
  if (!schedule || !quickUploadPending || !error) {
    return showToast('Only a failed quick-upload caption can be retried', 'err');
  }
  if (isQuickUploadCaptionRetrying(scheduleId)) return;
  const reference = Array.isArray(snapshot.images) ? String(snapshot.images[0] || '').trim() : '';
  const platform = snapshot.extra.quickUploadPlatform === 'facebook' ? 'facebook' : 'tiktok';
  const quickUploadToken = String(snapshot.extra.quickUploadToken || '').trim();
  if (!reference || !quickUploadToken) return showToast('This failed card is missing its video retry information', 'err');
  quickUploadCaptionRetryIds.add(String(scheduleId));
  if (typeof renderSchedules === 'function') renderSchedules();
  showToast('Regenerating caption…', 'ok');
  try {
    await tiktokQuickCaptionJob(
      { media: [{ reference }], platforms: [platform], autoActor: true },
      `quick-caption-retry-${scheduleId}-${Date.now()}`,
      Number(scheduleId),
      quickUploadToken,
    );
    showToast('Caption regenerated', 'ok');
    if (typeof loadSchedules === 'function') await loadSchedules();
  } catch (error) {
    if (typeof loadSchedules === 'function') await loadSchedules().catch(() => {});
    showToast(error.message || 'Caption retry failed', 'err');
  } finally {
    quickUploadCaptionRetryIds.delete(String(scheduleId));
    if (typeof renderSchedules === 'function') renderSchedules();
  }
}

function removeFailedQuickUpload(scheduleId) {
  const schedule = typeof schedCache !== 'undefined' ? schedCache.find(item => String(item.id) === String(scheduleId)) : null;
  const snapshot = schedule?.snapshot;
  const quickUploadPending = snapshot?.extra?.quickUpload === true && snapshot.extra.quickUploadPending === true;
  const error = String(schedule?.error || snapshot?.error || snapshot?.extra?.quickUploadError || '').trim();
  if (!schedule || !quickUploadPending || !error) {
    return showToast('Only a failed quick-upload card can be removed', 'err');
  }
  showConfirm({
    icon: 'trash',
    title: 'Remove failed card?',
    msg: 'This removes the Schedule card. The uploaded video remains in local storage.',
    yesText: 'Remove',
    yesBg: '#d9534f',
    onYes: async () => {
      try {
        const response = await fetch('/schedules/delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: scheduleId }),
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || !result.success) throw new Error(result.error || 'Failed card could not be removed');
        showToast('Failed card removed', 'ok');
        if (typeof loadSchedules === 'function') await loadSchedules();
      } catch (error) {
        showToast(error.message || 'Failed card could not be removed', 'err');
      }
    },
  });
}

window.isQuickUploadCaptionRetrying = isQuickUploadCaptionRetrying;
window.retryQuickUploadCaption = retryQuickUploadCaption;
window.removeFailedQuickUpload = removeFailedQuickUpload;

function tiktokQuickNextPlaceholderId() {
  tiktokQuickUploadState.sequence += 1;
  return -(Date.now() * 100 + tiktokQuickUploadState.sequence);
}

function createQuickUploadPlaceholder(file, platform = 'tiktok') {
  const id = tiktokQuickNextPlaceholderId();
  const token = 'quick-' + Date.now() + '-' + tiktokQuickUploadState.sequence;
  const targetDate = tiktokQuickScheduleTargetDate();
  const facebook = platform === 'facebook';
  const settings = tiktokPostSettingsValue();
  let runAt = Date.now() + 3600000;
  let needsManualTimeChange = false;
  try {
    const plan = tiktokQuickSchedulePlan(facebook ? settings.facebookScheduleTime : settings.time, targetDate);
    runAt = plan.runAt;
    needsManualTimeChange = plan.needsManualTimeChange;
  } catch (_) {}
  const schedule = {
    id,
    draftId: null,
    runAt,
    waitSec: 60,
    status: 'pending',
    error: '',
    snapshot: {
      id: null,
      name: String(file.name || (facebook ? 'Facebook video' : 'TikTok video')).slice(0, 100),
      account: facebook ? (settings.facebookAccount || null) : null,
      message: '',
      messageHtml: '',
      images: [],
      groups: facebook ? (settings.facebookGroups || []).filter(group => (settings.facebookGroupIds || []).map(String).includes(String(group.id))) : [],
      mode: facebook ? 'group' : 'social',
      ...(facebook ? {} : { platforms: ['tiktok'], accountBindings: { tiktok: 'tiktok-chrome' } }),
      extra: { quickUpload: true, quickUploadPending: true, quickUploadPlatform: platform, quickUploadNeedsManualTimeChange: needsManualTimeChange, quickUploadToken: token, ...(facebook ? {} : { platforms: ['tiktok'], accountBindings: { tiktok: 'tiktok-chrome' } }) },
    },
  };
  tiktokQuickUploadState.jobs.set(String(id), { file, token, targetDate, platform });
  if (typeof window.addTikTokQuickPlaceholder === 'function') window.addTikTokQuickPlaceholder(schedule);
  return { id, token, targetDate };
}

function tiktokQuickCreatePlaceholder(file) {
  return createQuickUploadPlaceholder(file, 'tiktok');
}

function facebookQuickCreatePlaceholder(file) {
  return createQuickUploadPlaceholder(file, 'facebook');
}

function tiktokQuickRefreshBusyState() {
  document.querySelector('#tiktokQuickDropzone')?.classList.toggle('is-busy', tiktokQuickUploadState.jobs.size > 0);
}

async function createPlatformQuickSchedule(file, placeholder, platform) {
  const jobKey = String(placeholder.id);
  const facebook = platform === 'facebook';
  let persistedScheduleId = null;
  const status = text => { if (!facebook) tiktokQuickStatus(text); };
  status('Processing ' + tiktokQuickUploadState.jobs.size + ' video' + (tiktokQuickUploadState.jobs.size === 1 ? '' : 's') + ' in the background…');
  tiktokQuickRefreshBusyState();
  status('Uploading video…');
  try {
    const dataBase64 = await tiktokQuickFileBase64(file);
    const uploadResponse = await fetch('/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: file.name, dataBase64, folder: 'video' }),
    });
    const upload = await tiktokQuickJson(uploadResponse, 'Video upload failed');
    const settings = await loadTikTokPostSettings();
    const schedulePlan = tiktokQuickSchedulePlan(facebook ? settings.facebookScheduleTime : settings.time, placeholder.targetDate);
    const runAt = schedulePlan.runAt;
    status('Saving Pending video…');
    const scheduleResponse = await fetch('/schedules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        runAt,
        waitSec: 60,
        snapshot: {
          id: null,
          name: String(file.name || (facebook ? 'Facebook video' : 'TikTok video')).slice(0, 100),
          account: facebook ? settings.facebookAccount : null,
          message: '',
          messageHtml: '',
          images: [upload.savedAs],
          groups: facebook ? (settings.facebookGroups || []).filter(group => (settings.facebookGroupIds || []).map(String).includes(String(group.id))) : [],
          mode: facebook ? 'group' : 'social',
          ...(facebook ? {} : { platforms: ['tiktok'], accountBindings: { tiktok: 'tiktok-chrome' } }),
          extra: {
            quickUpload: true,
            quickUploadPending: true,
            quickUploadPlatform: platform,
            quickUploadNeedsManualTimeChange: schedulePlan.needsManualTimeChange,
            quickUploadToken: placeholder.token,
            ...(facebook ? {} : { platforms: ['tiktok'], accountBindings: { tiktok: 'tiktok-chrome' } }),
          },
        },
      }),
    });
    const scheduled = await tiktokQuickJson(scheduleResponse, 'Schedule creation failed');
    persistedScheduleId = Number(scheduled.id);
    if (!Number.isSafeInteger(persistedScheduleId) || persistedScheduleId <= 0) throw new Error('Schedule creation did not return a valid ID');
    if (typeof window.removeTikTokQuickPlaceholder === 'function') window.removeTikTokQuickPlaceholder(placeholder.id);
    if (typeof loadSchedules === 'function') await loadSchedules();
    status('Generating title, script and caption…');
    await tiktokQuickCaptionJob(
      { media: [{ reference: upload.savedAs }], platforms: [platform], autoActor: true },
      `quick-upload-${placeholder.id}-${upload.savedAs}`,
      persistedScheduleId,
      placeholder.token,
    );
    if (typeof loadSchedules === 'function') await loadSchedules();
    showToast(schedulePlan.needsManualTimeChange
      ? 'Video uploaded; change the time to publish'
      : `Video uploaded and ${facebook ? 'Facebook' : 'TikTok'} schedule added`, 'ok');
  } catch (error) {
    if (persistedScheduleId && typeof loadSchedules === 'function') {
      await loadSchedules().catch(() => {});
    } else if (typeof window.updateTikTokQuickPlaceholder === 'function') {
      window.updateTikTokQuickPlaceholder(placeholder.id, {
        error: error.message || 'Quick upload failed',
        snapshot: { extra: { quickUploadPending: true } },
      });
    }
    tiktokQuickStatus(error.message || 'Quick upload failed', true);
    showToast(error.message || 'Quick upload failed', 'error');
  } finally {
    tiktokQuickUploadState.jobs.delete(jobKey);
    tiktokQuickRefreshBusyState();
  }
}

function createTikTokQuickSchedule(file, placeholder) {
  return createPlatformQuickSchedule(file, placeholder, 'tiktok');
}

function createFacebookQuickSchedule(file, placeholder) {
  return createPlatformQuickSchedule(file, placeholder, 'facebook');
}

function tiktokQuickAcceptFiles(files, platform = 'tiktok') {
  if (tiktokQuickUploadIsBlocked()) return tiktokQuickShowUploadBlockedNotice();
  const selected = Array.from(files || []);
  const videos = selected.filter(file => tiktokQuickVideoExtension.test(file.name));
  if (!videos.length) return tiktokQuickStatus('Only MP4, M4V, MOV, WEBM, MKV or AVI videos are supported', true);
  if (videos.length !== selected.length) tiktokQuickStatus('Skipped unsupported files; valid videos are running in the background', true);
  const platforms = platform === 'both' ? ['tiktok', 'facebook'] : [platform === 'facebook' ? 'facebook' : 'tiktok'];
  videos.forEach(file => platforms.forEach(targetPlatform => {
    const facebook = targetPlatform === 'facebook';
    const placeholder = facebook ? facebookQuickCreatePlaceholder(file) : tiktokQuickCreatePlaceholder(file);
    void (facebook ? createFacebookQuickSchedule(file, placeholder) : createTikTokQuickSchedule(file, placeholder));
  }));
  tiktokQuickToggleDropzone(false);
}

// [RULE: tiktok.quick-upload]
function mountTikTokQuickDropzone() {
  const zone = document.querySelector('#tiktokQuickDropzone');
  const input = document.querySelector('#tiktokQuickInput');
  const facebookInput = document.querySelector('#facebookQuickInput');
  const area = document.querySelector('#tiktokQuickDropzoneArea');
  if (!zone || !input || !area) return;
  if (zone.dataset.mounted === 'true') { tiktokQuickSyncUploadAvailability(); tiktokQuickSyncDropzoneViewport(); return; }
  zone.dataset.mounted = 'true';
  if (!window.__tiktokQuickDropzoneViewportBound) {
    window.__tiktokQuickDropzoneViewportBound = true;
    window.addEventListener('resize', tiktokQuickSyncDropzoneViewport);
    window.addEventListener('scroll', tiktokQuickSyncDropzoneViewport, { passive: true });
  }
  tiktokQuickToggleDropzone(false);
  const setActiveTarget = event => {
    const target = event.target?.closest('[data-quick-upload-platform]');
    zone.querySelectorAll('[data-quick-upload-platform].is-active').forEach(item => item.classList.remove('is-active'));
    target?.classList.add('is-active');
  };
  zone.addEventListener('click', event => { if (event.target !== input && event.target !== facebookInput) { if (tiktokQuickUploadIsBlocked()) return tiktokQuickShowUploadBlockedNotice(); input.click(); } });
  zone.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); if (tiktokQuickUploadIsBlocked()) return tiktokQuickShowUploadBlockedNotice(); input.click(); } });
  input.addEventListener('change', () => { tiktokQuickAcceptFiles(input.files, 'tiktok'); input.value = ''; });
  let dragDepth = 0;
  area.addEventListener('dragenter', event => {
    if (!tiktokQuickIsFileDrag(event)) return;
    if (tiktokQuickUploadIsBlocked()) return tiktokQuickShowUploadBlockedNotice();
    event.preventDefault();
    dragDepth += 1;
    tiktokQuickToggleDropzone(true);
    setActiveTarget(event);
    zone.classList.add('is-dragging');
  });
  area.addEventListener('dragover', event => {
    if (!tiktokQuickIsFileDrag(event)) return;
    if (tiktokQuickUploadIsBlocked()) return tiktokQuickShowUploadBlockedNotice();
    event.preventDefault();
    tiktokQuickToggleDropzone(true);
    setActiveTarget(event);
    zone.classList.add('is-dragging');
  });
  area.addEventListener('dragleave', event => {
    if (!tiktokQuickIsFileDrag(event)) return;
    event.preventDefault();
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth && tiktokQuickUploadState.jobs.size === 0) {
      zone.classList.remove('is-dragging');
      zone.querySelectorAll('[data-quick-upload-platform].is-active').forEach(item => item.classList.remove('is-active'));
      tiktokQuickToggleDropzone(false);
    }
  });
  area.addEventListener('drop', event => {
    if (!tiktokQuickIsFileDrag(event)) return;
    event.preventDefault();
    if (tiktokQuickUploadIsBlocked()) return tiktokQuickShowUploadBlockedNotice();
    dragDepth = 0;
    const platform = event.target?.closest('[data-quick-upload-platform]')?.dataset?.quickUploadPlatform || '';
    zone.classList.remove('is-dragging');
    zone.querySelectorAll('[data-quick-upload-platform].is-active').forEach(item => item.classList.remove('is-active'));
    if (platform) tiktokQuickAcceptFiles(event.dataTransfer?.files, platform);
    else tiktokQuickToggleDropzone(false);
  });
  tiktokQuickSyncUploadAvailability();
  tiktokQuickSyncDropzoneViewport();
}

function facebookQuickUploadIsBlocked() {
  return !window.tiktokPostSettings;
}

function openFacebookQuickFilePicker() {
  if (facebookQuickUploadIsBlocked()) {
    showToast('Facebook settings are still loading', 'error');
    return;
  }
  document.querySelector('#facebookQuickInput')?.click();
}

function mountFacebookQuickInput() {
  const input = document.querySelector('#facebookQuickInput');
  if (!input || input.dataset.mounted === 'true') return;
  input.dataset.mounted = 'true';
  input.addEventListener('change', () => {
    if (facebookQuickUploadIsBlocked()) {
      input.value = '';
      return showToast('Facebook settings are still loading', 'error');
    }
    tiktokQuickAcceptFiles(input.files, 'facebook');
    input.value = '';
  });
}

function tiktokScheduleMediaUrl(reference) {
  return '/images/' + String(reference || '').split('/').map(encodeURIComponent).join('/');
}

// [RULE: tiktok.pending-detail]
const tiktokScheduleTargetState = window.__tiktokScheduleTargetState || (window.__tiktokScheduleTargetState = { loaded: false, loading: null, socialWindows: [], facebookAccounts: [] });

function tiktokScheduleTargetPlatform(snapshot) {
  return snapshot?.mode === 'group' && snapshot?.extra?.quickUploadPlatform === 'facebook' ? 'facebook' : 'tiktok';
}

function tiktokScheduleTargetValue(snapshot, platform) {
  if (platform === 'facebook') return String(snapshot?.account?.id || '');
  return String(snapshot?.accountBindings?.tiktok || snapshot?.extra?.accountBindings?.tiktok || 'tiktok-chrome');
}

async function loadTikTokScheduleTargetOptions() {
  if (tiktokScheduleTargetState.loaded) return tiktokScheduleTargetState;
  if (tiktokScheduleTargetState.loading) return tiktokScheduleTargetState.loading;
  tiktokScheduleTargetState.loading = Promise.all([
    fetch('/social-windows').then(response => response.json()),
    fetch('/accounts').then(response => response.json()),
  ]).then(([socialResult, facebookAccounts]) => {
    tiktokScheduleTargetState.socialWindows = Array.isArray(socialResult?.windows) ? socialResult.windows : [];
    tiktokScheduleTargetState.facebookAccounts = Array.isArray(facebookAccounts) ? facebookAccounts : [];
    tiktokScheduleTargetState.loaded = true;
    return tiktokScheduleTargetState;
  }).finally(() => { tiktokScheduleTargetState.loading = null; });
  return tiktokScheduleTargetState.loading;
}

function renderTikTokScheduleTargetAccounts(platform, selectedValue, editable) {
  const select = document.querySelector('#tiktokScheduleEditAccount');
  if (!select) return;
  const source = platform === 'facebook'
    ? tiktokScheduleTargetState.facebookAccounts
    : tiktokScheduleTargetState.socialWindows.filter(item => item.platform === 'tiktok' && item.enabled && item.valid);
  const options = source.map(item => {
    const value = platform === 'facebook' ? String(item.id || '') : String(item.key || '');
    const label = platform === 'facebook'
      ? String(item.fbName || item.name || item.email || item.id || '')
      : String(item.label || item.key || 'TikTok Profile Window');
    return value ? { value, label } : null;
  }).filter(Boolean);
  select.replaceChildren();
  if (!options.length) {
    const option = document.createElement('option');
    option.value = '';
    option.textContent = platform === 'facebook' ? tiktokPostText('noFacebookAccount') : tiktokPostText('noTikTokWindow');
    select.appendChild(option);
  } else {
    options.forEach(item => {
      const option = document.createElement('option');
      option.value = item.value;
      option.textContent = item.label;
      select.appendChild(option);
    });
  }
  const wanted = String(selectedValue || '');
  if (wanted && options.some(item => item.value === wanted)) select.value = wanted;
  else if (options.length) select.value = options[0].value;
  select.disabled = !editable || !options.length;
}

function syncTikTokScheduleEditorTargetView() {
  const modal = document.querySelector('#tiktokScheduleEditModal');
  const platformSelect = document.querySelector('#tiktokScheduleEditPlatform');
  const accountSelect = document.querySelector('#tiktokScheduleEditAccount');
  const schedule = modal?.__tiktokSchedule;
  if (!modal || !platformSelect || !accountSelect || !schedule) return;
  const platform = platformSelect.value === 'facebook' ? 'facebook' : 'tiktok';
  const isFacebook = platform === 'facebook';
  const editable = modal.dataset.editable === 'true';
  const groupNames = modal.__tiktokGroupNames || [];
  const destinationRow = document.querySelector('#tiktokScheduleEditDestinationRow');
  const destinationTarget = document.querySelector('#tiktokScheduleEditDestination');
  const groupsRow = document.querySelector('#tiktokScheduleEditGroupsRow');
  const groupsTarget = document.querySelector('#tiktokScheduleEditGroups');
  const title = document.querySelector('#tiktokScheduleEditTitle');
  const meta = document.querySelector('#tiktokScheduleEditMeta');
  if (destinationRow) destinationRow.hidden = !isFacebook;
  if (destinationTarget) destinationTarget.textContent = isFacebook ? (groupNames.length > 1 ? `${groupNames.length} groups` : (groupNames[0] || 'Personal profile')) : '';
  if (groupsRow) groupsRow.hidden = !isFacebook || !groupNames.length;
  if (groupsTarget) {
    groupsTarget.replaceChildren();
    if (groupNames.length) {
      const list = document.createElement('ul');
      groupNames.forEach(groupName => { const item = document.createElement('li'); item.textContent = groupName; list.appendChild(item); });
      groupsTarget.appendChild(list);
    }
  }
  if (title) title.textContent = `Edit ${isFacebook ? 'Facebook' : 'TikTok'} Pending post`;
  if (meta) meta.textContent = `${isFacebook ? 'Facebook Group post' : 'TikTok post'} · Schedule #${schedule.id} · ${new Date(schedule.runAt).toLocaleString()}`;
  platformSelect.disabled = !editable;
}

function openTikTokScheduleEditor(scheduleId) {
  const schedule = typeof schedCache !== 'undefined' ? schedCache.find(item => String(item.id) === String(scheduleId)) : null;
  const modal = document.querySelector('#tiktokScheduleEditModal');
  const snapshot = schedule?.snapshot || {};
  const isFacebook = snapshot.mode === 'group' && snapshot.extra?.quickUpload === true && snapshot.extra?.quickUploadPlatform === 'facebook';
  const isTikTok = snapshot.mode === 'social' && Array.isArray(snapshot.platforms) && snapshot.platforms.includes('tiktok');
  if (!schedule || (!isTikTok && !isFacebook) || !modal) return;
  const editable = schedule.status === 'pending';
  tiktokQuickUploadState.editId = editable ? schedule.id : null;
  const name = document.querySelector('#tiktokScheduleEditName');
  const message = document.querySelector('#tiktokScheduleEditMessage');
  const save = document.querySelector('#tiktokScheduleEditSave');
  const timeButton = document.querySelector('#tiktokScheduleEditTime');
  const postNowButton = document.querySelector('#tiktokScheduleEditPostNow');
  const details = document.querySelector('#tiktokScheduleEditDetails');
  const failureLog = document.querySelector('#tiktokScheduleFailureLog');
  const platformSelect = document.querySelector('#tiktokScheduleEditPlatform');
  const accountTarget = document.querySelector('#tiktokScheduleEditAccount');
  const accountData = schedule.currentAccount || snapshot.account || null;
  const groupNames = (Array.isArray(snapshot.groups) ? snapshot.groups : [])
    .map(group => typeof group === 'object' ? (group.name || group.groupName || group.gid || group.url || '') : String(group || ''))
    .map(value => String(value).trim())
    .filter(Boolean);
  const targetPlatform = tiktokScheduleTargetPlatform(snapshot);
  const targetValue = tiktokScheduleTargetValue(snapshot, targetPlatform) || (targetPlatform === 'facebook' ? String(accountData?.id || '') : 'tiktok-chrome');
  modal.__tiktokSchedule = schedule;
  modal.__tiktokGroupNames = groupNames;
  modal.dataset.editable = String(editable);
  name.value = String(snapshot.name || '');
  message.value = String(snapshot.message || '');
  name.readOnly = !editable;
  message.readOnly = !editable;
  name.tabIndex = editable ? 0 : -1;
  message.tabIndex = editable ? 0 : -1;
  name.classList.toggle('is-readonly', !editable);
  message.classList.toggle('is-readonly', !editable);
  save.hidden = !editable;
  if (timeButton) timeButton.hidden = !editable;
  if (postNowButton) { postNowButton.hidden = !editable; postNowButton.disabled = false; }
  if (details) details.hidden = false;
  if (failureLog) {
    failureLog.dataset.scheduleId = String(schedule.id);
    if (typeof window.loadScheduleFailureLog === 'function') window.loadScheduleFailureLog(failureLog, schedule);
  }
  if (platformSelect) platformSelect.value = targetPlatform;
  renderTikTokScheduleTargetAccounts(targetPlatform, targetValue, editable);
  if (platformSelect?.dataset.bound !== 'true') {
    platformSelect.addEventListener('change', () => {
      renderTikTokScheduleTargetAccounts(platformSelect.value, '', modal.dataset.editable === 'true');
      syncTikTokScheduleEditorTargetView();
    });
    platformSelect.dataset.bound = 'true';
  }
  if (accountTarget?.dataset.bound !== 'true') {
    accountTarget.addEventListener('change', syncTikTokScheduleEditorTargetView);
    accountTarget.dataset.bound = 'true';
  }
  syncTikTokScheduleEditorTargetView();
  modal.dataset.scheduleId = String(schedule.id);
  if (typeof window.autoGrowTextarea === 'function') window.autoGrowTextarea(message);
  document.querySelector('#tiktokScheduleEditTitle').textContent = `Edit ${isFacebook ? 'Facebook' : 'TikTok'} Pending post`;
  document.querySelector('#tiktokScheduleEditMeta').textContent = `${isFacebook ? 'Facebook Group post' : 'TikTok post'} · Schedule #${schedule.id} · ${new Date(schedule.runAt).toLocaleString()}`;
  document.querySelector('#tiktokScheduleEditHelp').textContent = editable
    ? tiktokPostText('pendingHelp')
    : tiktokPostText('pendingReadOnlyHelp');
  const media = document.querySelector('#tiktokScheduleEditMedia');
  const reference = Array.isArray(snapshot.images) ? snapshot.images[0] : '';
  media.innerHTML = reference && tiktokQuickVideoExtension.test(String(reference))
    ? `<video src="${tiktokScheduleMediaUrl(reference)}" controls preload="metadata" aria-label="${targetPlatform === 'facebook' ? 'Facebook' : 'TikTok'} scheduled video"></video>`
    : '<span>No video preview</span>';
  modal.hidden = false;
  modal.querySelector('.tiktok-schedule-edit-grid > div:nth-child(2)')?.focus({ preventScroll: true });
  void loadTikTokScheduleTargetOptions().then(() => {
    if (modal.dataset.scheduleId !== String(schedule.id)) return;
    renderTikTokScheduleTargetAccounts(platformSelect?.value || targetPlatform, accountTarget?.value || targetValue, editable);
    syncTikTokScheduleEditorTargetView();
  }).catch(() => {});
}

function closeTikTokScheduleEditor() {
  const modal = document.querySelector('#tiktokScheduleEditModal');
  modal?.querySelectorAll('video').forEach(video => { video.pause(); video.removeAttribute('src'); video.load(); });
  if (modal) modal.hidden = true;
  modal?.removeAttribute('data-schedule-id');
  if (modal) { delete modal.__tiktokSchedule; delete modal.__tiktokGroupNames; }
  tiktokQuickUploadState.editId = null;
}

async function changeTikTokScheduleTimeFromDetail() {
  const modal = document.querySelector('#tiktokScheduleEditModal');
  const id = modal?.dataset.scheduleId;
  if (!id) return;
  const saved = await saveTikTokScheduleEditor();
  if (saved !== true) return;
  openRescheduleModal(id);
}

// [RULE: schedule.pending-post-now]
async function postTikTokScheduleNowFromDetail() {
  const modal = document.querySelector('#tiktokScheduleEditModal');
  const id = modal?.dataset.scheduleId;
  const button = document.querySelector('#tiktokScheduleEditPostNow');
  if (!id) return;
  if (button) button.disabled = true;
  button?.classList.add('is-saving');
  try {
    const saved = await saveTikTokScheduleEditor();
    if (saved !== true) return;
    const response = await fetch('/schedules/post-now', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    });
    await tiktokQuickJson(response, 'Unable to start post now');
    closeTikTokScheduleEditor();
    if (typeof loadSchedules === 'function') await loadSchedules();
    showToast('Post now queued', 'ok');
  } catch (error) {
    showToast(error.message || 'Unable to start post now', 'error');
  } finally {
    button?.classList.remove('is-saving');
    if (button) button.disabled = false;
  }
}

async function saveTikTokScheduleEditor() {
  const id = tiktokQuickUploadState.editId;
  const name = String(document.querySelector('#tiktokScheduleEditName')?.value || '').trim();
  const message = String(document.querySelector('#tiktokScheduleEditMessage')?.value || '').trim();
  const platform = document.querySelector('#tiktokScheduleEditPlatform')?.value === 'facebook' ? 'facebook' : 'tiktok';
  const account = String(document.querySelector('#tiktokScheduleEditAccount')?.value || '').trim();
  const button = document.querySelector('#tiktokScheduleEditSave');
  if (!id) return false;
  if (!name) { showToast('Title is required', 'error'); return false; }
  if (!message) { showToast('Caption is required', 'error'); return false; }
  button?.classList.add('is-saving');
  if (button) button.disabled = true;
  try {
    const response = await fetch('/schedules/update-content', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, title: name, message, platform, ...(platform === 'facebook' ? { accountId: account } : { accountKey: account }) }),
    });
    await tiktokQuickJson(response, 'Unable to save schedule content');
    closeTikTokScheduleEditor();
    if (typeof loadSchedules === 'function') await loadSchedules();
    showToast(tiktokPostText('pendingUpdated'), 'ok');
    return true;
  } catch (error) {
    showToast(error.message || 'Unable to save schedule content', 'error');
    return false;
  } finally {
    button?.classList.remove('is-saving');
    if (button) button.disabled = false;
  }
}

function tiktokFieldValue(selector, fallback = '') {
  return document.querySelector(selector)?.value ?? fallback;
}

function tiktokNumberValue(selector, fallback) {
  const element = document.querySelector(selector);
  if (!element) return fallback;
  const value = Number(element.value);
  return Number.isFinite(value) ? value : fallback;
}

function collectTikTokCaptionProfile() {
  const current = { ...tiktokCaptionProfileValue() };
  const modelListValue = (selector, fallback) => {
    const field = document.querySelector(selector);
    return field ? field.value.split(',').map(value => value.trim()).filter(Boolean) : fallback;
  };
  return {
    ...current,
    videoEvidenceProvider: tiktokFieldValue('#tiktokVideoProvider', current.videoEvidenceProvider),
    captionProvider: tiktokFieldValue('#tiktokCaptionProvider', current.captionProvider),
    videoEvidenceModel: tiktokFieldValue('#tiktokVideoModel', current.videoEvidenceModel),
    captionModel: tiktokFieldValue('#tiktokCaptionModel', current.captionModel),
    videoEvidenceCredentialRef: tiktokFieldValue('#tiktokVideoCredentialRef', current.videoEvidenceCredentialRef),
    captionCredentialRef: tiktokFieldValue('#tiktokCaptionCredentialRef', current.captionCredentialRef),
    videoEvidenceFallbackModels: modelListValue('#tiktokVideoFallbackModels', current.videoEvidenceFallbackModels),
    captionFallbackModels: modelListValue('#tiktokCaptionFallbackModels', current.captionFallbackModels),
    captionRecipe: tiktokFieldValue('#tiktokCaptionRecipe', current.captionRecipe),
    autoActor: document.querySelector('#tiktokAutoActor') ? document.querySelector('#tiktokAutoActor').checked === true : current.autoActor,
    faceMaxFrames: tiktokNumberValue('#tiktokFaceMaxFrames', current.faceMaxFrames),
    faceThreshold: tiktokNumberValue('#tiktokFaceThreshold', current.faceThreshold),
    videoAnalysisTemperature: tiktokNumberValue('#tiktokVideoTemperature', current.videoAnalysisTemperature),
    captionTemperature: tiktokNumberValue('#tiktokCaptionTemperature', current.captionTemperature),
    captionMaxOutputTokens: tiktokNumberValue('#tiktokCaptionMaxOutputTokens', current.captionMaxOutputTokens),
    retryCount: tiktokNumberValue('#tiktokRetryCount', current.retryCount),
    filePollingLimit: tiktokNumberValue('#tiktokFilePollingLimit', current.filePollingLimit),
    filePollingIntervalSeconds: tiktokNumberValue('#tiktokFilePollingIntervalSeconds', current.filePollingIntervalSeconds),
    localAsrLanguage: tiktokFieldValue('#tiktokLocalAsrLanguage', current.localAsrLanguage),
    ocrLanguage: tiktokFieldValue('#tiktokOcrLanguage', current.ocrLanguage),
    localWhisperModel: tiktokFieldValue('#tiktokLocalWhisperModel', current.localWhisperModel),
    whisperQueueSeconds: tiktokNumberValue('#tiktokWhisperQueueSeconds', current.whisperQueueSeconds),
  };
}

function collectFacebookGroupIds() {
  return [...document.querySelectorAll('[data-facebook-group-id]:checked')]
    .map(input => String(input.dataset.facebookGroupId || '').trim())
    .filter(Boolean);
}

function setTikTokSettingsStatus(message, error = false) {
  const target = document.querySelector('#tiktokSettingsStatus');
  if (!target) return;
  target.textContent = message;
  target.classList.toggle('is-error', error);
}

function scheduleTikTokSettingsAutoSave() {
  clearTimeout(window.tiktokAutoSaveTimer);
  window.tiktokAutoSaveTimer = setTimeout(() => saveTikTokPostSettings({ auto: true }), 700);
}

function bindTikTokSettingsAutoSave() {
  const form = document.querySelector('#tiktokCaptionSettingsForm');
  if (!form || form.dataset.tiktokAutoSaveBound === 'true') return;
  if (form.tagName === 'FORM') form.addEventListener('submit', event => event.preventDefault());
  form.querySelectorAll('input, textarea, select').forEach(field => {
    if (field.id === 'captionTagValue' || field.type === 'file' || field.readOnly) return;
    field.addEventListener('input', scheduleTikTokSettingsAutoSave);
    field.addEventListener('change', scheduleTikTokSettingsAutoSave);
  });
  form.dataset.tiktokAutoSaveBound = 'true';
}

function testTikTokCaptionSettings() {
  const profile = collectTikTokCaptionProfile();
  const issues = [];
  const recipe = parseTikTokCaptionRecipe(profile.captionRecipe);
  if (!recipe.valid) issues.push(recipe.error);
  setTikTokSettingsStatus(issues.length ? issues.join(' ') : 'Local configuration checks passed. Save settings before running a provider test.', issues.length > 0);
}

function testTikTokProviderConnection() {
  const profile = collectTikTokCaptionProfile();
  const catalog = tiktokPostSettingsValue().providerCatalog || [];
  const video = catalog.find(item => item.id === profile.videoEvidenceProvider);
  const caption = catalog.find(item => item.id === profile.captionProvider);
  const status = document.querySelector('#tiktokTestProviderStatus');
  const supported = video?.id === 'gemini' && caption?.id === 'gemini';
  const message = video && caption ? `${video.label} → ${caption.label} · ${profile.videoEvidenceModel} / ${profile.captionModel}${supported ? '' : ' · adapter unavailable'}` : 'Provider capability information is unavailable.';
  if (status) status.textContent = message;
  setTikTokSettingsStatus(message, !video || !caption || !supported);
}

async function testTikTokCaptionGeneration() {
  const file = document.querySelector('#tiktokTestVideoInput')?.files?.[0];
  if (!file) return setTikTokSettingsStatus('Choose a test video first.', true);
  const resultStatus = document.querySelector('#tiktokTestResultStatus');
  const transcript = document.querySelector('#tiktokTestTranscriptPreview');
  const captionPreview = document.querySelector('#tiktokTestCaptionPreview');
  if (resultStatus) resultStatus.textContent = 'Uploading test video and generating caption…';
  try {
    const dataBase64 = await tiktokQuickFileBase64(file);
    const uploadResponse = await fetch('/upload', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: file.name, dataBase64, folder: 'tmp' }) });
    const upload = await tiktokQuickJson(uploadResponse, 'Test video upload failed');
    const response = await fetch('/api/ai-caption', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ media: [{ reference: upload.savedAs }], platforms: ['tiktok'], autoActor: true }) });
    const result = await tiktokQuickJson(response, 'Test caption generation failed');
    if (!response.ok || result.success === false) throw new Error(result.error || 'Test caption generation failed');
    if (transcript) transcript.value = String(result.script || '').trim();
    if (captionPreview) captionPreview.value = String(result.caption || '').trim();
    if (resultStatus) resultStatus.textContent = `Provider: ${result.provider || tiktokCaptionProfileValue().captionProvider} · Model: ${result.model || tiktokCaptionProfileValue().captionModel} · fallbackUsed: ${result.fallbackUsed === true}`;
  } catch (error) {
    if (resultStatus) resultStatus.textContent = error.message || 'Test caption generation failed.';
    setTikTokSettingsStatus(error.message || 'Test caption generation failed.', true);
  }
}

async function saveTikTokPostSettings({ auto = false } = {}) {
  const time = document.querySelector('#tiktokScheduleTime')?.value || '';
  const facebookScheduleTime = document.querySelector('#facebookScheduleTime')?.value || tiktokPostSettingsValue().facebookScheduleTime || '';
  const facebookAccountId = document.querySelector('#facebookQuickUploadAccount')?.value || tiktokPostSettingsValue().facebookAccountId || '';
  const facebookGroupIds = collectFacebookGroupIds();
  const skipContentCheckLite = document.querySelector('#tiktokSkipContentCheckLite')?.checked === true;
  const contentCheckWaitSec = Number(document.querySelector('#tiktokContentCheckWaitSec')?.value);
  if (!/^\d{2}:\d{2}$/.test(time)) { if (auto) setTikTokSettingsStatus('Choose a valid fixed publish time', true); else showToast('Choose a valid fixed publish time', 'error'); return false; }
  if (!/^\d{2}:\d{2}$/.test(facebookScheduleTime)) { if (auto) setTikTokSettingsStatus('Choose a valid Facebook fixed publish time', true); else showToast('Choose a valid Facebook fixed publish time', 'error'); return false; }
  if (!Number.isSafeInteger(contentCheckWaitSec) || contentCheckWaitSec < 10 || contentCheckWaitSec > 1800) { if (auto) setTikTokSettingsStatus('Wait limit must be between 10 and 1800 seconds', true); else showToast('Wait limit must be between 10 and 1800 seconds', 'error'); return false; }
  const captionProfile = collectTikTokCaptionProfile();
  const recipe = parseTikTokCaptionRecipe(captionProfile.captionRecipe);
  if (!recipe.valid) { setTikTokSettingsStatus(recipe.error, true); return false; }
  if (auto) setTikTokSettingsStatus(tiktokPostText('autoSaving'));
  try {
    const response = await fetch('/settings/tiktok-post', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ time, facebookScheduleTime, facebookAccountId, facebookGroupIds, skipContentCheckLite, contentCheckWaitSec, activeCaptionProfileId: tiktokFieldValue('#tiktokCaptionProfile', tiktokPostSettingsValue().activeCaptionProfileId), captionRecipe: recipe.text, captionProfile }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) throw new Error(result.error || 'Unable to save TikTok Post settings');
    window.tiktokPostSettings = { ...result, time: result.time, facebookScheduleTime: result.facebookScheduleTime, facebookAccountId: result.facebookAccountId ? String(result.facebookAccountId) : '', facebookAccounts: Array.isArray(result.facebookAccounts) ? result.facebookAccounts : [], facebookGroupIds: Array.isArray(result.facebookGroupIds) ? result.facebookGroupIds.map(String) : [], facebookGroups: Array.isArray(result.facebookGroups) ? result.facebookGroups : [], facebookAccount: result.facebookAccount || null, skipContentCheckLite: result.skipContentCheckLite === true, contentCheckWaitSec: Number(result.contentCheckWaitSec) };
    if (typeof socialScheduleState !== 'undefined') socialScheduleState.time = window.tiktokPostSettings.time;
    tiktokQuickSyncUploadAvailability();
    if (auto) setTikTokSettingsStatus(tiktokPostText('autoSaved'));
    else { closeTikTokPostSettings(); showToast(tiktokPostText('saveSettings') + ' ✓', 'ok'); }
    return true;
  } catch (error) {
    if (auto) setTikTokSettingsStatus(error.message || 'Unable to save TikTok Post settings', true);
    else showToast(error.message || 'Unable to save TikTok Post settings', 'error');
    return false;
  }
}

function mountTikTokPost() {
  const page = document.body?.dataset.page;
  const isSettingsPage = page === 'tiktok-settings';
  if (page !== 'schedule' && !isSettingsPage) return;
  applyTikTokSettingsLocale();
  bindTikTokSettingsPlatforms();
  bindTikTokSettingsTabs();
  bindTikTokSettingsAutoSave();
  mountTikTokProfileWindowAction();
  if (isSettingsPage) {
    mountTikTokSettingsSurface();
    if (typeof mountAccountSetup === 'function') mountAccountSetup();
  }
  else mountTikTokAiSocialModal();
  if (!isSettingsPage) mountFacebookManualPostModal();
  const actorButton = document.querySelector('#saveCaptionActorButton');
  if (actorButton && actorButton.dataset.tiktokBound !== 'true') {
    actorButton.addEventListener('click', () => saveCaptionActor());
    actorButton.dataset.tiktokBound = 'true';
  }
  const tagButton = document.querySelector('#saveCaptionTagButton');
  if (!isSettingsPage && tagButton && tagButton.dataset.tiktokBound !== 'true') {
    tagButton.addEventListener('click', () => saveCaptionTag());
    tagButton.dataset.tiktokBound = 'true';
  }
  bindCaptionRecipeActions();
  document.querySelector('#tiktokCaptionProfile')?.addEventListener('change', event => {
    const settings = tiktokPostSettingsValue();
    const profile = settings.captionProfiles?.find(item => item.id === event.target.value);
    if (profile) {
      settings.activeCaptionProfileId = profile.id;
      settings.captionProfile = profile;
      window.tiktokPostSettings = settings;
      fillTikTokCaptionSettingsForm();
    }
  });
  const actions = document.querySelector('.schedule-header-actions');
  if (!isSettingsPage && actions && actions.dataset.tiktokMounted !== 'true') {
    actions.replaceChildren();
    const settingsButton = document.createElement('button');
    settingsButton.type = 'button';
    settingsButton.className = 'mini-btn btn-secondary';
    settingsButton.textContent = '⚙ Settings';
    settingsButton.title = 'Schedule Post Settings';
    settingsButton.addEventListener('click', () => openTikTokPostSettings());
    actions.append(settingsButton);
    actions.dataset.tiktokMounted = 'true';
  }
  // Re-render once so the shared schedule header uses TikTok's locale resolver.
  if (!isSettingsPage) setTimeout(() => { if (typeof renderSchedules === 'function') renderSchedules(); }, 0);
  loadTikTokPostSettings().catch(error => showToast(error.message || 'Unable to load TikTok Post settings', 'error'));
}

window.loadTikTokPostSettings = loadTikTokPostSettings;
window.openTikTokPostSettings = openTikTokPostSettings;
window.closeTikTokPostSettings = closeTikTokPostSettings;
window.saveTikTokPostSettings = saveTikTokPostSettings;
window.testTikTokCaptionSettings = testTikTokCaptionSettings;
window.testTikTokProviderConnection = testTikTokProviderConnection;
window.testTikTokCaptionGeneration = testTikTokCaptionGeneration;
window.tiktokPostText = tiktokPostText;
window.selectTikTokSettingsPlatform = selectTikTokSettingsPlatform;
window.openTikTokAiPostModal = openTikTokAiPostModal;
window.openFacebookManualPostModal = openFacebookManualPostModal;
window.closeFacebookManualPostModal = closeFacebookManualPostModal;
window.saveFacebookManualPost = saveFacebookManualPost;
window.mountFacebookManualPostModal = mountFacebookManualPostModal;
window.openTikTokQuickFilePicker = openTikTokQuickFilePicker;
window.openFacebookQuickFilePicker = openFacebookQuickFilePicker;
window.mountTikTokQuickDropzone = mountTikTokQuickDropzone;
window.mountFacebookQuickInput = mountFacebookQuickInput;
window.openTikTokScheduleEditor = openTikTokScheduleEditor;
window.closeTikTokScheduleEditor = closeTikTokScheduleEditor;
window.postTikTokScheduleNowFromDetail = postTikTokScheduleNowFromDetail;
window.saveTikTokScheduleEditor = saveTikTokScheduleEditor;
window.mountTikTokPost = mountTikTokPost;

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountTikTokPost);
else mountTikTokPost();
