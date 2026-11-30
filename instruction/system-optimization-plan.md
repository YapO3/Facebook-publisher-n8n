# FB Publisher System Optimization Plan

检查日期：2026-09-02  
项目：`facebook-playwright-worker`

## 1. 文档目的

本文档用于重新整理当前 FB Publisher 系统，目标是：

- 减少用户需要理解的页面和操作。
- 保留发布、账号、Groups、Queue、History 等核心能力。
- 让每一个任务的目标账号、内容、Groups 和执行状态都清楚可见。
- 让系统看起来更整齐、更舒服、更容易学习。
- 合并职责重复的模块。
- 将高风险或低频功能移到 Advanced 区域。
- 为后续 UI 和功能优化提供统一设计依据。

## 2. 本次范围

### 排除范围

本次优化不包含以下功能：

- `List`
- `Poster Store`
- 由 `List` 进入的 `Poster Generator`

这些文件不建议立即删除，只是不参与本次主要导航、流程和界面设计。删除前仍然需要确认是否有其他外部使用者或历史数据依赖。

### 纳入范围

- Overview / Home
- Group Post
- Marketplace
- Drafts
- Schedule / Queue
- History
- Reports
- Accounts
- Account Windows
- Groups
- Account Links
- Auto Join Groups
- Settings
- Desktop Mode、Browser Mode 和关闭流程
- 本地上传媒体和任务日志

## 3. 已确认的系统定位

当前系统不是单一的自动发帖脚本，而是一个本地运行的 Facebook 内容发布与任务管理平台。

系统主要完成以下工作：

1. 选择一个保存的 Facebook account。
2. 使用对应的 Account Window 和 Persistent Profile。
3. 准备 Group Post 或 Marketplace listing。
4. 上传图片或视频。
5. 选择 Groups 和发布方式。
6. 立即执行或加入 Schedule。
7. 通过任务队列执行 Facebook automation。
8. 记录 Posted、Failed、Checkpoint、Stopped 或 Test 状态。
9. 在 History 和 Reports 中查看结果。

技术结构：

| 层级 | 当前实现 | 主要职责 |
|---|---|---|
| Desktop | Electron、`desktop/main.js` | 显示桌面窗口、启动和关闭 server |
| Server | Express、`server.js` | API、任务队列、Schedule、SQLite、文件处理 |
| Automation | Playwright、`src/` | Facebook 登录状态、身份检查、Group / Marketplace 操作 |
| Frontend | Vanilla JavaScript、HTML、CSS | 页面、表单、状态、任务 polling 和 SSE |
| Data | SQLite + JSON | Drafts、Schedules、History、Groups、Accounts、Settings |
| Media | `uploads/` | 用户上传的图片、视频和本地媒体引用 |

## 4. 当前数据规模

本次只读检查发现：

- Accounts：6
- Account Window 配置：6
- Groups：18
- Group Sections：4
- Group Folders：2
- Drafts：49
- Schedules：71
- History：1,381
- Timeline：1,392
- Auto Join Runs：54
- Auto Join Items：10,620

这些数据说明系统已经被实际使用，不应该直接大范围删除功能。更合理的方式是保留核心功能、减少页面复杂度，并把低频功能收进 Advanced 区域。

## 5. 当前模块分析

### 5.1 Overview / Home

#### 当前职责

- 显示发布活动统计。
- 显示最近的 Live、Test 和 Other activity。
- 从 History 和 Timeline 读取数据。

#### 当前问题

- Home 主要是图表，不能快速告诉用户哪些任务需要处理。
- `Worker ready` 容易被理解为所有账号和 Account Window 都正常。
- History 和 Timeline 数据较多时，首页会读取大量记录。

#### 建议设计

Overview 应该变成“任务控制中心”，优先显示：

- Queued tasks
- Running tasks
- Next scheduled task
- Failed / Blocked tasks
- Account Window health
- Media issue
- Backup status

首页最重要的问题是：

> 现在有什么需要我处理？

建议保留一个简洁活动图，但不要让图表成为页面主体。

### 5.2 Group Post

#### 当前职责

- 输入文字。
- 选择图片或视频。
- 选择 Groups。
- 选择 Account Window。
- 进入 Post Now 或 Schedule 流程。

#### 建议

Group Post 不应该继续作为一个完全独立的发布系统，而应该成为 `Create Post` 的一种发布类型。

Group Post 的专属字段：

- Message
- Groups
- Images / Videos

共同字段：

- Account Window
- Review
- Test Mode
- Wait time
- Post Now
- Schedule

### 5.3 Marketplace

#### 当前职责

- 填写 Marketplace listing。
- 选择 Vehicle type、Make、Model、Year、Mileage、Price 和 Location。
- 可选择 Groups。
- 使用 Account Window 执行。

#### 建议

Marketplace 应继续保留，但使用统一的 Create Post 流程。

Marketplace 的专属字段应该只在选择 Marketplace 后出现，不要一开始把大量字段全部展示。

建议字段顺序：

1. Listing type
2. Vehicle information
3. Price and location
4. Description
5. Media
6. Optional Groups
7. Review

Marketplace 的 Groups 是 optional，不应该被错误地当成必填条件。

### 5.4 Drafts

#### 当前职责

- 保存 Group Post 和 Marketplace draft。
- 编辑 Draft。
- 删除 Draft。
- 从 Draft 进入 Schedule。
- 恢复 Marketplace account 和 listing fields。

#### 建议

Drafts 不应该作为独立一级工作概念，而应该成为 Queue 的一个 Tab。

建议名称：

```text
Queue
├── Drafts
└── Scheduled
```

Draft 卡片应该显示：

- Title
- Group Post / Marketplace
- Target Account Window
- Media count
- Last modified
- Edit
- Schedule
- Delete

### 5.5 Schedule

#### 当前职责

- 创建立即执行的 Schedule。
- 创建未来 Schedule。
- 显示任务状态。
- Retry failed / stopped task。
- Stop task。
- Resume frozen schedule。
- Pause / Resume all tasks。

#### 建议

Schedule 与 Drafts 合并成 Queue，但保留两个 Tab。

Queue 的顶部应该有：

- All
- Drafts
- Scheduled
- Running
- Needs attention

Schedule 卡片需要清楚显示：

- Account Window
- Run time
- Publish type
- Groups count
- Current status
- Next action

### 5.6 History

#### 当前职责

- 保存每次发布结果。
- 保存错误。
- 保存 Groups。
- 保存 Marketplace snapshot。
- 显示 Retry、Test、Live、Stopped 等状态。

#### 当前风险

History 当前已有 1,381 条记录，API 仍然一次性返回全部数据。长期使用后会影响加载速度和查找体验。

#### 建议

History 与 Reports 合并为 `Results`：

```text
Results
├── History
└── Insights
```

History 负责逐条记录；Insights 负责统计分析。

建议增加：

- Server-side pagination
- Date range filter
- Account filter
- Publish type filter
- Status filter
- CSV export
- Archive old records
- Failure reason summary

### 5.7 Reports

#### 当前职责

- 根据 Accounts 和 History 计算统计。
- 显示成功率、失败数量、发布类型和趋势。

#### 建议

Reports 不需要独立一级导航，改为 Results 页面中的 `Insights` Tab。

建议统计内容：

- Total attempts
- Live posted
- Test-filled
- Failed
- Checkpoint / blocked
- Success rate
- Account comparison
- Group comparison
- Daily trend
- Failure reasons

### 5.8 Accounts

#### 当前职责

- 添加、编辑和删除账号。
- Check account。
- Check Groups。
- Switch account。
- Detect current account。
- 查看 Account Status。

#### 建议

Accounts 和 Account Windows 应该合并成 `Account Center`。

每个账号只显示一行，但状态要完整：

```text
Account name
├── Account Window: Open / Closed
├── Profile: configured profile name
├── Facebook identity: Verified / Not checked
├── Status: Ready / Needs setup / Blocked
├── Linked Groups: number
└── Actions: Open · Check · Status · Settings
```

账号管理的核心目标应该是：

> 这个账号现在能不能安全发布？

### 5.9 Account Windows

#### 当前职责

- 每个账号绑定独立 Persistent Profile。
- 每个账号使用独立 Browser Context。
- 保护账号之间的 session 隔离。
- 保证同一个账号的任务串行。

#### 当前评价

这是目前系统中比较正确、应该保留的架构方向。

所有 Group Post、Marketplace、Schedule 和 Retry 都应该继续使用目标账号的 Account Window，不应该回退到共享 browser 或新 tab。

#### 建议

不要让用户单独理解“Accounts”和“Account Windows”两个页面，而是在 Account Center 内完成：

- Configure
- Open
- Focus
- Check identity
- View status
- Disable
- Close

### 5.10 Groups

#### 当前职责

- 保存 Groups。
- 添加、编辑、删除 Groups。
- Section / Folder 分类。
- Reorder。
- Bulk move、copy、delete。
- Account Links。
- Join / Leave。

#### 建议

Groups 保留为 Manage 区域中的一个主要 Tab，并分为：

```text
Groups
├── Groups
└── Account Access
```

Groups Tab 管理 Group 本身；Account Access Tab 管理账号和 Group 的关系。

不要把 Group 分类、Account Links 和发布选择全部混在一个页面中。

### 5.11 Auto Join Groups

#### 当前职责

- 从 Excel 导入 Facebook Group links。
- 生成 Import preview。
- 设置 Safety cap、Start index 和 Cooldown。
- 批量 Join。
- 遇到 checkpoint 或 membership question 时暂停。
- 导出独立 CSV。

#### 建议

Auto Join 不建议和 Groups 合并，因为它包含真实 Join 行为，风险和数据模型都不同。

建议移动到：

```text
Advanced Tools
└── Auto Join Groups
```

建议增加：

- Run history。
- Search old runs。
- Delete preview。
- Cleanup old runs。
- Resume after restart。
- 清楚显示实际使用的 Account Window。
- 清楚区分 preview、queued、running、paused、completed、failed 和 checkpoint。

如果业务主要是发布广告，而不是扩大 Group 覆盖，Auto Join 可以默认隐藏，仅通过 feature flag 启用。

### 5.12 Settings

#### 当前职责

- Test Mode。
- Auto-close。
- Live Log。
- Schedule card density。
- Typing / Paste Mode。
- Paste cooldown。
- Account switch cooldown。
- Admin Mode。
- Dealership information。
- Theme 和 UI scale。

#### 建议重新分组

```text
Settings
├── Safety
│   ├── Test Mode
│   ├── Wait between posts
│   ├── Account switch cooldown
│   ├── Auto-close
│   └── Input behavior
├── Appearance
│   ├── Theme
│   ├── UI scale
│   ├── Live Log visibility
│   └── Queue density
├── Business
│   └── Dealership information
└── Advanced
    └── Admin Mode
```

普通用户默认只看到 Safety、Appearance 和 Business。

### 5.13 Desktop Mode、Browser Mode 和关闭流程

#### 当前职责

- Browser Mode 启动 Express 和浏览器。
- Desktop Mode 使用 Electron 显示控制面板。
- `Off` 和桌面窗口 Close 使用 graceful shutdown。

#### 建议

用户不需要理解两个运行模式的技术差异。启动入口应该只有一个主要选择：

```text
FB Publisher
├── Normal use: Desktop Mode
└── Troubleshooting: Browser / Debug Mode
```

关闭按钮继续保留，但名称建议统一为：

```text
Turn off Publisher
```

关闭前显示：

- Running tasks count。
- Pending schedules count。
- 是否有未保存 Draft。
- Confirm / Cancel。

## 6. 推荐的新导航结构

当前导航项目较多，建议改成：

```text
Overview
Create Post
Queue
Results
Manage
  Accounts
  Groups
Advanced Tools
  Auto Join
Settings
```

### 导航映射

| 当前页面 | 新位置 |
|---|---|
| Home | Overview |
| Group Post | Create Post > Group Post |
| Marketplace | Create Post > Marketplace |
| Drafts | Queue > Drafts |
| Schedule | Queue > Scheduled |
| History | Results > History |
| Reports | Results > Insights |
| Accounts | Manage > Accounts |
| Account Windows | Manage > Accounts > Window settings |
| Groups | Manage > Groups |
| Account Links | Manage > Groups > Account Access |
| Auto Join Groups | Advanced Tools > Auto Join |
| Settings | Settings |

`List` 和 `Poster Store` 不加入新导航。

## 7. 推荐的统一发布流程

```mermaid
flowchart LR
    A[Create Post] --> B[Choose type]
    B --> C[Content]
    C --> D[Media]
    D --> E[Audience]
    E --> F[Review]
    F --> G{Run mode}
    G --> H[Post Now]
    G --> I[Schedule]
    H --> J[Queue]
    I --> J
    J --> K[Running]
    K --> L[Posted]
    K --> M[Failed]
    K --> N[Blocked]
    K --> O[Stopped]
```

### Step 1：Choose type

只让用户选择：

- Group Post
- Marketplace

### Step 2：Content

Group Post：

- Message editor

Marketplace：

- Listing information
- Price
- Location
- Description

### Step 3：Media

- 图片和视频上传。
- 显示数量。
- 显示缺失媒体。
- 提供 Remove。
- 文件太大或格式错误时立即显示原因。

### Step 4：Audience

- 选择 Account Window。
- 显示 Facebook identity 状态。
- Group Post 必须选择 Groups。
- Marketplace 的 Groups 为 optional。

### Step 5：Review

显示最终执行摘要：

- Account Window。
- Facebook identity。
- Publish type。
- Message / listing summary。
- Media count。
- Groups count。
- Test Mode。
- Schedule time。

### Step 6：Run mode

- Post Now。
- Schedule。
- Save Draft。

用户按下最终按钮前，必须知道：

> 哪个账号、发什么内容、发到哪里、什么时候执行。

## 8. 第一次使用流程

```mermaid
flowchart TD
    A[Start Publisher] --> B[Overview]
    B --> C[Account Center]
    C --> D[Configure Account Window]
    D --> E[Open Facebook Window]
    E --> F[User manually logs in]
    F --> G[Check Facebook identity]
    G --> H[Sync Groups]
    H --> I[Account Ready]
    I --> J[Create first Draft]
```

建议在 Overview 直接显示 Setup Checklist：

```text
Account setup
✓ Account record exists
✓ Account Window configured
✓ Facebook Window opened
✓ Facebook identity verified
✓ Groups synchronized
✓ Ready to publish
```

不要让用户自行猜测“应该先去 Accounts 还是 Account Windows”。

## 9. Queue 流程

```mermaid
flowchart TD
    A[Saved Draft] --> B{Action}
    B --> C[Edit]
    B --> D[Schedule]
    D --> E[Scheduled]
    E --> F[Waiting]
    F --> G[Running]
    G --> H[Posted]
    G --> I[Failed]
    G --> J[Checkpoint]
    G --> K[Stopped]
    I --> L[Retry]
    J --> M[Manual review]
    M --> N[Resume]
```

Queue 页面应该始终显示下一步动作，而不是只显示技术状态。

| 状态 | 用户能做什么 |
|---|---|
| Draft | Edit、Schedule、Delete |
| Scheduled | View、Reschedule、Stop |
| Waiting | View details、Stop |
| Running | View progress、Stop |
| Failed | View error、Retry |
| Checkpoint | Open Facebook Window、Manual review、Resume |
| Stopped | Retry、Delete |
| Posted | View result、Open History |

## 10. Results 流程

Results 页面建议分两个 Tab：

### History Tab

每条记录显示：

- Title。
- Account Window。
- Group / Marketplace。
- Groups count。
- Time。
- Status。
- Error summary。
- View details。
- Retry if allowed。

### Insights Tab

显示：

- Total attempts。
- Posted。
- Failed。
- Blocked。
- Test-filled。
- Success rate。
- Account comparison。
- Group comparison。
- Failure reasons。

## 11. 必须优先修复的功能问题

### P0：发布结果不能错误显示为成功

Group automation 可能返回：

- `not_logged_in`
- `group_unavailable`
- `checkpoint`
- `posted`

服务端需要统一转换所有结果。不能只处理部分状态。

建议状态模型：

```text
queued
running
posted
partial
failed
checkpoint
stopped
test-filled
```

转换建议：

| Automation result | Task result |
|---|---|
| `posted` | Posted |
| `ready_to_post` | Test-filled |
| `not_logged_in` | Failed |
| `group_unavailable` | Failed |
| `checkpoint` | Checkpoint |
| Some Groups succeed, some fail | Partial |
| All Groups fail | Failed |

### P0：一个逻辑任务不能产生大量重复 History

一次 Group Post 选择多个 Groups 时，建议生成：

```text
One History record
├── Overall status
├── Total Groups
├── Posted count
├── Failed count
├── Blocked count
└── Per-group results
```

这样用户能看到一次完整任务，而不是多条相似标题。

### P0：移除明文 Facebook password

当前 `src/accounts.js` 会把账号资料写入 `data/accounts.json`，其中包含 `password` 字段。

建议优先采用：

1. 发布只使用 Account Window。
2. 用户在对应 Facebook Window 中手动登录。
3. Publisher 不再保存 Facebook password。

如果确实必须支持自动登录，再考虑 Windows Credential Manager 或 DPAPI。不要继续把 password 直接写入普通 JSON。

### P1：Backup / Restore

建议增加 Backup Center：

- Backup SQLite。
- Backup Drafts。
- Backup Schedules。
- Backup History。
- Backup Groups。
- Backup Account Window config。
- 排除 password、cookies、tokens 和 browser profile。
- Restore 前自动创建当前数据副本。
- Restore 前显示文件清单并要求确认。

### P1：Account Readiness Dashboard

每个账号应该有明确的发布准备状态：

- Account Window configured。
- Profile accessible。
- Facebook login detected。
- Facebook identity verified。
- Groups available。
- Current task。
- Last checked。
- Can publish。

### P1：History 和 Schedule 数据管理

建议增加：

- Server-side pagination。
- Date filter。
- Account filter。
- Status filter。
- CSV export。
- History archive。
- Auto Join run cleanup。

### P1：Upload 安全和清理

服务端应增加：

- Per-file size limit。
- Total upload size limit。
- MIME validation。
- File signature validation。
- Extension allowlist。
- Orphan upload cleanup。
- 明确的 HTTP error status。

### P1：本地应用访问保护

建议确认系统只允许本机访问，并加入：

- `127.0.0.1` binding。
- Local session 或 access token。
- Origin / CSRF protection。
- State-changing endpoint 使用 POST。
- `/shutdown` 使用受保护的确认流程。

## 12. 视觉设计建议

### 12.1 视觉方向

当前项目已经使用深色 Sidebar、蓝色主操作色和卡片布局。建议保留这个方向，但减少视觉噪音。

设计关键词：

- Calm
- Clear
- Structured
- Action-oriented
- Low cognitive load

### 12.2 颜色语义

| 颜色 | 含义 |
|---|---|
| Blue | Primary action、Running、Selected |
| Green | Ready、Posted、Completed |
| Amber | Waiting、Review、Warning |
| Red | Failed、Blocked、Destructive |
| Gray | Disabled、Legacy、No data |

颜色不能成为唯一状态依据，必须同时显示文字。

### 12.3 页面布局

建议统一使用：

- 左侧固定 Sidebar。
- 右侧 Topbar。
- 页面标题和一句简短说明。
- 一个主要操作按钮。
- 2 至 4 个必要的统计项。
- 主要内容区。
- 可展开的详细信息。

### 12.4 操作设计

每个页面只应该有一个主要行动：

| 页面 | Primary action |
|---|---|
| Overview | Create Post |
| Create Post | Continue / Review |
| Review | Confirm & Schedule |
| Queue | Retry / View queue |
| Results | View details |
| Account Center | Check account |
| Groups | Save changes |
| Settings | Save settings |

### 12.5 Live Log

Live Log 对排错有用，但不应一直占据页面底部。

建议：

```text
Task details
[Show live log]
```

任务执行时自动展开，任务完成后默认收起。

### 12.6 错误信息

错误信息应该按三层显示：

```text
Failed
Facebook identity could not be confirmed.
[Open Account Window] [Check account] [View details]
```

不要把长 Playwright call log 直接放在主要界面。

## 13. 低保真页面草稿

页面草稿包含：

- 简化后的 Sidebar。
- Overview。
- System health。
- Recent work。
- Unified Create Post flow。
- Review step。

草稿图：

[Publisher redesign overview](C:/Users/User/.codex/visualizations/2026/09/01/01a05c36-0760-7731-a82e-6ff8970b9353/publisher-redesign-overview.html)

草稿图只代表建议设计，不代表当前系统已经实现或已经完成浏览器视觉验证。

## 14. 推荐实施顺序

### Phase 1：正确性和安全

1. 修复所有 Group automation result mapping。
2. 修复多 Group History 重复记录。
3. 增加 `partial` 状态。
4. 移除或安全保存 Facebook password。
5. 增加 upload size/type validation。
6. 保护本地写操作和 shutdown endpoint。

### Phase 2：统一信息架构

1. Group Post + Marketplace 合并为 Create Post。
2. Drafts + Schedule 合并为 Queue。
3. History + Reports 合并为 Results。
4. Accounts + Account Windows 合并为 Account Center。
5. Groups + Account Links 整理为 Groups 管理中心。
6. Auto Join 移动到 Advanced Tools。

### Phase 3：数据和恢复

1. Backup / Restore。
2. History pagination。
3. History archive。
4. Auto Join Run history 和 cleanup。
5. Account readiness dashboard。
6. 任务重启恢复和 recovery instructions。

### Phase 4：视觉优化

1. 统一 spacing、button、status 和 typography。
2. 减少页面上的卡片数量。
3. 使用 5-step Create Post flow。
4. Review 页面统一确认体验。
5. Live Log 改为 collapsible。
6. 更新 Sidebar 和页面标题。
7. 更新用户使用说明。

## 15. 建议的验收标准

### 发布

- Group Post 和 Marketplace 都可以使用同一个 Create Post workflow。
- Post Now 和 Schedule 共享同一套 Review 逻辑。
- 每个任务明确绑定一个 Account Window。
- Facebook identity 未确认时不能执行。
- Test Mode 不会点击 Facebook Publish 控件。

### 任务状态

- Failed 不会显示为 Posted。
- Checkpoint 不会自动继续。
- Partial 能显示成功和失败的 Groups 数量。
- Retry 使用原始 Draft snapshot。
- Stop 后状态不会被改成成功。

### History

- 一个逻辑任务只产生一个主 History record。
- History 能显示总体结果和每个 Group 的详细结果。
- Marketplace listing snapshot 可以重新查看。
- History 支持分页和过滤。

### 账号

- 每个账号的 Window、Profile、Facebook identity 和 Task 状态都可见。
- 账号删除前会检查关联的 Draft、Schedule 和 History。
- 不使用另一个账号的 Window 执行任务。
- 不把 password、cookie 或 token 返回到前端。

### UI

- 用户可以从 Overview 找到下一步。
- Create Post 不要求用户一次填写所有高级字段。
- Queue、Results 和 Manage 的职责清楚。
- Desktop 和 Browser Mode 的主要入口明确。
- Dark / Light theme 下没有文字重叠或状态难以辨认。

## 16. 当前验证边界

本次检查确认：

- 当前代码结构和主要模块已重新盘点。
- 59 个 JavaScript 文件通过 `node --check`。
- 当前 33 个 Node tests 全部通过。
- 当前 SQLite 和 JSON 数据规模已读取。
- 当前系统仍然适合继续优化，不建议直接删除核心模块。

尚未确认：

- 真实 Facebook 发布结果。
- Facebook 当前页面 DOM 是否完全匹配。
- 每个 Account Window 的真实登录状态。
- 所有页面在实际浏览器中的视觉布局。
- Checkpoint、Marketplace restriction 和 live publish 的完整行为。

静态测试通过不代表真实 Facebook automation 已经完成验证。

## 17. 最终建议

系统下一阶段的重点不应该是继续增加更多页面，而应该是：

```text
Create → Queue → Results → Manage
```

用户只需要理解四个核心概念：

1. Create：准备 Group Post 或 Marketplace。
2. Queue：保存、排程和执行任务。
3. Results：查看成功、失败和统计。
4. Manage：管理账号、Account Window 和 Groups。

Auto Join 保留为 Advanced Tools；List、Poster Store 和 Poster Generator 不参与本次优化。

优先级最高的三个工作是：

1. 修正发布成功 / 失败状态。
2. 统一 History 记录模型。
3. 解决 Facebook password 的明文保存问题。

