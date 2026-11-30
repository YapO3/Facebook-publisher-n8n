# FB Publisher Desktop Mode

## Scope

Desktop Mode wraps the existing localhost Publisher control panel in an Electron window.
The Express server, SQLite database, Facebook persistent profile and Playwright publishing flow remain unchanged.

The Facebook automation browser is still required by the current publishing implementation. It may open separately for login,
checkpoint, account identity and Marketplace/Group automation. This first stage does not enable headless mode.

## Start

1. Confirm Node.js is installed.
2. Run `npm install` once if dependencies are not installed.
3. Double-click `start-desktop.vbs`, or run `npm run desktop` from a terminal.

The original `start.bat` and `start-hidden.vbs` remain available for Browser Mode.

`FB Publisher.lnk` opens Desktop Mode. `FB Publisher v2.lnk` opens Web Mode. They are separate alternatives, not two windows of
the same launch: if either mode is already running, the other mode will not start another server or browser session. Choose one
mode at a time.

Desktop Mode does not automatically open the legacy browser control page. Web Mode is the only shortcut that opens the browser
control page; account-specific Facebook windows are opened only when their configured task needs them.

## Stop

Click the page Off button or the desktop window's top-right Close button. Both use the existing `/shutdown` endpoint and wait for
the server to close its owned browser contexts before the desktop program exits.

## Configuration

- `PUBLISHER_PORT`: optional local port; defaults to `3000`.
- `PUBLISHER_NODE_PATH`: optional absolute path to `node.exe` when Node.js is not available in `PATH`.

## Current limitations

- A standalone EXE still needs a separate packaging pass because the current server runs in a child Node.js process and Playwright's Chromium installation is external to the project.
- Facebook live behavior, login state and checkpoint handling are not changed or verified by the desktop wrapper.
