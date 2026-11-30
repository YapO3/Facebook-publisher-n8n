// === src/browser.js（完整最终版） ===
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");   // 全文件唯一声明
const { PROFILE_DIR, PORT} = require("./config");

let context = null;
let launchPromise = null;
let primaryFacebookPage = null;

function cleanProfileLocks() {
    for (const f of ["SingletonLock", "SingletonCookie", "SingletonSocket"]) {
        try { fs.rmSync(path.join(PROFILE_DIR, f), { force: true }); } catch (e) {}
    }
}

function profileLockFiles() {
    return ["SingletonLock", "SingletonCookie", "SingletonSocket"]
        .map(name => path.join(PROFILE_DIR, name))
        .filter(filePath => {
            try { return fs.existsSync(filePath); } catch (e) { return false; }
        });
}

function profileUnavailableError() {
    const error = new Error("Facebook browser could not start because the persistent profile is already in use or unavailable. Close the existing FB Publisher SnapPost Ver browser, run stop.bat, then start the server again.");
    error.code = "BROWSER_PROFILE_UNAVAILABLE";
    return error;
}

process.on("SIGINT", async () => { try { if (context) await context.close(); } catch (e) {} process.exit(0); });

/* 🌟 只查“本实例 profile”的残留浏览器（多实例互不干扰） */
function getOrphanPids() {
    try {
        const prof = path.resolve(PROFILE_DIR).replace(/'/g, "''");
        const ps = 'Get-CimInstance Win32_Process -ErrorAction Stop | Where-Object { $_.ExecutablePath -like \'*ms-playwright*\' -and $_.CommandLine -like \'*' + prof + '*\' } | Sort-Object CreationDate | ForEach-Object { $_.ProcessId }';
        const out = execSync('powershell -NoProfile -Command "' + ps + '"',
            { windowsHide: true, timeout: 15000, stdio: ["ignore", "pipe", "pipe"] }).toString().trim();
        if (!out) return [];
        const pids = out.split(/\s+/).map(Number).filter(n => !isNaN(n));
        return pids;
    } catch (e) { return null; }
}

/* 🌟 计数保护：≥2 才杀（杀旧留新），只有 1 个绝不杀 */
function killOrphanBrowsers() {
    const pids = getOrphanPids();
    const locks = profileLockFiles();
    if (pids === null) {
        console.log(`⚠️ 无法检查 profile 正在使用的浏览器（Windows 拒绝进程查询）；${locks.length ? "检测到 profile lock，" : "为安全起见，"}不清理 lock。`);
        return false;
    }
    if (pids.length === 1) {
        console.log("⚠️ 有 1 个浏览器正在占用 profile（按规则不自动杀）。");
        console.log("👉 请手动关闭它，或双击 stop.bat 后重试。");
        return false;
    }
    if (pids.length === 0 && locks.length) {
        console.log("⚠️ profile 仍有 lock 文件，无法确认是否安全清理；请先关闭相关浏览器，或双击 stop.bat 后重试。");
        return false;
    }
    if (pids.length >= 2) {
        const toKill = pids.slice(0, -1);
        for (const pid of toKill) {
            try { execSync(`taskkill /PID ${pid} /F`, { windowsHide: true }); } catch (e) {}
        }
        console.log(`🧹 检测到 ${pids.length} 个残留浏览器，已清理较旧的 ${toKill.length} 个`);
    } else {
        console.log(`ℹ️ 检测到 ${pids.length} 个浏览器，不执行查杀`);
    }
    return true;
}

/* 🌟 优雅关闭浏览器 */
async function closeBrowser() {
    try { if (context) await context.close(); } catch (e) {}
    context = null;
    primaryFacebookPage = null;
}

// [RULE: browser.profile]
async function launchBrowser() {
    if (context) return context;
    if (!killOrphanBrowsers()) throw profileUnavailableError();
    cleanProfileLocks();
    for (let attempt = 1; attempt <= 3; attempt++) {
        try {
            console.log("⏳ Launching browser...");
            context = await chromium.launchPersistentContext(PROFILE_DIR, {
                headless: false, viewport: null, locale: "en-US",
                args: ["--disable-blink-features=AutomationControlled"],
            });
            break;
        } catch (e) {
            if (/existing browser session/i.test(e.message) && attempt < 3) {
                console.log(`⚠️ Profile 被占用！5 秒后重试 (${attempt}/3)...`);
                await new Promise(r => setTimeout(r, 5000));
            } else {
                context = null;
                console.log("⚠️ Facebook browser/profile 无法启动；不会自动关闭或删除用户浏览器数据。");
                throw profileUnavailableError();
            }
        }
    }
    
    context.on("close", () => {
        // The legacy browser is optional for the scheduler and Account Windows.
        // Keep the Node server alive so scheduled tasks can continue running.
        console.log("🔴 Browser closed — server remains running; global-browser tasks may relaunch it");
        context = null;
        primaryFacebookPage = null;
    });
    
    const attachDialogLog = (pg) => pg.on("dialog", async (d) => {
        // 🌟 控制面板（localhost）的弹窗 = 用户操作，原样留着让你自己点
        if (pg.url().includes("localhost")) return;
        if (d.type() === "beforeunload") { await d.accept().catch(() => {}); return; }
        console.log(`🗨️ [browser dialog] ${d.message()}`);
        await d.dismiss().catch(() => {});
    });
    context.pages().forEach(attachDialogLog);
    context.on("page", attachDialogLog);

    try {
        const tmp = context.pages()[0] || await context.newPage();
        const cdp = await context.newCDPSession(tmp);
        const { windowId } = await cdp.send("Browser.getWindowForTarget");
        await cdp.send("Browser.setWindowBounds", { windowId, bounds: { windowState: "maximized" } });
    } catch (e) {}

    const mainPage = context.pages()[0] || await context.newPage();
    primaryFacebookPage = mainPage;
    await mainPage.goto("https://www.facebook.com/", { waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {});

    let controlPage = context.pages().find(p => p.url().includes("localhost:" + PORT));
    if (!controlPage) {
        controlPage = await context.newPage();
        await controlPage.goto("http://localhost:" + PORT + "/", { waitUntil: "domcontentloaded", timeout: 30000 }).catch(() => {});
    }
    console.log("✅ Browser initialized");
    return context;
}

async function initBrowser() {
    if (context) return context;
    if (launchPromise) return launchPromise;

    launchPromise = launchBrowser().finally(() => {
        launchPromise = null;
    });
    return launchPromise;
}

async function findFocusedPage() {
    if (!context) return null;
    for (const candidate of context.pages()) {
        try {
            if (await candidate.evaluate(() => document.visibilityState === "visible" && document.hasFocus())) {
                return candidate;
            }
        } catch (e) {}
    }
    return null;
}

async function createBackgroundTabPage() {
    const browser = typeof context?.browser === "function" ? context.browser() : null;
    if (!browser || typeof browser.newBrowserCDPSession !== "function" || typeof context?.waitForEvent !== "function") return null;
    const cdp = await browser.newBrowserCDPSession();
    try {
        const pagePromise = context.waitForEvent("page", { timeout: 10000 });
        const { targetId } = await cdp.send("Target.createTarget", {
            url: "about:blank",
            newWindow: false,
            background: true,
        });
        const page = await pagePromise;
        if (!targetId) return null;
        return page;
    } finally {
        await cdp.detach().catch(() => {});
    }
}

async function newPageSafe(options = {}) {
    for (let i = 0; i < 2; i++) {
        if (!context) await initBrowser();
        const requestedForegroundPage = options.foregroundPage;
        // Background automation must not steal or restore the user's active tab.
        // The background-tab path relies on CDP Target.createTarget instead.
        const shouldRestoreForeground = Boolean(options.keepCurrentPageActive && !options.backgroundTab);
        const currentPage = shouldRestoreForeground && requestedForegroundPage && !requestedForegroundPage.isClosed()
            ? requestedForegroundPage
            : shouldRestoreForeground ? await findFocusedPage() : null;
        try {
            const page = options.backgroundTab
                ? await createBackgroundTabPage().catch(() => null) || await context.newPage()
                : await context.newPage();
            if (currentPage && !currentPage.isClosed() && shouldRestoreForeground) {
                await currentPage.bringToFront().catch(() => {});
            }
            return page;
        }
        catch (e) { console.log("⚠️ Browser dead, relaunching..."); context = null; }
    }
    throw new Error("Cannot launch browser");
}

function getContext(){ return context; }
function getPrimaryFacebookPage(){
    if (primaryFacebookPage && !primaryFacebookPage.isClosed()) return primaryFacebookPage;
    return null;
}

module.exports = { initBrowser, newPageSafe, closeBrowser, getContext, getPrimaryFacebookPage, getFocusedPage: findFocusedPage };


