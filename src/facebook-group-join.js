function cleanText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

async function visibleControls(page) {
  return page.locator('button, [role="button"], a, [aria-label]').evaluateAll(elements => elements
    .filter(element => {
      const style = window.getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
    })
    .map(element => ({
      text: String(element.innerText || element.textContent || '').replace(/\s+/g, ' ').trim(),
      aria: element.getAttribute('aria-label') || ''
    }))
    .filter(item => item.text || item.aria));
}

async function pageText(page) {
  return cleanText(await page.locator('body').innerText({ timeout: 5000 }).catch(() => ''));
}

async function groupHeaderText(page) {
  return cleanText(await page.locator('h1').first().evaluate(heading => {
    let node = heading;
    for (let depth = 0; node && depth < 6; depth += 1, node = node.parentElement) {
      const text = String(node.innerText || '').replace(/\s+/g, ' ').trim();
      if (/(?:public|private) group|公开小组|私密小组/i.test(text)) return text;
    }
    return '';
  }).catch(() => ''));
}

function hasAny(text, patterns) {
  return patterns.some(pattern => pattern.test(text));
}

async function inspectGroupPage(page) {
  if (await page.locator('#email, input[name="email"]').first().isVisible().catch(() => false)) {
    return { state: 'error', reason: 'not_logged_in', message: 'Facebook is not logged in for this account' };
  }

  const text = await pageText(page);
  const headerText = await groupHeaderText(page);
  if (hasAny(text, [
    /confirm your identity/i,
    /unusual activity/i,
    /identity verification/i,
    /check your account/i,
    /验证身份/,
    /异常活动/
  ])) {
    return { state: 'error', reason: 'verification_required', message: 'Facebook requires account verification before this group can be checked' };
  }
  if (hasAny(text, [
    /this content isn't available/i,
    /this content is not available/i,
    /the link you followed may be broken/i,
    /page isn't available/i,
    /group not found/i,
    /content unavailable/i,
    /内容不可用/,
    /找不到小组/,
    /该链接可能已失效/
  ])) {
    return { state: 'not_found', reason: 'group_not_found', pageOpened: true, message: 'Facebook opened the URL, but the page reported that this Group is unavailable or not found' };
  }

  const controls = await visibleControls(page).catch(() => []);
  const labels = controls.map(item => cleanText(item.aria || item.text));
  const privateGroup = hasAny(headerText, [/private group/i, /私密小组/]);
  if (labels.some(label => /^(cancel request|取消申请)$/i.test(label))) {
    return { state: 'approval_submitted', reason: 'approval_request_pending', message: 'Join request was submitted; waiting for the group administrator' };
  }
  const joinedPatterns = [
    /^joined$/i,
    /\bjoined\b/i,
    /^member$/i,
    /\bmember\b/i,
    /^you(?:'|’)re a member$/i,
    /leave\s+(?:this\s+)?group/i,
    /^已加入$/,
    /^成员$/,
    /退出小组/
  ];
  const joined = labels.some(label => hasAny(label, joinedPatterns));
  if (joined) {
    return {
      state: 'joined',
      reason: 'already_member',
      visibility: privateGroup ? 'private' : 'public',
      message: privateGroup
        ? 'Private Group; this account is already a member. No Join action was performed.'
        : 'This account is already a member. No Join action was performed.',
    };
  }

  const approvalPatterns = [
    /request to join/i,
    /ask to join/i,
    /request join/i,
    /approval required/i,
    /申请加入/,
    /请求加入/,
    /需要审批/,
    /等待审批/
  ];
  const approval = labels.some(label => hasAny(label, approvalPatterns)) || hasAny(text, approvalPatterns);
  const joinable = labels.some(label => /^(join group|join|加入小组|加入)$/i.test(label));
  if (approval || (privateGroup && joinable)) {
    return { state: 'approval_required', reason: privateGroup ? 'private_group_approval' : 'approval_required' };
  }
  if (joinable) return { state: 'joinable', reason: 'join_button_available' };

  return { state: 'unknown', reason: 'membership_state_not_detected', message: 'Could not determine whether this account can join the Facebook group' };
}

function joinButtonLocator(page) {
  return page.getByRole('button', { name: /^(join group|join|加入小组|加入)$/i }).first();
}

function approvalButtonLocator(page) {
  return page.getByRole('button', { name: /^(request to join(?: group)?|ask to join(?: group)?|request join|申请加入|请求加入)$/i }).first();
}

async function participantQuestionDialogText(page) {
  return cleanText(await page.locator('[role="dialog"], [role="alertdialog"], [aria-modal="true"]')
    .evaluateAll(elements => elements.map(element => String(element.innerText || element.textContent || '')).join(' '))
    .catch(() => ''));
}

async function dismissOptionalParticipantQuestions(page) {
  const dialogText = await participantQuestionDialogText(page);
  if (!/participant questions/i.test(dialogText) || !/(?:you(?:'|’)re|you are) now a member/i.test(dialogText)) return false;
  const notNow = page.getByRole('button', { name: /^not now$/i }).first();
  if (await notNow.isVisible().catch(() => false)) {
    await notNow.click({ timeout: 8000 });
    return true;
  }
  const textButton = page.getByText(/^not now$/i).first();
  if (await textButton.isVisible().catch(() => false)) {
    await textButton.click({ timeout: 8000 });
    return true;
  }
  return false;
}

async function clickFirstAvailable(locatorFactories) {
  for (const factory of locatorFactories) {
    const locator = factory();
    if (await locator.isVisible().catch(() => false)) {
      await locator.click({ timeout: 8000 });
      return true;
    }
  }
  return false;
}

// [RULE: groups.account-linking]
async function joinFacebookGroup(page, { url, approvalGranted = false, onProgress, onStage, keepForeground } = {}) {
  const report = message => {
    if (typeof onProgress === 'function') onProgress(message);
  };
  const reportStage = (stage, message) => {
    if (typeof onStage === 'function') onStage(stage, message);
    report(message);
  };
  const keepUserOnWaitingPage = async () => {
    if (typeof keepForeground === 'function') await keepForeground();
  };
  if (!/^https?:\/\/(www\.)?facebook\.com\/groups\//i.test(String(url || '').trim())) {
    return { state: 'not_found', reason: 'invalid_group_url', message: 'Invalid Facebook group URL' };
  }

  reportStage('navigate', 'Opening the Facebook group page');
  await page.goto(String(url).trim(), { waitUntil: 'domcontentloaded', timeout: 60000 });
  await keepUserOnWaitingPage();
  reportStage('loaded', 'Facebook group page loaded');
  await page.waitForTimeout(1800);
  await keepUserOnWaitingPage();
  reportStage('inspect', 'Checking the Facebook membership state');
  let inspected = await inspectGroupPage(page);
  reportStage('state', 'Facebook state detected: ' + inspected.state);
  if (inspected.state !== 'approval_required' && inspected.state !== 'joinable') return inspected;
  if (inspected.state === 'approval_required' && !approvalGranted) return inspected;

  reportStage('action', approvalGranted ? 'User approval received; clicking the Facebook join control.' : 'Direct join control found; clicking it.');
  const clicked = await clickFirstAvailable([
    () => approvalButtonLocator(page),
    () => page.getByText(/^(request to join(?: group)?|ask to join(?: group)?|request join|申请加入|请求加入)$/i).first(),
    () => joinButtonLocator(page)
  ]).catch(() => false);
  if (!clicked) return { state: 'unknown', reason: 'approval_button_not_found', message: 'The approval join control was no longer available' };

  await keepUserOnWaitingPage();
  reportStage('verify', 'Verifying Facebook response after the join action');
  await page.waitForTimeout(2200);
  await keepUserOnWaitingPage();
  for (let attempt = 0; attempt < 3; attempt += 1) {
    inspected = await inspectGroupPage(page);
    reportStage('verified', 'Facebook state after the join action: ' + inspected.state);
    const participantQuestionsDismissed = await dismissOptionalParticipantQuestions(page).catch(() => false);
    if (inspected.state === 'joined' || participantQuestionsDismissed) {
      return {
        state: 'joined',
        reason: approvalGranted ? 'joined_after_approval' : 'joined_after_direct_join',
        keepTabOpen: participantQuestionsDismissed,
        message: participantQuestionsDismissed
          ? 'Joined successfully; optional Participant questions were left unanswered after clicking Not Now'
          : 'Joined successfully',
      };
    }
    if (inspected.state === 'approval_submitted') return inspected;
    if (attempt < 2) {
      await page.waitForTimeout(1000);
      await keepUserOnWaitingPage();
    }
  }

  const afterClickText = await pageText(page);
  if (hasAny(afterClickText, [/pending/i, /requested/i, /cancel request/i, /等待审批/, /已提交申请/])) {
    return { state: 'approval_submitted', reason: 'approval_request_submitted', message: 'Join request submitted; Facebook approval is still pending' };
  }
  return { state: 'unknown', reason: 'join_result_not_confirmed', message: 'The join action completed but Facebook did not show a confirmed membership state' };
}

function joinedControlLocator(page) {
  return page.getByRole('button', { name: /^(joined|已加入)(?:\s|$)/i }).first();
}

function leaveControlLocators(page) {
  return [
    () => page.getByRole('menuitem', { name: /^(leave group|退出小组|离开小组)$/i }).first(),
    () => page.getByRole('button', { name: /^(leave group|退出小组|离开小组)$/i }).last(),
    () => page.getByText(/^(leave group|退出小组|离开小组)$/i).last()
  ];
}

// [RULE: groups.account-leaving]
async function leaveFacebookGroup(page, { url, onProgress, onStage, keepForeground } = {}) {
  const report = message => {
    if (typeof onProgress === 'function') onProgress(message);
  };
  const reportStage = (stage, message) => {
    if (typeof onStage === 'function') onStage(stage, message);
    report(message);
  };
  const keepUserOnWaitingPage = async () => {
    if (typeof keepForeground === 'function') await keepForeground();
  };
  if (!/^https?:\/\/(www\.)?facebook\.com\/groups\//i.test(String(url || '').trim())) {
    return { state: 'not_found', reason: 'invalid_group_url', message: 'Invalid Facebook group URL' };
  }

  reportStage('navigate', 'Opening the Facebook group page');
  await page.goto(String(url).trim(), { waitUntil: 'domcontentloaded', timeout: 60000 });
  await keepUserOnWaitingPage();
  reportStage('loaded', 'Facebook group page loaded');
  await page.waitForTimeout(1800);
  await keepUserOnWaitingPage();
  reportStage('inspect', 'Checking the Facebook membership state');
  let inspected = await inspectGroupPage(page);
  reportStage('state', 'Facebook state detected: ' + inspected.state);

  if (inspected.state === 'approval_submitted') {
    return { state: 'request_pending', reason: inspected.reason, message: 'A join request is still waiting for administrator approval; it was not cancelled' };
  }
  if (inspected.state !== 'joined') {
    if (['joinable', 'approval_required'].includes(inspected.state)) {
      return { state: 'not_member', reason: 'already_not_member', message: 'Facebook does not show this account as a group member; local link can be removed' };
    }
    return inspected;
  }

  reportStage('action', 'Joined status found; opening the Facebook group actions menu.');
  const menuOpened = await clickFirstAvailable([
    () => joinedControlLocator(page),
    () => page.getByText(/^(joined|已加入)$/i).first()
  ]).catch(() => false);
  if (!menuOpened) {
    return { state: 'unknown', reason: 'leave_menu_not_found', message: 'The Facebook Joined actions menu was not available' };
  }
  await keepUserOnWaitingPage();
  await page.waitForTimeout(500);
  await keepUserOnWaitingPage();

  const leaveClicked = await clickFirstAvailable(leaveControlLocators(page)).catch(() => false);
  if (!leaveClicked) {
    return { state: 'unknown', reason: 'leave_control_not_found', message: 'The Facebook Leave group control was not available' };
  }
  reportStage('action', 'Leave group selected; waiting for Facebook to confirm the action.');
  await keepUserOnWaitingPage();
  reportStage('verify', 'Verifying Facebook response after leaving the group');
  await page.waitForTimeout(700);
  // Facebook may show a DOM confirmation with a second Leave group control.
  await clickFirstAvailable(leaveControlLocators(page)).catch(() => false);
  await keepUserOnWaitingPage();
  await page.waitForTimeout(2200);
  await keepUserOnWaitingPage();
  inspected = await inspectGroupPage(page);
  reportStage('verified', 'Facebook state after leaving the group: ' + inspected.state);
  if (inspected.state === 'approval_submitted') {
    return { state: 'request_pending', reason: inspected.reason, message: 'Facebook still shows a pending join request; leave was not confirmed' };
  }
  if (inspected.state === 'joined') {
    return { state: 'unknown', reason: 'leave_result_not_confirmed', message: 'Facebook still shows this account as Joined' };
  }
  if (['joinable', 'approval_required'].includes(inspected.state)) {
    return { state: 'left', reason: 'leave_confirmed', message: 'Facebook no longer shows this account as a member' };
  }
  return { state: 'unknown', reason: 'leave_result_not_confirmed', message: 'Facebook did not show a confirmed left or joined state' };
}

module.exports = { inspectGroupPage, joinFacebookGroup, leaveFacebookGroup, dismissOptionalParticipantQuestions };
