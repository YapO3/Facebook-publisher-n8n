# n8n 视频字幕识别：OCR + ASR 合并修改 Prompt

你是负责修改现有 n8n 项目的 senior workflow engineer。

## 目标

修改当前项目已有的视频处理 / caption workflow，让它能够结合以下三种字幕来源：

1. 视频内置的 subtitle stream。
2. 已经烧录在画面里的 hard subtitle，通过 OCR 识别。
3. 视频声音，通过本机 Whisper-compatible engine 转成文字。

最终输出一份时间码正确、去重、可人工检查的 UTF-8 `.srt` 文件。如果现有 workflow 已经有视频输出或烧录字幕功能，保留原有行为，并把合并后的 SRT 接入现有输出流程。

## 当前环境

- Operating system: Windows。
- n8n: self-hosted local instance。
- Project directory: the copied `n8n` directory inside `FB_Publisher_n8n`。
- n8n 运行在本机，允许使用 local file system 和 `Execute Command`。
- 现有视频发布 / caption workflow 可能位于项目目录或相关 Publisher 项目中；先搜索实际 source of truth，不要凭文件名猜测。

## 硬性限制

- 不使用 CapCut。
- 不使用 OpenAI、Google、AWS、AssemblyAI 或任何外部 transcription / vision / OCR API。
- 不上传视频、音频、画面截图或字幕到云端。
- 不使用 browser automation。
- 不安装 community node。
- 不写入或暴露 API key、access token、password、cookie 或其他 secret。
- 允许使用本机安装的 `FFmpeg`、`FFprobe`、`Whisper.cpp`、`faster-whisper`、`PaddleOCR` 或 `Tesseract`。
- n8n 只负责 orchestration；OCR、ASR、视频解码和视频渲染必须由本机工具完成。
- 不删除或覆盖原始视频。
- 不修改与本功能无关的 workflow、database、publisher logic、credential 或 UI。

## 修改前必须执行

1. 读取项目根目录和目标目录中的 `AGENTS.md`、`CODE_RULES.md`、`FUNCTION_RULES.md` 或同类规则文件。
2. 阅读现有 workflow JSON、相关 Code node、caption provider、video download、media analysis、file handling 和 output/publish 节点。
3. 搜索所有调用方、workflow connection、相关测试、fixtures、配置和启动脚本。
4. 列出本次变更必须触及的文件、node、caller、test 和 configuration。
5. 找出当前 workflow 已经使用的 video binary field、temporary directory、caption field、status field 和 error field。
6. 先检查当前机器是否存在：
   - `ffprobe`
   - `ffmpeg`
   - `whisper-cli` / `whisper.cpp`
   - `python`
   - `faster-whisper`
   - `paddleocr` 或 `tesseract`
   - 至少一个可用 Whisper model
7. 如果工具不存在，不要自动切换到 cloud API；只报告缺少的工具和最小安装方式。

## 目标 workflow 结构

在不破坏现有 workflow 的前提下，实现以下逻辑：

```text
Existing video input
→ Validate video binary/path
→ Create unique local temporary directory
→ Save video to temporary directory
→ FFprobe: check subtitle streams
→ IF subtitle stream exists
   → FFmpeg extract original subtitle stream to SRT
→ ELSE
   → FFmpeg extract audio to local WAV/FLAC
   → Local Whisper/faster-whisper transcribe audio
   → FFmpeg extract video frames at a controlled interval
   → Crop subtitle region only if the existing workflow already defines it
   → Local OCR reads hard subtitles from frames
   → Merge OCR and ASR segments by timestamps
→ Validate and normalize subtitle segments
→ Remove duplicates and overlapping repeated text
→ Generate UTF-8 SRT
→ If existing workflow burns subtitles into video, call FFmpeg with the final SRT
→ Return final SRT path, optional MP4 path, source metadata and review flags
→ Clean temporary files without deleting source or final output
```

## Source priority and merge rules

Use `screen_caption` as the default output mode because the goal is to reproduce subtitles visible in the video.

```text
subtitle stream > OCR > ASR
```

Rules:

1. If a real subtitle stream exists, use it as the primary source.
2. If no subtitle stream exists and OCR returns text, use OCR as the primary source.
3. If OCR is empty for a time range, use ASR to fill the gap.
4. If OCR and ASR overlap and have identical or near-identical text, keep only one segment.
5. If OCR and ASR overlap but differ, keep OCR in the final SRT and set `needsReview: true`.
6. If OCR text is clearly invalid, empty, or below the configured confidence threshold, fall back to ASR.
7. Do not concatenate both texts into one subtitle line.
8. Preserve Chinese, Malay and English characters. Do not force English translation.
9. Keep subtitle segments ordered by `start` time and prevent negative or overlapping invalid time ranges.
10. Store intermediate data before final SRT generation:

```json
{
  "start": 0.0,
  "end": 2.5,
  "ocrText": "",
  "asrText": "",
  "ocrConfidence": null,
  "asrConfidence": null,
  "finalText": "",
  "source": "ocr|asr|subtitle_stream",
  "needsReview": false
}
```

## Local tool requirements

### FFprobe / FFmpeg

- Use `FFprobe` to inspect streams before OCR or ASR.
- If a subtitle stream exists, extract it instead of running OCR or ASR unnecessarily.
- Use `FFmpeg` to extract audio and frames.
- Use a fixed frame sampling interval or a safe scene-change strategy. Do not extract every video frame.
- Preserve original video quality when producing the final MP4.

### Speech recognition

- Prefer an installed local `whisper.cpp` CLI or `faster-whisper` implementation.
- Generate segment-level timestamps suitable for SRT.
- Check that the selected model exists before execution.
- Do not send audio to a remote service.

### OCR

- Prefer an installed local `PaddleOCR` or `Tesseract` engine.
- Read text from subtitle regions in extracted frames.
- Normalize repeated OCR results across adjacent frames.
- Do not create a new OCR service unless required by the existing project structure.

## n8n node requirements

Use existing project patterns where possible. The minimum expected nodes are:

- `Manual Trigger`, `Local File Trigger` or the existing video trigger.
- `Read/Write Files from Disk` for local binary files.
- `Execute Command` for `ffprobe`, `ffmpeg`, local Whisper and local OCR.
- `IF` for subtitle-stream detection and tool availability.
- `Merge` for OCR and ASR branches.
- `Code` for timestamp alignment, normalization, deduplication, conflict handling and SRT serialization.
- Existing output / upload / publish nodes, if already present.

Do not create unnecessary abstraction nodes or unrelated features.

## Windows and security requirements

- Use Windows-compatible commands and paths.
- Use absolute paths.
- Generate unique temporary names using n8n data or a UUID.
- Do not concatenate unvalidated user input directly into shell commands.
- Validate file extensions and ensure paths remain inside the configured input/output directories.
- Quote paths containing spaces.
- Stop the workflow when a required command, model, input file or output file is missing.
- Never use destructive cleanup against a broad directory.
- Cleanup must target only the exact temporary directory created by this execution.

## Error handling

Handle these cases explicitly:

- Input video missing.
- Unsupported or unreadable video format.
- `ffprobe` unavailable.
- `ffmpeg` unavailable.
- Whisper engine unavailable.
- OCR engine unavailable.
- Whisper model missing.
- No audio stream.
- No subtitle stream.
- OCR returns no usable text.
- ASR returns no usable text.
- OCR and ASR have conflicting timestamps.
- Generated SRT is empty or invalid.
- Final MP4 was not created.
- Temporary cleanup failed.

Return structured error data without exposing secrets.

## Testing requirements

Before claiming completion:

1. Create small self-checks for the merge function:
   - OCR and ASR identical.
   - OCR missing and ASR available.
   - OCR and ASR conflict.
   - Repeated OCR text across multiple frames.
   - Subtitle stream extraction.
   - Invalid or overlapping timestamps.
2. Run a 30-second local test video.
3. Verify that:
   - n8n execution succeeds.
   - SRT exists and is UTF-8.
   - SRT timestamps are ordered and valid.
   - Duplicate subtitle lines are removed.
   - `needsReview` is set for conflicts.
   - Original video is unchanged.
   - No network/API request is made for recognition.
   - Optional final MP4 exists and plays correctly.
4. Validate workflow JSON, node connections and expressions.
5. Re-read the saved workflow after modification.
6. Do not claim video-specific accuracy unless a real video has been processed and the output inspected.

## Deliverables

Provide:

1. Modified workflow JSON or exact changed workflow nodes.
2. List of files and nodes changed.
3. Required local tools and model installation instructions.
4. Exact input/output directory configuration.
5. Test commands and actual test results.
6. Known limitations, especially OCR accuracy, subtitle positioning, multilingual text and processing speed.
7. Clear separation between confirmed results, assumptions, suggestions and unverified items.

Start by inspecting the current project and existing workflow. Do not rebuild the whole system until you know which existing nodes and behavior must be preserved.
