const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { chromium } = require('playwright');

test('publisher Group rows with hidden attributes are removed from rendered layout', async t => {
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const stylesheet = fs.readFileSync(path.join(__dirname, '..', 'public', 'css', 'publisher-marketplace.css'), 'utf8');
  const partial = fs.readFileSync(path.join(__dirname, '..', 'public', 'partials', 'groups.html'), 'utf8');
  const inlineStyles = partial.match(/<style>([\s\S]*?)<\/style>/i)?.[1] || '';
  const rows = Array.from({ length: 40 }, (_, index) =>
    `<div class="group-row"${index >= 16 ? ' hidden' : ''}>Group ${index + 1}</div>`
  ).join('');

  await page.setContent(`<!doctype html><html><head><style>${stylesheet}</style><style>${inlineStyles}</style></head><body class="publisher-page"><div id="groups">${rows}</div></body></html>`);
  const renderedRows = await page.locator('#groups .group-row').evaluateAll(elements =>
    elements.filter(element => element.getClientRects().length > 0 && getComputedStyle(element).display !== 'none').length
  );

  assert.equal(renderedRows, 16, 'rows after the first page must not occupy layout even when component CSS sets display:flex');
});
