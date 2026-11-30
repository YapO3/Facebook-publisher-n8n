const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('shared Sidebar is retired from the active shell', () => {
  const sidebar = read('public/partials/sidebar.html');
  assert.doesNotMatch(sidebar, /data-nav-url|side-nav|toggleRail|aria-label="Application sidebar"/);
});

test('only Schedule is visible while legacy routes remain registered', () => {
  const navigation = read('public/js/navigation.js');
  const shellRouter = read('public/js/shell-router.js');
  const topbar = read('public/partials/topbar.html');

  assert.match(navigation, /visible:\s*Object\.freeze\(\['schedule-post\.html'\]\)/);
  assert.match(navigation, /'settings\.html'/);
  assert.match(navigation, /'index\.html'/);
  assert.match(navigation, /'auto-join-groups\.html'/);
  assert.match(navigation, /Legacy ADDITION navigation is inactive/);
  assert.match(topbar, /data-primary-navigation/);
  assert.match(topbar, /data-nav-url="schedule-post\.html"/);
  assert.doesNotMatch(topbar, /data-nav-url="settings\.html"/);
  assert.match(shellRouter, /'auto-join-groups\.html'/);
  assert.match(shellRouter, /'content-library\.html'/);
  assert.match(shellRouter, /'schedule\.html'/);
});

test('global page search is limited to the active Navigator pages', () => {
  const theme = read('public/js/theme.js');
  const pagesBlock = theme.slice(theme.indexOf('const PAGES = ['), theme.indexOf('];', theme.indexOf('const PAGES = [')) + 2);
  assert.match(pagesBlock, /Schedule.*schedule-post\.html/);
  assert.doesNotMatch(pagesBlock, /Overview|Account Setup|TikTok Post|Content Library|Posting|Scheduled|History|Insights|Auto Join/);
});

test('index is a Schedule compatibility redirect', () => {
  const index = read('public/index.html');
  assert.match(index, /schedule-post\.html/);
  assert.doesNotMatch(index, /partials\/home\.html|js\/home\.js/);
});

test('global Settings is a Schedule compatibility redirect', () => {
  const settings = read('public/settings.html');
  assert.match(settings, /schedule-post\.html/);
  assert.doesNotMatch(settings, /partials\/settings\.html|js\/settings\.js/);
});
