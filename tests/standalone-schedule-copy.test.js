const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');

test('standalone copy exposes only Schedule Post page entries', () => {
  const pages = fs.readdirSync(path.join(root, 'public')).filter(file => file.endsWith('.html')).sort();
  assert.deepEqual(pages, ['schedule-post.html', 'tiktok-settings.html']);
  const sidebar = fs.readFileSync(path.join(root, 'public/partials/sidebar.html'), 'utf8');
  assert.match(sidebar, /schedule-post\.html/);
  assert.match(sidebar, /tiktok-settings\.html/);
  assert.doesNotMatch(sidebar, /publisher\.html|content-library\.html|history\.html|auto-join-groups\.html/);
});

test('Schedule Post pages declare their retained shared resources', () => {
  const schedule = fs.readFileSync(path.join(root, 'public/schedule-post.html'), 'utf8');
  const settings = fs.readFileSync(path.join(root, 'public/tiktok-settings.html'), 'utf8');
  assert.match(schedule, /partials\/schedule\.html/);
  const loader = fs.readFileSync(path.join(root, 'public/js/loader.js'), 'utf8');
  assert.match(loader, /js\/navigation\.js/);
  assert.ok(fs.existsSync(path.join(root, 'public/js/navigation.js')));
  assert.match(schedule, /js\/schedule-post\.js/);
  assert.match(schedule, /js\/tiktok-post\.js/);
  assert.match(settings, /partials\/accounts-setup\.html/);
  assert.match(settings, /js\/accounts-setup\.js/);
  assert.match(settings, /js\/caption-tag-tree\.js/);
});

test('n8n dispatcher targets the isolated port 3012 and starts inactive', () => {
  const workflow = JSON.parse(fs.readFileSync(path.join(root, 'n8n/workflows/fb-publisher-schedule-external.json'), 'utf8'));
  assert.equal(workflow.active, false);
  assert.equal(workflow.name, 'FB Publisher n8n_2 Schedule Dispatcher');
  assert.ok(workflow.nodes.some(node => node.name === 'Get Due Schedules' && String(node.parameters.url).includes('/scheduler/due')));
  assert.ok(workflow.nodes.some(node => node.name === 'Dispatch Schedule' && String(node.parameters.url).includes('/scheduler/dispatch')));
  assert.ok(workflow.nodes.some(node => node.name === 'Poll Schedule Status' && String(node.parameters.url).includes('/scheduler/status/')));
  assert.match(JSON.stringify(workflow), /127\.0\.0\.1:3012/);
});

test('target runtime configuration names the isolated database', () => {
  const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const envExample = fs.readFileSync(path.join(root, '.env.example'), 'utf8');
  const launcher = fs.readFileSync(path.join(root, 'start.bat'), 'utf8');
  assert.equal(packageJson.scripts.start, 'node --use-system-ca server.js');
  assert.match(envExample, /MYSQL_DATABASE=fb_publisher_n8n_3/);
  assert.match(launcher, /MYSQL_DATABASE=fb_publisher_n8n_3/);
  assert.match(launcher, /PORT=3012/);
  assert.match(launcher, /PUBLISHER_PORT=3012/);
  assert.doesNotMatch(launcher, /start-n8n\.ps1/);
});

test('target launcher is directory-local and does not fall back to the source checkout', () => {
  const launcher = fs.readFileSync(path.join(root, 'start.bat'), 'utf8');
  assert.match(launcher, /cd \/d "%~dp0"/i);
  assert.match(launcher, /MYSQL_DATABASE=fb_publisher_n8n_3/);
  assert.doesNotMatch(launcher, /FB_Publisher_n8n\\start\.bat|NODE_PATH|PUBLISHER_PROJECT_ROOT=.*FB_Publisher_n8n(?!_2)/i);
});
