const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {
  createAccountWindowManager,
  findFirstExpandableIconRow,
  isMissingLanguageNavigationError,
  isEnglishLanguageSummary,
  pauseForHumanStep,
  waitForLanguageConfirmationDialog,
} = require('../src/account-window-manager');

test('English language summaries are recognized without matching localized labels', () => {
  assert.equal(isEnglishLanguageSummary('Facebook Language\nEnglish (US)'), true);
  assert.equal(isEnglishLanguageSummary('Facebook Language\nEnglish (UK)'), true);
  assert.equal(isEnglishLanguageSummary('Bahasa Facebook\nBahasa Melayu'), false);
  assert.equal(isEnglishLanguageSummary('Facebook Language\n中文(简体)'), false);
});

test('the missing Language submenu error is treated as a skippable language check only', () => {
  assert.equal(isMissingLanguageNavigationError(new Error('The next Facebook icon submenu was not found')), true);
  assert.equal(isMissingLanguageNavigationError(new Error('Facebook icon menu did not finish opening')), false);
  assert.equal(isMissingLanguageNavigationError(new Error('Facebook account icon immediately right of the notification bell was not found')), false);
});

test('a missing language row is nullable only for the explicit language lookup', async () => {
  const rows = {
    first() {
      return { async waitFor() {} };
    },
    async evaluateAll() {
      return [];
    },
  };
  const panel = {
    locator() {
      return { filter() { return rows; } };
    },
  };

  assert.equal(await findFirstExpandableIconRow(panel, { allowMissing: true }), null);
  await assert.rejects(() => findFirstExpandableIconRow(panel), /Facebook icon submenu was not found/);
});

test('opening an Account Window and acquiring it for Posting skip English checks, even after a failed Check', async t => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'account-window-language-'));
  t.after(() => fs.rmSync(baseDir, { recursive: true, force: true }));
  const account = { id: 'language-test-account', name: 'Language test account' };
  const pageNavigations = [];
  let currentUrl = 'about:blank';
  const page = {
    url() { return currentUrl; },
    async goto(url) { currentUrl = url; pageNavigations.push(url); },
    async waitForTimeout() {},
    async bringToFront() {},
    isClosed() { return false; },
  };
  const context = { pages: () => [page], on() {}, async close() {} };
  let languageChecks = 0;
  const manager = createAccountWindowManager({
    baseDir,
    accountsProvider: () => [account],
    launchPersistentContext: async () => context,
    languageCheckOptions: { pause: async () => {} },
    languageChecker: async () => { languageChecks += 1; return { ready: false, reason: 'language_unconfirmed' }; },
  });
  manager.ensureForAccounts([account]);

  await manager.open(account.id);
  await manager.focus(account.id);
  await manager.acquire(account.id, 'task-1');

  assert.equal(languageChecks, 0);
  assert.deepEqual(await manager.checkEnglishLanguage(account.id, { taskId: 'task-1' }), { ready: false, reason: 'language_unconfirmed' });
  assert.equal(languageChecks, 1);
  assert.deepEqual(await manager.checkEnglishLanguage(account.id, { taskId: 'task-1' }), { ready: false, reason: 'language_unconfirmed' });
  assert.equal(languageChecks, 2);
  manager.release(account.id, 'task-1');
  await manager.acquire(account.id, 'task-2');
  assert.equal(languageChecks, 2);
  assert.deepEqual(pageNavigations, ['https://www.facebook.com/']);
  await manager.closeAll();
});

test('a missing Facebook Language entry skips the English check and keeps the task usable', async t => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'account-window-language-missing-'));
  t.after(() => fs.rmSync(baseDir, { recursive: true, force: true }));
  const account = { id: 'missing-language-account', name: 'Missing language account' };
  const page = {
    url() { return 'https://www.facebook.com/'; },
    async goto() {},
    async waitForTimeout() {},
    async bringToFront() {},
    isClosed() { return false; },
  };
  const context = { pages: () => [page], on() {}, async close() {} };
  const manager = createAccountWindowManager({
    baseDir,
    accountsProvider: () => [account],
    launchPersistentContext: async () => context,
    languageChecker: async () => ({ ready: true, skipped: true, reason: 'language_not_found' }),
  });
  manager.ensureForAccounts([account]);

  await manager.open(account.id);
  await manager.acquire(account.id, 'task-missing-language');
  assert.deepEqual(await manager.checkEnglishLanguage(account.id, { taskId: 'task-missing-language' }), {
    ready: true,
    reason: 'language_not_found',
  });
  manager.release(account.id, 'task-missing-language');
  await manager.closeAll();
});

test('Account Window recreates its primary page after an explicit stop', async () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'account-window-recovery-'));
  const account = { id: 'recovery-account', name: 'Recovery account' };
  let oldPageClosed = false;
  const oldPage = { url: () => 'https://www.facebook.com/', isClosed: () => oldPageClosed };
  const replacementPage = { url: () => 'https://www.facebook.com/', isClosed: () => false };
  let pages = [oldPage];
  const context = { pages: () => pages, on: () => {}, async close() {} };
  const manager = createAccountWindowManager({
    baseDir,
    accountsProvider: () => [account],
    launchPersistentContext: async () => context,
  });
  manager.ensureForAccounts([account]);

  await manager.acquire(account.id, 'task-1');
  manager.release(account.id, 'task-1');
  oldPageClosed = true;
  pages = [replacementPage];
  const runtime = await manager.acquire(account.id, 'task-2');
  assert.equal(runtime.primaryPage, replacementPage);
  manager.release(account.id, 'task-2');
  await manager.closeAll();
});

test('language interaction pauses for at least three seconds before the next step', async () => {
  const waits = [];
  await pauseForHumanStep({ async waitForTimeout(milliseconds) { waits.push(milliseconds); } }, Date.now());
  assert.equal(waits.length, 1);
  assert.ok(waits[0] >= 2900 && waits[0] <= 3000, `expected a 3-second pause, got ${waits[0]}ms`);
});

test('after English is selected, the flow waits up to 60 seconds for the refresh dialog', async () => {
  let configuredTimeout = 0;
  let dialogAppeared = false;
  const page = {
    async waitForFunction(_predicate, _argument, options) {
      configuredTimeout = options.timeout;
      dialogAppeared = true;
    },
  };

  await waitForLanguageConfirmationDialog(page);

  assert.equal(configuredTimeout, 60000);
  assert.equal(dialogAppeared, true);
});
