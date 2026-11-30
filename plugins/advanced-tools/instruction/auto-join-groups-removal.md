# Auto Join Groups removal and disable guide

This feature is intentionally isolated from Facebook Publisher.

## Disable without deleting code

Set `AUTO_JOIN_GROUPS_ENABLED=false` in the local environment and restart the
server. The Auto Join Groups page and API must show a clear disabled state while
the existing Publisher Groups, Account Links, publishing, Marketplace, drafts,
schedules and history remain available.

## Remove the feature later

1. Remove the Auto Join Groups navigation entry and page files.
2. Remove only the Auto Join Groups require, helpers and route block from
   `server.js`.
3. Remove Auto Join Groups source modules (including `plugins/advanced-tools/src/auto-join-groups-export.js`) and its dedicated plugin CSS/HTML/JS files.
4. Remove `plugins/advanced-tools/data/auto-join-groups.db` if its run history is no longer needed.
5. Remove this guide after the feature has been fully removed.
6. Do not remove or rewrite `data/groups.json`, group sections, group folders,
   `publisher.db`, Publisher history, drafts, schedules, Facebook profile data,
   or existing Groups/Publisher functions.

## Verification after removal

Run the existing syntax checks and confirm that the Publisher Groups page,
Account Links, Group publishing, Marketplace publishing, schedules, drafts and
history still load and retain their original data.
