const fs = require('fs');
const path = require('path');

// [RULE: publish.social]
const IMAGE_EXTENSIONS = /\.(png|jpe?g|webp|gif)$/i;
const VIDEO_EXTENSIONS = /\.(mp4|m4v|mov|webm|mkv|avi)$/i;
const PLATFORM_URLS = {
  tiktok: 'https://www.tiktok.com/tiktokstudio/upload?from=webapp&tab=video',
  threads: 'https://www.threads.net/',
};

class SocialCheckpointError extends Error {
  constructor(platform, message) {
    super(message);
    this.name = 'SocialCheckpointError';
    this.code = 'social_checkpoint';
    this.platform = platform;
  }
}

function clean(value, max = 1000) { return String(value ?? '').trim().slice(0, max); }

const TIKTOK_STEP_COOLDOWN_MS = 2000;

async function waitForTikTokStepCooldown(page, control) {
  control?.throwIfCancelled?.();
  await page.waitForTimeout(TIKTOK_STEP_COOLDOWN_MS);
  control?.throwIfCancelled?.();
}

function resolveMediaPaths(baseDir, media) {
  const values = Array.isArray(media) ? media : [media];
  if (!values.length || values.length > 10) throw new Error('Social publishing requires 1 to 10 uploaded media files.');
  const uploadsRoot = path.resolve(baseDir, 'uploads');
  const kinds = new Set();
  const paths = values.map(mediaValue => {
    const raw = clean(mediaValue, 2000).replace(/\\/g, '/');
    if (!raw || raw.split('/').includes('..')) throw new Error('Social publishing requires valid uploaded media files.');
    const candidate = path.resolve(uploadsRoot, raw);
    if (!candidate.startsWith(uploadsRoot + path.sep) || !fs.existsSync(candidate)) throw new Error('Social media file is missing from the worker uploads directory.');
    const kind = VIDEO_EXTENSIONS.test(candidate) ? 'video' : IMAGE_EXTENSIONS.test(candidate) ? 'image' : '';
    if (!kind) throw new Error('Social publishing supports uploaded images or videos only.');
    kinds.add(kind);
    return candidate;
  });
  if (kinds.size > 1) throw new Error('Social publishing cannot mix photos and videos.');
  if (kinds.has('video') && paths.length > 1) throw new Error('Social video publishing accepts one video file.');
  return paths;
}

function resolveMediaPath(baseDir, media) { return resolveMediaPaths(baseDir, media)[0]; }

async function visibleText(page) {
  return page.locator('body').innerText({ timeout: 5000 }).catch(() => '');
}

async function isCheckpoint(page) {
  const url = page.url();
  if (/\/login|\/signin|\/checkpoint|\/verify|captcha/i.test(url)) return true;
  const text = await visibleText(page);
  return /captcha|security check|unusual activity|confirm your identity|verify (?:your|it's)|two-factor|verification code/i.test(text);
}

async function isLoginPage(page, platform) {
  if (await isCheckpoint(page)) return true;
  const url = page.url();
  if (platform === 'tiktok' && /\/login/i.test(url)) return true;
  if (platform === 'threads' && /\/login/i.test(url)) return true;
  return page.locator('input[type="password"], input[name="password"]').filter({ visible: true }).count().then(count => count > 0).catch(() => false);
}

async function requireReady(page, platform) {
  if (await isLoginPage(page, platform)) {
    throw new SocialCheckpointError(platform, `Manual ${platform} login or verification is required in its Profile Window.`);
  }
}

async function firstVisible(page, selectors) {
  for (const selector of selectors) {
    const locator = page.locator(selector).filter({ visible: true }).first();
    if (await locator.count().catch(() => 0)) return locator;
  }
  return null;
}

async function fillCaption(page, caption, control) {
  control?.throwIfCancelled?.();
  let editor = await firstVisible(page, [
    '[contenteditable="true"]',
    'textarea[placeholder*="caption" i]',
    'textarea[placeholder*="What" i]',
  ]);
  if (!editor) {
    const pendingEditor = page.locator('[contenteditable="true"], textarea[placeholder*="caption" i], textarea[placeholder*="What" i]').filter({ visible: true }).first();
    await pendingEditor.waitFor({ state: 'visible', timeout: 60000 }).catch(() => {});
    editor = await firstVisible(page, [
      '[contenteditable="true"]',
      'textarea[placeholder*="caption" i]',
      'textarea[placeholder*="What" i]',
    ]);
  }
  if (!editor) throw new Error('Social caption editor was not found.');
  await editor.fill('').catch(async () => {
    await editor.click();
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Backspace');
  });
  await editor.fill(caption).catch(async () => {
    await editor.click();
    await page.keyboard.press('Control+A');
    await page.keyboard.type(caption);
  });
  control?.throwIfCancelled?.();
}

async function findPublishButton(page) {
  return firstVisible(page, [
    'button:has-text("Post")',
    'button:has-text("Publish")',
    '[role="button"]:has-text("Post")',
    '[role="button"]:has-text("Publish")',
  ]);
}

async function uploadTikTokMedia(page, mediaPaths, control) {
  // TikTok's blue upload dropzone may open a native file chooser instead of mounting an input.
  let input = page.locator('input[type="file"]').first();
  let selectVideo = null;
  for (let attempt = 0; attempt < 120; attempt++) {
    control?.throwIfCancelled?.();
    if (await input.count().catch(() => 0)) {
      await input.setInputFiles(mediaPaths);
      control?.throwIfCancelled?.();
      return;
    }
    selectVideo = await firstVisible(page, [
      'text=Select video to upload',
      'button:has-text("Select video")',
      '[role="button"]:has-text("Select video")',
      'text=Select video',
      'button[aria-label*="upload" i]',
      '[role="button"][aria-label*="upload" i]',
      'button[aria-label*="video" i]',
      '[role="button"][aria-label*="video" i]',
      'button:has-text("Upload video")',
      '[role="button"]:has-text("Upload video")',
    ]);
    if (selectVideo) break;
    await page.waitForTimeout(500);
    control?.throwIfCancelled?.();
  }
  if (!selectVideo) throw new Error('TikTok media upload area was not found.');
  const chooserPromise = page.waitForEvent('filechooser', { timeout: 15000 }).catch(() => null);
  control?.throwIfCancelled?.();
  await selectVideo.click({ timeout: 15000 });
  const chooser = await chooserPromise;
  control?.throwIfCancelled?.();
  if (chooser) {
    await chooser.setFiles(mediaPaths);
    control?.throwIfCancelled?.();
    return;
  }
  input = page.locator('input[type="file"]').first();
  await input.waitFor({ state: 'attached', timeout: 15000 }).catch(() => {});
  control?.throwIfCancelled?.();
  if (!(await input.count().catch(() => 0))) throw new Error('TikTok media file input was not found.');
  await input.setInputFiles(mediaPaths);
  control?.throwIfCancelled?.();
}

// [RULE: publish.social.tiktok-upload-recovery]
// Do not change this recovery path unless the TikTok Profile Window upload lifecycle requires it.
async function waitForTikTokUploadControl(page, timeoutMs = 5000, control) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    control?.throwIfCancelled?.();
    if (await page.locator('input[type="file"]').count().catch(() => 0)) return true;
    if (await firstVisible(page, [
      'text=Select video to upload',
      'button:has-text("Select video")',
      '[role="button"]:has-text("Select video")',
      'text=Select video',
      'button[aria-label*="upload" i]',
      '[role="button"][aria-label*="upload" i]',
      'button[aria-label*="video" i]',
      '[role="button"][aria-label*="video" i]',
      'button:has-text("Upload video")',
      '[role="button"]:has-text("Upload video")',
    ])) return true;
    await page.waitForTimeout(500);
    control?.throwIfCancelled?.();
  }
  return false;
}

async function recoverStaleTikTokUploadPage(page, control) {
  if (!/^https:\/\/www\.tiktok\.com\/tiktokstudio\/upload(?:\?|$)/i.test(page.url())) return;
  if (await waitForTikTokUploadControl(page, 5000, control)) return;
  if (typeof page.reload !== 'function') return;
  control?.throwIfCancelled?.();
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
  control?.throwIfCancelled?.();
}

async function scrollTikTokToBottom(page, control) {
  control?.throwIfCancelled?.();
  await page.mouse.wheel(0, 100000).catch(() => {});
  await page.evaluate(() => {
    const nodes = [document.scrollingElement, ...document.querySelectorAll('*')];
    nodes.forEach(node => {
      if (node && node.scrollHeight > node.clientHeight) node.scrollTop = node.scrollHeight;
    });
    window.scrollTo(0, document.documentElement.scrollHeight);
  });
  control?.throwIfCancelled?.();
}

async function findTikTokPostButton(page) {
  const button = page.getByRole('button', { name: 'Post', exact: true }).first();
  return await button.count().catch(() => 0) && await button.isVisible().catch(() => false) ? button : null;
}

async function clickTikTokPostNow(page, control) {
  control?.throwIfCancelled?.();
  const button = page.getByRole('button', { name: /^Post now$/i }).first();
  await button.waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
  if (!(await button.isVisible().catch(() => false))) throw new Error('TikTok Post now confirmation button was not found.');
  await button.click({ timeout: 15000 });
  await waitForTikTokStepCooldown(page, control);
}

async function waitForTikTokPublishSuccess(page, timeoutMs = 60000, control) {
  const contentUrl = /https:\/\/www\.tiktok\.com\/tiktokstudio\/content(?:\?|$)/i;
  const deadline = Date.now() + timeoutMs;
  const readEvidence = async () => ({
    onContentPage: contentUrl.test(page.url()),
    toastSeen: /video published/i.test(await visibleText(page)),
  });
  control?.throwIfCancelled?.();
  let evidence = await readEvidence();
  control?.throwIfCancelled?.();
  if (evidence.onContentPage) return evidence;
  if (typeof page.waitForURL === 'function') {
    const remaining = Math.max(0, deadline - Date.now());
    if (remaining) await page.waitForURL(contentUrl, { waitUntil: 'domcontentloaded', timeout: remaining }).catch(() => {});
    control?.throwIfCancelled?.();
    evidence = await readEvidence();
    control?.throwIfCancelled?.();
    if (evidence.onContentPage) return evidence;
  }
  while (Date.now() < deadline) {
    control?.throwIfCancelled?.();
    evidence = await readEvidence();
    if (evidence.onContentPage) return evidence;
    await page.waitForTimeout(1000);
    control?.throwIfCancelled?.();
  }
  return evidence;
}

// [RULE: publish.social.tiktok-checks]
async function readTikTokCheckStatuses(page) {
  return page.evaluate(() => {
    const readStatus = label => {
      const title = [...document.querySelectorAll('*')].find(node => node.children.length === 0 && node.textContent.trim() === label);
      let current = title;
      for (let depth = 0; current && depth < 8; depth += 1, current = current.parentElement) {
        const text = String(current.innerText || '').replace(/\s+/g, ' ').trim();
        if (/No issues found\./i.test(text)) return 'ready';
        if (/Checking in progress/i.test(text)) return 'checking';
      }
      return 'missing';
    };
    return { music: readStatus('Music copyright check'), content: readStatus('Content check lite') };
  }).catch(() => ({ music: 'missing', content: 'missing' }));
}

async function readTikTokMusicCopyrightStatus(page) {
  const statuses = await readTikTokCheckStatuses(page);
  if (typeof statuses === 'string') return statuses;
  if (statuses.music === 'missing' || statuses.content === 'missing') return 'missing';
  return statuses.music === 'checking' || statuses.content === 'checking' ? 'checking' : 'ready';
}

async function waitForTikTokMusicCopyrightCheck(page, timeoutMs = 180000, options = {}, control) {
  const skipContentCheckLite = options.skipContentCheckLite === true;
  const configuredWaitSec = Number(options.contentCheckWaitSec);
  if (Number.isSafeInteger(configuredWaitSec) && configuredWaitSec >= 10 && configuredWaitSec <= 1800) timeoutMs = configuredWaitSec * 1000;
  const deadline = Date.now() + timeoutMs;
  let lastStatuses = { music: 'missing', content: 'missing' };
  while (Date.now() < deadline) {
    control?.throwIfCancelled?.();
    const rawStatuses = await readTikTokCheckStatuses(page);
    const statuses = typeof rawStatuses === 'string'
      ? { music: rawStatuses, content: rawStatuses }
      : rawStatuses;
    lastStatuses = statuses;
    if (statuses.music === 'ready' && (skipContentCheckLite || statuses.content === 'ready')) return true;
    await page.waitForTimeout(1000);
    control?.throwIfCancelled?.();
  }
  if (lastStatuses.music === 'missing') throw new Error('TikTok Music copyright check status was not found.');
  if (!skipContentCheckLite && lastStatuses.content === 'missing') throw new Error('TikTok Content check lite status was not found.');
  return false;
}

async function publishTikTok(runtime, mediaPaths, caption, control, tiktokOptions = {}) {
  const page = runtime.primaryPage;
  control?.throwIfCancelled?.();
  if (!/^https:\/\/www\.tiktok\.com\/tiktokstudio\/upload(?:\?|$)/i.test(page.url())) {
    await page.goto(PLATFORM_URLS.tiktok, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
    await waitForTikTokStepCooldown(page, control);
  }
  await requireReady(page, 'tiktok');
  control?.throwIfCancelled?.();
  await waitForTikTokStepCooldown(page, control);
  await recoverStaleTikTokUploadPage(page, control);
  await waitForTikTokStepCooldown(page, control);
  await uploadTikTokMedia(page, mediaPaths, control);
  await waitForTikTokStepCooldown(page, control);
  await fillCaption(page, caption, control);
  await waitForTikTokStepCooldown(page, control);
  await scrollTikTokToBottom(page, control);
  await waitForTikTokStepCooldown(page, control);
  control?.setExecutionState?.('waiting', { waitingReason: 'social-platform-check', nextStartAt: null });
  const checksReady = await waitForTikTokMusicCopyrightCheck(page, 180000, tiktokOptions, control);
  await waitForTikTokStepCooldown(page, control);
  control?.setExecutionState?.('running', { waitingReason: null, nextStartAt: null });
  control?.throwIfCancelled?.();
  const button = await findTikTokPostButton(page);
  if (!button) throw new Error('TikTok Post button was not found.');
  await button.click({ timeout: 15000 });
  control?.throwIfCancelled?.();
  await waitForTikTokStepCooldown(page, control);
  const postNowButton = page.getByRole('button', { name: /^Post now$/i }).first();
  const postNowVisible = await postNowButton.waitFor({ state: 'visible', timeout: 2000 }).then(() => true).catch(() => false);
  control?.throwIfCancelled?.();
  if (!checksReady || postNowVisible) await clickTikTokPostNow(page, control);
  const publishConfirmation = await waitForTikTokPublishSuccess(page, 60000, control);
  if (!publishConfirmation.onContentPage) {
    throw new Error('TikTok post confirmation was not found: TikTok Studio did not navigate to /tiktokstudio/content.');
  }
  return { success: true, status: 'posted', platform: 'tiktok', postUrl: page.url() };
}

async function openThreadsComposer(page, control) {
  control?.throwIfCancelled?.();
  const existingEditor = await firstVisible(page, ['[contenteditable="true"]', 'textarea']);
  if (existingEditor) return;
  const compose = await firstVisible(page, [
    'button[aria-label*="thread" i]',
    'button[aria-label*="post" i]',
    '[role="button"]:has-text("Start a thread")',
    '[role="button"]:has-text("New thread")',
  ]);
  if (!compose) throw new Error('Threads composer button was not found.');
  await compose.click({ timeout: 15000 });
  await page.waitForTimeout(500);
  control?.throwIfCancelled?.();
}

async function publishThreads(runtime, mediaPaths, caption, options = {}, control) {
  const page = runtime.primaryPage;
  control?.throwIfCancelled?.();
  await page.goto(PLATFORM_URLS.threads, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
  control?.throwIfCancelled?.();
  await requireReady(page, 'threads');
  await openThreadsComposer(page, control);
  const input = await firstVisible(page, ['input[type="file"]']);
  if (!input) throw new Error('Threads media file input was not found.');
  await input.setInputFiles(mediaPaths);
  control?.throwIfCancelled?.();
  await fillCaption(page, caption, control);
  if (options.dryRun) return { success: true, status: 'test-filled', platform: 'threads', postUrl: page.url() };
  const button = await findPublishButton(page);
  if (!button) throw new Error('Threads Post button was not found.');
  control?.throwIfCancelled?.();
  await button.click({ timeout: 15000 });
  control?.throwIfCancelled?.();
  await page.waitForTimeout(1500);
  control?.throwIfCancelled?.();
  if (await isCheckpoint(page)) return { success: false, status: 'unknown', platform: 'threads', error: 'Threads requested verification after the post action; verify the account manually before retrying.' };
  const text = await visibleText(page);
  if (/posted|published|thread created/i.test(text) || /\/post\//i.test(page.url())) {
    return { success: true, status: 'posted', platform: 'threads', postUrl: page.url() };
  }
  return { success: false, status: 'unknown', platform: 'threads', error: 'Threads post confirmation was not found.' };
}

async function publishSocialPlatform({ manager, platform, accountKey, media, caption, control, taskId, dryRun = false, baseDir, tiktokOptions = {} }) {
  const normalizedPlatform = clean(platform, 30).toLowerCase();
  if (!['tiktok', 'threads'].includes(normalizedPlatform)) throw new Error('Unsupported social platform.');
  if (control?.throwIfCancelled) control.throwIfCancelled();
  const mediaPaths = resolveMediaPaths(baseDir, media);
  control?.setExecutionState?.('waiting', { waitingReason: 'social-window-opening', nextStartAt: null });
  const runtime = await manager.acquire(accountKey, taskId);
  control?.setExecutionState?.('running', { waitingReason: null, nextStartAt: null });
  try {
    if (!runtime.primaryPage || runtime.primaryPage.isClosed?.()) throw new Error(`${normalizedPlatform} Profile Window has no usable page.`);
    // Explicit Stop must be able to interrupt the shared primary page. The
    // social window context itself remains open and is reusable after stop.
    if (control?.registerPage) control.registerPage(runtime.primaryPage, { closeOnStop: true });
    await control?.waitIfPaused?.(`${normalizedPlatform} preparation`);
    control?.throwIfCancelled?.();
    const result = normalizedPlatform === 'tiktok'
      ? await publishTikTok(runtime, mediaPaths, clean(caption, 4000), control, tiktokOptions)
      : await publishThreads(runtime, mediaPaths, clean(caption, 4000), { dryRun }, control);
    if (control?.throwIfCancelled) control.throwIfCancelled();
    return result;
  } catch (error) {
    if (control?.isCancelled?.()) throw error;
    if (error instanceof SocialCheckpointError) return { success: false, status: 'checkpoint', platform: normalizedPlatform, error: error.message };
    if (/post confirmation was not found/i.test(error.message)) return { success: false, status: 'unknown', platform: normalizedPlatform, error: error.message };
    if (/Target page, context or browser has been closed|browser(?: context)? has been closed|page has been closed|navigation failed because page was closed|target closed|browser disconnected|connection closed/i.test(String(error.message || ''))) throw error;
    return { success: false, status: 'failed', platform: normalizedPlatform, error: error.message || `${normalizedPlatform} publish failed.` };
  } finally {
    manager.release(accountKey, taskId);
  }
}

module.exports = { publishSocialPlatform, resolveMediaPath, resolveMediaPaths, uploadTikTokMedia, waitForTikTokMusicCopyrightCheck, waitForTikTokPublishSuccess, clickTikTokPostNow, isCheckpoint, SocialCheckpointError, IMAGE_EXTENSIONS, VIDEO_EXTENSIONS };
