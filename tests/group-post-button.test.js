const assert = require('node:assert/strict');
const test = require('node:test');
const {
  clickFirstAvailableButton,
  clickFacebookMoreOptions,
  clickFacebookNext,
  clickFacebookPostText,
  clickGetWhatsAppMessagesBeforeVideoUpload,
  clickKeepEditingIfLeavePageDialog,
  containsVideoMedia,
  clickPostAfterCaptionCheck,
  isFacebookPostCreateUrl,
  isFacebookPostCreateUnavailable,
  isPersonalFacebookTarget,
  navigateToFacebookPublishTarget,
  resolveFacebookPublishTargetUrl,
  resolveFacebookComposer,
  runFacebookStepWithLeavePageRecovery,
  runScheduledFacebookHomeSequence,
  clickScheduledFacebookControl,
  uploadFacebookMedia,
} = require('../src/group-post');
const { runFacebookPostFlow } = require('../src/facebook-post-flow');

test('reusable Facebook post flow accepts another module adapter and preserves direct Post order', async () => {
  const events = [];
  const locator = { id: 'post-button' };
  const result = await runFacebookPostFlow({
    page: {}, taskControl: {}, hasVideo: false, filePaths: ['video.mp4'],
    expectedCaption: 'caption', autoPost: true, testMode: false,
  }, {
    notifyStep: step => events.push(`progress:${step}`),
    runStep: async (name, action) => { events.push(name); return action(); },
    cooldown: async () => {},
    clickPostText: async () => {},
    resolveComposer: async () => ({ id: 'composer' }),
    clickAddToPost: async () => {},
    clickWhatsAppOption: async () => {},
    enterCaption: async () => events.push('caption-entered'),
    uploadMedia: async () => events.push('media-uploaded'),
    verifyCaption: async () => true,
    waitForAction: async () => ({ name: 'Post', locator }),
    clickControl: async (_page, target, name) => { assert.equal(target, locator); events.push(`click:${name}`); },
    waitForStage: async () => null,
    findButton: async () => null,
  });

  assert.deepEqual(result, { status: 'posted', mediaType: 'media', finalAction: 'post' });
  assert.deepEqual(events.filter(value => !value.startsWith('progress:')), [
    "click What's on your mind",
    'open scheduled Facebook composer',
    'scheduled Facebook caption entry',
    'caption-entered',
    'scheduled Facebook media upload',
    'media-uploaded',
    'scheduled Facebook Post',
    'click:Post',
  ]);
});

function fakeLocator({ visible = true, clickError = null } = {}) {
  return {
    async count() { return 1; },
    async isVisible() { return visible; },
    async click() {
      if (clickError) throw new Error(clickError);
    },
  };
}

test('Leave Page recovery clicks exact Keep editing and retries the same step once', async () => {
  const events = [];
  const keepEditing = {
    async count() { return 1; },
    async isVisible() { return true; },
    async click() { events.push('keep-editing'); },
  };
  const leaveDialog = {
    async count() { return 1; },
    async isVisible() { return true; },
    filter() { return this; },
    last() { return this; },
    getByRole(_role, { name }) {
      return name instanceof RegExp && name.test('Keep editing') ? { first() { return keepEditing; } } : { first() { return { async count() { return 0; } }; } };
    },
  };
  const page = {
    locator() { return leaveDialog; },
    async waitForTimeout() {},
  };
  let attempts = 0;
  const result = await runFacebookStepWithLeavePageRecovery(page, null, 'video upload', async () => {
    attempts += 1;
    events.push('action');
    if (attempts === 1) throw new Error('blocked by Leave Page dialog');
    return 'continued';
  });

  assert.equal(result, 'continued');
  assert.deepEqual(events, ['action', 'keep-editing', 'action']);
  assert.equal(attempts, 2);
});

test('Leave Page recovery does not click unrelated controls or retry other failures', async () => {
  const clicked = [];
  const unrelatedDialog = {
    async count() { return 1; },
    async isVisible() { return true; },
    filter() { return this; },
    last() { return this; },
    getByRole() {
      return { first() { return { async count() { return 0; }, async isVisible() { return false; }, async click() { clicked.push('wrong-control'); } }; } };
    },
  };
  const page = { locator() { return unrelatedDialog; }, async waitForTimeout() {} };

  await assert.rejects(
    () => runFacebookStepWithLeavePageRecovery(page, null, 'caption entry', async () => { throw new Error('different failure'); }),
    /different failure/,
  );
  assert.deepEqual(clicked, []);
  assert.equal(await clickKeepEditingIfLeavePageDialog(page), false);
});

test('Post button flow fails closed after the selected candidate click fails', async () => {
  const clicked = [];
  const first = fakeLocator({ clickError: 'intercepted' });
  const second = {
    async count() { return 1; },
    async isVisible() { return true; },
    async click() { clicked.push('second'); },
  };

  await assert.rejects(
    () => clickFirstAvailableButton([
      { loc: first, tag: 'method-one' },
      { loc: second, tag: 'method-two' },
    ]),
    /intercepted/,
  );
  assert.deepEqual(clicked, []);
});

test('Post button fallback ignores hidden candidates', async () => {
  const tag = await clickFirstAvailableButton([
    { loc: fakeLocator({ visible: false }), tag: 'hidden' },
    { loc: fakeLocator(), tag: 'visible' },
  ]);

  assert.equal(tag, 'visible');
});

test('missing Get WhatsApp messages control is skipped before video upload', async () => {
  const missingControl = {
    first() { return this; },
    async count() { return 0; },
    async isVisible() { return false; },
  };
  const dialog = {
    getByRole() { return missingControl; },
    locator() { return missingControl; },
  };
  const result = await clickGetWhatsAppMessagesBeforeVideoUpload(dialog, { waitForTimeout: async () => {} }, {});
  assert.deepEqual(result, { clicked: false, skipped: true, tag: '' });
});

test('home composer fallback opens More options before requiring Get WhatsApp messages', async () => {
  const events = [];
  const moreButton = {
    async count() { return 1; },
    async isVisible() { return true; },
    async click() { events.push('more-options-click'); },
  };
  const dialog = {
    async count() { return 1; },
    getByRole(_role, { name }) {
      return {
        last() {
          return name instanceof RegExp && name.test('More options') ? moreButton : { async count() { return 0; } };
        },
      };
    },
    locator() { return { last() { return { async count() { return 0; } }; } }; },
  };

  const result = await clickFacebookMoreOptions(dialog, { waitForTimeout: async () => {} }, {});

  assert.deepEqual(result, { clicked: true, tag: 'more-options' });
  assert.deepEqual(events, ['more-options-click']);
});

test('Facebook home composer trigger retries until the Create post window is visible', async () => {
  let clickAttempts = 0;
  let composerOpen = false;
  const dialog = {
    filter() { return this; },
    last() { return this; },
    async count() { return composerOpen ? 1 : 0; },
    async isVisible() { return composerOpen; },
  };
  const trigger = {
    first() { return this; },
    async count() { return 1; },
    async isVisible() { return true; },
    async click() {
      clickAttempts += 1;
      if (clickAttempts >= 3) composerOpen = true;
    },
  };
  const page = {
    locator(selector) { return selector.includes('[role="dialog"]') ? dialog : trigger; },
    waitForTimeout() {},
  };

  assert.equal(await clickFacebookPostText(page, {}), true);
  assert.equal(clickAttempts, 3);
});

test('Facebook home composer can retry at the visible trigger position after locator click fails', async () => {
  let composerOpen = false;
  const clicks = [];
  const trigger = {
    first() { return this; },
    async count() { return 1; },
    async isVisible() { return true; },
    async click() { throw new Error('intercepted by the composer surface'); },
    async boundingBox() { return { x: 600, y: 130, width: 590, height: 50 }; },
  };
  const dialog = {
    filter() { return this; },
    last() { return this; },
    async count() { return composerOpen ? 1 : 0; },
    async isVisible() { return composerOpen; },
  };
  const page = {
    locator(selector) { return selector.includes('[role="dialog"]') ? dialog : trigger; },
    mouse: {
      async click(x, y, options) {
        clicks.push({ x, y, options });
        composerOpen = true;
      },
    },
    waitForTimeout() {},
  };

  assert.equal(await clickFacebookPostText(page, {}), true);
  assert.deepEqual(clicks, [{ x: 1072, y: 155, options: { delay: 50 } }]);
});

test('home composer fallback reports a missing More options control instead of throwing undefined locator errors', async () => {
  const missingControl = {
    last() { return this; },
    async count() { return 0; },
    async isVisible() { return false; },
  };
  const dialog = {
    getByRole() { return missingControl; },
    locator() { return missingControl; },
    getByText() { return undefined; },
  };

  await assert.rejects(
    () => clickFacebookMoreOptions(dialog, { waitForTimeout: async () => {} }, {}),
    /Cannot find Facebook Add to your post More options button/,
  );
});

test('home composer fallback fails when Get WhatsApp messages is unavailable', async () => {
  const missingControl = {
    first() { return this; },
    async count() { return 0; },
    async isVisible() { return false; },
  };
  const dialog = {
    getByRole() { return missingControl; },
    locator() { return missingControl; },
  };

  await assert.rejects(
    () => clickGetWhatsAppMessagesBeforeVideoUpload(dialog, { waitForTimeout: async () => {} }, {}, { required: true }),
    /Cannot find Facebook Get WhatsApp messages control/,
  );
});

test('video media detection distinguishes video from image paths', async () => {
  assert.equal(containsVideoMedia(['uploads/photo.jpg']), false);
  assert.equal(containsVideoMedia(['uploads/video/demo.mp4']), true);
  assert.equal(containsVideoMedia(['uploads/video/demo.MOV']), true);
});

test('personal profile publishing resolves to the Facebook post/create route', async () => {
  const personal = { groupUrl: 'https://www.facebook.com/', groupName: 'Personal profile' };
  const personalVideo = { ...personal, images: ['video.mp4'] };
  const group = { groupUrl: 'https://www.facebook.com/groups/123', groupName: 'Example Group' };

  assert.equal(isPersonalFacebookTarget(personal), true);
  assert.equal(isPersonalFacebookTarget(group), false);
  assert.equal(resolveFacebookPublishTargetUrl(personal), 'https://www.facebook.com/post/create');
  assert.equal(resolveFacebookPublishTargetUrl(personalVideo), 'https://www.facebook.com/');
  assert.equal(resolveFacebookPublishTargetUrl(group), group.groupUrl);
});

test('personal video starts at Facebook home and requires the home composer', async () => {
  const visited = [];
  const emptyDialog = {
    async count() { return 0; },
    async isVisible() { return false; },
    filter() { return this; },
    last() { return this; },
  };
  const page = {
    async goto(url) {
      visited.push(url);
    },
    locator() { return emptyDialog; },
    async waitForTimeout() {},
  };

  const result = await navigateToFacebookPublishTarget(
    page,
    { groupUrl: 'https://www.facebook.com/', groupName: 'Personal profile', images: ['video.mp4'] },
    {},
  );

  assert.deepEqual(visited, [
    'https://www.facebook.com/',
  ]);
  assert.equal(result.facebookHomeComposerFallback, true);
});

test('legacy post/create content-unavailable detection remains available', async () => {
  const visited = [];
  const emptyDialog = {
    async count() { return 0; },
    async isVisible() { return false; },
    filter() { return this; },
    last() { return this; },
  };
  const page = {
    url() { return 'https://www.facebook.com/'; },
    async goto(url) {
      visited.push(url);
    },
    locator() { return emptyDialog; },
    async waitForTimeout() {},
  };

  const result = await navigateToFacebookPublishTarget(
    page,
    { groupUrl: 'https://www.facebook.com/', groupName: 'Personal profile', images: ['video.mp4'] },
    {},
  );

  assert.equal(await isFacebookPostCreateUnavailable({
    url() { return 'https://www.facebook.com/post/create'; },
    locator() { return { async innerText() { return "This content isn't available at the moment"; } }; },
  }), true);
  assert.deepEqual(visited, [
    'https://www.facebook.com/',
  ]);
  assert.equal(result.facebookHomeComposerFallback, true);
});

test('reels/create is not accepted as the Facebook post composer', async () => {
  const page = {
    url() { return 'https://www.facebook.com/reels/create'; },
    locator() { throw new Error('composer lookup should stop at the URL guard'); },
  };

  assert.equal(isFacebookPostCreateUrl(page), false);
  await assert.rejects(
    () => resolveFacebookComposer(page, { timeoutMs: 0 }),
    /reels\/create.*post\/create/i,
  );
});

test('media upload fails closed if Facebook redirects to reels/create', async () => {
  let currentUrl = 'https://www.facebook.com/post/create';
  const fileInput = {
    async count() { return 1; },
    async setInputFiles() { currentUrl = 'https://www.facebook.com/reels/create'; },
  };
  const dialog = {
    locator(selector) {
      if (selector === 'input[type="file"]') return { last() { return fileInput; } };
      return { first() { return { async waitFor() {} }; } };
    },
  };
  const page = {
    url() { return currentUrl; },
    async waitForTimeout() {},
  };

  await assert.rejects(
    () => uploadFacebookMedia(page, dialog, ['video.mp4']),
    /redirected.*reels\/create/i,
  );
});

test('Facebook Post is not clicked when the caption editor is still empty', async () => {
  let postClicks = 0;
  const emptyEditor = {
    async count() { return 1; },
    nth() { return this; },
    async isVisible() { return true; },
    async inputValue() { return ''; },
    async innerText() { return ''; },
    async textContent() { return ''; },
  };
  const dialog = {
    locator() { return emptyEditor; },
  };
  const postButton = {
    async count() { return 1; },
    async isVisible() { return true; },
    async click() { postClicks += 1; },
  };

  await assert.rejects(
    () => clickPostAfterCaptionCheck(dialog, 'Caption that must be present', [
      { loc: postButton, tag: 'post' },
    ]),
    /caption was not entered/i,
  );
  assert.equal(postClicks, 0);
});

test('Facebook caption editor lookup clicks the visible editor once', async () => {
  let editorClicks = 0;
  const editor = {
    async count() { return 1; },
    first() { return this; },
    async isVisible() { return true; },
    async click() { editorClicks += 1; },
  };
  const dialog = {
    locator() { return editor; },
    getByText() {
      return {
        first() {
          return {
            async count() { return 0; },
          };
        },
      };
    },
  };

  const focused = await require('../src/group-post').focusFacebookMessageEditor(dialog);

  assert.equal(focused, true);
  assert.equal(editorClicks, 1);
});

test('Facebook caption editor falls back to What\'s on your mind when the reel editor is absent', async () => {
  let fallbackClicks = 0;
  const missingEditor = {
    first() { return this; },
    async count() { return 0; },
  };
  const fallbackEditor = {
    first() { return this; },
    async count() { return 1; },
    async isVisible() { return true; },
    async click() { fallbackClicks += 1; },
  };
  const dialog = {
    locator(selector) {
      return selector.includes('Describe your reel') ? missingEditor : fallbackEditor;
    },
  };

  const focused = await require('../src/group-post').focusFacebookMessageEditor(dialog);

  assert.equal(focused, true);
  assert.equal(fallbackClicks, 1);
});

test('Facebook video upload flow continues through caption and Post', async () => {
  const events = [];
  const waits = [];
  const editor = {
    value: '',
    async count() { return 1; },
    first() { return this; },
    nth() { return this; },
    async isVisible() { return true; },
    async click() { events.push('caption-editor-click'); },
    async fill(value) { this.value = value; events.push('caption-fill'); },
    async inputValue() { return this.value; },
    async innerText() { return this.value; },
    async textContent() { return this.value; },
  };
  const fileInput = {
    async count() { return 1; },
    async setInputFiles() { events.push('upload-file-input'); },
  };
  const whatsappButton = {
    async count() { return 1; },
    async isVisible() { return true; },
    async click() { events.push('get-whatsapp-click'); },
  };
  const postButton = {
    async count() { return 1; },
    async isVisible() { return true; },
    async click() { events.push('post-click'); },
  };
  const dialog = {
    getByRole(_role, { name }) {
      return {
        first() {
          if (name instanceof RegExp && name.test('Get WhatsApp messages')) return whatsappButton;
          if (name instanceof RegExp && name.test('Post')) return postButton;
          return { async count() { return 0; } };
        },
        last() {
          if (name instanceof RegExp && name.test('Get WhatsApp messages')) return whatsappButton;
          if (name instanceof RegExp && name.test('Post')) return postButton;
          return postButton;
        },
      };
    },
    locator(selector) {
      if (selector === 'input[type="file"]') return { last() { return fileInput; } };
      return {
        first() { return editor; },
        nth() { return editor; },
        async count() { return 1; },
      };
    },
  };
  const postText = {
    async count() { return 1; },
    first() { return this; },
    async isVisible() { return true; },
    async click() { events.push('post-text-click'); },
  };
  const page = {
    url() { return 'https://www.facebook.com/post/create'; },
    locator(selector) {
      if (selector === 'body') return dialog;
      if (selector.includes('button:visible') || selector.includes('has-text')) return postText;
      return { last() { return this; }, filter() { return this; }, async count() { return 0; } };
    },
    getByText() {
      return { first() { return { async count() { return 0; }, async isVisible() { return false; } }; } };
    },
    keyboard: {
      async down() {},
      async up(key) { editor.value += key === 'A' ? 'A' : ''; },
      async type() {},
    },
    async waitForTimeout(ms) { if (ms) waits.push(ms); },
  };

  const result = await require('../src/group-post').runFacebookPostSequence({
    page,
    images: ['video.mp4'],
    message: 'A',
    autoPost: true,
    inputMode: 'type',
    taskControl: {},
    onFacebookPostStep(step) { events.push(step); },
  });

  assert.equal(result.status, 'posted');
  assert.deepEqual(events.filter(value => [
    'click-post-text', 'upload-video', 'caption', 'post',
  ].includes(value)), [
    'upload-video', 'caption', 'post',
  ]);
  assert.deepEqual(events.filter(value => [
    'post-text-click', 'get-whatsapp-click', 'upload-file-input', 'caption-editor-click', 'caption-fill', 'post-click',
  ].includes(value)), [
    'get-whatsapp-click', 'upload-file-input', 'caption-editor-click', 'caption-fill', 'post-click',
  ]);
  assert.equal(events.includes('caption-editor-click'), true);
  assert.equal(events.includes('caption-fill'), true);
  assert.equal(events.includes('post-click'), true);
  assert.deepEqual(waits, [1000, 1000, 1000, 1000, 1000, 1000]);

});

test('home composer fallback fills caption, uploads video, clicks Next and never clicks Post', async () => {
  const events = [];
  let composerOpen = false;
  const editor = {
    value: '',
    async count() { return 1; },
    first() { return this; },
    nth() { return this; },
    async isVisible() { return true; },
    async click() { events.push('caption-editor-click'); },
    async fill(value) { this.value = value; events.push('caption-fill'); },
    async inputValue() { return this.value; },
    async innerText() { return this.value; },
    async textContent() { return this.value; },
  };
  const fileInput = {
    async count() { return 1; },
    async setInputFiles() { events.push('upload-file-input'); },
  };
  const moreButton = {
    async count() { return 1; },
    async isVisible() { return true; },
    async click() { events.push('more-options-click'); },
  };
  const whatsappButton = {
    async count() { return 1; },
    async isVisible() { return true; },
    async click() { events.push('get-whatsapp-click'); },
  };
  const nextButton = {
    async count() { return 1; },
    async isVisible() { return true; },
    async click() { events.push('next-click'); },
  };
  const postButton = {
    async count() { return 1; },
    async isVisible() { return true; },
    async click() { events.push('post-click'); },
  };
  const dialog = {
    filter() { return this; },
    async count() { return composerOpen ? 1 : 0; },
    getByRole(_role, { name }) {
      return {
        last() {
          if (name instanceof RegExp && name.test('More options')) return moreButton;
          if (name instanceof RegExp && name.test('Get WhatsApp messages')) return whatsappButton;
          if (name instanceof RegExp && name.test('Next')) return nextButton;
          if (name instanceof RegExp && name.test('Post')) return postButton;
          return { async count() { return 0; } };
        },
        first() {
          return this.last();
        },
      };
    },
    locator(selector) {
      if (selector === 'input[type="file"]') return { last() { return fileInput; } };
      return {
        first() { return editor; },
        nth() { return editor; },
        filter() { return this; },
        last() { return { async count() { return 0; } }; },
        async count() { return 1; },
      };
    },
  };
  const postText = {
    async count() { return 1; },
    first() { return this; },
    async isVisible() { return true; },
    async click() { events.push('post-text-click'); composerOpen = true; },
  };
  const page = {
    url() { return 'https://www.facebook.com/'; },
    locator(selector) {
      if (selector.includes('[role="dialog"]')) return { filter() { return this; }, last() { return dialog; } };
      return { first() { return postText; } };
    },
    async waitForTimeout() {},
  };

  const result = await require('../src/group-post').runFacebookPostSequence({
    page,
    images: ['video.mp4'],
    message: 'A',
    autoPost: true,
    facebookHomeComposerFallback: true,
    onFacebookPostStep(step) { events.push(step); },
  });

  assert.equal(result.status, 'ready_to_post');
  assert.deepEqual(events.filter(value => [
    'post-text-click', 'more-options-click', 'get-whatsapp-click', 'caption',
    'caption-fill', 'upload-video', 'upload-file-input', 'next', 'next-click', 'post-click',
  ].includes(value)), [
    'post-text-click', 'more-options-click', 'get-whatsapp-click', 'caption',
    'caption-fill', 'upload-video', 'upload-file-input', 'next', 'next-click',
  ]);
  assert.equal(events.includes('post-click'), false);
});

test('Facebook personal-profile video publishing recognizes post/create even when the UI says Create reel', async () => {
  const body = { name: 'full-page-body' };
  const reelSignal = {
    first() { return this; },
    async count() { return 1; },
    async isVisible() { return true; },
  };
  const page = {
    url() { return 'https://www.facebook.com/post/create'; },
    locator(selector) {
      if (selector === 'body') return body;
      return {
        last() { return this; },
        filter() { return this; },
        async count() { return 0; },
      };
    },
    getByText() { return reelSignal; },
    async waitForTimeout() {},
  };

  const composer = await resolveFacebookComposer(page, { timeoutMs: 0 });

  assert.equal(composer, body);
});

function createScheduledHomePage({ finalAction = 'post' } = {}) {
  const events = [];
  let composerOpen = false;
  let stage = 'Create post';
  let addToPostMenuOpen = false;

  const editor = {
    value: '',
    first() { return this; },
    nth() { return this; },
    async count() { return 1; },
    async isVisible() { return true; },
    async click() { events.push('caption-editor-click'); },
    async fill(value) { this.value = value; events.push('caption-fill'); },
    async inputValue() { return this.value; },
    async innerText() { return this.value; },
    async textContent() { return this.value; },
  };
  const fileInput = {
    async count() { return 1; },
    async setInputFiles() { events.push('upload-file-input'); },
  };
  const postButton = {
    last() { return this; },
    async count() { return finalAction === 'post' ? 1 : 0; },
    async isVisible() { return finalAction === 'post'; },
    async isEnabled() { return finalAction === 'post'; },
    async click() { events.push('post-click'); },
  };
  const nextButton = {
    last() { return this; },
    async count() { return finalAction === 'next' && stage !== 'Reel settings' ? 1 : 0; },
    async isVisible() { return finalAction === 'next' && stage !== 'Reel settings'; },
    async isEnabled() { return finalAction === 'next' && stage !== 'Reel settings'; },
    async click() {
      events.push(stage === 'Create post' ? 'next-first-click' : 'next-second-click');
      stage = stage === 'Create post' ? 'Edit reel' : 'Reel settings';
    },
  };
  const finalSettingsPost = {
    last() { return this; },
    async count() { return stage === 'Reel settings' ? 1 : 0; },
    async isVisible() { return stage === 'Reel settings'; },
    async isEnabled() { return stage === 'Reel settings'; },
    async click() { events.push('settings-post-click'); },
  };
  const addToPostContainer = {
    last() { return this; },
    async count() { return composerOpen && !addToPostMenuOpen ? 1 : 0; },
    async isVisible() { return composerOpen && !addToPostMenuOpen; },
    async isEnabled() { return composerOpen && !addToPostMenuOpen; },
    async click() { events.push('add-to-post-click'); addToPostMenuOpen = true; },
  };
  const whatsappButton = {
    first() { return this; },
    async count() { return addToPostMenuOpen ? 1 : 0; },
    async isVisible() { return addToPostMenuOpen; },
    async isEnabled() { return addToPostMenuOpen; },
    async click() { events.push('get-whatsapp-click'); addToPostMenuOpen = false; },
  };
  const composer = {
    async count() { return composerOpen ? 1 : 0; },
    async isVisible() { return composerOpen; },
    getByRole(_role, { name }) {
      if (name instanceof RegExp && name.test('Post')) return postButton;
      if (name instanceof RegExp && name.test('Next')) return nextButton;
      if (name instanceof RegExp && name.test('Get WhatsApp messages')) return whatsappButton;
      return { last() { return { async count() { return 0; } }; } };
    },
    locator(selector) {
      if (selector === 'input[type="file"]') return { last() { return fileInput; } };
      if (selector.includes('Get WhatsApp messages')) return { first() { return whatsappButton; } };
      if (selector === '[aria-label="Add to your post"]') return { last() { return addToPostContainer; } };
      return editor;
    },
  };
  const settings = {
    async count() { return stage !== 'Create post' ? 1 : 0; },
    async isVisible() { return stage !== 'Create post'; },
    getByRole(_role, { name }) {
      if (name instanceof RegExp && name.test('Post')) return finalSettingsPost;
      if (name instanceof RegExp && name.test('Next')) return nextButton;
      return { last() { return { async count() { return 0; } }; } };
    },
    locator() { return editor; },
  };
  const emptySurface = {
    filter() { return this; },
    last() { return this; },
    async count() { return 0; },
    async isVisible() { return false; },
  };
  const dialogSurface = {
    filter() { return this; },
    last() { return composerOpen ? composer : emptySurface; },
    async count() { return composerOpen ? 1 : 0; },
    async isVisible() { return composerOpen; },
  };
  const settingsSurface = {
    filter({ hasText }) {
      const expectedStage = hasText instanceof RegExp && hasText.test(stage);
      return expectedStage ? this : emptySurface;
    },
    last() { return settings; },
    async count() { return stage !== 'Create post' ? 1 : 0; },
    async isVisible() { return stage !== 'Create post'; },
  };
  const trigger = {
    first() { return this; },
    async count() { return 1; },
    async isVisible() { return true; },
    async click() { events.push('post-text-click'); composerOpen = true; },
  };
  const page = {
    getByRole(_role, { name }) {
      return name instanceof RegExp && name.test("What's on your mind") ? trigger : { first() { return trigger; } };
    },
    getByText() { return { first() { return { async count() { return 0; } }; } }; },
    locator(selector) {
      if (selector.includes('[role="dialog"][aria-modal="true"]')) return dialogSurface;
      if (selector.includes('[role="dialog"]:visible')) return settingsSurface;
      return { first() { return trigger; } };
    },
    async waitForTimeout() {},
  };

  return { page, events };
}

test('scheduled Facebook video clicks WhatsApp option before the real Post control', async () => {
  const { page, events } = createScheduledHomePage({ finalAction: 'post' });
  const result = await runScheduledFacebookHomeSequence({
    page,
    images: ['video.mp4'],
    message: 'Scheduled caption',
    autoPost: true,
    taskControl: {},
    onFacebookPostStep(step) { events.push(step); },
  });

  assert.equal(result.status, 'posted');
  assert.deepEqual(events.filter(value => [
    'post-text-click', 'caption-editor-click', 'caption-fill', 'upload-file-input',
    'post-click', 'add-to-post-click', 'get-whatsapp-click', 'next-click', 'settings-post-click',
  ].includes(value)), [
    'post-text-click', 'add-to-post-click', 'get-whatsapp-click',
    'caption-editor-click', 'caption-fill', 'upload-file-input', 'post-click',
  ]);
  assert.equal(events.includes('next-click'), false);
});

test('scheduled Facebook Home flow clicks Next twice through Edit reel to Reel settings Post', async () => {
  const { page, events } = createScheduledHomePage({ finalAction: 'next' });
  const result = await runScheduledFacebookHomeSequence({
    page,
    images: ['video.mp4'],
    message: 'Scheduled caption',
    autoPost: true,
    taskControl: {},
    onFacebookPostStep(step) { events.push(step); },
  });

  assert.equal(result.status, 'posted');
  assert.equal(result.finalAction, 'next-next-post');
  assert.deepEqual(events.filter(value => [
    'post-text-click', 'caption-editor-click', 'caption-fill', 'upload-file-input',
    'add-to-post-click', 'get-whatsapp-click', 'next-first-click', 'next-second-click', 'settings-post-click',
  ].includes(value)), [
    'post-text-click', 'add-to-post-click', 'get-whatsapp-click',
    'caption-editor-click', 'caption-fill', 'upload-file-input',
    'next-first-click', 'next-second-click', 'settings-post-click',
  ]);
  assert.equal(events.includes('post-click'), false);
});

test('scheduled Facebook Home flow keeps Test Mode before the final Post click', async () => {
  const { page, events } = createScheduledHomePage({ finalAction: 'post' });
  const result = await runScheduledFacebookHomeSequence({
    page,
    images: ['video.mp4'],
    message: 'Scheduled caption',
    autoPost: false,
    testMode: true,
    taskControl: {},
    onFacebookPostStep(step) { events.push(step); },
  });

  assert.equal(result.status, 'ready_to_post');
  assert.equal(events.includes('post-click'), false);
  assert.equal(events.includes('next-click'), false);
  assert.equal(events.includes('settings-post-click'), false);
});

test('scheduled Facebook controls use the target bounding box for mouse fallback', async () => {
  const clicks = [];
  const locator = {
    async count() { return 1; },
    async isVisible() { return true; },
    async isEnabled() { return true; },
    async click() { throw new Error('intercepted'); },
    async boundingBox() { return { x: 100, y: 200, width: 80, height: 40 }; },
  };
  const page = { mouse: { async click(x, y) { clicks.push([x, y]); } } };

  assert.equal(await clickScheduledFacebookControl(page, locator, 'Post'), 'Post');
  assert.deepEqual(clicks, [[140, 220]]);
});

test('scheduled Facebook control failure stops before later clicks', async () => {
  const events = [];
  const locator = {
    async count() { return 0; },
    async click() { events.push('unexpected-click'); },
  };

  await assert.rejects(
    () => clickScheduledFacebookControl({ mouse: { async click() { events.push('unexpected-mouse-click'); } } }, locator, 'Post'),
    /Cannot find Facebook Post control/
  );
  assert.deepEqual(events, []);
});
