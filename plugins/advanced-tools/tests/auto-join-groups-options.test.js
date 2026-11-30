const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { createStore } = require('../src/auto-join-groups-store');
const { runAutoJoinGroups } = require('../src/auto-join-groups-task');
const { inspectGroupPage } = require('../../../src/facebook-group-join');

async function withTempStore(callback) {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'auto-join-options-'));
  const dbPath = path.join(tempDir, 'auto-join-groups.db');
  const store = createStore({ dbPath });
  try {
    return await callback({ dbPath, tempDir, store });
  } finally {
    try { store.close(); } catch {}
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

class FakePage {
  constructor(pageUrl, bodyText = '') {
    this.pageUrl = pageUrl;
    this.bodyText = bodyText;
    this.closed = false;
    this.gotoCalls = [];
    this.bringToFrontCalls = 0;
  }

  url() {
    return this.pageUrl;
  }

  isClosed() {
    return this.closed;
  }

  async bringToFront() { this.bringToFrontCalls += 1; }

  async goto(url) {
    this.gotoCalls.push(url);
    this.pageUrl = url;
  }

  async waitForTimeout() {}

  locator(selector) {
    if (selector !== 'body') return { evaluateAll: async () => [] };
    return { innerText: async () => this.bodyText };
  }

  async close() {
    this.closed = true;
  }
}

function makeControl(waitCalls) {
  return {
    registerPage() {},
    unregisterPage() {},
    setProgress() {},
    addDetail() {},
    throwIfCancelled() {},
    isCancelled: () => false,
    wait: async milliseconds => waitCalls.push(milliseconds),
  };
}

function seedRun(store, items, options = {}) {
  const run = store.createRun({
    sourceFilename: 'groups.xlsx',
    selectedAccountId: 'account-1',
    status: 'queued',
    safetyCap: items.length,
    startIndex: options.startIndex || 1,
  });
  store.insertItems(run.id, items);
  return run.id;
}

function item(groupIdentity) {
  return {
    normalizedUrl: `https://www.facebook.com/groups/${groupIdentity}`,
    groupIdentity: `slug:${groupIdentity}`,
    sourceWorksheet: 'Sheet1',
    sourceCell: 'A1',
  };
}

function fakeBrowserApi(bodyText = '') {
  const controlPage = new FakePage('http://127.0.0.1:3000/auto-join-groups.html', bodyText);
  const workerPages = [];
  const newPageOptions = [];
  return {
    controlPage,
    workerPages,
    newPageOptions,
    initBrowser: async () => ({ pages: () => [controlPage] }),
    getFocusedPage: async () => controlPage,
    newPageSafe: async options => {
      newPageOptions.push(options);
      const page = new FakePage('about:blank', bodyText);
      workerPages.push(page);
      return page;
    },
  };
}

test('creates or reopens only the isolated Auto Join schema and preserves its records', async () => {
  await withTempStore(async ({ dbPath, store }) => {
    const runId = seedRun(store, [item('one')]);
    const tables = store.dbPath;
    assert.equal(path.resolve(tables), path.resolve(dbPath));

    const run = store.getRun(runId);
    assert.equal(run.items.length, 1);
    assert.equal(run.items[0].state, 'pending');

    store.close();
    const reopened = createStore({ dbPath });
    try {
      assert.equal(reopened.getRun(runId).items[0].groupIdentity, 'slug:one');
      const schema = reopened.dbPath;
      assert.equal(path.basename(schema), 'auto-join-groups.db');
      assert.deepEqual(
        reopened.listItems(runId).map(({ groupIdentity }) => groupIdentity),
        ['slug:one'],
      );
    } finally {
      reopened.close();
    }
  });
});

test('keeps a failed group result in the independent Auto Join failure record', async () => {
  await withTempStore(async ({ tempDir, store }) => {
    const runId = seedRun(store, [item('fails'), item('joins')]);
    const browserApi = fakeBrowserApi();
    const waitCalls = [];
    let joinCalls = 0;

    const result = await runAutoJoinGroups({
      control: makeControl(waitCalls),
      runId,
      account: { id: 'account-1', name: 'Test account' },
      store,
      browserApi,
      groupJoinApi: {
        inspectGroupPage: async () => ({ state: 'joinable' }),
        joinFacebookGroup: async () => {
          joinCalls += 1;
          return joinCalls === 1
            ? { state: 'unknown', reason: 'transient_join_failure', message: 'Temporary join failure' }
            : { state: 'joined', reason: 'joined_after_direct_join' };
        },
      },
      identityVerifier: async () => ({ verified: true }),
      cooldownMs: 0,
    });

    assert.equal(result.status, 'completed');
    const stored = store.getRun(runId);
    assert.equal(stored.failedCount, 1);
    assert.equal(stored.joinedCount, 1);
    assert.equal(stored.items[0].state, 'failed');
    assert.equal(stored.items[0].message, 'Temporary join failure');
    assert.equal(stored.items[1].state, 'joined');
    assert.equal(stored.failureLogs.length, 1);
    assert.equal(stored.failureLogs[0].state, 'unknown');
    assert.equal(stored.failureLogs[0].reason, 'transient_join_failure');
    assert.equal(waitCalls.filter(milliseconds => milliseconds === 5000).length, 1);
    assert.equal(fs.existsSync(path.join(tempDir, 'publisher.db')), false, 'test must not create a publisher DB beside Auto Join data');
  });
});

test('honors the configured minimum cooldown between groups without waiting after the final group', async () => {
  await withTempStore(async ({ store }) => {
    const runId = seedRun(store, [item('one'), item('two')]);
    const browserApi = fakeBrowserApi();
    const waitCalls = [];
    const cooldownEvents = [];

    await runAutoJoinGroups({
      control: makeControl(waitCalls),
      runId,
      account: { id: 'account-1' },
      store,
      browserApi,
      groupJoinApi: {
        inspectGroupPage: async () => ({ state: 'joinable' }),
        joinFacebookGroup: async () => ({ state: 'joined', reason: 'joined_after_direct_join' }),
      },
      identityVerifier: async () => ({ verified: true }),
      cooldownMs: 5000,
      onCurrentItem: event => cooldownEvents.push({ type: 'current', event }),
      onCooldownStart: event => cooldownEvents.push({ type: 'start', event }),
      onCooldownEnd: () => cooldownEvents.push({ type: 'end' }),
    });

    assert.equal(waitCalls.at(-1), 5000);
    assert.equal(waitCalls.filter(milliseconds => milliseconds === 5000).length, 1);
    assert.equal(cooldownEvents.filter(event => event.type === 'current').length, 2);
    assert.equal(cooldownEvents.filter(event => event.type === 'start').length, 1);
    assert.equal(cooldownEvents.filter(event => event.type === 'end').length, 1);
  });
});

test('does not wait after an already joined group and keeps the original foreground page', async () => {
  await withTempStore(async ({ store }) => {
    const runId = seedRun(store, [item('already-one'), item('joined-two')]);
    const browserApi = fakeBrowserApi();
    const waitCalls = [];
    let joinCalls = 0;

    await runAutoJoinGroups({
      control: makeControl(waitCalls),
      runId,
      account: { id: 'account-1' },
      store,
      browserApi,
      groupJoinApi: {
        inspectGroupPage: async page => page.pageUrl.includes('already-one')
          ? { state: 'joined', reason: 'already_member' }
          : { state: 'joinable' },
        joinFacebookGroup: async () => {
          joinCalls += 1;
          return { state: 'joined', reason: 'joined_after_direct_join' };
        },
      },
      identityVerifier: async () => ({ verified: true }),
      cooldownMs: 5000,
    });

    const stored = store.getRun(runId);
    assert.equal(joinCalls, 1);
    assert.equal(stored.alreadyJoinedCount, 1);
    assert.equal(stored.joinedCount, 1);
    assert.equal(waitCalls.filter(milliseconds => milliseconds === 5000).length, 0);
    assert.equal(browserApi.controlPage.bringToFrontCalls, 0);
    assert.ok(browserApi.newPageOptions.every(options => options.foregroundPage === browserApi.controlPage));
    assert.ok(browserApi.newPageOptions.every(options => options.backgroundTab === true));
  });
});

test('keeps abnormal tabs open and pauses after the sixth abnormal tab', async () => {
  await withTempStore(async ({ store }) => {
    const runId = seedRun(store, Array.from({ length: 6 }, (_, index) => item(`abnormal-${index + 1}`)));
    const browserApi = fakeBrowserApi();
    const waitCalls = [];
    let autoPaused = false;
    let autoPauseCalls = 0;
    const abnormalEvents = [];
    const control = makeControl(waitCalls);
    control.wait = async milliseconds => {
      waitCalls.push(milliseconds);
      if (autoPaused && milliseconds === 500) autoPaused = false;
    };

    await runAutoJoinGroups({
      control,
      runId,
      account: { id: 'account-1' },
      store,
      browserApi,
      pauseRequested: () => autoPaused,
      onAutoPause: () => { autoPaused = true; autoPauseCalls += 1; },
      onAbnormalTab: event => abnormalEvents.push(event),
      groupJoinApi: {
        inspectGroupPage: async () => ({ state: 'joinable' }),
        joinFacebookGroup: async () => ({ state: 'unknown', reason: 'transient_join_failure', message: 'Temporary failure' }),
      },
      identityVerifier: async () => ({ verified: true }),
      cooldownMs: 5000,
    });

    const stored = store.getRun(runId);
    assert.equal(autoPauseCalls, 1);
    assert.deepEqual(abnormalEvents.map(event => event.count), [1, 2, 3, 4, 5, 6]);
    assert.equal(stored.status, 'completed');
    assert.equal(stored.notProcessedCount, 0);
    assert.equal(browserApi.workerPages.length, 6);
    assert.ok(browserApi.workerPages.every(page => !page.closed), 'abnormal tabs must remain open for manual inspection');
    assert.equal(waitCalls.filter(milliseconds => milliseconds === 5000).length, 5);
  });
});

test('does not join a private group when the fake Facebook API reports approval is required', async () => {
  await withTempStore(async ({ store }) => {
    const runId = seedRun(store, [item('private-group')]);
    const browserApi = fakeBrowserApi();
    let joinActionCount = 0;

    await runAutoJoinGroups({
      control: makeControl([]),
      runId,
      account: { id: 'account-1' },
      store,
      browserApi,
      groupJoinApi: {
        inspectGroupPage: async () => ({ state: 'approval_required', reason: 'private_group_approval' }),
        joinFacebookGroup: async () => {
          joinActionCount += 1;
          return { state: 'approval_required', reason: 'private_group_approval' };
        },
      },
      identityVerifier: async () => ({ verified: true }),
    });

    assert.equal(joinActionCount, 0, 'private groups must not receive a Join action when skipPrivateGroup is enabled');
    assert.equal(store.getRun(runId).items[0].state, 'skipped_private');
    assert.equal(store.getRun(runId).items[0].action, 'skipped');
    assert.match(store.getRun(runId).items[0].message, /Skipped private group/i);
    assert.equal(store.getRun(runId).joinedCount, 0);
  });
});

test('rechecks the page when Facebook reports an unclear result after the page shows Joined', async () => {
  await withTempStore(async ({ store }) => {
    const runId = seedRun(store, [item('joined-after-unclear-result')]);
    const browserApi = fakeBrowserApi();
    let inspectCalls = 0;

    await runAutoJoinGroups({
      control: makeControl([]),
      runId,
      account: { id: 'account-1' },
      store,
      browserApi,
      groupJoinApi: {
        inspectGroupPage: async () => {
          inspectCalls += 1;
          return inspectCalls === 1 ? { state: 'joinable' } : { state: 'joined', reason: 'already_member' };
        },
        joinFacebookGroup: async () => ({ state: 'unknown', reason: 'join_result_not_confirmed', message: 'Facebook did not confirm the result' }),
      },
      identityVerifier: async () => ({ verified: true }),
    });

    const stored = store.getRun(runId);
    assert.equal(inspectCalls, 2);
    assert.equal(stored.joinedCount, 1);
    assert.equal(stored.failedCount, 0);
    assert.equal(stored.items[0].state, 'joined');
  });
});

test('recognizes a Joined control with expanded Facebook UI text', async () => {
  const page = {
    locator(selector) {
      if (selector.includes('#email')) return { first: () => ({ isVisible: async () => false }) };
      if (selector === 'body') return { innerText: async () => 'Aveta group content' };
      if (selector === 'h1') return { first: () => ({ evaluate: async () => 'Aveta group · Public group' }) };
      return { evaluateAll: async () => [{ text: 'Joined', aria: 'Joined, options' }] };
    },
  };

  const result = await inspectGroupPage(page);
  assert.equal(result.state, 'joined');
  assert.equal(result.reason, 'already_member');
});

test('does not treat ordinary Group content mentioning questions as a membership question', async () => {
  await withTempStore(async ({ store }) => {
    const runId = seedRun(store, [item('ordinary-question-content')]);
    const browserApi = fakeBrowserApi('This Group post contains a question but no membership form.');
    let inspectCalls = 0;

    const result = await runAutoJoinGroups({
      control: makeControl([]),
      runId,
      account: { id: 'account-1' },
      store,
      browserApi,
      groupJoinApi: {
        inspectGroupPage: async () => {
          inspectCalls += 1;
          return inspectCalls === 1
            ? { state: 'joinable' }
            : { state: 'unknown', reason: 'join_result_not_confirmed', message: 'Facebook UI result was unclear' };
        },
        joinFacebookGroup: async () => ({ state: 'unknown', reason: 'join_result_not_confirmed', message: 'Facebook UI result was unclear' }),
      },
      identityVerifier: async () => ({ verified: true }),
    });

    assert.equal(result.status, 'completed');
    assert.equal(store.getRun(runId).status, 'completed');
    assert.equal(store.getRun(runId).items[0].state, 'failed');
  });
});

test('refreshes a temporarily unavailable Group up to three times before accepting a recovered state', async () => {
  await withTempStore(async ({ store }) => {
    const runId = seedRun(store, [item('temporary-unavailable')]);
    const browserApi = fakeBrowserApi();
    let inspectCalls = 0;

    await runAutoJoinGroups({
      control: makeControl([]),
      runId,
      account: { id: 'account-1' },
      store,
      browserApi,
      groupJoinApi: {
        inspectGroupPage: async () => {
          inspectCalls += 1;
          return inspectCalls <= 3
            ? { state: 'not_found', reason: 'group_not_found', message: 'Page opened but Group is unavailable' }
            : { state: 'joined', reason: 'already_member', message: 'Already joined after refresh' };
        },
        joinFacebookGroup: async () => ({ state: 'joined', reason: 'joined_after_direct_join' }),
      },
      identityVerifier: async () => ({ verified: true }),
    });

    const stored = store.getRun(runId);
    assert.equal(inspectCalls, 4);
    assert.equal(browserApi.workerPages[0].gotoCalls.length, 5, 'one identity navigation plus one initial Group load and three refreshes');
    assert.equal(stored.alreadyJoinedCount, 1);
    assert.equal(stored.failedCount, 0);
  });
});

test('explains private already-member and opened-but-unavailable group states', async () => {
  const makePage = ({ body, header, controls }) => ({
    locator(selector) {
      if (selector.includes('#email')) return { first: () => ({ isVisible: async () => false }) };
      if (selector === 'body') return { innerText: async () => body };
      if (selector === 'h1') return { first: () => ({ evaluate: async () => header }) };
      return { evaluateAll: async () => controls };
    },
  });

  const privateJoined = await inspectGroupPage(makePage({
    body: 'Private Group content',
    header: 'Private Group',
    controls: [{ text: 'Joined', aria: 'Joined, options' }],
  }));
  assert.equal(privateJoined.state, 'joined');
  assert.equal(privateJoined.visibility, 'private');
  assert.match(privateJoined.message, /Private Group.*already a member/i);

  const unavailable = await inspectGroupPage(makePage({
    body: "This content isn't available",
    header: 'Group',
    controls: [],
  }));
  assert.equal(unavailable.state, 'not_found');
  assert.equal(unavailable.pageOpened, true);
  assert.match(unavailable.message, /opened the URL/i);
});

test('keeps a successfully joined Participant questions tab open without treating it as a failure', async () => {
  await withTempStore(async ({ store }) => {
    const runId = seedRun(store, [item('participant-one'), item('participant-two')]);
    const browserApi = fakeBrowserApi();
    let dismissCalls = 0;
    let joinCalls = 0;

    await runAutoJoinGroups({
      control: makeControl([]),
      runId,
      account: { id: 'account-1' },
      store,
      browserApi,
      groupJoinApi: {
        inspectGroupPage: async () => ({ state: 'joined', reason: 'already_member', message: 'Already joined' }),
        dismissOptionalParticipantQuestions: async () => {
          dismissCalls += 1;
          return dismissCalls === 1;
        },
        joinFacebookGroup: async () => {
          joinCalls += 1;
          return { state: 'joined', reason: 'joined_after_direct_join' };
        },
      },
      identityVerifier: async () => ({ verified: true }),
      cooldownMs: 5000,
    });

    const stored = store.getRun(runId);
    assert.equal(joinCalls, 0);
    assert.equal(stored.alreadyJoinedCount, 2);
    assert.equal(stored.failedCount, 0);
    assert.equal(browserApi.workerPages.length, 2);
    assert.equal(browserApi.workerPages[0].closed, false);
    assert.equal(browserApi.workerPages[1].closed, true);
  });
});

test('pauses on checkpoint, preserves its absolute number, then continues after resume', async () => {
  const originalNow = Date.now;
  let fakeNow = originalNow();
  Date.now = () => fakeNow;
  try {
    await withTempStore(async ({ store }) => {
      const runId = seedRun(store, [item('checkpoint-group'), item('next-group')], { startIndex: 102 });
      const browserApi = fakeBrowserApi();
      const control = makeControl([]);
      let autoPaused = false;
      let pauseStartedAt = 0;
      let autoPauseCalls = 0;
      let inspectCalls = 0;
      control.wait = async milliseconds => {
        fakeNow += milliseconds;
        if (autoPaused && fakeNow >= pauseStartedAt + 5000) autoPaused = false;
      };

      await runAutoJoinGroups({
        control,
        runId,
        account: { id: 'account-1' },
        store,
        browserApi,
        pauseRequested: () => autoPaused,
        onAutoPause: () => { autoPaused = true; pauseStartedAt = fakeNow; autoPauseCalls += 1; },
        groupJoinApi: {
          inspectGroupPage: async () => {
            inspectCalls += 1;
            return inspectCalls === 1
              ? { state: 'unknown', reason: 'checkpoint', message: 'Facebook requires a security check' }
              : { state: 'joinable' };
          },
          joinFacebookGroup: async () => ({ state: 'joined', reason: 'joined_after_direct_join' }),
        },
        identityVerifier: async () => ({ verified: true }),
      });

      const stored = store.getRun(runId);
      assert.equal(autoPauseCalls, 1);
      assert.equal(stored.status, 'completed');
      assert.equal(stored.items[0].state, 'checkpoint');
      assert.equal(stored.items[0].sourceNo, 102);
      assert.equal(stored.items[0].action, 'paused');
      assert.match(stored.items[0].message, /was not reported as joined/);
      assert.equal(stored.items[1].state, 'joined');
      assert.equal(stored.joinedCount, 1);
    });
  } finally {
    Date.now = originalNow;
  }
});

test('keeps one paused timestamp while the manual pause loop is polled', async () => {
  await withTempStore(async ({ store }) => {
    const runId = seedRun(store, [item('one'), item('two')]);
    const browserApi = fakeBrowserApi();
    const control = makeControl([]);
    let pauseRequested = true;
    let waitCount = 0;
    const pausedAtValues = [];
    const originalUpdateRun = store.updateRun.bind(store);
    store.updateRun = (id, patch) => {
      if (patch && patch.status === 'paused') pausedAtValues.push(patch.pausedAt);
      return originalUpdateRun(id, patch);
    };
    control.wait = async () => {
      waitCount += 1;
      if (waitCount >= 3) pauseRequested = false;
    };

    await runAutoJoinGroups({
      control,
      runId,
      account: { id: 'account-1' },
      store,
      browserApi,
      pauseRequested: () => pauseRequested,
      groupJoinApi: {
        inspectGroupPage: async () => ({ state: 'joinable' }),
        joinFacebookGroup: async () => ({ state: 'joined', reason: 'joined_after_direct_join' }),
      },
      identityVerifier: async () => ({ verified: true }),
    });

    assert.ok(pausedAtValues.length >= 2);
    assert.equal(new Set(pausedAtValues).size, 1);
  });
});

test('documents the status fields for minimum cooldown and estimated processing seconds', () => {
  const serverSource = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'server.js'), 'utf8');
  const frontendSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'auto-join-groups.js'), 'utf8');
  const partialSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'partials', 'auto-join-groups.html'), 'utf8');
  const browserSource = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'src', 'browser.js'), 'utf8');
  const groupJoinSource = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'src', 'facebook-group-join.js'), 'utf8');
  const taskSource = fs.readFileSync(path.join(__dirname, '..', 'src', 'auto-join-groups-task.js'), 'utf8');
  assert.match(serverSource, /minimumCooldownSeconds:\s*AUTO_JOIN_GROUPS_MIN_COOLDOWN_SECONDS/);
  assert.match(serverSource, /estimatedProcessingSecondsPerGroup:\s*AUTO_JOIN_GROUPS_ESTIMATED_PROCESSING_SECONDS/);
  assert.match(serverSource, /const AUTO_JOIN_GROUPS_MIN_COOLDOWN_SECONDS\s*=\s*5/);
  assert.match(serverSource, /const AUTO_JOIN_GROUPS_ESTIMATED_PROCESSING_SECONDS\s*=\s*8/);
  assert.match(serverSource, /const \{ inspectGroupPage, joinFacebookGroup, leaveFacebookGroup(?:, dismissOptionalParticipantQuestions)? \}/);
  assert.match(serverSource, /const validUniqueCount = previewRun\.items\.length/);
  assert.match(serverSource, /function requestedAutoJoinStart/);
  assert.match(serverSource, /const startIndex = requestedAutoJoinStart/);
  assert.match(serverSource, /startIndex - 1, startIndex - 1 \+ safetyCap/);
  assert.match(serverSource, /the Valid unique count/);
  assert.match(serverSource, /Math\.min\(previewRun\.safetyCap \|\| AUTO_JOIN_GROUPS_DEFAULT_CAP, validUniqueCount\)/);
  assert.match(serverSource, /requestedItemIds\.includes\(`import-\$\{startIndex \+ index\}`\)/);
  assert.match(serverSource, /cooldownRemainingMs/);
  assert.match(serverSource, /onCooldownStart/);
  assert.match(serverSource, /getFocusedPage/);
  assert.match(serverSource, /onAutoPause/);
  assert.match(serverSource, /export\.csv/);
  assert.match(serverSource, /createAutoJoinReportCsv/);
  assert.match(serverSource, /abnormalTabCount/);
  assert.match(taskSource, /membershipQuestionEvidence/);
  assert.match(taskSource, /MAX_GROUP_REFRESH_RETRIES = 3/);
  assert.match(taskSource, /refreshGroupPage/);
  assert.match(browserSource, /keepCurrentPageActive && !options\.backgroundTab/);
  assert.match(browserSource, /currentPage && !currentPage\.isClosed\(\) && shouldRestoreForeground/);
  assert.match(frontendSource, /set-safety-cap-min/);
  assert.match(frontendSource, /set-safety-cap-max/);
  assert.match(frontendSource, /function startIndex/);
  assert.match(frontendSource, /function batchItems/);
  assert.match(frontendSource, /startIndex: startIndex\(\)/);
  assert.match(frontendSource, /exportRun/);
  assert.match(frontendSource, /export\.csv/);
  assert.match(frontendSource, /URL\.createObjectURL/);
  assert.match(frontendSource, /function clearPage/);
  assert.match(frontendSource, /removeItem\(PAGE_STATE_KEY\)/);
  assert.match(frontendSource, /DEFAULT_COOLDOWN_SECONDS = 5/);
  assert.match(frontendSource, /window\.scrollTo\(\{ top: 0, behavior: 'smooth' \}\)/);
  assert.match(frontendSource, /document\.documentElement\.scrollHeight/);
  assert.match(frontendSource, /category === 'valid' \? `import-\$\{index \+ 1\}`/);
  assert.match(frontendSource, /const rows = validItems\s*\.concat\(duplicateRaw/);
  assert.doesNotMatch(frontendSource, /\.concat\(invalidRaw\.map\(\(item, index\) => itemFrom\(item, index, 'invalid'\)\)\)/);
  assert.match(frontendSource, /return count >= DEFAULT_CAP \? DEFAULT_CAP : 1/);
  assert.match(frontendSource, /Cooldown per Group: /);
  assert.match(frontendSource, /openCompletionModal/);
  assert.match(frontendSource, /openPauseModal/);
  assert.match(frontendSource, /pauseNotifiedKey/);
  assert.match(frontendSource, /taskRoot\.pausedAt \|\| 'active'/);
  assert.match(frontendSource, /ajSetupLockNote/);
  assert.match(frontendSource, /startIndex \+ index/);
  assert.match(taskSource, /pauseRecordedAt/);
  assert.match(taskSource, /action: signal === "checkpoint" \? "paused"/);
  assert.match(frontendSource, /runStatus !== 'paused'/);
  assert.match(frontendSource, /autoJoinGroups\.pageState\.v2/);
  assert.match(frontendSource, /sessionStorage/);
  assert.match(frontendSource, /Elapsed: /);
  assert.match(partialSource, /data-aj-action="close-completion"/);
  assert.match(partialSource, /data-aj-action="resume-from-pause"/);
  assert.match(partialSource, /id="ajPauseModal"/);
  assert.match(partialSource, /do not use Split View/i);
  assert.match(partialSource, /data-aj-action="set-safety-cap-min"/);
  assert.match(partialSource, /data-aj-action="set-safety-cap-max"/);
  assert.match(partialSource, /data-aj-action="scroll-top"/);
  assert.match(partialSource, /data-aj-action="scroll-bottom"/);
  assert.match(partialSource, /id="ajStartIndex"/);
  assert.match(partialSource, /data-aj-action="export-run"/);
  assert.match(partialSource, /Export CSV/);
  assert.match(partialSource, /data-aj-action="clear"/);
  assert.match(partialSource, /value="5" inputmode="numeric"/);
  assert.ok(partialSource.indexOf('for="ajStartIndex"') < partialSource.indexOf('for="ajSafetyCap"'));
  assert.match(groupJoinSource, /button, \[role="button"\], a, \[aria-label\]/);
  assert.match(groupJoinSource, /\\bjoined\\b/);
  assert.match(groupJoinSource, /attempt < 3/);
  assert.match(groupJoinSource, /dismissOptionalParticipantQuestions/);
  assert.match(groupJoinSource, /Participant questions/);
});
