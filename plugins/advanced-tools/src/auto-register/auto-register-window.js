const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

// [RULE: auto-register.window]
const DEFAULT_TARGET_URL = 'https://www.fakebook.com/';

function normalizeTargetUrl(value) {
  let target;
  try { target = new URL(String(value || '').trim() || DEFAULT_TARGET_URL); }
  catch (_) { throw Object.assign(new Error('Enter a valid http:// or https:// target URL.'), { code: 'invalid_target_url' }); }
  if (!['http:', 'https:'].includes(target.protocol)) {
    throw Object.assign(new Error('Only http:// and https:// target URLs are supported.'), { code: 'invalid_target_url' });
  }
  return target.href;
}

function isPrivateIpv4(hostname) {
  const parts = hostname.split('.').map(Number);
  if (parts.length !== 4 || parts.some(part => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  return parts[0] === 10
    || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31)
    || (parts[0] === 192 && parts[1] === 168);
}

function isLocalOrTestTarget(value) {
  const target = new URL(value);
  const hostname = target.hostname.toLowerCase();
  return hostname === 'localhost'
    || hostname === '127.0.0.1'
    || hostname === '::1'
    || isPrivateIpv4(hostname)
    || hostname.endsWith('.test')
    || hostname.endsWith('.local');
}

function escapeCssIdentifier(value) {
  return String(value).replace(/([\\.#:[\],>+~*'"\s])/g, '\\$1');
}

function escapeCssAttribute(value) {
  return String(value).replace(/([\\"\]])/g, '\\$1');
}

function createAutoRegisterWindowManager(options = {}) {
  const baseDir = options.baseDir || path.join(__dirname, '..', '..');
  const profilePath = path.join(baseDir, 'profiles', 'auto-register-window');
  let runtime = null;
  let opening = null;

  function snapshot() {
    return {
      open: Boolean(runtime?.context),
      status: runtime?.status || 'closed',
      profileFolder: 'profiles/auto-register-window',
      targetUrl: runtime?.targetUrl || DEFAULT_TARGET_URL,
      lastError: runtime?.lastError || ''
    };
  }

  async function launch(targetUrl) {
    if (runtime?.context) return runtime;
    fs.mkdirSync(profilePath, { recursive: true });
    let context;
    try {
      context = await chromium.launchPersistentContext(profilePath, {
        headless: false,
        viewport: null,
        locale: 'en-US',
        args: ['--disable-blink-features=AutomationControlled']
      });
    } catch (error) {
      throw Object.assign(new Error('The Auto Register Window profile is locked or could not be opened safely.'), {
        code: 'auto_register_window_open_failed',
        cause: error
      });
    }

    const primaryPage = context.pages()[0] || await context.newPage();
    const nextRuntime = {
      context,
      primaryPage,
      status: 'open',
      targetUrl,
      lastError: ''
    };
    runtime = nextRuntime;
    context.on('close', () => {
      if (runtime !== nextRuntime) return;
      runtime = null;
    });

    // Open the explicitly selected page; form entry and submission remain manual.
    await primaryPage.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 60000 })
      .catch(error => { nextRuntime.lastError = error.message; });
    await primaryPage.evaluate(() => { document.title = 'Auto Register Window'; }).catch(error => { nextRuntime.lastError = error.message; });
    return nextRuntime;
  }

  async function open(requestedUrl) {
    if (runtime?.context) return runtime;
    const targetUrl = normalizeTargetUrl(requestedUrl);
    if (!opening) opening = launch(targetUrl).finally(() => { opening = null; });
    return opening;
  }

  async function focus() {
    const nextRuntime = await open();
    await nextRuntime.primaryPage?.bringToFront().catch(() => {});
    return nextRuntime;
  }

  async function close() {
    if (!runtime?.context) return snapshot();
    await runtime.context.close().catch(() => {});
    runtime = null;
    return snapshot();
  }

  function locatorFor(page, locatorConfig = {}) {
    const type = String(locatorConfig.type || 'css').toLowerCase();
    const value = String(locatorConfig.value || '').trim();
    if (!value) throw Object.assign(new Error('Each element mapping needs a locator value.'), { code: 'invalid_element_locator' });
    if (type === 'xpath') return page.locator(`xpath=${value}`);
    if (type === 'id') return page.locator(`#${escapeCssIdentifier(value)}`);
    if (type === 'name') return page.locator(`[name="${escapeCssAttribute(value)}"]`);
    if (type === 'text') return page.getByText(value, { exact: true });
    if (type === 'css') return page.locator(value);
    throw Object.assign(new Error(`Unsupported locator type: ${type}`), { code: 'invalid_element_locator' });
  }

  function rowValue(mapping, row) {
    if (mapping.valueType !== 'variable') return String(mapping.value ?? '');
    const column = String(mapping.valueSource?.columnName || '').trim();
    const fallback = String(mapping.valueSource?.fallback ?? '');
    const value = column && row && row[column] !== undefined ? String(row[column] ?? '') : '';
    return value || fallback;
  }

  async function fillCurrentRow(input = {}) {
    const current = runtime;
    if (!current?.context || !current.primaryPage || current.primaryPage.isClosed()) {
      throw Object.assign(new Error('Open the Auto Register Window before filling a row.'), { code: 'auto_register_window_closed' });
    }
    if (!isLocalOrTestTarget(current.targetUrl)) {
      throw Object.assign(new Error('Automatic input requires a localhost, private, .test, or .local target page.'), { code: 'unsafe_fill_target' });
    }
    const row = input.row && typeof input.row === 'object' ? input.row : {};
    const mappings = Array.isArray(input.elements) ? input.elements.slice(0, 100) : [];
    if (!mappings.length) throw Object.assign(new Error('Add at least one element mapping before filling a row.'), { code: 'no_element_mappings' });

    let filledCount = 0;
    for (const mapping of mappings) {
      const action = String(mapping.action || '').toLowerCase();
      if (!['input', 'select', 'check', 'radio'].includes(action)) {
        throw Object.assign(new Error(`Action ${action || 'unknown'} is not enabled for automatic input.`), { code: 'unsafe_fill_action' });
      }
      const delay = Math.min(60000, Math.max(0, Number(mapping.delay) || 0));
      const timeout = Math.min(120000, Math.max(100, Number(mapping.timeout) || 5000));
      if (delay) await new Promise(resolve => setTimeout(resolve, delay));
      const locator = locatorFor(current.primaryPage, mapping.locator);
      await locator.waitFor({ state: 'visible', timeout });
      const value = rowValue(mapping, row);
      if (action === 'input') await locator.fill(value, { timeout });
      if (action === 'select') await locator.selectOption(value, { timeout });
      if (action === 'check' || action === 'radio') {
        const shouldCheck = !['false', '0', 'no', 'off'].includes(value.trim().toLowerCase());
        if (shouldCheck) await locator.check({ timeout });
        else if (action === 'check') await locator.uncheck({ timeout });
      }
      filledCount += 1;
    }
    return { filledCount, targetUrl: current.targetUrl };
  }

  async function closeAll() {
    if (runtime?.context) await runtime.context.close().catch(() => {});
    runtime = null;
  }

  return { snapshot, open, focus, close, closeAll, fillCurrentRow };
}

module.exports = { createAutoRegisterWindowManager };
