# Bundled n8n source

This folder contains the n8n source required by `FB_Publisher_n8n`:

- `workflows/` — the production Gemini caption and external Schedule dispatch workflows plus matching tests.
- `scripts/` — local transcription, subtitle rendering and optional actor recognition.
- `prompts/` — caption templates and implementation prompts.
- `config/` — local subtitle configuration.
- `models/face-recognition/` — YuNet/SFace models used by actor recognition.
- `test-data/` — the local subtitle test video.

Start the bundled n8n setup with `start-n8n.ps1`. The project `start.bat` calls the same launcher before starting Publisher, so the active n8n process always receives this project's file-access allowlist. It sets `N8N_PROJECT_ROOT` to this folder and `PUBLISHER_PROJECT_ROOT` to the parent project, so moved workflows do not depend on the original `C:\Users\User\Documents\ChatGPT\n8n` location.

Do not copy `.env`, n8n credentials, browser profiles, runtime logs, `output/` or `temp/` into a shared package. The receiving computer must install n8n/FFmpeg/Python dependencies and bind its own credentials. The local Whisper model and FFmpeg paths in `config/local-video-subtitles.json` are machine-specific and must be configured there.
