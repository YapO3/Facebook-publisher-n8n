const path = require("path");
const fs = require("fs");
const { UPLOADS_DIR, IMAGES_DIR } = require("./config");
// 引入拆分出来的表单操作库
const { scrollFormPanel, setField, selectOption, setPromote, fillLocation } = require("./fb-form");

function groupId(group) {
    return String(group && (group.gid || group.url || group.id || "")).match(/\d{5,}/)?.[0] || "";
}

const MARKETPLACE_URL = "https://www.facebook.com/marketplace/?ref=bookmark";
const MARKETPLACE_PROFILE_BLOCKED_RE = /pages\s+can(?:not|'t)\s+use\s+marketplace|switching\s+to\s+your\s+personal\s+profile\s+to\s+continue/i;
const MARKETPLACE_CREATE_PAGE_RE = /^\s*create\s+page\s*$/i;

function cleanProfileText(value) {
    return String(value || "").replace(/\s+/g, " ").trim();
}

function normaliseProfileName(value) {
    return cleanProfileText(value).normalize("NFKC").toLowerCase();
}

function isMarketplaceProfileBlocked(bodyText) {
    return MARKETPLACE_PROFILE_BLOCKED_RE.test(String(bodyText || ""));
}

function profileNameMatchesTarget(name, targetNames) {
    const normalisedName = normaliseProfileName(name);
    return (Array.isArray(targetNames) ? targetNames : [targetNames])
        .map(normaliseProfileName)
        .filter(Boolean)
        .some(target => target === normalisedName);
}

function decideMarketplaceProfileAction({ bodyText = "", createPageVisible = false, profiles = [], targetNames = [] } = {}) {
    if (createPageVisible || profiles.some(profile => MARKETPLACE_CREATE_PAGE_RE.test(cleanProfileText(profile?.name)))) {
        return { action: "abort", code: "MARKETPLACE_CREATE_PAGE_VISIBLE" };
    }
    if (!isMarketplaceProfileBlocked(bodyText)) return { action: "continue" };
    if (!Array.isArray(profiles) || !profiles.length) return { action: "open-profile-picker" };

    const available = profiles.filter(profile => profile && !profile.selected && !MARKETPLACE_CREATE_PAGE_RE.test(cleanProfileText(profile.name)));
    const selected = available.find(profile => profileNameMatchesTarget(profile.name, targetNames)) || available[0];
    if (!selected) return { action: "abort", code: "MARKETPLACE_PROFILE_NOT_FOUND" };
    return { action: "switch-profile", profile: selected };
}

async function readMarketplaceProfileState(page) {
    const bodyText = await page.locator("body").innerText({ timeout: 2500 }).catch(() => "");
    const createPageVisible = await page.getByText(MARKETPLACE_CREATE_PAGE_RE).last().isVisible().catch(() => false);
    const profiles = await page.evaluate(() => {
        const normalize = value => String(value || "").replace(/\s+/g, " ").trim();
        const visible = element => {
            if (!element || !element.isConnected) return false;
            const style = window.getComputedStyle(element);
            const rect = element.getBoundingClientRect();
            return style.visibility !== "hidden" && style.display !== "none" && rect.width > 0 && rect.height > 0;
        };
        const pickerHeading = [...document.querySelectorAll("*")]
            .find(element => visible(element) && normalize(element.innerText) === "Select profile");
        if (!pickerHeading) return [];
        const excluded = /^(select profile|see all profiles|see all pages|create page|back|notifications|settings|log out)$/i;
        const rows = [];
        const candidates = [...document.querySelectorAll('[role="button"], [role="menuitem"], [role="option"], li, a')]
            .filter(visible);
        for (const candidate of candidates) {
            const lines = String(candidate.innerText || "")
                .split(/\r?\n/)
                .map(normalize)
                .filter(Boolean);
            if (!lines.length || lines.length > 4) continue;
            const name = lines.find(line => !excluded.test(line) && !/notifications?$/i.test(line));
            if (!name || name.length < 2 || name.length > 100 || excluded.test(name)) continue;
            if (lines.length > 1 && !lines.some(line => /notifications?/i.test(line)) && !candidate.querySelector("img")) continue;
            const selected = ["aria-selected", "aria-checked", "data-selected", "data-checked"]
                .some(attribute => String(candidate.getAttribute(attribute) || "").toLowerCase() === "true")
                || Boolean(candidate.querySelector('[aria-label*="selected" i], [aria-label*="current" i], [data-selected="true"], [data-checked="true"]'));
            if (!rows.some(row => row.name.toLowerCase() === name.toLowerCase())) rows.push({ name, selected });
        }
        return rows;
    }).catch(() => []);
    return { bodyText, createPageVisible, profiles };
}

async function clickMarketplaceProfileMenu(page) {
    const candidates = [
        page.locator('div[role="button"][aria-label="Your profile"]:visible').first(),
        page.locator('div[role="button"][aria-label="账户"]:visible').first(),
        page.locator('[role="banner"] div[role="button"]:visible').last(),
        page.locator('[role="banner"] [role="button"]:visible').last(),
    ];
    for (const candidate of candidates) {
        if (await candidate.count().catch(() => 0) === 0 || !await candidate.isVisible().catch(() => false)) continue;
        try {
            await candidate.click({ timeout: 5000 });
            await page.waitForTimeout(800);
            return true;
        } catch (_) {}
    }
    return false;
}

async function clickMarketplaceProfilePicker(page) {
    const candidates = [
        page.getByRole("button", { name: /^See all profiles$/i }).last(),
        page.getByText(/^See all profiles$/i).last(),
        page.locator('[role="menuitem"]:visible').filter({ hasText: /^See all profiles$/i }).last(),
    ];
    for (const candidate of candidates) {
        if (await candidate.count().catch(() => 0) === 0 || !await candidate.isVisible().catch(() => false)) continue;
        try {
            await candidate.click({ timeout: 5000 });
            await page.waitForTimeout(800);
            return true;
        } catch (_) {}
    }
    return false;
}

async function clickMarketplaceProfile(page, profileName) {
    const escaped = String(profileName || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const candidates = [
        page.getByText(new RegExp(`^\\s*${escaped}\\s*$`, "i")).last(),
        page.locator('[role="button"]:visible').filter({ hasText: new RegExp(`^\\s*${escaped}\\s*$`, "i") }).last(),
        page.locator('[role="menuitem"]:visible').filter({ hasText: new RegExp(`^\\s*${escaped}\\s*$`, "i") }).last(),
    ];
    for (const candidate of candidates) {
        if (await candidate.count().catch(() => 0) === 0 || !await candidate.isVisible().catch(() => false)) continue;
        try {
            await candidate.click({ timeout: 10000 });
            return true;
        } catch (_) {}
    }
    return false;
}

function marketplaceProfileError(code, message) {
    return Object.assign(new Error(message), { code });
}

async function ensureMarketplacePersonalProfile(page, p = {}) {
    const initialState = await readMarketplaceProfileState(page);
    let decision = decideMarketplaceProfileAction({ ...initialState, targetNames: [p.expectedAccount?.fbName, p.account?.fbName, p.accountName] });
    if (decision.action === "continue") return { switched: false };
    if (decision.action === "abort") {
        throw marketplaceProfileError(decision.code, "Marketplace stopped because Facebook showed Create Page in the profile picker.");
    }

    p.taskControl?.throwIfCancelled?.();
    await p.taskControl?.waitIfPaused?.("Marketplace personal profile selection");
    if (decision.action === "open-profile-picker") {
        if (!await clickMarketplaceProfileMenu(page)) {
            throw marketplaceProfileError("MARKETPLACE_PROFILE_MENU_UNAVAILABLE", "Marketplace is blocked by a Page profile, but the Facebook profile menu could not be opened.");
        }
        if (!await clickMarketplaceProfilePicker(page)) {
            throw marketplaceProfileError("MARKETPLACE_PROFILE_PICKER_UNAVAILABLE", "Marketplace is blocked by a Page profile, but See all profiles could not be opened.");
        }
        const pickerState = await readMarketplaceProfileState(page);
        decision = decideMarketplaceProfileAction({ ...pickerState, bodyText: initialState.bodyText, targetNames: [p.expectedAccount?.fbName, p.account?.fbName, p.accountName] });
    }
    if (decision.action === "abort") {
        throw marketplaceProfileError(decision.code, "Marketplace stopped because Facebook showed Create Page in the profile picker.");
    }
    if (decision.action !== "switch-profile" || !decision.profile?.name) {
        throw marketplaceProfileError("MARKETPLACE_PROFILE_NOT_FOUND", "Marketplace is blocked and no unselected personal profile was available.");
    }
    if (!await clickMarketplaceProfile(page, decision.profile.name)) {
        throw marketplaceProfileError("MARKETPLACE_PROFILE_SWITCH_FAILED", `Could not select the Facebook profile "${decision.profile.name}" for Marketplace.`);
    }
    await page.waitForTimeout(3500);
    let finalState = await readMarketplaceProfileState(page);
    if (isMarketplaceProfileBlocked(finalState.bodyText)) {
        await page.goto(MARKETPLACE_URL, { waitUntil: "domcontentloaded", timeout: 60000 });
        await page.waitForTimeout(2500);
        finalState = await readMarketplaceProfileState(page);
    }
    if (isMarketplaceProfileBlocked(finalState.bodyText)) {
        throw marketplaceProfileError("MARKETPLACE_PROFILE_SWITCH_FAILED", "Facebook remained on the Page-only Marketplace screen after switching profiles.");
    }
    return { switched: true, profile: decision.profile.name };
}

function normalizeMarketplaceInput(input = {}) {
    const listingType = String(input.listingType || "vehicle").trim().toLowerCase() === "item" ? "item" : "vehicle";
    const make = String(input.make ?? "").trim() || String(input.brand ?? "").trim();
    return {
        ...input,
        listingType,
        make,
        vehicleType: listingType === "vehicle" ? String(input.vehicleType || "Motorcycle").trim() : "",
        description: String(input.description || input.message || "").trim(),
    };
}

function marketplaceMissingFields(input = {}) {
    const p = normalizeMarketplaceInput(input);
    const missing = [];
    const hasValue = value => value !== undefined && value !== null && String(value).trim() !== "";

    if (!Array.isArray(p.images) || !p.images.length) missing.push("image");
    if (!hasValue(p.location)) missing.push("location");
    if (!hasValue(p.price) || Number.isNaN(Number(p.price)) || Number(p.price) < 0) missing.push("price");
    if (!hasValue(p.description)) missing.push("description");

    if (p.listingType === "vehicle") {
        if (!hasValue(p.vehicleType)) missing.push("vehicle type");
        if (!hasValue(p.year)) missing.push("year");
        if (!hasValue(p.make)) missing.push("make");
        if (!hasValue(p.model)) missing.push("model");
        if (String(p.vehicleType).toLowerCase() === "motorcycle") {
            const mileage = Number(p.mileage);
            if (!hasValue(p.mileage) || !Number.isFinite(mileage) || mileage < 300) missing.push("mileage");
            const allowedFuelTypes = ["diesel", "electric", "gasoline", "flex", "hybrid", "petrol", "plug-in hybrid", "other"];
            const allowedTransmissions = ["manual transmission", "automatic transmission"];
            if (!allowedFuelTypes.includes(String(p.fuelType || "").trim().toLowerCase())) missing.push("fuel type");
            if (!allowedTransmissions.includes(String(p.transmission || "").trim().toLowerCase())) missing.push("transmission");
        }
    }
    return missing;
}

async function selectMarketplaceGroups(page, groups) {
    const selected = Array.isArray(groups) ? groups.filter(group => group && (group.name || group.url)) : [];
    // Marketplace itself is the required destination; cross-posting to groups is optional.
    if (!selected.length) return { ok: true, missing: [], optional: true, selected: 0 };

    const missing = [];
    for (const group of selected) {
        const name = String(group.name || "").trim().toLowerCase();
        const gid = groupId(group);
        const clicked = await page.evaluate(({ name, gid }) => {
            const normalize = value => String(value || "").replace(/\s+/g, " ").trim().toLowerCase();
            const nodes = [...document.querySelectorAll('input[type="checkbox"], [role="checkbox"]')];
            const matches = node => {
                const parent = node.closest('label,[role="listitem"],[role="option"],div') || node.parentElement;
                const text = normalize((node.getAttribute('aria-label') || '') + ' ' + (parent?.innerText || ''));
                return (gid && text.includes(gid)) || (name && text.includes(name));
            };
            const checkbox = nodes.find(matches);
            if (checkbox) {
                const checked = checkbox.checked === true || checkbox.getAttribute('aria-checked') === 'true';
                if (!checked) checkbox.click();
                return true;
            }
            const textNode = [...document.querySelectorAll('label,span,div')].find(element => {
                const text = normalize(element.innerText);
                return text === name || (gid && text.includes(gid));
            });
            if (textNode) {
                const clickable = textNode.closest('label,[role="checkbox"],[role="button"]') || textNode;
                clickable.click();
                return true;
            }
            return false;
        }, { name, gid });
        if (!clicked) missing.push(group.name || gid || group.url);
    }
    return { ok: missing.length === 0, missing };
}

async function clickMarketplacePublish(page) {
    const publishName = /^(Publish|Post|Share(?: now)?|发布(?:商品|帖子)?|發布(?:商品|貼文)?|發佈(?:商品|貼文)?|分享)$/i;
    const candidates = [
        page.getByRole("button", { name: publishName }).last(),
        page.locator('button:visible').filter({ hasText: publishName }).last(),
        page.locator('[role="button"]:visible').filter({ hasText: publishName }).last(),
    ];

    for (const candidate of candidates) {
        if (await candidate.count().catch(() => 0) === 0) continue;
        if (!await candidate.isVisible().catch(() => false)) continue;
        if (await candidate.isEnabled().catch(() => true) === false) continue;
        await candidate.scrollIntoViewIfNeeded().catch(() => {});
        await candidate.click({ timeout: 15000 });
        return;
    }

    throw new Error("Cannot find Marketplace Publish button");
}

async function throwIfMarketplaceLimitReached(page) {
    const text = await page.locator('body').innerText().catch(() => '');
    if (!/\blimit reached\b/i.test(text)) return;
    const error = new Error('Marketplace limit reached: this Facebook account cannot create new listings at the moment.');
    error.code = 'MARKETPLACE_LIMIT_REACHED';
    console.log('⛔ Marketplace limit reached — ending this account task');
    throw error;
}

// [RULE: publish.marketplace]
async function postToMarketplace(p, page) {
    if (!page || page.isClosed?.()) {
        throw Object.assign(new Error("A configured account window is required for Marketplace publishing."), {
            code: "ACCOUNT_WINDOW_REQUIRED",
        });
    }
    try {
        const expectedAccount = p.expectedAccount;
        p = { ...p, ...normalizeMarketplaceInput(p) };
        if (expectedAccount) {
            Object.defineProperty(p, "expectedAccount", {
                value: expectedAccount,
                enumerable: false,
                configurable: true,
            });
        }
        const missingFields = marketplaceMissingFields(p);
        if (missingFields.length) {
            throw new Error(`Marketplace listing is incomplete: ${missingFields.join(", ")}`);
        }
        p.taskControl?.throwIfCancelled?.();
        console.log("⏳ Opening Marketplace...");
        await page.goto(MARKETPLACE_URL, { waitUntil: "domcontentloaded", timeout: 60000 });
        await page.waitForTimeout(3000);
        await ensureMarketplacePersonalProfile(page, p);
        await throwIfMarketplaceLimitReached(page);
        p.taskControl?.throwIfCancelled?.();
        await p.taskControl?.waitIfPaused?.("Marketplace navigation");

        let createBtn = null;
        try { createBtn = await page.waitForSelector('text="Create new listing"', { timeout: 10000 }); } catch (e) {}
        if (createBtn) await createBtn.click();
        else await page.goto("https://www.facebook.com/marketplace/create/", { waitUntil: "domcontentloaded", timeout: 60000 });
        await page.waitForTimeout(2500);
        await throwIfMarketplaceLimitReached(page);
        await p.taskControl?.waitIfPaused?.("listing type page");

        // Marketplace defaults to vehicles; keep Item for sale only when explicitly selected.
        const listingType = p.listingType;
        const typeText = listingType === "vehicle" ? "Vehicle for sale" : "Item for sale";
        await page.click(`text="${typeText}"`, { timeout: 15000 });
        await page.waitForTimeout(3000);
        await throwIfMarketplaceLimitReached(page);
        await p.taskControl?.waitIfPaused?.("listing type selection");

        await scrollFormPanel(page);
        const isMoto = listingType === "vehicle" && p.vehicleType.toLowerCase() === "motorcycle";

        const selectRequiredOption = async (label, value) => {
            const selected = await selectOption(page, label, value);
            if (!selected) throw new Error(`Could not select Marketplace ${label}: ${value || '(empty)'}`);
        };

        if (listingType === "vehicle") {
            await selectRequiredOption("Vehicle type", p.vehicleType);
            await p.taskControl?.waitIfPaused?.("vehicle type selection");
        }

        // 图片上传 (保留在此处，因为涉及特定的 filechooser 逻辑)
        if (p.images && p.images.length) {
            const paths = p.images.map(img => path.isAbsolute(img) ? img : (fs.existsSync(path.join(UPLOADS_DIR, img)) ? path.join(UPLOADS_DIR, img) : path.join(IMAGES_DIR, img)));
            let ok = false;
            try {
                const [chooser] = await Promise.all([ page.waitForEvent("filechooser", { timeout: 10000 }), page.click('text="Add photos"', { timeout: 10000 }) ]);
                await chooser.setFiles(paths); ok = true;
            } catch (e) {
                for (const inp of await page.$$('input[type="file"]')) { try { await inp.setInputFiles(paths); ok = true; break; } catch (e2) {} }
            }
            if (ok) await page.waitForTimeout(3000 + 1500 * Math.min(p.images.length, 20));
        }

        p.taskControl?.throwIfCancelled?.();
        await p.taskControl?.waitIfPaused?.("Marketplace media upload");
        await fillLocation(page, p.location);
        await p.taskControl?.waitIfPaused?.("location entry");
        if (listingType === "vehicle") {
            await selectRequiredOption("Year", p.year);
            await p.taskControl?.waitIfPaused?.("year selection");
        }
        
        await setField(page, "Make", p.make, true);
        await p.taskControl?.waitIfPaused?.("make entry");
        await setField(page, "Model", p.model, true);
        await p.taskControl?.waitIfPaused?.("model entry");
        if (isMoto) { await scrollFormPanel(page); await setField(page, "Mileage", p.mileage); }
        await p.taskControl?.waitIfPaused?.("mileage entry");
        
        const priceSafe = (parseFloat(p.price) >= 0) ? p.price : '';
        await setField(page, "Price", priceSafe);
        await p.taskControl?.waitIfPaused?.("price entry");
        
        if (isMoto) {
            await selectRequiredOption("Fuel type", p.fuelType);
            await p.taskControl?.waitIfPaused?.("fuel type selection");
            await selectRequiredOption("Transmission", p.transmission);
            await p.taskControl?.waitIfPaused?.("transmission selection");
        }
        
        await setField(page, "Description", p.description, false, {
            mode: p.inputMode,
            pasteController: p.pasteController,
            taskControl: p.taskControl,
        });
        await p.taskControl?.waitIfPaused?.("description entry");
        await setPromote(page, p.promote);

        await page.waitForTimeout(1500);
        p.taskControl?.throwIfCancelled?.();
        await p.taskControl?.waitIfPaused?.("Marketplace form entry");
        try {
            await page.click('div[role="button"]:has-text("Next"), button:has-text("Next")', { timeout: 15000 });
            await page.waitForTimeout(3000);
        } catch (e) {
            return { status: "error", error: "Facebook did not open the group selection step: " + e.message };
        }

        p.taskControl?.throwIfCancelled?.();
        await p.taskControl?.waitIfPaused?.("Marketplace audience step");
        await throwIfMarketplaceLimitReached(page);
        const groupResult = await selectMarketplaceGroups(page, p.groups);
        if (!groupResult.ok) {
            return { status: "error", error: "Could not select Facebook groups: " + groupResult.missing.join(", ") };
        }
        if (groupResult.optional) console.log("ℹ️ No Marketplace groups selected — continuing with Marketplace only");

        p.taskControl?.throwIfCancelled?.();
        if (p.dryRun) return { status: "ready_to_post" };

        await page.waitForTimeout(1000);
        p.taskControl?.throwIfCancelled?.();
        await throwIfMarketplaceLimitReached(page);
        console.log("🚀 Clicking Marketplace Publish...");
        await clickMarketplacePublish(page);
        await page.waitForTimeout(2500);
        
        /* ==========================================================
           🌟 RESERVED SPACE — Marketplace 批量连发（未来扩建位）
           ----------------------------------------------------------
           前端今天就已经在传 p.waitSec，将来支持多 listing 队列时，
           只需把主流程包进循环，UI 零改动：

             for (let i = 0; i < listings.length; i++) {
                 ... 当前的填表 + 发布流程 ...
                 if (i < listings.length - 1) {
                     const wait = Math.max(10, parseInt(p.waitSec, 10) || 10);
                     console.log(`⏳ Waiting ${wait}s before next listing...`);
                     await new Promise(r => setTimeout(r, wait * 1000));
                 }
             }
           ========================================================== */
           
        return { status: "posted" };
    } catch (e) {
        return { status: "error", code: e.code || '', error: e.message };
    }
}
module.exports = {
    postToMarketplace,
    normalizeMarketplaceInput,
    marketplaceMissingFields,
    decideMarketplaceProfileAction,
    ensureMarketplacePersonalProfile,
};
