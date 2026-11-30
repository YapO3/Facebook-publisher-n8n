// [RULE: input.paste-cooldown]
const DEFAULT_MIN_PASTE_COOLDOWN_SEC = 60;

function normalizePasteCooldownSec(value, minimum = DEFAULT_MIN_PASTE_COOLDOWN_SEC) {
  const numeric = typeof value === 'number' && Number.isFinite(value)
    ? value
    : Number(String(value ?? '').trim());
  if (!Number.isSafeInteger(numeric) || numeric < minimum) return null;
  return numeric;
}

function createPasteCooldown({ getCooldownSec, getNextPasteAllowedAtMs, setNextPasteAllowedAtMs, persist }) {
  let tail = Promise.resolve();

  async function withLock(work) {
    let release;
    const turn = new Promise(resolve => { release = resolve; });
    const previous = tail;
    tail = tail.then(() => turn);
    await previous;
    try {
      return await work();
    } finally {
      release();
    }
  }

  function getStatus() {
    const nextPasteAllowedAtMs = Math.max(0, Number(getNextPasteAllowedAtMs?.()) || 0);
    const remainingSec = Math.max(0, Math.ceil((nextPasteAllowedAtMs - Date.now()) / 1000));
    return { nextPasteAllowedAtMs, remainingSec };
  }

  async function run({ taskControl, perform }) {
    if (typeof perform !== 'function') throw new Error('Paste operation is not configured');

    return withLock(async () => {
      while (true) {
        taskControl?.throwIfCancelled?.();
        const remainingMs = (Number(getNextPasteAllowedAtMs?.()) || 0) - Date.now();
        if (remainingMs <= 0) break;
        if (taskControl?.wait) await taskControl.wait(remainingMs);
        else await new Promise(resolve => setTimeout(resolve, Math.min(500, remainingMs)));
      }

      taskControl?.throwIfCancelled?.();
      const result = await perform();
      const cooldownSec = normalizePasteCooldownSec(getCooldownSec?.());
      if (!cooldownSec) throw new Error('Paste cooldown configuration is invalid');
      setNextPasteAllowedAtMs(Date.now() + cooldownSec * 1000);
      persist?.();
      taskControl?.throwIfCancelled?.();
      return result;
    });
  }

  return { getStatus, run };
}

module.exports = {
  DEFAULT_MIN_PASTE_COOLDOWN_SEC,
  normalizePasteCooldownSec,
  createPasteCooldown,
};
