// [RULE: publish.result-mapping]
// Normalize Facebook adapter results before task, Timeline and History persistence.
function mapPublishResult(result, fallbackStatus = 'failed') {
  const rawStatus = String(result?.status || '').trim().toLowerCase();
  if (rawStatus === 'ready_to_post' || rawStatus === 'test-filled' || rawStatus === 'test_filled') return { status: 'test-filled', error: '' };
  if (rawStatus === 'uploaded' || rawStatus === 'media-uploaded' || rawStatus === 'video-uploaded') return { status: 'uploaded', error: '' };
  if (rawStatus === 'posted' || rawStatus === 'success') return { status: 'posted', error: '' };
  if (rawStatus === 'checkpoint' || rawStatus === 'blocked') return { status: 'checkpoint', error: result?.error || 'Account checkpoint — blocked by Facebook' };
  if (result?.success === false || ['error', 'failed', 'not_logged_in', 'group_unavailable', 'unavailable'].includes(rawStatus)) {
    return { status: 'failed', error: result?.error || result?.message || 'Facebook publish failed' };
  }
  if (rawStatus) return { status: fallbackStatus === 'test-filled' ? 'failed' : fallbackStatus, error: result?.error || '' };
  return { status: 'failed', error: 'Facebook publish returned no result' };
}

function summariseGroupResults(results, requestedCount, dryRun = false) {
  const items = Array.isArray(results) ? results : [];
  const counts = items.reduce((summary, item) => {
    summary[item.status] = (summary[item.status] || 0) + 1;
    return summary;
  }, { posted: 0, uploaded: 0, failed: 0, checkpoint: 0, skipped: 0, 'test-filled': 0 });
  const total = Math.max(items.length, Number(requestedCount) || 0);
  const completed = counts.posted + counts.uploaded + counts.failed + counts.checkpoint + counts.skipped + counts['test-filled'];
  let status = dryRun ? (counts.failed || counts.checkpoint ? 'failed' : 'test-filled') : 'failed';
  if (!dryRun) {
    if (counts.checkpoint) status = 'checkpoint';
    else if (counts.posted === 0 && counts.uploaded === total && total > 0) status = 'uploaded';
    else if (counts.posted === 0) status = 'failed';
    else if (completed < total || counts.failed || counts.skipped) status = 'partial';
    else status = 'posted';
  }
  return { status, counts: { ...counts, total }, items };
}

module.exports = { mapPublishResult, summariseGroupResults };
