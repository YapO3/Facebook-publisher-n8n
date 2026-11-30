const { detectCurrentName } = require("./switch-account");
const accounts = require("./accounts");
const { PORT } = require("./config");

const FACEBOOK_HOME = "https://www.facebook.com/";

function cleanText(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function normaliseName(value) {
  return cleanText(value).normalize("NFKC").toLowerCase();
}

function accountCandidates(account) {
  return [...new Set([account?.fbName].map(cleanText).filter(Boolean))];
}

function hasSavedFacebookName(account) {
  return Boolean(cleanText(account?.fbName));
}

function accountIdOf(account) {
  return account && account.id !== undefined && account.id !== null
    ? String(account.id)
    : null;
}

async function isFacebookLoginPage(page) {
  if (!page || page.isClosed?.()) return false;
  const hasLoginForm = await page.locator("#email, input[name='email']").first().isVisible().catch(() => false);
  if (hasLoginForm) return true;
  return page.getByText(/use another profile|使用其他|guna(?:kan)?\s+profil/i).first().isVisible().catch(() => false);
}

async function inspectFacebookManualGate(page) {
  if (!page || page.isClosed?.()) return { kind: 'unavailable', message: 'The selected Account Window page is unavailable.' };
  const url = String(page.url?.() || '').toLowerCase();
  const bodyText = await page.locator('body').innerText({ timeout: 1500 }).catch(() => '');
  if (/account (?:is )?(?:disabled|suspended|restricted)|temporarily blocked|you can(?:not|'t) use facebook|we suspended your account/i.test(bodyText)) {
    return { kind: 'restricted', message: 'Facebook shows an account restriction. Follow Facebook’s on-screen guidance; this check cannot continue through a restriction.' };
  }
  if (/(?:\/checkpoint\/|\/challenge\/|two_step_verification|\/captcha(?:\/|\?|$))/i.test(url)
    || /complete (?:a )?challenge|verify (?:that )?you(?:'re| are) a human|solve (?:the |a )?(?:puzzle|challenge)|security check|two.factor authentication|authentication code|confirm your identity|unusual activity|check your account/i.test(bodyText)) {
    return { kind: 'verification', message: 'Complete the Facebook verification in the Account Window, then click Done here.' };
  }
  if (await isFacebookLoginPage(page)) {
    return { kind: 'login', message: 'Sign in manually in the Account Window, then click Done here.' };
  }
  return { kind: 'ready', message: '' };
}

async function autoLoginAccount({ account, page, control } = {}) {
  const email = cleanText(account?.email);
  const password = typeof account?.password === "string" ? account.password : "";
  if (!page || page.isClosed?.()) {
    return { attempted: false, requiresManual: true, reason: "account_window_page_required", message: "Open the selected Account Window before automatic login." };
  }
  const initialGate = await inspectFacebookManualGate(page);
  if (initialGate.kind === 'restricted') {
    addDetail(control, initialGate.message, 'error');
    return { attempted: false, success: false, requiresManual: true, reason: 'account_restricted', message: initialGate.message };
  }
  if (initialGate.kind === 'verification') {
    addDetail(control, initialGate.message);
    return { attempted: false, success: false, requiresManual: true, reason: 'verification_required', message: initialGate.message };
  }
  if (initialGate.kind === 'unavailable') {
    addDetail(control, initialGate.message, 'error');
    return { attempted: false, success: false, requiresManual: true, reason: 'account_window_page_required', message: initialGate.message };
  }
  if (initialGate.kind !== 'login') return { attempted: false, success: true, requiresManual: false };
  if (!email || !password) {
    const message = password
      ? "The saved login identifier is missing. Open the selected Account Window and sign in manually."
      : "No saved password is available. Open the selected Account Window and sign in manually.";
    addDetail(control, message);
    return { attempted: false, requiresManual: true, reason: "saved_login_missing", message };
  }

  addDetail(control, "Facebook login page detected; attempting automatic login with the saved account login.");
  try {
    const emailInput = page.locator("#email, input[name='email']").first();
    const passwordInput = page.locator("#pass, input[name='pass'], input[type='password']").first();
    if (!(await emailInput.isVisible().catch(() => false)) || !(await passwordInput.isVisible().catch(() => false))) {
      const message = "Facebook login fields are not available. Open the selected Account Window and sign in manually.";
      addDetail(control, message);
      return { attempted: false, requiresManual: true, reason: "login_fields_unavailable", message };
    }
    await emailInput.fill(email);
    await passwordInput.fill(password);
    const submit = await findVisibleLoginSubmit(page);
    if (!submit) {
      const message = "Facebook login button is not available. Open the selected Account Window and sign in manually.";
      addDetail(control, message);
      return { attempted: false, requiresManual: true, reason: "login_button_unavailable", message };
    }
    await submit.click();
    await page.waitForTimeout(1500);
    const gate = await inspectFacebookManualGate(page);
    if (gate.kind === 'restricted') {
      addDetail(control, gate.message, 'error');
      return { attempted: true, success: false, requiresManual: true, reason: 'account_restricted', message: gate.message };
    }
    if (gate.kind === 'verification') {
      const message = "Facebook requires manual verification. Complete it in the Account Window, then click Done in the Check task.";
      addDetail(control, message);
      return { attempted: true, success: false, requiresManual: true, reason: "verification_required", message };
    }
    if (gate.kind === 'login') {
      const message = "Automatic Facebook login did not complete. Sign in manually in the Account Window, then click Done in the Check task.";
      addDetail(control, message);
      return { attempted: true, success: false, requiresManual: true, reason: "login_failed", message };
    }
    addDetail(control, "Automatic Facebook login completed; verifying the full Facebook name.", "success");
    return { attempted: true, success: true, requiresManual: false };
  } catch (error) {
    const message = "Automatic Facebook login could not be completed. Open the selected Account Window and sign in manually.";
    addDetail(control, message);
    return { attempted: true, success: false, requiresManual: true, reason: "login_error", message };
  }
}

function identityMatches(account, detectedName) {
  const detected = normaliseName(detectedName);
  return Boolean(detected && accountCandidates(account).some(candidate => normaliseName(candidate) === detected));
}

async function verifyAccountIdentity(account, page) {
  if (!hasSavedFacebookName(account)) {
    return { verified: false, detectedName: "" };
  }
  const candidates = accountCandidates(account);
  let detectedName = await detectCurrentName(candidates, page).catch(() => null);
  if (!detectedName) {
    await page?.waitForTimeout?.(800).catch(() => {});
    detectedName = await detectCurrentName(candidates, page).catch(() => null);
  }
  return {
    verified: identityMatches(account, detectedName),
    detectedName: cleanText(detectedName),
  };
}

function setProgress(control, progress, message) {
  control?.setProgress?.(progress, message);
}

function addDetail(control, message, type = "info") {
  control?.addDetail?.(cleanText(message), type);
}

async function findVisibleLoginSubmit(page) {
  const candidates = [];
  if (typeof page?.getByRole === "function") {
    candidates.push(() => page.getByRole("button", {
      name: /^\s*(?:log\s*in|login|登录|登入|log\s*masuk)\s*$/i,
    }).first());
  }
  candidates.push(() => page.locator([
    "button[name='login']",
    "input[name='login']",
    "button[type='submit']",
    "input[type='submit']",
    "button:has-text('Log in')",
    "button:has-text('Login')",
    "button:has-text('登录')",
    "button:has-text('登入')",
    "button:has-text('Log masuk')",
  ].join(", ")).first());

  for (const createCandidate of candidates) {
    const candidate = createCandidate();
    if (!candidate) continue;
    if (await candidate.isVisible().catch(() => false)) return candidate;
    if (typeof candidate.waitFor === "function") {
      await candidate.waitFor({ state: "visible", timeout: 4000 }).catch(() => {});
      if (await candidate.isVisible().catch(() => false)) return candidate;
    }
  }
  return null;
}

function throwIfCancelled(control) {
  control?.throwIfCancelled?.();
}

async function waitIfPaused(control, label) {
  await control?.waitIfPaused?.(label);
}

async function restoreControlPage(restoreControlPage) {
  if (typeof restoreControlPage !== "function") return;
  try { await restoreControlPage(); } catch (error) {}
}

function resolveBroadcaster(control, broadcastState) {
  if (typeof broadcastState === "function") return broadcastState;
  if (typeof control?.broadcastState === "function") return control.broadcastState.bind(control);
  if (typeof globalThis.broadcastState === "function") return globalThis.broadcastState;
  return null;
}

function persistActiveAccount(account, broadcastState, control, facebookName) {
  const id = accountIdOf(account);
  if (!id) return { saved: false, reason: "account_id_missing" };

  const list = accounts.ensureSeed();
  const target = list.find(item => String(item.id) === id);
  if (!target) return { saved: false, reason: "account_not_found" };
  const previousFacebookName = cleanText(target.fbName);
  const nextFacebookName = facebookName === undefined ? previousFacebookName : cleanText(facebookName);

  const port = Number(PORT);
  list.forEach(item => {
    if (String(item.id) !== id && Number(item.currentPort) === port) delete item.currentPort;
  });
  target.currentPort = port;
  if (facebookName !== undefined && nextFacebookName) target.fbName = nextFacebookName;
  accounts.save(list);

  const notify = resolveBroadcaster(control, broadcastState);
  if (notify) {
    try { notify("accounts"); } catch (error) {}
  }
  return {
    saved: true,
    nameUpdated: facebookName !== undefined && previousFacebookName !== nextFacebookName,
    previousFacebookName,
    facebookName: nextFacebookName,
  };
}

function resultBase(account, patch = {}) {
  return {
    ready: false,
    accountId: accountIdOf(account),
    detectedName: "",
    matched: false,
    switched: false,
    verified: false,
    status: "identity_unconfirmed",
    ...patch,
  };
}

function failureResult(account, status, reason, message, patch = {}) {
  return resultBase(account, {
    status,
    reason,
    message,
    ...patch,
  });
}

// [RULE: accounts.session-readiness]
async function ensureAccountReady({
  account,
  page,
  control,
  purpose,
  restoreControlPage: restorePage,
  verifyCurrent = true,
  allowSwitch = true,
  allowNameUpdate = false,
  persistActiveAccountState = true,
  broadcastState,
} = {}) {
  const accountId = accountIdOf(account);
  if (!account || !accountId) {
    return failureResult(account, "invalid_account", "account_id_missing", "A valid account is required.");
  }

  let taskPage = page || null;
  try {
    if (!taskPage || taskPage.isClosed?.()) {
      return failureResult(account, "identity_unconfirmed", "account_window_page_required", "A configured Account Window page is required for account identity verification.");
    }

    throwIfCancelled(control);
    setProgress(control, 4, "Preparing Facebook account session");
    addDetail(control, "Checking the current Facebook account");
    await waitIfPaused(control, "account session preparation");
    await restoreControlPage(restorePage);

    if (!verifyCurrent) {
      addDetail(control, "Current Facebook identity verification is required; the saved currentPort value is only a hint", "error");
      return failureResult(account, "identity_unconfirmed", "identity_verification_required", "Cannot continue without verifying the current Facebook session.");
    }

    setProgress(control, 12, "Opening the Facebook session for identity verification");
    await taskPage.goto(FACEBOOK_HOME, { waitUntil: "domcontentloaded", timeout: 60000 });
    await taskPage.waitForTimeout(1200);
    await restoreControlPage(restorePage);
    throwIfCancelled(control);
    await waitIfPaused(control, "Facebook home navigation");

    const loginPage = await isFacebookLoginPage(taskPage);
    let detectedBeforeSwitch = "";
    if (loginPage) {
      addDetail(control, "Facebook login page detected; current account name check skipped");
    } else {
      setProgress(control, 28, "Reading the current Facebook account");
      const candidates = accountCandidates(account);
      detectedBeforeSwitch = (candidates.length
        ? await detectCurrentName(candidates, taskPage).catch(() => null)
        : null)
        || await detectCurrentName([], taskPage).catch(() => null);
      await restoreControlPage(restorePage);
      throwIfCancelled(control);
      await waitIfPaused(control, "current account check");
      setProgress(control, 34, detectedBeforeSwitch
        ? "Current Facebook account checked"
        : "Current Facebook account could not be read");
      if (cleanText(detectedBeforeSwitch)) {
        addDetail(control, "Current Facebook account detected: " + cleanText(detectedBeforeSwitch));
      }
    }

    if (!loginPage && !cleanText(detectedBeforeSwitch)) {
      addDetail(control, "The current Facebook account identity could not be confirmed; switching was not attempted", "error");
      return failureResult(account, "identity_unconfirmed", "current_identity_unconfirmed", "The current Facebook account could not be confirmed.");
    }

    if (!loginPage && !hasSavedFacebookName(account) && purpose === "account-check-name") {
      setProgress(control, 40, "Facebook account detected; ready to record the name");
      addDetail(control, "No Facebook name is saved for this account; the detected name is waiting for your confirmation", "success");
      return {
        ready: true,
        accountId,
        detectedName: cleanText(detectedBeforeSwitch),
        matched: false,
        switched: false,
        verified: false,
        status: "name_pending_confirmation",
      };
    }

    if (!loginPage && identityMatches(account, detectedBeforeSwitch)) {
      const persisted = persistActiveAccountState ? persistActiveAccount(account, broadcastState, control) : { saved: true };
      if (!persisted.saved) {
        return failureResult(account, "identity_unconfirmed", persisted.reason, "The account was verified, but its active state could not be saved.", {
          detectedName: cleanText(detectedBeforeSwitch),
          matched: true,
          verified: true,
        });
      }
      setProgress(control, 92, "Facebook account is already active");
      addDetail(control, "Facebook account already active; account switch skipped", "success");
      await restoreControlPage(restorePage);
      return {
        ready: true,
        accountId,
        detectedName: cleanText(detectedBeforeSwitch),
        matched: true,
        switched: false,
        verified: true,
        status: "already_active",
      };
    }

    if (!allowSwitch) {
      if (purpose === "account-check-name" && cleanText(detectedBeforeSwitch)) {
        addDetail(control, "The Facebook name changed from the saved name; waiting for confirmation before updating it", "info");
        return {
          ready: false,
          accountId,
          detectedName: cleanText(detectedBeforeSwitch),
          matched: false,
          switched: false,
          verified: false,
          status: "name_changed_pending_confirmation",
          message: "A different full Facebook name was detected. Confirm the name before saving it.",
        };
      }
      addDetail(control, loginPage
        ? "Facebook is on the login page; switching is disabled for Account Check"
        : "The current Facebook account does not match the selected account; switching is disabled", "error");
      const mismatchMessage = loginPage && purpose === "account-check-name"
        ? "Facebook is on the login page. Use Switch first, then run Check again."
        : purpose === "account-check-name"
        ? "The current Facebook account does not match the selected account. Use Switch first, then run Check again."
        : "The current Facebook account does not match the selected account.";
      return failureResult(account, "account_mismatch", "account_mismatch", mismatchMessage, {
        detectedName: cleanText(detectedBeforeSwitch),
      });
    }

    if (!loginPage && !hasSavedFacebookName(account) && !allowNameUpdate) {
      addDetail(control, "This account has no saved Facebook name; switching was not attempted", "error");
      return failureResult(account, "identity_unconfirmed", "facebook_name_not_checked", "This account has not been checked yet. Run Check first to record its Facebook name.", {
        detectedName: cleanText(detectedBeforeSwitch),
      });
    }

    addDetail(control, loginPage
      ? "Facebook is on the login page; open this Account Window and sign in manually"
      : "The current Facebook account does not match the selected account; password-based switching is disabled", "error");
    return failureResult(account, loginPage ? "login_required" : "account_mismatch", "manual_login_required", "Open the selected Account Window, sign in manually, then run Check again.", {
      detectedName: cleanText(detectedBeforeSwitch),
    });
  } catch (error) {
    if (control?.isCancelled?.()) throw error;
    await restoreControlPage(restorePage);
    return failureResult(account, "identity_unconfirmed", "account_session_error", "Facebook account readiness could not be completed.");
  }
}

module.exports = { ensureAccountReady, verifyAccountIdentity, autoLoginAccount, inspectFacebookManualGate };
