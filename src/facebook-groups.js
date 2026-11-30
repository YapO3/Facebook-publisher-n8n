const GROUP_URL_PATTERN = /\/groups\/([^/?#]+)/i;
const IGNORED_GROUP_SEGMENTS = new Set([
  'feed', 'discover', 'joins', 'search', 'suggested', 'notifications',
  'create', 'bookmarks', 'member', 'categories'
]);

function cleanText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function groupSegmentFromUrl(value) {
  const match = String(value || '').match(GROUP_URL_PATTERN);
  return match ? decodeURIComponent(match[1]).trim() : '';
}

function isUsableGroupName(value) {
  const name = cleanText(value)
    .replace(/\s*[|·-]\s*facebook\s*$/i, '')
    .trim();
  if (!name || name.length > 180) return '';
  if (/^(facebook|groups?|your groups|see all|see more|log ?in|login|join group|content not available|this content isn't available|page isn't available|something went wrong)$/i.test(name)) return '';
  return name;
}

async function readGroupPageName(page) {
  const candidates = await page.evaluate(() => {
    const visible = element => {
      const style = window.getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
    };
    const text = element => String(element?.textContent || '').replace(/\s+/g, ' ').trim();
    return [
      ...[...document.querySelectorAll('h1')].filter(visible).map(text),
      document.querySelector('meta[property="og:title"]')?.getAttribute('content') || '',
      document.title || ''
    ];
  }).catch(() => []);
  return candidates.map(isUsableGroupName).find(Boolean) || '';
}

async function discoverFacebookGroups({ onProgress, page: providedPage = null, throwIfCancelled, waitIfPaused } = {}) {
  const report = (progress, message, detail) => {
    if (typeof onProgress === 'function') onProgress({ progress, message, detail });
  };
  const checkCancelled = () => {
    if (typeof throwIfCancelled === 'function') throwIfCancelled();
  };
  const checkPaused = async label => {
    if (typeof waitIfPaused === 'function') await waitIfPaused(label);
  };
  const page = providedPage;
  if (!page) throw new Error('No Facebook browser page is available');

  if (!providedPage) await page.bringToFront().catch(() => {});
  report(30, 'Opening Facebook Groups', 'Opening the account Groups page on Facebook.');
  await page.goto('https://www.facebook.com/groups/', {
    waitUntil: 'domcontentloaded',
    timeout: 60000
  });
  await page.waitForTimeout(3500);
  await checkPaused('Groups page navigation');
  await page.locator('a[href*="/groups/"], [data-href*="/groups/"], [data-url*="/groups/"]').first()
    .waitFor({ state: 'attached', timeout: 10000 })
    .catch(() => {});

  if (await page.locator('#email').isVisible().catch(() => false)) {
    throw new Error('Facebook is not logged in for this account');
  }
  const checkpoint = await page.getByText(
    /confirm your identity|unusual activity|identity verification|check your account/i
  ).count().catch(() => 0);
  if (checkpoint > 0) throw new Error('Facebook requires account verification before Groups can be read');

  // [RULE: accounts.group-discovery-see-all]
  // Facebook only renders a short sidebar list until the user opens the full list.
  const openCompleteGroupsList = async () => {
    const seeAll = page.getByText('See all', { exact: true });
    const seeMore = page.getByText('See more', { exact: true });
    const findVisible = async locator => {
      const count = await locator.count().catch(() => 0);
      for (let index = count - 1; index >= 0; index -= 1) {
        const candidate = locator.nth(index);
        if (await candidate.isVisible().catch(() => false)) return candidate;
      }
      return null;
    };
    let trigger = await findVisible(seeAll);
    let triggerLabel = 'See all';
    if (!trigger) {
      trigger = await findVisible(seeMore);
      triggerLabel = 'See more';
    }
    if (!trigger || !(await trigger.isVisible().catch(() => false))) {
      report(35, 'Reading Facebook Groups', 'Full Groups list control was not available; checking the loaded list.');
      return false;
    }
    report(34, 'Opening all Facebook Groups', `Opening ${triggerLabel} to load the complete group list.`);
    await trigger.click({ timeout: 8000 }).catch(() => {});
    await page.waitForLoadState('domcontentloaded', { timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(2200);
    report(38, 'Facebook Groups list opened', 'The complete group list is ready to scan.');
    return true;
  };

  await openCompleteGroupsList();

  // [RULE: accounts.group-discovery-name]
  // The Groups list is only a URL index. Card text also contains visit times,
  // so it must never be treated as the authoritative group name.
  const readLoadedGroups = async () => page.locator('a[href*="/groups/"], [data-href*="/groups/"], [data-url*="/groups/"]').evaluateAll((anchors, ignored) => {
    const output = [];

    for (const anchor of anchors) {
      const href = anchor.getAttribute('href') || anchor.getAttribute('data-href') || anchor.getAttribute('data-url') || anchor.href || '';
      const match = href.match(/\/groups\/([^/?#]+)/i);
      if (!match) continue;
      const segment = decodeURIComponent(match[1] || '').trim();
      if (!segment || ignored.includes(segment.toLowerCase())) continue;
      const url = 'https://www.facebook.com/groups/' + encodeURIComponent(segment);
      output.push({ url, gid: segment });
    }
    return output;
  }, [...IGNORED_GROUP_SEGMENTS]);

  const found = new Map();
  let previousCount = -1;
  let stablePasses = 0;
  for (let pass = 0; pass < 20; pass += 1) {
    checkCancelled();
    const loaded = await readLoadedGroups();
    loaded.forEach(group => {
      const key = String(group.url || '').toLowerCase().replace(/\/$/, '');
      if (!found.has(key)) found.set(key, group);
    });
    if (found.size === previousCount) stablePasses += 1;
    else stablePasses = 0;
    previousCount = found.size;
    report(40 + Math.min(35, pass * 2), 'Reading Facebook Groups', `Loaded ${found.size} group(s) so far.`);

    // Facebook may attach group links only after the list has been scrolled.
    // Keep probing when nothing has been found yet instead of treating the
    // first empty viewport as proof that the account has no groups.
    if (stablePasses >= 3 && found.size > 0) break;
    await page.evaluate(() => {
      window.scrollBy(0, Math.max(window.innerHeight * 0.8, 500));
      const nodes = [document.scrollingElement, ...document.querySelectorAll('*')];
      nodes.forEach(node => {
        if (!node || node === document.body || node === document.documentElement) return;
        if (node.scrollHeight > node.clientHeight + 80) {
          node.scrollTop = Math.min(node.scrollTop + Math.max(node.clientHeight * 0.8, 400), node.scrollHeight);
        }
      });
    }).catch(() => {});
    await page.waitForTimeout(700);
  }
  await page.evaluate(() => window.scrollTo(0, 0)).catch(() => {});

  const groupLinks = [...found.values()]
    .map(group => ({ url: group.url, gid: cleanText(group.gid || groupSegmentFromUrl(group.url)) }))
    .filter(group => group.gid && group.url);
  report(78, 'Facebook Groups links collected', `Collected ${groupLinks.length} group(s); opening up to four Group tabs to verify names.`);

  const groups = new Array(groupLinks.length);
  let verifiedCount = 0;
  let completedCount = 0;
  const context = typeof page.context === 'function' ? page.context() : null;
  const groupPages = [];
  if (context && typeof context.newPage === 'function') {
    for (let index = 0; index < Math.min(4, groupLinks.length); index += 1) {
      try { groupPages.push(await context.newPage()); } catch (_) { break; }
    }
  }
  if (!groupPages.length && groupLinks.length) groupPages.push(page);

  const verifyWithPage = async (groupPage, index) => {
    checkCancelled();
    await checkPaused('group name verification');
    const link = groupLinks[index];
    let name = '';
    try {
      await groupPage.goto(link.url, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await groupPage.waitForTimeout(1200);
      name = await readGroupPageName(groupPage);
      if (!name) {
        await groupPage.waitForTimeout(1200);
        name = await readGroupPageName(groupPage);
      }
    } catch (error) {
      const progress = 79 + Math.round((completedCount / Math.max(groupLinks.length, 1)) * 18);
      report(progress, `Group name verification ${completedCount + 1}/${groupLinks.length}`, `Could not open group ${link.gid}; using its URL identifier as a fallback.`);
    }
    checkCancelled();
    await checkPaused('group name verification');
    if (name) verifiedCount += 1;
    groups[index] = {
      name: name || link.gid,
      nameVerified: Boolean(name),
      url: link.url,
      gid: link.gid
    };
    completedCount += 1;
    const progress = 79 + Math.round((completedCount / Math.max(groupLinks.length, 1)) * 18);
    report(progress, `Verifying group names ${completedCount}/${groupLinks.length}`, `Checked ${completedCount} of ${groupLinks.length} group(s) using ${groupPages.length} tab(s).`);
  };

  let nextGroupIndex = 0;
  try {
    await Promise.all(groupPages.map(async groupPage => {
      while (nextGroupIndex < groupLinks.length) {
        checkCancelled();
        const index = nextGroupIndex++;
        await verifyWithPage(groupPage, index);
      }
    }));
  } finally {
    await Promise.all(groupPages.filter(groupPage => groupPage !== page).map(groupPage =>
      groupPage.close().catch(() => {})
    ));
  }
  report(98, 'Facebook Group names verified', `Verified ${verifiedCount}/${groups.length} group name(s) by opening each group page.`);
  return groups;
}

module.exports = { discoverFacebookGroups };
