# FB_Publisher_n8n n8n Workflows

This directory contains the n8n source used by the parent `FB_Publisher_n8n` project.

## Included workflows

- `ai-social-caption-gemini-video.json`: active video caption workflow. It uses the same `ai-social-caption` webhook contract and calls Gemini through HTTP Request nodes. Generation model priority is `gemini-3.6-flash` → `gemini-3.5-flash-lite` → `gemini-3.1-flash-lite`; a provider/model error advances to the next model automatically, and caption extraction continues from the latest fallback model within the same execution.
- `ai-social-caption.json`: local ASR/OCR caption workflow kept as a fallback.
- `fb-publisher-schedule-external.json`: external Schedule Trigger workflow. Node.js remains responsible for Playwright publishing and final task state.
- `local-video-subtitles.json`: local Whisper/FFmpeg subtitle workflow.
- `lark-base-tiktok-ingress.json`: accepts the HTTPS Lark Base callback, validates the independent bridge secret, and starts the local Base-to-Pending bridge for the configured TikTok or Facebook target.
- `lark-base-tiktok-poll.json`: runs the reverse sync and the 30-second fallback scan for new Base video records, including Facebook rows.
- `lark-drive-pending-to-base.json`: every 30 seconds, reads direct `.mp4` files in the configured Drive `PENDING` folder, parses `THEME_MOTOR MODEL_SA_TITLE.mp4`, and creates one idempotent Base row per file with a primary `ID` in `RHM_YYYYMMDD_NNN` format, metadata, the source video attachment and a generated thumbnail attachment.
- `lark-base-drive-folder-sync.json`: every 30 seconds, reads Base `STATUS`, `REMARK` and `SA`, moves the source Drive file to the matching non-posted or `POSTED` folder, verifies the destination, and retries failed moves on the next run.
- `lark-base-sa-inventory.json`: every 30 seconds, reads names from `SA INVENTORY`, adds missing options to `EDITED.SA`, and creates missing same-named folders under the root and `POSTED` account parents.
- `../scripts/lark-base-tiktok-bridge.js`: reads/writes the configured Lark Base table, downloads/uploads attachments, calls the existing Publisher caption/upload/schedule APIs, and applies idempotency guards.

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

## Lark Drive PENDING to Base metadata sync

The workflow reads these Windows User environment variables before n8n starts:

- `N8N_LARK_PENDING_DRIVE_FOLDER_TOKEN` — the direct Drive `PENDING` folder token.
- `N8N_LARK_PENDING_DRIVE_PARENT_FOLDER_TOKEN` — the Drive parent folder containing `PENDING`, account folders and `POSTED`.
- `N8N_LARK_PENDING_BASE_TOKEN` — the target Base token.
- `N8N_LARK_PENDING_TABLE_ID` — the target table ID.
- `N8N_LARK_PENDING_SET_STATUS` — optional; defaults to `true` and writes `STATUS=PENDING`.

The script resolves the live field schema on every run, verifies `ID` is the primary field, validates the existing `THEME` options, writes `EDITED DATE` from the file's one-time upload timestamp into the Drive `PENDING` folder, skips malformed or unsupported files, downloads the source video, generates a first-frame JPG with FFmpeg, and uses `DRIVE LINK` as its duplicate guard. If an existing row has a blank `EDITED DATE`, the next run fills it without overwriting a non-empty value. Start n8n with `..\start-n8n.ps1`, import `lark-drive-pending-to-base.json`, run one manual dry-run or execution, then activate the workflow after the result is confirmed.

## Lark Base to Drive folder sync

The folder-sync workflow keeps Drive location derived from the Base record. Non-`POSTED` records use top-level `CONVERSION`, `TESTIMONY`, `ACCESSORIES`, `COMPANY ACCOUNT/<SA>`, `PERSONAL ACCOUNT/<SA>`, or `PENDING` when `REMARK` is blank. `POSTED` records use `POSTED/<REMARK>` and account remarks use `POSTED/<REMARK>/<SA>`. After a verified move, it reads the destination file URL and writes the canonical value back to `DRIVE LINK`. A missing folder, missing SA folder, missing Drive link or move/link verification failure is reported and retried on the next 30-second run; the workflow does not silently create a new folder or overwrite a file.

## Lark Base SA inventory to Drive folders

The workflow reads these Windows User environment variables before n8n starts:

- `N8N_LARK_SA_BASE_TOKEN` — the shared Base token.
- `N8N_LARK_SA_INVENTORY_TABLE_ID` — the `SA INVENTORY` table ID.
- `N8N_LARK_SA_EDITED_TABLE_ID` — the `EDITED` table ID.
- `N8N_LARK_SA_PERSONAL_FOLDER_TOKEN` and `N8N_LARK_SA_COMPANY_FOLDER_TOKEN` — root account parent folders.
- `N8N_LARK_SA_POSTED_PERSONAL_FOLDER_TOKEN` and `N8N_LARK_SA_POSTED_COMPANY_FOLDER_TOKEN` — `POSTED` account parent folders.

The script is idempotent: it keeps existing select-option styling, adds only missing names, and checks direct folder children case-insensitively before creating a folder. It uses the authenticated `lark-cli` user identity and never stores credentials or tokens in the workflow JSON. Run `node scripts/lark-base-sa-inventory.js --dry-run` before activation, then verify one manual execution and activate only after the result is confirmed.

## Lark Base TikTok Pending bridge

The current target is Base `n8n test`, table `Table 3`. Its original fields remain `Title`, `Video`, `Caption`, `Script`, `actor` and `tags`; the bridge adds `Sync Status`, `Publisher Schedule ID`, `Sync Origin`, `Last Error`, `Synced At`, the datetime field `Publish At`, the text field `Sync From` (renamed from the former `Sync Detail`), the text fields `Sync Before` and `Sync After`, and the single-select `Platform` field with `TikTok` and `Facebook` options.

The bridge keeps the local MySQL/Publisher runtime authoritative. A Base video is downloaded, saved through the existing `/upload`, queued through `/api/ai-caption/jobs` and polled until the caption result is ready, then converted into a local `/schedules` record with the configured TikTok or Facebook `Pending` target. The synchronous `/api/ai-caption` endpoint remains available for compatible callers. Reverse polling also recognizes TikTok and Facebook quick-upload schedules and writes the platform label plus direction detail. The existing `public/tiktok-post.html` and `public/js/tiktok-post.js` are not part of this integration.

The Base workflow is enabled and posts only a small record payload to the HTTPS n8n webhook. During live verification, Base did not deliver an observable event for the tested UI/API attachment writes, so the active 30-second n8n poll also processes new Base rows as a fallback. Reverse polling upserts by `Publisher Schedule ID`, repairs a missing `Video` attachment when the local schedule still has its source video, and does not re-upload a video when the Base record already has an attachment. `Sync From` identifies the current writer (`Lark Base` or `Auto Post`); `Sync Before` and `Sync After` contain the actual old/new values, with the changed field label only as context, such as `Status: Pending` and `Status: Remove`; direction text such as `Schedule: Base` is never used as content. The former `Sync Detail` field was renamed in place, so existing cell values are preserved. Historical `Sync Origin` remains compatible. Publisher `pending`, `running`, `done`, `stopped` and `failed` become Base `Pending`, `Running`, `Finished`, `Remove` and `Failed`. The poll keeps a local editable-field snapshot and record-to-schedule link map: a cancelled/removed local schedule leaves a `Remove` tombstone, Base `Remove` deletes the matching local schedule, Base `Pending` recreates a missing TikTok or Facebook Pending schedule from the retained row/video, and a physically deleted Base row deletes its known linked schedule. Facebook Base ingress uses the selected account and group settings returned by the Publisher; an empty group selection keeps the personal-profile target. History and publication-plan records remain separate. The lifecycle backfill adds missing Pending and completed quick-upload rows, while one failed candidate is recorded and does not stop the remaining candidates.

The bridge enforces the Publisher's configurable video limit (`PUBLISHER_MAX_VIDEO_MB`, default 300 MB) and creates Pending schedules only; it does not execute a real TikTok or Facebook publish. Long caption generation uses a short-poll job contract so the Base bridge does not keep one HTTP request open for the full Gemini processing time. The Publisher HTTP upload request and the active Gemini video download/upload nodes use a ten-minute timeout budget. The current quick tunnel is suitable for testing only. Production use requires a stable HTTPS tunnel/reverse proxy and revalidation of the Base app scopes and trigger behavior.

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
