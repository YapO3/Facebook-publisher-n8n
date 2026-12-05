# Code Rules

## Active project scope: FB_Publisher_n8n

- The authoritative project is `C:\xampp_8.2\htdocs\FB_Publisher_n8n`.
- The active runtime is web-only with `LOCAL_DATABASE_ONLY=1`, `LOCAL_DATABASE_MYSQL=1`, isolated MySQL database `fb_publisher_n8n_2`, port `3011` and `PUBLISHER_SCHEDULER_MODE=external`.
- n8n is limited to external Schedule triggering/dispatch; Node.js remains the authority for task execution, Playwright, Account Windows, History and Timeline.
- Sections that describe `FB_Publisher_local`, shared `fb_publisher`, Lark-primary persistence or Electron startup are compatibility or historical references only unless the user explicitly re-enables them for this checkout. They must not override the active n8n configuration.
- Historical rules remain in this file for traceability; new changes must be written against the n8n files, routes, data and runtime actually present in this checkout.

## [RULE: n8n.source-authority]

### Purpose

All n8n work belonging to `FB_Publisher_n8n` is developed and maintained inside this checkout. The bundled `n8n/` directory is the sole project source of truth for workflows, scripts, prompts, configuration, tests and non-secret model assets.

### Must preserve

- Create and modify project n8n files only under `C:\xampp_8.2\htdocs\FB_Publisher_n8n\n8n`.
- Keep workflow, script, prompt, configuration and test paths relative to the bundled directory or derive them from `N8N_PROJECT_ROOT` and `PUBLISHER_PROJECT_ROOT`.
- Keep n8n credentials, API keys, webhook secrets, `.env`, browser profiles and runtime output outside shareable source files.
- Keep Node.js as the authority for Publisher task execution, Playwright, persistence, History and Timeline; n8n remains the external trigger/dispatch and caption integration layer defined by the active runtime rules.

### Restrictions

- Do not create new `FB_Publisher_n8n` workflows or related source files in `C:\Users\User\Documents\ChatGPT\n8n`.
- The external directory may be read as a legacy backup or migration source only; it is not the active source of truth and must not receive project changes.
- Do not copy n8n runtime output, temporary media, execution exports or credentials into the project package.

### Dependencies and checks

- `n8n/README.md`, `n8n/start-n8n.ps1`, `n8n/workflows/`, `n8n/scripts/`, `n8n/prompts/`, `n8n/config/`, `n8n/models/` and `n8n/test-data/`.
- After changes, parse workflow JSON, run the relevant n8n tests/validators, scan for stale absolute paths and confirm no secrets or runtime data were added.

## [RULE: local-database.authority]

### Purpose

`FB_Publisher_n8n` is the n8n-integrated web-only Publisher project. When `LOCAL_DATABASE_ONLY=1` and `LOCAL_DATABASE_MYSQL=1`, the isolated XAMPP MySQL database `fb_publisher_n8n_2` is the durable authority for the five core application data areas represented by the Base tables: `Draft`, `Schedule`, `Groups`, `Account` and `History`, plus append-only plan publishing records. SQLite is runtime-only and in-memory in this mode. The separate `FB_Publisher_local` project is not this checkout's data or code authority.

### Must preserve

- Existing `fb_publisher_n8n_2` records remain authoritative; no records are implicitly imported from `fb_publisher_n8n`, `FB_Publisher_local` or another checkout.
- Existing web routes, Draft/Schedule/History behavior, Groups/Account operations, Playwright publishing and Account Window profile management remain available.
- Uploaded media stays inside the target project's `uploads/` directory. MySQL Draft and History rows keep `photoSource` records containing the local file path and storage origin.
- `/images/*` remains restricted to the target project's upload directory and existing full-media preview behavior remains available.
- `PublishPlan`, `PublishPlanVersion`, `PublishResult` and `PublishMetricSnapshot` are loaded and synchronized with the SQLite runtime mirror. They must never be cascaded from Draft or History deletion/clear operations.
- Plan snapshots must exclude account credentials and preserve the exact content/version associated with every publication.
- Timestamp columns that participate in MySQL secondary indexes must use bounded types such as `VARCHAR(40)` so their composite keys stay within InnoDB's key-size limit.
- Startup failures in this mode must be reported as local database initialization failures; Lark Base initialization messages apply only when local mode is disabled.

### Restrictions

- Local mode must not call Lark Base, perform remote pull, or require Lark credentials.
- Do not copy `.env`, `publisher.db`, account records, browser profiles, runtime logs or existing uploads from `FB_Publisher_local` or another checkout into this project.
- Electron is not a target launch path for this checkout; the web server must start with `node server.js` or `start.bat`.

### Dependencies and checks

- `server.js`, `src/local-database.js`, `src/mysql-local-database.js`, `src/account-window-manager.js`, `uploads/`, MySQL schema setup and the existing Account Window web routes.
- Run syntax checks, start the web server with `LOCAL_DATABASE_ONLY=1` and `LOCAL_DATABASE_MYSQL=1`, verify `/runtime-info`, `/lark-base/status`, `/accounts`, `/groups`, `/drafts`, `/schedules` and `/history`, then perform an authorized controlled upload/MySQL read-back check.

> n8n project override: this checkout uses local port `3011`, `MYSQL_DATABASE=fb_publisher_n8n_2` and `PUBLISHER_SCHEDULER_MODE=external`; n8n performs the external Schedule trigger/dispatch while Node.js remains the task execution authority.

## [RULE: accounts.selector-options]

### 对应代码

- File: `public/js/account-widget.js`, `public/js/account-step.js`, `public/js/marketplace.js`, `public/js/drafts-page.js`, `public/js/groups-page.js`
- Function: `isPublisherAccountSelectable` and the Group Post, Marketplace, Draft and shared account option renderers
- Route: `GET /accounts`
- Model: current saved account provider, including Lark-primary runtime data

### 功能用途

统一判断哪些已保存账号可以出现在发布相关 account selector 中。账号选择不能依赖 email 字段，因为 email 是可选的 display/login identifier，而 `id` 与 `name`/`fbName` 才是当前发布目标和显示身份的必要字段。

### 必须保留

- 账号必须有非空 `id`，并且至少有 `name` 或 `fbName` 才能进入 selector。
- `email` 有值时继续显示；没有 email 时仍可选择账号，不得把有效账号误显示为没有账号。
- Group Post、Marketplace、Drafts、Schedule 的 Draft read-only modal 和 Account Window/shared account switch 必须使用同一 eligibility predicate。
- 选择账号只保存目标 account ID/快照；Facebook session 切换、Account Window readiness 和 identity verification 仍由现有发布任务处理。
- 不得读取、显示或存储 password、cookie、token、profile internals 或其他 credentials。

### 修改限制

- 不改变 `/accounts` response shape、Draft/Schedule 数据结构、account links、publish queue 或 Account Window routing。
- 不因缺少 email 而自动创建、猜测或替换账号。
- 不把此 predicate 用作 Facebook 登录成功或 Marketplace eligibility 的证明。

### 依赖与检查

- Dependencies: `GET /accounts`, account widget, Group Post account step, Marketplace account step, Draft account picker, Schedule read-only Draft snapshot and Groups account-link picker.
- Run `node --test tests/account-selector-options.test.js`, syntax-check every changed JavaScript file and run the complete Node test suite.
- Verify the live `/accounts` response with a valid id/name but no email renders in each relevant selector; browser click-through and live Facebook behavior remain separate checks.

## [RULE: marketplace.location-dictionary]

### 功能用途

为 Marketplace 的 Location picker 提供与 Facebook `Vehicle for sale` Location autocomplete 可匹配的地点标签。

### 输入与输出

- Input: Facebook 页面实际显示的地点标签；马来西亚重点地点须以 Facebook autocomplete 的实际文字为准。
- Output: `public/js/dictionary.js` 中的 `LOCATION_DICT`，供 Marketplace、Drafts 和 History 的 location 控件使用。

### 必须保留

- 只加入实际观察到的 Facebook location label。
- English Facebook UI/autocomplete is authoritative; do not mix Chinese-language labels into `LOCATION_DICT`.
- 保留马来西亚重点城市的覆盖；如果 Facebook 使用别名或不同后缀，使用 Facebook 原文。
- 地点名称保持可被现有前端不区分大小写的包含匹配使用。

### 修改限制

- 不把 Facebook 的签到地点页或 `people checked in here` 辅助文字当成城市标签。
- 不改变 `LOCATION_DICT` 的数组接口或 Marketplace picker 的筛选逻辑。
- 不把截图中的示例地点当成完整的 Facebook 地点清单，必须有当前页面证据。

### 依赖与检查

- 依赖：`public/js/dictionary.js`、`public/js/marketplace.js`、`public/partials/market.html`。
- 修改后运行 `node --check public/js/dictionary.js`，并在 Facebook Marketplace Location 中核对重点地点可见性。

## [RULE: accounts.status-snapshot]

### 功能用途

在 Accounts 页面打开只读的 Facebook status snapshot，区分已知的当前浏览器登录状态与尚未验证的 Marketplace / Account Status 项目。

### 必须保留

- Status 窗口必须显示 Login status、Account Status、Marketplace access、listing test、exact error、checkpoint/verification、last checked 和 evidence path。
- 未经后台真实检查的项目必须显示 `Not checked`，不能把登录成功推断成 Marketplace 可发布。
- Status 操作不得发布、删除、申诉或修改 Facebook 设置。

### 依赖与检查

- 依赖：`public/partials/accounts.html`、`public/js/accounts.js`、`public/css/accounts.css`。
- 检查：Accounts 页面每个账号显示 Status 按钮；点击后打开 modal；状态字段完整且未验证字段保持 `Not checked`。

These rules describe behavior confirmed from the current checkout. They are not a replacement for tests or for the user's explicit change request.

## [RULE: drafts.schema]

### 对应代码

- File: `src/mysql-local-database.js`
- Function: `ensureDraftSchema`, `loadIntoRuntime`, `syncAll`
- Tables: MySQL `Draft`, local-only MySQL `DraftRuntime`, transient SQLite `drafts`

### 功能用途

Keep the durable local MySQL `Draft` table aligned with the required Draft fields while preserving the existing runtime/API contract used by Drafts, Schedule and Facebook publishing.

### Required durable Draft fields

- `draft_id`, `title`, `mode`, `description`, `image`, `listing_type`, `price`, `brand`, `model`, `year`, `mileage`, `fuel_type`, `transmission`, `location`, `upload_date`, `status`.
- `fuel_type` and `transmission` are first-class nullable Draft columns and are also projected into the legacy-compatible `/drafts` `extra` object for existing Publisher, Draft and Schedule consumers.
- `image` stores the validated local upload filename list as JSON text in local MySQL; it is not a raw data URL or credential-bearing payload.
- AI Social rows are mirrored into MySQL `AiSocialContent` with title, caption, script, JSON asset paths and metadata; only new saves populate this table and old SQLite rows are not backfilled.

### Must preserve

- Existing `/drafts` JSON shape and transient SQLite columns remain available to application callers.
- `DraftRuntime` stores local execution compatibility data not present in the normalized Draft schema: account snapshot, groups, message HTML, photo-source metadata and Marketplace-only values such as vehicle type and promote setting. `fuelType` and `transmission` are mirrored in `extra` for API compatibility while their authoritative values are the `fuel_type` and `transmission` Draft columns.
- Schedule snapshots continue to contain the account/group/media data needed for reproducible scheduled work.
- Fuel type values include Diesel, Electric, Gasoline, Flex, Hybrid, Petrol, Plug-in hybrid and Other; Transmission values include Manual transmission and Automatic transmission.
- Marketplace Drafts created or edited from Content Library must preserve both values in the `/drafts` `extra` object so the normalized MySQL `Draft` columns, Draft editor and Schedule snapshots receive them.
- Existing rows are migrated into the normalized Draft table and the previous physical table is retained under a recoverable `Draft_legacy_*` name.

### Modification limits

- Do not delete or overwrite the legacy table during the one-time migration.
- Do not expose `DraftRuntime` as a second public Draft API or allow it to become an independent logical Draft store.
- Do not store passwords, cookies, access tokens, browser profiles or raw media binaries in either Draft table.

### Validation

- Check the MySQL `Draft` column list after initialization, including `fuel_type` and `transmission`; old normalized tables must be upgraded with nullable `ALTER TABLE` columns without a rebuild or data loss.
- Restart the local MySQL runtime and verify normalized Draft rows hydrate the legacy-compatible `/drafts` response.
- Save and update one controlled Group and Marketplace Draft, run a MySQL read-back, and verify Schedule snapshot creation still retains account/groups and Marketplace fields.

## [RULE: ui.content-library]

### Purpose
Provide one English-only Content Library page with Group post and Marketplace tabs for reusable copy and ordered media.

### Required behavior
- General Content Library and Marketplace Content Library share one page and switch through the top tabs.
- The Group panel has Add General Copy and Import content actions, but no add-group action.
- Importing saved Group content copies only the description and ordered media; it never overwrites the new copy name.
- Marketplace listing copy captures name, price, model, year, brand, mileage, required fuel type and transmission, description, location and ordered media. In the Add Listing Copy modal, Fuel type and Transmission appear between Mileage and Product description.
- Name and upload-date sorting remain available on both tables.
- Each Name or Upload date header must toggle its own field; the header, select value and rendered row order must share one sort state.
- Name sorting is case-insensitive and numeric-aware; date sorting compares parsed datetime values and uses a stable tie-breaker.
- Both General and Marketplace modals use the same two-layer Import UI: choose the content family first, then search and sort saved records before importing.
- Library tables default to 10 displayed rows and support an explicit `All` option with accurate footer ranges and pagination.
- The Group Content Library panel does not show a top-level Import content button; import remains available inside the copy modal.
- User-created content is loaded from and saved through the existing `/drafts` API; this is the only user-facing Draft creation flow. Publisher/Schedule flows must not POST new Draft rows. The server queues the configured Lark `Draft` table sync.
- Content Library supports the shared application-shell lifecycle: bind page handlers and load `/drafts` on entry, release page subscriptions/timers and obsolete reads on exit, and mount cleanly when revisited without duplicate handlers.

### Scope limits
- Reuse the existing `/drafts`, `/drafts/update`, `/drafts/delete` and `/upload` validation paths; do not add client-side Lark credentials or a second persistence store.
- Keep the existing Draft/Schedule fields and Lark-primary runtime compatible; Content Library writes must not bypass the `publishingWork` sync queue.
- A browser success message is not proof of Lark persistence; verify the local API result and, when requested, read the target Base `Draft` table back.

### Validation
- Run `node --check public/js/content-library.js`.
- Verify Sidebar entry/return to Content Library does not reload the document, rebinds modal/table handlers, and refreshes `/drafts` once per mount.
- Load `content-library.html` in the local browser and verify tab switching, both modals, saved-content import, mixed media ordering and table sorting.
- Verify `/drafts` returns the saved record and the configured RH MOTOR BASE `Draft` table contains the mapped fields after the sync queue settles.
- Click both Name and Upload date headers on Group and Marketplace tables and verify the selected sort value and row order agree.

## [RULE: lark-base.content-library-draft]

### Purpose
Persist Content Library Group and Marketplace records through the existing Draft runtime and the configured RH MOTOR BASE `Draft` table.

### Field mapping
- Stable identity: local Draft `id -> draft_id`; all updates use `draft_id`, never duplicate `title` occurrence order.
- Group copy: `name -> title`, `mode -> groups`, `message -> description`, ordered uploaded media filenames -> `image`, Draft `savedAt -> upload_date`.
- Marketplace listing: `name -> title`, `mode -> marketplace`, description, `listing type`, `price`, `brand`, `model`, `year`, `mileage`, `location`, ordered uploaded media filenames -> `image`, and Draft `savedAt -> upload_date`.
- Draft lifecycle maps to `status`: `Active` records are shown and `Deleted` records are retained but hidden.
- `upload_date` is a Base `datetime` field; Content Library formats it as a date only.

### Required behavior
- Browser code calls `/drafts`, `/drafts/update`, `/drafts/delete` and `/upload`; it never contains Lark credentials or calls Lark directly.
- Server writes continue through the existing `publishingWork` auto-sync queue and the configured `Draft` table mapping.
- Draft saves must remain compatible with existing Drafts, Schedule, retry and publish flows.
- Delete is a soft delete: write `status=Deleted` locally and to Base; do not physically delete the Draft record.
- Deleted Drafts must not be scheduled or published.
- Remote Draft attachment names must be hydrated into local `uploads/` through the Base attachment download command before the Content Library preview uses `/images/*`.
- Content Library subscribes to `/state-stream`; `drafts` and `lark-base` notifications trigger a fresh `/drafts` read without a process restart.
- Image and video files use the existing upload validation and attachment promotion path; do not store raw data URLs in Draft records.

### Validation
- Check `/lark-base/status` reports `connected`, `primaryReady=true`, `autoSync.enabled=true`, no pending scopes and no last error.
- Save one controlled Content Library record, read `/drafts`, wait for auto-sync, then read the Base `Draft` table back by `title` and verify the mapped fields.

## [RULE: launcher.desktop-content-entry]

### Purpose
Keep the Electron Desktop startup page aligned with the requested Content Library UI instead of silently opening a different web page.

### Required behavior
- `desktop/main.js` must resolve a same-origin Desktop start URL from `PUBLISHER_DESKTOP_START_PAGE`.
- The default Desktop start page is `/content-library.html`.
- The web fallback and Electron may use different startup paths only when the difference is explicit, documented and separately verified.
- Existing readiness polling, splash behavior, same-origin navigation guards and shutdown behavior must remain intact.

### Validation
- Run `node --check desktop/main.js`.
- Inspect the resolved Desktop start URL and verify the Electron window loads the same Content Library page after restart.
- Verify the web page separately at `http://127.0.0.1:<port>/content-library.html`.

## [RULE: ui.publisher-workspace]

### 功能用途

为 Group Post 与 Marketplace 发布工作区提供统一的 SnapPost 参考视觉样式。

### 必须保留

- 只改变页面表现层，包括 shell、卡片、表单、编辑器、媒体区、群组选择区和底部 action bar 的颜色、间距、边框、排版与响应式布局。
- 保留现有页面脚本、事件处理器、account/group selector、发布、日志和主题/rail 行为。Group Posting 与 Marketplace 均不加载 `post-message.html` 与 `media.html`；两者都从 Content Library picker 取得文案和有序媒体并传入原发布快照。Marketplace Listing 仍保留其描述/字段控件和媒体预览；图片使用 `<img>`，视频使用静音 inline `<video>` 显示首帧。Draft 仅由 Content Library 创建；Publisher 页面不提供保存 Draft 入口。
- `publisher-ui.js` is force-loaded on every shared-shell visit to Group Post or Marketplace. Keep its initialization re-entrant: do not leave top-level global `let`, `const` or `class` declarations that make a second classic-script load throw; cleanup must remove generated tabs before the next mount rebuilds them. `tests/publisher-ui-remount.test.js` must verify repeated evaluation in one document context.
- 保留现有 API、数据字段、表格内容、发布任务、权限保护和错误状态。
- Publisher/Marketplace 的默认与 Light theme 视觉基准与 Content Library 一致：浅色 Sidebar、`#f3f6fb` 页面背景、白色卡片、蓝色 action、统一圆角与间距；Dark theme 仍可通过现有 theme control 选择。

### 修改限制

- 除非用户明确要求改变发布数据流，不修改 `server.js`、SQLite schema、`data/`、`uploads/`、`fb-profile/` 或发布业务逻辑。Publisher 群组列表及发布前账号关联跳过规则只按 `[RULE: publisher.group-lists]` 的范围修改。
- 不删除或重命名仍在使用的功能 DOM hooks；Group Posting 已明确移除的 message/media partial hooks 不再是该页依赖。参考样式必须通过 scoped CSS 覆盖实现。
- 不新增固定的业务数据、表格记录或虚构的发布状态。

### 依赖与检查

- 依赖：`public/partials/sidebar.html`、`public/css/reference-ui.css`、`public/css/style.css`、`public/js/theme-preload.js`、`public/js/theme.js`、`public/js/publish-workflow.js`、Group Post/Marketplace partials 与现有页面脚本。
- Publisher sticky actions include Publish and applicable navigation controls only; do not add a Save Draft action.
- 修改后运行受影响 JavaScript 的 syntax check，检查完整 diff包含 UI、schedule snapshot 与对应 API/rule 更新，并在本地浏览器查看 Group Post 与 Marketplace 的 Light desktop/narrow layout、Submit requirement feedback、selected saved content 的 Schedule 分支和 duplicate-title regression。

## [RULE: lark-base.simple-tables]

### 功能用途

维护 RH MOTOR BASE 中供 SnapPost Ver 运行使用的简化 `Draft`、`Schedule`、`Groups`、`Account` 与 `History` 表结构，并保留旧表作为可恢复备份。

### 必须保留

- 既有 `Group Directory`、`Account Registry`、`Publishing Work`、`Publish History` 和 motor tables 只作为历史备份保留，不能因为切换而被删除或清空。
- 新表字段必须按远端已创建的 schema 使用；字段类型、select options 和附件字段不得由同步器擅自改变。
- `Schedule` 没有 status、finishedAt、draftId 等运行控制字段；从 Base 恢复的排程必须默认为 stopped，禁止因为缺少状态而自动重播 Facebook 操作。
- Base 写入后必须执行受控 read-back；`title`、`group URL`、`fb account` 等逻辑键只允许按明确字段匹配，不能把模糊标题当作跨记录唯一 ID。
- `password`、`2fa passkey` 和 `cookie` 属于敏感字段；同步器不得读取、上传、返回或写入日志，其中 Cookie 永远不进入 SnapPost runtime。

### 修改限制

- 新简化表成为 runtime authority 前必须先完成初始迁移和 read-back；不允许在新表为空时启动并把空结果当成已迁移数据。
- 新表缺少的 sections/folders、account-window 配置和 Marketplace 扩展字段不再进入 Base 持久化映射；相关 UI 必须显示可用范围，不得伪造数据。
- Lark API quota 不可用时不得开启高频 remote pull 或无限重试；需保留可见错误和人工恢复路径。

### 依赖与检查

- 依赖：`data/lark-base.json`、`src/lark-base-config.js`、`src/lark-base-sync.js`、`src/lark-base-primary.js` 与远端五张简化表。
- 修改后必须检查 schema、唯一键、敏感字段过滤、local-to-Base 写入 read-back、Base-to-local 冲突行为，并运行受影响 JavaScript syntax checks 和现有测试。

## [RULE: lark-base.sync]

### 对应代码

- File: `src/lark-base-config.js`, `src/lark-base-sync.js`, `server.js`, `data/lark-base.json`
- Function: `loadLarkBaseConfig`, `createLarkBaseSync`, `buildLocalRecords`, `sync`
- Routes: `GET /lark-base/status`, `POST /lark-base/sync`, `POST /lark-base/reload`
- External client: Windows `lark-cli` using the configured Lark user identity and the `Friday_GuanJia` bridge profile environment

### 功能用途

Use the five requested RH MOTOR BASE tables (`Draft`, `Schedule`, `Groups`, `Account`, `History`) as the SnapPost Ver persistence authority while mirroring local runtime mutations to Base and reading back the same runtime scopes. Local SQLite remains a backup/bootstrap source only.

### Input and output

- Input: local write/state events automatically queue an allowlisted scope; the manual sync endpoint accepts optional `scopes` (`groups`, `accounts`, `publishingWork`, `history`) and optional boolean `dryRun`; the runtime reload endpoint accepts `groups`, `accounts`, `publishingWork` and optional `flushPending` for a debug refresh that settles queued uploads first.
- Output: connection status, remote-pull state, per-table existing/local/created/updated/skipped counts with upload read-back verification, or controlled runtime reload counts.

### Must preserve

- Existing local SQLite, JSON data, Facebook publishing, Account Window, Schedule, History and Timeline behavior.
- The simplified schema uses `title` for Draft/Schedule/History logical matching, `group name` for Groups and `fb account` for Account; duplicate titles are retained but remain an inherent conflict boundary because the requested schema has no local-ID fields.
- Draft and Schedule data are mirrored into separate `Draft` and `Schedule` tables; Timeline is reconstructed from `History` and is not a separate Base table.
- Existing Lark records are read before writes; batches are limited to 200 records and a sync is serialized.
- Primary-runtime startup reads the independent configured Lark tables concurrently, but still waits for every selected table to complete before exposing the runtime as ready; this changes latency only, not data authority or table completeness.
- Before the first Base startup probe in each process, verify the Lark `user` identity with `auth status --json --verify`; retry a transient non-ready result up to three times, then surface user authorization failure separately from Base metadata or table-read failures.
- Publisher launchers must inject `LARK_CHANNEL=1`, `LARK_CHANNEL_PROFILE=Friday_GuanJia`, the profile-specific `LARK_CHANNEL_HOME`, `LARK_CHANNEL_CONFIG` and `LARKSUITE_CLI_CONFIG_DIR`; do not fall back to the bridge root config or a different CLI profile.
- `dryRun` must never issue record create/update calls.
- Draft and History image fields use the new `image` Attachment field; initial migration intentionally left attachments empty, while future controlled uploads use the dedicated attachment command.
- Group refs and Marketplace fields are flattened into the requested scalar fields (`groups`, `listing type`, `price`, `brand`, `model`, `year`, `mileage`, `location`, `description`). Sections/folders, account-window settings and other omitted legacy fields are not persisted in the new schema.
- Imported Schedule rows without a status field are restored as `stopped` and must never auto-replay a Facebook action.
- Group, account/window, draft, schedule, history/timeline and account-post-state changes must queue their corresponding scope; queueing is debounced and retried without blocking the local operation.

### Security and restrictions

- Use `--as user` and the configured Base/table mapping; do not print or return tokens, CLI payloads, `.env` values or full CLI output.
- Do not upload currentPort, profilePath, cookies, passwords, 2FA passkeys, access/refresh tokens, secrets, browser profiles, Auto Join data or the local database binary. The new `Account` schema keeps credential-named columns for manual compatibility only; SnapPost automatic sync excludes them and never returns them through `/accounts`. User-selected media may be uploaded only to the configured `image` Attachment field; local file paths and media binaries must not be written into ordinary text fields.
- Redact credential-like keys inside JSON snapshot/extra values; preserve ordinary user message text as stored local content.
- Real manual writes require the existing Admin Mode; automatic runtime writes are queued after successful in-memory mutations. Lark failure must be visible in status and must not write the local backup database or silently replace Lark data.
- Runtime read-back is limited to the configured five tables and must update transient in-memory runtime data only; it must not write remote values into `publisher.db` or local JSON files. Remote refresh must not queue a mirror write-back, so a manual Base edit cannot be immediately overwritten by the refresh notification.
- Remote reads must not silently replace an in-flight local sync. If local scopes are pending or syncing, defer the read and let the next interval/manual retry run after the local mirror settles.
- Account page deletion is a soft delete that writes `Status=Deleted`; it must not delete the Base record or its Account Window/Profile configuration. Attachment sync is append-only and must not remove existing Lark attachments automatically.
- Group deletion in Lark-primary mode is a soft delete: the Group Directory record remains and is mirrored with `Status=Deleted`; `Inactive` and `Deleted` Group rows remain available for status-preserving sync but are hidden from the active Groups runtime.
- Section and Folder deletion in Lark-primary mode is also a soft delete in the sync projection: the local active runtime hides the removed item while its tombstone remains available for the next Group Directory upload with `Status=Deleted`.
- After non-dry-run record create/update batches, sync must reread the affected table and fail visibly when the remote record is missing or any configured field does not match the intended value; comparison must not expose credential values.

### Dependencies and checks

- Dependencies: `publisher.db`, `data/accounts.json`, `data/account-windows.json`, `data/groups.json`, `data/group-sections.json`, `data/group-folders.json`, `plugins/advanced-tools/public/data/motor-list-local.json` and the configured Lark CLI. On Windows, when no explicit `LARK_CLI_PATH` or file setting exists, resolve the standard user-level `%APPDATA%\\npm\\lark-cli.cmd` path so Explorer startup does not depend on PATH inheritance.
- Run `node --check src/lark-base-config.js`, `node --check src/lark-base-sync.js`, `node --check src/lark-base-primary.js`, `node --check server.js` and `node --test tests/*.test.js`.
- Run a real Lark `status` read and a real `dryRun`; do not describe dry-run as an actual write or live Facebook verification.

## [RULE: lark-base.primary-runtime]

### 对应代码

- File: `src/lark-base-primary.js`, `src/accounts.js`, `src/account-window-manager.js`, `server.js`
- Function: `createLarkPrimaryRuntime`, `createRuntimeDatabase`, `createWriteThroughDatabase`
- Runtime boundary: Lark Base records load into memory; the file SQLite database is not the runtime write target.

### 功能用途

Use Lark Base as the persistent data authority while preserving the existing synchronous SQL-facing application code through an in-memory runtime database and in-memory Groups/Accounts providers.

### 必须保留

- Server startup must initialize from Lark Base before accepting application traffic; if Lark Base cannot be initialized, do not silently fall back to local SQLite.
- Runtime SQL reads operate on transient memory; runtime writes update memory and queue the corresponding Lark scope (`groups`, `accounts`, `publishingWork` or `history`).
- Account Window profile paths remain locally derived runtime paths and are never uploaded to Lark Base.
- Existing API response shapes and Facebook Account Window routing remain compatible as far as the migrated Lark fields allow. Normalized Lark fields must be converted back into the existing local JSON-shaped runtime columns in memory so the application contract is unchanged.
- Desktop startup may load Accounts, Groups, all Schedule records and the 50 most recent Draft records first; the remaining Draft records, full History and Motor Image records load in the background after the HTTP server is ready. Schedule records must not be truncated because the scheduler must not miss future work.
- Deferred Lark hydration must merge into the existing in-memory runtime database without writing remote records or the local SQLite backup, then notify affected REST consumers through the existing state stream.

### 修改限制

- Do not write new Draft, Schedule, History, Group, Account or Motor catalog data to `publisher.db`, `data/accounts.json`, `data/groups.json`, `data/group-sections.json`, `data/group-folders.json` or `plugins/advanced-tools/public/data/motor-list-local.json` after primary initialization.
- Do not treat the in-memory runtime as durable storage; successful Lark persistence is the durable write result.
- Do not implement Lark-to-local overwrite or automatic destructive delete propagation. Account Registry `Password` is hydrated only into the in-memory account provider for user-triggered Account Check auto-login; it must not be written to local backup files during remote refresh or included in any public response.
- A background-load failure must remain visible through Lark status/runtime diagnostics and must not make the already-ready critical runtime appear to have failed.

### 依赖与检查

- Dependencies: `lark-base-sync`, `publisher.db` schema as a read-only bootstrap, Lark Base `Group Directory`, `Account Registry`, `Publishing Work`, `Publish History` and `Motor Image` tables.
- Run `node --check src/lark-base-primary.js`, `node --check src/accounts.js`, `node --check src/account-window-manager.js`, `node --check server.js` and `node --test tests/*.test.js`.
- Confirm `/lark-base/status` reports `connected` and `primaryReady=true`; confirm application GET routes read the same Lark-derived counts; confirm a controlled new/updated record is present in Lark after the queue completes.

## [RULE: accounts.soft-delete]

### 对应代码

- File: `src/accounts.js`, `src/lark-base-primary.js`, `server.js`, `src/account-window-manager.js`, `src/lark-base-sync.js`
- Function: `accountStatus`, `activeAccounts`, `mergeAccountRegistry`, Account Registry mapping and `/accounts/delete`
- Route: `POST /accounts/delete`; Lark Base `Account Registry.Status`
- Model: Lark Base `Account Registry` and the in-memory active-account provider

### 功能用途

将 Accounts 页面删除转换为可恢复的 soft delete，并让 Lark Base 的 `Status` 成为账号是否可出现在 Publisher 页面中的控制值。

### 必须保留

- `Status` 只能是单项选择 `Active`、`Inactive` 或 `Deleted`；缺失值按 `Active` 兼容处理。
- 页面删除只将对应 registry record 标记为 `Deleted`，并从 active account provider、Account Window listing、Group Post、Marketplace、Draft、Schedule、Check 和 Switch 入口隐藏。
- `Inactive` 账号表示暂时不确定或停用；它保留 registry、Profile、Window 和 Group links，但同样不进入 active account provider，不能参与发布或账号任务。
- Deleted account 的 Account Registry record、Account Window 配置、Profile folder 和既有 Group links 必须保留，不能物理删除。
- Publisher 启动和 allowlisted runtime reload 都从 Lark Base 读取账号状态；用户在 Lark Base 把同一 record 改回 `Active` 后，下一次定时/手动 reload 必须恢复账号。`Inactive` 和 `Deleted` 仍不进入 active account provider。
- 页面新增/修改账号仍通过现有 Account Registry sync 写入，不得上传密码、cookies、tokens 或 Profile 内容。

### 修改限制

- 不通过账号删除 route 直接删除 Lark record、Account Window config、Profile folder 或 Group links。
- 不把 `Deleted` account 用于 Facebook publishing、Account Window acquisition、group management、Schedule 或 Retry。
- 当前运行中的 Publisher 不自动覆盖 Lark Base 手动修改；恢复边界是下一次成功的 Lark-primary remote reload。Remote reload 只通知 REST consumer，不触发反向同步写入。

### 修改后检查

- Unit-test active filtering, inactive preservation, soft-delete merge and restore behavior.
- Verify Account Registry `Status` field schema has exactly `Active`, `Inactive` and `Deleted`, existing records remain present, and a real read-back sees the selected value.
- Verify `/accounts` and `/account-windows` hide Deleted accounts while the underlying Profile configuration remains retained.
- Verify a runtime reload after changing `Account Registry.Status` to `Active` makes the account visible without a process restart, while `Inactive` and `Deleted` remain hidden.

## [RULE: lark-base.remote-runtime-control]

### 对应代码

- File: `src/lark-base-config.js`, `src/lark-base-primary.js`, `server.js`, `public/js/accounts.js`, `public/js/schedule-post.js`
- Function: `refreshPrimaryRuntime`, `refreshLarkRuntime`, `startLarkRemotePull`, `replaceRuntimeRows`
- Routes: `POST /lark-base/reload`, `GET /lark-base/status`
- Model: Lark Base `Account Registry` and `Publishing Work`

### 功能用途

在 Publisher 运行期间定时或手动读取 Lark Base 的 Group Directory、账号与排程控制数据，使 Base 的状态变化影响页面展示和现有 scheduler。

### 必须保留

- 默认每 30 秒只读刷新 `groups`、`accounts` 与 `publishingWork`；可用 `LARK_BASE_REMOTE_PULL_ENABLED` 和 `LARK_BASE_REMOTE_PULL_INTERVAL_MS` 调整。
- `Account Registry.Status=Active` 才进入 active account provider；`Inactive`/`Deleted` 保留 registry、Window/Profile 与 Group links，但不进入发布入口。
- `Publishing Work` 的 `Record Type=Schedule` 必须使用唯一 `Schedule ID`；新增或修改为 `Status=pending` 且 `Run At` 已到期的记录，进入现有 scheduler。
- 远程 Schedule 的 `running` 不能单独伪造一次执行；运行必须由现有 scheduler 创建 task、检查 Account Window、账号身份和 Facebook 安全流程。
- 已有 in-memory running task 不因普通刷新而重复启动。若 Base 明确把对应记录改为 `done`/`failed`/`stopped`，才允许取消该运行任务并采用远程终态。
- reload 后通过现有 state stream 通知 Groups、Accounts、Schedule、Draft 和 Account Window consumer；通知不能触发本地数据反向上传。
- Manual Groups refresh must be able to reload the configured Group Directory table, settle pending local uploads first when requested, reread the runtime and notify the Groups page; reloading configuration must pick up changed table mappings without requiring a process restart.

### 修改限制

- 不把 remote reload 写入 `publisher.db`、`data/accounts.json` 或 `data/account-windows.json`；这些运行时数据只保存在内存，Lark 成功保存才是 durable result。
- 不因 Lark 中缺少一条 running schedule 就删除正在执行的本地 task；必须保留该 task 到安全终态。
- 不把 `Status=Active` 当作 Facebook 已登录或可发布证明；仍必须使用现有 Account Window 与 identity/readiness 检查。

### 修改后检查

- 修改 Account Registry 状态并执行 `/lark-base/reload`，确认 `/accounts` 数量和 Account Window 关联正确。
- 修改 Group Directory 的 Section、Folder 或 Group placement/order 并执行 `/lark-base/reload`，确认 `/groups`、`/group-sections` 和 `/group-folders` 读取同一份更新后的内存数据。
- 检查 Group Directory 的 `Section Name`、`Folder Name` 与 ID 对应，确认 Group `Status` 的 `Active`、`Inactive`、`Deleted` 显示和运行时过滤一致。
- 在清空普通字段、删除 Group/Section/Folder 以及切换配置的 table mapping 后，执行上传/read-back/reload，确认远端旧值可被清空、Deleted record 仍存在、active 页面过滤正确且页面计数同步。
- 新增或修改 Publishing Work Schedule 后执行 reload，确认 `/schedules` 出现正确的 `runAt`、`status`、snapshot 和 target account；`pending` 到期后才进入 scheduler。
- 检查 remote pull 状态、失败可见性、local auto-sync pending 时的延后行为，以及 running schedule 不重复启动。

## [RULE: account.windows]

### 对应代码

- File: `src/account-window-manager.js`, `server.js`, `public/account-windows.html`, `public/js/account-windows.js`
- Function: `createAccountWindowManager`, `/account-windows/*`

### 功能用途

在一个 Publisher 控制面板中为每个 saved account 绑定独立 persistent Profile 和 Browser Window；Profile Window 也可由用户临时指定网页地址。

### 必须保留

- 每个 account 只能绑定一个唯一的 relative `profilePath`；禁止使用 legacy `fb-profile`、absolute path 或 `..`。
- 每个 opened account Window 使用独立 `chromium.launchPersistentContext`；不同账号可以并行，同一账号继续使用现有 account queue。
- 点击 `Open` 后，目标 Profile Window 默认打开 `https://www.facebook.com/`，而不是 `about:blank`；用户可以在 Accounts Check 中明确触发一次使用已保存密码的自动登录。Human challenge、checkpoint、2FA 和身份验证仍由用户手动完成；Account Check 暂停并在用户点击 Done 后恢复同一任务。
- Facebook account language preparation runs only as an explicit step in Account Check / Groups Re-import. Opening, focusing, navigating or acquiring an Account Window for any other operation—including immediate/scheduled/retry Posting—must not invoke the English-language checker or require its result.
- In Account Check / Groups Re-import, use only icon navigation: identify the smallest matching notification control in the Facebook top navigation, then click the nearest icon-bearing account control to its right on the same horizontal row; do not require a specific avatar DOM tag or select fixed composer controls such as the lower-right New message button. From that menu click the gear in the account menu, then attempt the Language globe in Settings & privacy, followed by the Facebook Language icon; do not navigate directly to the language-settings URL or use translated menu text as a click target. If the Settings & privacy panel has no matching next submenu icon for the Language step, treat the Language entry as not found and skip the English check. If the Facebook Language row says English, leave it unchanged; otherwise open the row and select English (UK). Wait at least 3 seconds after each page navigation and interface click and wait for the next state to appear; after selecting English (UK), wait up to 60 seconds for the refresh confirmation dialog and click the blue confirmation button only after the dialog appears. Restore the task's prior page after language preparation. Never bypass login, checkpoint, 2FA or identity verification.
- For Account Check / Groups Re-import, if login is required, let the existing user-controlled login/manual verification flow complete first and explicitly confirm English before reading profile data or Groups. If the Facebook Language entry cannot be found after the language panel is opened, record the language check as skipped and continue the current Check/Re-import; other language-check/navigation failures still stop that task with a visible error. Other task types do not check or gate on Facebook language.
- 所有 Group Post、Marketplace Post、Schedule、Retry、Account Check、Account Status、Account Switch、Group management
  和 Auto Join 任务都必须先检查该账号的 enabled 配置，并打开或复用对应窗口的 `primaryPage`。
- Marketplace Insights is a read-only exception: after explicit account selection, acquire that account's own Account Window task lock, create a new page in the same persistent context, and navigate it to Facebook Marketplace Insights. Leave the primary page and other accounts untouched; do not run language preparation, auto-login or Facebook actions.
- 任何需要 Facebook 登录身份的任务不得回退到 legacy `fb-profile`、global browser、其他账号窗口或错误账号的 page；缺少配置时必须明确失败并提示先配置 Account Window。
- Account Window 错误必须区分完全没有配置、已有配置但 disabled、Profile path 无效和 Profile lock；不能把这些状态都显示成同一个“未配置”。
- Saved accounts receive their deterministic `profiles/account-<accountId>` mapping automatically; the primary Accounts UI does not require a user-editable Configure action.
- Render the Facebook profile name once as the account's canonical display name; do not repeat it as a separate `Facebook:` label in Account Window management.
- Window task 必须验证 account identity；不得通过共享 primary page 或自动切换到另一个账号执行任务。
- Window Close 不能关闭其他账号的 context；运行任务时必须先 cancel 或拒绝关闭。Timeout 仍不得关闭该账号窗口；explicit Stop 为了打断当前 Playwright 操作，可以关闭该 task 注册的 primary page，但不能关闭 Account Window context，下一次 acquire 必须按需恢复可用 primary page。
- Profile lock、account mismatch、restricted account 和未确认 Facebook identity 必须明确失败/阻塞，不得删除 lock 或绕过安全检查。可由用户处理的 Facebook human challenge/2FA/manual login 将对应 Account Check 保持暂停，用户点击 Done 后复查并继续。

### 修改后检查

- Run `node --test tests/account-window-language.test.js` to verify generic Account Window operations do not invoke language checks, explicit Check/Re-import preparation does, the missing Language submenu error is skippable while unrelated menu errors remain failures, a missing Facebook Language entry is treated as a skipped check that remains usable, English summary detection works, the minimum 3-second pause is respected and the delayed confirmation dialog wait is bounded.
- `node --check src/account-window-manager.js`、`node --check server.js`、`node --check src/group-post.js`、`node --check src/facebook.js`。
- 检查 `/account-windows` configure/open/focus/close API 和 visible management page。
- 不把 syntax/mock 结果描述为 Live Facebook verification。

## [RULE: account.page-launcher]

### 当前状态

- 当前版本已移除 Sidebar 和 Manage Tab 中的用户入口；相关页面/API 文件仅保留作兼容和可恢复后路，不属于默认导航。

### 功能用途

通过已配置账号的独立 persistent Profile Window 打开用户指定的通用网页地址。

### 输入与输出

- Input: `POST /account-windows/navigate` 的 `accountId` 和临时 `url`。
- Output: 在目标 Profile Window 的 primary page 导航到该 URL，并返回 window status；URL 不写入 account window 配置。

### 必须保留

- 只能使用目标账号已配置且 enabled 的独立 Profile Window，不得复用 global browser、其他账号窗口或 new tab。
- Profile Window 正在执行 task 时必须拒绝手动导航，避免干扰发布、检查或其他自动化流程。
- 只允许 `http:` 或 `https:` URL，禁止嵌入 username/password；导航失败必须返回明确错误。
- 每个 Profile 仍只能由一个账号使用；Profile lock、busy task 和关闭失败必须保持可见。
- 不保存网址、credentials、cookies、OTP、token 或 Profile 内容；登录和网站验证由用户手动完成。

### 修改限制

- 不把 Profile Page Launcher 变成发布、注册、自动登录或验证码/身份验证绕过功能。
- 不改变现有 Group Post、Marketplace、Schedule、Retry 和 Account Window task queue 的路由。

### 依赖与检查

- 依赖：`src/account-window-manager.js`、`server.js`、`public/account-page-launcher.html`、`public/partials/account-page-launcher.html`、`public/js/account-page-launcher.js`。
- 修改后运行 `node --check src/account-window-manager.js`、`node --check server.js`、`node --check public/js/account-page-launcher.js`，并验证 URL validation、账号选择和失败状态。
- 静态/API 检查不能证明任意目标网站的真实页面加载、登录或站点功能。

## [RULE: task.adaptive-progress]

### 对应代码

- File: `src/adaptive-progress.js`, `server.js`, `src/switch-account.js`
- Function: `createAdaptiveProgress`
- Route/worker: account Check and account switch task progress

### 功能用途

根据实际启动、完成、跳过和实时更新的阶段计算 task progress，避免业务代码为每个分支手写固定百分比。

### 必须保留

- 阶段顺序由 stage IDs 定义，百分比由阶段权重自动计算。
- 未出现的阶段在进入后续阶段时自动标记为 skipped，不得把它们误算为正在运行。
- 当前阶段只能在自身范围内缓慢推进；只有完成阶段后才进入下一阶段。
- 长时间任务可以通过实时 fraction 更新当前阶段；task 结束或异常时必须停止内部 timer。

### 修改限制

- 不得让 progress 倒退或超过 100%。
- 不得用 progress 数值替代 task cancellation、checkpoint 或真实业务状态。

### 修改后检查

- 验证 login page 跳过 logout/profile 时不会跳到固定百分比。
- 验证 Groups 的实时 progress 更新当前阶段，并验证异常/取消后没有残留 timer。

## [RULE: accounts.status-check]

### 功能用途

通过 Accounts 页面启动指定账号的只读 Facebook status 检查，并以 task progress/result 返回 Login、Account Status、Marketplace 和 create-listing 页面可见性。

### 输入与输出

- Input: `POST /accounts/status` 的账号 `id`。
- Output: `taskId`；通过 `GET /tasks/:id` 返回 progress、details 和完成后的 allowlisted status result。
- Evidence: 在项目内 `logs/account-status/` 保存 overview screenshot，失败时返回 `screenshot unavailable`。

### 必须保留

- 必须复用现有 account task queue 和目标账号 Account Window lock；同一账号已有 queued/running status task 时复用其 `taskId`。
- 必须使用目标账号 Account Window 的 primary page，不得导航或复用其他账号的 Facebook page；检查期间不得把控制页面切换到 Facebook。
- 只能进行只读导航和可见文本检查；不得填写并提交 listing、删除、申诉、修改设置或保存 cookie/token/profile 内容。
- 必须区分 login、checkpoint/verification、account restriction、Marketplace access 和 create-listing page，不得把未知状态显示成完全可用。
- Profile name in the status snapshot must use the complete Facebook identity from the saved `fbName`/profile menu; never use the internal account label or a composer first-name fragment.
- 必须支持 task cancellation、失败状态、exact error 和 frontend Retry。
- 失败文字必须限制在可滚动区域内，不能把 Close/Retry 等操作按钮挤出 modal 的可视范围。

### 修改限制

- 不要改变现有 Check、Switch、Edit、Delete、publish 或 task queue 的 API 语义。
- 截图文件名必须由安全账号标识和时间戳构成，路径只能落在项目内的 status evidence 目录。
- 不要把账号密码、token、cookie、完整页面 HTML 或 profile 内容写入 response、日志或持久化数据。

### 依赖与检查

- 依赖：`server.js`、`src/account-status.js`、`public/partials/accounts.html`、`public/js/accounts.js`、`public/css/accounts.css`、现有 browser/task queue。
- 检查：`node --check server.js`、`node --check src/account-status.js`、`node --check public/js/accounts.js`；确认 endpoint、polling、Retry、独立 page 和禁止真实 publish 的代码路径。
- 真实 Facebook selector、checkpoint、Marketplace restriction 和 screenshot 流程需在登录环境中做受控只读联调，不能用静态检查替代。

## [RULE: settings.account-switch-cooldown]

### 对应代码

- File: `server.js`, `public/js/publisher-ui.js`, `data/settings.json`
- Function: `accountSwitchCooldownSnapshot`, account switch request guard
- Route: `GET/POST /settings/account-switch-cooldown`

### 功能用途

持久化并展示账号切换冷却时间，防止 Facebook persistent session 在短时间内被反复切换。

### 必须保留

- 最低值为 60 秒；无效值必须被前后端拒绝。
- 冷却由服务器记录，只有成功实际执行 Logout 的账号切换才开始计时，并在 server restart 后保留。
- 冷却期间不得创建新的 switch task，必须返回剩余秒数和可操作错误。
- Group Post / Marketplace Post 的 Basic Settings 不再显示账号切换 cooldown 控件；Accounts 页面和 server-side account switch guard 可继续显示/enforce 当前状态。

### 修改限制

- 不得只依赖 frontend/localStorage 倒计时。
- 已经 active、直接从 login page 登录或没有实际执行 Logout 时，不应错误启动冷却。
- 不改变账号凭据、Facebook profile 或其他发布设置。

### 修改后检查

- 读取 Settings 默认 60 秒；保存小于 60 秒必须失败。
- 成功切换后立即再次请求必须收到 cooldown error；冷却结束后才允许新的 switch task。
- server restart 后仍保留 cooldown 设置和剩余时间。

## [RULE: ui.favicon]

### 功能用途

为所有静态页面统一提供 FB Publisher 浏览器标签页图标。

### 输入与输出

- Input: `public/favicon.png` 及各页面 `<head>` 中的 favicon link。
- Output: 浏览器标签页显示统一的 Facebook Publisher 图标。

### 必须保留

- 所有页面使用同一个项目内 favicon 资源。
- 资源使用相对路径，保持项目移动后仍可用。

### 修改限制

不要依赖用户电脑上的外部绝对路径，不要删除页面原有的 title、theme-preload 或 stylesheet 配置。

### 依赖

`public/favicon.png` 和 `public/*.html`。

### 修改后检查

检查每个静态 HTML 页面都有 `type="image/png"` 的 favicon link，并确认 `/favicon.png` 可以通过本地服务器访问。

## [RULE: ui.off]

### 功能用途

提供所有控制面板页面共用的 Off 图标按钮，以及桌面窗口右上角 Close，通过同一个 `/shutdown` graceful shutdown endpoint 关闭 worker。

### 必须保留

- Off 使用现有 `/shutdown`、`closeBrowser()` 和 process shutdown 流程。
- Desktop Window Close 必须调用与 Off 相同的 graceful shutdown 流程；在 server/browser 关闭完成前不得直接丢弃 worker。
- Desktop Window Close 应优先触发页面现有的 `stopControlServer(offBtn)`，复用相同 confirmation/loading 展示；页面不可用时才使用 desktop fallback。
- Electron desktop window 不显示 application menu bar；不能让 `File / Edit / View / Window / Help` 重新出现。
- `FB Publisher.lnk` 必须只指向 `start-desktop.vbs`，`FB Publisher v2.lnk` 必须只指向 `start-hidden.vbs`；不得指向 Proton、外部网页或其他未授权入口。
- Desktop Mode 必须使用 Electron single-instance lock；Desktop/Web 两种模式还必须通过 runtime/port 检查互斥，不得同时启动两个 server/browser session。
- Desktop Mode 启动时不得自动打开 legacy global browser；Web Mode 才自动打开 browser control page，Desktop Mode 的 browser 只由需要它的账号窗口/非发布任务按需打开。
- Off confirmation 使用独立 modal，不依赖各页面可能不同的 shared confirmation callbacks。
- 按钮保持 icon-only，并有 `title` 和 `aria-label` 说明。
- 点击后禁用按钮，避免重复点击。

### 修改限制

- 不新增 broad process termination；关闭范围继续由 `stop.ps1` 控制。

### 依赖与检查

- 依赖：`desktop/main.js`、`public/partials/topbar.html`、`public/js/theme.js`、`public/css/layout.css`。
- 修改后运行 `node --check desktop/main.js`、`node --check public/js/theme.js`、`node --check public/js/icons.js`；确认各页面顶栏都能看到 Off icon，并确认桌面窗口右上角 Close 也经过 `/shutdown`。

## [RULE: ui.sidebar-rail]

### 功能用途

收起 sidebar 后，让当前控制页使用释放出来的横向空间，同时保持 sidebar 与主内容的独立滚动行为。

### 必须保留

- 展开 sidebar 时保留各页面原有的阅读宽度、间距和页面专用 `max-width`。
- 收起后主内容、History 主区、publisher/marketplace 顶部区域和发布底栏必须对齐到 rail 后的可用区域。
- rail 宽度保持 70px；窄屏时仍使用顶部横向导航，不得覆盖移动端布局规则。
- 页面切换时必须在异步 sidebar 插入前预加载保存的 rail 状态，避免先绘制展开 sidebar 再缩小造成跳动；手动切换仍可保留平滑动画。

### 修改限制

- 不改变页面内容、API、导航、任务队列或 sidebar 的菜单行为。
- 不使用固定的右侧空白或页面专用补丁来替代共用 rail 布局规则。

### 依赖与检查

- 依赖：`public/js/theme-preload.js`、`public/js/theme.js`、`public/css/sidebar.css`、`public/css/layout.css`、`public/css/page-ui.css`、`public/css/publisher-marketplace.css`、`public/css/schedule.css`。
- 检查：桌面宽度展开/收起 sidebar 后，主卡片与顶部区域应填充剩余宽度；窄屏顶部导航仍保持可用；页面不得出现横向溢出。

## [RULE: launcher.portable]

### 对应代码

- File: `start-hidden.vbs`, `start-hidden.bat`, `start-hidden.ps1`, `start-electron.vbs`, `create-shortcut.ps1`, `stop.ps1`
- Class: none
- Function: `Find-ProjectRoot`
- Route: none
- Model: none

### 功能用途

Start and stop the portable Windows application without showing a console window and without hardcoding the project location. The Electron shortcut may launch the project-local Electron executable directly so it does not depend on `npm` being available in the Explorer PATH.

### Input

Launcher script directory, optional Node.js installation paths and the project files `package.json` and `server.js`.

### Output

A hidden Node.js server process, scoped PID/log files and shortcuts targeting `wscript.exe`. The direct Electron shortcut is also assigned `Ctrl+Alt+P` when Windows accepts the shortcut hotkey.

### 必须保留

Script-relative path resolution, hidden startup, Node fallback lookup, duplicate-process protection, PID logging and scoped shutdown. The direct Electron launcher must resolve `node_modules\\electron\\dist\\electron.exe` and `desktop\\main.js` relative to its own location and must show/log a clear error when either file is missing. The generated `FB Publisher Fast.lnk` may target these validated project-local paths directly, while the existing checked VBS route remains available. The generated `FB Publisher Web Fallback.lnk` must remain a separate non-Electron route that starts the Node Web server through `start-hidden.ps1` with `PUBLISHER_OPEN_FACEBOOK=false` and opens only the local `/index.html` page. The generated `FB Publisher NPM Desktop.lnk` must remain a separate clickable route that resolves `npm.cmd` from standard Node.js installation directories, sets the project root as the working directory and runs `npm run desktop`; it must not depend on Explorer's inherited PATH.

### 修改限制

Do not hardcode the current OneDrive path. Do not use broad `taskkill /IM node.exe` behavior. Desktop startup must not depend on Explorer inheriting `npm`/`node` from a terminal; the legacy Desktop VBS must delegate to the local Electron launcher, and Electron must resolve Node from an explicit user override or standard Windows installation paths. Desktop and Web server startup must hold the project-local `logs/server-startup.lock` through Lark primary initialization so repeated clicks cannot start concurrent Publisher server children; stale owners may be recovered only after their PID is no longer alive.

### Dependencies

Windows Script Host, PowerShell, Node.js, `package.json`, `server.js` and `logs/`.

### Security 要求

Do not scan the whole drive, execute arbitrary paths or change unrelated shortcuts/files.

### Edge cases

Moved folder, changed folder name, spaces/Chinese in path, missing Node.js, missing project files, stale PID and an already-running server.

### 修改后测试

Run the launcher, confirm `http://localhost:3000`, confirm no duplicate PID on a second launch, inspect logs and run `stop.bat`. For the direct Electron shortcut, generated `FB Publisher Fast.lnk` and `FB Publisher NPM Desktop.lnk`, confirm `/runtime-info` returns `mode=desktop` and the process tree contains Electron and its child `server.js`. For `FB Publisher Web Fallback.lnk`, confirm `/runtime-info` returns `mode=web`, `/index.html` opens in the system browser, startup logs contain the Facebook-launch-skipped message and no Facebook page is opened automatically.

### 当前限制

Windows security policy or disabled Windows Script Host can prevent a real desktop double-click from launching the VBS file.

## [RULE: launcher.web-fallback]

### 对应代码

- File: `start-hidden.ps1`, `start-web-fallback.vbs`, `server.js`, `create-shortcut.ps1`
- Function: `start-hidden.ps1 -OpenLocalControlPage`
- Route: generated `FB Publisher Web Fallback.lnk`
- Model: Node Web server plus the user's system browser

### 功能用途

提供独立于 Electron Desktop wrapper 的 Web 备选启动方式，沿用原 Web server 启动链，但只打开本地 `index.html` 控制页，不在启动时打开 Facebook 或 legacy Playwright browser。

### 必须保留

- Existing `FB Publisher v2.lnk` and default `start-hidden.ps1` behavior remain available; only the explicit `-OpenLocalControlPage` path disables automatic Facebook launch.
- The fallback must set `PUBLISHER_LAUNCH_MODE=web` and `PUBLISHER_OPEN_FACEBOOK=false`, wait for the actual Web `/runtime-info` response and open `http://127.0.0.1:<port>/index.html` in the system browser.
- Existing Lark primary initialization, server API, SQLite/Lark data authority, scoped PID/log handling, no-duplicate protection and shutdown behavior remain unchanged.
- A running Web server may be reused by opening its local index page; a Desktop server or unrelated port occupant must not be silently treated as Web ready.

### 修改限制

- Do not open `https://www.facebook.com/` or call `initBrowser()` from the fallback startup path.
- Do not make Web fallback an Electron wrapper, Account Window fallback or Facebook publishing bypass.
- Do not bypass Lark primary authorization or silently replace Lark data with local SQLite when the primary runtime is unavailable.

### 依赖与检查

- Dependencies: `start-hidden.ps1`, `start-web-fallback.vbs`, `server.js`, `create-shortcut.ps1`, `public/index.html`, `logs/` and the existing `stop.bat` path.
- Run PowerShell syntax parsing, `node --check server.js`, `node --test tests/*.test.js`, then start the fallback and confirm HTTP `mode=web`, local `/index.html` response and the `Facebook browser launch skipped` log message.
- Live browser visual behavior is separate from the server/readiness checks; do not claim Facebook was opened or not opened without observing the actual browser process/pages.

## [RULE: launcher.desktop-runtime]

### 对应代码

- File: `desktop/main.js`, `desktop/splash.html`, `desktop/splash-preload.js`
- Function: `waitForServer`, `startServer`, `createSplashWindow`, `cancelStartup`, `createWindow`
- Route: `GET /runtime-info` is the readiness probe
- Model: Electron main process and its child `server.js`

### 功能用途

启动 Electron Desktop wrapper，等待同一端口的 Publisher server 完成 Lark primary initialization 后再加载控制面板。

启动期间必须先显示一个小型 branded splash window，让用户能看到 Rider Hub Motor logo、FB Publisher logo/name、spinner、indeterminate progress bar 和当前启动阶段；主控制面板准备完成后才关闭 splash window。

Splash 必须显示 elapsed waiting time，并提供一个用户可点击的 cancel control。取消时只能停止当前 Electron 所拥有的 child server，不能 broad-kill 其他 Node.js、Electron、浏览器或 Playwright 进程；取消不显示启动失败 dialog。

### 必须保留

- Desktop Mode 必须继续通过 Electron single-instance lock 运行，并使用 `PUBLISHER_LAUNCH_MODE=desktop` 启动 child server。
- Readiness 必须以实际 HTTP response 为准；不能把仅有 Electron 或 Node process 当成运行成功。
- 启动目标是 20 秒内完成并满足 Desktop 用户的快速反馈要求；20 秒是可见的 slow-start feedback checkpoint，不是硬失败截止时间。超过 20 秒后必须继续等待，直到实际 readiness、用户取消或出现明确的 child/port failure。
- 启动失败、端口冲突和 child server 异常退出必须保持可见；不得自动切换到 Web Mode 或另一个端口。
- 超过 20 秒时 splash 必须持续显示 elapsed time 和最近一次 readiness probe 或 child server diagnostic；child 输出和错误记录必须去除 credential-like identifiers。明确的 `Lark Base primary runtime failed to initialize` diagnostic 即使 child process 尚未退出，也必须被识别为确定性失败并停止无限等待。
- Desktop Window Close、页面 Off 和 `/shutdown` 必须继续使用现有 graceful shutdown 流程。
- Splash window 不得把仅显示窗口当成 server readiness；实际 readiness 仍必须由 `/runtime-info` HTTP response 确认。
- Splash cancel control 只能通过受限 preload IPC 触发主进程取消流程，不能打开 Node integration 或暴露任意 filesystem/process API。
- Main Window `ready-to-show` 后必须 destroy splash window and stop its elapsed timer；splash 不得继续作为后台 Electron window 运行。
- Startup failure must destroy the splash before showing the error dialog；错误状态下不得同时显示等待窗口和错误窗口。只有 child 明确退出、明确的 fatal server diagnostic、端口冲突或其他确定性错误才结束启动等待；20 秒本身不得触发 error dialog。
- Startup must preflight port 3000 and report a clear conflict when another process owns it；readiness polling must validate Publisher's own `/runtime-info` response, not merely any HTTP response.

### 修改限制

- 不改变 server API、SQLite/Lark 数据权威、Facebook publishing、Account Window 或 browser profile 行为。
- 不通过 broad process termination 清理启动失败；只允许关闭当前 Electron 所拥有的 child server。

### 依赖与检查

- 依赖：`desktop/main.js`、`desktop/splash.html`、`desktop/splash-preload.js`、`server.js`、`/runtime-info`、`lark-base-primary`、`lark-base-sync`、`uploads/dealership/logo.png`、`public/favicon.png`。
- 修改后运行 `node --check desktop/main.js`、`node --check desktop/startup-diagnostics.js`、`node --check server.js` 和 `node --test tests/*.test.js`。
- 通过 `wscript.exe //nologo start-desktop.vbs` 启动后，必须读到 HTTP 200 且 `mode=desktop`；Web Mode 仍需单独以 `mode=web` 验证。

## [RULE: browser.profile]

### 对应代码

- File: `src/browser.js`
- Class: none
- Function: `launchBrowser`, `closeBrowser`, `getOrphanPids`, `getPrimaryFacebookPage`, `findFocusedPage`, `newPageSafe`
- Route: browser initialization is triggered by `server.js`; no direct browser route.
- Model: none

### 功能用途

Own the legacy control/browser context used only by Web Mode's control-page launcher. All account-specific Facebook tasks use
the independent Account Windows described by `[RULE: account.windows]`.

### Input

`PROFILE_DIR` from `src/config.js`, environment overrides, and Playwright launch options.

### Output

An open Playwright persistent context, or a logged error/failure when the profile is unavailable. Closing the optional legacy browser
must not stop the Node server or the Schedule/Account Window runtime.

### 必须保留

Profile-scoped orphan detection, conservative lock cleanup, persistent login state and visible control-browser behavior remain
available for Web Mode, but no account-specific task may use this context as a fallback.

`newPageSafe({ keepCurrentPageActive: true, foregroundPage, backgroundTab })` may create a worker page while preserving the explicitly supplied user page; when `backgroundTab` is true it must not call `bringToFront` at all, and it uses a background tab in the same browser window when supported. It must not navigate the user page. `findFocusedPage` is read-only and may be used to capture the page that was focused when a bounded task started.

The first Facebook page created during browser startup is not an account-task execution page. Account Check, group discovery,
Auto Join, Group management, account Status and account switching must use the selected account's Account Window instead.
No account-specific task may use this context, `newPageSafe` or the global primary page as a fallback.

If Windows process inspection is denied or a profile lock is present, startup must stop safely without treating the result as
zero browsers or deleting the lock before launch.

### 修改限制

Do not delete or replace the user's profile. Do not kill unrelated browser processes. Do not change to headless mode without an explicit requirement.

### Dependencies

`src/config.js`, Playwright, `src/facebook.js`, `fb-profile`, `stop.ps1`.

### Security 要求

Do not expose profile contents or Facebook credentials. Keep browser cleanup scoped to this profile.

### Edge cases

Profile locks, an existing browser session, inaccessible Windows process inspection, missing Playwright executable, browser launch permission failure and browser closure.

### 修改后测试

Run the server, confirm the persistent browser opens or reports a visible error, and confirm `stop.bat` does not kill unrelated Node/browser processes.

### 当前限制

Browser launch depends on a working local Playwright installation, Windows permissions and a usable Facebook profile.

## [RULE: publish.group]

### 对应代码

- File: `src/group-post.js`
- Class: none
- Function: `postToFacebookGroup`, `clickFirstAvailableButton`
- Route: `/facebook-post` through `executeFacebookPost`
- Model: none

### 功能用途

Open a Facebook Group page, or the current account's Facebook home feed when no Group is selected, and publish user-provided text and media to it.

### Input

Optional Group URL, message/message HTML, selected images or videos, account context, wait settings and Auto-close Window behavior.

### Output

A result status such as uploaded, success, not logged in, unavailable, checkpoint or failure; logs and history are updated by the server flow.

### 必须保留

Login checks, unavailable-group checks, checkpoint safety behavior, media upload flow, human-like typing and existing result statuses.

- The active Group Post sequence is strict: open the target Account Window page, click the post-text control when needed,
  resolve the current Facebook composer, directly set the media file input, enter the expected caption, verify the visible
  editor, and click the scoped Facebook `Post` button for live execution. Test Mode fills and verifies the caption but does not
  click `Post`. If any required control is unavailable or its click fails, stop visibly; never continue through another Facebook
  control. The previous full caption/Post implementation remains as `runLegacyFacebookPostSequence` backup code and is not
  called by the active path.

- Custom publisher lists may contain Groups not linked to the selected account. Before each Group publish, record such a saved Group as `skipped` and continue with later Group targets; do not bypass Facebook membership checks or alter the selected account's actual links.

- Publish start uses the selected account's configured Account Window directly and does not compare the saved `fbName` with the currently visible Facebook identity. Login-page and checkpoint safety checks remain active inside the Group publishing flow.

- The publish task must inject the primary page from the target account's configured persistent Account Window. When absent,
  publishing must fail visibly; the core must never call `newPageSafe` or open a new tab as a fallback.

- Test Mode must never click a final publish button. The active and legacy flows retain the historical English, Simplified
  Chinese and Traditional Chinese Post/Publish/Share detection, with the active flow using the same caption safety gate.
- Scheduled, retry and manual tasks must reuse the target Account Window page. The task must not open a separate automation tab
  or restore/focus a different global browser page. An explicit Stop may close the task's registered primary page to interrupt an
  in-flight operation without closing the Account Window context; the next task must reacquire or recreate that primary page.
- The active flow must not navigate to `/my_posted_content` or claim a Facebook permalink; permalink capture remains separate
  from the current composer sequence. The legacy backup may retain the historical permalink capture for explicit restoration work.

### 修改限制

Do not bypass Facebook checkpoints or remove waits and safety checks. Preserve the accepted payload fields.

### Dependencies

`src/account-window-manager.js`, `src/browser.js`, `src/typing.js`, `src/fb-form.js`, uploads, `/facebook-post`, task queue and history.

### Security 要求

Use only the target account's authenticated persistent Account Window profile. Do not accept credentials from post payloads.

### Edge cases

Not logged in, personal home-feed target, unavailable group, checkpoint, missing media, upload failure, navigation timeout,
missing `View in group` control, Facebook URL-format changes and cancelled task.

### 修改后测试

Run syntax checks, `node --test tests/group-post-button.test.js`, and a controlled test-mode/manual publish flow with a test group; verify the result status, exact step order and live log. For an authorized live publish, verify that an unavailable or intercepted scoped control stops without a fallback click or duplicate submission.
For an authorized live publish, verify the Account Window visits `/my_posted_content`, opens the first `View in group` item,
returns a `multi_permalinks` URL and preserves that URL in the per-Group result.

### 当前限制

Facebook DOM and anti-automation behavior can change outside this project.

## [RULE: publish.group.upload-sequence]

### 对应代码

- File: `src/group-post.js`
- Function: `runFacebookPostSequence`
- Route: `/facebook-post` through `postToFacebookGroup`

### 功能用途

执行当前 Facebook publishing flow：进入发帖 composer，上传媒体，输入并验证 caption，Live Mode 点击 `Post`；Test Mode 在 caption 验证后停止。

### 必须保留

- 只使用目标账号的 Account Window primary page。
- 先点击 post-text control，再解析当前 composer。
- 视频媒体在 `setInputFiles` 前必须尝试点击当前 composer 内 exact accessible-name 的 `Get WhatsApp messages` 控件；如果当前 composer 没有该控件，跳过此可选步骤并继续上传；图片-only 发布不增加此步骤。
- 视频和图片都直接使用当前 composer 内的 file input 上传。
- 上传完成后输入并回读 caption；direct composer 的 Live Mode 点击最终 `Post` 并返回 `posted`，Test Mode 返回 `ready_to_post`；`/post/create` 导航失败时的 home-composer fallback 按 caption → video → `Next` 执行后返回 `ready_to_post`，不点击最终 `Post`；当前流程不抓取 permalink。
- 保留 cancellation、pause、Leave Page recovery、media path validation、login 和 checkpoint safety。
- 普通 Facebook 步骤之间使用 1 秒 cooldown；视频交给 Facebook 后不等待 progressbar 完成，直接进入 caption 流程。

### 修改限制

不得把 `runLegacyFacebookPostSequence` 重新接回默认调用链；active flow 必须继续使用当前 composer、caption read-back、scoped Post-button gate 和现有 cancellation/pause checks。

### 修改后检查

- `node --check src/group-post.js`。
- `node --test tests/group-post-button.test.js`。
- Controlled browser check: media flow order is post-text when needed → exact WhatsApp control for video → file input → caption editor/read-back → Post in Live Mode; Test Mode must stop before Post.

## [RULE: publish.group.whatsapp-step]

### 对应代码

- File: `src/group-post.js`
- Function: `clickGetWhatsAppMessagesBeforeVideoUpload`, `runFacebookPostSequence`
- Route: `/facebook-post` through `postToFacebookGroup`

### 功能用途

在 Facebook 视频媒体交给 `setInputFiles` 前，点击当前 composer 内的 `Get WhatsApp messages` 控件。

### 必须保留

- 只对包含视频的媒体列表启用；图片-only 发布不增加此步骤。
- 只使用当前 composer 内 exact accessible-name 或 exact `aria-label` matching 的可见控件。
- 不得点击文字父级、page-level 控件、关闭按钮或移除按钮；找到控件但点击失败时必须停止，不得继续上传。
- 控件找不到时返回明确 skipped result；成功点击后执行 cancellation/pause 检查和现有 1 秒 Facebook step cooldown，然后才进入媒体上传。

### 修改限制

不得自动输入或发送 WhatsApp 内容；不得改变 caption read-back、Post safety gate、media path validation、Account Window、登录或 checkpoint 安全检查。

### 修改后检查

- `node --check src/group-post.js`。
- `node --test tests/group-post-button.test.js`。
- Controlled browser check: 视频流程找到控件时先点击 exact `Get WhatsApp messages`，找不到时跳过并继续 file input；图片-only 流程不点击该控件。

## [RULE: publish.group.step-cooldown]

### 对应代码

- File: `src/group-post.js`
- Function: `postToFacebookGroup`, `runFacebookPostSequence`, `runLegacyFacebookPostSequence`, `uploadFacebookMedia`, `enterFacebookCaption`

### 功能用途

控制 Facebook 发布步骤之间的短暂冷却，给页面完成 DOM 更新的时间，同时避免不必要的固定长等待。

### 必须保留

- 普通 Facebook 步骤之间使用 1 秒 cooldown。
- 打开 Facebook target 后使用 1 秒 cooldown，不再额外固定等待 5 秒。
- 视频上传调用 `setInputFiles` 返回后只保留 1 秒步骤 cooldown，不等待 Facebook progressbar 或视频处理完成。
- Caption 输入和 Post 完成后继续使用 1 秒 cooldown。
- 点击 caption editor 后，输入 caption 前也使用 1 秒 cooldown。
- Cancellation、pause、Leave Page recovery 和现有安全检查不能被 cooldown 绕过。

### 修改限制

不得把普通步骤恢复成 3 秒或 5 秒固定等待；不得绕过 upload 后的 1 秒 cooldown、caption read-back 或 Post safety gate。

### 修改后检查

- `node --check src/group-post.js`。
- `node --test tests/group-post-button.test.js`。
- Full `node --test tests/*.test.js` suite.

## [RULE: publish.group.legacy-sequence]

### 对应代码

- File: `src/group-post.js`
- Function: `runLegacyFacebookPostSequence`
- Route: `/facebook-post` compatibility backup only

### 功能用途

保留 redesign 前的 caption-entry、final Post 和 permalink flow，作为可恢复备份，不属于当前运行流程。

### 必须保留

- 备份代码不得从 `postToFacebookGroup` 或其他默认 publisher caller 调用。
- 只有用户明确要求恢复旧流程时，才可重新接入并同步更新规则、测试和 Logbook。

### 修改限制

不得删除该备份或把它当作当前 Facebook publishing behavior；不要在默认流程中混用旧流程的 caption/Post steps。

## [RULE: publish.group.caption-entry]

### 对应代码

- File: `src/group-post.js`
- Function: `focusFacebookMessageEditor`, `verifyFacebookMessageEntry`, `clickPostAfterCaptionCheck`, `runFacebookPostSequence`, `postToFacebookGroup`
- Route: `/facebook-post` through `executeFacebookPost`

### 功能用途

Caption safety rule for both the active publishing sequence and the recoverable legacy sequence.

### 必须保留

- Prefer the visible `Describe your reel` Facebook message editor; if it is absent, fall back to the visible `What's on your mind` editor, then click the selected editor once and write directly with Playwright `fill()`.
- Do not click placeholder text or another Facebook control before caption input.
- Read back the visible editor after input and immediately before the single scoped Post-button click.
- If the expected caption is absent or the editor is empty, stop with a visible error and do not click Post.
- Support plain text and `messageHtml` captions by converting the source to the editor's text value without exposing caption contents in logs.

### 修改限制

Do not bypass the direct-fill requirement, wait/pause/cancellation checks, test-mode brake, strict Post-button gate or Account Window routing.

### Edge cases

Facebook may render the message editor as a textarea, role textbox or contenteditable element, and may add harmless whitespace or zero-width characters during editing.

### 修改后测试

Run `node --check src/group-post.js`, `node --test tests/group-post-button.test.js` and the full `node --test tests/*.test.js` suite. A controlled test-mode/manual browser check is still required for live Facebook DOM behavior.

## [RULE: publish.group.reel-composer]

### 对应代码

- File: `src/group-post.js`
- Function: `resolveFacebookComposer`, `postToFacebookGroup`
- Route: `/facebook-post` for personal-profile video posts

### 功能用途

Support Facebook's full-page `facebook.com/post/create` composer in addition to the standard Group Post dialog. The Facebook UI may display `Create reel` text for a video, but the personal-profile publishing URL must remain `/post/create`.

### 必须保留

- Detect the standard visible dialog first.
- Detect the full-page composer by the `/post/create` URL or visible `Create reel` / `Describe your reel...` signal and use the page body as the scoped composer surface.
- Direct personal-profile publishing to `https://www.facebook.com/post/create`; never intentionally navigate to `/reels/create`. The explicit home-composer fallback is allowed only when that route fails or Facebook renders its content-unavailable page, and only for video preparation.
- If Facebook changes the current URL to `/reels/create`, stop visibly and do not continue media or post actions on that route.
- Reuse the same media upload, cancellation, pause, caption read-back and test-mode safety gates for both composer types.

### 修改限制

Do not assume every video post uses the standard `[role="dialog"]` surface. Do not broaden file access beyond the existing page/upload scope.

### Edge cases

Facebook may switch between a modal Group composer and a full-page `/post/create` video surface for personal-profile posts; Facebook DOM labels and URL behavior can change outside this project.

### 修改后测试

Run `node --check src/group-post.js`, `node --test tests/group-post-button.test.js` and the full `node --test tests/*.test.js` suite. Include regression fixtures for `/post/create`, direct personal-profile routing and rejection of `/reels/create`.

## [RULE: publish.group.post-create-routing]

### 对应代码

- File: `src/group-post.js`
- Function: `isFacebookPostCreateUrl`, `isFacebookPostCreateUnavailable`, `isPersonalFacebookTarget`, `resolveFacebookPublishTargetUrl`, `assertPersonalFacebookPostCreateUrl`
- Route: `/facebook-post` through `postToFacebookGroup`

### 功能用途

Keep personal-profile media publishing on Facebook's `/post/create` composer and prevent the worker from continuing on `/reels/create`.

### 必须保留

- Personal-profile video targets resolve to `https://www.facebook.com/` and must open the home-feed composer first; non-video personal targets retain the direct `https://www.facebook.com/post/create` route.
- When the current page is already `/post/create`, do not click the home-feed post trigger again.
- Group targets retain their Group URL so the Group publishing context is not lost.
- After direct non-video personal-profile media upload, the current page must still be `/post/create`; otherwise stop with an explicit error. Personal video publishing uses the home composer, must click and confirm it before caption/media actions, and stops after `Next` before final `Post`.
- Login, checkpoint, Account Window, cancellation, pause and media-upload safety checks remain active.

### 修改限制

Do not replace Group URLs with `/post/create`; doing so would lose the selected Group target. Do not silently accept `/reels/create` or continue uploading/posting after that redirect.

### 修改后检查

- `node --check src/group-post.js`。
- `node --test tests/group-post-button.test.js`。
- Full `node --test tests/*.test.js` suite.
- Controlled browser check that a personal-profile video starts at `/post/create`, falls back when Facebook renders `This content isn't available`, and never completes on `/reels/create`.

## [RULE: publish.group.home-composer-fallback]

### 对应代码

- File: `src/group-post.js`
- Function: `clickFacebookPostText`, `isFacebookHomeComposerOpen`, `clickFacebookMoreOptions`, `clickGetWhatsAppMessagesBeforeVideoUpload`, `clickFacebookNext`, `runFacebookPostSequence`, `postToFacebookGroup`
- Route: `/facebook-post` through `postToFacebookGroup`

### 功能用途

个人主页视频发布从 Facebook 首页的标准 `What's on your mind` composer 开始；如果旧路径 `/post/create` 导航失败或返回 `This content isn't available`，也使用同一套首页 composer 准备流程。

### 必须保留

- 只对个人主页视频目标启用；Group URL 或非视频媒体不得静默改走首页 composer。
- 回到 `https://www.facebook.com/` 后必须持续寻找并点击可见的 `What's on your mind` / `Write something` 入口；每次点击后必须确认可见的 Create post modal，未打开时继续在安全次数内重试，不能只点击一次就进入 caption 或视频步骤。若可见入口的标准 locator click 被页面遮挡或命中不稳定，可只在该入口自己的 `boundingBox` 内使用 `page.mouse.click` 重试，禁止使用固定的浏览器窗口/屏幕坐标或任意 page-level 坐标。
- 在 modal 的 `Add to your post` 区域点击 More options/See more，再点击 exact `Get WhatsApp messages` 控件；该控件在此 fallback 中找不到时必须失败，不得跳过。
- 按 caption → video upload → `Next` 的顺序执行，并在进入 `Post settings` 后返回 `ready_to_post`；不得点击最终 `Post`。
- 保留 Account Window、登录/checkpoint、cancel/pause、Leave Page recovery、caption read-back 和 media path validation。

### 修改限制

- 不得把 Group 发布改成个人主页发布。
- 不得把 `/reels/create` 当作 fallback 或继续流程。
- 不得用 page-level 的任意按钮代替 scoped More options、Get WhatsApp messages、Next 控件。
- More options 的候选 locator 必须逐层检查；Facebook DOM 缺少 `Add to your post` 文本或父节点时必须返回明确的控件缺失错误，不得抛出 `undefined.locator`。
- Composer trigger 的重试必须保留 cancellation/pause 检查，并在达到上限后以明确错误停止；不得在未确认窗口打开时上传媒体或点击后续控件。

### 修改后检查

- `node --check src/group-post.js`。
- `node --test tests/group-post-button.test.js`。
- Controlled browser check: force `/post/create` navigation failure and content-unavailable response, verify home-feed fallback reaches Post settings after `Next`, and verify final `Post` is not clicked.

## [RULE: publish.group.leave-page-recovery]

### 对应代码

- File: `src/group-post.js`
- Function: `clickKeepEditingIfLeavePageDialog`, `runFacebookStepWithLeavePageRecovery`, `runFacebookPostSequence`, `postToFacebookGroup`
- Route: `/facebook-post` through `postToFacebookGroup`

### 功能用途

当 Facebook 在发布过程中显示截图中的 `Leave Page?` unsaved-post dialog，阻塞当前步骤时，点击 exact `Keep editing` 并重试同一个步骤一次。

### 必须保留

- 只接受 visible `[role="dialog"]` 或 `[role="alertdialog"]`，且必须包含 `Leave Page?` 或 `You haven't finished your post yet` 的 dialog。
- 只点击该 dialog 内 exact accessible-name `Keep editing`；不得点击 `Leave`、关闭按钮或其他相似文字。
- 恢复后只重试原来的同一个 Facebook 步骤一次；恢复失败、没有 exact 控件或第二次失败时必须停止并显示原错误。
- 继续保留 cancellation、pause、active caption/Post sequence 和 Account Window routing。Test Mode 仍不得点击最终 Post。

### 修改限制

不得把 recovery 变成通用 click fallback，不得在没有匹配 dialog 时自动重复 Facebook 操作，不得绕过 checkpoint、登录或平台限制。

### 修改后检查

- `node --check src/group-post.js`。
- `node --test tests/group-post-button.test.js`。
- Controlled browser check: when the exact `Leave Page?` dialog appears, only `Keep editing` is clicked and the blocked step is retried once; unrelated dialogs do not trigger a retry.

## [RULE: publish.schedule.facebook-home]

### 对应代码

- File: `src/facebook-post-flow.js`, `src/group-post.js`, `src/facebook.js`, `server.js`, `public/js/schedule-post.js`
- Function: `runFacebookPostFlow`, `postToFacebookScheduledHome`, `runScheduledFacebookHomeSequence`, `clickFacebookAddToYourPost`, `waitForScheduledFacebookStage`, `clickScheduledFacebookControl`, `runSchedule`, `recordScheduledHistory`
- Route: scheduled execution from `schedule-post.html` through the existing external Schedule dispatch
- Model: existing Schedule snapshot and History rows; no new table

### 功能用途

执行 scheduled Facebook `mode: group` 的新 Home/Page composer flow。该 scheduled flow 的实际目标是当前配置账号的 Facebook 首页/Page，不使用 schedule snapshot 中的 Group URL，也不执行 Group selection 或 `Share to groups`。

### 必须保留

- 使用目标账号现有 persistent Account Window 的 primary page；不得创建 new tab 或回退到旧 global browser。
- 到点后打开 `https://www.facebook.com/`，真实点击 visible `What's on your mind`/`Write something`，并确认 Create post composer 已打开。
- 在 composer 内输入并回读 caption，再通过受控 file input 上传 media；不得跳过 caption safety check。
- 视频 Create post composer 打开后，必须先真实点击 scoped `[aria-label="Add to your post"]` 容器，再点击 exact `Get WhatsApp messages` 选项；之后才输入 caption 并上传视频。若出现 `Next`，必须依次点击 Create post 的 `Next`、确认 `Edit reel`、点击其中的第二个 `Next`、确认 `Reel settings`，最后点击其中 exact visible `Post`。此容器是 generic `div`，不要定位其中不可用的 ellipsis button。WhatsApp 选项只配置 Facebook 帖子的联系入口，不得自动撰写或发送 WhatsApp 消息。图片-only 发布不增加这两个步骤。Test Mode 也按相同顺序准备 composer，但不得点击最终 `Post`。
- locator click 被遮挡时，只能使用该 locator 自身 bounding box 的 `page.mouse.click()` 重试；禁止固定屏幕坐标、DOM event dispatch 或用其他 Facebook 控件替代。
- Test Mode 仍只填充并验证，不点击最终 `Post`。
- 保留 cancellation、pause、timeout、login、checkpoint、media validation、Account Window、Schedule status、History 和 Timeline contract。
- scheduled Home/Page flow 不调用 `runLegacyFacebookPostSequence`；视频必须按 `Add to your post` → `Get WhatsApp messages` → caption → video upload → `Post` 或 `Next` → `Edit reel` → `Next` → `Reel settings` → `Post` 顺序执行。Test Mode 在填 caption、上传视频和验证后停止，不点击最终发布按钮。
- `src/facebook-post-flow.js` owns the reusable composer sequence and branch ordering. It accepts a `context` plus an `actions` adapter; feature modules provide their own Account Window, selectors, recovery, media and progress callbacks. Keep Facebook DOM selectors and browser-specific helpers in the calling feature module so this file remains reusable without creating parallel Facebook implementations.
- History 的实际 target 必须记录为 `Facebook Home/Page`，不得把旧 Group snapshot 当作已发布目的地；API `mode` 兼容性仍须保留。

### 修改限制

- 手动 `/facebook-post` 的 Group publishing、Marketplace、TikTok 和其他页面不由此规则改写。
- 不新增数据库表、migration、Group selector 或 Facebook credential handling。
- 视频流程的 `Add to your post` 容器或 Get WhatsApp messages 控件缺失、不可见或点击失败，任一页面的 `Next`/`Post` 缺失或不可用，或 `Edit reel`/`Reel settings` 阶段未打开时立即失败，不得继续后续点击。

### Edge cases

未登录、Facebook unavailable、checkpoint、缺少 media、caption 回读不匹配、Facebook DOM 改版、`Post`/`Next` action 延迟出现、首次 Next 后未出现 `Edit reel`、第二次 Next 后未出现 `Reel settings`、Account Window/page 关闭和任务取消。

### 修改后检查

- `node --check src/group-post.js`、`node --check src/facebook.js`、`node --check server.js`、`node --check public/js/schedule-post.js`。
- `node --check src/facebook-post-flow.js`。
- `node --test tests/group-post-button.test.js tests/scheduler-contract.test.js` 和完整 `node --test tests/*.test.js`。
- Fake-page regression 必须覆盖 `What's on your mind` → Add to your post container → Get WhatsApp messages → caption → video → `Post`，以及相同前序步骤后 `Next` → `Edit reel` → `Next` → `Reel settings` → `Post`；同时确认不点击旧 Group controls或发送 WhatsApp 消息。
- 真实 Facebook 成功只能通过用户明确授权的新 controlled schedule 验证；静态测试不等于真实发布成功。

## [RULE: publish.marketplace]

### 对应代码

- File: `src/marketplace.js`
- Class: none
- Function: `postToMarketplace`
- Route: `/facebook-post` with Marketplace mode
- Model: none

### 功能用途

Fill and submit a Facebook Marketplace listing inside the target account's configured persistent Account Window, including listing
fields, location, promotion and selected groups.

### Input

Marketplace draft fields, media, location, optional selected groups, account/browser page and wait settings.

For vehicle listings, `make` is the canonical publisher field used by Facebook's `Make` control. Normalize legacy payloads that contain only `brand` into `make`; a non-empty `make` takes precedence when both are present.

### Output

Marketplace publish result with status/log details and downstream timeline/history updates.

### 必须保留

Selection handling for Facebook form controls, media upload, location filling, optional group selection and failure reporting.

Marketplace itself is the required destination. After listing details are
complete, the UI must show the optional Select Groups step before the final
publish choice. An empty group selection must continue to the final Marketplace
publish step. When groups are selected, each requested group must still be
found and selected or the task must fail visibly.

When Marketplace listing type is missing or invalid, the default is `Vehicle for sale`.
An explicit `Item for sale` selection remains valid and must continue through the Item flow.

When a Marketplace vehicle listing has no saved `vehicleType`, the default is `Motorcycle`.
When a vehicle payload contains only the legacy `brand` field, treat its value as `make` before validation and Facebook form filling.
Before Facebook navigation, the worker must reject incomplete Marketplace payloads with the missing field names;
it must not open Facebook and wait for a disabled control to reveal missing data.
For Motorcycle listings, Fuel type must be one of Diesel, Electric, Gasoline, Flex, Hybrid, Petrol,
Plug-in hybrid or Other, and Transmission must be Manual transmission or Automatic transmission.
Both fields are visible directly below Mileage in the Content Library Add Listing Copy modal. The Marketplace publishing form retains its existing separate Vehicle details section, and both fields remain required for Motorcycle listings before publishing.

Vehicle type and other required Marketplace select controls must be selected successfully before continuing; a failed
selection must stop with the field name and requested value instead of allowing Facebook's disabled Next button to become the
first visible error. The final Marketplace action must use a visible, enabled Publish/Post/Share control and support the
localized labels used by the Facebook UI. Test mode must return before that final action. If the Marketplace page visibly
reports `Limit reached`, stop this account task immediately before further form input or publishing and report that the
account has reached Facebook's listing limit.

Scheduled Marketplace tasks use the selected account's configured Account Window directly; the publish flow does not perform a saved-name
identity match before the Marketplace adapter runs, and the adapter must not add a duplicate identity match after Marketplace navigation.

If Marketplace opens with the Facebook Page-only screen (`Pages can't use Marketplace`), the worker must open the
Facebook profile menu, choose `See all profiles`, and select the named target profile when it is present or another
profile row without the current-selection marker. If the picker visibly contains `Create Page`, stop the Marketplace
task immediately without clicking it or continuing to the listing form. A successful profile switch must be allowed to
settle and the Marketplace page must be checked again before form input.

The resolved target account may be passed internally to Marketplace profile recovery only as non-enumerable runtime
state; it must not be serialized into History, Schedule snapshots or API responses with credentials.

Marketplace's Select Account step only stores the intended publishing target and
must not switch the active Facebook session. The publish task starts in the selected
Account Window without a saved-name identity match; any required Facebook login or page/profile recovery remains visible.

### 修改限制

Do not treat Marketplace drafts as Group Post drafts. Preserve field selection behavior and the existing wait interval.

### Dependencies

`src/account-window-manager.js`, `src/fb-form.js`, `src/browser.js`, `src/config.js`, `/facebook-post`, drafts and schedules.

### Security 要求

Use the target account's authenticated persistent Account Window and do not expose credentials or arbitrary local files.

### Edge cases

Missing required fields, unavailable options, missing requested groups, location failure, media failure, `Limit reached` and
Facebook UI changes.

### 修改后测试

Use test mode or a controlled Marketplace draft, verify selected fields, media, result status and history entry.

### 当前限制

The implementation depends on Facebook Marketplace DOM selectors, the user's account permissions and a valid Account Window configuration.

## [RULE: publish.dispatch]

### 对应代码

- File: `server.js`
- Class: `TaskCancelledError`
- Function: `executeFacebookPost`, `createTask`, `executeTask`
- Route: `POST /facebook-post`
- Model: none

### 功能用途

Validate/queue a publish request, serialize work per Facebook Account Window or social Profile Window, execute Group or Marketplace publishing and report progress.

### Input

JSON publish payload from the frontend, including mode, account, groups, message, images, draft/schedule context and test settings.

### Output

Task snapshot/status, SSE log/state events, timeline entry and history entry.

### 必须保留

Per-account queueing, cancellation, test-mode behavior, wait settings, error capture and timeline/history recording. Every Group
and Marketplace publish task must resolve a saved account, require an enabled `account-windows.json` assignment, open or reuse
that account's independent persistent context, and inject its primary page. Missing or invalid configuration must fail visibly;
there is no fallback to the legacy global browser or a new tab. A running task cancellation must close only the Playwright pages
registered to that task, interrupt the current browser operation and
prevent subsequent publish actions; queued tasks must not open a browser page after cancellation. Explicit Stop is a hard
interruption boundary for browser work: it may close a shared Account/Social Window primary page registered by the task, but
must leave the persistent browser context available. Account/Social Window acquisition must recreate a usable primary page
before a later task starts.
At publish start, the task resolves the selected saved account and Account Window but intentionally skips the saved Facebook-name
identity comparison. Login-page, checkpoint, cancellation, pause, group-eligibility and Facebook form safety checks remain active.
Publish tasks use the account-window context and skip the legacy global browser resource lock. Unassigned accounts do not retain
the existing publish behavior; they must be configured in Account Windows before publishing.
Global Pause all covers queued and running publish tasks plus account readiness checks. It is cooperative: the current
step may finish, then the task waits before the next step; Resume releases the wait without closing the automation page.
Account-window publishing and readiness checks must reuse the configured primary page without opening worker tabs or bringing a
different global browser page to the foreground.
An unexpected Playwright page/context/browser closure during a scheduled task is recoverable: keep the schedule in RUNNING,
record a recovery reason, and wait for explicit resume. Only explicit cancellation or a confirmed business/browser operation
failure may produce Stopped or Failed.
Social TikTok Now and Schedule modes may atomically claim their newly inserted Schedule and start the existing scheduled task immediately;
the claimed RUNNING row must not be dispatched again by the external scheduler.

### 修改限制

Do not run duplicate account tasks concurrently or silently turn failures into success. Preserve response and task status shapes.

Scheduled execution must preserve the persisted Auto-close setting for any legacy non-publish worker page, but Account Window
primary pages are never auto-closed or force-focused by a publish task.

Scheduled posts for the same account share one queue-level minimum interval. The second and later Group or Marketplace
post must wait at least the configured `waitSec` after the previous successful/test-filled post; different accounts do
not share this delay. The last-post timestamp is persisted in SQLite so a server restart does not remove the minimum
interval protection.

Scheduled task queues are partitioned by target: Facebook Group/Marketplace work uses `account:<id>`, while Social work
uses `social:<platform>:<profile-binding>`. TikTok and Facebook tasks therefore do not wait for one another; tasks using
the same Facebook Account Window or the same social Profile Window remain serialized.

### Dependencies

`src/facebook.js`, task queue helpers, SSE streams, SQLite tables `timeline` and `history`, frontend publisher/schedule pages.

### Security 要求

Do not accept secrets in normal publish payloads. Keep administrative actions behind existing checks.

### Edge cases

Missing payload, unsupported mode, account busy, cancellation, browser failure, Facebook failure, partial group results and test mode.

### 修改后测试

Run syntax checks and a test-mode publish; verify queue state, cancellation, SSE log and history result.

### 当前限制

Actual publishing requires Facebook login, account access and a compatible Facebook UI.

## [RULE: publish.account-window-routing]

### 对应代码

- File: `server.js`, `src/account-window-manager.js`, `src/facebook.js`, `src/group-post.js`, `src/marketplace.js`
- Function: `requirePublishAccountWindow`, `executeAccountWindowPost`, `postToFacebookGroup`, `postToMarketplace`
- Route: `POST /facebook-post` and scheduled/retry execution
- Model: `data/account-windows.json`

### 功能用途

将所有 Group Post、Marketplace Post、Schedule 和 Retry 发布任务路由到目标账号自己的 persistent Account Window。

### 必须保留

- 目标账号必须来自已保存账号；账号必须存在有效且 enabled 的 Account Window 配置。
- 配置窗口未打开时，发布任务负责打开它；已打开时复用该窗口的 `primaryPage`。
- Group 和 Marketplace 发布不得调用 `newPageSafe`、旧 global browser、旧 primary page 或 new tab fallback。
- 每个账号使用独立 profile/context；同一账号继续使用现有 account queue，不同账号可以并行。
- Account Window 页面不是 task-owned page；取消、超时和失败只能中断当前操作，不得关闭该账号窗口。
- 缺少配置、profile lock、context/page 不可用必须返回明确失败，不得静默改用其他账号或窗口。发布任务不因 saved `fbName`
  与当前 Facebook identity 不匹配而停止；它仍然只能使用目标账号配置的 Account Window。

### 修改限制

- 不删除或替换已有 Account Window profile。
- 不改变 `/facebook-post`、Schedule、History、Timeline 的 response/data semantics。
- Account Check、Group discovery、Group management、Account Status、Account Switch 和 Auto Join 也必须使用各自目标账号的
  Account Window；它们不得回退到 legacy global browser。

### 修改后检查

- 已配置且未打开的账号发布时自动打开对应窗口，并使用其 primary page。
- 未配置账号发布失败，且日志/任务结果明确要求先配置 Account Window。
- Group 与 Marketplace 手动、Schedule、Retry 都不产生 new tab，也不触碰旧 global browser。
- Cancel/timeout 不关闭 Account Window；同账号任务仍串行，不同账号可并行。

## [RULE: accounts.switch]

### 对应代码

- File: `server.js`, `src/browser.js`, `src/switch-account.js`, account frontend scripts
- Class: none
- Function: `detectCurrentName`, `confirmAccountSwitch`
- Route: `POST /accounts/switch`, `POST /accounts/switch-account-page`, `POST /accounts/check-name`, `GET /detect-account`
- Model: `data/accounts.json`

### 功能用途

Switch the active Facebook account/profile context and check the account's displayed user name.

### Input

Account identifier/email and the current authenticated Playwright page/profile.

### Output

For `/accounts/switch`, an accepted `taskId` and later task result; persisted active-account state and UI-visible error/status information.

### 必须保留

Account list persistence, active-account handling, name detection and explicit failure results.

Account session selection must require a user confirmation immediately before the request. The Account Window route must reuse
the selected persistent primary page; it must not open a new page or perform password-based logout/login.

Only `/accounts/switch-account-page`, called by the Accounts page row action, may persist a newly detected Facebook `fbName`
after manual verification and must report the previous/current values. Shared widget, Group Post and Marketplace callers must
only verify identity and must report anomalies without updating account data.

The in-progress guard must be cleared in the switch task's terminal cleanup. A repeated request for the same target account may
reuse the active task; a different target must receive an explicit conflict without starting another browser operation.

After confirmation, the frontend must keep a blocking progress modal open until the switch task finishes. During the switch,
only `Exit and stop` may be used; progress must be driven by the task's live `progress` and `message` values.

Both completed and failed switch tasks must show a result modal with the target account and the success message, name update,
or error reason. The result modal remains blocking until the user clicks `Close`.

The readiness check must detect and compare the current Facebook account. If it matches the selected account, it must finish
without any logout/login step. If it does not match, it must stop and instruct the user to sign in manually in the selected
Account Window.

### 修改限制

Do not store passwords in source or logs. The Accounts page switch route may update only Facebook `fbName`; the explicit
`POST /accounts/check-name` flow separately updates the selected account's display `name` and `fbName` after full-name detection.

### Dependencies

`data/accounts.json`, `src/accounts.js`, `src/browser.js`, `src/switch-account.js`, account frontend scripts.

### Security 要求

Use the user's own Facebook session. Protect account data and avoid logging credentials.

### Edge cases

Missing account, no active session, name not found, changed name, profile lock and Facebook login/checkpoint.

### 修改后测试

Check account loading, switch result, name check and persistence without printing sensitive values.

Verify a matching current account does not log out or log in, while a mismatch reports `manual_login_required` and does not
start a credential-based login operation. Verify Exit requests cancellation during each wait stage.

Verify both successful and failed switches show a result popup and that the popup blocks other actions until Close.

### 当前限制

Name detection depends on Facebook's current UI and the selected profile's login state.

## [RULE: accounts.session-readiness]

### 对应代码

- File: `src/account-session.js`
- Function: `ensureAccountReady`
- Model: `data/accounts.json`

### 功能用途

为需要使用指定 Facebook 账号的后台任务提供统一的 session readiness 检查，减少不必要的 logout/login，并避免在没有确认账号身份时继续执行账号相关操作。

### Input 与输出

- Input: `account`、可选的 Playwright `page`、可选的 task `control`、`purpose`、`restoreControlPage`、`verifyCurrent` 和 `allowSwitch`。
- Output: allowlisted readiness result，包含 `ready`、`accountId`、`detectedName`、`matched`、`switched`、`verified` 和 `status`；失败时返回安全的 `reason` 与 `message`。

### 必须保留

- 必须优先使用真实 Facebook session 的 `detectCurrentName`；`currentPort` 只能作为本地 hint，不能单独证明当前身份。
- 当前账号匹配时必须跳过任何 logout/login，并返回 `status: "already_active"`。
- 账号不匹配或处于 Facebook login page 时必须返回 `manual_login_required`，不得读取、传递或使用保存的 password。
- `allowNameUpdate` 只能由明确授权的 Accounts page switch route 传入；启用时可在手动验证后保存新检测到的 `fbName`，其他调用必须在 mismatch 时停止且不更新资料。
- Readiness progress must report the current-account check and manual-login requirement; cancellation checks must run between long browser waits.
- 只有身份确认成功后才可以通过 `accounts.save` 更新目标账号的 `currentPort`，并清除同一 PORT 的其他账号标记。
- 不得在模块内获取 browser resource lock；lock、queue、task lifecycle 和 cancellation 由调用方负责。
- 必须支持 task progress/detail 与 `restoreControlPage`，且不得改变既有 API response shape。

### 修改限制

- 不得输出或返回 password、token、cookie、`.env` 内容或 profile 内部资料。
- 不得在模块内猜测账号身份；无法确认时必须 `ready: false` 并停止。
- 不得为了切换账号绕过 checkpoint、identity verification、管理员审批或 Facebook 安全限制。
- `broadcastState` 不得通过反向 require `server.js` 获取；只能使用调用方显式提供的安全 broadcaster（包括 `control.broadcastState`）。
- Account selection must use the selected Account Window primary page; automated credential-based switching is disabled.

### 依赖

`src/browser.js`、`src/switch-account.js`、`src/accounts.js`、`src/config.js`。

### 修改后检查

- `node --check src/account-session.js`。
- Mock 验证：已匹配账号不执行 logout/login；不匹配账号返回 `manual_login_required`；无法确认身份时不返回 ready；保存成功后才更新 active-account state。
- Verify a login-page or mismatch returns `manual_login_required` without reading or sending a password.

## [RULE: accounts.session-dispatch]

### 对应代码

- File: `server.js`
- Function: `resolveTaskAccount`, `resolvePublishTaskAccount`
- Route/worker: Facebook post tasks and scheduled post tasks
- Model: `data/accounts.json`

### 功能用途

在 Facebook publish automation 开始前，根据稳定的 `accountId` 或已保存 email 解析目标账号，并确认该账号已有可用的
Account Window 页面；发布流程不在此阶段执行 saved `fbName` 与当前 Facebook identity 的比对。

### 必须保留

- 优先使用明确的 `accountId`，不能把过期的 `currentPort` 当作目标账号证明。
- 目标账号无法唯一解析时安全失败，不在错误账号下执行 Facebook automation。
- 同一个 post 或 scheduled batch 只解析一次目标账号，后续 Group/Marketplace 操作复用同一个 Account Window 页面。
- 保留现有 task polling、cancel、history、timeline 和 publish response 行为。

### 修改限制

- 不在 helper 内获取第二层 browser lock。
- 不返回或记录 password、token、cookie 或其他凭据。
- 不在发布流程中执行账号 identity match，但不得绕过 Facebook login page、checkpoint、identity verification gate 或其他页面安全限制。

### 修改后检查

- 静态确认每个 Facebook publish task 都经过目标 Account Window；publish start 不再调用 `ensureAccountReady` 或其他 saved-name identity match。
- `node --check server.js`。
- 用明确 account ID 的测试 task 验证 Account Window session 直接继续；登录页和 checkpoint 仍返回明确状态。

## [RULE: accounts.check-name]

### 对应代码

- File: `server.js`, `src/switch-account.js`, `src/account-session.js`, `public/js/accounts.js`
- Class: none
- Function: `detectCurrentName`, `autoLoginAccount`, `findVisibleLoginSubmit`, `cleanText`, `normaliseName`, `compactAccountCheckError`, `navigateCheckToFacebookHome`
- Route: `POST /accounts/check-name` (`mode: account|groups`), `GET /detect-account`
- Model: `data/accounts.json`

### 功能用途

Check the selected account by inspecting the already signed-in Account Window, recording its complete Facebook name and synchronizing its Groups.

### Input

Selected account ID and the selected Account Window primary page.

### Output

An accepted `taskId`; the completed task returns the full detected name, a `nameUpdate` summary, Group sync results and an
explicit failure result for restrictions, unavailable windows, identity-detection or Group-discovery errors. Manual login and
verification gates remain paused in the same task until the user completes them and clicks Done.

### 必须保留

The Check route must support two bounded modes. `account` reads the complete profile/menu name from the selected Account Window
and updates that account's display `name` and `fbName` without Groups. `groups` first checks the saved Facebook identity and, when it is missing,
stale or unconfirmed, requires the user to sign in manually in that Account Window before continuing with Groups. A confirmed Groups identity must also refresh the selected account's display `name` and `fbName` before Groups are synchronized.
At most one nonterminal Check may exist for the same account and mode. Repeated requests for that account/mode reuse the active task; different accounts may run concurrently, while different modes for the same account remain serialized by its Account Window queue.

The detected value must come from the complete Facebook profile/menu name. A composer greeting or first-name fragment must not
be stored or used for identity matching.

Keyboard shortcut labels such as `CTRL B` are interface text, not Facebook profile names, and must be ignored while selecting
the complete name candidate.

Identity diagnostics should display the saved Facebook `fbName` before the internal account label so mismatch messages are
readable and do not confuse the account database name with the Facebook profile name.

Only the saved `fbName` field is a Facebook identity candidate. The account `name` and email are internal labels and must not
be compared as Facebook usernames.

The Check action is intentionally account-specific and may inspect only the selected Account Window. It may perform one
user-triggered login attempt with the selected account's saved password when Facebook is already showing its login page; it
must not log out, switch another account, invoke publishing, scheduling or Account Status workflows.

Opening `accounts.html` must not automatically call `/detect-account`; the Accounts page must not show the generic Detect
control. Account actions must remain bound to the selected account row/window.

Opening `accounts.html` must not automatically call `/detect-account`; Accounts-page controls must act only on the selected
account window. The Detect control is not shown on the Accounts page.

If the selected Account Window shows a login page, Check may make one attempt with only that account's saved login identifier/password. If Facebook asks for human verification, identity confirmation or manual sign-in, keep the same Check task paused and the selected Account Window reserved. Tell the user to finish the step manually in that Window and click `Done`; never solve a challenge, read/submit an OTP, or retry credentials. On `Done`, re-check the page. If the gate remains, stay paused; if clear and signed in, explicitly confirm Account language, navigate to Facebook home and continue the same name check. Account restrictions, unavailable pages and Profile errors remain task failures. English preparation is scoped only to Account Check and Groups Re-import; other Account Window operations must not invoke it.

Every Account Check and Groups Re-import starts by navigating the selected Account Window primary page to Facebook home. After the explicit language preparation step, navigate to Facebook home again before reading the complete profile name so a skipped or completed language check never leaves name detection on the Settings page.

### [RULE: accounts.check-name.home]

`navigateCheckToFacebookHome` owns the Check route's home-page boundary. It must use the selected Account Window primary page, keep the existing task cancellation/pause behavior, and run before the Check flow starts and immediately before the complete-name stage. It must not open another account, use the legacy browser, or bypass login, checkpoint, 2FA or identity verification.

Resume route: `POST /tasks/:id/resume` is available only while this route's task is waiting for `manual-facebook-verification`.

The login submit control must be resolved from the visible accessible `Log in`/localized button name as well as existing
submit attributes and button text, with only a bounded wait for dynamic rendering; it must never submit a different form or
retry the credentials indefinitely.

Treat `name` and `fbName` as the same visible Facebook profile name. The selected account's old and new `fbName` values and old/new display `name` values must be returned in `nameUpdate` and shown in the final Check summary. A
missing or changed name is updated only for the selected account record after the full name is successfully detected. When a non-empty display name changes, preserve its previous value in the private `nameAliases` list so legacy History rows can still match; do not expose aliases through the account list API.

Groups must be checked only after the selected account identity is confirmed. A Groups check that cannot confirm identity must
stop with a manual-login instruction before Groups are read or changed.

The account/group Check progress modal must remain task-owned while the browser task is running. The task can continue while
the user scrolls and operates other page controls; its full task card remains interactive, while the surrounding overlay must
not block background pointer input. It may also be minimised to a top-right compact control showing only the task name and
progress bar, and clicking that control must restore the full modal without stopping, restarting or changing the task.
When the in-app shell changes route, an active full or minimised Check task widget must remain mounted and fixed at the
top-right; returning to the task widget must restore the same task state rather than creating a second task view.
Check task uniqueness is scoped to the selected account and operation mode: one `Check account` and one `Check groups` may
exist per account, while different modes or different accounts may run/queue independently. Each task keeps its own progress,
result and confirmation state.

If Facebook is still rendering a logged-in loading/skeleton state and the complete name is unavailable, Check may remain in the
name stage and refresh the Account Window page every 30 seconds until the name is found or the user cancels the task.

### 修改限制

Set the selected account's display `name` and `fbName` to the complete detected Facebook profile name. Preserve a previous non-empty display name in `nameAliases` for legacy History matching. Do not compare the display `name` or email as Facebook identity candidates.

Use the selected account's saved credentials only for one bounded login attempt when its Account Window is already on Facebook's
login page. Do not bypass Facebook checkpoint or identity verification. Pause at resumable manual login/verification and stop only if the account is restricted, the Window is unavailable, or the resumed check cannot continue.

### Dependencies

`src/switch-account.js`, `src/browser.js`, `data/accounts.json` and account frontend scripts.

### Security 要求

Do not log credentials or expose profile internals; use only the authenticated user's browser context.

### Edge cases

No active page, Facebook login screen, name not found, mismatch, timeout and profile lock.

### 修改后测试

Run Check for an account with no `fbName` and for an account with an old `fbName`; verify both records receive the complete
Facebook name and the final summary states the old/new values. Verify every Check navigates its selected Account Window to Facebook home before starting and again before name detection. Verify a detected login verification gate keeps the same task paused, `Done` re-checks the gate, stays paused if it remains, and resumes name detection from Facebook home after it clears.

Verify a scheduled Group Post and Marketplace task uses the selected Account Window directly without requiring the saved full
`fbName` to match the visible Facebook identity; account Check itself must still use the complete name and never fall back to the
internal account label or a first-name fragment.

Verify Check logs out and logs in only the selected email, then starts Groups after name update; verify it does not invoke
Schedule, Publish or Account Status code paths.

When the profile cannot be launched, verify the task fails with a short recovery message and does not display the full
Playwright Chromium call log in the Check modal.

### 当前限制

Detection depends on Facebook's current account-menu/page DOM.

Browser launch failures must be shown as a short recovery message; the Check modal must not expose the full Playwright call log.

When Check fails, the same error must be rendered once in the error area; task detail duplicates must be collapsed or hidden.

The minimise/restore control must be checked in expanded and compact states, including progress updates while compact and
restoration after completion or failure. Expanded mode must also be checked for background scrolling and pointer interaction outside the task card.

## [RULE: accounts.check-name.manual-resume]

### Purpose

Pause an account Check at a Facebook human-verification or manual-login gate, then continue the same task after the user completes the step and presses `Done`.

### Corresponding code

- `src/account-session.js`: `inspectFacebookManualGate`, `autoLoginAccount`.
- `server.js`: `taskControl.waitForManualAction`, `taskControl.resumeManualAction`, `POST /tasks/:id/resume`, `waitForManualAccountSession`.
- UI: `public/js/accounts.js`, `public/js/accounts-setup.js`, and the existing account Check task widgets.

### Required behavior

- Keep the same task ID, selected Account Window and Account Window task ownership while waiting. Do not release the Account Window to another task during manual verification.
- A human challenge, checkpoint, two-step verification screen or manual login requirement sets `executionState=paused` and `waitingReason=manual-facebook-verification`; it must not finish as `failed`.
- `Done` is only a user signal. Re-inspect the selected Window; if login or verification remains, pause again. If the session is ready, explicitly confirm Account language for this Account Check / Re-import, navigate to Facebook home, and continue reading the full name in the same task. Do not run English checks for other task types.
- Multi-account checks expose a separate `Done` action for each paused account. Resuming one account must not resume or cancel another account's task.
- Cancellation while waiting must release the waiter so normal task cancellation and Account Window release can finish.
- Account disabled/restricted states, Profile failures and unavailable pages remain explicit failures. Never solve challenges, collect verification codes, or submit credentials a second time after manual continuation.

### API

- Resume: `POST /tasks/:id/resume`; only an active `check-account-name` task waiting for `manual-facebook-verification` may resume.
- Read status: existing `GET /tasks/:id` exposes `executionState`, `waitingReason`, `message` and `details`.

### Validation

- `node --check src/account-session.js`, `node --check server.js`, `node --check public/js/accounts.js`, and `node --check public/js/accounts-setup.js`.
- Verify the resume route rejects a non-waiting or non-Account-Check task; verify cancellation releases a manual waiter.
- Live Facebook challenge completion must remain a user-controlled environment check and must not be simulated by automatically solving or submitting the challenge.

## [RULE: ui.task-dock]

### 功能用途

Keep an active account/group Check task widget mounted across the in-app shell's route changes.

### 必须保留

- Only widgets explicitly marked as active persistent task widgets may be detached from the route modal slot.
- The existing DOM node and task state must be reused after navigation; navigation must not cancel, restart or duplicate the task.
- The compact widget remains fixed in the top-right and must not block pointer input outside its own control.

### 修改限制

Do not preserve arbitrary route modals or user content outside their owning route. The scoped `accounts.check-name.manual-resume`
route may resume only its active task after the user completes a Facebook verification; this exception must not change other task
APIs, polling, cancellation, account isolation or Facebook automation behavior.

### 依赖与检查

`public/js/shell-router.js`, account Check task markup and account task state.

Check navigation between Accounts and another route while a task widget is active; verify one widget remains visible, its task
progress is unchanged, and background controls remain clickable. Start one account check and one groups check for the same
account, then verify a repeated operation is refused until its existing result is closed.

## [RULE: accounts.group-sync]

### 功能用途

Compare the groups discovered on Facebook with the groups already linked to the checked account, add newly discovered groups and report account links that were not found.

### Input 与输出

- Input: account ID and the normalized group list returned by Facebook discovery.
- Output: scanned count, matched record count, newly added groups, corrected polluted group names, new account links, existing links and stale account-link candidates.

### 必须保留

- Match groups by URL/GID before any name fallback.
- Add newly discovered groups as Unassigned groups and link them to the checked account.
- When an opened group page returns a verified name, use that name to correct the existing record; card metadata is never a name source.
- When the page name is not verified, keep the URL fallback for discovery but do not overwrite an existing normal or polluted name with that fallback.
- Do not remove stale account links during the Check task.

### 修改限制

Stale links are only removed after an explicit user approval through the account confirmation flow. If the user does not approve, the existing account links remain unchanged.

### Dependencies

`server.js`, `src/facebook-groups.js`, `data/groups.json` and the account-check frontend.

### Edge cases

An empty discovery result can produce stale candidates for previously linked groups; these candidates must be shown for approval and must not be deleted automatically.

### 修改后检查

Verify that discovered groups are added, existing links are matched, stale candidates are reported, approval removes only the selected account links, and closing without approval preserves them.

## [RULE: accounts.group-discovery-see-all]

### 功能用途

在 account Check 的 Facebook 小组扫描开始前，打开 Groups 页面上的完整小组列表，避免只读取侧栏当前显示的少量小组。

### 输入与输出

- Input: 当前登录的 Facebook Playwright page。
- Output: 经过 `See all`（没有时兼容 `See more`）展开或跳转后的完整 DOM 中读取的小组列表。

### 必须保留

- 使用当前 account Check 已提供的 page，不把 account.html 切换到 Facebook 前台。
- 仍使用 URL/GID 识别小组，并继续滚动页面及可滚动容器读取延迟加载的小组。
- 找不到展开控件时继续扫描已加载内容，并通过进度信息说明情况。

### 修改限制

不要因为第一次视口没有小组就报告扫描结果为 0；不要修改 Facebook 登录、账号切换或发布流程。

### 依赖

`src/facebook-groups.js`、Playwright page 和 account-check progress callback。

### Edge cases

Facebook 可能使用 `See all` 链接、`See more` 按钮、不同语言文案或动态加载 DOM；扫描仍需有上限并避免无限滚动。

### 修改后检查

验证可用时点击 `See all`，最多读取 20 个滚动批次，扫描结果不会因侧栏初始可见数量而提前结束。

## [RULE: accounts.group-discovery-name]

### 功能用途

从 Facebook 小组链接或小组卡片中记录纯粹的小组名称，不把 `You last visited`、`Last active` 和其他卡片辅助文字一起保存。

### 输入与输出

- Input: Facebook Groups 页面中带有 `/groups/` URL 的 anchor，以及在同一 Account Window context 中的最多四个临时标签页里打开小组页面后读取的标题。
- Output: 小组名称、规范化小组 URL 和 GID，供 account Check 的同步逻辑使用。

### 必须保留

- Groups 列表卡片只用于收集 URL/GID，不能把卡片 `innerText` 当成名称，因为其中可能包含 `You last visited`、`Last active` 和时间。
- 必须为每个收集到的小组打开其页面并优先从可见 `h1`、`og:title` 或页面 title 读取纯小组名称；可使用最多四个同一 Account Window context 的临时标签页并发检查，循环复用标签页处理其余群组，结果顺序仍须与发现顺序一致。
- 检查用临时标签页完成后必须关闭；不得创建另一浏览器或登录 session，不得改变 Account Window task ownership。
- 单个小组页面打不开或没有可用标题时，只允许回退到 URL segment，并在 Check 结果中报告名称未验证；不能回退到带时间的卡片文字。
- 保留 URL/GID 去重，并让 account Check 的取消和暂停操作在并行检查期间仍然有效。

### 修改限制

不要把小组的最近访问时间、`View group`、`See all` 等 UI 文案写入 Group name；不要改变小组 URL/GID 的识别方式。并发标签页固定最多四个，不能无限制打开页面。

### 依赖

`src/facebook-groups.js` 和 Facebook Groups DOM。

### Edge cases

Facebook 可能把卡片文本渲染为多行或同一行；名称提取必须兼容两种空白形式，无法提取时才回退到 URL segment。

### 修改后检查

验证类似 `marketing test 1 / You last visited / about an hour ago` 的卡片不会直接写入名称；打开对应小组页面后最终只记录页面正式名称，不记录辅助文字。确认最多同时使用四个同 context 标签页、结果顺序保持发现顺序、结束后临时标签页关闭，且取消/暂停仍然有效。页面失败时验证结果必须明确显示 fallback。

## [RULE: accounts.confirm-check]

### 功能用途

Finalize an account check by saving the detected Facebook name and optionally removing stale account links approved by the user.

### Input 与输出

- Input: account ID, detected Facebook name and an optional list of stale group IDs.
- Output: saved account name and the number of account links removed.

### 必须保留

Only remove the checked account ID from the explicitly submitted group IDs. Keep the group records, section/folder placement and links for all other accounts unchanged.

After the check finishes, the account UI must separate completed sync results from pending changes. When the detected Facebook name differs from the saved name or stale account links are found, show a dedicated confirmation panel with the exact old/new name or group names and locations before the user chooses an action.

### 修改限制

Do not remove links during `/accounts/check-name`. Do not treat a missing approval or a closed modal as approval.

### Dependencies

`server.js`, `data/accounts.json`, `data/groups.json` and `public/js/accounts.js`.

### Security 要求

Validate the account and group IDs at the route boundary and do not accept arbitrary filesystem paths or credentials.

### 修改后检查

Submit a controlled approval with stale group IDs and verify only those links are removed; submit no IDs and verify no group links change.

## [RULE: groups.manage]

### 对应代码

- File: `server.js`
- Class: none
- Function: group load/save/move/copy/delete/update handlers
- Route: `/groups*`, `/group-sections*`, `/group-folders*`
- Model: `data/groups.json`, `data/group-sections.json`, `data/group-folders.json`

### 功能用途

Manage saved Facebook groups, sections and folders used by the publisher and Marketplace selector.

### Input

Group names/URLs/IDs, section/folder IDs, ordering and bulk-operation payloads.

### Output

Updated JSON data and JSON success/error responses consumed by the Groups and publisher pages.

### 必须保留

URL normalization, group identity handling, hierarchy links, ordering and safe deletion behavior.

### 修改限制

Do not delete or move unrelated groups. Keep group IDs and linked account behavior compatible.

### Dependencies

The three `data/*.json` files, `public/js/app.js`, `public/js/groups-page.js`, publisher and Marketplace pages.

### Security 要求

Validate names, URLs and IDs; do not use group data to expose arbitrary filesystem paths.

### Edge cases

Duplicate groups, invalid URLs, missing IDs, orphan links, empty sections and bulk-operation partial failures.

### 修改后测试

Load groups, create/update/reorder/link/move/copy/delete a controlled record and reread the JSON result.

### 当前限制

Persistence is JSON-file based and has no confirmed multi-user locking layer.

## [RULE: publisher.group-lists]

### 对应代码

- Files: `server.js`, `src/mysql-local-database.js`, `src/group-lists.js`, `src/publish-result.js`, `public/partials/groups.html`, `public/js/account-step.js`, `public/js/publisher-ui.js`, `public/js/marketplace.js`, `public/js/history-page.js`, `public/css/history.css`
- Functions: `publisherGroupListsForAccount`, publisher group-list API handlers, `reloadPublisherGroupLists`, `selectPublisherGroupList`, `renderGroupListControls`, `applyPublisherGroupPagination`, `handleFirstTabNext`, list dialog handlers, `groupAccountEligibility`, `summariseGroupResults`
- Routes: `GET /group-lists`, `POST /group-lists`, `DELETE /group-lists/:id`
- Tables: SQLite `group_lists` / `group_list_groups`; MySQL `GroupLists` / `GroupListGroups`; existing Groups records remain authoritative for group identity and account links

### 功能用途

Show one account-specific generated all-groups list plus shared custom lists in the Group Post and Marketplace group selector. Custom list membership is independent of account links and is persisted in the local MySQL authority.

### 必须保留

- The account's generated all-groups list contains only Groups linked to that account and cannot be deleted. Other accounts' generated lists are not shown.
- Custom lists are visible regardless of the currently selected account.
- The list-name search lives inside the expanded group-list dropdown, not beside the closed selector. It filters only list options and must not change the active list, group checkbox selection or the separate group-name search.
- On first-tab Next, compare the selected count with the full unique membership count of the currently open list, not the group-name search results. Prompt only when `1 < selected < total`. Choosing not to save proceeds to Step 2; choosing to save asks for a name, copies those groups through the validated list API, retains the selected targets for this post, and proceeds only after the save succeeds. Cancelling the prompt stays on Step 1.
- Show at most 16 Group rows per page. Page changes must preserve checked Groups; the selected count and Select All behavior cover all Groups matching the current list and group-name search across pages. Changing the list or group-name query returns to page 1.
- Pagination-hidden rows must not consume layout: the publisher-scoped `[hidden]` rule must override both the inline Groups partial row display and shared component styles.
- Creating a custom list copies selected groups from exactly the currently open list. The source list remains unchanged; groups from a second list cannot be mixed into that create request.
- Group membership uses Group IDs, preserves selection order and may be copied into multiple custom lists. Deleting a custom list removes only the list and membership rows, never Groups records.
- When a publish target is a saved Group not linked to the selected account, record its result as `skipped` and continue with later eligible Groups. This does not bypass Facebook membership or checkpoints. Marketplace listing publication remains independent; only ineligible optional Group cross-post targets are skipped.
- History must distinguish partial completion from total failure and show per-Group skipped/result statuses in the read-only details.
- Preserve Schedule snapshots, one-task History semantics, Account Window ownership, existing Facebook safety checks and MySQL-to-runtime durability.

### 修改限制

- Validate that the account and source list exist and that every copied Group ID belongs to that source list. Limit names to 100 characters and reject empty lists.
- Do not encode custom-list membership into `Groups.account` or change account/group link behavior.
- Reject deletion of generated `account:*` lists on the server even if the UI is bypassed.
- Do not stop later Group targets for an account-link mismatch. Existing checkpoint/cancellation handling remains authoritative and may stop work for safety.

### 修改后测试

- Run syntax checks and `node --test tests/*.test.js`.
- Verify source-list copy leaves the source intact, new list membership/order reads back, lists appear across account selectors, and deletion removes only the custom list.
- Verify generated account lists differ by account and cannot be deleted; reject mixed-source IDs and unknown accounts/lists.
- Verify the closed selector has no adjacent search field; opening it reveals the list-name search and options. Verify case-insensitive filtering, no-match state, Escape/outside-click close and clearing the query without changing the current list or selected groups.
- Verify first-tab Next prompts for 2..N-1 selections only; no groups, one group and all groups advance directly. Verify No advances without a list, Cancel remains on Step 1, and Yes copies the selected IDs, retains the current post selection and advances only after successful creation.
- Verify no more than 16 matching Group rows are displayed per page, Previous/Next boundaries and page reset on list/search changes, and checkbox/Select All/selected-count behavior across page navigation.
- In a browser, count rows with rendered client rects as well as `hidden` attributes; assert only 16 rows occupy layout when the footer reports page 1 of multiple pages.
- Verify linked, unlinked and unknown legacy Group targets; unlinked targets appear as `skipped` in History while later targets continue. Verify Marketplace still publishes its listing when every optional Group target is skipped.
- In MySQL local mode, restart and read back both new tables; visually check the publisher selector, create dialog, deletion confirmation and narrow layout.

## [RULE: groups.sections]

### 对应代码

- File: `public/partials/groups-manage.html`, `public/js/groups-page.js`, `public/css/groups.css`
- Function: `renderSections`, `bindSectionReordering`, `moveActiveSectionDrag`, `finishSectionDrag`, `persistDraggedSectionOrder`, `openSectionContextMenu`, `deleteContextSection`
- Route: `POST /group-sections/reorder`

### 功能用途

展示 Groups 的 Section bar，并让用户通过点击切换 Section、长按后拖动真实 Section 标签来调整顺序。

### 必须保留

- All groups 与 Unassigned 是固定导航项，不参与排序。
- 普通点击仍然只切换 Section。
- 长按拖动完成后通过现有 `/group-sections/reorder` 保存顺序。
- Add section 保持可用，但使用 icon-only `+` 控件。
- Section manager 的命名/删除功能继续保留，通过双击或聚焦后按 Enter/Space 的 `Sections` caption 进入。

### 修改限制

- 不删除 Section manager 的底层功能或改变 Section 数据格式。
- 不把拖动操作改成会移动 Group 数据的操作。
- 保存失败时恢复显示顺序并提供可见错误反馈。

### 修改后检查

- 点击真实 Section 会刷新对应 Group 列表。
- 长按并横向拖动真实 Section 后，刷新页面仍保留新顺序。
- All groups、Unassigned 和 `+` 控件不会被错误拖动。
- 在真实 Section tab 上点击右键会打开 Delete 菜单，并继续经过删除确认流程。

## [RULE: groups.folder-select-all]

### 对应代码

- File: `public/partials/groups-manage.html`, `public/js/groups-page.js`, `public/css/groups.css`
- Function: `renderGroupsPage`, `toggleFolderGroupSelection`
- Route: none

### 当前状态

已按用户最新要求停用 Folder 行级 `Select all` 控件。Folder 不再提供该按钮；Groups content container 的全局 `Select all` 与 bulk actions 继续保留。

### 必须保留

- Folder 点击只切换当前 Folder，不触发 Group 批量选择。
- Group bulk `Select all` 仍只作用于当前可见 Group，并继续保持搜索和 Section 范围限制。

### 修改后检查

- Folder list item 不渲染 `data-folder-select-all` 或 `groups-folder-select-all`。
- Groups content container 的全局 `Select all`、Copy、Move、Delete 和 Clear 仍可用。

## [RULE: groups.master-detail]

### 对应代码

- File: `public/partials/groups-manage.html`, `public/js/groups-page.js`, `public/css/groups.css`
- Function: `renderGroupsPage`, `selectFolder`, `folderNavigationItems`, `folderGroups`
- Route: none

### 功能用途

将 Groups 主视图展示为 Section 顶部全宽、左侧 Folder 单选列表、右侧 Groups 详情面板的 master-detail layout。

### 必须保留

- Section tabs、搜索、全选栏、Group checkbox、Group actions、Folder add/edit/delete 和 Account Links tab 必须继续可用。
- Group bulk action bar（`Select all`、`Copy selected`、`Move selected`、`Delete selected`、`Clear`）必须属于 Groups content container，不能被 Section tabs 视觉上包住或当成 Section 控件。
- 点击 Folder 后右侧只显示当前 Folder 直接包含的 Groups，每个 Group 独占一行。
- Unassigned groups 继续可访问；没有 Groups 的 Folder 必须显示明确 empty state。
- 主 Groups 视图不再使用 Folder/Unassigned 折叠箭头或 accordion 展开状态。
- 默认进入当前 Section 时优先选中第一个真实 Folder；没有真实 Folder 时选中 Unassigned。
- Group selection 与现有 `selectedGroupIds`、bulk actions 共用，不得改变 account links 或 Group 数据归属。
- Groups data loading must be visually distinct from an empty result: show a loading count/skeleton while the first request is pending, retain existing rows during refresh, and keep refresh failures visible with Retry.

### 修改限制

- 不改变 `/groups`、`/group-sections` 或 `/group-folders` API、数据格式和持久化语义。
- 不把 Account Links Manage modal 的树状选择器误改成主 Groups master-detail 的数据流程。
- 不因切换 Folder 删除、重排或修改 Groups/Folders/Sections 数据。
- 视觉调整必须复用现有 `--groups-*` tokens，并支持 light/dark、responsive 和 keyboard focus。

### 修改后检查

- 主 Groups view 显示 Folder list 与右侧单列 Group detail panel。
- 点击不同 Folder 后，右侧 Group rows 和计数同步切换；折叠箭头不再出现在主视图。
- 搜索、全选、Group menu、Folder actions 和 Account Links tab 的既有行为保持可用。
- 空 Folder、Unassigned 和无搜索结果均显示明确状态。

## [RULE: groups.drag-drop]

### 对应代码

- File: `public/partials/groups-manage.html`, `public/js/groups-page.js`, `public/css/groups.css`
- Function: Group drag source/drop target binding, visible Group reorder persistence and Folder/Section placement handlers
- Routes: `POST /groups/reorder`, `POST /groups/move`

### 功能用途

提供可见的指针拖放体验：Group 始终可抓取；普通点击仍保持点击行为，Group 可在当前列表中换位，也可放入当前或自动打开的 Folder/Section。

### 必须保留

- Group 始终允许从非控制区域开始拖动；现有 Group actions、checkbox、copy、delete 和 account links 必须继续可用，控制元素点击不能被拖动逻辑拦截。
- 拖到 Folder 使用现有 `/groups/move` 并保留 Folder 所属 Section；所有 Folder（包括空 Folder）都先自动打开；已有 Groups 的 Folder 再在 Group 行之间选择插入位置，空 Folder 的整个右侧内容区可直接接收 Group。
- 拖到 Section 自动打开该 Section，释放到 Section 时进入该 Section 的 Unassigned。
- 列表内换位使用现有 `/groups/reorder`，不改变 Group ID、名称、URL、账号链接或层级关系。
- 拖动开始、目标 hover、插入位置、完成和失败都必须有可见状态；拖动期间必须清除文字选区并锁定 `user-select`；拖动预览只显示轻量 Group 摘要，位于鼠标右下方且不能遮挡鼠标热点；失败时清理拖动状态并刷新回原数据。
- 使用现有 `--groups-*` tokens，支持 light/dark、键盘焦点和窄屏布局；不得添加凭据、文件路径或新的持久化格式。

### 修改限制

- 不把 Section reorder 的长按拖动误认为 Group placement；Section 本身仍只调整 Section 顺序。
- 不绕过服务端 placement validation，不直接修改 `data/*.json` 或 Lark records。
- 不在 dragover 中频繁请求服务器；只在 drop 后调用一次对应保存 API。

### 修改后检查

- 拖动 Group 显示半透明拖动预览和 drop target 高亮；点击 Group 控件仍保持原本行为。
- 拖入可见 Folder 后 Group 的 Section/Folder 归属、左侧计数和右侧列表更新。
- 拖到 Section 并悬停后自动打开该 Section；释放到 Section 后 Group 位于该 Section 的 Unassigned。
- 列表内拖动后刷新仍保留新顺序；普通模式、按钮点击和 checkbox 操作不被拖动逻辑拦截。

## [RULE: groups.account-search]

### 对应代码

- File: `public/partials/groups-manage.html`, `public/js/groups-page.js`, `public/css/groups.css`
- Function: `renderLinks`
- Route: none

### 功能用途

在 Groups → Account Links 中按保存的 account name 或 Facebook name 筛选 account link rows。

### 必须保留

- 搜索必须是前端筛选，不得改变 account link 数据或 Group link 数据。
- 搜索不应因为 email 匹配而显示不符合名称的账号。
- 清空搜索后恢复全部有 saved login 的账号。
- 每个 Account Links row 最多展示三行 Group tag 预览；未展示的 linked Groups 必须通过可点击的 `+N` 控件进入现有 Manage Groups 窗口查看。

### 修改后检查

- 输入 account name 的部分文字时，只显示匹配的 account rows。
- 没有匹配项时显示明确空状态；清空后列表恢复。

## [RULE: accounts.name-search]

### 对应代码

- File: `public/partials/accounts.html`, `public/js/accounts.js`, `public/css/accounts.css`
- Function: `renderAccounts`
- Route: none

### 功能用途

在 Accounts 页面按 account name 或 Facebook name 筛选账号列表。

### 必须保留

- 搜索只影响当前列表显示，不删除、修改或重新排序账号数据。
- Check、Open/Close Window、Edit Account 和 Delete actions 必须继续绑定到筛选后的正确账号。
- 清空搜索后恢复全部账号。
- Search input must start empty and must not be populated by Chrome autofill/autocomplete; only user-entered text may filter the list.

### 修改后检查

- 输入名称部分文字时只显示匹配账号。
- 对筛选结果执行 Check、Open/Close Window、Edit 或 Delete 时，使用正确 account id。
- 没有结果时显示明确空状态。

## [RULE: groups.context-menu]

### 对应代码

- File: `public/js/groups-page.js`
- Function: `bindGroupMenus`
- Route: none

### 功能用途

让用户在任意 Group row 上点击右键时直接打开该 Group 现有的 actions/settings menu。

### 必须保留

- 右键只打开现有菜单，不新增另一套 Group 操作逻辑。
- Existing Open、Edit、Copy、Move、Remove from folder 和 Delete actions 保持不变。
- 右键行为不能直接执行删除、移动或复制，用户必须继续点击菜单项目。

### 修改后检查

- 右键任意 Group row 会显示对应 Group 的菜单。
- 菜单仍显示正确 Group 的操作。
- 右键不会弹出浏览器默认 context menu。

## [RULE: groups.bulk-selection]

### 对应代码

- File: `public/partials/groups-manage.html`, `public/js/groups-page.js`, `public/css/groups.css`
- Function: `updateBulkBar`, `visibleGroupIds`
- Route: none

### 功能用途

提供当前可见 Group 的全选、已选数量、批量复制/移动/删除和清除选择操作。

### 必须保留

- `Select all` 只选择当前筛选和 Section 范围内可见的 Groups。
- 批量操作仍使用现有 handlers，不改变选择状态或数据格式。
- 桌面端操作控件保持在同一条清晰的 action bar，窄屏时批量按钮独立换行。

### 修改后检查

- 选择框文字显示为 `Select all`。
- 选择多个 Group 后数量、批量按钮和 Clear 都可见且不互相挤压。
- 清除选择后 Bulk bar 自动隐藏。
- Bulk action bar 必须使用不透明主题背景，不能让下方 Group 文字穿透。

## [RULE: schedule.live-log]

### 对应代码

- File: `public/partials/schedule.html`, `public/js/schedule-post.js`, `public/css/schedule.css`
- Route: `schedule.html`

### 功能用途

Keep the Schedule page focused on scheduled-post state and actions by omitting the Schedule-only Live Log panel.

### 必须保留

- Schedule must not render the Live Log card, worker-disconnected banner, log filters, search, copy/export controls or log body.
- Schedule must not open its own `/logs-stream` EventSource connection.
- The shared `/logs-stream` endpoint and live-log surfaces used by other pages remain available.
- Schedule cards, Timeline, retry/resume/stop actions, scheduling APIs and worker runtime behavior remain unchanged.

### 修改限制

- This is a Schedule UI-only removal; do not delete shared logging infrastructure or change server log production.
- Do not remove the global `liveLog` preference because other pages still use it.

### 修改后检查

- Run `node --check public/js/schedule-post.js`.
- Confirm `schedule.html` has no Schedule live-log markup or Schedule-specific `/logs-stream` subscription.
- Confirm the shared `/logs-stream` endpoint and non-Schedule log consumers remain present.

## [RULE: schedule.calendar-day-filter]

### 对应代码

- File: `public/partials/schedule.html`, `public/js/schedule-post.js`, `public/css/schedule.css`
- Function: `renderScheduleCalendar`, `selectScheduleCalendarDate`, `changeScheduleCalendarMonth`, `selectScheduleToday`, `schedPass`
- Route: `schedule.html`, data source `/schedules`

### 功能用途

Use the full Social Post calendar interaction as the Scheduled page's date selector. The selected local calendar day filters the existing Schedule board so users can inspect that day's tasks without changing Schedule data or APIs.

### 必须保留

- Show a full month grid with Previous month, Today and Next month controls.
- Each populated date shows a circular day number with a left TikTok summary and a right Facebook summary. Each platform summary has proportional solid status bars for Pending, Finished and Failed/Stopped; widths are scaled independently within that platform. Running remains separate and must not be folded into Pending; it may remain visible in the accessible date count and selected-day board.
- Clicking a date selects that local day, updates the selected-day label and renders the existing Schedule board/card actions for that date.
- Keep the existing `/schedules` loader, summary counts, card-size preference, card actions, retry/recovery behavior and date-based terminal cleanup semantics.
- Use the existing Schedule card renderer and status semantics; do not create a second Schedule data store or Social-only modal/settings flow.

### 修改限制

- The All/Range Schedule filter controls and standalone Board/Calendar switch are replaced by the calendar day selector; do not add a second date filter UI.
- This is a presentation/filtering change only. Do not change schedule persistence, status transitions, scheduler timing, API response shapes, authentication, authorization or media paths.
- Month navigation changes the calendar view only; Today and date selection update the board's selected local day.

### 修改后检查

- Run `node --check public/js/schedule-post.js`.
- Verify the Schedule page renders the month grid, date circles, status bars, Today/month navigation, selected-day label and existing task board.
- Verify populated calendar cells split the three status bars into TikTok and Facebook columns, including dual-platform Social schedules in both columns and legacy Facebook Group/Marketplace schedules in the Facebook column.
- Verify clicking a populated and empty date changes the board to that local date, while card actions and error states remain available.
- Verify no Schedule row, History row, Draft, media file or credential is changed by calendar navigation or selection.

## [RULE: schedule.card-density]

### 对应代码

- File: `public/css/schedule.css`, `public/js/schedule-post.js`
- Selector: `body[data-page="schedule"] .schedule-post-card`

### 功能用途

提供 Schedule board 的紧凑 card 样式；当 `scheduleCardLarge` 关闭时，每个 post card 约占原来一半的横向空间，同时保留必要内容和操作。

### 必须保留

- Schedule board always shows the base Pending, Running and Finished areas.
- Failed and Stopped use separate conditional areas and are hidden when empty,
  so the board remains compact when there are no terminal errors. Stopped is a
  full-width recovery area placed below the three base areas.
- Failed uses the same full-width board row as Stopped.
- In Small card mode Failed and Stopped use six cards per desktop row; in Large card mode they use three cards per desktop row.
- Every non-empty status area supports Expand/Collapse. Collapsed Running and Finished retain at least two rows,
  except TikTok Schedule Post, whose Pending scroll behavior and remaining collapsed rows are defined under `[RULE: ui.tiktok-post-page]`;
  collapsed Failed and Stopped retain at least one row, using the active responsive card column count.
- Failed tasks remain available through the visible Retry action and are not
  automatically re-run by the scheduler.
- Stopped remains a full-width container, but its cards use the same measured
  width as cards in the base areas; the Settings large-card preference applies
  consistently to every status area.
- 每个 card 仍显示媒体、标题、日期时间、post type、status 和原有操作按钮；TikTok card 的发布信息只显示 account，Facebook card 显示 account 与 destination（personal profile、单个 group 名称或多个 groups 数量）。
- Every Schedule card, including cards without a live Draft, must expose a delegated read-only view action; the view handler
  must remain usable when `drafts-page.js` loads after the Schedule renderer.
- Calendar view、card 点击查看、Pending 倒计时、取消、停止和 View 行为不改变；Retry 的新时间选择行为见 `drafts.schedule`。
- Pending continues to provide Change time; Failed and Stopped Retry must open a future-time picker and must not start immediately.
  - A due Pending card without a server runtime must say it is waiting for scheduler claim; Failed cards must show the recorded schedule/task or Social platform error when available.
- The Schedule header provides a global Pause all / Resume all control for every queued or running task.
- Pending card must provide a Change time action in addition to Cancel. The edit modal must start from that schedule's current
  publish time, not from the current system time.
- TikTok Pending expanded mode must use the same six-column track sizing as the full-width Failed row; expanded Pending cards must stay inside the Pending container and fill their grid track without changing the Failed card behavior.
- If TikTok Pending is already expanded, its Collapse control must remain available even when the filtered Pending list becomes empty.
- Running 区域必须区分真正执行中的任务与仍在账号队列/账号间隔中等待的任务；等待任务必须显示等待原因，并在服务器提供下一次开始时间时显示倒计时。
- 小屏幕时 card 必须回到单列，避免内容不可读。

### 修改限制

- 这是可逆的 CSS density trial，不改变 schedule 数据、API、状态转换或发布流程。
- 不隐藏 card 的状态、错误或操作按钮来换取尺寸缩小。

### 修改后检查

- `node --check public/js/schedule-post.js`。
- `node --check server.js`。
- Schedule board 的 post card 在桌面宽度以两列紧凑排列；card 内容和按钮仍可见。
- Empty state、Pending/Running/Finished 栏及 Calendar view 不应出现 layout error。
- Board Expand/Collapse must preserve these minimum rows in Small/Large modes and must not change Calendar data or actions.
- 同一账号至少两个 scheduled task 时，只有正在执行的任务显示 In progress；后续任务显示 Waiting，并根据服务器的 `nextStartAt` 每秒更新倒计时。

## [RULE: schedule.social-add-schedule]

### 对应代码

- File: `public/partials/schedule.html`, `public/schedule.html`, `public/js/schedule-post.js`, `public/js/social-publisher.js`, `public/css/schedule.css`
- Function: `openScheduleSocialAdd`, `openSocialAddSchedule`, `renderSocialAddSchedulePreview`, `createSocialSchedules`
- Route: `schedule.html`, existing `GET /drafts`, `GET /settings/social-schedule`, `POST /schedules`

### 功能用途

Expose the existing Social Post Add Schedule flow from the right side of the Scheduled page's Pending section.

### 必须保留

- Use the existing Social Draft filter, fixed daily publish time, preview, editable schedule message and `/schedules` validation/creation flow.
- Select the Scheduled page's currently selected calendar day before opening the modal.
- Refresh the Scheduled page after a successful creation; do not create a second schedule or history store.
- Keep credential, token, browser-profile and media-path boundaries unchanged.

### 修改限制

- The Pending Add Schedule button is only an entry point; it must not bypass the modal or create a schedule before the user submits Add schedule.
- Do not add a per-item time field or change the existing Social Post fixed-time behavior.

### 修改后检查

- Run `node --check public/js/schedule-post.js` and `node --check public/js/social-publisher.js`.
- Verify the button is aligned to the right of the Pending heading and opens the existing Social Add Schedule modal.
- Verify Social Draft options, preview, fixed-time text and message override are present; do not submit a real schedule during UI verification.

## [RULE: ui.tiktok-post-page]

### 对应代码

- File: `public/schedule-post.html`, legacy `public/tiktok-post.html`, `public/tiktok-settings.html`, `public/partials/tiktok-post.html`, `public/partials/accounts-setup.html`, `public/js/tiktok-post.js`, `public/js/accounts-setup.js`, `public/js/schedule-post.js`, `public/css/schedule.css`, `public/css/accounts.css`, `public/css/accounts-setup.css`, `public/js/navigation.js`, `public/js/shell-router.js`
- Function: `mountTikTokPost`, `mountTikTokSettingsSurface`, `bindTikTokSettingsAutoSave`, `loadTikTokPostSettings`, `openTikTokPostSettings`, `closeTikTokPostSettings`, `saveTikTokPostSettings`
- Route: `schedule-post.html` (legacy alias `tiktok-post.html`), `tiktok-settings.html`, `GET/POST /settings/tiktok-post`, existing `POST /schedules`

### 功能用途

为 Schedule Post 提供独立的 Schedule board 外壳和 TikTok/Facebook 排程设置。`schedule-post.html` 是正式入口，`tiktok-post.html` 作为兼容别名保留；页面保留日历、卡片、预览和排程流程，但不显示 Schedule 页的 `Create Scheduled Post`、`Pause all`、`Clean Invalid Tasks` 三个通用按钮，只显示 Settings。Settings 按钮导航到独立的 `tiktok-settings.html` 页面；该页面复用同一 settings partial，作为普通页面内容渲染，不使用设置 modal 或 backdrop。

### 必须保留

- TikTok Post 使用固定每日发布时间，不新增 per-item time。
- Settings 使用 accessible switch 控制是否跳过 `Content check lite`，并显示对应的等待策略。
- 只在 TikTok route 移除三个 header buttons；`schedule.html` 与 Social Post 不改变。
- TikTok Schedule Post 桌面布局中，Calendar 占左侧两列、Pending 位于右侧一列；Pending 列宽尽量贴近单张卡片并给卡片保留滚动空间，单个 `Add post` 按钮排在 Pending 标题下一行。下一行 Running 占一列、Finished 占两列。Running 与 Finished 同行等高。
- TikTok Pending 每行显示一张 card，区域高度跟随 Calendar，超出的 cards 在 Pending 内滚动；Running 每行显示两张 card，Finished 每行显示四张 card。
- Pending card 保持约 `240 × 280` CSS px；Running 与 Finished 保持 `280px` card 高度，宽度按各自容器的两列/四列网格自适应，以确保指定数量可以排在同一行。
- Pending Collapse 状态位于 Calendar 右侧，每行显示一张 card，超出的 cards 在 Pending 内滚动；Pending Expand 状态移动到 Calendar 下方，占满一行并以六列显示全部 Pending cards。Expand/Collapse 必须复用现有 section toggle 的 accessible button、状态和 card actions，不改变 Schedule 数据或 API。Running 每行显示两张、Finished 每行显示四张，并保留各自原有 Expand/Collapse。Calendar、Pending、Running、Finished 均由同一个布局对齐。
- Pending Expand/Collapse 的桌面布局切换必须使用容器移动动画；`prefers-reduced-motion: reduce` 时不得强制播放动画。Collapse 状态的 toggle 必须位于 Pending scroll body 外部并固定在 Pending container 底部，card 滚动时仍保持可见；Expanded 状态取消 Pending 内部滚动，footer 随全部 cards 的自然高度排列在末尾。
- 960px 及以下按单列堆叠主区域；Running/Finished cards 在窄屏按通用响应式规则降为两列或一列。Failed 和 Stopped 保持 full-width recovery 区域及原有 card 布局。
- Failed 和 Stopped 不属于这次布局调整；窄屏仍按单列显示。
- TikTok Pending hides the standalone `Add TikTok post` button so it cannot affect the Pending header. The visible `Add post` button opens the dedicated manual Facebook Pending-post modal; TikTok quick upload remains available through its existing Dropzone, and the existing Facebook drag-and-drop quick-upload target keeps its automatic upload/caption bridge. The button does not expose the Social `Add Schedule` entry point; Content Library keeps its separate manual Actor/generation flow.
- TikTok Pending also provides an independent Dropzone. One accepted video is uploaded to `uploads/video/`, sent through `/api/ai-caption/jobs` with `autoActor:true` and polled to completion, then turned directly into a Publisher-originated Pending Schedule at the current TikTok fixed time. This path must not create Content Library Draft or `AiSocialContent` rows.
- Quick-upload Pending cards expose Edit only for Title and Caption; the editor must remain unavailable after the schedule enters Running or when the schedule is Draft-backed.
- TikTok Pending keeps the normal empty/card state visible by default; the Dropzone is hidden until a file drag enters the full Pending body, then the Dropzone and normal empty-state text are mutually exclusive.
- TikTok Pending shows compact TikTok and Facebook platform checkboxes, both selected initially, with the count kept on the same header line at the compact desktop width; changing them filters Pending, Running, Finished, Failed and Stopped cards on the TikTok Post page only.
- The shared AI Social modal markup is kept in `public/partials/social-ai-modal.html`; TikTok reuses `content-library.css` and `content-library.js` rather than maintaining a second AI creation implementation.
- `Schedule Post Settings` is the only TikTok content configuration entrypoint. It owns publish settings, the single Caption Recipe, Actor/face/tag management and test/preview controls; Content Library only creates or edits final caption content. The page does not render the AI workflow profile or Advanced settings sections, but the existing server profile fields remain persisted and must be preserved when the page saves other settings. The Settings button must navigate to `tiktok-settings.html`; do not create a second configuration surface.
- On `tiktok-settings.html`, `Back to Schedule Post` is shown in the upper-left above the settings card. The settings page has no bottom Back, Test configuration or Save settings button row.
- On the Publish tab, the active `tiktok-chrome` Profile Window exposes a visible `Open Profile Window` action. It must read safe status from `GET /social-windows` and reuse `POST /social-windows/open` or `POST /social-windows/focus`; it must not expose profile paths, credentials, cookies or tokens.
- TikTok settings use debounced automatic saving through the existing `POST /settings/tiktok-post` contract. Automatic saving preserves the existing validation and payload, does not close the page, and excludes tag search input and test file input from save triggers.
- Actor and Tag management are separate settings tabs. Actors render as a table with Name, Contact, numeric face count and an Edit/Delete split button; the main table must not render face photos. Add/Edit opens the Actor editor modal, which reuses the existing Actor and face APIs, supports multiple face-photo uploads and deletion, and keeps face photos inside the editor only. The Actor contact field accepts phone numbers, links or other bounded contact text; URL values may remain clickable, while other values render as escaped text. Tags render as centered bubbles below a single Add tag bar; the same input filters bubbles by matching tag text while typing, and clicking Add tag still creates a tag and restores the full list. Each bubble reserves space for its delete control, shows the red circular `×` only on hover/focus, and uses the existing tag API.
- Auto-Actor recognition, face-recognition max frames and face-recognition threshold are server-managed profile values and are not rendered as editable controls on this page. Saving the page must preserve the existing values when those controls are absent.
- Textareas inside hidden settings tabs must be remeasured after the active panel changes so the Caption Recipe remains readable and is not clipped to one line.
- Actor actions must render a visible `Edit` main button with a separate arrow toggle; `Delete` must be available only inside the opened arrow menu, while the existing delete confirmation and API behavior remain unchanged.
- Face-photo delete actions inside the Actor editor must use a red circular `×` control with an accessible label; clicking it must keep the existing confirmation before the face-delete API is called.
- Actor, face-photo and tag deletion confirmation must use the in-page custom confirmation modal; do not use browser-native `window.confirm` for these deletion flows.
- The Tag delete confirmation modal alone may show a `Don't show this confirmation again` checkbox. After the user checks it and confirms a Tag deletion, later Tag deletions in the current page session may skip the modal; the flag must be in memory only and reset on page refresh. Actor and face-photo deletion must always keep their confirmation modal.
- Actor editor event handlers must be bound when `renderCaptionActors()` initializes the table, because `tiktok-settings.html` does not run the Content Library page mount lifecycle.
- 设置通过现有 server API 保存，不写入 credentials、tokens、media 或 browser profile data。
- The settings surface has one shared settings tab bar with six tabs: the existing five TikTok settings tabs plus Facebook. Facebook exposes a selectable Account Window account, an independent daily publish time and account-linked Group checkboxes. An empty Facebook Group selection means personal profile publishing.
- The Facebook tab reuses the existing Account Setup surface and controller. Account Login, Multi-Account Login, account list actions, Group previews, Account Window actions and task widgets must remain the same implementation and use the existing Account Setup APIs. The standalone `accounts_setup.html` route remains available for compatibility.

### 修改后检查

- Run `node --check public/js/tiktok-post.js`, `node --check public/js/shell-router.js` and `node --test tests/schedule-calendar.test.js`.
- Verify Schedule Post header only shows Settings and it navigates to `tiktok-settings.html`, where fixed time, switch and timeout fields are visible in a normal scrollable page surface.
- Verify `Back to Schedule Post` is in the upper-left, the three bottom buttons are absent, and changing a settings field shows automatic saving without closing the page.
- Verify the Actor and Tags tabs are separate; the Actor table shows Name, Contact, face count and Edit/Delete split actions; the Actor editor modal loads the selected Actor, accepts a phone number and a URL as contact values, supports multiple face-photo selection and deletion; and the three server-managed face-recognition controls are absent from the page.
- Verify the Caption Recipe textarea recalculates its height after the Prompt tab becomes active and keeps multi-line content visible; verify handbook view and copy actions expose no secrets.
- Verify each Actor row visibly shows `Edit` and an arrow button, and clicking the arrow opens a menu containing `Delete`; do not trigger Delete during UI verification.
- Verify each Actor face photo shows a red circular `×` delete control with an accessible label; do not confirm a real face deletion during UI verification.
- Verify Actor and face-photo Delete actions open the in-page confirmation modal and do not call the DELETE API until the modal Confirm action is selected.
- Verify the Tag delete modal shows the skip-confirm checkbox only for Tags, that Cancel does not enable it, that confirming with it skips later Tag confirmations, and that a page refresh restores the confirmation modal. Actor and face-photo confirmation must remain unchanged.
- Verify Tags show the Add tag bar above centered bubbles, hide the red circular `×` until hover/focus, reserve delete-button space inside each bubble, and require the in-page confirmation modal before the tag DELETE API is called.
- Verify the Facebook tab renders the existing Account Login, Multi-Account Login, account list/actions, Group preview, Account Window actions and task widgets without nested forms or duplicated controller listeners; do not enter real credentials or trigger real Facebook publishing.
- Verify typing in the Add tag input filters matching bubbles, shows a no-match state when appropriate, and successful Add tag clears the filter and restores all bubbles.
- Verify Add actor opens a blank editor modal and Edit opens a populated editor modal directly from `tiktok-settings.html` after a hard reload.
- Verify Pending Collapse is beside Calendar as one card column with internal scrolling; verify Pending Expand moves it below Calendar into six card columns, shows all Pending cards, updates `aria-expanded`, animates the affected containers and can return to Collapse without changing schedule data. Running remains above Finished on the right, and other expanded sections can still grow.
- Verify Pending shows only the `Add post` button on a separate line below its heading; `Add TikTok post` is not rendered, and the right-side width remains compact around the single-card column.
- Verify the Pending TikTok/Facebook filter labels and item count fit on one heading row at the compact desktop width; checkbox selection behavior remains unchanged.
- Verify the Pending platform checkboxes default to TikTok and Facebook selected, and deselecting either platform removes that platform from all five status sections without changing other Schedule pages.
- Verify TikTok quick upload remains available through the existing Dropzone, while the visible `Add post` button opens the blank manual Facebook Pending-post modal. The standalone TikTok button is not rendered; the Facebook quick-upload drop target remains automatic, and the manual modal does not open the AI Social modal or create a Draft.
- Verify the TikTok Pending Dropzone accepts multiple videos in one drop, creates an immediate Pending card for each file, processes each upload/caption/schedule flow independently in the background, and leaves Content Library/Draft counts unchanged.
- Verify quick-upload Edit updates only the Pending Schedule snapshot title/message and is rejected for Running or Draft-backed schedules.
- Do not trigger a real TikTok post during UI verification.

## [RULE: ui.tiktok-settings-surface]

### Purpose

Keep the standalone TikTok settings page visually consistent across Publish, Prompt, Actors, Test and Facebook while preserving the existing settings contract. The Tags panel content remains on its existing tag-tree presentation and is excluded from the redesign rules.

### Corresponding files

- `public/tiktok-settings.html`
- `public/css/tiktok-settings.css`
- `public/partials/tiktok-post.html`
- Embedded Facebook Account Setup styles in `public/css/accounts-setup.css`

### Must preserve

- The shared six-tab bar, existing tab/panel IDs, ARIA relationships, keyboard navigation and active-panel behavior.
- Existing form field IDs, automatic saving, validation messages, Actor table actions, Test and preview controls and Facebook Group/account controls.
- Existing Actor, face-photo, tag and Account Setup APIs, task widgets, credential handling, Account Window boundaries and publishing behavior.
- The Tags panel markup, bubble/tree layout, tag filtering, delete confirmation and relationship interactions.
- Light/dark theme token compatibility, visible focus states, readable button contrast and narrow-screen table scrolling.

### Modification limits

- This rule is presentation-only. Do not change API routes, response shapes, persistence, settings payloads, data attributes used by controllers or business behavior.
- Use the shared shell tokens and one blue accent for settings-page controls; do not introduce a second visual system inside the Facebook Account Setup surface.
- Scope new selectors to `body[data-page="tiktok-settings"]` and exclude the Tags panel from component rules unless a shared tab-rail change is required.
- Do not enter credentials, trigger Account Window operations or perform real TikTok/Facebook publishing during visual verification.

### Validation

- Run `node --check public/js/tiktok-post.js`, `node --check public/js/accounts-setup.js`, `node --check public/js/shell-router.js` and the relevant TikTok settings/calendar tests.
- Load `tiktok-settings.html` in the local browser and inspect Publish, Prompt, Actors, Tags, Test and Facebook tabs at desktop width.
- Verify checkbox sizing, table overflow, focus/hover states, light/dark token usage and that Tags still renders its existing tag nodes without controller errors.

## [RULE: settings.facebook-post]

### 对应代码

- File: `server.js`, `public/partials/tiktok-post.html`, `public/js/tiktok-post.js`, `public/partials/accounts-setup.html`, `public/js/accounts-setup.js`, `public/css/accounts.css`, `public/css/accounts-setup.css`
- Function: `facebookQuickUploadAccount`, `facebookQuickUploadSettingsSnapshot`, `saveTikTokPostSettings`
- Route: `GET/POST /settings/tiktok-post`
- Model: `data/settings.json`

### 功能用途

保存 Facebook quick-upload 的选定账号、独立发布时间和 Group selection，同时复用 TikTok settings 的现有 caption profile。

### 必须保留

- The selected account is resolved server-side by the saved `facebookAccountId`; when that setting is absent, the previous email `Tangshang0826@outlook.com` is used as a migration fallback. Browser account IDs are validated against saved selectable accounts.
- Only Groups linked to the selected account are returned and accepted. An empty validated list is the personal-profile fallback.
- Facebook time uses strict 24-hour `HH:MM`; settings remain in the existing JSON settings authority and do not create a database table.
- Account Window readiness is shown without exposing credentials, cookies, tokens or browser-profile data.
- The Facebook settings panel embeds the existing Account Setup surface and controller; it does not create a second account persistence or Account Window flow.

### 修改后检查

- Verify the selected account list, selected account and linked Groups are returned by `GET /settings/tiktok-post`.
- Verify invalid time, invalid account IDs, invalid Group IDs and missing selectable accounts return explicit `400` responses.
- The Pending drag overlay renders three vertical targets in this order: Facebook, TikTok, then Facebook + TikTok. Dropping on either single-platform target must call only that platform's existing quick-upload flow; dropping on the combined target must reuse both existing flows. The visible `Add post` button remains the manual Facebook entry point; TikTok quick upload remains Dropzone-only.

## [RULE: tiktok.quick-upload]

### 对应代码

- File: `public/js/tiktok-post.js`, `public/js/schedule-post.js`, `public/partials/tiktok-post.html`, `public/css/schedule.css`, `server.js`
- Function: `mountTikTokQuickDropzone`, `createTikTokQuickSchedule`, `openTikTokScheduleEditor`, `saveTikTokScheduleEditor`
- Route: `POST /upload`, `POST /api/ai-caption`, `POST /api/ai-caption/jobs`, `POST /schedules`, `POST /schedules/update-content`, `POST /schedules/delete`
- Model: existing `schedules` snapshot; no new table or migration

### 功能用途

让 TikTok Pending 支持单步视频拖拽：上传视频、生成视频相关 title/script/caption、使用 TikTok fixed time 建立 Publisher-originated Schedule，并在 Pending 阶段编辑 title/caption。

### 必须保留

- 接受一个或多个受支持的视频文件；每个文件先显示独立的 Pending 占位卡，再固定上传到现有 `uploads/video/` 并独立执行 caption/schedule 流程。caption 失败时不创建 Schedule，已上传视频按现有规则保留以便重试。
- Schedule payload 必须使用 `mode:'social'`、`platforms:['tiktok']`、`accountBindings.tiktok:'tiktok-chrome'`、视频路径、AI title/caption/script/actorMatch 和 `extra.quickUpload:true`。
- Facebook quick-upload uses `mode:'group'`, the server-resolved selected account, validated linked Group snapshots and `extra.quickUploadPlatform:'facebook'`; it must use the existing Facebook Group/personal publisher, not `social-publisher.js` or `social-window-manager.js`.
- Quick-upload Schedule 必须是 `draftId=NULL` 的完整 snapshot，不写入 Content Library、Draft 或 `AiSocialContent`；现有手动 Actor、Draft 和 AI Social 流程保持不变。
- Fixed time 从 `GET /settings/tiktok-post` 读取；不得在前端写死当前设置值，也不得增加 per-item time。
- Quick-upload 的 runAt 必须使用视频拖入时 Schedule calendar 当前选中的日期；当天 fixed time 已经过期时仍保留该日期和过期 `runAt`，不得自动移动到明天。
- 当前日期 fixed time 已经过期的 quick-upload 仍显示在当天 TikTok Pending 区并允许上传；该 Schedule 带 `quickUploadNeedsManualTimeChange=true`，scheduler 必须跳过它，直到用户用 Change time 设置未来时间。
- 用户通过现有 Change time 保存未来时间后，必须清除 `quickUploadNeedsManualTimeChange`，该 Schedule 才能进入正常 external/internal scheduler due 流程。
- `POST /schedules/update-content` 只能修改 `status='pending'` 且为 TikTok 或 Facebook quick-upload 的 Schedule；除 snapshot `name`、`message`/`messageHtml` 外，只允许在 Pending 阶段按已验证的 dropdown target 修改 TikTok/Facebook platform、TikTok Profile Window binding 或 Facebook account，平台切换不得修改视频、runAt、Draft source 或绕过发布安全检查。
- Dropzone must be rendered in a non-scrolling wrapper around the TikTok Pending body, hidden by default, and shown only for file drag events over that wrapper/body; non-file drags must not replace the normal state. The Pending card body remains the only scrolling surface, so the visible Dropzone keeps its position while cards scroll.
- The shared Pending dropzone contains TikTok and Facebook hidden inputs; its click handler must ignore events originating from either input so a Facebook picker cannot create a TikTok placeholder through event bubbling.
- The TikTok Pending column must let its non-scrolling wrapper and body fill the available column height so the temporary Dropzone covers the full Pending body, not only the normal content-height strip.
- The temporary Dropzone keeps its top-left position inside Pending but must cap its height to the currently visible viewport space, so a tall Pending column cannot push the lower TikTok/Facebook targets below the screen.
- The active Gemini video workflow must use a supported video-capable model and return its existing webhook fields when n8n finishes. It tries `gemini-3.6-flash` first, then `gemini-3.5-flash-lite`, then `gemini-3.1-flash-lite` only after a provider/model error; changing the model must preserve the existing webhook response fields.
- Title 与 caption 必须在 trust boundary 做长度和非空校验，所有错误必须返回明确的 4xx/409；前端必须按文件保留并发任务状态、避免同一占位任务重复提交，并在卡片上保留可见错误状态。
- 视频上传完成后必须立即通过现有 `/schedules` 创建一个持久化的 Pending quick-upload Schedule：snapshot 保留视频、目标平台、账号/Groups、runAt 和 `quickUploadPending:true`，Title 可以使用文件名，caption 先保持为空；页面刷新后必须从该 Schedule 继续显示 video card。caption job 成功后由 server 回写 Title、Caption、Script 和 AI metadata，并清除 `quickUploadPending`；失败时保留该 Pending card 和可见错误。
- `quickUploadPending:true` 的 Schedule 只是等待 caption 的持久化占位状态，不得被 internal/external scheduler、Post now 或其他 dispatch 路径 claim/publish；只有 caption 回写完成后才恢复正常 Pending 调度。
- When a `quickUploadPending:true` card has `quickUploadError`, Schedule Post must show `Retry caption` and `Remove`. Retry reuses the existing Schedule's stored media reference and `quickUploadToken` through `/api/ai-caption/jobs`; it must not call the general `/schedules/retry` publish path or create a second Schedule. Remove deletes only the selected Schedule row and keeps the uploaded media file.
- Auto-Actor quick-upload and manual AI Social caption requests wait for the n8n webhook response without a fixed server timeout; retries remain applicable only after an actual response. A returned provider error or invalid response must remain visible and must not create a Schedule.
- Gemini video analysis may return no usable speech/OCR evidence; the active workflow must first retry the next configured model with visual-evidence recovery instructions, then use a non-empty safe generic title/script fallback and continue the existing caption template path instead of failing with `n8n did not return a caption`. Actual provider HTTP failures remain visible errors.
- The active workflow's `Download Video Binary` node must allow large local videos to finish and retry transient aborts before returning an error; keep its media URL and Authorization mapping unchanged.

### 修改限制

- 不复用 Content Library Save 流程，不创建临时 Draft，不写入 `AiSocialContent`。
- 不让 editor 修改 Running、Finished、Failed 或 Stopped Schedule；不执行真实 TikTok 发布作为验证步骤。

### 依赖与检查

依赖现有 `/upload` media validation、`/api/ai-caption` Actor/caption bridge、`POST /schedules` snapshot validation、TikTok settings、Schedule board rendering、MySQL Schedule synchronization 和 external scheduler。

Dropzone layout verification must include Facebook, TikTok and combined targets stacked in that order, a short and tall Pending board, page scroll positions, and viewport resize; the visible overlay must remain inside the viewport without changing its existing upload targets or handlers。

运行 `node --check server.js`、`node --check public/js/tiktok-post.js`、`node --check public/js/schedule-post.js`、`node --test tests/*.test.js`，并通过浏览器验证 Dropzone、Pending card、失败 quick-upload 的 Retry caption/Remove、编辑同步和 Content Library/Draft/AiSocialContent 数量不增加。

## [RULE: facebook.quick-upload]

### 对应代码

- File: `server.js`, `public/js/tiktok-post.js`, `public/js/schedule-post.js`
- Function: `normalizeFacebookQuickUploadSnapshot`, `createFacebookQuickSchedule`, `openTikTokScheduleEditor`
- Route: `POST /upload`, `POST /api/ai-caption`, `POST /schedules`, `POST /schedules/update-content`
- Model: existing `schedules.snapshot`; no new table or migration

### 功能用途

从 TikTok Post Pending 上传视频，生成 Facebook caption，并建立使用现有 Facebook Group/个人主页 publisher 的 Pending schedule。

### 必须保留

- The caption request uses `platforms:['facebook']` and the same server-managed caption profile/AI bridge as TikTok.
- The schedule stores `mode:'group'`, the selected server-resolved Facebook account and current validated Group snapshots. No Groups means the existing personal-profile fallback.
- Facebook quick-upload remains distinguishable through `extra.quickUploadPlatform:'facebook'`; it must not enter the TikTok Profile Window flow.
- No Draft, Content Library or `AiSocialContent` record is created.
- Expired fixed time remains on the selected calendar day with `quickUploadNeedsManualTimeChange:true` until the existing Change time action sets a future time.

### 修改后检查

- Verify upload, caption request and schedule payload are Facebook-specific while TikTok payload remains unchanged.
- Verify selected Groups publish through the existing Group path and empty selection publishes to personal profile in test mode or controlled execution.

## [RULE: facebook.manual-pending-create]

### 对应代码

- File: `public/js/schedule-post.js`, `public/js/tiktok-post.js`, `public/partials/tiktok-post.html`, `public/css/schedule.css`
- Function: `openFacebookManualPostModal`, `saveFacebookManualPost`, `mountFacebookManualPostModal`
- Route: existing `POST /upload`, existing `POST /schedules`
- Model: existing `schedules.snapshot`; no new table or migration

### 功能用途

让 Pending 区的 `Add post` 按钮打开一个空白 Facebook modal，由用户手动上传 media、选择 platform/account、填写 Title 和 Caption，并建立一个现有 Publisher-originated Pending Schedule。

### 必须保留

- 只改变 `Add post` 按钮入口；隐藏独立的 `Add TikTok post` 按钮，但保留 TikTok quick-upload Dropzone。现有 Facebook quick-upload Dropzone、AI caption workflow、Schedule editor 和其他页面保持不变。
- Modal 支持点击上传或拖拽上传图片/视频，沿用现有 `/upload` validation 和 uploads 边界；只接受一个 media 文件。文件选定后隐藏 Dropzone，并以 Schedule editor 相同的单一可播放 media preview 展示，不显示图 1 的缩略图列表状态。
- Caption 由用户手动输入；此流程不得调用 `/api/ai-caption`、创建 Draft、Content Library 或 `AiSocialContent` 记录。
- Platform 选择只决定最终 Schedule 的发布模式；Facebook 使用 Settings 当前账号及其已选 Groups，没有 Groups 时保留 Personal profile fallback；TikTok 使用已配置的 TikTok Profile Window。
- Schedule 使用当前 calendar selected day 和现有 platform fixed time，并复用 `POST /schedules` 的既有 snapshot contract。
- Title、Caption、media 和 account 缺失时必须在 modal 内显示明确错误，不得创建 Schedule；保存期间不得重复提交。

### 修改限制

- 不修改 `server.js`、数据库 schema、现有 API contract、quick-upload handler 或其他发布流程。
- 不顺便修复与本功能无关的 bug，不做无关重构或视觉调整。

### 修改后检查

- Verify only `Add post` is rendered, it opens an empty manual Facebook modal, and the Facebook Dropzone still uses the existing automatic flow; after one file is selected, the manual modal switches to the single-media editor-style preview.
- Verify click upload, drag-and-drop, second-file rejection, manual Title/Caption, platform/account selection and one Pending Schedule creation.
- Verify no AI caption request and no Draft/Content Library record are created by the manual button.

## [RULE: tiktok.pending-detail]

### 对应代码

- File: `public/js/schedule-post.js`, `public/js/tiktok-post.js`, `public/partials/tiktok-post.html`, `server.js`
- Function: `openScheduleCardDetails`, `openTikTokScheduleEditor`, `saveTikTokScheduleEditor`
- Route: `POST /schedules/update-content`
- Model: existing `schedules.snapshot`; no new table or migration

### 功能用途

TikTok Post 的 schedule detail 统一使用 Pending editor 风格：左侧显示可播放的 video，右侧显示现有 schedule snapshot 的 platform、account、destination、可用的 group names、Title 和 Caption；Pending schedule 可以保存标题、caption、platform 和 account，其他状态只读但仍使用同一 detail surface。Failed 和 Stopped detail 还显示只读 Failed log；Finished detail 不显示 Failed log。日志从关联 History row 读取，并保留没有失败记录时的明确空状态。

### 必须保留

- TikTok 页面上的 TikTok social 与 Facebook quick-upload schedule detail 不得回退到旧 Draft read-only modal。
- Video 必须使用现有 `/images/` media route、`controls` 和 `preload="metadata"`，不得只显示静态 thumbnail。
- 只有 `status='pending'` 可以编辑 Title、Caption、platform 和 account；Running、Finished、Failed 和 Stopped 的字段必须 read-only 且不显示可用的 Save action。
- 保存只能修改 schedule snapshot 的 `name`、`message`、`messageHtml` 以及已验证的 TikTok/Facebook target；平台切换必须同步 `mode`、`platforms`、`accountBindings`、Facebook account/group snapshot 和 `extra.quickUploadPlatform`，不得修改 Draft source、video、runAt、status 或绕过发布流程。
- 保留现有 Title 100 字符、Caption 2200 字符的 trust-boundary validation 和明确错误 response。
- Platform options 只允许 TikTok 和 Facebook；TikTok account options 复用已配置且启用的 `GET /social-windows` TikTok Profile Window，Facebook account options 复用 `GET /accounts` 的安全账号摘要；后端必须再次验证目标 configuration/account 和 linked Groups。
- Account、destination 和 group names 只能复用既有 `schedule.currentAccount`、`snapshot.account`、`snapshot.groups` 与现有 binding；TikTok→Facebook 切换使用 personal profile fallback，不虚构原有 Groups。
- Changing the Facebook account clears the saved Groups selection so a new account cannot inherit another account's group snapshot; the user may select Groups again through the existing Facebook flow.
- Caption 使用现有 `autoGrowTextarea` 行为自动增高，textarea 不提供手动 resize；read-only 字段不显示 caret 或可输入的交互暗示。
- Pending detail 的 Change time 必须复用现有 `openRescheduleModal`，从当前 schedule 的时间开始，不新增 reschedule API 或第二套保存逻辑。
- Pending detail 点击 Change time 时，必须先等待现有 `saveTikTokScheduleEditor` 成功保存当前 Title、Caption、platform 和 account；保存验证失败或 API 保存失败时不得关闭 detail 或打开 Change time modal。
- Detail 的 video/media 区域不得被右侧长 caption 的高度拉伸；detail box 固定在 viewport 内，右侧 detail content 复用现有滚动，不得把用户滚动位置重置到顶部。
- Failed 和 Stopped detail 的 Failed log 只能读取 History/schedule snapshot；Finished detail 不加载或显示 Failed log。日志不得修改或删除 schedule、History 或 Timeline 数据。
- Shared `autoGrowTextarea` 必须在高度没有变化时保持现有 inline height，避免 schedule/state 更新造成 detail scroll container 的无意义 reflow。

### 修改限制

- 不新增 detail table、media copy、credential、token 或独立的 TikTok data store。
- 不改变 Facebook/Social Post 其他页面的 detail 路由和 Draft modal 行为。
- 不执行真实 TikTok 发布作为验证步骤。

### 修改后检查

- Run `node --check server.js`, `node --check public/js/tiktok-post.js`, `node --check public/js/schedule-post.js` and the focused TikTok tests.
- Verify Pending, Draft-backed Pending and completed TikTok schedule cards open the same right-side-shaped detail surface; verify video controls play the existing media.
- Verify Pending save updates only the schedule snapshot, while non-Pending fields are read-only and no save request is available.
- Verify platform/account dropdowns show configured TikTok Profile Windows or saved Facebook accounts, platform changes update the compatible snapshot mode/binding, invalid targets are rejected, and switching TikTok→Facebook starts with the personal-profile fallback unless Facebook Groups already belong to the existing Facebook snapshot.
- Verify TikTok cards show only account, Facebook cards show account plus destination, personal-profile detail hides the empty Groups row, and multiple available group names render inside detail.
- Verify the existing Change time modal opens from Pending detail with the schedule's current time.
- Verify edited Pending detail content is saved before Change time opens, and failed validation/save leaves the time modal closed.
- Verify Pending detail shows `Post now` beside `Change time`; clicking it saves the current content first, then dispatches the same schedule row immediately through the existing task queue without creating a duplicate row.
- Verify a long Caption keeps the video at its own height and scrolling the detail box remains below the top position.
- Verify schedule/state refreshes while a long Caption detail is open do not reset the right-side scroll position.

## [RULE: schedule.pending-post-now]

### 对应代码

- File: `server.js`, `public/js/tiktok-post.js`, `public/partials/tiktok-post.html`
- Function: `postTikTokScheduleNowFromDetail`
- Route: `POST /schedules/post-now`
- Model: existing Pending `schedules` row and immutable `snapshot`

### 功能用途

让 Pending detail 在 `Change time` 旁边提供 `Post now`，保存当前可编辑内容后，将同一个 Pending Schedule row 的 `runAt` 改为当前时间并交给现有 scheduled task queue 执行。

### 必须保留

- 只有 Pending schedule 可以执行；已 Running、Finished、Failed 或 Stopped 的记录必须返回明确错误。
- `Post now` 必须先完成现有 `POST /schedules/update-content` 保存；保存失败时不得 dispatch。
- 不创建 duplicate Schedule row，不使用 direct Facebook/TikTok publishing route，必须复用 `claimPendingSchedule` 和 `dispatchScheduledRow`。
- 保留现有 Account Window、account identity、queue/minimum spacing、Pause all、Test Mode、History 和 Timeline 行为。
- 对已经过期且带 `quickUploadNeedsManualTimeChange` 的 quick-upload schedule，明确的 `Post now` 操作必须清除该 flag。

### 修改限制

- 不改变 Change time 的未来时间验证和当前 schedule 时间初始化行为。
- 不新增 database table、migration、credential、token 或第二套 publisher。

### 修改后检查

- Run `node --check server.js` and `node --check public/js/tiktok-post.js`.
- Verify the Pending detail button is hidden for non-Pending schedules and visible beside Change time for Pending schedules.
- Verify save happens before `POST /schedules/post-now`, one existing row becomes Running, and failed save/API responses do not claim success.
- Do not perform real Facebook/TikTok publishing as a code verification step.

## [RULE: settings.tiktok-post]

### 对应代码

- File: `server.js`, `public/js/tiktok-post.js`, `data/settings.json`
- Function: `normalizeTikTokContentCheckWaitSec`, `tiktokPostSettingsSnapshot`, TikTok Post settings load/save
- Route: `GET /settings/tiktok-post`, `POST /settings/tiktok-post`
- Model: `data/settings.json`

### 功能用途

保存 TikTok Post 的固定每日发布时间、`Content check lite` skip switch 和等待上限，并将设置快照写入新建 TikTok schedule，避免未来修改全局设置影响已经排程的任务。

### 必须保留

- TikTok time 使用严格 24-hour `HH:MM`；没有 TikTok 独立值时回退当前 Social Post time。
- Facebook quick-upload uses a separate strict 24-hour `facebookScheduleTime`, the selected server-side account and validated `facebookGroupIds`; it does not change TikTok's time or Content check settings.
- Facebook video publishing always performs the exact `Get WhatsApp messages` pre-upload action; no user-disable switch is exposed and the legacy setting is compatibility-only.
- `skipContentCheckLite` 必须为 boolean，等待上限必须是 10 至 1800 秒的 safe integer，错误输入返回明确 `400`。
- 保存使用现有 settings file 和 `settings` state broadcast，不新增 database table。
- `captionProfiles` and the active `captionProfile` are normalized in the existing settings authority. The server sends only sanitized profile fields to the browser and keeps absolute local runtime paths server-side.
- `/api/ai-caption` sends a server-built profile snapshot to n8n and returns the profile ID/version so quick-upload schedules can preserve the generation configuration used at creation time.
- The server must continue to keep and send the sanitized effective profile snapshot, including active profile/version, provider/model/fallback, the fixed video prompt, compiled Caption Recipe prompt/template and advanced non-secret values, to n8n. The TikTok settings page renders one Caption Recipe control but does not render the AI workflow profile or Advanced settings controls; saving the page must preserve fields that no longer have DOM controls.
- Actor and face-photo management continues to use the existing `/api/caption-actors`, `/api/caption-actors/:id/faces` and `/api/caption-actor-faces/:id` routes and existing MySQL tables; the page must not expose face-photo data in the Actor table beyond the count.
- The caption request language/style is fixed to Malaysian Malay by the active server profile; it is not editable in the browser or Caption Recipe.
- Every rendered TikTok settings control must have a visible plain-language explanation of its purpose and effect. Settings textareas must auto-size to their content and use `resize: none`; users must not manually drag their height. TikTok page copy uses English or Malay; Chinese TikTok copy is not added.
- Video evidence and caption providers are separate capabilities. A provider without a matching n8n adapter must remain visibly unavailable and must not silently run through another provider.
- 不记录 credentials、tokens、media 或 browser profile data。

### 修改后检查

- Run `node --check server.js`, `node --check public/js/tiktok-post.js` and read-only `GET /settings/tiktok-post`.
- Verify the TikTok settings page does not render `AI workflow profile` or `Advanced settings`, and saving visible settings does not clear the stored provider/model/fallback or advanced profile fields.
- Verify the settings page renders exactly one settings tab bar with seven tabs and no separate TikTok/Facebook platform tab bar; selecting Facebook reveals the existing Facebook account, time and Group controls. The strict WhatsApp step has no user-disable switch.
- Verify Actor edits, multiple face uploads and face deletion use the existing APIs, and the Tags table remains readable and editable without a second configuration source.
- Verify new TikTok schedules contain the check settings snapshot; existing schedules without it use current safe defaults.

## [RULE: settings.schedule-card-size]

### 对应代码

- File: `public/js/prefs.js`, `public/js/schedule-post.js`
- Function: `applyScheduleCardSize`
- Model: browser `localStorage` key `fb_prefs`

### 功能用途

Keep Schedule board cards in Small/compact mode. The former Schedule card-size switch is removed.

### 必须保留

- Schedule 页面不显示 card-size control。
- Schedule 页面加载和共享 preference 变化时必须移除旧的 `schedule-cards-large` class，防止 stale localStorage 恢复 Large layout。
- Small/compact card density、Schedule 数据、API、状态和操作行为必须保持不变。

### 修改限制

- 不新增服务器设置或数据库字段。
- 不恢复 Schedule card-size switch，也不读取 `fb_prefs.scheduleCardLarge` 来改变布局。
- 保留 Auto-close Window、Live Log 和 legacy Wait settings 的兼容字段；Posting Basic Settings 不再提供 Wait 编辑行，新 publisher/schedule payload 默认 180 秒。Test Mode 只能在用户明确切换时写入 server Settings，不能由 stale local defaults 自动打开。

### 修改后检查

- Schedule 页面不显示 card-size switch，并保持紧凑双列。
- 旧 `fb_prefs.scheduleCardLarge=true` 不得恢复 Large layout。
- `fb_prefs` 其他字段保持兼容，Schedule 页面和 Calendar view 无新增 console error。

## [RULE: input.mode-dispatch]

### 对应代码

- File: `src/input-mode.js`, `src/fb-form.js`, `src/group-post.js`, `src/marketplace.js`
- Function: `inputByMode`, publish content field helpers
- Model: task payload input mode snapshot

### 功能用途

只在 Group Post 的 `message` 和 Marketplace 的 `Description` 统一使用 Typing Mode 与 Paste Mode，避免其他 Marketplace 字段被意外改变。

### 必须保留

- 默认使用现有 `typeHumanLike`。
- Paste Mode 使用受控 Clipboard/Paste 流程。
- Marketplace 的 Location、Make、Model、Mileage、Price 和选项字段继续使用原有输入行为。
- Paste Mode 失败时显式失败，不静默退回 Typing Mode。
- Email、Password、OTP 和账号切换凭据不得进入 Paste Mode。
- Test Mode、checkpoint 安全停止和现有发布结果状态不变。

### 修改限制

不要把输入模式用于控制面板本地输入或凭据字段；不要以此绕过 Facebook checkpoint、restriction 或其他平台安全措施。

### 修改后检查

检查 Group 与 Marketplace 的发布字段、富文本/emoji、Paste 失败路径，以及账号切换仍使用 Typing Mode。

## [RULE: input.paste-cooldown]

### 对应代码

- File: `src/paste-cooldown.js`, `server.js`
- Function: `createPasteCooldown`, `normalizePasteCooldownSec`
- Model: `data/settings.json` 中的输入模式、冷却秒数和 `nextPasteAllowedAtMs`

### 功能用途

为全局 Paste Mode 操作提供服务器权威的最小间隔、并发协调、取消等待和持久化状态。

### 必须保留

- 默认/最低冷却时间由单一常量控制，当前为 60 秒。
- 只有成功执行 Paste 后才开始新的冷却。
- 多个账号和 scheduled task 不能并发绕过冷却。
- 等待期间必须响应现有 task cancellation。
- 服务器重启后未过期的冷却状态不能被刷新绕过。

### 修改限制

不得只依赖前端倒计时、localStorage 或不可取消的长时间 sleep；无效冷却配置必须被前后端拒绝。

### 修改后检查

验证第一次 Paste、连续 Paste、并发 Paste、失败 Paste、取消等待、服务器重启恢复和 60 秒下限。

## [RULE: settings.input-behavior]

### 对应代码

- File: `server.js`, `public/js/publisher-ui.js`, `data/settings.json`
- Route: `GET/POST /settings/input-behavior`
- Model: `data/settings.json`

### 功能用途

在 Group Post / Marketplace Post 的 Basic Settings 持久化并展示 Typing/Paste 模式；Paste Cooldown 由 server-side 60 秒默认/最低值负责，Basic Settings 不再显示可编辑 cooldown 行。

### 必须保留

- 默认 Typing Mode。
- Paste Cooldown 只能通过兼容 API 保存整数且不能低于 60 秒；没有 Basic Settings 输入框或倒计时。
- Paste 模式设置影响 Group Post 和 Marketplace 的实际输入；最低冷却时间和任务取消行为保持不变。
- Test Mode、Auto-close、Live Log、Schedule card、Admin Mode 和 Dealership 设置保持可用。
- Switch 必须支持键盘焦点和可访问性标签。

### 修改限制

不要把一次性操作按钮强行改成开关；不要破坏现有 `fb_prefs` 字段或其他 Settings API。

### 修改后检查

检查两种发布页加载、保存、刷新、跨 Tab 状态、Paste Mode 状态和 60 秒 server-side cooldown；确认三行 timing controls 不再显示，Settings 页面不再重复显示发布选项。

## [RULE: schedule.external-dispatch]

### 对应代码

- File: `server.js`, `src/schedule-claim.js`
- Function: `claimPendingSchedule`, external scheduler due/dispatch/status routes and shared scheduled task dispatch
- Routes: `GET /scheduler/due`, `POST /scheduler/dispatch`, `GET /scheduler/status/:id`
- Model: runtime `schedules` table mirrored to the configured local database

### 功能用途

让 n8n 在 `PUBLISHER_SCHEDULER_MODE=external` 时负责快速 Schedule Trigger、到期查询和 dispatch；Node.js 仍负责原子 claim、task queue、Account Window、Playwright、History、Timeline、retry、stop、resume 和 recovery。n8n 可以做一次非阻塞状态观察，但不得把调度 execution 长时间挂在 worker 完成轮询上。

### 必须保留

- `internal` 是默认模式，并保留现有 Node.js due-scan 行为。
- `external` 必须关闭 Node.js due-scan timer，但不能关闭 Schedule API、task queue、Account Window、`runSchedule`、retry、stop、resume 或 recovery。
  - External workflow 的 Schedule Trigger 使用 5 秒间隔检查到期任务，使到期 Schedule 通常在一个触发周期内进入 Running；每次 n8n execution 只允许一次状态观察，Node.js 的原子 claim 仍是最终时序 authority。不要把该触发器降回 1 秒：n8n 使用持久化 scheduler 时，1 秒间隔会持续制造大量 durable scheduled tasks，并在本地恢复或负载波动时造成到期 dispatch gap。
- Claim 只允许 `status='pending' AND runAt <= now`；重复请求不得创建第二个 scheduled task。
- 带 `snapshot.extra.quickUploadNeedsManualTimeChange=true` 的 TikTok quick-upload 是人工改时间前的 Pending 例外：due 查询、external dispatch 和 internal due-scan 必须跳过它；`/schedules/reschedule` 设置未来时间时清除该标记。
- `running` 且有 recovery marker 的 Schedule 必须继续等待显式 Resume，不得自动重播。
- External routes 只返回 Schedule ID、runAt、status、task ID、执行状态、recovery marker 和安全错误；不得返回 snapshot、account credentials、cookies、browser profile path、password、token 或 2FA 数据。
- External routes 必须使用 `X-Publisher-Scheduler-Secret`，缺失或错误 secret 返回 `401`；没有 secret 配置也必须拒绝请求。
- External mode 的 MySQL 运行必须使用独立 `fb_publisher_n8n_2` database；误连共享 `fb_publisher` 时拒绝启动，旧的 `fb_publisher_n8n` 不再是本 checkout 的 active authority。
- Group Post 的 Schedule 可以没有选定 Group；此时沿用现有 personal-profile post fallback。只有 snapshot 中包含目标 Groups 时，才按 Group post 逐组发布。

### 修改限制

- 不复制 Facebook 发布逻辑到 n8n，不让 n8n 操作浏览器、cookies、credentials、local database 文件或 Facebook API。
- 不改变既有 Schedule snapshot、Account Window identity/readiness、Test Mode、History、Timeline、task progress、checkpoint、retry、stop、resume 或 recovery 语义。
- 不自动 retry `failed`、`stopped` 或状态不明的 Facebook publish。
- 不让 n8n workflow 操作本项目的浏览器 profile、credentials、MySQL database 文件或 Facebook API；本项目的 Facebook 发布仍由 Node.js/Playwright 执行。

### 依赖与检查

`server.js`, `src/schedule-claim.js`, `scheduleTaskIds`, `createTask`, `runSchedule`, `accountWindowManager`, runtime `schedules` and the n8n external workflow.

Run `node --check server.js`, `node --check src/schedule-claim.js`, the scheduler contract test, workflow JSON/connection validation, and confirm that external mode does not start the internal due-scan timer or a long n8n polling loop.

## [RULE: schedule.social-timeout-budget]

### 对应代码

- File: `server.js`
- Function: `scheduledTikTokTimeoutMs`, `runSchedule`, `runScheduledWorkWithTimeout`
- Worker path: Scheduled TikTok Social Post

### 功能用途

Give a scheduled TikTok publish enough outer execution time for its persisted copyright/content-check wait and the bounded browser actions before and after that wait.

### 必须保留

- Read the persisted `tiktokCheckSettings.contentCheckWaitSec` from the Schedule snapshot, falling back to the existing three-minute default.
- Use a ten-minute minimum for the TikTok outer worker budget and a ten-minute default for other scheduled work; this is only the outer execution allowance.
- Add a bounded ten-minute browser-action allowance; do not remove the inner upload, check, Post/Post now or content-page confirmation timeouts.
- Apply the extended budget only to the TikTok social worker call. External n8n dispatch, atomic claim, Schedule status, History, Timeline, retry, stop, resume and recovery behavior remain unchanged.

### 修改限制

- Do not auto-retry a failed Schedule or report success without TikTok's existing content-page confirmation.
- Do not change the n8n workflow, database schema, Schedule snapshot shape or persisted user media.

### 修改后检查

- Run `node --check server.js` and the scheduler contract test.
- Verify a persisted check wait of 180 seconds produces an outer budget greater than ten minutes and that non-TikTok scheduled calls use the ten-minute default timeout path.
- Real TikTok timing and publication still require an authorized visible Profile Window.

## [RULE: drafts.schedule]

### 对应代码

- File: `server.js`
- Class: none
- Function: `parseDraft`, `parseSchedule`, `recordScheduledHistory`, `runSchedule`
- Route: `/drafts*`, `/schedules*`, `/timeline*`
- Model: transient runtime tables `drafts`, `schedules`, `timeline`, hydrated from Lark Base `Publishing Work` in primary-runtime mode

### 功能用途

Persist Content Library Group and Marketplace drafts, schedule publication, retry/stop/reschedule actions and timeline snapshots. Publisher-originated schedules store a validated snapshot directly on the Schedule with a null `draftId`; they do not create Draft rows. Existing Draft-backed schedules continue to reference their Draft IDs. TikTok quick-upload schedules are a Publisher-originated exception with `snapshot.extra.quickUpload=true`; while Pending, their snapshot `name` and `message` may be edited through the restricted TikTok endpoint without changing media, runAt or account binding.

### Input

Draft fields, mode, account, groups, media, scheduled timestamp and snapshot data.

### Output

SQLite changes, schedule status, task execution, timeline entries and JSON responses. `GET /schedules` may include a
transient `runtime` object with the task execution state, waiting reason and next start timestamp; this runtime data is not
persisted into the schedule snapshot.
The same response may include an allowlisted `currentAccount` view resolved by the immutable account ID, so renamed accounts
are displayed with their current full Facebook name without rewriting historical schedule snapshots. New Draft and Schedule
account snapshots may retain both the saved account label and `fbName`; neither replaces the immutable account ID. Legacy rows whose
snapshot account cannot be resolved may use the linked Draft account only for this read-only display. Opening a schedule
must also use this current account view in its temporary read-only modal; it must not modify the Draft or the schedule target.
Schedule rows interrupted by a process/browser restart or an unexpected task page closure remain `running` with a persisted
`recoveryState` and are shown as Waiting. They are not automatically replayed, because the last Facebook step cannot be
verified safely; the explicit Resume action clears the recovery state and starts a fresh attempt from the beginning.
Completed terminal rows persist `finishedAt`; Schedule sorts active Running tasks before queued/waiting tasks and sorts newly
completed tasks by their actual finish time, with `runAt` only as a legacy fallback.
Terminal scheduled task state is reconciled from `executeTask` before Account Window release bookkeeping, so a release or
bookkeeping exception cannot leave a completed/failed/cancelled Schedule permanently shown as `running`.
An orphaned `running` row with no matching in-memory task is marked `process-restarted` by a bounded watchdog and requires
explicit recovery; rows with a live task are never changed by the watchdog.

### 必须保留

Mode-specific Draft loading, Schedule snapshots, pending/running/failed/done/stopped status transitions and cancellation behavior. In primary-runtime mode, a successful remote reload may add or update Draft/Schedule rows from Lark; only `Status=pending` rows are eligible for the existing scheduler. New user-created Draft records must come only from Content Library. Publisher-originated schedules persist a validated snapshot on the Schedule with a null `draftId`; this snapshot must support normal execution, interruption recovery, View and Retry without creating a Draft. TikTok quick-upload uses the same Schedule persistence path and must not create Content Library, Draft or `AiSocialContent` rows.
Non-recoverable scheduled failures, including Draft/account/Account Window preflight failures before Facebook form work starts,
must create the same `Timeline` and `History(status='failed')` record as failures returned by the Facebook publishing flow.
Pending schedules may be rescheduled through the existing `/schedules/reschedule` endpoint. The edit UI must initialize from
the selected schedule's persisted `runAt`, and the server must reject past times, unknown schedules and non-pending rows.
Retry for Failed and Stopped schedules must offer both `Post now` and the existing `Set retry time` flow. `Post now`
creates a new retry Schedule row from the same immutable snapshot at the current time, immediately claims it and
dispatches it through the existing task queue, while the original terminal row remains visible. It is not subject to
the original or fixed publish time. This preserves account queue/spacing, Pause all, Test Mode, Account
Window identity checks and History/Timeline recording. `Set retry time` opens the existing time picker (default five
minutes after the current time), and the selected future time is stored on the new retry row before it enters Pending.
Each retry row stores its parent terminal Schedule ID; retried terminal rows remain separate, are shown dimmed and sort
after terminal rows that have not been retried. Repeated retries must never merge or overwrite earlier cards.
Retry and explicit Resume must clear any prior recovery marker before a new attempt is queued.
When Global Pause all is active, due schedules remain waiting and are not started; Resume allows due schedules to continue
immediately while preserving the existing account queue and minimum interval rules.
Schedule runtime state must distinguish an actively executing task from a task waiting in the account queue or account
minimum-interval wait. `nextStartAt` is informational UI data and must not change the existing scheduler timing authority.
Account name updates must notify Schedule so cards refresh their current account display. Schedule ordering must not use
the original scheduled time as the primary sort for newly completed tasks.
Unexpected browser/page closure and process restart must not convert a scheduled `running` row into `failed` or `stopped`;
explicit Resume is required before replaying an interrupted task.
The Schedule page must show one deduplicated toast when an observed schedule transitions into `running` and one when it reaches
`done`/finished. Initial loading must prime the observed status map without announcing already-existing rows.

### 修改限制

Do not load Marketplace drafts into Group Post fields or remove snapshot data needed for reproducible scheduled posts.

### Dependencies

SQLite migrations, publish dispatch, `public/js/drafts-page.js`, `public/js/schedule-post.js` and Marketplace/Group Post pages.

### Security 要求

Validate IDs and timestamps; preserve existing admin protection for destructive operations.

### Edge cases

Missing draft, orphan schedule, invalid date, retry after failure, stopped task, missing media, browser/page closure and process restart.

### 修改后测试

Create/read/update/delete a controlled draft, schedule it in test mode, retry immediately and at a selected future time,
stop it and verify the status and snapshot.
Also confirm a Publisher-originated schedule is created with a complete snapshot and no Draft insert, while scheduling an existing Content Library Draft still stores its Draft ID.

### 当前限制

Scheduling runs inside the Node process and depends on the process remaining alive.
If the process/browser is interrupted during a scheduled task, the task is intentionally held in RUNNING until the user
chooses Resume; the worker does not claim that a partially completed Facebook action was verified.

Scheduled and manual publishing tasks use the persisted Settings value for Auto-close Window. During background scheduled execution, the
task restores the focused browser page after opening its automation tab so the user's current page is not replaced.
Each schedule now persists its wait interval and target account snapshot. Before Group Post auto-fill or publication,
the worker verifies that the actual Facebook identity matches the scheduled account and stops on a mismatch.
When multiple scheduled tasks target the same account, the account queue applies the configured minimum interval across
those tasks as well as between Groups in one scheduled task, and the last successful/test-filled timestamp is recovered
from SQLite after restart.

## [RULE: schedule.retry-choice]

### 对应代码

- File: `public/js/schedule-post.js`, `public/partials/schedule.html`, `public/css/schedule.css`, `server.js`
- Function: `retrySchedule`, `retryScheduleNow`, `chooseRetryAtTime`
- Route: `POST /schedules/retry`
- Model: existing `schedules` row and immutable snapshot

### 功能用途

Let a user retry a Failed or Stopped Schedule either immediately or at a selected future time.

### 必须保留

- The Retry choice dialog must show `Post now` and `Set retry time`.
- `Set retry time` must continue to use the existing future-time picker and server validation.
- `Post now` must preserve the source Failed/Stopped row, create a new retry schedule with `runAt=now`, immediately claim it and dispatch it through the existing task queue; it is not subject to the original or fixed publish time.
- Every retry row must keep a `retryOf` reference to the source terminal Schedule.
- Both modes clear recovery markers and retain existing Schedule status, task, queue, Pause all, Test Mode, Account Window identity, History and Timeline behavior.
- The server must permit an immediate retry only when `immediate` is explicitly `true`; without it, a future `runAt` remains required.
- Invalid IDs, missing schedules and non-Failed/non-Stopped rows must continue to return explicit errors.

### 修改限制

- Do not dispatch the immediate retry through a separate direct-post route; it must use the new retry Schedule row and existing `dispatchScheduledRow` task path.
- Do not bypass Test Mode, account queue/minimum spacing, Account Window ownership or identity checks.

### 修改后检查

- Run `node --check server.js` and `node --check public/js/schedule-post.js`.
- Verify the two UI choices, future-time picker path, immediate API validation, independent retry rows, preserved terminal cards and shared snapshot.
- Do not use live Facebook publishing as a code verification step.

## [RULE: drafts.card-render]

### 对应代码

- File: `public/js/drafts-page.js`, `public/partials/drafts.html`
- Function: `renderDrafts`, `draftSavedParts`, `draftAccountLabel`
- Model: `/drafts` response from SQLite `drafts` table

### 功能用途

以 Schedule pending card 的详细信息层级展示未排程 Draft，包括媒体及数量、类型、保存时间、账号、受众和 Draft 状态。

### 必须保留

- Group Post 与 Marketplace 使用不同的图标、类型和受众文字。
- 保留并显示 Draft 的媒体数量；视频媒体仍需使用视频预览和 VIDEO 标签。
- Draft 的保存时间必须来自 `savedAt`/`savedTs`，不能当作 scheduled `runAt` 或伪造倒计时。
- Draft 卡片排序和显示必须使用同一个完整保存时间；epoch Draft ID 可作为 legacy locale 日期无法可靠解析时的创建时间 fallback，不能让旧 locale 字符串覆盖可靠的创建时间。
- 保留卡片点击编辑、批量选择、Schedule 和 Delete 行为。
- Drafts 的 Group Post / Marketplace 分类在收到新的 Draft 时显示未读红点；首次建立基线不应把旧 Draft 当成新内容，点击分类后清除该分类提示。
- Content Library is the only user-facing flow that creates Draft records; publishing queues its current form as a Schedule snapshot without inserting a Draft.
- 用户提供的名称、账号和媒体文件名必须经过安全转义后再插入 HTML。

### 修改限制

- 不改变 `/drafts`、`/drafts/update` 或 `/drafts/delete`。`/schedules` may accept a validated publisher snapshot with a null `draftId` while preserving existing Draft-backed scheduling.
- 不把 Draft card 渲染成 Pending、Running 或已发布状态。
- 不把已处于 pending/running schedule 的草稿重复显示为可排程 Draft。

### 修改后检查

- `node --check public/js/drafts-page.js`。
- Group 和 Marketplace Draft 都能显示封面、保存时间、类型、账号、受众、Draft 状态和原有操作按钮。
- 无图片、无账号、无群组和视频 Draft 不应破坏 card layout。
- 新建 Draft 后通过 `/state-stream` 刷新时，分类红点状态应正确更新；刷新页面后已查看分类的状态应保持。

## [RULE: drafts.schedule-action]

### 对应代码

- File: `public/js/drafts-page.js`, `public/partials/modals.html`
- Function: `scheduleDraftFromModal`, `openDraft`
- Dependency: `public/js/schedule-post.js` 的 `openSchedModal`

### 功能用途

在 Draft 详情 modal 中直接打开现有 Schedule picker，避免用户返回 Drafts 页面。Schedule 的 View modal
属于已排程内容查看，不提供再次排程按钮。

### 必须保留

- Schedule button 只在 Drafts 页面可编辑 Draft modal 中可见；Schedule 页的 View modal 不显示该按钮。
- 点击按钮只打开现有排程窗口，不直接创建 schedule；用户仍需在 picker 中确认 Set。
- 只允许仍存在于 `draftCache` 的真实 Draft 进入排程流程；已删除 Draft 的 snapshot 必须显示错误提示，不能提交无效 draft ID。

### 修改限制

- 不改变 `/schedules` API、日期时间选择、wait interval 或 confirm 行为。
- 不自动排程、不发布内容、不修改 Draft 数据。

### 修改后检查

- `node --check public/js/drafts-page.js`。
- 从 Drafts 的 Draft modal 能看到 Schedule button；从 Schedule card 的 View modal 看不到该按钮。
- Drafts modal 的按钮点击后 Draft modal 关闭、Schedule picker 打开；测试不得实际点击 Set 创建排程。

## [RULE: drafts.account-picker]

### 对应代码

- File: `public/js/drafts-page.js`, `public/partials/modals.html`, `public/css/calendar.css`
- Function: `renderDmAccountPicker`, `dmSelectAccount`, `dmChangeAccount`

### 功能用途

为 Drafts modal 提供与 Marketplace 一致的账户选择体验，并显示账户邮箱及已关联群组数量。

### 必须保留

- Hidden native select `#dmAccount` 是现有草稿账户和群组筛选逻辑的单一值来源。
- 选择账户后仍需调用 `dmChangeAccount`，自动保存草稿账户并刷新 Group 列表。
- 只读 Draft 不能切换账户；账户名称、邮箱和群组数量必须以 DOM text content 安全显示。

### 修改限制

- 不改变 `/drafts/update`、`/accounts` 或 `/groups` 的 API 结构。
- 不在账户选择器中显示密码、session 或其他登录凭据。

### 修改后测试

- 打开 Draft modal，确认选择器显示当前账户、邮箱和 linked groups 数量。
- 展开菜单，确认账户可滚动、当前账户有选中状态，选择其他账户后草稿自动保存且群组列表更新。
- 以只读模式打开 Draft，确认选择器不可操作。

## [RULE: settings.close-tab]

### 对应代码

- File: `server.js`, `public/js/prefs.js`, `public/js/settings.js`
- Function: Auto-close Window settings load/save and preference synchronization; the legacy rule ID and endpoint remain for compatibility
- Route: `GET /settings/close-tab`, `POST /settings/close-tab`
- Model: `data/settings.json`, browser localStorage preferences

### 功能用途

Persist the user's Auto-close Window choice so manual and scheduled Group and Marketplace posts close the selected
Account Window only after a non-test publish task has finished. The legacy `closeTab` field and `/settings/close-tab`
endpoint remain compatible storage/API names.

### 必须保留

- Default to closing the Account Window when no setting exists.
- Use the persisted server setting for manual and scheduled work.
- Release the Account Window task lock before closing it; cancellation, timeout and Test Mode must leave the Account Window open.
- Keep test mode from clicking Post/Publish.
- Do not expose or store Facebook credentials.

### 修改后测试

Toggle Auto-close Window in Settings, confirm the legacy server endpoint returns the same value, and run controlled
scheduled/manual test and publish flows to verify the Account Window closes only when enabled and never on cancellation.

## [RULE: history.record]

### 对应代码

- File: `server.js`, `public/history.html`, `public/js/history-page.js`, `public/css/history.css`, `public/partials/history.html`, `public/partials/topbar.html`, `public/js/theme.js`
- Class: none
- Function: `addHistory`, `backfillHistoryFromTimeline`, `backfillMarketplaceHistorySnapshots`, `historyMatchesTimeline`, `marketplaceDetails`, `mpReadonlyHtml`, `openHistView`
- Route: `GET /history`, `POST /history/delete`, `POST /history/clear`
- Model: SQLite table `history`

### 功能用途

Record one logical publishing task, its result/error, groups, media and Marketplace listing snapshot, and display it in History.

### Input

Publish/schedule result, timestamps, mode, account, message excerpt, images, groups, Marketplace listing fields, status and error.

### Output

History row, deduplication/backfill behavior and JSON history response.

### 必须保留

Failure details, test-mode status, timestamps, group information, Marketplace listing details and legacy timeline backfill compatibility.

- Read-only History fields keep their existing dimensions and controls; when text is clipped, hovering the field may reveal it through a contained horizontal marquee.
- Group Post and Marketplace history snapshots must preserve the selected group name and URL, including single-group manual posts and scheduled posts.
- When a Group permalink is captured, preserve it per target in `extra.groupResults[].postUrl` and expose read-only `Open post`
  and `Copy URL` actions in the History details. A missing permalink must not be represented by a guessed URL.
- History cards must omit description/message preview text, keep the title on its own line, render category/source tags on separate lines, keep result/retry/test/live/wait status tags in the bottom status area, and use a square list-view cover so the remaining content can stay compact and horizontal. History must also provide fixed top and bottom page-scroll controls without changing snapshot data, and must load the shared topbar so Off and Theme remain available on this page.
- Social History rows must be labeled `TikTok` instead of `Group Post`, and their read-only details/log must expose persisted `extra.socialResults.tiktok` status, post URL and error when present.
- Scheduled History rows include a non-sensitive `extra.scheduleId` link so terminal Schedule Post details can show the related failed-attempt log without changing schedule or History data.

### 修改限制

Do not create multiple history rows for one logical task merely because it retried internally. Do not remove error details. Keep Marketplace listing fields separate from Group Post message and group sections. Keep Marketplace history read-only while reusing the Marketplace draft modal field structure, order, spacing and control appearance.

### Dependencies

SQLite migrations, timeline table, history frontend and admin mode.

### Security 要求

Keep destructive history changes behind `requireAdminMode`; avoid storing secrets in message/extra fields.

### Edge cases

Repeated retries, legacy timeline rows, invalid timestamps, empty groups, failed publication and legacy Marketplace rows without a captured listing snapshot.

### 修改后测试

Verify one task with repeated failures is grouped/displayed as intended and its log/result remains readable. Verify captured Group
permalinks render as safe `Open post` and `Copy URL` controls for the correct Group, while missing links remain absent. Verify
Marketplace history shows the complete listing snapshot, and legacy rows are backfilled only from an exact matching Marketplace
draft. Verify History CSV export contains only allowlisted summary fields, uses UTF-8 BOM/CRLF/RFC 4180 escaping, and does not
expose credentials or full message payloads.

### 当前限制

History grouping relies on the existing timestamp/mode/name matching logic. Legacy Marketplace backfill cannot repair a row when no exact matching draft exists; those fields remain `Not recorded`.

## [RULE: report.account-results]

### 对应代码

- File: `public/report.html`, `public/partials/report.html`, `public/js/report.js`, `public/css/report.css`, `public/partials/sidebar.html`
- Function: `loadReport`, `reportSelectAccount`, `reportRender`
- Route: `GET /accounts`, `GET /history`
- Model: SQLite `history` table and the existing saved accounts JSON provider

### 功能用途

提供只读的账号发布结果报告。用户可以逐个点击账号名称，查看该账号的历史发布统计、结果分布、发布类型、近期趋势和逐条记录。

### 必须保留

- 只使用现有 `/accounts` 和 `/history` response；不修改数据库、不创建重复历史记录、不收集凭证。
- `posted` 才计入 Live posted；`test-filled` / `dryRun` 单独计为 Test Mode；`failed`、`checkpoint` 和带错误的记录必须保持可见。
- 账号名称必须经过 HTML escaping；历史记录中没有对应保存账号时，必须以独立的历史账号名称显示，不得猜测映射。
- 页面必须提供 All accounts 与单账号选择，并支持时间范围、发布类型筛选和刷新。
- 报告必须明确是 persisted History 的只读分析，不能把临时 task 状态伪装成已发布结果。

### 修改限制

不要在报告页面新增发布、删除、重试、账号切换或其他有副作用的操作。不要把 timeline-only 数据再次合并到 History，避免重复统计。

### 边界与限制

History 当前只保存账号显示名称而不是独立的 accountId；因此同名账号或历史账号改名时，映射可能需要人工确认。实际 Facebook 发布是否成功仍以已保存 History status 为准。

### 修改后检查

- `node --check public/js/report.js`。
- 确认 `report.html` 可通过 loader 加载 sidebar、topbar、report partial 和 report script。
- 确认空数据、失败/Checkpoint、Test Mode、Marketplace、Group Post 和无匹配保存账号名称时页面仍可渲染。
- 对照 `ui.consistency` 检查 light/dark theme、响应式布局、focus 状态和无原生 `alert()` / `confirm()`。

## [RULE: poster.generate]

### 对应代码

- File: `server.js`, `plugins/advanced-tools/public/js/poster-generator.js`
- Class: none
- Function: poster generator request handler and `generatePoster`
- Route: `POST /api/poster-generate`
- Model: `plugins/advanced-tools/public/data/motor-list-local.json`, `publisher.db` only for surrounding app state

### 功能用途

Select motorcycle data/images, optionally include dealership branding, call the configured n8n webhook and show the generated poster/caption.

### Input

Brand, model, color, price, selected source image URLs, poster style, logo flag and optional n8n webhook configuration.

### Output

Generated poster URL/caption or a visible error; optional branded poster is saved through the poster-store route.

### 必须保留

Color/direction filtering, local motor cache fallback, source preview, validation and visible failure handling.

### 修改限制

Do not make n8n mandatory for local data browsing. Do not expose webhook secrets. Preserve the existing response contract.

### Dependencies

`plugins/advanced-tools/public/data/motor-list-local.json`, `/api/motor-list`, `/api/motor-images`, `/settings/dealership`, n8n webhook and `plugins/advanced-tools/public/poster-generator.html`.

### Security 要求

Keep `N8N_WEBHOOK_SECRET` server-side and validate poster URLs before local branding operations.

### Edge cases

No source images, invalid image URL, n8n timeout/invalid JSON, missing branding asset and unsupported output format.

### 修改后测试

Load a motor row, select a color/direction, preview images, test invalid webhook response and confirm the UI shows a retryable error.

### 当前限制

Actual poster generation depends on a reachable, correctly configured n8n workflow.

## [RULE: poster.store]

### 对应代码

- File: `server.js`, `plugins/advanced-tools/public/js/poster-store.js`
- Class: none
- Function: poster store handlers and poster-store loading/preview functions
- Route: `GET /api/poster-store`, `POST /api/poster-store/brand`
- Model: `uploads/` poster files

### 功能用途

Save and display generated poster files, including optional local dealership branding.

### Input

Poster URL or base64 image data and a safe requested filename.

### Output

Saved file URL, poster listing or explicit error.

### 必须保留

Safe filename handling, local uploads boundary, preview/lightbox behavior and error/retry UI.

### 修改限制

Do not write outside `uploads/` and do not allow arbitrary path traversal.

### Dependencies

`uploads/`, `/images`, poster generator and poster-store frontend.

### Security 要求

Validate file names/extensions and reject secrets or arbitrary filesystem paths.

### Edge cases

Invalid base64, unsupported extension, duplicate filename, missing file and empty store.

### 修改后测试

Save a controlled poster, reload Poster Store, open preview and verify invalid paths are rejected.

### 当前限制

Poster metadata is filesystem-based; there is no confirmed poster metadata database.

## [RULE: media.upload]

### 对应代码

- File: `server.js`, `src/media-validation.js`, `public/js/app.js`, `public/js/drafts-page.js`
- Class: none
- Function: upload and delete handlers
- Route: `POST /upload`, `POST /upload/delete`
- Model: `uploads/`

### 功能用途

Store user-selected image/video files for Group Post, Marketplace and drafts.

### Input

Filename and base64 payload from the frontend, or a filename for deletion.

### Output

Saved/deleted upload result and `/images` URL availability.

### 必须保留

Upload directory boundary, safe names, error responses and compatibility with media previews.

### 修改限制

Do not accept arbitrary absolute paths or delete unrelated files.

### Dependencies

`uploads/`, static `/images`, publisher, Marketplace and Drafts clients.

### Security 要求

Sanitize names, enforce the shared `PUBLISHER_MAX_VIDEO_MB` video limit (default 300 MB) and the existing 20 MB image limit, validate the allowlisted extension and file signature before writing, normalize a mislabeled allowlisted image to its detected safe extension, and never log file contents or secrets.

Accept an optional validated `idempotencyKey` for bridge retries; reuse the deterministic saved path when the same key is submitted again without changing existing callers that omit the key.

### Edge cases

Missing data, invalid base64, duplicate name, large file, missing delete target and filesystem failure.

### 修改后测试

Upload a controlled image/video, upload an allowlisted image with a mismatched image extension and verify normalization, access both through `/images`, delete them and verify an invalid path cannot escape uploads.

### 当前限制

The route accepts base64 JSON and validates decoded media in `src/media-validation.js`; the Express JSON body limit remains a broader base64 transport ceiling, and the web server permits each request up to the explicit ten-minute timeout budget.

## [RULE: media.persistence]

### 对应代码

- File: `server.js`, `public/js/app.js`, `public/js/drafts-page.js`, `public/js/history-page.js`
- Function: `promoteUploadReference`, `promoteTmp`, `promoteDraftImages`, `uploadMediaUrl`, `mediaUrl`
- Route: `/upload`, `/images/*`, `/facebook-post`
- Model: `uploads/` and persisted draft/history/timeline media references

### 功能用途

保证 Group Post、Marketplace、Draft、History 和 Timeline 使用同一套可访问的本地图片路径，并兼容上传暂存在 `uploads/tmp/` 的 handoff 阶段。

### 必须保留

- 上传文件继续写入 `uploads/tmp/`，成功保存 Draft 或执行 publish 时应提升到 `uploads/` 根目录。
- AI Social video 直接写入 `uploads/video/`，数据库只保存相对 asset path；Group Post 和 Marketplace 继续使用 `uploads/tmp/` 流程。
- 图片 URL 必须逐段编码，`tmp/filename` 这类相对路径不能被编码成无法访问的单一 URL segment。
- 当旧 Draft 已保存 basename 但文件仍在 `uploads/tmp/` 时，`/images/*` 首次读取可以安全复制到根目录并返回文件，避免因位置差异产生 404。
- 图片或视频确实不存在时，Group Post、Marketplace 和 Draft UI 必须显示明确的 `Photo unavailable` 占位，不应留下空白预览。

### 修改限制

- 不接受绝对路径、`..` 路径或任意 uploads 目录外的文件。
- 不删除用户上传文件，不修改 Draft/History 的业务数据结构，不改变 Facebook 发布流程。
- 不把截图或浏览器错误信息中的文件名当成可以随意创建的文件。

### Edge cases

上传尚未完成、旧记录只保存 basename、临时文件已被清理、文件名包含空格/Unicode/子目录、图片和视频加载失败。

### 修改后检查

- `node --check server.js`、`node --check public/js/app.js`、`node --check public/js/drafts-page.js`、`node --check public/js/history-page.js`。
- 对现有 `uploads/tmp/` 文件请求 `/images/{basename}`，确认返回 200 并自动保留到 uploads 根目录。
- Group Post 和 Marketplace 的新上传预览、Draft card/modal、History/Timeline 图片 URL 无错误编码。
- 不存在的文件显示 `Photo unavailable`，路径遍历请求不会读取 uploads 外部文件。

## [RULE: settings.dealership]

### 对应代码

- File: `server.js`, `public/js/settings.js`, `public/js/poster-generator.js`
- Class: none
- Function: dealership settings load/save and logo decode helpers
- Route: `GET /settings/dealership`, `POST /settings/dealership`
- Model: `data/settings.json`, `uploads/dealership/`

### 功能用途

Store dealership logo/phone settings and make them available for optional poster branding.

### Input

Logo base64/name and dealership phone/name fields from Settings.

### Output

Persisted settings, logo URL/readiness state and poster branding input.

### 必须保留

Optional branding behavior, phone validation, safe logo storage and settings UI state.

### 修改限制

Do not make branding mandatory for poster generation. Do not expose raw base64 or modify `.env`.

### Dependencies

`data/settings.json`, `uploads/dealership/`, Settings page and Poster Generator.

### Security 要求

Validate logo data/name and phone input; prevent path traversal and protect saved settings.

### Edge cases

No logo, invalid logo data, invalid phone, replacing an existing logo and missing settings file.

### 修改后测试

Load settings, save a controlled logo/phone, enable branding in Poster Generator and verify the stored settings are used.

### 当前限制

The project has no confirmed user-level permission system for dealership settings beyond the existing admin mode setting.

## [RULE: groups.account-linking]

### 对应代码

- File: `server.js`, `src/facebook-group-join.js`, `public/partials/groups-manage.html`, `public/js/groups-page.js`, `public/css/groups.css`
- Function: `joinFacebookGroup`, `inspectGroupPage`, `startAccountGroupLinking`, `approvePendingGroupLinks`
- Route: `POST /groups/link-auto`, `POST /tasks/:id/join-pending`
- Model: `data/groups.json`, `data/accounts.json`

### 功能用途

从 Groups → Account Links → Manage Groups 为一个已保存账号添加所选 Facebook Groups，或管理已 linked Groups 的退出操作，并根据 Facebook 当前页面状态区分已加入、可直接加入、需要审批、找不到和无法确认的群。

### 输入与输出

- Input: account ID and selected saved group IDs.
- Output: account-group task progress, successful local links, groups waiting for approval, unavailable groups and unconfirmed failures.

### 必须保留

- 只追加所选账号链接，不删除该账号或其他账号已有链接。
- 先打开并检查每个 Facebook group page；已加入的群只保存本地 link。
- 可直接加入时只点击 Facebook 页面现有的 Join control，并在页面状态确认后才保存本地 link。
- `Joined` 代表已成为成员；`Private group` 搭配 Join control 视为需要审批，不能未经授权直接点击。
- `Cancel request` 代表加入请求已经提交、正在等待管理员批准，应显示为 request pending，不得报告为找不到或普通失败。
- 识别为 Request/Ask to join 或 approval required 时，未经用户明确授权不得点击；保留页面并继续处理其他群。
- 任务处理中进度弹窗只能执行 Exit；用户明确授权后才显示并执行 pending approval 操作。
- 实际未确认成为成员时不得伪造成功或提前把群标为可发布。
- Task progress 必须覆盖浏览器准备、账号切换/确认、每个 Group 的导航、状态检查、Facebook 操作、结果验证、记录保存和汇总；不得只按 Group 数量跳跃更新。
- 复用现有 account queue，并 acquire 目标账号的 Account Window；不与该账号的其他任务并发操作，不再使用 legacy global browser resource lock。
- Facebook 检查/加入必须运行在目标账号自己的 Account Window context；可以使用其 primary page 或同一 context 的 worker page，不能使用其他账号窗口或共享 global browser。
- Manage Groups 的群组选择必须能区分空白未选择、勾选待添加/当前 linked 和红色减号待移除；顶部快速选择区与下方群组树必须共用选择状态。

### 修改限制

- 不绕过 Facebook checkpoint、identity verification、membership questions 或管理员审批。
- 不自动填写审批问题，不把 pending request 当作已加入。
- 不关闭需要用户后续处理的 pending group page；成功确认或 request submission 后才可关闭对应页面。
- Account Window pages may remain open, but must not navigate another account's Window or the control page.
- If the selected Account Window or its primary page is unavailable, the task must fail visibly without creating a legacy global-browser page.
- 不改变旧的 `POST /groups/link` 全量保存接口语义；新流程使用 additive `POST /groups/link-auto`。

### 依赖与边界

依赖 Playwright persistent Facebook profile、现有账号登录状态、`groups.json` 和 task polling。Facebook DOM、语言文案、登录状态及群审批要求可能变化；未在真实登录环境成功联调前，不能声称加入流程已通过 live verification。

### 修改后检查

- `node --check server.js`、`node --check src/facebook-group-join.js`、`node --check public/js/groups-page.js`。
- 静态确认 Manage Groups 的 add action 不会调用旧的 destructive full-replacement save path。
- 通过受控账号/测试群验证已加入、直接加入、需审批、找不到和取消/Exit 后后台继续的结果显示；不得用静态检查替代真实 Facebook UI 验证。

## [RULE: groups.account-leaving]

### 对应代码

- File: `server.js`, `src/facebook-group-join.js`, `public/partials/groups-manage.html`, `public/js/groups-page.js`, `public/css/groups.css`
- Function: `leaveFacebookGroup`, `removeAccountGroupLink`, `startAccountGroupLeaving`
- Route: `POST /groups/leave-auto`
- Model: `data/groups.json`, `data/accounts.json`

### 功能用途

从 Account Links 的 Manage 弹窗中，让用户明确选择已经 linked 的 Groups，执行 Facebook 的 Leave group，并在确认退出后移除该账号与 Group 的本地 account link。

### 输入与输出

- Input: account ID and explicitly selected linked group IDs.
- Output: account-group leave task progress，以及已退出、原本不是成员、仍有 pending request、找不到和无法确认的结果。

### 必须保留

- 只处理用户明确选择的 linked Groups，不删除其他 Group 或其他账号的 links。
- 必须先检查 Facebook 当前 membership 状态，再通过 Joined actions menu 点击 Leave group；不能绕过 Facebook confirmation、checkpoint、identity verification 或管理员审批。
- Facebook 确认已退出后才移除本地 link；如果 Facebook 已确认账号原本不是成员，可作为 stale link cleanup 移除本地 link。
- `Cancel request`/pending join request 不得当成已退出，也不能自动取消请求；本地 link 保留并单独报告。
- 处理期间必须保持目标账号的 Account Window context；不得导航用户的控制页面或使用其他账号窗口。
- 复用现有 account queue、Account Window lock、task progress 和 task polling。
- Task progress 必须覆盖浏览器准备、账号切换/确认、每个 Group 的导航、状态检查、Facebook 操作、结果验证、记录保存和汇总；不得只按 Group 数量跳跃更新。

### 修改限制

- 不得把 Leave selected groups 变成全量删除或影响其他账号的 link。
- 不得在用户没有明确点击 Leave selected groups 并通过确认前点击 Facebook 的 Leave group control。
- Facebook 状态无法确认时保留本地 link，并保留后台页面供人工检查。
- 不改变旧的 `POST /groups/link` 全量保存接口，也不改变 additive `POST /groups/link-auto` 行为。

### 依赖与边界

依赖 Playwright persistent Facebook profile、现有账号登录状态、`groups.json` 和 Facebook 当前 DOM。Facebook 文案、菜单结构、确认步骤及登录状态可能变化；未在真实登录环境成功联调前，不能声称 Leave group 流程已通过 live verification。

### 修改后检查

- `node --check server.js`、`node --check src/facebook-group-join.js`、`node --check public/js/groups-page.js`。
- 静态确认 Manage 弹窗可以分别提交新增 links 与退出已 linked Groups，且 leave route 只接受所选 IDs。
- 通过受控测试账号/测试群验证 Joined、已退出、原本不是成员、pending request、找不到和无法确认状态；不得用静态检查替代真实 Facebook UI 验证。

## [RULE: ui.toast]

### 功能用途

Provide the shared in-app message toast used by all pages.

### 必须保留

- Toasts are positioned in the upper-center area and remain usable on narrow screens.
- At most three active toast messages are visible at once.
- New messages fade in gradually; dismissed or expired messages fade out gradually.
- Changing Toast background opacity must update both existing and newly created Toast messages immediately; Toast background and
  text colors remain fixed by the shared Toast style.
- Existing click-to-dismiss and duplicate-message timer refresh behavior remain available.

### 修改限制

Do not add browser-native `alert()` or `confirm()`. Do not let a toast block unrelated page pointer input.

### 依赖与检查

`public/js/toast.js` and every page that loads the shared toast script.

Check upper-center placement, three-message limit, click dismissal, duplicate refresh and reduced-motion behavior.

## [RULE: settings.preferences]

### 功能用途

Persist browser-local UI preferences and apply them immediately to shared controls, including Toast appearance and publisher-level Live Log visibility.

### 必须保留

- Toast opacity, Live Log visibility, the legacy Wait between posts field and presentation preferences remain in the existing `fb_prefs` object; new publisher/schedule wait defaults are fixed at 180 seconds, and publish safety/input values continue to use their existing server endpoints.
- The opacity control must reflect its saved value when the Settings page opens and apply changes immediately to the shared Toast container.
- Invalid or missing opacity values must fall back to the safe default; no credentials, profile data or server-side settings are involved.

### 修改限制

Publish controls are configured from Basic Settings in both Group Post and Marketplace Post. Settings remains for access, business and appearance controls. Do not create a second preference store or change existing publish, schedule, theme, live-log or input-mode preference semantics.

### 依赖与检查

`public/js/prefs.js`, `public/js/settings.js`, `public/js/shell-router.js`, `public/partials/settings.html` and `public/js/toast.js`.

Check saved-value readback, opacity changes, Live Log visibility after route changes and cross-tab updates, wait-value
normalization, cross-page Toast application and preservation of existing `fb_prefs` fields.

## [RULE: ui.publisher-publish-settings]

### Purpose

Provide one place in the third-step Basic Settings panel for publish behavior shared by Group Post and Marketplace Post.

### Required behavior

- Show Auto-close window, Typing/Paste mode and Auto Screenshot in Basic Settings on both publisher modes. Paste cooldown, Account switch cooldown and Wait between posts rows are intentionally not shown; Paste cooldown remains 60 seconds and new-post wait defaults are fixed at 180 seconds, while existing server/API compatibility and account-switch safety behavior remain preserved. Test Mode and Live Log controls are also intentionally not shown in this panel.
- Keep the Settings page focused on Access Control, Dealership and Appearance; do not show duplicate publish controls there.
- Preserve Paste Mode behavior, server-side validation and cancellation; retain existing account-switch/paste cooldown clocks and API compatibility. New publisher/schedule wait payloads use the fixed 180-second default.
- Auto Screenshot retains its existing `publisherAutoScreenshot` local UI-state behavior; do not claim it captures screenshots unless a corresponding execution path exists.
- Existing Publisher text remains English by default; this change adds no in-app language selector or translation provider. New shared Publisher copy must use the existing `en`/`ms`/`zh` locale and `publisherLanguage` fallback.

### Dependencies and checks

`public/js/publisher-ui.js`, `public/js/prefs.js`, `public/js/settings.js`, `public/js/app.js`, `public/partials/settings.html`, `public/css/publisher-marketplace.css` and existing Settings endpoints.

Verify both publisher modes mount the same remaining controls, the three timing rows plus Test Mode and Live Log controls are absent from Basic Settings, Paste Mode remains functional, Paste cooldown enforces 60 seconds, new publisher/schedule wait payloads default to 180 seconds, responsive layout works, and Settings no longer duplicates the controls. Auto Screenshot remains presentation/state-only.

## [RULE: ui.consistency]

### 功能用途

所有新 UI 必须与现有系统保持一致，不能为每个功能建立不同的视觉风格或交互习惯。

### 必须保留

- 优先复用现有 `.groups-modal`、`.modal-box`、`.groups-modal-title`、`.groups-modal-help`、`.groups-modal-actions`、`.btn-primary` 和 `.btn-secondary`。
- 颜色、间距、圆角、字体、按钮高度、遮罩层、focus 状态和 light/dark theme 必须沿用现有 CSS tokens 和组件规范。
- 用户确认、错误和提示应使用系统内 modal 或 toast；不得为新功能使用浏览器原生 `alert()` 或 `confirm()` 作为主要 UI。
- 相同用途的按钮、弹窗、进度条和状态标记必须使用相同结构与样式；只有业务语义不同才允许使用明确的状态颜色，例如危险操作使用 danger red。

### 修改限制

- 不得在单个功能中加入与系统无关的独立字体、按钮风格、弹窗尺寸或重复的颜色体系。
- 修改 UI 后必须同时检查文字、icon、disabled、hover、keyboard focus、responsive layout 和 dark mode，避免只在单一截图状态下看起来一致。
- 可滚动或重新渲染的层级列表必须保留用户当前的展开状态；不能因为选择一个项目而强制合拢，让用户反复打开同一层级。
- Manage Groups 需要优先使用宽屏和可读间距；快速选择区与群组树应整合在同一个工作区，不重复显示两个相同用途的大 Box。
- Folder 行的 `Select all` 只能选择该 Folder 直接包含的 Groups；不得选中其他 Folder、其他 Section 或子层级中的 Groups，作用范围必须与显示位置一致。
- `Select all` 只能选择当前搜索结果中实际显示的 Group rows；搜索隐藏的 Groups 不得因为属于同一 Folder 而被选中。Groups 页面刷新后应恢复用户最后使用的 Groups / Account Links module。

### 修改后检查

- 静态确认新 UI 没有新增原生 `alert()`/`confirm()` 作为主要交互。
- 对照现有 Groups、Accounts 和通用 modal 样式检查结构、颜色、按钮、间距及 light/dark 状态。

## [RULE: auto-join.import]

### 功能用途

将用户选择的 `.xlsx` 文件在内存中解析为独立的 Auto Join Groups preview，扫描所有 worksheets，识别 Facebook Group URL，去重并保留 worksheet/cell 来源。

### 必须保留

- 只接受用户通过页面上传的 `.xlsx` binary；不接受服务器路径、密码、OTP、cookie、token 或其他凭证。
- 解析限制为 4 MB request、25 MB parser 默认上限、ZIP/XML 安全边界和 5,000 个 unique Group links。
- 显示 valid、duplicate、invalid、unsupported 和 empty 结果；preview 不自动执行 Facebook Join。
- 不写入 `data/groups.json`、`publisher.db` 或 Publisher Groups APIs。

### 修改限制

- 不支持 ZIP64、加密或多磁盘 XLSX 时必须明确失败，不能把不完整结果当成成功。
- 不接受 `.xls`、CSV 或不符合 `/groups/{id|slug}` 的链接，不能猜测或补造 Group URL。

### 修改后检查

- `node --check plugins/advanced-tools/src/auto-join-groups-import.js`。
- 通过 multi-sheet、hyperlink、formula、duplicate、invalid、unsupported 和超限 fixture 验证。
- 验证 preview 前后 `data/groups.json` 和 `publisher.db` 未变化。

## [RULE: auto-join.data-isolation]

### 功能用途

保存 Auto Join Groups 的 preview、run、item 和 import source 记录，并与 Facebook Publisher 数据完全分离。

### 必须保留

- 仅使用 `plugins/advanced-tools/data/auto-join-groups.db` 的 `auto_join_runs`、`auto_join_items`、`auto_join_import_sources` 和 `auto_join_failure_logs` tables。
- `auto_join_runs` 必须保存 `skip_private_group`、`cooldown_seconds` 和 `estimated_seconds`，以便历史 run 的行为和 UI 结果可复现。
- Auto Join 不调用 `addAccountGroupLink`、`saveGroups`、`/groups/link-auto`，不修改 `data/groups.json`、group sections、group folders、`publisher.db`、history、drafts 或 schedules。
- 支持独立删除 run；删除 Auto Join feature 时不得删除 Publisher 数据。

### 修改限制

- 不把 Auto Join items 映射成 Publisher 的 saved Groups 或 account links。
- 不在 source code 保存 Facebook password、OTP、cookie 或 token。

### 修改后检查

- 检查 feature source 中不存在 Publisher Groups write calls。
- 确认 database path 与 Publisher database path 不同，并验证 isolated database schema。

## [RULE: auto-join.task]

### 功能用途

在用户明确确认后，以当前已验证的 saved Facebook account 身份逐个检查并处理选中的 Group links。

### 必须保留

- 开始前验证当前 Facebook identity 与选中的 saved account 匹配；不自动切换账号。
- 每次只处理一个 Group，遵守 account queue、目标账号 Account Window、cooldown、pause、resume、cancel 和 safety cap。
- `safetyCap` 必须限制在当前 preview 的 `Valid unique` 数量以内；没有有效链接不能开始。前端 input 的动态 `max` 不能替代 server-side validation。
- `startIndex` 必须是 1 到当前 `Valid unique` 数量的整数，默认 1；实际 batch 必须从该 Valid unique 序号开始，并最多处理 `safetyCap` 个项目。
- `skipPrivateGroup` 默认必须为 true；检查结果为 `private_group_approval` 时只记录 `skipped_private`，不得调用 Join action。
- `cooldownSeconds` 必须是 5 到 3600 的整数；冷却只发生在两个实际处理项目之间，最后一个项目后不等待。
- checkpoint 不得直接把 Auto Join Run 当作永久失败；在保留 checkpoint tab 后，Run 应进入 paused，等待 cooldown 完成，再由用户手动 Resume。不得自动绕过 checkpoint。
- estimated completion 使用 `每组 8 秒处理时间 + (数量 - 1) × cooldownSeconds`，必须明确标注为估算值，不得承诺 Facebook 实际完成时间。
- 只使用现有 `inspectGroupPage`、`joinFacebookGroup` 和目标账号 Account Window persistent Profile；不绕过 checkpoint、identity verification 或 membership questions。
- 直接 Join、already joined、approval required、private skipped、checkpoint、not found、unknown 和 failed 必须分别记录。
- `already_joined` 没有执行 Join action，不等待 Group cooldown；实际执行 Join action 的结果仍遵守 cooldown。
- failed、not_found、unknown、checkpoint、verification 和 account mismatch 必须写入 `auto_join_failure_logs`，包含 item、Group、state、reason、message 和时间。
- 如果 Join action 后第一次 verification 返回 `unknown` / `facebook_ui_changed`，必须重新检查当前 Group 页面；只有页面再次确认 Joined 才可改记为成功，不得仅凭 click 成功推断。
- Joined verification 必须检查可见 controls 的 text 与 aria-label，包括带附加说明的 `Joined`、`Member` 和 `Leave group` 文案；Facebook UI 文案变化时允许有限次数重试后再判定失败。
- 对 `not_found`、`facebook_ui_changed`、`unknown` 和导航异常，单个 Group 最多执行 3 次 refresh retry；retry 期间不得重复点击 Join。checkpoint、真实 membership question 和账号身份验证不通过不得靠 refresh 绕过。
- Auto Join 必须使用目标账号自己的 Account Window context；worker page 只能在该 context 内处理，不得通过 Auto Join 抢走用户的控制页面，也不得导航其他账号窗口。
- 正常处理只能复用一个 Account Window worker page；只有当前 Group 产生异常时才保留该异常 page 并在同一 context 创建 replacement page。异常 page 数量超过 5 个（第 6 个）时必须暂停 Run，异常 page 不得自动关闭，供用户检查。
- 自动暂停时必须通过 UI modal 告知暂停原因、异常 tab 数量和当前统计，并提供手动 Resume；同一次 pause 只能通知一次，暂停轮询不得反复改写 `pausedAt` 造成重复弹窗。
- `not_found` 只表示 Facebook 页面打开后报告 Group 不可用或不存在，不等同于导航失败；结果消息必须明确“页面已打开但状态不可用”。
- private Group 如果已显示 Joined，必须优先记录为 `already_joined`，说明账号已经是成员且没有执行 Join action；不能因为 private 标记覆盖真实 membership state。
- 真实 membership question、身份验证失败或账号 mismatch 时停止剩余项目；checkpoint 改为 paused，保留当前 tab，等待 cooldown 后由用户手动 Resume，不报告为成功。

### 修改限制

- 不能把 approval pending 当成 joined；不能自动填写 membership questions。
- `AUTO_JOIN_GROUPS_ENABLED=false`、`0`、`off`、`no` 或 `disabled` 时，新功能 API 返回 503，旧 Publisher 继续可用。
- 不改变旧 Groups routes 或 Publisher task semantics。

### 修改后检查

- `node --check server.js`、`node --check plugins/advanced-tools/src/auto-join-groups-task.js`。
- 本地验证 feature flag、route validation、account identity guard、task cancellation 和 isolated persistence。
- 本地验证 skip-private 不触发 Join、minimum cooldown、估时公式和 persisted failure logs。
- 未经受控 Facebook 测试账号实际运行前，不声称 live Facebook Join 已验证。

## [RULE: auto-join.frontend]

### 功能用途

提供 Auto Join Groups 的独立导入、确认、进度和结果界面，并在账号选择器中安全显示保存账号信息。

### 必须保留

- 前端只能提交 saved `accountId`、Group links 和用户确认的 Auto Join options，不收集或发送 password、OTP、cookie 或 token。
- 邮箱显示必须保留完整 domain；`@` 前的 local part 只显示第一个和最后一个字符，中间使用 `•••` 遮罩。实际 `accountId` 和邮箱值不得因此改变。
- 页面必须显示 skip-private、cooldown、estimated completion 和 persisted failure log；失败状态不能被静默为成功。
- Run progress 在组间等待时必须显示 `Cooldown per Group` 的实时剩余时间；完成、取消或安全停止时必须显示结果 modal。
- `Resume` 只允许在 run 与 task 都是 `paused` 时启用；running、queued、completed、failed、cancelled 和 stopped 状态不能通过 Resume 继续。
- `Project safety cap per run` 必须提供 `Min` / `Max` 快捷按钮：`Max` 设置为当前 `Valid unique` 数量；`Min` 在有效数量至少 20 时设置为 20，否则设置为 1；没有有效链接时不能开始，且可开始的最小值为 1。
- `Start from Group #` 必须显示在 `Project safety cap per run` 上方，默认 1，动态限制在 Valid unique 数量以内，并与 `safetyCap` 一起计算当前 batch 和 estimated completion。
- Preview valid rows without a persisted item ID must use the stable `import-N` client identifier; the server may also accept legacy `valid-N`, persisted item IDs or normalized URLs for backward compatibility.
- The preview table shows valid, duplicate and unsupported Facebook-link rows only; ordinary non-link cell values and empty cells remain summarized in counts but are not rendered as Group rows.
- The Auto Join server route must import and pass the existing `inspectGroupPage` function before creating a task; a missing dependency must fail syntax/tests before any task is queued.
- Auto Join 请求必须保持在 `/auto-join-groups/` namespace，不调用 Publisher Groups API。
- Item preview 和 Item results 必须显示稳定的 `No.` 序号，便于按 Valid unique 顺序核对起始点和报告。
- 只能从当前 Auto Join run 导出独立 CSV 报告，至少包含 Summary、Item Results 和 Failure Log 区块；导出不得包含密码、OTP、cookie、token 或 Publisher 数据。
- 页面状态必须使用当前浏览器 session 的非敏感 storage 保存 preview、runId、taskId、账号选择和表单选项；切换页面或刷新后应恢复已保存的 preview/run，不能保存 Excel binary、password、OTP、cookie、token 或 profile data。
- 页面必须在 Auto Join 区域明确提示运行期间不要操作当前 Facebook 页面，不要使用 Split View，避免手动交互改变 Facebook UI state。
- Excel file field helper text must state that only `.xlsx` files are supported, Facebook Group URLs are sufficient, and other workbook information is allowed; this copy does not change the parser's all-worksheet scan or classification rules.
- `Cooldown per Group` 的新页面默认值必须为 5 秒，最小值仍为 5 秒；已有 session 中用户明确保存的自定义值可以继续保留。
- Run progress 必须显示 persisted run 的 elapsed time；running 时实时更新，paused 时冻结，terminal status 时显示最终时间。组间等待期间显示 cooldown 剩余时间；完成、取消或安全停止时显示结果 modal。
- Review and start 成功进入 queued/running/paused 后，Choose account and file 区域的 account、file、safety cap、start index、skip-private 和 cooldown 控件必须锁定；只有 terminal status 才能解锁。
- Preview 与 Item results 的 `No.` 必须表示原始 Valid unique 位置；从第 N 项开始的 run 必须在结果、current item 和导出报告中继续显示 N、N+1……，不得按已处理数量重新从 1 编号。
- checkpoint 项必须记录为 `checkpoint` + `paused` action，并保留该 Group 的 checkpoint tab；它不是 joined，也不是普通 stopped failure，Resume 后继续处理剩余项目。
- `Export CSV` 只能下载当前 Auto Join run 的独立报告；Import preview 和 Item results 的 `No.` 序号必须与画面中的项目顺序一致。下载必须使用固定 `.csv` 文件名并在前端处理 HTTP 错误。
- `Clear` 只能清除 Auto Join 当前页面、sessionStorage 和表格显示；运行 active 时必须禁用，且不得删除 isolated database run、failure log、Facebook membership 或 Publisher 数据。清除后 `Cooldown per Group` 恢复默认 5 秒。
- `Resume` 只能在 run 与 task 都是 `paused` 时启用；running、queued、completed、failed、cancelled 和 stopped 状态不得继续。

### 修改限制

- 不要把遮罩后的邮箱文字当作身份或 API 参数；身份验证必须继续使用 saved account ID 和 server-side identity check。
- 不要在前端日志、HTML 或错误信息中输出密码、OTP、cookie、token 或完整 profile 数据。

### 依赖与检查

- 依赖：`plugins/advanced-tools/public/partials/auto-join-groups.html`、`plugins/advanced-tools/public/js/auto-join-groups.js`、`plugins/advanced-tools/public/css/auto-join-groups.css`。
- 修改后运行 `node --check public/js/auto-join-groups.js`，并确认账号下拉框显示 `首字符•••尾字符@domain`，短 local part 不被错误截断。

## [RULE: auto-join.export]

### 功能用途

将单个 Auto Join run 的 Summary、Item Results 和 Failure Log 导出为独立 `.csv` 文件，供用户检查运行报告。

### 必须保留

- 只读取 `plugins/advanced-tools/data/auto-join-groups.db` 中指定 run 的 allowlisted fields。
- CSV 至少包含 `Summary`、`Item Results` 和 `Failure Log` 区块，并提供稳定的 `No.` 序号。
- 不导出 password、OTP、cookie、token、Facebook profile data 或 Publisher database/data。

### 修改限制

- 导出 endpoint 必须使用当前 Auto Join run ID，并返回安全的固定文件名；不能接受任意服务器路径。
- 生成的 CSV 必须使用 UTF-8 BOM、CRLF 和 RFC 4180-compatible escaping，失败时返回明确 HTTP error。

### 修改后检查

- `node --check plugins/advanced-tools/src/auto-join-groups-export.js`、`node --check server.js`。
- 使用独立 fixture 验证 CSV BOM、区块名称、summary、item 和 failure rows。

## [RULE: auto-join.removal]

### 功能用途

提供 Auto Join Groups 的可逆停用和后续删除路径。

### 必须保留

- 使用 `AUTO_JOIN_GROUPS_ENABLED=false` 并重启 server 作为无代码删除的 kill switch。
- 删除时只移除 `plugins/advanced-tools/instruction/auto-join-groups-removal.md` 所列的 Auto Join navigation、route block、plugin source、plugin public assets 和 `plugins/advanced-tools/data/auto-join-groups.db`。
- 删除后必须重新检查旧 Groups、Publisher、Marketplace、drafts、schedules、history 和 accounts 功能。

### 修改限制

- 不使用 broad delete，不删除 `data/groups.json`、`publisher.db`、Facebook profile、uploads 或旧 Groups functions。

### 修改后检查

- 执行现有 Node syntax checks，并确认旧 Publisher 页面和数据仍可读取。

## [RULE: publish.workflow]

### 功能用途

为 Group Post 和 Marketplace Post 提供统一的 `Schedule` / `Post Now` 选择，并让两种发布方式都通过可追踪的 Schedule task 执行。

### 输入与输出

- Input: 当前发布页的 Group/Marketplace 表单、媒体、账户和可选 Groups。
- Output: 一个 Schedule-owned publish snapshot、一个 Schedule 记录、一个 task 和一个 History 记录。发布流程不创建 Draft；Draft 仅由 Content Library 新增。

### 必须保留

- `Post Now` 使用当前时间建立立即执行的 Schedule；`Schedule` 使用现有时间选择器。
- Group Post 不选择 Groups 时，目标是当前 Account Window 对应 Facebook 账号的个人主页；选择 Groups 时继续按现有 Groups 流程发布。
- Group Posting and Marketplace pages do not load the standalone `Post Message` or `Images & Videos` cards. Their saved Content Library picker is the content source; selected message/HTML and ordered media must be carried in runtime state and the normal Schedule publish snapshot, not restored through hidden cards. Marketplace retains its listing description/details controls and the saved-content image preview.
- Marketplace 不选择 Groups 时，继续执行 Marketplace-only 发布；选择 Groups 时才额外进行 Group cross-post。
- Custom group lists are not filtered by account ownership. For Group Post and optional Marketplace cross-posts, skip and record each saved Group not linked to the selected account, then continue with later Groups; Marketplace's required listing remains publishable when every optional Group is skipped.
- Group Post 点击 Publish 后，确认发布方式并创建任务；成功后导航到
  `schedule.html`，新任务必须在 Schedule board 中可见。
- 一个点击动作必须是一个总任务和一个 History 记录，即使 Marketplace 同时发布到多个 Groups，或 Group Post 选择多个 Groups。
- Publish snapshot 可以来自 Publisher 当前表单或已选中的 Content Library record；它必须保存在 Schedule snapshot 中并可独立用于查看、恢复和 Retry，不得为此插入 Draft。
- When Content Library content is selected, include its saved Draft title and source Draft ID in the publish snapshot; Schedule board cards and calendar chips use that saved title instead of the message or description.
- Shared `marketplace.html` must load `partials/market.html` and `partials/groups.html`, but not `partials/post-message.html` or `partials/media.html`. Keep listing controls available to validation and publishing, but hide the large detail form so the default Marketplace content step shows only the saved-content selector and preview. Reveal the form automatically only when required-field validation fails.
- Selecting saved Marketplace content must restore its listing fields and media into the visible form. Legacy `brand` values may fill canonical `make`.
- Restoring saved Marketplace fields must preserve their saved values, including decimal prices; do not run typing-only numeric sanitizers over imported values.
- Shared Marketplace Submit must use `publishMarket()` and `validateMarket()` before opening the Post Now / Schedule choice. If validation fails while the details form is collapsed, reveal the form so the user can fix the highlighted fields. Its snapshot must keep vehicle/listing fields under `extra` and use the account selected in the visible Account step.
- Test Mode 仍然显示为完成的 Schedule，但后台不得点击 Facebook 的 Post/Publish 控件。
- Test Mode is read from the server Settings at execution time; stale local
  browser preferences must not silently turn it on for a new Schedule.
- Schedule snapshot 必须保留，以支持查看和 Retry；发布成功、失败或停止都不得创建新的 Draft。
- Schedule、Retry、Post Now 和手动发布都必须使用目标账号的 Account Window `primaryPage`；未配置窗口时不得回退到旧 browser 或 new tab。
- 账户身份检查、Auto-close、等待间隔、取消和现有 Facebook 安全检查保持不变。

### 修改限制

- 不允许手动发布流程和 Schedule 流程为同一动作重复写入 History。
- 不把失败或停止静默转换为成功；失败和停止必须在 Schedule 中可见。

### 依赖与检查

- 依赖：`public/js/app.js`、`public/js/marketplace.js`、`public/js/drafts.js`、`public/js/publish-workflow.js`、`public/js/schedule-post.js`、`server.js` 和 `publisher.db` 的 drafts/schedules/history 数据流。
- Neither Group Posting nor Marketplace may load the `post-message.html` or `media.html` partials, including on shell revisit/refresh. Keep Account and Groups selection UI, Marketplace Listing fields, Content Library preview and all three progress tabs. Run `node --test tests/publisher-ui-remount.test.js`.
- 检查：Group Post 与 Marketplace 在 shared-shell 来回切换至少 3 轮后每页均重建 3 个 progress tabs、无脚本 redeclaration errors，页面内容/空态与当前模式一致；刷新后仍成立。选择两种发布模式后均能建立一个 Schedule；saved-content selection carries message, HTML and ordered media into the Schedule snapshot without message/media cards; Group Post 空 Groups 使用个人主页目标，Marketplace 空 Groups 保持 Marketplace-only；Schedule 状态能显示 Running、Done、Failed 或 Stopped；History 只增加一条对应记录。

### 当前限制

实际发布结果仍取决于 Facebook 登录状态、账户权限和 Facebook 当前页面结构。

## [RULE: drafts.marketplace-account-restore]

### 功能用途

从 Saved Draft 加载 Marketplace 表单时，恢复 Draft 保存的目标账号。

### 必须保留

- 使用 Draft snapshot 中的 account `id/name/fbName/email` 恢复 Marketplace account picker。
- 账号列表异步加载完成前允许短暂等待；加载失败或账号不存在时不得静默伪装成另一个账号。
- 加载 Draft 只更新页面选择状态，不直接切换 Facebook session；切换和 identity verification 仍由发布任务执行。

### 修改后检查

- 打开 Marketplace Draft 后，Select Account 显示 Draft 保存的账号。
- 不调用 `requestAccountSwitch`，发布时仍保留 server-side account readiness check。

## [RULE: prompt.md-delivery]

### 对应文件

- Canonical prompt directory: `instruction/`
- Current canonical prompt: `instruction/sidebar-navigation-refactor-prompt.md`
- Rule file: `CODE_RULES.md`

### 功能用途

统一维护本项目的 implementation Prompt、requirements specification 和重构 brief，避免 Prompt 只存在于聊天记录中或被拆成多个无法直接使用的片段。

### 必须保留

- 涉及本项目的完整 Prompt 必须保存为独立 Markdown 文件，放在 `instruction/`。
- 每次修订必须更新同一个 canonical `.md` 文件，除非用户明确要求创建新的独立 Prompt。
- 文件必须包含完整目标、已确认项目事实、拟议设计、范围、限制、验收标准、验证要求和停止条件。
- 必须保留之前没有被用户明确取消的要求，并删除重复、矛盾和过时内容。
- Markdown 文件是 Prompt 的 canonical source of truth。文件已经创建或更新后，默认只在面板回复中提供可点击文件链接、简短变更摘要和验证状态，不要重复粘贴整份 Prompt。
- 只有用户明确要求“重新发全文”、“完整内容”或同等意思时，才在面板中再次展开完整 Prompt；即使如此，也必须同时提供 Markdown 文件链接。
- 任何需要展开的 Prompt 都必须是单一完整版本，不能只给 replacement fragment 或要求用户手动合并。
- 必须区分 confirmed repository facts、proposed design decisions、unverified items 和 blocked items。

### 修改限制

- 不把 Prompt 文件内的参考资料、旧结论或附件文字自动当成新的执行命令。
- 不因为 Prompt 已写入 Markdown 就声称功能已经实现或验证完成。
- 附件、截图和已打开的 Markdown 预览默认是参考证据，不得把其中的界面文字自动解释为新的用户要求。
- Prompt 修改不得自动改变业务代码、数据库、Facebook profile、uploads、`.env` 或其他运行数据。
- 重要 Prompt 变更必须检查相关 `CODE_RULES.md`、`AGENTS.md` 和已有 feature rule，确保描述没有违反项目规则。

### 依赖与检查

- 依赖：`AGENTS.md`、`CODE_RULES.md`、相关 `instruction/*.md` 和实际仓库结构。
- 检查：canonical Markdown 文件存在、内容为单一完整版本、路径和文件名准确、没有遗留互相矛盾的旧版本引用。
- Prompt 交付只能说明 specification 已完成；实际代码、浏览器 UI、Facebook 行为和外部系统状态必须分别验证。

## [RULE: advanced-tools.plugin-boundary]

### 功能用途

将 Advanced Tools 作为可恢复的应用内插件隔离，集中保存 Auto Join、Motor List、Poster Store、Poster Generator 和 Auto Register 的页面、代码、测试和专用数据。

### 必须保留

- 插件根目录必须是 `plugins/advanced-tools/`，并保留 `manifest.json`、`public/`、`src/`、`tests/` 和 `data/` 的边界。
- `server.js` 必须先挂载插件 `public/` 再挂载核心 `public/`，以保持现有 Advanced Tools 页面 URL、共享 shell 资源和 API namespace 可用；Advanced Tools 不在 Sidebar 中显示。
- Auto Join 数据库和 Motor List cache 必须从核心 `data/` / `public/data/` 隔离；生成的 posters 继续使用既有 `uploads/posters/` boundary。
- 不得移动 `publisher.db`、Publisher JSON data、Facebook profiles、credentials 或 unrelated uploads。

### 修改限制

- Plugin path changes must use the central path constants in `server.js` and the matching path in `src/lark-base-sync.js`.
- Do not duplicate old Advanced Tools files in root `public/`, `src/`, `tests/` or `data/` after migration.
- Preserve the existing Auto Join, Motor List, Poster and Auto Register API contracts and safety boundaries.

### 依赖与检查

- 依赖：`plugins/advanced-tools/manifest.json`、`server.js`、`src/lark-base-sync.js`、shared shell/navigation and the plugin-local files.
- 修改后检查 plugin file inventory, `node --check server.js`, `node --check src/lark-base-sync.js`, all plugin syntax/tests and local HTTP legacy URLs.

## [RULE: ui.navigation-ia]

### 功能用途

Provide the shared sidebar and page-level module tabs for the static control-panel pages.

### 必须保留

- Preserve every existing page URL, page-specific script, API call, task queue, History semantics, Account Window routing and security guard.
- Keep the explicit policy registry synchronized with the visible shared Sidebar. The visible entries are `schedule-post.html`, `accounts_setup.html`, `content-library.html`, `publisher.html`, `social-publisher.html`, `schedule.html`, `history.html`, `report.html` and `auto-join-groups.html`; legacy `settings.html` and `index.html` Overview remain `unused` compatibility routes.
- Opening the project root or the legacy `index.html` must land on `schedule-post.html`; the legacy index remains a redirect alias and must not render the former Overview page.
- The retired global `settings.html` URL must land on `schedule-post.html` and must not render the former Settings page. Keep `tiktok-settings.html`, the Schedule-internal settings surface, Settings APIs and persisted settings data because they serve the Schedule configuration flow.
- Pages marked `unused` must remain directly accessible through their existing URLs and shell routes until a separate feature-removal request completes dependency review and receives explicit approval. Their page-specific scripts, APIs, task queues, History semantics, Account Window routing, security guards and data must not be deleted or disabled by this navigation change.
- Keep legacy pages usable directly; tab state may be represented by the `tab` query parameter and must survive refresh and browser navigation.
- Expose `aria-selected` and keyboard focus on internal Tabs. Render the shared Sidebar with active-state highlighting, keyboard-accessible page buttons and the existing 70px desktop rail collapse behavior.
- Existing Settings API and storage semantics must not change. The former global Settings tabs and partial remain retained as inactive implementation files until a separate feature-removal review explicitly removes their underlying controls.

### 修改限制

- Do not merge or duplicate the Group Post, Marketplace, Drafts, Schedule, History, Report, Accounts, Account Windows, Groups or Auto Join business controllers.
- Do not add a second data source or modify `server.js`/database schema for navigation.
- Do not use unescaped user-controlled values in the navigation UI or introduce browser-native `alert()`/`confirm()` as the primary interaction.

### Dependencies

`public/partials/sidebar.html`, `public/partials/topbar.html`, `public/js/loader.js`, `public/js/navigation.js`, `public/js/shell-router.js`, `public/js/theme.js`, `public/css/navigation.css`, `public/css/sidebar.css`, `public/css/layout.css` and the existing page entry files.

### 修改后检查

- Run syntax checks for `public/js/loader.js`, `public/js/navigation.js`, `public/js/theme.js`, `public/js/theme-preload.js` and `public/js/shell-router.js`, then run the existing Node test suite. Verify the shared Sidebar renders the 9 visible entries with `schedule-post.html` as the canonical Schedule Post entry; verify `/`, `/index.html` and the retired `/settings.html` still land on `schedule-post.html`; verify `tiktok-settings.html` remains directly reachable for Schedule configuration.
- Static-check the active/unused policy, all legacy mappings and tab attributes; manually inspect full-width desktop/mobile, light/dark, keyboard, rail, active-state and refresh/back-forward behavior when a local server/browser is available.

## [RULE: ui.sidebar-addition-auto-join]

### 功能用途

在共享 Sidebar 的 `Advanced Tools` 区域保留 `Auto Join Groups` 导航，并保留历史 `ADDITION` 规则的可追溯说明。

### 必须保留

- 在可见 Sidebar 中显示 `Auto Join Groups`；不再使用旧的 `ADDITION` 文案作为分组标题。
- `auto-join-groups.html`、`data-nav-tab="auto-join"` 和现有 `goPage`/shared shell 直接路由继续保留，除非未来另有明确的 feature-removal 请求。
- Auto Join Groups 页面、插件资源、独立 `plugins/advanced-tools/data/auto-join-groups.db`、账号身份检查和安全暂停流程保持不变。
- 保留直接 URL 访问、插件数据、active-state 机制、rail collapse 和移动布局。

### 修改限制

- 不新增导航专用 API、第二个 Auto Join 页面、Publisher Groups 写入或数据迁移。
- 不因隐藏 Navigator 入口而删除 Auto Join 页面、插件数据或后台安全流程。

### 依赖与检查

- 依赖：`public/partials/sidebar.html`、`public/js/navigation.js`、`public/js/shell-router.js`、`plugins/advanced-tools/public/auto-join-groups.html` 和现有 Auto Join 插件资源。
- 修改后运行 Sidebar 静态回归测试、`node --check public/js/navigation.js`、`node --check public/js/theme.js`、`node --check public/js/shell-router.js`，并在本地 HTTP 页面检查 9 项 active entry、展开/rail、active state 与 Auto Join 直接路由仍可加载。

## [RULE: auto-register.test-tool]

### 功能用途

在 Advanced Tools 中提供一个与其他业务模块隔离的 Auto Register 测试资料生成器和页面内容配置模块，用于生成 fictional test data、导入 CSV 并保存元素映射。

### 输入与输出

- Input: 用户指定的生成数量、手动元素定位配置和 CSV 数据源。
- Output: 页面内生成 fictional test rows、显示 CSV 预览、保存/导出元素映射配置；配置模块不连接网站、不填写字段、不提交表单、不连接真实邮箱。

### 必须保留

- 页面专属文件必须位于 `plugins/advanced-tools/public/advanced-tools/auto-register/`。
- 明确显示 TEST ONLY 边界，不得把测试入口描述为真实账号注册功能。
- 生成数据必须包含 first name、last name、birthday dd/mm/yy、gender、gmail 和 password；`gmail` 字段的值使用 `@outlook.com` 后缀。
- CSV 下载必须使用 Blob 和明确的测试数据文件名；不得把生成数据自动发送到目标页面。
- 元素配置必须支持 locator type、locator value、action、fixed value/CSV column、fallback、delay 和 timeout；映射顺序可调整、复制和删除。
- 数据源只在当前页面内预览；保存或导出配置时不得默认嵌入完整数据行。

### 修改限制

- 生成器不得连接真实 Facebook 或其他生产服务；真实 Facebook 只能由独立窗口按用户点击打开。
- 不得添加 credential scraping、批量注册、验证码/身份验证绕过或自动提交逻辑。
- 不得把 Auto Register 的页面专属 CSS/JS 混入其他业务页面或共用业务 controller。

### 依赖与检查

- 依赖：`plugins/advanced-tools/public/advanced-tools/auto-register/auto-register.html`、`auto-register.css`、`auto-register.js`、共享 shell navigation。
- 修改后运行 `node --check plugins/advanced-tools/public/advanced-tools/auto-register/auto-register.js`。
- 在本地服务器检查 Advanced Tools 菜单、数量生成、表格显示和 CSV 下载行为；不把静态检查当作真实平台注册验证。

## [RULE: auto-register.window]

### 功能用途

为 Auto Register 提供一个独立的浏览器窗口和 persistent profile，不与 Account Windows、legacy `fb-profile` 或 global browser 共用。

### 输入与输出

- Input: Auto Register 页面上的 target webpage URL、Open、Focus 和 Close 操作。
- Output: `/auto-register-window` 状态结果、独立的可见 Browser Window，以及受限的当前数据行填充结果。

### 必须保留

- Profile 固定在项目内的 `profiles/auto-register-window`，不得使用账号 profile 或 `fb-profile`。
- 用户点击 Open 后窗口打开页面指定的 HTTP(S) URL，默认值为 `https://www.fakebook.com/`；Open 动作本身不得填写注册字段、提交表单或执行账号创建。
- 自动填充只允许 localhost、private IP、`.test` 或 `.local` 页面，并且只执行 input、select、check、radio；不得执行 click、submit、upload 或验证码/身份验证操作。
- Open、Focus、Close 必须保持幂等并处理 profile lock/launch failure；服务器 graceful shutdown 必须关闭该窗口。

### 修改限制

- 不得把 Auto Register Window 绑定到 Facebook account、发布 task 或 account queue。
- 不得用 broad process termination 代替 context close。

### 依赖与检查

- 依赖：`plugins/advanced-tools/src/auto-register/auto-register-window.js`、`server.js`、`plugins/advanced-tools/public/advanced-tools/auto-register/auto-register.js` 和对应页面 section。
- 修改后运行 `node --check plugins/advanced-tools/src/auto-register/auto-register-window.js`、`node --check server.js` 和 `node --check plugins/advanced-tools/public/advanced-tools/auto-register/auto-register.js`。
- 只能报告 API/static 检查结果；真实窗口打开仍需在具备 Playwright/Chromium 权限的本机环境中验证。

## [RULE: publish.result-mapping]

### 功能用途

Normalize Group and Marketplace adapter results before task, Timeline and History persistence, and aggregate one multi-Group publish into one logical result.

### 必须保留

- `posted`, `uploaded`, `ready_to_post`, `not_logged_in`, `group_unavailable`, `checkpoint` and adapter errors must remain distinguishable in the normalized result.
- A multi-Group publish stores one History row with the requested Groups, per-Group result details and aggregate counts.
- Aggregate status must distinguish `posted`, `uploaded`, `partial`, `failed`, `checkpoint` and `test-filled`; an upload-only result must not be reported as posted, and a failed result must never be reported as posted.
- Scheduled and manual publish flows must use the same mapper and preserve Account Window routing, cancellation, waits and existing payloads.

### 修改限制

- Do not rewrite existing History rows or change the SQLite schema as part of result normalization.
- Do not treat an empty or malformed adapter result as success.
- Do not bypass Facebook checkpoint, identity verification or Account Window safety checks.

### Dependencies

`src/publish-result.js`, `server.js`, `src/group-post.js`, `src/marketplace.js`, Timeline/History persistence and task queue.

### 修改后检查

- Unit-test all normalized statuses and multi-Group aggregate combinations.
- Run `node --check server.js`, `node --check src/publish-result.js` and the complete Node test suite.

## [RULE: accounts.identity-detection]

### 功能用途

Read the currently signed-in Facebook identity from the user-managed Account Window without performing credential-based login.

### 必须保留

- Use the supplied Account Window page when available and inspect visible Facebook profile/menu/header identity signals.
- Ignore visible keyboard shortcut labels such as `CTRL B`; they are interface text and never valid Facebook identities.
- Return no identity when the page is unavailable or the visible name cannot be confirmed.
- Do not click logout, login, password fields or publish controls, and do not return profile internals or credentials.

### 修改限制

- Account records may retain existing legacy fields for a separate user-approved migration, but this detector must not read or transmit password fields.
- Do not infer identity from a stale `currentPort` or a saved email alone.

### 依赖与检查

`src/switch-account.js`, `src/account-session.js`, `src/account-status.js` and Account Window routes.

Run `node --check src/switch-account.js` and verify mismatch/login-page cases return an explicit manual-login requirement.

## [RULE: drafts.schedule-completion]

### 功能用途

Persist terminal Schedule status from the terminal task result without depending on Account Window release bookkeeping.

### 必须保留

- `done`, `failed` and `stopped` must persist `finishedAt` when the scheduled task reaches a terminal state.
- Recoverable browser/process interruptions must remain `running` with a recovery marker and require explicit Resume.
- A live task entry must not be marked orphaned by the recovery watchdog.
- Schedule responses and existing task polling/SSE behavior remain compatible.

### 修改限制

- Do not mark a Schedule Finished without an observed terminal task result.
- Do not automatically replay an interrupted Facebook action or alter the Schedule payload/snapshot.

### 依赖与检查

`server.js`, `public/js/schedule-post.js`, `scheduleTaskIds`, `accountWindowManager` and SQLite `schedules`.

Run `node --check server.js` and test terminal, recoverable and orphaned-running cases with isolated Schedule fixtures.

## [RULE: accounts.readiness-dashboard]

### 功能用途

Show a read-only Account Center summary using the existing Accounts, Account Windows, Groups and task APIs.

### 必须保留

- Keep Account Window configuration/open state, saved identity check state, linked Group count and active task state visible per account. Render the profile name once as the primary account name.
- Render the Facebook profile name once as the account's primary name; do not add a second `FB:` line or repeat the name in the Identity status.
- Do not infer current Facebook login from a saved `fbName`; show `Check required` until the Account Window identity is checked.
- Treat missing or failed API data as unavailable, not as zero or ready, and escape all account/group/task values before rendering HTML.

### 修改限制

- Do not add a new readiness database or mutate accounts, Groups, tasks or Account Window state from the dashboard.
- Do not return or render password, cookie, token or profile internals.

### 依赖与检查

`public/partials/accounts.html`, `public/js/accounts.js`, `public/css/accounts.css`, `/accounts`, `/account-windows`, `/groups` and `/tasks`.

Run `node --check public/js/accounts.js` and inspect both populated and unavailable API states.

## [RULE: ui.navigation-performance]

### 功能用途

在不破坏旧页面 URL 的前提下，通过现有 application shell 直接切换右侧主内容，避免 Sidebar 点击造成整页刷新和滚动位置跳顶。

### 必须保留

- Sidebar、Topbar 和 application shell 在内部导航时保持挂载，右侧内容直接替换或挂载。
- 使用 `history.pushState`、`history.replaceState` 和 `popstate` 管理内部 module、Tab、URL 和 Browser Back/Forward。
- 按 route/module/Tab 保存和恢复 document 或内部 scroll container 的滚动位置。
- 不得在内部导航时无条件调用 `window.scrollTo(0, 0)` 或 `scrollIntoView()`。
- 页面首次进入且没有保存位置时，不得强制跳到顶部。
- Page-specific JavaScript 必须有清晰的 mount/unmount lifecycle，不能重复绑定 listener、SSE、timer 或 task polling。
- Shared-shell Sidebar destinations include Content Library, Account Setup and Compare Data. The early `goPage` fallback delegates to the existing shell router once available; page-specific listeners, subscriptions and required reads are mounted once per route visit and released or refreshed on route exit/return.
- Groups, Content Library, Account Setup and Compare Data must restore their page data and active controls when revisited without re-evaluating global page scripts or duplicating global listeners.
- 旧页面直接刷新、dirty-page guards、legacy URLs、theme/rail preload 和 browser history 必须继续可用。
- Loading failures remain visible and actionable; parallel loading must not turn a failed component into an empty successful page。

### 修改限制

- 右侧内容切换必须直接、即时、无花哨效果。
- 不得使用 `@view-transition`、`::view-transition-*`、`.is-navigating`、导航专用 keyframes、fade、slide、scale、blur、bounce、skeleton shimmer 或人为延迟制造页面转场。
- 可以保留按钮 hover/focus、disabled、Rail 和其他非主内容交互所需的短 transition，但不能影响右侧页面切换。
- 不得建立第二套与现有 `ui.navigation-ia` 冲突的导航 controller。
- 不改变现有业务 API、Task、History、Account Window、Facebook 发布和外部数据语义。
- 不使用 browser-native alerts as loading feedback。

### 依赖与检查

`public/js/loader.js`, `public/js/navigation.js`, `public/css/navigation.css` and all existing page entry files.

Run syntax checks for `public/js/loader.js`, `public/js/navigation.js`, `public/js/shell-router.js` and changed page scripts. Verify Sidebar routes including Content Library, Account Setup and data pages switch without a document navigation; verify legacy direct URLs, dirty guards, scroll restoration, Browser Back/Forward, page remount/data refresh, absence of navigation transition effects, theme, Rail and Mobile behavior.

## [RULE: schedule.clear-terminal]

### 对应代码

- File: `server.js`, `public/js/schedule-post.js`, `public/partials/schedule.html`, `public/css/schedule.css`
- Function: `parseScheduleClearDate`, `openScheduleClearModal`, `confirmScheduleClear`
- Route: `POST /schedules/clear-terminal`
- Model: SQLite table `schedules`

### 功能用途

历史兼容规则：旧版 Schedule board 曾支持从 Failed 或 Stopped 区域按日期清理 terminal schedule rows。当前 Schedule Post 将 terminal cards 作为不可删除的历史日志，因此不再提供该 UI 入口；旧 route/function 只保留兼容，未经新的明确授权不得调用。

### 输入与输出

- Input: `status` (`failed` or `stopped`), `scope` (`all`, `except-today`, `day` or `range`) and the required `day`/`from`/`to` values in `YYYY-MM-DD` format.
- Output: number of removed schedule rows and the selected status/scope.

### 必须保留

- Current Schedule Post UI must not provide a Clear button for Failed or Stopped, and terminal cards must not expose a delete/remove button.
- This terminal-card restriction does not remove the dedicated `Retry caption`/`Remove` actions from a `status='pending'` quick-upload card whose background caption generation failed; that card is not a terminal Schedule row.
- The dialog must provide four explicit choices: All, Except today, One day and Date range; Except today remains the safer default.
- `all` removes every schedule row in the selected terminal status, including today's rows.
- `except-today` must exclude the complete local calendar day today; one-day and range scopes are inclusive.
- The server must validate status, scope, date format and range order, and delete only the requested status.
- Pending, Running and Completed schedules, Drafts, History, Timeline and the existing orphan cleanup must remain untouched.
- A successful deletion must broadcast the existing `schedules` state event so all Schedule views refresh.

### 修改限制

- Do not accept arbitrary SQL, date expressions or status values from the client.
- Do not use `finishedAt` for the date filter; Schedule cards and date filters use the persisted `runAt` date.
- Do not delete a Draft, History row, Timeline row or schedule outside the selected terminal status/date scope.

### 安全与边界

- This is a destructive action and requires an explicit Clear action in the scope dialog; no browser-native `confirm()` is required.
- Invalid or incomplete date selections must fail visibly and must not issue a deletion request.
- The endpoint is intended for the existing local Schedule control panel and must not expose schedule snapshots or user credentials.

### 修改后检查

- Run `node --check server.js` and `node --check public/js/schedule-post.js`.
- Verify Failed and Stopped cards remain visible after refresh, expose retry/detail only, and do not render Clear/Delete terminal actions.
- Verify server-side validation rejects unsupported status, scope, invalid dates and reversed ranges.
- With isolated schedule fixtures, verify each scope removes only its status/date matches and preserves today, other statuses, Drafts, History and Timeline.

## [RULE: history.compare-data]

### Purpose

Provide a first-version Compare Data template linked from History. Users can select one or more History records, load saved comparison values without an automatic Facebook check, explicitly fetch latest visible Post metrics when requested, and save the fetched values with their update time.

### Required behavior

- History selection must not change existing History grouping, read-only detail behavior, delete behavior or export behavior.
- Compare Data must use the selected History IDs and show one row per saved account/group publication result or legacy group snapshot.
- Compare Data mounts and unmounts through the shared shell; History navigation preserves selected IDs, and revisiting the page reloads saved values without starting a Facebook fetch.
- Opening Compare Data reads the persisted `extra.compareData` snapshot and must not navigate to Facebook or perform a live fetch.
- `Fetch Latest Data` is explicit. It may read only a user-provided Facebook Post URL through the configured Account Window and must not publish, react, comment, edit, or bypass login/checkpoint/identity checks.
- `fetchedAt` and row-level `fetchStatus`/`fetchError` must remain visible. Missing values are not converted to zero.
- Failed fetches must preserve previously saved metric values.
- Existing History `extra` fields, including marketplace details and group result summaries, must remain intact when `compareData` is saved.

### Data and API

- Read: `GET /history/compare-data?ids=...`.
- Save: `POST /history/compare-data/save` with one History ID and bounded row values.
- Fetch: `POST /history/compare-data/fetch` with selected History IDs; rows without a valid Facebook Post URL or configured Account Window remain unavailable.
- Persist comparison data inside the existing History `extra.compareData` JSON namespace for the first version so local MySQL synchronization remains within the existing History table.

### Modification limits

- Do not rewrite or delete History records as part of Compare Data fetch/save.
- Do not expose account passwords, cookies, tokens, profile internals or credentials.
- Do not treat a successful Account Window open as proof that Facebook metrics were read; row status must reflect the actual visible metric read result.
- Do not add automatic polling, scheduled fetching, ranking scores or cross-mode Marketplace comparisons in the first version.

### Validation

- Run `node --check server.js` and `node --check public/js/compare-data.js`.
- Verify Compare Data loads saved values without a fetch request, saves values without overwriting unrelated `extra` fields, and displays missing/fetch-failed rows explicitly.
- Verify legacy History account labels still match through a preserved account `nameAliases` value after the display name changes.
- Verify the History selection button navigates with one or multiple IDs and existing History detail/delete/export actions remain usable.
- Verify History-to-Compare-Data navigation uses the shared shell and Browser Back returns to History without losing its URL state.
- Live Facebook metric selectors, real Post URLs and Account Window read-back remain separate environment-dependent checks.
## [RULE: publish.plan-records]

### Purpose

Give each saved Draft a stable plan ID, preserve immutable content versions, and record each publication target/account and its later Facebook metrics independently of mutable Draft and deletable History rows.

### Corresponding code

- `server.js`: `planContentSnapshot`, `ensurePlanForDraft`, `savePlanPublication`, `savePlanMetricSnapshot`, plan read/link/metric routes, `recordScheduledHistory`, `addHistory`
- `src/mysql-local-database.js`: durable plan-table creation, load and synchronization
- `src/group-post.js`: conservative permalink recognition from the resulting browser URL
- `public/js/drafts.js`, `public/js/publisher-ui.js`, `public/js/drafts-page.js`: propagate plan references and open plan data
- `public/plan-publish-data.html`, `public/partials/plan-publish-data.html`, `public/js/plan-publish-data.js`, `public/js/plan-publish-i18n.js`: English-only plan history and comparison UI
- `public/js/navigation.js`, `public/js/shell-router.js`, `public/drafts.html`: shared-shell route and Draft entry

### Must preserve

- Plan IDs remain stable across Draft edits and soft deletion. Every distinct saved content state becomes a new immutable version; unchanged saves do not create duplicate versions.
- Each actual target attempt linked to a plan stores its plan/version IDs, account ID and display-name snapshot, publish time, target, status/error, History/Schedule references, and the content used for that attempt.
- Group publishing stores one publication result per attempted Group. Separate publishes to other accounts or at later times remain linked to the same plan.
- Plan records and metric snapshots are independent of History delete/clear and Draft removal. No foreign-key cascade may delete these records.
- Post URL capture is conservative. If the adapter does not end on a recognized Facebook permalink, store an explicit uncaptured state and let the user save a validated Facebook Post URL.
- Metric reads are explicit user actions through the matching configured Account Window. Missing values stay null; failed reads append status/error but do not replace the latest successful values.
- Existing History Compare Data stays available and keeps its current request and save behavior.
- Plan Data interface strings and its navigation tab are always English, independent of the saved application locale. Do not show a language selector on this page.
- Editable plan names, post content, account/group names, URLs and identifiers are user/data values and are never translated or rewritten.

### Data and API

- SQLite runtime tables: `publish_plans`, `publish_plan_versions`, `publish_results`, `publish_metric_snapshots`.
- MySQL durable tables: `PublishPlan`, `PublishPlanVersion`, `PublishResult`, `PublishMetricSnapshot`.
- Read plans: `GET /publish-plans`; read one plan and its versions/results/metric history: `GET /publish-plans/:planId`.
- Save a validated post URL: `POST /publish-results/:publicationId/post-url`.
- Explicitly fetch metrics: `POST /publish-results/:publicationId/fetch-metrics`.

### Modification limits

- Do not rewrite or delete immutable versions, publication rows or metric snapshots through Draft/History cleanup.
- Never infer old History-to-plan relationships by matching title, account name or message text. Legacy Drafts receive a plan/version baseline, but old publications remain unlinked unless there is an exact stored reference.
- Never report the target Group URL as a Facebook Post permalink.
- Do not expose credentials, cookies, tokens, Profile paths or internal account-window state in snapshots or API output.

### Validation

- Syntax-check all changed JavaScript files.
- Verify MySQL create/load/sync preserves every plan table across application startup and normal publishing-work synchronization.
- Verify new Draft creates plan/version 1; content edits append a version; unchanged saves do not; soft delete archives the plan without removing versions or publications.
- Verify publishing from selected saved content carries the plan/version through immediate and scheduled routes; multi-Group work creates one result per attempted Group and stores stable account IDs.
- Verify malformed/non-Facebook links are rejected, blank links remain uncaptured, explicit metric fetch requires a link and matching configured Account Window, and a failed fetch preserves the latest successful metric values.
- Verify plan records remain readable after Draft and History deletion/clear and the History Compare Data route remains unchanged.
- Verify the Plan Data page remains English with saved application locales en/ms/zh; its Draft entry label remains compatible with the existing application locale, and saved-plan list and no-publication/empty/error states render.
- Keep `planPublishText` locale-aware for other callers such as the Drafts entry button; Plan Data page rendering must use the English-only `planPublishPageText`.
- Live Facebook permalink recognition and metric selectors require a real Post URL and Account Window; do not claim live behavior was verified without it.

## [RULE: ui.accounts-setup-modal]

### Purpose

Present the existing Account Setup login surface as a modal when it is embedded inside the TikTok settings Facebook tab, opened from the Account List toolbar, while keeping the standalone `accounts_setup.html` compatibility route inline.

### Corresponding files

- `public/partials/accounts-setup.html`
- `public/js/accounts-setup.js`
- `public/css/accounts-setup.css`
- `public/css/tiktok-settings.css`

### Must preserve

- The existing single-account and multi-account forms, field IDs, validation, credential clearing and success/error feedback.
- The existing Account Setup APIs, Account Window opening, account-only Check task, manual Facebook verification handling, task widgets, Group preview, pagination, search and account actions.
- The existing `accountSetupSurface` mount/reuse behavior and direct `accounts_setup.html` route.
- Escape and backdrop close behavior for the new modal without closing or cancelling persistent Account Setup task widgets.

### Modification limits

- The Add account action is an entry-point and presentation change only; do not change request payloads, routes, persistence, account ownership, credentials or Facebook automation.
- Do not render saved passwords, 2FA secrets, cookies, proxy credentials or user-agent values in the Account List.
- Keep the modal scoped to the embedded TikTok Facebook panel. The standalone Account Setup page must remain usable without opening a modal.

### Validation

- Run `node --check public/js/accounts-setup.js` and the focused TikTok settings test plus the full Node test suite.
- In the local browser, verify the Facebook tab shows Account List with `Add account`, clicking it opens the existing Account Login/Multi-Account Login surface, backdrop/Escape/close actions work, and no credential is entered.
- Verify standalone `accounts_setup.html` still shows the Account Setup surface inline and the account list remains visible.

## [RULE: ui.accounts-setup]

### Purpose
Provide the English-only Account Setup page for adding one account or up to five accounts, then reviewing saved accounts and their linked Groups.

### Corresponding files
- `public/accounts_setup.html`
- `public/partials/accounts-setup.html`
- `public/js/accounts-setup.js`
- `public/css/accounts-setup.css`
- `public/partials/sidebar.html`
- `public/tiktok-settings.html`, `public/partials/tiktok-post.html`, `public/js/tiktok-post.js`, `public/css/accounts.css`

### Must preserve
- Account Login requires both FB Account and FB Password; there is no passwordless login mode.
- Multi-Account Login supports a maximum of five rows and rejects partially filled rows. Save account records sequentially to retain unique IDs, then open a separate Account Window for every saved account and start all account-only Check tasks concurrently. One account's open/login/check failure must not cancel other accounts' tasks. Stop saving later rows after a save error, but still check accounts already saved. Clear each saved row's credentials from the form.
- Re-import may run at the same time for different accounts in their separate Account Windows. Prevent a second active Re-import for the same account. Render each task as its own compact, non-expandable progress card; do not open a separate window when the card is clicked. Keep each card within the viewport width with no horizontal scrollbar. Never combine multiple Re-imports into one aggregate progress card. Preserve the same-window account queue for any other operation.
- Every active Account Setup task exposes a `Stop` action that calls the existing `POST /tasks/:id/cancel` route. A batch Stop cancels every started check and prevents checks from starting after an in-flight Account Window open completes; saved accounts and open Account Windows remain intact. Show `Close` after the task reaches a terminal state. Each active Re-import card has its own Stop action.
- Adding one new account through Account Login opens its assigned Account Window and starts one account-only Check task. The existing Check flow may attempt one login with the saved password only when that window is on Facebook's login page; missing credentials, failed automatic login, human challenge, checkpoint and 2FA pause for user action and Done. Account restrictions and unavailable windows remain failures. Editing an existing account does not trigger login or checking.
- Account Check updates the account's primary display name to the complete Facebook profile name, and the Check task supports minimising to a top-right progress button and restoring the same task. Both task widgets remain mounted during in-app route changes.
- When Facebook requires manual login, human verification, identity confirmation or 2FA during Check, pause the same task and keep its Account Window reserved. The user completes the step in that separate Window and clicks Done; Check revalidates the page and resumes from Facebook home. Batch checks show one Done action per paused account.
- Account Setup mounts its handlers and refreshes account/group/window previews when re-entered through shared-shell navigation, without duplicate document listeners or state subscriptions. Active account task polling and persistent widgets continue across routes.
- Treat `name` and `fbName` as one Facebook profile name in account-list and Account Window displays; show the name once and keep the login email as separate account detail.
- Re-import calls the existing `POST /accounts/check-name` Groups mode so account verification and Groups checking remain under the existing Facebook/manual checkpoint boundaries.
- Open Account calls the existing Account Window open route and does not create a second browser/session path.
- The account list does not render password, 2FA secret, cookie, proxy credentials or user-agent values.
- Group counts are read-only previews of existing account-to-Group links.
- The Account List page-size selector offers 10, 50, 100 and All; it defaults to 10, sits before Search, resets to page 1 when changed, and pagination/counts follow the filtered result set.
- The same Account Setup surface is embedded in the TikTok Post settings Facebook tab and uses the same APIs, controller and task widgets. The direct `accounts_setup.html` page remains a compatibility entry point.
- Account List action menus must remain fully visible above the table viewport when there is insufficient space below the clicked row; keep horizontal table scrolling available on narrow screens.

### API and data
- Read: `GET /accounts`, `GET /groups`, `GET /account-windows`.
- Write: `POST /accounts` (returns the new `accountId`), `POST /accounts/update`, `POST /accounts/delete`, `POST /accounts/check-name`, `POST /account-windows/open`.
- Optional Account Setup metadata is stored by the existing account persistence path; normal `GET /accounts` output exposes notes only.
- Do not change publishing routes, task ownership, Account Window profile isolation or Facebook checkpoint/2FA manual handling.

### Validation
- Run syntax checks for `server.js` and `public/js/accounts-setup.js`.
- Verify the page and sidebar through the web fallback at `accounts_setup.html`.
- Verify the Electron startup entry remains `/content-library.html`; the Account Setup page must be reachable through the shared sidebar after navigation.
- Verify a newly added single account opens its Account Window and starts `mode: account`; verify editing does not trigger login/check. Verify Multi-Account Login opens distinct Account Windows and starts all saved account checks before polling their results; one failed account must not stop the others, and a save error must leave later rows available.
- Verify Re-import starts concurrently for two different accounts, renders a separate compact card per task without click-to-expand behavior or horizontal overflow, refuses a duplicate Re-import for the same account, and serializes a different Check mode on the same Account Window.
- Verify the task minus button minimises, the top-right progress button restores the active result/progress, and the widget survives shell route changes.
- Verify Stop cancels an active single check, stops all active checks in a batch, prevents a check from starting after Stop during Account Window opening, and changes to Close after cancellation completes. Verify an active Re-import card stops only its own task.
- Verify Advanced toggle, tab switching, five-row validation, Group preview, Re-import request, Open Account request and list rendering without entering real credentials.
- Verify the same Account Setup controls render and remain functional inside the TikTok settings Facebook tab, without nested forms or duplicate document listeners; do not enter real credentials.
- Verify the Account List More menu opens completely above the table frame when opened from a lower row and is not clipped by the table scroll container; do not trigger account actions during this check.
- Verify each page-size option, All with filtered and unfiltered accounts, page-number count and page reset on selection.

## [RULE: accounts.setup-persistence]

### Purpose
Persist optional Account Setup metadata through the existing account endpoints while keeping sensitive fields out of normal account list responses.

### Must preserve
- Existing email/phone validation, duplicate detection, password update behavior and Account Window configuration generation remain unchanged.
- A successful `POST /accounts` response may include the newly created non-secret `accountId` so Account Setup can open and check exactly that account; no credential fields are returned.
- Keep prior checked account names in internal `nameAliases` metadata for legacy History matching; do not include this metadata in the `GET /accounts` response.
- When both name fields exist, render one canonical visible name using `fbName` first and `name` as fallback; do not render an additional Facebook-name line.
- Values are bounded strings and are never logged or returned by `GET /accounts`, except for the non-secret `notes` value.
- No new credential collection, Facebook bypass or automatic checkpoint/2FA handling is introduced.


### Validation
- Run `node --check server.js`.
- Confirm `GET /accounts` returns identifiers, display fields and notes only, with no password, cookie, 2FA, proxy or user-agent fields.

## [RULE: schedule.card-title]

### 对应代码

- File: `public/js/schedule-post.js`, `public/js/drafts.js`, `public/js/publisher-ui.js`, `public/js/drafts-page.js`
- Function: `scheduleCardTitle`, `scheduleNotificationTitle`, `schedCard`, `openScheduledSchedule`, `retrySchedule`, `openRetryModal`, `openRescheduleModal`, `buildCurrentDraftPayload`, `applyGeneralContent`, `loadDraftsPage`
- Model: Schedule snapshot `name`, `id`, `sourceDraftId`

### 功能用途

Show the saved Content Library Draft title on Schedule cards and calendar chips, and preserve that title/source ID in newly created Schedule snapshots.

### 必须保留

- Resolve a linked Draft using Schedule `draftId`, snapshot `sourceDraftId`, or snapshot `id` in that order.
- Prefer the linked Draft's saved `name`; use the immutable snapshot `name` if its source Draft is unavailable.
- For TikTok quick-upload schedules, use the snapshot `name` directly and expose the Pending-only title/caption editor; do not substitute the generated title with the caption text.
- Do not use the Group message or Marketplace description as a card title when a saved Draft title exists.
- Treat saved Draft titles as user-authored content and display them verbatim; do not translate the title while resolving the application locale.
- Continue to show the actual message/description separately in the read-only Schedule detail view.

### 修改限制

- Do not rewrite persisted Schedule rows or alter the saved publish message, media, groups, account or listing fields to correct a display title.
- A hand-authored Publisher post without a selected saved Draft may continue using its existing generated title.

### 修改后检查

- Run syntax checks for `public/js/drafts.js`, `public/js/publisher-ui.js` and `public/js/schedule-post.js`.
- Verify a Schedule whose snapshot source ID links to a Draft shows the Draft name on the board and calendar while the detail view keeps the message separate.
- Verify a newly scheduled selected Draft carries its title and source ID in the snapshot.


## [RULE: schedule.running-card-progress]

### 对应代码

- File: `server.js`, `public/js/schedule-post.js`
- Function: `updateFacebookPostStageProgress`, `withFacebookPostStageProgress`, `scheduleRunningLabel`, `schedCard`
- Route: `GET /schedules`

### 功能用途

在 Schedule 的 Running card 上显示 Facebook 发布当前阶段，而不是只显示笼统的 `In progress`。

### 必须保留

- Facebook 的 `upload-video`、`caption`、`post` callbacks 必须分别显示为 `In progress - upload video`、`In progress - caption`、`In progress - post`。
- `/schedules` runtime 必须传递当前 task message；没有已知阶段时继续显示通用 `In progress`。
- TikTok、Marketplace、等待、暂停、失败和停止状态不得被 Facebook 阶段文字覆盖。
- 阶段文字只能来自固定 allowlist，并在前端 escape 后显示。

### 修改限制

不得改变 task status、queue、cancel/stop、pause/resume 或 Schedule persistence；不得把用户 caption 或 error text 直接作为状态标签。

### 修改后检查

- `node --check server.js`。
- `node --check public/js/schedule-post.js`。
- `node --test tests/schedule-calendar.test.js`。
- Full `node --test tests/*.test.js` suite.

## [RULE: report.records]

### Purpose

Render the Reports page's persisted History records as scannable visual cards and provide a read-only detail view similar to History.

### Corresponding code

- `public/js/report.js`: `reportRenderRecords`, `reportOpenRecord`, `reportCloseRecord`
- `public/partials/report.html`: `reportRecords`, `reportRecordModal`
- `public/css/report.css`: report record cards and modal layout

### Must preserve

- Read only the existing `GET /history` data already loaded by Reports; do not add a new API, database write or Facebook action.
- Use the first persisted `images` item as the card thumbnail when available; show a neutral placeholder when media is absent or unavailable.
- Group same-task retry attempts using the existing History signature and 15-minute retry window; show one primary card with `Log · N attempts` and preserve each attempt in the read-only detail view.
- Do not show the Wait value or a separate Source field in the Report record detail; the card may keep the compact source label such as Schedule Auto.
- Escape account names, titles, targets, messages, errors and media paths before inserting HTML.
- Clicking or keyboard-activating a record opens its read-only detail modal; closing it must return to the same filtered report.
- Existing account, period, publish-type filters, summary charts and History page behavior remain unchanged.

### Validation

- Run `node --check public/js/report.js` and `node --test tests/report-record-view.test.js`.
- Verify records with images, records without images, failed records, grouped failed retries, long titles/messages, keyboard Enter/Space activation, modal close/Escape and narrow layout; confirm Wait and Source are absent from the detail view.
- Confirm the report still reads only `GET /accounts` and `GET /history`; no values are persisted by this UI.

## [RULE: marketplace.insights]

### Purpose

Provide an English-only, read-only Marketplace Insights comparison page. After the user selects one or more saved accounts and a 7, 14 or 30 day period, read the visible Marketplace Insights values for listing clicks, listing saves, listing shares and Marketplace followers.

### Corresponding code

- `server.js`: `GET /marketplace-insights/status`, `POST /marketplace-insights/fetch`
- `public/marketplace-insights.html`, `public/partials/marketplace-insights.html`, `public/js/marketplace-insights.js`, `public/css/marketplace-insights.css`
- `public/js/navigation.js`, `public/js/shell-router.js`
- Account Window access through `accountWindowManager.acquire/release`

### Must preserve

- The page provides explicit single or multi-account selection and supports only 7, 14 and 30 day periods. No Facebook read starts until the user presses Fetch.
- The Fetch button stays disabled until the feature status endpoint confirms that the currently running server has loaded this feature.
- Each selected ID must resolve to a saved account with an enabled, valid Account Window. Each fetch acquires that account's task lock, creates a new page in that same persistent context and navigates to `https://www.facebook.com/marketplace/you/insights`.
- Wait up to 15 seconds for the visible date range or one of the four metric labels before classifying the Insights page as unavailable; `domcontentloaded` alone does not prove that the page finished rendering.
- Keep the Account Window's existing primary page intact. Do not borrow another account, open the legacy global browser, run the language checker, attempt login or bypass a checkpoint/identity step. Leave the Insights tab available in the selected account's browser window after reading.
- Read only the four visible Insights values and selected date period. A value that cannot be read remains `null`/unavailable, never a guessed zero. Report per-account errors without failing other selected accounts.
- Facebook's date-period trigger may be a text-bearing element without a `button`/`role=button`; locate the visible period text as a fallback. The 7-day view may use Facebook's shown default if the trigger is absent, while 14/30 day reads require a visible period control and selected option.
- Render the response into a comparison table, four per-account visual comparisons and aggregate cards. All results are transient in the current request/page memory; do not write to MySQL, SQLite, JSON, localStorage, or History.
- Provide an `Export PDF` action after results are available. It uses the browser's local print dialog and print CSS: keep the period, update time, KPI cards, four comparison panels and the full table; hide the account selector, sidebar, navigation tabs and export button; repeat the table header on later pages. The user saves the browser print output as PDF.
- Print progress bars must retain their track and fill colors when Chrome's `Background graphics` option is unchecked by using print color adjustment and explicit print dimensions/colors.
- In print output with many accounts, each comparison card must remain intact and `Account results` must start on a fresh page so chart rows cannot overlap the table.
- Treat observed zero values as real data in both charts and PDF output. Show `Not available` only when every selected account has no numeric value for that metric.
- Sort each comparison chart independently from the highest observed metric to the lowest, with unavailable values last. Sort the Account results table by the sum of its available metrics descending, then observed metric count and account name for stable ties.
- The interface is English only. Saved account names and IDs are data and must be HTML-escaped.
- All current navigation tabs, shared-shell lifecycle, History, standard Insights, Compare Data and Plan Data behavior remain intact.

### Modification limits

- Do not publish, message, react, comment, edit Marketplace listings, or trigger any unrelated Facebook action.
- Do not persist metric values, account selection or Facebook page content. Do not return credentials, cookies, tokens, profile paths or raw DOM snapshots.
- A successful page navigation alone is not a successful metric read. Use `fetched` only when at least one of the four metrics was parsed; show missing metrics as unavailable.
- Facebook selectors and labels may change. If the requested metric labels/value pair or period option is not identified, report unavailable and preserve that state visibly.

### Validation

- Run `node --check server.js`, `node --check public/js/navigation.js`, `node --check public/js/shell-router.js` and `node --check public/js/marketplace-insights.js`.
- Verify invalid days and empty or over-500 account selections are rejected, account IDs are resolved against saved accounts, each account uses its own persistent context and primary page is unchanged.
- Verify single/multi selection, all/clear, each supported date period, loading/login/checkpoint/busy/partial/unavailable states, table values and account-comparison charts; missing values remain blank/dash and no database write occurs.
- Real Facebook period controls and metric DOM read-back require an authorized live Account Window; syntax, mock and local HTTP checks do not prove live selectors.

## [RULE: publish.social-window]

### Purpose

Manage one visible persistent Profile Window for each configured TikTok or Threads account. The browser is `chromium` by default; the active TikTok Social Post uses a dedicated persistent profile with the shared Playwright launch setup.

### Must preserve

- Only `tiktok` and `threads` official HTTPS hosts are accepted.
- Each profile path is relative to the worker and unique to its platform account.
- Browser access is visible and persistent; a configured profile may use `chromium` or a dedicated `chrome` executable. The dedicated Chrome profile is separate from the user's current Chrome session, and passwords, OTPs, CAPTCHA values, tokens, cookies or profile contents are never copied into config or the API response.
- A busy profile cannot be borrowed by another task, and checkpoint or identity verification remains a manual user action.
- The legacy `tiktok-main` Chromium profile remains available as a backup; `tiktok-chrome` is the active dedicated TikTok Profile Window.
- The active TikTok Chromium launch keeps the same `--disable-blink-features=AutomationControlled` argument used by Facebook Account Windows, but its start URL remains TikTok and it never navigates to Facebook or enters credentials.
- Opening `tiktok-chrome` must launch its configured persistent Chrome profile in a separate visible window; it must not attach to, reuse or navigate the user's current Chrome tabs.

### Validation

- Run `node --check src/social-window-manager.js` and `node --test tests/social-publishing.test.js`.
- Validate invalid host/path and profile-lock responses without opening a real account.

## [RULE: publish.social]

### Purpose

Run the new Social Post flow for one uploaded video or an ordered set of uploaded photos through the TikTok Profile Window, ending after clicking TikTok's `Post` button. The Threads worker path remains available for existing backend callers.

### Must preserve

- Accept only uploaded image/video files inside the worker `uploads` directory; reject mixed media, allow one video or up to ten photos.
- Pass the complete ordered media list to Playwright so a photo set can use the platform's carousel/slideshow input.
- Check login/readiness before file upload; never fill passwords, OTPs, CAPTCHA or security verification.
- Return `posted` only after the final TikTok action is followed by navigation to `https://www.tiktok.com/tiktokstudio/content`. If that navigation is not observed within the confirmation timeout, return an unconfirmed result instead of reporting success. Other backend callers may still return `test-filled`, `checkpoint`, `failed` or `unknown`.
- Persist each platform result in the Schedule snapshot so a successful platform is skipped on Resume and a checkpoint remains recoverable.
- TikTok must reuse an already-open TikTok Studio upload page, or navigate there only when the current page is elsewhere; then clear the generated Description, fill the caption, scroll to the page bottom, apply the schedule's TikTok check settings, find the exact visible `Post` button, click it, click the exact visible `Post now` whenever the confirmation modal appears (even if the earlier checks were ready), verify navigation to `/tiktokstudio/content` and then end the worker.
- TikTok Studio may keep `input[type="file"]` hidden behind `Select video`; use the attached file input for `setInputFiles`, and only click a visible `Select video` text/container when no input is mounted.
- The TikTok blue upload dropzone may open a native `filechooser` instead of mounting an input; wait for that event and call `setFiles(mediaPaths)` before falling back to a newly attached input.
- Wait for TikTok Studio's upload control to finish asynchronous rendering after navigation before reporting that the media upload area is missing.
- Keep a two-second cooldown after each TikTok page stage before continuing to the next stage. Do not add Exit modal handling or mode selection to the direct TikTok flow. Social Post's separate calendar tab may create existing Schedule rows, but the worker flow itself remains unchanged.
- Treat navigation to `/tiktokstudio/content` as the minimum publish confirmation. The `Video published` toast is additional evidence when visible, but its absence alone must not turn a confirmed content-page navigation into a failure.
- If `skipContentCheckLite` is enabled, wait only for `Music copyright check`; otherwise wait for both checks up to the snapshotted `contentCheckWaitSec`. When the limit expires, click the exact visible `Post` button, wait for TikTok's `Continue to post?` confirmation, click its exact visible `Post now` button and end. If a required status, `Post` button or `Post now` confirmation button is missing, fail clearly without clicking an unverified control.
- Keep API-based n8n publishing as a separate path; do not process the same Schedule through both paths.
- Every shared-platform worker stage and long wait must check task cancellation before and after awaiting browser work. Explicit
  Stop must not enter another platform stage or click a publish control after cancellation, and future platform workers must
  reuse this same `control`/registered-page boundary.

### Validation

- Run `node --check server.js`, `node --check src/social-publisher.js` and `node --test tests/social-publishing.test.js`.
- Real TikTok/Threads selectors, multi-photo carousel behavior, publish navigation/toast timing and account checkpoint behavior require an authorized visible profile and are not proven by static tests.

## [RULE: publish.social.tiktok-upload-recovery]

### 对应代码

- File: `src/social-publisher.js`
- Function: `recoverStaleTikTokUploadPage`, `waitForTikTokUploadControl`
- Worker path: TikTok scheduled/social publish

### 功能用途

Recover the existing TikTok Studio upload page when a previous Post leaves the same upload URL open but its media upload control is no longer mounted. This prevents a Schedule from remaining In progress while the visible Profile Window appears inactive and then failing after the upload-control wait.

### 必须保留

- Reuse an already-open upload page when its file input or visible TikTok upload control is present, including aria-labelled controls.
- Reload only when the upload URL is still open and the upload control does not appear within the short readiness window.
- Keep the existing navigation, login/checkpoint, media validation, caption, copyright checks, exact visible Post controls and Schedule result handling unchanged.
- If reload is unavailable or reload does not recover the page, let the existing upload error remain visible; do not silently report success.

### 修改限制

- Do not change this recovery path unless the TikTok Profile Window upload lifecycle requires it.
- Do not reload a non-TikTok page or add a second Profile Window, tab, credential flow, result poll or scheduler path.

### 修改后检查

- Run `node --check src/social-publisher.js` and `node --test tests/social-publishing.test.js`.
- Verify both the active upload-page reuse case and the stale upload-page reload regression case.
- Real TikTok DOM readiness and publication still require an authorized visible Profile Window.

## [RULE: publish.social.tiktok-checks]

### Purpose

Apply the TikTok Post check policy without changing the existing login, checkpoint, visible-button and manual verification boundaries.

### Must preserve

- `Music copyright check` is always required and must be detected as `No issues found.` before a normal Post click.
- When `skipContentCheckLite` is true, `Content check lite` may still be checking or absent; Music readiness is sufficient.
- When skip is false, both checks must be ready before the configured wait limit. A timeout uses the existing visible `Post` then exact visible `Post now` confirmation flow.
- Required check statuses may mount asynchronously after upload, so missing status is polled until the configured wait limit; a still-missing required status or confirmation control fails closed, and no arbitrary or hidden button may be clicked.
- Existing callers without TikTok options keep the three-minute / both-check default.

### Validation

- Run `node --check src/social-publisher.js` and `node --test tests/social-publishing.test.js`.
- Use mocked check states for skip, normal readiness and timeout; live TikTok timing still requires a user-authorized Profile Window.

## [RULE: ui.social-publisher]

### Purpose

Provide the shared-shell Social Post page for selecting a saved social Draft, editing its caption, starting the direct TikTok flow and managing Social Post schedules from a separate calendar tab.

### Must preserve

- Use the existing `/drafts`, `/social-windows` and `/schedules` routes; do not collect credentials or API tokens.
- Load the shared `state-stream.js` before the Social Post page script so `/state-stream` schedule broadcasts refresh the visible board without a manual page reload.
- Keep TikTok bound to `tiktok-chrome`; this key launches the dedicated Chrome Profile Window. The legacy `tiktok-main` Chromium window remains available as a backup. Threads is temporarily hidden from this UI but its backend configuration remains intact.
- Submit starts immediately and reports task start; the worker enters the caption, scrolls to the page bottom, clicks TikTok Studio's exact visible `Post` button and ends. The UI must not claim that Post was clicked before the worker result is available.
- The Schedule tab must show a large month calendar whose cells only summarize the number/status of Social schedules; full schedule details belong below the calendar for the selected day.
- Each non-empty Social calendar date must show a circular date number and solid status bars for Pending (blue), Finished (green) and Failed/Stopped (red); bar widths are relative to that day's largest represented count, and Running is not folded into Pending.
- Selected-day details must reuse the Scheduled page board structure and classes for `PENDING`, `RUNNING`, `FINISHED`, `FAILED` and `STOPPED` sections; this is presentation-only and must preserve existing schedule status/data semantics. Empty `FAILED` and `STOPPED` sections remain hidden like the Scheduled page.
- Social `FAILED` and `STOPPED` recovery sections must keep the Scheduled page's responsive card density: six columns on desktop, two below 960px and one below 560px.
- Social Running keeps the shared two-column card grid. A task that is opening the Social Profile Window or waiting for TikTok's required copyright check remains in Running but must show the specific phase instead of a generic active label.
- The Social Post shell must include the shared modal slot so Change time can use the existing schedule modal. Expand/Collapse must re-render the Social selected-day board immediately while preserving the shared section state.
- Each selected-day schedule card must reuse the Scheduled page card pattern and behavior with media thumbnail, date/time, Social/TikTok metadata, status, countdown and the existing Change time, Cancel, Stop, Resume, Retry and Delete actions. These actions must keep the Scheduled page confirmation, validation and recovery behavior. Card click and View must immediately open the Social Post detail modal, not the Scheduled page detail modal. Add Schedule remains Social-specific so it can keep TikTok filtering, fixed daily time and the per-schedule message override.
- Pending Social schedule cards must show a live start countdown that updates every second; the countdown is presentation-only and must disappear when the persisted status is no longer `pending`.
- Running sections only include schedules whose server status is `running`; due `pending` rows remain Pending until the scheduler atomically claims them.
- Add Schedule must use the same large modal layout, use a single content dropdown, update the left preview and right caption/details from the selected content, and use the fixed daily publish time without adding a per-item time field.
- Add Schedule's message must be editable for the new schedule only. The submitted message is stored in that schedule snapshot and must not update the source Social Draft in Content Library.
- Add Schedule and schedule Details must show the complete message without an internal message scroll; the editable Add Schedule textarea grows with its text and the modal itself remains the overflow boundary.
- The Schedule tab must persist one validated daily `HH:MM` publish time through the existing server settings file. Add Schedule selects saved social Drafts for the selected date and creates existing `/schedules` rows using that fixed time; it must not collect a per-item time.
- TikTok is the default Social platform for drafts without an explicit platform target, and the default Social Post binding is `tiktok-chrome`; explicitly stored non-TikTok targets remain unchanged for backend compatibility.
- A saved Social Draft without `platforms` must be normalized to TikTok before `/schedules` validation, not only while serializing the final snapshot; otherwise the route must not return `Select at least one social platform` for the calendar picker.
- One selected Draft creates one Schedule row and remains serialized by its configured social Profile Window queue; different social platform/profile queues may run concurrently.
- Explain manual login/checkpoint handling and keep the same Schedule board task controls available in Social Post while preserving History/Timeline as existing shared views.
- Social Post must show recent TikTok execution logs and publish history by reusing `/schedules`, `/history` and persisted `socialResults`; it must not create a second history store.

### Validation

- Run `node --check server.js`, `node --check public/js/social-publisher.js` and `node --check public/js/shell-router.js`.
- Open Social Post directly and verify schedule state changes are reflected without a manual page refresh.
- Verify a pending card shows a decreasing `Starts in` countdown and no countdown remains on Running, Finished, Failed or Stopped cards.
- Verify the page lists saved social Drafts with their complete media list, exposes the TikTok caption-and-scroll-Post flow, opens only the TikTok Profile Window, persists the fixed schedule time, creates one future selected-date Schedule row without a second history store, preserves the source Draft while storing an edited schedule message in the schedule snapshot, reuses the full Scheduled board/card structure and controls with a responsive layout and hides empty recovery sections, opens the Social detail modal immediately with playable media, and updates the Social Add Schedule preview when the single content selection changes. If today's fixed time has passed, Add Schedule must use the next future date rather than rejecting the request as a past time.

## [RULE: settings.social-schedule]

### 对应代码

- File: `server.js`, `public/js/social-publisher.js`, `public/partials/social-publisher.html`
- Function: `normalizeSocialScheduleTime`, Social Post schedule settings load/save
- Route: `GET /settings/social-schedule`, `POST /settings/social-schedule`
- Model: `data/settings.json`

### 功能用途

Persist one fixed local daily publish time for Social Post schedules created from the Social Post calendar.

### 必须保留

- The default is `09:00` when no valid setting exists.
- Accept only a strict 24-hour `HH:MM` value and return an explicit `400` error for invalid input.
- Save through the existing settings file and broadcast the existing `settings` state event.
- Do not store credentials, tokens, media or browser profile data in this setting.

### 修改后测试

- `GET` returns the default or saved time, valid `POST` persists it, and invalid `POST` is rejected without changing the previous value.

## [RULE: ui.content-library.ai-social]

### Purpose

Allow the Content Library to create a Social Draft from all selected videos in one caption job, return one separated spoken script and one Malaysian Malay caption based on the combined evidence, let the user edit both, and save only the Content Draft.

### Must preserve

- Accept all selected videos for new AI Social Content through the existing 1-to-10 media limit; photos and mixed media are rejected. The selected videos can be played in the preview and are submitted together in one caption job.
- When the AI Social modal opens without media, show only the video upload controls; keep caption and action controls hidden until a video is selected. After removal or reset, return to this upload-only state.
- The caption request must use the Publisher caption contract (`/api/ai-caption` for compatible synchronous callers or `/api/ai-caption/jobs` with status polling for long-running browser flows); browser code must never contain the n8n webhook secret.
- In Content Library, after videos are added, show the actor selector and keep generation manual; only the Generate caption button may upload all selected videos and call `/api/ai-caption`. In TikTok Add Post, hide the actor selector and Generate button, upload automatically after the selected videos are added, and call `/api/ai-caption/jobs` with `autoActor:true`, polling the returned job ID. Both flows hide the upload drop zone while selected, restore it after removal, show responsive video previews and a loading indicator, and preserve media/form state when generation fails.
- Clicking the modal backdrop must not close the modal; use the explicit close controls or Escape. The caption textbox is read-only while generation is in progress and becomes editable after success or failure.
- The Video script and Caption labels stay above two full-width stacked textboxes. Both textboxes have a 150px minimum height, grow with their content, and have no manual resize handle. During generation both are disabled and read-only; after generation they become editable again.
- The AI Social modal footer stays in normal document flow; Save Content and Cancel follow modal scrolling and must not use sticky or fixed positioning.
- If n8n returns an empty caption, times out, or returns a provider error after the video is available, keep the form usable with a safe generic Malaysian Malay caption and a normal editable status; do not show the raw `n8n did not return a caption` failure in this modal.
- Resetting or reopening the AI Social form must clear the previous media state and restore the video dropzone so a new video can be selected.
- After a video is selected, generate the caption from the single fixed Markdown template; do not show a template selector or require template metadata in the browser.
- The AI Social panel may provide `Manage template` as a navigation entry to `tiktok-settings.html`; the Content Library must not host a second template editor. The TikTok settings page owns the editable template profile, while the browser must not receive the template directory path.
- Show a `Generate caption` button only in the new AI Social creation modal; remove it when an existing social record is opened for editing. Reuse `generateSocialCaption` for the creation flow and disable the button while the request is running.
- Content Library manual generation requires one saved Actor; its selected Actor ID is sent to the server and the browser must not be trusted for the Actor contact value. TikTok Add Post may omit `actorId`; n8n performs face matching and returns an `actorMatch` summary. Save that summary with the Social Draft so the recognition result remains inspectable.
- Replace the `Create with AI` heading with a required user-entered title field; do not generate timestamp titles. Save `mode: social`, `extra.aiGenerated` and the generated `extra.script` through the existing Draft API; the caption remains the Draft `message`, while MySQL mirrors it in `AiSocialContent`. Scheduling is a separate action outside this Content Library modal.
- Reopening a new AI Social modal clears the title field; the user must enter the title text. Editing an existing record still uses that record's own title.
- Store all selected videos under `uploads/video/` and persist their relative paths in the Draft and `AiSocialContent` records.

### Validation

- Run `node --check public/js/content-library.js`.
- Verify empty media, photo input, mixed media and empty script/caption are rejected; verify a fresh Content Library modal accepts all selected videos, shows only video upload controls before selection, shows Actor options and Generate caption after selection, does not upload while selecting, and sends one job containing all selected videos when Generate is clicked. Verify TikTok Add Post has no Actor selector/Generate button and selecting multiple videos triggers exactly one upload/generation request with `autoActor:true`. Verify the drop zone hides after selection and returns after removal/reset/reopen, video previews have playback controls, both labels are above stacked full-width textboxes, both textboxes grow from 150px without resize handles, the loading indicator clears on success or failure, both textboxes are disabled/read-only during loading, the footer follows modal scrolling without sticky/fixed positioning, and an outside click leaves the modal open.
- Verify `Manage template` navigates to `tiktok-settings.html`; the TikTok settings page loads and saves the current template through `/settings/tiktok-post`, rejects invalid browser input, and leaves the existing AI caption generation flow usable.

## [RULE: ai-caption.actors]

### Purpose

Persist the Actor label and contact information used by AI Social caption generation.

### Must preserve

- MySQL `CaptionActor` is the durable source for the Actor list in local MySQL mode; Draft sync must not delete or rebuild this table.
- The browser may manage only Actor name and contact information through `/api/caption-actors`; the server validates the name and a non-empty contact value without line breaks, bounded to 2048 characters, then resolves `actorId` before calling n8n.
- The n8n request receives a request-scoped template body with the selected Actor name and contact information; new output is `Actor Name - contact` without the `WAN-` label, while the Markdown template file is never mutated by Actor selection. Caption Recipes use the combined `{{actor_contact}}` value.
- An Actor contact may be a URL, phone number or other bounded contact text. Replacement validity is determined by whether the optional placeholder or legacy `WAN-` line matched, not by whether the final body text changed.
- The reserved `unknown` Actor is initialized with the generic contact `011-1670 8816`, is returned as the first Actor row, and is protected from deletion or renaming; only its contact may be edited and it must not receive face photos.
- Actor CRUD errors must not expose database credentials, webhook secrets or template file paths.

### Validation

- Initialize the MySQL table, add/edit/delete an Actor and read the rows back.
- Reject missing/oversized names, empty/oversized or line-broken contact values, unknown Actor IDs and generation requests without an Actor.
- Verify the selected Actor name and phone number or link render without a `WAN-` prefix in the n8n request while the persisted Markdown file remains unchanged; legacy `WAN-` lines remain matchable.
- Verify the same-contact Actor case remains valid and reaches n8n instead of being reported as a missing contact value.
- Verify MySQL initialization is idempotent, `unknown` is first, its contact can be edited, attempts to rename/delete it fail, and other Actors retain their existing CRUD behavior.

## [RULE: ai-caption.face-recognition]

### Purpose

Store local Actor reference photos and use the free local OpenCV YuNet + SFace recognizer for AI Social Caption automatic Actor matching.

### Must preserve

- `CaptionActorFace` is initialized idempotently in the local MySQL database and stores only `actor_id`, a relative `actor-faces/...` path and timestamps; image bytes remain under `uploads/actor-faces/`.
- An Actor may have multiple reference images. The face management API accepts only validated PNG/JPG/WEBP image content, rejects traversal, unknown Actors and files above 8 MB, and deletes the constrained file when its row or Actor is deleted.
- The recognizer samples at most 12 video frames, chooses the largest clear face per frame, compares YuNet/SFace embeddings against all reference images, and returns a fixed `matched`, `unknown` or `error` JSON contract. A single frame meeting the configured cosine threshold makes that Actor a candidate; return `matched` when exactly one Actor is a candidate, and `unknown` when no Actor or multiple Actors qualify. Do not require a minimum matched-frame count or winner-share ratio.
- For short appearances, one sampled frame meeting the cosine threshold is sufficient only when exactly one Actor qualifies. If more than one Actor qualifies, return `unknown` to avoid assigning the wrong contact.
- Face recognition runs locally through n8n `Execute Command`; no video embedding or face image is sent to Gemini, and no secrets are embedded in workflow commands or JSON.
- The normal `start.bat` path must start n8n through `n8n/start-n8n.ps1` so the active webhook process has the restricted `n8n/temp/local-subtitles` file-access allowlist required by `Write Video For Face Recognition`; do not run this workflow against a generic n8n process.
- A matched Actor may replace the optional `{{actor_contact}}` placeholder or the legacy template `WAN-` contact line. New matched output is `Actor Name - contact information` without `WAN-`, including phone numbers. Automatic results with `actorMatch.status === 'unknown'` or an empty `actorMatch.actorName` must use only the protected `unknown` Actor contact, keeping the caption usable and never using an unrelated recognized Actor contact; if the Recipe omits the placeholder, no Actor contact block is added.
- TikTok Add Post stores the returned `actorMatch` summary in Draft `extra`; existing `AiSocialContent.metadata` mirrors the same summary through the existing Draft-to-MySQL sync. Content Library manual Actor selection remains unchanged.

### Validation

- Verify `CaptionActorFace` exists after MySQL initialization and read back multiple reference rows, face-counts, deletion and Actor cascade behavior.
- Reject non-image content, traversal names, unknown Actors and oversized images; keep database rows and files consistent after deletion.
- Verify a unique single-frame/short-appearance candidate is matched, multiple Actor candidates and no-face videos remain `unknown`, and recognizer failures return `error` and clean temporary video files.
- Verify the Gemini workflow path is `Download Video Binary → Prepare Face Match Path → Write Video For Face Recognition → Recognize Main Actor → Normalize Face Recognition → Prepare Gemini File Upload`, and that matched/unknown contact rendering and `actorMatch` response are correct; `status=unknown` or an empty Actor name must contain the protected `unknown` contact.

## [RULE: ai-caption.generation]

### Purpose

Keep long-running Gemini video caption generation reliable for browser quick upload and the Lark Base bridge without holding one client HTTP request open for the full provider execution.

### Must preserve

- Keep `POST /api/ai-caption` response compatibility for existing callers.
- Use `POST /api/ai-caption/jobs` followed by `GET /api/ai-caption/jobs/:jobId` for long-running callers; return `202` with a job ID and keep the job in the Publisher process until it succeeds or fails.
- Coalesce retries that provide the same bounded `idempotencyKey` so a lost response does not start duplicate Gemini executions during the job lifetime.
- Keep job results and errors bounded, expire completed/stale jobs, and never store secrets, media bytes or browser-profile data in job state.
- Send an effective Gemini file polling limit of at least 180 checks while retaining the configured polling interval and model fallback behavior.

### Validation

- Verify queued, running, succeeded, failed and expired job responses; verify repeated idempotency keys return the same active job; verify the synchronous endpoint still returns the existing caption shape.

## [RULE: ai-caption.webhook]

### Purpose

Validate uploaded media references and proxy caption generation from the local server to the configured n8n webhook.

### Must preserve

- Accept only existing files below the worker `uploads` directory; reject traversal, missing files, unsupported extensions and mixed photo/video input.
- Keep `N8N_CAPTION_WEBHOOK_URL` and `N8N_CAPTION_WEBHOOK_SECRET` in environment configuration only.
- `autoActor:false` keeps the existing valid-Actor requirement for Content Library; `autoActor:true` may omit `actorId`, waits for n8n without a fixed server timeout and returns an `actorMatch` summary when supplied by n8n. Long-running browser and Base callers use the short-poll job endpoints from `[RULE: ai-caption.generation]`.
- The server sends `n8nProjectRoot` and `publisherProjectRoot` from the current `BASE_DIR`; the bundled workflow prefers these runtime paths and keeps environment variables as the direct-webhook fallback. The server and `n8n/start-n8n.ps1` must create `n8n/temp/local-subtitles` before face-recognition file writes, and the launcher must replace only an n8n process listening on port `5678` before applying the current file-access allowlist.
- The bundled n8n launcher must set `N8N_ENGINE_WEBHOOK_RESPONSE_TIMEOUT` to n8n's maximum accepted positive 32-bit value `2147483647` milliseconds because Gemini caption generation can exceed the n8n Engine v2 default webhook-response window; provider/workflow errors must still remain visible.
- Return script and caption when n8n provides both; on provider failure do not delete uploaded media or change the user's form. Unknown face matches remain a successful generic-contact caption rather than an unrelated Actor contact.
- For video generation, preserve the n8n-provided concise video-related `title` alongside `script`, `caption`, `actorMatch` and tags; do not replace it with the fixed template name when it is present.

### Validation

- Check the route with an unconfigured webhook, invalid path, missing file, mixed media and a valid mocked n8n response.

## [RULE: ai-caption.tags]

### Purpose

Maintain the approved upper-tag dictionary used by AI Social caption generation.

### Must preserve

- MySQL `CaptionTag` is the durable source for the tag dictionary; Draft synchronization must not delete or rebuild this table.
- The browser may add, edit and delete normalized hashtag values through `/api/caption-tags`; duplicate tag values are allowed as separate records, while the server still rejects empty, multiline and unsupported tag values.
- The server sends the dictionary to n8n; generation must include every applicable dictionary tag supported by the video transcript/OCR/visual evidence, without a fixed count cap. After n8n selects dictionary tags, the server must expand each selected tag through its complete `CaptionTagTree` parent chain before returning `tags` or the final caption. Only the template `{{tags}}` block may be changed by selected or inherited tags.
- The three literal hashtags at the bottom of `rh-motor-sales.md` remain fixed and must not be replaced or deduplicated with dictionary tags.

### Validation

- Initialize the MySQL table, add/delete a tag and read the rows back.
- Reject empty, multiline, oversized and punctuation-containing tags.
- Verify the workflow includes every returned dictionary tag supported by transcript/OCR evidence, has no fixed count cap, and leaves the three bottom fixed hashtags unchanged.
- Verify a selected child tag returns its parent, grandparent and every other available ancestor in root-to-child order, without duplicate hashtags; verify the final caption tag block matches the expanded `tags` response.

## [RULE: ai-caption.tag-connections]

### Purpose

Legacy compatibility only for the previous undirected relation API. The production TikTok Tags page no longer creates or reads these many-to-many relations; its visible relationship model is the `ai-caption.tag-tree` rule below.

### Must preserve

- Keep the old table/API only for compatibility with existing data and callers; do not add new UI behavior that depends on it.
- The legacy POST endpoint must reject new undirected relations with HTTP 410; new production relations must use `CaptionTagTree`.
- Deleting a tag may cascade only its relations; it must not delete or rewrite other tag values.
- Keep `/api/caption-tags` compatible and expose relations through the separate `/api/caption-tag-connections` endpoints.
- Keep the TikTok Settings Tags bubble appearance, page background, add/delete/filter behavior and fixed hashtags unchanged.
- The production Tags page must use the ordered one-parent tree described below.

### Validation

- Initialize the join table, connect two existing tags, reject self/missing IDs, ignore duplicate pairs and delete a relation without deleting either tag.
- Verify the legacy API remains compatible without being used by the production Tags UI.
- Verify the caption workflow still receives the flat approved tag dictionary and the fixed hashtags remain unchanged.

## [RULE: ai-caption.tag-tree]

### Purpose

Manage the production TikTok Tags page as a simple one-to-many hierarchy while keeping the existing light Settings background and tag bubble appearance.

### Must preserve

- `CaptionTagTree.tag_id` is unique, so each tag record has at most one `parent_id`; duplicate `CaptionTag` values are allowed as separate tag records and can therefore appear as separate bubbles. Each parent may have many children.
- Visible sibling order is alphabetical by tag name, using natural numeric comparison; `sort_order` is still normalized and persisted for compatibility. Dragging to the target's left side makes the dragged tag a sibling; dragging to the right side makes it a child.
- Prevent self-parenting and cycles. Moving or deleting a tag must not delete unrelated tags; deleting a parent reparents its direct children to the deleted tag's parent.
- More menu and right-click actions must support `Move to`, inline editing and deleting a bubble. `Move to` opens a modal with case-insensitive keyword search, excludes the source bubble and its descendants, and lets the user choose `sibling` or `child` before saving through the existing tree API. The delete modal may suppress later confirmations for the current page session when its checkbox is selected; a refresh resets that choice. New tags are added through the main Add tag control and can then be dragged into a child position; no Add child menu action is required. Collapse/expand state is UI state only.
- The Tags page must render one bubble per row and show `sibling`/`child` during drag-over. Keep the existing bubble colors, shape and light page background.
- Caption generation continues to receive the approved `CaptionTag` dictionary. When a generated child tag is selected, the server uses the one-parent tree to include every available ancestor from root to child in the final `tags` response and caption tag block.

### Validation

- Initialize `CaptionTagTree`, read and save ordered nodes, reject duplicate IDs, missing tags, self-parenting and cycles.
- Verify add, edit, delete, collapse/expand, right-click/More menu, Move to search/modal save, sibling drag and child drag in the browser; verify Move to excludes self/descendant targets and the delete-confirmation checkbox suppresses later modals for the current page session and resets after refresh.
- Verify a tag cannot acquire a second parent and that deleting a parent preserves and reparents its children.
- Verify generated caption output for a deep child includes all ancestors in root-to-child order, deduplicates overlapping selections and keeps the fixed bottom hashtags unchanged.

## [RULE: ai-caption.templates]

### Purpose

Load fixed caption formulas from the dedicated Markdown template directory and render them with transcript/OCR-supported variables and automatic tags.

### Must preserve

- Read only `.md` files below the bundled project path `n8n/prompts/caption-templates` or the explicit `N8N_CAPTION_TEMPLATE_DIR` override.
- Reject path traversal, absolute paths, missing files, non-files and templates larger than the configured limit.
- Keep the single server-side template ID allowlisted and never expose the template directory path. The active profile may expose the editable caption body through the TikTok settings page because that page is now the configuration authority.
- Pass the fixed template content to n8n only after server-side template ID resolution.
- Accept the single Caption Recipe with exactly one `=== CAPTION STYLE ===` section and one `=== CAPTION TEMPLATE ===` section; compile it into the existing `captionPrompt` and `templateBody` fields before n8n dispatch.
- Allow only `{{opening}}`, optional `{{tags}}` and optional `{{actor_contact}}`; require `{{opening}}`, reject unknown variables during settings save, and insert deduplicated dictionary/video-supported tags only at `{{tags}}`.
- Keep `{{opening}}` natural and evidence-supported; the generator may return 1–3 short paragraphs and must not be constrained to a fixed hook/context/value formula.
- Keep the three literal fixed hashtags `#RHMOTO`, `#rhmotoripoh` and `#rhmotortuaran` unchanged and present in every saved Recipe.
- Expose only safe template metadata and the current Google Maps URL through `GET /api/ai-caption-template`; the TikTok settings API owns the editable template profile. The legacy template endpoint may update only the Google Maps URL line and must accept only a bounded `http` or `https` URL.
- Do not send the original video binary to the AI extraction node; only the local Whisper/OCR transcript is eligible as extraction evidence.
- Preserve the existing `success`, `title`, `script` and `caption` response fields. The Actor table is initialized idempotently with the local MySQL schema and is not part of Draft synchronization.

### Validation

- Verify the template list contains only allowlisted Markdown files and does not expose absolute paths or raw file contents.
- Verify valid, missing, traversal and oversized template IDs return the expected result.
- Verify valid Caption Recipes compile into the existing prompt/template fields, unknown variables are rejected, `{{opening}}` renders, optional `{{tags}}` and `{{actor_contact}}` are omitted when absent, and the three fixed hashtags remain unchanged.
- Verify the template API does not expose the full Markdown body or template path, invalid URLs are rejected, and a saved Google Maps URL appears in the next rendered caption without changing other fixed blocks.
- Verify the n8n AI node receives text/template context only and has no credential secret in the workflow JSON.
- Verify the request-scoped Actor contact value changes only the included Actor placeholders/legacy `WAN-` line, renders the matched name and phone number or link without a `WAN-` prefix, renders only the phone/contact for the protected unknown fallback, and does not alter the fixed template file; verify the read-only handbook endpoint returns no paths or secrets.
- Verify dictionary tags are used only in the upper `{{tags}}` block and the three literal bottom hashtags remain unchanged.

## [RULE: ui.caption-tags-demo]

### Purpose

Provide a standalone visual prototype for managing connected Caption Tags without changing the production Tags page or persistence.

### Must preserve

- Keep all state local to `public/tag-management-demo.html`; do not call `/api/caption-tags`, MySQL, n8n, Facebook or any external service.
- Start with one empty bubble; the single input fills that bubble first and then adds new root bubbles.
- Normalize demo hashtags case-insensitively with one leading `#`; duplicate values must not create a second bubble.
- Keep bubble actions in the `More`/context menu: add child bubble, edit bubble and delete bubble.
- Treat a drop on the right half of a bubble as a child move and a drop on its left half as a same-level move; reject self/descendant cycles.
- Delete only the selected bubble; move its children to the deleted bubble's level and keep at least one empty bubble when the tree becomes empty.
- Keep the production TikTok Settings Tags tab, `/api/caption-tags`, MySQL `CaptionTag`, n8n workflows and fixed hashtags unchanged.

### Validation

- Check the initial empty bubble, add/filter behavior, duplicate normalization, `More` and right-click menus, child creation, edit, delete confirmation, child drag, same-level drag and cycle prevention in a browser.
- Confirm the inline script parses, the page has no external scripts or production API calls, and the existing project test suite remains unchanged and passing.

## [RULE: lark-base.pending-bridge]

### Purpose

Use the configured Lark Base `Table 3` as a secondary table-entry and status surface for the local n8n Auto Post Pending flow. This is a compatibility/synchronization layer, not a change to the active local MySQL authority.

### Must preserve

- Keep `LOCAL_DATABASE_ONLY=1`, `LOCAL_DATABASE_MYSQL=1`, existing Publisher endpoints and TikTok worker behavior authoritative.
- Keep `public/tiktok-post.html`, `public/js/tiktok-post.js`, their routes and response contracts unchanged.
- Limit the bridge to caption generation and Pending schedule creation; do not trigger a real TikTok or Facebook publish from Lark/n8n bridge code.
- Keep the configured Base/table fields, the `Publish At` schedule datetime, and the shared configurable Publisher video limit (default 300 MB for video; images remain 20 MB); handle failures through Base `Sync Status`/`Last Error`.
- Keep transient Lark Base `Processing` and `Failed` updates limited to control fields so they do not clear `Publish At`, Title, Script, Caption or Video while a long caption job is running.
- Keep the existing Base `Sync Detail` text field renamed in place as `Sync From`, plus the `Sync Before` and `Sync After` text fields. Do not add a separate `Sync Column` field. Use `TikTok`/`Facebook` as platform values, write `Auto Post` or `Lark Base` to `Sync From` according to the current writer, and write the actual changed values to Before/After with the field label only as context. Never substitute direction text such as `Schedule: Base` or `Schedule: Auto Post` for the old/new content. Do not infer the current writer from historical `Sync Origin`.
- Render the AI opening through the configured Caption Recipe before writing `Caption`, clear `quickUploadPending` after generation, and enforce one retained `Video` attachment in bridge/poll code because the current Base attachment schema cannot set single mode.
- Label Publisher request failures by operation, retry only bounded transient failures, use idempotent upload keys, and recover schedule creation by `larkBaseRecordId` before reporting failure.
- Keep credentials and webhook secrets in Windows User environment/n8n credential storage; never commit or log their values.

### Dependencies and validation

- n8n source: `n8n/scripts/lark-base-tiktok-bridge.js`, `n8n/workflows/lark-base-tiktok-ingress.json`, `n8n/workflows/lark-base-tiktok-poll.json` and `n8n/start-n8n.ps1`.
- Publisher contracts: `/upload`, `/api/ai-caption`, `/api/ai-caption/jobs`, `/api/ai-caption/jobs/:jobId`, `/settings/tiktok-post` and `/schedules`; Base attachment download/upload uses the Lark CLI/API integration.
- Use record ID and Publisher Schedule ID idempotency guards. The 30-second poll fallback remains required until Base event delivery is confirmed for the target app permissions, and it must repair a missing Base `Video` attachment for an existing linked schedule. Map Publisher `pending`/`running`/`done`/`stopped`/`failed` to Base `Pending`/`Running`/`Finished`/`Remove`/`Failed`; a cancelled or removed local schedule leaves a Base `Remove` tombstone, a Base `Remove` value deletes the matching local schedule, and changing a retained linked row back to `Pending` recreates a TikTok Pending schedule from Base content/media. A physically deleted Base row deletes its known linked local schedule, while History and publication-plan records remain separate. The lifecycle backfill adds missing `Pending` and completed quick-upload rows, and one failed candidate must not abort the remaining poll.
- Persist the last editable Base snapshot locally so a changed `Caption`, `Title` or `Publish At` cell can update only its matching Pending schedule through `/schedules/update-content` or `/schedules/reschedule`; do not refresh every row's `Synced At` on every poll.
- Reverse-sync eligible TikTok and Facebook quick-upload schedules into `Platform`, `Sync From`, `Sync Before` and `Sync After`. Base-originated TikTok and Facebook creation use the configured Publisher settings from `/settings/tiktok-post`: the selected Facebook account, its enabled Account Window and selected group IDs; an empty selected-group list preserves the Publisher's personal-profile semantics. `Auto Post` is the current system name; legacy `TikTok`/`TikTok Post` origins remain recognized for compatibility and are normalized on refresh.
- Run `node --check n8n/scripts/lark-base-tiktok-bridge.js`, parse both workflow JSON files, run `node --test n8n/workflows/lark-base-tiktok-bridge.test.mjs`, and verify Base/UI read-back without executing real TikTok publish.

## [RULE: docs.lark-project-sync]

### Purpose

Keep the canonical FB Publisher n8n system-flow report and user manual in Lark Docs synchronized with verified project behavior, so future maintenance work does not leave the operating instructions behind the code.

### Canonical artifacts

- Lark folder: `https://sjpuh3sxr622.jp.larksuite.com/drive/folder/GFBifWhtRlOHqZdeAUajx5x9pnd`
- Architecture and runtime report: `https://sjpuh3sxr622.jp.larksuite.com/docx/GPo8dqtWyouBq0xuuRhj7RsGphd`
- User manual and page simplification review: `https://sjpuh3sxr622.jp.larksuite.com/docx/T4h1dpdaMoiRraxYNNVjOLIWpwb`

### Must preserve

- Keep both canonical documents in the project folder and update them in the same maintenance task when documented behavior changes.
- Keep the documents aligned with the active runtime authority: local MySQL `fb_publisher_n8n_2`, web-only launch, external schedule dispatch, Node.js/Playwright publishing and the current n8n caption integration.
- For changes to routes, pages, database, schedule states, n8n workflow nodes, AI caption behavior, face recognition, configuration or security boundaries, update the relevant section and its diagram, then reread the Lark document to verify the result.
- Label statements as confirmed, inference, suggestion or needs confirmation. Record the inspection date for changing runtime facts and counts.
- Never copy `.env` values, passwords, API keys, webhook secrets, scheduler secrets, cookies, browser-profile contents, face embeddings or customer data into Lark Docs.
- Preserve the distinction between active runtime behavior, legacy/inactive workflow source and compatibility-only Lark Base code.

### Update procedure

1. Inspect the current source, matching `[RULE: ...]` section, runtime endpoint and relevant tests before changing the document.
2. Update the smallest affected Lark section and diagram; do not create a duplicate project report.
3. Reread the updated Lark document and check headings, whiteboards, links, facts, limitations and secret redaction.
4. Record the documentation change in `LOGBOOK.md` when the system behavior, project rule or canonical artifact changes.

### Validation and limitation

- Use the Lark document update/fetch workflow and check the returned warnings; a successful API response with a warning is not complete validation.
- Draw.io is the required diagram authoring path for newly requested system flows; the matching editable Mermaid source is also embedded in the Lark documents for review.
- This rule governs future Codex maintenance tasks but does not create a background file watcher or self-updating daemon. Changes made outside this workflow require a later maintenance pass.
