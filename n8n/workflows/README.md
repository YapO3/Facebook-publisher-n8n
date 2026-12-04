# Standalone Schedule Dispatcher

`fb-publisher-schedule-external.json` is the dispatcher for `FB_Publisher_n8n_2`.

- Target endpoint: `http://127.0.0.1:3011`
- Workflow default: inactive after import
- n8n mode: external Schedule trigger/dispatch only
- Credential: bind the existing scheduler HTTP-header credential in n8n; no credential value is stored here

When switching between the source Publisher and this copy, stop one Publisher, start the other, and enable only the matching dispatcher workflow. Both systems use port `3011`.
