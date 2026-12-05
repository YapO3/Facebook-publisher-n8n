const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const modal = fs.readFileSync(path.join(root, 'public/partials/tiktok-post.html'), 'utf8');
const accountSetupPartial = fs.readFileSync(path.join(root, 'public/partials/accounts-setup.html'), 'utf8');
const settingsPage = fs.readFileSync(path.join(root, 'public/tiktok-settings.html'), 'utf8');
const pageScript = fs.readFileSync(path.join(root, 'public/js/tiktok-post.js'), 'utf8');
const accountSetupScript = fs.readFileSync(path.join(root, 'public/js/accounts-setup.js'), 'utf8');
const accountSetupStyles = fs.readFileSync(path.join(root, 'public/css/accounts-setup.css'), 'utf8');
const shellRouter = fs.readFileSync(path.join(root, 'public/js/shell-router.js'), 'utf8');
const libraryScript = fs.readFileSync(path.join(root, 'public/js/content-library.js'), 'utf8');
const tagTreeScript = fs.readFileSync(path.join(root, 'public/js/caption-tag-tree.js'), 'utf8');
const libraryStyles = fs.readFileSync(path.join(root, 'public/css/content-library.css'), 'utf8');
const mysqlStore = fs.readFileSync(path.join(root, 'src/mysql-local-database.js'), 'utf8');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const savedSettings = JSON.parse(fs.readFileSync(path.join(root, 'data/settings.json'), 'utf8'));

test('TikTok settings page owns the configurable caption surface', () => {
  for (const id of [
    'tiktokScheduleTime', 'tiktokSkipContentCheckLite', 'tiktokContentCheckWaitSec',
    'tiktokProfileWindowCard', 'tiktokProfileWindowStatus', 'openTikTokProfileWindowButton',
    'facebookQuickUploadAccount', 'facebookScheduleTime', 'facebookGroupList', 'facebookSettingsReadiness',
    'tiktokCaptionRecipe', 'viewCaptionRecipeHandbookButton', 'copyCaptionRecipeForAIButton', 'copyCaptionRecipeButton', 'captionRecipeHandbookPanel', 'captionRecipeHandbookContent', 'captionActorTableBody',
    'addCaptionActorButton', 'captionActorEditModal', 'captionDeleteConfirmModal', 'captionDeleteConfirmButton', 'captionDeleteConfirmCancelButton', 'captionDeleteConfirmSkipTag', 'captionDeleteConfirmSkipTagInput', 'captionActorEditForm', 'captionActorEditName',
    'captionActorEditWhatsAppUrl', 'captionActorEditFaceInput', 'captionActorEditFaceList',
    'captionActorAddFaceButton', 'captionActorSaveButton', 'captionTagList', 'tiktokTestVideoInput', 'tiktokTestTranscriptPreview',
    'tiktokTestCaptionPreview',
  ]) assert.match(modal, new RegExp(`id="${id}"`));
  assert.match(modal, /data-tiktok-text="actorUrl">Contact/);
  assert.match(modal, /id="captionActorEditWhatsAppUrl"[^>]*type="text"/);
  assert.match(modal, /<div id="tiktokCaptionSettingsForm"/);
  assert.match(modal, /id="facebookAccountSetupSurface"/);
  assert.match(accountSetupPartial, /^<div id="accountSetupSurface">/);
  assert.match(accountSetupPartial, /id="accountSetupAddModal" class="account-setup-modal account-setup-add-modal"/);
  assert.match(accountSetupPartial, /id="accountSetupAddAccount"/);
  assert.match(accountSetupPartial, /onclick="openAccountSetupModal\(\)"/);
  assert.match(accountSetupPartial, /onclick="closeAccountSetupModal\(\)"/);
  assert.match(settingsPage, /data-cards="partials\/tiktok-post\.html partials\/accounts-setup\.html"/);
  assert.match(settingsPage, /css\/accounts\.css/);
  assert.match(settingsPage, /css\/accounts-setup\.css/);
  assert.match(settingsPage, /js\/accounts-setup\.js/);
  assert.match(pageScript, /accountSetupHost\.appendChild\(accountSetupSurface\)/);
  assert.match(pageScript, /typeof mountAccountSetup === 'function'/);
  assert.match(accountSetupScript, /dataset\.page === 'accounts-setup'/);
  assert.match(accountSetupScript, /tiktok-settings\.html/);
  assert.match(accountSetupScript, /getBoundingClientRect\(\)/);
  assert.match(accountSetupScript, /is-open-up/);
  assert.match(accountSetupScript, /function openAccountSetupModal\(\)/);
  assert.match(accountSetupScript, /function closeAccountSetupModal\(\)/);
  assert.match(accountSetupScript, /function setAccountSetupSurfaceMode\(\)/);
  assert.match(accountSetupScript, /modal\.classList\.toggle\('is-inline', !embedded\)/);
  assert.match(accountSetupStyles, /\.account-setup-more-menu\.is-open-up/);
  assert.match(accountSetupStyles, /\.account-setup-add-modal\.is-inline/);
  assert.doesNotMatch(modal, /data-tiktok-platform-tab=/);
  assert.doesNotMatch(modal, /data-tiktok-platform-panel=/);
  assert.match(pageScript, /function syncFacebookPostSettingsForm/);
  assert.match(modal, /<select id="facebookQuickUploadAccount"><\/select>/);
  assert.doesNotMatch(modal, /id="facebookQuickUploadAccount"[^>]*readonly/);
  assert.match(pageScript, /facebookAccountId/);
  assert.match(pageScript, /facebookAccounts/);
  assert.match(pageScript, /facebookGroupIds/);
  assert.doesNotMatch(pageScript, /clickWhatsAppMessagesBeforeVideoUpload/);
  assert.doesNotMatch(modal, /facebookClickWhatsAppMessagesBeforeVideoUpload/);
  assert.match(server, /FIXED_FACEBOOK_QUICK_UPLOAD_EMAIL/);
  assert.match(server, /function facebookQuickUploadAccounts/);
  assert.match(server, /SETTINGS\.facebookAccountId/);
  assert.match(server, /snapshot\?\.account\?\.id/);
  assert.match(server, /facebookQuickUploadSettingsSnapshot/);
  assert.equal((modal.match(/data-tiktok-settings-tab=/g) || []).length, 6);
  assert.equal((modal.match(/class="tiktok-settings-tabs"/g) || []).length, 1);
  assert.match(modal, /id="tiktokSettingsTabFacebook"/);
  assert.match(modal, /id="tiktokSettingsPanelFacebook"[^>]*data-tiktok-settings-panel="facebook"[^>]*hidden/);
  assert.match(modal, /id="tiktokSettingsTabTags"/);
  assert.match(modal, /id="tiktokSettingsPanelTags"/);
  assert.doesNotMatch(modal, /id="tiktokAutoActor"/);
  assert.doesNotMatch(modal, /id="tiktokFaceMaxFrames"/);
  assert.doesNotMatch(modal, /id="tiktokFaceThreshold"/);
  assert.doesNotMatch(modal, /<details class="tiktok-settings-section"/);
  assert.match(modal, /role="tablist"/);
  assert.match(modal, /data-tiktok-settings-panel="test"[^>]*hidden/);
  assert.match(modal, /class="tiktok-settings-page-back"/);
  assert.doesNotMatch(modal, /tiktok-settings-footer/);
  assert.doesNotMatch(modal, /data-tiktok-text="testSettings"/);
  assert.doesNotMatch(modal, /data-tiktok-text="saveSettings"/);
  assert.match(pageScript, /function selectTikTokSettingsTab\(tabKey/);
  assert.match(pageScript, /function bindTikTokSettingsTabs\(\)/);
  assert.match(pageScript, /function bindTikTokSettingsAutoSave\(\)/);
  assert.match(pageScript, /function loadCaptionRecipeHandbook\(\)/);
  assert.match(pageScript, /function copyCaptionRecipeForAI\(\)/);
  assert.match(server, /app\.get\('\/api\/ai-caption-prompt-handbook'/);
  assert.doesNotMatch(modal, /id="tiktokVideoAnalysisPrompt"/);
  assert.doesNotMatch(modal, /id="tiktokCaptionPrompt"/);
  assert.doesNotMatch(modal, /id="tiktokTemplateBody"/);
  assert.match(pageScript, /saveTikTokPostSettings\(\{ auto: true \}\)/);
  assert.match(pageScript, /function selectTikTokSettingsTab\(tabKey[\s\S]*bindTikTokTextareaAutoSize\(\);/);
  assert.match(modal, /id="captionTagList" class="cl-tag-list"/);
  assert.match(tagTreeScript, /toggleCaptionTagTreeButton/);
  assert.match(tagTreeScript, /oldExpandButton/);
  assert.match(tagTreeScript, /oldToolbar\.innerHTML/);
  assert.match(modal, /id="captionTagConnections"/);
  assert.match(modal, /cl-tag-relation-help/);
  assert.doesNotMatch(modal, /id="captionTagTableBody"/);
  assert.match(libraryScript, /cl-split-button__main/);
  assert.match(libraryScript, /cl-split-button__toggle/);
  assert.match(libraryScript, /cl-split-menu/);
  assert.match(libraryScript, /data-toggle-caption-actor-menu/);
  assert.match(libraryScript, /cl-face-delete-button/);
  assert.match(libraryScript, /openCaptionDeleteConfirm\('face', button\.dataset\.deleteCaptionFace, actor\.id\)/);
  assert.match(libraryScript, /function openCaptionDeleteConfirm\(/);
  assert.match(libraryScript, /function confirmCaptionDelete\(/);
  assert.match(libraryScript, /let skipTagDeleteConfirm = false/);
  assert.match(libraryScript, /skipTagDeleteConfirm \? deleteCaptionTag/);
  assert.match(libraryScript, /captionDeleteConfirmSkipTagInput/);
  assert.match(libraryScript, /deleteTagSkipConfirm/);
  assert.doesNotMatch(libraryScript, /localStorage.*skipTagDeleteConfirm/);
  assert.match(libraryScript, /openCaptionDeleteConfirm\('tag', button\.dataset\.deleteCaptionTag\)/);
  assert.match(libraryScript, /function connectCaptionTags\(/);
  assert.match(libraryScript, /function deleteCaptionTagConnection\(/);
  assert.match(libraryScript, /data-caption-tag-id/);
  assert.match(libraryScript, /\/api\/caption-tag-connections/);
  assert.match(libraryStyles, /\.cl-tag-bubble\.is-selected/);
  assert.match(libraryStyles, /\.cl-tag-list\{display:flex;flex-direction:column/);
  assert.match(libraryStyles, /content:'sibling'/);
  assert.match(libraryStyles, /content:'child'/);
  assert.match(libraryScript, /pending\.kind === 'tag'/);
  assert.doesNotMatch(libraryScript, /window\.confirm\(contentLibraryText\('deleteTag'/);
  assert.doesNotMatch(libraryScript, /window\.confirm\(contentLibraryText\('actorDeleteConfirm'/);
  assert.doesNotMatch(libraryScript, /window\.confirm\(contentLibraryText\('actorFaceDeleteConfirm'/);
  assert.match(libraryStyles, /\.cl-face-delete-button[^}]*border-radius:50%[^}]*background:#d74655/);
  assert.match(libraryStyles, /\.cl-tag-bubble\{[^}]*justify-content:center[^}]*padding:8px 44px 8px 16px/);
  assert.match(libraryStyles, /\.cl-tag-bubble:hover \.cl-tag-bubble__delete/);
  assert.match(libraryStyles, /\.cl-delete-confirm-modal/);
  assert.match(libraryStyles, /body\[data-page="tiktok-settings"\]/);
  assert.match(libraryStyles, /--cl-blue:#4658e8/);
  assert.match(modal, /captionActorEditFaceInput[^>]*multiple/);
  assert.match(libraryScript, /contentLibraryText\('actorFaceCount', actor\.faceCount \|\| 0\)/);
  assert.match(libraryScript, /for \(const file of files\)/);
  assert.match(libraryScript, /captionActorEditModal/);
  assert.match(libraryScript, /function bindCaptionActorEditorControls\(\)/);
  assert.match(libraryScript, /bindCaptionActorEditorControls\(\)/);
  assert.doesNotMatch(modal, /id="captionActorFacePanel"/);
  assert.doesNotMatch(modal, /id="captionActorFaceInput"/);
  assert.doesNotMatch(modal, /id="captionActorName"/);
  assert.doesNotMatch(modal, /data-tiktok-text="workflowSection"/);
  assert.doesNotMatch(modal, /data-tiktok-text="advancedSection"/);
  for (const id of [
    'tiktokCaptionProfile', 'tiktokVideoProvider', 'tiktokCaptionProvider', 'tiktokVideoCredentialRef',
    'tiktokCaptionCredentialRef', 'tiktokVideoModel', 'tiktokCaptionModel', 'tiktokVideoFallbackModels',
    'tiktokCaptionFallbackModels', 'tiktokVideoTemperature', 'tiktokCaptionTemperature',
    'tiktokCaptionMaxOutputTokens', 'tiktokRetryCount', 'tiktokFilePollingLimit',
    'tiktokFilePollingIntervalSeconds', 'tiktokLocalAsrLanguage', 'tiktokOcrLanguage',
    'tiktokLocalWhisperModel', 'tiktokWhisperQueueSeconds',
  ]) assert.doesNotMatch(modal, new RegExp(`id="${id}"`));
  for (const fn of ['testTikTokProviderConnection', 'testTikTokCaptionGeneration', 'saveTikTokPostSettings']) {
    assert.match(pageScript, new RegExp(`function ${fn}`));
  }
  assert.match(settingsPage, /data-page-label="Schedule Post Settings"/);
  assert.match(settingsPage, /js\/caption-tag-tree\.js/);
  assert.match(pageScript, /function mountTikTokSettingsSurface/);
  assert.match(modal, /data-social-window-key="tiktok-chrome"/);
  assert.match(pageScript, /fetch\('\/social-windows', \{ cache: 'no-store' \}\)/);
  assert.match(pageScript, /fetch\(`\/social-windows\/\$\{wasOpen \? 'focus' : 'open'\}`/);
  assert.match(pageScript, /function mountTikTokProfileWindowAction\(\)/);
  assert.match(pageScript, /function renderTikTokEffectiveConfig/);
  assert.match(pageScript, /function applyTikTokSettingHelp/);
  assert.match(pageScript, /function bindTikTokTextareaAutoSize/);
  assert.match(modal, /tiktok-setting-description/);
  assert.match(modal, /textarea\{resize:none;overflow-y:hidden\}/);
  assert.match(modal, /data-tiktok-help="testActions"/);
  assert.doesNotMatch(modal, /tiktokEffectiveConfigPreview/);
  assert.doesNotMatch(pageScript, /[\u4e00-\u9fff]/);
  assert.doesNotMatch(libraryScript, /[\u4e00-\u9fff]/);
  assert.match(pageScript, /return candidate\.startsWith\('ms'\) \? 'ms' : 'en';/);
  assert.match(pageScript, /modelListValue/);
  assert.match(pageScript, /if \(!element\) return fallback/);
  assert.match(pageScript, /destination = 'tiktok-settings\.html'/);
  assert.match(shellRouter, /'tiktok-settings\.html'/);
  assert.match(shellRouter, /'tiktok-settings\.html': \['mountTikTokPost'\]/);
  assert.match(tagTreeScript, /Each tag has one parent and can have many children/);
  assert.match(tagTreeScript, /const compareTagNames/);
  assert.match(tagTreeScript, /numeric: true/);
  assert.match(tagTreeScript, /function setTreeCollapse\(collapsed\)/);
  assert.match(tagTreeScript, /function toggleTreeCollapse\(\)/);
  assert.match(tagTreeScript, /toggleCaptionTagTreeButton/);
  assert.doesNotMatch(tagTreeScript, /Add child bubble/);
  assert.doesNotMatch(tagTreeScript, /data-delete-caption-tag/);
  assert.match(tagTreeScript, /startInlineEdit/);
  assert.doesNotMatch(tagTreeScript, /Duplicate tag ignored/);
  assert.match(tagTreeScript, /button\.dataset\.tiktokBound = 'true'/);
  assert.match(pageScript, /if \(!isSettingsPage && tagButton/);
  assert.match(tagTreeScript, /skipTreeDeleteConfirm/);
  assert.match(tagTreeScript, /captionTagTreeDeleteSkip/);
  assert.match(tagTreeScript, /Do not show this delete confirmation again/);
  assert.match(tagTreeScript, /confirmDelete\.onclick/);
  assert.match(tagTreeScript, /\/api\/caption-tag-tree/);
  assert.match(tagTreeScript, /isDescendant/);
  assert.match(libraryStyles, /\.cl-tag-tree-children/);
  assert.match(libraryStyles, /\.cl-tag-tree-toolbar\{display:inline-flex/);
  assert.match(libraryStyles, /\.cl-tag-tree-toolbar \.cl-button \+ \.cl-button/);
  assert.match(libraryStyles, /\.cl-tag-tree-more/);
  assert.match(libraryStyles, /\.cl-tag-tree-inline-input/);
  assert.match(libraryStyles, /\.cl-tag-tree-delete-skip/);
});

test('Caption Tag connections use a unique undirected join table and API', () => {
  assert.match(mysqlStore, /CREATE TABLE IF NOT EXISTS \\`CaptionTagConnection\\`/);
  assert.match(mysqlStore, /PRIMARY KEY \(tag_id, connected_tag_id\)/);
  assert.match(mysqlStore, /ON DELETE CASCADE/);
  assert.match(mysqlStore, /async function listCaptionTagConnections/);
  assert.match(mysqlStore, /async function saveCaptionTagConnection/);
  assert.match(mysqlStore, /async function deleteCaptionTagConnection/);
  assert.match(server, /app\.get\('\/api\/caption-tag-connections'/);
  assert.match(server, /app\.post\('\/api\/caption-tag-connections'/);
  assert.match(server, /status\(410\).*Undirected tag connections are retired/);
  assert.match(server, /app\.delete\('\/api\/caption-tag-connections\/:tagId\/:connectedTagId'/);
});

test('Caption Tag tree stores one parent and ordered children', () => {
  assert.match(mysqlStore, /CREATE TABLE IF NOT EXISTS \\`CaptionTagTree\\`/);
  assert.match(mysqlStore, /tag_id BIGINT PRIMARY KEY/);
  assert.match(mysqlStore, /parent_id BIGINT NULL/);
  assert.match(mysqlStore, /async function listCaptionTagTree/);
  assert.match(mysqlStore, /async function saveCaptionTagTree/);
  assert.match(mysqlStore, /Tag tree contains a cycle/);
  assert.match(server, /app\.get\('\/api\/caption-tag-tree'/);
  assert.match(server, /app\.post\('\/api\/caption-tag-tree'/);
  assert.match(tagTreeScript, /side === 'child' \? target\.id : target\.parentId/);
  assert.match(tagTreeScript, /Its child bubbles will move to its parent/);
});

test('Caption Tag tree supports Move to modal search and relations', () => {
  assert.match(tagTreeScript, /data-caption-tree-action="move">Move to/);
  assert.match(tagTreeScript, /id="captionTagMoveModal"/);
  assert.match(tagTreeScript, /id="captionTagMoveSearch"/);
  assert.match(tagTreeScript, /id="captionTagMoveResults"/);
  assert.match(tagTreeScript, /data-caption-tree-relation="sibling"/);
  assert.match(tagTreeScript, /data-caption-tree-relation="child"/);
  assert.match(tagTreeScript, /normalizeTagQuery/);
  assert.match(tagTreeScript, /tagId === idOf\(sourceId\) \|\| isDescendant\(tagId, sourceId\)/);
  assert.match(tagTreeScript, /side === 'child' \? target\.id : target\.parentId/);
  assert.match(tagTreeScript, /await moveTreeNode\(sourceId, targetId, relation\)/);
  assert.match(tagTreeScript, /event\.key === 'Escape'/);
  assert.match(libraryStyles, /\.cl-tag-tree-move-modal/);
  assert.match(libraryStyles, /\.cl-tag-tree-move-relation-options/);
});

test('Caption Tags allow duplicate values while keeping tree IDs unique', () => {
  assert.match(mysqlStore, /tag VARCHAR\(100\) NOT NULL,/);
  assert.match(mysqlStore, /ensureCaptionTagDuplicatesAllowed/);
  assert.doesNotMatch(mysqlStore, /tag VARCHAR\(100\) NOT NULL UNIQUE/);
  assert.doesNotMatch(tagTreeScript, /Duplicate tag ignored/);
});

test('Content Library template management opens the dedicated TikTok settings page', () => {
  assert.match(libraryScript, /openCaptionTemplateModal\(\)[\s\S]*pageLabel === 'Content Library'[\s\S]*tiktok-settings\.html/);
  assert.match(server, /app\.(get|post)\('\/settings\/tiktok-post'/);
  assert.match(server, /captionProfileId/);
});

test('Browser settings snapshots remove absolute runtime paths', () => {
  assert.match(server, /localWhisperModelPath, localFfmpegPath/);
  assert.match(server, /const publicProfile = profile/);
  assert.match(server, /captionProfileVersion/);
  assert.match(server, /style: captionProfile\.style \|\| captionProfile\.language/);
  assert.equal(savedSettings.activeCaptionProfileId, 'gemini-video-default');
  assert.equal(savedSettings.captionProfiles[0].captionModel, 'gemini-3.6-flash');
});
