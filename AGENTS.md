# FB_Publisher_n8n_2 Standalone Schedule Post Rules

## Project purpose

This project is the standalone `FB_Publisher_n8n_2` web control panel and Node.js worker for the Schedule Post board. It publishes user-provided media and captions to Facebook and TikTok through the same retained Playwright flows and backend behavior as the source project baseline, with n8n responsible for external Schedule triggering/dispatch. Account Setup and Account Window controls are embedded in Schedule Post Settings. Simplification is limited to public entry points and unrelated bundled modules.

For this standalone copy, `[RULE: local-database.authority]` is active against `fb_publisher_n8n_3` because `LOCAL_DATABASE_ONLY=1` and `LOCAL_DATABASE_MYSQL=1`; `[RULE: schedule.external-dispatch]` is active because `PUBLISHER_SCHEDULER_MODE=external`. The source checkout `C:\xampp_8.2\htdocs\FB_Publisher_n8n` and its existing MySQL database are read-only references for this task. Do not copy its accounts, schedules, drafts, history, uploads, profiles or `.env`.

## Working directory and prototype boundary

- The authoritative working directory for every task in this project is `C:\xampp_8.2\htdocs\FB_Publisher_n8n_2`. Perform project inspection, edits, scripts, tests, runtime checks, generated-file work and change logging inside this directory.
- The default file-change boundary is this project directory and all of its descendants. Do not create, edit, delete, rename, move, overwrite or run data-changing operations against any path outside it.
- An external path may be modified only when a project file explicitly identifies that exact path and operation, and the current user request requires that external scope. A path mentioned as a source, example, legacy location, comparison target, environment value or read-only reference is not permission to modify it.
- If an external modification is not explicitly and unambiguously specified, keep the operation inside this project directory and ask for clarification before expanding the scope. External paths may still be read when the applicable project rules allow comparison or verification.
- `start.bat` is target-local: it uses `cd /d "%~dp0"`, `fb_publisher_n8n_3`, target dependencies and target runtime data. It must not resolve `.env`, `NODE_PATH`, profiles or uploads from the source checkout.
- `C:\xampp_8.2\htdocs\FB_Publisher_n8n` is the source checkout. Read it only for comparison or dependency verification; never mix its uncommitted changes into this standalone worktree.
- `C:\xampp_8.2\htdocs\FB_Publisher_local` is a separate project. Do not write, delete, rename, move, overwrite, run data-changing operations against or use its database as a substitute for this n8n project unless the user explicitly requests a comparison or migration.
- `C:\Users\User\AppData\Local\SnapPost\` is a read-only prototype and reference source. Use it only to inspect, compare, borrow or adapt UI and other reference material. Keep all project changes in the authoritative working directory and do not write, delete, rename, move, overwrite or run data-changing operations against the prototype directory.
- Treat the prototype as reference material, not as the active project checkout or runtime target. When a reference is reused, adapt the result into the project directory and verify the project copy.
- Codex folders and temporary workspaces, including `C:\Users\User\.codex\`, are not system source, runtime or deployment locations. Do not move or copy system code, n8n workflows, configuration, dependencies, user data or other runtime-required files into them, and do not configure this project to depend on files stored there. Codex may create temporary inspection artifacts only when they are not required by the running system.

## Web-only UI surface

- This n8n project is started through `start.bat` or `node --use-system-ca server.js` and is verified through its Express web URL on port `3012`; the source Publisher may concurrently use port `3011`.
- The active launch path is web-only with `PUBLISHER_LAUNCH_MODE=web`; do not add an Electron startup path.
- Account Window profile management remains a web-controlled Playwright feature and must be checked through its existing web routes.

## Confirmed technology

- Language: JavaScript (CommonJS), HTML, CSS, PowerShell, Batch and VBScript.
- Runtime: Node.js.
- Framework: Express 5.
- Browser automation: Playwright.
- Database: XAMPP MySQL `fb_publisher_n8n_3` through `mysql2`; `better-sqlite3` is an in-memory runtime compatibility layer in local MySQL mode.
- Frontend: static HTML pages with vanilla JavaScript and CSS.
- External services: Facebook through the persistent Playwright browser profile; Google Sheets CSV export for motorcycle data; optional n8n poster webhook configured through environment variables.
- There is no Laravel application, PHP code, `composer.json`, Blade view, MVC controller/model layer, migration directory or build tool confirmed in this checkout. Node tests are stored under `tests/`, but no `npm test` script is defined.

## Directory map

- `server.js`: Express routes, local runtime schema, MySQL initialization/synchronization, task queue, scheduling, history and server-side integrations.
- `src/`: Playwright browser lifecycle, Facebook publishing, Marketplace forms, group discovery, account switching, typing and configuration.
- `public/schedule-post.html`: the only Schedule Post board entry point.
- `public/tiktok-settings.html`: Schedule Post Settings and embedded Account Setup entry point.
- `public/js/`: frontend page logic and shared UI behavior.
- `public/css/`: frontend styles.
- `public/partials/`: reusable page fragments.
- `public/data/`: motorcycle data caches and JSON data.
- `data/`: core application JSON data such as accounts, groups and settings; Advanced Tools data is kept under `plugins/advanced-tools/data/`.
- `uploads/`: user-uploaded media and dealership assets.
- `fb-profile/`: persistent Playwright browser profile and Facebook login state.
- `LOGBOOK.md`: append-only record of every system change, its affected features, retained dependencies and rollback reference.
- `logs/`: runtime and launcher logs.
- `n8n/`: bundled n8n workflows, scripts, prompts, local configuration, tests and non-secret model assets used by this Publisher project.
- `fb_publisher_n8n_3`: MySQL database containing the standalone copy's durable application tables.
- `start.bat`: web launcher that injects the n8n project's isolated MySQL database and external scheduler mode.
- `stop.bat`, `stop.ps1`: scoped shutdown scripts.

## Commands

- Start normally: `start.bat`.
- Start directly for debugging: `node --use-system-ca server.js` after loading the n8n project's `.env`.
- Stop the project server: `stop.bat`.
- Test command: no `npm test` script is defined; run `node --test tests/*.test.js`.
- Build command: no project build script is currently defined; this is a static frontend served by Express.
- Useful verification: `node --check server.js`, `node --check src/<file>.js` and `node --test tests/*.test.js`.

## Data and database rules

- Use the XAMPP MySQL database `fb_publisher_n8n_3` as this project's durable database; the local SQLite handle is runtime-only in MySQL mode and is hydrated from the n8n MySQL tables.
- Keep JSON serialization/parsing behavior for drafts, schedules, history, groups and images compatible with existing frontend consumers.
- Add schema changes through the existing migration mechanism and preserve existing data.
- Do not copy source `publisher.db`, `data/*.json`, `fb-profile`, uploads or profile data. The target's ignored `data/`, `profiles/` and `uploads/` directories start clean and belong only to this copy.
- Preserve the default paths derived from the target project directory and the web-only environment overrides in `.env`.

## API and frontend rules

- Preserve existing endpoint paths, HTTP methods, response shapes and status meanings unless the user explicitly requests an API change.
- Validate request fields at the route boundary and return an explicit error response; do not silently convert a failed load into an empty successful result.
- Keep frontend error states visible and actionable where a page loads remote/local data.
- Keep SSE endpoints (`/logs-stream` and `/state-stream`) compatible with the existing clients.
- Escape user-controlled values before inserting them into HTML.

## Authentication, authorization and security

- Facebook authentication is performed by the user's own persistent Playwright profile; do not add credential scraping or store passwords in source code.
- Do not expose `.env`, API keys, webhook secrets, account credentials or browser profile data.
- Keep `requireAdminMode` on destructive history operations unless the authorization model is explicitly changed.
- Do not broaden file serving or upload paths beyond the existing project directories.
- Do not use broad `taskkill` behavior that can terminate unrelated Node.js or browser processes.
- Preserve the existing Facebook safety checks, profile ownership behavior and human-like interaction logic.
- Do not bypass Facebook checkpoints, identity verification or platform restrictions.

## Change procedure

Before changing code:

1. Read this file and `CODE_RULES.md`.
2. Find the target file, route, function and nearby `[RULE: ...]` comment.
3. Read the matching rule and inspect its callers, dependencies and data flow.
4. Make the smallest change that satisfies the user request.

After changing code:

1. Run the applicable syntax, API, UI or manual checks that are available.
2. Verify that the original input/output behavior, validation, authorization, error handling and persistence remain intact.
3. Update `CODE_RULES.md` if behavior, inputs, outputs, dependencies or limitations changed.
4. Check that every code rule ID has one matching entry in `CODE_RULES.md` and every documented rule has one code comment.

## Core behavior that must not be changed casually

- Facebook Group and Marketplace publishing through Playwright.
- Persistent Facebook profile and account switching.
- Task cancellation, per-account queueing and schedule execution.
- MySQL Draft, Schedule, Groups, Account and History persistence with the existing in-memory timeline/runtime compatibility tables.
- Group hierarchy/linking and group selection behavior.
- Poster source-image, branding and poster-store flows.
- `start.bat` web launcher and scoped shutdown behavior.

## 21. Prompt and specification delivery

When the user asks to replace, revise, merge, consolidate or optimize a Prompt,
specification, requirements document or implementation brief:

- Always provide one complete, consolidated final version.
- Do not ask the user to manually replace sections, search for insertion points or combine fragments.
- Preserve all previous requirements unless the user explicitly supersedes them.
- Integrate new clarifications into the full document and remove contradictions, duplicate requirements and obsolete wording.
- After the complete Prompt, provide a separate concise summary of what was changed or optimized.
- Clearly distinguish confirmed repository facts, proposed design decisions and items that still require review.
- If the Prompt is intended for copying, place the full copyable version in one code block and do not provide replacement-only fragments.
- Do not claim that a Prompt, feature or implementation is complete merely because the Prompt was written.

## 22. System Change Logbook

All system modifications must be recorded in the root `LOGBOOK.md`. This rule applies to code, routes, APIs, database schema or migrations, configuration, scripts, UI, assets, documentation, project rules and file moves/deletions. A change is not considered fully handed over until its Logbook entry is updated with the actual result.

### Required workflow

1. Before making a non-trivial change, append a planned entry with a unique `Change ID` such as `LB-YYYYMMDD-###`. For urgent or trivial changes, create the entry immediately after the change and clearly mark the timing.
2. Update the same entry after the change; do not create a second conflicting history entry for the same change. If the change is cancelled, blocked, partially completed or reverted, record that status and the reason.
3. Never delete or overwrite old Logbook entries. Corrections must be appended as an amendment that references the original `Change ID`.
4. Before removing a feature, search its `Feature ID` and related `Change ID`s in the Logbook. Identify shared dependencies first, then record what must be removed and what must be retained. Shared routes, tables, migrations, components, assets, helpers and configuration must not be removed merely because one feature is being removed.
5. Do not record passwords, API keys, cookies, access tokens, webhook secrets, personal identity data or browser-profile contents. Use safe references such as a file path, issue ID or redacted description.

### Required fields for every entry

- `Change ID`, date/time, author or agent and status: `Planned`, `In Progress`, `Completed`, `Blocked`, `Cancelled` or `Reverted`.
- User request or reason for the change.
- Affected `Feature ID`s, rule IDs, routes, functions, pages, tables or other scope identifiers.
- Baseline before the change: exact Git commit/tag when available; otherwise the exact dated snapshot or backup path. If neither exists, mark `Needs confirmation` and do not claim a reliable rollback point.
- Changed files/directories and a concise description of added, changed and removed behavior.
- `Keep`: functions, routes, tables, migrations, assets, configuration and dependencies that must remain for the feature or other features to work.
- `Remove`: files, behavior, dependencies or data candidates that may be removed, including any approval or dependency condition. `None` is valid.
- Data, database, API, compatibility, security and user-visible impact.
- Validation actually performed, including commands, manual checks and anything not verified.
- Rollback reference: exact commit/tag or snapshot path, restoration steps, and any irreversible-risk warning.
- Related entries, follow-up work and `Needs confirmation` items.

### Rollback and feature-removal rules

- A rollback must point to a specific recoverable version; phrases such as `restore previous version` are insufficient.
- Reverting a change must create or update a new Logbook entry that references the original entry, records the restored version and explains whether data or user-created content was preserved.
- A Logbook entry is historical evidence, not permission to delete code or data. Removal still requires the user's explicit scope and the normal project safety checks.
- If a change affects `publisher.db`, `data/`, `uploads/`, `fb-profile/` or other persistent user data, record a separate backup/restore reference and do not treat syntax or UI checks as proof that rollback is safe.

### Entry template

Use this compact structure in `LOGBOOK.md`:

```md
## LB-YYYYMMDD-### — Short change title

- Date/time:
- Author/agent:
- Status:
- Request/reason:
- Feature ID / rule IDs:
- Baseline / rollback point:
- Changed files/directories:
- Added or changed:
- Removed:
- Keep:
- Remove candidates and conditions:
- Data/API/security/user impact:
- Validation performed:
- Not verified / Needs confirmation:
- Rollback steps:
- Related entries / follow-up:
```

## 23. Strict GitHub Checkpoint Auto-Save

This rule applies to every independent user-requested code or file modification in this project, including project rules, tests, documentation and the required `LOGBOOK.md` entry. Each user request that changes files is one checkpoint. Do not wait for the end of the conversation or combine it with a later request.

### Required checkpoint procedure

Before changing files:

1. Read the applicable `AGENTS.md`, `CODE_RULES.md` and any more-specific rules.
2. Run `git status --short --branch`, record the current branch and capture the complete pre-task changed-path set, including tracked modifications and untracked files.
3. Confirm the target files are not already modified by the user or by an earlier unfinished task. If any target path overlaps the pre-task changed-path set, stop before editing and report the conflict; do not overwrite, reset, stash, stage or mix the old modification.
4. Confirm that the checkout is a Git repository with a current branch and an `origin` remote. If the repository, branch or remote is missing, do not initialize Git, add a remote, or claim that the checkpoint was saved; report the exact blocker and leave credentials to the user.

After the requested modification is complete:

1. Update `LOGBOOK.md` according to section 22, using the same change entry for the planned and final result. Related files for this one request, including the Logbook entry and any required rollback snapshot, belong to the same checkpoint.
2. Run `git status`, `git diff`, `git diff --check` and an appropriate secret/sensitive-file review. Also inspect the complete task diff with `git diff HEAD` when files are staged or when `git diff` alone does not show the intended changes.
3. Run the relevant syntax checks, tests, lint, build checks and safe manual/API/UI checks available for the changed scope. Do not treat an unrun or blocked check as passed.
4. Review the exact staged path list and reject the checkpoint if it includes `.env`, passwords, API keys, tokens, OAuth credentials, SSH private keys, database dumps, browser profiles, private data, customer data, personal documents or other sensitive files. Never stage or commit a secret merely because it was already present in the worktree.
5. Stage only the files belonging to this checkpoint by explicit path. Do not use broad staging such as `git add -A` or `git add .` when it could include unrelated changes.
6. If all required checks pass, create a new normal commit with a clear message. Never amend an earlier commit unless the user explicitly requests it.
7. If the requested change is complete but one or more checks fail, create a new `wip:` commit so the completed work remains traceable, and report each failed check and its reason. Do not label a failed check as passed.
8. Immediately after the commit, run exactly the normal push path `git push origin HEAD`. Never use `git push --force`, `--force-with-lease` or an equivalent destructive push.
9. Verify the resulting commit hash, branch, remote and post-push status. Report whether commit and push actually succeeded. If authentication, GitHub login, remote configuration, network, permissions or branch protection prevents push, report the exact Git error and do not claim that the work was saved remotely.

### Scope and safety boundaries

- Multiple related files changed for one user request are one commit; the next user-requested modification must create a new commit and a new push.
- Unrelated pre-existing modifications must remain untouched, unstaged and uncommitted.
- A failed push does not authorize force push, history rewriting, credential collection or speculative remote changes. Do not ask the user for a GitHub password, Personal Access Token, verification code or SSH private key. If manual login is required, only tell the user the local command or authentication action to perform.
- This rule does not create a background watcher or commit changes made outside the current task. It defines the checkpoint action at the end of each completed user-requested modification.
- If the checkout lacks Git metadata, a current branch or `origin`, the safe result is `Blocked: Git checkpoint unavailable`; preserve the files locally, record the limitation in `LOGBOOK.md`, and wait for the user to provide or configure the repository rather than silently creating a new repository or remote.
