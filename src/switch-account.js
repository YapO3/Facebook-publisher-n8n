// Detect the Facebook identity already open in a user-managed Account Window.

function cleanText(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function normaliseName(value) {
  return cleanText(value).normalize("NFKC").toLowerCase();
}

function isKeyboardShortcutLabel(value) {
  return /^(?:ctrl|control|alt|shift|cmd|command|meta)(?:\s*\+\s*|\s+)[a-z0-9]+$/i.test(cleanText(value));
}

const TXT = {
  logout: /log\s*out|登出|退出登录|log\s*keluar/i,
};

function profileNameFromMenuText(value, candidates = []) {
  const blocked = /^(see all profiles|settings(?: & privacy)?|help(?: & support)?|report a problem|display & accessibility|log out|find friends|search facebook|your profile|create|what's on your mind|write something|home|marketplace|notifications|messenger|menu)$/i;
  const lines = String(value || '')
    .split(/\r?\n/)
    .map(line => line.replace(/\s+/g, ' ').trim())
    .filter(line => line.length >= 2 && line.length <= 80 && !blocked.test(line) && !isKeyboardShortcutLabel(line) && !line.includes('@') && !/^https?:\/\//i.test(line));
  const normalizedCandidates = candidates.map(normaliseName).filter(candidate => candidate && !isKeyboardShortcutLabel(candidate)).sort((a, b) => b.length - a.length);
  const matchedLine = lines.find(line => normalizedCandidates.some(candidate => normaliseName(line).includes(candidate)));
  if (matchedLine) return matchedLine;
  return lines.find(line => {
    if (/\b(?:privacy|accessibility|support|information|account|profile|settings)\b/i.test(line)) return false;
    return /^[\p{L}][\p{L}\p{M}'’.-]*(?:\s+[\p{L}][\p{L}\p{M}'’.-]*){1,5}$/u.test(line);
  }) || '';
}

async function readProfileMenuName(page, candidates = []) {
  const selectors = [
    '[role="menu"]:visible',
    '[role="dialog"]:visible',
    '[aria-label*="Account"]:visible',
    '[aria-label*="账户"]:visible',
  ];
  for (const selector of selectors) {
    const text = await page.locator(selector).last().innerText({ timeout: 1500 }).catch(() => '');
    const name = profileNameFromMenuText(text, candidates);
    if (name) return name;
  }
  const logout = page.getByText(TXT.logout).first();
  for (let level = 1; level <= 8; level += 1) {
    const text = await logout.locator('xpath=ancestor::div[' + level + ']').innerText({ timeout: 1000 }).catch(() => '');
    const name = profileNameFromMenuText(text, candidates);
    if (name) return name;
  }
  return '';
}

async function readProfileHeaderName(page) {
  const selectors = [
    'a[href*="/me"]:visible',
    'a[href*="/profile.php"]:visible',
    '[role="banner"] img[alt*="profile picture" i]:visible',
    'img[alt*="profile picture" i]:visible',
  ];
  for (const selector of selectors) {
    const locator = page.locator(selector).first();
    const text = await locator.innerText({ timeout: 1200 }).catch(() => '');
    const alt = await locator.getAttribute('alt').catch(() => '');
    const raw = text || alt || '';
    const name = String(raw)
      .replace(/(?:'s|’s)\s+(?:profile picture|头像).*$/i, '')
      .replace(/(?:的)?头像.*$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (/^[\p{L}][\p{L}\p{M}'’.-]*(?:\s+[\p{L}][\p{L}\p{M}'’.-]*){1,5}$/u.test(name) && !isKeyboardShortcutLabel(name)) return name;
  }
  return '';
}

// [RULE: accounts.identity-detection]
async function detectCurrentName(candidates = [], providedPage = null) {
  const page = providedPage;
  if (!page) return null;
  await page.keyboard.press("Escape").catch(() => {});
  await page.waitForTimeout(300);

  let opened = false;
  const strategies = [
    () => page.locator('div[role="button"][aria-label="Your profile"]').first().click({ timeout: 2500 }),
    () => page.locator('div[role="button"][aria-label="账户"]').first().click({ timeout: 2500 }),
    () => page.locator('[role="banner"] div[role="button"]:has(svg[role="img"])').last().click({ timeout: 2500 }),
    () => page.locator('[role="banner"] [role="button"]').last().click({ timeout: 2500 }),
  ];
  for (const strategy of strategies) {
    try { await strategy(); opened = true; break; } catch (error) {}
  }

  if (opened) {
    await page.waitForTimeout(1500);
    const fullMenuName = await readProfileMenuName(page, candidates);
    if (fullMenuName) {
      await page.keyboard.press("Escape").catch(() => {});
      return fullMenuName;
    }
    for (const candidate of candidates) {
      if (isKeyboardShortcutLabel(candidate)) continue;
      try {
        const escaped = candidate.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (await page.getByText(new RegExp('^\\s*' + escaped + '\\s*$', 'i')).first().isVisible()) {
          await page.keyboard.press("Escape").catch(() => {});
          return candidate;
        }
      } catch (error) {}
    }
    await page.keyboard.press("Escape").catch(() => {});
  }

  const headerName = await readProfileHeaderName(page);
  return headerName && !isKeyboardShortcutLabel(headerName) ? headerName : null;
}

module.exports = { detectCurrentName, profileNameFromMenuText };
