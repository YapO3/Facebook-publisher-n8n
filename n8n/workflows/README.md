# Standalone Schedule Dispatcher

`fb-publisher-schedule-external.json` is the dispatcher for `FB_Publisher_n8n_2`.

- Target endpoint: `http://127.0.0.1:3012`
- Workflow default: inactive after import
- n8n mode: external Schedule trigger/dispatch only
- Credential: reuse the same scheduler HTTP-header credential as the source workflow; this project's `PUBLISHER_SCHEDULER_SECRET` must match its value

The source Publisher remains on port `3011`; this copy uses port `3012`. Both can run at the same time. Import this JSON as a separate workflow so it can be identified and adjusted independently; keep its target URL set to `3012` and reuse the existing scheduler credential.
