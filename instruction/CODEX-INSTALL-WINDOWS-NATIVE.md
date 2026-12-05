# FB Publisher n8n — Windows-native Plan A installation manual for Codex

**Last checked:** 2026-12-05 Asia/Kuala_Lumpur

This is the authoritative installation procedure for the receiving Codex. Follow the steps in order. Do not replace this plan with Linux Docker, WSL, a guessed path, a guessed credential, or an automatic dependency upgrade.

## Target architecture

The finished installation must use:

- Windows 10/11 64-bit.
- Native Windows Node.js and native Windows n8n installed through npm.
- XAMPP MySQL/MariaDB running locally on port `3306`.
- The Publisher web server on port `3011`.
- Native Windows n8n on port `5678`.
- `start.bat` and `n8n\start-n8n.ps1` as the launch path.
- Windows PowerShell `.ps1` transcription, Windows Runtime OCR and `py -3` Actor recognition.
- MySQL as the Publisher data authority.
- No old Accounts, Drafts, Schedules, Groups, History, Actors, uploads, Facebook sessions or secrets.

The current workflow calls Windows tools. n8n's `Execute Command` runs on the machine where n8n is running; with Docker it runs inside the container, not the host. Therefore this Plan A must run n8n natively on Windows. Do not use the Linux Docker n8n instance for this package.

## Official installation links

Use these links only. If a link is unavailable, stop and report it; do not substitute an untrusted download site.

- [Node.js official Windows download](https://nodejs.org/en/download/)
- [n8n official npm installation guide](https://docs.n8n.io/hosting/installation/npm/)
- [XAMPP official download](https://www.apachefriends.org/download.html)
- [Python official Windows download](https://www.python.org/downloads/windows/)
- [FFmpeg official download page](https://ffmpeg.org/download.html)
- [FFmpeg Windows builds referenced by the official FFmpeg page](https://www.gyan.dev/ffmpeg/builds/)
- [MySQL Connector/Python official installation guide](https://dev.mysql.com/doc/connector-python/en/connector-python-installation.html)
- [whisper.cpp official repository](https://github.com/ggerganov/whisper.cpp)
- [OpenAI API keys page](https://platform.openai.com/api-keys)
- [n8n Execute Command documentation](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.executecommand/)

## Hard rules for Codex

1. Read the extracted project's `AGENTS.md`, `CODE_RULES.md`, this manual and `n8n\README.md` before changing anything.
2. Work only inside the extracted Publisher folder and the new device's own XAMPP/n8n installation.
3. Use the exact existing project structure. Do not migrate to `FB_Publisher_local`, Docker, WSL or the old prototype folder.
4. Never print or commit `.env`, API keys, webhook secrets, n8n credential values, Facebook cookies, database passwords or personal data.
5. Do not copy the old device's `xampp\mysql\data`, `.env`, `profiles`, `uploads`, `logs`, `backups` or n8n user data.
6. Do not change workflow commands from Windows to Linux commands. If a Windows prerequisite is missing, stop and report the missing prerequisite.
7. Do not activate two workflows with the same webhook path.
8. Do not perform a real Facebook/TikTok publish during installation acceptance.
9. If a required credential or one-time login is needed, tell the user exactly what to enter and wait for the user. Never invent a secret.
10. A step is complete only when its completion check passes. If it fails, stop at that step and report the exact command and error.

## 1. Preflight the receiving device

Before installing anything, confirm that the receiving device is Windows and record only versions and paths, not secrets:

```powershell
Get-CimInstance Win32_OperatingSystem | Select-Object Caption,Version,OSArchitecture
node --version
npm --version
n8n --version
py -3 --version
python --version
ffmpeg -version
ffprobe -version
mysql --version
```

Known-good source-device reference checked on 2026-12-04:

- Node.js `v24.12.0`
- npm `11.6.2`
- n8n `2.46.7`
- Python `3.14.7`
- FFmpeg `9.0`

n8n's current npm documentation requires Node.js `20.19` through `24.x`. Prefer Node.js 24.x and install n8n `2.46.7` to match the source reference. Do not install the newest n8n blindly.

Completion check: the device is Windows, `py -3` works, and the installed versions are recorded in the handover report.

## 2. Download and install prerequisites

Install from the official links above:

1. Node.js 24.x Windows installer. Keep **Add to PATH** enabled.
2. XAMPP for Windows. Apache is optional; only MySQL/MariaDB is required by this project.
3. Python 3.x Windows installer. Keep **Add Python to PATH** and the Python Launcher enabled so `py -3` works.
4. FFmpeg Windows build. Put the folder containing `ffmpeg.exe` and `ffprobe.exe` in the Windows `PATH`, or record both absolute paths for the local config.
5. A compatible whisper.cpp `ggml-small.bin` model. Store it at the project-local path described in Section 6, or record its absolute path.

Install the Python packages in the new device's Python environment:

```powershell
py -3 -m pip install opencv-python mysql-connector-python
```

Verify the Python packages without displaying credentials:

```powershell
py -3 -c "import cv2, mysql.connector; print('Python face-recognition dependencies OK')"
```

Completion check: `node`, `n8n`, `py -3`, `ffmpeg`, `ffprobe` and `mysql` resolve from PowerShell, and the Python import check passes.

## 3. Extract the Publisher package

1. Download the tags-only Publisher ZIP supplied by the user.
2. If Windows marks the ZIP as downloaded, open Properties and choose **Unblock**.
3. Extract it to a short path, preferably:

```text
C:\xampp_8.2\htdocs\FB_Publisher_n8n
```

4. Confirm the folder contains `server.js`, `start.bat`, `n8n`, `public`, `src`, `plugins`, `tests`, `package.json`, `.env.example`, `database`, `AGENTS.md` and `CODE_RULES.md`.

Do not merge this folder with an older checkout. If the target folder already contains files, stop and ask the user whether it is safe to use a new empty folder.

Completion check: the extracted package is the only source folder selected for this installation.

## 4. Install the Publisher Node dependencies

Open PowerShell in the extracted project folder:

```powershell
Set-Location 'C:\xampp_8.2\htdocs\FB_Publisher_n8n'
npm ci
```

If `npm ci` fails, do not replace it with a random `npm install` or upgrade packages. Report the exact error and Node/npm versions first.

Completion check: `node_modules` exists and `npm ci` exits with code 0.

## 5. Install native Windows n8n

Stop the Linux Docker n8n container before starting native n8n. Stop only the n8n container; do not stop unrelated Docker services.

Install the matching n8n version globally:

```powershell
npm install --global n8n@2.46.7
n8n --version
```

Do not run `docker compose up` for n8n after this step. The workflow's `Execute Command` nodes must see Windows `powershell.exe`, Windows Runtime OCR and the `py` launcher.

The first native n8n startup is launched from the Publisher project so the project-specific environment is applied:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\n8n\start-n8n.ps1
```

Open `http://127.0.0.1:5678` if n8n asks for owner setup. Complete only the local n8n owner setup. Do not import another machine's n8n database or credentials.

Completion check: `n8n --version` reports the selected version, native n8n is listening on port `5678`, and no Linux Docker n8n is serving that port.

## 6. Configure local ASR and OCR paths

Open `n8n\config\local-video-subtitles.json`. For a portable Windows installation, the relevant values should be:

```json
{
  "whisperModelPath": "%N8N_PROJECT_ROOT%\models\whisper\ggml-small.bin",
  "ffmpegPath": "ffmpeg",
  "ffprobePath": "ffprobe"
}
```

If the model is stored elsewhere, change only `whisperModelPath` to the verified new-device path. Do not copy the old user's absolute path.

Confirm the model exists and is not an empty placeholder:

```powershell
Test-Path '.\n8n\models\whisper\ggml-small.bin'
Get-Item '.\n8n\models\whisper\ggml-small.bin' | Select-Object FullName,Length
```

The transcription script uses Windows Runtime OCR. Do not replace it with a Linux OCR command under Plan A.

Completion check: the Whisper model exists, `ffmpeg -version` and `ffprobe -version` work, and the config contains no old-machine path.

## 7. Create a new `.env`

Create a new environment file. Never copy the old device's file:

```powershell
Copy-Item -LiteralPath '.env.example' -Destination '.env'
```

Set these non-secret values:

```text
PUBLISHER_LAUNCH_MODE=web
PUBLISHER_OPEN_FACEBOOK=false
LOCAL_DATABASE_ONLY=1
LOCAL_DATABASE_MYSQL=1
PUBLISHER_SCHEDULER_MODE=external
MYSQL_HOST=127.0.0.1
MYSQL_PORT=3306
MYSQL_DATABASE=fb_publisher_n8n_2
```

Set `MYSQL_USER` and `MYSQL_PASSWORD` for the new XAMPP database. Generate new values for `PUBLISHER_SCHEDULER_SECRET`, `N8N_WEBHOOK_SECRET` and `N8N_CAPTION_WEBHOOK_SECRET`. Keep the values only in the new device's `.env` or n8n credential store.

Generate a random secret locally without printing it in the Codex report:

```powershell
$bytes = New-Object byte[] 32
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
$secret = [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
$secret
```

Set `N8N_CAPTION_WEBHOOK_URL` only after the native n8n webhook is known. For local n8n it is normally:

```text
http://127.0.0.1:5678/webhook/ai-social-caption
```

Do not put an OpenAI API key in `.env` unless the existing application configuration explicitly requires it. Create the OpenAI credential in n8n Credentials using the user's own key from the [OpenAI API keys page](https://platform.openai.com/api-keys). The key must never appear in a workflow JSON, Markdown report or chat message.

Completion check: `.env` exists, contains no old-machine values, and is not staged or sent to anyone.

## 8. Start XAMPP MySQL and import only Tags

1. Open XAMPP Control Panel.
2. Start **MySQL** only. Apache is not required for the Node web application.
3. Do not copy the old XAMPP `mysql\data` directory.

Create the fresh database. Replace `C:\xampp` below if XAMPP was installed elsewhere:

```powershell
$mysqlExe = 'C:\xampp\mysql\bin\mysql.exe'
& $mysqlExe --host=127.0.0.1 --port=3306 --user=root -p -e "CREATE DATABASE IF NOT EXISTS fb_publisher_n8n_2 CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;"
```

Import only the supplied Tags SQL:

```powershell
Get-Content -Raw '.\database\tags-only.sql' | & $mysqlExe --host=127.0.0.1 --port=3306 --user=root -p fb_publisher_n8n_2
```

The import contains only these tables:

- `CaptionTag`: 179 rows.
- `CaptionTagTree`: 179 rows.
- `CaptionTagConnection`: 3 rows.

The Publisher creates the remaining empty application tables during startup.

Completion check: the import exits successfully and the database contains the three Tags tables. No old business data exists.

## 9. Import n8n workflows and credentials

Use the native n8n UI at `http://127.0.0.1:5678`.

Import the workflow JSON files from `n8n\workflows` as needed:

1. `ai-social-caption-gemini-video.json` is the normal active caption workflow for webhook path `ai-social-caption`.
2. `ai-social-caption-openai.json` is a separate test workflow. Keep it inactive unless the user explicitly requests an OpenAI test.
3. `ai-social-caption.json` is a legacy/local fallback with the same `ai-social-caption` path. Do not activate it together with the Gemini workflow.
4. Import and activate `fb-publisher-schedule-external.json` only when external Schedule dispatch is required and its secret/Publisher URL are configured.

For the OpenAI test workflow:

- Workflow name: `AI Social Caption - RH OpenAI (Test)`.
- Webhook path: `ai-social-caption-openai-test`.
- Initial state: inactive.
- Credential reference: `RH Motor OpenAI Caption`.
- Credential value: create locally in n8n; never copy it from another computer.

Do not activate multiple workflows with the same webhook path. Do not change the OpenAI model or provider just because a credential is missing; report the missing credential or model capability.

Completion check: imported workflows parse successfully, only the intended webhook workflow is active, and credentials show names/types only without exposing values.

## 10. Start the Publisher

Use the existing launcher:

```powershell
Set-Location 'C:\xampp_8.2\htdocs\FB_Publisher_n8n'
Start-Process -FilePath '.\start.bat'
```

`start.bat` starts the bundled native n8n launcher and the Publisher server. Do not start a second n8n instance manually while `start.bat` is running.

Open:

```text
http://127.0.0.1:3011/index.html
```

Facebook login is intentionally not included. Open Account Window from the web UI and let the user log in manually with their own Facebook account. Do not copy browser profiles or cookies.

Completion check: `http://127.0.0.1:3011/index.html` loads and the log shows local MySQL authority and native n8n readiness.

## 11. Mandatory acceptance checks

Run the following from the project root:

```powershell
node --check server.js
node --check src\mysql-local-database.js
node --test tests\caption-tag-tree.test.js
node --test n8n\workflows\ai-social-caption-openai.test.mjs
Get-Content -Raw '.\n8n\workflows\ai-social-caption-gemini-video.json' | ConvertFrom-Json | Out-Null
Get-Content -Raw '.\n8n\workflows\ai-social-caption-openai.json' | ConvertFrom-Json | Out-Null
Test-NetConnection 127.0.0.1 -Port 5678
Test-NetConnection 127.0.0.1 -Port 3011
```

With the Publisher running, run a read-only API check without printing tag contents or secrets:

```powershell
$runtime = Invoke-RestMethod 'http://127.0.0.1:3011/runtime-info'
$tags = Invoke-RestMethod 'http://127.0.0.1:3011/api/caption-tags'
$tree = Invoke-RestMethod 'http://127.0.0.1:3011/api/caption-tag-tree'
"mode=$($runtime.mode); port=$($runtime.port); tags=$($tags.tags.Count); tree=$($tree.tree.Count)"
```

Expected result:

- `mode=web` and `port=3011`.
- Native n8n is reachable on `5678`, not a Linux Docker container.
- `tags=179` and `tree=179`.
- `node --test n8n\workflows\ai-social-caption-openai.test.mjs` passes.
- `Execute Local Transcription` resolves `powershell.exe` and the `.ps1` file.
- `Recognize Main Actor` resolves `py -3` and the Python script.
- No old Account, Draft, Schedule, Group, History, Actor, upload or Facebook profile data exists.
- No real social post or Schedule is created during installation acceptance.

If a live AI test is requested, use one user-provided test video and verify the response fields `success`, `title`, `script`, `caption`, `tags` and `actorMatch`. Do not publish the result. A credential, model or provider failure must be reported as a failure; do not silently switch providers.

## 12. Stop conditions and handover report

Stop immediately and report the exact blocker if:

- the receiving device is not Windows;
- n8n is still running only in Linux Docker;
- `py -3` is unavailable;
- FFmpeg, FFprobe or Whisper model is missing;
- XAMPP MySQL cannot start or the Tags SQL import fails;
- a credential or API key is required but the user has not provided/created it;
- an existing folder contains unknown data that would be overwritten;
- any acceptance check fails.

The final Codex report must include:

- extracted project path;
- Node, npm, n8n, Python and FFmpeg versions;
- MySQL database name and Tags row counts only;
- native n8n port and active workflow names/paths only;
- every acceptance command and pass/fail result;
- live provider checks performed or not performed;
- remaining manual action for the user.

Never include passwords, API keys, webhook secrets, cookies, credential values or personal data in that report.
