const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('shared Sidebar restores the nine retained page entries', () => {
  const sidebar = read('public/partials/sidebar.html');
  const entries = [...sidebar.matchAll(/data-nav-url="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(entries, [
    'schedule-post.html', 'accounts_setup.html', 'content-library.html', 'publisher.html',
    'social-publisher.html', 'schedule.html', 'history.html', 'report.html', 'auto-join-groups.html'
  ]);
  assert.match(sidebar, /onclick="toggleRail\(\)"/);
  assert.match(sidebar, /aria-label="Application sidebar"/);
});

test('retained Sidebar pages are visible while legacy routes remain registered', () => {
  const navigation = read('public/js/navigation.js');
  const shellRouter = read('public/js/shell-router.js');
  const topbar = read('public/partials/topbar.html');
  const visibleBlock = navigation.slice(navigation.indexOf('visible:'), navigation.indexOf('unused:'));

  for (const page of [
    'schedule-post.html', 'accounts_setup.html', 'content-library.html', 'publisher.html',
    'social-publisher.html', 'schedule.html', 'history.html', 'report.html', 'auto-join-groups.html'
  ]) assert.match(visibleBlock, new RegExp(page.replace('.', '\\.' )));
  assert.match(navigation, /'settings\.html'/);
  assert.match(navigation, /'index\.html'/);
  assert.match(navigation, /Auto Join remains a visible Advanced Tools entry/);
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
  for (const label of ['Schedule Post', 'Account Setup', 'Content Library', 'Posting', 'Social Post', 'Scheduled', 'History', 'Insights', 'Auto Join Groups']) {
    assert.match(pagesBlock, new RegExp(label));
  }
  assert.doesNotMatch(pagesBlock, /Overview|TikTok Post/);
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
