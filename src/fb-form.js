const { inputByMode } = require("./input-mode");

/* ---------- 滚动表单栏，强制懒渲染字段出现 ---------- */
async function scrollFormPanel(page) {
    await page.evaluate(async () => {
        const els = [...document.querySelectorAll('div')].filter(d => d.scrollHeight > d.clientHeight + 100);
        for (const d of els) {
            for (let y = 0; y <= d.scrollHeight; y += 500) { d.scrollTop = y; await new Promise(r => setTimeout(r, 80)); }
            d.scrollTop = 0;
        }
    });
    await page.waitForTimeout(800);
}

/* ---------- 通过浮动标签找控件 ---------- */
async function findControl(page, label) {
    const tries = [
        `input[aria-label="${label}"]`, `textarea[aria-label="${label}"]`, `[role="textbox"][aria-label="${label}"]`,
        `input[placeholder="${label}"]`, `textarea[placeholder="${label}"]`,
        `xpath=//span[normalize-space()="${label}"]/ancestor::label[1]//input`,
        `xpath=//span[normalize-space()="${label}"]/ancestor::label[1]//textarea`,
        `xpath=//span[normalize-space()="${label}"]/ancestor::label[1]//*[@role="textbox"]`,
        `xpath=//span[normalize-space()="${label}"]/ancestor::label[1]//*[@contenteditable="true"]`,
    ];
    for (const sel of tries) {
        try {
            const el = await page.$(sel);
            if (el) { console.log(`🔎 "${label}" -> ${sel}`); return el; }
        } catch (e) {}
    }
    return null;
}

/* ---------- 普通输入 through the configured publish input mode ---------- */
async function setField(page, label, value, pick = false, inputOptions = {}) {
    if (!value) return false;
    const typeIt = async () => {
        await page.keyboard.press("Control+A");
        // Use the configured publish input mode while preserving the existing typing engine.
        await inputByMode(page, String(value), inputOptions);
        if (pick) {
            // 拟人化随机等待 0.8s - 1.6s，等待自动补全列表出现
            await page.waitForTimeout(800 + Math.random() * 800);
            const opt = await page.$('[role="option"]');
            if (opt) await opt.click(); else await page.keyboard.press("Enter");
        }
    };
    const el = await findControl(page, label);
    if (el) {
        try {
            await el.scrollIntoViewIfNeeded();
            await el.click();
            await typeIt();
            console.log(`✅ Filled "${label}" = ${value}`);
            return true;
        } catch (e) {}
    }
    try {
        await page.click(`xpath=//span[normalize-space()="${label}"]`, { timeout: 3000 });
        await typeIt();
        console.log(`✅ Filled (label-click) "${label}" = ${value}`);
        return true;
    } catch (e) {}
    console.log(`⚠️ Field not found: ${label}`);
    return false;
}

/* ---------- 下拉选择：点盒子打开 → 点选项（列表可滚动） ---------- */
async function selectOption(page, label, value) {
    if (!value) return false;
    const escapeRegex = text => String(text || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const labelPattern = new RegExp('^\\s*' + escapeRegex(label) + '\\s*$', 'i');
    const valuePattern = new RegExp('^\\s*' + escapeRegex(value) + '\\s*$', 'i');

    // A) 全页扫原生 <select>
    try {
        const selects = await page.$$('select');
        for (const s of selects) {
            const al = (await s.getAttribute('aria-label')) || '';
            const opts = await s.evaluate(el => [...el.options].map(o => o.text.trim()));
            const requestedValue = String(value).trim();
            const matchedOption = opts.find(option => option.toLowerCase() === requestedValue.toLowerCase()) ||
                opts.find(option => option.toLowerCase().includes(requestedValue.toLowerCase()));
            if (al.toLowerCase().includes(String(label).toLowerCase()) || opts.includes(label) || matchedOption) {
                try {
                    await s.selectOption({ label: matchedOption || requestedValue });
                    console.log(`✅ Selected "${label}" = ${value} (native select)`);
                    return true;
                } catch (e) {}
            }
        }
    } catch (e) {}

    // B) Click a custom Marketplace combobox or its labelled control.
    const controls = [
        page.getByRole('combobox', { name: labelPattern }).last(),
        page.locator('[role="combobox"]:visible').filter({ hasText: labelPattern }).last(),
        page.locator(`[aria-label="${String(label).replace(/"/g, '\\"')}"]:visible`).last(),
        page.locator(`xpath=//span[normalize-space()="${label}"]/ancestor::label[1]`).last(),
        page.locator('[role="button"]:visible').filter({ hasText: labelPattern }).last(),
        page.getByText(label, { exact: true }).last(),
        page.locator(`xpath=//*[normalize-space()="${label}"]`).last(),
    ];

    const chooseVisibleOption = async () => {
        const optionLocators = [
            page.getByRole('option', { name: valuePattern }).last(),
            page.getByRole('menuitemradio', { name: valuePattern }).last(),
            page.getByRole('menuitem', { name: valuePattern }).last(),
            page.locator('[role="option"]:visible').filter({ hasText: valuePattern }).last(),
            page.locator('[role="menuitemradio"]:visible').filter({ hasText: valuePattern }).last(),
            page.locator('[role="menuitem"]:visible').filter({ hasText: valuePattern }).last(),
            page.locator('li:visible').filter({ hasText: valuePattern }).last(),
            page.getByText(String(value), { exact: true }).last(),
        ];
        const list = await page.$('[role="listbox"], [role="menu"]');
        for (let round = 0; round < 6; round++) {
            for (const option of optionLocators) {
                try {
                    if (await option.count() && await option.isVisible()) {
                        await option.scrollIntoViewIfNeeded().catch(() => {});
                        await option.click();
                        console.log(`✅ Selected "${label}" = ${value}`);
                        return true;
                    }
                } catch (e) {}
            }
            if (list) { try { await list.evaluate(el => { el.scrollTop += 300; }); } catch (e) {} }
            await page.waitForTimeout(300);
        }
        return false;
    };

    for (const control of controls) {
        if (await control.count().catch(() => 0) === 0) continue;
        if (!await control.isVisible().catch(() => false)) continue;
        try {
            await control.scrollIntoViewIfNeeded();
            const innerSelect = control.locator('select').last();
            if (await innerSelect.count().catch(() => 0)) {
                await innerSelect.selectOption({ label: String(value) });
                console.log(`✅ Selected "${label}" = ${value} (nested select)`);
                return true;
            }
            await control.click({ timeout: 5000 });
            await page.waitForTimeout(800 + Math.random() * 600);
            if (await chooseVisibleOption()) return true;
            await page.keyboard.press("Escape").catch(() => {});
        } catch (e) {}
    }

    // C) Last fallback: click the label text directly and retry option lookup.
    try {
        await page.click(`text="${label}"`, { timeout: 3000 });
        await page.waitForTimeout(800 + Math.random() * 600);
        if (await chooseVisibleOption()) return true;
    } catch (e) {}
    await page.keyboard.press("Escape");
    console.log(`⚠️ Option not found: ${label} = ${value}`);
    return false;
}

/* ---------- Promote 开关 ---------- */
async function setPromote(page, on) {
    if (!on) return;
    const sw = await page.$('[role="switch"]') || await page.$('input[type="checkbox"][role="switch"]');
    if (!sw) return;
    const checked = await sw.evaluate(el => el.getAttribute("aria-checked") === "true" || el.checked === true);
    if (!checked) await sw.click();
}

/* ---------- Location：输入 + 点第一个建议 ---------- */
async function fillLocation(page, value, inputOptions = {}) {
    if (value && typeof value === 'object') value = '';
    value = String(value || '').trim();
    if (!value) return false;
    const el = await page.$('input[aria-label="Location"]') || await page.$('input[placeholder="Enter a town or city"]') || await page.$('input[aria-label*="Location"]');
    if (!el) return false;
    await el.click();
    try { await el.fill(""); } catch (e) {}
    
    // 🌟 核心改进：位置输入也使用拟人化打字
    await inputByMode(page, String(value), inputOptions);
    
    await page.waitForTimeout(1500 + Math.random() * 1000); // 等待 LBS 建议列表
    for (const sel of ['[role="option"]', '[role="listbox"] li', '[role="listbox"] > div']) {
        try { const o = await page.$(sel); if (o) { await o.click(); return true; } } catch (e) {}
    }
    await page.keyboard.press("Enter");
    return true;
}

module.exports = { scrollFormPanel, findControl, setField, selectOption, setPromote, fillLocation };
