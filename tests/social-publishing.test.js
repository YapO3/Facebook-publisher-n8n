const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { chromium } = require('playwright');
const { createSocialWindowManager, validateSocialConfig } = require('../src/social-window-manager');
const { publishSocialPlatform, resolveMediaPath, resolveMediaPaths, uploadTikTokMedia, waitForTikTokMusicCopyrightCheck, waitForTikTokPublishSuccess, clickTikTokPostNow } = require('../src/social-publisher');

test('social Profile Window config stays on the official host and inside worker storage', () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'social-window-'));
  const valid = validateSocialConfig({ platform: 'tiktok', key: 'tiktok-main', profilePath: 'profiles/social-tiktok', startUrl: 'https://www.tiktok.com/upload' }, baseDir);
  assert.equal(valid.valid, true);
  assert.equal(valid.config.enabled, true);
  const chrome = validateSocialConfig({ platform: 'tiktok', key: 'tiktok-chrome', browser: 'chromium', profilePath: 'profiles/social-tiktok-fresh', startUrl: 'https://www.tiktok.com/' }, baseDir);
  assert.equal(chrome.valid, true);
  assert.equal(chrome.config.browser, 'chromium');

  const invalidHost = validateSocialConfig({ platform: 'threads', key: 'threads-main', profilePath: 'profiles/social-threads', startUrl: 'https://example.com/' }, baseDir);
  assert.equal(invalidHost.valid, false);
  const invalidPath = validateSocialConfig({ platform: 'threads', key: 'threads-main', profilePath: '../outside', startUrl: 'https://www.threads.net/' }, baseDir);
  assert.equal(invalidPath.valid, false);
});

test('TikTok Chrome Profile Window launches a separate persistent Chrome window', async () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'social-chrome-'));
  const configFile = path.join(baseDir, 'social-windows.json');
  fs.writeFileSync(configFile, JSON.stringify([
    { platform: 'tiktok', key: 'tiktok-main', enabled: true, profilePath: 'profiles/social-tiktok', startUrl: 'https://www.tiktok.com/upload' },
    { platform: 'tiktok', key: 'tiktok-chrome', enabled: true, browser: 'chromium', profilePath: 'profiles/social-tiktok-fresh', startUrl: 'https://www.tiktok.com/' },
  ]));
  const calls = [];
  const page = { url: () => 'about:blank', goto: async url => calls.push(url) };
  const context = { pages: () => [page], on: () => {} };
  const manager = createSocialWindowManager({ baseDir, configFile, chromeExecutablePath: 'C:\\Chrome\\chrome.exe', launchPersistentContext: async (profilePath, options) => { calls.push(profilePath, options); return context; } });
  await manager.open('tiktok-chrome');
  assert.equal(calls[0], path.join(baseDir, 'profiles', 'social-tiktok-fresh'));
  assert.equal(calls[1].headless, false);
  assert.equal(calls[1].executablePath, undefined);
  assert.deepEqual(calls[1].args, ['--disable-blink-features=AutomationControlled']);
  assert.equal(calls[2], 'https://www.tiktok.com/');
  assert.equal(manager.configurationState('tiktok-main').valid, true);
});

test('Social Profile Window recreates its primary page after an explicit stop', async () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'social-window-recovery-'));
  const configFile = path.join(baseDir, 'social-windows.json');
  fs.writeFileSync(configFile, JSON.stringify([
    { platform: 'tiktok', key: 'tiktok-main', enabled: true, profilePath: 'profiles/social-tiktok', startUrl: 'https://www.tiktok.com/' },
  ]));
  let oldPageClosed = false;
  const oldPage = { url: () => 'https://www.tiktok.com/', isClosed: () => oldPageClosed };
  const replacementPage = { url: () => 'https://www.tiktok.com/', isClosed: () => false };
  let pages = [oldPage];
  const context = { pages: () => pages, on: () => {}, async close() {} };
  const manager = createSocialWindowManager({ baseDir, configFile, launchPersistentContext: async () => context });

  await manager.acquire('tiktok-main', 'task-1');
  manager.release('tiktok-main', 'task-1');
  oldPageClosed = true;
  pages = [replacementPage];
  const runtime = await manager.acquire('tiktok-main', 'task-2');
  assert.equal(runtime.primaryPage, replacementPage);
  manager.release('tiktok-main', 'task-2');
  await manager.closeAll();
});

test('social media resolution accepts one video or ordered photos inside worker storage', () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'social-media-'));
  fs.mkdirSync(path.join(baseDir, 'uploads'), { recursive: true });
  fs.writeFileSync(path.join(baseDir, 'uploads', 'demo.mp4'), 'test');
  fs.writeFileSync(path.join(baseDir, 'uploads', 'one.jpg'), 'test');
  fs.writeFileSync(path.join(baseDir, 'uploads', 'two.jpg'), 'test');
  assert.equal(resolveMediaPath(baseDir, 'demo.mp4'), path.join(baseDir, 'uploads', 'demo.mp4'));
  assert.deepEqual(resolveMediaPaths(baseDir, ['one.jpg', 'two.jpg']), [path.join(baseDir, 'uploads', 'one.jpg'), path.join(baseDir, 'uploads', 'two.jpg')]);
  assert.throws(() => resolveMediaPaths(baseDir, ['demo.mp4', 'one.jpg']), /cannot mix/);
  assert.throws(() => resolveMediaPaths(baseDir, ['demo.mp4', 'two.jpg', 'one.jpg']), /cannot mix/);
  assert.throws(() => resolveMediaPath(baseDir, '../demo.mp4'), /valid uploaded media file/);
  assert.throws(() => resolveMediaPath(baseDir, 'missing.mp4'), /missing from the worker uploads directory/);
});

test('social publisher does not implement credential or verification input', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'social-publisher.js'), 'utf8');
  assert.doesNotMatch(source, /password.*fill|otp|captcha.*solve|verification code.*fill/i);
  assert.match(source, /Manual .*login or verification is required/);
  assert.match(source, /requested verification after the post action; verify the account manually before retrying/);
});

test('TikTok publisher uploads media, fills caption, scrolls, clicks Post and ends', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'social-publisher.js'), 'utf8');
  assert.match(source, /https:\/\/www\.tiktok\.com\/tiktokstudio\/upload\?from=webapp&tab=video/);
  assert.match(source, /uploadTikTokMedia/);
  assert.match(source, /Select video/);
  assert.match(source, /Select video to upload/);
  assert.match(source, /waitForEvent\('filechooser'/);
  assert.match(source, /setFiles\(mediaPaths\)/);
  assert.match(source, /attempt < 120/);
  assert.match(source, /waitForTimeout\(500\)/);
  assert.match(source, /text=Select video/);
  assert.match(source, /state: 'attached'/);
  assert.match(source, /await editor\.fill\(''\)/);
  assert.match(source, /async function scrollTikTokToBottom\(page, control\)/);
  assert.match(source, /document\.documentElement\.scrollHeight/);
  assert.match(source, /async function findTikTokPostButton\(page\)/);
  assert.match(source, /async function clickTikTokPostNow\(page, control\)/);
  assert.match(source, /Content check lite/);
  assert.match(source, /timeoutMs = 180000/);
  assert.match(source, /Post now/);
  assert.match(source, /return \{ success: true, status: 'posted', platform: 'tiktok', postUrl: page\.url\(\) \};/);
  const captionIndex = source.indexOf('await fillCaption(page, caption, control);');
  const scrollIndex = source.indexOf('await scrollTikTokToBottom(page, control);', captionIndex);
  const checkIndex = source.indexOf('await waitForTikTokMusicCopyrightCheck(page, 180000, tiktokOptions, control);', scrollIndex);
  const buttonIndex = source.indexOf('await button.click', scrollIndex);
  const postNowIndex = source.indexOf('await clickTikTokPostNow(page, control);', buttonIndex);
  const confirmationIndex = source.indexOf('await waitForTikTokPublishSuccess(page, 60000, control);', buttonIndex);
  const returnIndex = source.indexOf("return { success: true, status: 'posted'", captionIndex);
  assert.ok(scrollIndex > captionIndex);
  assert.ok(checkIndex > scrollIndex);
  assert.ok(buttonIndex > checkIndex);
  assert.ok(buttonIndex > scrollIndex);
  assert.ok(postNowIndex > buttonIndex);
  assert.ok(confirmationIndex > buttonIndex);
  assert.ok(returnIndex > scrollIndex);
  assert.ok(returnIndex > confirmationIndex);
  assert.match(source, /tiktokstudio\/content/);
  assert.match(source, /TIKTOK_STEP_COOLDOWN_MS = 2000/);
  assert.doesNotMatch(source, /cancelTikTokExitPrompt|Are you sure you want to exit|waitForTikTokPostResult|findTikTokSubmitButton|waitForTimeout\(5000\)|\b10000\b/);
  assert.doesNotMatch(source.slice(scrollIndex, returnIndex), /Schedule|modal|cancelTikTokExitPrompt|Are you sure you want to exit/i);
});

test('TikTok uploader handles a delayed blue dropzone and native file chooser', async () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tiktok-upload-'));
  const mediaPath = path.join(baseDir, 'demo.mp4');
  fs.writeFileSync(mediaPath, 'test video');
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent('<div id="app"></div><script>setTimeout(() => { const button = document.createElement("button"); button.textContent = "Select video to upload"; button.onclick = () => { const input = document.createElement("input"); input.type = "file"; document.body.append(input); input.click(); }; document.querySelector("#app").append(button); }, 250);</script>');
    await uploadTikTokMedia(page, [mediaPath]);
    assert.equal(await page.locator('input[type="file"]').evaluate(input => input.files.length), 1);
  } finally {
    await browser.close();
  }
});

test('TikTok uploader accepts an aria-labelled upload control', async () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tiktok-upload-label-'));
  const mediaPath = path.join(baseDir, 'demo.mp4');
  fs.writeFileSync(mediaPath, 'test video');
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent('<button aria-label="Upload video" onclick="const input = document.createElement(\'input\'); input.type = \'file\'; document.body.append(input); input.click();">Upload</button>');
    await uploadTikTokMedia(page, [mediaPath]);
    assert.equal(await page.locator('input[type="file"]').evaluate(input => input.files.length), 1);
  } finally {
    await browser.close();
  }
});

test('TikTok caption flow waits for both checks, scrolls an internal Studio container, clicks Post and ends', async () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tiktok-scroll-'));
  fs.mkdirSync(path.join(baseDir, 'uploads'), { recursive: true });
  fs.writeFileSync(path.join(baseDir, 'uploads', 'demo.mp4'), 'test video');
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 800, height: 400 } });
    await page.setContent('<input type="file"><div contenteditable="true"></div><main id="scroll-root" style="height:300px;overflow:auto"><div style="height:2000px"></div><section id="copyright-check"><div>Music copyright check</div><div id="copyright-status">Checking in progress. This will take about 30 seconds.</div></section><section id="content-check"><div>Content check lite</div><div id="content-status">Checking in progress. This will take about 10 minutes.</div></section><button id="post" onclick="if(document.querySelector(\'#copyright-status\').textContent.includes(\'No issues found.\') && document.querySelector(\'#content-status\').textContent.includes(\'No issues found.\')) this.dataset.clicked=\'true\'; else this.dataset.early=\'true\'">Post</button></main><script>setTimeout(() => { document.querySelector(\'#copyright-status\').textContent = \'No issues found.\'; }, 50); setTimeout(() => { document.querySelector(\'#content-status\').textContent = \'No issues found. However, your video could still be removed later if it violates our Community Guidelines.\'; }, 100);</script>');
    let currentUrl = 'https://www.tiktok.com/tiktokstudio/upload?from=webapp&tab=video';
    page.url = () => currentUrl;
    page.goto = async () => {};
    page.waitForURL = async () => { currentUrl = 'https://www.tiktok.com/tiktokstudio/content'; };
    const manager = { acquire: async () => ({ primaryPage: page }), release: () => {} };
    const result = await publishSocialPlatform({ manager, platform: 'tiktok', accountKey: 'tiktok-test', media: 'demo.mp4', caption: 'Caption verification', taskId: 'test', baseDir });
    const position = await page.locator('#scroll-root').evaluate(element => ({ top: element.scrollTop, max: element.scrollHeight - element.clientHeight }));
    assert.equal(result.status, 'posted');
    assert.equal(position.top, position.max);
    assert.equal(await page.locator('#post').getAttribute('data-clicked'), 'true');
    assert.equal(await page.locator('#post').getAttribute('data-early'), null);
  } finally {
    await browser.close();
  }
});

test('TikTok check gate waits while either check is in progress', async () => {
  const states = ['checking', 'checking', 'ready'];
  const waits = [];
  const page = {
    evaluate: async () => states.shift(),
    waitForTimeout: async milliseconds => waits.push(milliseconds),
  };
  assert.equal(await waitForTikTokMusicCopyrightCheck(page, 3000), true);
  assert.deepEqual(waits, [1000, 1000]);
});

test('TikTok check gate waits for check statuses that mount after upload', async () => {
  const states = [
    { music: 'missing', content: 'missing' },
    { music: 'checking', content: 'checking' },
    { music: 'ready', content: 'ready' },
  ];
  const waits = [];
  const page = {
    evaluate: async () => states.shift(),
    waitForTimeout: async milliseconds => waits.push(milliseconds),
  };
  assert.equal(await waitForTikTokMusicCopyrightCheck(page, 3000), true);
  assert.deepEqual(waits, [1000, 1000]);
});

test('TikTok check gate can skip Content check lite', async () => {
  const states = [
    { music: 'checking', content: 'checking' },
    { music: 'ready', content: 'checking' },
  ];
  const waits = [];
  const page = {
    evaluate: async () => states.shift(),
    waitForTimeout: async milliseconds => waits.push(milliseconds),
  };
  assert.equal(await waitForTikTokMusicCopyrightCheck(page, 3000, { skipContentCheckLite: true, contentCheckWaitSec: 10 }), true);
  assert.deepEqual(waits, [1000]);
});

test('TikTok check gate returns timeout after three minutes without throwing', async () => {
  const page = {
    evaluate: async () => 'checking',
    waitForTimeout: async () => new Promise(resolve => setTimeout(resolve, 2)),
  };
  assert.equal(await waitForTikTokMusicCopyrightCheck(page, 1), false);
});

test('TikTok timeout confirmation clicks Post now', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent('<button id="post" onclick="document.querySelector(\'#post-now\').hidden=false">Post</button><button id="post-now" hidden onclick="this.dataset.clicked=\'true\'">Post now</button>');
    await page.locator('#post').click();
    await clickTikTokPostNow(page);
    assert.equal(await page.locator('#post-now').getAttribute('data-clicked'), 'true');
  } finally {
    await browser.close();
  }
});

test('TikTok flow reuses the active upload page without navigating away', async () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tiktok-upload-page-'));
  fs.mkdirSync(path.join(baseDir, 'uploads'), { recursive: true });
  fs.writeFileSync(path.join(baseDir, 'uploads', 'demo.mp4'), 'test video');
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 800, height: 400 } });
    await page.setContent('<input type="file"><div contenteditable="true"></div><section><div>Music copyright check</div><div>No issues found.</div></section><section><div>Content check lite</div><div>No issues found. However, your video could still be removed later if it violates our Community Guidelines.</div></section><button>Post</button>');
    let navigations = 0;
    let currentUrl = 'https://www.tiktok.com/tiktokstudio/upload?from=webapp&tab=video';
    page.url = () => currentUrl;
    page.goto = async () => { navigations += 1; };
    page.waitForURL = async () => { currentUrl = 'https://www.tiktok.com/tiktokstudio/content'; };
    const manager = { acquire: async () => ({ primaryPage: page }), release: () => {} };
    const result = await publishSocialPlatform({ manager, platform: 'tiktok', accountKey: 'tiktok-test', media: 'demo.mp4', caption: 'Caption verification', taskId: 'test', baseDir });
    assert.equal(result.status, 'posted');
    assert.equal(navigations, 0);
  } finally {
    await browser.close();
  }
});

test('Social Stop aborts before the next browser action after an in-flight wait', async () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'social-stop-'));
  fs.mkdirSync(path.join(baseDir, 'uploads'), { recursive: true });
  fs.writeFileSync(path.join(baseDir, 'uploads', 'demo.mp4'), 'test video');
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent('<input type="file"><div contenteditable="true"></div><section><div>Music copyright check</div><div>No issues found.</div></section><section><div>Content check lite</div><div>No issues found.</div></section><button id="post" onclick="this.dataset.clicked=\'true\'">Post</button>');
    let currentUrl = 'https://www.tiktok.com/tiktokstudio/upload?from=webapp&tab=video';
    let cancelled = false;
    page.url = () => currentUrl;
    page.goto = async () => {};
    page.waitForURL = async () => { currentUrl = 'https://www.tiktok.com/tiktokstudio/content'; };
    const waitForTimeout = page.waitForTimeout.bind(page);
    page.waitForTimeout = async milliseconds => {
      if (milliseconds === 2000) cancelled = true;
      await waitForTimeout(0);
    };
    const control = {
      isCancelled: () => cancelled,
      throwIfCancelled() { if (cancelled) throw new Error('Task cancelled'); },
      waitIfPaused: async () => {},
      setExecutionState() {},
      registerPage() {},
      unregisterPage() {},
    };
    const manager = { acquire: async () => ({ primaryPage: page }), release: () => {} };
    await assert.rejects(
      publishSocialPlatform({ manager, platform: 'tiktok', accountKey: 'tiktok-test', media: 'demo.mp4', caption: 'Stop verification', taskId: 'test', baseDir, control }),
      /Task cancelled/
    );
    assert.equal(await page.locator('#post').getAttribute('data-clicked'), null);
  } finally {
    await browser.close();
  }
});

test('TikTok clicks Post now when the confirmation modal appears after ready checks', async () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tiktok-post-now-modal-'));
  fs.mkdirSync(path.join(baseDir, 'uploads'), { recursive: true });
  fs.writeFileSync(path.join(baseDir, 'uploads', 'demo.mp4'), 'test video');
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent('<input type="file"><div contenteditable="true"></div><section><div>Music copyright check</div><div>No issues found.</div></section><section><div>Content check lite</div><div>No issues found.</div></section><button id="post" onclick="document.querySelector(\'#post-now\').hidden=false">Post</button><button id="post-now" hidden onclick="this.dataset.clicked=\'true\'">Post now</button>');
    let currentUrl = 'https://www.tiktok.com/tiktokstudio/upload?from=webapp&tab=video';
    page.url = () => currentUrl;
    page.goto = async () => {};
    page.waitForURL = async () => { currentUrl = 'https://www.tiktok.com/tiktokstudio/content'; };
    const manager = { acquire: async () => ({ primaryPage: page }), release: () => {} };
    const result = await publishSocialPlatform({ manager, platform: 'tiktok', accountKey: 'tiktok-test', media: 'demo.mp4', caption: 'Post now modal verification', taskId: 'test', baseDir });
    assert.equal(result.status, 'posted');
    assert.equal(await page.locator('#post-now').getAttribute('data-clicked'), 'true');
  } finally {
    await browser.close();
  }
});

test('TikTok publisher inserts a two-second cooldown after each page stage', async () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tiktok-cooldown-'));
  fs.mkdirSync(path.join(baseDir, 'uploads'), { recursive: true });
  fs.writeFileSync(path.join(baseDir, 'uploads', 'demo.mp4'), 'test video');
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 800, height: 400 } });
    await page.setContent('<input type="file"><div contenteditable="true"></div><section><div>Music copyright check</div><div>No issues found.</div></section><section><div>Content check lite</div><div>No issues found.</div></section><button>Post</button>');
    let currentUrl = 'https://www.tiktok.com/tiktokstudio/upload?from=webapp&tab=video';
    page.url = () => currentUrl;
    page.goto = async () => {};
    page.waitForURL = async () => { currentUrl = 'https://www.tiktok.com/tiktokstudio/content'; };
    const waits = [];
    page.waitForTimeout = async milliseconds => waits.push(milliseconds);
    const manager = { acquire: async () => ({ primaryPage: page }), release: () => {} };
    const result = await publishSocialPlatform({ manager, platform: 'tiktok', accountKey: 'tiktok-test', media: 'demo.mp4', caption: 'Cooldown verification', taskId: 'test', baseDir });
    assert.equal(result.status, 'posted');
    assert.deepEqual(waits, [2000, 2000, 2000, 2000, 2000, 2000, 2000]);
  } finally {
    await browser.close();
  }
});

test('TikTok publish confirmation requires content navigation even when the toast is visible', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent('<div>Video published</div>');
    let currentUrl = 'https://www.tiktok.com/tiktokstudio/upload?from=webapp&tab=video';
    page.url = () => currentUrl;
    page.waitForURL = async () => { currentUrl = 'https://www.tiktok.com/tiktokstudio/content'; };
    const confirmed = await waitForTikTokPublishSuccess(page, 100);
    assert.deepEqual(confirmed, { onContentPage: true, toastSeen: true });

    currentUrl = 'https://www.tiktok.com/tiktokstudio/upload?from=webapp&tab=video';
    page.waitForURL = async () => { throw new Error('navigation did not happen'); };
    page.waitForTimeout = async () => {};
    const unconfirmed = await waitForTikTokPublishSuccess(page, 5);
    assert.equal(unconfirmed.onContentPage, false);
    assert.equal(unconfirmed.toastSeen, true);
  } finally {
    await browser.close();
  }
});

test('TikTok flow reloads a stale upload page before looking for media controls', async () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tiktok-stale-upload-'));
  fs.mkdirSync(path.join(baseDir, 'uploads'), { recursive: true });
  fs.writeFileSync(path.join(baseDir, 'uploads', 'demo.mp4'), 'test video');
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent('<div>Previous post finished</div>');
    let reloads = 0;
    let currentUrl = 'https://www.tiktok.com/tiktokstudio/upload?from=webapp&tab=video';
    page.url = () => currentUrl;
    page.goto = async () => { throw new Error('stale upload page must recover with reload'); };
    page.waitForURL = async () => { currentUrl = 'https://www.tiktok.com/tiktokstudio/content'; };
    page.reload = async () => {
      reloads += 1;
      await page.setContent('<input type="file"><div contenteditable="true"></div><section><div>Music copyright check</div><div>No issues found.</div></section><section><div>Content check lite</div><div>No issues found.</div></section><button>Post</button>');
    };
    const manager = { acquire: async () => ({ primaryPage: page }), release: () => {} };
    const result = await publishSocialPlatform({ manager, platform: 'tiktok', accountKey: 'tiktok-test', media: 'demo.mp4', caption: 'Caption verification', taskId: 'test', baseDir });
    assert.equal(result.status, 'posted');
    assert.equal(reloads, 1);
  } finally {
    await browser.close();
  }
});

test('Social Post stays directly routable and visible in the restored Sidebar', () => {
  const sidebar = fs.readFileSync(path.join(__dirname, '..', 'public', 'partials', 'sidebar.html'), 'utf8');
  const publish = fs.readFileSync(path.join(__dirname, '..', 'public', 'partials', 'publish.html'), 'utf8');
  const router = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'shell-router.js'), 'utf8');
  const partial = fs.readFileSync(path.join(__dirname, '..', 'public', 'partials', 'social-publisher.html'), 'utf8');
  const page = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'social-publisher.js'), 'utf8');
  const pageShell = fs.readFileSync(path.join(__dirname, '..', 'public', 'social-publisher.html'), 'utf8');
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(sidebar, /data-nav-url="social-publisher\.html"/);
  assert.match(publish, /goPage\('social-publisher\.html'\)/);
  assert.match(router, /social-publisher\.html/);
  assert.match(pageShell, /data-modals="partials\/modals\.html"/);
  assert.match(pageShell, /js\/state-stream\.js[\s\S]*js\/schedule-post\.js[\s\S]*js\/social-publisher\.js/);
  assert.doesNotMatch(partial, /tiktokPublishMode|socialRunAt|Schedule only/);
  assert.doesNotMatch(partial, /value="threads"/);
  assert.match(page, /platforms: \['tiktok'\]/);
  assert.match(page, /startImmediately: true/);
  assert.doesNotMatch(page, /tiktokPublishMode|tiktokScheduledAt|5-minute increments|socialDefaultTime/);
  assert.match(page, /showToast\('TikTok Post task started; check Activity for the result'/);
  assert.match(page, /Video published confirmation verified/);
  assert.match(partial, /clicks Post and this new flow ends/);
  assert.doesNotMatch(page, /socialPlatform.*threads/);
  assert.match(page, /fetch\('\/schedules'/);
  assert.match(page, /accountBindings/);
  assert.match(page, /tiktok-chrome/);
  assert.match(partial, /socialActivityLogs/);
  assert.match(partial, /socialActivityHistory/);
  assert.match(page, /fetch\('\/schedules'\)/);
  assert.match(page, /fetch\('\/history'\)/);
  assert.match(page, /socialResults/);
  assert.match(page, /test-filled.*Caption ready/);
  assert.doesNotMatch(server, /normalizeTikTokPublishMode|tiktokPublishMode|tiktokScheduledAt|5-minute increments/);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'history-page.js'), 'utf8'), /TikTok/);
  assert.match(server, /claimPendingSchedule\(db, id\)/);
  assert.match(server, /Immediate start is available only for TikTok Social Post/);
});

test('TikTok Pending exposes the direct quick-upload Add Post entry point', () => {
  const pageShell = fs.readFileSync(path.join(__dirname, '..', 'public', 'tiktok-post.html'), 'utf8');
  const tiktokPartial = fs.readFileSync(path.join(__dirname, '..', 'public', 'partials', 'tiktok-post.html'), 'utf8');
  const tiktokPage = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'tiktok-post.js'), 'utf8');
  const schedulePage = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'schedule-post.js'), 'utf8');
  const contentCss = fs.readFileSync(path.join(__dirname, '..', 'public', 'css', 'content-library.css'), 'utf8');
  const aiModal = fs.readFileSync(path.join(__dirname, '..', 'public', 'partials', 'social-ai-modal.html'), 'utf8');
  assert.match(pageShell, /css\/content-library\.css/);
  assert.match(pageShell, /partials\/social-ai-modal\.html/);
  assert.match(pageShell, /js\/content-library\.js/);
  assert.match(tiktokPage, /function mountTikTokAiSocialModal/);
  assert.match(tiktokPage, /function openTikTokAiPostModal/);
  assert.match(tiktokPage, /ensureSocialTitleField/);
  assert.match(tiktokPartial, /id="tiktokPostSettingsModal"/);
  assert.match(aiModal, /id="socialCopyModal"/);
  assert.match(aiModal, /id="regenerateSocialCaptionButton"/);
  assert.match(schedulePage, /pageLabel === 'TikTok Post'/);
  assert.match(schedulePage, /openTikTokQuickFilePicker\(\)/);
  assert.match(schedulePage, /title="Upload a TikTok video"/);
  assert.match(contentCss, /body\[data-page="schedule"\]\[data-page-label="TikTok Post"\]/);
});

test('Social Post schedule tab keeps details below the calendar and uses fixed daily time', () => {
  const partial = fs.readFileSync(path.join(__dirname, '..', 'public', 'partials', 'social-publisher.html'), 'utf8');
  const page = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'social-publisher.js'), 'utf8');
  const schedulePage = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'schedule-post.js'), 'utf8');
  const worker = fs.readFileSync(path.join(__dirname, '..', 'src', 'social-publisher.js'), 'utf8');
  const pageShell = fs.readFileSync(path.join(__dirname, '..', 'public', 'social-publisher.html'), 'utf8');
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const rules = fs.readFileSync(path.join(__dirname, '..', 'CODE_RULES.md'), 'utf8');
  assert.match(partial, /data-social-tab="schedule"/);
  assert.match(partial, /id="socialCalendarGrid"/);
  assert.match(page, /function socialCalendarStatusCounts/);
  assert.match(partial, /social-calendar-bar--pending/);
  assert.match(partial, /social-calendar-bar--finished/);
  assert.match(partial, /social-calendar-bar--failed/);
  assert.match(partial, /social-calendar-day__circle/);
  assert.match(partial, /id="socialDayDetails"/);
  assert.match(partial, /id="socialDayDetails" class="schedule-board"/);
  assert.match(partial, /id="socialScheduleDetailModal"/);
  assert.match(partial, /social-detail-modal__media/);
  assert.match(partial, /id="socialAddScheduleModal" class="social-detail-modal"/);
  assert.match(pageShell, /<div id="slot-modals"><\/div>/);
  assert.match(partial, /<select id="socialScheduleDraftSelect"/);
  assert.match(partial, /<textarea id="socialAddScheduleMessage"/);
  assert.match(partial, /oninput="resizeSocialScheduleMessage\(\)"/);
  assert.match(partial, /social-add-schedule__message \{[^}]*overflow:hidden/);
  assert.match(page, /function openSocialScheduleDetails/);
  assert.match(page, /controls preload="metadata"/);
  assert.match(page, /function closeSocialScheduleDetails/);
  assert.match(page, /function renderSocialAddSchedulePreview/);
  assert.match(page, /function resizeSocialScheduleMessage/);
  assert.match(partial, /onchange="renderSocialAddSchedulePreview\(\)"/);
  assert.match(page, /socialScheduleDraftSelect/);
  assert.match(page, /message: message\?\.value \?\? ''/);
  assert.doesNotMatch(page, /socialScheduleDraftOptions input\[type="checkbox"\]/);
  assert.match(page, /PENDING/);
  assert.match(page, /RUNNING/);
  assert.match(page, /FINISHED/);
  assert.match(page, /schedule-column__body/);
  assert.match(page, /schedule-post-card__media/);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'public', 'css', 'schedule.css'), 'utf8'), /body\[data-page="social-publisher"\] \.schedule-column--failed \.schedule-column__body,[\s\S]*grid-template-columns:repeat\(6,minmax\(0,1fr\)\)/);
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '..', 'public', 'css', 'schedule.css'), 'utf8'), /body\[data-page="social-publisher"\] \.schedule-column--running \.schedule-post-card:only-of-type\{grid-column:1 \/ -1\}/);
  assert.match(page, /schedule-status--pending/);
  assert.match(pageShell, /css\/schedule\.css/);
  assert.match(page, /function socialScheduleCountdownText/);
  assert.match(page, /data-social-countdown/);
  assert.match(page, /setInterval\(updateSocialScheduleCountdowns, 1000\)/);
  assert.match(partial, /social-schedule-card__countdown/);
  assert.match(page, /FAILED/);
  assert.match(page, /STOPPED/);
  assert.match(partial, /openSocialScheduleSettings/);
  assert.match(partial, /openSocialAddSchedule/);
  assert.match(page, /fetch\('\/settings\/social-schedule'\)/);
  assert.match(page, /draftId, message: message\?\.value \?\? '', runAt, waitSec: 120/);
  assert.match(page, /function selectSocialCalendarDate/);
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'schedule-post.js'), 'utf8'), /return s\.status === 'pending' && s\.runAt <= Date\.now\(\) && !taskControlState\.paused \? 'running' : s\.status/);
  assert.match(schedulePage, /social-window-opening/);
  assert.match(schedulePage, /social-platform-check/);
  assert.match(worker, /social-window-opening/);
  assert.match(worker, /social-platform-check/);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'schedule-post.js'), 'utf8'), /document\.body\?\.dataset\.page === 'social-publisher'/);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'schedule-post.js'), 'utf8'), /renderSocialDayDetails\(\)/);
  assert.match(page, /function renderSocialDayDetails/);
  assert.match(page, /typeof schedCard === 'function' \? schedCard/);
  assert.match(page, /function socialScheduleAddDate/);
  assert.match(page, /modal.hidden = false/);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'schedule-post.js'), 'utf8'), /function openScheduleCardDetails/);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'schedule-post.js'), 'utf8'), /onclick=\"openScheduleCardDetails\(' \+ s\.id \+ '\)/);
  assert.doesNotMatch(page, /openScheduleClearModal/);
  assert.match(partial, /id="scheduleRetryChoiceModal"/);
  assert.match(partial, /id="scheduleClearModal"/);
  assert.match(partial, /schedule-create-btn social-button primary/);
  assert.match(server, /app\.get\('\/settings\/social-schedule'/);
  assert.match(server, /app\.post\('\/settings\/social-schedule'/);
  assert.match(server, /DEFAULT_SOCIAL_SCHEDULE_TIME = '09:00'/);
  assert.match(server, /parsedDraft\.message = body\.message\.slice\(0, 2200\)/);
  assert.match(server, /parsedDraft\.messageHtml = ''/);
  assert.match(server, /function socialScheduleTargets/);
  assert.match(server, /const resolvedPlatforms = platforms\.length \? platforms : \['tiktok'\]/);
  assert.match(server, /accountBindings\.tiktok = 'tiktok-chrome'/);
  assert.match(server, /parsedDraft\.platforms = targets\.platforms/);
  assert.match(partial, /width: 100%; max-width: none/);
  assert.match(partial, /Select the TikTok content/);
  assert.match(rules, /\[RULE: settings\.social-schedule\]/);
});

test('schedule card badges identify the social publication platform', () => {
  const schedulePage = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'schedule-post.js'), 'utf8');
  const socialPage = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'social-publisher.js'), 'utf8');
  assert.match(schedulePage, /const socialLabel = platforms\.includes\('tiktok'\).*'TikTok'.*platforms\.includes\('facebook'\).*'Facebook'.*'Social'/);
  assert.match(schedulePage, /isSocial \? icon\('globe', 10\) \+ ' ' \+ socialLabel/);
  assert.match(socialPage, /const platformLabel = platform === 'tiktok' \? 'TikTok' : platform === 'facebook' \? 'Facebook' : 'Social'/);
  assert.match(socialPage, /icon\('globe', 10\).*platformLabel/);
});

test('scheduled Facebook cards identify the Home/Page destination', () => {
  const schedulePage = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'schedule-post.js'), 'utf8');
  assert.match(schedulePage, /const isScheduledFacebookHome = d\?\.mode === 'group'/);
  assert.match(schedulePage, /Facebook Home\/Page/);
});

test('failed and stopped retries preserve independent dimmed terminal cards', () => {
  const schedulePage = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'schedule-post.js'), 'utf8');
  const socialPage = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'social-publisher.js'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'css', 'schedule.css'), 'utf8');
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const mysql = fs.readFileSync(path.join(__dirname, '..', 'src', 'mysql-local-database.js'), 'utf8');
  const rules = fs.readFileSync(path.join(__dirname, '..', 'CODE_RULES.md'), 'utf8');
  assert.match(server, /add_schedule_retry_relation/);
  assert.match(server, /retryOf/);
  assert.match(server, /INSERT INTO schedules[\s\S]*retryOf/);
  assert.doesNotMatch(server, /UPDATE schedules SET status='pending',[\s\S]*WHERE id=\? AND status IN \('failed','stopped'\)/);
  assert.match(mysql, /retryOf BIGINT NULL/);
  assert.match(schedulePage, /function scheduleTerminalCompare/);
  assert.match(schedulePage, /schedule-post-card--retried/);
  assert.match(socialPage, /scheduleTerminalCompare/);
  assert.match(css, /schedule-post-card--retried[\s\S]*opacity:\.58/);
  assert.match(rules, /Each retry row stores its parent terminal Schedule ID/);
});

test('schedule cards explain due pending waits and Social failure reasons', () => {
  const schedulePage = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'schedule-post.js'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'css', 'schedule.css'), 'utf8');
  assert.match(schedulePage, /function schedulePendingLabel/);
  assert.match(schedulePage, /Waiting for scheduler/);
  assert.match(schedulePage, /function scheduleFailureReason/);
  assert.match(schedulePage, /socialResults/);
  assert.match(schedulePage, /const failureReason = scheduleFailureReason/);
  assert.match(css, /schedule-error[\s\S]*white-space:normal[\s\S]*text-overflow:clip/);
});
