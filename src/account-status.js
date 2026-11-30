const fs = require("fs");
const path = require("path");
const { detectCurrentName } = require("./switch-account");

const BASE_DIR = typeof process.pkg !== "undefined" ? process.cwd() : path.join(__dirname, "..");
const ACCOUNT_STATUS_URL = "https://www.facebook.com/account_status/";
const MARKETPLACE_URL = "https://www.facebook.com/marketplace/?ref=bookmark";
const MARKETPLACE_CREATE_URL = "https://www.facebook.com/marketplace/create/";

function cleanText(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function signalLine(bodyText, pattern) {
  const line = String(bodyText || "").split(/\r?\n+/).map(cleanText).find(item => pattern.test(item));
  return line ? line.slice(0, 240) : "";
}

function getCheckpointSignal(bodyText, url) {
  const text = String(bodyText || "");
  if (/checkpoint|confirm your identity|identity verification|unusual activity|security check|check your account/i.test(`${url}\n${text}`)) {
    return signalLine(text, /checkpoint|confirm your identity|identity verification|unusual activity|security check|check your account/i) || "Facebook requires verification.";
  }
  return "";
}

function getRestrictionSignal(bodyText) {
  const text = String(bodyText || "");
  if (/no restrictions|no issues|account status is good|you have no restrictions/i.test(text)) return "";
  return signalLine(text, /restricted|restriction|limited|suspended|disabled|can't access|cannot access|not available|blocked/i);
}

async function readBody(page) {
  return page.locator("body").innerText({ timeout: 10000 }).catch(() => "");
}

async function isLoginPage(page, bodyText = "") {
  const hasLoginForm = await page.locator("#email, input[name=\"email\"]").first().isVisible().catch(() => false);
  return hasLoginForm || /\/login(?:\/|[?#]|$)/i.test(page.url()) || /log in to facebook|create new account/i.test(bodyText);
}

async function navigateReadOnly(page, url, control, progress, message, waitIfPaused) {
  control?.throwIfCancelled?.();
  try {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForTimeout(1800);
    control?.throwIfCancelled?.();
    await waitIfPaused?.(message || "account status page");
    if (progress !== undefined) control?.setProgress?.(progress, message);
    return { ok: true, bodyText: await readBody(page) };
  } catch (error) {
    return { ok: false, bodyText: "", error: cleanText(error.message || "Facebook page could not be opened") };
  }
}

function profileNameFromText(bodyText, candidates) {
  const text = String(bodyText || "");
  const composer = text.match(/(?:what's on your mind|分享你的新鲜事)[,，]\s*([^?？\r\n]+)\??/i);
  if (composer && cleanText(composer[1])) return cleanText(composer[1]);
  const lines = text.split(/\r?\n+/).map(cleanText).filter(Boolean);
  for (const candidate of candidates) {
    const expected = cleanText(candidate).toLowerCase();
    if (expected && lines.some(line => line.toLowerCase() === expected)) return cleanText(candidate);
  }
  return "";
}

function makePageStatus({ bodyText, url, kind, createListingVisible = false }) {
  const checkpointMessage = getCheckpointSignal(bodyText, url);
  if (checkpointMessage) return { status: "checkpoint", message: checkpointMessage };
  if (/\/login(?:\/|[?#]|$)/i.test(url) || /log in to facebook|create new account/i.test(bodyText)) {
    return { status: "not_logged_in", message: "Facebook login is required." };
  }

  const restrictionMessage = getRestrictionSignal(bodyText);
  if (restrictionMessage) return { status: "restricted", message: restrictionMessage };
  if (kind === "marketplace" && createListingVisible) return { status: "available", message: "Marketplace is visible and Create new listing is available." };
  if (kind === "account_status" && /account status|no restrictions|no issues|account status is good/i.test(bodyText)) {
    return { status: "clear", message: "No visible account restriction was reported." };
  }
  return { status: "unknown", message: "No conclusive visible status was found." };
}

async function captureOverview(page, accountId) {
  const directory = path.join(BASE_DIR, "logs", "account-status");
  const safeId = String(accountId || "unknown").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80) || "unknown";
  const fileName = `${safeId}-${Date.now()}-overview.png`;
  const filePath = path.join(directory, fileName);
  try {
    fs.mkdirSync(directory, { recursive: true });
    await page.screenshot({ path: filePath, fullPage: false, timeout: 10000 });
    return path.relative(BASE_DIR, filePath).split(path.sep).join("/");
  } catch (error) {
    return "screenshot unavailable";
  }
}

// [RULE: accounts.status-check]
async function inspectAccountStatus({ account, page, control, verifiedSession = null, waitIfPaused }) {
  const result = {
    success: false,
    checkedAt: new Date().toISOString(),
    loginStatus: { status: "unknown", message: "Not checked" },
    profileName: { status: "unknown", value: "" },
    checkpointVerification: { status: "not_detected", message: "Not checked" },
    accountStatus: { status: "unknown", message: "Not checked" },
    marketplaceAccess: { status: "unknown", message: "Not checked" },
    createListingPage: { status: "unknown", message: "Not checked" },
    exactError: "",
    evidencePath: "screenshot unavailable"
  };
  const errors = [];
  const candidates = [account?.fbName].map(cleanText).filter(Boolean);

  try {
    const home = await navigateReadOnly(page, "https://www.facebook.com/", control, 30, "Reading Facebook login status", waitIfPaused);
    if (!home.ok) {
      errors.push(home.error);
    } else if (await isLoginPage(page, home.bodyText)) {
      result.loginStatus = { status: "not_logged_in", message: "Facebook login is required." };
      result.exactError = "Facebook is not logged in for this account.";
      return result;
    } else {
      const homeCheckpoint = getCheckpointSignal(home.bodyText, page.url());
      result.loginStatus = homeCheckpoint
        ? { status: "checkpoint", message: homeCheckpoint }
        : { status: "logged_in", message: "Facebook session is visible." };
      control?.setProgress?.(42, "Reading Facebook profile name");
      const verifiedName = verifiedSession?.verified ? cleanText(verifiedSession.detectedName) : "";
      const profileName = verifiedName || await detectCurrentName(candidates, page).catch(() => null);
      result.profileName = profileName
        ? { status: "detected", value: cleanText(profileName) }
        : { status: "unknown", value: "" };
      if (homeCheckpoint) result.checkpointVerification = { status: "required", message: homeCheckpoint };
      else result.checkpointVerification = { status: "not_detected", message: "No visible checkpoint or verification prompt was found." };
    }

    const accountStatusPage = await navigateReadOnly(page, ACCOUNT_STATUS_URL, control, 58, "Reading Facebook Account Status", waitIfPaused);
    if (!accountStatusPage.ok) errors.push(accountStatusPage.error);
    else {
      result.accountStatus = makePageStatus({ bodyText: accountStatusPage.bodyText, url: page.url(), kind: "account_status" });
      const checkpointMessage = getCheckpointSignal(accountStatusPage.bodyText, page.url());
      if (checkpointMessage) result.checkpointVerification = { status: "required", message: checkpointMessage };
    }

    const marketplacePage = await navigateReadOnly(page, MARKETPLACE_URL, control, 72, "Checking Marketplace access", waitIfPaused);
    if (!marketplacePage.ok) errors.push(marketplacePage.error);
    else {
      const createListingVisible = await page.getByText("Create new listing", { exact: true }).first().isVisible().catch(() => false);
      result.marketplaceAccess = makePageStatus({ bodyText: marketplacePage.bodyText, url: page.url(), kind: "marketplace", createListingVisible });
      const checkpointMessage = getCheckpointSignal(marketplacePage.bodyText, page.url());
      if (checkpointMessage) result.checkpointVerification = { status: "required", message: checkpointMessage };
    }

    const createPage = await navigateReadOnly(page, MARKETPLACE_CREATE_URL, control, 86, "Opening Marketplace create-listing page (read-only)", waitIfPaused);
    if (!createPage.ok) errors.push(createPage.error);
    else {
      const createListingSignals = /create new listing|what are you selling\?|vehicle for sale|item for sale/i.test(createPage.bodyText);
      const pageStatus = makePageStatus({ bodyText: createPage.bodyText, url: page.url(), kind: "marketplace", createListingVisible: createListingSignals > 0 });
      result.createListingPage = {
        status: pageStatus.status === "available" ? "available" : pageStatus.status,
        message: pageStatus.status === "available" ? "Create-listing page opened; no fields were filled or submitted." : pageStatus.message
      };
      const checkpointMessage = getCheckpointSignal(createPage.bodyText, page.url());
      if (checkpointMessage) result.checkpointVerification = { status: "required", message: checkpointMessage };
    }
  } catch (error) {
    errors.push(cleanText(error.message || "Account status check failed"));
  } finally {
    result.evidencePath = await captureOverview(page, account?.id);
  }

  result.exactError = errors.filter(Boolean).join(" | ").slice(0, 500);
  result.success = errors.length === 0 && result.loginStatus.status === "logged_in";
  return result;
}

module.exports = { inspectAccountStatus };
