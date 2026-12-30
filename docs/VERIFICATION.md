# 验证记录

> 本文只记录**实际观察到的证据**。"已实现"不等于"已验证"，未验证项一律标为未验证。

| 项 | 值 |
|---|---|
| 日期 | 2026-12-03 |
| 机器 | macOS 27.0.1（Apple Silicon） |
| DSH | 0.2.2-rc.5 / Desktop profile |
| 插件 | `@laraveladmin/dsh-stay-awake` 0.1.0（本地目录安装，热加载生效） |
| 宿主进程 | pid 48389（`dsh-desktop-host` 子进程） |

## 自动化测试

| 测试 | 结果 | 覆盖 |
|---|---|---|
| `node --test test/*.test.js` | **53 passed** | 配置校验、活跃源记账、三平台命令生成、状态机（防抖/重建/退避/禁用/不支持平台/scope 重建）、状态文件读写与损坏回落、状态路由动作 |
| `node --test test/integration/macos-assertion.test.js` | **2 passed** | 真实 `caffeinate` 生成内核断言并释放；`SIGKILL` 宿主后断言自动消失 |

## 真机验收

| ID | 场景 | 结果 | 证据 |
|---|---|---|---|
| AC-1a | 有会话运行 → 持有断言 | ✅ | `pgrep -fl 'caffeinate -i -w'` → `57972 /usr/bin/caffeinate -i -w 48389` |
| AC-1b | 空闲 → 防抖后释放 | ✅ | 集成测试：`releasing` 800ms 后断言进程消失，`pmset` 账本中 `asserting on behalf of Process ID <pid>` 消失 |
| AC-3 | 单断言不重复 | ✅ | 全程 `pmset -g assertions \| grep -c 'caffeinate command-line tool'` = **1** |
| AC-4 | 断言绑定宿主 pid | ✅ | `pmset` 显示 `Created for PID: 48389` |
| AC-6 | 断言进程被杀 → 自动重建 | ✅ | 手动 `kill 57742` 后 3 秒内重建为 `57830`，仍监视 48389 |
| AC-7 | 插件热加载时已有会话运行 | ✅ | `install_bundle` 返回 `application: applied` 后立即在 `pmset` 中看到断言（无需重启） |
| AC-8 | 宿主被 `SIGKILL` → 断言自动消失 | ✅ | 集成测试：SIGKILL fixture 宿主后 2s 内 `caffeinate` 退出、内核断言消失（等价于 DSH 宿主崩溃） |
| AC-12 | 卸载/禁用 → 立即释放 | ✅ | `set_plugin enabled=false` → `pgrep` 无输出、`pmset` 计数 0（≤1s） |
| AC-13 | 关闭总开关 → 立即释放 | ✅ | 同上（禁用即 dispose，释放不走 30s 防抖） |
| — | 重新启用 → 重新持有 | ✅ | `set_plugin enabled=true` → 2s 内出现 `57972`，监视同一宿主 pid |
| — | `scope: system` 允许屏幕息屏 | ✅ | 账本中只有 `PreventUserIdleSystemSleep`，**没有** `PreventUserIdleDisplaySleep` |
| — | 不使用 `-u` | ✅ | 实际命令为 `caffeinate -i -w 48389` |

## UI 评审

2026-12-03 由独立评审员对 `client.js` 做了一轮只读 UI/UX 评审（无浏览器控制权，仅代码与运行证据）。据其结论修正：

- 宿主失联时不再显示「保持中」：连续两次轮询失败进入「状态未知」并转为错误色，首次响应前显示「连接中」；
- 异常态文字同步转错误色并加状态点；
- 字号/行高/图标尺寸改用宿主的内容字号 token 表达式，避免与 `activity` / `usage` 错位；
- 绿色仅用于图标与状态点，文字保持次要标签色（避免 12px 绿色文字对比度不足）；
- 补「释放中」状态、错误原因本地化（按错误码映射）、版本号进 tooltip；
- 外层与文案加 `minWidth: 0` / `text-overflow: ellipsis`，避免窄屏撑出输入框；
- SVG 填充改用 style 传主题 token；补 `role="status"` / `aria-live`。

第二版（可交互弹层）新增，均未目视验证：
- 点击指示器打开 `shell.overlay` 弹层，Esc / 点外部关闭，`role="dialog"`；
- 面板内总开关、允许屏幕休眠、临时保持三个动作走 `POST /api/stay-awake`；
- 全页只保留一个轮询（此前每个会话各一个）。

**视觉渲染仍需人工确认**：亮/暗主题、390px 窄屏、调大内容字号后的观感，均未经人眼验证。

## README 界面配图说明

`docs/images/indicator.svg` 与 `docs/images/panel.svg` 是**按真实布局与文案绘制的示意图**，用于 README 直观说明界面，**不是运行截图**，也不能作为"界面已验证"的证据。配色为浅色主题近似值，实际颜色随 DSH 主题变化；真实截图需在本机 GUI 中截取后替换。

## 交付审计（2026-12-03，发布前）

### 需求完成度

| 需求块 | 状态 | 说明 |
|---|---|---|
| FR-1.1/1.2/1.3 三类活跃源 | ✅ | 会话、压缩括号、后台任务；接线测试覆盖，macOS 真机验证会话路径 |
| FR-2 释放判定 | ✅ | 防抖、竞争重算、禁用立即释放、卸载清理 |
| FR-3 三平台后端 | ✅ / 🟡 | macOS 真机；Windows、Linux 仅命令生成与单测 |
| FR-4 范围控制 | ✅ | 默认 system；弹层切换 scope 会重建断言（先起后停） |
| FR-5 兜底自愈 | ✅ | 最长持有重建、失败退避、周期对账、维护括号过期 |
| FR-6 配置 | ✅ | 9 项全部实现；非法值回落默认 |
| FR-6.2 状态文件 | ✅ | `~/.dsh/plugin-data/dsh-stay-awake/state.json`，只有 enabled/scope |
| FR-7 可观测 | 🟡 | 内存日志 + 状态路由；日志导出仍为 P2 |
| FR-8 UI | ✅ | 状态栏指示器 + 设置弹层（中英双语、Esc/外点关闭、每秒倒计时） |
| FR-9 生命周期 | ✅ | 禁用即释放、重新启用即重取、宿主 SIGKILL 不残留 |
| FR-1.4 计划任务 / P2 项 | ⬜ | 计划任务临近触发、`minBatteryPercent`、日志导出未做 |

### 本轮发现并修复的问题

| # | 问题 | 修法 |
|---|---|---|
| 1 | 插件被禁用时点「临时保持」静默无效，且会写入 `manualUntil` 留下假状态 | 宿主 `hold()` 在 `enabled=false` 时直接 no-op；弹层按钮禁用并给出提示 |
| 2 | 手动保持到期后，断言要等 60 秒对账才释放 | 状态路由 GET 兼作对账点，页面打开时 3 秒内释放 |
| 3 | 「宿主版本旧」提示不会自动消失 | 轮询拿到 `protocol: 2` 后自动清除 |
| 4 | 文档称 scope 不能热切换，实际已实现 | 修正 REQUIREMENTS §15 |
| 5 | `package.json` 带 `private: true`、缺 repository/publishConfig，无法发布 | 移除 private，补 repository/homepage/bugs/author/publishConfig(public + npmjs) |

### 发布状态

- `npm pack` 产物已逐项校验：23 个文件、43 kB，含 `client.js`、`lib/`、`locale/`、docs（含两张示意图）、两份 README、LICENSE、CHANGELOG；`package.json` 无 `private`，`exports` 四项齐全，`cordis.patch.yml` 指向正确包名。
- 把 tarball 解包后用假 DSH 上下文跑了一次冒烟：`start()` 能正常订阅事件并在会话 running 时持有恰好 1 个断言（`SMOKE OK`）。
- npm 上 `@laraveladmin/dsh-stay-awake` 尚不存在（404）。
- 已确认发布账号 `laraveladmin.cn` **同时拥有 `@laraveladmin` 与 `qlzt` 两个 org 的 owner 权限**，包名与作用域均无问题。
- 账号开启 2FA，`npm login` 的会话 token 不能发布；最终使用**勾选了 Bypass 2FA 的 granular access token** 完成发布。
- **已发布**：`@laraveladmin/dsh-stay-awake@0.1.0`，dist-tag `latest`，`dist.shasum = c604252dc9ebaf54a0ddaae9d6f5b1768e47b66a`；从 npm 拉回的 tarball sha1 与之一致，解包后冒烟通过（SMOKE OK）。
- 发布接口返回 202「processing」，注册表约 **3.5 分钟**后才可读取（期间 `npm view` 返回 404，属正常传播延迟，与网络/代理无关）。
- 包上存在一个 `0.0.0-stage` 占位版本（发布流程产生），`latest` 指向 0.1.0、不影响安装；npm 禁止 bypass-2FA token 执行 unpublish，需带 2FA 的手动操作才能清理。
- README 中的图片已改为 Gitee raw 绝对地址，保证 npm 包页面上也能正常显示（npmjs 不解析仓库相对路径）。

## 0.2.0 任务结束提示音（2026-12-03）

- 自动化测试：75 个单测/接线测试（新增 19 项），覆盖
  - 播放命令生成：macOS `afplay`（Glass/Basso、音量、自定义文件）、Windows `SystemSounds`、Linux `paplay`、不支持平台返回 null；
  - 播放器：1 秒节流、spawn 抛错静默返回 false、不支持平台不 spawn；
  - 接线：用户任务结束响一次、自主轮次不响、失败回合用错误音、关闭开关不响、短于 `soundMinSeconds` 不响；
  - 配置/状态/路由：新增 sound 字段的默认值、钳制、持久化与 `set-sound` / `test-sound` 动作。
- 真机（macOS）：`createSound().play('success')` 返回 true，系统中出现
  `64593 /usr/bin/afplay /System/Library/Sounds/Glass.aiff` 进程，说明命令拼装、系统音效文件与调度链路可用；
  实际能否听见取决于音量与音频输出设备（用户确认）。
- 插件热重载：禁用再启用后宿主重新持有断言（`caffeinate -i -w 48389`，pid 64764），新宿主代码已生效；浏览器侧新开关需刷新页面后可见。
- **已发布 npm 0.2.0**：`dist-tags.latest = 0.2.0`，`dist.shasum = 219c56e84bc0c48023586967974638333e2eb2d1`；从干净的已提交工作树重建的 tarball 与该 shasum 完全一致，解包内容与 npm 拉取包逐文件相同；对发布包做冒烟：用户消息 → running → idle 触发一次 `success` 音效调用（SMOKE OK）。
- 未验证：Windows `SystemSounds` 与 Linux `paplay` 未在真机验证；新开关在亮/暗主题下的观感需目视确认；实际听觉（音量/输出设备）需用户确认。

## 0.2.1 界面统一与多语言核对（2026-12-03）

- **弹层位置与外观对齐宿主**：改用 CSS anchor positioning（DSH 内置统计弹层 `mR10tW_panel` 用的同一机制），
  面板锚定在状态栏触发点上方 `anchor(top) + 8px`，`@supports` 不支持时回退到窗口底部居中；
  表面改为 `--dsw-specific-menu` + `--dsw-menu-backdrop-filter` + `--dsw-elevation-prominent` +
  `--dsw-radius-lg` + 16px 内边距，标题、分隔线、`dl` 字段网格与字段右对齐方式均照搬宿主样式。
- **触发点对齐**：改为宿主 dock pill 同款样式（`--dsw-radius-sm`、`1px 8px` 内边距、`label-tertiary` 文字、
  hover 与 `aria-expanded` 时的 `--dsw-alias-interactive-bg-hover` 背景、14px 图标、6px 间距）。
- **多语言核对**：中英字典各 41 键、顺序与键集合完全一致，无缺失键、无未使用键、无空值、
  英文值无中文残留；组件内无字典外的可见文案（CJK 扫描为空）；插件管理器标题/描述由 `locale/zh.json`、
  `locale/en.json` 提供。DSH 仅内置 zh/en，其它语言按 DSH 回退链落到英文。
- **自动化**：75 个单测/接线测试保持全绿；`npm pack` 产物 24 个文件。
- 未验证：弹层实际锚定位置与观感需刷新页面后目视确认（本会话无浏览器控制权）。

## 0.2.12「试听」提示与节流修复（2026-12-03）

- **缺陷**：弹层「试听」与开关共用同一条成功提示，点击后显示「已保存」；且宿主的 1 秒节流会让连点的第二下
  无声无息，前端仍按成功提示。另外该提示原本渲染在「临时保持」区块下方，位置与触发它的控件不对应。
- **修复**：宿主 `test-sound` 改为 `sound.play('success', { force: true })` 绕过节流，并在回包里带
  `testSound: 'played' | 'unavailable'`；前端按 action 选择提示——「试听已播放」/「试听失败：当前系统没有可用的
  提示音播放器」，提示移到开关区下方；`stale`、`failed` 仍常驻，其余提示 2.5 秒自动消失。
- 自动化：新增 2 项（服务端两种回包、`force` 绕过节流），单测 79 → 81，全绿；`node --check` 通过。
- 发布：npm `0.2.12`，`dist.shasum = 5e104df9408d371439f50c97f4fe05f55aa911ff`，本地 `npm pack` 与之一致；
  拉取发布包确认 `client.js` 含新提示文案、`lib/sound.js` 含 `force`、`lib/server.js` 含 `testSound`；
  GitHub raw 索引已指向 `0.2.12`，jsDelivr 备用索引 purge 返回 200。
- 未验证：实际点击「试听」的听觉与提示文案需宿主重启后目视/听感确认（本会话无浏览器控制权）。

## 0.2.13 反馈不再撑高弹层（2026-12-03）

- **问题**：0.2.12 把操作反馈渲染成开关区下方的新行；弹层是 `height: fit-content` 且底部锚定（CSS anchor
  positioning），插一行就把顶边顶高，2.5 秒后再落回，观感是「窗口在抖」。
- **改法**：删掉这一行，改为替换弹层底部那行说明文字（`+` 号前面是勾号）：默认 `panel.advanced`，
  操作后 2.5 秒内显示 `✓ 试听已播放` / `✓ 已保存` / 失败文案（错误色），160ms 淡入 + `translateY(2px→0)`，
  行高固定 16px、`nowrap` + 省略号，因此面板高度恒定；`prefers-reduced-motion` 下关闭动画。
  持久错误（`stale` / `unreachable`）仍用原来的常驻行，不受影响。
- **可访问性**：状态行 `role="status"` + `aria-live="polite"`；省略时 `title` 给出完整文案；按钮补 `:active` 按压态。
- **自动化**：81 项单测/接线测试全绿（本次为纯前端改动，无新增用例）；`node --check` 通过；
  中英字典各 45 键、键集合一致、无空值、英文无 CJK 残留。
- 未验证：动画观感、面板是否确实零跳动、省略号在窄面板下的表现，需宿主重启后目视确认（本会话无浏览器控制权）。

## 0.2.14 反馈浮层（2026-12-03）

- **0.2.13 的遗留缺陷**：把底部说明文字原地替换成反馈文案后，高度稳定了，但宽度会跳——说明文字是面板里
  最宽的一行（`width: max-content` 由它决定），被换成短文案后弹层立刻收窄，2.5 秒后又撑回去。
- **改法**：说明文字不再被替换或卸载（继续撑宽度），反馈改为 `.dsa-status-note` 绝对定位浮层（`inset: 0`，
  不参与布局、`pointer-events: none`）。切换时说明 `opacity 1→0`（140ms），浮层 `opacity 0→1` +
  `translateY(2px→0)`（160ms），2.5 秒后反向；`prefers-reduced-motion` 下取消过渡。
  结果：弹层外框宽高全程不变，只有行内文字交叉淡入淡出。
- **真机目视确认（用户，2026-12-03）**：重启宿主后反复点「试听」与三个开关，反馈在原位切换、弹层边缘不动，
  确认「没问题了」。
- **追加修复：飞行中不再置灰整块面板**。用户反馈点「提示音」开关后「临时保持」有时会闪：`act()` 在一次
  请求期间把 `busy` 置真，面板所有按钮与开关同步落到 `:disabled`（`opacity: .5`），本地路由几十毫秒返回，
  于是置灰只闪一两帧。现在删除 `busy` 这个概念，请求进行中不再改变任何控件的禁用态，只更新状态与底部反馈；
  `unreachable`、`!enabled` 这类语义禁用保留。
- 自动化：81 项单测/接线测试全绿（纯前端改动，无新增用例）。

## 0.3.0 断网自动重试（2026-12-03）

### 实现依据（读的是当前安装的 DSH 源码，不是猜的）

- `dsh-api-session-controller/src/index.ts`：`prompt()` 对 `content.length === 0` 构造
  `source.kind = 'retry'` 的用户消息；`commands.ts` 的空内容分支要求
  `continuation.stateOf(session).ending !== null`、`mode === 'queue'`、inbox 无待处理人类消息，
  否则抛 `session/agent-busy`。这就是界面「重试」按钮的后端语义。
- `dsh-api-session-controller/src/continuation.ts`：可续跑投影的三个条件（人类输入被接纳、
  `assistant/attempt` 未产出成功消息、`turn/end` 错误码属于
  `RATE_LIMIT/SERVER/TIMEOUT/TRANSPORT/EMPTY_RESPONSE/STREAM_CLOSED`）。本插件 `lib/resume.js`
  按同样条件从 `session/event` 本地折叠，不依赖投影服务。
- `dsh-llm-retry`：DSH 自带 5 次退避重试覆盖 `TRANSPORT/TIMEOUT`；本功能接手「5 次仍失败」之后。

### 本轮验证过的

- 真机 TCP 探测：`probeTcp({ host: 'api.deepseek.com', port: 443 })` 返回 `true`（19ms）；
  不存在的域名与本地关闭端口均返回 `false`，说明成功/失败两条路径都真的跑通。
- 自动化测试 81 → **109 项全绿**，新增 28 项覆盖：失败判定状态机（成功轮、`aborted`/`blocked`/
  `interrupted`/`max-tokens`、非网络错误码、无人类输入）、retry 消息计入「已接纳」、每故障 3 次上限、
  用户消息重置预算、60 分钟窗口过期、拒绝后清除、`probeTcp` 三种结果、调度器（探测通过才重试、
  探测失败不重试、拒绝态、开关关闭不探测、关闭清队列）、提问/审批提醒（两个 waterfall 事件各响一次且
  `next()` 照常继续、声音开关关闭时不响）、三种试听音效（成功/失败/提醒的 `kind` 回包，未知 kind 400）、
  macOS/Windows/Linux 三平台提醒音命令映射与自定义文件覆盖。
- 配置校验：默认值（开、`TRANSPORT/TIMEOUT`、`api.deepseek.com:443`、15s、60min、3 次）与非法值
  钳制/回退均有测试；`state.json` 新增 `autoResume` 的读写测试。
- 宿主协议 3：回包 `autoResume` / `resume` 字段与 `set-auto-resume` 动作有测试；客户端字典
  简中/繁中/英文各 54 键、键集合一致、无空值、英文无 CJK 残留；全部文件 `node --check` 通过。
- 提醒音依据的是宿主 Event 合同（`user-questions/request`、`approval/request` 均为 waterfall），
  监听器旁路调用 `next()`，由接线测试证明不吞请求。
- 繁体中文通过 `ctx.locale.addLanguage({ id: 'zh-Hant', label: '繁體中文', fallback: 'zh' })` 贡献；
  该接口在 DSH 客户端 locale 服务合同里存在（`addLanguage`：回退目标必须已注册、链必须终结于英文）。

### 未验证（需真机与真实故障）

| 项 | 原因 | 何时可验 |
|---|---|---|
| AC-21 合盖断网 → 唤醒恢复后自动续跑 | 需要真实合盖断网 + 宿主重启加载新代码；本会话无法模拟（也无法在本进程内重启宿主） | 用户重启 DSH 后合盖实测；观察对话中出现 retry 消息、弹层显示「已自动重试」 |
| AC-22 网络长期不恢复 | 同上 | 断开 Wi-Fi 后观察「等待网络恢复…」 |
| AC-24 连续 3 次失败后停止 | 需要稳定的失败环境 | 断网状态下等三次调度 |
| `sessionController.prompt` 从插件调用 | 只在真实宿主里才有该服务；已在源码层面确认服务合同与空内容分支，但未真机调用 | 用户实测 AC-21 时一并验证 |
| 提问/审批提醒音实际听感 | 需要宿主重启加载新代码并真实触发一次 `ask_user_question` 或审批；本进程内无法重启宿主 | 用户重启后提问一次即可确认 |
| 繁体中文在 DSH 语言列表中出现并可选中 | `addLanguage` 注册成功后由 DSH 的「语言」设置行渲染，本会话无浏览器控制权 | 重启后在 设置 → 语言 中查看「繁體中文」 |

## 0.3.1 弹层定位改为测量后夹紧（2026-12-03）

- **问题**：窗口缩小后弹层位置偶尔不对。根因是 CSS anchor positioning 的语义：`bottom: anchor(top)`
  保证纵向跟随，`left: max(12px, anchor(left))` 只保证贴住触发点左缘——面板 `width: max-content`
  （最大 440px）在窄窗口下会直接溢出右边缘；`@position-try` 的两个回退只改纵向/或依赖
  `justify-self: stretch`（对 `position: fixed` 不生效），所以「有时候」不生效。
- **改法**：`placePanel()` 用 `getBoundingClientRect()` 测量触发点与弹层，按 `12px` 视口边距夹紧
  `left/top`：优先放触发点上方（间距 8px），放不下放下方，仍放不下则贴边并让弹层内部滚动；
  触发点不可见（窄屏布局隐藏 / 已滚出视口）时回退到输入框上方居中。`useLayoutEffect` 在首帧绘制前
  完成定位（定位前 `visibility: hidden`），并监听 `resize`、捕获阶段 `scroll` 与 `ResizeObserver`。
- 自动化：纯前端改动，109 项测试保持全绿；`node --check` 通过。
- 未验证：窄窗口、反复缩放、滚动后的观感需要刷新页面后目视确认（本会话无浏览器控制权）。

## 0.3.2 失败提示音误判修复（2026-12-03）

- **问题**：成功完成的回合偶尔响失败音。根因是判定过宽：`SOUND_ERROR_KINDS` 把
  `error / aborted / interrupted / blocked` 全算失败，而且是「本工作段内任意一次失败就定调」，且不看会话类型。
- **依据**（读的是当前安装的 DSH 源码 `dsh-client-ui-chat/src/client/conversation-nodes/turn-error.ts`）：
  宿主自己的聊天视图只对 `error` 与重启补写的 `interrupted` 显示失败行；`aborted`（用户/父级取消）、
  `blocked`、`max-tokens`、`forked` 明确没有失败行。本插件只对 `error` 响失败音——
  `interrupted` 是恢复时补写的闭包事件（那一刻进程已经退出，本来也听不到），为避免恢复旧会话时误响也排除。
- **子代理**：父轮次结束会 `drainDescendants` 收尾子代理，子会话落一条 `aborted`；之前它把全局标记设成
  失败。现在子代理会话（`header.parentSession` 或 `origin: 'subagent'`）完全不参与音效判断，其内部 prompt
  也不计为「用户发起的任务」。
- **最后一次回合决定**：同一工作段内多次 `turn/end` 时以最后一个普通会话回合为准，失败后重试成功不再响失败音。
- 自动化：新增 4 项接线测试（子代理失败不污染、五类非失败结束不响、最后回合决定、子代理 prompt 不算用户任务），
  109 → **113 项全绿**；`node --check` 通过。
- 未验证：真实多代理会话里「成功完成却响失败音」的复现场景需要重启宿主后实测。

## 0.3.3 提问提醒改为重复直到回答（2026-12-03）

- **现场数据**：宿主为 0.3.2（弹层底部显示 v0.3.2），三个试听音各不相同、链路正常；用户对「提问提示音」的描述是
  「不确定 / 很轻」。结论：功能已生效，但单声 `Ping`（约 0.2 秒）在离开屏幕时太容易被错过。
- **改法**：提问/审批的 waterfall 监听器在调用 `next()` 前后包一层——先响一次，然后每
  `questionRepeatSeconds`（默认 20s）再响一次，直到 `next()` 结算（用户回答/拒绝）或达到
  `questionRepeatMaxMinutes`（默认 10 分钟）为止；定时器 `unref`，插件卸载或回答后立即清除。
- 自动化：新增 2 项（未回答时重复 ≥3 次、回答后停止；配置默认 20s/10min 与钳制），单测 113 → **115 全绿**。
- 未验证：真实「离开屏幕时能否被提醒到」的听感需重启宿主后实测。

- 关于「重启后试听点两次才出声」：定位为宿主重启后路由注册完成前的初始化窗口（首次点击落空），
  不是试听逻辑需要两次；`test-sound` 始终以 `force: true` 绕过节流。

## 0.3.4 提醒音改用状态轮询、停止静音、目标只响结束（2026-12-03）

- **现场**：用户报告「有问题要回答时根本没有声音」。排查结论（读源码）：
  - `dsh-api-remotes` 用 `ctx.on` 注册 `user-questions/request` / `approval/request` 的 forwarder，它在
    `dsh.profile.bundles` 里排在 bundle 顺序的前面（base → web-app → 本插件），因此先于本插件注册；
  - waterfall 的语义是监听器调用 `next()` 才继续下一位，而 Web 桥把问题转发给浏览器并**直接返回答案**，
    不再调用 `next()` → 注册在其后的本插件监听器**永远不会执行**。这解释了「试听有声音、提问没声音」。
- **改法**：轮询宿主 `sessionController.state({ sessionId }).pendingInput`，它由宿主自己根据
  `approval/request` / `user-questions/request` 维护（`dsh-api-session-controller/src/state/controller.ts`），
  与监听顺序无关；默认 1.5 秒一次、只读本地状态。检测到 `question|approval|other` → 响一次并每 20 秒重复，
  状态清空立即停止。
- **手动停止**：`aborted` / `blocked` / `interrupted` / `max-tokens` / `forked` 归为 `silent`，不再响完成音。
- **目标（goal）**：监听 `goal/activation-changed`；armed 期间阶段完成静音，解除后的整段结束响一次
  （成功/失败取决于最后回合），中途提问照响（不受 goal 静音影响，也不受 `soundOnlyUserTasks` 限制）。
- 自动化：接线测试新增 5 项（轮询 question/approval、子代理会话、重复与停止、手动停止、goal 三态），
  115 → **120 全绿**。
- 未验证：真实 UI 上「提问时能听到 Ping、回答后停止」与真实 goal 结束那一声，需要重启宿主后实测。

## 0.3.5 补上 state() 必需的 AbortSignal（2026-12-03）

- **现场**：0.3.4 装上后重启，提问时仍然没有声音。
- **根因**：`dsh-api-session-controller` 的 `state(request, signal)` 最终进入 `readState(sessionId, signal)`，
  第一行就是 `signal.throwIfAborted()`；0.3.4 的轮询只传了 `{ sessionId }`，于是每次读取都抛
  `TypeError`，而 `catch {}` 把它当成「会话读不到」，`pending` 永远为假。
- **改法**：每次读取传 `AbortSignal.timeout(3_000)`；失败时记一条 warning（每次轮询最多一条），
  不再静默吞掉错误。接线测试的 fake `state()` 也改为对缺失 signal 抛错，锁死这个回归点。
- 自动化：120 项保持全绿。
- 未验证：真实提问时是否听到 Ping，需再次重启宿主后实测。

## 0.4.0 18 种语言（2026-12-03）

- **范围**：新增 ja、ko、de、es、fr、it、pt、ru、nl、pl、tr、hi、id、vi、ar，共 18 种（含原有 zh/zh-Hant/en），
  每种 54 条界面文案 + 插件管理器标题/描述。
- **机制**：DSH 自带 `zh/en/ja/es/fr/de/ru/pt` 直接注册；`zh-Hant/ko/it/nl/pl/tr/hi/id/vi/ar` 通过
  `ctx.locale.addLanguage` 贡献语言项（繁中回退简中、其余回退英文），因此这些语言下插件文案完整、
  DSH 其余界面按回退链显示。
- **工程化**：翻译源 `i18n/<locale>.json`；`scripts/build-i18n.mjs` 生成 client.js 内嵌 `DICTS` /
  `EXTRA_LANGUAGES` 与 `locale/<locale>.json`；`npm run i18n` 生成、`--check` 供 CI/测试使用。
- **自动化**：新增 5 项测试（键集合一致、标签唯一与回退可解析、拉丁语系无 CJK/Hangul 残留、
  生成结果与源同步、内嵌字典与贡献列表齐全），单测 120 → **125 全绿**。
- **诚实标注**：全部译文为 AI 初译，未经母语者审校；README 与 CHANGELOG 已写明，欢迎 PR 修正
  `i18n/<locale>.json`。
- 未验证：非 DSH 自带语言在「设置 → 语言」中的实际显示效果、阿拉伯语 RTL 在 LTR 界面中的观感，
  需刷新页面后目视确认（本会话无浏览器控制权）。

## 0.4.1 阿拉伯语 RTL（2026-12-06）

- **背景**：DSH 客户端没有任何 RTL 处理（遍历 `dsh-client-*` 源码无 `dir="rtl"` / direction 切换），
  因此阿拉伯语此前只有文字方向正确、布局仍是 LTR。
- **改法**：翻译源 `i18n/ar.json` 声明 `"rtl": true`，构建脚本生成 `RTL_LOCALES`；客户端在每次渲染时读
  `ctx.locale.getLocale().active` 判断方向（语言切换会通过 `localeRevision` 触发重渲染）：
  - 状态栏指示器与弹层设置 `dir="rtl"`；
  - 面板 `.dsa-panel` 改 `text-align: start`、`.dsa-val` 改 `text-align: end`，栅格与 flex 行自动镜像；
  - `placePanel` 在 RTL 下用 `left = trigger.right - width` 锚定再夹紧；
  - 数值、状态文本、底部提示加 `dir="auto"`，版本号固定 `dir="ltr"`。
- 自动化：新增 1 项测试（只有 ar 声明 rtl、生成 `RTL_LOCALES`、客户端存在 dir 切换与逻辑对齐），
  125 → **126 全绿**。
- 未验证：阿拉伯语下弹层面板镜像、右缘锚定与混排标点的实际观感需切换语言后目视确认。

## 0.4.2 开关圆点居中（2026-12-06）

- **问题**：用户反馈弹层里开关组件的圆点看着没有上下居中。实测几何：轨道 `34×18`、圆点 `12px`，
  `top/left: 2px` → 上边距 2、下边距 4；打开状态 `translateX(16px)` 后右边距 4、左边距 2，两个方向各偏 1px。
- **改法**：`top/left: 3px`，`translateX` 保持 16px。校验：关闭态四周边距 3px；打开态左边距 3、右边距 3、
  上下 3，严格居中。纯 CSS 改动。
- 未验证：实际观感需刷新页面后目视确认（本会话无浏览器控制权）。

## 0.5.0 界面语言选择器（2026-12-06）

- **需求**：弹层里可切换插件界面语言；默认跟随 DSH；用户可覆盖；选项覆盖 hyperf-admin 项目的 17 种语言。
- **对齐依据**：读取该项目语言单一来源 `client/web/src/core/i18n/locale.ts` 的 `LOCALE_META`（17 种：
  zh-CN/zh-Hant/en/ja/ko/es/fr/de/it/pt/ru/tr/vi/id/th/hi/ar），插件已有 18 种 → 并集 19 种（补泰语，
  保留 nl/pl）。
- **实现**：`i18n/<locale>.json` 增加 `aliases`；构建脚本生成 `LOCALE_ALIASES` / `LANGUAGE_IDS` /
  `LANGUAGE_LABELS`（并移除已废弃的 `EXTRA_LANGUAGES`）。客户端以「覆盖 > DSH 语言 > en」解析生效语言，
  自行查 `DICTS` 翻译；方向与 RTL 跟生效语言。宿主新增 `language` 配置/状态字段、`set-language` 动作、
  协议 4。
- **自动化**：新增/更新 5 项测试（别名唯一性与 zh-CN/zh-TW 映射、`language` 配置校验、state 往返、
  `set-language` 正常/非法回包、泰语键集合），126 → **131 全绿**。
- 未验证：原生 select 在弹层里的观感、切换后即时重渲染、阿拉伯语覆盖下的 RTL 表现，需刷新页面后目视确认
  （本会话无浏览器控制权）。

## 0.5.1 语言选项显示母语名 + 当前语言译名（2026-12-06）

- **反馈**：语言下拉只显示母语名，缺少「当前界面语言里的意思」（如 `English（英语）`）。
- **数据**：新增 `i18n/language-names.json`，19 个界面语言 × 19 个目标语言的全量名称表；其中 17×17 复用
  hyperf-admin `client/web/src/locales/*/common.json` 的 `common.locales`（其 LocaleSwitch 同一口径），
  补齐荷兰语/波兰语作为界面语言与目标语言的条目，并补齐泰语目标名。
- **实现**：构建脚本校验 19×19 无空值后生成 `LANGUAGE_NAMES`；客户端 `languageOptionLabel()` 输出
  `native（translated）`，两者相同时只显示母语名；「跟随 DSH · <语言>」同样本地化。
- 自动化：新增 1 项测试（名称表完整性 + 内嵌 + 渲染函数存在），131 → **132 全绿**。
- 未验证：下拉实际显示效果需刷新页面后目视确认（纯客户端改动，无需重启宿主）。

## 0.6.0 支持项目与统一提示（2026-12-06）

- **图片**：`alipay.jpg`（640×960）与 `wxpay.jpeg`（780×1059）均 HTTP 200 / `image/jpeg`，本地可解码为有效
  JPEG；二维码内容未解码（无解码器），按用户提供的收款码处理。采用**热链**（不打包进仓库）。
- **实现**：宿主 `supportChannels` 配置（默认两条，校验 id/https，非法丢弃，显式空数组=关闭），协议 5，
  回包带 `support` 数组；客户端爱心入口 → 弹层内二级视图（返回按钮、标签页、懒加载、失败兜底、点击看原图）。
- **提示**：所有图标入口加 `.dsa-tip` 主题化气泡（120ms，`prefers-reduced-motion` 关闭动画）并保留 `title`；
  守夜胶囊补 `title`。
- **i18n**：新增 8 条文案 × 19 语言（64 键/语言），键集合与空值校验沿用 i18n 测试。
- 自动化：新增 2 项测试（捐赠通道默认/校验/空列表、回包 `support` 字段），132 → **134 全绿**。
- 未验证：二级视图观感、二维码加载与提示气泡在真实界面中的表现需重启宿主后目视确认。

## 0.6.1 图标、预览图与文档校对（2026-12-06）

- **支持图标**：旧心形路径 `M8 13.6 2.6 8.4…` 在 14px 下左右不等宽；改为对称描边心形
  `M8 13.5 3.1 8.6a3 3 0 0 1 4.2-4.2L8 5l.7-.6a3 3 0 0 1 4.2 4.2Z`，描边 1.3、圆角端点；用
  `qlmanage` 渲染 14px 与 2× 图目视核对。
- **插件详情页**：新增 `docs/preview.svg`（640×300 无文字：指示器、设置弹层、支持入口）与三个
  `DETAIL*.md`（每份一行图），`locale/or.json` 声明 `meta.detail`；渲染核对版面。
- **README 示意图**：重绘 `docs/images/panel.svg`（中文）与新增 `docs/images/panel.en.svg`（英文），
  覆盖当前全部控件（界面语言、三种试听、断网重试、支持/仓库/版本）；两版均 `qlmanage` 渲染核对，
  无文字溢出。
- **README 校对**：版本号 0.6.1、19 种语言、插件自管语言机制、测试 134、目录结构、设置弹层表格均更新。
- 未验证：DSH 插件页详情页与 README 图片在 GitHub/Gitee/npm 三端的实际渲染，需推送后目视确认。

## 0.6.2 实心爱心图标（2026-12-06）

- **反馈**：支持项目入口的描边心形看起来像一圈边框，且偏小。
- **改法**：心形改为**填充**（`fill="currentColor"`、无描边），尺寸 14 → **16px**（比周围 14px 线框图标略大）；
  弹层底部与支持视图头部共用同一组件，两处同步；README 中英文示意图底部图标也改为实心，版本文案更新为 v0.6.2。
- 核对：用 `qlmanage` 把 16px 实心心形与 14px 仓库图标并排渲染，尺寸与观感正常。
- 未验证：弹层内实际观感需刷新页面确认（纯客户端改动）。

## 0.6.3 捐赠页返回图标（2026-12-06）

- **反馈**：支持项目页左上角的返回图标视觉效果不佳。
- **改法**：裸 chevron 换成完整**左箭头**（viewBox 16，显示 16px，描边 1.6 + 圆角端点），RTL 下 `scaleX(-1)`
  镜像；头部把「返回 + 爱心 + 标题」收进同一 `dsa-head-label` 组左对齐，去掉右侧空占位（原
  `justify-content: space-between` 会把标题推到中间）。
- 核对：把旧 chevron、新箭头、带底 24px 三种方案用 `qlmanage` 并排渲染，选择完整箭头 + 宿主 ghost 悬停底。
- 未验证：弹层内的真实观感需刷新页面确认（纯客户端改动）。

## 0.6.4 去掉图标按钮的原生边框（2026-12-06）

- **现场**：截图显示弹层底部支持入口与捐赠页返回按钮外面有一圈带灰底的圆角边框。
- **根因**：这两个是 `<button>`，共用 `.dsa-icon-link`（原本只写 `display/width/height/border-radius/color/text-decoration`），
  未重置 UA 按钮样式，浏览器按默认画出 `border + ButtonFace 背景 + padding`。
- **改法**：`.dsa-icon-link` 增加 `padding:0; border:0; background:0 0; font:inherit; cursor:pointer;
  -webkit-appearance:none; appearance:none`；`:hover` 背景与 `:focus-visible` 焦点环不变。
- 断言：CSS 规则内已包含上述五个重置属性；`node --check` 通过；135 项测试保持全绿。
- 未验证：刷新页面后的实际观感（纯客户端改动，无需重启宿主）。

## 0.6.5 对称爱心路径（2026-12-06）

- **反馈**：实心爱心看起来是歪的。
- **根因**：0.6.2 用的路径末段是 `h-.98` + 一段控制点回到起点的直线，左侧顶部实际是一条 2px 的平边，
  左瓣比右瓣矮/平，视觉上向左倾。
- **改法**：换成左右镜像的三次贝塞尔路径
  `M8 13.4C6.2 11.9 2 8.4 2 5.3 2 3.3 3.5 1.9 5.3 1.9c1.1 0 2.1.6 2.7 1.5.6-.9 1.6-1.5 2.7-1.5C12.5 1.9 14 3.3 14 5.3c0 3.1-4.2 6.6-6 8.1Z`，
  关于 x=8 对称；用 `qlmanage` 并排渲染 16px 与 32px 版本核对；示意图底部爱心同步替换。
- 未验证：弹层内实际观感需刷新页面确认（纯客户端改动）。

## 0.7.0 捐赠多源回退与微信码更新（2026-12-06）

- **图片可达性实测（Globalping，5 地区）**：
  - `laraveladmin.cn/dist/img/alipay.jpg`：CN 282ms / US 3367ms / DE 2630ms / JP 2076ms / SG 2884ms，全部 HTTP 200；
  - jsDelivr npm 资源：CN 3192ms，US 214ms / DE 101ms / JP 495ms / SG 190ms；
  - GitHub raw：CN 1540ms（国内常态不稳），US 271ms / DE 232ms / JP 170ms / SG 89ms；
  - Gitee raw：CN 369ms，**US 失败**、DE 4517ms、JP 617ms、SG 1512ms。
  结论：单一图床无法同时最优，故采用「主图 + 多镜像回退」。
- **新微信码**：从用户截图裁出二维码卡片（904×936）压缩为 640×663 JPEG（51,497B），经 `scp root@j:
  /var/www/laravel/laraveladmin/public/dist/img/wxpay-2026.jpg` 上传；本机与 Globalping 均 HTTP 200
  （CN 206ms / US 1996ms / DE 1537ms / JP 4460ms / SG 1131ms）。
- **回退实现**：配置层校验 `fallbackImages`（仅 https、非法项丢弃）；客户端把 `[image, ...fallbackImages]`
  作为候选链，`onError` 前进，链路耗尽才显示兜底链接；切换通道会把该通道的重试计数归零。
- **包体**：`npm pack --dry-run` 实测 73 文件、167.6KB，`assets/donate/` 未进入包（`!assets/donate`）。
- **未验证**：镜像 URL 在推送后的实际可用性（下节补测）、面板中回退切换的真实观感。

## 0.7.1 应用内二维码放大（2026-12-06）

- **需求**：点收款码不要跳浏览器，在应用内放大预览。
- **实现**：二维码缩略图从 `<a target=_blank>` 改为 `<button>`（`cursor:zoom-in`），点击把 `zoom` 置真；
  `supportMode` 分支返回 `Fragment(panel, zoom ? overlay : null)`，放大层是 `position:fixed` 遮罩
  （`z-index:1300`、半透明底 + 4px 模糊），图片 `max-width:min(88vw,640px)`/`max-height:82vh`；
  遮罩、关闭按钮、`Esc` 关闭；「打开原图」只在放大层里作为显式外链。
- **交互细节**：`Esc` 优先关放大层再关弹层；外部点击检测排除 `.dsa-zoom`，避免点遮罩把整个弹层关掉；
  返回按钮离开支持页时同时清掉放大状态；放大图本身点击不关闭（防止误触），点遮罩才关。
- **i18n**：新增 `support.enlarge` / `support.close` / `support.openOriginal` × 19 语言。
- 未验证：遮罩层与放大图的真实观感、RTL 下按钮位置需刷新页面确认（纯客户端改动）。

## 0.7.2 真实效果截图（2026-12-06）

- **来源**：用户提供的实际运行截图（1732×968，macOS/简体中文/亮色主题），裁出弹层与底部指示器区域（x≥824），
  缩放到 772×823 存为 `docs/preview.png`（158,600 B，PNG）。
- **插件详情页**：`DETAIL*.md` 每份一行图，路径改为 `preview.png`（Host 的 asset 路由支持 png，单图上限 5 MiB）。
- **README**：中英新增「效果预览 / Screenshots」章节引用同一张图；dshmarket 的 README 预览抽取按
  `PREVIEW_WORDS`（preview / screenshots / 效果 / 预览 / 截图 / 界面…）匹配标题、alt 与 URL，因此标题与
  alt 都带「预览/截图」关键词，URL 为 `preview.png`。
- **清理**：删除不再被引用的 `docs/preview.svg`；`test/i18n.test.js` 的详情文档断言改为「必须是一行
  `preview.png` 且为真实 PNG（>20 KB）」。
- 未验证：市场/插件页渲染出的预览效果需重启 DSH 或等市场目录刷新后确认；此外市场卡片当前显示 v0.3.5 是
  dshmarket 自带目录快照过期，与包内容无关。

## 0.7.3 支付方式切换稳定性（2026-12-06）

- **问题**：支付宝 640×960、微信 640×663，`.dsa-qr{max-width:180px;max-height:240px}` 下渲染高度分别约
  240 / 186，切换通道时预览区高度变化 → 弹层重新量高、标签行下移，鼠标位置漂移。
- **改法**：新增 `.dsa-qr-box` 固定 196×250（白底、圆角、overflow hidden），图片 `max-width:100%;
  max-height:100%;object-fit:contain`，切换通道只换框内内容，不改变布局；标签行改为单行 `overflow-x:auto`
  （隐藏滚动条、`flex:none`、`white-space:nowrap`），通道数量变化不再增高；标签只过渡颜色，新图淡入
  180ms，`prefers-reduced-motion` 下无动画。
- 断言：`node --check` 通过；135 项测试保持全绿。
- 未验证：真实观感（应当无高度跳动）需刷新页面后切换两个通道确认；图片本身宽高比不同，框内左右留白
  会有差异，这是固定框的预期取舍。

## 0.7.4 捐赠页进入/返回动效（2026-12-06）

- **需求**：进入捐赠二级页与返回时都要有过渡动效。
- **实现**：Panel 内新增 `viewDir` 状态（`forward` / `back`），二维视图各自带 `key`（`support-view` /
  `settings-view`）与 `.dsa-view-forward` / `.dsa-view-back` 类，按 key 重挂载触发 CSS 动画：
  `opacity 0→1` + `translateX(±10px)→0`，180ms `cubic-bezier(.2,.7,.3,1)`；RTL 下用 `[dir="rtl"]`
  镜像 keyframes；`prefers-reduced-motion: reduce` 时全部关闭。
- **定位**：面板重挂载后 `panelRef` 指向新节点，`useLayoutEffect` 依赖加入 `snapshot.support` 使其重新
  `placePanel` 并重新观察尺寸，避免一次错位。
- 断言：`node --check` 通过；135 项测试全绿。
- 未验证：动画的真实观感（进入/返回方向、是否有可感知的闪烁）需刷新后手动确认。

## 0.8.0 多语言 README（2026-12-07）

- **结构**：根 `README.md` 保留简体中文全文与 19 语言切换行（当前语言 `**加粗**`）；其余 18 种语言在
  `docs/readme/<locale>.md`；`README.en.md` 已移入 `docs/readme/en.md`，`package.json` 的 `files` 同步移除。
- **示意图**：`docs/images/panel.<locale>.svg` + `indicator.<locale>.svg` 共 38 张，由 `i18n/<locale>.json`
  生成（术语与界面完全一致）；阿拉伯语 19 号镜像布局（标签右对齐、开关与下拉在左侧、底部图标顺序镜像），
  已用 `qlmanage` 渲染核对 en/ja/ar 三个样本；长文本按估算宽度截断加省略号。
- **详情页**：19 个 `i18n/<locale>.json` 写入 `meta.detail = docs/DETAIL.<locale>.md`，每份文档仅一行图片，
  指向 `images/panel.<locale>.svg`；构建脚本校验路径存在。
- **测试**：新增 `test/readme.test.js`（链接、结构、图片、声明、禁止复用中文截图），i18n 详情测试改为 19 份；
  仍在等待翻译文档生成后第一次全量运行。
- **打包**：`!docs/readme` 排除语言版 README，`npm pack` 实测 124 文件 / 337KB；包内保留根 README、
  19 张示意图与 19 份 DETAIL 文档。
- 未验证：GitHub/Gitee/npm 三端渲染 19 种语言的 README 与示意图的实际效果（需推送后目视确认）。

## 0.8.1 提示音改为满幅内置音（2026-12-07）

- **反馈**：提示音比系统声音小，放歌时几乎听不到；希望调到最大，响度交给系统音量。
- **根因**：原实现播放 macOS 系统提示音（`Glass`/`Basso`/`Ping`），这些文件本身电平低（约 -20dBFS 量级），
  在媒体播放背景下被掩蔽。
- **改法**：新增 `assets/sounds/{success,error,question}.wav`（22050Hz 单声道 16bit，时长 0.44–0.46s，
  峰值归一化到约 0.9 满幅，自研正弦/谐波合成，MIT 可控）；`lib/sound.js` 默认播放内置音，三平台均按
  **不做衰减** 的方式播放：macOS `afplay`（默认满幅，显式非 1 增益才传 `-v`）、Linux `paplay --volume 65536`、
  Windows `SoundPlayer.PlaySync()`（非默认增益时才用 `MediaPlayer.Volume`）。
- **兼容**：`successSound`/`errorSound`/`questionSound` 自定义路径仍生效；`soundVolume` 默认 1 = 最大。
- 测试：新增 WAV 资源校验（RIFF/WAVE、时长、峰值）与三平台命令/覆盖测试，全部 **135** 项通过；
  本机实际用 `afplay` 播放内置音返回 0。
- 未验证：Windows/Linux 上的实际响度需真机确认（命令与参数已单测锁定）。

## 0.8.2 音色还原 + 只提响度（2026-12-07）

- **反馈**：用户只要求「调大音量」，0.8.1 却换成了自研音源，音色变了——不可接受。
- **回退**：`lib/sound.js` 恢复系统音源（macOS `Glass`/`Basso`/`Ping`、Linux freedesktop、Windows `SystemSounds`）；
  删除 `assets/sounds/*.wav` 与相关打包资源。
- **响度**：macOS 新增 `amplifyDarwinCue()`：用系统自带 `afconvert` 把 `.aiff` 转成 22050Hz 单声道 WAV，
  按峰值缩放到 `0.95 × soundVolume`（默认 0.95 满幅），结果缓存在 `$TMPDIR/dsh-stay-awake-cues/`（按源文件
  mtime + 音量命名，复用不再转换）；实测 `Glass` 峰值 6149 → 31129（-14.5 → -0.5 dBFS，约 +14 dB），
  波形比例保持不变；转换失败时回落到直接播放原文件（不响就静默降级，不影响保活）。Linux/Windows 保持
  系统最大音量（`paplay --volume 65536` / `SystemSounds`），自定义音效文件不做归一化。
- 测试：声音相关 12 项（增益/裁剪/波形比例/缓存复用/缺失回落/三平台命令/限流/强制试听）。
- 未验证：本机只能确认命令成功与缓存电平；Windows/Linux 的实际听感需真机确认。

## 0.8.3 修复试听静音（2026-12-07）

- **现象**：弹层三个试听按钮都无声。
- **排查**：宿主进程启动于 21:10:47（`ps` 可见），当时仓库里 `assets/sounds/` 已被 0.8.2 的改名回退删除，
  但进程仍运行 0.8.1 代码 → 指向不存在的 WAV。另发现 0.8.2 生成的缓存文件 **不是合法 WAV**：
  `afconvert` 输出为 `RIFF/WAVE → fmt(16) → FLLR(4044) → data(72768)`，样本起点在 4088 而非 44，按 44
  起缩放把 `FLLR` 块头写坏，播放器拒绝。
- **改法**：`findWavData()` 遍历 RIFF 块链取 `data` 偏移/长度；`amplifyWav()` 只缩放该区间；`wavPeak()` 同源；
  缓存名带 schema `-v2`；转换后校验峰值 > 0 才落盘，否则返回 null 由调用方回退播放原系统音；临时文件
  `finally` 删除；`amplifyDarwinCue` 支持注入缓存目录，测试隔离。
- **验证**：本机重新生成缓存 `Glass-…-v2.wav`（data 偏移 4096、峰值 31129 ≈ -0.4 dBFS，`FLLR`/`data`
  块头保留），`afplay` 播放退出码 0；原系统音 `afplay` 同样退出码 0。
- 未验证：耳听确认需重启宿主后点试听（宿主端改动）。

## 0.9.0 自定义提示音与停止播放（2026-12-07）

- **需求**：三类提示音可自定义、可选本地音频、长音频可停止；README 加下载量徽章。
- **实现**：
  - `lib/sound.js`：`createSoundAdmin`（单活动播放、停止、状态、1s 限流）、`saveCustomSound`（kind/大小/
    扩展名校验，macOS OGG/FLAC → WAV 转换，替换时清理旧文件）、`clearCustomSound`、`soundStatus`。
  - `lib/server.js`：协议 6；`upload-sound`（base64，≤5 MB）/ `reset-sound` / `stop-sound`；回包 `sounds`；
    上传体上限 8 MB。
  - `lib/state.js` / `lib/config.js`：三类自定义音路径随 state 持久化并在启动时覆盖配置。
  - 客户端：新增「提示音设置」二级视图（文件选择 → base64 上传、试听、恢复默认、停止播放、播放中文案），
    文件类型/大小前端先校验，遮罩与视图切换沿用现有动效；`sounds` 视图与「支持项目」互斥。
- **验证**：上传/重置/停止动作、声音管理单测、三平台默认音源与状态、限流、WAV 处理均有测试；
  全量 **143** 项通过；本机 `afconvert` 转换路径已实测。图表示意更新（新增「提示音设置 / 管理」行，v0.9.0）。
- 未验证：真实点击「选择文件」、长音频停止与 Windows/Linux 播放体验需重启宿主后手动确认。

## 0.9.1 长音频默认播完（2026-12-07）

- **反馈**：不理解为什么长音频要 120 秒自动停；希望自然播放完。
- **结论**：在"单活动播放 + 新提示中断旧提示 + 停止按钮"的机制下，自动停不是必需；保留为可选防呆。
- **改法**：`soundMaxSeconds` 默认 `0`（不限制），>0 时按秒数在 `setTimeout` 到点停止（上限 3600 秒）；
  `playLimitMs()` 纯函数计算，回包 `sounds.maxPlayMs` 上报（0 = 不限）；客户端无需改动。
- 测试：`playLimitMs` 默认/120/裁剪/状态回传 + 配置默认与范围；声音与配置测试通过。
- 未验证：真实长音频播放与手动停止需重启宿主后确认。

## 0.10.0 快捷停止 / 恢复上次 / 下载走势图（2026-12-07）

- **状态栏停止图标**：`Indicator` 外面包一层 `dsa-pill-wrap`，停止按钮绝对定位在胶囊右侧（`inset-inline-end:-7px`），
  不参与布局所以胶囊宽度不变；`playing.startedAt` 驱动显隐，结束后延迟 1.5s 收起；点击 `stopPropagation` +
  `stop-sound`，不会打开弹层；RTL 用逻辑属性镜像。
- **试听即时显示**：服务端 `test-sound` 先 `play()` 再 `base()`（原顺序导致回包 `playing: null`）；轮询在
  `sounds.playing` 非空时降到 400ms；声音页停止按钮放进固定 `min-height:30px` 的容器，不再撑开面板。
- **双线**：行分隔改为相邻行 `border-top`，页脚保留单条上边框。
- **恢复上次**：`saveCustomSound` 替换前把旧文件复制为 `<kind>.last.<ext>`；`clearCustomSound` 保留 `.last`；
  新增 `restoreCustomSound` 与 `restore-sound` 动作，回包 `soundRestored`，协议 7。
- **走势图**：脚本本机运行成功（90 天数据，合成 760×220 SVG，裁掉零值前缀与未完成的最后一天）；渲染核对正常；
  新增 workflow（每周一 03:00 北京）→ 有变化才提交 → 推 GitHub 与 Gitee（`GITEE_TOKEN`）→ purge jsDelivr。
- 未验证：Gitee 推送需你在 GitHub 仓库添加 `GITEE_TOKEN` secret；真实观感（状态栏图标、停止按钮不跳动、
  恢复上次）需重启宿主后确认。

## 0.10.1 停止控件与文件名的显示优化（2026-12-07）

- **反馈**：声音页「停止播放」整行按钮过重；状态栏停止图标浮在胶囊边缘像一块贴片；自定义音显示成 `success`。
- **改法**：
  - 状态栏图标：`inset-inline-start:100%` + `margin-inline-start:5px`（完全在胶囊外，不重叠），18px 圆形、
    细描边、无投影，悬停反色；仍为绝对定位不改变胶囊宽度。
  - 面板按钮：`.dsa-sound-stop-btn` 居中胶囊（⏹ + 文案），固定高度行承载，无跳动。
  - 原始文件名：保存/替换/重置/恢复时维护 `<kind>.name` 与 `<kind>.last.name` 旁路文件，状态回包显示原名；
    查找音频文件时排除 `.name` 旁路，避免被当作音频。
  - 重置改为先把当前文件存为上一份，因此在**首次上传后重置**也能「恢复上次」；外部路径文件不再被删除。
- 测试：新增原名保存/重置后恢复/外链不删；声音相关 19 项、全量 148 项通过。
- 未验证：深色主题下的实际观感需刷新页面确认（纯客户端 + 宿主逻辑改动，宿主需重启）。

## 0.10.2 停止按钮并入胶囊（2026-12-07）

- **反馈**：停止按钮浮在胶囊外面像独立贴片，希望放到「守夜 · 保持中」绿色状态点后面。
- **改法**：`.dsa-pill` 从 `<button>` 改为容器 `<span>`（保留胶囊外观/悬停），内部为
  `button.dsa-pill-main`（月亮 + 文案，负责打开弹层）、状态点、以及播放时才渲染的 `button.dsa-pill-stop`
  （18px 圆钮、⏹ 图标，`stopPropagation` 只停止不弹层）；打开态高亮改用 `data-expanded` 属性选择器；
  RTL 由逻辑属性自动镜像。
- **影响**：播放期间胶囊宽度增加约 24px（播放结束 1.5s 后恢复），其余时间与之前一致；键盘焦点分别在
  主按钮与停止按钮上，互不干扰。
- 未验证：真实观感与点击区域需刷新页面后确认（纯客户端改动）。

## 0.10.3 悬停提示（2026-12-07）

- 补 `title` 的控件：胶囊内停止按钮（同时 `.dsa-tip` 主题气泡）、声音页五个操作按钮（附带当前音源名）、
  四个开关、三个试听小按钮、临时保持 30 分钟/2 小时、提示音「管理」入口；原有图标（返回/支持/仓库/npm）
  的提示保持不变。
- 未验证：浏览器原生 tooltip 的显示位置/延迟由系统决定，需刷新页面后目视确认。

## 0.10.4 胶囊宽度恒定与停止即时消失（2026-12-07）

- **反馈**：播放时胶囊会变宽；点停止后图标没有立即消失。
- **改法**：`.dsa-pill-slot` 常驻（20px），停止按钮只是槽位里的可选子元素，胶囊宽度不再随播放变化；
  Indicator 增加 `stoppedByUser` 状态——点击后立刻 `setShowStop(false)`（同时 `act({action:'stop-sound'})`），
  自然播放结束时才使用 1.5s 延迟隐藏。
- 未验证：真实观感需刷新页面确认（纯客户端改动）。

## 0.10.6 声音页宽度与停止图标配色（2026-12-07）

- **长文件名撑宽**：面板宽度是 `fit-content`，文件名 `nowrap` 的 min-content 会把卡片撑开。现在声音视图
  固定 380px（窄屏随视口收缩），文件名两行截断（`-webkit-line-clamp:2`）并**固定 30px 高度**，
  行宽由 `flex:1 1 0; min-width:0` 约束，宽高均不随文件名变化。
- **停止图标颜色**：主题提供 error/warn/success 三个状态色；停止是用户主动中断，不是错误，且要与绿色
  状态点区分，故选用 `--dsw-alias-state-warn-primary`（琥珀/警告色），悬停反色填充。
- 未验证：真实观感需刷新页面确认（纯客户端改动）。

## 0.11.0 费用统计与计费规则（2026-12-07）

- **自动化**：`node --test test/*.test.js` 197 项通过（+49，新增 `cost-calendar` / `cost-pricing` / `cost-projection` / `cost-service` / `cost-sources` / `cost-refresh` / `cost-server` / `cost-wiring` / `cost-layout` / `cost-ui`）：四桶与分档、按次费、倍数、1e-6 精度、峰谷窗口与法定工作日、快照历史与汇率换算、来源解析（DeepSeek Markdown、ECB XML、gov.cn 通知、holiday-cn、LiteLLM）、缓存读写、投影聚合、子代理归属 / 未归属、服务端 detail 与动作、协议 8、i18n 键一致性。
- **真实公开源**（本机联网，2026-12-07）：`refresh()` 返回 deepseek ok（2 条规则）、ecb ok（2026-12-04，usdPerCny 0.149912）、calendar ok（gov.cn 2026+2027 官方）、litellm ok（4385 条规则）；缓存写入后重新构造服务，`revision` 一致、峰谷窗口保持 09:00–12:00 / 14:00–18:00。
- **修复记录**：① 缓存重载会把已归一化的数字 peak windows 再按 `HH:MM` 解析，退回 0–1440（导致重启后全天按高峰计价）；`edge()` 同时接受数字分钟后修复，并加回归测试。② 刷新后的官方日历原先不落缓存，重启后要等下一次联网刷新；现随 `pricing-cache.json` 持久化。③ 实机点击费用胶囊时面板被 slot 祖先的 transform 偏移并裁切到窗口外：改为 react-dom portal 到 `document.body` + 视口夹紧/向上翻转，并新增 `cost-layout` 单测（4 项）。④ 守夜设置弹层缺少计费入口：补「计费统计」开关与 CNY/USD 选择（双入口），并加 `cost-ui` 静态接线测试（2 项）。⑤ 每轮金额首版落在 turnTail 独立行（宿主该插槽是纵向列），实机观感与「用量」分离：投影 wire 增加每轮收尾 assistant messageId，客户端改注册 `conversation.chat.assistant-actions`，在操作行「用量」元素后插入带 ¥ 图标的金额；宿主 wire 未更新时回退读取 `data-turn-tail` 定位轮次，并由操作行认领该轮以隐藏旧页脚行（历史超出 wire 窗口的轮次保留页脚单行回退），并补投影/接线/UI 测试。⑩ 插件详情页仍只描述保活/重试/提示音且预览为旧设置面板：19 语言 `meta.description` 增补费用统计（回合金额、悬停分项、会话面板、公开价目、隐私与总开关说明）；详情预览改为 640×300 费用统计示意图 `docs/images/detail.<locale>.svg`（zh / zh-Hant / en 本地化，其余语言用英文图），README 里指向已删除 `docs/preview.svg` 的说明一并修正；新增详情文档/预览图测试。⑨ 用户更关心输入/输出等分项费用：价目引擎按四桶单价拆出输入（未命中/命中）、缓存写、输出与高峰/空闲金额（按次费不摊入分类），悬停小计/回合明细/会话面板均展示；新增 `docs/images/cost.*.svg` 示意图与 19 语言面板图的三行计费设置，README/插件描述同步更新，补分项计价与文档配图测试。⑧ 对话里的「本轮合计」一直显示 `—`：`costAmountText` 收到的是整个轮次汇总（总金额在 `summary.cost` 下）而非金额对象，已改为 `summary.cost ?? summary`；同时按反馈去掉金额前的 ¥ 硬币图标，并补 UI 静态回归断言。⑦ 守夜「总开关」原只暂停防休眠、费用 UI 仍显示且价目仍自动刷新：改为总开关关闭时费用 UI 一并隐藏、价目自动更新暂停（计费偏好保留），守夜面板的计费开关同步禁用并提示，补 `costSetting`/刷新门控测试。⑥ 费用面板展开只有主代理/子代理且半透明、配置分散：面板改为只读统计（Token 四桶、缓存命中率、轮次/请求、峰谷、按模型、子代理明细、数据源），配置统一到守夜设置弹层（子代理口径也移过去），弹层背景改为宿主同款菜单色 + 背景模糊；新增 `cost.byModel`/`cost.cacheHit` 键并更新首启提示文案。
- **未验证**：GUI 悬停 / 点击 / 键盘与暗色主题观感、真实界面里 dock / turnTail 的实际位置、真实账单与估算的差异、宿主重启后投影恢复、DSH Desktop 真实加载（当前 Web GUI 需要登录 token，无法自动打开页面确认）。

## 0.11.1 费用卡片锚定统一（2026-12-07）

- **反馈**：输入框下方费用项点开的卡片与 activity/usage 统计弹层距离不一致。
- **依据**：从已安装 DSH bundle 提取宿主 CSS：统计弹层使用 CSS Anchor Positioning，
  `top: max(12px, calc(anchor(bottom) + 4px))`，翻转规则 `--dsh-stat-opposite` 使用
  `calc(anchor(bottom) + 8px)` / 12px 边距，左缘 `max(12px, anchor(left))`。
- **改法**：费用触发器设置 `anchor-name: --dsh-dsc-anchor`；`.dsc-anchored` 卡片使用
  `position-anchor` + 宿主同款 top/left + `@position-try --dsh-dsc-above/--dsh-dsc-wide`；
  不支持或在 RTL 下回退 JS（margin 12 / below 4 / above 8）；tooltip 同步 4/8；宽度不变。
- 测试：`test/cost-anchor.test.js` 断言锚定规则与回退数值；未做浏览器目视验证（需刷新后确认）。

## 0.11.2 费用卡片不显示的修复（2026-12-07）

- **反馈**：升级 0.11.1 后点费用总计无反应。
- **原因**：CSS anchor 路径下卡片按静态位置渲染（视口外），点击有状态但看不见；当前运行时无法目视验证。
- **改法**：`COST_ANCHOR_ENABLED = false` 默认关闭 CSS 锚定，费用卡片/提示走 JS 定位，数值保持宿主规范
  （12/4/8、宽度 360、焦点外关闭逻辑不变）；锚定代码保留待验证后启用。
- 未验证：真实间距观感需刷新页面后目视确认。

## 0.11.3 费用卡片间距 4px 校准（2026-12-07）

- **反馈**：截图对比仍显示费用卡片与触发项距离比宿主统计卡片大。
- **测量**：两张截图同缩放（dock 行高度一致）下，宿主卡片底边到触发行上沿 ≈4px；费用卡片 ≈8px——
  与代码一致（向上翻转为 8px）。
- **改法**：`costPanelStyle` 的翻转分支与 `costTipRect` 的向上分支均由 8px 改为 **4px**；
  窗口边距 12px、下方间距 4px 不变；测试同步更新。
- 未验证：需刷新后目视确认与 activity/usage 卡片一致。

## 0.11.4 回合金额弹层位置修复（2026-12-07）

- **反馈**：对话结果里点回合金额，弹层位置不对。
- **根因**：点击入口把 `costTipRect(event)`（悬停提示矩形，仅 {left, top, above, width}，无 bottom）传给
  `costPanelStyle`，后者按 `rect.top/rect.bottom` 计算落点 → 坐标错误；首版（0.11.0）即如此。
- **改法**：新增 `costTriggerRect(event)` 返回真实 {left, top, bottom}，三处 dialog 入口（CostTurnTail、
  CostMessageAction、CostDock）统一使用；tooltip 仍是 `costTipRect`。
- 测试：新增断言三个入口使用 `costTriggerRect`、禁止 `setDialog(costTipRect(...))`；全量 203 项通过。
- 未验证：需刷新后在对话中间/底部各点一次确认。

## 0.11.5 Dock 展开距离统一为 4px（2026-12-07）

- **反馈**：费用卡片与用量/守夜等展开项的距离仍不统一。
- **对照**：从宿主 bundle 提取到统计弹层规则 `max(12px, calc(anchor(bottom) + 4px))`；守夜指示器弹层自身用的是 8px。
- **改法**：`placePanel`（守夜弹层）gap 由 8 改为 4；费用卡片/悬停卡片此前已是 12/4；三者现在完全一致
  （边距 12、间距 4、左缘对齐、翻转规则相同）。
- 未验证：需刷新后并列点击 `用量`、`守夜`、费用三项确认。

## 0.12.0 多币种显示（2026-12-07）

- **自动化**：`node --test test/*.test.js` 213 项通过（+16，新增币种目录/语言映射、ECB 多币种汇率解析、社区 currency-api 解析与兜底、配置/服务端多币种校验、客户端目录一致性与换算、卡片 toggle 与详情开/关循环测试）。
- **数据源**（本机联网）：ECB 官方 XML 解析出 30+ 币种（USD/EUR/CNY/JPY/KRW/INR/IDR/THB/TRY/PLN/BRL/HKD 等）；社区 `@fawazahmed0/currency-api`（jsDelivr）返回 160+ 货币，补齐 TWD/VND/SAR/AED/RUB；内置快照作为离线兜底，`pricing-cache.json` 持久化汇率表。
- **交互**：金额/费用总计点击展开详情卡片，再点同一触发项关闭、再点再开（开→关→开），金额本身始终保留；点击其它金额会切换卡片。曾因在 setState updater 里读 `event.currentTarget` 导致第三次点击抛错、整块费用消失，已改为事件回调内先算矩形；本地 jsdom+React 验证循环正常。
- **规则**：CNY/USD 精确；其他显示币种按最新公开汇率换算并标 `≈`（历史金额不按请求时汇率精确换算，这一点在面板 `cost.fxApprox` 说明中明确）。未选择过币种时按界面语言默认，手动选择写入 `state.json`。
- **未验证**：真实 GUI 中的币种下拉、Intl 本地化名称、`≈` 观感与 RTL（阿拉伯语）展示需重启宿主并刷新页面确认；ECB 与社区汇率在同一天的口径差异（社区为最新可用日期）需对账。

## 未验证（明确记录，不代替验证）

| ID / 项 | 原因 | 何时可验 |
|---|---|---|
| AC-2 后台任务单独持有 | 验证需要「会话已 idle 但后台任务仍在跑」，而验收时本会话始终处于 running | 用户结束对话后用 `run_in_background` 跑一个 300s 任务观察 |
| AC-3 手动 `/compact` 期间保持 | `/compact` 是用户命令，Agent 无法自行触发 | 用户手动压缩时观察 |
| AC-5 等待审批时保持 | 审批等待期间会话本就 running，无法与普通运行区分 | 人工验证 |
| AC-9 不支持平台（真机） | 本机为 macOS，无法构造；逻辑已由接线测试覆盖（注入 `platform: 'aix'` 时不持有、不抛错） | Linux 容器/CI |
| AC-10 电池策略 | P1 未实现 | — |
| AC-11 运行中切换 `scope` | P1 未实现热切换（配置需重载） | — |
| UI 指示器与设置弹层渲染/交互 | 需要浏览器刷新后目视确认 | 用户刷新页面点击「守夜」查看 |
| 弹层开关 → 状态文件落盘 | 需要真实点击一次 | 点击后检查 `~/.dsh/plugin-data/dsh-stay-awake/state.json` |
| Windows 电源效果 | 无 Windows 真机；仅单测与命令生成验证 | 用户在 Windows 上 `powercfg /requests` |
| Linux 电源效果 | 无 Linux 真机；仅单测与命令生成验证 | 用户在 Linux 上 `systemd-inhibit --list` |
| 费用统计 UI（悬停/点击/位置/暗色主题） | 需要真实 GUI 交互与截图；Web GUI 需登录 token，无法自动确认 | 用户刷新页面后悬停/点击费用胶囊 |
| 真实账单与估算差异 | 需要供应商后台账单与同一时间段用量对比 | 用户一个月后核对 |
| 宿主重启后投影/缓存恢复 | 需要重启 Desktop 宿主 | 用户重启后查看历史会话与费用面板 |
| 0.11.0 在 Desktop 宿主中加载 | 插件为 `link:` 开发态，需用户在插件管理中重载/重启 | 用户重载插件或重启 DSH 后确认 |

## 复现命令

```bash
# 持有情况（macOS）
pmset -g assertions | grep -A2 'caffeinate command-line tool'
pgrep -fl 'caffeinate -i -w'

# 自动化测试
node --test test/*.test.js
node --test test/integration/macos-assertion.test.js
```

## 0.12.5 完成提示音兜底（2026-12-07）

- **自动化**：`node --test test/*.test.js` 215 项通过（+2：漏掉工作段边沿时按 turn 时长补响、`soundMinSeconds` 按 turn 时长判定）。
- **修复**：提示音不再只依赖 `activity.hasWork` 的工作段结束边沿；普通 `turn/end` 后 1.5s 兜底检查，未响过且无活跃工作时按该轮结果补响一次（`lastRungAt` 去重）。`user/message` 判定前移并对 resume tracker 加保护。
- **未验证**：真实桌面音频需人工确认（`afplay` 与系统提示音文件本机可得；若仍静音请检查系统输出音量/设备并点「试听」）。

## 0.12.7 团队子代理费用保留（2026-12-07）

- **自动化**：`node --test test/*.test.js` 216 项通过（+1：team 子代理销毁后其金额仍保留在合计）。
- **根因**：`session-f66206e2…` 第一轮有 13 个 team 子会话；子会话只在 `subagent/end` 落 ledger，而 team 成员不发该事件，销毁后金额从合计消失，出现 1.5 → 1.2 → 1.48 的回跳。
- **修复**：live 子会话 facts 记录为 lastChildFacts；`agent/disposed`/发现子会话消失时写入 `subagent-ledger.json`；team 子会话在 `agent/created` 登记 parent/turn。合计单调，不再回跳。
- **未验证**：真实 GUI 的团队会话需重启宿主后复测；仅看主代理可在守夜设置改「子代理费用 → 仅主代理」。

## 0.12.8 目标模式断网自动恢复（2026-12-07）

- **自动化**：`node --test test/*.test.js` 218 项通过（+2：goal 轮次在无人类输入时也可进入待恢复队列、runner 将 goal kind 传给恢复回调）。
- **根因**：`session-72834fea…` 的 goal 轮次由 driver 发起，无 `user/message`；旧 tracker 只接受人类输入轮次；`agent/error` 后 goal driver 会 disarm（goal phase 仍 active），于是既不自启也无人 resume。已用会话日志确认第 15 轮 `TIMEOUT`、`goal/change` phase=active、之后无 turn/start。
- **修复**：跟踪 goal active 状态；goal 轮 `turn/end` 网络错误后进入待恢复；探测通过后调用 `goals.resume(agent)` 重新 arm，普通轮次仍走空 retry 消息。
- **未验证**：真实目标模式断网→重连需重启宿主后复测；若 goal 驱动已 armed 但空闲，会回退到空 retry 消息并记录失败原因。

## 0.12.9 试听按钮暂停/继续（2026-12-07）

- **自动化**：`node --test test/*.test.js` 220 项通过（+2：同一音频暂停/继续与跨音频切换、服务端 test-sound 委托 toggle）。
- **行为**：`test-sound` 对同一 `kind` 正在播放时暂停（SIGSTOP），再次点击继续（SIGCONT）；不同 kind 切换播放；面板按钮文案同步为「试听/暂停/播放」，行内显示「正在播放/已暂停」。
- **未验证**：真实 `afplay` 的暂停/继续听感与 Windows 回退（Windows 会返回 unavailable）需真机确认；插件卸载会停止播放器。

## 0.12.10 试听改用浏览器音频（2026-12-07）

- **自动化**：`node --test test/*.test.js` 221 项通过（+1：`cueFileFor` 自定义音频 MIME；另含 `view=cue` 路由测试）。
- **根因**：0.12.9 对 `afplay` 发 SIGSTOP/SIGCONT，macOS CoreAudio 会重复播放冻结缓冲，听起来「卡好几遍」。
- **修复**：「试听」改为浏览器 `<audio>` 播放宿主 `view=cue` 输出的音频字节，暂停/继续保留位置；宿主 `test-sound` 只做一次性兜底，不再 SIGSTOP。
- **未验证**：真实浏览器对 WAV/自定义 cue 的播放、CSP 与音频设备需重启宿主并刷新页面确认；若预览加载失败会自动回退宿主播放。


## 0.12.12 插件详情页多图与语言跳转（2026-12-08）

- **自动化**：`node --test test/*.test.js` 222 项通过（详情页 19 语言链接、三图顺序、图片存在性、生成器 `--check`；新增 1 项、原单图断言改写）。
- **生成物**：`node scripts/build-details.mjs` 已生成 19 份 `docs/DETAIL.<locale>.md`；`node scripts/build-index.mjs` 已把市场索引版本更新为 0.12.12。
- **真实 DSH Web**：headless Chrome 打开「插件 → 守夜 → 查看」，详情页显示 v0.12.12；顶部导航渲染 19 个语言链接（当前「简体中文」加粗，其余指向 GitHub 对应 README）；下方三张图依次为 `indicator.zh.svg`（420×88）、`panel.zh.svg`（470×614）、`detail.zh.svg`（640×300），滚动到可见后 `naturalWidth > 0`。截图 `/tmp/detail-test.png`。
- **发布**：npmjs `latest` = 0.12.12，shasum `6c39329132bd0403bbe9fe6168c32ab09dae4855`；commit `9736b75`，tag `v0.12.12` 已推 Gitee/GitHub；jsDelivr 版本头为 0.12.12。
- **未验证**：其它 18 个语言详情页仅由测试校验生成物，未逐语言人工打开；GitHub 跳转依赖外网访问。

## 0.12.13 README/插件详情页 QQ 群（2026-12-08）

- **自动化**：`node --test test/*.test.js` 222 项通过（详情页 7 行/4 图、QQ 群号、外部二维码 URL、二维码不进 npm 包的断言）。
- **打包隔离**：`npm pack --dry-run` 为 0.12.13、141 files、457.0 kB；`docs/images/qq-group.png` 被 `!docs/images/qq-group.png` 排除，二维码图片未进入安装包；详情页/README 使用 jsDelivr 外链。
- **真实 DSH Web**：详情页显示 v0.12.13，三张本地预览图正常；末尾 QQ 卡片显示群号 391528810，二维码 `https://cdn.jsdelivr.net/gh/laraveladmin-cn/dsh-stay-awake@main/docs/images/qq-group.png` 加载成功（480×757）。截图 `/Users/zhangshiping/code/test/dsh-detail-qq.png`。
- **README**：根 README 与 19 份本地化 README 的「加入讨论 / Join the discussion」节均显示群号与 320px 二维码；本机 npm README 预览与 GitHub 渲染依赖外链可用性。
- **未验证**：其它 18 个语言的详情页 QQ 卡片只由生成/测试校验，未逐语言打开；QQ 群二维码长期有效性由群主维护。

## 0.12.14 费用浮层可移入并保持（2026-12-08）

- **现象**：金额 hover 出的费用明细在鼠标离开金额的瞬间关闭；浮层 `pointer-events:none`，且触发表与浮层之间有 4px 间隔，鼠标无法移入浮层。
- **修复**：浮层改为可交互（`pointer-events:auto`、`user-select:text`），在视觉间隙上增加 4px 命中桥；离开金额后延迟 160ms 关闭，移入浮层取消计时；移出浮层再计时，回到金额或浮层取消。覆盖单轮金额、输入框底部会话合计胶囊，以及旧协议的回退金额行。
- **验证**：`node --test test/*.test.js` 223 项通过（新增 `test/cost-ui.test.js` 回归断言）。真实 Chromium（DSH Web GUI）用 CDP 验证：单轮金额 hover 后浮层出现（`data-side="above"`、`pointer-events:auto`）；鼠标穿过 4px 间隔进入浮层保持；移出两者后 350ms 内关闭；底部会话胶囊同样通过；点击金额底部边缘仍能打开固定详情面板。
- **发布**：npmjs `latest`=0.12.14，shasum `d3c6684a2f42019461f3d5ce9a129bb83ff2502e`；commit `15ca507`，tag `v0.12.14` 已推 Gitee/GitHub；jsDelivr purge 200。
- **未验证**：Safari/Firefox 的手感；键盘 Tab 聚焦（本次只做鼠标悬停）。

## 0.12.15 DNS/代理类 SERVER 错误自动恢复（2026-12-08）

- **反馈**：`session-b468cea5-e70e-49ce-8fe6-77ce281ac692` 最后 turn24 以 502 `cannot resolve tunnel destination api.deepseek.com (ENOTFOUND)` 失败；恢复网络后没有自动开始。
- **根因**：该轮最终 `turn/end` 错误码为 `SERVER`；守夜默认只自动恢复 `TRANSPORT`/`TIMEOUT`，没有把这一轮加入待重试队列。当前 `api.deepseek.com:443` TCP/DNS 已恢复，所以不是探测问题。
- **修复**：`SERVER` 增加 DNS/代理/连接错误消息特判（`ENOTFOUND`、`EAI_AGAIN`、DNS/resolver、tunnel destination、socket hang up 等）；普通服务端 5xx 不自动重试。`autoResumeCodes` 显式包含 `SERVER` 时仍按用户配置生效。
- **自动化**：`npm test` 225 项通过（新增 SERVER+ENOTFOUND 可恢复、SERVER+普通 500 不恢复两项）。
- **未验证/说明**：该历史会话的失败发生在旧版本运行期间，队列不持久化，不会自动补跑；需手动点一次「重试」，后续同类失败由新逻辑自动恢复。

## 0.12.16 代码结构重构（2026-12-08，未发布）

- **范围**：`client.js`（5666 行）、`index.js`（1068 行）、`lib/cost/projection.js`（853 行）超过 800 行；按功能拆成客户端源码模块、宿主 runtime 模块和投影三层，保持原有行为/生成物契约。
- **客户端构建**：新增 `scripts/build-client.mjs`（esbuild 压缩单文件，`--check` 校验）；`scripts/build-i18n.mjs` 改为生成 `client/src/01-i18n.js`；`client.js` 仍是被 DSH 加载的单个 bundle（182 行）。
- **宿主**：`index.js` 29 行；`lib/runtime/start.js` 797 行，`subagents.js` 194、`sounds-admin.js` 44、`cost-detail.js` 36、`status.js` 23。
- **投影**：`lib/cost/projection.js` 150、`projection/state.js` 95、`projection/detail.js` 634。
- **拆分歧义修复**：重构后用户反馈「费用相关功能坏了、计费都不显示」。根因是拆分 `client.js` 时遗漏顶层常量 `COST_KEY`（只在费用组件内引用，bundle 仍能加载，渲染时抛 `ReferenceError: COST_KEY is not defined`，费用组件全部不挂载）。补回 `const COST_KEY = 'stayAwakeCost'`，并新增会真正执行 slot 组件的回归测试；删掉该常量时测试可复现 ReferenceError。
- **自动化**：`npm test` **229** 项通过；新增 `test/structure.test.js`（全仓手写 js/mjs ≤800 行、`build-client --check`、`MODULES` 顺序一致、`client.js` 可被 mock module loader 加载、slot 组件可在 fake projection 下执行）；`npm pack --dry-run` 为 0.12.16、148 files、452.9 kB。
- **真实 DSH Web 验证**（headless Chrome + 当前 Web GUI `http://127.0.0.1:59782/`）：页面恢复单轮金额 `¥0.8405` 与 `用量 15.1M tok`，输入框底部会话合计 `¥48.8832`；点击状态胶囊打开设置弹层，状态显示「保持中」、活跃源/范围/后端正常，19 语言与费用设置项齐全；过程中浏览器无未捕获异常。
- **发布**：commit `34e9d16`（含 `COST_KEY` 修复与 slot 运行时回归测试），tag `v0.12.16` 已推 Gitee/GitHub；npmjs `latest`=0.12.16，shasum `1e70953d09fa6f9bb193786cbd32f00841057e3a`；jsDelivr purge 返回 200。
- **未验证**：声音实际播放/上传与断网重试的真实网络切换（本次只验证 UI 与现有 229 项自动化）。

## 0.13.0 费用胶囊齿轮滚轮（2026-12-09）

- **需求**：费用胶囊的滚轮要像联动的多齿轮，按金额在各自数位的实际增量转动；例如 +100 时个位转 10 圈、十位转 1 圈；+0.01 时最低位转 10 圈、千分位走 1 格；+0.001 时最低位转 1 圈。低位转速必须明显快于高位，且静止时每位是完整数字。
- **自动化**：`npm test` **230** 项通过；新增 `costRollSteps` 齿轮比例断言（+100 的个/十/百位 = 100/10/1 步，+0.01 的末位/千分位 = 100/10 步，+0.001 的末位 = 10 步）、完整小数位、停止对齐断言。
- **无头浏览器 harness**：`/tmp/cost-roll-harness/gear.html` 加载当前 `client/src/61-cost-roll.js`；以 1.2s 间隔分别输入 +0.01 和 +0.001，采样各轮 `top`：+0.01 时末位轮转动约 80ms 已跨越多格，+0.001 同时段只前进约 1–2 格（约 10 倍转速差）；动画结束后所有轮位 `top/15` 为整数，`¥3.2096`/`¥3.2006` 完整显示。工作状态切空闲时 `settleDigits()` 立即归位。
- **未验证**：真实 DSH Web 页面的最终视觉需用户刷新页面确认；未生成/提交任何预览图片（本次已清理工作区临时截图）。
- **发布**：commit `c70fe17`、tag `v0.13.0` 已推 Gitee/GitHub；npmjs `latest`=0.13.0，shasum `f8477daed7bc67af7d34613bb5753a9bbbe9d40e`（与本地 `npm pack` 一致）；jsDelivr purge 返回 200。

## 0.13.1 费用滚轮连续衔接（2026-12-09）

- **问题**：0.13.0 的动画时长是上一笔费用刷新间隔的 68%，每段结束后留约 32% 的完整数字静止窗口；宿主连续推送时视觉上每段都停顿。
- **修复**：时长改为刷新间隔的 **98%**，上限 4s；下一笔样本到达时从当前轮位继续下一段。没有新样本时仍停在最近一次准确金额，不伪造空闲费用。
- **验证**：`npm test` **230** 项通过；无头浏览器 harness 在 600ms 刷新下以 20ms 采样，119/120 帧轮位变化，无超过一个采样帧的静止；停止刷新后所有轮位 `top/15` 为整数并显示完整金额。
- **发布**：commit `4d9c734`、tag `v0.13.1` 已推 Gitee/GitHub；npmjs `latest`=0.13.1，本地 `npm pack` shasum `c1fb474e1579674636f5e3e556e9d1a505f83b40`；发布后做 jsDelivr purge。

## 0.13.2 费用滚轮延迟一拍播放（2026-12-09）

- **方案**：累计金额样本延迟一拍播放。以 `t=1 +100`、`t=3 +200`、`t=4 +300` 为例（金额为增量）：`t=3` 播放 `0→100`，`t=4` 播放 `100→300`，结束跳过队列最多 1s 追到最终 `600`。单轮只有一笔时结束后 1s 内滚完。
- **自动化**：`npm test` **230** 项通过（延迟队列、单轮最终段、整数位宽变化保留播放历史等断言）。
- **无头浏览器**：按上述时间轴验证首笔后数字不动；第二笔后播放 `0→100`；第三笔后播放 `100→300`；结束时 1.2s 内对齐 `600` 且没有回退。使用 `/tmp/cost-roll-harness/delayed.html`，未保存预览图。
- **发布**：commit `f29e3bb`、tag `v0.13.2` 已推 Gitee/GitHub；npmjs `latest`=0.13.2，shasum `89a70f146d4692105fd1854fb9ce7e7ab7996aed`（与本地 `npm pack` 一致）；jsDelivr purge 待执行/已执行。

## 0.13.3 费用滚轮严格串行进位（2026-12-09）

- **方案**：一段播放按低位到高位拆成互不重叠的阶段；每阶段时长与步数成比例，所有轮同角速度。`+100`：个位 100 步（10 圈）→ 十位 10 步（1 圈）→ 百位 1 步；`+0.01`：最低小数位 100 步 → 千分位 10 步 → 百分位 1 步。大额跳变只作用于增量量级覆盖的整数轮，避免小数轮先转几百万步。
- **自动化**：`npm test` **230** 项通过；新增 `costRollStageDurations` 阶段切分、`costRollInRange` 量级过滤、最低位优先排序断言。
- **无头浏览器**：模拟 `0→100→200`，播放 `0→100` 时个位先转；个位阶段结束前，十位/百位保持不动；个位结束后十位开始，最后百位进位。未保存预览图。
- **发布**：未发布到 npm（该行为随后被 0.13.4 的 A 效果取代），仅保留 tag `v0.13.3`。

## 0.13.4 费用滚轮修正为同时启动的 A 效果（2026-12-09）

- **修正**：0.13.3 误做成严格串行（高位等待低位完成）；用户确认要 A：同时启动、同一角速度，步数少的高位提前停止，低位继续。
- **示例**：`+26` 时十位走 2 格提前停，个位继续走 26 格最后停在 6；`+100` 时个位 100 格持续最长，十位 10 格先停，百位 1 格更早停。
- **自动化**：`npm test` **230** 项通过；新增同时启动、`costRollWheelDurations` 按步数比例分配时长、+26 提前停止断言；大额跳变量级过滤仍保留。
- **发布**：commit `a2ec3cc`、tag `v0.13.4` 已推 Gitee/GitHub；npmjs `latest`=0.13.4，shasum `38bd935cb8d642bd465c9f85824089b1b022ba23`（与本地 `npm pack` 一致）；jsDelivr purge 已执行。

## 0.13.5 费用滚轮按整圈级联进位（2026-12-09）

- **方案**：低位轮连续转，每完成 1 圈（10 格）触发高一位进 1 格；高一位累计完成 1 圈后再触发更高一位。`+100`：个位 10 圈，十位每圈进 1 格共 1 圈，最后百位进 1 格；`+26`：个位 2 圈+6，十位在第 1、2 圈后各进 1 格后停止，个位继续到 6。
- **自动化**：`npm test` **230** 项通过；新增 `costRollCarryFrames` 进位帧、按 10 格触发、`costRollSteps` 向下取整（+26 十位为 2 格）断言。
- **无头浏览器**：模拟 `0→100→126→152`，播放 `100→126` 时个位先动；约 385ms 个位第一圈结束后十位才开始；十位两次进位后停止，个位继续滚到 6；最终十位为 2、个位为 6。
- **发布**：commit `e44ff30`、tag `v0.13.5`；npmjs 0.13.5 已发布，shasum `2e9c3641777811fc80df8999ec2483c050688861`。

## 0.13.6 费用滚轮保证只向上（2026-12-09）

- **修正**：增加单调保护，后续费用样本低于已显示目标时不启动反向动画、不 snap 回退；工作结束时只向前追到最终金额。级联进位和延迟一拍播放保持不变。
- **自动化**：`npm test` **230** 项通过；新增“Never animate (or snap) a wheel backwards”和最终段不回退断言。
- **发布**：commit `f543c47`、tag `v0.13.6` 已推 Gitee/GitHub；npmjs `latest`=0.13.6，shasum `5fa51b5153fea04cd8c4eac028e7d301020d5a24`（与 npm 校验一致）；jsDelivr purge 已执行。

## 0.14.0 金额动效与费用滚轮队列（2026-12-09）

- **问题**：0.13.6 仍是“每笔样本重开一段”的单段播放。样本间隔变化时上一段提前停住，下一笔到达才再动；进位步数用 `floor(delta / 10^place)`，起点相位在某一位上时会少 1 格并在段尾 snap；从 100 开始的段还把相对坐标当绝对坐标渲染成 000。
- **修复**：累计样本入队并按确认顺序回放，保持一拍储备；新样本不打断当前进位；孤笔等满自身真实间隔后自动开播。纯函数计划按轮子绝对相位计算进位，低位轮线性转、高位轮只在低位整圈后滚一格；段起点加起始数字偏移，所有段以整数格结束。大额增量不为低于底轮的小数位生成百万步。宽度按取整后的目标整数位计算，前导列静止收起、低位到 9 时提前出现。
- **自动化**：`npm test` **243** 项通过。新增 `test/cost-animation.test.js` 覆盖金额动效默认值与三档；`test/cost-roll.test.js` 12 项：底轮选择、相位步数、`+26`/`+100` 级联、`8→18`/`8→34`、`0.01`/`0.001`、`0.0599→0.1599` 相位底轮、`0.9999→1.0001` 全链进位、`99→100`、`100→200.0001` 宽增量、随机量级组合单调/整数结束、量化；`test/cost-ui.test.js` 更新队列、孤笔定时、最终截止、段起点偏移、前导列和整数格断言。
- **无头 Chromium harness**：加载真实 `client/src/61-cost-roll.js` 组件（React 18）按 16ms 采样。`steady`：600ms 间隔从 1.2s 起连续播放到 8.2s，无 >120ms 静止；示例 `0→100→300→600`：2.0s 后连续播放到 6.1s，终点 600；单笔 `+26`：2.0s 开播、3.0s 到 26；`endmid`：2201ms 结束于 300 中途，3185ms 追到 300（0.98s）。所有场景结束为完整数字。
- **金额动效三档**：守夜设置「金额动效」默认**平滑追涨**，可选**齿轮滚动**或**无动效**；选择经 `set-cost-animation` 持久化为 `costAnimation`。平滑档使用实测速率 + `0.35/s` 缓修正，确认累计值为硬上限；无动效直接显示精确值。无头 Chromium：平滑 `steady` 0.62s→8.54s 连续变化，无 >120ms 静止；平滑 `endmid` 2201ms 结束、3168ms 对齐 300（967ms）；`none` 保持精确静态值；滚轮档回归通过。
- **文件行数**：拆分后 `61-cost-roll-engine.js` 246、`61-cost-roll.js` 491、`61-cost-smooth.js` 150；`50-panel.js` 702、`lib/runtime/start.js` 797，均低于 800。当前无手写业务文件超过 800 行，`start.js` 为下一个拆分候选。
- **未验证**：真实 DSH 页面需 ⌘Q 重启（宿主新增 `costAnimation` 设置与 `set-cost-animation` 动作）后确认；仅刷新只更新客户端，设置动作会因旧宿主缺少该 action 而失败。
- **发布**：commit `362611d`、tag `v0.14.0` 已推 Gitee/GitHub；npmjs `latest`=0.14.0，shasum `a82662af5577886efad2d59fc4a9147d11bf7248`（与本地 `npm pack` 一致）；jsDelivr purge 已执行。

## 0.14.1 金额动效结束收住（2026-12-09）

- **问题**：金额动效的 active 来自守夜 `holding`；`holding` 在回合结束后仍会保持 `releaseDelayMs`（默认 30s），平滑追涨于是继续慢速追差距，迟到的费用更新还会再开一段。
- **修复**：成本投影 `wire.view` 增加非门控 `busy: state.open !== null`（view version 4）；`CostDock` 用 `busy` 决定 `animating`，旧宿主回退 `view.running`，再回退 `holding`。平滑追涨的结束窗口固定在回合结束点（`COST_ROLL_FINAL_MS - GUARD`，约 950ms），窗口内不受迟到更新重置；窗口结束后新值直接精确显示。滚轮模式同样使用 `busy`。
- **自动化**：`npm test` **243** 项通过；`cost-projection` 增加 open/ended 的 `busy` 断言；`cost-ui`/`cost-animation` 增加 `view.busy`、`active: animating`、`settling/settled` 断言。
- **未验证**：真实 DSH 页面需 ⌘Q 重启（宿主投影新增 `busy`）后确认结束手感；金额算法未改。
- **发布**：commit `b936f35`、tag `v0.14.1` 已推 Gitee/GitHub；npmjs `latest`=0.14.1，shasum `6425c4ad8f85bbde500df277641754617f84f5f5`（与本地 `npm pack` 一致）；jsDelivr purge 已执行。

## 0.14.2 音效管理返回按钮恢复（2026-12-09）

- **问题**：音效管理二级视图的返回图标无响应。`SoundsView` 从 `Panel` 拆出后漏传 `setViewDir`，点击回调访问未定义变量并抛 `ReferenceError`。
- **修复**：`Panel` 向 `SoundsView` 传入 `setViewDir`；返回按钮继续执行 `setViewDir('back')` 和 `store.set({ sounds: false })`。
- **自动化**：`npm test` **244** 项通过（新增 `test/sounds-ui.test.js` 断言 SoundsView 解构、Panel 传入和返回动作）。
- **未验证**：真实 DSH 页面需刷新客户端后点一次返回确认。
- **发布**：commit `eff93ac`、tag `v0.14.2` 已推 Gitee/GitHub；npmjs `latest`=0.14.2，shasum `a38dfaf69efe07f505e8756d08f5905d5f47ec62`（与本地 `npm pack` 一致）；jsDelivr purge 已执行。

## 0.14.3 准备（并入 0.15.0）没有用量时不显示金额（2026-12-10）

- **问题**：手动停止的回合在宿主侧没有 usage（真实日志：`assistant/attempt` 的 `stream` 为空数组，随后 `turn/end reason.kind = "aborted"`），成本投影 `requests = 0`，但回合页脚与会话胶囊仍按“启用即渲染”显示 `¥0.0000`。
- **修复**：`costHasUsage(summary)` 以 `requests > incomplete` 判定“有已上报用量”；回合页脚、回复操作栏、会话胶囊都先过这道门，空会话不渲染。`costByTurn` 补 `requests`/`incomplete`，旧轮走紧凑回退时也能判断；缺字段时按“有用量”处理。
- **证据来源**：`~/.dsh/sessions/--Users-zhangshiping-code-test--/session-0e2fd404-4c29-4d37-b7a7-92117c9b5e20/session.v4.jsonl.zstd` 第 6 轮（2026-12-10 09:05:40，`turn/end` aborted）确认没有 usage 事件。
- **自动化**：`npm test` **250** 项通过。`test/cost-usage.test.js` 6 项：纯函数、门控位置、真实事件序列投影、紧凑回退计数，以及 vm + 假 React 执行真实 `client.js` 注册插槽（停止回合 tail/dock 返回 `null`、action 只有隐藏占位；有用量回合仍渲染 `¥1.2500`）。
- **未验证**：真实 DSH 页面的视觉验证未做（无浏览器控制权）；刷新后应观察停止回合与会话胶囊都不再出现 `¥0.0000`。`costByTurn` 新字段要 ⌘Q 重启宿主才对 200 轮以前的旧轮生效。
- **发布**：未单独发布；该项并入 0.15.0。

## 0.15.0 工作时间音效（2026-12-10）

- **需求**：工作时段用内置系统音、其它时间用自定义音；工作日默认中国法定工作日（含调休），可选周一至周五 / 自选星期 / 每天；支持跨天夜班；时区默认宿主本机并可覆盖。详见 `docs/需求/02-工作时间音效.md`。
- **实现**：`lib/sound-schedule.js` 纯函数负责时段、工作日、夜班与时区；`createSoundAdmin` 每次播放按宿主时钟判定并选择内置/自定义音；`sounds.schedule` 暴露 `phase`、生效时区与两种音源名；新动作 `set-sound-schedule` 严格校验并写 `state.json`；协议 9；二级界面新增开关、时间输入、工作日选择、星期开关、IANA 时区选择、三档试听与双音源显示。
- **自动化**：`npm test` **288** 项通过。新增 `test/sound-schedule.test.js`（10 项：时钟、默认/非法值、部分状态、严格动作、左闭右开边界、四种工作日、中国节假日/调休、夜班归属、DST/时区覆盖）与 `test/sound-work-hours.test.js`（9 项：内置/自定义选音、夜班、中国日历、时区覆盖、状态双音源、禁用/缺省、宿主动作与预览参数、旧宿主不支持）；config / state / sounds-ui 补 19 项（含用假 React 执行真实 `client.js` 的插槽，断言二级界面渲染出时段/工作日/时区弹层/试听；另单测时区过滤（名称与 `+8` / `UTC+03:00` / `GMT-5` / `0330` 偏移匹配）、UTC 偏移显示、弹层翻转与横向钳制、固定展开高度、列表内滚动不关闭、点击弹层内选项不关闭设置面板、设置区位置、名称靠左控件靠右、表单常驻、自定义星期行折叠/展开动效、开关不改变卡片高度）。
- **未验证**：真实 DSH 页面的视觉与交互未做（无浏览器控制权）；需刷新页面 + ⌘Q 重启后人工确认开关、时间输入、星期选择、时区选择、三档试听与跨时段播放。无 `Intl.supportedValuesOf` 的引擎只有「跟随本机」选项，可用配置覆盖时区。
- **发布**：commit `61dfa6f`、tag `v0.15.0` 已推 Gitee/GitHub；npm 发布为异步 202，约 3 分钟后可读；npmjs `latest`=0.15.0，shasum `c60ff024201421f5d79d3a946ca659fecd1559d5`（与本地 `npm pack` 一致）；jsDelivr purge 已执行（200）。

## 0.15.1 DeepSeek 账号通道计价（2026-12-11）

- **问题**：用户切到 DSH 的 DeepSeek 账号模型后，费用金额不再变化（`¥0.0000` 或停在旧值），token 照常增长。
- **证据来源**：`~/.dsh/sessions/--Users-zhangshiping-code-test--/session-4a4817f9-93c0-497c-abfa-11d1d25f708a/session.v4.jsonl.zstd`。`request/header` 的 `header.config` 与 `assistant/message.source` 都是 `{ provider: "deepseek-account", model: "deepseek-flash" }`，`source.replayState.response.kind = "deepseek-messages"`；同模型同协议，只是凭据通道不同。该 workspace 内 `deepseek-account` 首次出现在 2026-12-10 17:14，此后会话全部走账号通道。
- **根因**：`lib/cost/service.js` 的 `resolveRule` 要求 provider 精确匹配；官方 DeepSeek 价目源（`lib/cost/sources.js`）、社区源（LiteLLM）与内置快照（`lib/cost/builtin.js`）都只写 `deepseek`，`deepseek-account` 无规则 → 全部请求按未定价（设计上不猜价）处理，金额为 0。
- **修复**：新增 `lib/cost/providers.js`（`PROVIDER_ALIASES = { 'deepseek-account': 'deepseek' }` 与 `providerCandidates`）；`resolveRule` 在每个来源组内先按原始 provider 匹配、未命中再按别名匹配，因此显式的账号价目（config / 本地文件）优先，未知 provider 仍不别名。展示层（`byModel`、逐请求明细）保留原始 provider。
- **自动化**：`npm test` **293** 项通过。新增 `test/cost-providers.test.js` 5 项：别名表与候选顺序、账号通道解析到 DeepSeek 规则（未知模型仍为 null）、账号专属配置优先、`deepseek` 配置同样作用于账号通道、账号回合已计价且 byModel/明细保留原始 provider、未知 provider 仍未定价。
- **真实数据回放**（只读离线回放本机会话，插件自己的 projection + pricing）：

| 会话 | provider | 请求 / tokens | 修复前 | 修复后 |
|---|---|---|---|---|
| 12-10 17:14 `session-1506faf3` | deepseek-account | 48 / 3,475,914 | ¥0.0000（unpriced 48） | ¥0.6059 |
| 12-11 11:05 `session-bec40b78` | deepseek-account | 80 / 11,493,388 | ¥0.0000（unpriced 80） | ¥1.1904 |
| 12-11 11:10 `session-4a4817f9` | deepseek-account | 25 / 1,321,868 | ¥0.0000（unpriced 25） | ¥0.2247 |
| 12-10 09:04 `session-726061d4` | deepseek | 363 / 156,069,713 | ¥10.9699 | ¥10.9699（不变） |

- **未验证**：真实 DSH 页面未重启验证；本次为宿主端计价改动，需 ⌘Q 重启 DSH 后历史账号会话金额才会补出。客户端无改动。

## 0.15.2 小米第一方通道计价与全 0 usage（2026-12-11）

- **问题**：切到小米模型后金额全部为 0；同一会话里被 400 拒绝的一轮显示 `¥0.0000`。
- **证据来源**：`~/.dsh/sessions/--Users-zhangshiping-code-test--/session-73ac1bee-4a0c-4bb2-9b3a-b65f903b7f4b/session.v4.jsonl.zstd`。`request/header` 与 `assistant/message.source` 都是 `{ provider: "xiaomi", model: "mimo-v2.6-pro" }`；第 2 轮 `mimo-v2.5` 的 `assistant/attempt` 里 usage chunk 为 `{inputTokens:0, outputTokens:0, totalTokens:0}`，紧接着 `finish.reason.failure.message = "400: {\"code\":\"400\",\"message\":\"Unsupported model mimo-v2.5\"}"`。
- **根因**：DSH 第一方小米 provider id 是 `xiaomi`（`api.xiaomimimo.com`），社区价目表把它命名为 `xiaomi_mimo` 且只有 v2.6 两个型号 → `resolveRule('xiaomi', …)` 全部为 null；另外全 0 usage chunk 被投影当成「有用量」，失败轮显示 `¥0.0000`。
- **修复**：`lib/cost/providers.js` 增加 `xiaomi → xiaomi_mimo` 别名；`lib/cost/builtin.js` 补齐小米第一方 6 个型号（USD 单价，取自 DSH 自带模型目录，v2.6 与社区表逐项一致）；`lib/cost/projection/state.js` 的 `usageFrom` 把五个桶全 0 的 usage 视为未上报。
- **自动化**：`npm test` **297** 项通过。新增 `test/cost-providers.test.js` 2 项（社区表优先级 + 内置兜底 + 原始 provider 展示；小米回合 USD 计价）与 `test/cost-usage.test.js` 2 项（全 0 usage 不计请求；仅缓存命中仍计价）。
- **真实数据回放**（只读离线回放，插件自己的 projection + pricing）：

| 回合 | provider / model | 修复前 | 修复后 |
|---|---|---|---|
| 1 | deepseek-account / deepseek-flash | ¥0.004305 | ¥0.004305（0.15.1 已修复） |
| 2 | xiaomi / mimo-v2.5（400 拒绝，全 0 usage） | ¥0.0000（unpriced） | 不显示金额（requests = 0） |
| 3 | xiaomi / mimo-v2.6-pro | ¥0.0000（unpriced） | ¥0.063213 |
| 4 | xiaomi / mimo-v2.6-pro | ¥0.0000（unpriced） | ¥0.001141 |

  合计由 `¥0.004305`（`unpriced` 3）变为 `¥0.068659`（`unpriced` 0）；按模型看 `xiaomi/mimo-v2.6-pro` 两次请求、45,593 tokens。
- **未验证**：真实 DSH 页面需 ⌘Q 重启宿主后确认；客户端无改动。

### 0.15.2 补充：内置 provider 选项的计价覆盖审计

- **方法**：从 DSH 的 `app.asar` 提取 `@earendil-works/pi-ai/dist/providers/data/*.json`（设置面板「第三方模型提供商」的选项就来自这份已安装 catalog），得到 42 个 provider、约 1,700 个型号及其目录单价；用插件自己的 `resolveRule`（社区快照 + 内置快照 + 别名）逐项匹配，并对每个候选别名逐型号比对输入 / 缓存命中 / 输出单价是否与目录一致。
- **本轮新增并核对的别名**（目标表覆盖到的型号单价全部一致）：`moonshotai` / `moonshotai-cn` → `moonshot`（3/4）、`google-vertex` → `vertex_ai-language-models`（12/14）、`zai-coding-cn` → `zai`（2/4）、`minimax-cn` → `minimax`（1/3）。
- **按原始 provider 直接计价**（覆盖型号数）：Anthropic 17/17、OpenAI 34/45、Azure 29/45、Mistral 26/40、Baseten 21/22、Meta 6/6、xAI 4/4、Cerebras 2/2、Groq 4/7、Z.ai 4/7、DeepSeek 2/2、Xiaomi 6/6、MiniMax 1/3、OpenRouter 2/479。
- **刻意不加别名**（宁可 `—` 也不按可能错误的价目计费）：
  - Google：公开表 `gemini` 与 DSH 目录有 2 倍级差异（`gemini-flash-latest` 0.75/3.75 vs 1.5/9；`gemini-4-argon` 4/20 vs 2/10）；
  - Together：模型 id 全部对得上，但 DSH 目录缓存命中价为 0，公开表缺省按未命中价，套用会明显高估；
  - Cloudflare Workers AI：同类缓存价问题（13/21 覆盖、仅 3 个价一致）；
  - Fireworks / GitHub Copilot / OpenCode Go / Amazon Bedrock / Vercel AI Gateway：覆盖到的型号里仍有 1 到数十个价格不一致（如 OpenCode Go 的 `deepseek-v4-pro` 目录价是公开表一半、Bedrock 多数型号相差约 10%），整体套用会引入偏差。
- **公开表无法覆盖（继续显示「未定价」）**：HuggingFace、OpenCode、Cloudflare AI Gateway、Radius、Ant Ling、Kimi Coding、NVIDIA（目录价 0）、Typesafe（目录价 0）、Qwen Token Plan 与 Xiaomi Token Plan（套餐，目录价 0）。这些通道没有可对齐的公开单价，可用 `cost.pricing.models` / `cost.pricing.file` 自行补价。
- **另发现**：`pricingUpdate.sources.openrouter` 配置项与 `OPENROUTER_URL` 常量存在，但刷新流程里**没有实现** OpenRouter 源（`refresh` 只跑 official / community FX / calendar / LiteLLM），因此 OpenRouter 目前只能靠 LiteLLM 的 `openrouter` 6 条规则，覆盖 2/479；该配置项属于死配置。

## 0.16.0 DSH 模型目录价目源（2026-12-11）

- **背景**：0.15.2 审计「第三方模型提供商」42 个 provider / 1709 个型号，公开价目表只覆盖 178 个（10.4%）；网关、第一方命名不一致与缺型号导致大面积「未定价」。
- **实现**：`lib/cost/catalog.js` 只读解析本机 DSH 安装包的 `@earendil-works/pi-ai/dist/providers/data/*.json`（asar 与解包目录两种形态），校验 SHA256 后生成 `dsh-catalog` 规则；`lib/cost/service.js` 新增目录组（config > file > 官方/社区快照 > 目录 > 内置）与 `setCatalogRules`；`lib/runtime/cost-catalog.js` 启动异步加载、`ctx.effect` 卸载取消；配置 `cost.pricing.catalog: auto | off | <path>`。DeepSeek 排除（保留官方峰谷），0 价套餐型号跳过（保持「未定价」）。
- **自动化**：`npm test` **310** 项通过。新增 `test/cost-catalog.test.js` 11 项：合成 asar 解析（provider id / 规则映射 / 0 价跳过 / 去重）、篡改 SHA 拒绝、坏 header 拒绝、解包目录、显式路径 + 缓存回退、off/缺失降级、候选路径去重、DeepSeek 排除、服务优先级（社区优先 / 目录补缺 / 清空恢复）、配置项；`test/cost-wiring.test.js` 新增 1 项：`start` 只调用一次 loader 并把规则接入投影（HuggingFace 回合按目录价计费）。
- **真实 DSH 冒烟**（本机，`/Applications/DeepSeek Harness.app/.../app.asar`，DSH 200.3MB）：
  - `loadCatalog({ path: "auto" })` 经宿主环境变量 `DSH_INSTALL_DIR` 命中 `/Applications/DeepSeek Harness.app/Contents/Resources/app.asar`；目录加载 41.2ms；版本 `pi-ai 1.3.0`；42 provider；1707 个型号（不含 DeepSeek）；1532 条规则；175 个 0 价型号；
  - 1532 条目录规则全部能被服务解析（0 个未定价）；
  - 示例目录价（USD/百万 token，input / cacheRead / output）：HuggingFace `deepseek-ai/DeepSeek-R1` 0.7 / 0 / 2.5；Google `deep-research-max-preview-04-2026` 2 / 0.2 / 12；Together `deepseek-ai/DeepSeek-V4-Flash-0731` 0.14 / 0.03 / 0.28；GitHub Copilot `claude-fable-5` 10 / 1 / 50；Bedrock `amazon.nova-2-lite-v1:0` 0.33 / 0.0825 / 2.75；OpenRouter `anthropic/claude-fable-5` 10 / 1 / 50；
  - 端到端投影：HuggingFace 1,000,000 输入 token 的回合 = **¥4.67205 / $0.7**，`unpriced = 0`，`byModel = huggingface/deepseek-ai/DeepSeek-R1`；
  - Moonshot 仍命中社区价（0.95 / 0.16 / 4），证明目录只在公开表缺口处生效。
  - 启动接线冒烟：用真实目录走 `start()`（`cost.pricing.catalog: <asar>`），HuggingFace 回合 ¥4.669468 / $0.7，`unpriced = 0`。
- **未验证**：插件宿主进程内的目录路径发现（本机普通 Node 读取已通过；需 ⌘Q 重启后确认日志/面板）；Web / CLI（无 asar）安装形态；面板数据源行尚未展示目录版本。
- **发布**：commit `3409f35`、tag `v0.16.0` 已推 Gitee/GitHub；npmjs `latest`=0.16.0，`dist.shasum`=`428c73f053abe7163711a7903d4b6bd144aa519e`（与本地 `npm pack` 一致）；jsDelivr purge 已执行（200）。

## 0.20.7 市场截图 WebP 压缩（2026-12-13，并入 0.20.8 发布）

- **触发**：插件市场里本插件卡片缩略图与灯箱打开很慢，国内尤其明显。
- **链路核对**（读 `dshmarket@1.87.1` 源码）：卡片缩略图先走 `images.weserv.nl` 缩放，失败回退 `githubRouteCandidates('raw', …)`（中国内地区域 = `gh-proxy.com` → `ghfast.top` → 直连）下载**原图**；灯箱始终取原图。
- **本机实测（curl，2026-12-13）**：

| 目标 | 结果 |
| --- | --- |
| `raw.githubusercontent.com` 直连 | 连接被重置（curl 35） |
| `images.weserv.nl` 缩放 | 连接被重置（curl 35） |
| `ghfast.top` | 45 s 超时 |
| `gh-proxy.com` + `docs/images/market/panel.en.png`（750 KB） | 10.3 s / 14.4 s（TTFB 2.6 s / 6.0 s） |
| `gh-proxy.com` + `assets/icon-180.png`（9 KB） | 0.55 s / 0.80 s |
| Gitee raw 对照（`laravel-admin/dsh-stay-awake`） | 1.2–1.5 s TTFB，可用；但市场只接受 GitHub 域名，不能用作图源 |

- **改法**：`screenshots.json` 的 6 张图（2740×1530 PNG，595–750 KB）→ 1600px WebP q78（43–59 KB），声明集合计 3.4 MB → **300 KiB**；`README.md` 效果预览改为 `docs/preview.webp`（jsDelivr `@main`），旧 PNG 删除。
- **验证**：`node --test test/*.test.js` **508 项全绿**（新增「声明集合计 ≤384 KiB」预算断言；封面断言从 PNG 改为 WebP 魔数）；`market/index.json` 重新生成 0.20.7。`npm pack --dry-run` 本机未跑通（npm 缓存目录有 root 属主文件，`EPERM`），打包清单未复核：`package.json` 的 `files` 含 `docs` 且排除 `!docs/images/market`，`docs/preview.webp` 按既有规则入包。
- **未验证**：市场目录下一次抓取后的实际加载耗时（目录按日抓 GitHub）；`ghfast.top` 已失效，若 `gh-proxy.com` 也失效，回退顺序由市场维护方维护。

## 0.20.8 设置项「显示方式」改名「金额显示方式」（2026-12-13）

- **反馈**：守夜设置里「显示方式」不好理解——同一面板还有「界面语言」「显示币种」等「显示」类设置，标题不足以说明是金额的显示口径。
- **改法**：`cost.displayMode` 19 语言标题补上金额语义（zh「金额显示方式」/ zh-Hant「金額顯示方式」/ en「Amount display」/ ja「金額の表示方法」/ de「Betragsanzeige」/ fr「Affichage du montant」/ es「Visualización del importe」/ ru「Отображение суммы」…）。下拉的 `aria-label` 与 `title` 复用同一键，读屏与悬浮提示同步更新。
- **边界**：键名、三档取值 `both/money/points`、默认值与切换行为均不变；面板行结构不变（`dsa-row` + `dsa-grow` 标签 + 右侧 `dsa-select`），最长译文在窄面板下仍只占一行标签。
- **验证**：`node scripts/build-i18n.mjs` 重新生成 `client/src/01-i18n.js` 与 19 份 `locale/*.json`（193 键不变）；`node --test test/*.test.js` **508 项全绿**；`build-client/i18n/details --check` 全部同步；`market/index.json` 重新生成 0.20.8。
- **未验证**：真机面板中的实际观感（纯文案改动，刷新页面即可生效）。

## 0.21.0 计费覆盖收尾：API Key 通道、asar 对齐、0 价显示（2026-12-14）

- **触发**：用户问「守夜为什么对豆包等平台没有计费显示」。与其逐个平台猜，先做一次全量覆盖审计——结论是金额通道只剩一个真缺口：`deepseek-official`。
- **审计方法**：
  - 会话：解码最近 120 个 `~/.dsh/sessions/*/session-*/session.v4.jsonl.zstd`（多帧 zstd 需逐帧推进：`zstdDecompressSync` 只认第一帧，实测首帧仅 209 B；按 magic `28 B5 2F FD` 向后找下一帧），按 `"kind":"model","provider":…,"model":…` 聚合，共 **25,989** 条模型请求。
  - 目录：解析本机 `app.asar` 的 `pi-ai/dist/providers/data/*.json`，得到 **44 provider / 1,885 去重型号 / 203 个 0 价**。注意数据区起点是 `8 + u32@4`，用 `16 + u32@12` 会差 3 字节、`JSON.parse` 失败。
  - 判定：不另写规则，直接调 `createPricingService().resolveRule()` 与 `rateFor()`，加载真实 `pricing-cache.json` + `dsh-catalog-cache.json`。
- **修复前**：24,806 可计价 / 1,183 未定价 = **95.4%**。分布：`deepseek` 19,732、`deepseek-account` 3,933、`deepseek-official` **1,057（未定价）**、`xdpool` 1,012（其中 `glm-5.4` 102、`auto` 18 未计价）、`xdpool-global` 178、`xiaomi` 84、`doubao` 6（图像模型）。
- **改法**：`PROVIDER_ALIASES` 增 `'deepseek-official': 'deepseek'`。DSH 把 DeepSeek 拆成 `deepseek-account`（账号登录）与 `deepseek-official`（API Key，`llm-deepseek`；`dsh-base` 的 `agent-default-model` 默认就用它），两者同一上游、同一批模型、同一份官方峰谷价目；别名仍只是兜底，显式配置优先。
- **修复后**：25,876 可计价 / 126 未定价 = **99.5%**。剩余：`xdpool/glm-5.4` 102（xdpool 自己的 `RATE_TABLE` 也只有 14 条、没有它）、`xdpool/auto` 18（路由预设，事件里没有真模型）、`doubao` 6（图像模型，用户明确先不处理）。
- **验证**：`node --test test/*.test.js` **513 全绿**（`cost-providers` 增 3 条断言：别名表、候选顺序、API Key 通道解析到同一条官方规则且未知型号仍未定价）；`build-client` 重打版本戳 0.21.0，`build-i18n --check` / `build-client --check` 同步；`market/index.json` 重新生成 0.21.0。`npm pack --dry-run` 仍因 `~/.npm/_cacache` 里 root 属主文件报 `EPERM`（与 0.20.7 同一环境问题），包清单未复核。
- **未验证**：真机重启后的观感（宿主端计价改动，需 ⌘Q 重启生效）；D2「0 价型号显示免费/套餐内」未实施。
- **同轮发现并修复（asar 数据区对齐）**：`readAsarCatalog` 用 `16 + jsonLength` 定位数据区，但 Electron 会先把 header JSON 补齐到 4 字节边界。真实安装包 jsonLength = 6,075,353、数据区在 6,075,372（差 3 字节），导致每个条目的 SHA256 自检失败、`loadCatalog` 直接落到 `catalog-corrupt`。桌面宿主里 `readDirectoryCatalog` 走 Electron 的 asar 虚拟目录先把目录取全了，所以这条路一直没在真机跑过；测试 fixture 也没补齐，两个公式恰好相等。改为 `8 + u32@4` 并校验补齐量 0–4 字节，真机纯 Node 复核：44 provider / 1,883 型号 / 203 个 0 价 / 1,883 条规则；新增强制补齐的回归测试。
- **同轮新增（0 价显示，协议 10 → 11）**：203 个「目录价 0」型号此前显示「未定价」（错误陈述：价格已知为 0）。现在目录保留为 `zeroCost` 规则，`quoteAttempt` 返回 `priced/free`，投影新增 `free` 计数并把它移出 `unpriced`；客户端在金额位渲染「免费/套餐内」（`cost.free` / `cost.freeHint`，19 语言 195 键）。真机目录复核：`nvidia`、`qwen-token-plan`、`google-ai-ultra` 的型号均解析为 `zeroCost` 并报 `cny: 0`。
- **未验证**：真机重启后的视觉确认（免费标签、面板「免费」行）；旧缓存（format 1）在启动时会被判定过期并重建目录。
- **决策记录**：`docs/需求/05-计费覆盖收尾决策.md`（D1 已做 / D2 排期 0.21.0 / D3、D4 不做）。

## 0.21.1 市场预览图中英排序（2026-12-15）

- **现象**：市场插件卡片/详情首屏只看到英文预览图；中文图其实在仓库里，但 `screenshots.json` 排在第 4–6 位。市场不会按界面语言选择截图，只按声明顺序取前 3（卡片）/前 6（详情）。
- **改法**：按市场限制改为英文 3 张在前（卡片用）、中文 3 张在后（详情 6 张内可见）：`panel.en.webp`、`cost.en.webp`、`sounds.en.webp`、`docs/preview.webp`、`docs/images/market/cost.zh.webp`、`sounds.zh.webp`；数量与体积预算不变（≤384 KiB）。
- **验证**：`test/screenshots.test.js` 增加「英文 panel 排第一」「中文 panel 位于前 3 之后（即详情 6 张内）」「cost / sounds 中英成对」断言；`npm test` 全绿；`market/index.json` 版本更新到 0.21.1。
- **包描述**：`package.json`、`i18n/{zh,zh-Hant,en}.json`、`market/index.json` 与 `market/awesome-dsh-plugin-entry.yml` 更新为当前能力（提示音与工作时间音效、手动保持、断网重试、计费细分、金额/积分/双显、免费/套餐内标注、19 种界面语言）；awesome-dsh-plugin 条目描述同步提交 PR。

## 0.21.2 退出时提示音硬切爆音（2026-12-15）

- **反馈**：自定义长提示音（歌曲）播放中直接退出 DSH，退出瞬间「咔哒 / 爆音 / 刺啦」一下，然后安静。
- **根因**：宿主提示音由 `afplay` 子进程播放；退出时插件 dispose → `sound.stop()` → `SIGTERM`，`afplay` 在波形中途被默认终止，音频队列硬拆。`afplay` 没有淡出/优雅停止接口（SIGINT/SIGTERM 都是默认终止；实验确认 SIGINT 同样以信号退出）。
- **改法**：`lib/cue-player-darwin.js`：macOS 改用 `osascript -l JavaScript` 驱动 `NSSound`（可实时调音量），停止写一个 flag 文件，播放器轮询到后 8 步降音量（约 160ms）再 stop 并退出；`osascript` 启动失败（NSSound 不能加载/播放，非零退出）时宿主回退 `afplay`。`lib/sound.js` 的 `play()/stop()` 接线；`pause()/resume()` 对淡出播放器不可用。
- **验证**：`node --test test/*.test.js` 全绿（新增 3 项：darwin 用 osascript、停止只写 flag 文件不发 SIGTERM、失败回退 afplay、脚本缓存重写）；`build-client` 重打版本戳 0.21.2；`market/index.json` 重新生成 0.21.2。
- **真机验证（2026-12-15 21:56，用户确认）**：播放长提示音时直接退出 DSH 并重启，退出瞬间不再有「咔哒/爆音」，淡出正常。宿主内 `NSSound` 路径可用。

## 0.21.3 淡出播放器不出声（2026-12-16）

- **反馈**：状态一直显示「正在播放」但没有声音。
- **根因**：0.21.2 的 JXA 播放器用 `NSThread.sleepForTimeInterval` 轮询；NSSound 的播放回调在 run loop 上，run loop 不被泵 → 无音频输出且 `isPlaying` 永真 → 播放器不退出 → 宿主 `active` 永不清空。
- **改法**：脚本等待/淡出改用 `NSRunLoop.currentRunLoop.runUntilDate` 泵 run loop；加 `duration + 3s`（或 `soundMaxSeconds`）硬截止。本机 osascript 探针验证：播放中 `isPlaying=true`、播完自动 `false`。
- **验证**：`npm test` 全绿（新增脚本断言：必须泵 run loop、不得用 NSThread.sleep）。**真机听觉待确认**。

## 0.21.4 混合会话显示免费（2026-12-16）

- **反馈**：session-aecf9071 底部计费胶囊显示「免费」（截图），上下文是 deepseek-account/deepseek-flash 的 DeepSeek 账号模型。
- **复盘**：解码该会话，219 次 `deepseek-account/deepseek-flash` 按官方价约 ¥5.16；11 次 `xdpool/auto` 的 `responseModel` 是 `hy4-flash-free`（免费线）。`costMoneyNodes` 在积分半边全免时返回空，把混合会话的金额半边吞掉 → 回落为「免费」。
- **改法**：`client/src/63-cost-units.js` 仅在金额半边也为空（`costDirectMoneyRow === null`）时才因积分全免隐藏金额。
- **验证**：`npm test` 519 全绿（新增 UI 回归测试）；build-client / index 0.21.4。

## 0.22.0 工作时间音效：法定节假日 + 国家/地区（2026-12-16）

- **需求**：把「中国法定节假日」拆成「法定节假日」规则 + 国家/地区下拉（默认中国）；国家名称跟语言切换器一样双语显示。
- **实现**：`soundSchedule.rule` `china → legal` + `country`（默认 `CN`，旧值迁移）；中国沿用 gov.cn/holiday-cn 含调休日历，其它国家走 Nager.Date 公共节假日（`Public` + 全国口径）并按年缓存 `country-holidays.json`（24h 刷新，离线回退周一至周五并提示）；周末按 CLDR `weekInfo`；客户端国家选项用 `Intl.DisplayNames` + `Intl.Locale` 生成 `本国名（当前界面语言译名）`；协议 11→12。
- **验证**：`npm test` 535 项全绿；i18n 19 种语言键集合一致；`build-client` / `build-i18n` / `market/index.json` 重新生成 0.22.0。
- **未验证项**：Nager.Date 在外网被墙/超时时的真机离线回退体验（逻辑已有单测覆盖）；`Intl.Locale.weekInfo` 在宿主 Electron 版本的可用性（不可用时回退周六日）。

## 0.22.1 国家/地区下拉：复用可搜索组件（2026-12-16）

- **反馈**：时区选择支持搜索过滤，国家/地区下拉应复用同一组件；并列双语的选项较少（如「日本」）。
- **改法**：抽出 `SoundSearchPicker` 共享外壳，时区 `SoundZonePicker` 与国家 `SoundCountryPicker` 共用；国家过滤支持本国名/当前界面语言名/英文名/代码，上限 40 条并固定弹层高度；国家标签保持语言切换器约定，本国名与当前界面语言名相同则显示单名（日本/中国）。
- **验证**：`npm test` 536 项全绿；`build-client` / `build-index` 更新为 0.22.1。

## 0.22.2 国家/地区列表被 40 行上限截断（2026-12-16）

- **反馈**：国家/地区展开后只有一点选项，像没有加载完；之前原生下拉能看到很多。
- **根因**：0.22.1 复用 `SoundSearchPicker` 时 `filterSoundCountries` 沿用了时区的 `SOUND_ZONE_RESULTS = 40` 上限；数据本身完整（宿主 `sounds.countries` 下发 204 条）。
- **改法**：国家过滤去掉 40 行上限（空查询返回全部、搜索返回全部匹配）；时区仍保留 40 行上限。
- **验证**：`npm test` 536 项全绿；新增「空查询返回完整 204 个国家」断言。

## 0.23.0 长期保持：4 小时 / 8 小时 / 一直保持（2026-12-17）

- **需求**：手动保持原来只有 30 分钟 / 2 小时，增加 4 小时、8 小时和一直保持。
- **实现**：controller 新增 `holdForever()`（`manualForever` 状态；`wanted()` 恒为真，`maxHoldHours` 定时器只重建断言，`cancelHold()` 清除）；HTTP 新增 `hold-forever` 动作，协议 `12 → 13`；面板按钮改为 30 分钟 / 2 小时 / 4 小时 / 8 小时 / 一直保持，一直保持时显示取消并在状态行显示「一直保持」，旧宿主或关闭总开关时禁用；19 种语言新增 `panel.hold240`、`panel.hold480`、`panel.holdForever`，README 与包/市场描述同步。
- **验证**：`npm test` 546 项全绿（controller 新增 4 项覆盖无限期保持、跨 `maxHoldHours` 重建、限时/无限期互切与关闭时 no-op；`test/hold-ui.test.js` 6 项用构建后的真实 `client.js` 渲染面板，验证按钮、状态行、POST 请求体与禁用态）；`build-i18n --check` / `build-client --check` / `market/index.json` 0.23.0 同步。
- **未验证**：真机面板中的实际排版（19 种语言按钮在一行内的换行）与真实 `caffeinate` 跨日保持；宿主端改动需 ⌘Q 重启 DSH 生效。

## 0.23.1 取消手动保持立即释放 + 设置弹层不闪跳（2026-12-17）

- **反馈**：点「一直保持」再点「取消」，要等很久才恢复「未保持」。
- **根因**：`cancelHold()` 清掉手动状态后走普通 `reconcile()` → `enterReleasing()`，空闲时被 `releaseDelayMs`（默认 30 秒）防抖挡住。
- **改法**：`cancelHold()` 在没有活跃源且仍有断言句柄时直接 `releaseNow()`，立即清定时器与断言并返回 `idle`；还有活跃源时保持 `holding`，后续真正的空闲释放仍走 30 秒防抖。
- **反馈（弹层闪跳）**：点击临时保持 / 取消时，设置弹层会闪跳。
- **闪跳根因**：状态区把「已持续」「临时保持」按是否保持动态增删，多出约 48px 行高；「取消」按钮只在有保持时挂载，按钮行宽度 / 换行随之变化。`ResizeObserver` 又通过 `requestAnimationFrame` 延迟重定位，先按旧位置画一帧。
- **闪跳改法**：两行改为常驻（空闲时值为「无」），「取消」按钮常驻且无手动保持时禁用；`ResizeObserver` 内同步调用 `placePanel(panel)`。
- **验证**：`npm test` **550 项全绿**（新增 2 项 controller 用例与 2 项 hold-ui 用例）；无头 Chrome 逐语言渲染空闲 / 限时 / 一直保持 19×3 个状态，外框和按钮坐标全部一致；修复前 0.23.0 包中同一夹具的按钮 y 从 563 跳到 611。`build-client` / `market/index.json` 重建为 0.23.1。**真机待验证**（宿主端修复需更新后 ⌘Q 重启 DSH；客户端布局修复更新后刷新页面即可）。

## 0.24.1 后台任务 / 定时提醒触发的轮次断网后自动续跑（2026-12-23）

- **反馈**：会话 `session-cad772bf-fb8a-4ad6-a81d-1ea7b4111b3a` 的断网失败后网络恢复仍无自动重试。日志核对：第 7 轮由用户消息触发（18:26:25），原生 5 次重试耗尽后 19:16:03 以 `TRANSPORT` 结束；21:00:27 后台 bash 任务完成通知拉起的第 8 轮，其触发 `user/message`（seq 4865）的 `source.kind = "tool-jobs"`、`surfaceOp = append`。第 8 轮 21:24:13 起 `TIMEOUT` / `TRANSPORT`，21:29:08 原生 5 次重试耗尽后 `turn/end error`（seq 4884）；21:36:27 网络恢复时已无轮次可重试。
- **根因**：守夜 `resumeTracker.observe` 只在 `source.kind === 'user'` 且内容非空、或空 `retry` 时记录 `admitted`；`tool-jobs` / `schedule` 拉起的轮次 `admitted=false`，`turn/end` 后 `pending()` 为空。DSH 的 `conversationContinuation` 也要求 `admitted`，空内容 retry 会在命令层被 `session/agent-busy` 拒绝（`NO_CONTINUABLE_FAILURE_OR_PENDING_INPUT`），界面也没有重试按钮。第 7 轮虽有资格，但 60 分钟窗口 20:16:03 到期并被 21:00:27 的新 `turn/start` 清空。
- **改法**：`lib/resume.js` 增加 `AUTONOMOUS_SOURCES = ['schedule', 'tool-jobs']` 与 `autonomous` 种类，`admitted` 记录这两类 `append` 触发消息；`lib/runtime/start.js` 的 `retryTurn(sessionId, 'autonomous')` 调用 `sessionController.prompt`，发送非空 `AUTONOMOUS_CONTINUATION_TEXT`（说明是守夜自动重试）并 `mode: 'queue'`；发送前 `expectOwnPrompt(sessionId, requestId)`，收到对应 `rpcId` 的 `user/message` 时按插件自己的提示处理，不重置尝试预算；随后该轮已是 DSH 承认的 `user` 已接纳输入，后续失败走空 retry。`start` 的 `deps` 增加 `autoResumeProbe` / `autoResumePollMs` 测试接缝。
- **验证**：`npm test` **581 项全绿**（新增 6 项：`tool-jobs`、`schedule` 的 `autonomous` 资格；context 消息不误判；插件自己的非空续跑提示保持预算并把下一轮标为 `turn`；runner 传递 `autonomous`；真实 `start` 接线自动发出非空 prompt）；`npm run build:client` 重打版本戳 0.24.1；`node scripts/build-index.mjs` 生成 0.24.1。
- **未验证**：真实断网 → 唤醒 → 自动续跑的真机场景尚未复现（宿主端插件改动需 ⌘Q 重启 DSH 才加载）；会话 `session-cad772bf-…` 本身已处于失败结束状态，无法回放；`tool-jobs` / `schedule` 轮次的真实宿主 `sessionController.prompt` 接纳有待下一次真机发生；`docs/readme/*` 多语言 README 的断网重试段未同步。

## 0.24.2 目标轮次断网自动续跑补齐 GoalRef（2026-12-25）

- **反馈**：会话 `session-e184d2d2-900d-4725-bdec-f17bddb391ad`（cwd `job_collector_extension`）的目标第 2 轮（turn 4）18:39:38 起 `TRANSPORT`，DSH 自身 5 次 `llm/retry` 全失败，18:43:42 `turn/end error`；之后热点/家网恢复、开盖，仍没有继续执行。
- **核对（只读）**：
  - 解压该会话 `session.v4.jsonl.zstd`（1756 条事件）：18:33:11 goal round 2 开始（turn 4）；18:39:38 第 35 步 `assistant/attempt` → `finish.error TRANSPORT`，`llm/retry` ×5（18:39:39 / 18:39:40 / 18:39:42 / 18:39:46 / 18:43:42）→ 18:43:42 `step/end`、`turn/end error`。之后文件再无事件（mtime 18:43:42）。
  - `pmset -g log`：18:36:30 `Clamshell Sleep`；18:39:37、18:43:42、18:46:20、19:02:00、19:19:56、19:33:28、19:35:05、19:36:20、19:37:06、19:43:55 多次 DarkWake；19:44:08 Sleep；19:47:09 开盖 Wake。
  - `/var/log/wifi.log`：18:43:46 取得 192.168.43.6（热点），19:35:07 再次取得；19:43:58 取得 192.168.1.192（家网），19:47:11 再次。统一日志 19:36:23–19:37:07 标注 en0 `reachable=yes`，19:44:03 起再次 reachable。
  - 统一日志里 DSH 主进程 61312 对 LLM 主机名 `Hostname#a39e001f`（同一进程 20:01 本会话模型请求即此 hash，对应 `api.deepseek.com`）的 path check 在 turn/end 之后的 18:43:45.998、18:43:47.835 还各出现一次，之后到 19:35 没有任何 a39e001f。19:35:13 的 3ed91fc0 / 2a1183a5 等不是 LLM host。→ 18:43 已发起过探测（网络刚恢复），且之后再无探测，说明这次自动重试被消费/拒绝，而不是没到 60 分钟窗口。
  - 已安装 `@deepseek-ai/dsh` 0.3.0-rc.5 的 `dsh-goal/src/index.ts`：`@Remote('resume') resume(agent, ref: GoalRef)`（L366-385），`expectCurrent` 直接读 `ref.id` / `ref.revision`（L459-468）。插件 `lib/runtime/start.js` 的 `resumeGoal` 仍是 `goals.resume(agent)` → `TypeError: Cannot read properties of undefined (reading 'id')` → `autoResume.tick` 的 catch → `recordRejected`（`ending=null`）→ `pending()` 为空，后续不再探测。
  - 另一个时间事实：60 分钟 `autoResumeWindowMinutes` 从 18:43:42 起算，19:43:42 到期；家网 19:43:58 才恢复（晚 16 秒）。窗口问题不是本次主因（18:43 的首次自动恢复已尝试），但说明窗口按 wall-clock 计、休眠期间照样走。
- **改法**：`resumeGoal` 先 `goals.get(agent)`：取当前 GoalView 的 `{ id, revision }` 调 `goals.resume(agent, ref)`；`goals.get` 存在但取不到 goal → `{ ok:false, reason:'goal-unavailable' }`；旧宿主没有 `get` 仍调用 `goals.resume(agent)`。`activation === 'armed'` 的空 retry 分支不变。
- **验证**：`npm test` **582 项全绿**；新增 `test/wiring.test.js` 用例（goal 轮 `TRANSPORT` → tracker kind=goal → 探测成功后 `goals.resume(agent, {id, revision})` 恰好一次，缺 ref 的假实现按真宿主抛 TypeError，且不发普通 prompt）。`npm run build:client` 重打 0.24.2 版本戳、`node scripts/build-index.mjs` 生成 0.24.2。
- **未验证**：没有在真机再复现一次断网→恢复；修复要 ⌘Q 重启 DSH 才加载。该会话已以 error 结束、等待队列只在内存，重启后需要手动 `/goal resume` 才会继续。窗口按 wall-clock 的取舍本次未改。

## 0.24.5 合盖休眠超过窗口后回家联网不自动续跑（2026-12-30）

- **反馈**：会话 `session-6025a2d4-09c2-41f6-86fc-1a61c2610185` 的最后一轮（turn 4）断网失败后，回家联网恢复仍没有继续执行。
- **核对（只读）**：
  - 解压该会话（650 条事件）：turn 4 由人类消息 18:31:09 开启并接纳，18:36:26 又追加一条人类消息；18:46:58 第 38 步 `assistant/attempt` 返回 `TRANSPORT`，`llm/retry` 共 5 次（18:46:58 / 18:47:00 / 18:47:01 / 18:47:03 / 18:47:08）全部失败，18:47:31 `turn/end error`（`TRANSPORT`），之后会话再无新事件。该会话没有 goal，属于最普通的“人类输入开启的轮次”，也通过了 `observed` 的 admitted / failedAttempt / recoverable 判定。
  - `pmset -g log`：18:47:13 进入睡眠，18:47:31 短暂 DarkWake（最后 1 次重试在此刻失败），18:47:36 再次睡眠（962 秒）；19:03:38、19:19:26、19:37:00、19:37:31、19:43:07、19:48:47 仅有 2–11 秒 DarkWake；19:50:06 才真正开盖唤醒。
  - `/var/log/wifi.log`：家网 `192.168.1.131` 于 **19:48:50** 取得；`~/.dsh/.credentials.yaml` 于 19:48:47 更新。DSH 进程自 18:00 起存活（desktop SingletonLock 指向同一 pid），插件加载的是 0.24.4 代码。
  - 窗口：失败 18:47:31 + 60 分钟 = **19:47:31** 到期，比家网恢复早 **1 分 19 秒**。唤醒后的第一个 tick 在 `pending()` 里按 `at - eligibleAt > windowMs` 跳过该会话，TCP 探测与 retry 从未发生，也不是 `recordRejected` 清除的。
- **根因**：重试窗口按 wall-clock 计时，合盖休眠期间照样消耗；与 FR-12“合盖休眠后回到电脑、网络恢复自动续跑”的目标冲突。0.24.2 验证里记录过这个时间事实，但当时主因是 `goals.resume` 旧签名，未修窗口。
- **改法**：`lib/auto-resume.js` 的 tick 用 `lastTickAt` 检测超过 `max(60_000, pollMs × 3)` 的暂停空档，在 `pending()` 判窗前调用 `tracker.deferPending(gap - pollMs)` 后移 `eligibleAt`，休眠时长不消耗窗口；`lib/resume.js` 增加 `deferPending(ms)`；`start.js` 传入 `autoResumePollMs`。清醒时仍按 5 秒 tick 正常过期。
- **验证**：`npm test` **599 项全绿**（新增：61 分钟休眠后唤醒仍探测并重试；清醒离线 61 分钟、每 5 秒 tick 仍正确过窗且不重试）。`build-client --check` / `build-i18n --check` / `build-details --check` / `build-index` 同步 0.24.5。
- **未验证 / 注意**：未再等待一次真实 60+ 分钟睡眠做端到端复现；宿主端修复需 ⌘Q 重启 DSH 生效。会话 `session-6025a2d4-…` 已以 error 结束且队列只在内存，重启后不会自动补跑，需要手动重试或再发消息。
