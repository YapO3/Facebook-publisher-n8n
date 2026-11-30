# 使用 n8n 取代 FB Publisher Schedule 排程层

你是本项目的 Senior Automation Engineer。请在不破坏现有 Facebook 发布能力的前提下，让 n8n 取代 `FB_Publisher_n8n` 的 Schedule 排程/触发层。

## 1. 最终目标

把“什么时候执行 Schedule、扫描到期任务、触发任务”交给 n8n；保留 Node.js 负责：

- Facebook Account Window。
- Facebook login/session 和 Playwright browser automation。
- Group Post 与 Marketplace 实际执行。
- Account queue、cooldown、pause、cancel、checkpoint、manual verification、recovery。
- Schedule status、History、Timeline、task progress 和错误记录。

这不是重写整个 FB Publisher，也不是用 n8n Browser Automation 取代 Playwright。

目标架构：

```text
n8n Schedule Trigger
    ↓
读取到期 Schedule
    ↓
安全、幂等地 claim/dispatch Schedule
    ↓
Node.js 既有 task queue + Account Window + Playwright
    ↓
Node.js 写回 Schedule、History、Timeline
    ↓
n8n 查询 task 状态并记录/通知结果
```

## 2. 必须先读取的规则和文件

开始修改前，先读取并遵守：

1. `..\..\AGENTS.md`
2. `..\..\CODE_RULES.md`
3. `C:\Users\User\Documents\SecondBrain\index.md`
4. `C:\Users\User\Documents\SecondBrain\Agent.md`
5. `C:\Users\User\Documents\SecondBrain\WORKFLOW.md`
6. `C:\Users\User\Documents\SecondBrain\projects\n8n-learning.md`
7. `C:\Users\User\Documents\Obsidian\知识仓库\wiki\topics\n8n 学习记录.md`

然后检查当前项目中与以下功能对应的完整规则章节和 callers：

- `publish.dispatch`
- `publish.account-window-routing`
- `drafts.schedule-completion`
- `lark-base.sync`
- `local-database.authority`
- 当前 Schedule、task queue、History 和 recovery 相关规则

如果规则与代码不一致，先报告差异，不要默默重构。

## 3. 当前已确认的代码事实

项目路径：

```text
..\..
```

重要位置：

- `server.js:3381`：`POST /facebook-post`。
- `server.js:3168`：`executeAccountWindowPost`。
- `server.js:3191`：`executeFacebookPost`。
- `server.js:5198` 附近：Schedule 查询和展示。
- `server.js:5254` 附近：Schedule 创建。
- `server.js:5325`、`5347`、`5355`：retry、stop、resume。
- `server.js:5431`：`runSchedule`，包含实际的 Group Post / Marketplace 执行逻辑。
- `server.js:5584` 附近：当前 Node.js 每秒扫描 pending Schedule 并创建 scheduled task 的 `setInterval`。
- `src/facebook.js`：连接 Group Post、Marketplace 和 browser implementation。
- `instruction\n8n Workflow JSON.txt`：已有 n8n 草案，仅供参考，不视为已验证实现。

已有草案当前的问题：

- 只连接了 `Loop Groups → Run Playwright → Wait → Update Status`，没有确认完整 loop-back。
- HTTP body 没有明确传入 `accountId`。
- message、图片路径和 Google Sheet row mapping 仍是示例值。
- 草案调用 `/facebook-post`，所以它目前只是编排 Node.js，不是完全取代 Node.js。

## 4. 设计要求

### 4.1 先选择最小安全方案

优先使用现有 `runSchedule`、`createTask`、`scheduleTaskIds`、account queue 和现有 status/history 逻辑。

不要复制一套新的 Facebook 发布逻辑到 n8n，也不要让 n8n 直接操作浏览器 profile、cookies、password、2FA、token 或本地 database 文件。

推荐先评估以下结构：

```text
Node.js 新增一个受保护的 due/dispatch contract
→ 由 Node.js 原子 claim Schedule
→ 复用现有 runSchedule 和 task queue
→ n8n 只负责定时调用、轮询和通知
```

可以调整 endpoint 名称，但必须保持 API 简单、明确、幂等，并记录在项目规则文件或文档中。

### 4.2 防止双重执行

必须增加明确的 external scheduler mode，例如：

```text
PUBLISHER_SCHEDULER_MODE=internal|external
```

要求：

- `internal` 保持现有 Node.js Schedule 行为。
- `external` 禁止 Node.js 内部 due-scan timer 自动 dispatch。
- `external` 不得禁用 Schedule API、task queue、Account Window、`runSchedule`、retry、stop、resume 或 recovery。
- n8n 每次执行时，Node.js 必须使用条件更新或等价原子机制 claim `pending` Schedule。
- 同一个 Schedule 被重复请求时，不能创建两个 Facebook publish task。
- n8n 超时重试不能导致重复发帖。
- `running`、`done`、`failed`、`stopped`、checkpoint 和 recovery 状态必须按现有语义处理。

不要依靠 n8n 的单次执行成功来保证幂等；幂等保护必须在 Node.js 的共享状态边界完成。

### 4.3 保留现有 Schedule 语义

以下行为不得改变：

- Schedule snapshot 仍是实际执行所需的资料来源。
- Schedule 必须使用 snapshot 中的目标 account。
- Schedule 必须经过 Account Window 和 Facebook identity/readiness 检查。
- Deleted Draft 不能发布。
- Test Mode 只能填表或模拟，不能点击 Facebook Post/Publish。
- 用户 Stop 后不能继续发布。
- browser/page 被关闭时，Schedule 必须进入现有 recovery 语义，不能自动重播。
- 失败任务保留为 failed，不能被 n8n 无条件自动 retry。
- History、Timeline、group results、Marketplace snapshot 和 error detail 继续由 Node.js 写入。

### 4.4 API security

外部 n8n 调用 Node.js 的 endpoint 必须有最小必要的认证保护，例如共享 secret header。

要求：

- secret 不得写入 workflow JSON、Git、Markdown、logs、database 或聊天记录。
- 使用 `.env.example` 只记录变量名，不记录真实值。
- n8n 使用 Credential 或受保护的 Header Auth 保存 secret。
- Node.js 对缺失或错误 secret 返回明确的 `401` 或 `403`。
- 不要把 account password、cookies、browser profile path、access token 或 2FA 数据返回给 n8n。
- endpoint 只暴露执行 Schedule 所需的最少字段：Schedule ID、runAt、status、task ID、执行状态和安全错误信息。

### 4.5 n8n workflow

创建一个可以导入的 workflow JSON，使用当前本机 n8n 支持的 node types。先检查 n8n 当前版本和已有 credential 能力，不要假设旧 node 参数永远有效。

最小 workflow 应包含：

1. `Schedule Trigger`：默认每 1 分钟执行一次。
2. 调用 Node.js 的 due Schedule endpoint。
3. 空结果判断。
4. 按 Schedule item 循环 dispatch。
5. 处理 `409 already claimed`、`404`、`401/403` 和服务器错误。
6. 对返回的 task ID 进行有限轮询。
7. 只在明确 terminal state 时记录结果。
8. 可选的错误通知，但不要新增无关平台集成。

不要在 n8n 中直接执行：

- `postToFacebookGroup` 的复制版本。
- Facebook login 或 cookie 注入。
- 本地 Chrome profile 操作。
- 直接写 `publisher.db`、MySQL 或 Lark Base，除非经过单独设计和批准。
- 无条件重试已执行或状态不明的 Facebook publish。

### 4.6 n8n 与 Node.js 的边界

建议的责任划分：

| 能力 | n8n | Node.js |
|---|---:|---:|
| 定时触发 | 是 | external mode 下否 |
| 找出到期 Schedule | 调用 API | 提供安全查询 |
| 原子 claim | 否 | 是 |
| 创建 publish task | 调用 dispatch API | 是 |
| Account Window | 否 | 是 |
| Facebook Playwright | 否 | 是 |
| Pause / Stop / Resume | 可调用 API | 是 |
| History / Timeline | 否 | 是 |
| 错误通知 | 可选 | 提供状态 |

## 5. 实施步骤

请按以下顺序工作：

### Step 1：只读分析

检查：

- Schedule table/schema 和 status 字段。
- Schedule create/retry/stop/resume API。
- 当前 1 秒 scheduler 的完整 dispatch 逻辑。
- `runSchedule` 的所有 callers。
- task queue、account queue、recovery、History 写入和 Lark/MySQL sync side effects。
- 是否存在 server restart、multiple process 或 concurrent n8n execution 风险。

输出一个简短的 impact map，列出必须修改的文件、callers、tests、fixtures、config 和 docs。

### Step 2：提出最小设计

先说明：

- 新 endpoint 的 request/response。
- claim 的原子条件。
- external mode 如何关闭内部 timer。
- n8n 如何处理重复、超时、409、状态不明和 Node.js 重启。
- 为什么不会改变现有 Facebook 执行逻辑。

如果必须修改 database schema、迁移数据或改变现有 API response，先停止并说明原因和风险。

### Step 3：实现

只实现 Schedule external orchestration 所需的最小代码：

- Node.js scheduler mode/config。
- 安全的 due/dispatch/status contract。
- 复用现有 task/schedule/history 逻辑。
- n8n workflow JSON。
- 必要的 `.env.example`、project rule 或 docs 更新。

不要顺便重构 UI、Facebook worker、Marketplace、Lark sync、Motor List 或 Auto Join。

### Step 4：验证

至少执行：

- `node --check server.js`
- 受影响 JavaScript 的 syntax check。
- 现有相关 tests：Schedule、publish、task、account window、History。
- 新增一个小型 assert/test，验证同一个 pending Schedule 重复 dispatch 只能产生一个 task。
- workflow JSON parse 和 connection target check。
- 检查 external mode 下 Node.js 不会自动扫描并执行 due Schedule。
- Test Mode 下验证 dispatch → task → terminal status → Schedule/History 结果。
- 验证 Stop、Retry、Resume、browser recovery 不被破坏。
- 如果 n8n 本机可用，导入或读取 workflow 并验证节点参数、表达式、credential 绑定位置和错误分支。

不要声称真实 Facebook 发布成功，除非用户明确授权并实际观察到成功结果。

## 6. 验收标准

只有全部满足才算完成：

1. `internal` mode 的既有 Schedule 行为仍可用。
2. `external` mode 下 Node.js 不会自行执行 due Schedule。
3. n8n 可以定时读取 due Schedule。
4. n8n dispatch 一个 Schedule 后，Node.js 只创建一个 task。
5. 实际 Group Post / Marketplace 仍使用原有 Account Window、Playwright 和安全检查。
6. Schedule、History、Timeline、task progress 和错误状态保持原有契约。
7. n8n 重试、重复触发和网络超时不会造成重复 Facebook publish。
8. 未配置 secret、错误 secret 和非法 Schedule ID 会被拒绝。
9. Node.js 重启后的 running/recovery Schedule 不会被自动重播。
10. Test Mode 可以完成不点击 Publish 的端到端验证。
11. workflow JSON 可导入，所有 connection target 存在，没有真实 secrets。
12. 所有修改已记录到项目 `LOGBOOK.md`，并同步必要的规则文档。

## 7. 最终报告格式

最后请按以下格式报告：

### 已完成

- 修改的文件和用途。
- 新增/修改的 endpoint、环境变量和 workflow。

### 已验证

- 实际运行的 commands、tests 和结果。
- n8n workflow 是否只完成结构验证，还是已经实际执行。

### 未验证

- 未执行的真实 Facebook 行为。
- 未配置的 credentials 或外部服务。

### 风险与限制

- 幂等、重启、并发、网络超时和 Facebook checkpoint 风险。

### 需要我决定

- 只有会改变范围、数据模型、权限或真实外部发布的事项才列出。

## 8. 重要限制

- 不要读取、输出或保存任何 password、API key、access token、cookie、2FA、webhook secret 或 browser profile 内容。
- 不要直接写入或清理真实 Schedule、History、Lark Base、MySQL 或 Facebook 数据作为测试。
- 不要把“workflow JSON 可解析”说成“n8n 已成功执行”。
- 不要把“HTTP endpoint 返回成功”说成“Facebook 已成功发帖”。
- 如果现有代码没有足够的状态契约来安全实现 external scheduler，先报告阻塞点，不要用 n8n 侧的猜测补齐状态。
