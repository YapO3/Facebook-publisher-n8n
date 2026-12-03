const path = require("path");
const fs = require("fs");

const {
    UPLOADS_DIR,
    IMAGES_DIR,
} = require("./config");

const VIDEO_EXTENSIONS = new Set([".mp4", ".m4v", ".mov", ".webm", ".mkv", ".avi"]);
const FACEBOOK_POST_CREATE_URL = "https://www.facebook.com/post/create";
const FACEBOOK_HOME_URL = "https://www.facebook.com/";
const FACEBOOK_STEP_COOLDOWN_MS = 1000;
const FACEBOOK_COMPOSER_TRIGGER_MAX_ATTEMPTS = 15;
const FACEBOOK_COMPOSER_TRIGGER_RETRY_DELAY_MS = 500;
const FACEBOOK_COMPOSER_OPEN_WAIT_MS = 1500;
const FACEBOOK_COMPOSER_POSITION_CLICK_X_RATIO = 0.8;
const FACEBOOK_COMPOSER_POSITION_CLICK_Y_RATIO = 0.5;
const FACEBOOK_CAPTION_EDITOR_SELECTORS = [
    '[aria-label*="Describe your reel" i]:visible',
    '[placeholder*="Describe your reel" i]:visible',
    '[data-placeholder*="Describe your reel" i]:visible',
    '[aria-label*="What\'s on your mind" i]:visible',
    '[placeholder*="What\'s on your mind" i]:visible',
    '[data-placeholder*="What\'s on your mind" i]:visible',
    '[contenteditable="true"]:visible',
    '[role="textbox"]:visible',
    'textarea:visible',
];

// [RULE: publish.group.step-cooldown]
async function waitForFacebookStepCooldown(page, taskControl, reason = "Facebook step cooldown") {
    await taskControl?.throwIfCancelled?.();
    await taskControl?.waitIfPaused?.(reason);
    await page.waitForTimeout(FACEBOOK_STEP_COOLDOWN_MS);
    await taskControl?.throwIfCancelled?.();
}

// [RULE: publish.group.post-create-routing]
function isFacebookPostCreateUrl(page) {
    return /\/post\/create(?:[/?#]|$)/i.test(String(page?.url?.() || ""));
}

function isPersonalFacebookTarget(data) {
    if (/^personal profile$/i.test(String(data?.groupName || "").trim())) return true;
    const groupUrl = String(data?.groupUrl || "").trim();
    if (!groupUrl) return true;
    try {
        const parsed = new URL(groupUrl);
        return (parsed.hostname === "facebook.com" || parsed.hostname.endsWith(".facebook.com"))
            && parsed.pathname.replace(/\/+$/, "") === ""
            && !parsed.search
            && !parsed.hash;
    } catch (_) {
        return false;
    }
}

function resolveFacebookPublishTargetUrl(data) {
    return isPersonalFacebookTarget(data) && containsVideoMedia(data?.images)
        ? FACEBOOK_HOME_URL
        : isPersonalFacebookTarget(data)
            ? FACEBOOK_POST_CREATE_URL
        : String(data?.groupUrl || "").trim();
}

function assertPersonalFacebookPostCreateUrl(page, data) {
    if (!isPersonalFacebookTarget(data)) return;
    const currentUrl = String(page?.url?.() || "");
    if (!isFacebookPostCreateUrl(page)) {
        throw new Error(`Facebook left /post/create during personal media publishing: ${currentUrl || "unknown URL"}`);
    }
}

// [RULE: publish.group.home-composer-fallback]
async function isFacebookPostCreateUnavailable(page) {
    if (!isFacebookPostCreateUrl(page) || typeof page?.locator !== "function") return false;
    const bodyText = await page.locator("body").innerText().catch(() => "");
    return /This content isn't available(?: at the moment)?/i.test(String(bodyText || ""));
}

function containsVideoMedia(images) {
    return (Array.isArray(images) ? images : []).some(image => {
        const extension = path.extname(String(image || "")).toLowerCase();
        return VIDEO_EXTENSIONS.has(extension);
    });
}

function isFacebookGroupPostPermalink(value) {
    try {
        const parsed = new URL(String(value || '').trim());
        if (!['http:', 'https:'].includes(parsed.protocol)) return false;
        if (!(parsed.hostname === 'facebook.com' || parsed.hostname.endsWith('.facebook.com'))) return false;
        const standardPost = /\/(?:posts\/[^/?#]+|permalink\/[^/?#]+|permalink\.php|story\.php|photo\.php|videos\/[^/?#]+|share\/p\/[^/?#]+)(?:[/?#]|$)/i.test(parsed.pathname + parsed.search);
        const groupMultiPermalink = /^\/groups\/[^/?#]+\/?$/i.test(parsed.pathname) && /^[0-9,]+$/.test(parsed.searchParams.get('multi_permalinks') || '');
        return standardPost || groupMultiPermalink;
    } catch (_) {
        return false;
    }
}

function buildGroupMyPostedContentUrl(groupUrl) {
    try {
        const parsed = new URL(String(groupUrl || '').trim());
        if (!(parsed.hostname === 'facebook.com' || parsed.hostname.endsWith('.facebook.com'))) return '';
        if (!/^\/groups\/[^/?#]+\/?$/i.test(parsed.pathname)) return '';
        parsed.pathname = parsed.pathname.replace(/\/+$/, '') + '/my_posted_content';
        parsed.search = '?orderby=NEWEST_FIRST';
        parsed.hash = '';
        return parsed.toString();
    } catch (_) {
        return '';
  }
}

function normalizeFacebookEditorText(value) {
    return String(value || '')
        .replace(/\u200b/g, '')
        .replace(/\u00a0/g, ' ')
        .replace(/\r\n?/g, '\n')
        .replace(/[ \t]+/g, ' ')
        .replace(/\n+/g, '\n')
        .trim();
}

function htmlToFacebookEditorText(value) {
    return normalizeFacebookEditorText(String(value || '')
        .replace(/<br\s*\/?\s*>/gi, '\n')
        .replace(/<\/(?:p|div|li|h[1-6]|blockquote)>/gi, '\n')
        .replace(/<[^>]*>/g, '')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>'));
}

function getExpectedFacebookCaptionText(message, messageHtml) {
    return normalizeFacebookEditorText(message) || htmlToFacebookEditorText(messageHtml);
}

async function readFacebookEditorText(locator) {
    for (const reader of [
        () => locator.inputValue(),
        () => locator.innerText(),
        () => locator.textContent(),
    ]) {
        try {
            const text = normalizeFacebookEditorText(await reader());
            if (text) return text;
        } catch (_) {}
    }
    return '';
}

async function resolveFacebookComposer(page, options = {}) {
    const timeoutMs = Number.isFinite(options.timeoutMs) ? Math.max(0, options.timeoutMs) : 10000;
    const deadline = Date.now() + timeoutMs;
    const reelSignal = /Create reel|Describe your reel|创建短视频|描述你的短视频/i;

    while (true) {
        const currentUrl = String(page.url?.() || "");
        if (/\/reels\/create(?:[/?#]|$)/i.test(currentUrl)) {
            throw new Error("Facebook opened /reels/create; refusing to continue. Personal video publishing must stay on /post/create");
        }
        const modal = page.locator('[role="dialog"][aria-modal="true"]:visible').last();
        if (await modal.count().catch(() => 0) > 0) return modal;

        const fallbackModal = page.locator('[role="dialog"]:visible').filter({
            hasText: /Add to your post|Write something|What's on your mind|写点什么|添加到你的帖子/i,
        }).last();
        if (await fallbackModal.count().catch(() => 0) > 0) return fallbackModal;

        const reelText = page.getByText(reelSignal).first();
        const hasReelComposer = await reelText.count().catch(() => 0) > 0 &&
            await reelText.isVisible().catch(() => false);
        const hasCreatePostUrl = /\/post\/create(?:[/?#]|$)/i.test(String(page.url?.() || ''));
        const reelEditor = page.locator(
            '[aria-label*="Describe your reel" i]:visible, [placeholder*="Describe your reel" i]:visible, ' +
            '[data-placeholder*="Describe your reel" i]:visible'
        );
        const hasReelEditor = await reelEditor.count().catch(() => 0) > 0;
        const hasCreatePostSurface = hasCreatePostUrl && await page.locator(
            'button:visible, [role="button"]:visible'
        ).count().catch(() => 0) > 0;
        if (hasReelComposer || hasReelEditor || hasCreatePostSurface) {
            return page.locator('body');
        }

        if (Date.now() >= deadline) break;
        await page.waitForTimeout(Math.min(250, Math.max(1, deadline - Date.now())));
    }

    throw new Error('Cannot find Facebook post or Create reel composer');
}

async function verifyFacebookMessageEntry(dialog, expectedText) {
    const expected = normalizeFacebookEditorText(expectedText);
    if (!expected) return true;

    const editors = dialog.locator(
        '[aria-label*="Describe your reel" i]:visible, [placeholder*="Describe your reel" i]:visible, ' +
        '[data-placeholder*="Describe your reel" i]:visible, textarea:visible, ' +
        'input:not([type="file"]):visible, [role="textbox"]:visible, [contenteditable="true"]:visible'
    );
    const count = await editors.count().catch(() => 0);
    for (let index = 0; index < count; index += 1) {
        const editor = typeof editors.nth === 'function' ? editors.nth(index) : editors;
        if (typeof editor.isVisible === 'function' && !(await editor.isVisible().catch(() => false))) continue;
        const actual = await readFacebookEditorText(editor);
        if (actual === expected || actual.includes(expected)) {
            return true;
        }
    }
    return false;
}

async function findFacebookCaptionEditor(dialog) {
    for (const selector of FACEBOOK_CAPTION_EDITOR_SELECTORS) {
        const editor = dialog.locator(selector).first();
        if (await editor.count().catch(() => 0) === 0) continue;
        if (typeof editor.isVisible === "function" && !(await editor.isVisible().catch(() => false))) continue;
        return editor;
    }
    return null;
}

async function focusFacebookMessageEditor(dialog) {
    const editor = await findFacebookCaptionEditor(dialog);
    if (!editor) return false;
    await editor.click({ timeout: 5000 });
    return true;
}

// [RULE: publish.group.post-button]
async function clickFirstAvailableButton(candidates, options = {}) {
    for (const candidate of Array.isArray(candidates) ? candidates : []) {
        const locator = candidate?.loc;
        if (!locator || await locator.count().catch(() => 0) === 0) continue;
        if (typeof locator.isVisible === "function" && !(await locator.isVisible().catch(() => false))) continue;
        await locator.click({ timeout: options.timeout || 5000 });
        return candidate.tag || "post";
    }
    return "";
}

async function clickPostAfterCaptionCheck(dialog, expectedText, candidates, options = {}) {
    if (!(await verifyFacebookMessageEntry(dialog, expectedText))) {
        throw new Error("Facebook caption was not entered; refusing to click Post");
    }
    return clickFirstAvailableButton(candidates, options);
}

// [RULE: publish.group.home-composer-fallback]
async function clickFacebookMoreOptions(dialog, page, taskControl) {
    const moreName = /^(More options|See more|More)$/i;
    const controls = [];
    if (typeof dialog?.getByRole === "function") {
        const roleControl = dialog.getByRole("button", { name: moreName });
        if (typeof roleControl?.last === "function") controls.push(roleControl.last());
    }
    if (typeof dialog?.locator === "function") {
        const ariaControl = dialog.locator(
            'button[aria-label="More options" i], button[aria-label="See more" i], button[aria-label="More" i], ' +
            '[role="button"][aria-label="More options" i], [role="button"][aria-label="See more" i], [role="button"][aria-label="More" i]'
        );
        if (typeof ariaControl?.last === "function") controls.push(ariaControl.last());
        if (typeof dialog.getByText === "function") {
            const addToPostText = dialog.getByText(/^Add to your post$/i);
            const addToPost = typeof addToPostText?.last === "function" ? addToPostText.last() : null;
            if (addToPost && typeof addToPost.count === "function" && await addToPost.count().catch(() => 0) > 0 &&
                typeof addToPost.locator === "function") {
                const row = addToPost.locator("..");
                if (typeof row?.locator === "function") {
                    const rowControl = row.locator('button:visible, [role="button"]:visible');
                    if (typeof rowControl?.last === "function") controls.push(rowControl.last());
                }
            }
        }
    }
    const clicked = await clickFirstAvailableButton(
        controls.map(loc => ({ loc, tag: "more-options" })),
        { timeout: 10000 }
    );
    if (!clicked) throw new Error("Cannot find Facebook Add to your post More options button");
    await taskControl?.throwIfCancelled?.();
    await taskControl?.waitIfPaused?.("Facebook Add to your post More options");
    await waitForFacebookStepCooldown(page, taskControl, "Facebook More options cooldown");
    return { clicked: true, tag: clicked };
}

// [RULE: publish.schedule.facebook-home]
async function clickFacebookAddToYourPost(dialog, page, taskControl) {
    const controls = [];
    if (typeof dialog?.locator === "function") {
        const container = dialog.locator('[aria-label="Add to your post"]');
        if (typeof container?.last === "function") controls.push(container.last());
    }
    const clicked = await clickFirstAvailableButton(
        controls.map(loc => ({ loc, tag: "add-to-your-post" })),
        { timeout: 10000 }
    );
    if (!clicked) throw new Error("Cannot find Facebook Add to your post control");
    await taskControl?.throwIfCancelled?.();
    await taskControl?.waitIfPaused?.("Facebook Add to your post");
    await waitForFacebookStepCooldown(page, taskControl, "Facebook Add to your post cooldown");
    return { clicked: true, tag: clicked };
}

// [RULE: publish.group.whatsapp-step]
async function clickGetWhatsAppMessagesBeforeVideoUpload(dialog, page, taskControl, options = {}) {
    const label = /^Get WhatsApp messages$/i;
    const controls = [];
    if (typeof dialog?.getByRole === "function") {
        controls.push(dialog.getByRole("button", { name: label }).first());
    }
    if (typeof dialog?.locator === "function") {
        controls.push(dialog.locator(
            'button[aria-label="Get WhatsApp messages" i], [role="button"][aria-label="Get WhatsApp messages" i]'
        ).first());
    }
    const clicked = await clickFirstAvailableButton(
        controls.map(loc => ({ loc, tag: "get-whatsapp-messages" })),
        { timeout: 10000 }
    );
    if (!clicked) {
        if (options.required === true) {
            throw new Error("Cannot find Facebook Get WhatsApp messages control");
        }
        return { clicked: false, skipped: true, tag: "" };
    }
    await taskControl?.throwIfCancelled?.();
    await taskControl?.waitIfPaused?.("Get WhatsApp messages");
    await waitForFacebookStepCooldown(page, taskControl, "Get WhatsApp messages cooldown");
    return { clicked: true, skipped: false, tag: clicked };
}

// [RULE: publish.group.home-composer-fallback]
async function clickFacebookNext(dialog, page, taskControl) {
    const nextName = /^Next$/i;
    const controls = [];
    if (typeof dialog?.getByRole === "function") {
        controls.push(dialog.getByRole("button", { name: nextName }).last());
    }
    if (typeof dialog?.locator === "function") {
        controls.push(dialog.locator(
            'button:visible, [role="button"]:visible'
        ).filter({ hasText: nextName }).last());
    }
    const clicked = await clickFirstAvailableButton(
        controls.map(loc => ({ loc, tag: "next" })),
        { timeout: 10000 }
    );
    if (!clicked) throw new Error("Cannot find Facebook Next button");
    await taskControl?.throwIfCancelled?.();
    await taskControl?.waitIfPaused?.("Facebook Next");
    await waitForFacebookStepCooldown(page, taskControl, "Facebook Next cooldown");
    return { clicked: true, tag: clicked };
}

// [RULE: publish.schedule.facebook-home]
async function clickScheduledFacebookControl(page, locator, tag, options = {}) {
    if (!locator || await locator.count().catch(() => 0) === 0) {
        throw new Error(`Cannot find Facebook ${tag} control`);
    }
    if (typeof locator.isVisible === "function" && !(await locator.isVisible().catch(() => false))) {
        throw new Error(`Facebook ${tag} control is not visible`);
    }
    if (typeof locator.isEnabled === "function" && !(await locator.isEnabled().catch(() => false))) {
        throw new Error(`Facebook ${tag} control is disabled`);
    }
    try {
        await locator.click({ timeout: options.timeout || 10000 });
    } catch (error) {
        const box = typeof locator.boundingBox === "function"
            ? await locator.boundingBox().catch(() => null)
            : null;
        if (!box || !Number.isFinite(box.x) || !Number.isFinite(box.y)
            || !Number.isFinite(box.width) || !Number.isFinite(box.height)
            || box.width <= 0 || box.height <= 0
            || typeof page?.mouse?.click !== "function") {
            throw error;
        }
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { delay: 50 });
    }
    return tag;
}

// [RULE: publish.schedule.facebook-home]
function scheduledFacebookButtonCandidates(dialog, name) {
    const exactName = new RegExp(`^${name}$`, "i");
    const candidates = [];
    if (typeof dialog?.getByRole === "function") {
        const control = dialog.getByRole("button", { name: exactName });
        if (typeof control?.last === "function") candidates.push(control.last());
    }
    if (typeof dialog?.locator === "function") {
        const located = dialog.locator('button:visible, [role="button"]:visible');
        const control = typeof located?.filter === "function"
            ? located.filter({ hasText: new RegExp(`^\\s*${name}\\s*$`, "i") })
            : located;
        if (typeof control?.last === "function") candidates.push(control.last());
    }
    return candidates;
}

// [RULE: publish.schedule.facebook-home]
async function findScheduledFacebookButton(dialog, name) {
    for (const candidate of scheduledFacebookButtonCandidates(dialog, name)) {
        if (!candidate || await candidate.count().catch(() => 0) === 0) continue;
        if (typeof candidate.isVisible === "function" && !(await candidate.isVisible().catch(() => false))) continue;
        if (typeof candidate.isEnabled === "function" && !(await candidate.isEnabled().catch(() => false))) continue;
        return candidate;
    }
    return null;
}

// [RULE: publish.schedule.facebook-home]
async function waitForScheduledFacebookAction(dialog, page, taskControl, timeoutMs = 15000) {
    const deadline = Date.now() + Math.max(0, timeoutMs);
    while (Date.now() <= deadline) {
        await taskControl?.throwIfCancelled?.();
        const post = await findScheduledFacebookButton(dialog, "Post");
        if (post) return { name: "Post", locator: post };
        const next = await findScheduledFacebookButton(dialog, "Next");
        if (next) return { name: "Next", locator: next };
        if (typeof page?.waitForTimeout === "function") {
            await page.waitForTimeout(Math.min(250, Math.max(1, deadline - Date.now())));
        } else {
            break;
        }
    }
    throw new Error("Cannot find Facebook Post or Next control");
}

// [RULE: publish.schedule.facebook-home]
async function waitForScheduledFacebookStage(page, heading, taskControl, timeoutMs = 15000) {
    const deadline = Date.now() + Math.max(0, timeoutMs);
    const stagePattern = heading instanceof RegExp ? heading : new RegExp(String(heading).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    while (Date.now() <= deadline) {
        await taskControl?.throwIfCancelled?.();
        if (typeof page?.locator === "function") {
            let dialog = page.locator('[role="dialog"]:visible').filter({ hasText: stagePattern });
            if (typeof dialog?.last === "function") dialog = dialog.last();
            if (dialog && await dialog.count().catch(() => 0) > 0
                && (!(typeof dialog.isVisible === "function") || await dialog.isVisible().catch(() => false))) {
                return dialog;
            }
        }
        if (typeof page?.waitForTimeout === "function") {
            await page.waitForTimeout(Math.min(250, Math.max(1, deadline - Date.now())));
        } else {
            break;
        }
    }
    throw new Error(`Facebook did not open the ${String(heading)} stage`);
}

// [RULE: publish.group.home-composer-fallback]
async function isFacebookHomeComposerOpen(page) {
    if (typeof page?.locator !== "function") return false;
    const dialogSelectors = [
        '[role="dialog"][aria-modal="true"]:visible',
        '[role="dialog"]:visible',
    ];
    const dialogText = /Create post|Add to your post|What's on your mind|Write something|写点什么|添加到你的帖子/i;
    for (const selector of dialogSelectors) {
        try {
            let dialog = page.locator(selector);
            if (typeof dialog?.filter === "function") dialog = dialog.filter({ hasText: dialogText });
            if (typeof dialog?.last === "function") dialog = dialog.last();
            if (dialog && typeof dialog.count === "function" && await dialog.count().catch(() => 0) > 0 &&
                (!(typeof dialog.isVisible === "function") || await dialog.isVisible().catch(() => false))) {
                return true;
            }
        } catch (_) {}
    }
    return false;
}

async function waitForFacebookHomeComposer(page, taskControl, timeoutMs = FACEBOOK_COMPOSER_OPEN_WAIT_MS) {
    const deadline = Date.now() + Math.max(0, timeoutMs);
    while (Date.now() <= deadline) {
        await taskControl?.throwIfCancelled?.();
        if (await isFacebookHomeComposerOpen(page)) return true;
        if (typeof page?.waitForTimeout === "function") {
            await page.waitForTimeout(Math.min(250, Math.max(1, deadline - Date.now())));
        } else {
            break;
        }
    }
    return false;
}

function getFacebookPostTextCandidates(page) {
    const candidates = [];
    if (typeof page?.getByRole === "function") {
        const roleControl = page.getByRole("button", { name: /What's on your mind|Write something|写点什么/i });
        if (typeof roleControl?.first === "function") candidates.push(roleControl.first());
    }
    if (typeof page?.getByText === "function") {
        const textControl = page.getByText(/^What's on your mind(?:,|$)|^Write something|^写点什么/i);
        if (typeof textControl?.first === "function") candidates.push(textControl.first());
    }
    if (typeof page?.locator === "function") {
        const selector = page.locator(
            '[aria-label*="Create a public post" i], ' +
            '[aria-label*="Create a post" i], ' +
            '[aria-label*="创建帖子"], ' +
            '[aria-label*="写点什么"], ' +
            '[role="button"]:has-text("Write something"), ' +
            '[role="button"]:has-text("What\'s on your mind"), ' +
            '[role="button"]:has-text("写点什么")'
        );
        if (typeof selector?.first === "function") candidates.push(selector.first());
    }
    return candidates;
}

async function clickFacebookPostTextAtCandidatePosition(page, candidate) {
    if (typeof candidate?.boundingBox !== "function" || typeof page?.mouse?.click !== "function") {
        return false;
    }
    const box = await candidate.boundingBox().catch(() => null);
    if (!box || !Number.isFinite(box.x) || !Number.isFinite(box.y) ||
        !Number.isFinite(box.width) || !Number.isFinite(box.height) ||
        box.width <= 0 || box.height <= 0) {
        return false;
    }
    const x = box.x + box.width * FACEBOOK_COMPOSER_POSITION_CLICK_X_RATIO;
    const y = box.y + box.height * FACEBOOK_COMPOSER_POSITION_CLICK_Y_RATIO;
    await page.mouse.click(x, y, { delay: 50 });
    return true;
}

async function clickFacebookPostText(page, taskControl) {
    let lastClickError = null;
    for (let attempt = 1; attempt <= FACEBOOK_COMPOSER_TRIGGER_MAX_ATTEMPTS; attempt += 1) {
        await taskControl?.throwIfCancelled?.();
        await taskControl?.waitIfPaused?.("Open Facebook What's on your mind");
        if (await isFacebookHomeComposerOpen(page)) return true;

        let clicked = false;
        for (const candidate of getFacebookPostTextCandidates(page)) {
            if (!candidate || typeof candidate.count !== "function") continue;
            try {
                if (await candidate.count().catch(() => 0) === 0) continue;
                if (typeof candidate.isVisible === "function" && !(await candidate.isVisible().catch(() => false))) continue;
                try {
                    await candidate.click({ timeout: 5000 });
                } catch (error) {
                    const positionClicked = await clickFacebookPostTextAtCandidatePosition(page, candidate).catch(() => false);
                    if (!positionClicked) throw error;
                }
                clicked = true;
                break;
            } catch (error) {
                lastClickError = error;
            }
        }

        if (clicked && await waitForFacebookHomeComposer(page, taskControl)) return true;
        if (attempt < FACEBOOK_COMPOSER_TRIGGER_MAX_ATTEMPTS && typeof page?.waitForTimeout === "function") {
            console.log(`↻ Facebook What's on your mind did not open the composer; retry ${attempt + 1}/${FACEBOOK_COMPOSER_TRIGGER_MAX_ATTEMPTS}`);
            await page.waitForTimeout(FACEBOOK_COMPOSER_TRIGGER_RETRY_DELAY_MS);
        }
    }
    const suffix = lastClickError ? ` Last click error: ${lastClickError.message}` : "";
    throw new Error(`Facebook What's on your mind did not open the Create post window after ${FACEBOOK_COMPOSER_TRIGGER_MAX_ATTEMPTS} attempts.${suffix}`);
}

// [RULE: publish.group.home-composer-fallback]
async function navigateToFacebookPublishTarget(page, data, taskControl) {
    const targetUrl = resolveFacebookPublishTargetUrl(data);
    console.log("Opening in account window: " + targetUrl);
    const canUseHomeComposerFallback = isPersonalFacebookTarget(data) && containsVideoMedia(data.images);
    const openHomeComposerFallback = async (reason) => {
        console.log(`⚠️ Facebook /post/create ${reason}; falling back to the home-feed composer`);
        await runFacebookStepWithLeavePageRecovery(page, taskControl, "open Facebook home fallback", () => page.goto(
            FACEBOOK_HOME_URL,
            {
                waitUntil: "domcontentloaded",
                timeout: 60000,
            }
        ));
        return { targetUrl, facebookHomeComposerFallback: true };
    };
    try {
        await runFacebookStepWithLeavePageRecovery(page, taskControl, "open Facebook target", () => page.goto(
            targetUrl,
            {
                waitUntil: "domcontentloaded",
                timeout: 60000,
            }
        ));
        if (canUseHomeComposerFallback && targetUrl === FACEBOOK_HOME_URL) {
            return { targetUrl, facebookHomeComposerFallback: true };
        }
        if (canUseHomeComposerFallback && await isFacebookPostCreateUnavailable(page)) {
            return openHomeComposerFallback("is unavailable");
        }
        return { targetUrl, facebookHomeComposerFallback: false };
    } catch (error) {
        if (!canUseHomeComposerFallback) throw error;
        return openHomeComposerFallback("navigation failed");
    }
}

// [RULE: publish.group.leave-page-recovery]
async function clickKeepEditingIfLeavePageDialog(page) {
    try {
        const dialog = page.locator('[role="dialog"]:visible, [role="alertdialog"]:visible')
            .filter({ hasText: /Leave Page\?|You haven't finished your post yet/i })
            .last();
        if (await dialog.count().catch(() => 0) === 0 || !(await dialog.isVisible().catch(() => false))) return false;
        const keepEditing = dialog.getByRole('button', { name: /^Keep editing$/i }).first();
        if (await keepEditing.count().catch(() => 0) === 0 || !(await keepEditing.isVisible().catch(() => false))) return false;
        await keepEditing.click({ timeout: 5000 });
        await page.waitForTimeout(FACEBOOK_STEP_COOLDOWN_MS);
        return true;
    } catch (_) {
        return false;
    }
}

async function runFacebookStepWithLeavePageRecovery(page, taskControl, stepName, action) {
    let recovered = false;
    while (true) {
        try {
            return await action();
        } catch (error) {
            if (recovered || !(await clickKeepEditingIfLeavePageDialog(page))) throw error;
            recovered = true;
            console.log(`↩️ Facebook Leave Page dialog detected; clicked Keep editing and retrying ${stepName}.`);
            taskControl?.throwIfCancelled?.();
            await taskControl?.waitIfPaused?.(`Retry ${stepName} after Keep editing`);
        }
    }
}

function resolveFacebookMediaPaths(images) {
    return (Array.isArray(images) ? images : []).map(img => {
        if (path.isAbsolute(img)) return img;
        const inUploads = path.join(UPLOADS_DIR, img);
        return fs.existsSync(inUploads) ? inUploads : path.join(IMAGES_DIR, img);
    });
}

async function uploadFacebookMedia(page, dialog, filePaths, taskControl) {
    const dialogInput = dialog.locator('input[type="file"]').last();
    if (await dialogInput.count().catch(() => 0) === 0) {
        throw new Error("Cannot find Facebook media file input");
    }
    await dialogInput.setInputFiles(filePaths);
    await taskControl?.throwIfCancelled?.();
    await taskControl?.waitIfPaused?.("Group media upload");
    await waitForFacebookStepCooldown(page, taskControl, "Group media upload cooldown");
    if (/\/reels\/create(?:[/?#]|$)/i.test(String(page.url?.() || ""))) {
        throw new Error("Facebook redirected the media composer to /reels/create; refusing to continue");
    }
    return true;
}

async function enterFacebookCaption(page, dialog, data, expectedCaption) {
    const editor = await findFacebookCaptionEditor(dialog);
    if (!editor) {
        throw new Error("Cannot find Facebook caption editor");
    }
    await editor.click({ timeout: 5000 });
    await waitForFacebookStepCooldown(page, data.taskControl, "Caption editor cooldown");
    const captionText = String(data.message || "") || htmlToFacebookEditorText(data.messageHtml);
    if (!captionText) {
        throw new Error("Facebook caption is empty; refusing to continue");
    }
    if (typeof editor.fill !== "function") {
        throw new Error("Facebook caption editor does not support direct fill");
    }
    await editor.fill(captionText);
    await waitForFacebookStepCooldown(page, data.taskControl, "Group caption cooldown");
    if (!(await verifyFacebookMessageEntry(dialog, expectedCaption))) {
        throw new Error("Facebook caption was not entered; refusing to click Post");
    }
    await data.taskControl?.waitIfPaused?.("Group message entry");
    return true;
}

async function clickFacebookPost(dialog, expectedCaption) {
    const postButtonName = /^(Post|Publish|Share(?: now)?|发布(?:帖子)?|發布(?:貼文)?|發佈(?:貼文)?|发帖|發文)$/i;
    const postButton = dialog.getByRole("button", { name: postButtonName }).last();
    if (await postButton.count().catch(() => 0) === 0 || !(await postButton.isVisible().catch(() => false))) {
        throw new Error("Cannot find Facebook Post button");
    }
    const clickedTag = await clickPostAfterCaptionCheck(
        dialog,
        expectedCaption,
        [{ loc: postButton, tag: "post" }],
        { timeout: 10000 }
    );
    if (!clickedTag) throw new Error("Cannot click Facebook Post button");
    return clickedTag;
}

// [RULE: publish.group.legacy-sequence]
// Recoverable backup of the previous full Facebook publish flow. The active
// publisher must not call this function unless the flow is explicitly restored.
async function runLegacyFacebookPostSequence(data) {
    const page = data.page;
    const taskControl = data.taskControl;
    const hasVideo = containsVideoMedia(data.images);
    const hasFormatting = data.messageHtml && /<(b|i|strong|em|h1|h2|blockquote|ul|ol)\b/i.test(data.messageHtml);
    const expectedCaption = getExpectedFacebookCaptionText(data.message, hasFormatting ? data.messageHtml : '');
    const notifyStep = step => data.onFacebookPostStep?.(step);

    if (!isFacebookPostCreateUrl(page)) {
        notifyStep("click-post-text");
        await runFacebookStepWithLeavePageRecovery(page, taskControl, "click post text", () => clickFacebookPostText(page, taskControl));
        await waitForFacebookStepCooldown(page, taskControl, "Post text cooldown");
    }
    const dialog = await runFacebookStepWithLeavePageRecovery(page, taskControl, "open post composer", () => resolveFacebookComposer(page));
    await waitForFacebookStepCooldown(page, taskControl, "Composer cooldown");

    const filePaths = resolveFacebookMediaPaths(data.images);
    if (filePaths.length > 0) {
        notifyStep(hasVideo ? "upload-video" : "upload-media");
        await runFacebookStepWithLeavePageRecovery(page, taskControl, hasVideo ? "video upload" : "media upload", () => uploadFacebookMedia(page, dialog, filePaths, taskControl));
    }
    assertPersonalFacebookPostCreateUrl(page, data);

    if (expectedCaption) {
        notifyStep("caption");
        await runFacebookStepWithLeavePageRecovery(page, taskControl, "caption entry", () => enterFacebookCaption(page, dialog, data, expectedCaption));
    }

    await taskControl?.waitIfPaused?.("Group form entry");
    if (!data.autoPost || data.testMode === true || data.testMode === "true") {
        await waitForFacebookStepCooldown(page, taskControl, "Test mode cooldown");
        return { status: "ready_to_post" };
    }

    taskControl?.throwIfCancelled?.();
    await taskControl?.waitIfPaused?.("Group post step");
    taskControl?.throwIfCancelled?.();
    assertPersonalFacebookPostCreateUrl(page, data);
    notifyStep("post");
    await runFacebookStepWithLeavePageRecovery(page, taskControl, "Post", () => clickFacebookPost(dialog, expectedCaption));
    await waitForFacebookStepCooldown(page, taskControl, "Post cooldown");
    return { status: "posted" };
}

// [RULE: publish.group.upload-sequence]
// Active flow: open the Facebook composer, upload the selected media, enter and
// verify the caption, then click Post for live execution.
async function runFacebookPostSequence(data) {
    const page = data.page;
    const taskControl = data.taskControl;
    const hasVideo = containsVideoMedia(data.images);
    const hasFormatting = data.messageHtml && /<(b|i|strong|em|h1|h2|blockquote|ul|ol)\b/i.test(data.messageHtml);
    const expectedCaption = getExpectedFacebookCaptionText(data.message, hasFormatting ? data.messageHtml : '');
    const notifyStep = step => data.onFacebookPostStep?.(step);
    const filePaths = resolveFacebookMediaPaths(data.images);

    if (filePaths.length === 0) {
        throw new Error("Facebook upload flow requires at least one media file");
    }

    if (!isFacebookPostCreateUrl(page)) {
        notifyStep("click-post-text");
        await runFacebookStepWithLeavePageRecovery(page, taskControl, "click post text", () => clickFacebookPostText(page, taskControl));
        await waitForFacebookStepCooldown(page, taskControl, "Post text cooldown");
    }
    const dialog = await runFacebookStepWithLeavePageRecovery(page, taskControl, "open post composer", () => resolveFacebookComposer(page));
    await waitForFacebookStepCooldown(page, taskControl, "Composer cooldown");

    if (data.facebookHomeComposerFallback === true) {
        if (!hasVideo) {
            throw new Error("Facebook home composer fallback requires a video media file");
        }
        await runFacebookStepWithLeavePageRecovery(
            page,
            taskControl,
            "open Add to your post menu",
            () => clickFacebookMoreOptions(dialog, page, taskControl)
        );
        await runFacebookStepWithLeavePageRecovery(
            page,
            taskControl,
            "Get WhatsApp messages",
            () => clickGetWhatsAppMessagesBeforeVideoUpload(dialog, page, taskControl, { required: true })
        );

        notifyStep("caption");
        await runFacebookStepWithLeavePageRecovery(
            page,
            taskControl,
            "caption entry",
            () => enterFacebookCaption(page, dialog, data, expectedCaption)
        );

        notifyStep("upload-video");
        await runFacebookStepWithLeavePageRecovery(
            page,
            taskControl,
            "video upload",
            () => uploadFacebookMedia(page, dialog, filePaths, taskControl)
        );

        notifyStep("next");
        await runFacebookStepWithLeavePageRecovery(
            page,
            taskControl,
            "Next",
            () => clickFacebookNext(dialog, page, taskControl)
        );
        console.log("⏸️ Facebook home composer fallback reached Post settings; final Post click intentionally skipped");
        return { status: "ready_to_post", mediaType: "video", finalAction: "post_paused" };
    }

    if (hasVideo) {
        await runFacebookStepWithLeavePageRecovery(
            page,
            taskControl,
            "Get WhatsApp messages",
            () => clickGetWhatsAppMessagesBeforeVideoUpload(dialog, page, taskControl)
        );
    }

    notifyStep(hasVideo ? "upload-video" : "upload-media");
    await runFacebookStepWithLeavePageRecovery(
        page,
        taskControl,
        hasVideo ? "video upload" : "media upload",
        () => uploadFacebookMedia(page, dialog, filePaths, taskControl)
    );
    assertPersonalFacebookPostCreateUrl(page, data);

    if (expectedCaption) {
        notifyStep("caption");
        await runFacebookStepWithLeavePageRecovery(
            page,
            taskControl,
            "caption entry",
            () => enterFacebookCaption(page, dialog, data, expectedCaption)
        );
    }

    await taskControl?.waitIfPaused?.("Group form entry");
    if (!data.autoPost || data.testMode === true || data.testMode === "true") {
        await waitForFacebookStepCooldown(page, taskControl, "Test mode cooldown");
        return { status: "ready_to_post", mediaType: hasVideo ? "video" : "media" };
    }

    taskControl?.throwIfCancelled?.();
    await taskControl?.waitIfPaused?.("Group post step");
    taskControl?.throwIfCancelled?.();
    assertPersonalFacebookPostCreateUrl(page, data);
    notifyStep("post");
    await runFacebookStepWithLeavePageRecovery(
        page,
        taskControl,
        "Post",
        () => clickFacebookPost(dialog, expectedCaption)
    );
    await waitForFacebookStepCooldown(page, taskControl, "Post cooldown");
    return { status: "posted", mediaType: hasVideo ? "video" : "media" };
}

// [RULE: publish.schedule.facebook-home]
// Scheduled Facebook posts use the account Home/Page composer only. This flow
// intentionally does not reuse the Group URL flow or the legacy backup.
async function runScheduledFacebookHomeSequence(data) {
    const page = data.page;
    const taskControl = data.taskControl;
    const hasVideo = containsVideoMedia(data.images);
    const hasFormatting = data.messageHtml && /<(b|i|strong|em|h1|h2|blockquote|ul|ol)\b/i.test(data.messageHtml);
    const expectedCaption = getExpectedFacebookCaptionText(data.message, hasFormatting ? data.messageHtml : "");
    const notifyStep = step => data.onFacebookPostStep?.(step);
    const filePaths = resolveFacebookMediaPaths(data.images);

    if (filePaths.length === 0) {
        throw new Error("Scheduled Facebook Home/Page flow requires at least one media file");
    }

    notifyStep("click-post-text");
    await runFacebookStepWithLeavePageRecovery(
        page,
        taskControl,
        "click What's on your mind",
        () => clickFacebookPostText(page, taskControl)
    );
    await waitForFacebookStepCooldown(page, taskControl, "Scheduled Facebook composer cooldown");

    const dialog = await runFacebookStepWithLeavePageRecovery(
        page,
        taskControl,
        "open scheduled Facebook composer",
        () => resolveFacebookComposer(page)
    );
    await waitForFacebookStepCooldown(page, taskControl, "Scheduled Facebook composer ready");

    if (hasVideo) {
        await runFacebookStepWithLeavePageRecovery(
            page,
            taskControl,
            "open scheduled Facebook Add to your post menu",
            () => clickFacebookAddToYourPost(dialog, page, taskControl)
        );
        await runFacebookStepWithLeavePageRecovery(
            page,
            taskControl,
            "scheduled Facebook Get WhatsApp messages option",
            () => clickGetWhatsAppMessagesBeforeVideoUpload(dialog, page, taskControl, { required: true })
        );
    }

    notifyStep("caption");
    await runFacebookStepWithLeavePageRecovery(
        page,
        taskControl,
        "scheduled Facebook caption entry",
        () => enterFacebookCaption(page, dialog, data, expectedCaption)
    );

    notifyStep(hasVideo ? "upload-video" : "upload-media");
    await runFacebookStepWithLeavePageRecovery(
        page,
        taskControl,
        "scheduled Facebook media upload",
        () => uploadFacebookMedia(page, dialog, filePaths, taskControl)
    );

    await taskControl?.throwIfCancelled?.();
    await taskControl?.waitIfPaused?.("Scheduled Facebook action");
    if (!data.autoPost || data.testMode === true || data.testMode === "true") {
        await waitForFacebookStepCooldown(page, taskControl, "Scheduled Facebook test-mode cooldown");
        return { status: "ready_to_post", mediaType: hasVideo ? "video" : "media" };
    }

    if (!(await verifyFacebookMessageEntry(dialog, expectedCaption))) {
        throw new Error("Facebook caption was not entered; refusing to click Post or Next");
    }

    const action = await waitForScheduledFacebookAction(dialog, page, taskControl);
    if (action.name === "Post") {
        notifyStep("post");
        await runFacebookStepWithLeavePageRecovery(
            page,
            taskControl,
            "scheduled Facebook Post",
            () => clickScheduledFacebookControl(page, action.locator, "Post")
        );
        await waitForFacebookStepCooldown(page, taskControl, "Scheduled Facebook Post cooldown");
        return { status: "posted", mediaType: hasVideo ? "video" : "media", finalAction: "post" };
    }

    notifyStep("next");
    await runFacebookStepWithLeavePageRecovery(
        page,
        taskControl,
        "scheduled Facebook Next",
        () => clickScheduledFacebookControl(page, action.locator, "Next")
    );
    await waitForFacebookStepCooldown(page, taskControl, "Scheduled Facebook Next cooldown");

    const editReelDialog = await waitForScheduledFacebookStage(page, "Edit reel", taskControl);
    const editReelNext = await findScheduledFacebookButton(editReelDialog, "Next");
    if (!editReelNext) throw new Error("Cannot find Facebook Next button in Edit reel");
    notifyStep("next");
    await runFacebookStepWithLeavePageRecovery(
        page,
        taskControl,
        "scheduled Facebook Edit reel Next",
        () => clickScheduledFacebookControl(page, editReelNext, "Next")
    );
    await waitForFacebookStepCooldown(page, taskControl, "Scheduled Facebook Edit reel Next cooldown");

    const settingsDialog = await waitForScheduledFacebookStage(page, "Reel settings", taskControl);
    const finalPost = await findScheduledFacebookButton(settingsDialog, "Post");
    if (!finalPost) throw new Error("Cannot find Facebook Post button in Reel settings");
    notifyStep("post");
    await runFacebookStepWithLeavePageRecovery(
        page,
        taskControl,
        "scheduled Facebook Reel settings Post",
        () => clickScheduledFacebookControl(page, finalPost, "Post")
    );
    await waitForFacebookStepCooldown(page, taskControl, "Scheduled Facebook final Post cooldown");
    return { status: "posted", mediaType: hasVideo ? "video" : "media", finalAction: "next-next-post" };
}

// [RULE: publish.schedule.facebook-home]
async function postToFacebookScheduledHome(data) {
    const suppliedPage = data.page && !data.page.isClosed?.() ? data.page : null;
    if (!suppliedPage) {
        throw Object.assign(new Error("A configured account window is required for scheduled Facebook Home/Page publishing."), {
            code: "ACCOUNT_WINDOW_REQUIRED",
        });
    }
    const page = suppliedPage;
    data.taskControl?.registerPage?.(page, { closeOnStop: false });

    try {
        data.taskControl?.throwIfCancelled?.();
        await data.taskControl?.waitIfPaused?.("Scheduled Facebook Account Window preparation");
        await runFacebookStepWithLeavePageRecovery(page, data.taskControl, "open Facebook home", () => page.goto(
            FACEBOOK_HOME_URL,
            { waitUntil: "domcontentloaded", timeout: 60000 }
        ));
        await waitForFacebookStepCooldown(page, data.taskControl, "Scheduled Facebook home cooldown");

        if (await page.locator("#email").isVisible().catch(() => false)) {
            return { status: "not_logged_in" };
        }

        const unavailable = await page.getByText("This content isn't available").count().catch(() => 0);
        if (unavailable > 0) return { status: "facebook_unavailable" };

        const checkpoint = await page.getByText(
            /confirm your identity|unusual activity|identity verification|check your account/i
        ).count().catch(() => 0);
        if (checkpoint > 0) return { status: "checkpoint" };

        return await runScheduledFacebookHomeSequence(data);
    } finally {
        data.taskControl?.unregisterPage?.(page);
    }
}

async function captureGroupPostPermalink(page, groupUrl, taskControl) {
    const myPostedContentUrl = buildGroupMyPostedContentUrl(groupUrl);
    if (!myPostedContentUrl) return '';
    try {
        taskControl?.throwIfCancelled?.();
        await taskControl?.waitIfPaused?.('Group permalink capture');
        console.log('🔗 Opening Group My Posted Content to capture the published permalink');
        await page.goto(myPostedContentUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
        await page.waitForTimeout(5000);

        let clicked = false;
        for (let scrollAttempt = 0; scrollAttempt < 8 && !clicked; scrollAttempt++) {
            const candidates = [
                page.getByRole('button', { name: /^View in group$/i }).first(),
                page.locator('[role="button"]:visible').filter({ hasText: /^View in group$/i }).first(),
                page.locator('a:visible').filter({ hasText: /^View in group$/i }).first(),
                page.getByText(/^View in group$/i).first(),
            ];
            for (const candidate of candidates) {
                if (await candidate.count().catch(() => 0) === 0 || !(await candidate.isVisible().catch(() => false))) continue;
                try {
                    const urlChange = page.waitForURL(url => isFacebookGroupPostPermalink(url), { timeout: 15000 }).catch(() => null);
                    await candidate.click({ timeout: 10000 });
                    await urlChange;
                    clicked = true;
                    break;
                } catch (_) {}
            }
            if (!clicked) {
                await page.evaluate(() => window.scrollBy(0, Math.max(500, Math.round(window.innerHeight * 0.8)))).catch(() => {});
                await page.waitForTimeout(1000);
            }
        }
        if (!clicked) {
            console.log('⚠️ Could not find the first "View in group" control');
            return '';
        }

        const deadline = Date.now() + 15000;
        while (Date.now() < deadline) {
            taskControl?.throwIfCancelled?.();
            const currentUrl = page.url();
            if (isFacebookGroupPostPermalink(currentUrl)) return currentUrl.slice(0, 2000);
            await page.waitForTimeout(500);
        }
        console.log('⚠️ Facebook did not expose a valid Group post permalink after opening "View in group"');
        return '';
    } catch (error) {
        if (taskControl?.isCancelled?.()) throw error;
        console.log('⚠️ Group permalink capture failed:', error.message);
        return '';
    }
}


// [RULE: publish.group]
async function postToFacebookGroup(data) {
    const suppliedPage = data.page && !data.page.isClosed?.() ? data.page : null;
    if (!suppliedPage) {
        throw Object.assign(new Error("A configured account window is required for Group publishing."), {
            code: "ACCOUNT_WINDOW_REQUIRED",
        });
    }
    const page = suppliedPage;
    const ownsPage = false;
    data.taskControl?.registerPage?.(page, { closeOnStop: false });

    try {
        data.taskControl?.throwIfCancelled?.();
        await data.taskControl?.waitIfPaused?.("Group task page preparation");
        const { targetUrl, facebookHomeComposerFallback } = await navigateToFacebookPublishTarget(page, data, data.taskControl);

        await waitForFacebookStepCooldown(page, data.taskControl, "Facebook target cooldown");

        /**
         * Login 检查
         */
        if (
            await page
                .locator("#email")
                .isVisible()
                .catch(() => false)
        ) {
            return {
                status: "not_logged_in",
            };
        }

        data.taskControl?.throwIfCancelled?.();

        /**
         * Group 是否不可用
         */
        const unavailable =
            await page
                .getByText(
                    "This content isn't available"
                )
                .count()
                .catch(() => 0);

        if (unavailable > 0) {
            return {
                status: "group_unavailable",
            };
        }

        console.log(
            "✅ Account window page opened"
        );

        /**
         * 🚨 风控检测：要求身份验证 → 立刻放弃，保护账号
         */
        const checkpoint = await page.getByText(
            /confirm your identity|unusual activity|identity verification|check your account/i
        ).count().catch(() => 0);
        if (checkpoint > 0) {
            console.log("🚨 CHECKPOINT detected — FB 要求身份验证，本次放弃，保护账号！");
            return { status: "checkpoint" };
        }


        console.log("🪜 Facebook upload flow: Account Window ready; running active composer sequence");
        const sequenceResult = await runFacebookPostSequence(
            facebookHomeComposerFallback ? { ...data, facebookHomeComposerFallback: true } : data
        );
        if (!['posted', 'ready_to_post'].includes(sequenceResult.status)) {
            throw new Error("Facebook publishing flow returned an unexpected result");
        }
        console.log(sequenceResult.status === 'posted'
            ? "✅ Facebook post completed"
            : "✅ Facebook media and caption are ready; Test Mode prevented the final Post action");
        return sequenceResult;

    } catch (error) {
        console.log(
            "❌ Error:",
            error.message
        );

        throw error;

    } finally {
        data.taskControl?.unregisterPage?.(page);
        // The page belongs to the configured account window and must remain open.
    }
}

module.exports = {
    clickFirstAvailableButton,
    clickFacebookMoreOptions,
    clickFacebookNext,
    clickPostAfterCaptionCheck,
    clickGetWhatsAppMessagesBeforeVideoUpload,
    clickFacebookPostText,
    clickKeepEditingIfLeavePageDialog,
    containsVideoMedia,
    enterFacebookCaption,
    focusFacebookMessageEditor,
    getExpectedFacebookCaptionText,
    resolveFacebookComposer,
    isFacebookPostCreateUrl,
    isPersonalFacebookTarget,
    isFacebookPostCreateUnavailable,
    navigateToFacebookPublishTarget,
    resolveFacebookPublishTargetUrl,
    runLegacyFacebookPostSequence,
    runFacebookPostSequence,
    runScheduledFacebookHomeSequence,
    runFacebookStepWithLeavePageRecovery,
    uploadFacebookMedia,
    verifyFacebookMessageEntry,
    clickScheduledFacebookControl,
    postToFacebookScheduledHome,
    postToFacebookGroup,
};
