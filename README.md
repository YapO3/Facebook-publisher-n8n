# FB Publisher n8n_2 — Standalone Schedule Post

This worktree is an independent, simplified Schedule Post system. Simplified means fewer public pages and bundled modules; the retained backend, Playwright publishing flows, Account Window behavior, scheduling, history and media behavior remain aligned with the source project baseline. Its only public page entry points are:

- `http://127.0.0.1:3012/schedule-post.html`
- `http://127.0.0.1:3012/tiktok-settings.html`

The target uses MySQL database `fb_publisher_n8n_3`. It starts with no accounts, schedules, drafts, history, Facebook profiles, uploads or cookies. Only the source caption tag dictionary, tag tree and tag connections are copied by `scripts/setup-schedule-database.js`.

The two project launchers are independent. Each launcher changes into its own `%~dp0` directory, uses its own database (`fb_publisher_n8n_2` for the source and `fb_publisher_n8n_3` for this copy), and does not use the other directory's `.env`, `NODE_PATH`, profile or runtime data.

## Start

1. Copy `.env.example` to `.env` and set the scheduler secret and any existing n8n caption webhook values.
2. Install the locked dependencies with `npm ci`. `better-sqlite3` requires a compatible native build toolchain on Windows.
3. Run `start.bat` or `npm start`.
4. Open `http://127.0.0.1:3012/schedule-post.html`.
5. In Schedule Settings → Facebook, add the user's Facebook account, open its Account Window and complete login/checkpoint/2FA manually.

The bundled schedule dispatcher is `n8n/workflows/fb-publisher-schedule-external.json`. Import it into the existing n8n instance as a separate workflow and bind the same scheduler HTTP-header credential used by the source workflow. The target Publisher's `PUBLISHER_SCHEDULER_SECRET` must match that credential. This copy listens on port `3012`; the source project remains on `3011`, so both dispatchers can run concurrently against their own Publishers.

## Database setup

Run `node scripts/setup-schedule-database.js` from this directory. The script creates target tables with the current source schema and foreign keys, then copies only `CaptionTag`, `CaptionTagTree` and `CaptionTagConnection`; it refuses to use the source and target database as the same database.

## Scope

The server retains the existing Schedule, History, media upload, Account Setup, Account Window, Facebook/TikTok publishing and caption/tag APIs required by the retained page. Other legacy backend handlers remain guarded compatibility code inside the monolithic server, but their page files and navigation entries are not shipped in this copy.

Live Facebook/TikTok login and publishing are not part of static or smoke verification and must be tested separately with the newly added account.
