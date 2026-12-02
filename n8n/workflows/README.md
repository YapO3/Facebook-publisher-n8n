# FB_Publisher_n8n n8n Workflows

This directory contains the n8n source used by the parent `FB_Publisher_n8n` project.

## Included workflows

- `ai-social-caption-gemini-video.json`: active video caption workflow. It uses the same `ai-social-caption` webhook contract and calls Gemini through HTTP Request nodes. Generation model priority is `gemini-3.6-flash` → `gemini-3.5-flash-lite` → `gemini-3.1-flash-lite`; a provider/model error advances to the next model automatically, and caption extraction continues from the latest fallback model within the same execution.
- `ai-social-caption.json`: local ASR/OCR caption workflow kept as a fallback.
- `fb-publisher-schedule-external.json`: external Schedule Trigger workflow. Node.js remains responsible for Playwright publishing and final task state.
- `local-video-subtitles.json`: local Whisper/FFmpeg subtitle workflow.
- `lark-base-tiktok-ingress.json`: accepts the HTTPS Lark Base callback, validates the independent bridge secret, and starts the local Base-to-Pending bridge for the configured TikTok or Facebook target.
- `lark-base-tiktok-poll.json`: runs the reverse sync and the 30-second fallback scan for new Base video records, including Facebook rows.
- `../scripts/lark-base-tiktok-bridge.js`: reads/writes the configured Lark Base table, downloads/uploads attachments, calls the existing Publisher caption/upload/schedule APIs, and applies idempotency guards.
- `lark-drive-base-video-ingest.json`: polls Lark Drive `PENDING` every 30 seconds, processes one video at a time, classifies one of the ten approved themes and moves the file to its mapped folder without publishing.
- `../scripts/lark-drive-video-bridge.js`: owns Drive list/download/move, Base deduplication, SHA-256/video validation, existing Publisher AI job integration, finalization and recovery.

Tests and validators are stored beside the workflows. The package intentionally excludes n8n execution exports, temporary media, logs, credentials and archived workflow versions.

## Path setup

Run `..\start-n8n.ps1` from this copied project. It sets:

- `N8N_PROJECT_ROOT` to the project-local `n8n` directory.
- `PUBLISHER_PROJECT_ROOT` to the parent `FB_Publisher_n8n` directory.
- `N8N_RESTRICT_FILE_ACCESS_TO` to the project-local subtitle temp directory.
- `N8N_ENGINE_WEBHOOK_RESPONSE_TIMEOUT` to `2147483647` milliseconds, the maximum positive 32-bit value accepted by n8n 2.46.7, so caption generation can wait for n8n instead of using the previous 15-minute ceiling.
- The Lark Base bridge settings are loaded from the Windows User environment: target Base/table and field IDs, Lark app credentials, the bridge secret, and the local Publisher URL. Values are intentionally not stored in workflow JSON or this repository.

The launcher checks port `5678` for an existing n8n process and replaces that exact project listener before startup. This is required because n8n keeps its file-access allowlist in the process environment; reusing an older listener can reject the current workflow's project-local temp path.

The copied workflows no longer depend on `C:\Users\User\Documents\ChatGPT\n8n` or a fixed Publisher checkout path. The parent `.env` remains outside this directory at the project root and is never copied by this consolidation.

## Lark Base TikTok Pending bridge

The current target is Base `n8n test`, table `Table 3`. Its original fields remain `Title`, `Video`, `Caption`, `Script`, `actor` and `tags`; the bridge adds `Sync Status`, `Publisher Schedule ID`, `Sync Origin`, `Last Error`, `Synced At`, the datetime field `Publish At`, the text field `Sync From` (renamed from the former `Sync Detail`), the text fields `Sync Before` and `Sync After`, and the single-select `Platform` field with `TikTok` and `Facebook` options.

The bridge keeps the local MySQL/Publisher runtime authoritative. A Base video is downloaded, saved through the existing `/upload`, queued through `/api/ai-caption/jobs` and polled until the caption result is ready, then converted into a local `/schedules` record with the configured TikTok or Facebook `Pending` target. The synchronous `/api/ai-caption` endpoint remains available for compatible callers. Reverse polling also recognizes TikTok and Facebook quick-upload schedules and writes the platform label plus direction detail. The existing `public/tiktok-post.html` and `public/js/tiktok-post.js` are not part of this integration.

The Base workflow is enabled and posts only a small record payload to the HTTPS n8n webhook. During live verification, Base did not deliver an observable event for the tested UI/API attachment writes, so the active 30-second n8n poll also processes new Base rows as a fallback. Reverse polling upserts by `Publisher Schedule ID`, repairs a missing `Video` attachment when the local schedule still has its source video, and does not re-upload a video when the Base record already has an attachment. `Sync From` identifies the current writer (`Lark Base` or `Auto Post`); `Sync Before` and `Sync After` contain the actual old/new values, with the changed field label only as context, such as `Status: Pending` and `Status: Remove`; direction text such as `Schedule: Base` is never used as content. The former `Sync Detail` field was renamed in place, so existing cell values are preserved. Historical `Sync Origin` remains compatible. Publisher `pending`, `running`, `done`, `stopped` and `failed` become Base `Pending`, `Running`, `Finished`, `Remove` and `Failed`. The poll keeps a local editable-field snapshot and record-to-schedule link map: a cancelled/removed local schedule leaves a `Remove` tombstone, Base `Remove` deletes the matching local schedule, Base `Pending` recreates a missing TikTok or Facebook Pending schedule from the retained row/video, and a physically deleted Base row deletes its known linked schedule. Facebook Base ingress uses the selected account and group settings returned by the Publisher; an empty group selection keeps the personal-profile target. History and publication-plan records remain separate. The lifecycle backfill adds missing Pending and completed quick-upload rows, while one failed candidate is recorded and does not stop the remaining candidates.

The bridge enforces the Publisher's configurable video limit (`PUBLISHER_MAX_VIDEO_MB`, default 100 MB) and creates Pending schedules only; it does not execute a real TikTok or Facebook publish. Long caption generation uses a short-poll job contract so the Base bridge does not keep one HTTP request open for the full Gemini processing time. The current quick tunnel is suitable for testing only. Production use requires a stable HTTPS tunnel/reverse proxy and revalidation of the Base app scopes and trigger behavior.

## Lark Drive video intake

The Drive intake keeps one Base table and preserves the existing folders. `PENDING` is the scan source; `COMPANY` maps to `COMPANY ACCOUNT`, `PERSONAL` maps to `PERSONAL ACCOUNT`, and the other eight themes map to folders with the same name. `REVIEW`, `TOFU`, `EDUCATIONAL`, `COMPARISON` and `BEAUTY SHOT` are independent folders created for this flow.

The workflow writes `DRIVE FILE TOKEN`, `SOURCE HASH`, `AUTOMATION STATUS`, `LAST ERROR`, `CAPTION`, `SCRIPT`, `TAGS`, `ACTOR`, `AI CONFIDENCE` and `PROCESSED AT`. `STATUS` remains the business state (`PENDING`, `CATEGORIZED`, `POSTED`); `AUTOMATION STATUS` remains the n8n state (`DISCOVERED`, `PROCESSING`, `CATEGORIZED`, `FAILED`). Theme classification tries `gemini-3.6-flash`, then `gemini-3.5-flash-lite`, then `gemini-3.1-flash-lite` when Gemini returns a retryable provider error such as HTTP 503. The workflow does not call Facebook/TikTok publishing or schedule endpoints. The current safe default is `move-only`: it skips download, Publisher upload and caption generation, classifies from the available filename evidence, and still verifies the Drive move. Set `N8N_DRIVE_PROCESS_MODE=generate` to restore generation.

Import `lark-drive-base-video-ingest.json`, bind the project-specific `RH Motor Drive Gemini` (`googlePalmApi`) credential to `Classify Theme with Gemini`, validate the script and workflow, then activate it only after the controlled test video passes. This credential is separate from the existing caption workflow credential. The launcher loads the `N8N_DRIVE_*` settings from Windows User environment; values are intentionally not stored in this repository.

Transient `Processing` and `Failed` updates use control fields only. They do not clear `Publish At`, Title, Caption, Script or the Video attachment, so a date-grouped Base view continues to show the user-created row while caption generation is running.

The bridge renders the AI `opening` through the configured Caption Recipe before writing `Caption`; analysis metadata such as `type` and `openingAnalysis` is not stored as caption text. It also clears `quickUploadPending` after generation so the TikTok Post page shows Pending instead of Preparing, writes the schedule `runAt` to `Publish At`, and keeps only the first `Video` attachment. The current Base attachment schema/API does not expose a single-attachment setting, so the one-video rule is enforced during ingress and polling rather than by the Base field UI.

For a new Base row, `Publish At` is the scheduling input: create the row inside the desired date/time group and upload one video. A future `Publish At` is used exactly; if the field is blank, the configured fixed daily time is used as the next occurrence. An invalid or past explicit value is written as `Failed` instead of silently scheduling for today.

Publisher network calls now include operation names in `Last Error`. Transient upload, caption and read failures use bounded retries; upload retries carry a stable idempotency key, and schedule creation checks for an already-created schedule by `larkBaseRecordId` before reporting failure. This prevents a lost response from creating duplicate media or Pending schedules.

## External machine dependencies

- n8n and its required built-in nodes.
- FFmpeg/FFprobe.
- A local whisper.cpp `ggml` model. The current config still points to the machine's existing Whisper model cache; set that path on the receiving computer before running local ASR.
- Python 3 with `opencv-contrib-python` and `mysql-connector-python` for optional actor recognition.
- Gemini and scheduler HTTP credentials must be bound in n8n after import. No credential values are included here.
- Model fallback is bounded to the configured three-model list for both video analysis and caption-variable extraction. A successful response is not repeated on another model; if all candidates fail, the workflow returns a visible error.

## Import order

1. Start n8n with `..\start-n8n.ps1`.
2. Import the workflow JSON files into n8n.
3. Bind the required credentials without writing them into JSON.
4. Activate only one workflow for the `ai-social-caption` webhook path.
5. Run the local validators and tests before enabling real publishing.
