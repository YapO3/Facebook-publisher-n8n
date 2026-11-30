# Advanced Tools plugin

This folder contains the application's Advanced Tools module:

- Auto Join Groups
- Motor List
- Poster Store
- Poster Generator
- Auto Register and its isolated browser-window manager

The plugin is enabled by default by `server.js`. Its `public/` directory is mounted before the core `public/` directory, so the existing page URLs, shared shell assets and API namespaces continue to work without duplicating the files. Advanced Tools is intentionally removed from the Sidebar; use the existing direct page URLs when needed.

## Reuse and restore

To use the tools, keep this folder in place and start the Publisher normally. The plugin data is intentionally kept separate:

- `data/auto-join-groups.db` is the isolated Auto Join database.
- `public/data/motor-list-local.json` and `public/data/motor-list-fallback.json` are the Motor List caches.
- Generated posters remain in the shared `uploads/posters/` directory because Poster Store is still part of the existing upload boundary.

If the module ever needs to be restored to its old layout, use `manifest.json` and the `legacyPaths` map as the move-back checklist, update the four plugin path constants in `server.js` and the Motor List path in `src/lark-base-sync.js`, then run the same syntax and test checks. Do not move `publisher.db`, `data/groups.json`, account data, Facebook profiles or unrelated uploads as part of that restore.

This is an application plugin, not a Codex plugin. It does not add credentials, browser cookies or external service configuration.
