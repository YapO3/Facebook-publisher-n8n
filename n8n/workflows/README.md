# FB_Publisher_n8n n8n Workflows

This directory contains only the n8n workflow source used by the current `FB_Publisher_n8n` runtime.

## Included workflows

- `ai-social-caption-openai.json`: the live caption workflow for the `ai-social-caption-openai-test` webhook. The current Publisher `.env` points to this path; it uses local ASR/OCR evidence and the locally configured OpenAI credential.
- `fb-publisher-schedule-external.json`: the external Schedule dispatch workflow. Node.js remains responsible for task claiming, Playwright publishing and final task state.

The OpenAI regression test is stored beside its workflow; the external scheduler contract test remains under the project's `tests/` directory. Inactive provider drafts, legacy fallbacks, local subtitle demos and disabled Lark/Drive integrations are intentionally excluded from this download package.

## Path setup

Run `..\start-n8n.ps1` from this copied project. It sets:

- `N8N_PROJECT_ROOT` to the project-local `n8n` directory.
- `PUBLISHER_PROJECT_ROOT` to the parent `FB_Publisher_n8n` directory.
- `N8N_RESTRICT_FILE_ACCESS_TO` to the project-local subtitle temp directory.
- `N8N_ENGINE_WEBHOOK_RESPONSE_TIMEOUT` to the maximum accepted positive 32-bit value so caption generation can wait for n8n.

The parent `.env` remains outside this directory and credentials must be created locally in n8n. Do not copy API keys, webhook secrets, browser profiles, runtime logs or temporary media into the package.

## Import order

1. Start n8n with `..\start-n8n.ps1`.
2. Import the two workflow JSON files into n8n.
3. Bind the required credentials locally without writing values into JSON.
4. Keep only one workflow active for the `ai-social-caption` webhook path.
5. Run the matching tests before enabling real publishing.

## External dependencies

- n8n and its built-in nodes.
- FFmpeg/FFprobe and the local Whisper/ASR configuration used by the caption workflow.
- Python and the local face-recognition models when automatic Actor recognition is enabled.
- OpenAI and scheduler credentials configured locally in n8n.
