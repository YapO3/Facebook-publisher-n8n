const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const projectRoot = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(projectRoot, 'public', 'partials', 'content-library.html'), 'utf8');
const tiktokHtml = fs.readFileSync(path.join(projectRoot, 'public', 'partials', 'tiktok-post.html'), 'utf8');
const tiktokPostScript = fs.readFileSync(path.join(projectRoot, 'public', 'js', 'tiktok-post.js'), 'utf8');
const script = fs.readFileSync(path.join(projectRoot, 'public', 'js', 'content-library.js'), 'utf8');
const stylesheet = fs.readFileSync(path.join(projectRoot, 'public', 'css', 'content-library.css'), 'utf8');
const server = fs.readFileSync(path.join(projectRoot, 'server.js'), 'utf8');
const captionSettings = fs.readFileSync(path.join(projectRoot, 'src', 'tiktok-caption-settings.js'), 'utf8');

test('Content Library accepts video media in both modals', () => {
  assert.equal((html.match(/id="(?:generalImageInput|listingImageInput)"[^>]*accept="[^"]*video\/mp4/g) || []).length, 2);
  assert.match(html, /Add up to 19 product photos or videos/);
  assert.doesNotMatch(html, /Videos are excluded automatically/);
});

test('AI Social modal only generates and saves Content', () => {
  const modal = html.match(/id="socialCopyModal"[\s\S]*?id="generalCopyModal"/)?.[0] || html;
  assert.doesNotMatch(modal, /aiSocialRunAt|aiSocialPlatform|Save &amp; Schedule/);
  assert.match(modal, /id="saveSocialButton"[^>]*>Save Content/);
  assert.doesNotMatch(script, /fetch\('\/schedules'/);
});

test('AI Social requires a user title at the Create with AI heading', () => {
  assert.match(script, /function ensureSocialTitleField\(\)/);
  assert.match(script, /input\.id = 'aiSocialTitle'/);
  assert.match(script, /const title = cl\$\('#aiSocialTitle'\)\.value\.trim\(\)/);
  assert.match(script, /function resetLibraryForm\(formId, imageKey\) \{ const form = cl\$\(formId\); form\.reset\(\); if \(formId === '#socialCopyForm' && cl\$\('#aiSocialTitle'\)\) cl\$\('#aiSocialTitle'\)\.value = ''/);
  assert.doesNotMatch(script, /lastSocialTitle|previousSocialTitle|previousSocial/);
  assert.match(script, /Content title is required/);
  assert.match(script, /name: title, mode: 'social'/);
  assert.doesNotMatch(script, /AI Social ' \+ new Date/);
  assert.match(stylesheet, /\.cl-social-title\{min-width:280px/);
});

test('AI Social stores video assets under the video upload folder and mirrors MySQL data', () => {
  assert.match(script, /folder: key === 'socialImages' \? 'video' : 'tmp'/);
  assert.match(server, /const VIDEO_UPLOAD_DIR = path\.join\(UPLOADS_DIR, "video"\)/);
  assert.match(server, /A title is required for AI Social Content/);
  const mysql = fs.readFileSync(path.join(projectRoot, 'src', 'mysql-local-database.js'), 'utf8');
  assert.match(mysql, /CREATE TABLE IF NOT EXISTS \\`AiSocialContent\\`/);
  assert.match(mysql, /asset_paths LONGTEXT NOT NULL/);
  assert.match(mysql, /if \(row\.mode === 'social'\)/);
});

test('Content Library keeps manual Actor generation while TikTok Add Post auto-generates', () => {
  const modal = html.match(/id="socialCopyModal"[\s\S]*?id="generalCopyModal"/)?.[0] || html;
  assert.match(modal, /id="socialImageInput"[^>]*accept="video\/mp4[^>]*>/);
  assert.match(modal, /id="socialImageInput"[^>]*multiple/);
  assert.match(script, /function ensureSocialRegenerateButton\(\)/);
  assert.match(script, /form\?\.dataset\.tiktokAutoActor === 'true' \|\| form\?\.dataset\.editId/);
  assert.match(script, /id = 'regenerateSocialCaptionButton'/);
  assert.match(script, /button\.addEventListener\('click', generateSocialCaption\)/);
  assert.match(script, /regenerate\.disabled = loading/);
  assert.match(script, /regenerate\.textContent = loading \? 'Generating…' : 'Generate caption'/);
  assert.match(modal, /id="aiSocialActor"/);
  assert.match(script, /const actorId = cl\$\('#aiSocialActor'\)\?\.value/);
  assert.match(script, /if \(autoActor\) requestBody\.autoActor = true; else requestBody\.actorId = actorId/);
  assert.match(script, /function isTikTokAutoCaptionMode\(\)/);
  assert.match(script, /Actor detected: /);
  assert.match(script, /Person not confidently recognized · generic contact line used/);
  assert.match(fs.readFileSync(path.join(projectRoot, 'public', 'js', 'tiktok-post.js'), 'utf8'), /form\.dataset\.tiktokAutoActor = 'true'/);
  assert.doesNotMatch(script, /queueSocialCaptionGeneration/);
  assert.match(script, /function socialSelectionError\(files\).*socialKind\(file\.name\) !== 'video'/);
  assert.match(script, /\(isSocial \? ' controls' : ''\)/);
  assert.match(script, /wireLibraryUpload\('socialImageInput', 'socialImages', 10\)/);
  assert.doesNotMatch(script, /accepts one video only/);
  assert.match(script, /all selected videos/);
  assert.match(stylesheet, /\.cl-dropzone\.is-hidden\{display:none\}/);
});

test('AI Social uses one fixed Markdown caption template without a selector', () => {
  const modal = html.match(/id="socialCopyModal"[\s\S]*?id="generalCopyModal"/)?.[0] || html;
  assert.doesNotMatch(modal, /aiSocialTemplate/);
  assert.doesNotMatch(script, /loadCaptionTemplates|aiSocialTemplate|templateId/);
  assert.doesNotMatch(script, /fetch\('\/api\/ai-caption-templates'/);
  assert.match(server, /CAPTION_TEMPLATE_DIR/);
  assert.match(server, /DEFAULT_CAPTION_TEMPLATE_ID/);
  assert.match(server, /captionTemplatePath/);
  assert.match(server, /path\.join\(BASE_DIR, 'n8n', 'temp', 'local-subtitles'\)/);
  assert.match(server, /fs\.mkdirSync\(CAPTION_FACE_TEMP_DIR, \{ recursive: true \}\)/);
  assert.match(server, /template,/);
});

test('Caption templates use fixed Markdown structure with variables and automatic tags', () => {
  const templateDir = path.join(projectRoot, 'n8n', 'prompts', 'caption-templates');
  const sales = fs.readFileSync(path.join(templateDir, 'rh-motor-sales.md'), 'utf8');
  assert.equal(fs.readdirSync(templateDir).filter(name => name.endsWith('.md')).length, 1);
  assert.match(sales, /^---\n/);
  assert.match(sales, /name: RH Motor Fixed Structure/);
  assert.match(sales, /\{\{opening\}\}/);
  assert.match(sales, /😎[\s\S]*✅MUKA Rm0[\s\S]*DOCUMENT RINGKAS[\s\S]*PENGHANTARAN SELURUH MALAYSIA/);
  assert.match(sales, /\{\{actor_contact\}\}/);
  assert.doesNotMatch(sales, /actor_name|actorWhatsApp/);
  assert.match(sales, /https:\/\/share\.google\/zXnW5Tqp0fnAy3skV/);
  assert.match(sales, /\{\{tags\}\}/);
});

test('AI Social exposes a safe Google Maps link template manager', () => {
  assert.match(html, /id="manageCaptionTemplateButton"/);
  assert.match(html, /id="captionTemplateModal"/);
  assert.match(html, /id="captionTemplateGoogleMapsUrl"[^>]*type="url"/);
  assert.match(script, /fetch\('\/api\/ai-caption-template'/);
  assert.match(script, /function saveCaptionTemplate\(event\)/);
  assert.match(server, /app\.get\('\/api\/ai-caption-template'/);
  assert.match(server, /app\.post\('\/api\/ai-caption-template'/);
  assert.match(server, /function normalizeCaptionTemplateGoogleMapsUrl\(value\)/);
  assert.match(server, /googleMapsUrl: String\(body\.match/);
  assert.match(server, /prefix \+ googleMapsUrl/);
  assert.match(server, /RH RIDER HUB MOTOR/);
  assert.doesNotMatch(script, /N8N_CAPTION_WEBHOOK_SECRET/);
});

test('AI Social manages Actors in MySQL and resolves the selected contact server-side', () => {
  assert.doesNotMatch(html, /id="captionActorTableBody"|id="captionActorName"|id="captionActorFacePanel"/);
  assert.match(tiktokHtml, /id="captionActorTableBody"/);
  assert.match(tiktokHtml, /id="captionActorEditName"/);
  assert.match(tiktokHtml, /id="captionActorEditWhatsAppUrl"/);
  assert.match(tiktokHtml, /data-tiktok-text="actorContact"[^>]*>Contact information/);
  assert.match(tiktokHtml, /captionActorEditWhatsAppUrl[^>]*type="text"[^>]*placeholder="Phone number, WhatsApp link, or other contact details"/);
  assert.match(script, /cl-split-button__main/);
  assert.match(script, /cl-split-button__toggle/);
  assert.match(script, /cl-split-menu/);
  assert.match(script, /fetch\('\/api\/caption-actors'/);
  assert.match(script, /fetch\('\/api\/caption-actors\/' \+ encodeURIComponent\(id\)/);
  assert.match(server, /app\.get\('\/api\/caption-actors'/);
  assert.match(server, /app\.post\('\/api\/caption-actors'/);
  assert.match(server, /app\.delete\('\/api\/caption-actors\/:id'/);
  assert.match(server, /captionTemplateForActor\(template, actor\)/);
  assert.match(server, /const actor = await mysqlLocalStore\.getCaptionActor/);
  assert.match(server, /The unknown Actor cannot be deleted/);
  assert.match(server, /The unknown Actor name is locked/);
  assert.match(server, /replaceGenericCaptionContact/);
  assert.match(server, /shouldUseUnknownActor = autoActor/);
  assert.match(server, /getUnknownCaptionActor/);
  const mysql = fs.readFileSync(path.join(projectRoot, 'src', 'mysql-local-database.js'), 'utf8');
  assert.match(mysql, /CREATE TABLE IF NOT EXISTS \\`CaptionActor\\`/);
  assert.match(mysql, /async function saveCaptionActor/);
  assert.match(mysql, /async function ensureUnknownCaptionActor/);
  assert.match(mysql, /011-1670 8816/);
  assert.match(mysql, /CASE WHEN a\.name='unknown' THEN 0 ELSE 1 END/);
  assert.match(mysql, /await createCaptionActorTable\(\)/);
  assert.match(mysql, /await ensureUnknownCaptionActor\(\)/);
  assert.match(script, /unknownActorLocked/);
  assert.match(script, /data-delete-caption-actor/);
  assert.match(script, /isUnknown/);
});

test('Actor face examples use a separate constrained upload API and table', () => {
  assert.match(tiktokHtml, /id="captionActorEditFaceInput"[^>]*accept="image\/png,image\/jpeg,image\/webp"[^>]*multiple/);
  assert.match(tiktokHtml, /id="captionActorEditFaceList"/);
  assert.match(tiktokHtml, /id="captionFacePreviewModal"/);
  assert.match(script, /async function uploadCaptionActorFaces\(files\)/);
  assert.match(script, /for \(const file of files\)/);
  assert.match(script, /function openCaptionFacePreview\(url/);
  assert.match(script, /data-preview-caption-face-url/);
  assert.match(script, /fetch\('\/api\/caption-actors\/' \+ encodeURIComponent\(actor\.id\) \+ '\/faces'/);
  assert.match(script, /fetch\('\/api\/caption-actor-faces\/' \+ encodeURIComponent\(id\)/);
  assert.match(server, /if \(path\.basename\(name\) !== name \|\| name\.includes\('\.\.'\)\)/);
  assert.match(server, /CAPTION_ACTOR_FACE_DIR/);
  assert.match(server, /app\.post\('\/api\/caption-actors\/:id\/faces'/);
  assert.match(server, /app\.delete\('\/api\/caption-actor-faces\/:id'/);
  const mysql = fs.readFileSync(path.join(projectRoot, 'src', 'mysql-local-database.js'), 'utf8');
  assert.match(mysql, /CREATE TABLE IF NOT EXISTS \\`CaptionActorFace\\`/);
  assert.match(mysql, /UNIQUE KEY uq_caption_actor_face_path/);
  assert.match(mysql, /ON DELETE CASCADE/);
});

test('TikTok auto mode accepts missing Actor while manual API mode still requires one', () => {
  assert.match(server, /const autoActor = (?:req\.body\?\.autoActor|input\?\.autoActor) === true/);
  assert.match(server, /if \(!autoActor && !actor\) throw captionRequestError\('A valid caption actor is required', 400\)/);
  assert.match(server, /n8nProjectRoot: path\.join\(BASE_DIR, 'n8n'\)/);
  assert.match(server, /publisherProjectRoot: BASE_DIR/);
  assert.doesNotMatch(server, /signal:\s*AbortSignal\.timeout\(/);
  assert.match(server, /actorMatch/);
  assert.match(script, /extra = \{ contentLibrary: true, aiGenerated: true, script/);
});

test('AI Social manages a tag dictionary and sends it for upper-tag selection', () => {
  assert.match(script, /captionTags = \[\]/);
  assert.match(script, /fetch\('\/api\/caption-tags'/);
  assert.match(script, /id = 'captionTagDictionary'/);
  assert.match(script, /section\.id = 'captionTagDictionary'/);
  assert.match(script, /id=\"captionTagValue\"/);
  assert.match(server, /app\.get\('\/api\/caption-tags'/);
  assert.match(server, /app\.post\('\/api\/caption-tags'/);
  assert.match(server, /app\.delete\('\/api\/caption-tags\/:id'/);
  assert.match(server, /tagDictionary: tagDictionary\.map\(item => item\.tag\)/);
  assert.match(server, /function normalizeCaptionTag\(value\)/);
  const mysql = fs.readFileSync(path.join(projectRoot, 'src', 'mysql-local-database.js'), 'utf8');
  assert.match(mysql, /CREATE TABLE IF NOT EXISTS \\`CaptionTag\\`/);
  assert.match(mysql, /async function listCaptionTags/);
  assert.match(mysql, /await createCaptionTagTable\(\)/);
});

test('AI Social keeps Actor contact generation valid and places Actor below the video', () => {
  assert.match(server, /const actorName = normalizeCaptionActorName\(actor\.name\)/);
  assert.match(server, /const whatsappLine = \/\(\\bWAN-\\s\*\)\[\^\\r\\n\]\+\/i;/);
  assert.match(server, /function normalizeCaptionActorContact\(value\)/);
  assert.match(server, /template\.body\.includes\('\{\{actor_contact\}\}'\)/);
  assert.match(server, /template\.body\.replace\(whatsappLine, `\$\{actorName\} - \$\{contact\}`\)/);
  assert.match(captionSettings, /new Set\(\['opening', 'tag', 'tags', 'actor', 'actor_contact'\]\)/);
  assert.match(tiktokPostScript, /const tiktokCaptionRecipeVariables = new Set\(\['opening', 'tag', 'tags', 'actor', 'actor_contact'\]\)/);
  assert.match(html, /id="socialThumbs"[\s\S]*?class="cl-social-options"[\s\S]*?class="cl-content-label cl-social-caption-field"/);
});

test('AI Social video preview uses a normal size and caption loading state', () => {
  assert.match(html, /id="aiCaptionLoader"[^>]*role="status"/);
  assert.match(script, /cl-social-video/);
  assert.match(script, /setSocialStatus\('Uploading selected videos and generating one script and caption…', false, true\)/);
  assert.match(script, /const partialScript = String\(result\.script \|\| ''\)\.trim\(\)/);
  assert.match(script, /const caption = String\(result\.caption \|\| ''\)\.trim\(\)/);
  assert.match(script, /Script and caption ready · editable/);
  assert.match(html, /Video script <span/);
  assert.match(html, /Caption <span/);
  assert.match(html, /The spoken script will appear here/);
  assert.match(html, /The caption based on the script will appear here/);
  assert.match(script, /field\.readOnly = loading/);
  assert.match(script, /field\.setAttribute\('aria-readonly', String\(loading\)\)/);
  assert.doesNotMatch(script, /closeLibraryModal\(backdrop\.id\)/);
  assert.match(stylesheet, /\.cl-thumb\.cl-social-video\{width:min\(100%,640px\);height:360px/);
  assert.match(stylesheet, /\.cl-spinner\{width:13px;height:13px/);
});

test('AI Social keeps a returned script when caption generation is incomplete', () => {
  assert.match(script, /const fallbackCaption = 'Jom singgah ke RH Motor untuk melihat pilihan kenderaan yang sesuai\.'/);
  assert.match(script, /const partialScript = String\(result\.script \|\| ''\)\.trim\(\)/);
  assert.match(script, /partialScript && !caption/);
  assert.doesNotMatch(script, /setSocialStatus\('Caption ready · script unavailable'\)/);
  assert.doesNotMatch(script, /showToast\(error\.message \|\| 'Caption generation failed'/);
});

test('AI Social reset restores the video dropzone', () => {
  assert.match(script, /function resetImageState\(key\) \{[^}]*renderLibraryThumbs\(key\);/);
});

test('AI Social caption and script use split scrolling editors', () => {
  assert.match(html, /cl-content-label cl-social-caption-field/);
  assert.match(script, /field\.disabled = loading/);
  assert.match(script, /function resizeSocialCaption\(\)/);
  assert.match(script, /field\.style\.height = ''/);
  assert.match(script, /#aiSocialScript, #aiSocialCaption/);
  assert.match(script, /field => field\.addEventListener\('input', resizeSocialCaption\)/);
  assert.match(stylesheet, /\.cl-social-caption-field\{display:block\}/);
  assert.match(stylesheet, /#socialCopyModal \.cl-modal\{width:min\(1240px,100%\)\}/);
  assert.match(stylesheet, /grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\)/);
  assert.match(stylesheet, /height:360px !important;min-height:360px !important;max-height:360px !important;overflow-y:auto !important;resize:none/);
  assert.match(html, /\.cl-ai-caption\{[^}]*resize:none/);
  assert.doesNotMatch(script, /field\.style\.height = Math\.max\(field\.scrollHeight/);
});

test('AI Social modal stays open while editors scroll', () => {
  assert.doesNotMatch(stylesheet, /\.cl-modal-footer\{[^}]*position:sticky/);
  assert.doesNotMatch(stylesheet, /\.cl-modal-footer\{[^}]*bottom:0/);
  assert.match(stylesheet, /#socialCopyModal \.cl-modal\{max-height:none;overflow:visible\}/);
  assert.match(stylesheet, /#socialCopyModal \.cl-input:focus\{border-color:var\(--cl-line\);box-shadow:none;outline:none\}/);
});

test('AI Social modal hides the upload notice box', () => {
  assert.match(stylesheet, /#socialCopyForm > \.cl-notice\{display:none\}/);
});

test('AI Social initially shows only video upload controls', () => {
  assert.match(stylesheet, /#socialCopyForm\.is-video-only \.cl-social-options,#socialCopyForm\.is-video-only \.cl-social-caption-field,#socialCopyForm\.is-video-only \.cl-modal-footer\{display:none\}/);
  assert.match(script, /function updateSocialFormVisibility\(\)/);
  assert.match(script, /classList\.toggle\('is-video-only', !contentLibraryState\.socialImages\.length\)/);
  assert.match(script, /updateSocialFormVisibility\(\);/);
});

test('Content Library filters and previews mixed media without changing the Draft contract', () => {
  assert.match(script, /function isLibraryMedia\(file\)/);
  assert.match(script, /const isLibraryVideo =/);
  assert.match(script, /<video src="' \+ clEscape\(image\.url\) \+ '" muted playsinline preload="metadata"/);
  assert.match(script, /fetch\('\/upload'/);
  assert.match(script, /name: media\.file\.name/);
  assert.match(stylesheet, /\.cl-thumb video\{display:block;width:100%;height:100%;object-fit:cover\}/);
});

test('existing upload validator accepts a valid MP4 signature', () => {
  const { validateMediaUpload } = require(path.join(projectRoot, 'src', 'media-validation'));
  const mp4Header = Buffer.concat([Buffer.alloc(4), Buffer.from('ftyp'), Buffer.alloc(4)]);
  const result = validateMediaUpload('sample.mp4', mp4Header.toString('base64'));
  assert.equal(result.safeName, 'sample.mp4');
});

test('Publisher upload accepts bridge idempotency keys for safe network retries', () => {
  assert.match(server, /idempotencyKey/);
  assert.match(server, /createHash\('sha256'\)/);
  assert.match(server, /if \(!fs\.existsSync\(filePath\)\) fs\.writeFileSync/);
});
