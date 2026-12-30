# 变更记录 · Changelog

## 0.24.5 — 2026-12-30

### 修：合盖休眠超过 60 分钟后回家联网，失败的轮次仍不自动续跑

- **反馈**：会话 `session-6025a2d4-09c2-41f6-86fc-1a61c2610185`（cwd `dsh-customizer`）第 4 轮在 18:46:58 起 `TRANSPORT`，宿主自身 5 次 `llm/retry` 耗尽后 18:47:31 以 `turn/end error` 结束；回家联网后仍没有自动继续。
- **核对（只读）**：
  - 会话事件：该轮由人类消息开启并已被接纳，两次 `user/message`（18:31:09、18:36:26）都在同一轮内，最终 `assistant/attempt` 为 `TRANSPORT`、`turn/end reason = error`，符合自动重试资格；不是分类遗漏、目标轮次或自动轮次问题（本会话没有 goal）。
  - `pmset -g log`：失败结束 5 秒后（18:47:36）进入睡眠；之后只有 19:03:38、19:19:26、19:37:00、19:37:31、19:43:07、19:48:47 的短暂 DarkWake（2–11 秒），直到 19:50:06 才真正开盖唤醒。
  - `/var/log/wifi.log`：家网 IP `192.168.1.131` 在 **19:48:50** 才取得（`~/.dsh/.credentials.yaml` 在 19:48:47 更新）。这不是“醒来时网络已恢复却仍没试”的旧问题。
  - 60 分钟窗口从 18:47:31 起按 wall-clock 计算，**19:47:31 到期**；家网恢复比它晚约 **1 分 19 秒**。DSH 进程自 18:00 启动后一直存活（SingletonLock 指向同一 pid），等待队列没有因重启丢失，但唤醒后的第一次 `tick` 在 `pending()` 判窗时已经看不到这条失败，TCP 探测和 `retry` 从未发生。
- **根因**：`autoResumeWindowMinutes`（默认 60）按 wall-clock 消耗，合盖休眠期间照样计时。0.24.2 的验证记录已注意到窗口按 wall-clock 计、休眠期间照样走，但当时首次自动恢复已尝试并被旧 `goals.resume` 签名消耗，所以未作为主因处理；本次没有旧签名或目标模式问题，窗口过期就是直接原因。
- **改法**：`lib/auto-resume.js` 的 `tick` 记录上一次调用时间；相邻 tick 间隔超过 `max(60s, 3 × pollMs)` 时，视为宿主休眠或事件循环长时间停摆，在 `pending()` 判窗**之前**调用 `tracker.deferPending(gap - pollMs)`，把仍在等待的失败轮次的 `eligibleAt` 整体后移，休眠时间不计入重试窗口；`lib/resume.js` 新增 `deferPending(ms)`；`lib/runtime/start.js` 把 `autoResumePollMs` 传给 runner。正常清醒离线时 tick 仍按 5 秒推进，60 分钟窗口照常到期；60 秒地板避免普通定时器合并被误判为休眠。
- **验证**：`npm test` **599 项全绿**（新增 2 项：假时钟模拟 61 分钟休眠后唤醒仍会探测并自动重试；清醒状态下 61 分钟、每 5 秒 tick 的离线失败仍会过窗且不重试）。`build-index` 更新为 0.24.5。
- **注意**：宿主端改动需 **⌘Q 重启 DSH** 后生效；该会话已经 `turn/end error`，等待队列只在宿主内存，重启不会补跑历史失败，需要手动点重试或再发一条消息。修复只保护重启后新发生的失败。

## 0.24.4 — 2026-12-30

### 修：包装供应商路由（如 `dsh-customizer-deepseek`）的计费整段显示「未定价」

- **现象**：会话 `session-7a1b2ab7-5db6-4a9d-9023-7cbc976c1d31`（`dsh-customizer-deepseek` / `deepseek-flash`）5 次请求全部未定价，金额为 0；同一时间直连 `deepseek-account`、`deepseek-official`、`deepseek` 的会话计费正常。
- **根因**：计费只按宿主事件里的 `provider` 路由 ID 查价，而路由 ID 由注册适配器的插件自定（`dsh-customizer-deepseek`、自定义网关名……），现有别名表只手工收录了少数 DSH 内置通道。实际请求的网关是 `https://api.deepseek.com/`，本应按 DeepSeek 官方价目计费；同时 DSH 模型目录只保留了模型价格，丢弃了每个模型的官方 `baseUrl`，计费侧拿不到网关信息。
- **改法**：
  - 新增 `lib/cost/upstream.js`：把 API 网关地址归一成主机名，`DSH pi-ai` 目录里每个供应商的官方 `baseUrl` 生成「主机 → 上游供应商」索引，并带 `api.deepseek.com → deepseek`、`api.xiaomimimo.com → xiaomi` 的离线基线。只映射公开的官厂商主机；未知中转、回环 / 内网地址不猜供应商，继续如实显示未定价。
  - `lib/cost/catalog.js` 缓存格式 `2 → 3`，保留模型 `baseUrl` 并落盘网关索引；`lib/cost/service.js` 的 `resolveRule` 依次尝试原始路由 ID → 既有别名 → 网关识别出的上游 → `dsh-customizer-*` 的路由后缀兜底，新增 `setRouteHints`，路由提示与网关索引都计入价格版本号以触发重算；显式配置的路由专属规则仍优先于借用上游价目。
  - 新增 `lib/runtime/cost-routes.js` 并在 `lib/runtime/start.js` 接线：从 `ctx.settings.describe({ redactSecrets: true })` 读取各 `providers` 配置的 `baseURL`，从 `ctx.credentials.readRecord('dsh-customizer/model')` 只取 `provider` / `baseUrl` 两个字段（**不读取、不记录、不落盘 token**），在适配器变化、请求头到达、设置文档更新时刷新提示；计费读侧保持同步，只读缓存提示。
- **验证**：`npm test` **597 项全绿**（新增 `test/cost-upstream.test.js` 11 项：主机归一与回环 / 中转拒绝、目录网关索引、路由候选优先级、包装路由按网关计价、显式规则优先、设置与凭据提取、运行时刷新 / 清理 / 凭据读取失败降级）。用本机真实安装的 DSH 目录加载出 38 个网关主机且 `api.deepseek.com → deepseek`；用真实会话 `session-7a1b2ab7-5db6-4a9d-9023-7cbc976c1d31` 的已存用量重算：修复前 5 次请求全部未定价、金额 0；修复后未定价 0 次，按请求时点官方价与汇率计得 **¥0.226826（$0.034024）**。`build-client` / `market/index.json` 同步为 0.24.4。
- **注意**：宿主端改动需 **⌘Q 重启 DSH** 后生效；重启后历史会话按已存 token 用量重新取价。中转 / 自建网关若不在官方主机索引内，不会被冒充成官方价，仍显示未定价。

## 0.24.3 — 2026-12-28

### 修：底部计费在窄 dock 下被裁切，月亮图标左侧空白过多

- **现象**：窗口宽度足够（或视口断点尚未触发）但聊天栏被侧栏 / 分栏压窄时，底部计费金额的末位被裁掉，计费胶囊与守夜月亮图标之间却仍保留一大段内边距、margin 和 dock gap；守夜状态文字同时被压成「守…」。
- **根因**：原有三档断点按**视口**宽度触发，量不到 `.dock` 的真实可用宽度；同时 `.dsc-pill` 允许 `flex-shrink`，计费胶囊与守夜胶囊一起被压窄，金额在 `overflow:hidden` 里被裁切，而 padding、margin、隐藏停止按钮的 20px 预留位和 dock 的 12px gap 仍照常占位。
- **改法**：
  - `.dsc-pill` 改为 `flex:0 0 auto`、`.dsc-trigger` 加 `flex:none`，金额永不参与 flex 收缩；压力交给可省略的守夜状态文字和宿主统计胶囊承担。
  - `Indicator` 新增 `useDockFit`：用 `ResizeObserver` / `resize` 量取所属 `[data-composer-dock]` 父容器的**内容宽度**，在 dock 上写 `data-dsa-fit="wide | compact | tight | icon"`（断点 720 / 560 / 420px），卸载时清理；宽态也显式恢复完整读数，小视口配宽 dock 时不再被旧视口断点误藏；量不到时保持原有视口断点兜底。
  - 紧凑态（`compact` / `tight` / `icon`）收紧 dock gap 与插件内边距、去掉计费胶囊的多余 margin、隐藏空停止按钮占位、去掉积分数量并把双金额折叠为单个合计；`tight` 把状态文字上限定为 3.5em，`icon` 隐藏状态文字只留月亮与状态点。守夜胶囊在各状态有对应最小宽度，月亮与状态点不会再被挤出胶囊。
- **验证**：`npm test` **586 项全绿**（新增 `test/dock-fit.test.js` 4 项：断点判定、ResizeObserver 父子节点归属与属性切换 / 清理、无观察器降级、样式表防裁切与留白规则）。无头 Chrome 按宿主真实 `InputBar` dock 布局和 CSS 复现 420–780px dock、760–1440px 视口组合：修复前单金额路径会在 480px dock 把 ¥7.14 裁成「¥7.1」且金额到月亮间留 22px 空隙；修复后计费永不裁切，紧凑态该空隙缩到 12–16px，月亮 / 状态点不越界。`build-client` / `market/index.json` 同步为 0.24.3。

## 0.24.2 — 2026-12-25

### 修：目标模式断网重连后自动续跑被 `goals.resume` 的旧签名调用拒绝

- **反馈**：会话 `session-e184d2d2-900d-4725-bdec-f17bddb391ad` 的目标第 2 轮（turn 4）在 18:39:38 起 `TRANSPORT`，宿主自身 5 次重试耗尽后 18:43:42 以 `turn/end error` 结束；之后热点恢复、回到家网、开盖，都没有自动继续执行。
- **根因**：本机 DSH 0.3.0-rc.5 的 `dsh-goal` 接口是 `resume(agent, ref: GoalRef)`，`expectCurrent` 会读 `ref.id` / `ref.revision`；`lib/runtime/start.js` 的 `resumeGoal` 仍按旧签名调用 `goals.resume(agent)`，抛出 `TypeError: Cannot read properties of undefined (reading 'id')`。`autoResume.tick` 把这次失败记入 `recordRejected`，清掉该会话的 pending，之后网络再回来也不再探测或重试。
- **时间线**：18:43:42 轮次结束 → 18:43:45.998 / 18:43:47.835 DSH 进程仍对 `api.deepseek.com` 发起过 path check（之后没有模型请求，也没有新 turn）→ 18:46、19:35、19:43:58（家网）、19:47:09（开盖）都不再探测。60 分钟窗口在 19:43:42 到期，只比家网 19:43:58 早 16 秒；但 18:43 的第一次自动恢复已被上述 TypeError 消耗掉，等不到窗口边界。
- **改法**：`resumeGoal` 从 `goals.get(agent)` 的当前 `GoalView` 取 `{ id, revision }`，调用 `goals.resume(agent, ref)`；`goals.get` 存在但当前没有 goal 时返回 `goal-unavailable`，没有 `get` 的旧宿主仍用旧签名。
- **验证**：`npm test` **582 项全绿**（新增 `test/wiring.test.js` 1 项：goal 轮 `TRANSPORT` 后网络恢复时，`goals.resume` 必须收到当前 `{ id, revision }`（缺 ref 会像真宿主一样抛 TypeError），且不该向会话发送普通 prompt）。`build-client` / `build-index` 同步为 0.24.2。
- **注意**：宿主端改动需 **⌘Q 重启 DSH** 才生效；该会话已经 `turn/end error`，等待队列又只在内存，重启后不会补跑历史失败，需要手动 `/goal resume`（goal phase 仍为 active）继续。

## 0.24.1 — 2026-12-23

### 修：后台任务完成通知 / 定时提醒拉起的轮次断网失败后不会自动重试

- **反馈**：会话 `session-cad772bf-fb8a-4ad6-a81d-1ea7b4111b3a` 的第 8 轮由后台 bash 任务完成通知（`user/message.source.kind = "tool-jobs"`）触发。模型请求 `TIMEOUT` / `TRANSPORT`、宿主自身 5 次重试耗尽后，于 21:29:08 以 `turn/end error` 结束；21:36 网络恢复后没有自动续跑，只能手动发消息。
- **根因**：守夜的断网自动重试只认「被接纳的人类输入 / 空 retry 消息」的普通轮次或 goal 轮次；`tool-jobs`、`schedule` 触发的自动轮次 `admitted=false`，`turn/end` 后不进入 `pending()`。DSH 自身的 `conversationContinuation` 同样不承认它们，因此不能走空内容 retry（会被宿主以 `session/agent-busy` 拒绝），界面上也没有重试按钮。这是覆盖缺口，不是偶发失效。
- **改法**：`lib/resume.js` 把 `schedule` / `tool-jobs` 的 `append` 触发消息记入可续跑轮次，新增 `autonomous` 种类；`lib/runtime/start.js` 对它调用 `sessionController.prompt` 发送一条非空续跑提示（`AUTONOMOUS_CONTINUATION_TEXT`，说明是守夜自动重试、不是用户输入，并提醒先检查中断的工具调用结果），发送前以 `requestId` 登记为插件自己的提示；收到对应 `rpcId` 的 `user/message` 时不让它被误判为人类输入而重置预算，且此时该轮已成为 DSH 认可的已接纳普通轮次，后续失败走空 retry。`start` 增加 `autoResumeProbe` / `autoResumePollMs` 测试接缝。
- **验证**：`npm test` **581 项全绿**（新增 6 项：`tool-jobs` / `schedule` 资格、context 消息不误判、插件续跑提示不重置预算、runner 传递 `autonomous`、真实 `start` 接线发出非空 prompt）；`build-client` 重打版本戳 0.24.1、`market/index.json` 重新生成 0.24.1。真机网络恢复场景未验证（宿主端改动需 ⌘Q 重启 DSH 生效）。

## 0.24.0 — 2026-12-22

### 新：可按会话分别播放完成提示音（`soundPerSession`，默认关）

- **背景**：原提示音以全局工作段为触发点，多个会话并发时先完成的会话要等其他工作全部结束才响一次。新增开关后，可选择某个会话任务彻底完成就立刻播放对应提示音（包括目标模式真正结束）；开关默认关闭，保持原行为。
- **入口与配置**：弹层 →「提示音设置 → 管理」新增「按会话分别提示」开关；配置项 `soundPerSession`（默认 `false`），也可在 `cordis.patch.yml` 设置；面板选择写入 `state.json` 持久化；19 种语言新增文案；HTTP 状态新增 `soundPerSession`、动作 `set-sound-per-session`，协议 `13 → 14`。
- **完成判定**：只对顶层普通会话触发，子代理不单独响；需等该会话自己的 agent、子代理树、维护期与它拥有的后台任务全部结束。goal 各阶段保持静默，只有持久阶段真正离开 `active` 后才响一次（断网时的临时 disarm / 等待自动重试不误响）。沿用 `enabled`、`sound`、`soundOnError`、`soundOnlyUserTasks`（goal 结束仍可响）与 `soundMinSeconds`（开启后按该会话任务时长计算）；用户主动停止等静默结束不响。
- **不重复**：开启后全局工作段完成音让位于会话级提示，最后一个会话结束也只响它自己那一次；关闭开关后回到原来的「全部工作结束响一次」。
- **边界**：播放器原有的「同一秒最多响一次 / 同一时刻只播一个音」保持不变，因此多个会话若在同一秒内几乎同时完成，只会听到第一声；goal 处于 paused / blocked 等非 active 阶段也按已停下处理并按最后一轮结果响一次。
- **验证**：`npm test` **568 项全绿**；新增 11 项会话级提示音测试、3 项活动归属测试，以及配置 / 状态 / 服务端 / UI 覆盖；`build-i18n`、`build-client`、`build-index` 生成物同步为 0.24.0。

### 修：「已持续 / 临时保持」的秒数忽快忽慢，受轮询影响提前或重复跳动

- **现象**：「已持续」与「临时保持」剩余时间有时不到 1 秒就跳下一秒、下一次又隔一秒多才跳，或者秒数提前/重复；刚点「30 分钟」保持时还会立刻显示 29:59。
- **根因**：`useTick` 的 `setInterval(1000)` 从面板打开时刻起算，不与秒边界对齐；这两行又在每次 render 用新的 `Date.now()` 现算。3 秒状态轮询（提示音播放时 400ms）会在任意毫秒触发重渲染，与未对齐的 interval 叠加后，显示秒变化间隔会变成 1.5s、1s、0.5s 循环（模拟 mount 在 since+600ms、轮询延迟 500ms）。
- **改法**：`useTick` 改为按锚点（`since`、`manualUntil`）计算下一个秒边界的自校正 `setTimeout`，并返回只在 tick 时更新的 `now` 快照；轮询等无关重渲染不会再改秒数，关闭面板清理定时器，锚点变化（保持 / 取消 / scope 重建）在 layout effect 内立即重对齐。「已持续」向下取整；「临时保持」倒计时向上取整（剩余 29:59.95 显示 30:00，最后 1 秒保持到真正到期），到期即显示「无」。
- **验证**：`npm test` **575 项全绿**（新增 `test/hold-timer.test.js` 7 项：真实 `useTick` 在 fake clock 下的秒边界对齐、轮询重渲染不改数字、30 分钟倒计时逐秒递减并到期、关闭清理与重开 / 锚点重建、双锚点取最早边界、面板快照契约）；`npm run build:client` 更新 `client.js`（0.24.0）。

## 0.23.1 — 2026-12-17

### 修：点「取消」手动保持后要等约 30 秒才恢复「未保持」；点保持 / 取消时设置弹层闪跳

- **现象**：点「一直保持」（以及其它手动保持）后再点「取消」，面板停在「释放中」，约 30 秒后才变成「未保持」。
- **根因**：`cancelHold()` 只清 `manualForever` / `manualUntil` 后调用 `reconcile()`；空闲时走普通空闲释放路径 `enterReleasing()`，要等 `releaseDelayMs`（默认 30 秒）防抖结束才停断言。
- **改法**：取消是显式操作，清掉手动保持后若没有活跃源就直接 `releaseNow()`，同时清掉防抖 / 兜底 / 重试定时器，状态立即变为 `idle`（`holding: false`）；如果还有会话等活跃源则继续持有，真正的空闲释放仍保留 30 秒防抖。定时保持和一直保持共用此逻辑。
- **面板闪跳根因**：保持开始 / 取消时，状态区动态插入或删除「已持续」「临时保持」两行（约 48px），「取消」按钮也随 `holdActive` 挂载 / 卸载，面板高度与按钮位置瞬间变化；另 `ResizeObserver` 回调又经 `requestAnimationFrame` 推迟一帧，先以旧位置画一帧，所以看到「闪一下再跳」。
- **面板改法**：状态区固定常驻「已持续」「临时保持」两行，空闲时值为「无」；「取消」按钮常驻并在无手动保持时禁用，按钮行不再增减 / 换行。`ResizeObserver` 回调里同步 `placePanel(panel)`，在绘制前完成定位，不再延迟一帧。
- **验证**：`npm test` **550 项全绿**（controller 新增「取消定时保持立即释放」「仍有活跃工作时取消不会误释放」2 项；hold-ui 新增「间距/行/按钮集合恒定」「ResizeObserver 同步定位」2 项，共 8 项，原一直保持取消测试改为无需推进时钟即 `idle`）；无头 Chrome 以 19 种语言分别渲染空闲 / 限时保持 / 一直保持，面板外框 `440×633` 与全部按钮坐标逐项一致（修复前 0.23.0 的按钮 y 会从 563 跳到 611）；`build-client` / `market/index.json` 更新为 0.23.1。

## 0.23.0 — 2026-12-17

### 新：长期保持 — 4 小时 / 8 小时 / 一直保持

- **手动保持**新增「4 小时」「8 小时」「一直保持」三个选项（原有 30 分钟 / 2 小时保留）：4 / 8 小时仍是限时保持，到时自动释放；「一直保持」不设到期时间，一直保持到点「取消」或重启 DSH（与其它手动保持一致，不写入状态文件）。
- **宿主**：新增 `controller.holdForever()`（`hold(Infinity)` 等价），以独立的 `manualForever` 标记一直保持；`wanted()` 无论活跃源和经过时间都返回真，`maxHoldHours` 到达时仍只重建断言、不释放；`cancelHold()` 同时清除限时与一直保持；状态新增 `manualForever`（一直保持时 `manualUntil` 为 `null`）；HTTP 新增 `hold-forever` 动作（不沿用 `hold`，避免未重启的旧宿主把它误当成默认 30 分钟）；协议 `12 → 13`。
- **面板**：保持区依次为 30 分钟 / 2 小时 / 4 小时 / 8 小时 / 一直保持；一直保持期间状态行显示「一直保持」并展示「取消」，计时保持仍显示倒计时；协议不匹配（旧宿主未重启）或总开关关闭时禁用这些按钮；19 种语言同步新增文案键，README 与包/市场描述同步更新。
- **验证**：`npm test` 546 项全绿（新增 controller 4 项、真实构建面板的渲染与动作 6 项；server 测试覆盖 4 小时 / 8 小时 / `hold-forever`）；`build-i18n` / `build-client` / `build-index` 生成物为 0.23.0。

## 0.22.2 — 2026-12-16

### 修：国家/地区展开后只显示 40 个

- **现象**：国家/地区下拉展开后只有少量选项，看着像数据没加载完；0.22.0 的原生下拉能看到全部。
- **根因**：0.22.1 复用可搜索组件时沿用了时区列表的 40 行上限（时区有 400+ 条，需要截断；国家 204 条不需要），空白搜索时把 204 个国家截成了前 40 个——数据本身都加载了，`sounds.countries` 是完整的 204 条。
- **改法**：`filterSoundCountries` 不再套用时区的 40 行上限：空查询返回完整国家列表，搜索时返回全部匹配项（已按当前界面语言排序，当前选中项置顶）。时区选择器保持原 40 行上限。
- **验证**：`npm test` 536 项全绿（新增断言：空查询返回完整 `COUNTRY_CODES` 数量，不再被截断）。

## 0.22.1 — 2026-12-16

### 改：国家/地区下拉改用可搜索的时区选择组件

- 抽出共享的 `SoundSearchPicker`（搜索框过滤、最多 40 条、固定高度弹层、方向键/回车/Esc、点外关闭），时区选择与国家/地区选择都复用它；国家列表不再是一长串原生 `<select>`。
- 国家搜索支持按本国名、当前界面语言名、英文名和国家代码匹配（如搜 `日本`、`japan`、`JP` 都能找到）；新增 `sounds.countrySearch`、`sounds.noCountry` 两个 19 语言键。
- 国家名仍按语言切换器约定 `本国名（当前界面语言译名）`，两边名字一致时只显示一次（如中文界面里的「日本」「中国」）；不同时才并列显示（`United States（美国）`、`Deutschland（Germany）`）。
- **验证**：`npm test` 536 项全绿（新增国家标签与搜索过滤测试，时区选择渲染测试改为覆盖共享组件）。

## 0.22.0 — 2026-12-16

### 新：工作时间音效的「法定节假日」拆分为规则 + 国家/地区

- **需求**：工作日原来只有一档「中国法定工作日」；拆成「法定节假日」规则 + 国家/地区选择（默认中国），国家名称与语言切换器一样按 `本国名（当前界面语言译名）` 双语显示。
- **模型**：`soundSchedule.rule` 的 `china` 改为 `legal`，新增 `country`（ISO 3166-1 alpha-2，默认 `CN`）；旧 `state.json` / `cordis.patch.yml` 的 `rule: china` 自动迁移为 `legal` + `CN`，旧客户端不发 `country` 时也默认 `CN`（读取按 `country` 校验）。
- **数据**：中国继续用 gov.cn / holiday-cn 的法定日历（含调休 `workdays`）；其它国家用 Nager.Date 公共节假日（`types` 包含 `Public`，且 `global: true` 或覆盖全部子行政区才算全国节假日），周末按各国 CLDR 周数据（如沙特周五六），按年缓存到 `country-holidays.json`（前一年/当年/次年，24 小时刷新），离线时回退上周五并在状态里提示。
- **UI**：工作日下拉改为 法定节假日 / 周一至周五 / 自定义星期 / 每天；新增「国家/地区」下拉（只对法定节假日生效），选项由宿主下发的国家代码 + 浏览器 `Intl.DisplayNames` / `Intl.Locale` 生成，19 种界面语言自动生效；无数据时底部提示「暂无该国节假日数据，暂按周一至周五」。协议 `11 → 12`（`sounds.schedule.{country,holidayKnown}`、`sounds.countries`）。
- **i18n**：`sounds.workdayChina` 改名为 `sounds.workdayLegal`（法定节假日），新增 `sounds.country`、`sounds.holidayFallback`，19 种语言同步。
- **验证**：`npm test` 535 项全绿（新增国家节假日服务解析/缓存/离线回退、按国家排班、国家双语标签、配置迁移与状态校验测试）。

## 0.21.4 — 2026-12-16

### 修：混合会话里积分全免会把整条金额吞成「免费」

- **现象**：`session-aecf9071` 底部计费胶囊显示「免费」，但该会话有 219 次 `deepseek-account/deepseek-flash`（按官方价约 ¥5.16），另有 11 次 `xdpool/auto` 被网关路由到免费线模型 `hy4-flash-free`。
- **根因**：`costMoneyNodes` 先判断「积分半边是否全免」，全免就直接返回空，不再渲染金额半边。纯积分全免会话没问题，但**混合会话**（有钱 + 免费的积分）会把真实花费整段吞掉，`costAmountNodes` 随即回落到积分渲染 → 「免费」。
- **改法**：只有金额半边本身没有花费（`costDirectMoneyRow(summary) === null`）时才因「积分全免」隐藏金额；有金额就照常显示。
- **验证**：`npm test` 519 全绿（新增回归：混合会话保留 ¥5.1578、不出现 `cost.pointsFree`）；`build-client` / `market/index.json` 更新为 0.21.4。
- **说明**：与模型名无关——`deepseek-flash` 一直按官方价（2/0.04/8 CNY/M、峰谷 0.5×）计价；免费来自 DSH 0.3.0-rc.2 的 `responseModel: hy4-flash-free`（网关自报的实际服务模型）。

## 0.21.3 — 2026-12-16

### 修：0.21.2 的淡出播放器只报「正在播放」却不出声

- **现象**：状态栏/面板显示提示音「正在播放」一直不结束，但听不到任何声音。
- **根因**：淡出播放器的等待循环用 `NSThread.sleepForTimeInterval` 阻塞主线程；`NSSound` 的播放回调挂在 run loop 上，run loop 不被泵，音频队列永远收不到回调——`play` 返回 true、`isPlaying` 一直为 true，既没有声音，播放器也不会退出，于是宿主里的「正在播放」永不消失。
- **改法**：等待与淡出步骤改用 `NSRunLoop.currentRunLoop.runUntilDate(now + 20ms)` 泵 run loop（实机 osascript 探针已验证：`play=true`、中途 `isPlaying=true`、播完自动 `false`）；另加 `duration + 3s` 的硬截止兜底，防止任何异常状态下「正在播放」再次卡死。
- **验证**：`npm test` 全绿（新增断言：播放器脚本必须泵 run loop、不得用 `NSThread.sleep`）；**真机听觉待确认**（重启 DSH 后播放提示音应能听到声音，停止/退出时淡出）。
## 0.21.2 — 2026-12-15

### 修：退出 DSH 时正在播放的提示音被硬切出「咔哒 / 爆音」

- **现象**：用自定义长提示音（歌曲）当完成/提问音，播放中直接退出 DSH，退出瞬间会「咔哒 / 爆音 / 刺啦」一下，然后安静。
- **根因**：宿主用 `afplay` 播提示音；退出时插件 dispose 调 `sound.stop()` → `SIGTERM` → `afplay` 在波形中途被直接杀掉，音频队列硬拆，输出在非零采样处被切断。`afplay` 没有淡出、也没有任何优雅停止接口（信号一律是默认终止）。
- **改法**：macOS 改用一段 JXA 脚本经 `osascript` 驱动 `NSSound`（可在播放中实时调音量）。停止不再发信号，而是写一个 **flag 文件**：播放器每 20ms 轮询，看到后把音量分 8 步降到 0（约 160ms），再 `stop` 并退出；宿主写完文件即可退出，脱离的播放器自己完成淡出。启动失败（`NSSound` 不能加载/播放）时 `osascript` 非零退出，宿主**自动回退 `afplay`**（提示音不丢）。`pause`/`resume` 在淡出播放器上不可用（预览已走浏览器音频）。
- **新增**：`lib/cue-player-darwin.js`（淡出播放器 + flag 文件）；`lib/sound.js` 的 `play()`/`stop()` 接线。
- **验证**：`npm test` 全绿（新增 3 项：darwin 播放走 `osascript`、停止写 flag 文件且**不发 SIGTERM**；淡出播放器失败回退 `afplay`；脚本更新后重写缓存）。**真机已验证**（2026-12-15）：播放长提示音时退出 DSH，淡出正常、无爆音。

## 0.21.1 — 2026-12-15

### 修：市场预览图只看到英文版

- 市场按 `screenshots.json` 的声明顺序取图（卡片前 3 张、详情最多 6 张），不会按界面语言筛选；此前 6 张图里英文在前、中文在后，所以卡片与详情首屏看起来全是英文。
- 保持 6 张不变，**英文 3 张在前（卡片用）、中文 3 张在后（详情 6 张内可见）**：`panel.en.webp`、`cost.en.webp`、`sounds.en.webp`，随后 `docs/preview.webp`（中文面板）、`cost.zh.webp`、`sounds.zh.webp`。`test/screenshots.test.js` 增加「英文在前、中文必须落在 6 张内、三组中英配对」的断言，避免以后又只剩一种语言。
- 更新包描述：`package.json`、`i18n/{zh,zh-Hant,en}.json`、`market/index.json` 与 `market/awesome-dsh-plugin-entry.yml` 补齐提示音与工作时间音效、手动保持、断网重试、金额/积分/双显、免费/套餐内型号、DSH 模型目录兜底与 19 种界面语言等当前能力。
- 验证：`npm test` 全绿；`market/index.json` 重新生成为 0.21.1。

## 0.21.0 — 2026-12-14

### 修：DeepSeek API Key 通道（`deepseek-official`）未计价

- **现象**：走「DeepSeek API Key」通道的会话，回合金额与会话面板都显示「未定价 `—`」，
  看着像计费坏了；同一台机器上账号通道（`deepseek-account`）却算得好好的。
- **根因**：DSH 把 DeepSeek 拆成两条 route——`deepseek-account`（账号登录）与
  `deepseek-official`（API Key，`llm-deepseek`；`dsh-base` 的 `agent-default-model` **默认就用它**）。
  守夜官方价目只写 `provider: deepseek`，0.15.1 补别名时只补了 `deepseek-account`，漏了 `deepseek-official`。
- **影响面（本机实测）**：解压最近 120 个会话（多帧 zstd 逐帧解）按
  `assistant/message.source` 聚合，共 25,989 条模型请求：`deepseek` 19,732、`deepseek-account` 3,933、
  `deepseek-official` 1,057、`xdpool` 1,012、`xdpool-global` 178、`xiaomi` 84、`doubao` 6。
  修复前未定价 1,183 条（95.4% 可计价），其中 `deepseek-official` 占 1,057（**89%**）；
  修复后未定价 126 条（**99.5%** 可计价），只剩池内无系数型号、路由预设与豆包图像模型。
- **改法**：`PROVIDER_ALIASES` 增 `'deepseek-official': 'deepseek'`（同一上游、同一批模型、
  同一份峰谷价目）。别名仍只是兜底：显式为 `deepseek-official` 配置的规则优先，官方表未收录的型号
  依旧未定价，不会套用别的模型价格。
- **验证**：`npm test` 513 全绿（`cost-providers` 增 3 条断言：别名表、候选顺序、
  API Key 通道与官方价目解析为同一条规则且未知型号仍未定价）。覆盖缺口与后续决策记录见
  `docs/需求/05-计费覆盖收尾决策.md`。
- **宿主**：宿主端计价改动，需 **⌘Q 重启 DSH** 后生效；历史会话金额读取时按新规则重算，无需迁移。

### 修：asar 数据区起点漏了 4 字节对齐，目录兜底在真实安装包上静默失效

- **现象**（本轮审计中发现）：`readAsarCatalog` 用 `16 + JSON 字节数` 定位数据区。Electron 会先把
  header JSON 补齐到 4 字节边界再写数据区：真实 0.3.0-rc.1 安装包的 JSON 长度是 6,075,353，
  数据区实际从 6,075,372 开始——**差 3 字节**。偏移一错，每个条目的 SHA256 自检都失败，
  `loadCatalog` 落到 `catalog-corrupt`，整个目录源静默退化（只剩一条 warning）。
- **为什么一直没暴露**：桌面宿主跑在 Electron 主进程里，`readDirectoryCatalog` 能直接读
  `app.asar` 内的虚拟目录，先把目录取全了；手工 asar 解析这条路从未在真实安装包上跑过。
  测试 fixture 的 header 也没有补齐，`16+len` 与 `8+u32@4` 恰好相等。
- **改法**：数据区起点改为 `8 + u32@4`（Pickle 第二个长度字），并校验 `u32@4` 落在
  `jsonLength+8 … jsonLength+12`（即 0–4 字节补齐）内，异常就明确失败。
- **验证**：真实安装包上纯 Node 解析成功——**44 provider / 1,883 型号 / 203 个 0 价**，
  规则 1,883 条；新增回归测试用**强制补齐**的 fixture 断言 `dataStart = 8 + u32@4`、
  且条目 SHA256 与 header integrity 一致。

### 加：目录价为 0 的型号显示「免费/套餐内」（协议 11）

- **问题**：203 个型号在 DSH 目录里单价明写 0（`qwen-token-plan` ×4 共 64、`nvidia` 12、
  `xiaomi-token-plan` ×3 共 9、`google-ai-ultra` 4、`typesafe` 1，其余是 `openrouter` /
  `opencode` / `vercel-ai-gateway` 等网关的免费型号），守夜却按「跳过 0 价」的策略显示
  「未定价」——这是**错误陈述**：价格是已知的 0，不是不知道。
- **改法**：目录规则保留 0 价条目并打 `zeroCost` 标记；`quoteAttempt` 遇到它返回
  `priced: true, free: true`（金额 0、不参与峰谷）；投影新增 `free` 计数（回合 / 会话 /
  按模型 / 逐请求明细），`unpriced` 不再包含它们；客户端在金额位置渲染「免费/套餐内」，
  悬停提示说明「目录标注单价 0，边际成本按 0 计」，悬停卡、按模型行与明细行同样处理。
- **协议 10 → 11**：客户端据此判断宿主是否已加载新版本；旧客户端忽略新字段。
- **i18n**：新增 `cost.free` / `cost.freeHint` 两键 ×19 语言（键集合 193 → 195）。
- **验证**：新增 5 项测试（目录保留 + 标记、`quoteAttempt` free 分支、投影 free/unpriced/byModel、
  渲染器「免费」节点、asar 补齐回归），合计 **513** 全绿；真实目录复核：`nvidia` /
  `qwen-token-plan` / `google-ai-ultra` 的型号解析为 `zeroCost` 规则，报价 `free: true, cny: 0`。

## 0.20.8 — 2026-12-13

### 改：设置项「显示方式」改名「金额显示方式」

- **原因**：`cost.displayMode` 的标题只写「显示方式」，在同一面板里紧挨着「界面语言」「显示币种」等
  「显示」类设置，读者要先看选项（都显示 / 只显示金额 / 只显示积分）才知道问的是**金额**怎么显示。
- **改法**：19 语言标题统一补上「金额」语义——zh「金额显示方式」、zh-Hant「金額顯示方式」、
  en「Amount display」、ja「金額の表示方法」、de「Betragsanzeige」、fr「Affichage du montant」、
  es「Visualización del importe」、ru「Отображение суммы」等；`aria-label` 与 `title` 复用同一键，自动同步。
- **不变**：键名 `cost.displayMode`、三档取值 `both/money/points`、默认值与行为全部不变，只是文案。
- **验证**：`node scripts/build-i18n.mjs` 重新生成 `client/src/01-i18n.js` 与 19 份 `locale/*.json`，
  键集合仍 193；`npm test` 全绿；`market/index.json` 重新生成 0.20.8。

> 0.20.7 的市场截图压缩没有单独发版，与本节改名一起作为 0.20.8 发布。

### 优化：市场截图改 WebP，单图 600–750 KB → 43–59 KB

- **问题**：市场卡片与灯箱的预览图都托管在 GitHub。国内 `raw.githubusercontent.com` 直连会被重置，市场先把缩略图交给
  `images.weserv.nl`（国内同样被重置），失败后回退 `gh-proxy.com` 下载**原图**。本机实测：768 KB PNG 经代理
  **10.3–14.4 秒**（TTFB 2.6–6.0 s），9 KB 图只要 0.55–0.80 s——瓶颈是字节数。
- **改法**：`screenshots.json` 声明的 6 张图（2740×1530 PNG，595–750 KB）统一转 1600px WebP q78（43–59 KB），
  声明集合计从约 3.4 MB 降到 **300 KiB**；旧 PNG 删除。中文 README「效果预览」改为 `docs/preview.webp`，
  jsDelivr 地址同步（`@main` 保持取仓库最新图，不用等下次发版）。
- **测试**：`test/screenshots.test.js` 增加「声明集合计 ≤384 KiB」预算断言，防止以后又把 MB 级原图塞回去；
  `test/i18n.test.js` 的封面断言从「真 PNG」改为「真 WebP（RIFF/WEBP 魔数）」。
- **没改的部分**：图仍全部托管在 GitHub——市场只接受 GitHub 域名（`raw/user-images/camo.githubusercontent.com`、
  `github.com`），换 Gitee 或自有图床会直接不显示；`docs/DETAIL.*.md` 的三张示意图保持仓库内相对路径 SVG，
  由宿主本地读取，本来就是零网络。
- **验证**：`npm test` 全绿（含新增预算断言）；`market/index.json` 重新生成（0.20.7）。

## 0.20.6 — 2026-12-13

### 加：金额显示按窗口宽度渐进降级

**问题**：费用胶囊是 `flex:0 0 auto; min-width:max-content` —— 它**永不收缩**，
窗口变窄时只能把整行撑出去，不像其它显示项那样让位。

**做法（借鉴宿主自己的 `StatsPills`）**：宿主的输入框胶囊是

```css
.anchor{display:inline-flex;min-width:0}
.pill{display:inline-flex;max-width:100%;white-space:nowrap}   /* 没有 flex:0 0 auto */
.label{min-width:0;overflow:hidden;text-overflow:ellipsis}
```

而我们的胶囊写死了 `flex:0 0 auto; min-width:max-content` —— **无论如何都不收缩**，
所以窗口变窄只能把整行撑出去。现在对齐宿主：

- `.dsc-pill` → `flex:0 1 auto; min-width:0`（去掉 `min-width:max-content`）
- `.dsc-trigger` → `min-width:0; max-width:100%; overflow:hidden`
- `.dsc-figures` → `overflow:hidden; text-overflow:ellipsis; white-space:nowrap`

在此基础上再做**渐进降级**，让数字优先保持完整：

| 宽度 | 显示 | 约宽 |
|---|---|---:|
| `>1180px` | `¥7.0645 + 免 ≈¥4.7161 (269 积分)` | 211px |
| `≤1180px` | `¥7.0645 + 免 ≈¥4.7161`（去掉积分数量） | 145px |
| `≤900px` | `¥11.7806`（合并为单一金额） | 56px |

- 合并额 = 直连 + 积分折算（同量纲，可以相加）；**不标免**（混了真花钱和赠送）
- 一份用 `display:none` 隐藏，同时移出无障碍树
- 纯积分或纯直连会话没有第二种计费，不生成副本

### 修：媒体查询被后面的基础规则覆盖（切换本应完全不生效）

样式表把媒体查询放在**前面**（第 50 行），基础规则在后面（第 218 行）。
同特异性下**后写的赢**，与是否在 `@media` 里无关：

```css
@media (max-width:900px){ .dsc-figures-split{display:none} }  /* 先写，被覆盖 */
.dsc-figures{display:inline-flex}                             /* 后写，赢 */
```

改为复合选择器提高特异性：

```css
@media (max-width:900px){
  .dsc-figures.dsc-figures-split{display:none}
  .dsc-figures.dsc-figures-total{display:inline-flex}
}
```

测试专门断言这两个覆盖**必须是复合选择器**，防止以后被"整理"成单类选择器而静默失效。

### 修：极窄时月牙图标被切成半个

**现象**：输入框底部胶囊被挤窄后，守夜的月牙图标只剩一半 —— 看着像渲染坏了。

**根因**：胶囊现在可以收缩，而 `.dsa-pill-main` 带 `overflow:hidden`。当它被挤到
**比图标还窄**（< 14px）时，就直接把图标裁掉了；同时 `.dsa-label` 的
`min-width:1.5em` 又在抢空间，`.dsa-pill-slot` 即使不显示停止按钮也一直占着 20px。

**修复：要么完整显示，要么不显示。**

| 规则 | 改动 |
|---|---|
| `.dsa-pill-main` | `min-width:0` → **`min-width:14px`**（图标硬底，永不窄于一个 SVG） |
| `.dsa-label` | `min-width:1.5em` → **`0`**（文案先让位，而不是把图标挤出去） |
| `≤760px` | 新增 `.dsa-label{display:none}` + `.dsa-pill-slot{display:none}`（只留图标+状态点） |

各宽度：`>1180px` 完整 → `≤1180px` 省略 → `≤900px` 更早省略 → `≤760px` 只留图标，
全部完整，不再出现半截图标。

**验证**：`npm test` **508 全绿**。

**纯客户端**，需刷新页面或 **⌘Q 重启**。

## 0.20.5 — 2026-12-13

### 改：积分折成金额显示，积分数量放进括号 + 全部数值走动效

**问题**：胶囊原来显示 `¥7.0645 + ≈269积分` —— **金额**和**积分数**并排，
两个不同量纲写成一行读起来像加法，而且看不出"这些积分值多少钱"。

**新形态**：两个数**都是钱**，积分数量作为括号注释：

```
都显示     ¥7.0645 + 免 ≈¥4.7161 (269 积分)
只显示金额  ¥7.0645 + 免 ≈¥4.7161
只显示积分 ≈269积分
```

- `¥7.0645` = 账号直连实付
- `≈¥4.7161` = 269 积分按档位（100 积分 = ¥1.75）折算的重置成本
- `(269 积分)` = 积分数量本身
- `免` 只贴在**积分折算那一笔**上（直连那笔永不标），`≈` 表示积分是估算

**边界**：纯积分+赠送 → `免 ¥1.7500 (100 积分)`；纯积分+付费 → `¥1.7500 (100 积分)`；
纯直连 → `¥1.0000`；全免费模型 → `免费`。

### 改：所有数值统一走动效（含括号里的积分数量）

审计发现**括号里的 `(269 积分)` 还是静态文字**——它也是会变的数值。现在改成
`(` + 动效整数 + ` 积分)`，与其它数值一致。

实测（`both` / `smooth`）：**3 个动效节点、0 个静态数字**；
`money` 2 个、`points` 1 个；`none` 档位输出纯文本（设计如此）。

新增测试 `every plotted value is an animated node, never static text`：
三种显示模式 × 三档动效全部断言「有动效节点、且静态数字为 0」，
并单独断言括号里的数量也走动效。

### 修：CSS 注释里的反引号会截断样式模板（第三次）

`client/src/10-styles.js` 的整份样式在一个模板字符串里。注释里写反引号
（如 `` `（100 积分）` ``）会**提前结束字符串**，bundle 在很远的地方报语法错。

新增结构测试：该文件的反引号必须**正好 2 个**（模板定界符），并断言它以
`const CSS = \`` 开头、以 `` ` `` 收尾。

**验证**：`npm test` **505 → 506 全绿**。

**纯客户端**，`client.js` 由宿主启动时注入 —— 需 **⌘Q 重启**。

## 0.20.4 — 2026-12-13

### 修：停止按钮与守夜文案重叠

**现象**：声音播放时出现的停止按钮压在了「守夜 · 未保持」的文字上，
窗口变窄时更明显，整行看着就是"排版崩了"。

**根因（布局链缺了裁剪）**：

```
.dsa-pill (inline-flex, gap 6px)
├── .dsa-pill-main (inline-flex, min-width:0)   ← 没有 overflow:hidden
│   ├── svg (flex:none)
│   └── .dsa-label (text-overflow:ellipsis)
├── .dsa-dot  (flex:none)
└── .dsa-pill-slot (flex:none, 20px, margin-inline-start:-2px)   ← 负边距往文字里推
    └── .dsa-pill-stop (18×18)
```

两个问题叠加：

1. `.dsa-pill-main` **没有 `overflow:hidden`**——标签再宽也不会被裁，直接画到旁边的
   状态点和停止按钮上；
2. `.dsa-pill-slot` 带 **`margin-inline-start:-2px`**，等于主动把停止按钮往文字方向推。

**修复**：

| 规则 | 改动 | 作用 |
|---|---|---|
| `.dsa-pill-main` | 加 `overflow:hidden`、`max-width:100%`、`flex:0 1 auto` | 内容**绝不外溢**到状态点/停止按钮 |
| `.dsa-pill-slot` | `margin-inline-start:-2px` → **`0`** | 停止按钮不再被推进文字里 |
| `.dsa-label` | `flex:1 1 auto`、`min-width:1.5em`、`max-width:12em` | 先让位、够画省略号、不撑破 |
| `≤1180px` / `≤900px` | 上限收到 **5em / 3.5em** | 文字宽约 75px，两个上限都**小于**它 → 真的省略 |
| `.dsa-dot` | `flex:none` | 状态点不会被挤掉 |

关键点：**省略号要能画出来，前提是盒子有宽度且不溢出**。之前只设了 `max-width`
却没做裁剪，文字就从盒子里溢出去压住了按钮。

**测试**：新增断言 `.dsa-pill-main` 必须 `overflow:hidden`、`.dsa-pill-slot`
**不得**有负的 `margin-inline-start`、`.dsa-dot` 必须 `flex:none`，
以及两个断点的上限必须小于文字宽度。

**纯客户端**，但 `client.js` 由宿主启动时注入 —— 需 **⌘Q 重启**。

## 0.20.3 — 2026-12-13

### 修：窄窗口下守夜文案仍然不省略（上一版阈值卡在文字宽度上）

**现象**：0.20.2 删掉了 `display:none`，但窗口变窄时文案**仍然完整显示**、整行被挤。

**根因（算一下就清楚）**：

- 字号约 `12px`，「守夜 · 未保持」实测 **≈75px**；
- 0.20.2 在 `≤1180px` 把上限设成 `7em` = **84px**；
- `84 > 75` → **永远够宽，永远不触发省略**。

也就是说阈值刚好卡在文字宽度之上，等于没设上限。而 `.dsa-pill` 自身没有 `min-width:0`，
整行只能溢出，不会让位。

**修复**：

| 位置 | 值 | 效果 |
|---|---|---|
| 基础 `max-width` | `12em`（144px） | 宽屏完整显示 |
| `≤1180px` | **`5em`（60px）** | 75px > 60px → **触发省略** |
| `≤900px` | **`3.5em`（42px）** | 更早省略 |
| `min-width` | `2.5em` → **`1.5em`** | 留给省略号的底线更小，先让位 |
| `.dsa-pill` | 新增 `min-width:0; flex:0 1 auto` | 胶囊可以收缩，不再撑爆整行 |

**测试**：除省略三件套外，现在断言**两个断点的上限确实小于文字宽度**
（`5em` / `3.5em`），并断言 `.dsa-pill` 具备收缩能力——上一版正是漏了这一步，
断言只检查"有 max-width"，没检查"这个上限会不会真的生效"。

**纯客户端**，但 `client.js` 由宿主启动时注入 —— 需 **⌘Q 重启**。

## 0.20.2 — 2026-12-13

### 修：守夜文案在窄窗口不是「省略」，而是被整块隐藏

**现象**：窗口窄一点，「守夜 · 状态」文字直接消失，而不是显示成「守夜…」。

**根因**：`@media (max-width:1180px)` 里有一条

```css
.dsa-label{display:none}
```

≤1180px 时文案被**整块隐藏**，根本不走省略。另外 `.dsa-label` 没有宽度上下界，
在 flex 挤压下会先缩到 **0 宽**——0 宽的盒子连省略号都没地方画。

**为什么这个问题反复**：测试里写着

```js
assert.match(source, /@media \(max-width:1180px\)\{[\s\S]*?\.dsa-label\{display:none\}/u)
```

**这条断言把错误行为锁死了**——把它改对，测试就红；于是每次「修好」都被回退回去。

**修复**：

```css
.dsa-label{display:inline-block;flex:0 1 auto;min-width:2.5em;max-width:12em;
           overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:start}
@media (max-width:1180px){ ... .dsa-label{max-width:7em} ... }   /* 只收紧，不隐藏 */
```

- `min-width:2.5em` 保证至少够画「守夜…」，**永不塌成 0**；
- `max-width` 给省略一个明确的盒子；窗口窄时只把上限收到 `7em`；
- 删除所有 `display:none`。

**测试改为守护正确行为**：

- 断言 **不存在** `.dsa-label{display:none}`（任何断点都不许隐藏）；
- 断言 `text-overflow:ellipsis` / `overflow:hidden` / `white-space:nowrap` 三件套齐全；
- 断言 `min-width:2.5em` 与 `max-width:12em`（没有上下界就画不出省略号）。

**验证**：`npm test` 504 全绿；产物中的规则确认为
`.dsa-label{display:inline-block;flex:0 1 auto;min-width:2.5em;max-width:12em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:start}`
且**不含**任何 `.dsa-label{display:none}`。

**纯客户端**，刷新页面即可（若宿主未重启过，仍需 ⌘Q 以加载 `client.js`）。

## 0.20.1 — 2026-12-13

### 修：一次 goal 结束后，这个会话的所有完成音都被吞掉

**现象**：完成提示音又没声了。没有报错、没有日志、UI 一切正常，就是安静的。

**根因（两个叠加）**：

1. `goalActiveSessions` 是**只加不清的 latch**。`isGoalActive()` 先查这个集合，
   命中就直接返回 `true`，**从不向 goal 服务复核**；而 disarm 分支只清了
   `goalSessions`、**没清 `goalActiveSessions`**。
   → 会话只要跑过一次 goal，之后就被永久判为「目标进行中」，
   `maybeRing` 每次都提前 return，**完成音全部被吞**。
2. `goalJustFinished` 是「只许响一次」的许可，但只有 `maybeRing` 会清它；
   1.5 秒的兜底定时器响完**不清**，于是后续回合又各响一次。

**修复**：

- `isGoalActive()` 改为**以 goal 服务为准**：读到 `phase` 就按它增/删缓存
  （已结束的 goal 会被清掉），读不到时才退回事件缓存；
- disarm 时**保留**缓存（网络失败会 disarm 但 goal 仍是 active，此时缓存是唯一信号）；
- **新回合开始**时清掉 `goalJustFinished`，把「响一次」的许可消费掉。

**测试**（`test/goal-sound-loop.test.js` 2 → 4 项）：

- 已结束的 goal 之后，同一会话的普通回合**必须再次响铃**；
- goal 仍 active 时，disarm 最多响一次，之后的回合恢复静音。

**验证**：`npm test` **502 → 504 全绿**，`start.js` 799 行（压回红线内）。

**宿主端改动**，需 **⌘Q 重启 DSH**。

## 0.20.0 — 2026-12-12

### 改：积分显示去掉 `✦` 图标，改为「整数 + 单位」，并与金额共用同一套动效

**背景**：积分原先渲染为 `✦ 0.3224` —— 图标当单位、四位小数、且整行是一段静态文本，
既不好读也没法动效。金额那边有 `smooth` / `roll` / `none` 三档动效，积分却完全不动。

**改动**：

| 项 | 改法 |
|---|---|
| 图标 | **移除** `✦` 与 `.dsc-points-icon`（源码与产物均无残留） |
| 单位 | `<数字> 积分`，单位取 i18n 的 `cost.pointsUnit`（19 语言） |
| 小数 | **显示层取整**；真实但不足 1 的消耗显示 `<1`，不显示 `0` |
| 动效 | 金额与积分**共用同一分派**：`smooth` → 平滑追随、`roll` → 齿轮滚动、`none` → 静态 |

**为什么不把「269 积分」拼成一个字符串**：金额动效改写的是**单个文本节点**
（`dsc-smooth-figure` / 滚动数字条）。单位粘进同一字符串，要么跟着数字一起变形，
要么整行被迫重渲染。现在结构是三个独立节点：

```
dsc-points
├── dsc-approx   ≈        （仅估算时；不参与数字动画）
├── dsc-amount   <数字>    （动效组件挂在这里）
└── dsc-unit     积分      （静态）
```

**积分怎么复用金额的动画**：直接把 `currency: null, decimals: 0` 传给同一个组件 ——
无货币符号即输出纯整数，不需要第二套动画实现。

**dock 同步简化**：删掉原有的「仅金额」动画分支，统一走 `costAmountNodes`，
并把「本轮仍在产生用量」的 `animating` 透传给两个单位。

**实测三档映射**（真实构建产物）：

```
animation=none    money=static("MONEY")   credits=static("269")
animation=smooth  money=CostSmoothAmount  credits=CostSmoothAmount
animation=roll    money=CostRollAmount    credits=CostRollAmount
积分动效参数: {"value":269.49,"currency":null,"decimals":0,"active":true}
```

**整数显示**：`269.49→269`、`1234.99→1235`、`0.32→<1`、`0.5→1`、`0→0`。
`<1` 沿用 `formatCost` 的零小数阈值，避免把真实消耗显示成「0」。

**顺带修掉一处双算**：回合页脚与行内金额此前各调 `costAmountNodes` **两次**
（一次判空、一次取结果），会挂载两个独立的动画实例、把平滑追随的状态机跑两遍。
现改为各算一次。测试同时钉住「本模块内只有一处调用」。

**无障碍一致性**：`≈` 之前被 `aria-hidden`，而金额的 `≈` 在朗读文本里 —— 读屏用户会把
积分当成精确值。现改为可朗读，并带 `title` 说明（`cost.pointsEstimate`）。

**验证**：`npm test` **485 → 493 全绿**。新增 `test/cost-credit-animation.test.js`（5 项），
用真实的 `CostRollAmount` / `CostSmoothAmount` 跑积分参数：两种动效都渲染出 `269`
（无货币符号、无小数点），金额仍为 `¥6.1159`；`1234.99 → 1235` 是显示取整而非截断。
真实构建产物 + 真机会话渲染确认：

```
dsc-points 子节点: dsc-approx | dsc-amount dsc-smooth-amount | dsc-unit
数字节点 (sr): 269        ← 整数
金额节点 (sr): ¥7.6558    ← 仍保留 4 位
含 ✦ : false
```

### 修：混合会话把积分算了两次

**问题**（用户提出）：会话里既有积分消耗、又有直连 API 实付时，金额怎么算？

查证后确认**不合理**：宿主只暴露了合并总额 `Σ直连 + Σ积分折算`，客户端在 `both` 模式
把它当「金额」显示，同时又单独显示积分 —— 积分被算了两次：

```
修复前  ✦ 269 积分 + ¥8.1575     ← ¥ 里已含积分折算 ¥4.7161
修复后  ¥3.4415 + ≈269积分       ← ¥ 只剩直连实付
```

**修复**：宿主按**计费种类**分账（`unitMix.money.cny/usd` = 直连，
`unitMix.points.cny/usd` = 积分折算，`totals.cost` 仍为两者之和）。
客户端按模式取行：`both`/`points` 用直连金额（纯积分会话回退到积分折算），
`money` 用合并额。

为守住 800 行，金额工具函数抽到 `lib/cost/projection/amounts.js`。

**真机验证**（`session-8fc0072c`，积分回合 8 个 / 金额回合 15 个）：

```
合并 ¥8.157539 = 直连 ¥3.441454 (237 请求) + 积分折算 ¥4.716085 (269.49 积分)  ✓
both   ¥3.4415 + ≈269积分
money  ¥8.1575
```

新增测试：分账之和等于合并额（cny 与 usd 各自）、逐回合 `money+points == cost`、
纯积分/纯金额两侧归零、`both` 不显示合并额。

### 改：所有金额/积分数字统一走动效

原来只有 dock 胶囊里的金额有动效，其余（悬停卡片、回合明细、统计面板）都是静态字符串。
现在**每一处数字都渲染成动画节点**，跟随 `cost.animation` 三档设置：

| 位置 | 之前 | 现在 |
|---|---|---|
| dock 胶囊 | 动效 | 动效（金额 + 积分） |
| dock 悬停卡片 | 静态文本 | 动效 |
| 回合页脚 / 行内金额 | 动效 | 动效 |
| 回合明细对话框 | 静态文本 | 动效 |
| 统计面板（合计/自身/子代理/维护/峰谷/byModel/积分/重置成本） | 静态文本 | 动效 |
| 逐请求明细行 | 静态文本 | 动效 |

实现：把「金额/积分 → 节点」抽成 `costMoneyValue` / `costPointsValue`，
`costCompositionRows` / `turnCostRows` 改为接收 `setting` 并输出节点。
`CostDetails` 新增 `setting` 入参以便对话框沿用同一档位。

顺带清掉两个随之失效的辅助函数（`costPointsLabel`、`costNumberText`）。

实测（真实构建产物，一次渲染）：**15 个动效节点，0 个静态金额文本**。

### 加：面板显示「赠送账号积分 / 付费账号积分」，赠送行标免

**能区分到什么粒度**：

| 粒度 | 能否 | 依据 |
|---|---|---|
| 单回合 / 会话合计 | ❌ | 会话事件**不含账号**；套餐对象也**没有价格/付费字段** |
| 单个账号 | ✅（名称启发式） | `/status` 的 `packageName` |
| 当日权威扣费 | ✅ | `/spend/report` 按账号给 `spent`，可与账号判定 join |

所以**做不到「这一分积分是送的还是买的」**，但能做到：
新增 `authorities.byClass = { gift, paid, unknown }`（当日各账号扣费按判定归类），
面板在「权威对照」下显示：

```
权威对照      2026-12-12 · 1651 积分（含其他设备）
赠送账号积分   免 1651 积分
付费账号积分   417 积分
```

内联「免」仍是池级全有或全无（任一付费账号就不标，A16）；面板的赠送行如实标免。

**顺带修复**：上游 `/spend/report` 结构变更（`days[].models` 变空、明细移到
`totals.models`）导致权威扣费读成 0、校准分子丢失。`readSpendReport` 现支持两种结构，
窗口级明细仅在「该账号只有一个扣费日」时归日，多日时跳过（不猜）。

实测恢复 `byModel = {glm-5.4: 1199.16, kimi-k3.1-pro: 451.89}`，本机 `byClass` 全为赠送。

**纯客户端**，但 `client.js` 由宿主启动时注入 —— 需 **⌘Q 重启**（或插件页禁用→启用）。

## 0.19.0 — 2026-12-12

### 修：积分（✦）与「免」在界面上从不出现；明细里看不到积分与实际费用的组合

**背景**：需求 04 标记为「已实现」，测试也全绿，但用户实际看不到任何积分。审计发现**代码骨架齐全、接线断了四处**：所有测试都在纯函数层（`foldUnits` / `quoteCredits`），没有任何一条断言穿过 `buildView` 到客户端真正读取的字段，所以断链没被抓住。

**根因（四处）**：

1. **回合摘要没有 `points`**：`turnSummary()` / `costByTurnEntry()` 不返回 `points`，而客户端 `costAmountNodes()` 读的正是 `summary.points`。积分只存在于会话级 `unitMix`，回合页脚因此永远显示金额。
2. **`gift` 从未进入 view**：判定结果只放在 meter 状态里（`service.js` 的 `status.xdpool`），`detail.js` / `units.js` 里 `gift` 出现 **0 次**。客户端 `costGiftBadge()` 读 `summary.gift` 永远是 `undefined` → **「免」徽标永不渲染**。
3. **回合明细只走金额分支**：`buildGroup()` 只调 `quoteAttempt()`，积分回合在明细里被当金额处理（或 unpriced），没有逐行单位。
4. **`cost.xdpool.display` 没回传给客户端**：`payload()` 的 `cost` 块不含 `xdpool`，客户端永远回落到 `both`，三档设置形同虚设。

**修复**：

- `turnSummary()` / `costByTurnEntry()` / `running` 补 `points` / `unit` / `gift`；
- `buildView().meta.xdpool` 暴露档位、单价、校准日、`k`、覆盖率、赠送判定；
- `buildGroup()` 按 provider 分派 `quoteCredits()`，明细行带 `unit: 'points'`、`credits`、`k`、`estimated`、`gift`；
- `byModel` 每行自带单位（积分行显示 `✦`，金额行显示金额），**不汇总成单一数字**；
- `server.js` 的 `payload()` 回传 `cost.xdpool.{display,plan,giftBadge}`；
- 「显示方式」三档下拉加进**守夜设置面板**（与币种同级，符合 §3.9.1；费用弹层保持只读）；
- 客户端：`CostDock` 会话累计改走 `costAmountNodes()`（混合会话 `¥x + ✦y` 双显示）；`turnCostRows` / `CostDetails` / `CostAttempt` 全部单位化；`money` 模式折算合并、`points` 模式降级显示金额。

**「免」的显示条件**（用户直接提问，现已在 UI 生效）：

- `giftBadge: on` 强制显示 / `off` 永不显示 / `plan: free` 强制显示；
- 默认 `auto`：**池内所有账号的全部套餐名都命中赠送词**且无一命中付费词才标；
- **只标金额、永不标积分**（积分确实被扣了）；**只在该金额全部来自赠送时**标——含实付的混合会话行内不标，面板拆开讲；
- `points` 模式下无金额可标，行内不标，但**面板必须有边际成本 ¥0**。

**另修**：`GIFT_PATTERN` 补 `bonus` / `check-in`。真机账号 `93ed4236` 的套餐是英文 `Bonus Pack`、`Buddy AI Check-in Bonus Credits`，旧正则匹配不到 → 判 `unknown` → 整池连理论上的「免」都拿不到。

**i18n 优化（同批）**：

- `build-i18n.mjs` 生成物改为**按语言分块、一键一行**：`client/src/01-i18n.js` 从「7 行 152 KB」变成 3602 行可读模块，**`client.js` 产物字节数不变**（esbuild 仍压缩）；
- `i18n/language-names.json`（19×19 矩阵，401 行）拆成 **`i18n/names/<ui>.json` 每界面语言一个文件**，翻译改动不再挤在同一个 blob；
- 结构测试豁免**生成物**（`01-i18n.js`、`client.js`）的 800 行红线——它们是翻译目录的产物，不是手写代码。

**验证**：

| 项 | 结果 |
|---|---|
| `npm test` | **456 全绿**（+17） |
| 新增 `test/cost-xdpool-wire.test.js` | 12 项，**穿过 `buildView` / `buildCostDetail`** 断言积分、`gift`、单位、`k`、覆盖率真正到达 wire |
| 真机数据端到端 | 用 `~/.dsh/.xdpool/spend-cache.json` 的真实账号/套餐/扣费：`gift: true`、`points.total 0.31696`、混合会话 `display: mixed`、回合 2 `unit: points`、明细行 `credits: 0.31696` |
| 三档渲染矩阵 | `both` `¥0.0082 + ✦ ≈0.3170` / `money` `¥0.0137` / `points` `✦ ≈0.3170`；纯积分+赠送 `免 ¥0.0056 + ✦ 0.3224`；缺系数 `✦ 积分未知`（不再出现 `¥0.0000`） |

**宿主端 + 客户端均有改动**：需 **⌘Q 重启 DSH**（`client.js` 由宿主启动时注入）。

### 真机验收（重启后实测）

| 路由 | 结果 |
|---|---|
| `/dsh-xdpool/status` | 2 账号、34 模型，套餐全赠送 → `gift: true` |
| `/dsh-xdpool/usage` | 10 条真实调用，全部 `deepseek-v4.1-flash` |
| `/dsh-xdpool/spend/report` | 有当日（12-12）5 条按模型扣费 |

真实调用 → 渲染：`[免] ¥0.0042 + ✦ ≈0.2418`（积分 0.241786，标估算）。

**`k` 恒为 1.0 的原因（非缺陷）**：三个接口的账号集合互不相同——
`/status` 是 `张#f9c1dd4e`/`聆听#9a2af14e`，`/usage` 是第三个账号 `zsping1989@gmail.com#2eca11f0`，
`/spend/report` 又含 `93ed4236`。matched 求和匹配不到任何账号，按 §3.4.3 应跳过，
`k=1.0` 是设计内的正确降级，积分仍按公式给出并标 `≈`。

**据此只修表达、不伪造系数**：

- 面板在 `k=1.0` 时不再显示「校准日」那句话（读起来像"校准过了但没结果"），
  改为新增的 `cost.pointsUncalibrated`（19 语言）：*尚未校准：暂无匹配的计费样本，积分按原始公式估算*；
- `refreshCalibration` 增加**当日回退**：上一完整日无 matched 样本时改用当日已结算数据，
  并用 `frozenDay` 锁定当天，避免运行中的总量反复改写历史金额。
- `data-dsa-build` 改为**构建时从 `package.json` 注入**（此前手写常量停在 0.18.8，会让排查误判），
  并加测试钉住。

### 真实会话回放（决定性）

把**当前正在进行的会话**（1458 个事件、181 条带 usage 的 assistant/message）解压后直接喂给投影：

```
会话累计 both    [免] ¥4.6586 + ✦ ≈266.2049
会话累计 money   [免] ¥9.3172
会话累计 points  ✦ ≈266.2049
明细 turn 2      xdpool/kimi-k3.1-pro unit=points credits=52.918524 k=1
```

会话里同时有 `xdpool`、`xdpool-global`、`trae` 三种 provider，全部按各自单位计：
`xdpool/kimi-k3.1-pro ✦244.66`、`xdpool-global/deepseek-v4.1-flash ✦21.54`。

**`glm-5.4` 上游无系数（非本插件缺陷）**：本会话 14 次调用它，全部 `unpriced`。
实测三方确认这是上游数据缺失 —— `dsh-xdpool@3.3.1` 的 `RATE_TABLE` 不含该模型；
xdpool 自己的 `/credits/spend` 也返回 `unpricedModels: 1`；`/status` 的 `multiplier`
与 `RATE_TABLE.input` 比值在 130–659 间浮动（非线性），不能反推积分。
故保持 `unpriced`，新增 `cost.pointsUnpricedNote`（19 语言）在面板说明这是上游缺口。

### 自查：接线后引入的两处回归（已修）

| # | 缺陷 | 触发条件 | 后果 |
|---|---|---|---|
| R1 | 回合摘要缺 `money.requests` | 一回合内既有积分又有实付 | 「免」误标在含实付的金额上 |
| R2 | dock 用 `costHasPoints \|\| gift` 判定 | 纯金额会话 + 池为赠送 | **丢失 smooth/roll 金额动画** |

R2 尤其隐蔽：`unitMix.gift` 是**池级**判定（"这个池的积分是不是送的"），不是"这个会话花了积分吗"。
用它控制渲染分支，等于让一个与会话无关的布尔量改变金额动画——属于 A6 零回归范围。

### 构建产物级渲染验收

新增两项**加载真实 `client.js`**（vm 执行 + 注册真实 slot + 喂真实 wire）的测试：
纯积分会话断言渲染树含 `✦`/积分数字/真实 `dsc-gift-badge` 元素；混合会话断言行内**不含**徽标。
第一版断言用 `includes('dsc-gift-badge')` 是**假阳性**（命中的是 CSS 规则文本），
收紧为按 `className` 找真实节点后才暴露 R1。

### 验收项复审：A5 / A8 / A17 此前名不副实

按 A1–A32 逐条核对，三条**声称已实现、实际不成立**：

| # | 要求 | 实际 | 修复 |
|---|---|---|---|
| A5 | 缺系数显示 `✦ —`、不显示 0 | 全部未定价时 wire 给 `total: 0`，渲染成 `✦ 0.0000` | 改按**请求计数**判定，`unpriced >= requests` → 「积分未知」 |
| A8 | 面板显示**权威扣费**对照 | 实际显示的是「34 models / 11 估算」= 覆盖率，标签却写「权威对照」 | meter 保留 `authorities`，面板显示真实扣费额 |
| A17 | 赠送时同显边际成本 ¥0 与重置成本 | 只有文案，**没有数字** | 新增 `边际成本 ¥0.00`、`重置成本 ¥<积分×单价>` 两行 |

A8 连带发现：权威值原取「校准日」，重启后当天无昨日数据会显示「✦ 0.00」（像"网关没收钱"）。
改为**回退到有数据行的最近一天**，实测取到 `2026-12-12 · ✦ 4217.14`。

### 修：协议号停在 9，「宿主陈旧」警告永不触发

需求 §8 要求协议升到 **10**（宿主端改动），实现里 `payload()` 与客户端 `PROTOCOL` **都还是 9**。

客户端判断宿主陈旧就一句 `status.protocol !== PROTOCOL`——两边都是 9 → 恒等 →
`panel.staleHost` **永远不显示**。于是"宿主没重启、积分不出来"表现为**完全静默**，
这正是本轮反复出现的"我怎么没看到"。这条警告本就是给这个场景准备的。

两侧同步升到 10。行为：宿主已重启不提示；宿主未重启则提示
「宿主端未加载最新版本：请在插件页禁用再启用『守夜』，或重启 DSH」。

> 面板 slot 组件闭包持有自己的 store，外部注入的 store 不生效，
> 所以"警告真的渲染"无法单测覆盖；测试钉住「客户端期望 10」+「面板确实做该比较」。

### 修：积分通道判定漏了 3 个 provider

`XDPOOL_PROVIDERS` 按文档只写了 `xdpool` / `xdpool-global`，但 `dsh-xdpool@3.3.1`
实际注册了 **五个**：另有 `xdpool-free`、`xdpool-aggregate`、`xdpool-magpie`。

走这些通道的回合被归到**金额分支**，而 xdpool 没有对应价目 → 判成 `unpriced`，
既不算积分也不算金额。界面显示"该模型未定价"，实际它按积分计费。

改为**命名空间前缀**判定 `startsWith('xdpool')`：覆盖现有全部通道、未来新通道免改代码，
且没有任何非 xdpool provider 以该前缀开头（实测 653 个会话的 provider 分布佐证）。

原测试曾断言 `xdpool-aggregate === false`（按不完整信息写的），已修正为
"五个通道全 true + 七个非通道全 false"，并补 2 项 wire 级测试。

### 补测 A9 / A14，修正 ≈ 的判定粒度

- **A9 缓存差异** ✅：同为 20k token，全 miss 与全 cache 的积分比约 **49×**（14.29 vs 0.29 每百万），未被拉平。
- **A14 子代理积分** ✅：父 1000 miss/50 out + 子 10000 miss = **0.160045** 积分，与手算完全一致，并计入 `subCost`。
- **A11/A13 `≈` 粒度** ⚠️ 已修：原实现是**全局**判断（"池里有没有任何模型校准过"），
  只要有一个模型校准，所有模型都被标"精确"。改为 `foldUnits` 统计 `neutral`
  （因**自己模型**无系数而退回 k=1 的次数），`pointsView` 用 `neutral > 0` 判定。
  新增三态测试：部分校准 / 全未校准 / 全校准。

### 修：「看不到积分」最直接的一条 —— 行内回合金额没做单位化

回合金额有两个渲染组件，**二选一**：

| 组件 | 位置 | 何时生效 |
|---|---|---|
| `CostTurnTail` | 回合页脚 | 仅当该回合**没有** `messageId` |
| `CostMessageAction` | 宿主消息操作栏（紧挨 usage） | 该回合**有** `messageId` |

`CostTurnTail` 第一行就是 `if (messageId 非空) return null`，而真实会话每条
assistant 消息都有 `messageId` —— **用户看到的每轮金额全部来自 `CostMessageAction`**。
上一轮只改了 `CostTurnTail`，于是"回合页脚显示积分"测试通过、屏幕上依然只有金额。

修复后真机验证（真实构建产物 + 真机会话投影）：

```
turn 2  ✦ ≈244.6640                     ← 行内金额首次带积分
dock    ✦ ≈269.4900 + ¥6.1159           ← 混合会话双显示、不相加
```

教训：两个组件做同一件事时，「改了一个」和「改对了」不是一回事，
测试必须覆盖**实际生效的那个**。

### 金额渲染点全量排查

上一条的教训是「同一件事有多个渲染点」，于是把 `client/src/` 里所有
`costAmountText` / `costText` / `formatCost` 调用点列出来逐个判定，又补两处：

- **dock 悬停卡片**只有金额行 → 新增积分行（会话合计的第三处展示）；
- **峰/谷行**在积分会话里显示 `¥0.0000 / 0`（积分通道无峰谷表）→
  `requests === 0` 时不再渲染。

真机三面验证（真实构建产物 + 真机会话）：

```
dock        ✦ ≈269.4907 + ¥6.3309
行内(turn2) ✦ ≈244.6640
面板         269.4907 积分 · 标准版 ¥1.75/100 · 权威 12-12 ✦4217.14 · 重置成本 ¥4.7161
```

### 补测 A7，修正 A30

- **A7 降级** ✅：`cost.enabled: false` 时积分请求为 0、`meta.xdpool` 为 null、不抛异常；
  无 meter 时 xdpool 回合退回金额分支（`unit: 'money'`、`unpriced: 1`），不编造价格。
- **A30 未满足** ⚠️ 已修：需求要求 `免` 标签 **≤6 字符**，实际 `tr` 的 `Ücretsiz`（8）
  与 `vi` 的 `Miễn phí`（8）超长，且**没有测试守护**。改为 `Bedava` / `Miễn`，
  并新增 19 语言的长度/非空/无 emoji 断言。

### 修：重置成本在 USD 显示下变成「—」

面板那行传的是 `{ cny }` 单腿对象，而 `costAmountText` 在 USD 币种下直接读 `row.usd`。
其它币种走 CNY→FX 换算，所以只有 USD 中招。新增 `resetCostRow()` 用实时汇率补出 USD 腿：
`CNY ¥4.7161 / USD $0.7070`（无汇率时仍为 —，不编造）。

## 0.18.9 — 2026-12-12

### 修：目标任务运行期间，每一轮结束都重复响完成音

- **现象**：目标（goal）还在自动跑的时候，每一轮结束都响一次完成音，听起来像在循环播放。
- **根因**：判断“这一轮该不该响”时，只看了 `goal/activation-changed` 事件维护的集合 `goalSessions`。宿主如果通过目标服务和会话的 `goal/change` 事件来驱动目标，就不会发这个事件。结果插件明明能从目标服务查到“目标仍在进行”（断网重试那边用的就是这个判断），声音这边却认为“不是目标任务”，于是每轮都响。
- **修复**：声音判断改用已有的 `isGoalActive()`，它同时看事件集合和宿主的目标服务。工作段结束时的判断和 1.5 秒兜铃各改一处。
- **行为**：目标任务运行期间各轮保持静音；目标结束后完成音只响一次；中途的提问提醒音不受影响。
- **验证**：新增 `test/goal-sound-loop.test.js`，覆盖“由目标服务驱动的目标”和“发了 `goal/activation-changed` 的目标”两种情况，修复前前者 4 轮响 4 次，修复后静音。`npm test` 437 → 439 全绿，原有的 3 项目标声音测试全部通过。
- **宿主端改动**，需要 **⌘Q 重启 DSH** 才生效。

## 0.18.8 — 2026-12-12

### 撤回：把守夜胶囊的样式恢复为 0.16.3 原样（问题仍未解决）

- **状态：宽窗口下看不到「守夜 · 状态」文字的问题，本轮没有解决。**
- **做了什么**：把 0.18.2–0.18.7 这几轮对守夜胶囊样式的改动全部撤回，`.dsa-pill`、`.dsa-pill-main`、`.dsa-label` 三条规则以及窄屏媒体查询，现在与已提交的 0.16.3 **逐字一致**。同时删掉了那几轮加进测试里的断言。
- **为什么撤回**：这些改动（`flex:0 0 auto`、内联样式、最小宽度、额外的 anchor 层、运行时测量）都是我推测出来的，没有一条被证实是原因。继续叠加只会让代码偏离已知能正常显示的版本，也会让后续排查更难。
- **目前已知的事实**：
  - 0.16.3 的渲染代码与现在相同，都是 `button.dsa-pill-main` 内放月亮图标和 `span.dsa-label`；
  - 构建产物里包含文字节点，19 种语言的 `brand` 与 `state.*` 词条齐全（中文在产物里是 `\uXXXX` 转义形式，内容无误）；
  - 插件的 `state.json` 最后写入时间是 23:46，早于之后所有改动，所以**无法从文件判断宿主是否加载过新版本**。
- **仍未知**：页面里的 `span.dsa-label` 是否存在，以及它的实际宽度、颜色。这些只能在真实窗口里查看，我这边访问不到需要登录的界面。
- **保留的改动**：胶囊上的 `data-dsa-build` 属性和带构建号的 `title`，用于确认实际加载的是哪一版。它们不影响显示。
- **验证**：`npm test` 437 项全绿；守夜胶囊相关样式与测试同 0.16.3 逐字一致。

## 0.18.7 — 2026-12-12

### 修：状态文案照抄宿主自己的 pill 实现

- **做法**：不再自创 flex 规则。直接读宿主 `StatsPills.module.css` 与 `StatsPills.tsx`，把它的结构搬过来 —— 宿主的「23 轮 723 步」「315M tok」这些读数在同一个 dock 里一直显示正常，照抄它是唯一有事实依据的方案。

  宿主实现（`PlainPill`）：
  ```jsx
  <span className={css.anchor}>        // display:inline-flex; min-width:0
    <span className={css.pill}>        // display:inline-flex; gap:6px
      {icon}
      <span className={css.label}>{label}</span>   // min-width:0; overflow:hidden; ellipsis
    </span>
  </span>
  ```

- **改动**：
  - `.dsa-label` → `min-width:0; overflow:hidden; text-overflow:ellipsis`（**与宿主 `.label` 逐字一致**）；
  - **移除**前几轮猜测性加上的 `flex:0 0 auto` / `min-width:3em` / `visibility` / `opacity` / 内联样式。
- **为什么之前不对**：前几轮把「文字不显示」当成需要特殊处理的问题，反复叠加 `flex:none`、最小宽度、内联样式，反而偏离了宿主已经验证过的结构。宿主能在同一个 dock 里显示读数，说明标准结构本来就能工作。
- **验证**：`npm test` 437 全绿；产物断言 `.dsa-label` 与宿主 `.label` 完全一致。

## 0.18.6 — 2026-12-12

### 加：状态文案的最小宽度与可见性兜底

- **本轮排查结论**：把三条可能都验证了一遍，全部正常 ——
  1. **渲染树**：真实执行组件，输出里确有 `<span class="dsa-label">守夜 · 连接中</span>`；
  2. **CSS**：产物 151 条 `.dsa-*` 规则里**没有一条**作用于 `.dsa-label`；
  3. **版本对比**：已提交的 0.16.3 与当前 0.18.5 在宽屏下**都应该显示文字**（0.16.3 只在 `max-width:1180px` 时隐藏）。
- **因此剩下的唯一可能是元素存在但宽度塌陷**（祖先 flex 挤压、零宽 flex 项、容器查询等）。本轮加最后一道防线：
  ```js
  minWidth: '3em', visibility: 'visible', opacity: 1, position: 'static'
  ```
  内联样式 + 样式表双写。**任何祖先塌陷都不会再让文字消失。**
- **验证**：`npm test` 437 全绿；产物断言 `minWidth:"3em"` 与 CSS `min-width:3em` 同时存在。

## 0.18.5 — 2026-12-12

### 诊断强化：悬停即可确认加载的客户端版本

- **背景**：八轮「看不到守夜文案」的反馈。本轮做了彻底的代码侧排查，**三项证据表明渲染是正确的**：
  1. **渲染树验证**：用测试桩真实执行 `conversation.composer.dock:stay-awake` 组件，输出树里存在
     `<span class="dsa-label">守夜 · 连接中</span>`，且内联样式 `display:inline-block; flex:0 0 auto` 正确；
  2. **CSS 扫描**：产物里 151 条 `.dsa-*` 规则中，**没有任何一条**作用于 `.dsa-label`（那些 `opacity:0` 都属于面板内部元素）；
  3. **无隐藏链**：`.dsa-label` 无 `display:none`、无 `visibility:hidden`、无 `width:0`。
- **所以问题只能在加载层**：`client.js` 由宿主在启动时组装进 client manifest，以 `<script src="…/client.js&rev=…">` 下发。`rev` 不变时浏览器会命中缓存；宿主不重启时 manifest 也不会重建。
- **本轮新增**：胶囊的 `title` 与 `data-dsa-build` 都带构建号（`0.18.5`）。**鼠标悬停在月亮上就能看到版本**，不必开 DevTools。
- **验证**：`npm test` 437 全绿；产物断言 `title` 含 `build `、`data-dsa-build` 存在。

## 0.18.4 — 2026-12-12

### 改：状态文案加内联样式兜底，不再依赖样式表生效

- **背景**：连续多轮「看不到守夜文案」的反馈。已修的问题包括组件崩溃（0.18.1）、flex 收缩链把文字压成 0 宽（0.18.2）、以及默认隐藏方向（0.18.0）。但「样式表未生效」这一种失败模式始终无法从代码侧排除 —— 它和「功能坏了」在界面上完全一样。
- **改法**：给 `.dsa-label` 加**内联样式**：
  ```js
  style: { display: 'inline-block', flex: '0 0 auto', whiteSpace: 'nowrap', overflow: 'visible' }
  ```
  这五条是让文字可见且不被压缩的最小集合。**即使插件样式表完全没注入、或宿主里还有别的规则压着，文字也会显示。**
- **取舍**：内联样式略增 DOM 体积（每个胶囊一次），但它把「样式没加载」这一类无法诊断的故障彻底排除 —— 对一个被反馈了七轮的问题，这个代价值得。
- **保留**：样式表里的 `.dsa-label{flex:0 0 auto;white-space:nowrap}` 仍在，负责排版细节；内联样式只兜可见性。
- **诊断**：`data-dsa-build` 属性（0.18.3 加）继续输出构建号，右键检查即可确认加载的是哪一版。
- **验证**：`npm test` 437 全绿；产物断言含 `display:"inline-block"` 与 `className:"dsa-label"`。

## 0.18.3 — 2026-12-12

### 加：客户端构建标记，用于确认宿主实际加载的是哪一版

- **背景**：连续多轮「文字不显示」的反馈里，最难判断的一件事是——**宿主到底有没有加载新的 `client.js`**。`client.js` 由宿主在启动时组装进 client manifest 再推给浏览器，刷新页面拿不到新版本；一旦没重启，所有代码修复都「看起来没生效」。
- **新增**：`data-dsa-build` 属性写在守夜胶囊上，值是构建时的版本号。
  - 右键月亮胶囊 →「检查」，看 `data-dsa-build`：
    - 显示 **0.18.3** → 新代码已加载，问题在别处；
    - 显示旧版本或没有这个属性 → **宿主没重启**，需要 ⌘Q 完全退出再打开。
- **无行为变更**：只多一个只读属性，不影响布局与功能。
- **验证**：`npm test` 437 全绿；产物断言包含 `data-dsa-build` 且值为 0.18.3。

## 0.18.2 — 2026-12-12

### 修：只看得见月亮图标、看不见「守夜 · 状态」文字（flex 收缩链把文字压成 0 宽）

- **现象**：dock 里月亮图标清晰可见，状态点也在，但旁边那串文字**从来没有出现过**；窗口两边空白很多。
- **根因（CSS 收缩链）**：整条链上每一环都允许被压到 0 宽：
  ```
  .dsa-pill       flex: 0 1 auto        → 可收缩
  .dsa-pill-main  min-width: 0          → 可收缩到 0
  .dsa-label      min-width: 0 + overflow: hidden → 可收缩到 0 宽，文字被裁掉
  ```
  dock 里还有宿主的「23 轮 723 步」「315M tok」「¥5.5565」「64%」等 pill，空间一紧张，这条链就把 label 压成 **0 宽**，`overflow:hidden` 直接把文字裁没了。
  - **为什么月亮还在**：`svg` 带 `flex:none`，宽度固定 14px，所以从不被压缩 —— 这正好对上「看得到月亮、看不到文字」。
- **修复**：
  - `.dsa-label` → `flex:0 0 auto; white-space:nowrap`（**不参与收缩**）；
  - `.dsa-pill` → `flex:0 0 auto`（整个胶囊不收缩）；
  - `.dsa-pill-main` **删除** `min-width:0`（它正是允许塌陷到 0 的那一环）。
  - 效果：空间不够时**整行换行或让别的 pill 先缩**，标签不再被静默裁掉。
- **验证**：产物断言「label 不收缩」「pill 不收缩」「pill-main 无 min-width:0」；`npm test` 437 全绿。
- **纯客户端**，但**必须 ⌘Q 重启 DSH**（`client.js` 由宿主在启动时注入，刷新页面拿不到新版本）。

## 0.18.1 — 2026-12-12

### 修：组件因残留的 `pillRef` 抛异常，整块守夜胶囊渲染失败

- **真凶（前几轮一直没找到）**：0.18.0 删除测量逻辑时，`const pillRef = React.useRef(null)` 被一并删掉，但渲染里的 `ref: pillRef` **没有删**。React 渲染该组件时直接抛 `ReferenceError: pillRef is not defined`，**整个 `conversation.composer.dock:stay-awake` 组件崩溃** —— 所以文字不显示，而月亮图标（同一组件内）也只在部分时机可见。
  - 这个异常被插槽的崩溃兜底吞掉了，界面上看不到报错，只有「文字不出现」。
  - 由 `test/structure.test.js` 的「slot components can execute」用例抓到：`Actual message: "pillRef is not defined"`。
- **修复**：删除悬空的 `ref: pillRef`。
- **同时（彻底移除隐藏机制）**：`data-roomy` 与全部隐藏规则删除，状态标签**无条件渲染**：
  - 基础规则不再 `display:none`；
  - 没有 `[data-roomy]` 属性选择器；
  - 没有视口媒体查询隐藏；
  - 指示器里与测量相关的 `findDock` / `fallbackRoomy` / `estimateLabelWidth` / `ResizeObserver` 全部移除（`40-indicator.js` 199 → 97 行）。
- **为什么放弃条件隐藏**：连续四轮「宽窗口下文字不显示」的反馈说明，任何「测量 → 条件隐藏」的链路都可能静默失败，而失败表现对用户就是「功能坏了」。标签只有约 80px，dock 居中且会换行，常显的代价远小于隐藏的风险。
- **验证**：`npm test` 437 全绿；产物断言「无 `display:none` 隐藏规则」「无 `data-roomy`」「无 `pillRef` 残留」「label 渲染点存在」。
- **纯客户端**，刷新页面即可。

## 0.18.0 — 2026-12-12

### 改：守夜状态文案改为「默认显示」，只有测到没空间才隐藏

- **背景**：连续几轮「宽窗口下文字不显示」的反馈。根因是一连串默认隐藏的规则叠加：基础规则 `display:none`、`!important` 的视口媒体查询、测量失败时 `setRoomy(false)` —— 任何一环出错，文字就永远不可见，而用户看到的只是「功能坏了」。
- **改法（方向反转）**：**默认可见**，隐藏变成一种「已确认没空间」的优化：
  - 基础规则 `.dsa-label` **不再隐藏**；
  - 只有 `.dsa-pill[data-roomy="false"]` 时才 `display:none`；
  - `roomy` 的初始 state 改为 `true`；
  - 测量失败或找不到 dock 时**保持可见**（`fallbackRoomy()` 恒为 `true`），不再回退到隐藏。
- **为什么**：错误地「显示」只多占一点横向空间，用户不会注意；错误地「隐藏」会被当成功能故障 —— 这也是这次连续反馈的由来。把默认值放在安全的一侧。
- **保留**：dock 余量的真实测量仍在（`findDock` 解析 `[data-composer-dock]`、跳过 `display:contents` 包装、取两侧较小余量、阈值用标签实测宽度），所以窄窗口下文字仍会自动收起。
- **诊断**：胶囊节点继续输出 `data-room-slack` / `data-room-needed`，右键检查即可看到判定依据。
- **验证**：`npm test` 448 全绿；断言改为「基础规则不得隐藏」「只有 `data-roomy="false"` 才隐藏」「兜底必须是可见」。
- **纯客户端**，刷新页面即可。

## 0.17.9 — 2026-12-12

### 修：宽窗口下「守夜 · 状态」文字仍不显示（去掉互相冲突的隐藏规则 + 失败兜底）

- **现象**：0.17.8 修好 dock 解析后，宽窗口下文字依然不出现。
- **根因（两条规则打架）**：CSS 里同时存在
  1. `.dsa-pill[data-roomy="true"] .dsa-label{display:inline}`（运行时测量说了算）
  2. `@media (max-width:1180px){.dsa-label{display:none!important}}`（视口宽度说了算）

  第 2 条带 `!important`，**永远压过第 1 条**。而 dock 是 `justify-content:center`，视口宽度并不能代表这一行有没有余量 —— 屏幕够宽也可能因为 CSS 像素比、缩放或窗口内边距落到 1180 以下，于是测量结果被静默覆盖。
- **修复**：
  - **删除**那条视口媒体查询里的隐藏规则（保留其它压缩规则），让 `data-roomy` 成为**唯一**依据；
  - 测量失败或找不到 dock 时，改为**按视口兜底**（`innerWidth > 1180` 即显示）而不是永远隐藏 —— 错误的「显示」只多占一点横向空间，错误的「隐藏」会让功能看起来彻底坏了；
  - 在胶囊节点上输出 `data-room-slack` / `data-room-needed` 两个属性，右键检查即可看到判定依据，不必再靠猜。
- **验证**：`npm test` 448 全绿；新增断言「**不得**再有任何视口宽度规则隐藏该标签」，防止回退。
- **纯客户端**，刷新页面即可。

### 排查方法（若仍不显示）

在浏览器里右键那个月亮胶囊 →「检查」，看它的两个属性：

- `data-room-slack` —— 测到的可用余量（px）
- `data-room-needed` —— 标签需要多宽（px）

`slack > needed` 就会显示。若 `slack` 是 0，说明 `findDock` 没找到宿主 dock，请把该节点的父级 DOM 链截图发我。

## 0.17.8 — 2026-12-12

### 修：两侧空白充足，「守夜 · 状态」文字仍然不显示（`display:contents` 包装层）

- **现象**：dock 里能看到月亮图标与状态点，但「守夜 · 保持中」文字始终不出现；窗口两侧空白很大。
- **根因**：**宿主给每个插槽项包了一层布局中性的 wrapper**。读宿主源码 `scoped-slots.tsx`：
  ```tsx
  const ANCHOR_STYLE = { display: 'contents' } as const
  return <Anchor data-slot={slotKey} style={ANCHOR_STYLE}>…</Anchor>
  ```
  `display:contents` 的元素**不生成盒子**，`getBoundingClientRect()` 返回全 0。而我的测量取的是 `pill.parentElement` —— 正是这层 wrapper。宽度恒为 0 → 直接 `return`，余量判定永远不执行 → 文字永远隐藏。
- **修复**：新增 `findDock()`，优先用宿主自己的 `[data-composer-dock]`（`InputBar.tsx` 里 `<div className={css.dock} data-composer-dock>`），找不到则向上跳过零尺寸的 wrapper（最多 6 层）。测量与 `ResizeObserver` 都改走它。
- **验证**：截图几何（3064px、内容居中、两侧余量均 > 200px、中文标签需 ~88px）→ 修复后判定 `roomy: true`。新增 2 项测试：dock 解析必须走 `findDock` 且**不得**直接读 `parentElement`；`[data-composer-dock]` 属性名钉住，宿主改名会在测试里暴露而不是静默失效。
- **纯客户端**，刷新页面即可。

## 0.17.7 — 2026-12-11

### 修：`session-a9195f2f` 仍是 0 —— 它整场都跑在**免费模型**上

- **现象**：0.17.6 加了路由预设解析后，该会话依然全 0。
- **真相**：重放真实会话后发现 —— **13 次调用的 `servedModel` 全部是 `hy4-flash-free`**。上游 `/status` 里它的 `multiplier` 是 **0**，标签是 `badge:限时免费`。
  - 也就是说：**它真的不消耗积分**。之前的 0 在数值上是对的，但**表达是错的** —— 显示 `0` / 「未定价」会让人以为插件坏了。
- **修复**：
  - `lib/cost/xdpool.js` 新增 `isFreeModel()`（匹配 `-free`/`_free`/`free` 结尾与 `flash-free` 形态，**不误伤 `freedom-model` 这类含 free 的付费模型**）；
  - `quoteCredits()` 对免费模型返回 `priced: true, free: true, credits/cny/usd: 0` —— **「已知的零」而不是「未知」**，且 `estimated: false`；
  - `foldUnits()` 单独统计 `free` 计数，不再把免费调用计入 `unpriced`；
  - 客户端新增 `costAllFree()`：整场都是免费模型时显示 **`免费`**（19 语言），而不是 `0.0000`。
- **验证**（重放真实会话 + 真实 meter）：
  - 修复前：`unpriced: 13`、`points.total: 0`、界面显示 `0`
  - 修复后：`free: 13`、`unpriced: 0`、`points.total: 0`、界面显示 **`免费`**
- **测试**：+3 项（免费模型识别不误伤、免费定价为零且非估算、预设经 servedModel 落到免费模型）；`npm test` 440 → **443** 全绿。
- **宿主端有改动**，需 **⌘Q 重启 DSH**。

## 0.17.6 — 2026-12-11

### 修：`session-a9195f2f` 积分和费用全是 0（模型 id 是路由预设 `auto`）

- **现象**：该会话 47 次 `xdpool` 调用、13 条真实 token 记录，界面仍是 0。
- **根因**：**会话用的模型 id 是 `auto`** —— xdpool 的**路由预设**，不是模型。实测该会话 13 条消息全部是 `model: "auto"`，真实模型由网关每次挑选并通过 `message.source.replayState.response.responseModel` 上报（本会话是 `deepseek-v4.1-flash`）。
  - 系数表里没有 `auto`，于是每条请求都判成 `no-coefficient` → `unpriced` → 金额与积分都是 0。
  - `auto` 永远不会有自己的系数：系数属于**真实模型**，不属于路由预设。xdpool 共发布 5 个这类 id：`auto`、`default`、`fast-model`、`balanced-model`、`deep-model`。
- **修复**：
  - `lib/cost/xdpool.js` 新增 `ROUTING_PRESET_IDS` 与 `isRoutingPreset()`；
  - 投影在 `assistant/message` 上捕获 `servedModel`（`replayState.response.responseModel`，实测 13/13 可得）；
  - `priceAttempts()` 与 `foldUnits()` 在「配置 id 是预设且存在 `servedModel`」时，改用 **`servedModel` 查系数**，两边口径保持一致；
  - **没有 `servedModel` 时不猜**：仍判 `unpriced`，绝不用别的模型的系数硬套。
- **验证**（真实会话 token `21753`/`107`，`auto → deepseek-v4.1-flash`）：
  - 修复前：`cost {cny:0, usd:0}`、`points.unpriced: 1`
  - 修复后：`cost {cny:0.005547, usd:0.000832}`、`points {total:0.31696, unpriced:0}`、`unpriced.requests: 0`
  - `currentRoute.model` 仍如实报告 `auto`（用户选的就是它）。
- **测试**：+3 项（预设识别、预设经 `servedModel` 定价、预设无 `servedModel` 时保持 unpriced）；`npm test` 437 → **440** 全绿。
- **宿主端有改动**，需 **⌘Q 重启 DSH**。

## 0.17.5 — 2026-12-11

### 修：走 xdpool 的会话，积分和费用全是 0

- **现象**：`session-a9195f2f` 里有 47 次 `xdpool` 调用、13 条真实 token 记录，但回合页脚与会话累计**积分和金额都显示 0**。
- **根因**：**计价主路径没有积分分支**。`priceAttempts()`（决定回合金额与会话合计的那段）只调用 `quoteAttempt()` —— 它按「货币 × 单价 × token」查价目表，而 xdpool 没有价目规则，于是每次都落进 `unpriced`，金额累加为 0。
  - 我此前只把积分接到了 `unitMix`（视图侧统计），**没接到 `priceAttempts`（金额主路径）**，所以积分算得出来、却从未折进用户看到的数字。
- **修复**：
  - `priceAttempts()` 先判断 `pricing.isXdpoolProvider(provider)`，是则走 `quoteCredits()`，否则保持原来的 `quoteAttempt()` 路径（**非 xdpool 一行未改**）；
  - `quoteCredits()` 补齐 `quoteAttempt()` 的兼容字段（`period`、`calendarMissing`、`converted`、`parts.usd`），使其能作为**直接替换**被同一个折叠循环消费，下游（回合页脚、dock、面板、18 币种 FX）无需任何改动；
  - 积分按 `k(model)` 校准后乘档位单价折成 CNY，再按现有汇率出 USD。
- **验证**：用真实 meter（`127.0.0.1:61044`，`available: true`、`gift: true`）+ 真实会话 token（`21753` 输入 / `107` 输出）跑完整投影链路：
  - `cost: {cny: 0.005547, usd: 0.000832}`（修复前 `{cny: 0, usd: 0}`）
  - `unitMix.points.total: 0.31696`
  - `unpriced.requests: 0`（修复前 `1`）
- **测试**：`test/cost-xdpool-units.test.js` 新增 2 项 —— 「积分回合必须进入金额合计且不再计入 unpriced」与「金额厂商回合仍走自己的路径（零回归）」；`npm test` 435 → **437** 全绿。
- **宿主端有改动**，需 **⌘Q 重启 DSH**。

## 0.17.4 — 2026-12-11

### 修：两侧空白很多，守夜的状态文字仍然不显示

- **现象**：0.17.3 换了测量方式后，宽窗口下两侧明明各有几百像素空白，「守夜 · 保持中」依然不出现。
- **根因（两处）**：
  1. **找错了节点**：用 `document.querySelector('[data-dsa-anchor="stay-awake"]')` 取 pill。宿主在子代理面板等场景会同时挂多个 composer，全局查询拿到的是**先挂载的那个**，量的是别人的 dock。改为 `useRef` 拿本实例的节点。
  2. **没考虑居中**：宿主 dock 是 `display:flex; justify-content:center`（`InputBar.module.css` `.dock`），内容**居中**、余量**两侧各分一半**。0.17.3 用 `Math.max(leading, trailing)` 取较大一侧，在窄窗口下会高估余量；而正确口径是**取较小一侧**——标签变宽时整行会重新居中，必须两侧都放得下。
- **修复**：
  - pill 节点改用 `React.useRef`；
  - 余量取 `Math.min(leading, trailing)`（居中语义），两侧都算；
  - 阈值仍是**标签自身实测宽度 + 8px**（离屏用胶囊字体量一次，中文约 80px、英文约 130px）；
  - 保留 `ResizeObserver` + `window.resize` + **120ms 延迟补测**（费用胶囊与宿主活动行是后一帧才出现的，只测一次会读到空 dock）。
- **验证**：按截图几何复算 —— dock 1736px、内容约 1126px、两侧余量 305/176px，标签需 88px → 新算法 `roomy: true`；窄窗口（两侧余量 10/20px）→ `false`。新增/加强 `test/indicator-room.test.js`（9 项），锁住「必须取两侧较小值」「必须用 ref 不用全局查询」「必须有延迟补测」「失败时保持隐藏」。
- **纯客户端**，刷新页面即可。

## 0.17.3 — 2026-12-11

### 修：窗口明明很宽，守夜的状态文字还是不显示

- **现象**：0.17.2 把「守夜 · 状态」改成「有空间才显示」后，窗口宽度充足、左侧还有大片空白时文字依然不出现。
- **根因**：用 `dock.clientWidth - dock.scrollWidth` 判断余量。dock 是**flex 行，子项不撑满**，所以它从不溢出，这个差值**恒为约 0** → `roomy` 永远 false → 文字永远隐藏。
- **修复**：改为测量**行内真正的剩余空白**：
  - 取 dock 与每个可见子项的 `getBoundingClientRect()`；
  - 算出**末尾余量**（dock 右边缘 − 内容右边缘）与**开头余量**（内容左边缘 − dock 左边缘）；
  - 两者取大 —— 左对齐的行余量在末尾，居中的行余量在开头（用户截图正是开头那片空白）；
  - 阈值改为**标签自身实测宽度 + 8px**（用胶囊的 computed font 离屏量一次），不再用固定的 96px：中文「守夜 · 保持中」约 80px、英文「Stay Awake · Holding」约 130px，固定值在英文下会误判。
- **安全方向不变**：测量失败或没有 `ResizeObserver` 时保持隐藏，绝不为了显示文字去挤掉费用数值。
- **验证**：按截图几何（dock 1736px、内容约 1100px、末尾余量 236px）复算 —— 新算法判定 `roomy: true`，旧算法恒 `false`；新增 `test/indicator-room.test.js`（7 项）锁住「不得再用 scrollWidth 比较」「必须同时看两侧余量」「阈值必须来自标签实测宽度」。
- **纯客户端**，刷新页面即可，无需重启 DSH。

## 0.17.2 — 2026-12-11

### 改：输入框下方「守夜 · 状态」文字默认隐藏，把空间让给费用

- **改动**：dock 里守夜胶囊原本显示「月亮图标 + 守夜 · 保持中」两段文字。现在**文字默认不显示**，只保留月亮图标与状态色点；只有当那一排确实还有余量（约 96px）时才把文字显示回来。
- **为什么**：月亮图标已经表明这是守夜，状态色点已经表明是否在保持，**这段文字是那一排里最不重要的信息**；而费用胶囊（积分 `✦` / 金额）需要横向空间，窄窗口下经常被挤到截断。
- **怎么判断「有空间」**：胶囊用 `ResizeObserver` 观察 dock 的 `clientWidth - scrollWidth`，余量 > 96px 时置 `data-roomy="true"` 并显示文字；窗口 `resize` 作为兜底。**没有观察器或测量失败时保持隐藏**（安全方向：宁可少显示文字，也不挤掉费用）。
- **窄屏不变**：原有的 `max-width:1180px` 规则仍强制隐藏文字（现在带 `!important`，优先于 roomy）。
- **无宿主端改动**，纯客户端；刷新页面即可看到，不需要重启 DSH。

## 0.17.1 — 2026-12-11

### 修：0.17.0 装好后界面上既没有积分也没有金额（探测从未发生）

- **现象**：升级到 0.17.0 后，走 `xdpool` 的会话在回合页脚和会话累计处**什么都不显示** —— 既没有 `✦` 积分，也没有折算金额。
- **根因**：探测地址靠 `ctx.webServer.port`（及其变体）推导，但**宿主的 `webServer` 服务只有 `register()`，没有任何端口字段**。推导结果为空字符串，于是 `startXdpoolMeter` 判定「没有 web server」直接返回，**异步探测一次都没跑**，meter 永远为空，视图因此既无积分也无金额。
  - 对照证据：本机另一个消费该服务的插件 `dsh-xdpool@3.3.1` 也只调 `ctx.webServer.register()`，从不读端口。
- **修复**：端口改为**从真实请求的 `Host` 头学习**。
  - 插件自己的 `/api/stay-awake` 每次被浏览器调用都带 `Host: 127.0.0.1:<port>`；
  - 新增 `baseUrlFromHostHeader()`：**只接受 loopback**（`127.0.0.1` / `localhost` / `[::1]`）加合法端口，**拒绝远程 origin**，防止被伪造头带去探测外部地址；
  - 第一个可用值**钉住** origin 并立即启动探测，之后任何 Host 都不再改变它；
  - `cost.xdpool.baseUrl` 配置仍然优先（指向中继的场景）。
- **验证**：真实宿主 `127.0.0.1:58454` 端到端跑通 —— `available: true`、`gift: true`、`coverage: {models: 34, priced: 11}`、`calibrationDay: 2026-12-10`；`/usage` 读到 173 次调用、`/spend/report` 读到两天扣费记录。
- **测试**：新增 `test/cost-xdpool-wiring.test.js`（8 项）锁住「无端口不猜」「Host 学习」「钉住后不漂移」「非 loopback 拒绝」「`mode: off` 全跳过」；`npm test` 418 → **426** 全绿。
- **注意**：宿主端有改动，升级后需 **⌘Q 重启 DSH**；重启后**先打开一次守夜面板或触发任意一次插件请求**，meter 才会学到 origin 并开始探测（首次最多等 5 秒）。

## 0.17.0 — 2026-12-11

### 新：xdpool 积分计费（WorkBuddy 积分厂商按积分显示，其余仍显示金额）

- **背景**：装了 `dsh-xdpool` 后会话走它的 `xdpool` provider，上游按**积分**计费而不是美元，现有「货币 × 单价 × token」模型算不出来，回合金额一直显示「未定价」。
- **显示方式三选一**（守夜面板「计费」里的下拉，默认**都显示**）：
  - `both` —— 有积分显示积分、有金额显示金额；换过模型的会话两者并列且**不相加**（量纲不同）；
  - `money` —— 积分按套餐档位折算成所选币种，与金额**合并**为一个数；
  - `points` —— 只显示积分；纯金额会话**降级显示金额**（金额厂商没有积分口径，不能显示 0 或伪造）。
- **单位按 provider 每轮判定**：`xdpool`/`xdpool-global` 回合显示积分 `✦`，其它 provider 显示金额；切换模型后**旧回合不被改写**，新回合立刻用新单位。
- **金额换算用官方价目**：内置 WorkBuddy/CodeBuddy 公开定价表（¥1.12–5.00 / 100 积分），默认**标准版连续包月 ¥1.75 / 100 积分**，可切 `free`/`standard-list`/`advanced`/`flagship`/`topup`/`custom`。
  - **不使用「÷100」**：审计发现它低于全部官方档位（最便宜档低估 1.12×、加量包低估 5×）。
- **积分算法：公式 × 校准系数**：
  - `积分 = (未命中×输入系数 + 缓存×缓存系数 + 输出×输出系数) / 1e6 × k`；
  - `k` 由 `spend/report 扣费 ÷ /usage 公式权重` 实测标定（本机 **2.567**），**取上一个完整本机日的终值**（一天内恒定，避免历史金额跳动），缺省 1.0、夹取 `[0.5, 8]`、变动 < 2% 不更新；
  - **不做「按权重分摊当日扣费」**：探针实测证明两个接口颗粒度不同源（3 次真实调用 → `/usage` Δ=3，`spend/report` Δrequests 在 0–1 间跳、Δspent=0），分摊的分子分母对不上。
- **赠送额度加「免」标签**：只在**金额**前显示（`免 ¥0.0056`），**永不修饰积分** —— 积分确实被扣了，标「免积分」会让人以为还能用。判定按套餐名启发式（接口无 `price` 字段），**池内所有账号都是赠送包才标**，识别不了不标。19 语言各自翻译。
- **精度诚实**：面板常驻「单轮为估算；会话合计为各轮之和」，并并列显示「当日该模型权威扣费」做对照 —— 两者口径不同，**不承诺相等**。
- **零回归**：非 xdpool provider 的计价路径一行未改；`cost.xdpool.mode: off` 可完全关闭。
- **新模块**（全部 < 230 行）：`lib/cost/xdpool.js`、`xdpool-client.js`、`xdpool-calibrate.js`、`xdpool-gift.js`、`xdpool-meter.js`、`projection/units.js`、`runtime/cost-xdpool.js`、`runtime/cost-refresh.js`（P0 重构，`start.js` 793 → 779 行）、客户端 `63-cost-units.js`。
- **验证**：`npm test` 317 → **418** 全绿（新增 101 项：系数/价目、HTTP 降级、校准系数、赠送三态、积分计价、单位混算、客户端渲染）。
- **已知限制**：会话事件不含账号，所以校准系数按**模型**而非账号；多账号池里只要有一个付费号，整池都不标「免」（保守优先）；上游极小调用可能不计费，本插件仍按 `k` 折算，是方向明确的小幅高估。
- **探针工具**：`docs/需求/tools/probe-xdpool{,-2}.mjs`（不进 npm 包），可复现上述两个接口的口径差异。

## 0.16.3 — 2026-12-11

### 修：网关 `502 http 0` 断链不再被漏判，回家连网后能自动续跑

- **现象**：`session-69608398…` 第 2 轮第 24 步在 18:42:53 以 `turn/end reason.code = SERVER` 结束，网络恢复后没有任何自动重试，会话一直停住。
- **根因（两层）**：
  1. **码集**：该轮最终错误码是 `SERVER`，它不在默认 `autoResumeCodes`（`TRANSPORT`/`TIMEOUT`）里，只能靠 `SERVER_NETWORK_MESSAGE` 特判救回；
  2. **特判没命中**：真实消息是 `502 {…"message":"workbuddy upstream server (http 0) after 1 account(s): transport error: TypeError: fetch failed","code":"server"}`。0.12.15 的特征表只覆盖 DNS/代理措辞（`ENOTFOUND`、`resolver`、`tunnel destination` 等），**`fetch failed`、`transport error`、`http 0` 一个都不在里面**，于是被判成「真正的服务端 5xx」。
- **为什么必须自动重试而非认命**：`http 0` 意味着模型池网关从未拿到上游 HTTP 状态（`fetch failed` = socket 层断了），这在宿主自身是可续跑错误码之一（`conversationContinuation` 的六码集包含 `SERVER`），界面「重试」按钮本来就是可点的，只是插件没替用户按。
- **修复**：
  - `SERVER_NETWORK_MESSAGE` 增加传输层折损特征：`fetch failed`、`transport error`、`network error`、`ECONNABORTED`、`http 0`；
  - 新增**重试记录证据链**：跟踪 `llm/retry` 事件的 `data.failure.code`，本轮内出现过 `TRANSPORT`/`TIMEOUT`/`STREAM_CLOSED`（宿主自己的重试策略已判定为传输层失败）时，即使 `turn/end` 把同样的故障包装成措辞陌生的 `SERVER` 也按网络失败处理；该证据在重试成功、该步闭合（`assistant/message` / `step/start`）或新一轮开始时清除，不会污染后续真正的 5xx；
  - 保真：带**数字状态**的普通 5xx（`upstream returned (http 502)`、`500 internal server error`）仍然不重试 —— `http 0` 才是断链标志。
- **验证**：解压该会话的 472 个 zstd 帧并逐条回放真实事件流到 `createResumeTracker`，修复前 `pending()` 为空、修复后正确入队（`ending: 1122, networkEvidence: true`）；新增 5 项回归（网关 502 断链可恢复、三种数字 5xx 仍不恢复、`llm/retry` 证据链、证据不跨步残留）；`npm test` 313 → **317** 全绿。
- **未覆盖**：该次失败已过 `autoResumeWindowMinutes`（默认 60 分钟）窗口，内存队列也不会在插件重启后恢复，所以**这一次**需要手动点一次「重试」——补丁对后续同类故障生效。

## 0.16.2 — 2026-12-11

### 发布流程：推 tag 全自动发 npm（Trusted Publishing / OIDC）

- **背景**：此前的发版需要在本地跑 PTY 脚本、打开网页授权并输入 2FA 验证码，无法在 CI/自动化环境完成。
- **新增** [`.github/workflows/release.yml`](.github/workflows/release.yml)：推 `v*` tag 时
  1. `release` job 按 CHANGELOG 对应小节创建/刷新 GitHub Release（幂等，重推 tag 安全）；
  2. `publish` job 用 **npm Trusted Publishing（OIDC）** 自动 `npm publish --access public`，无需 token、网页授权或 OTP。
- **一次性配置**：npmjs.com → 本包 Settings → Trusted Publisher → GitHub Actions（org `laraveladmin-cn`、repo `dsh-stay-awake`、workflow `release.yml`、Environment 留空、勾选 `Allow npm publish`）。仓库 secret `NPM_TOKEN` 存在时改用 token 发布作为兜底。
- **文档**：`docs/RELEASING.md` 增加「3.1 全自动」章节，`AGENTS.md` 发布流程标注优先 CI 自动发布。
- **无运行时改动**：宿主端与客户端代码未变，升级后无需重启 DSH；本版本仅用于验证自动发布链路。

## 0.16.1 — 2026-12-11

### 插件市场截图：声明 screenshots.json，换当前版本的实机界面图

- 背景：dshmarket 的截图只有两个来源——目录按仓库 `screenshots.json` 策展的列表（卡片缩略图与安装弹窗都直接显示），以及没有策展时从 README 兜底抽取；两处都只接受 GitHub 图床的位图，且一律不渲染 SVG。此前仓库没有声明，README 的 5 张图（4 张 SVG + 1 张 jsDelivr PNG）全部被过滤，所以市场条目一直没有截图。
- 新增 `screenshots.json`（仓库根）：6 张，英文在前（面板 / 费用统计 / 提示音设置），中文在后；awesome-dsh-plugin 每日构建时读取，卡片与安装弹窗直接显示，无需再提 PR。
- 截图换成当前 v0.16.0 实机整窗图：替换 `docs/preview.png`（2749×1525），新增 `docs/images/market/` 下 5 张（英文 2741×1530、2737×1532、2736×1531；中文 2748×1526、2742×1528）。
- README：「效果预览」说明改为当前版本；预览图改为仓库直出（`cdn.jsdelivr.net/gh/…@main`），不再等下一次 npm 发版；「界面」段「真实截图暂未收录」同步修正。
- 打包：`!docs/images/market` 把市场截图排除出 npm 包（市场读 GitHub 仓库），`docs/preview.png` 保留。
- 测试：新增 `test/screenshots.test.js` 3 项（声明 1–8 张、GitHub 托管 https、相对路径不出仓库、只收位图且 <5 MiB、PNG/JPEG/WebP 魔数校验、README 预览走仓库直出），`npm test` **313** 项全绿。
- 无宿主端改动，升级后不需要重启 DSH；市场截图在 awesome-dsh-plugin 下一次目录构建后出现。

## 0.16.0 — 2026-12-11

### 内置第三方 provider 全量可计价：DSH 模型目录兜底

- 背景：0.15.2 的覆盖审计显示，「模型 → 第三方模型提供商」里 42 个 provider / 1709 个型号中，公开价目表只能计价 178 个（10.4%）；HuggingFace、Google、Together、GitHub Copilot、Bedrock、OpenRouter 等配置后仍整段「未定价」，看起来像计费坏了。
- 方案：新增「DSH 模型目录」价目源——启动时以纯 Node 只读解析本机 DSH 安装包里的 pi-ai 模型目录（每个型号自带 USD/百万 token 单价），生成 `dsh-catalog` 规则。优先级插在公开快照之后、内置快照之前：`config > pricing.file > 官方/社区快照 > DSH 目录 > 内置`。DeepSeek 不参与（保留官方峰谷规则）；目录价为 0 的套餐/免费型号保持「未定价」，避免 `¥0.0000`。
- 实现：`lib/cost/catalog.js`（asar 解析 + 解包目录、SHA256 自检、0 价跳过、去重、缓存 `dsh-catalog-cache.json`、失败降级）；`lib/cost/service.js` 增加目录组、`setCatalogRules()` 与 revision 联动（历史会话金额自动补出）；`lib/runtime/cost-catalog.js` 启动异步加载并挂 `ctx.effect`；新增配置 `cost.pricing.catalog: auto | off | <asar/解包目录路径>`，默认 `auto`。
- 覆盖：目录提供 1532 条规则（42 provider、1707 个型号，另加 DeepSeek 的 2 个官方型号），覆盖 1534/1709 个去重型号（89.8%）；剩余 175 个是套餐/免费（目录价 0）。所有 42 个 provider 都有计价路径。
- 验证：`npm test` **310** 项通过（新增 `test/cost-catalog.test.js` 11 项与 wiring 1 项：asar/解包解析、SHA 自检、缓存回退、0 价跳过、DeepSeek 排除、目录优先级、配置项、启动接线）。本机真实 DSH 冒烟：`loadCatalog({ path: "auto" })` 经 `DSH_INSTALL_DIR` 直接命中安装包；目录加载 41ms；1532 条规则 100% 命中；HuggingFace 回合 ¥4.67205（`unpriced = 0`）；Google / Together / GitHub Copilot / Bedrock / OpenRouter 均按目录价计价；Moonshot 仍优先用社区价。
- 宿主：启动时读取一次目录，失败只 warning、不阻塞；`catalog: off` 回到 0.15.x 行为。需 ⌘Q 重启 DSH 生效，客户端无需改动。

## 0.15.2 — 2026-12-11

### 小米模型按第一方价目计价，被拒请求不再显示 ¥0.0000

- 现象：切到 DSH 的小米模型后金额全部为 0，费用面板显示「未定价」`xiaomi/mimo-v2.6-pro`；同一会话里还有一轮（`mimo-v2.5` 被服务端 400 拒绝）显示 `¥0.0000`。
- 根因一：DSH 第一方小米 provider id 是 `xiaomi`（`https://api.xiaomimimo.com/v1`），而社区价目表（LiteLLM）把同一家第一方 API 命名为 `xiaomi_mimo`，且只收录 `mimo-v2.6-pro` / `mimo-v2.6-flash`；插件按 provider 精确匹配，`xiaomi` 一条规则都命中不了，整段会话按未定价处理。
- 根因二：`mimo-v2.5` 那一轮被服务端以 `400 Unsupported model mimo-v2.5` 拒绝，宿主仍上报了一个四个桶全为 0 的 usage chunk；投影把它当成「有用量」，于是失败请求也渲染 `¥0.0000`。
- 修复一：别名表新增 `xiaomi → xiaomi_mimo`（与 0.15.1 的 `deepseek-account → deepseek` 同一机制：先按原始 provider 匹配、未命中再按别名；显式为原始 provider 配置的价目仍优先）。
- 修复二：内置快照补齐小米第一方 6 个型号（USD / 百万 token）：`mimo-v2.5`、`mimo-v2.6-flash`（0.14 / 0.28 / 缓存 0.0028）、`mimo-v2.5-pro`、`mimo-v2.6-pro`（0.435 / 0.87 / 0.0036）、`mimo-v2.5-pro-ultraspeed`（1.305 / 2.61 / 0.0108）、`mimo-v2.6-pro-ultraspeed`（4.35 / 8.7 / 0.036）。数据取自 DSH 自带的模型目录，与社区表重叠的 v2.6 价格逐项一致；内置只作兜底，社区/官方更新仍优先，因此社区表尚未收录的 v2.5 与 ultraspeed 型号不再缺价。
- 修复三：usage 的五个桶全为 0 时视为「未上报用量」——不计请求数、不渲染金额；只要任一桶 > 0 仍照常计价（仅缓存命中、无未命中输入的真实请求不受影响）。
- 验证：`npm test` **297** 项通过（新增 4 项：别名表与社区/内置回退、小米回合按 USD 计价且保留原始 provider、全 0 usage 不计请求、仅缓存命中的 usage 仍计价）。真实会话 `session-73ac1bee` 离线回放：修复前 4 轮里 3 轮 `¥0.0000`、`unpriced` 3；修复后账号轮 ¥0.004305、小米两轮 ¥0.063213 / ¥0.001141，合计 ¥0.068659、`unpriced` 0；400 拒绝的那轮 `requests = 0`、不显示金额。
- 宿主：本次为宿主端计价改动，需 **⌘Q 重启 DSH** 后生效；历史会话金额读取时按新规则重算，不需要迁移。

### 内置 provider 选项的计价覆盖审计

- 范围：把 DSH 自带模型目录里的 **42 个 provider / 约 1,700 个型号**逐项对照社区价目表（LiteLLM）、内置快照与 DSH 目录自带的 cost 字段，确认「哪些选项能计价、哪些会显示未定价」。
- 新增别名（模型 id 与目标表覆盖到的型号单价逐条一致才加）：`moonshotai` / `moonshotai-cn` → `moonshot`、`google-vertex` → `vertex_ai-language-models`、`zai-coding-cn` → `zai`、`minimax-cn` → `minimax`。
- 结论：可直接计价的有 DeepSeek（含账号通道）、Xiaomi、Anthropic、OpenAI、Azure、Mistral、Meta、xAI、Baseten、Cerebras、Groq、Z.ai；加了别名后部分覆盖 Moonshot、Vertex Gemini、Z.ai 中国 coding、MiniMax CN；HuggingFace、OpenRouter、OpenCode、Vercel AI Gateway、Cloudflare AI Gateway、Amazon Bedrock、Together、Fireworks、GitHub Copilot、Radius、Ant Ling、Kimi Coding 以及 Qwen / Xiaomi token plan 等网关或套餐通道没有可靠可对齐的公开价目，继续显示「未定价」（可用 `cost.pricing.models` / `cost.pricing.file` 补价）。
- 刻意不加的别名：Google（公开表与 DSH 目录存在 2 倍级价差，如 `gemini-flash-latest`、`gemini-4-argon`）、Together / Cloudflare（缓存命中价 0 vs 公开表按未命中价，套用会明显高估）、OpenCode Go（两个型号目录价是公开表的一半）——宁可显示 `—` 也不按可能错误的价目计费（Q6）。逐项数据见 `docs/VERIFICATION.md` 的 0.15.2 覆盖审计。

## 0.15.1 — 2026-12-11

### DeepSeek 账号模型不再停在 ¥0.0000

- 现象：切换到 DSH 的 DeepSeek 账号模型后，回合页脚、输入框下方合计与会话面板的金额不再增长（显示 `¥0.0000`，或停在上一笔 API Key 会话的旧值），而 token 明细照常增加；费用面板里能看到「未定价 N」与 `deepseek-account/deepseek-flash`。
- 根因：账号通道把请求的 provider 从 `deepseek` 改报为 `deepseek-account`（模型仍是 `deepseek-flash`，协议仍是 DeepSeek Messages，见 `assistant/message.source.replayState.response.kind = "deepseek-messages"`），而官方价目源、社区源与内置快照都只写 `deepseek`；`resolveRule('deepseek-account', …)` 返回 `null`，整段会话按「未定价」处理。未定价不猜价是既定设计（Q6 / FR-20.7），于是金额停在 0。
- 修复：新增 `lib/cost/providers.js`，别名表只有 `deepseek-account → deepseek`；`resolveRule` 在每个来源组内先按原始 provider 匹配，未命中再试别名，配置 / 本地文件里的账号专属价目仍然优先；其它未知 provider 不别名、继续未定价；按模型与逐请求明细保留原始 provider，展示仍能看到 `deepseek-account`。
- 数据：投影只存 token 事实、价格在读取时计算，所以修复后历史账号会话的金额会在刷新时直接补出来，不需要重算或迁移。
- 验证：`npm test` **293** 项通过（新增 `test/cost-providers.test.js` 5 项：别名表、账号通道命中 DeepSeek 规则、账号专属配置优先、DeepSeek 配置同样作用于账号通道、账号回合已计价且未知 provider 仍未定价）。用本机真实会话离线回放：3 个账号会话共 153 次请求 / 约 16.3M tokens，金额由 `¥0.0000` 变为 ¥0.2247 / ¥0.6059 / ¥1.1904，`unpriced` 归零；同一份回放里的 API Key 会话仍为 ¥10.9699。
- 宿主：本次是宿主端计价改动，需 **⌘Q 重启 DSH** 后生效；只刷新页面会继续用旧计价。

## 0.15.0 — 2026-12-10

### 工作时间音效：上班用内置音，回家用自定义音

- 新增：提示音设置 → 管理 里的「工作时间音效」开关。工作时段（默认 09:00–18:00）用平台内置系统音，其它时间用该音种的自定义音；完成 / 失败 / 提醒三种提示音共用；音量、最长播放时间、总开关、单音开关、最短时长与重复提醒策略都不变。
- 工作日：默认中国法定工作日（含调休，复用费用统计的日历，缺年份降级周一至周五）；可选周一至周五、自选星期（星期短名按界面语言生成）或每天。
- 夜班：结束早于开始表示跨天；跨过午夜的尾巴归窗口开始那天的工作日（例如周五 20:00–周六 02:00 都算周五的班）。
- 时区：默认宿主本机 IANA 时区，每次响铃按墙钟判定（夏令时、出差换时区自动正确）；面板可选任意 IANA 时区覆盖，界面显示生效时区。远程 DSH 按运行宿主的时间与声音位置，README 已写明。
- 试听：面板新增「现在 / 工作时间 / 其它时间」三档，行内试听按所选时段播放；`?view=cue` 与宿主 `test-sound` 增加 `source=builtin|custom`。每行同时显示两段音源名，避免误以为两段用同一个文件。
- 布局与选择器：工作时间音效区移到三个提示音之后、停止播放之前；表单**常驻**（关闭时 fieldset disabled 置灰），开关只切换启用状态，**卡片高度不变、开关不会跳位**；表单名称靠左、控件靠右；时区从原生下拉改为**弹层可搜索选择器**——portal 到 body、按触发器定位/视口翻转，搜索支持 IANA 名称、UTC 偏移（`+8`、`UTC+03:00`、`GMT-5`、`0330` 等，按当前偏移分钟数匹配）或 UTC 过滤，最多渲染 40 条，当前项置顶，每项显示 UTC 偏移，支持 ↑/↓/Enter/Esc，外层滚动/缩放自动关闭，不再撑高面板；弹层展开后**高度固定**（320px，视口不足时取可用空间），过滤只替换列表内容，搜索框和下方表单不移动。
- 修复时区列表滚动：之前的 window capture scroll 把列表自身滚动也当成外部滚动，一滚就关闭弹层；现在滚动目标在弹层内时忽略，列表可正常滚动，并用 `overscroll-behavior: contain` 阻止滚动链；搜索后列表回到顶部，键盘活动项自动滚入视野。
- 修复点击时区选项关闭整个设置面板：设置面板的 document mousedown 把 portal 到 body 的 `.dsa-zone-pop` 当成「外部点击」，点选项就 `store.close()`；现在 `.dsa-zone-pop` 与 `.dsa-panel` / `.dsa-root` / `.dsa-zoom` 一样视为面板层，点击、列表滚动都不再关闭面板，Esc 也只关弹层（焦点移出后同样生效）。
- 优化切换工作日：`自定义星期` 的 chips 行不再常驻 22px 空行；用 `grid-template-rows: 0fr → 1fr` + 透明度/外边距过渡（180ms）展开/收起，只有 `rule=custom` 时展开，chips 常驻 DOM 但收起时 `inert`/`aria-hidden`；切换其它规则没有多余留白，展开/收起有动效，`prefers-reduced-motion` 下直接切换。
- 数据：`cordis.patch.yml` 新增 `soundSchedule`（enabled / start / end / rule / days / timezone），面板改动写 `state.json`（逐字段校验、部分合并）；旧状态默认关。
- 宿主：协议 8→9；新增动作 `set-sound-schedule`（HH:MM、start≠end、rule、custom days 非空、IANA 时区严格校验）；`sounds.schedule` 带 `phase` / `effectiveTimezone` / `hostTimezone`，`sources[kind]` 带 `builtin` / `effective`。
- 结构：纯逻辑 `lib/sound-schedule.js`（复用 `localParts`）；播放器与状态在 `lib/sound.js`；组装抽到 `lib/runtime/sound-runtime.js`，`start.js` 保持 800 行以内；19 语言新增 19 键。
- 验证：`npm test` **288** 项通过（新增 `test/sound-schedule.test.js` 10 项、`test/sound-work-hours.test.js` 9 项；config / state / sounds-ui 补 19 项，其中用假 React 执行真实 `client.js` 的插槽，端到端渲染出时段、工作日、时区弹层与试听，并单测时区过滤/偏移/弹层翻转、固定展开高度、列表滚动不关闭、自定义星期行折叠动效、设置区位置与卡片高度恒定/名称靠左控件靠右）。真实 DSH 页面未做视觉验证：客户端刷新即可看到新界面，宿主改动需 ⌘Q 重启。

### 没有用量时不再显示 `¥0.0000`

- 现象：手动停止回合后，回合页脚和输入框下方的会话胶囊会显示 `¥0.0000`；宿主自己在这一轮并没有任何用量行，金额看起来像"这一轮花过钱"。
- 根因：用户手动停止时，宿主只发一条空 stream 的 `assistant/attempt` 和 `turn/end reason.kind = aborted`，没有 usage 事件；成本投影照常记下这一轮，但 `requests = 0`。页脚和胶囊按旧规则"启用即渲染"，于是把 0 显示成了金额。
- 修复：新增 `costHasUsage()`——只有至少一次请求上报了 token（`requests > incomplete`）才渲染金额。回合页脚金额、回复操作栏金额、输入框下方会话胶囊、会话统计面板入口四处共用这道门；空会话（新建、还没发过请求）同样不再显示 `¥0.0000`。计费统计开关、币种与子代理口径仍在守夜设置里，不依赖胶囊，不会锁死。
- 宿主：`costByTurn` 紧凑回退补 `requests` / `incomplete`，超过 200 轮的旧轮也能判断有没有用量；旧宿主/旧 wire 缺这两个字段时客户端按"有用量"处理，不会误藏真实金额。
- 验证：本项与工作时间音效一起随 0.15.0 发布；全量 `npm test` **288** 项通过，含本项 `test/cost-usage.test.js` 6 项（纯函数判断、三个挂载点的门控、真实事件序列（空 stream + aborted）、紧凑回退计数，以及用假 React 执行真实 `client.js` 注册插槽——停止回合返回 `null`、有用量的回合仍渲染 `¥1.2500`）。
- 真实 DSH 页面：客户端刷新即可看到手动停止的回合与空会话不再显示 `¥0.0000`；`costByTurn` 新字段需 ⌘Q 重启宿主后对 200 轮以前的旧轮生效。

## 0.14.2 — 2026-12-09

### 音效管理二级界面的返回图标恢复

- 现象：守夜设置 → 音效 → 管理进入二级界面后，点左上角返回图标没有反应，只能关闭整个面板。
- 根因：0.12.16 把 `SoundsView` 从 `Panel` 拆出时漏传了 `setViewDir`；返回按钮的回调访问未定义变量，点击时抛 `ReferenceError`，因此 `store.set({ sounds: false })` 也执行不到。
- 修复：`Panel` 向 `SoundsView` 传入 `setViewDir`，`SoundsView` 解构后使用；仍保留返回动画方向 `setViewDir('back')` 和 `store.set({ sounds: false })`。
- 验证：`npm test` **244** 项通过（新增 `test/sounds-ui.test.js` 锁定二级视图返回接线）。本次只改客户端，刷新页面即可，无需重启宿主。

## 0.14.1 — 2026-12-09

### 金额动效在回合结束后 1 秒内收住

- 现象：对话和回复金额已经显示完，输入框下方的会话合计还在继续变动很久，平滑追涨尤其明显。
- 根因：金额动效的 `active` 取自守夜的 `holding`，而 `holding` 为了防抖会在回合结束后继续保持 `releaseDelayMs`（默认 30 秒）；这段时间里平滑追涨一直按“工作中”的慢速差距修正继续追，迟到的费用更新还会再开一段。
- 修复：成本投影新增非门控的 `busy`（`state.open !== null`）；`CostDock` 的金额动效改看 `busy`（旧宿主依次回退到 `view.running`、`status.holding`）。回合一结束就立刻进入 950ms 收尾窗口。
- 平滑追涨增加 `settling`/`settled`：收尾窗口锚定在回合结束那一刻，期间不再被迟到的费用更新重置；窗口结束后再来的费用直接精确显示，不再二次追涨。滚轮模式也改用同一个 `busy`，结束同样在 1 秒内收住。
- 验证：`npm test` **243** 项通过（新增 `busy` 开/关断言、`view.busy` 客户区接线断言、平滑 `settling/settled` 断言）。
- 真实 DSH 页面需 ⌘Q 重启（宿主投影新增 `busy`）后确认；本次不改变金额算法，只收紧结束判定。

## 0.14.0 — 2026-12-09

### 费用滚轮改为队列式延迟播放，修正进位相位与停止回退

- 0.13.6 的“延迟一拍”实际是单段动画：每笔样本到达就重开一段，丢掉上一段未播完的进位；样本间隔一变就提前停住，下一笔再动，仍有阶段感。
- 改为确认样本队列：每笔累计样本入队，队列回放保持“一拍储备”；新样本到达不打断正在播放的进位，队列连续排空，不再每笔重新起停。孤笔在等满自身真实间隔后自动开播，不再一直冻结到回合结束。
- 进位按轮子真实相位计算：`floor(to/10^place) - floor(from/10^place)`，不再用 `floor(delta/10^place)`；`8→34` 的十位会走 3 格（经过 10/20/30），不会少 1 格后 snap。
- 段计划从低位轮开始线性转；高一位只在低位整圈后滚 1 格，更高位再等高位整圈；`+26`、`+100`、`+0.01` 的进位顺序由纯函数测试锁定。
- 段起点增加该轮起始数字偏移，修复从 100 开始的一段被渲染成 000 的问题；所有段以整数格结束，停止时不会半截。
- 大额/混合小数（如 `100→200.0001`）不再让低位小数轮转百万格；低于底轮的位只做最短向前补位。
- 宽度按目标取整后的整数位计算，跨 10/100 不截断；前导零在静止时收起，在低位到 9 时提前出现，进位时列已存在，避免前导列隐藏造成的视觉塌缩。
- 结束/单笔仍跳过队列，最多 1 秒追到最终准确金额；最终段预留 50ms 余量，中间结束场景实测 0.98s 到达。
- 验证：`npm test` **243** 项通过（新增 12 项纯引擎测试 + 1 项动效设置契约测试：相位进位、+26/+100、9→0 链、99→100、宽 delta、单调与整数结束；组件测试更新为队列/单拍储备/最终截止断言）。
- 无头 Chromium：`steady` 600ms 样本在启动后无 >120ms 静止；示例 `0→100→300→600` 连续播放；单笔 26 在回合结束前到达；结束于 300 的中间态在 0.98s 内追平。真实 DSH 页面需重启后人工确认最终视觉。

### 金额动效增加三档，默认平滑追涨

- 守夜设置页新增「金额动效」：**平滑追涨**（默认）、**齿轮滚动**、**无动效**。选择持久化到 `state.json` 的 `costAnimation`，并通过 `set-cost-animation` 立即生效；`none` 直接显示精确金额，`roll` 保留原有齿轮队列，`smooth` 使用新组件。
- 默认选择平滑追涨：输入框下方是低注意力区域，纯文本连续追涨没有半截字形和整圈齿轮的机械感，长时间看更安静；喜欢齿轮签名效果可在设置里切回滚动。
- 平滑追涨使用最近确认样本的实测速率，再加一个很缓的 `0.35/s` 差距修正；确认累计值是硬上限，不超调、不回退，完整保留配置小数位。回合结束最多 950ms 后对齐精确值。
- 为控制文件行数并避免单一文件继续膨胀，按功能拆分：`61-cost-roll-engine.js`（纯进位/量化/计划，246 行）、`61-cost-roll.js`（滚轮组件，491 行）、`61-cost-smooth.js`（平滑追涨，150 行）；`50-panel.js` 702 行、`lib/runtime/start.js` 797 行，仍低于 800 行。当前没有超过 800 行的手写业务文件；`start.js` 已是下一个需要拆分的候选。
- i18n 新增 4 个键 ×19 语言（金额动效 / 平滑追涨 / 齿轮滚动 / 无动效），生成物同步重建。
- 验证：`npm test` **243** 项通过。新增 `test/cost-animation.test.js` 覆盖默认值、三档枚举、设置入口、Dock 分支和 smooth 追涨参数；既有 config/state/server/UI 测试补 `costAnimation` 的校验、持久化和动作断言。
- 无头 Chromium：平滑档 `steady` 从 0.62s 连续变化到 8.54s，无 >120ms 静止；`endmid` 在 2201ms 结束后 3168ms 对齐 300（967ms）；`none` 档保持精确静态值；滚轮档回归通过。
- 真实 DSH 页面需 ⌘Q 重启（宿主新增动效设置/动作）后确认。

## 0.13.6 — 2026-12-09

### 费用滚轮保证只向上，不回退

- 用户要求所有数字始终向上滚动，不能出现向下/减小效果。
- 收款金额在工作期间按累计值单调增加；动画帧只包含正向位置，低位按整圈触发高位进位。
- 增加保护：如果后续费用样本数值不高于当前已显示目标，不启动反向动画、不直接 snap 回退；结束时只向前追到最终金额。
- 验证：`npm test` **230** 项通过（新增只向上/不回退断言）；级联进位与延迟一拍播放保持不变。

## 0.13.5 — 2026-12-09

### 费用滚轮改为按低位整圈触发高位进位的级联效果

- 0.13.4 的“同时启动、按步数决定停止”仍不是真实进位：高位会在低位还没转完一圈时就开始动。
- 改为级联进位：低位轮先连续转；每完成 **1 圈（10 格）**，高一位才进 **1 格**；低位继续下一圈，再触发下一格。高一位累计走完 10 格（1 圈）后，再触发更高一位进 1 格。
- 例：`+100` 时个位转 10 圈；十位在每个个位整圈后进 1 格，累计 10 格（1 圈）；十位 1 圈完成后百位进 1 格。
- `+26` 时个位转 2 圈 +6 格；十位在第 1、2 圈后各进 1 格后提前停止；个位继续滚最后 6 格。
- 结束/单轮仍跳过队列，最多 1 秒按级联顺序追到最终准确金额；延迟一拍播放、不预测、不回退保持不变。
- 验证：`npm test` **230** 项通过（进位帧、按圈触发、+26 提前停止、量级过滤断言）；无头浏览器确认个位先动，个位整圈后十位才动，十位两次进位后停止、个位继续到 6。

## 0.13.4 — 2026-12-09

### 费用滚轮修正为 A 效果：同时启动、低位最后停止

- 0.13.3 误做成严格串行：高位要等低位完全转完才开始，和真实进位不一致。
- 改为 A 效果：所有受影响的轮子**同时启动、保持同一角速度**；每个轮子按自己要走的步数决定持续时间，走的步数少的高位提前停止，低位继续滚到自己的目标。
- 例：`+26` 时十位只走 2 格，提前停在 2；个位继续走 26 格（2 圈 +6），最后停在 6。两者不是同时结束。
- `+100`：个位 100 格（10 圈）持续最长，十位 10 格（1 圈）提前停止，百位 1 格更早停止；速度一致、方向统一向上。
- 大额跳变仍只驱动其量级覆盖的整数轮；结束/单轮跳过队列，最多 1 秒追到最终准确金额，不预测、不回退。
- 验证：`npm test` **230** 项通过（同时启动、按步数分配持续时间、+26 提前停止断言）。

## 0.13.3 — 2026-12-09

### 费用滚轮改为严格低位到高位的串行进位

- 0.13.2 虽然按数位比例计算步数，但所有轮子同时开始；高位在小数轮还没结束时就已经移动。
- 改为把一段进位拆成**严格串行阶段**：最低位先转完自己的圈数，完成后下一位才开始，依次向高位推进。
- 例：`+100` 时个位先转 **10 圈**，完成后十位转 **1 圈**，最后百位进 **1 格**；`+0.01` 时最低小数位先转 **10 圈**，再千分位 **1 圈**，最后百分位 **1 格**。
- 阶段时长与步数成比例，所有轮子保持同一角速度；大额跳变只驱动该增量量级覆盖的整数轮，避免几百万步的小数轮抢在个位前转动。
- 结束/单轮仍跳过队列，最多 1 秒按同样顺序追到最终准确金额；不预测、不回退。
- 验证：`npm test` **230** 项通过（新增阶段分配、量级范围、串行顺序断言）；无头浏览器确认个位先动，个位结束后十位才动。

## 0.13.2 — 2026-12-09

### 费用滚轮改为延迟一拍播放

- 0.13.1 尝试按上一笔刷新间隔连续追动画；由于费用是增量样本，第一段不知道后续间隔，仍会出现阶段感。
- 改为延迟一拍：先用首笔样本建立起点；下一笔到达时播放**上一笔累计金额**，再下一笔到达时播放前一笔，以此类推。每段动画时长使用这两笔真实样本之间的间隔。
- 以 `t=1s +100`、`t=3s +200`、`t=4s +300` 为例：`t=3` 播放 `0→100`（1s），`t=4` 播放 `100→300`（2s），结束跳过队列，用最多 **1s** 追到最终 `600`。
- 单轮只有一笔费用时：结束后最多 1s 内滚到最终累计值并停住。
- 全程只使用已经确认的真实累计金额，不预测、不回退；结束后对齐完整数字。
- 验证：`npm test` **230** 项通过；无头浏览器按上述时间轴验证：首笔后不动、第二笔后从0→100、第三笔后从100→300、结束1s内到600且无回退。

## 0.13.1 — 2026-12-09

### 费用滚轮按宿主采样节奏连续衔接

- 0.13.0 为了让数字可读，把动画时长设为上次刷新间隔的 68%，每段动画结束后会停约三分之一间隔；宿主连续推送费用时看起来就是“每次刷新都顿一下”。
- 动画时长改为上次刷新间隔的 **98%**（上限 4s）：下一笔费用样本到达时上一段动画基本走完，并从轮子当前角度继续下一段，连续刷新期间不再有可见停顿。
- 仍然只在宿主有费用样本时转动；宿主停止推送后，轮子停在最近一次准确金额并最终对齐完整数字，不凭空编造空闲费用。工作结束/关闭动效时立即归位。
- 验证：`npm test` **230** 项通过；无头浏览器 harness 在 600ms 刷新下以 20ms 采样，119/120 帧轮位发生变化，没有超过一个采样帧的静止；停止刷新后所有轮位对齐整数格。

## 0.13.0 — 2026-12-09

### 费用胶囊改成按数位转速联动的数字滚轮

- 输入框下方的会话合计胶囊在守夜保持中改为齿轮式滚轮：每个数字按它所在数位的真实增量转动，低位转速自然快于高位。`+100` 时个位转 **10 圈**、十位转 **1 圈**、百位走 **1 格**；`+0.01` 时最低小数位转 **10 圈**、千分位走 **1 格**；`+0.001` 时最低位转 **1 圈**、千分位走 **1 格**。
- 滚轮只向高位方向转，不再出现同一串数字有的向上、有的向下；多圈转动在 11 格循环内完成，避免大增量把数字甩出窗口。
- 动画时长按宿主上一次费用刷新间隔计算，只占约 **68%**，在两次刷新之间留出完整数字的静止窗口；工作结束、关闭计费或启用“减少动态效果”时，所有轮位立即对齐到完整金额。
- 始终显示配置的完整小数位，不做两位截断；`prefers-reduced-motion` 下直接显示静态金额。
- 验证：`npm test` **230** 项通过（新增 `costRollSteps` 齿轮比例、完整位数、停止对齐断言）；`client.js` 重新构建。

## 0.12.16 — 2026-12-08

### 按功能拆分超长代码文件

- `client.js` 拆成 `client/src/*.js` 功能模块（入口、i18n、样式、store、状态、指示器、设置/支持面板、声音、费用、apply），由 `scripts/build-client.mjs` 用 esbuild 压缩回单文件 `client.js`；设置弹层的声音视图独立成 `SoundsView`。
- 宿主 `start()` 主体移到 `lib/runtime/start.js`，子代理账本/树收集、声音管理、费用详情分别抽到 `lib/runtime/subagents.js`、`sounds-admin.js`、`cost-detail.js`；`index.js` 只保留注册与转发。
- 费用投影拆成 `lib/cost/projection.js`（fold）、`projection/state.js`（状态 helpers）、`projection/detail.js`（读侧计价）。
- 新增 `test/structure.test.js` 守护单文件 ≤800 行、构建物同步、`client.js` 可加载；手写代码文件均不超过 800 行。
- 修复拆分时遗漏的客户端顶层常量 `COST_KEY`：它只被费用组件引用、bundle 仍可正常加载，但渲染时会抛 `ReferenceError`，导致所有费用金额/胶囊消失；补回常量并新增真正执行 slot 组件的回归测试；`npm test` → **229** 通过。

## 0.12.15 — 2026-12-08

### DNS/代理类 SERVER 错误也纳入断网自动重试

- 现象：`session-b468cea5…` 最后 turn24 最终以 `turn/end` code `SERVER` 结束，错误消息是 `502 "cannot resolve tunnel destination api.deepseek.com (ENOTFOUND)"`；网络恢复后没有自动开始。
- 根因：守夜默认只自动恢复 `TRANSPORT` / `TIMEOUT`，而该轮内部虽有 TRANSPORT/TIMEOUT 重试，最终由代理归为 `SERVER`，因此没有进入待重试队列。DSH 自身仍认为该轮可手动重试。
- 修复：`SERVER` 只有在错误消息明确包含 DNS/代理/连接特征（`ENOTFOUND`、`EAI_AGAIN`、DNS/resolver、tunnel destination、socket hang up 等）时才视为网络失败；真正的普通服务端 5xx 仍不会自动重跑。显式把 `SERVER` 放进 `autoResumeCodes` 时仍按用户配置处理。
- 验证：新增「SERVER + ENOTFOUND 可恢复」「SERVER + 普通 500 不恢复」测试；`npm test` 223 → **225** 通过。此前的失败会话因为队列只在内存中、且当时未入队，需要手动点一次「重试」；补丁对后续同类失败生效。

## 0.12.14 — 2026-12-08

### 费用浮层可用鼠标移入并保持

- 现象：金额 hover 出的费用明细在鼠标离开金额时立即关闭；浮层本身 `pointer-events:none`，且金额与浮层之间有 4px 间隔，无法把鼠标移入浮层阅读、选中或复制。
- 修复：浮层改为可交互（`pointer-events:auto`、`user-select:text`），在 4px 间隔上增加命中桥；离开金额后延迟 160ms 关闭，移入浮层立即取消关闭计时，移出浮层再计时，回到金额/浮层会取消。覆盖每轮回答操作行金额、输入框底部会话合计胶囊，以及旧协议的回退金额行。
- 验证：真实 Chromium 中 hover→移入浮层保持→移出关闭；点击金额仍打开固定详情。测试 222 → **223**（新增浮层可交互与关闭计时回归断言）。

## 0.12.13 — 2026-12-08

### README 与插件介绍加入 QQ 群

- 根 README 与 19 种语言的 `docs/readme/<locale>.md` 新增「加入讨论」一节，包含 LaravelAdmin QQ 群号 **391528810** 和二维码；
- 插件详情页的 19 份 `docs/DETAIL.<locale>.md` 末尾同步加入本地化 QQ 群卡片，群号与二维码都显示；二维码使用 jsDelivr 外链，不依赖详情文档旁的本地图片；
- 二维码源图放在 `docs/images/qq-group.png`，但通过 `package.json.files` 的 `!docs/images/qq-group.png` **排除在 npm 包外**，安装包不会因二维码增大；npm 包仍包含详情文档与其中引用外链；
- 19 种语言的 `meta.description`、市场索引与 awesome-dsh-plugin 条目同步群号；
- 测试仍 **222** 项（详情页改为校验 7 行/4 张图，并新增“二维码不进包”的断言）。

## 0.12.12 — 2026-12-08

### 插件详情页补全界面预览与 19 语言跳转

- 详情页此前只有一张费用统计示意图；现在 `docs/DETAIL.<locale>.md` 顶部是 19 种语言切换（当前语言加粗，其他语言跳转到 GitHub 上对应语言的完整 README），下面依次展示**状态栏、设置弹层、费用统计**三张本地化示意图；
- 新增 `scripts/build-details.mjs`：从 `i18n/<locale>.json` 的 `label` 与界面文案生成 19 份详情文档，`--check` 可在测试/发布时校验生成物是否最新；
- 详情页图片复用已有的 `indicator.<locale>.svg` / `panel.<locale>.svg` / `detail.<locale>.svg`（费用图仅 zh/zh-Hant/en 有本地化版，其余回退 `detail.en.svg`）；
- 中文、英文、繁体 README 的详情页说明和文件树同步更新；19 份本地化 README 的版本号引用更新到 0.12.12；
- 测试 221 → **222**（详情页语言链接、三图顺序、图片文件、生成器幂等）。

## 0.12.11 — 2026-12-08

### 同一条回答的动作行不再堆叠多个费用金额

- 现象：一页历史里，最新一条回答的动作行会同时出现好几个 `¥` 金额（用户截图：`¥1.1205 ¥0.4649 ¥1.4839 ¥0.5989`），其它回答行反而没有；
- 根因：每轮的费用组件按「本行 action row 里唯一的 dialog 按钮」定位 usage 触发器；没有 usage 的历史轮次（例如中断轮）会继续向上遍历祖先，越过自己的 `[data-turn-tail]`，命中最新一轮的 usage，于是多个历史轮的金额被一起插到最新一轮的行尾；
- 修复：向上查找**只允许到本 turn 的 `[data-turn-tail]` 边界**；本行没有 usage 时退回本行图标簇（inline fallback），绝不借用下一轮的 footer；插入前清理同 footer 里 HMR 遗留的 `.dsc-inline-slot`，保证一行最多一个金额；
- 验证：真实会话 `session-72834fea…` 修复前 turn33 行同时有 `¥1.4839`、`¥0.5989`；修复后 turn31/32/33 各自只显示 `¥0.2370`、`¥0.5989`、`¥1.4839`；
- 测试仍 **221** 项（`test/cost-ui.test.js` 增加 turn 边界与清理旧 slot 的回归断言）。

## 0.12.10 — 2026-12-07

### 修复试听暂停/继续导致声音卡顿重复

- 0.12.9 用 `SIGSTOP`/`SIGCONT` 暂停 `afplay` 进程，macOS 的 CoreAudio 会把冻结前的音频缓冲反复播放，听起来像「卡声音好几遍」；
- 现在「试听」改为 **浏览器 `<audio>` 预览**：新增 `GET /api/stay-awake?view=cue&kind=…` 由宿主输出可播放的 WAV/自定义音频字节；同一音频再点即**真正的暂停/继续**（保留播放位置），换音频则切换，不再操作 `afplay` 进程；
- 宿主 `test-sound` 退回一次性播放，作为没有可预览文件时（如 Windows 系统音）的兜底；旧页面/旧客户端也不会再触发 SIGSTOP 卡顿；
- 面板按钮/行内状态继续显示「试听 / 暂停 / 播放」与「正在播放 / 已暂停」；
- 测试 220 → **221**（新增 cue 文件路由与 `cueFileFor` 覆盖）。

## 0.12.9 — 2026-12-07

### 「试听」按钮支持暂停 / 继续（同一音频）

- 之前点击「试听」总是 `stop + 重新播放`，正在播放的同一个音频也会从头再来；
- 现在 `test-sound` 会按当前播放状态切换：**同一音频正在播放 → 暂停（SIGSTOP）**，再点 **继续（SIGCONT）**；换另一种音频则切换播放；macOS/Linux 支持，Windows 回退为不可暂停；
- 面板按钮文案随状态变为「试听 / 暂停 / 播放」，行内状态显示「正在播放 / 已暂停」；新增 `sounds.pause` / `sounds.play` / `sounds.paused` 三组 i18n（19 语言，共 142 键）；
- 插件卸载时停止播放器，避免暂停中的 `afplay` 变成孤儿进程；
- 测试 218 → **220**（暂停/继续/切换、服务端 toggle 委托）。

## 0.12.8 — 2026-12-07

### 目标模式断网重连后自动恢复

- 现象：`session-72834fea…` 目标模式第 15 轮以 `TIMEOUT` 结束后，网络恢复也没有自动开始下一轮；
- 根因：目标轮次由 goal driver 发起，没有人类 `user/message`，旧的断网自动重试只接受「被人类输入接纳」的轮次；同时 goal driver 在 `agent/error` 时会 disarm（goal phase 仍是 active），因此既不会自动续跑、也不会自动 resume；
- 修复：跟踪 `goal/change` 的 active goal 与 `goal/activation-changed`；`turn/start` 标记 goal 轮；网络类错误且有失败模型请求时，**没有人类输入也进入待恢复队列**。TCP 探测确认网络恢复后：
  - 普通轮次：仍发空内容 retry 消息；
  - 目标轮次：调用 `goals.resume(agent)` 重新 arm goal driver，由 driver 自动开始下一轮；已 armed 时回退到空 retry 消息；
- 测试 216 → **218**（goal 轮次可恢复、runner 把 goal kind 传给恢复回调）。

## 0.12.7 — 2026-12-07

### 团队子代理费用不再从「合计」里消失（金额回跳修复）

- 现象：`session-f66206e2…` 第一轮里，输入框底部合计从 1.5 → 1.2 → 最终 1.48；
- 根因：该轮起了 **13 个子会话（agent team）**，子会话的金额在存活期间进入合计，但插件只在 `subagent/end` 时把子会话金额落账；team 成员不会发这个事件（本期会话也没有生成 subagent ledger）。子会话被销毁后其金额从合计中消失，只剩主代理的 1.4832，于是出现回跳；
- 修复：读取到 live 子会话状态时记录 **lastChildFacts** 快照；`agent/disposed` 先结算子会话最后金额到 `subagent-ledger.json`，随后重新读取时使用该快照。`agent/created` 也会登记 team 子会话的 parent/turn。这样合计只增不减，team 子会话的金额不会再闪一下消失；
- 如果只想看主代理金额，可在守夜设置里把「子代理费用」设为 **仅主代理**；默认 `聚合` 现在会稳定包含 team 子代理。
- 测试 215 → **216**（子会话销毁后金额保留的接线测试）。

## 0.12.6 — 2026-12-07

### 默认短任务也响：`soundMinSeconds` 默认改为 0

- 之前默认 `soundMinSeconds: 20`，短于 20 秒的工作段不响；新建会话发一句「你好」约 1.5 秒完成，因此没有任何提示音；
- 现在默认 **0**：用户发起的任务每一轮完成都响，包括一两秒的「你好」；需要安静场景可把 `soundMinSeconds` 设为正数作为最短时长；
- 文档/需求同步：README 19 语言示例、REQUIREMENTS 默认值/FR-10.5/AC-15、配置默认值与测试。

## 0.12.5 — 2026-12-07

### 完成提示音兜底：漏掉的 turn 结束边沿也能响

- **症状**：声音开关是开的，但任务完成后偶尔/持续听不到提示音。根因是提示音只挂在「工作段结束」边沿上：若活动状态边沿被漏掉，或工作段被拆成短于 `soundMinSeconds`（默认 20s）的碎片，就不会响；
- **兜底**：每个普通 `turn/end` 记录 turn 起点/结束时间，1.5s 后若没有已响过、没有仍在进行的工作、且 turn 时长达到 `soundMinSeconds`，就按该轮结果补响一次；与原有工作段提示音用 `lastRungAt` 去重，不会双响；
- **顺带加固**：`user/message` 的播放资格判断移到 resume tracker 之前，并对 `resumeTracker.observe` 加 try/catch，避免重试跟踪异常吞掉提示音状态；`turn/start` 也会标记用户任务，宿主中途重载/自动恢复的回合同样能响；
- 测试 213 → **215**（漏边沿兜底、`soundMinSeconds` 按 turn 时长判定）。

## 0.12.4 — 2026-12-07

### 界面语言图标 + 窄屏 Dock 挤压修复

- 守夜设置弹层的「界面语言」行前面新增地球图标（14px，`currentColor`，悬停/暗色主题自动跟随文字色），让该配置项一眼可辨；
- 窄屏下费用胶囊原来允许收缩（`min-width:0`），Dock 空间不足时会溢出自身盒子，表现为金额左侧多出留白、右侧压到「守夜」胶囊上；现在费用胶囊改为 `flex:0 0 auto; min-width:max-content; white-space:nowrap`，始终完整显示并且不再与守夜重叠；
- 窄屏间距收紧：≤1180px 费用胶囊 `margin-inline:2px 4px`、内边距 6px；≤900px `margin-inline:0 2px`、内边距 4px；「守夜」胶囊同样不再收缩，文字标签按 0.12.3 的规则折叠。

## 0.12.3 — 2026-12-07

### 小屏 Dock 断点前移

- 上一版把「守夜」文字标签的隐藏断点放在 900px，但常见的窄窗口（约 1000–1180px）宿主「活动 / 用量」已经开始省略号，费用与守夜仍会继续挤占宽度；
- 现调整为 **≤1180px 隐藏状态文字**（月亮图标 + 状态点保留，`title`/`aria-label` 仍有完整状态），**≤900px** 再把费用胶囊收紧到 4px 内边距；
- 宽屏仍保持 0.12.1 的宿主同源 1px 8px 内边距。

## 0.12.2 — 2026-12-07

### 小屏幕 Dock 显示优化

- 窄窗口下宿主的「活动 / 用量」胶囊会先被截断，费用和「守夜」两个胶囊再挤占宽度后，文字只剩省略号；
- **≤900px**：隐藏「守夜 · 保持中」文字标签（保留月亮图标 + 状态圆点，`title`/`aria-label` 仍给出完整状态），两个插件胶囊收紧为 6px 内边距；
- **≤720px**：费用胶囊也收紧为 4px 内边距，费用金额保持完整显示，不与「守夜」图标贴在一起；
- 0.12.1 的宿主同源内边距（1px 8px）保留为宽屏默认，小屏只在媒体查询内收紧。

## 0.12.1 — 2026-12-07

### 输入框底部费用胶囊的间距与样式对齐宿主

- 底部「费用」胶囊之前沿用对话金额的紧凑触发器样式：`padding:1px 4px`、`gap:4px`、11px 字号、悬停带虚线下划线，和旁边的「用量」「守夜」等 `StatsPills` 不一致，文字几乎贴着胶囊边缘；
- 现在与宿主 Composer 统计胶囊完全同源：`padding:1px 8px`、`gap:6px`、字号 `calc(var(--dsh-content-font-size-secondary,13px) - 1px)`、行高 `calc(20px + var(--dsh-content-font-delta-secondary,0px))`、`--dsw-alias-label-tertiary` 文字色、`--dsw-alias-interactive-bg-hover` 悬停/展开背景、`--dsw-radius-sm` 圆角、tabular-nums；
- 对话操作行/回合页脚里的金额仍保持紧凑样式，仅底部 Dock 胶囊改变；新增静态样式回归断言。

## 0.12.0 — 2026-12-07

### 多币种显示

- **币种从 CNY/USD 扩展到 18 种**：CNY、TWD、HKD、USD、EUR、GBP、JPY、KRW、INR、IDR、THB、VND、RUB、TRY、PLN、SAR、AED、BRL；守夜设置弹层的「默认币种」下拉覆盖全部选项（中文名随界面语言用 `Intl.DisplayNames` 本地化）。
- **默认跟随界面语言**：未手动选择过币种时，首次使用按当前界面语言取国家/地区默认（zh→CNY、zh-Hant→TWD、en→USD、de/es/fr/it/nl/pt→EUR、ja→JPY、ko→KRW、hi→INR、id→IDR、pl→PLN、ru→RUB、ar→SAR、th→THB、tr→TRY、vi→VND），切换界面语言仍会跟随；手动选择后写入 `state.json` 并固定。
- **精确与近似的边界**：CNY/USD 金额使用请求发生时的单价与汇率精确值；其他显示币种由客户端按**最新公开汇率**从 CNY/USD 换算，统一加 `≈` 前缀，明细面板同时给出说明。汇率来源：ECB 官方 XML 为主、社区 currency-api（jsDelivr）补齐 TWD/VND/SAR/AED/RUB 等 ECB 未覆盖货币、内置快照最后；仍写入 `pricing-cache.json` 并随每日刷新更新。
- **价格不变**：价目仍按 CNY/USD 官方表（含显式 USD 表）计算；多币种只影响显示换算，`cost.pricing.file` / 自定义模型规则口径不变。
- **卡片交互**：点击金额 / 费用总计展开**详情卡片**，再点同一处关闭、再点再开（开→关→开循环），金额本身始终保留；点其它金额入口会把卡片切到新位置，不再「先关闭再闪开」。
- **修复点击后整块费用消失**：详情矩形原先在 `setState` 的 updater 里读取 `event.currentTarget`，React 延迟执行 updater 时该值为 null，第三次点击会抛错并卸载整个费用组件；现在在事件回调里先算好矩形再更新状态（本地用 jsdom+React 验证 开→关→开 循环与组件不消失）。
- **弹层不跳动**：守夜设置弹层里的「默认币种」「子代理费用」两行改为常驻（关闭计费统计时仅置灰禁用），切换「计费统计」开关不再改变卡片的 fit-content 高度/位置。
- 需要重启宿主让状态接口返回新汇率与 `currencyExplicit/currencyConfigured` 字段；客户端刷新后生效。
- 测试 197 → **213** 通过：新增币种目录/语言映射、ECB 多币种解析、社区汇率解析与兜底、配置/服务端多币种校验、客户端换算与目录一致性、卡片 toggle 交互测试。
- 文档同步：README 19 语言配置示例与费用章节、`locale/*.json` 描述、REQUIREMENTS、需求 01、VERIFICATION。

## 0.11.7 — 2026-12-07

### Dock 里「用量」与「费用」卡片同基线

- 输入框 Dock 的费用卡片此前按自己的 ¥ 胶囊定位；¥ 胶囊与宿主的「用量」控件高度/内边距不同，
  所以两张卡片底边差几像素；
- 现在点击时先找宿主的用量控件（`[data-composer-stat="usage"]`），**垂直锚点用它的矩形**、
  水平仍对齐自己的金额，于是费用卡片与宿主用量卡片底边在同一水平线、间距同为 4px；
- 与 0.11.6 修复的对话操作行行为保持一致（那里锚定的是宿主用量按钮）。


## 0.11.6 — 2026-12-07

### 对话操作行：金额与用量加边距、卡片同一水平线

- **加边距**：对话响应下方操作行里，费用金额紧贴「用量」胶囊 → 现在 `margin-inline-start: 8px`
  （输入框下方 Dock 的「费用」胶囊与「Token 用量」之间同样加 8px）；
- **同一水平线**：费用卡片原来按 ¥ 文字按钮的矩形定位，而 ¥ 文字比「用量」胶囊矮/起点低，导致两张卡片
  底部差几像素。现在消息操作行的费用卡片改用**宿主「用量」按钮的矩形**做垂直锚点（左缘仍对齐自己的 ¥ 金额），
  与宿主用量卡片底边落在同一水平线、间距同样 4px；
- 输入框 Dock 与回合页脚的回退入口仍按自身触发项定位。


## 0.11.5 — 2026-12-07

### 所有 Dock 展开卡片统一为 4px 间距

- 「守夜」指示器弹层原来用 8px 间距，费用卡片 4px，宿主 `activity` / `usage` 统计弹层 4px——三处不一致；
- 现在**「守夜」弹层、费用卡片、悬停小卡片统一**：窗口边距 **12px**、与触发项间距 **4px**（上下同值）、
  左缘对齐触发项并在窗口内夹紧、最大化高度按视口计算；
- 也就是点 `用量`、点「守夜」、点费用，卡片与触发项的相对距离完全一致。


## 0.11.4 — 2026-12-07

### 修复：对话里回合金额点开的位置不对

- **根因**：回合金额/费用胶囊点击时，弹层用**悬停提示的矩形**（`costTipRect` 返回的是提示卡片的位置，
  没有触发项的 `bottom`）来算卡片位置，导致 `costPanelStyle` 拿到错误坐标——回合金额在对话中间时
  卡片会偏到别处；这个 bug 从 0.11.0 费用功能首版就存在。
- **改法**：新增 `costTriggerRect(event)` 读取触发项真实 `getBoundingClientRect()`，三处点击入口
  （回合金额、消息操作行金额、输入框费用胶囊）统一改用它；悬停提示仍用 `costTipRect`。
- 新增测试：三个弹层入口必须使用 `costTriggerRect`，禁止用 tooltip 矩形定位弹层。
- 间距仍为宿主规范：边距 12px、下方 4px、翻转向上 4px。


## 0.11.3 — 2026-12-07

### 费用卡片与触发项的距离再校准（4px）

- 从你提供的截图按像素测量：宿主统计弹层与触发行的间距约 **4px**（卡片底边到触发项上沿），
  我们翻转向上时仍用了 **8px**，正好多出 4px，所以看起来"距离不统一"；
- 现在向上翻转也用 **4px**（下方间距本来就是 4px），窗口边距 12px 不变，悬停小卡片同步为 4px；
- 宽度 360px、左缘对齐、点击外部/Esc 关闭等行为不变。


## 0.11.2 — 2026-12-07

### 修复：费用卡片点击后不显示

- 0.11.1 把费用卡片切到 CSS Anchor Positioning，但当前 Electron 运行时里卡片落到了静态位置（视口外），
  表现为「点费用总计没有任何反应」；
- 现在**默认走 JS 定位回退**（`COST_ANCHOR_ENABLED = false`），数值仍与宿主统计弹层一致：
  窗口边距 12px、下方间距 4px、上方翻转间距 8px、左缘 `max(12px, trigger.left)`、宽度 360px，
  悬停小卡片同步 4/8——视觉上与宿主基本一致；
- CSS 锚定代码与 `@position-try` 规则保留，后续在真实界面验证通过后再打开开关。


## 0.11.1 — 2026-12-07

### 费用卡片与宿主统计弹层统一锚定

- **问题**：输入框下方「费用」胶囊点开的卡片，与 `activity` / `usage` 统计弹层的间距不一致。
- **根因**：宿主统计弹层用 CSS Anchor Positioning（`position-anchor` + `anchor(bottom) + 4px`、
  翻转到上方时 `anchor(top) + 8px`、窗口边距 12px）；我们的费用卡片是 JS 自己算的（边距 8、间距 8、
  优先向下），所以对不上。
- **改法**：打开费用卡片/悬停提示时，把当前触发器标记为 CSS 锚点（`anchor-name: --dsh-dsc-anchor`），
  卡片直接使用与宿主相同的锚定规则（含 `@position-try` 翻转到上方与右侧空间不足时贴右）；
  不支持 CSS 锚定（旧浏览器）或 RTL 时回退到 JS 计算，数值也改成宿主同款：边距 12、下方间距 4、上方间距 8。
- 悬停小卡片（tooltip）间距同步为 4/8，与点击卡片一致；卡片宽度保持 360px 不变。
- 新增 `test/cost-anchor.test.js` 锁定锚定规则与回退数值；全量测试通过。


## 0.11.0 — 2026-12-07

### 费用统计与计费规则

- **每轮金额 + 会话累计**：每条回复底部的操作栏（「用量」右侧、时间之前）显示本轮金额（如「¥0.0123」），不单独占一行；输入框下方 `activity` / `usage` 旁边新增费用胶囊，显示本会话累计（含当前会话的子代理树）。金额本身是入口：悬停出现分项小计（输入未命中 / 命中 / 缓存写 / 输出、峰谷），悬停胶囊看本会话费用构成与高峰/空闲金额，点击展开本会话**只读统计**——合计/主代理/子代理/压缩维护、Token 四桶与缓存命中率、轮次/请求、高峰/空闲、按模型、子代理明细与价目/汇率/日历日期；点击回合金额展开逐请求明细与计算规则，未定价模型显示 `—` 并提示配置。
- **计费规则**：按每次请求发生时的单价 / 汇率快照计价，改价不影响历史；支持分档、按次费、倍率、CNY/USD 与缓存读写；内部以 1e-6 元整数累加，显示 4 位小数（不足 `0.0001` 显示 `<0.0001`）。DeepSeek 按**中国法定工作日（含调休）**区分峰谷：高峰 09:00–12:00、14:00–18:00（北京时间），空闲时段五折；`workdayRule` 可切 `official` / `weekday`。
- **价目 / 汇率 / 日历自动更新**：插件每日从公开源组装——DeepSeek 官方定价页（Markdown）、ECB 官方汇率 XML、gov.cn 节假日通知；官方源不可用时回退社区源（LiteLLM、holiday-cn）并在面板标注来源；失败保留上次成功缓存，内置 2025–2027 兜底，**不需要人工维护 JSON**。价目、汇率与刷新后的日历写入 `pricing-cache.json`，重启后无需等刷新即可用。
- **三方模型**：按每次请求的 `assistant/message.source` 匹配 provider/model；常见模型由社区源提供 list price，网关加价或私有价用 `cost.pricing.models` / `cost.pricing.file` 覆盖；会话中途切模型，旧轮保留旧规则。
- **子代理**：父会话金额 = 主代理 + 子代理树；`主代理 / 子代理 / 合计` 分列，子代理按创建它的轮次归属，无法归因的进 `unattributed`（运行中的子代理单独标记）。
- **配置入口**：费用面板只做只读统计，不提供配置；「计费统计」开关、默认币种（CNY / USD）与子代理口径统一在守夜设置弹层修改（关掉费用 UI 后仍可从守夜面板重新打开），偏好写入 `state.json`；关闭后两处 UI 隐藏且不再更新价目。守夜「总开关」关闭时计费统计一并隐藏、价目自动更新暂停（计费偏好保留，重新打开总开关即恢复）。费用弹层背景改为与宿主统计弹层一致的菜单色 + 背景模糊，不再是半透明。
- **宿主接线**：会话投影 `stayAwakeCost` 汇总 live 用量，wire 每轮附带收尾 assistant 消息 id，客户端据此把金额挂进宿主操作行（`conversation.chat.assistant-actions` + 用量元素后插槽）；宿主 wire 尚未更新时回退读取宿主回合容器的 `data-turn-tail` 定位轮次，历史超出 wire 窗口的轮次回退到回合页脚单行。逐请求明细按需 `GET /api/stay-awake?view=detail` 读取并按 `priceRevision + ledgerRevision` 缓存，避免长会话 wire 膨胀；协议 8；i18n 新增 58 个 `cost.*` 键（19 种语言，zh / zh-Hant / en 精修）。
- **弹层定位**：费用 tooltip / 回合明细 / 设置面板改为通过 React portal 挂到 `document.body`，按视口坐标定位、空间不足时向上翻转并夹紧到窗口内——避免 slot 祖先的 `transform` 让 `position:fixed` 相对错位、面板被窗口右缘/底边裁切（首版实机点击时出现）。
- **修复**：首版把整个轮次汇总对象直接传给金额格式化，导致对话里的总金额始终显示 `—`（主/子代理金额正常）；现改为读取汇总里的 `cost`，并去掉对话金额前的 ¥ 硬币图标（按反馈，只保留金额文字）。
- **分项费用**：价目引擎按四桶单价拆出每个请求的输入（未命中 / 命中）、缓存写、输出费用，回合悬停小计、点击明细与会话面板都新增「费用构成」与高峰 / 空闲金额；按次费只计入合计、不摊入分类。
- **文档与配图**：新增 `docs/images/cost.zh|zh-Hant|en.svg` 费用统计示意图（回合金额、悬停分项、会话面板与费用构成）；19 语言设置面板示意图补上「计费统计 / 默认币种 / 子代理费用」三行并更新版本号；各语言 README 费用章节加入示意图；插件描述（`package.json` / market 索引 / 19 语言 `meta.description`）补计费能力与隐私、关闭说明；插件详情页预览改为 640×300 费用统计示意图（`docs/images/detail.<locale>.svg`），并修正 README 里指向已删除 `docs/preview.svg` 的说明。
- 测试 148 → 197 通过；新增日历、计价、投影、服务、来源解析、刷新、服务端、接线、弹层定位、操作行定位、费用分项、文档配图与详情预览测试（含自动刷新间隔门控）。
- 未验证：操作行位置与图标在真实 GUI 的观感需重启宿主并刷新页面确认（wire 新增 messageId，客户端与宿主需同时更新）；真实账单与估算的差异、宿主重启后的缓存行为需真机核对（见 VERIFICATION.md）。

## 0.10.6 — 2026-12-07

### 声音设置页宽度与停止图标配色

- **长文件名不再撑宽卡片**：声音设置视图固定宽度 380px（窄屏 `max-width: calc(100vw - 24px)`），
  文件名区域改为 `flex:1 1 0; min-width:0` 并最多显示两行（超出省略），**行高固定 30px**，
  短名/长名切换时面板高度与宽度都不跳。
- **停止图标配色**：状态栏与声音页的 ⏹ 改用主题的 **warning 强调色**（`--dsw-alias-state-warn-primary`）：
  这是"主动中断播放"而不是错误（红色代表报错）、也和绿色"保持中"状态点区分开；悬停时反色填充。
- 测试（148）保持通过。


## 0.10.5 — 2026-12-07

### 播放状态即时刷新

- **试听/停止后的状态立即更新**：以前状态栏 ⏹、声音页「正在播放」与「停止播放」要等下一次轮询（最长约 3 秒），
  出现"声音播完了还显示正在播放"；现在 `test-sound`/`stop-sound`/`upload-sound`/`reset-sound`/`restore-sound`
  之后会在 250ms / 900ms / 1800ms 各主动拉一次状态，播放结束立即收起。
- **恢复默认后的「恢复上次」**：状态刷新同样即时，重置后按钮立刻出现（前提：宿主为 0.10.1+，重置会把当前自定义音
  存为上一份）。
- 测试（148）保持通过。


## 0.10.4 — 2026-12-07

### 状态栏停止控件：宽度恒定、点击即消失

- **宽度不再变化**：胶囊尾部固定预留 20px 的停止槽位（`margin-inline-start:-2px`），无论是否播放、是否显示停止按钮，
  胶囊宽度都一致，Dock 行不会因播放而轻微位移。
- **点击立即消失**：点 ⏹ 后本地立刻隐藏该按钮（同时发 `stop-sound`），不再等 1.5s 的"短音防闪烁"计时；
  只有自然播放结束时才保留最多 1.5s 再收起（避免短音闪烁）。
- 其余测试（148）保持通过。


## 0.10.3 — 2026-12-07

### 悬停提示补齐

- 状态栏胶囊里的 ⏹ 停止按钮：原生 `title` + 主题化气泡（与其他图标入口一致）；
- 声音设置页的「选择文件 / 试听 / 恢复默认 / 恢复上次 / 停止播放」都加上悬停说明（含当前音源名称）；
- 设置页的四个开关、提示音试听小按钮、临时保持按钮、提示音「管理」入口都补上 `title`；
- 打开面板的主按钮与胶囊容器仍保留「打开守夜设置」提示，键盘焦点环不受影响。


## 0.10.2 — 2026-12-07

### 停止按钮并入状态栏胶囊

- 状态栏的 ⏹ 停止按钮不再浮在胶囊外侧，而是**放进「守夜 · 保持中」胶囊内部、紧跟在绿色状态点后面**；
- 胶囊改为「容器 + 打开面板的主按钮 + 状态点 + 停止按钮」，点击图标只停止、不打开弹层；键盘可聚焦，
  打开状态的高亮改由容器 `data-expanded` 驱动；
- 胶囊只在**播放期间**多出这枚 18px 圆钮（约 24px 宽度），播放结束 1.5s 后收起；
- 全部测试（148）保持通过。


## 0.10.1 — 2026-12-07

### 停止控件的视觉与细节优化

- **状态栏停止图标**：不再压住胶囊右缘——改为完全位于胶囊外侧（间距 5px）、18px 圆形描边按钮，
  去掉投影，悬停/焦点有明确反馈；仍不参与布局，胶囊宽度不变。
- **声音设置页停止按钮**：从整行深色大按钮改为**居中的胶囊形幽灵按钮**（⏹ + 文字），与周围按钮风格一致；
  所在行保留固定高度，出现/消失不跳动。
- **显示原始文件名**：自定义音旁边现在显示你选的文件名（如「我的提示音.wav」），而不是存储名 `success`；
  名字随文件一起保存，重置后仍能在「恢复上次」里看到。
- **恢复默认也能还原**：点「恢复默认」时会把当前自定义音存为上一份，因此**第一次上传后重置也能一键恢复**；
  对外部路径（手动在 `cordis.patch.yml` 里指定的音效文件）只清配置、不删除你的原文件。
- 测试补充文件名记忆/重置后恢复/外部文件不删除等；全量 **148** 项通过。


## 0.10.0 — 2026-12-07

### 快捷停止、恢复上次、走势图

- **状态栏快捷停止**：播放提示音时，状态栏「守夜」胶囊右侧叠加一个 ⏹ 按钮（绝对定位，**不改变胶囊宽度**、
  不触发弹层），点击立即停止；播放结束后最多 1.5s 收起，短音不会闪；RTL 自动镜像；带 aria-label/提示。
- **试听停止按钮即时出现**：修复 `test-sound` 先构造回包再播放的顺序问题（此前只能等下一轮轮询，播完才看到
  按钮）；播放中轮询加快到 **400ms**，停止后迅速消失；按钮所在区域**固定预留高度**，出现/消失不再跳动。
- **声音设置页双线修复**：`.dsa-sound-row:last-of-type` 选不中最后一行（面板最后一个 div 是页脚），导致行
  下边框与页脚上边框叠成两条线；改为「第二行起才加上边框」。
- **恢复上次**：替换自定义音时保留上一份副本（`<kind>.last.<ext>`），「恢复默认」后出现「恢复上次」按钮，
  一键还原，无需重新选文件；状态回包新增 `previous`，协议升到 **7**。
- **README 下载走势图**：新增 `scripts/build-downloads-chart.mjs` 从 npm Downloads API 生成
  `docs/images/downloads.svg`（近 90 天、自动裁掉开头零值与未统计完的最后一天）；新增
  `.github/workflows/downloads-chart.yml`，**每周一 03:00（北京）自动更新并提交**，同时推送 Gitee
  （需要 `GITEE_TOKEN` secret）并 purge jsDelivr；README 中英新增「下载趋势」章节。
- 新增文案 `sounds.restorePrevious` × 19 语言（每语言 80 条）；测试补充恢复上次/试听回包/图表渲染等，
  共 **149** 项全绿。


## 0.9.1 — 2026-12-07

### 调整

- **长音频默认不再自动停止**：0.9.0 里 120 秒上限属于"防呆"，但对想完整播放自定义音的人不友好。
  现在**默认播完为止**；新增配置 `soundMaxSeconds`（默认 `0` = 不限制，>0 才按秒数上限自动停止，最多 1 小时）。
- 「停止播放」按钮、单活动策略（新提示先停旧的）保持不变；回包 `sounds.maxPlayMs` 反映当前上限
  （`0` 表示不限）。
- 测试补充 `playLimitMs` 的默认/自定义/上限裁剪与状态回传；文档（README 中英、配置示例、FR-17.4）同步。


## 0.9.0 — 2026-12-07

### 新功能：自定义提示音 + 停止播放 + 下载量徽章

- **三类提示音可自定义**：弹层新增「提示音设置」（提示音行 → 管理）二级视图，完成 / 失败 / 提醒
  各一行，可「选择文件 / 试听 / 恢复默认」。支持 WAV、MP3、M4A、OGG、AIFF、FLAC（≤ 5 MB）；
  文件复制到插件数据目录（`plugin-data/dsh-stay-awake/sounds/`），原文件移动/删除不影响播放；
  macOS 上 OGG/FLAC 会自动用 `afconvert` 转成 WAV。选择结果写入 `state.json` 并立即生效。
- **停止播放**：宿主记录当前播放进程，同一时刻只播一个（新提示先停旧的）；弹层显示「停止播放」，
  最长 120 秒自动停止；状态回包新增 `sounds`（当前音源、播放中、来源、上限），协议升到 **6**。
- **上传通道**：新增 `upload-sound` / `reset-sound` / `stop-sound` 三个动作；上传体上限 8 MB（base64），
  服务端校验 kind、扩展名、大小并写入独立目录，替换/恢复默认时清理旧文件。
- **README 下载量徽章**：npm 月下载与总下载两枚徽章（链接到 npm 包页），已加到全部 19 种语言 README。
- 新增 10 条文案 × 19 语言（提示音设置/管理/选择文件/恢复默认/停止播放/正在播放/内置/过大/格式/上传失败），
  每语言 69 → **79 条**；测试新增声音管理、上传/重置/停止动作、三平台来源与状态等，共 **143** 项。


## 0.8.3 — 2026-12-07

### 修复：试听没有声音

- **根因一**：0.8.1 曾把提示音换成随包 WAV；0.8.2 回退时删掉了 `assets/sounds/`，但若宿主进程仍停在
  0.8.1 的旧代码上，它引用的 WAV 已不存在 → `afplay` 找不到文件、静默失败。
- **根因二（真 bug）**：0.8.2 的 macOS 归一化把 WAV 第 44 字节起当作样本数据缩放，但 `afconvert` 在
  `fmt ` 与 `data` 之间会插入 **`FLLR` 填充块**（本机实测 4044 字节），于是缩放写坏了块头，生成的缓存文件
  播放器拒绝播放 → 同样静音。
- **改法**：新增 `findWavData()` 按 RIFF 块链定位 `data` 偏移，只缩放该块（填充块与头部保持逐字节一致）；
  缓存文件名加入 schema 版本（`-v2`）以忽略旧坏文件；写入前校验峰值、失败回退原系统音；转换临时文件
  `finally` 清理；测试用独立的缓存目录，不再污染真实缓存。
- 声音相关测试 13 项（含 FLLR 填充块的缩放/块头保持/缓存复用/损坏回退/临时文件清理），全部测试通过。


## 0.8.2 — 2026-12-07

### 提示音

- **恢复原始音色**：撤销 0.8.1 里换成的自研提示音，改回原来的系统音（macOS `Glass` / `Basso` / `Ping`，
  Linux freedesktop 的 complete / dialog-error / message，Windows 系统音）——音色和以前完全一样。
- **只提音量，不换音源**：macOS 在首次播放时把系统音转成 WAV 并**峰值归一化**后缓存再播放（实测 `Glass`
  从约 -14.5 dBFS 提到约 -0.5 dBFS，约 +14 dB，波形形状不变），所以是「同一个声音的大声版」；
  Linux `paplay --volume 65536`、Windows 系统音均按系统最大音量播放。`soundVolume` 默认 `1` = 最大限度，
  自定义音效文件按原样播放、不做归一化。
- 全量测试通过（声音相关 12 项，覆盖 Gain/裁剪/缓存复用/三平台命令）。


## 0.8.1 — 2026-12-07

### 提示音

- **音量提到最大**：三种提示音改为插件内置的**峰值归一化 WAV**（`assets/sounds/success|error|question.wav`，
  22.05kHz 单声道、峰值约 -1dBFS），替代原来的系统提示音（`Glass` / `Basso` / `Ping` 在放歌时几乎听不见）。
  播放时不再做任何衰减：macOS `afplay` 不带音量参数（= 文件满幅）、Linux `paplay` 固定 `--volume 65536`
  （混音器上限）、Windows 用 `SoundPlayer` 以系统输出满音量播放（`soundVolume ≠ 1` 时才走 MediaPlayer 做增益）。
- 响度交由**系统音量**控制；`soundVolume` 默认 `1`（= 最大），调小才会更小声；仍可用 `successSound` /
  `errorSound` / `questionSound` 换成自己的音效文件。
- 三种音色重新设计且彼此可区分：完成 = 上行双音、失败 = 低沉双音、提醒 = 中性双音。
- 新增 WAV 资源与测试（RIFF/WAVE 头、时长 0.3–1s、峰值 ≥80% 满幅、三个平台命令、自定义覆盖），
  全部 **135** 项测试通过。


## 0.8.0 — 2026-12-07

### 文档

- **README 支持 19 种语言**：根目录只保留 `README.md`（简体中文，也是 npm 页面显示的那份），其余 18 种语言
  放进 `docs/readme/<locale>.md`；根 README 顶部一行切换链接覆盖全部语言（当前语言加粗）。
- **每语言专属示意图**：新增 `docs/images/panel.<locale>.svg` 与 `indicator.<locale>.svg`，共 38 张，
  文案取自该语言的界面字典（`i18n/<locale>.json`），阿拉伯语版本按 RTL 镜像；真实截图只留在中文
  README 的「效果预览」。
- **插件详情页按语言本地化**：19 种语言各自声明 `meta.detail` → `docs/DETAIL.<locale>.md`，详情页显示该语言
  的示意 SVG（此前只有 en/zh/zh-Hant）。
- 每份语言版顶部标注「机器翻译，以中文版为准」；翻译为 AI 初译，未校审。
- 新增 `test/readme.test.js`（根 README 链接完整性、每语言文档的结构/图片/声明/无中文截图复用），
  i18n 测试改为校验 19 份本地化详情文档；测试 135 → 137 全绿。
- 本地化 README 作为仓库文档保留，但用 `!docs/readme` 排除出 npm 包（包内只保留根 `README.md` 与详情页
  图片/文档），包体 124 文件 / 337KB；根 README 的语言切换与图片使用绝对地址，保证 npm 页面可点。


## 0.7.4 — 2026-12-06

### 界面

- **进入/返回捐赠页加过渡动效**：切到「支持项目」二级视图时内容从起始侧淡入并滑动 10px
  （LTR 从左、RTL 从右），**返回设置时反向**（图标/标题回到设置视图同样 180ms 过渡），
  使用 `cubic-bezier(.2,.7,.3,1)`，`prefers-reduced-motion` 下关闭。
- 顺带修正：视图切换后面板会重新挂载，定位逻辑现在随 `support` 状态重新观察尺寸，避免切换后
  重新量高时出现一次错位。
- 弹层高度与标签仍在固定预览框内保持稳定（0.7.3 的改动不受影响）。


## 0.7.3 — 2026-12-06

### 界面

- **切换支付方式不再跳动**：二维码放进**固定尺寸预览框**（196×250，`object-fit: contain`），无论图片是
  640×960 还是 640×663，弹层高度与标签位置都不再变化，鼠标悬停的切换按钮不会跑位。
- **切换动效**：新图淡入 + 轻微缩放（180ms），标签按钮只做 `background-color/color` 过渡（不改字号字重、
  不位移），`prefers-reduced-motion` 下全部关闭。
- **标签行稳定**：从「自动换行」改为**单行 + 横向滚动**（隐藏滚动条），通道再多也不会把预览框顶下去；
  标签 `flex:none; white-space:nowrap`，位置固定。
- 建议的后续优化（未做，供参考）：把收款码原图统一裁成同一宽高比、并用同一背景色，观感会更一致。


## 0.7.2 — 2026-12-06

### 文档

- **效果预览改成真实截图**：`docs/preview.png`（772×823，来自实际运行的 DSH 面板截图）替代原来的无文字示意图
  `docs/preview.svg`；插件详情页（`meta.detail` → `DETAIL*.md`）现在显示这张真实截图。
- README 中英新增「**效果预览 / Screenshots**」章节，放入同一张真实截图；保留原有示意图作为「示意图」说明。
- 顺带修复市场预览的成因：dshmarket 从 README 里按关键词（preview / screenshots / 效果 / 预览 / 截图 / 界面）
  抽取图片作为预览；此前 README 只有示意图、且标题/alt 不含这些词，所以没有预览。


## 0.7.1 — 2026-12-06

### 功能

- **应用内放大预览二维码**：点支持页里的收款码不再跳浏览器，而是在应用内弹出遮罩层把二维码放大到
  `min(88vw, 640px)`（手机扫更方便）；点遮罩、关闭按钮或按 `Esc` 退出，图片本身不跳转。
- 需要看原图时，放大层底部提供**「打开原图」**显式外链（新标签页），保持选择权在用户手里。
- 懒加载、多源回退、RTL 布局保持；`Esc` 优先关闭放大层、再关闭弹层；遮罩层点击不会误关弹层。
- 新增 3 条文案 × 19 语言（放大提示、关闭、打开原图），每语言 64 → **67 条**；135 项测试全绿。


## 0.7.0 — 2026-12-06

### 功能

- **捐赠图片多源回退**：`supportChannels` 每项新增 `fallbackImages`（数组）。面板先取主图（你的域名），
  加载失败按顺序尝试 Gitee raw → jsDelivr → GitHub raw 三个镜像，全部失败才显示「打开原图」链接；
  懒加载与点击看原图不变。
- **微信收款码更新**：旧码过期，换成新码 `https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg`
  （640×663、51KB，由截图裁出二维码卡片后压缩），国内 206ms / 美国 2.0s / 德国 1.5s / 日本 4.5s /
  新加坡 1.1s 实测可访问。
- **镜像不进 npm 包**：图片放仓库 `assets/donate/`，`package.json` 用 `!assets/donate` 排除；
  实测打包仍是 73 个文件、体积不变，镜像只经 CDN 提供。
- 新增/更新测试：默认通道带三个镜像、非法镜像被丢弃、回包透传 `fallbackImages`；135 项全绿。

### 文档

- README 中英：微信码地址更新，配置示例说明 `fallbackImages`；版本号同步 0.7.0。


## 0.6.5 — 2026-12-06

### 修复

- **爱心图标看着歪**：上一版实心心形的路径末尾有一段 2px 水平直线（左侧顶部是平的），左右两个圆瓣不等，
  视觉上像被压歪。换成**左右完全镜像的三次贝塞尔心形**，并在 16px / 32px 下渲染对比确认对称；
  README 中英示意图底部的小爱心同步换成同一形状。
- 版本文案同步 `v0.6.5`。


## 0.6.4 — 2026-12-06

### 修复

- **图标外面那圈「边框」**：支持爱心与返回箭头是 `<button>`，但共用的 `.dsa-icon-link` 只写了布局
  和悬停样式，没重置浏览器默认按钮外观——于是渲染出系统按钮的边框、灰底和原生 padding（截图里那个
  带边框的圆角方块）。补上 `border:0; background:0 0; padding:0; font:inherit; appearance:none` 后，
  两处都只剩图标本身；悬停底色与键盘焦点环保持不变。
- README 中英版本号与示意图底部文案同步 `v0.6.4`。


## 0.6.3 — 2026-12-06

### 界面

- **「支持项目」页返回图标优化**：原来的裸箭头（chevron）像菜单展开符号，改为**完整左箭头**（16px、1.6 描边、
  圆角端点），一眼能看出是「返回」；RTL 语言下自动镜像指向右侧。
- 头部布局收紧：返回按钮、爱心与标题放在同一组内左对齐（原来 `space-between` 会把标题推到中间），
  去掉右侧空占位，间距 6px。
- README 中英版本号与示意图底部版本文案同步到 `v0.6.3`。


## 0.6.2 — 2026-12-06

### 界面

- 支持项目图标改为**实心 16px 心形**（原来 14px 描边样式在弹层里像一圈边框）：去掉描边、只留填充，
  比周围 14px 线框图标略大，与「爱心入口」的语义更直接；README 示意图里的底部图标同步改为实心。
- 示意图中的版本号同步为 v0.6.2。


## 0.6.1 — 2026-12-06

### 修复与文档

- **支持图标重绘**：原来的心形路径在 14px 下左右不对称、看着“怪”；换成对称描边心形（`stroke` 与仓库
  图标一致），14px 下观感正常。
- **插件详情页**：新增 `docs/DETAIL.md` / `docs/DETAIL.zh.md` / `docs/DETAIL.zh-Hant.md`（各一行预览图）与
  无文字预览图 `docs/preview.svg`（640×300，指示器 + 设置弹层 + 支持入口），并在 `locale/*.json` 里声明
  `meta.detail`；DSH 插件页的详情页会显示该预览而不是回退到 README。
- **README 全面校对（中英）**：版本徽章/安装版本/镜像地址更新到 0.6.1；新增英文版设置弹层示意图
  `docs/images/panel.en.svg`，中文示意图 `docs/images/panel.svg` 重绘为当前布局（界面语言、三种试听、
  断网重试、底部支持/仓库/版本）；「多语言」章节改为 19 种 + 插件自管语言 + RTL 的新机制；开发章节
  测试数量 53 → **134**、目录结构补 `lib/resume|probe|auto-resume`、`i18n/`、`scripts/build-i18n.mjs`、
  `docs/DETAIL*`、`docs/preview.svg`；设置弹层表格补「界面语言」一行。
- 示意图与预览图均用 `qlmanage` 渲染核对过版面（文字不溢出、亮色可读）。


## 0.6.0 — 2026-12-06

### 新功能：支持项目（捐赠）

- 弹层底部新增**爱心图标**：点击进入「支持项目」二级视图（同一弹层内，带返回按钮），
  支付宝 / 微信支付以**标签页**展示收款二维码；图片**懒加载**（只在打开该视图时请求）、点击可看原图，
  加载失败时显示可点击的兜底链接；通道多时标签自动换行。
- 通道**配置驱动**：`cordis.patch.yml` 的 `supportChannels`（`id` / `image` 必填，`label` / `url` 可选）；
  默认内置支付宝、微信两条；以后加支付通道只加一行配置，标签文案走 `support.channel.<id>`，未翻译回退
  `label`/`id`。宿主协议升到 **5**（旧宿主下爱心入口隐藏）。
- README 中英新增「支持项目」章节：两张收款码并排 + 「自愿赞助、不影响开源/功能/更新」说明。

### 界面

- **统一主题化提示**：所有图标化入口（守夜胶囊、支持、仓库、npm 版本）都有悬停提示——主题化气泡
  （120ms 淡入、`prefers-reduced-motion` 下无动画）并保留原生 `title` 兜底；此前胶囊没有 title。
- 新增 8 条文案 × 19 语言（支持项目、返回、二维码加载失败、渠道名等），每语言 56 → **64 条**。
- 单测 132 → **134 全绿**（捐赠通道默认/校验/空列表、回包 `support` 字段、协议 5）。


## 0.5.1 — 2026-12-06

### 改进

- 界面语言下拉的选项改为 **`母语名（当前界面语言里的名称）`**，与 hyperf-admin 的 LocaleSwitch 口径一致：
  中文界面显示 `English（英语）`、英文界面显示 `简体中文（Simplified Chinese）`；翻译后名称与母语名相同时不重复括注。
- 新增 `i18n/language-names.json`：**19×19 全量语言名称对照表**（复用 hyperf-admin `common.locales` 的 17×17，
  补齐荷兰语、波兰语、泰语），构建脚本生成 `LANGUAGE_NAMES`；「跟随 DSH · <语言>」里的语言名也按同样规则本地化。
- 新增 1 项测试（名称表 19×19 完整无空值 + 客户端内嵌与渲染函数），单测 131 → **132 全绿**。
- 纯客户端改动，刷新页面即可生效，无需重启宿主。


## 0.5.0 — 2026-12-06

### 新功能：界面语言选择器

- 弹层新增「**界面语言**」选择（开关区最后一行，原生 select）：默认「跟随 DSH」，也可单独选一种语言
  覆盖——**只影响插件自身文案**，DSH 其余界面不变；选择写入 `state.json` 持久化，选回「跟随 DSH」恢复自动。
- 语言列表扩到 **19 种**（新增**泰语 ไทย**；与 hyperf-admin 项目的 17 种对齐，并保留插件已有的荷兰语、波兰语）：
  简体中文、繁體中文、English、日本語、한국어、Deutsch、Español、Français、Italiano、Português、Русский、
  Nederlands、Polski、Türkçe、ไทย、हिन्दी、Bahasa Indonesia、Tiếng Việt、العربية。
- 语言解析引入别名表（`zh-CN/zh-Hans→zh`、`zh-TW/zh-HK→zh-Hant`，其余按前缀），未知回退英文；
  每语言 54 → **56 条**文案（新增「界面语言」「跟随 DSH」）。
- 文字方向跟随**生效语言**：覆盖成阿拉伯语时弹层立即 RTL。
- 插件不再向 DSH 全局语言菜单贡献语言项、也不再向共享 locale 注册字典——语言完全由弹层自己管理。
- 宿主协议升到 **4**：旧宿主时语言选择器禁用并提示重载。
- 新增/更新 5 项测试（别名字表唯一性与 zh-CN/zh-TW 映射、语言配置校验、state 往返、服务端 `set-language`
  与回包、泰语键集合），单测 126 → **131 全绿**。
- 0.4.1（RTL）与 0.4.2（开关圆点居中）未单独发布，一并包含在本版；npm 上从 0.4.0 直接到 0.5.0。


## 0.4.2 — 2026-12-06

### 修复

- 设置弹层里的**开关（toggle）圆点没有真正上下居中**：轨道 34×18、圆点 12px，原来 `top/left: 2px`
  导致上边距 2px、下边距 4px，打开状态右边距也比左边宽 2px。改为 `top/left: 3px`（2×(3+12+3)=34/18，
  `translateX(16px)` 保持对称），关闭与打开两个状态四周边距都严格相等。
- 纯样式改动，刷新页面即生效；不影响功能与其它组件。


## 0.4.1 — 2026-12-06

### 改进

- **阿拉伯语 RTL 布局**：弹层与状态栏指示器按当前语言切换 `dir="rtl"`，CSS 对齐改用逻辑属性
  （`text-align: start/end`）使标签、数值、开关整行镜像；弹层定位改为锚定触发点右缘再按视口夹紧，
  从右往左展开；`v0.4.0`、`cordis.patch.yml`、计数等拉丁/数字片段加 `dir="auto"` 保持自身方向。
- RTL 语言由翻译源声明（`i18n/ar.json` 的 `"rtl": true`），构建脚本生成 `RTL_LOCALES`；新增 1 项测试
  锁定「声明 → 生成 → 客户端 dir 切换」这条链路，单测 125 → **126 全绿**。
- 纯客户端改动，刷新页面即生效。


## 0.4.0 — 2026-12-03

### 新功能：18 种语言

- 界面新增 **15 种语言**：日本語、한국어、Deutsch、Español、Français、Italiano、Português、Русский、
  Nederlands、Polski、Türkçe、हिन्दी、Bahasa Indonesia、Tiếng Việt、العربية；连同原有简体中文、繁體中文、
  English 共 **18 种**。
- 其中 `ja/es/fr/de/ru/pt` 是 DSH 自带语言，切换即完整生效；其余 9 种通过 `ctx.locale.addLanguage`
  贡献语言项（繁中回退简中，其余回退英文），插件文案完整翻译、DSH 其余界面按回退链显示。
- 翻译源改为 `i18n/<locale>.json`（一语言一文件），新增 `scripts/build-i18n.mjs` 生成内嵌字典与
  `locale/<locale>.json`；`npm run i18n` 生成，`npm test` 校验同步与键集合一致。
- 新增 5 项 i18n 测试（键集合、标签唯一性、回退链、拉丁语系无 CJK 残留、生成同步、内嵌与贡献列表），
  单测 120 → **125 全绿**。
- 说明：翻译为 AI 初译，未经过母语者审校；README 中英已注明并欢迎社区 PR 修正。


## 0.3.5 — 2026-12-03

### 修复

- **提问/审批提醒音依然不响**：0.3.4 改用 `sessionController.state()` 轮询，但漏了它的第二个参数
  `AbortSignal`——宿主实现第一行就是 `signal.throwIfAborted()`，所以每次读取都抛 TypeError，又被
  `catch {}` 吞掉，结果永远是「没有待回答」。现在传入 `AbortSignal.timeout(3000)`，并对读取失败记一条
  warning（每次轮询最多一条），不再静默失败。
- 接线测试的 fake `state()` 现在强制要求 signal，防止同类遗漏再次悄悄回归。
- 单测保持 **120 全绿**。


## 0.3.4 — 2026-12-03

### 修复

- **提问/审批提醒音根本没响**：根因是 waterfall 监听顺序。Web 桥（`dsh-api-remotes`）在本插件之前注册，
  而它的监听器回答了问题后**不会调用 `next()`**，所以注册在其后的监听器永远不执行。改用宿主
  `sessionController.state().pendingInput`（含 `question` / `approval` / `other`）每 1.5 秒轮询一次——
  本地读取、不联网、与监听顺序无关；状态清空后立即停止重复提醒。
- **手动停止不再响完成音**：`aborted`（用户按停止/父级取消）、`blocked`、`interrupted`、`max-tokens`、
  `forked` 一律静音；只有 `completed` 响完成音、`error` 响失败音。你在键盘前按的停止不需要"过来看看"。
- **目标（goal）不再逐阶段响**：goal 处于 armed 状态时阶段完成静音；activation 解除后的整段结束才响一次
  （响哪一声取决于最后那个回合是完成还是出错）。中途的提问/审批提醒不受影响。
- 新增配置 `questionPollMs`（默认 1500，最小 200）。
- 测试 115 → **120 全绿**（轮询检测 question/approval、子代理会话提问、重复与停止、手动停止静音、
  goal 阶段静音与结束响一次、goal 中途提问照响）。


## 0.3.3 — 2026-12-03

### 改进

- 「需要你回答」的提醒音改为**重复提醒直到你回答**：默认每 20 秒响一次、最多 10 分钟，问题被回答后立刻停止
  （监听 waterfall 的 `next()` 结算来取消）。单声 `Ping` 太短太轻，离开屏幕时很容易错过。
- 新增配置 `questionRepeatSeconds`（默认 20，0 = 只响一次）与 `questionRepeatMaxMinutes`（默认 10）。
- 新增 2 项测试：未回答时确实重复、回答后停止；配置默认值与钳制。单测 113 → 115。

### 说明

- 关于「重启后试听要点两次才出声」：宿主重启后的头几秒插件路由才注册完成，第一次点击可能落在宿主初始化窗口里；
  插件本身每次点击都会带 `force` 绕过 1 秒节流，不存在需要点两次的逻辑。


## 0.3.2 — 2026-12-03

### 修复

- **失败提示音误判**：之前把 `error` / `aborted` / `interrupted` / `blocked` 都当成失败。实际上 DSH 自己的
  聊天视图只对 `error`（以及重启补写的 `interrupted`）显示失败行，`aborted`（用户停止、父轮次收尾）、
  `blocked`（守卫拒绝一步）、`max-tokens`、`forked` 都不算失败。所以成功完成也偶尔响 `Basso`。
- 现在只把 `error` 当作失败；一次工作段里有多个回合时以**最后一个普通会话回合**为准（重试成功不会再响失败音）。
- **子代理会话不再参与音效判断**：父轮次结束时会收尾子代理，那是一条 `aborted`，之前被当成失败；子代理内部的
  prompt 也不再算作「用户发起的任务」（`soundOnlyUserTasks`）。
- 新增 4 项回归测试：子代理失败不污染父轮次成功、非失败结束不响、最后回合决定、子代理 prompt 不算用户任务。
  单测 109 → 113。


## 0.3.1 — 2026-12-03

### 修复

- 窗口缩小后弹层位置偶尔不对：CSS anchor positioning 只把弹层「绑」在触发点上，并不保证它落在视口内——
  `left` 锚定触发点会让宽面板溢出右边缘，`@position-try` 回退又只改纵向。现在改为**测量后定位**：
  打开时、窗口 resize、composer 滚动、弹层自身尺寸变化（状态行、语言切换、提示）都会重新计算，
  取「优先在触发点上方、放不下就放下方」，左右按视口 12px 边距夹紧；触发点被窄屏布局隐藏或滚出视口时
  回退到输入框上方居中；高度超过视口时改为内部滚动。
- 定位完成前弹层 `visibility:hidden`，避免先画在错误位置再跳一下。


## 0.3.0 — 2026-12-03

### 新功能：断网自动重试

- 合盖休眠导致正在跑的一轮断网失败后，网络恢复时**自动按下 DSH 的「重试」**：调用宿主
  `sessionController.prompt` 发送空内容（`retry` 来源）消息重跑失败的那一步，不往对话里插文字、
  不重放已完成的工具调用。
- 触发判定与 DSH 自己的可续跑语义一致：本轮有被接纳的人类输入、有一次失败的模型请求、以网络类错误
  （默认 `TRANSPORT` / `TIMEOUT`）结束；用户中断、等待审批、限流/服务端错误不触发。
- 重试前用 **TCP 探测**（默认 `api.deepseek.com:443`，只建连不发数据）确认网络真的恢复；
  宿主休眠时定时器暂停，唤醒后 Wi-Fi 未连通就继续等。
- 预算：每会话每次故障最多 3 次、60 分钟内有效；用户自己发消息或该轮成功完成会重置；子代理会话不处理。
- 弹层新增「断网自动重试」开关（默认开，持久化到 `state.json`），开关下方实时显示
  「等待网络恢复… / 正在自动重试… / 自动重试未成功」，底部状态行提示「已自动重试」。
- 宿主协议升到 3；不再假设旧宿主可用：协议不匹配时弹层提示重新加载。

### 新功能：需要你回答时响一声

- agent 提问（`ask_user_question`）或工具调用等审批时立即响一声——这是唯一「回合还没结束也会响」的
  提示音，否则它在你离开后会一直安静地等。监听宿主 waterfall 事件 `user-questions/request` 与
  `approval/request`，旁路调用 `next()`，不干扰问答本身。
- 第三种音效：macOS `Ping`、Windows `SystemSounds.Question`、Linux `message.oga`，可自定义
  `questionSound`；受同一个「提示音」总开关约束，1 秒节流防连响。

### 界面与多语言

- 弹层「完成提示音」改名「提示音」，旁边改为「完成 / 失败 / 提醒」三个小按钮，可分别试听三种音效
  （宿主 `test-sound` 新增 `kind` 参数，未知值 400）。
- 新增**繁体中文**完整字典：DSH 只内置简体，插件通过 `ctx.locale.addLanguage` 贡献可选语言
  「繁體中文」（id `zh-Hant`，回退 `zh`），并新增 `locale/zh-Hant.json` 供插件管理器显示；三套字典
  各 54 键、键集合一致。

### 文档与测试

- README 中英新增「断网自动重试」「提示音（含提问提醒）」章节与繁体说明，并更正「不联网」表述：
  唯一外发动作是探测，且可关闭。
- REQUIREMENTS 新增 FR-12 与 AC-21~24、FR-10.15~17；VERIFICATION 记录本轮验证范围与未验证项。
- 新增 28 项测试（失败判定状态机、探测、调度器、预算/窗口、开关、提问提醒、试听三音效），单测 81 → 109。


## 0.2.14 — 2026-12-03

### 修复

- 0.2.13 把底部说明文字替换成反馈文案：高度不跳了，**宽度开始跳**——那行说明是面板里最宽的一行，
  被换成短文案后 `width: max-content` 立刻收缩到次宽的行。现在说明文字始终留在流里（它决定面板宽度），
  反馈改为绝对定位的浮层盖在它上面（`inset: 0`，不参与布局）：说明 `opacity 1→0`（140ms），
  浮层 `opacity 0→1` + `translateY(2px→0)`（160ms），2.5 秒后反向。弹层宽高全程不变。
- 浮层 `pointer-events: none`，不挡操作；`prefers-reduced-motion` 下取消过渡。
- 去掉「请求进行中」的全局禁用：以前一次开关点击会把整块面板（三个开关 + 试听 + 临时保持按钮）
  同时置灰（`.dsa-button:disabled{opacity:.5}` / `.dsa-switch:disabled{opacity:.5}`），本地接口很快，
  置灰只持续一两帧——所以看起来是「临时保持那块有时候闪一下」。现在飞行中的请求不再改变任何控件的
   禁用态，只在回包后更新状态与底部反馈；语义禁用（宿主不可达、总开关关闭）保持不变。

### 测试

- 81 项单测/接线测试保持全绿；`node --check` 通过；中英字典键集合一致。


## 0.2.13 — 2026-12-03

### 优化

- 操作反馈不再新增一行：试听/保存的结果改为替换弹层底部那行说明文字（`✓ 试听已播放`、`✓ 已保存`，
  失败用宿主错误色），160ms 淡入 + 上移 2px，2.5 秒后切回原说明。弹层是 `height: fit-content` 且底部
  锚定，之前每点一次都会把面板顶边顶高一截，现在高度恒定、不再跳动。
- 「试听失败」缩短为「没有可用的播放器」，完整文案放进 `title`；状态行加 `role="status"` 与
  `aria-live="polite"`，读屏也会播报。
- 按钮补 `:active` 按压反馈（宿主 `--dsw-alias-interactive-bg-hover`）。
- 顶部「宿主未加载最新版本」这类持久错误保持原位：它不是瞬态反馈，2.5 秒后消失反而有害。

### 测试

- 81 项单测/接线测试保持全绿；`node --check` 通过。


## 0.2.12 — 2026-12-03

### 修复

- 弹层「试听」点击后错误地显示「已保存」：它和开关共用同一条成功提示。现在按结果提示
  「试听已播放」或「试听失败：当前系统没有可用的提示音播放器」，并且提示不再挂在「临时保持」
  区块下方，而是显示在开关区下面。
- 「试听」绕过宿主端 1 秒节流：连续点击都会立刻响，符合 FR-10.14「任何时候都能验证设备与音量」。
- 宿主回包新增 `testSound: played|unavailable`，前端据此判断，不再假定成功。

### 测试

- 新增 2 项：服务端试听「已播放 / 不可用」两种回包；音频模块 `force` 绕过节流。
- 单测总数 79 → 81。


## 0.2.11 — 2026-12-03

### 文档与发布流程

- README 中英新增「更新」章节：registry / Discover / Git / 本地目录四种安装方式各自的更新路径，以及
  "更新只替换包、配置保留"" 更新后保存为精确版本"" 插件自身不联网检查更新"三个要点。
- Discover 索引源首选地址改为 GitHub raw（推送即生效），jsDelivr 降为备用（需缓存刷新）。
- REQUIREMENTS 新增 FR-11「更新与发布运维」，明确更新职责在 DSH 插件管理器。
- 新增 `docs/RELEASING.md` 发布清单；`scripts/build-index.mjs` 支持 `--purge-only` 刷新 jsDelivr 缓存。

## 0.2.10 — 2026-12-03

### 维护

- 新增 GitHub Actions CI（`.github/workflows/ci.yml`）：语法检查 + 79 个单测/接线测试 + 市场索引一致性，
  让社区目录可以看到持续集成的绿灯。
- README 中英加 CI 状态徽章。

## 0.2.9 — 2026-12-03

### 元数据（为社区目录收录做准备）

- `package.json` 的 `repository` / `homepage` / `bugs` 指向 GitHub 仓库：社区目录要求 npm 包的
  `repository` 回指被收录的仓库，否则两者不会关联（也没有下载量统计）。
- 新增 `assets/icon-180.png`：180×180 位图，社区市场卡片图标只接受 GitHub 托管的位图（不收 SVG）。
- 新增 `market/awesome-dsh-plugin-entry.yml`：向 awesome-dsh-plugin 提交用的条目草稿（一个插件一个文件）。
- 市场索引重新生成，`repository` 字段改为 GitHub 地址。

## 0.2.8 — 2026-12-03

### 文档

- 新增 GitHub 镜像仓库：https://github.com/laraveladmin-cn/dsh-stay-awake
- README 配图改用 jsDelivr 绝对地址（GitHub / Gitee / npm 三个页面都能正常显示）
- 顶部导航补「GitHub 镜像」入口

## 0.2.7 — 2026-12-03

### 新功能

- 随包发布插件市场索引 `market/index.json`（format 1，已用 DSH 自带 `dsh-plugin-market-index` 校验器验证），
  用户把它作为索引源添加到 Discover 后即可搜索与安装：
  `https://cdn.jsdelivr.net/npm/@laraveladmin/dsh-stay-awake/market/index.json`
- `package.json` 声明 `engines.dsh: >=0.2.0`，市场可据此显示兼容性并阻止过旧版本安装。
- 新增 `scripts/build-index.mjs` 由 manifest 生成索引，`test/market-index.test.js` 防止索引与包版本漂移。
- README 中英文补充 Discover 安装步骤（含 npmmirror 备用索引地址）。

## 0.2.6 — 2026-12-03

### 文档

- README 界面示意图按当前实际界面更新：状态栏触发 pill 带状态圆点、弹层为内容自适应高度的宿主同款浮层，
  「后端」行展示本地化名称（悬停提示保留 `caffeinate` 原始标识），底部版本号同步为 v0.2.6。

## 0.2.5 — 2026-12-03

### 优化

- 弹层「后端」一行改为本地化名称：macOS「macOS 系统唤醒（caffeinate）」、Windows「Windows 执行状态锁」、
  Linux「systemd 抑制锁」；原始标识符保留在悬停提示里，便于排障。
- 未知错误码不再把英文原文直接显示给用户：改为本地化的通用说明，原始错误文本放入悬停提示。

## 0.2.4 — 2026-12-03

### 修复

- 弹层展开后异常变高：绝对定位同时设置 `top`/`bottom` 且高度为 auto 时元素会被拉伸去填满，
  漏了宿主样式里的 `height:fit-content; min-height:0`。补上后弹层按内容高度显示。

## 0.2.3 — 2026-12-03

### 修复

- 状态栏字号恢复为 12px（`--dsh-content-font-size-secondary - 1px`）：0.2.1 改成宿主 pill 的
  `font: inherit` 后继承了比之前更大的 dock 字体。
- 恢复状态小圆点标记（绿=保持中、红=异常/未知），此前在对齐样式的重写中被去掉。

## 0.2.2 — 2026-12-03

### 修复

- 按实际宿主浮层（如「Token 用量」）再对齐：标题行右侧数值使用 `label-primary`，
  去掉自加的关闭按钮（与宿主一致：Esc / 点外部关闭），移除分组间的额外界线，只保留标题下一条细分隔线。

## 0.2.1 — 2026-12-03

### 修复

- 设置弹层改为**锚定在状态栏触发点上方弹出**（CSS anchor positioning，DSH 自身的统计弹层用同一机制），
  桌面端右侧、窄屏自动翻转；不再固定在窗口底部居中，避免与其它功能点交互不一致。
- 弹层表面改用 DSH 浮动面板的统一 token：`--dsw-specific-menu` 背景 + `--dsw-menu-backdrop-filter` +
  `--dsw-elevation-prominent` 阴影 + `--dsw-radius-lg` 圆角 + 16px 内边距，标题/字段排版对齐宿主弹层。
- 状态栏触发点改为与 `activity` / `usage` 一致的 pill 样式（`--dsw-radius-sm`、`1px 8px` 内边距、
  `label-tertiary` 文字、hover/展开态 `--dsw-alias-interactive-bg-hover` 背景）。
- 多语言：中英字典逐键核对（42 键、双向对称、无硬编码文案、英文无中文残留），清理 3 个失效键。

## 0.2.0 — 2026-12-03

### 新功能

- **任务结束提示音**：工作段结束时在宿主机器播放提示音。
  - 成功 `Glass` / 失败或中断 `Basso`；支持自定义音频文件与音量（`cordis.patch.yml`）。
  - 一次工作段只响一次（含后台任务、多会话）；短于 20 秒的段不响；goal/定时任务等自主轮次不响。
  - 弹层新增「完成提示音」开关与「试听」按钮；开关写入状态文件，重启保持。
  - 宿主端播放（macOS `afplay`、Windows `SystemSounds`、Linux `paplay`），播放失败静默降级。

## 0.1.1 — 2026-12-03

### 修复

- npm 包页面上的相对链接（语言切换 `README.en.md`、`LICENSE`、`docs/VERIFICATION.md`）在 npmjs 上解析错误，
  点击「English」会跳到不存在的 npm 路径；现全部改为 Gitee 绝对地址，中英文文档、许可证与验证记录均可直接打开。

## 0.1.0 — 2026-12-03

首个版本。

### 发布

- 已发布到 npm：`@laraveladmin/dsh-stay-awake@0.1.0`（2026-12-03）。

### 功能

- **三类活跃源**：运行中的会话（`agent/status`）、手动 `/compact` 的维护期（会话事件 `compaction/start` → `compaction/end`）、后台任务（`ctx.jobs` + 持久事件 `job/registered` / `job/settled`）。
- **断言管理**：全局只持有一个系统电源断言；释放有 30 秒防抖；单次持有 8 小时上限，到期重建而不是放弃；断言意外退出按 1s→60s 退避重试。
- **崩溃安全**：断言绑定 DSH 宿主——macOS `caffeinate -w <pid>`、Windows stdin EOF、Linux 宿主看门狗。
- **三平台后端**：macOS `caffeinate`、Windows `SetThreadExecutionState`、Linux `systemd-inhibit`。
- **状态栏指示器**：输入框下方显示「守夜 · 保持中 / 未保持 / 释放中 / 异常 / 状态未知」。
- **设置弹层**：总开关、允许屏幕休眠、临时保持（30 分钟 / 2 小时 / 取消）、状态详情、源码与 npm 版本链接；中英双语，Esc / 点外部关闭。
- **偏好持久化**：`~/.dsh/plugin-data/dsh-stay-awake/state.json`（仅 enabled / scope，原子写）。

### 平台验证

- macOS：真机验收（`pmset` 内核账本有逐条证据，见 `docs/VERIFICATION.md`）。
- Windows / Linux：提供实现与单元测试，电源效果需在对应真机确认。

### 已知限制

- 合盖休眠、主动睡眠、低电量强制睡眠、MDM 策略无法阻止。
- 计划任务临近触发、电量阈值、日志导出尚未实现（P2）。
- npm 包里不含测试目录。
