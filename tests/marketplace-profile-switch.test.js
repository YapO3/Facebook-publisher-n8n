const assert = require('node:assert/strict');
const test = require('node:test');
const {
  decideMarketplaceProfileAction,
  ensureMarketplacePersonalProfile,
} = require('../src/marketplace');

function fakeMarketplacePage({ createPageVisible = false } = {}) {
  const state = {
    pickerOpen: false,
    bodyText: "Pages can't use Marketplace\nTry switching to your personal profile to continue.",
    profiles: [
      { name: 'Rh testing page', selected: true },
      { name: 'Yap Rh', selected: false },
    ],
    clicks: [],
  };
  const locator = kind => ({
    first() { return this; },
    last() { return this; },
    filter() { return this; },
    async count() { return 1; },
    async isVisible() {
      if (kind === 'create-page') return createPageVisible && state.pickerOpen;
      if (kind === 'see-all') return !state.pickerOpen;
      return true;
    },
    async click() {
      state.clicks.push(kind);
      if (kind === 'avatar') return;
      if (kind === 'see-all') { state.pickerOpen = true; return; }
      if (kind === 'Yap Rh') {
        state.profiles = state.profiles.map(profile => ({ ...profile, selected: profile.name === 'Yap Rh' }));
        state.bodyText = 'Marketplace is available';
      }
    },
  });
  return {
    state,
    locator(selector) {
      if (selector === 'body') return { async innerText() { return state.bodyText; } };
      if (selector.includes('Your profile')) return locator('avatar');
      if (selector.includes('See all profiles')) return locator('see-all');
      return locator('fallback');
    },
    getByRole(_role, options) {
      if (options?.name instanceof RegExp && options.name.test('See all profiles')) return locator('see-all');
      return locator('fallback');
    },
    getByText(pattern) {
      if (pattern instanceof RegExp && pattern.test('Create Page')) return locator('create-page');
      const name = state.profiles.find(profile => pattern instanceof RegExp && pattern.test(profile.name))?.name;
      return locator(name || 'fallback');
    },
    async evaluate() {
      return state.pickerOpen ? state.profiles : [];
    },
    async waitForTimeout() {},
    async goto() {},
  };
}

test('Marketplace detects the Page-only blocked state', () => {
  assert.deepEqual(decideMarketplaceProfileAction({
    bodyText: "Pages can't use Marketplace\nTry switching to your personal profile to continue.",
    profiles: [],
  }), { action: 'open-profile-picker' });
});

test('Marketplace selects the named unselected personal profile instead of the checked Page', () => {
  assert.deepEqual(decideMarketplaceProfileAction({
    bodyText: "Pages can't use Marketplace",
    targetNames: ['Yap Rh'],
    profiles: [
      { name: 'Rh testing page', selected: true },
      { name: 'Yap Rh', selected: false },
    ],
  }), { action: 'switch-profile', profile: { name: 'Yap Rh', selected: false } });
});

test('Marketplace stops without clicking when the profile picker shows Create Page', () => {
  assert.deepEqual(decideMarketplaceProfileAction({
    bodyText: "Pages can't use Marketplace",
    createPageVisible: true,
    profiles: [{ name: 'CK Yap', selected: true }],
  }), { action: 'abort', code: 'MARKETPLACE_CREATE_PAGE_VISIBLE' });
});

test('Marketplace stops when no unselected profile is available', () => {
  assert.deepEqual(decideMarketplaceProfileAction({
    bodyText: "Pages can't use Marketplace",
    profiles: [{ name: 'Rh testing page', selected: true }],
  }), { action: 'abort', code: 'MARKETPLACE_PROFILE_NOT_FOUND' });
});

test('Marketplace profile recovery clicks the unselected target profile and rechecks the page', async () => {
  const page = fakeMarketplacePage();
  const result = await ensureMarketplacePersonalProfile(page, { expectedAccount: { fbName: 'Yap Rh' } });
  assert.deepEqual(result, { switched: true, profile: 'Yap Rh' });
  assert.deepEqual(page.state.clicks, ['avatar', 'see-all', 'Yap Rh']);
});

test('Marketplace profile recovery never clicks Create Page', async () => {
  const page = fakeMarketplacePage({ createPageVisible: true });
  await assert.rejects(
    () => ensureMarketplacePersonalProfile(page, { expectedAccount: { fbName: 'Yap Rh' } }),
    error => error.code === 'MARKETPLACE_CREATE_PAGE_VISIBLE'
  );
  assert.deepEqual(page.state.clicks, ['avatar', 'see-all']);
});
