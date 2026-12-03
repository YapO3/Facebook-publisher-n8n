// [RULE: publish.schedule.facebook-home]
// Reusable orchestration for a Facebook composer post. Platform-specific
// Playwright selectors and Account Window handling are supplied by adapters.
async function runFacebookPostFlow(context, actions) {
    const {
        page,
        taskControl,
        hasVideo,
        filePaths,
        expectedCaption,
        autoPost,
        testMode,
    } = context;

    if (!Array.isArray(filePaths) || filePaths.length === 0) {
        throw new Error("Facebook post flow requires at least one media file");
    }

    const notifyStep = step => actions.notifyStep?.(step);
    const runStep = (name, action) => actions.runStep(name, action);

    notifyStep("click-post-text");
    await runStep("click What's on your mind", () => actions.clickPostText(page, taskControl));
    await actions.cooldown("Scheduled Facebook composer cooldown");

    const dialog = await runStep("open scheduled Facebook composer", () => actions.resolveComposer(page));
    await actions.cooldown("Scheduled Facebook composer ready");

    if (hasVideo) {
        await runStep("open scheduled Facebook Add to your post menu", () => actions.clickAddToPost(dialog, page, taskControl));
        await runStep("scheduled Facebook Get WhatsApp messages option", () => actions.clickWhatsAppOption(dialog, page, taskControl));
    }

    notifyStep("caption");
    await runStep("scheduled Facebook caption entry", () => actions.enterCaption(page, dialog, expectedCaption));

    notifyStep(hasVideo ? "upload-video" : "upload-media");
    await runStep("scheduled Facebook media upload", () => actions.uploadMedia(page, dialog, filePaths, taskControl));

    await taskControl?.throwIfCancelled?.();
    await taskControl?.waitIfPaused?.("Scheduled Facebook action");
    if (!autoPost || testMode === true || testMode === "true") {
        await actions.cooldown("Scheduled Facebook test-mode cooldown");
        return { status: "ready_to_post", mediaType: hasVideo ? "video" : "media" };
    }

    if (!(await actions.verifyCaption(dialog, expectedCaption))) {
        throw new Error("Facebook caption was not entered; refusing to click Post or Next");
    }

    const action = await actions.waitForAction(dialog, page, taskControl);
    if (action.name === "Post") {
        notifyStep("post");
        await runStep("scheduled Facebook Post", () => actions.clickControl(page, action.locator, "Post"));
        await actions.cooldown("Scheduled Facebook Post cooldown");
        return { status: "posted", mediaType: hasVideo ? "video" : "media", finalAction: "post" };
    }

    notifyStep("next");
    await runStep("scheduled Facebook Next", () => actions.clickControl(page, action.locator, "Next"));
    await actions.cooldown("Scheduled Facebook Next cooldown");

    const editReelDialog = await actions.waitForStage(page, "Edit reel", taskControl);
    const editReelNext = await actions.findButton(editReelDialog, "Next");
    if (!editReelNext) throw new Error("Cannot find Facebook Next button in Edit reel");
    notifyStep("next");
    await runStep("scheduled Facebook Edit reel Next", () => actions.clickControl(page, editReelNext, "Next"));
    await actions.cooldown("Scheduled Facebook Edit reel Next cooldown");

    const settingsDialog = await actions.waitForStage(page, "Reel settings", taskControl);
    const finalPost = await actions.findButton(settingsDialog, "Post");
    if (!finalPost) throw new Error("Cannot find Facebook Post button in Reel settings");
    notifyStep("post");
    await runStep("scheduled Facebook Reel settings Post", () => actions.clickControl(page, finalPost, "Post"));
    await actions.cooldown("Scheduled Facebook final Post cooldown");
    return { status: "posted", mediaType: hasVideo ? "video" : "media", finalAction: "next-next-post" };
}

module.exports = { runFacebookPostFlow };
