/**
 * 🌟 完美拟人化打字引擎 (Perfect Human Typing Engine)
 * 专为 Facebook/Playwright 自动化设计，包含 5 大防风控核心机制
 */

function randomInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

/**
 * 核心机制 1：长尾分布 (Long-tail Distribution)
 * 人类打字不是均匀的随机速度，而是“阵发性”的：
 * 85% 的按键极快（词内连击），15% 的按键有较长停顿（思考/找键位）。
 * 这种分布能完美骗过机器学习模型的“均匀分布检测”。
 */
function getLongTailDelay(min, max) {
    const mid = min + (max - min) * 0.25;
    return Math.random() < 0.85 ? randomInt(min, mid) : randomInt(mid, max);
}

const CJK_PUNCT = "\u3002\uFF01\uFF1F\uFF0C\u3001\uFF1B\uFF1A\u201C\u201D\u2018\u2019";
const EN_PUNCT = ".!?,;:\"'()[]{}";

function getCharType(ch) {
    if (CJK_PUNCT.includes(ch) || EN_PUNCT.includes(ch)) return 'punct';
    if (/\s/.test(ch)) return 'space';
    if (/[a-zA-Z0-9]/.test(ch)) return 'alnum';
    if (/[\u4e00-\u9fa5]/.test(ch)) return 'cjk';
    return 'other';
}

/**
 * 主函数：拟人化输入
 * @param {import('playwright').Page} page 
 * @param {string} text 
 * @param {object} options - { baseSpeed: 1.0 (越小越快), thinkPause: true }
 */
async function typeHumanLike(page, text, options = {}) {
    if (!text) return;

    const { baseSpeed = 1.0, thinkPause = true } = options;
    const totalChars = text.length;
    let typedChars = 0;
    let prevChar = '';

    // 特殊按键映射，防止 Playwright 报错
    const keyMap = { '\n': 'Enter', '\r': 'Enter', '\t': 'Tab', ' ': 'Space' };

    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        const charType = getCharType(ch);
        
        // 核心机制 2：疲劳曲线 (Fatigue Simulation)
        // 文本越长，打字速度会微微下降（最多增加 20% 延迟）
        const fatigueFactor = 1 + (typedChars / totalChars) * 0.2;

        let pressDuration = 0; // 按键按下的持续时间 (Hold Time)
        let delay = 0;         // 两个按键之间的间隔时间 (Inter-key Delay)

        // 根据字符类型计算基础时间
        if (charType === 'space') {
            delay = getLongTailDelay(100, 260) * baseSpeed * fatigueFactor;
            pressDuration = randomInt(40, 80);
        } else if (charType === 'punct') {
            // 标点符号后通常有思考停顿
            delay = getLongTailDelay(200, 550) * baseSpeed * fatigueFactor;
            if (prevChar && getCharType(prevChar) === 'punct') {
                delay = getLongTailDelay(60, 140) * baseSpeed * fatigueFactor; // 连续标点打快点
            }
            pressDuration = randomInt(50, 100);
        } else if (charType === 'cjk') {
            // 中文字符：节奏较慢，模拟拼音选词的心理预期时间
            delay = getLongTailDelay(150, 350) * baseSpeed * fatigueFactor;
            pressDuration = randomInt(80, 150);
        } else if (charType === 'alnum') {
            // 字母和数字：词内连击极快
            delay = getLongTailDelay(35, 110) * baseSpeed * fatigueFactor;
            pressDuration = randomInt(30, 80);
            
            // 核心机制 3：肌肉记忆 (Muscle Memory)
            // 连续相同的字母（如 'll', 'ee', 'pp'），打字速度会显著加快
            if (prevChar && prevChar.toLowerCase() === ch.toLowerCase()) {
                delay *= 0.6;
                pressDuration *= 0.7;
            }
        } else {
            delay = getLongTailDelay(80, 180) * baseSpeed * fatigueFactor;
            pressDuration = randomInt(40, 90);
        }

        // 核心机制 4：随机卡壳/思考 (Micro-hesitations)
        // 3% 的概率在单词中间插入 0.8s - 1.8s 的长停顿，模拟人类“边想边打”
        if (thinkPause && Math.random() < 0.03 && charType === 'alnum' && i > 5 && i < text.length - 5) {
            delay += randomInt(800, 1800);
        }

        // 核心机制 5：物理按键模拟 (Physical Keystroke Simulation)
        // 高级风控会检测 KeyDown 和 KeyUp 之间的 Hold Time (按下持续时间)。
        // 机器脚本通常是 0ms，而人类是 30ms~150ms。
        const keyToPress = keyMap[ch] || ch;
        const isSafeAscii = /^[\x20-\x7E]$/.test(ch) || keyMap[ch];

        if (isSafeAscii) {
            // 对于安全的 ASCII 字符，拆解为 down 和 up，注入真实的 Hold Time
            await page.keyboard.down(keyToPress);
            await new Promise(r => setTimeout(r, pressDuration));
            await page.keyboard.up(keyToPress);
        } else {
            // 对于 Emoji、特殊 Unicode 字符，Playwright 的 down/up 会报错，安全回退到 type
            await page.keyboard.type(ch, { delay: 0 });
        }

        // 等待间隔
        if (delay > 0) {
            await new Promise(r => setTimeout(r, delay));
        }

        prevChar = ch;
        typedChars++;
    }
}

module.exports = { typeHumanLike };