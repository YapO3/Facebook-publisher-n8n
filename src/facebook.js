const { initBrowser } = require("./browser");
const { postToFacebookGroup, postToFacebookScheduledHome } = require("./group-post");
const { runFacebookPostFlow } = require("./facebook-post-flow");
const { postToMarketplace: marketplacePost } = require("./marketplace");

async function postToMarketplace(p) {
    const page = p.page && !p.page.isClosed?.() ? p.page : null;
    if (!page) {
        throw Object.assign(new Error("A configured account window is required for Marketplace publishing."), {
            code: "ACCOUNT_WINDOW_REQUIRED",
        });
    }
    p.taskControl?.throwIfCancelled?.();
    await p.taskControl?.waitIfPaused?.("Marketplace account window preparation");
    return marketplacePost({ ...p, closeTab: false }, page);
}

module.exports = { postToFacebookGroup, postToFacebookScheduledHome, runFacebookPostFlow, postToMarketplace, initBrowser };
