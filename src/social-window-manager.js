const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

// [RULE: publish.social-window]
const SUPPORTED_PLATFORMS = new Set(['tiktok', 'threads']);
const SUPPORTED_BROWSERS = new Set(['chromium', 'chrome']);
const ALLOWED_HOSTS = {
  tiktok: /(^|\.)tiktok\.com$/i,
  threads: /(^|\.)threads\.net$/i,
};

function resolveChromeExecutable(preferredPath = '') {
  const candidates = [
    preferredPath,
    process.env.PUBLISHER_CHROME_EXECUTABLE,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe') : '',
  ].filter(Boolean);
  return candidates.find(candidate => fs.existsSync(candidate)) || '';
}

function clean(value, max = 500) {
  return String(value ?? '').trim().slice(0, max);
}

function validateSocialConfig(input, baseDir) {
  const platform = clean(input?.platform, 30).toLowerCase();
  const key = clean(input?.key, 80);
  const profilePath = clean(input?.profilePath, 1000).replace(/\\/g, '/').replace(/^\.\//, '');
  const startUrl = clean(input?.startUrl, 2000);
  const browser = clean(input?.browser, 30).toLowerCase() || 'chromium';
  const errors = [];
  if (!SUPPORTED_PLATFORMS.has(platform)) errors.push('platform must be tiktok or threads');
  if (!SUPPORTED_BROWSERS.has(browser)) errors.push('browser must be chromium or chrome');
  if (!/^[a-z0-9][a-z0-9_-]{1,79}$/i.test(key)) errors.push('key must contain only letters, numbers, _ or -');
  if (!profilePath || path.posix.isAbsolute(profilePath) || profilePath.split('/').includes('..')) {
    errors.push('profilePath must be a relative path inside the worker directory');
  }
  let parsedUrl;
  try { parsedUrl = new URL(startUrl); } catch (_) { errors.push('startUrl must be a valid URL'); }
  if (parsedUrl && (parsedUrl.protocol !== 'https:' || !ALLOWED_HOSTS[platform]?.test(parsedUrl.hostname))) {
    errors.push('startUrl must use the official platform host');
  }
  const profileAbsolutePath = profilePath ? path.resolve(baseDir, profilePath) : '';
  const root = path.resolve(baseDir);
  if (profileAbsolutePath && (profileAbsolutePath === root || !profileAbsolutePath.startsWith(root + path.sep))) {
    errors.push('profilePath must stay inside the worker directory');
  }
  return {
    valid: errors.length === 0,
    errors,
    config: errors.length === 0 ? {
      platform,
      key,
      browser,
      enabled: input?.enabled !== false,
      profilePath,
      profileAbsolutePath,
      startUrl: parsedUrl.toString(),
    } : null,
  };
}

function createSocialWindowManager(options = {}) {
  const baseDir = options.baseDir || path.join(__dirname, '..');
  const configFile = options.configFile || path.join(baseDir, 'data', 'social-windows.json');
  const launchPersistentContext = options.launchPersistentContext || ((profilePath, launchOptions) => chromium.launchPersistentContext(profilePath, launchOptions));
  const chromeExecutablePath = resolveChromeExecutable(options.chromeExecutablePath);
  const windows = new Map();
  const openings = new Map();

  function loadConfigs() {
    try {
      const parsed = JSON.parse(fs.readFileSync(configFile, 'utf8'));
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) { return []; }
  }

  function saveConfigs(configs) {
    fs.mkdirSync(path.dirname(configFile), { recursive: true });
    fs.writeFileSync(configFile, JSON.stringify(configs, null, 2));
  }

  function configFor(key) {
    return loadConfigs().find(config => String(config.key) === String(key)) || null;
  }

  function configurationState(key) {
    const raw = configFor(key);
    const validation = validateSocialConfig(raw || {}, baseDir);
    return {
      exists: Boolean(raw),
      enabled: Boolean(raw && raw.enabled !== false),
      valid: validation.valid,
      platform: validation.config?.platform || clean(raw?.platform, 30).toLowerCase(),
      key: String(key),
      profileFolder: validation.config?.profileAbsolutePath ? path.basename(validation.config.profileAbsolutePath) : '',
      startUrl: validation.config?.startUrl || '',
      error: validation.errors.join('; '),
    };
  }

  function configuredWindows() {
    return loadConfigs().map(config => {
      const state = configurationState(config.key);
      const runtime = windows.get(String(config.key));
      return {
        ...state,
        windowOpen: Boolean(runtime?.context),
        status: runtime?.status || (state.valid && state.enabled ? 'closed' : 'invalid_config'),
        currentTaskId: runtime?.currentTaskId || null,
        lastError: runtime?.lastError || '',
      };
    });
  }

  function assertConfigured(key) {
    const raw = configFor(key);
    const validation = validateSocialConfig(raw || {}, baseDir);
    if (!raw || raw.enabled === false || !validation.valid) {
      throw Object.assign(new Error(validation.errors.join('; ') || 'Configure and enable this social Profile Window first.'), { code: 'social_window_not_configured' });
    }
    return validation.config;
  }

  async function launchWindow(key) {
    const config = assertConfigured(key);
    const existing = windows.get(config.key);
    if (existing?.context) return existing;
    fs.mkdirSync(config.profileAbsolutePath, { recursive: true });
    let context;
    try {
      const launchOptions = {
        headless: false,
        viewport: null,
        locale: 'en-US',
        args: ['--disable-blink-features=AutomationControlled'],
      };
      if (config.browser === 'chrome') {
        if (!chromeExecutablePath) throw Object.assign(new Error('Google Chrome executable was not found.'), { code: 'chrome_not_found' });
        launchOptions.executablePath = chromeExecutablePath;
      }
      context = await launchPersistentContext(config.profileAbsolutePath, launchOptions);
    } catch (error) {
      if (error.code === 'chrome_not_found') throw error;
      throw Object.assign(new Error(`${config.platform} Profile is locked or could not be opened safely.`), { code: 'social_profile_locked', cause: error });
    }
    const primaryPage = context.pages()[0] || await context.newPage();
    const runtime = { ...config, context, primaryPage, status: 'opening', currentTaskId: null, lastError: '' };
    windows.set(config.key, runtime);
    context.on('close', () => {
      if (windows.get(config.key) === runtime) {
        runtime.context = null;
        runtime.primaryPage = null;
        runtime.status = 'closed';
      }
    });
    if (!primaryPage.url() || primaryPage.url() === 'about:blank') {
      await primaryPage.goto(config.startUrl, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(error => { runtime.lastError = error.message; });
    }
    runtime.status = 'open';
    return runtime;
  }

  async function open(key, options = {}) {
    const normalizedKey = clean(key, 80);
    const existing = windows.get(normalizedKey);
    const requestedTaskId = clean(options.taskId, 120);
    if (existing?.context) {
      if (existing.currentTaskId && existing.currentTaskId !== requestedTaskId) {
        throw Object.assign(new Error('This social Profile Window is already being used by another task.'), { code: 'social_window_busy' });
      }
      return existing;
    }
    if (openings.has(normalizedKey)) return openings.get(normalizedKey);
    const promise = launchWindow(normalizedKey).finally(() => openings.delete(normalizedKey));
    openings.set(normalizedKey, promise);
    return promise;
  }

  async function ensurePrimaryPage(runtime) {
    if (!runtime?.context) return runtime;
    if (runtime.primaryPage && !runtime.primaryPage.isClosed?.()) return runtime;
    runtime.primaryPage = runtime.context.pages()[0] || await runtime.context.newPage();
    runtime.status = 'open';
    return runtime;
  }

  async function acquire(key, taskId) {
    const requestedTaskId = clean(taskId, 120);
    if (!requestedTaskId) throw Object.assign(new Error('A social publish task ID is required.'), { code: 'social_task_required' });
    const runtime = await open(key, { taskId: requestedTaskId });
    if (runtime.currentTaskId && runtime.currentTaskId !== requestedTaskId) {
      throw Object.assign(new Error('This social Profile Window is already being used by another task.'), { code: 'social_window_busy' });
    }
    await ensurePrimaryPage(runtime);
    runtime.currentTaskId = requestedTaskId;
    return runtime;
  }

  function release(key, taskId) {
    const runtime = windows.get(String(key));
    if (runtime && (!taskId || runtime.currentTaskId === String(taskId))) runtime.currentTaskId = null;
  }

  async function focus(key) {
    const runtime = await open(key);
    await runtime.primaryPage?.bringToFront().catch(() => {});
    return runtime;
  }

  async function navigate(key, targetUrl) {
    const config = assertConfigured(key);
    const parsed = new URL(clean(targetUrl, 2000));
    if (parsed.protocol !== 'https:' || !ALLOWED_HOSTS[config.platform]?.test(parsed.hostname)) {
      throw Object.assign(new Error('Navigation is limited to the configured platform host.'), { code: 'invalid_social_url' });
    }
    const runtime = await open(key);
    if (runtime.currentTaskId) throw Object.assign(new Error('This social Profile Window is busy.'), { code: 'social_window_busy' });
    await runtime.primaryPage.goto(parsed.toString(), { waitUntil: 'domcontentloaded', timeout: 60000 });
    await runtime.primaryPage.bringToFront().catch(() => {});
    return { key: config.key, platform: config.platform, status: 'open', url: parsed.toString() };
  }

  async function close(key) {
    const runtime = windows.get(String(key));
    if (!runtime?.context) return { key: String(key), status: 'closed' };
    if (runtime.currentTaskId) throw Object.assign(new Error('This social Profile Window has a running task.'), { code: 'social_window_busy' });
    await runtime.context.close().catch(() => {});
    windows.delete(String(key));
    return { key: String(key), status: 'closed' };
  }

  function configure(input) {
    const validation = validateSocialConfig(input, baseDir);
    if (!validation.valid) throw Object.assign(new Error(validation.errors.join('; ')), { code: 'invalid_social_window_config' });
    const configs = loadConfigs();
    const duplicate = configs.find(config => String(config.key) !== validation.config.key
      && path.resolve(baseDir, String(config.profilePath || '').replace(/\\/g, '/')).toLowerCase() === validation.config.profileAbsolutePath.toLowerCase());
    if (duplicate) throw Object.assign(new Error('This Profile path is already assigned to another social account.'), { code: 'social_profile_already_assigned' });
    const next = {
      platform: validation.config.platform,
      key: validation.config.key,
      browser: validation.config.browser,
      enabled: validation.config.enabled,
      profilePath: validation.config.profilePath,
      startUrl: validation.config.startUrl,
    };
    const index = configs.findIndex(config => String(config.key) === next.key);
    if (index >= 0) configs[index] = next; else configs.push(next);
    saveConfigs(configs);
    return next;
  }

  function get(key) {
    const runtime = windows.get(String(key));
    return runtime?.context ? runtime : null;
  }

  function isConfigured(key) {
    const state = configurationState(key);
    return state.exists && state.enabled && state.valid;
  }

  async function closeAll() {
    await Promise.all([...windows.values()].map(runtime => runtime.context?.close().catch(() => {})));
    windows.clear();
  }

  return { loadConfigs, configuredWindows, configurationState, configure, open, acquire, release, focus, navigate, close, get, isConfigured, closeAll, validateSocialConfig: input => validateSocialConfig(input, baseDir) };
}

module.exports = { createSocialWindowManager, validateSocialConfig, resolveChromeExecutable, SUPPORTED_PLATFORMS, SUPPORTED_BROWSERS };
