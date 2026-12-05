/* Unified Group Post and Marketplace publish workflow. */
// [RULE: publish.workflow]

let publishWorkflowBusy = false;

function openPublishChoice(mode) {
  const modal = document.getElementById('publishChoiceModal');
  if (!modal) return showToast('Publish options are unavailable.', 'err');
  modal.dataset.mode = mode;
  const type = mode === 'marketplace' ? 'Marketplace listing' : 'Group Post';
  const label = document.getElementById('publishChoiceLabel');
  if (label) label.textContent = type;
  modal.style.display = 'flex';
}

function closePublishChoice() {
  const modal = document.getElementById('publishChoiceModal');
  if (modal && !publishWorkflowBusy) modal.style.display = 'none';
}

function setPublishChoiceBusy(busy) {
  publishWorkflowBusy = busy;
  const modal = document.getElementById('publishChoiceModal');
  if (!modal) return;
  modal.querySelectorAll('button').forEach(button => { button.disabled = busy; });
}

async function createImmediateSchedule(snapshot) {
  const response = await fetch('/schedules', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({
      snapshot,
      runAt: Date.now(),
      waitSec: typeof getWaitSec === 'function' ? getWaitSec() : 180
    })
  });
  const result = await response.json();
  if (!response.ok || !result.success || !result.id) {
    throw new Error(result.error || 'Post could not be queued');
  }
  return result;
}

function redirectToSchedule() {
  dirty = false;
  window.location.href = 'schedule.html';
}

async function choosePublishMode(choice) {
  if (publishWorkflowBusy) return;
  setPublishChoiceBusy(true);
  try {
    const snapshot = await buildCurrentDraftPayload();
    if (!snapshot || !snapshot.mode || !snapshot.account?.id) throw new Error('A publish snapshot could not be prepared');

    if (choice === 'now') {
      await createImmediateSchedule(snapshot);
      redirectToSchedule();
      return;
    }

    window.__publisherScheduleCreated = (result) => {
      if (!result || !result.success || !result.id) {
        showToast((result && result.error) || 'Schedule could not be created', 'err');
        return;
      }
      redirectToSchedule();
    };
    const modal = document.getElementById('publishChoiceModal');
    if (modal) modal.style.display = 'none';
    if (typeof openSchedModal !== 'function') throw new Error('Schedule picker is unavailable');
    openSchedModal(null, snapshot);
  } catch (error) {
    showToast(error.message || 'Publish could not be queued', 'err');
    setPublishChoiceBusy(false);
  }
}

(function bindPublishChoiceModal() {
  const modal = document.getElementById('publishChoiceModal');
  if (!modal) return;
  modal.addEventListener('click', event => {
    if (event.target === modal) closePublishChoice();
  });
})();
