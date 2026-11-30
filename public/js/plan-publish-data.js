// [RULE: publish.plan-records]
let planPublishMounted = false;
let planPublishData = null;
let planPublishBusy = new Set();

function planPublishEsc(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
}
function planDataText(key, values) {
  return typeof window.planPublishPageText === 'function' ? window.planPublishPageText(key, values)
    : typeof window.planPublishText === 'function' ? window.planPublishText(key, values) : key;
}
function planPublishDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString('en-US');
}
function planPublishMetricValue(value) {
  return value === null || value === undefined || value === '' ? '—' : Number(value).toLocaleString('en-US');
}
function planPublishStatusText(status) {
  const keys = { posted: 'statusPosted', uploaded: 'statusUploaded', 'test-filled': 'statusTest', failed: 'statusFailed', partial: 'statusPartial', checkpoint: 'statusCheckpoint' };
  return keys[status] ? planDataText(keys[status]) : (status || '—');
}
function planPublishApiError(value) {
  const messages = {
    'Publish plan not found': 'noPlan',
    'Enter a valid Facebook Post URL': 'linkInvalid',
    'Save the Facebook Post URL before fetching metrics': 'errorUrlRequired',
    'The saved publishing account is no longer available': 'errorAccount',
    'Configure this account Window before fetching metrics': 'errorWindow',
    'No supported metrics were visible on the Facebook Post page.': 'unavailable'
  };
  const key = messages[String(value || '')];
  return key ? planDataText(key) : String(value || planDataText('errorGeneric'));
}
function planPublishSetStatus(message, isError = false) {
  const element = document.getElementById('planPublishStatus');
  if (!element) return;
  element.textContent = message;
  element.classList.toggle('plan-publish-error', isError);
}
function planPublishSummary(plan) {
  const current = plan.versions.find(version => version.id === plan.plan.currentVersionId) || plan.versions[0];
  const entries = [
    ['planId', plan.plan.id], ['status', plan.plan.status === 'Archived' ? planDataText('archived') : planDataText('active')], ['version', current ? current.versionNo : '—'],
    ['publicationCount', plan.publications.length], ['created', planPublishDate(plan.plan.createdAt)], ['updated', planPublishDate(plan.plan.updatedAt)]
  ];
  return '<div class="plan-publish-data__summary">' + entries.map(([label, value]) =>
    '<div class="plan-publish-data__summary-item"><small>' + planPublishEsc(planDataText(label)) + '</small><b>' + planPublishEsc(value) + '</b></div>'
  ).join('') + '</div>';
}
function planPublishRenderVersions(versions) {
  const root = document.getElementById('planPublishVersionList');
  const details = document.getElementById('planPublishVersions');
  if (!root || !details) return;
  details.hidden = !versions.length;
  if (!versions.length) { root.innerHTML = '<div class="plan-publish-empty">' + planPublishEsc(planDataText('versionsEmpty')) + '</div>'; return; }
  root.innerHTML = versions.map(version => {
    const snapshot = version.snapshot || {};
    return '<article class="plan-publish-version"><b>v' + planPublishEsc(version.versionNo) + '</b> · ' + planPublishEsc(planPublishDate(version.createdAt)) +
      '<div><b>' + planPublishEsc(snapshot.name || '') + '</b></div><div>' + planPublishEsc(snapshot.message || snapshot.extra?.description || '') + '</div></article>';
  }).join('');
}
function planPublishRenderPublication(item, index) {
  const snapshot = item.snapshot || {};
  const content = Object.keys(snapshot).length ? JSON.stringify(snapshot, null, 2) : '';
  const lastAttempt = item.metrics?.[0] || null;
  const metric = item.latestSuccessfulMetric;
  const metrics = metric ? [
    ['reactions', metric.reactions], ['comments', metric.comments], ['shares', metric.shares], ['views', metric.views]
  ] : [];
  const attempts = item.metrics?.length ? item.metrics.map(attempt => {
    const label = attempt.status === 'fetched' ? planDataText('saved') : attempt.status === 'fetch_failed' ? planDataText('fetchFailed') : planDataText('unavailable');
    const values = attempt.status === 'fetched'
      ? ['reactions', 'comments', 'shares', 'views'].map(field => planDataText(field) + ': ' + planPublishMetricValue(attempt[field])).join(' · ')
      : (attempt.error || '');
    return '<li>' + planPublishEsc(planPublishDate(attempt.fetchedAt)) + ' · ' + planPublishEsc(label) + (values ? ' · ' + planPublishEsc(values) : '') + '</li>';
  }).join('') : '<li>' + planPublishEsc(planDataText('noMetrics')) + '</li>';
  const badge = planPublishStatusText(item.status);
  return '<article class="plan-publish-publication" data-publication="' + planPublishEsc(item.id) + '">' +
    '<div class="plan-publish-publication__head"><div><div class="plan-publish-publication__title">' + planPublishEsc(planDataText('publication')) + ' ' + (index + 1) + '</div>' +
    '<div class="plan-publish-publication__meta"><span>' + planPublishEsc(planDataText('account')) + ': ' + planPublishEsc(item.accountName || item.accountId || '—') + '</span>' +
    '<span>' + planPublishEsc(planDataText('target')) + ': ' + planPublishEsc(item.targetName || '—') + '</span>' +
    '<span>' + planPublishEsc(planDataText('publishedAt')) + ': ' + planPublishEsc(planPublishDate(item.publishedAt)) + '</span>' +
    '<span>' + planPublishEsc(planDataText('version')) + ': ' + planPublishEsc((planPublishData.versions.find(version => version.id === item.versionId) || {}).versionNo || '—') + '</span>' +
    (item.historyId ? '<span>' + planPublishEsc(planDataText('historyId')) + ': #' + planPublishEsc(item.historyId) + '</span>' : '') + '</div></div><span class="plan-publish-badge">' + planPublishEsc(badge) + '</span></div>' +
    '<div class="plan-publish-publication__link"><input type="url" data-post-url value="' + planPublishEsc(item.postUrl || '') + '" placeholder="' + planPublishEsc(planDataText('postUrl')) + '" aria-label="' + planPublishEsc(planDataText('postUrl')) + '">' +
    '<button type="button" class="mini-btn" data-action="save-link">' + planPublishEsc(planDataText('saveLink')) + '</button>' +
    '<button type="button" class="mini-btn" data-action="fetch-metrics" ' + (!item.postUrl ? 'disabled' : '') + '>' + planPublishEsc(planDataText('fetchMetrics')) + '</button>' +
    (item.postUrl ? '<a class="mini-btn" href="' + planPublishEsc(item.postUrl) + '" target="_blank" rel="noopener noreferrer">' + planPublishEsc(planDataText('openPost')) + '</a>' : '') + '</div>' +
    (!item.postUrl ? '<small>' + planPublishEsc(planDataText('linkNotCaptured')) + '</small>' : '') +
    '<h3>' + planPublishEsc(planDataText('metrics')) + '</h3>' +
    (metrics.length ? '<div class="plan-publish-publication__metrics">' + metrics.map(([name, value]) => '<div class="plan-publish-publication__metric"><small>' + planPublishEsc(planDataText(name)) + '</small><b>' + planPublishEsc(planPublishMetricValue(value)) + '</b></div>').join('') + '</div>' : '<div class="plan-publish-empty">' + planPublishEsc(lastAttempt?.error || planDataText('noMetrics')) + '</div>') +
    (metric ? '<small>' + planPublishEsc(planDataText('lastChecked')) + ': ' + planPublishEsc(planPublishDate(metric.fetchedAt)) + '</small>' : '') +
    '<details class="plan-publish-publication__attempts"><summary>' + planPublishEsc(planDataText('metrics')) + ' · ' + (item.metrics?.length || 0) + '</summary><ul>' + attempts + '</ul></details>' +
    '<details><summary>' + planPublishEsc(planDataText('content')) + '</summary><div class="plan-publish-publication__snapshot">' + planPublishEsc(content || planDataText('noContent')) + '</div></details></article>';
}
function planPublishRender() {
  if (!planPublishData) return;
  const title = document.getElementById('planPublishTitle');
  if (title) title.textContent = planPublishData.plan.name || planDataText('title');
  document.getElementById('planPublishSummary').innerHTML = planPublishSummary(planPublishData);
  planPublishRenderVersions(planPublishData.versions);
  const rows = document.getElementById('planPublishRows');
  rows.innerHTML = planPublishData.publications.length
    ? planPublishData.publications.map(planPublishRenderPublication).join('')
    : '<div class="plan-publish-empty">' + planPublishEsc(planDataText('noPublications')) + '</div>';
  if (typeof renderIcons === 'function') renderIcons(document);
}
async function planPublishLoadPlanList() {
  const root = document.getElementById('planPublishPlanPicker');
  const list = document.getElementById('planPublishPlanList');
  if (!root || !list) return;
  root.hidden = false;
  document.getElementById('planPublishSummary').innerHTML = '';
  document.getElementById('planPublishVersions').hidden = true;
  document.getElementById('planPublishRows').innerHTML = '';
  try {
    const response = await fetch('/publish-plans', { cache: 'no-store' });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) throw new Error(result.error || planDataText('loadError'));
    const plans = Array.isArray(result.plans) ? result.plans : [];
    list.innerHTML = plans.length ? plans.map(plan =>
      '<button type="button" class="plan-publish-version" data-plan-id="' + planPublishEsc(plan.id) + '" style="display:block;width:100%;text-align:left;color:inherit;cursor:pointer">' +
      '<b>' + planPublishEsc(plan.name || planDataText('title')) + '</b><small>' + planPublishEsc(planDataText('planId')) + ': ' + planPublishEsc(plan.id) +
      ' · ' + planPublishEsc(plan.status === 'Archived' ? planDataText('archived') : planDataText('active')) + ' · ' + planPublishEsc(plan.publicationCount) + ' ' + planPublishEsc(planDataText('publicationCount')) + '</small></button>'
    ).join('') : '<div class="plan-publish-empty">' + planPublishEsc(planDataText('noPlans')) + '</div>';
    list.querySelectorAll('[data-plan-id]').forEach(button => button.addEventListener('click', () => {
      window.goPage('plan-publish-data.html?planId=' + encodeURIComponent(button.dataset.planId));
    }));
    planPublishSetStatus(plans.length ? planDataText('planList') : planDataText('noPlans'));
  } catch (error) {
    planPublishSetStatus(planPublishApiError(error.message) || planDataText('loadError'), true);
  }
}
function planPublishApplyLocale() {
  document.querySelectorAll('[data-pp-i18n]').forEach(element => { element.textContent = planDataText(element.dataset.ppI18n); });
  if (planPublishData) planPublishRender();
}
async function planPublishLoad() {
  const planId = new URLSearchParams(location.search).get('planId') || '';
  if (!planId) { await planPublishLoadPlanList(); return; }
  planPublishSetStatus(planDataText('loading'));
  try {
    const response = await fetch('/publish-plans/' + encodeURIComponent(planId), { cache: 'no-store' });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) throw new Error(result.error || planDataText('loadError'));
    planPublishData = result;
    planPublishSetStatus(planDataText('planId') + ': ' + planId);
    planPublishRender();
  } catch (error) {
    planPublishSetStatus(planPublishApiError(error.message) || planDataText('loadError'), true);
  }
}
async function planPublishAction(event) {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const card = button.closest('[data-publication]');
  const publicationId = card?.dataset.publication;
  if (!publicationId || planPublishBusy.has(publicationId)) return;
  planPublishBusy.add(publicationId);
  const action = button.dataset.action;
  const previous = button.textContent;
  button.disabled = true;
  button.textContent = planDataText(action === 'save-link' ? 'saving' : 'fetching');
  try {
    let response;
    if (action === 'save-link') {
      response = await fetch('/publish-results/' + encodeURIComponent(publicationId) + '/post-url', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postUrl: card.querySelector('[data-post-url]')?.value || '' })
      });
    } else {
      response = await fetch('/publish-results/' + encodeURIComponent(publicationId) + '/fetch-metrics', { method: 'POST' });
    }
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) throw new Error(result.error || planDataText('errorGeneric'));
    await planPublishLoad();
    if (typeof showToast === 'function') showToast(action === 'save-link' ? planDataText('linkSaved') : planDataText(result.metric?.status === 'fetched' ? 'saved' : 'unavailable'), result.metric?.status === 'fetch_failed' ? 'err' : 'ok');
  } catch (error) {
    planPublishSetStatus(planPublishApiError(error.message), true);
    if (typeof showToast === 'function') showToast(planPublishApiError(error.message), 'err');
  } finally {
    planPublishBusy.delete(publicationId);
    button.disabled = false;
    button.textContent = previous;
  }
}
function mountPlanPublishData() {
  const root = document.getElementById('planPublishRoot');
  if (!root || planPublishMounted) return;
  planPublishMounted = true;
  root.addEventListener('click', planPublishAction);
  const title = document.getElementById('pageTitle');
  if (title) title.textContent = planDataText('title');
  planPublishApplyLocale();
  planPublishLoad();
}
function unmountPlanPublishData(event) {
  if (event?.detail?.route && event.detail.route.file !== 'plan-publish-data.html') return;
  const root = document.getElementById('planPublishRoot');
  if (root && planPublishMounted) root.removeEventListener('click', planPublishAction);
  planPublishMounted = false;
  planPublishData = null;
}
document.addEventListener('publisher:route-mounted', event => { if (event.detail?.route === 'plan-publish-data.html') mountPlanPublishData(); });
document.addEventListener('publisher:route-unmount', unmountPlanPublishData);
window.mountPlanPublishData = mountPlanPublishData;
