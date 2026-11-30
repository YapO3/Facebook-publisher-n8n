// [RULE: schedule.external-dispatch]
// Claim only an overdue pending row so duplicate scheduler requests cannot enqueue twice.
function scheduleNeedsManualTimeChange(db, scheduleId) {
  const row = db.prepare('SELECT status, snapshot FROM schedules WHERE id=?').get(scheduleId);
  if (!row || row.status !== 'pending') return false;
  try {
    const snapshot = JSON.parse(row.snapshot || '{}');
    return snapshot.mode === 'social'
      && snapshot.extra?.quickUpload === true
      && snapshot.extra?.quickUploadNeedsManualTimeChange === true;
  } catch (_) {
    return false;
  }
}

function scheduleNeedsCaptionGeneration(db, scheduleId) {
  let row;
  try { row = db.prepare('SELECT status, snapshot FROM schedules WHERE id=?').get(scheduleId); } catch (_) { return false; }
  if (!row || row.status !== 'pending') return false;
  try {
    const snapshot = JSON.parse(row.snapshot || '{}');
    return snapshot.extra?.quickUpload === true && snapshot.extra?.quickUploadPending === true;
  } catch (_) {
    return false;
  }
}

function claimPendingSchedule(db, scheduleId, now = Date.now()) {
  if (scheduleNeedsCaptionGeneration(db, scheduleId)) return false;
  const result = db.prepare("UPDATE schedules SET status='running' WHERE id=? AND status='pending' AND runAt <= ?")
    .run(scheduleId, now);
  return result.changes === 1;
}

module.exports = { claimPendingSchedule, scheduleNeedsManualTimeChange, scheduleNeedsCaptionGeneration };
