# Standalone Schedule Dispatcher

`fb-publisher-schedule-external.json` is the dispatcher for `FB_Publisher_n8n_2`.

- Target endpoint: `http://127.0.0.1:3012`
- Workflow default: inactive after import
- n8n mode: external Schedule trigger/dispatch only
- Credential: bind a dedicated `FB_Publisher_n8n_2` scheduler HTTP-header credential, using this project's `PUBLISHER_SCHEDULER_SECRET`; do not reuse the source project's credential

The source Publisher remains on port `3011`; this copy uses port `3012`. Both can run at the same time. Import this JSON as a separate workflow and keep its target URL and scheduler credential bound to this copy.
