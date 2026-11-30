# Account Windows

The Publisher can assign one independent Playwright persistent Profile and Browser Window to each saved account.

## Setup

1. Start the normal Publisher with `start.bat` or `start-hidden.vbs`.
2. Open `http://localhost:3000/account-windows.html`.
3. Click `Configure` for an account.
4. Set a unique Profile name such as `yap-rh`. The Publisher saves it under `profiles/` automatically.
5. Save, then click `Open`.
6. Complete the official Facebook login manually in that Window.

Do not use the legacy `fb-profile`, absolute paths, `..`, or the same Profile path for two accounts. The manager never reads or
saves a Facebook password.

## Runtime behavior

- A configured account task automatically opens or reuses that account's Window. This applies to publishing, Schedule/Retry,
  Account Switch, Account Check/Groups, Account Status, Group management and Auto Join.
- Publish tasks use the selected account's configured Window directly and do not block on a saved `fbName` versus current Facebook identity mismatch.
- A different account never runs through that Window or switches its session.
- Tasks for the same account remain serial; configured accounts with different Windows can run concurrently.
- Closing a Window with a running task is rejected until the task is cancelled.
- Each task receives the selected account Window explicitly; it never falls back to the legacy `fb-profile` browser.
- Profile lock, checkpoint, login-page state and missing Window identity remain visible; publish no longer stops only because the saved account name does not match the current Facebook identity.

An account without an enabled Account Window configuration cannot run Facebook automation. Configure its unique Profile and
complete the official Facebook login manually in that Window before using Group Post, Marketplace, Schedule, Retry, Check,
Status, Group management or Auto Join.

The configured Window's existing primary page is reused for each account task. The Publisher does not use the legacy global
browser as an account-task fallback. Group-management and Auto Join may create short-lived worker pages inside the selected
account's own context when the workflow needs more than the primary page; they never use another account's Profile.
