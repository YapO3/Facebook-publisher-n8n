const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const path = require('node:path');
const Database = require('better-sqlite3');
const { claimPendingSchedule, scheduleNeedsManualTimeChange, scheduleNeedsCaptionGeneration } = require('../src/schedule-claim');

test('duplicate external dispatch claims one pending Schedule only once', () => {
  const db = new Database(':memory:');
  db.exec('CREATE TABLE schedules (id INTEGER PRIMARY KEY, runAt INTEGER, status TEXT)');
  db.prepare("INSERT INTO schedules (id, runAt, status) VALUES (1, ?, 'pending')").run(Date.now() - 1);

  assert.equal(claimPendingSchedule(db, 1), true);
  assert.equal(claimPendingSchedule(db, 1), false);
  assert.equal(db.prepare('SELECT status FROM schedules WHERE id=1').get().status, 'running');
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM schedules WHERE status='running'").get().count, 1);

  db.close();
});

test('external mode leaves the internal due-scan timer disabled', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(source, /if \(PUBLISHER_SCHEDULER_MODE === 'internal'\) \{\s*setInterval\(/s);
  assert.match(source, /PUBLISHER_SCHEDULER_MODE === 'external' && LOCAL_DATABASE_MYSQL/);
});

test('new scheduled tasks default to a three-minute account spacing interval', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(source, /const DEFAULT_WAIT_SEC = 180;/);
  assert.match(source, /addColumnIfMissing\('schedules', 'waitSec', "INTEGER DEFAULT 180"\)/);
});

test('overdue TikTok quick uploads stay pending until the user changes time', () => {
  const db = new Database(':memory:');
  db.exec('CREATE TABLE schedules (id INTEGER PRIMARY KEY, status TEXT, snapshot TEXT)');
  db.prepare('INSERT INTO schedules (id, status, snapshot) VALUES (1, \'pending\', ?), (2, \'pending\', ?), (3, \'done\', ?)').run(
    JSON.stringify({ mode: 'social', extra: { quickUpload: true, quickUploadNeedsManualTimeChange: true } }),
    JSON.stringify({ mode: 'social', extra: { quickUpload: true } }),
    JSON.stringify({ mode: 'social', extra: { quickUpload: true, quickUploadNeedsManualTimeChange: true } }),
  );
  assert.equal(scheduleNeedsManualTimeChange(db, 1), true);
  assert.equal(scheduleNeedsManualTimeChange(db, 2), false);
  assert.equal(scheduleNeedsManualTimeChange(db, 3), false);
  db.close();

  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const claim = fs.readFileSync(path.join(__dirname, '..', 'src', 'schedule-claim.js'), 'utf8');
  assert.match(claim, /quickUploadNeedsManualTimeChange/);
  assert.match(server, /scheduleNeedsManualTimeChange\(db, row\.id\)/);
  assert.match(server, /schedule_requires_manual_time_change/);
  assert.match(server, /parsedDraft\.extra\?\.quickUpload === true && runAt <= Date\.now\(\)/);
  assert.match(server, /quickUploadNeedsManualTimeChange: false/);
});

test('caption-pending quick uploads stay out of scheduler dispatch', () => {
  const db = new Database(':memory:');
  db.exec('CREATE TABLE schedules (id INTEGER PRIMARY KEY, runAt INTEGER, status TEXT, snapshot TEXT)');
  db.prepare('INSERT INTO schedules (id, runAt, status, snapshot) VALUES (1, ?, \'pending\', ?)').run(
    Date.now() - 1,
    JSON.stringify({ mode: 'social', extra: { quickUpload: true, quickUploadPending: true } }),
  );
  assert.equal(scheduleNeedsCaptionGeneration(db, 1), true);
  assert.equal(claimPendingSchedule(db, 1), false);
  assert.equal(db.prepare('SELECT status FROM schedules WHERE id=1').get().status, 'pending');
  db.close();

  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(server, /scheduleNeedsCaptionGeneration\(db, row\.id\)/);
  assert.match(server, /schedule_waiting_for_caption/);
  assert.match(server, /scheduleNeedsCaptionGeneration\(db, s\.id\)/);
});

test('immediate retry dispatches its new row without waiting for publish time', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const retryRoute = source.slice(source.indexOf("app.post('/schedules/retry'"), source.indexOf("app.post('/schedules/stop'"));
  assert.match(retryRoute, /const runAt = immediate \? Date\.now\(\) : Number/);
  assert.match(retryRoute, /if \(immediate\) \{[\s\S]*claimPendingSchedule\(db, retryId\)[\s\S]*dispatchScheduledRow\(/);
  assert.match(retryRoute, /status: immediate \? 'running' : 'pending'/);
});

test('Pending Post now dispatches the existing schedule row immediately', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const postNowRoute = source.slice(source.indexOf("app.post('/schedules/post-now'"), source.indexOf("app.post('/schedules/update-content'"));
  assert.match(postNowRoute, /current\.status !== 'pending'/);
  assert.match(postNowRoute, /runAt = Date\.now\(\)/);
  assert.match(postNowRoute, /claimPendingSchedule\(db, id\)/);
  assert.match(postNowRoute, /dispatchScheduledRow\(/);
  assert.match(postNowRoute, /quickUploadNeedsManualTimeChange: false/);
});

test('n8n copy defaults its npm start entrypoint to isolated external mode', () => {
  const packageJson = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert.match(packageJson.scripts.start, /PUBLISHER_SCHEDULER_MODE='external'/);
  assert.match(packageJson.scripts.start, /MYSQL_DATABASE='fb_publisher_n8n_2'/);
});

test('external workflow sends Loop Schedules loop output to Dispatch Schedule', () => {
  const workflowPath = path.join(__dirname, '..', 'n8n', 'workflows', 'fb-publisher-schedule-external.json');
  const workflow = JSON.parse(fs.readFileSync(workflowPath, 'utf8'));
  const outputs = workflow.connections['Loop Schedules'].main;
  assert.deepEqual(outputs[0], [], 'done output must not dispatch a schedule');
  assert.equal(outputs[1][0].node, 'Dispatch Schedule', 'loop output must dispatch each schedule');
});

test('external workflow checks due schedules with a bounded five-second trigger interval', () => {
  const workflowPath = path.join(__dirname, '..', 'n8n', 'workflows', 'fb-publisher-schedule-external.json');
  const workflow = JSON.parse(fs.readFileSync(workflowPath, 'utf8'));
  const trigger = workflow.nodes.find(node => node.name === 'Schedule Trigger');
  assert.deepEqual(trigger?.parameters?.rule?.interval, [{ field: 'seconds', secondsInterval: 5 }]);
});

test('external scheduler does not hold the trigger on a long polling loop', () => {
  const workflowPath = 'C:\\Users\\User\\Documents\\ChatGPT\\n8n\\workflows\\fb-publisher-schedule-external.json';
  const workflow = JSON.parse(fs.readFileSync(workflowPath, 'utf8'));
  const configuration = workflow.nodes.find(node => node.name === 'Configuration');
  const normalizePoll = workflow.nodes.find(node => node.name === 'Normalize Poll Result');
  assert.match(configuration?.parameters?.jsCode || '', /max_poll_attempts:\s*1/);
  assert.match(normalizePoll?.parameters?.jsCode || '', /max_poll_attempts/);
  assert.doesNotMatch(normalizePoll?.parameters?.jsCode || '', /base\.attempts\s*>=\s*12/);
});

test('TikTok scheduled work gets a check-aware outer timeout budget', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(source, /\[RULE: schedule\.social-timeout-budget\]/);
  assert.match(source, /function scheduledTikTokTimeoutMs\(options(?: = \{\})?\)/);
  assert.match(source, /normalizeTikTokContentCheckWaitSec\(options\?\.contentCheckWaitSec\)/);
  assert.match(source, /Math\.max\(10 \* 60 \* 1000, \(waitSec \+ 10 \* 60\) \* 1000\)/);
  assert.match(source, /async function runScheduledWorkWithTimeout\(work, control, label, timeoutMs = 10 \* 60 \* 1000\)/);
  const socialFlow = source.slice(source.indexOf("if \(d\.mode === 'social'\)"), source.indexOf("if \(d\.mode === 'marketplace'\)", source.indexOf("if \(d\.mode === 'social'\)")));
  assert.match(socialFlow, /const scheduledTimeoutMs\s*=\s*platform === 'tiktok'\s*\?\s*scheduledTikTokTimeoutMs\(/);
  assert.match(socialFlow, /`Scheduled \$\{platform\} caption flow`\s*,\s*scheduledTimeoutMs/);
});

test('scheduled task queues separate TikTok and Facebook work', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(source, /function scheduledTaskQueueKey\(snapshot, scheduledAccount\)/);
  assert.match(source, /return `account:\$\{scheduledAccount\.id\}`/);
  assert.match(source, /return `social:\$\{platform\}:\$\{bindings\[platform\] \|\| `\$\{platform\}-main`\}`/);
  assert.match(source, /const accountQueueKey = scheduledTaskQueueKey\(snapshot, scheduledAccount\)/);
  assert.doesNotMatch(source, /const accountQueueKey = scheduledAccount \? `account:\$\{scheduledAccount\.id\}` : 'social:publishing'/);
});

test('group schedules with no selected groups keep the personal-post fallback', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(source, /const groups = Array\.isArray\(body\.groups\) \? body\.groups : \[\];/);
  assert.match(source, /if \(body\.groupUrl \|\| !groups\.length\)/);
  assert.match(source, /const personalPost = !body\.groupUrl;/);
  assert.doesNotMatch(source, /GROUPS_REQUIRED/);
});

test('scheduled Facebook group-mode work uses one Home/Page flow and ignores Group targets', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const scheduledStart = source.indexOf("postToFacebookScheduledHome(");
  const scheduledEnd = source.indexOf("if (err) control.addDetail", scheduledStart);
  const scheduledBranch = source.slice(scheduledStart, scheduledEnd);

  assert.match(source, /postToFacebookScheduledHome/);
  assert.match(scheduledBranch, /groups: \[\]/);
  assert.match(scheduledBranch, /Scheduled Facebook Home\/Page post/);
  assert.match(scheduledBranch, /withAccountWindowPage/);
  assert.doesNotMatch(scheduledBranch, /for \(let i = 0; i < groups\.length/);
  assert.match(source, /facebookHomeFlow: d\?\.mode === 'group'/);
  assert.match(source, /name: 'Facebook Home\/Page', url: PERSONAL_POST_URL/);
});
