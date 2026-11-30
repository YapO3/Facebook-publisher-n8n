function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, Number(value) || minimum));
}

// [RULE: task.adaptive-progress]
function createAdaptiveProgress({ stages = [], onProgress, progressStart = 0, progressEnd = 100, tickMs = 350 } = {}) {
  const entries = stages.map((stage, index) => {
    if (typeof stage === 'string') return { id: stage, weight: 1, index };
    return { id: stage.id, weight: Number(stage.weight) > 0 ? Number(stage.weight) : 1, index };
  }).filter(stage => stage.id);
  const totalWeight = entries.reduce((sum, stage) => sum + stage.weight, 0) || 1;
  const states = entries.map(() => 'pending');
  let activeIndex = -1;
  let activeStartedAt = 0;
  let activeFraction = 0;
  let timer = null;
  const rangeStart = clamp(progressStart, 0, 100);
  const rangeEnd = clamp(progressEnd, rangeStart, 100);
  let lastProgress = rangeStart;

  const emit = message => {
    const completedWeight = entries.reduce((sum, stage, index) => (
      states[index] === 'completed' || states[index] === 'skipped' ? sum + stage.weight : sum
    ), 0);
    const activeWeight = activeIndex >= 0 && states[activeIndex] === 'active'
      ? entries[activeIndex].weight * clamp(activeFraction, 0, .88)
      : 0;
    const ratio = (completedWeight + activeWeight) / totalWeight;
    const progress = Math.max(lastProgress, Math.round(rangeStart + ratio * (rangeEnd - rangeStart)));
    lastProgress = clamp(progress, rangeStart, rangeEnd);
    if (typeof onProgress === 'function') onProgress(lastProgress, message || 'Working...');
  };

  const findIndex = id => entries.findIndex(stage => stage.id === id);

  const pulse = () => {
    if (activeIndex < 0 || states[activeIndex] !== 'active') return;
    const elapsed = Math.max(0, Date.now() - activeStartedAt);
    activeFraction = Math.max(activeFraction, Math.min(.84, .06 + elapsed / 6000 * .78));
    emit();
    timer = setTimeout(pulse, tickMs);
  };

  const stopTimer = () => {
    if (timer) { clearTimeout(timer); timer = null; }
  };

  const start = (id, message) => {
    const index = findIndex(id);
    if (index < 0) return false;
    if (activeIndex >= 0 && activeIndex !== index && states[activeIndex] === 'active') states[activeIndex] = 'completed';
    for (let cursor = 0; cursor < index; cursor += 1) {
      if (states[cursor] === 'pending') states[cursor] = 'skipped';
    }
    states[index] = 'active';
    activeIndex = index;
    activeStartedAt = Date.now();
    activeFraction = .04;
    stopTimer();
    emit(message);
    timer = setTimeout(pulse, tickMs);
    return true;
  };

  const update = (id, message, fraction) => {
    const index = findIndex(id);
    if (index < 0) return false;
    if (activeIndex !== index || states[index] !== 'active') start(id, message);
    if (Number.isFinite(Number(fraction))) activeFraction = Math.max(activeFraction, clamp(fraction, 0, .88));
    emit(message);
    return true;
  };

  const complete = (id, message) => {
    const index = findIndex(id);
    if (index < 0) return false;
    for (let cursor = 0; cursor < index; cursor += 1) {
      if (states[cursor] === 'pending' || states[cursor] === 'active') states[cursor] = 'skipped';
    }
    states[index] = 'completed';
    if (activeIndex === index) activeIndex = -1;
    stopTimer();
    emit(message);
    return true;
  };

  const skip = (id, message) => {
    const index = findIndex(id);
    if (index < 0) return false;
    states[index] = 'skipped';
    if (activeIndex === index) activeIndex = -1;
    stopTimer();
    emit(message);
    return true;
  };

  const finish = message => {
    states.forEach((state, index) => { if (state === 'pending' || state === 'active') states[index] = 'skipped'; });
    activeIndex = -1;
    stopTimer();
    lastProgress = rangeEnd;
    if (typeof onProgress === 'function') onProgress(rangeEnd, message || 'Completed');
  };

  const stop = () => stopTimer();

  return { start, update, complete, skip, finish, stop };
}

module.exports = { createAdaptiveProgress };
