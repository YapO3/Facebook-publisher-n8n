// [RULE: input.mode-dispatch]
const { typeHumanLike } = require('./typing');

function normalizeInputMode(value) {
  return String(value || '').toLowerCase() === 'paste' ? 'paste' : 'type';
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br>');
}

async function pasteDirect(page, text, html) {
  try {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  } catch (e) {}

  const plainText = String(text || '');
  const richHtml = html || escapeHtml(plainText);
  const wrote = await page.evaluate(async ({ richHtml: contentHtml, plainText: contentText }) => {
    try {
      if (navigator.clipboard && window.ClipboardItem) {
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/html': new Blob([contentHtml], { type: 'text/html' }),
            'text/plain': new Blob([contentText], { type: 'text/plain' }),
          }),
        ]);
        return true;
      }
    } catch (e) {}
    return false;
  }, { richHtml, plainText });

  if (wrote) {
    await page.keyboard.press('Control+V');
    return true;
  }

  const dispatched = await page.evaluate(({ richHtml: contentHtml, plainText: contentText }) => {
    try {
      const active = document.activeElement;
      if (!active) return false;
      const dataTransfer = new DataTransfer();
      dataTransfer.setData('text/html', contentHtml);
      dataTransfer.setData('text/plain', contentText);
      active.dispatchEvent(new ClipboardEvent('paste', {
        bubbles: true,
        cancelable: true,
        clipboardData: dataTransfer,
      }));
      return true;
    } catch (e) {
      return false;
    }
  }, { richHtml, plainText });

  if (!dispatched) throw new Error('Paste operation was not available on the active Facebook field');
  return true;
}

async function inputByMode(page, text, options = {}) {
  const value = String(text ?? '');
  if (!value && !options.html) return { mode: normalizeInputMode(options.mode), pasted: false };

  const mode = normalizeInputMode(options.mode);
  if (mode === 'type') {
    await typeHumanLike(page, value, options.typingOptions || {});
    return { mode, pasted: false };
  }

  if (!options.pasteController?.run) {
    throw new Error('Paste mode is unavailable because the cooldown controller is missing');
  }

  await options.pasteController.run({
    taskControl: options.taskControl,
    perform: () => pasteDirect(page, value, options.html),
  });
  return { mode, pasted: true };
}

module.exports = { normalizeInputMode, inputByMode, pasteDirect };
