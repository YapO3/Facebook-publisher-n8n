# n8n Project Code Rules

## [RULE: workflow.local-video-subtitles]

### Purpose

Run local video speech recognition and subtitle rendering on Windows through n8n. The workflow must create a UTF-8 SRT file and an MP4 with the subtitles burned in.

### Inputs and outputs

- Input: an absolute local video path configured in `config/local-video-subtitles.json`.
- Local engines: FFmpeg's built-in `whisper` filter backed by whisper.cpp and FFmpeg subtitle rendering.
- Output: unique SRT and MP4 paths, byte sizes, durations, SRT block count, original SHA-256 and cleanup status as JSON.

### Must preserve

- No external API, cloud upload, browser automation, community node, API key or OAuth credential.
- The original video must be read-only and its SHA-256 must remain unchanged.
- Output names must be unique; never overwrite an existing final output.
- Missing files, unsupported extensions, missing audio, incompatible model, empty/invalid SRT and FFmpeg failures must stop execution with a clear error.
- Temporary run directories must be removed in `finally`; cleanup failure is an error.
- SRT timestamps must be UTF-8, chronological, non-overlapping and have non-empty text.

### Dependencies and configuration

- n8n `Execute Command` is built in but disabled by default in n8n v2; the n8n process must start with `NODES_EXCLUDE=[]`.
- `config/local-video-subtitles.json` is the single configuration source for input, output, temp, model, FFmpeg, FFprobe, language and whisper queue size.
- The configured model must be a whisper.cpp `ggml` model. A faster-whisper CTranslate2 `model.bin` is not compatible.

### Required checks

- Run the PowerShell script directly once for local diagnostics.
- Run the imported n8n workflow with a 30-second test video.
- Check SRT UTF-8, timestamp ordering, text, output MP4 format, MP4 decode, original SHA-256 and temporary directory cleanup.
- Do not report completion unless the n8n execution reaches `Parse Subtitle Result` with `status=success`.

## [RULE: workflow.local-transcribe-script]

### Purpose

Generate the `script` returned by the AI Social Content workflow from local ASR, and provide visible hard subtitles as separate OCR evidence when available.

### Must preserve

- Keep FFmpeg whisper.cpp as the primary spoken transcript source and preserve the existing JSON fields `status`, `engine`, `script` and `blocks`; add `subtitleScript` only as supplementary OCR evidence.
- Do not send media to external APIs or write secrets.
- If a caller passes an empty model or FFmpeg path, resolve the missing value from `config/local-video-subtitles.json` before validating the resolved path.
- If Windows OCR is unavailable, return the ASR result instead of failing a valid transcription.
- When usable hard subtitles exist, write deduplicated OCR blocks to `subtitleScript`; do not replace a complete spoken sentence with noisy OCR.
- Remove ASCII control characters from ASR/OCR text before emitting the JSON contract so malformed OCR glyphs cannot break the downstream n8n parser.
- Remove the temporary OCR frame directory in `finally`.

### Dependencies and limits

- FFmpeg must provide the `whisper` filter and use a local whisper.cpp `ggml` model.
- OCR uses the Windows `Windows.Media.Ocr` `en-US` recognizer; it is intended for Latin-script Malay/English hard subtitles and may not recognize Chinese or stylized text accurately.
- The existing caller is `workflows/ai-social-caption.json` node `Execute Local Transcription`; its command and JSON contract must remain compatible.

### Required checks

- Run the script on `test-data/local-subtitle-test-30s-7268f069.mp4`.
- Confirm `status=success`, `ocrStatus`, non-empty `script`, and preserved original input hash.
- Confirm the caller still parses the result and the workflow formatter still returns `script` and `caption`.

## [RULE: workflow.ai-social-caption-face-recognition]

### Purpose

Extend `AI Social Caption - RH Gemini Video` with local main-person recognition for requests that set `autoActor:true`, while preserving the existing Gemini script/OCR/caption contract.

### Inputs and outputs

- Input: the existing one-video webhook payload, with optional `autoActor:true` and the server-resolved caption template.
- Local recognizer input: the downloaded video written only to `temp/local-subtitles/`, plus the project MySQL `CaptionActorFace` reference paths.
- Output: the existing `success`, `title`, `script`, `caption`, `templateId` and `tags` fields plus `actorMatch` with `matched`, `unknown` or `error` status.

### Path resolution

- Publisher requests include `n8nProjectRoot` and `publisherProjectRoot` derived from the running `BASE_DIR`; the workflow preserves them through `Validate Video`.
- `Prepare Face Match Path` and `Recognize Main Actor` prefer these request paths and fall back to `N8N_PROJECT_ROOT` / `PUBLISHER_PROJECT_ROOT` for direct workflow calls.
- The Publisher and `start-n8n.ps1` create `n8n/temp/local-subtitles` before execution so `Write Binary File` never depends on a pre-existing empty directory.
- `start.bat` must launch `n8n/start-n8n.ps1` before Publisher so a manually started or stale n8n process cannot serve the caption webhook without this project's file-access allowlist.
- `start-n8n.ps1` must replace only an n8n process listening on port `5678` before launching, so the file-access allowlist cannot remain bound to an older checkout or environment.
- `start-n8n.ps1` must set `N8N_ENGINE_WEBHOOK_RESPONSE_TIMEOUT` to n8n's maximum accepted positive 32-bit value `2147483647` milliseconds so the Respond to Webhook connection has no practical caption wait ceiling; provider/workflow errors must still return normally.

### Must preserve

- Keep the branch order `Download Video Binary → Prepare Face Match Path → Write Video For Face Recognition → Recognize Main Actor → Normalize Face Recognition → Prepare Gemini File Upload`.
- Keep Gemini responsible for script/OCR and caption rendering. Face images, embeddings and the downloaded video must not be sent to Gemini.
- `autoActor:false` remains compatible with the existing server-selected Actor template. `autoActor:true` may omit `actorId`.
- A matched result may replace only the optional `{{actor_contact}}` placeholder or legacy template `WAN-` contact line; new output is `Actor Name - WhatsApp URL` without the `WAN-` label. Unknown/error results use generic contact text only when that block is included and must not use a default or unrelated WhatsApp URL.
- `Execute Command` and `Write Binary File` remain enabled through `NODES_EXCLUDE=[]`; no passwords, API keys, webhook secrets or database credentials may appear in workflow JSON or command arguments.
- Temporary video cleanup belongs to `scripts/recognize_actor_face.py` and must run on success, unknown, dependency/model failure and recognizer failure.

### Dependencies and configuration

- Python packages: `opencv-contrib-python` and `mysql-connector-python`.
- Models: `models/face-recognition/face_detection_yunet_2023mar.onnx` and `face_recognition_sface_2021dec.onnx`.
- The Python script reads MySQL connection settings from the publisher `.env` without printing them.
- YuNet/SFace model license files are maintained by the OpenCV Zoo upstream repositories; keep the downloaded models in the local model directory.

### Required checks

- Parse the workflow JSON and run `node --test workflows/ai-social-caption-gemini-video.test.mjs`.
- Run the Python recognizer self-test with a temporary video and confirm fixed JSON output plus temporary-file deletion.
- Verify the live workflow is Published and active, the new nodes are visible, and only the Gemini workflow is active for webhook path `ai-social-caption`.
- Verify actual matched recognition only after a user supplies reference face photos and a test video; do not submit a real TikTok post during validation.

## [RULE: ai-caption.gemini-video]

### Purpose

Generate the video evidence and dynamic Malaysian Malay caption opening through Gemini while preserving the existing Publisher webhook contract.

### Must preserve

- Start the first generation stage with `gemini-3.6-flash`.
- If a provider/model error advances video analysis to a fallback, carry that `geminiModelIndex` into caption-variable extraction; never reset to a previously failed model within the same execution.
- If the current model returns a provider/model error, try the next configured candidate (`gemini-3.5-flash-lite`, then `gemini-3.1-flash-lite`); stop after the configured list is exhausted.
- If a successful video-analysis response contains neither usable speech nor OCR, retry the next configured model with the visual-evidence recovery prompt before continuing; keep a non-empty safe script after all configured attempts.
- A successful response must continue directly to the existing normalizer/template path and must not be duplicated on fallback models.
- Preserve the existing `success`, `title`, `script`, `caption`, `templateId`, `tags`, `opening`, `openingAnalysis`, `confidence`, `fallbackUsed` and `actorMatch` response fields.
- Keep opening generation natural and evidence-supported: allow 1–3 short paragraphs based on the strongest transcript/visual detail; do not force a fixed hook/context/value formula or generic question pattern. Use the configured fallback opening only when the model returns no usable opening.
- Read the sanitized `captionProfile` snapshot from the webhook. Model candidates, prompts, temperature, output limit, file polling limit/interval and fallback opening come from that snapshot, with safe defaults only when the field is absent.
- Keep video evidence and caption generation capability checks separate. Text-only providers must not receive video binary; until a provider adapter is configured, the workflow must fail visibly instead of silently calling Gemini for a different selected provider.
- Do not put API keys or credential values in workflow JSON. The project-specific `RH Motor Drive Gemini` `googlePalmApi` credential is the Gemini binding for this workflow; do not reuse `Header Auth account 2`.
- Accept the complete video array from the Publisher webhook in one execution; split selected videos only for per-file Gemini evidence, aggregate all evidence before the single caption-variable extraction stage, and return the existing single Publisher caption contract. Do not add an arbitrary one/three-file batch size, cooldown or scheduling layer.

### Required checks

- Parse `workflows/ai-social-caption-gemini-video.json`.
- Run `node --test workflows/ai-social-caption-gemini-video.test.mjs` and verify fallback advancement for both generation nodes.
- Verify the `Validate Video → Split Media` path, per-item Gemini evidence, `Aggregate Video Analyses`, and the original caption/template response fields.
- Run a real n8n execution separately to verify account quota/permission behavior; do not claim live fallback from static tests.

## [RULE: ai-caption.grok-workflow]

### Purpose

Provide an inactive, separately testable Grok caption workflow while the active Gemini workflow remains available as the production path.

### Inputs and outputs

- Input: the existing Publisher caption webhook payload with exactly one video URL, caption profile and server-resolved template.
- Video evidence: local Whisper/FFmpeg ASR plus the existing local subtitle OCR script; the original video binary is not sent to xAI.
- Output: Publisher-compatible `success`, `title`, `script`, `caption`, `templateId`, `tags`, `type`, `opening`, `openingAnalysis`, `confidence`, `fallbackUsed` and `actorMatch` fields.
- Test webhook: `ai-social-caption-grok-test`; this workflow must remain inactive until a deliberate production cutover.

### Must preserve

- Do not change or deactivate `AI Social Caption - RH Gemini Video` as part of this feature.
- Keep webhook secret validation, one-video validation, local project temp paths, existing FFmpeg/Whisper configuration and template/tag output contract.
- Use an n8n `openAiApi` credential named `Grok API` configured for xAI's OpenAI-compatible API. Never store key material in workflow JSON or prompt.
- Default caption model is `grok-4.7`; allow the existing caption profile's `captionModel` override.
- Only use supported dictionary tags supported by transcript/OCR evidence; never invent sales claims, prices, stock, finance, warranty or contact data.
- Preserve Actor-related response shape. This initial draft reports `actorMatch.status=unknown`; wiring local Actor recognition parity is required before a production cutover when `autoActor` is enabled.
- Do not activate or change Publisher settings until the user requests the cutover. The test path is intentionally distinct from `ai-social-caption`.

### Dependencies and limitations

- Local n8n must have `N8N_PROJECT_ROOT`, `NODES_EXCLUDE=[]`, the configured FFmpeg/Whisper model and the built-in `Execute Command` / `Write Binary File` nodes enabled.
- The `Grok API` credential must be configured with Base URL `https://api.x.ai/v1` and a user-provided xAI API key before any model execution can work.
- This first draft uses transcript and subtitle OCR as the video evidence. It does not sample video frames, so silent visual-only product details are not available to Grok.
- Provider/model response shape, credential compatibility, JSON mode and full Publisher contract remain unverified until an API key is configured and a real execution succeeds.

### Required checks before cutover

- Import the JSON as a separate inactive workflow and confirm its test webhook path.
- Bind the `Grok API` credential and run a safe test video through the test webhook.
- Confirm the actual model, JSON parsing, local temp cleanup, caption rendering, tags and complete response contract.
- Add local Actor recognition parity and frame sampling if required by the user's selected scope.
- Only after verification, align the production webhook path and ensure exactly one workflow is active for `ai-social-caption`.

## [RULE: lark-base.pending-bridge]

### Purpose

Bridge the configured Lark Base `Table 3` to the local Publisher/n8n Auto Post Pending flow without making Lark the runtime database authority or changing the Schedule Post page.

### Must preserve

- Keep local MySQL and the existing Publisher endpoints authoritative for upload, caption generation, settings and schedule creation.
- Keep `public/schedule-post.html` and the legacy `public/tiktok-post.html` compatibility route, visible Schedule Post behavior and existing API response contracts unchanged; long caption calls may use the Publisher's job endpoints.
- Create TikTok or Facebook schedules as Pending only during this integration; never call a real TikTok or Facebook publish worker from the bridge.
- Accept only the configured Base/table and field IDs. Do not silently fall back to the legacy Lark schema.
- Validate the independent webhook secret, reject missing/invalid payloads, enforce the shared `PUBLISHER_MAX_VIDEO_MB` video limit (default 300 MB) and write visible `Failed`/`Last Error` state on errors.
- Use record ID and Publisher Schedule ID idempotency guards so repeated webhook delivery or polling cannot create duplicate schedules or attachments.
- Keep Lark app credentials, Base credentials and webhook secrets in the Windows User environment or n8n credential storage; never place values in workflow JSON, source, logs or tests.

### Workflow contract

- `lark-base-tiktok-ingress.json` receives `POST /webhook/lark-base-tiktok-ingest` over HTTPS, returns `202` after validation and runs the local bridge asynchronously.
- `lark-base-tiktok-poll.json` runs every 30 seconds, establishes a first-run baseline, processes new Base video rows as a fallback, reverse-syncs TikTok schedules into Base, and repairs a missing `Video` attachment on an already-linked schedule.
- `scripts/lark-base-tiktok-bridge.js` owns attachment download/upload, calls `/upload`, `/api/ai-caption/jobs` plus its status endpoint, `/settings/tiktok-post` and `/schedules`, and writes the control fields plus generated content back to Base, including schedule `runAt` in `Publish At`, `Platform`, the text `Sync From` source field and compact `Sync Before`/`Sync After` values.
- The Base workflow is a best-effort event trigger; the poll fallback is required until live event delivery is confirmed for the target Base permissions and trigger configuration.
- Render the AI opening through the configured Caption Recipe before writing `Caption`; do not persist `type`, `openingAnalysis` or other analysis JSON as the user-facing caption. Clear `quickUploadPending` after generation.
- The current Base attachment schema does not support configuring `Video` as single-select; ingress and polling must retain the first attachment and remove extras.
- A linked TikTok schedule with a local `snapshot.images[0]` but an empty Base `Video` field must be repaired during polling without creating another record or schedule.
- Sync metadata must use `Platform` values `TikTok` or `Facebook`; the renamed `Sync From` text field must identify the current operation writer as `Lark Base` or `Auto Post`, and `Sync Before`/`Sync After` must contain the actual old/new values, with the changed field label only as context. Direction text such as `Schedule: Base` or `Schedule: Auto Post` is not valid Before/After content. Its field ID remains the former `N8N_LARK_SYNC_DETAIL_FIELD_ID` binding so existing records are preserved. Existing legacy `TikTok`/`TikTok Post` origins remain readable and are normalized on refresh. Existing Facebook quick-upload schedules are eligible for reverse sync. Base-originated TikTok and Facebook video ingress uses the configured Publisher target; an empty selected Facebook group list preserves personal-profile semantics.
- `Sync Status` maps Publisher `pending`/`running`/`done`/`stopped`/`failed` to Base `Pending`/`Running`/`Finished`/`Remove`/`Failed`. A cancelled or removed linked schedule must leave the Base row as a `Remove` tombstone. Changing that retained row back to `Pending` must recreate a TikTok or Facebook Pending schedule from its retained Title/Caption/Script/Publish At/Video fields; a Base row changed to `Remove` must delete its matching local schedule. The lifecycle backfill adds missing `Pending` and completed (`done`) quick-upload rows during the one-time status backfill; an unlinked Pending quick-upload schedule remains eligible even after that flag or the cursor has advanced. Already linked schedules are excluded by `Publisher Schedule ID`. Old terminal failures are not bulk-imported. A single schedule failure must not abort the remaining poll candidates.
- A physically deleted Base row must delete its matching local Auto Post schedule when the record-to-schedule link is known; History and publication-plan records remain separate durable records and are not cascaded by this bridge.
- Polling must persist a lightweight per-record snapshot of editable Base fields and use it to distinguish Base edits from TikTok-page changes. A Base `Caption`, `Title` or `Publish At` edit must update only its matching Pending schedule through the existing Publisher endpoints.
- A new Base row with a future `Publish At` uses that exact date/time for the first Pending schedule; an empty `Publish At` keeps the configured fixed-time fallback, while an invalid or past explicit value becomes visible `Failed` state.
- Transient `Processing` and `Failed` updates must use control-field updates and must not clear `Publish At`, Title, Script, Caption or Video; this keeps date-grouped views stable while the asynchronous caption job runs.
- Do not rewrite linked Base records on every poll. Update `Synced At` and other control fields only for a row whose schedule, attachment, status or Base-to-Publisher edit actually changed.
- Publisher transient network errors must include the operation name in `Last Error`; bounded retries are allowed for upload/caption/read operations, upload retries must use a stable idempotency key, and schedule creation must recover by matching `larkBaseRecordId` before creating or reporting another Pending schedule.

### Required checks

- Parse both source workflow JSON files and run `node --check scripts/lark-base-tiktok-bridge.js`.
- Run `node --test workflows/lark-base-tiktok-bridge.test.mjs`.
- Verify a test video within the configured video limit reaches Base `Processing` and then `Pending`, produces one local TikTok Pending schedule, and writes Title/Script/Caption/actor/tags back.
- Verify the reverse poll updates or creates one Base row for a page-created schedule and does not duplicate it on a second poll.
- Verify missing video, invalid file token, stopped n8n, wrong secret, caption failure and missing TikTok window produce visible failure state without publishing.

## [RULE: lark-drive.pending-to-base]

### Purpose

Synchronize direct `.mp4` files in the configured Lark Drive `PENDING` folder into the configured Lark Base metadata table through n8n.

### Base schema and filename contract

- Accepted format: `THEME_MOTOR MODEL_SA_TITLE.mp4` with exactly four non-empty underscore-separated sections.
- `THEME` is normalized to uppercase and must already exist as an option in the Base `THEME` single-select field.
- `MOTOR MODEL`, `SA` and `TITLE` retain their trimmed filename text.
- `SA` must be a text field or a single-select field. When it is single-select, the parsed name must already exist as an option (case-insensitive match); unsupported names are skipped with a visible reason instead of sending an invalid Base write.
- `ID` is the primary text field and uses `RHM_YYYYMMDD_NNN` (Malaysia date, three-digit daily counter); `TITLE` is a separate ordinary text field.
- `EDITED DATE` is a `datetime` field populated from the file's one-time upload timestamp (`created_time`) into the configured Drive `PENDING` folder in Malaysia time; it is not the n8n scan time.
- `VIDEO` and `THUMBNAIL` are attachment fields. The original Drive `.mp4` is uploaded to `VIDEO`; FFmpeg generates a first-frame JPG for `THUMBNAIL`.
- Non-`.mp4` files, folders, malformed names and unknown themes are skipped with a visible reason; they are never written as guessed metadata.

### Must preserve

- The Drive folder token, Base token and table ID must come from the dedicated Windows User environment variables `N8N_LARK_PENDING_DRIVE_FOLDER_TOKEN`, `N8N_LARK_PENDING_BASE_TOKEN` and `N8N_LARK_PENDING_TABLE_ID`.
- The script must resolve and validate the required fields `THEME`, `MOTOR MODEL`, `SA`, `TITLE`, `EDITED DATE` and `DRIVE LINK` from the live Base schema before writing.
- The script must resolve `ID`, `VIDEO` and `THUMBNAIL`, verify their types, and verify that `ID` remains the table primary field before writing.
- `DRIVE LINK` is the idempotency key. Repeated scheduled executions must not create a duplicate record for the same Drive file token/link. `ID` is a display/business identifier, not the deduplication key.
- If a record exists but an attachment upload was interrupted, the next run must recover the missing `VIDEO` or `THUMBNAIL` without creating another record.
- After the Base record has both `VIDEO` and `THUMBNAIL` attachments confirmed by a fresh Base read, rename the original Drive file to `<TITLE>.mp4`; if an attachment upload, readback or rename fails, leave the original filename unchanged so the next run can retry.
- If an existing record has a blank `EDITED DATE`, the next run may fill it from the same file's `PENDING` upload timestamp; a non-empty `EDITED DATE` must never be overwritten.
- `STATUS` is set to the existing `PENDING` option by default and can be disabled only with `N8N_LARK_PENDING_SET_STATUS=false`.
- No Lark app secret, OAuth token, API key or other credential may appear in the workflow JSON, source, tests or logs.
- A lock prevents overlapping scheduled executions from writing the same candidates concurrently.

### Workflow contract

- `workflows/lark-drive-pending-to-base.json` runs every 30 seconds and calls `scripts/lark-drive-pending-to-base.js` through the built-in n8n `Execute Command` node.
- The script uses the authenticated `lark-cli` user identity for Drive listing, Base schema reads, Base record reads and batch record creation.
- The normal execution returns JSON counts and skip reasons; an unavailable credential, missing configuration, schema mismatch or write error fails the n8n execution visibly.

### Required checks

- Run `node --check scripts/lark-drive-pending-to-base.js`.
- Parse the workflow JSON and run `node --test workflows/lark-drive-pending-to-base.test.mjs`.
- Run the script once with `--dry-run` against the configured Drive folder and Base table.
- With a real test file, verify one Base record is created with `ID=RHM_YYYYMMDD_NNN`, `THEME`, `MOTOR MODEL`, `SA`, `EDITED DATE` equal to the Drive upload date, `DRIVE LINK`, `STATUS=PENDING`, one `VIDEO` attachment and one `THUMBNAIL` attachment; run it again and verify no duplicate is created.

## [RULE: ai-caption.openai-workflow]

### Purpose

Provide a separate, inactive OpenAI caption adapter for safe testing without changing the active Gemini workflow or the production `ai-social-caption` webhook.

### Inputs and outputs

- Input: the existing Publisher caption request with exactly one video URL, the server-resolved caption template, the Recipe prompt and local transcription settings; provider/model profile fields are ignored.
- Video evidence: local FFmpeg/Whisper ASR and local subtitle/OCR script. The original video binary must not be sent to OpenAI.
- Output: Publisher-compatible `success`, `provider`, `model`, `title`, `script`, `caption`, `templateId`, `tags`, `type`, `opening`, `openingAnalysis`, `confidence`, `fallbackUsed` and `actorMatch` fields.

### Must preserve

- Use a distinct test path `ai-social-caption-openai-test`; keep the workflow `active=false` until the user deliberately imports, binds and tests it.
- Bind only the new n8n `openAiApi` credential named `RH Motor OpenAI Caption`; do not reuse the legacy `OpenAI account` credential and never put the API key in workflow JSON, prompts, command arguments or logs.
- Keep webhook-secret validation, one-video validation, local project path handling, the existing local transcription JSON contract and the fixed caption template structure. Whitelist only `captionPrompt`, `style`, `localWhisperModelPath`, `localWhisperModel`, `localFfmpegPath`, `localAsrLanguage` and `whisperQueueSeconds` from the incoming caption profile. Do not read or forward `captionProvider`, `captionModel` or provider fallback models. Use the saved `captionProfile.captionPrompt` to create a script-grounded opening; never substitute the fixed fallback opening when the model response is invalid.
- Keep the caption path staged: `Prepare OpenAI Caption Prompt` formats transcript/OCR evidence and the extraction instructions; `Generate Caption with OpenAI` receives the saved Recipe prompt once; `Normalize OpenAI Caption Variables` parses provider response envelopes and validates the dynamic opening; `Merge Script-Supported Tags` merges only approved, evidence-backed tags; `Render OpenAI Caption Template` fills the fixed layout; then `Apply Recognized Actor Contact` fills local Actor values.
- Send transcript/OCR text and approved template context to the OpenAI text node; do not connect video binary to that node. Pin this workflow to OpenAI `gpt-6-luna` and the `RH Motor OpenAI Caption` credential; do not add Gemini, another provider/agent, cross-provider model selection or provider fallback. OpenAI errors and missing or invalid 1–3 paragraph openings must fail visibly; do not use a fixed generic opening.
- Keep approved tag filtering evidence-based. Accept `tag` for the template variable and `tags` as a legacy alias while preserving the Publisher-compatible `tags` array. Support `{{opening}}`, `{{tag}}`, `{{actor}}` and `{{actor_contact}}`; retain `{{tags}}` compatibility. The model supplies only opening/tags. Actor values come only from the local recognition branch `Download Video → Prepare Face Match Path → Write Video For Face Recognition → Recognize Main Actor → Normalize Face Recognition` before local transcription. Populate `{{actor}}` from the matched Actor name and `{{actor_contact}}` from the local contact replacement contract (`Actor Name - WhatsApp URL`); unknown/error matches use a blank Actor name and generic contact text when those placeholders are present.
- Do not change Publisher settings, the active Gemini workflow, production webhook ownership, schedules or Facebook/TikTok publishing as part of this adapter.

### Dependencies and limitations

- n8n must have the new `RH Motor OpenAI Caption` credential configured with the user-created OpenAI API key; the key must remain inside n8n credential storage.
- n8n must have `N8N_PROJECT_ROOT`, `NODES_EXCLUDE=[]`, the local FFmpeg/Whisper configuration and the built-in `Execute Command` and `Write Binary File` nodes enabled.
- The OpenAI text model is fixed at `gpt-6-luna`; no incoming caption profile can override it. OpenAI's model catalog includes GPT-6 Luna; verify current API access with the configured credential when testing. Prior live execution `#292337` verified local transcription, Actor match, tag filtering and template rendering on the earlier default model. The current Publisher profile is Gemini-based and previously caused a visible resource-not-found error when its model was passed through; this adapter must discard provider/model/fallback fields at validation.

### Required checks

- Parse `workflows/ai-social-caption-openai.json` and run `node --test workflows/ai-social-caption-openai.test.mjs`.
- Run the full n8n workflow test set and the project Node test set; scan workflow source for secret-like values.
- In n8n, create or select only `RH Motor OpenAI Caption`, run its credential/provider test, then call the distinct test webhook with a safe video and confirm the response contract, OpenAI provider/model, evidence-backed caption and no schedule/publish side effect.
