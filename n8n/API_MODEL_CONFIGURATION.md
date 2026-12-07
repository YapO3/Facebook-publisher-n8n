# TikTok Caption API 与 Model 切换手册

> 文档用途：供其他设备上的 AI 或工程师读取，安全地检查、切换和验证 TikTok caption 使用的 API、provider、credential 与 model。
>
> 本文件本身只提供操作规范，不代表某次 API/model 切换已经完成。除非完成本手册的验证清单，否则不得报告“新 API/model 已经生效”。

## [DOCUMENT_STATUS]

- Project: `FB_Publisher_n8n`
- Project root: 当前设备上的项目根目录；不要假设固定绝对路径。
- n8n source root: `<project-root>\n8n`
- Manual path: `<project-root>\n8n\API_MODEL_CONFIGURATION.md`
- Last checked: 2026-11-18
- Current implementation state: Gemini video caption workflow is active. Provider switching beyond the currently supported workflow adapters requires a separate code/workflow change。
- This manual is not a secret store。

## [READ_BEFORE_ACTION]

执行任何 API 或 model 调整前，按以下顺序读取：

1. 当前项目根目录的 `AGENTS.md`。
2. 当前项目根目录的 `CODE_RULES.md`。
3. `n8n/AGENTS.md`。
4. `n8n/CODE_RULES.md`。
5. 本手册。
6. 目标 workflow 的 JSON、测试文件和当前 TikTok settings API 返回值。

不要把旧机器、旧项目或旧 workflow 目录当成当前 source of truth。当前项目的 n8n source authority 是：

```text
<project-root>\n8n\workflows\
```

以下旧 reference root 只能作为旧资料或参考，不能直接修改来完成当前项目的变更：

```text
<legacy-reference-root>\n8n
<separate-local-project-root>
```

## [CURRENT_CONFIGURATION]

### Application settings

当前 TikTok caption profile 保存在项目现有 settings file 中，由 `/settings/tiktok-post` 读取和保存。

检查当前值：

```powershell
$projectRoot = (Get-Location).Path
$settings = Get-Content -Raw -LiteralPath (Join-Path $projectRoot 'data\settings.json') | ConvertFrom-Json
$settings.activeCaptionProfileId
$settings.captionProfiles | ConvertTo-Json -Depth 8
```

当前 profile 的已确认默认/保存值包括：

| Field | Current value |
|---|---|
| `activeCaptionProfileId` | `gemini-video-default` |
| `videoEvidenceProvider` | `gemini` |
| `videoEvidenceCredentialRef` | `gemini-default` |
| `videoEvidenceModel` | `gemini-3.6-flash` |
| `videoEvidenceFallbackModels` | `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite` |
| `captionProvider` | `gemini` |
| `captionCredentialRef` | `gemini-default` |
| `captionModel` | `gemini-3.6-flash` |
| `captionFallbackModels` | `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite` |
| `responseFormat` | `json` |
| `style` | `rh-malaysian-malay` |
| `language` | `Malaysian Malay` |
| `localWhisperModel` | `small` |
| `localAsrLanguage` | `auto` |
| `ocrLanguage` | `en-US` |
| `whisperQueueSeconds` | `30` |

当前 profile 中的 prompt、template、fallback opening、Actor、face recognition 和 tags 也会随 caption request 传给 n8n，但 API key、credential secret、webhook secret 和 machine-specific absolute path 不应出现在页面 response 或 workflow JSON 中。

### Current webhook path

Node.js 的 `/api/ai-caption` 会：

1. 从 server settings 读取 active caption profile。
2. 读取当前 caption template、Actor 和 approved tags。
3. 生成经过 server normalization 的 `captionProfile` snapshot。
4. 把 snapshot 发送到 `N8N_CAPTION_WEBHOOK_URL`。
5. 保留 `title`、`script`、`caption`、`tags`、`actorMatch`、`fallbackUsed`、provider、model 和 profile version 等结果字段。

外部调用者不应直接绕过 Node.js，把未经验证的 profile 送进 n8n。

### Current workflow source

检查 workflow 状态：

```powershell
$workflowFiles = @(
  'n8n\workflows\ai-social-caption-gemini-video.json',
  'n8n\workflows\ai-social-caption.json'
)
foreach ($file in $workflowFiles) {
  $workflow = Get-Content -Raw -LiteralPath $file | ConvertFrom-Json
  $webhook = $workflow.nodes | Where-Object { $_.type -eq 'n8n-nodes-base.webhook' } | Select-Object -First 1
  "{0} | active={1} | webhook={2}" -f $workflow.name, $workflow.active, $webhook.parameters.path
}
```

当前 source snapshot：

| Workflow | Role | Current source state |
|---|---|---|
| `ai-social-caption-gemini-video.json` | Gemini video evidence + Gemini caption | Active；webhook path `ai-social-caption` |
| `ai-social-caption.json` | Local ASR/OCR + text caption fallback | Inactive；使用相同 webhook path，不能与 active workflow 同时启用 |

### Current n8n credential bindings

当前 workflow source 中已确认的 credential binding name：

| Workflow area | Node(s) | Credential type/name in current source |
|---|---|---|
| Gemini video upload/status/analysis | `Start Gemini File Upload`, `Upload Video Bytes to Gemini`, `Get Gemini File Status`, `Analyze Video with Gemini` | n8n predefined `googlePalmApi`；当前 source name `RH Motor Drive Gemini` |
| Gemini caption extraction | `Extract Caption Variables` | n8n predefined `googlePalmApi`；当前 source name `RH Motor Drive Gemini` |
| Local text caption extraction | `Extract Caption Variables` in `ai-social-caption.json` | OpenAI API credential；当前 source name `OpenAI account` |

重要：`gemini-default` 是 Publisher profile 的 credential reference，不等于 n8n credential name。当前实现不会因为只在 TikTok settings 修改 `gemini-default` 就自动改动 n8n live credential binding。

因此，后续 API 切换必须同时完成：

1. n8n credential store 中的 credential 配置。
2. 目标 workflow node 的 credential binding。
3. Publisher TikTok settings 中的 provider、credential reference、model 和 fallback。

## [PROVIDER_CAPABILITY_MATRIX]

Provider 能力必须先确认，再决定它放在 video evidence 还是 caption generation。

| Provider | 接收 video binary | 接收 transcript/OCR text | JSON output | 当前 source adapter 状态 |
|---|---:|---:|---:|---|
| Gemini | Yes | Yes | Yes | Current active adapter |
| Local ASR/OCR | Yes，本地处理 | No，主要产生 evidence | Yes | Current fallback workflow |
| Claude | Provider/model dependent；不能默认当作 video provider | Yes | Must verify | UI catalog entry only unless workflow adapter exists |
| DeepSeek | No，按 text-only 处理 | Yes | Must verify | UI catalog entry only unless workflow adapter exists |
| OpenAI-compatible | Endpoint/model dependent | Yes | Must verify | UI catalog entry only unless workflow adapter exists |
| Codex-compatible | Endpoint/model dependent | Yes | Must verify | UI catalog entry only unless workflow adapter exists |

能力规则：

- Video evidence provider 必须能直接分析 video binary，或明确使用 Local ASR/OCR。
- Text-only provider 只能收到 transcript、OCR、title 和已验证的 template context。
- Caption provider 必须能返回系统要求的 JSON contract。
- 不要因为 provider 名称相似，就假设它支持 video upload、JSON mode 或相同 authentication。
- 如果目标 provider 没有已验证 adapter，先停止，不要把它硬塞进现有 Gemini workflow。

## [API_CHANGE_PROTOCOL]

用途：更换 Gemini、Claude、DeepSeek、OpenAI-compatible 或 Codex-compatible API credential/provider。

### A. 修改前检查

执行：

```powershell
node --check server.js
node --test n8n\workflows\ai-social-caption.test.mjs n8n\workflows\ai-social-caption-gemini-video.test.mjs
```

读取：

- 当前 `/settings/tiktok-post` response。
- 当前 `data/settings.json` 的 active profile。
- 当前 active workflow 的 `active` 状态。
- 目标 provider 的 capability 和 credential type。
- 目标 provider 是否已有经过测试的 n8n adapter。

完成标准：旧配置、旧 workflow active 状态和 rollback reference 已被记录，但没有任何 secret 被复制到终端输出、Markdown 或聊天内容。

### B. 创建或更新 n8n credential

优先在本机 n8n UI 的 Credentials 页面创建或更新 credential。

credential 中应保存：

- Provider API key 或 token。
- Provider 要求的 base URL（如果适用）。
- Provider 要求的 authentication header。
- Provider-specific 参数。

页面只允许显示和选择 credential reference/name。API key 不应放入：

- TikTok settings textbox。
- `data/settings.json`。
- workflow JSON。
- prompt。
- browser response。
- command line arguments。
- logs。

如果使用 n8n API 管理 credential，API key 必须从受保护的 server environment 读取，不能写入命令行、Markdown 或 frontend JavaScript。

完成标准：n8n UI 可以显示 credential 已保存，且可以用安全的 connection test 验证 provider；没有 secret 出现在输出中。

### C. 绑定 workflow node

根据 evidence/caption 的职责绑定 credential：

| 目标 | 应绑定的位置 |
|---|---|
| Gemini video evidence | Gemini upload、status、analysis nodes |
| Gemini caption generation | Gemini caption extraction node |
| Text-only caption provider | 对应 provider adapter 的 caption node |
| Local ASR/OCR | 本地 FFmpeg/Whisper，不需要外部 API credential；caption provider 仍需自己的 credential |

绑定后检查：

1. 只有目标 workflow 使用目标 credential。
2. 没有把 text-only credential 绑定到 video upload node。
3. workflow JSON 没有 secret value。
4. 同一 webhook path 只有一个 active workflow。
5. node 的 authentication type 与 provider adapter 相符。

完成标准：n8n node 显示目标 credential name，workflow 保存成功，并且 webhook path 没有 duplicate active workflow。

### D. 更新 TikTok settings

通过系统页面的 TikTok Post settings 调整：

- `Video Evidence provider`。
- `Video credential reference`。
- `Caption provider`。
- `Caption credential reference`。
- `Primary model`。
- `Fallback models`。
- provider-specific prompt 和 output format。

不要直接编辑 `data/settings.json`，除非页面无法打开且用户明确要求进行 server-side recovery。直接编辑 settings file 后必须重新启动 server，并重新读取 `/settings/tiktok-post`。

保存前检查：

- provider capability 正确。
- model 不为空。
- fallback 顺序明确且没有重复。
- prompt 要求 JSON output。
- template 仍然包含 `{{opening}}`。
- safety rules 没有被 prompt 删除或弱化。

完成标准：页面重新打开后显示保存值；页面显示的 credential reference 与 n8n credential name 的对应关系已经记录。

### E. API 切换后的验证

必须执行 [VALIDATION_PROTOCOL]。只读到 workflow JSON、页面显示保存成功或 n8n UI 显示 active，都不能作为 API 已生效的证明。

## [MODEL_CHANGE_PROTOCOL]

用途：在同一个 provider 内更换 primary model 或 fallback model。

### A. 修改前检查

确认目标 model：

- 属于选定 provider。
- 支持目标输入类型。
- 支持目标输出格式。
- 支持当前 token 上限。
- 支持当前 prompt 的语言和内容长度。
- 具有足够的 quota、permission 和可用性。

Video evidence model 另外必须支持：

- video binary 或 provider file reference。
- transcript/OCR evidence extraction。
- JSON response。

Caption model 另外必须支持：

- transcript/OCR text input。
- `responseFormat=json` 或等效结构化输出。
- 现有 caption fields。

完成标准：model capability 已从 provider 官方文档或实际 test response 确认；不是只凭 model name 猜测。

### B. 修改 settings

在 TikTok Post settings 中：

1. 修改 primary model。
2. 按优先顺序填写 fallback models。
3. 删除失效、重复或跨 provider 的 fallback。
4. 保留 provider 对应的 credential reference。
5. 保存 settings。

当前 profile normalizer 的已知限制：

- model name 最大长度为 120 个字符。
- fallback list 最多保留 8 个不同值。
- temperature 范围为 `0` 到 `2`。
- caption max output tokens 范围为 `1` 到 `32768`。
- `responseFormat` 固定为 `json`。

完成标准：重新打开 settings 页面后，primary/fallback model 与刚才保存的值一致。

### C. 检查 fallback 语义

Fallback 必须按同一 provider 的可用 model 排序：

```text
primary model -> fallback model 1 -> fallback model 2 -> ...
```

对于当前 Gemini workflow：

- video analysis provider error 会前进到下一个 Gemini candidate。
- caption extraction 会保留当前执行的 fallback index。
- 成功后不能重复调用已经成功的 model。
- 所有 candidates 失败时，workflow 必须返回可见错误。

如果新 provider 的 fallback 语义不同，必须在对应 adapter test 中明确验证，不能假设 Gemini 的 retry behavior 可以直接复制。

完成标准：至少模拟一次 primary failure，并确认 fallback model 被实际请求；同时模拟全部失败，并确认最终错误可见。

## [CREDENTIAL_PROTOCOL]

### Credential reference 的含义

Credential reference 是一个安全的逻辑名称，用来把 Publisher profile 与 n8n credential 对应起来。

它不是：

- API key。
- access token。
- webhook secret。
- n8n encrypted credential data。
- provider response 中的 secret。

推荐命名：

```text
gemini-default
claude-default
deepseek-default
openai-compatible-default
codex-default
```

实际 n8n credential name 可以不同，但必须在切换记录中明确映射：

```text
Publisher reference: <logical-reference>
n8n credential name: <local-n8n-name>
Provider: <provider>
Credential type: <credential-type>
Validated: <date and result>
```

### Credential mapping 检查

每次切换都检查：

1. reference 没有拼写错误。
2. n8n 中存在对应 credential。
3. credential type 与 node authentication 相符。
4. credential 没有绑定到错误 provider。
5. credential secret 没有出现在 workflow JSON。
6. test request 没有把 secret 写入 response 或 logs。

完成标准：可以通过 n8n UI 或受控 API 确认目标 node 使用目标 credential，但输出只显示 name/type，不显示 secret value。

## [N8N_WORKFLOW_MAPPING]

### Gemini video workflow

File:

```text
n8n/workflows/ai-social-caption-gemini-video.json
```

重要 nodes：

| Node | Function |
|---|---|
| `Webhook` | 接收 `ai-social-caption` request |
| `Validate Video` | 验证 webhook secret、video、template 和 provider |
| `Download Video Binary` | 下载输入 video |
| `Recognize Main Actor` | 本地 Actor face recognition |
| `Start Gemini File Upload` | 创建 Gemini file upload |
| `Upload Video Bytes to Gemini` | 上传 video binary |
| `Get Gemini File Status` | polling file processing status |
| `Analyze Video with Gemini` | 取得 video evidence |
| `Extract Caption Variables` | 生成 caption variables |
| `Render Caption Template` | 渲染最终 caption |
| `Respond to Webhook` | 返回既有 response contract |

当前限制：workflow 会拒绝尚未有 adapter 的非-Gemini provider。只在页面选择 provider 不会自动创造新的 n8n adapter。

### Local ASR/OCR workflow

File:

```text
n8n/workflows/ai-social-caption.json
```

主要行为：

1. 保存 video 到 n8n temporary directory。
2. 使用本地 FFmpeg whisper.cpp 进行 ASR。
3. 使用本地 OCR 取得 visible text（如果可用）。
4. 把 transcript/OCR text 交给 caption extraction node。
5. 返回与现有 Publisher contract 兼容的 caption result。

Local ASR/OCR 依赖本机配置：

- FFmpeg。
- FFprobe。
- whisper.cpp compatible `ggml` model。
- Python 与需要的 actor recognition dependencies（如果启用 Actor recognition）。
- `N8N_PROJECT_ROOT`、`PUBLISHER_PROJECT_ROOT` 和 local temp directory。

不要把本机的 Whisper model path、FFmpeg path 或 project root 写入共享手册以外的 settings response，也不要复制到另一台设备后直接使用。

### Webhook activation rule

`ai-social-caption-gemini-video.json` 与 `ai-social-caption.json` 使用相同 webhook path `ai-social-caption`。

必须保持：

- 同一时间只有一个对应 webhook workflow active。
- 切换 workflow 后做一次 webhook smoke test。
- 旧 workflow 保留为可恢复版本，不能未经确认删除。

## [VALIDATION_PROTOCOL]

### 1. Static validation

执行：

```powershell
node --check server.js
node --test tests/*.test.js
node --test n8n\workflows\*.test.mjs
```

检查 workflow JSON：

```powershell
Get-Content -Raw -LiteralPath 'n8n\workflows\ai-social-caption-gemini-video.json' | ConvertFrom-Json | Out-Null
Get-Content -Raw -LiteralPath 'n8n\workflows\ai-social-caption.json' | ConvertFrom-Json | Out-Null
```

预期：所有命令成功；JSON 可解析；没有因为 API/model 切换破坏既有 contract。

### 2. Secret scan

只能扫描 workflow source 是否意外出现 secret-like content，不要把 `.env` 内容输出到终端：

```powershell
rg -n --hidden --glob '!logs/**' --glob '!temp/**' --glob '!output/**' --glob '!profiles/**' --glob '!backups/**' "AIza|sk-[A-Za-z0-9]|BEGIN (RSA|OPENSSH|PRIVATE)|x-api-key\s*[:=]" n8n\workflows data\settings.json
```

预期：没有真实 key、private key、token 或 credential value。

### 3. Provider connection test

在 n8n UI 或系统提供的 provider test 中测试：

- credential 可用。
- API endpoint 可连接。
- model 可访问。
- provider 返回状态成功。
- provider 没有返回 authentication、permission、quota 或 model-not-found error。

记录：

```text
Provider:
Credential reference:
n8n credential name:
Model:
Test time:
Result:
Error summary without secrets:
```

### 4. Test video caption generation

使用 test video 调用现有 caption generation test flow。

必须确认 response 包含并且值正确：

- `success`
- `title`
- `script`
- `caption`
- `tags`
- `provider`
- `model`
- `fallbackUsed`
- `actorMatch`（如果启用 Actor recognition）

必须确认：

- caption 使用新的 provider/model。
- transcript/OCR evidence 可追溯。
- caption 没有编造未被 video 支持的价格、库存、贷款、地址、电话、优惠或性能。
- JSON response 可以被现有 n8n normalizer 解析。
- test 不创建 Schedule。
- test 不真实发布到 TikTok。

### 5. Fallback test

使用安全测试方式让 primary model 返回 provider/model error，然后确认：

1. fallback model 被调用。
2. `fallbackUsed` 为 `true`。
3. 最终 caption contract 仍完整。
4. 所有 fallback 失败时返回明确错误。
5. 不会回到已经失败的 model。

### 6. Live-use confirmation

只有以下条件全部满足，才可以报告“新 API/model 已生效”：

- n8n credential binding 已确认。
- provider connection test 成功。
- test video caption generation 成功。
- response 的 provider/model 与新设置一致。
- fallback test 成功或明确记录 provider 不支持 fallback。
- settings 重新读取后仍是新值。
- 没有 secret 泄露。

## [ROLLBACK_PROTOCOL]

### 修改前保存的内容

修改前记录：

- 当前 `data/settings.json` 的非-secret profile snapshot。
- 当前 active workflow name、active 状态和 webhook path。
- 当前各 node 的 credential name/type，不记录 credential ID 或 secret value。
- 当前 primary/fallback model。
- 当前 provider test result。

不要把包含 encrypted credential data 的 n8n export 当作共享 backup。

### 触发 rollback 的条件

出现以下任一情况就 rollback：

- provider authentication 失败。
- model not found。
- quota 或 permission 失败。
- workflow JSON 无法解析。
- webhook response contract 破坏。
- text-only provider 收到 video binary。
- fallback 进入错误 provider 或重复失败 model。
- 页面保存值与实际 n8n 使用值不一致。
- response、log 或文件中出现 secret。

### Rollback 顺序

1. 停止使用新 profile 生成 caption。
2. 恢复上一组 primary/fallback model。
3. 恢复旧 n8n credential binding。
4. 恢复正确的 active workflow。
5. 重新执行 provider connection test。
6. 重新执行 test video caption generation。
7. 重新读取 `/settings/tiktok-post`。

完成标准：旧配置可用、旧 workflow contract 恢复、没有删除用户的 caption、Schedule、Actor、tag 或 media data。

## [SECURITY_RULES]

执行本手册时：

- API key 只存在 n8n credential store 或受保护的 server environment。
- 不把 API key、token、cookie、webhook secret、database credential 写入 Markdown。
- 不把 secret 放进 browser request、workflow JSON、prompt、model field 或 command argument。
- 不把 n8n encrypted credential export 上传到聊天、GitHub 或其他设备。
- 不把 `.env`、browser profile、logs、uploads、database dump 或 temp media 复制给其他 AI。
- 可以分享 provider name、model name、credential reference 和 error summary，但必须去除 secret value。
- 只记录绝对路径的类型和用途；不要把包含用户资料的路径内容传给外部 AI。
- provider endpoint 必须属于已批准的 provider adapter；不要通过任意用户输入 endpoint 形成未经检查的 SSRF 或 secret forwarding。
- prompt 可以调整语气、语言和结构，但必须保留 evidence-only、JSON contract 和安全销售规则。
- API/model 切换不能顺便改变 Facebook publishing、TikTok login、browser profile、database ownership 或 Schedule 状态。

## [AI_EXECUTION_CHECKLIST]

当另一台设备上的 AI 收到“更换 TikTok API/model”的请求时，必须按此顺序执行：

### Phase 1 — Inspect

- [ ] 确认当前项目根目录。
- [ ] 读取项目规则文件和本手册。
- [ ] 检查当前 TikTok settings。
- [ ] 检查 active n8n workflow。
- [ ] 检查目标 provider adapter 是否存在。
- [ ] 检查目标 model capability。
- [ ] 记录旧配置的非-secret rollback snapshot。

完成条件：目标 provider、credential、model 和 workflow path 都已明确。

### Phase 2 — Configure

- [ ] 在 n8n credential store 创建或更新 credential。
- [ ] 绑定正确 workflow nodes。
- [ ] 确认同一 webhook path 只有一个 active workflow。
- [ ] 在 TikTok Post settings 修改 provider、credential reference、model 和 fallback。
- [ ] 保存前确认 prompt、template 和 JSON contract 没有被破坏。

完成条件：新配置已保存，但不能仅凭保存成功报告完成。

### Phase 3 — Validate

- [ ] 运行 static validation。
- [ ] 运行 secret scan。
- [ ] 运行 provider connection test。
- [ ] 上传 test video。
- [ ] 运行 caption generation test。
- [ ] 核对实际返回的 provider 和 model。
- [ ] 运行 fallback test。
- [ ] 确认没有 Schedule 或真实 TikTok publish。

完成条件：新 provider/model 在实际 caption response 中出现，并且所有 required fields 正常。

### Phase 4 — Report

报告必须区分：

- `Confirmed`: 有实际 response、n8n execution 或 settings read-back 支持。
- `Not verified`: 只完成 static check，尚未运行真实 provider/test video。
- `Blocked`: 缺 credential、quota、permission、adapter 或 n8n access。
- `Rollback`: 已恢复旧 credential/model/workflow 的具体证据。

禁止使用以下表达代替验证：

- “workflow JSON 没问题，所以 API 已生效”。
- “页面保存成功，所以 n8n 已使用新 model”。
- “provider 名称正确，所以 credential 一定正确”。

## [CHANGE_RECORD_TEMPLATE]

每次 API/model 调整完成后，保留以下非-secret记录：

```text
Date/time:
Project root:
Provider before:
Model before:
Fallback before:
Credential reference before:
n8n credential name before:

Provider after:
Model after:
Fallback after:
Credential reference after:
n8n credential name after:
Active workflow:
Webhook path:

Provider connection test:
Test video caption generation:
Fallback test:
Settings read-back:
Secret scan:
Rollback reference:
Unverified items:
```

API key、credential ID、webhook secret、cookie、database password 和完整 n8n credential export 不得写入这份记录。

## [NON_GOALS]

本手册不会自动：

- 创建 provider adapter。
- 修改 n8n workflow。
- 修改 TikTok settings。
- 修改 model。
- 自动绑定 n8n credential。
- 运行真实 TikTok publish。

如果目标 provider 只有 UI catalog entry、没有经过验证的 workflow adapter，AI 必须报告为 `Blocked: adapter unavailable`，不能声称切换完成。
