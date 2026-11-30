const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

// [RULE: account.windows]
const DEFAULT_PROFILE_PAGE = 'https://www.facebook.com/';
const FACEBOOK_LANGUAGE_STEP_PAUSE_MS = 3000;
const FACEBOOK_LANGUAGE_CONFIRMATION_TIMEOUT_MS = 60000;

function cleanText(value, max = 500) {
  return String(value ?? '').trim().slice(0, max);
}

async function pauseForHumanStep(page, startedAt) {
  const remaining = FACEBOOK_LANGUAGE_STEP_PAUSE_MS - (Date.now() - startedAt);
  if (remaining > 0) await page.waitForTimeout(remaining);
}

async function navigateAndPause(page, url, options = {}) {
  const startedAt = Date.now();
  if (options.reload && typeof page.reload === 'function') await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
  else await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await (options.pause || pauseForHumanStep)(page, startedAt);
}

async function clickAndPause(page, locator, options = {}) {
  const startedAt = Date.now();
  await locator.click({ timeout: 10000 });
  await (options.pause || pauseForHumanStep)(page, startedAt);
}

async function waitForLanguageConfirmationDialog(page) {
  await page.waitForFunction(() => {
    const visible = element => {
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && getComputedStyle(element).visibility !== 'hidden';
    };
    return [...document.querySelectorAll('[role="dialog"], [role="alertdialog"], [aria-modal="true"], dialog[open]')].some(visible);
  }, null, { timeout: FACEBOOK_LANGUAGE_CONFIRMATION_TIMEOUT_MS }).catch(() => {
    throw new Error('Facebook language change was selected; waiting up to 60 seconds for its refresh confirmation dialog timed out');
  });
}

function normalizeProfilePath(value) {
  return cleanText(value, 1000).replace(/\\/g, '/').replace(/^\.\//, '');
}

function validateProfilePageUrl(value) {
  const rawUrl = cleanText(value, 2000);
  if (!rawUrl) return { valid: false, error: 'Page URL is required' };
  let parsed;
  try { parsed = new URL(rawUrl); } catch (_) { return { valid: false, error: 'Enter a valid page URL' }; }
  if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname || parsed.username || parsed.password) return { valid: false, error: 'Only HTTP or HTTPS URLs without embedded credentials are allowed' };
  return { valid: true, url: parsed.toString() };
}

function isEnglishLanguageSummary(value) {
  return /\bEnglish\s*(?:\((?:US|UK)\))?/i.test(String(value || ''));
}

function activeFacebookPanel(page) {
  return page.locator('[role="menu"], [role="dialog"], [aria-modal="true"]').filter({ visible: true }).last();
}

async function waitForActiveFacebookPanel(page) {
  await page.locator('[role="menu"], [role="dialog"], [aria-modal="true"]').filter({ visible: true }).last()
    .waitFor({ state: 'visible', timeout: 20000 }).catch(() => {
      throw new Error('Facebook icon menu did not finish opening');
    });
}

async function findFirstExpandableIconRow(panel, options = {}) {
  const allowMissing = options.allowMissing === true;
  const rows = panel.locator('[role="button"], [role="menuitem"], button').filter({ visible: true });
  await rows.first().waitFor({ state: 'visible', timeout: 20000 }).catch(() => {
    throw new Error('Facebook menu rows did not finish loading');
  });
  const candidates = await rows.evaluateAll(elements => elements.map(element => {
    const row = element.getBoundingClientRect();
    const icons = [...element.querySelectorAll('svg, img')].filter(icon => {
      const rect = icon.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && getComputedStyle(icon).visibility !== 'hidden';
    });
    const hasSubmenu = element.hasAttribute('aria-haspopup') || element.getAttribute('aria-expanded') === 'false';
    const hasTrailingChevron = icons.some(icon => icon.getBoundingClientRect().left > row.left + row.width * 0.72);
    return { hasTargetIcon: hasSubmenu || hasTrailingChevron, hasIcon: icons.length > 0 };
  }));
  const index = candidates.findIndex(candidate => candidate.hasTargetIcon && candidate.hasIcon);
  if (index < 0) {
    if (allowMissing) return null;
    throw new Error('The next Facebook icon submenu was not found');
  }
  const row = rows.nth(index);
  const icon = row.locator('svg, img').first();
  await icon.waitFor({ state: 'visible', timeout: 10000 }).catch(() => {
    throw new Error('The Facebook submenu icon did not finish loading');
  });
  return { row, icon };
}

async function clickSubmenuIconAndWait(page, options = {}) {
  const panel = activeFacebookPanel(page);
  const previousContent = await panel.innerText().catch(() => '');
  const target = await findFirstExpandableIconRow(panel);
  await clickAndPause(page, target.icon, options);
  await page.waitForFunction(previous => {
    const panels = [...document.querySelectorAll('[role="menu"], [role="dialog"], [aria-modal="true"]')].filter(element => {
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && getComputedStyle(element).visibility !== 'hidden';
    });
    const current = panels.at(-1);
    return Boolean(current && (current.innerText || '').trim() && (current.innerText || '').trim() !== previous.trim());
  }, previousContent, { timeout: 30000 }).catch(() => {
    throw new Error('Facebook did not finish opening the selected icon submenu');
  });
  await waitForActiveFacebookPanel(page);
}

function isMissingLanguageNavigationError(error) {
  return String(error?.message || '') === 'The next Facebook icon submenu was not found';
}

async function findAvatarIcon(page) {
  const buttons = page.locator('button, [role="button"]').filter({ visible: true });
  const positions = await buttons.evaluateAll(elements => elements.map(element => {
    const rect = element.getBoundingClientRect();
    const icons = [...element.querySelectorAll('svg, img')].filter(icon => {
      const iconRect = icon.getBoundingClientRect();
      return iconRect.width > 0 && iconRect.height > 0 && getComputedStyle(icon).visibility !== 'hidden';
    });
    const labels = [element.getAttribute('aria-label'), element.getAttribute('title'), element.getAttribute('data-tooltip-content'),
      ...[...element.querySelectorAll('[aria-label], [title], [data-tooltip-content]')].flatMap(child => [
        child.getAttribute('aria-label'), child.getAttribute('title'), child.getAttribute('data-tooltip-content')
      ])].filter(Boolean);
    return { top: rect.top, left: rect.left, right: rect.right, width: rect.width, height: rect.height,
      centerY: rect.top + rect.height / 2, hasImage: icons.some(icon => icon.tagName === 'IMG'),
      hasIcon: icons.length > 0, labels };
  }));
  const viewportWidth = await page.evaluate(() => window.innerWidth);
  const topBarButtons = positions.map((position, index) => ({ ...position, index }))
    .filter(position => position.hasIcon && position.top >= 0 && position.top < 180 && position.right > viewportWidth * 0.65);
  const notificationBell = topBarButtons
    .filter(position => position.labels.some(label => /\bnotifications?\b/i.test(label)))
    .sort((left, right) => (left.width * left.height) - (right.width * right.height) || right.right - left.right)[0];
  if (!notificationBell) throw new Error('Facebook notification bell icon was not found in the top navigation');

  const accountCandidates = topBarButtons
    .filter(position => position.left >= notificationBell.right - 4
      && position.left - notificationBell.right <= 120
      && position.width >= 20 && position.width <= 90
      && position.height >= 20 && position.height <= 90
      && Math.abs(position.centerY - notificationBell.centerY) <= 22)
    .sort((left, right) => left.left - right.left || (left.width * left.height) - (right.width * right.height));
  if (!accountCandidates.length) throw new Error('Facebook account icon immediately right of the notification bell was not found');

  const button = buttons.nth(accountCandidates[0].index);
  await button.waitFor({ state: 'visible', timeout: 10000 }).catch(() => {
    throw new Error('Facebook account icon did not finish loading');
  });
  return button;
}

async function openFacebookLanguagePanel(page, options = {}) {
  const avatarIcon = await findAvatarIcon(page);
  await clickAndPause(page, avatarIcon, options);
  await waitForActiveFacebookPanel(page);
  await clickSubmenuIconAndWait(page, options); // Settings & privacy gear
  try {
    await clickSubmenuIconAndWait(page, options); // Language globe
  } catch (error) {
    if (isMissingLanguageNavigationError(error)) return null;
    throw error;
  }
  return activeFacebookPanel(page);
}

async function waitForEnglishUKOption(page, options = {}) {
  const option = page.getByText(/^English\s*\(UK\)$/i).first();
  await option.waitFor({ state: 'visible', timeout: 20000 }).catch(async () => {
    const panel = activeFacebookPanel(page);
    const search = panel.locator('input[type="search"], input[placeholder]').filter({ visible: true }).first();
    await search.waitFor({ state: 'visible', timeout: 10000 }).catch(() => {
      throw new Error('English (UK) was not visible and the language search icon was not available');
    });
    const searchStartedAt = Date.now();
    await search.fill('English (UK)');
    await (options.pause || pauseForHumanStep)(page, searchStartedAt);
    await option.waitFor({ state: 'visible', timeout: 20000 }).catch(() => {
      throw new Error('English (UK) did not appear in Facebook language options');
    });
  });
  return option;
}

async function clickBlueLanguageConfirmation(page, options = {}) {
  await waitForLanguageConfirmationDialog(page);
  const confirmation = page.locator('[role="dialog"], [role="alertdialog"], [aria-modal="true"], dialog[open]').filter({ visible: true }).last();
  await confirmation.waitFor({ state: 'visible', timeout: 10000 });
  const buttons = confirmation.locator('button, [role="button"]');
  const styles = await buttons.evaluateAll(elements => elements.map((element, index) => {
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    return { index, background: style.backgroundColor.replace(/\s/g, ''), visible: rect.width > 0 && rect.height > 0 };
  }));
  const primary = styles.find(button => button.visible && /rgb\((8,102,255|24,119,242|0,100,224)\)/i.test(button.background));
  if (!primary) throw new Error('Facebook language confirmation button was not identified');
  await clickAndPause(page, buttons.nth(primary.index), options);
  await confirmation.waitFor({ state: 'hidden', timeout: FACEBOOK_LANGUAGE_CONFIRMATION_TIMEOUT_MS }).catch(() => {
    throw new Error('Facebook language confirmation did not finish closing');
  });
}

async function ensureFacebookEnglishLanguage(page, options = {}) {
  const initialUrl = page.url();
  let initialPageUrl;
  try { initialPageUrl = new URL(initialUrl); } catch (_) { return { skipped: true, reason: 'invalid_page_url' }; }
  const currentUrl = initialPageUrl.pathname === '/settings/' && initialPageUrl.searchParams.get('tab') === 'language'
    ? DEFAULT_PROFILE_PAGE
    : initialUrl;
  if (!/^https?:\/\/(?:[^/]+\.)?facebook\.com(?:\/|$)/i.test(currentUrl)) return { skipped: true, reason: 'not_facebook' };
  if (currentUrl !== initialUrl) await navigateAndPause(page, currentUrl, options);
  const loginVisible = await page.locator('#email, input[name="email"]').first().isVisible().catch(() => false);
  if (loginVisible) return { skipped: true, reason: 'login_required' };
  if (/\/checkpoint\//i.test(currentUrl)) return { skipped: true, reason: 'facebook_checkpoint' };
  const checkpointVisible = await page.getByText(/confirm your identity|unusual activity|identity verification|security check/i).count().catch(() => 0);
  if (checkpointVisible) return { skipped: true, reason: 'facebook_checkpoint' };

  let verified = false;
  try {
    const languagePanel = await openFacebookLanguagePanel(page, options);
    if (!languagePanel) {
      return { ready: true, skipped: true, reason: 'language_not_found' };
    }
    let panel = languagePanel;
    let languageTarget = await findFirstExpandableIconRow(panel, { allowMissing: true });
    if (!languageTarget) {
      return { ready: true, skipped: true, reason: 'language_not_found' };
    }
    const currentLanguageSummary = await languageTarget.row.innerText().catch(() => '');
    if (isEnglishLanguageSummary(currentLanguageSummary)) {
      verified = true;
      return { ready: true, changed: false };
    }

    await clickAndPause(page, languageTarget.icon, options); // Facebook Language icon
    await page.waitForFunction(() => {
      const visible = element => {
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && getComputedStyle(element).visibility !== 'hidden';
      };
      return [...document.querySelectorAll('*')].some(element => element.childElementCount === 0
        && /^English\s*\(UK\)$/i.test((element.textContent || '').trim()) && visible(element));
    }, null, { timeout: 30000 }).catch(() => {
      throw new Error('Facebook language choices did not finish loading after the language icon was clicked');
    });

    const englishUK = await waitForEnglishUKOption(page, options);
    await clickAndPause(page, englishUK, options);
    await clickBlueLanguageConfirmation(page, options);

    if (typeof page.reload !== 'function') throw new Error('The Facebook page cannot be refreshed to verify its language');
    await navigateAndPause(page, currentUrl, { ...options, reload: true });
    const verifiedLanguagePanel = await openFacebookLanguagePanel(page, options);
    if (!verifiedLanguagePanel) {
      return { ready: true, skipped: true, reason: 'language_not_found' };
    }
    panel = verifiedLanguagePanel;
    languageTarget = await findFirstExpandableIconRow(panel, { allowMissing: true });
    if (!languageTarget) {
      return { ready: true, skipped: true, reason: 'language_not_found' };
    }
    const verifiedLanguage = await languageTarget.row.innerText().catch(() => '');
    if (!isEnglishLanguageSummary(verifiedLanguage)) throw new Error('Facebook did not confirm English (UK) after refresh');
    verified = true;
    return { ready: true, changed: true };
  } finally {
    if (page.url() !== currentUrl) await navigateAndPause(page, currentUrl, options).catch(() => {});
    else if (verified) await navigateAndPause(page, currentUrl, { ...options, reload: true }).catch(() => {});
  }
}

function validateWindowConfig(input, options = {}) {
  const baseDir = options.baseDir || path.join(__dirname, '..');
  const errors = [];
  const accountId = cleanText(input?.accountId, 120);
  const profilePath = normalizeProfilePath(input?.profilePath);
  if (!accountId) errors.push('accountId is required');
  if (!profilePath) errors.push('profilePath is required');
  if (path.posix.isAbsolute(profilePath) || /^[A-Za-z]:\//.test(profilePath)) errors.push('profilePath must be relative to the project');
  if (profilePath.split('/').includes('..')) errors.push('profilePath cannot contain ..');
  if (profilePath.toLowerCase() === 'fb-profile' || profilePath.toLowerCase().startsWith('fb-profile/')) errors.push('The legacy fb-profile cannot be assigned to an account window');
  const resolved = path.resolve(baseDir, profilePath);
  const relative = path.relative(path.resolve(baseDir), resolved);
  if (!relative || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) errors.push('profilePath must stay inside the project');
  return {
    valid: errors.length === 0,
    errors,
    config: {
      accountId,
      profilePath,
      windowLabel: cleanText(input?.windowLabel || accountId, 160),
      enabled: input?.enabled !== false,
      profileAbsolutePath: resolved,
    },
  };
}

function createAccountWindowManager(options = {}) {
  const baseDir = options.baseDir || path.join(__dirname, '..');
  const configFile = options.configFile || path.join(baseDir, 'data', 'account-windows.json');
  const accountsProvider = options.accountsProvider || (() => []);
  const launchPersistentContext = options.launchPersistentContext || ((profilePath, launchOptions) => chromium.launchPersistentContext(profilePath, launchOptions));
  const languageCheckOptions = options.languageCheckOptions || {};
  const languageChecker = options.languageChecker || ensureFacebookEnglishLanguage;
  const runtimeDataSource = options.runtimeDataSource && typeof options.runtimeDataSource.load === 'function' && typeof options.runtimeDataSource.save === 'function'
    ? options.runtimeDataSource
    : null;
  const windows = new Map();
  const openings = new Map();

  function loadConfigs() {
    if (runtimeDataSource) return runtimeDataSource.load();
    try {
      const parsed = JSON.parse(fs.readFileSync(configFile, 'utf8'));
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) { return []; }
  }

  function saveConfigs(configs) {
    if (runtimeDataSource) return runtimeDataSource.save(configs);
    fs.mkdirSync(path.dirname(configFile), { recursive: true });
    fs.writeFileSync(configFile, JSON.stringify(configs, null, 2));
  }

  function accountFor(accountId) {
    return accountsProvider().find(account => String(account.id) === String(accountId)) || null;
  }

  function configFor(accountId) {
    return loadConfigs().find(config => String(config.accountId) === String(accountId)) || null;
  }

  function configurationState(accountId) {
    const config = configFor(accountId);
    const validation = validateWindowConfig(config || {}, { baseDir });
    return {
      exists: Boolean(config),
      enabled: Boolean(config && config.enabled !== false),
      valid: validation.valid,
      profilePath: validation.config?.profilePath || '',
      error: validation.errors.join('; '),
    };
  }

  function ensureForAccounts(accountList) {
    const saved = loadConfigs();
    const configs = [...saved];
    let changed = false;
    for (const account of Array.isArray(accountList) ? accountList : []) {
      const accountId = String(account?.id || '').trim();
      if (!accountId || configs.some(config => String(config.accountId) === accountId)) continue;
      configs.push({
        accountId,
        profilePath: `profiles/account-${accountId}`,
        windowLabel: account.fbName || account.name || accountId,
        enabled: true,
      });
      changed = true;
    }
    if (changed) saveConfigs(configs);
    return configs;
  }

  function configuredAccounts() {
    return loadConfigs().map(config => {
      const validation = validateWindowConfig(config, { baseDir });
      const runtime = windows.get(String(config.accountId));
      const account = accountFor(config.accountId);
      return {
        accountId: String(config.accountId),
        name: account?.name || '',
        fbName: account?.fbName || '',
        windowLabel: config.windowLabel || String(config.accountId),
        enabled: config.enabled !== false,
        profilePath: validation.config?.profilePath || '',
        profileFolder: validation.config?.profilePath ? path.basename(validation.config.profilePath) : '',
        profileConfigured: validation.valid,
        profileError: validation.errors.join('; '),
        windowOpen: Boolean(runtime?.context),
        status: runtime?.status || (validation.valid ? 'closed' : 'invalid_config'),
        currentTaskId: runtime?.currentTaskId || null,
        lastError: runtime?.lastError || '',
      };
    }).filter(item => accountFor(item.accountId));
  }

  async function launchWindow(accountId) {
    const key = String(accountId);
    const account = accountFor(accountId);
    if (!account) throw Object.assign(new Error('Account not found'), { code: 'account_not_found' });
    const rawConfig = configFor(accountId);
    const validation = validateWindowConfig(rawConfig || {}, { baseDir });
    if (!validation.valid) throw Object.assign(new Error(validation.errors.join('; ')), { code: 'invalid_window_config' });
    const existing = windows.get(key);
    if (existing?.context) return existing;
    const profilePath = validation.config.profileAbsolutePath;
    fs.mkdirSync(profilePath, { recursive: true });
    let context;
    try {
      context = await launchPersistentContext(profilePath, {
        headless: false,
        viewport: null,
        locale: 'en-US',
        args: ['--disable-blink-features=AutomationControlled'],
      });
    } catch (error) {
      throw Object.assign(new Error('This account Profile is locked or could not be opened safely.'), { code: 'profile_locked', cause: error });
    }
    const primaryPage = context.pages()[0] || await context.newPage();
    const runtime = { accountId: key, context, primaryPage, status: 'opening', currentTaskId: null, lastError: '', englishLanguageReady: false, languagePreparation: null, languagePreparationStatus: '' };
    windows.set(key, runtime);
    context.on('close', () => {
      if (windows.get(key) === runtime) {
        runtime.context = null;
        runtime.primaryPage = null;
        runtime.status = 'closed';
      }
    });
    await navigateAndPause(primaryPage, DEFAULT_PROFILE_PAGE, languageCheckOptions).catch(error => { runtime.lastError = error.message; });
    runtime.status = 'open';
    return runtime;
  }

  async function prepareEnglishLanguage(runtime, force = false) {
    if (!runtime || (!force && runtime.englishLanguageReady) || !runtime.primaryPage || runtime.primaryPage.isClosed?.()) return runtime;
    if (!runtime.languagePreparation) {
      runtime.languagePreparation = languageChecker(runtime.primaryPage, languageCheckOptions)
        .then(result => {
          runtime.englishLanguageReady = Boolean(result.ready);
          runtime.languagePreparationStatus = result.skipped
            ? (result.reason || 'language_check_skipped')
            : (result.ready ? 'english_confirmed' : (result.reason || 'language_unconfirmed'));
          runtime.lastError = '';
          return result;
        })
        .catch(error => {
          runtime.lastError = error.message || 'Unable to confirm Facebook Account language';
          throw error;
        })
        .finally(() => { runtime.languagePreparation = null; });
    }
    await runtime.languagePreparation;
    return runtime;
  }

  async function open(accountId, options = {}) {
    const key = String(accountId);
    const existing = windows.get(key);
    if (existing?.context) {
      const requestedTaskId = String(options.taskId || '').trim();
      if (existing.currentTaskId && existing.currentTaskId !== requestedTaskId) {
        throw Object.assign(new Error('This account Window is already being used by another task.'), { code: 'account_busy' });
      }
      return existing;
    }
    if (openings.has(key)) return openings.get(key);
    const promise = launchWindow(accountId).finally(() => openings.delete(key));
    openings.set(key, promise);
    return promise;
  }

  async function focus(accountId) {
    const runtime = await open(accountId);
    await runtime.primaryPage?.bringToFront().catch(() => {});
    return runtime;
  }

  async function checkEnglishLanguage(accountId, options = {}) {
    const runtime = await open(accountId, { taskId: options.taskId });
    await prepareEnglishLanguage(runtime, true);
    return {
      ready: runtime.englishLanguageReady,
      reason: runtime.languagePreparationStatus || 'language_unconfirmed',
    };
  }

  async function ensurePrimaryPage(runtime) {
    if (!runtime?.context) return runtime;
    if (runtime.primaryPage && !runtime.primaryPage.isClosed?.()) return runtime;
    runtime.primaryPage = runtime.context.pages()[0] || await runtime.context.newPage();
    runtime.status = 'open';
    return runtime;
  }

  // [RULE: account.page-launcher]
  async function navigate(accountId, targetUrl) {
    const validation = validateProfilePageUrl(targetUrl);
    if (!validation.valid) throw Object.assign(new Error(validation.error), { code: 'invalid_profile_url' });
    if (!isConfigured(accountId)) throw Object.assign(new Error('Configure and enable this Profile Window before opening a page.'), { code: 'profile_window_not_configured' });
    const runtime = await open(accountId);
    if (runtime.currentTaskId) throw Object.assign(new Error('This Profile Window is busy with a running task.'), { code: 'account_busy' });
    if (!runtime.primaryPage || runtime.primaryPage.isClosed?.()) {
      throw Object.assign(new Error('The configured Account Window has no usable page.'), { code: 'account_window_page_unavailable' });
    }
    try {
      await runtime.primaryPage.goto(validation.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await runtime.primaryPage.bringToFront().catch(() => {});
      runtime.lastError = '';
      runtime.status = 'open';
      return { accountId: String(accountId), status: runtime.status, url: validation.url };
    } catch (error) {
      runtime.lastError = error.message || 'Page navigation failed';
      throw Object.assign(new Error('The requested page could not be opened in this Profile Window.'), { code: 'profile_page_navigation_failed', cause: error });
    }
  }

  async function close(accountId) {
    const key = String(accountId);
    const runtime = windows.get(key);
    if (!runtime?.context) return { accountId: key, status: 'closed' };
    if (runtime.currentTaskId) throw Object.assign(new Error('This account has a running task. Cancel it before closing the window.'), { code: 'account_busy' });
    await runtime.context.close().catch(() => {});
    windows.delete(key);
    return { accountId: key, status: 'closed' };
  }

  function configure(input) {
    const account = accountFor(input?.accountId);
    if (!account) throw Object.assign(new Error('Account not found'), { code: 'account_not_found' });
    const validation = validateWindowConfig(input, { baseDir });
    if (!validation.valid) throw Object.assign(new Error(validation.errors.join('; ')), { code: 'invalid_window_config' });
    const configs = loadConfigs();
    const resolvedProfile = path.resolve(baseDir, validation.config.profilePath).toLowerCase();
    const duplicate = configs.find(config => String(config.accountId) !== String(input.accountId)
      && path.resolve(baseDir, normalizeProfilePath(config.profilePath)).toLowerCase() === resolvedProfile);
    if (duplicate) throw Object.assign(new Error('This Profile path is already assigned to another account.'), { code: 'profile_already_assigned' });
    const next = { accountId: String(input.accountId), profilePath: validation.config.profilePath, windowLabel: validation.config.windowLabel, enabled: validation.config.enabled };
    const index = configs.findIndex(config => String(config.accountId) === String(input.accountId));
    if (index >= 0) configs[index] = next; else configs.push(next);
    saveConfigs(configs);
    return next;
  }

  function get(accountId) {
    const runtime = windows.get(String(accountId));
    return runtime?.context ? runtime : null;
  }

  function isConfigured(accountId) {
    const state = configurationState(accountId);
    return state.exists && state.enabled && state.valid;
  }

  async function acquire(accountId, taskId) {
    const requestedTaskId = String(taskId || '').trim();
    if (!requestedTaskId) throw Object.assign(new Error('A publish task ID is required to acquire an Account Window.'), { code: 'account_task_required' });
    const runtime = await open(accountId, { taskId: requestedTaskId });
    if (runtime.currentTaskId && runtime.currentTaskId !== requestedTaskId) {
      throw Object.assign(new Error('This account Window is already being used by another task.'), { code: 'account_busy' });
    }
    await ensurePrimaryPage(runtime);
    runtime.currentTaskId = requestedTaskId;
    return runtime;
  }

  function release(accountId, taskId) {
    const runtime = windows.get(String(accountId));
    if (!runtime || !taskId || runtime.currentTaskId === String(taskId)) {
      if (runtime) runtime.currentTaskId = null;
    }
  }

  function setTask(accountId, taskId) {
    const runtime = windows.get(String(accountId));
    if (runtime) runtime.currentTaskId = taskId || null;
  }

  async function closeAll() {
    const active = [...windows.values()];
    await Promise.all(active.map(runtime => runtime.context?.close().catch(() => {})));
    windows.clear();
  }

  return { loadConfigs, ensureForAccounts, configuredAccounts, configurationState, configure, open, acquire, release, focus, checkEnglishLanguage, navigate, close, get, isConfigured, setTask, closeAll, validateWindowConfig };
}

module.exports = { createAccountWindowManager, validateWindowConfig, validateProfilePageUrl, ensureFacebookEnglishLanguage, findFirstExpandableIconRow, isMissingLanguageNavigationError, isEnglishLanguageSummary, pauseForHumanStep, waitForLanguageConfirmationDialog };
