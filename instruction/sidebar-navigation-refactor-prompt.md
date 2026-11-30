# Sidebar Navigation Refactor — Complete Implementation Prompt

你是本项目的 Senior Frontend Engineer。请在现有 Facebook Publisher 项目中，重构 Sidebar 信息架构与主要页面模块，但必须保留现有发布、排程、草稿、History、账号、Groups、Account Windows、Settings 和 Auto Join 的实际功能。

## 1. 项目背景

项目路径：

`C:\Users\User\OneDrive\Desktop\facebook-playwright-worker`

已确认技术栈：

- Node.js CommonJS
- Express 5
- Playwright
- SQLite better-sqlite3
- Vanilla JavaScript
- Static HTML partials
- CSS
- Windows portable launcher

现有重要文件包括：

- `public/partials/sidebar.html`
- `public/partials/topbar.html`
- `public/js/loader.js`
- `public/js/theme.js`
- `public/js/theme-preload.js`
- `public/css/sidebar.css`
- `public/css/layout.css`
- `public/css/base.css`
- `public/index.html`
- `public/publisher.html`
- `public/marketplace.html`
- `public/drafts.html`
- `public/schedule.html`
- `public/history.html`
- `public/report.html`
- `public/accounts.html`
- `public/account-windows.html`
- `public/groups.html`
- `plugins/advanced-tools/public/auto-join-groups.html`
- `public/settings.html`
- `plugins/advanced-tools/public/list.html`
- `plugins/advanced-tools/public/poster-store.html`
- `plugins/advanced-tools/public/poster-generator.html`
- `public/js/report.js`

当前 Sidebar 在 `public/partials/sidebar.html` 中使用大量一级按钮，包括 Home、List、Poster Store、Group Post、Marketplace、Drafts、Schedule、History、Reports、Groups、Auto Join、Accounts、Account Windows 和 Settings。

当前仓库已经存在一版导航基础实现：`public/partials/sidebar.html` 使用 `data-nav-url`，`public/js/loader.js` 会自动加载 `public/js/navigation.js`，`public/js/navigation.js` 负责模块/Tab 映射和旧 URL 兼容，`public/css/navigation.css` 负责导航视觉效果。实现前必须先检查这些现有逻辑，不得重复建立第二套导航 controller。

当前 `public/js/report.js` 是只读报告页面，主要读取 `GET /accounts` 和 `GET /history`。不要因为 Reports 与 History 有重复功能，就删除或重复写入 History 数据。

## 2. 核心目标

将当前过多的一级 Sidebar 菜单重构为清晰的模块化导航。

用户应该可以快速理解：

- 现在有什么需要处理
- 我准备好的内容在哪里
- 内容什么时候执行
- 发布结果如何
- 哪些账号、窗口或 Groups 需要管理
- 高级工具和系统设置在哪里

这不是单纯修改按钮文字。必须同时改善 Sidebar 信息架构、页面导航关系、子 Tab、当前页面状态、页面标题、返回与深层链接行为，以及 Desktop、Rail、Mobile、Light/Dark Mode 的一致性。

Sidebar 点击内部页面时，右侧主内容必须直接切换，不能因为浏览器整页刷新而跳回页面最顶部。右侧内容切换应保持简洁、即时和稳定，不使用花里胡哨的动画效果。

## 2.1 直接页面切换、滚动位置与视觉效果

这是本次需求的强制要求。

### 右侧内容直接替换

- 点击 Sidebar 或模块 Tab 后，优先使用现有 application shell，只替换右侧主内容区域。
- Sidebar、Topbar 和应用外壳不应因为内部导航而整页刷新。
- 使用 `history.pushState`、`history.replaceState` 和 `popstate` 管理内部导航。
- Browser Back/Forward 必须可以恢复正确的 module、Tab、URL 和内容。
- 右侧内容应直接替换或直接挂载，不使用长时间 loading、延迟切换或人为等待。
- 如果目标页面需要异步读取 partial 或数据，只显示简洁、静态的 loading/error 状态；加载完成后直接替换内容。
- 不得把完整 HTML document 直接嵌套进当前 `<main>`，不得重复插入 `<html>`、`<head>`、`<body>` 或重复的 global shell。
- 现有 page-specific script 必须通过明确的 mount/unmount lifecycle 管理，不能因为每次 Tab 切换而重复绑定 event listener、SSE、timer 或 task polling。
- 如果现有多个页面依赖不同的 `data-page`、partial、CSS selector 或 script 初始化，必须建立清晰的 route manifest 或 module adapter；不得把所有页面脚本无条件同时执行。
- Hard refresh 旧 URL 仍必须正常打开，不能只支持 SPA 内部点击。

### 滚动位置

- Sidebar 点击不得无条件调用 `window.scrollTo(0, 0)`。
- 不得在导航点击、Tab 切换或内容加载完成后调用 `scrollIntoView()` 强制把右侧内容带到顶部。
- 不得因为 `history.scrollRestoration`、异步 partial 加载或重新渲染而把用户滚动位置静默重置为 0。
- 导航前保存当前 module、Tab、URL 对应的页面滚动位置。
- 切换回已经访问过的 module/Tab 时，恢复该 route 的滚动位置。
- 第一次进入新 module/Tab 时，若没有历史滚动位置，应尽量保持当前滚动位置，不得强制跳到顶部。
- Browser Back/Forward 必须使用对应 history entry 的滚动位置。
- 如果页面使用内部 scroll container，而不是 document scroll，也必须保存和恢复该 container 的 `scrollTop` / `scrollLeft`。
- 内容替换不得使用平滑滚动来制造视觉效果；滚动恢复应是即时的、可预测的。

### 视觉效果

- 右侧主内容切换不得使用 fade、slide、scale、blur、parallax、bounce、skeleton shimmer 或 View Transition 动画。
- 不得使用 `@view-transition`、`::view-transition-*` 或导航专用 keyframes 制造页面切换动画。
- 不得通过 `.is-navigating`、setTimeout 或延迟移除 class 制造过渡效果。
- 导航的默认状态应是直接替换、无动画、无闪烁。
- 可以保留按钮 hover、focus、disabled、Sidebar Rail 和其他非主内容交互所需的短 CSS transition，但不能影响右侧页面切换。
- `prefers-reduced-motion` 仍需得到支持；减少动画不能成为修复滚动跳顶的唯一方案。

## 3. 目标信息架构

原建议称为“五个主要区域”，但设计图中还包含 Advanced Tools 和 Settings。请采用以下明确解释：

### 五个核心工作区域

1. Overview
2. Create Post
3. Queue
4. History & Insights
5. Manage

### 两个次级工具区域

6. Advanced Tools
7. Settings

Advanced Tools 和 Settings 不计入五个核心工作区域，但仍可以作为 Sidebar 中的分组标题或次级区域。

目标导航结构：

```text
Overview

Create Post
  - Group Post
  - Marketplace

Queue
  - Drafts
  - Scheduled

History & Insights
  - History
  - Insights

Manage
  - Accounts
  - Account Windows
  - Groups

Advanced Tools
  - Auto Join
  - Motor List
  - Poster Store

Settings
  - Safety
  - Appearance
  - Business
```

不得因为新结构而丢失当前页面功能。当前 List、Poster Store 和 Poster Generator 没有在原五个核心区域中列出，必须保留并放入 Advanced Tools 或其内部入口。

## 4. 模块要求

### 4.1 Overview

Overview 替代当前 Home，必须显示真实数据，不得使用虚构数字或静态假数据。

至少包括：

- 今日排程数量
- 正在执行的任务
- 成功发布数量
- Failed / Blocked 数量
- Account Window 健康状态
- 最近任务
- Needs attention

Overview 必须回答：“现在有什么需要我处理？”

Needs attention 只显示真实待处理状态，例如 Account Window 未配置或不可用、Schedule Waiting/Paused/Failed/Recovery、Task Failed/Checkpoint/Cancelled、Account identity mismatch、配置缺失，以及需要 Resume、Retry 或用户确认的项目。不要把普通历史记录全部显示为 Needs attention。

必须保留现有 Home 的统计和活动数据逻辑。Overview 只能改变展示方式，不得改变 History、Timeline 或 Task 的数据语义。

### 4.2 Create Post

Create Post 合并当前 Group Post 和 Marketplace。用户进入 Create Post 后，通过内部 Tab 或 segmented control 选择 Group Post 或 Marketplace。

两种模式必须共享：

- 账号选择逻辑
- 媒体上传逻辑
- Schedule / Post Now 流程
- 统一的 Publish UI 语言
- Task 状态和错误展示

两种模式可以保留不同字段。Marketplace 的 Groups 仍然可选。不得把 Marketplace 字段载入 Group Post，也不得把 Group Post message 字段载入 Marketplace。

必须保留 Account Window routing、identity verification、Test Mode、Typing/Paste Mode、Paste cooldown、Wait between posts、Auto-close tab、Group selection、Marketplace 字段、媒体处理、Save Draft、Post Now、Schedule、Task progress、Cancel 和 History 写入逻辑。

Typing/Paste Mode 的字段范围不得因为统一页面而扩大。Marketplace Test Mode 仍然不得点击 Facebook Publish/Post 控件。

如果两个页面的初始化脚本会冲突，不得简单地同时加载全部 partial 和 script。应使用 lazy mount、Tab 激活后初始化、独立 panel controller 或其他不会重复绑定 DOM、重复执行任务的方案。必须避免重复 Publish handler、重复 Task、重复 History，以及切换 Tab 时丢失未保存输入。

### 4.3 Queue

Queue 合并 Drafts 和 Schedule，内部使用两个 Tab：Drafts、Scheduled。

Drafts Tab 必须保留 Draft list、Group Post/Marketplace 类型、View、Edit、Delete、Schedule、Account snapshot、Media snapshot、Marketplace snapshot 和 Draft-to-Schedule flow。

Scheduled Tab 必须保留 Pending、Running、Waiting、Paused、Done、Failed、Stopped、Recovery state、Resume、Retry、Stop、Reschedule、Schedule details、Task log、Account display、Wait interval、Run time 和 Timeline/History 关联。

必须保留以下 Schedule 语义：

- 拒绝过去时间
- Retry 默认打开时间选择器，不得立即执行
- Interrupted running schedule 不得自动重播
- Recovery 状态需要用户明确 Resume
- Global Pause 行为不变
- 同账号 queue 和 minimum interval 不变
- Schedule 继续使用目标账号的 Account Window
- 不因 Queue Tab 重构而改变 schedule payload、snapshot 或 API response

可以使用新的 Queue shell，也可以通过现有页面加 hash/query Tab 统一入口，但 `drafts.html` 和 `schedule.html` 旧链接必须继续可用。

### 4.4 History & Insights

History & Insights 合并 History 和 Reports，内部使用 History、Insights 两个 Tab。

History Tab 必须保留当前 History 的逐条结果、Group Post、Marketplace、Test Mode、Failed、Checkpoint、Retry、Wait、Source、Timestamp、Group information、Marketplace listing snapshot、read-only detail modal、Admin Mode 删除保护、现有 view/filter 行为和现有 card/status-chip 布局。

不要为了融合 Reports 而删除完整 Marketplace snapshot、error detail 或 retry grouping。

Insights Tab 必须迁移或复用 `public/js/report.js` 的现有只读逻辑，至少显示：

- Total records
- Live posted
- Failed / blocked
- Live success rate
- Result mix
- Status details
- Group Post versus Marketplace
- Recent activity trend
- Account performance
- Group performance（只有现有数据能可靠支持时才显示）
- Failure type summary
- All accounts
- Individual account filter
- Period filter
- Publish type filter
- Refresh

Insights 不得新增 Publish、Delete、Retry、Account switch、Facebook action、数据库写入或 Timeline 重复合并。

状态语义必须保持：`posted` 才是 Live posted；`test-filled` 或 `dryRun` 单独计算为 Test Mode；`failed`、`checkpoint` 和带 error 的记录必须可见；没有对应 saved account 的历史名称必须独立显示，不得猜测映射。

旧 `report.html` 必须继续可用，并打开相同的 Insights view。不得让旧 Reports 和新 Insights 使用两套统计逻辑。

### 4.5 Manage

Manage 合并 Accounts、Account Windows 和 Groups，但必须使用三个独立 Tab，不要堆成一张混乱的长页面。

Accounts Tab 必须保留 Add、Edit、Delete、Search、Check、Switch、Status snapshot、Account identity、Error handling、Account status、Marketplace status、现有 confirmation flow 和 browser-autofill guard。Check 仍然是只读检查，不得自动发布、删除、申诉或修改设置。

Account Windows Tab 必须保留 configure、Open、Focus、Close、Window status、profile path validation、identity validation、per-account persistent context、task ownership、busy/close protection 和 profile lock handling。

发布任务不得退回 legacy `fb-profile`、global browser、global primary page、new tab fallback 或其他账号的 Account Window。

Groups Tab 必须保留 Groups module、Account Links module、sections、folder hierarchy、search、account search、drag reorder、Add、Edit、Delete、Link、Leave、auto-discovery、visible-only bulk selection、Folder Select all 和 current tab restoration。

`Select all` 只能作用于当前实际显示的 Group rows，不得选中隐藏搜索结果、其他 Folder、其他 Section 或子层级 Groups。切换 Manage Tab 不得强制合拢用户展开的层级。

旧 `accounts.html`、`account-windows.html` 和 `groups.html` 必须继续可用。

### 4.6 Advanced Tools

Advanced Tools 至少包含 Auto Join、Motor List 和 Poster Store。Poster Generator 如果当前通过 Poster Store 或其他页面进入，必须继续可访问。

Auto Join 必须保留其独立数据库、preview、run、pause、resume、cancel、failure log、CSV export、safety cap、account identity check、checkpoint、private group、cooldown 和 foreground safety behavior。Auto Join 不得写入 Publisher Groups、History、Drafts 或 Schedule，不得保存 password、OTP、cookie 或 token。

Motor List 保留现有数据加载逻辑。Poster Store 保留 Poster Store、Poster Generator、Media asset flow、Dealership branding flow、upload 和 preview 行为。

### 4.7 Settings

Settings 内部使用 Safety、Appearance、Business 三个 Tab，不得删除现有控件。

Safety 建议包含 Test Mode、Auto-close tab、Wait between posts、Input Mode、Paste cooldown、Account switch cooldown、Admin Mode 和其他安全/访问控制设置。

Appearance 建议包含 Dark/Light theme、UI Scale、Live Log visibility、Schedule card density 和其他纯视觉设置。

Business 建议包含 Dealership Logo、Dealership Phone Number 和其他 dealership branding 设置。

Tab 只是 UI 分组，不得改变 Settings API、储存格式、server-side validation、minimum values、cooldown semantics、Admin Mode History deletion protection 或 poster integration。

## 5. Sidebar 交互要求

Sidebar 必须支持：

- 分组标题
- 父级区域展开/收起
- 当前页面高亮
- 当前页面父级自动展开
- 键盘操作
- 正确的 `aria-expanded`
- 正确的 `aria-current`
- 清晰的 `focus-visible`
- icon-only Rail Mode
- Rail Mode tooltip 和 aria-label
- Mobile 顶部横向导航
- Light/Dark Mode
- 展开状态持久化
- 页面切换后状态恢复
- Sidebar 点击内部页面不得触发整页刷新。
- 右侧主内容必须使用直接替换或直接挂载，不显示复杂页面转场。
- 不得因为导航、Tab 切换或异步加载完成而无条件回到页面最顶部。
- 无横向溢出

Rail 行为必须保持当前规则：展开时保留页面阅读宽度；收起后主内容使用释放空间；宽度保持 70px；主内容和发布底栏正确对齐；异步加载 Sidebar 前预加载 rail 状态；不改变页面内容、API、任务队列或发布行为。

## 6. URL 与兼容性

可以使用 hash tabs、query tabs、History API、shared shell 或 lazy-loaded panels，但必须兼容所有旧入口。内部点击应使用 `pushState`/`replaceState`，而不是使用 `location.href` 触发整页刷新；直接刷新旧 URL 仍必须正常工作：

- `index.html`
- `publisher.html`
- `marketplace.html`
- `drafts.html`
- `schedule.html`
- `history.html`
- `report.html`
- `accounts.html`
- `account-windows.html`
- `groups.html`
- `auto-join-groups.html`
- `settings.html`
- `list.html`
- `poster-store.html`
- `poster-generator.html`

至少保证以下映射：

- `marketplace.html` → Create Post / Marketplace
- `schedule.html` → Queue / Scheduled
- `report.html` → History & Insights / Insights
- `accounts.html` → Manage / Accounts
- `groups.html` → Manage / Groups
- `account-windows.html` → Manage / Account Windows

不得产生 redirect loop，且必须保留 deep-link、浏览器返回/前进和刷新后的 Tab 状态。

## 7. 数据、API 与安全约束

这是 UI/导航重构，不应默认修改数据库 schema。必须复用现有 API、endpoint path、HTTP method、response shape、status meaning、SSE `/logs-stream`、SSE `/state-stream`、task polling、SQLite 数据结构、JSON serialization、validation、authorization 和 error handling。

除非确认现有 API 不足，否则不要修改 `server.js`。如必须新增 API，需先说明原因、endpoint、request、response、validation、authorization、failure response 和旧页面影响。

不得建立第二套 History、Reports、Schedule 或 Account 数据源。

不得读取或输出 `.env`、密码、token、cookie、OTP 或 profile 数据；不得修改 Facebook 登录和安全机制；不得绕过 checkpoint 或 identity verification；不得扩大文件服务路径；不得使用 broad process termination；不得破坏 Account Window isolation；不得让错误账号执行发布任务；不得把未 escaping 的用户输入直接插入 HTML；不得新增原生 `alert()` 或 `confirm()` 作为主要交互。

## 8. 修改前流程

修改前必须：

1. 读取 `AGENTS.md`。
2. 读取 `CODE_RULES.md`。
3. 搜索目标文件附近的 `[RULE: ...]`。
4. 读取相关规则章节。
5. 检查页面入口、loader、`goPage()`、active state、`data-page`、CSS selectors、script 初始化顺序和数据流。
6. 检查 working tree，避免覆盖用户已有修改。

重点检查：`ui.sidebar-rail`、`ui.consistency`、`history.record`、`report.account-results`、`drafts.schedule`、`publish.workflow`、`account.windows`、`accounts.status-snapshot`、`groups.manage`、`groups.bulk-selection`、`auto-join.frontend`、`auto-join.data-isolation`、`settings.account-switch-cooldown`、`settings.schedule-card-size` 和 `settings.dealership`。

如果新增重要的导航 controller、module shell、Tab router 或跨页面状态管理逻辑，添加稳定的 `[RULE: ui.navigation-ia]` comment，并在 `CODE_RULES.md` 记录用途、页面/Tab 映射、URL 兼容、状态保存、accessibility、responsive、rail、theme 及不得改变的 API/业务逻辑。

## 9. 推荐实现顺序

1. Reconnaissance：先只读检查现有入口、加载顺序、脚本冲突和数据流。
2. 设计共享导航状态：负责 current module、current sub-tab、URL 同步、active state、expanded state、localStorage、page title、keyboard 和 mobile。
3. 先完成 Sidebar 分组、active state、expand/collapse、rail、mobile 和 accessibility，不改变业务逻辑。
4. 依次完成 Create Post、Queue、History & Insights、Manage、Settings 的 Tab shell。
5. 处理旧链接兼容。
6. 修复现有导航中会强制执行 `window.scrollTo(0, 0)` 的逻辑，并移除或停用右侧内容的 View Transition / `.is-navigating` 导航动画。
7. Review 完整 diff，检查功能、API、脚本初始化、History、Account Window、Groups、Auto Join 和 Settings 是否回归。

不要新增大型 framework，不要为了视觉重构重写 server-side publish logic。

## 10. 验收标准

### Navigation

- Sidebar 不再把所有页面平铺为一级菜单。
- 五个核心区域清晰可见。
- Advanced Tools 和 Settings 可访问。
- 当前模块、Tab 和父级始终正确高亮。
- 刷新后状态可恢复。
- 旧 URL 可用且没有 redirect loop。

### Direct content switching and scroll position

- 点击 Sidebar 不触发整页刷新。
- Sidebar 和 Topbar 保持挂载，只有右侧主内容直接替换。
- 点击导航前后的 document scroll 或内部 scroll container 不会被无条件设置为 0。
- 已访问过的 module/Tab 会恢复各自保存的滚动位置。
- Browser Back/Forward 会恢复正确的 module、Tab、URL 和滚动位置。
- 右侧页面切换没有 fade、slide、scale、blur、bounce、skeleton shimmer、View Transition 或其他装饰性转场。
- 导航切换不会通过 setTimeout 或 `.is-navigating` 制造延迟或动画。
- 首次进入新页面没有历史滚动位置时，也不得强制跳到顶部。

### Create Post

- Group Post 和 Marketplace 在统一入口下切换。
- 字段、Task、History 和未保存输入不互相污染。
- 两种模式均可 Save Draft、Post Now 和 Schedule。
- 不创建重复 Task 或 History。
- Marketplace Groups 仍可选。
- Test Mode 不点击 Facebook Publish/Post。

### Queue

- Drafts 和 Scheduled 在同一模块下切换。
- Draft、Schedule、Retry、Resume、Stop、Reschedule 可用。
- Schedule status 和 recovery state 正确显示。

### History & Insights

- History 逐条结果、详情、错误和 Marketplace snapshot 仍可查看。
- Insights 复用现有 Reports 统计并保持只读。
- Test、Failed、Checkpoint、Marketplace 和 legacy account records 正确显示。
- 不产生重复数据。

### Manage

- Accounts、Account Windows、Groups 各自位于独立 Tab。
- Check、Switch、profile isolation、Groups hierarchy、search 和 visible-only bulk selection 不变。

### Advanced Tools 与 Settings

- Auto Join 仍然独立运行且不污染 Publisher 数据。
- Motor List、Poster Store、Poster Generator 仍可访问。
- Safety、Appearance、Business 的现有控件、验证、保存和持久化行为不变。

### Visual and Accessibility

- Light Mode、Dark Mode、Rail Mode、Mobile layout 正常。
- 无横向溢出。
- Sidebar 和 Tabs 可键盘访问。
- `aria-expanded`、`aria-selected`、`aria-current` 正确。
- 新 UI 不使用主要用途的原生 `alert()`/`confirm()`。
- icon-only 控件有 `title` 和 `aria-label`。
- 不使用虚构统计数字。

## 11. 验证要求

修改后至少执行：

```powershell
node --check public/js/loader.js
node --check public/js/report.js
node --check public/js/theme.js
node --check public/js/theme-preload.js
```

所有新增或修改的 JavaScript 也必须逐一执行 `node --check`。

本地运行项目后，验证 Overview、Create Post 的两个 Tab、Queue 的两个 Tab、History、Insights、Manage 的三个 Tab、Advanced Tools 的三个入口和 Settings 的三个 Tab。每个页面检查 navigation、active state、refresh、browser back/forward、theme、rail、mobile、keyboard focus、loading 和 error state。

特别验证滚动与切换行为：

1. 在一个长页面向下滚动后点击 Sidebar，确认没有整页刷新，右侧内容直接替换。
2. 从另一个页面切回原页面，确认原 module/Tab 的滚动位置恢复，且不会自动回到顶部。
3. 测试 Browser Back/Forward，确认 module、Tab、URL 和滚动位置一致。
4. 检查代码中没有导航用的 `window.scrollTo(0, 0)`、`scrollIntoView()`、`@view-transition`、`::view-transition-*`、`.is-navigating` 或导航专用 keyframes。
5. 确认右侧内容切换没有 fade、slide、scale、blur、skeleton 或人为延迟效果。

Facebook 相关验证只允许使用现有安全流程和 Test Mode。不要为了验证 Sidebar 而执行真实发布、账号切换、Group Join、删除或其他不可逆操作。

## 12. 交付格式

完成后返回：

### Changed files

列出实际修改文件。

### Navigation mapping

列出 old URL、new module、new Tab 和 compatibility behavior。

### Implementation summary

说明 Sidebar 分组、共享 shell、lazy initialization、Tab/展开状态保存方式，以及如何避免重复 script 初始化。

### Verification

列出实际执行的命令和观察到的结果，并明确区分：

- Completed and verified
- Completed but partially verified
- Unverified
- Blocked

不要把静态检查描述成 Live Facebook 验证。

### Remaining risks

说明尚未验证的浏览器视觉状态、Facebook live behavior 和需要人工复查的特殊入口。

如果无法在不改变现有业务逻辑的情况下安全合并页面，停止扩大修改范围，说明冲突文件、冲突初始化逻辑和最小解决方案。
