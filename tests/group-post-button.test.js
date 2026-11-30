const assert = require('node:assert/strict');
const test = require('node:test');
const {
  clickFirstAvailableButton,
  clickGetWhatsAppMessagesBeforeVideoUpload,
  waitForFacebookPostCreateExit,
  waitForFacebookVideoUploadCompletion,
  clickKeepEditingIfLeavePageDialog,
  containsVideoMedia,
  clickPostAfterCaptionCheck,
  isFacebookPostCreateUrl,
  isPersonalFacebookTarget,
  resolveFacebookPublishTargetUrl,
  resolveFacebookComposer,
  runFacebookStepWithLeavePageRecovery,
  uploadFacebookMedia,
} = require('../src/group-post');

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

test('Facebook video upload completion waits until the visible Uploading indicator disappears', async () => {
  let uploadingVisible = true;
  let polls = 0;
  const uploadingIndicator = {
    first() { return this; },
    async count() { return 1; },
    async isVisible() { return uploadingVisible; },
  };
  const dialog = {
    getByText() { return uploadingIndicator; },
    locator() { return uploadingIndicator; },
  };
  const page = {
    async waitForTimeout() {
      polls += 1;
      uploadingVisible = false;
    },
  };

  const result = await waitForFacebookVideoUploadCompletion(dialog, page, {}, { timeoutMs: 100, pollMs: 10 });

  assert.deepEqual(result, { completed: true, waited: true });
  assert.equal(polls, 1);
});

test('Facebook video upload completion fails closed when Uploading remains visible', async () => {
  const uploadingIndicator = {
    first() { return this; },
    async count() { return 1; },
    async isVisible() { return true; },
  };
  const dialog = { getByText() { return uploadingIndicator; } };
  const page = { async waitForTimeout() {} };

  await assert.rejects(
    () => waitForFacebookVideoUploadCompletion(dialog, page, {}, { timeoutMs: 0 }),
    /still in progress.*refusing to click Post/i,
  );
});

test('Facebook Post completion waits until the post/create page is left', async () => {
  let currentUrl = 'https://www.facebook.com/post/create';
  let polls = 0;
  const page = {
    url() { return currentUrl; },
    async waitForTimeout() {
      polls += 1;
      currentUrl = 'https://www.facebook.com/';
    },
  };

  const result = await waitForFacebookPostCreateExit(page, {}, { timeoutMs: 100, pollMs: 10 });

  assert.deepEqual(result, { completed: true, waited: true });
  assert.equal(polls, 1);
});

test('Facebook Post completion fails closed when post/create remains open', async () => {
  const page = {
    url() { return 'https://www.facebook.com/post/create'; },
  };

  await assert.rejects(
    () => waitForFacebookPostCreateExit(page, {}, { timeoutMs: 0 }),
    /did not leave \/post\/create.*refusing to report success/i,
  );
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

test('video media detection distinguishes video from image paths', async () => {
  assert.equal(containsVideoMedia(['uploads/photo.jpg']), false);
  assert.equal(containsVideoMedia(['uploads/video/demo.mp4']), true);
  assert.equal(containsVideoMedia(['uploads/video/demo.MOV']), true);
});

test('personal profile publishing resolves to the Facebook post/create route', async () => {
  const personal = { groupUrl: 'https://www.facebook.com/', groupName: 'Personal profile' };
  const group = { groupUrl: 'https://www.facebook.com/groups/123', groupName: 'Example Group' };

  assert.equal(isPersonalFacebookTarget(personal), true);
  assert.equal(isPersonalFacebookTarget(group), false);
  assert.equal(resolveFacebookPublishTargetUrl(personal), 'https://www.facebook.com/post/create');
  assert.equal(resolveFacebookPublishTargetUrl(group), group.groupUrl);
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
  let uploadingVisible = true;
  let currentUrl = 'https://www.facebook.com/post/create';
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
    async click() {
      assert.equal(uploadingVisible, false);
      currentUrl = 'https://www.facebook.com/';
      events.push('post-click');
    },
  };
  const uploadingIndicator = {
    first() { return this; },
    async count() { return 1; },
    async isVisible() { return uploadingVisible; },
  };
  const missingUploadingLocator = {
    first() { return this; },
    async count() { return 0; },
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
    getByText() { return uploadingIndicator; },
    locator(selector) {
      if (selector.startsWith('text=')) return missingUploadingLocator;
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
    url() { return currentUrl; },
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
    async waitForTimeout(ms) {
      if (ms) waits.push(ms);
      if (ms === 250) uploadingVisible = false;
    },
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
  assert.deepEqual(waits, [1000, 1000, 1000, 1000, 1000, 250, 1000]);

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
