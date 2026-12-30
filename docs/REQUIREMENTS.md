# 守夜 · Stay Awake — 需求规格

| 项 | 值 |
|---|---|
| 插件包名 | `@laraveladmin/dsh-stay-awake` |
| 仓库名 | `dsh-stay-awake` |
| 仓库地址 | https://gitee.com/laravel-admin/dsh-stay-awake |
| 显示名 | 守夜 / Stay Awake |
| 版本 | v0.12（第四轮：费用统计 FR-20 完成；0.12.0 增补 18 种显示币种；v0.2 正文保持原样） |
| 日期 | 2026-12-07 |
| 基线 | DeepSeek Harness Desktop（macOS）；历史基线 0.2.2-rc.5，费用统计另依赖会话投影与 usage 事件（附录 A） |
| 状态 | v0.2 的 FR-1 ~ FR-19 已实现；FR-20 随 0.11.0 实现（验证见 VERIFICATION） |
| 变更方式 | 需求变更先改本文件，再动代码 |
| 本版修订 | 并入 FR-20 费用统计与计费规则；0.12.0 起显示币种扩展为 18 种（CNY/USD 精确，其余按最新公开汇率换算并标 ≈，首次跟随界面语言）；详细设计见 [需求 01](https://github.com/laraveladmin-cn/dsh-stay-awake/blob/main/docs/需求/01-费用统计与计费规则.md) |

> 待完成 / 规划中需求见 [需求索引](https://github.com/laraveladmin-cn/dsh-stay-awake/blob/main/docs/需求/README.md)；文档导航见 [文档索引](https://github.com/laraveladmin-cn/dsh-stay-awake/blob/main/docs/README.md)。

---

## 0. 一句话定义

**只在「无人值守但仍需继续的工作」存在时，替用户保持机器不休眠；最后一个工作结束并经过防抖窗口后自动释放。**

---

## 1. 背景

### 1.1 现象

DSH 执行长任务（长构建、训练、下载、批量重构、多轮自主循环）时用户离开，系统按空闲策略休眠：

- 所有进程被挂起，任务实际停在中途；
- 已建立的流式连接断开，模型请求超时/重试；
- `run_in_background` 的后台进程同样被挂起，回来才发现只跑了一半；
- 睡眠期间定时任务不触发（延迟而非丢失），回来一次性补发。

### 1.2 现有方案与缺口

| 方案 | 平台 | 缺口 |
|---|---|---|
| [dsh-dont-sleep](https://github.com/MrQINbili/dsh-dont-sleep) | mac/Win/Linux | 只数「会话 running」；默认连屏幕一起防；无兜底时长；许可证禁止衍生发布 |
| [dsh-mac-keep-awake](https://github.com/wjvalue/dsh-mac-keep-awake) | macOS | 仅 macOS；无后台任务 |
| [dsh-caffeinate](https://dshplugin.online/plugins/lightjunction--dsh-caffeinate) / [dsh-nightowl](https://dshplugin.online/plugins/ihodorchenko--dsh-nightowl) | mac(/Linux) | 无后台任务；无电池策略 |

共同根因：**把「任务」等同于「会话处于 running」**。而 DSH 里至少有三种状态是「会话不 running，但工作仍在继续」：

1. `run_in_background` 的 bash 任务（agent 已 idle，进程还在跑）；
2. 手动 `/compact` 的维护期（`Agent.status` 在此阶段返回 `idle`）；
3. 已排定的定时任务（睡眠会推迟其触发）。

### 1.3 为什么自研而不是装现成

1. 上述三类缺口正好是本插件的主要价值；
2. 默认范围、兜底时长、电池策略需要按自己的使用习惯设定；
3. `dsh-dont-sleep` 自 2026-11-30 起使用「免眠 Non-Derivative License 1.0」，不能发布衍生版本；
4. 需要一份自己可控、可长期维护的实现。

---

## 2. 目标与非目标

### 2.1 目标（可验证）

| ID | 目标 | 验证方式 |
|---|---|---|
| G1 | 会话运行期间，系统不发生空闲休眠 | `pmset -g assertions` 存在断言（macOS） |
| G2 | 后台任务仍在运行时同样保持 | 后台 `sleep 300` + agent idle → 断言仍在 |
| G3 | 最后一个工作结束后自动释放，无需手动操作 | 断言在 `releaseDelayMs + 2s` 内消失 |
| G4 | DSH 崩溃/被 kill 不会把机器永久钉住 | `kill -9` host 后 5s 内断言消失 |
| G5 | macOS 与 Windows 均可工作 | 两平台各跑 §11 验收清单 |

### 2.2 非目标（明确不做）

| ID | 不做 | 原因 |
|---|---|---|
| N1 | 阻止合盖休眠、阻止用户主动睡眠 | 系统/硬件策略，任何用户态手段都做不到 |
| N2 | 修改系统电源计划（`powercfg`、`pmset` 写操作） | 侵入性强、不可逆风险高、需要提权 |
| N3 | 跨机器生效（A 机跑 DSH，B 机不休眠） | 超出插件边界 |
| N4 | 常亮屏工具（阅读/演示场景） | 本插件只解决"别打断任务" |
| N5 | 阻止锁屏 / 阻止屏保 | 与休眠解耦，属安全策略 |
| N6 | 记录或上报任何会话内容 | 隐私（见 NFR-4） |

---

## 3. 设计原则

| ID | 原则 | 含义 |
|---|---|---|
| P1 | **只覆盖"无人值守仍需继续"的工作** | 用户在现场的操作（终端敲命令、正在输入）不是防休眠理由 |
| P2 | **单一断言 + 全量重算** | 全局最多 1 个电源断言；状态由 `recompute()` 全量推导，事件只作"该重算了"的触发器，不做增量加减 |
| P3 | **宁可少钉，不可钉死** | 崩溃安全、兜底时长、失败退避的优先级高于"始终保持" |
| P4 | **静默降级** | 平台不支持、服务缺失、二进制损坏都不允许让 DSH 起不来，最多一条 warning |
| P5 | **零 native 依赖** | 不引入 node-gyp/预编译模块，安装即用 |

---

## 4. 术语

| 术语 | 定义 |
|---|---|
| 工作信号 | 使 `wanted === true` 的任一条件成立 |
| 活跃源 | 产生工作信号的来源：运行中会话 / 维护期会话 / 运行中后台任务 |
| 断言 | 操作系统层面阻止休眠的持有物（caffeinate 子进程、Windows holder 进程、systemd-inhibit 会话） |
| 范围 | `system`（只防系统休眠，允许息屏）或 `display`（连屏幕一起防） |
| 防抖窗口 | 工作信号消失后延迟释放的时间窗，用于避免回合间隙误释放 |
| 工作段 | 从「有工作」到「无工作」的一段连续区间；提示音按工作段触发，一段只响一次 |

---

## 5. 功能需求

### FR-1 激活判定

判定逻辑必须是纯函数，便于注入假数据测试：

```ts
hasWork = runningAgents > 0
       || openMaintenanceSessions > 0
       || (config.includeBackgroundJobs && runningJobs > 0)

wanted = config.enabled && hasWork
```

| 序号 | 活跃源 | 数据来源（已核实存在） | 计入条件 | 优先级 |
|---|---|---|---|---|
| FR-1.1 | 会话运行中 | `ctx.on('agent/status' \| 'agent/created' \| 'agent/disposed')` + `ctx.agents.list()` | `agent.status === 'running'` | P0 |
| FR-1.2 | 维护期（手动 `/compact`） | `ctx.on('session/event')` 里的 `compaction/start` / `compaction/end`（**事件名已核实**） | 括号未闭合 | P0 |
| FR-1.3 | 后台任务 | 内存：`ctx.jobs.events.subscribe({ owners: 'all' })`；冷启动/对账：会话事件 `job/registered` / `job/settled`（**已核实，载荷含 `jobId/owner/kind/status/finishedAt`**） | `status ∈ {running, stopping}` | P0 |
| FR-1.4 | 计划任务临近触发 | `schedule` 服务（待验证 API） | 距下次触发 < N 分钟 | P2 |

**FR-1.5** 事件监听必须带 `{ global: true }`：`agent/*` 是 agent 作用域事件，插件从根上下文加载，不带该选项在未来的加载器布局下可能被 scope 过滤器丢弃。

**FR-1.6** 重算用全量替换而非引用计数：每次 `recompute()` 重新统计当前满足条件的集合，天然幂等，重复事件不会抬高计数。

**FR-1.7** 后台任务的集合无法直接全量列举（`jobs.list()` 不传 caller 只返回 unowned），因此必须用事件维护缓存集合，并以 `ctx.agents.list()` 得到的 sessionId 逐个 `jobs.list(sessionId)` 做对账。

**FR-1.8** 后台任务有两个数据源，职责不同：`ctx.jobs` 事件延迟最低（用于即时反应）；`job/registered` / `job/settled` 是**持久化**会话事件（用于冷启动重建与对账），二者冲突时以持久事件为准。

### FR-2 释放判定

| 序号 | 规则 |
|---|---|
| FR-2.1 | `wanted` 由 true → false 时，启动 `releaseDelayMs` 定时器，不立即释放 |
| FR-2.2 | 定时器到期时**重新计算** `wanted`；仍为 false 才释放（防定时器与事件竞争） |
| FR-2.3 | 定时器期间 `wanted` 恢复 true → 取消定时器，**保持现有断言不重建**（避免无谓的 kill/spawn） |
| FR-2.4 | 释放顺序：POSIX `SIGTERM` → 2s 未退出 → `SIGKILL`；Windows 关闭 holder 的 stdin → 等待退出 → 5s 超时 kill |
| FR-2.5 | 卸载/`dispose` 时立即释放，并清理全部定时器；已进入宽限期的子进程按原定时间自然结算，不提前补杀（避免误杀守规矩的进程） |
| FR-2.6 | `enabled` 由 true → false：**跳过防抖立即释放**——用户明确要关的时候不该再等 30s |
| FR-2.7 | Releasing 期间断言进程意外死亡：既然已经不需要，取消定时器直接进入 Idle，不重试 |
| FR-2.8 | 释放只针对断言子进程；**不得终止任何用户进程**（后台任务、终端、子代理） |

> 需求澄清：用户原话「所有任务执行完后没有新的任务可以不用再停止休眠功能」理解为——**空闲即释放**；`releaseDelayMs` 是释放前的确认窗口，不是"继续钉住"。

### FR-3 平台后端

| 平台 | 后端 | 参数 | 范围映射 | 失败模式 |
|---|---|---|---|---|
| macOS | `/usr/bin/caffeinate` 子进程 | `-i -w <host pid>`；`display` 范围追加 `-d` | `system` → `-i`；`display` → `-d -i` | 二进制缺失/秒退 → 退避重试 |
| Windows | PowerShell holder 进程 | `SetThreadExecutionState(ES_CONTINUOUS \| ES_SYSTEM_REQUIRED [\| ES_DISPLAY_REQUIRED])`，长驻循环，stdin EOF 退出 | 同上 | PowerShell 缺失/策略禁用 → 降级 no-op |
| Linux | `systemd-inhibit` 包裹的**宿主看门狗** | `--what=sleep` / `--what=idle:sleep`，`--mode=block`，运行 `sh -c 'while kill -0 <host pid>; do sleep 2; done'` | 同上 | 无 systemd / 容器内 → 降级 no-op |
| 其它 | 无后端 | — | — | 加载成功，一条 warning，不持有断言 |

**FR-3.1（macOS 关键约束）** `system` 范围**禁止**使用 `-u`：`-u` 会"声明用户活跃"，可能点亮屏幕并短期阻止息屏，与"夜间允许息屏"的目标相反。仅在显式配置 `scope=display` 时可考虑。

**FR-3.2（macOS）** `-s` 仅在 AC 供电时生效，属可选增强；默认不加，避免拔电后行为不一致（P2 可配置）。

**FR-3.3（Windows）** 必须 `windowsHide: true`，避免 PowerShell 黑框闪现；必须 `-NoProfile -NonInteractive`；`SetThreadExecutionState` 是**线程级**状态，holder 线程存活期间才有效。

**FR-3.4（Windows）** 释放时先尝试显式复位（`SetThreadExecutionState(ES_CONTINUOUS)`），再退出；即使复位失败，线程退出本身也会释放断言。

**FR-3.5（Linux）** 检测 WSL（`WSL_DISTRO_NAME`）→ 仍可持有 Linux 侧断言，但必须 warn：**无法阻止 Windows 宿主休眠**。

**FR-3.6（Linux 关键约束）** 不得直接 `systemd-inhibit ... sleep infinity`。宿主被 `SIGKILL` 后该进程会被 init 收养并**永久持有抑制锁**，机器再也睡不着。必须用监视宿主 pid 的看门狗命令，宿主消失后自行退出——这是 Linux 侧等价于 macOS `-w` 的崩溃安全网。

**FR-3.7（Windows 崩溃安全）** holder 通过 stdin 与宿主绑定：宿主退出或崩溃时管道关闭，PowerShell 读到 EOF 后退出，线程结束即释放断言。**不能依赖进程组**——Windows 默认不会因父进程退出而终止子进程。

**FR-3.8（macOS）** `-w` 的监视对象必须是**宿主进程 pid**，既不是断言子进程，也不是任何 shell 包装进程。

### FR-4 范围控制

| 序号 | 规则 |
|---|---|
| FR-4.1 | `scope` 取值 `system`（默认）/ `display` |
| FR-4.2 | 运行中修改 `scope` → **先起新断言，再停旧断言**；切换瞬间允许并存 2 个，稳态必须回到 1 个 |
| FR-4.3 | `system` 语义：阻止系统空闲休眠，屏幕按系统设置正常息屏 |

### FR-5 兜底与自愈

| 序号 | 规则 |
|---|---|
| FR-5.1 | `maxHoldHours`（默认 8）：断言连续持有超时后**立即重建**，不是放弃；重建窗口必须 < 1s |
| FR-5.2 | 退出归类只看来源：`release()` / `dispose()` 触发的退出 = 预期，忽略；其它任何退出 = 意外，进失败阶梯（不使用 `-t`，因此不存在"正常到期退出"） |
| FR-5.3 | 失败退避 1s→2s→4s…上限 60s，**永不放弃**；同一轮失败只记一条日志 |
| FR-5.4 | 连续 3 次都未存活满 1s → 判定后端不可用（路径错 / 被策略禁用），日志升为 warning，仍按 60s 重试 |
| FR-5.5 | 健康存活 ≥ 5s → 退避计数与警告标记清零 |
| FR-5.6 | 周期对账 `reconcileSeconds`（默认 60）：全量重算 + 检查断言是否仍存活，覆盖事件丢失、热重载、外部 kill |
| FR-5.7 | 对账与事件并发时，以对账结果为准（全量权威） |
| FR-5.8 | 维护期括号若永不闭合（压缩异常中止）：打开超过 `maxMaintenanceMinutes`（默认 120）视为陈旧，忽略并记一条 warning |
| FR-5.9 | `maxHoldHours` 定时器只在 `Holding` 期间计时；`release()` / `dispose` / 失败重试时取消，避免过期回调误杀新断言 |
| FR-5.10 | 电池采样只在 `reconcile` 节拍进行（`batteryPolicy` / `minBatteryPercent` 生效时），不得在每次事件上 spawn 系统命令 |

### FR-6 配置

| 键 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `enabled` | boolean | `true` | 总开关 |
| `scope` | `'system' \| 'display'` | `'system'` | 唤醒范围 |
| `releaseDelayMs` | number | `30000` | 释放防抖窗口，0 = 立即释放 |
| `maxHoldHours` | number | `8` | 单次断言最长时长，0 = 不限制 |
| `includeBackgroundJobs` | boolean | `true` | 后台任务计入 |
| `includeMaintenance` | boolean | `true` | `/compact` 维护期计入 |
| `reconcileSeconds` | number | `60` | 对账间隔，0 = 关闭 |
| `maxMaintenanceMinutes` | number | `120` | 维护期括号的最长有效期，超时视为陈旧 |
| `batteryPolicy` | `'always' \| 'ac'` | `'always'` | `ac` = 仅插电时持有 |
| `minBatteryPercent` | number | `0` | 低于该电量释放，0 = 不限制（P2） |
| `caffeinatePath` | string | `/usr/bin/caffeinate` | 高级覆盖 |
| `sound` | boolean | `true` | 任务结束提示音（弹层开关） |
| `soundOnError` | boolean | `true` | 失败/中断用不同音效 |
| `soundMinSeconds` | number | `0` | 0 = 每轮用户任务完成都响；设为正数则短于该时长不响 |
| `soundOnlyUserTasks` | boolean | `true` | 只响用户发起的任务，自主轮次不响 |
| `successSound` | string | 平台默认 | 自定义完成音文件（绝对路径） |
| `errorSound` | string | 平台默认 | 自定义失败音文件 |
| `soundVolume` | number | `1` | 0~3，macOS/Linux 生效；Windows 不支持 |

配置经 DSH `Config`（Schemastery）在 `cordis.patch.yml` 覆盖；UI 侧的临时开关（P1）写入独立状态文件，不污染 patch 层。

**FR-6.1** Loader 行 id 固定为 `stay-awake`，包名 `@laraveladmin/dsh-stay-awake`。用户 patch 层按 id 覆盖 `config`，插件升级不丢配置；id 一经发布不得更改。

**FR-6.2** 状态文件固定为 `~/.dsh/plugin-data/dsh-stay-awake/state.json`（目录名去掉 npm scope，避免路径分隔符）；只存 UI 可改的偏好（`enabled`、`scope`、`sound`），**其余配置以 patch 层为准**，不得把配置回写进状态文件。

**FR-6.3** 配置校验：非法值（负延时、越界枚举、非数字）回落到默认值并记一条 warning；任何配置错误都不得导致拒绝加载。

### FR-7 可观测

| 序号 | 规则 |
|---|---|
| FR-7.1 | 内存环形日志缓冲（≤ 200 条），记录激活、释放、失败、降级、配置变更 |
| FR-7.2 | 状态快照：`{ wanted, holding, backend, scope, sources, lastError, revision }` |
| FR-7.3 | 日志与诊断不含任何会话内容、提示词、文件内容（NFR-4） |
| FR-7.4 | 日志导出（下载 `.log`）为 P2 |

### FR-8 UI（P1，非首个版本）

| 序号 | 规则 |
|---|---|
| FR-8.1 | 位置：`conversation.composer.dock`（**已核实该插槽在本机 0.2.2-rc.5 存在**） |
| FR-8.2 | 只读指示：常态灰 = 未持有；工作绿 = 持有中；红色 = 后端失败 |
| FR-8.3 | 点击：临时保持 30 分钟（不受 `enabled` 影响，到时自动释放） |
| FR-8.4 | 不提供设置面板；设置走 `Config`（避免双份状态源） |
| FR-8.5 | 指示器状态必须来自 Host（经同源 fetch 路由），不得在客户端自行推断 |

### FR-11 更新与发布运维

插件本身不实现更新，更新由 DSH 插件管理器完成；这里规定的是"发布之后怎么把新版本送到用户手里"。

| 序号 | 规则 |
|---|---|
| FR-11.1 | 从 npm 安装（含插件管理器 / Discover）的用户，通过 DSH 插件页的更新入口升级：页面按 `pluginManager.listVersions` 显示可更新项，确认后由 `pluginManager.updateBundle` 校验目标版本、bundle 声明与 DSH 兼容性，失败自动回滚，无 HMR 的 profile 提示重启 |
| FR-11.2 | 从 Git 安装的用户更新到新的固定 commit；从本地目录（`link:`）安装的用户 `git pull` 即更新，没有版本概念，也不会出现更新提示 |
| FR-11.3 | Discover 索引源随每次发布更新；**首选 GitHub raw 地址**（推送即生效），jsDelivr 作为备用并在发布流程中主动 purge（无版本 URL 有 CDN 缓存，不 purge 会长期读到旧索引） |
| FR-11.4 | 更新不得影响用户配置：`cordis.patch.yml` 的 config 与 `state.json` 保留；当前版本在弹层底部显示 |
| FR-11.5 | 插件**不联网检查更新**，更新检测完全交给 DSH；唯一的网络动作是 FR-12 的 TCP 可达性探测，与更新检查无关 |
| FR-11.6 | 发布流程固定为：改版本 → 重建索引 → 全量测试 → 提交 → 双远端推送 → `npm publish` → purge CDN → 校验（见 `docs/RELEASING.md`） |

### FR-18 快捷停止与恢复上次

| 序号 | 规则 |
|---|---|
| FR-18.1 | 播放提示音时，状态栏胶囊右侧出现 ⏹ 快捷停止按钮；绝对定位、不改变胶囊宽度、不打开弹层；RTL 镜像；带 aria-label 与悬停提示 |
| FR-18.2 | 播放结束后最多 1.5s 收起（避免短音闪烁）；播放中状态轮询加快到 400ms |
| FR-18.3 | `test-sound` 的回包必须包含本次播放后的 `sounds.playing`（先播放再构造回包）；声音页停止按钮所在行固定预留高度，不引起跳动 |
| FR-18.4 | 自定义音被替换/恢复默认时保留上一份副本，弹层显示「恢复上次」一键还原；协议 7，回包 `sounds.sources.*.previous` 与 `soundRestored` |

### FR-19 下载走势图

| 序号 | 规则 |
|---|---|
| FR-19.1 | `scripts/build-downloads-chart.mjs` 从 npm Downloads API 拉近 90 天数据，生成无第三方依赖的 `docs/images/downloads.svg`（裁掉开头零值前缀与未完成的最后一天）；`--link <rev>` 把 README 的图片地址钉到具体提交（避免 camo / jsDelivr 按 URL 缓存旧图） |
| FR-19.2 | `.github/workflows/downloads-chart.yml` 每天 03:00（北京）自动运行；有变化时提交图表、再把 README 指到该提交（两次提交），推送 GitHub 与 Gitee（`GITEE_TOKEN`），并 purge jsDelivr 缓存 |
| FR-19.3 | README（中英）含「下载趋势」章节，图片走 jsDelivr(gh) 地址，标注数据来源与自动更新说明；实时数字由徽章承担 |

### FR-17 自定义提示音与停止播放

目标：三类提示音可由用户在弹层里换成自己的音频文件，长音频可停止，且默认音色不被改变。

| 序号 | 规则 |
|---|---|
| FR-17.1 | 弹层「提示音设置 → 管理」二级视图，完成/失败/提醒各一行；每行支持选择文件、试听、恢复默认（仅自定义时显示） |
| FR-17.2 | 文件选择走浏览器文件选择器 → base64 上传 → 宿主写入 `plugin-data/dsh-stay-awake/sounds/<kind>.<ext>`；原文件移动/删除不影响播放 |
| FR-17.3 | 允许 WAV/MP3/M4A/OGG/AIFF/FLAC，单文件 ≤ 5 MB；非法类型/超限在前端提示，宿主再做一次校验；macOS 上 OGG/FLAC 转 WAV |
| FR-17.4 | 同一时刻只播一个提示音（新提示先停旧的）；长音频默认播完为止，弹层提供「停止播放」；`soundMaxSeconds`（默认 0=不限）可选自动停止上限；**macOS 停止/退出时淡出约 160ms 再停**（NSSound 经 osascript，flag 文件触发；失败回退 afplay），不硬切出爆音 |
| FR-17.5 | 选择结果写入 state.json 并在启动时恢复；「恢复默认」删除存储副本并回落内置音；替换时清理旧文件 |
| FR-17.6 | 回包新增 `sounds`（来源/是否自定义/正在播放/上限）；协议 6，旧宿主禁用「管理」入口 |
| FR-17.7 | README 徽章行增加 npm 月下载与总下载两枚（链接 npm 包页），覆盖全部 19 种语言 README |

### FR-16 多语言 README

目标：仓库根目录只保留一份 `README.md`（简体中文，npm 页面显示的那份），其余语言作为独立文档放进 `docs/readme/`。

| 序号 | 规则 |
|---|---|
| FR-16.1 | 根 `README.md` 用一行语言切换链接指向全部 19 种语言版本（`docs/readme/<locale>.md`），当前语言加粗 |
| FR-16.2 | 每份 `docs/readme/<locale>.md` 结构与英文源完全一致（二级标题数量相同），保留代码块、命令、URL、版本号与配置示例不改 |
| FR-16.3 | 每份语言版使用**该语言的示意图**：`docs/images/panel.<locale>.svg` 与 `docs/images/indicator.<locale>.svg`，由 `i18n/<locale>.json` 的界面文案生成；阿拉伯语版本镜像布局 |
| FR-16.4 | 真实截图（`docs/preview.webp`，中文界面）只在中文 `README.md` 的「效果预览」中出现；其它语言说明截图位置并链接中文版，不重复放中文截图 |
| FR-16.5 | 插件详情页细节文档按语言给出：`i18n/<locale>.json` 的 `meta.detail` 指向 `docs/DETAIL.<locale>.md`；每份文档顶部是 19 种语言切换（当前语言加粗，其余跳转到 GitHub 对应语言的完整 README），下面依次展示状态栏、设置弹层、费用统计三张本地化示意 SVG；费用图仅 zh/zh-Hant/en 有本地化版，其余语言回退 `detail.en.svg`；文档末尾是本地化 QQ 群卡片（群号 + jsDelivr 外链二维码） |
| FR-16.6 | 翻译为机器初译，每份语言版顶部有一行「机器翻译，以中文版为准」的本地化声明；新增语言只需加 `i18n/<locale>.json`、`docs/readme/<locale>.md`、`docs/DETAIL.<locale>.md` 与三张示意图 |
| FR-16.7 | README 与插件详情页的 QQ 群卡片使用同一二维码源图；图片放在 `docs/images/qq-group.png`，但必须通过 `package.json.files` 排除出 npm 包，README/详情页引用 jsDelivr 外链 |

### FR-15 支持项目（捐赠）

目标：在 README 与设置弹层里提供自愿赞助入口，且通道可扩展。

| 序号 | 规则 |
|---|---|
| FR-15.1 | 弹层底部爱心入口 → 同弹层内「支持项目」二级视图（返回按钮），不新增浮层、不改变定位逻辑 |
| FR-15.2 | 通道来自配置 `supportChannels`：数组项 `id`（`^[a-z0-9-]{1,32}$`）与 `image`（https）必填，`label`/`url` 可选；非法项丢弃，显式空数组表示关闭入口视图，缺省内置支付宝/微信两条 |
| FR-15.3 | 多通道以标签页切换、自动换行；标签文案取 `support.channel.<id>`，未翻译回退 `label` 再回退 `id` |
| FR-15.4a | 通道可声明 `fallbackImages`（https 数组）：主图加载失败时按顺序尝试镜像，全部失败才显示兜底链接；镜像图存仓库 `assets/donate/` 并在 npm `files` 排除 |
| FR-15.4 | 二维码**懒加载**（仅在打开该视图时请求）、`referrerpolicy=no-referrer`；加载失败显示可点击兜底链接；点击二维码可打开原图 |
| FR-15.5 | 热度/隐私：不统计、不上报、不阻塞主面板；RTL 语言下标签与图区镜像，二维码本身不镜像 |
| FR-15.6 | README 中英各含「支持项目」章节，两张码并排 + 自愿赞助说明；宿主协议 5，旧宿主隐藏入口 |
| FR-15.7 | 图标化入口统一主题化提示（120ms 气泡）+ 原生 title 兜底；`prefers-reduced-motion` 下无动画 |

### FR-14 界面语言选择器

目标：用户在弹层里能单独切换插件文案语言，默认跟随 DSH。

| 序号 | 规则 |
|---|---|
| FR-14.1 | 默认「跟随 DSH」：读取 `ctx.locale.getLocale().active`，经别名表归一（`zh-CN/zh-Hans→zh`、`zh-TW/zh-HK→zh-Hant`、其余按前缀），未知语言回退 `en` |
| FR-14.2 | 选择器列出 19 种语言（母语名，首项「跟随 DSH · 当前语言」）；按 `LANGUAGE_IDS` 顺序（中文在前、其余字母序） |
| FR-14.3 | 用户选择即**插件级覆盖**：只影响插件文案，不调用 `setLocale`、不改变 DSH 其余界面 |
| FR-14.4 | 覆盖值持久化到 `state.json` 的 `language`（null = 跟随），刷新/重启保留；非法值丢弃并回退跟随 |
| FR-14.5 | 文字方向跟随生效语言：RTL 语言（当前 `ar`）下弹层 `dir="rtl"`、逻辑对齐、右缘锚定 |
| FR-14.6 | 不再向 DSH 全局语言菜单贡献语言项、也不再注册共享字典；插件自己解析 `DICTS`/`LOCALE_ALIASES` |
| FR-14.7 | 宿主协议 4；协议不符时选择器禁用并沿用「宿主端未加载最新版本」提示 |
| FR-14.8 | 新增语言只需加 `i18n/<locale>.json`（含 label/aliases/strings/meta），`npm run i18n` 生成，测试校验键集合与别名唯一性 |

### FR-13 多语言

目标：界面文案覆盖世界主流语言，语言选择跟随 DSH。

| 序号 | 规则 |
|---|---|
| FR-13.1 | 内置 19 种语言：zh、zh-Hant、en、ja、ko、de、es、fr、it、nl、pl、pt、ru、tr、hi、id、vi、ar；每种语言 54 条界面文案 + 1 条插件管理器标题与描述 |
| FR-13.2 | 语言由插件自己解析（`LANGUAGE_IDS` + `LOCALE_ALIASES`），默认跟随 DSH、可在弹层覆盖；不再向 DSH 全局语言菜单贡献语言项，也不注册共享字典 |
| FR-13.3 | 翻译源为 `i18n/<locale>.json`（一语言一文件，含 label/fallback/meta/strings），`npm run i18n` 生成 client.js 内嵌字典与 `locale/<locale>.json`；生成结果与源不一致时 `npm test` 失败 |
| FR-13.4 | 词典校验：所有语言键集合与 zh 完全一致、无空值、标签唯一、回退目标必须已注册、拉丁语系文案不得残留中日韩字符 |
| FR-13.5 | 翻译为 AI 初译并在文档中如实标注，不宣称母语者审校；修正只需改对应 JSON 并重跑生成脚本 |

### FR-12 断网自动重试

目标：合盖休眠导致的那一轮断网失败，在用户回到电脑、网络恢复后自动续跑，不需要用户手动点「重试」。

| 序号 | 规则 |
|---|---|
| FR-12.1 | 判定以 DSH 自身的可续跑语义为基础：本轮以 `turn/end reason.kind = error` 结束，错误码属于网络类集合（默认 `TRANSPORT`、`TIMEOUT`，可由 `autoResumeCodes` 扩展），且存在一次失败的模型请求（`assistant/attempt` 之后没有成功的 `assistant/message`）；普通轮次还要求本轮存在被接纳的输入——人类输入（`user/message`，`source.kind = user` 且内容非空）或 `schedule`（定时提醒）/ `tool-jobs`（后台任务完成通知）的自动触发消息（`surfaceOp = append` 且内容非空），**目标模式（goal active）的自主轮次不需要人类输入**；守夜自己发出的非空续跑提示按 `rpcId` 识别，不视为新的人类输入、不重置预算。`SERVER` 属于「需证据」的模糊码，满足任一条件才视为网络失败：① 错误消息含 DNS/代理/连接特征（`ENOTFOUND`、`EAI_AGAIN`、resolver、tunnel destination、socket hang up、`connection refused/reset/timed out`）；② 错误消息含「传输层折损」特征（`fetch failed`、`transport error`、`network error`、`http 0`），用于模型池网关用 `502 {code:"server"}` 包装从未拿到 HTTP 状态的断链；③ 本轮内出现过 `llm/retry` 且其 `failure.code` 为 `TRANSPORT` / `TIMEOUT` / `STREAM_CLOSED`（宿主自己的重试策略已判定为传输层失败），该证据在该步成功闭合时清除 |
| FR-12.2 | 不触发的情形：用户主动中断（`aborted`）、等待审批（`blocked`）、`interrupted`、`max-tokens`、限流；以及 `SERVER` 中**带真实数字状态**的普通服务端错误（如 `upstream returned (http 502)`、`500 internal server error`）——`http 0` 才是断链标志，数字 5xx 一律不重试 |
| FR-12.3 | 只处理普通会话：`header.parentSession` 存在或 `header.origin = subagent` 的子代理会话不参与，由父会话负责 |
| FR-12.4 | 触发前必须由 **TCP 探测**确认网络可达：间隔 `autoResumeProbeIntervalMs`（默认 15s），目标 `autoResumeProbeHost:Port`（默认 `api.deepseek.com:443`），只做三次握手，不发送任何数据、不读取会话内容 |
| FR-12.5 | 由人类输入触发的普通轮次，其重试方式等价于界面「重试」按钮：调用宿主 `sessionController.prompt`，`content: []`（生成 `retry` 来源空消息），`mode: queue`；由 `schedule` / `tool-jobs` 触发的自动轮次不满足 DSH `conversationContinuation` 的 admitted 条件（空 retry 会被宿主以 `session/agent-busy` 拒绝），改为调用 `sessionController.prompt` 发送一条**非空续跑提示**（说明是守夜自动重试、不是用户输入，并提醒先检查中断的工具调用结果），发送前把本次 `requestId` 用 `expectOwnPrompt` 记入 tracker，收到对应 `rpcId` 的 `user/message` 时按插件自己的提示处理（不重置尝试预算）；该提示被宿主接纳后来源为 `user`，后续失败按已接纳普通轮次走空 retry；目标模式轮次在 goal phase=active 时从 `goals.get(agent)` 的当前视图取 `{ id, revision }`，调用 `goals.resume(agent, ref)` 重新 arm goal driver（DSH 0.3 的 `resume` 必需 GoalRef；缺 ref 抛 TypeError），由 driver 自动开始下一轮；`already active and armed` 时回退到空 retry 消息；宿主返回 `session/agent-busy` 时视为不可续跑并清除等待 |
| FR-12.6 | 预算：每个会话每次故障最多 `autoResumeMaxAttempts`（默认 3）次，`autoResumeWindowMinutes`（默认 60，只计宿主清醒运行时间；tick 间隔超过 `max(60s, 3×pollMs)` 视为合盖休眠或事件循环停摆，该段时长从窗口扣除）分钟内有效；用户自己发消息或该轮成功完成会重置预算 |
| FR-12.7 | 失败受理、宿主缺少 `sessionController`、探测持续失败都只记日志并在弹层状态区提示，不影响保活与提示音 |
| FR-12.8 | 弹层提供「断网自动重试」开关（默认开，写入 `state.json`）；关闭立即清空等待队列；宿主重启不保留待重试队列 |
| FR-12.9 | 状态可见：`/api/stay-awake` 回包附带 `autoResume` 与 `resume { state, retries, lastSentAt, failure }`，客户端在弹层开关下方显示「等待网络恢复… / 正在自动重试… / 自动重试未成功」，并复用底部状态行提示「已自动重试」；协议版本升到 3 |

### FR-10 任务结束提示音

目标：用户离开电脑时，任务结束能"听见"，不必回来看屏幕。

| 序号 | 规则 |
|---|---|
| FR-10.1 | 触发点为**全局工作段结束边沿**：`hasWork` 由 true 变 false 的那一刻（与电源断言的判定同源），一次工作段只响一次 |
| FR-10.2 | 工作段包含会话、维护期、后台任务；因此「后台构建跑完」会响，「会话先空闲但后台仍在跑」不响 |
| FR-10.3 | 默认（`soundPerSession=false`）多会话并发只在全部结束时响一次；子代理 / workflow 子任务不单独响。开启按会话提示见 FR-10.18 |
| FR-10.4 | 仅响**用户发起的任务**：连接 `session/event` 的 `user/message` 置位待响标记，工作段结束时消费；goal/定时任务等自主轮次不响（`soundOnlyUserTasks`，默认 true） |
| FR-10.5 | 默认每轮用户任务完成都响，包括一两秒的「你好」；可按需把 `soundMinSeconds` 设为正数作为最短时长（默认 0，不限制） |
| FR-10.6 | 成功与失败区分音效：工作段内最后一次 `turn/end` 的 `reason.kind ∈ {error, aborted, interrupted, blocked}` 用错误音，否则用完成音 |
| FR-10.7 | **宿主端播放**（不依赖浏览器自动播放策略，DSH 窗口最小化/后台也能响）：macOS `afplay`、Windows `System.Media.SystemSounds`、Linux `paplay`（不可用时静默降级） |
| FR-10.8 | 播放必须异步、不阻塞事件循环；子进程 `unref`，5 秒未结束则忽略；同一秒内最多播放一次 |
| FR-10.9 | 播放失败（无播放器、无音频文件、静音）只记日志，不弹错、不影响其它功能 |
| FR-10.10 | 支持试听：弹层提供「完成 / 失败 / 提醒」三个小按钮，分别调用宿主播放对应音效，用于确认设备与音量 |
| FR-10.11 | 主弹层只放一个「提示音」总开关（覆盖完成/失败/提醒三种）；音效文件、音量、最短时长、是否只响用户任务、是否提醒提问走 `cordis.patch.yml`；提示音设置二级界面新增「按会话分别提示」开关（`soundPerSession`，默认 false，写入状态文件） |
| FR-10.12 | `sound` 开关与 `enabled`/`scope` 一样持久化到状态文件，重启后保持 |

| FR-10.13 | 插件总开关 `enabled=false` 时不响（用户明确关掉了整套防护） |
| FR-10.14 | 「试听」不受 `sound` 开关与 `enabled` 限制，任何时候都能验证设备与音量 |
| FR-10.15 | **需要你回答时响一声**：监听 waterfall 事件 `user-questions/request`（`ask_user_question`）与 `approval/request`（工具审批），旁路调用 `next()` 不干扰原流程，播放第三种音效（`Ping` / `SystemSounds.Question` / `message.oga`）；这是唯一在回合未结束时也会响的提示音 |
| FR-10.16 | 提醒音受 `sound` 总开关与 `soundOnQuestion`（默认 true）控制，不受 `soundOnlyUserTasks` 影响（自主轮次提问也要人回答）；1 秒节流防连响；播放失败只记日志，绝不打断问答 |
| FR-10.17 | 试听请求带 `kind ∈ {success, error, question}`，宿主据此播放对应音效；未知 kind 返回 400 |
| FR-10.18 | 可选的按会话分别提示（`soundPerSession`，默认 false；弹层「提示音设置 → 管理」可切换并持久化到 state.json）：开启后，每个顶层普通会话以自己的任务为边界单独响对应提示音，不必等其他并发会话全部结束 |
| FR-10.19 | 会话「彻底完成」的判定：该会话普通回合以非静默结果结束；自己的 agent、子代理树、维护期和它拥有的后台任务全部清空；goal 只有持久阶段离开 `active` 才允许提示（各阶段保持静默，临时 disarm 如断网等待重试不算结束） |
| FR-10.20 | 按会话提示沿用 `enabled`、`sound`、`soundOnError`、`soundOnlyUserTasks`（goal 结束可响）和 `soundMinSeconds`（按该会话任务时长计算）；子代理不单独响，用户中止等静默结束不响；开启后不再触发全局工作段完成音，最后一个会话不会重复响；FR-10.8 的同一秒节流仍适用 |

平台默认音效：

| 平台 | 完成音 | 失败音 | 提醒音 | 说明 |
|---|---|---|---|---|
| macOS | `/System/Library/Sounds/Glass.aiff` | `/System/Library/Sounds/Basso.aiff` | `/System/Library/Sounds/Ping.aiff` | 播放器 `afplay`，支持 `-v` 音量 |
| Windows | `SystemSounds.Asterisk` | `SystemSounds.Hand` | `SystemSounds.Question` | PowerShell 调用，无音量参数 |
| Linux | `/usr/share/sounds/freedesktop/stereo/complete.oga` | `dialog-error.oga` | `message.oga` | `paplay`；文件缺失则静默 |

**边界说明**：系统静音、耳机未佩戴、音频设备切走时用户听不到，插件无法感知；DSH 跑在远程主机时声音在远端播放（本插件只作用于运行 Host 的机器）。

### FR-9 生命周期

| 序号 | 规则 |
|---|---|
| FR-9.1 | 加载时立即 `recompute()`（覆盖"插件装上时已有会话在跑"） |
| FR-9.2 | 卸载/`dispose`：释放断言 + 清理定时器 + 关闭路由，全部注册挂 `ctx.effect()` |
| FR-9.3 | 宿主退出：macOS 靠 `-w <pid>`；Windows/Linux 靠 holder 进程随父进程组退出 + dispose |
| FR-9.4 | 插件内部异常必须捕获，不得冒泡到宿主 |

---

### FR-20 费用统计与计费规则（0.11.0，0.12.0 多币种）

**目标**：不离开对话就能看到「这轮花了多少、这个会话花了多少」，金额本身就是入口；用户不需要维护价目表。

| 编号 | 需求 |
|---|---|
| FR-20.1 | 每条回复的回合页脚（操作栏「用量」旁）显示该轮金额，不单独占一行；**没有上报用量（手动停止、请求未返回 usage）时不渲染金额**，不得显示 0 或 NaN；未定价时给出明确占位（`—`） |
| FR-20.2 | 输入框下方显示会话累计（含当前会话子代理树），与 `activity` / `usage` 并列（没有已上报用量时不渲染，不显示 `¥0.0000`）；展开面板为只读统计（合计/主代理/子代理/压缩维护、费用构成：输入未命中/命中/缓存写/输出、峰谷、Token 与缓存命中率、轮次/请求、按模型、子代理、数据源），与其它 dock 面板同皮肤 |
| FR-20.3 | 金额即入口：悬停出分项小计（四桶费用与峰谷金额）、点击出逐请求明细与计算规则；不出现「点击展开」按钮文案；键盘/触摸可用，打开弹层时禁用 tooltip |
| FR-20.4 | 按每次请求发生时的单价/汇率快照计价；四桶（未命中/命中/缓存写/输出）、分档、按次费、倍数；内部 1e-6 元整数累加，默认 4 位小数、不足显示 `<0.0001`。显示货币 18 种：CNY/USD 用请求时精确值，其他按最新公开汇率换算并标 ≈ |
| FR-20.5 | DeepSeek 峰谷按中国法定工作日（含调休）判定，`official` / `weekday` 可切；峰谷窗口、时区、空闲系数可配置；缺年份降级并提示 |
| FR-20.6 | 价目/汇率/日历由插件从公开源自动组装（官方优先、社区回退），每日检查更新；失败保留最后成功快照并标注来源与时间；内置快照兜底 |
| FR-20.7 | 三方（含自定义）模型按每次请求的 provider/model 匹配；可用 `cost.pricing.models` 或本地 JSON 覆盖；未定价显示 `—` 并提示配置，不回落其它模型价格 |
| FR-20.8 | 子代理费用聚合进父会话，并按「主代理 / 子代理 / 合计」分列；v1 归创建轮，无法归因进 `unattributed`；运行中的子代理单独标记 |
| FR-20.9 | 默认开启 + 一次性提示；开关、全局币种（18 种，首次跟随界面语言，手动选择持久化）与子代理口径**只在守夜设置弹层修改**（费用面板只读）；偏好写 `state.json`；关闭后两处 UI 隐藏且不更新价目；守夜「总开关」关闭时费用 UI 一并隐藏、价目自动更新暂停（偏好保留） |
| FR-20.10 | 零第三方运行时依赖；投影同步、事件驱动；只读模型名与 token 用量，不读提示词/回复内容；逐请求明细按需加载并按价目/账本版本缓存 |
| FR-20.11 | 会话合计胶囊在保持中按数位增量做齿轮式滚轮：每位轮子的步数等于金额在该数位的增量（如 +100 时个位 10 圈、十位 1 圈），低位转速高于高位；费用样本延迟一拍播放（下一笔到达时播放上一笔累计值），时长使用真实样本间隔；进位按级联触发：低位每转完 1 圈（10 格），高一位才进 1 格，低位继续下一圈再触发下一格；所有轮子只向上转，后续样本更小时也不反向回退；结束时跳过队列，最多 1 秒追到最终准确金额，单轮同样最多延迟 1 秒，全程不预测 |
| FR-20.12 | DSH 的 provider id 与公开价目表的 provider 名可能不同，同一家上游 API 用别名表对齐（当前：`deepseek-account`/`deepseek-official`→`deepseek`、`xiaomi`→`xiaomi_mimo`、`moonshotai`/`moonshotai-cn`→`moonshot`、`google-vertex`→`vertex_ai-language-models`、`zai-coding-cn`→`zai`、`minimax-cn`→`minimax`）。别名只加在模型 id 与单价逐条一致的通道上；计价时先按原始 provider 在每个来源组内匹配，未命中再按别名；显式为原始 provider 配置的规则（config / 本地文件）优先；内置快照补齐小米第一方目录（含社区表未收录的 v2.5 / ultraspeed），社区更新仍优先；目标价目表缺的型号、网关/聚合通道与套餐通道继续按未定价处理；展示层（按模型、逐请求明细）保留原始 provider |
| FR-20.13 | 宿主上报的 usage 若 input / cacheRead / cacheWrite / output / reasoning 全为 0（典型是服务端拒绝请求，如小米返回 400 Unsupported model），视为未上报用量：不计请求数、不渲染金额，避免把失败请求显示成 `¥0.0000`；只要任一桶 > 0 仍按真实用量计价 |
| FR-20.14 | 内置 provider 选项的计价兜底：运行时只读解析本机 DSH 自带的 pi-ai 模型目录（每个型号的 USD / 百万 token 单价），生成 `dsh-catalog` 规则，排在官方 / 社区快照之后、内置快照之前；DeepSeek 不参与（保留官方峰谷规则）；目录价为 0 的套餐 / 免费型号保留为 `zeroCost` 规则，按「免费/套餐内」显示（协议 11），不计入未定价；目录不可用或损坏时退回原有价目源（warning 一次）；`cost.pricing.catalog` 支持 `auto`（默认）/ `off` / 显式 asar 或解包目录路径 |

**非目标（v1）**：费用页签 / CSV 导出、跨会话或跨工作区汇总、与供应商账单对账、自动识别网关加价、标题生成等非对话调用的计价。

### FR-21 工作时间音效（0.15.0）

**目标**：同一台机器在上班与回家两个时段使用两套提示音——工作时间内置系统音，其它时间自定义音；工作日、时段与时区按用户环境配置。

| 编号 | 需求 |
|---|---|
| FR-21.1 | 音效管理二级界面新增总开关；默认**关**，默认时段 `09:00–18:00`，默认工作日规则 `legal`（法定节假日）+ `country=CN`（中国法定工作日，含调休） |
| FR-21.2 | 工作时间内强制播放平台内置系统音（忽略已上传文件）；其它时间播放该音种的自定义文件；未上传时两段相同 |
| FR-21.3 | 工作日规则可选：`legal`（法定节假日，按 `country`：CN 复用费用统计的法定工作日日历含调休；其它国家取公共节假日，缺数据降级周一至周五并在状态中提示）、`weekdays`、`custom`（自选星期）、`everyday`；国家下拉默认中国，名称按语言切换器约定双语显示（本国名（当前界面语言译名））；旧 `china` 配置/状态迁移为 `legal`+`CN` |
| FR-21.4 | 时段左闭右开、分钟粒度；`start < end` 为当天窗口；`start > end` 为跨天夜班，跨过午夜的尾巴归窗口开始日的工作日；`start = end` 非法 |
| FR-21.5 | 按**响铃时刻**判定，不按回合开始时刻；提问音的重复提醒每次重新判定 |
| FR-21.6 | 时区默认宿主本机 IANA 时区，每次按墙钟计算（DST 安全）；面板用弹层式可搜索 IANA 选择器覆盖（搜索时区名/区域/UTC，最多渲染 40 条，当前项置顶，显示 UTC 偏移，支持 ↑/↓/Enter/Esc，展开后高度固定，不撑高面板）；界面显示生效时区 |
| FR-21.7 | 完成 / 失败 / 提醒三种提示音共用同一开关与时段；总开关、单音开关、音量、`soundMaxSeconds`、`soundMinSeconds` 与重复提醒策略不变 |
| FR-21.8 | 试听：行内试听按当前时段；面板提供「现在 / 工作时间 / 其它时间」；`?view=cue` 与 `test-sound` 带 `source=builtin\|custom` |
| FR-21.9 | 每行同时显示工作时间的内置音名与其它时间的自定义音名，并显示当前时段；设置区位于提示音列表之后、停止播放之前；表单常驻、关闭时禁用置灰（开关不改变卡片高度、不跳位）；名称靠左、控件靠右；非法范围就地提示 |
| FR-21.10 | 偏好写 `state.json`（部分字段合并），`cordis.patch.yml` 提供默认；旧状态默认关；新动作 `set-sound-schedule` 严格校验（HH:MM、start≠end、rule、custom days 非空、IANA 时区）；协议 8→9，旧宿主显示 staleHost |

**非目标（v1）**：一天多个时段、按音种分别配置、法定节假日自定义、远程宿主与浏览器时区分离。

## 6. 场景矩阵

| # | 场景 | 活跃源 | 期望 | 优先级 | 验收 |
|---|---|---|---|---|---|
| 1 | 单个会话跑长命令 | 会话 running | 持有 | P0 | AC-1 |
| 2 | 会话结束 | 无 | 防抖后释放 | P0 | AC-1 |
| 3 | 两个会话并发，结束其中一个 | 会话 running | 仍持有 | P0 | AC-4 |
| 4 | 后台任务运行中，会话已 idle | 后台任务 | 持有 | P0 | AC-2 |
| 5 | 后台任务结束 | 无 | 防抖后释放 | P0 | AC-2 |
| 6 | 手动 `/compact` | 维护期 | 持有 | P0 | AC-3 |
| 7 | 会话等待审批/提问（用户离开） | 会话 running | 持有 | P0 | AC-5 |
| 8 | 会话被取消/出错结束 | 无 | 释放 | P0 | AC-1 |
| 9 | 热点抖动：连续结束/开始 | 抖动 | 断言数恒 ≤ 1，无僵尸进程 | P0 | AC-6 |
| 10 | 插件热重载时有会话在跑 | 会话 running | 1s 内恢复持有 | P0 | AC-7 |
| 11 | DSH 被 `kill -9` | — | 断言 5s 内消失 | P0 | AC-8 |
| 12 | 平台不支持 | — | no-op + 一条 warning，宿主正常 | P0 | AC-9 |
| 13 | 拔电且 `batteryPolicy=ac` | — | 释放；插电重取 | P1 | AC-10 |
| 14 | 运行中切 `scope` | — | 重建断言，屏幕行为随之变化 | P1 | AC-11 |
| 15 | 计划任务 5 分钟后触发 | 临近任务 | 持有 | P2 | — |
| 16 | 用户在 DSH 终端敲命令 | 终端 | **不持有**（用户在场） | — | 负向断言 |
| 17 | 持有中关闭总开关，会话仍在跑 | 无（`enabled=false`） | 立即释放，不等防抖 | P0 | AC-13 |
| 18 | 同时装了其它防休眠插件 | 两个断言并存 | 互不干扰、不误杀对方进程 | P1 | AC-14 |
| 19 | 工作流脚本的纯计算阶段（无活跃 agent） | 无信号 | 可能释放（已知盲区，文档披露） | — | 已知限制 |
| 20 | 用户发起的任务跑完（≥20s） | 工作段结束 | 响完成音 1 次 | P0 | AC-15 |
| 21 | 任务失败/中断 | 工作段结束 | 响失败音 | P0 | AC-16 |
| 22 | 关闭提示音开关 | — | 不响 | P0 | AC-17 |
| 23 | 后台构建跑完（会话早已空闲） | 工作段结束 | 响完成音 | P0 | AC-18 |
| 24 | goal/定时任务自主轮次结束 | 工作段结束 | 不响（`soundOnlyUserTasks`） | P0 | AC-19 |

---

## 7. 状态机

```
Idle ──wanted──▶ Holding ──!wanted──▶ Releasing ──超时且!wanted──▶ Idle
  ▲                  │                     │
  │                  │ 子进程异常           │ wanted 恢复
  │                  ▼                     ▼
  └──!wanted── Failed ◀──退避到点&wanted── Holding
```

| 当前 | 触发 | 条件 | 下一 | 动作 |
|---|---|---|---|---|
| Idle | recompute | `wanted` | Holding | `acquire()` |
| Holding | recompute | `!wanted` | Releasing | 起释放定时器 |
| Holding | 子进程异常 | `wanted` | Failed | 指数退避重试 |
| Releasing | 定时器到期 | `!wanted` | Idle | `release()` |
| Releasing | recompute | `wanted` | Holding | 取消定时器（不重建断言） |
| Failed | 退避到点 | `wanted` | Holding | `acquire()` |
| Failed | recompute | `!wanted` | Idle | 清理 |
| Failed | 断言再次意外退出 | — | Failed | 退避计时不重置 |
| Holding | `enabled=false` | — | Idle | 立即 `release()` 并清定时器 |
| Releasing | 断言进程意外退出 | `!wanted` | Idle | 取消定时器（已无必要） |

不变式：**稳态至多 1 个电源断言进程**（`scope` 切换瞬间允许 2 个）；`Holding` 状态下必须存在 1 个存活断言；任何时刻不得存在无人引用的孤儿断言进程。

---

## 8. 平台细节与硬限制

### 8.1 macOS

- 断言验证：`pmset -g assertions | grep -A2 caffeinate`
- 进程验证：`pgrep -fl "caffeinate -i -w"`
- 已知语义：`-i` 阻止空闲系统休眠（不依赖供电）；`-d` 阻止显示器休眠；`-u` 会声明用户活跃（**禁用**，见 FR-3.1）；`-w <pid>` 在被监视进程退出时自动结束。
- 合盖时的可行路径：插电 + 外接显示器进入合盖模式（clamshell），系统此时不睡——这是系统能力，不是插件能力，文档里给出即可。
- **做不到**：合盖休眠（无外接屏时）、Apple 菜单"睡眠"、低电量强制睡眠、企业 MDM 策略覆盖。

### 8.2 Windows

- 断言验证：`powercfg /requests`（出现 `[PROCESS]` 条目）
- 实现：PowerShell + `Add-Type` P/Invoke `SetThreadExecutionState`，`ES_CONTINUOUS` 常驻，stdin EOF 退出。
- 崩溃安全：holder 的 stdin 与宿主绑定，宿主退出即 EOF，断言自动释放；**不依赖进程组**（见 FR-3.7）。
- **待实机验证（V2）**：Modern Standby（S0ix）机型上 `ES_SYSTEM_REQUIRED` 是否如期阻止待机；多数 OEM 有效，但存在机型差异。
- **做不到**：合盖策略、开始菜单"睡眠"、组策略强制。

### 8.3 Linux

- 断言验证：`systemd-inhibit --list`
- 依赖 `systemd-inhibit` 与 logind；容器内、无 systemd 的发行版降级 no-op。
- WSL：只能约束 WSL 内部，**不能阻止 Windows 宿主休眠**（必须 warn）。
- 崩溃安全：必须用监视宿主 pid 的看门狗（见 FR-3.6），否则宿主被杀后抑制锁永久泄漏，机器再也睡不着。

### 8.4 通用限制

| 限制 | 说明 |
|---|---|
| 合盖 | 硬件/SMC 行为，用户态不可阻止 |
| 主动睡眠 | 用户或系统菜单发起的睡眠不受断言影响 |
| 远程会话 | agent 在远端执行时，本机休眠不影响远端任务，只影响 UI 连接；默认不区分 |
| 多 DSH 实例 | 各进程独立持有，互不干扰 |
| 权限 | 三平台均不需要管理员/root |

---

## 9. 非功能需求

| ID | 需求 |
|---|---|
| NFR-1 | 零第三方运行时依赖，零 native 模块 |
| NFR-2 | 空闲开销：事件驱动 + 60s 对账，无高频轮询；稳态 CPU 占用可忽略，常驻内存增量 < 5MB |
| NFR-3 | 加载开销 < 50ms；acquire 延迟 < 500ms（Windows PowerShell 冷启动例外） |
| NFR-4 | 隐私：不读取会话内容/提示词/文件内容；唯一本地写入是插件自己的状态文件；唯一外发动作是开启「断网自动重试」后对配置主机的 TCP 连接探测（只建连、不发数据，可关闭）。插件不联网检查更新 |
| NFR-5 | 兼容：不声明 `engines.dsh`；缺 `agents`/`jobs` 等服务时按可用性降级，不得阻塞启动 |
| NFR-6 | 可测：判定与状态机为纯逻辑，可注入时钟与 spawn；平台命令生成可单测 |
| NFR-7 | 安全：不修改系统电源计划，不申请提权，不写系统目录 |
| NFR-8 | 可逆：卸载后不残留进程、定时器、路由、状态文件之外的文件 |
| NFR-9 | 事件处理必须 O(1)、同步、不抛错；未知事件类型或未知载荷一律忽略，不得影响其它订阅者 |
| NFR-10 | 验证承诺：macOS 为作者真机验收平台；Windows / Linux 提供实现与单测，不承诺"未实机验证即生效" |

---

## 10. 配置与默认值理由

| 默认值 | 理由 |
|---|---|
| `scope=system` | 夜间长跑不该让屏幕整夜亮着；需要盯屏时用 `display` 或临时保持 |
| `releaseDelayMs=30s` | 回合间隙通常 < 10s；系统空闲休眠阈值一般 ≥ 60s，30s 窗口不足以让机器真的睡下去 |
| `maxHoldHours=8` | 覆盖一个完整通宵；到期重建（<1s 窗口）而非放弃，长任务不受影响 |
| `batteryPolicy=always` | 与"别打断任务"的目标一致；在意电量的人可切 `ac` |
| `reconcileSeconds=60` | 事件丢失的兜底粒度；对账成本 O(agents)，可忽略 |
| `cost.enabled=true` + 首次提示 | 隐藏功能等于没做；一次性说明「可在设置关闭」，两种入口防锁死（N10/Q16） |
| `cost.currency=CNY`（全局） | 主力用户在中国大陆；USD 用 ECB 交叉汇率换算，显式 USD 价目优先（N2/N11） |
| `cost.decimals=4` | 单轮金额常见 0.001–0.1 元，4 位能看出差异；内部 1e-6 元整数不丢精度（Q8） |
| `cost.timezone=Asia/Shanghai`、`workdayRule=legal` | 峰谷按国内作息；DeepSeek 官方写「周一至五减节假日」，按用户确认采用含调休的法定工作日（Q2，上线后对账单核对） |
| `cost.pricingUpdate.mode=auto`、`intervalHours=24` | 用户明确不手工维护价目；每日一次足够，失败沿用缓存（N1/N6） |
| `cost.subagents=aggregate` | 父会话看到的钱应含子代理产出，分列保留可解释性（Q4） |
| `cost.pricing.unknownModel=unpriced` | 宁可显示 `—` 也不静默套用其它模型价格（Q6） |
| `cost.maxWireTurns=200` | 投影 wire 只带最近 200 轮，防止长会话膨胀；逐请求明细按需 GET（Q18） |
| `soundSchedule.enabled=false`、`start=09:00`、`end=18:00`、`rule=legal`、`country=CN`、`timezone=null` | 默认不改动老用户的声音；主力用户在中国大陆，默认 9–18 点中国法定工作日；时区跟随宿主，出国/夏令时无需改配置 |

---

## 11. 验收标准

> 每条都要能在真机复现；`R` = `releaseDelayMs`（默认 30s）。

| ID | 前置 | 操作 | 预期 |
|---|---|---|---|
| AC-1 | 单会话 | 发起 120s 长命令 → 结束后等待 | 运行中出现断言；结束后 ≤ R+2s 消失 |
| AC-2 | 单会话 | `run_in_background` 跑 300s，等 agent idle | idle 后断言仍在；任务结束后消失 |
| AC-3 | 单会话 | 手动 `/compact` | 压缩期间断言不消失（含压缩耗时 > 60s 的情形） |
| AC-4 | 两会话 | 并发 → 结束其一 → 结束其二 | 全程仅 1 个断言；全部结束才释放 |
| AC-5 | 单会话 | 触发一次需审批的工具调用，放着不动 5 分钟 | 断言保持 |
| AC-6 | 任意 | 连续 20 次快速触发/结束 | `pgrep -c caffeinate` ≤ 1；无僵尸；最终状态正确 |
| AC-7 | 会话运行中 | 热重载插件 | 1s 内断言恢复；无重复断言 |
| AC-8 | 持有中 | `kill -9` DSH host | 5s 内断言消失 |
| AC-9 | 不支持平台 | 启动 | 无异常；一条 warning；会话功能正常 |
| AC-10 | 拔电 | `batteryPolicy=ac` | 释放；插电后重取 |
| AC-11 | 持有中 | 切换 `scope` | 断言重建；macOS 上 `PreventUserIdleDisplaySleep` 随之增减 |
| AC-12 | 卸载 | 插件管理器中卸载 | 断言立即消失；无残留进程 |
| AC-13 | 持有中 | 关闭 `enabled`（会话仍在跑） | ≤ 2s 内释放，不走防抖 |
| AC-14 | 与其它防休眠插件共存 | 两者同时持有 | 断言并存、互不影响；卸载任一方不误杀对方进程 |
| AC-15 | 提示音开启 | 用户发起的任务跑完（含 1 秒的「你好」） | 听到一次完成音，控制台/日志无异常 |
| AC-16 | 提示音开启 | 任务中按停止或触发错误结束 | 听到失败音（与完成音不同） |
| AC-17 | 关闭弹层「完成提示音」 | 跑完一个任务 | 没有声音 |
| AC-18 | 提示音开启 | `run_in_background` 的 30 秒任务跑完 | 响一次，且不早于后台进程结束 |
| AC-19 | 提示音开启，`soundOnlyUserTasks` | 自主轮次（goal）结束 | 不响 |
| AC-20 | 无播放器/静音环境 | 任务结束 | 无异常抛出，插件其余功能正常 |
| AC-21 | 断网自动重试开启 | 任务中合盖休眠（可超过 60 分钟窗口）→ 唤醒、网络恢复 | 15–30s 内该轮自动续跑（对话中出现一条 retry 用户消息），无需手动点重试 |
| AC-21b | 断网自动重试开启 | 后台任务完成通知 / 定时提醒触发的轮次中断网失败 → 网络恢复 | 15–30s 内出现一条说明「守夜自动续跑」的非空用户消息并开启新一轮继续完成；不算人类输入、不重置 3 次预算 |
| AC-22 | 断网自动重试开启 | 网络始终未恢复 | 不重试；弹层状态显示「等待网络恢复…」；恢复后才重试 |
| AC-23 | 断网自动重试开启 | 用户主动停止回合 → 关闭网络再恢复 | 不触发自动重试 |
| AC-24 | 断网自动重试开启 | 连续 3 次重试仍失败 | 停止，弹层显示「自动重试未成功」，不再尝试 |
| AC-25 | 费用统计开启 | 发一轮普通对话 | 回合页脚出现本轮金额、dock 出现累计胶囊；明细四桶之和与本轮金额一致 |
| AC-26 | 同上 | 悬停金额 200ms | 出现分项小计，移开消失；弹层打开时不显示 tooltip |
| AC-27 | 同上 | 点击金额 | 打开明细：逐请求模型/时间/token/单价/倍数/金额与计算规则；加载失败有降级提示 |
| AC-28 | 会话触发子代理 | 子代理运行与结束 | 父会话合计含子代理；「主代理/子代理」分列；运行中的子代理有标记；无法归因进 `unattributed` |
| AC-29 | 未定价模型 | 用价目外的 provider/model 发一轮 | token 照算、金额 `—`、提示配置；不回落其它模型价格 |
| AC-30 | 币种切换 | 面板切到 USD | 全部金额/单价切 USD，历史金额按各请求发生时的汇率换算展示，不重写快照 |
| AC-31 | 关闭「计费统计」 | 分别用两种入口关闭 | 页脚与胶囊隐藏；不再发起价目刷新；重新开启即时恢复 |
| AC-32 | 价目源不可用 | 断网后重启/刷新 | 用缓存或内置价目照常计价；面板标注过期与失败原因，不隐藏金额 |
| AC-33 | 隐私与依赖 | 检查外发请求与依赖 | 只访问公开价目/汇率/日历源；不上传会话内容；`package.json` 无第三方运行时依赖 |
| AC-34 | 第一方通道 | 用 DeepSeek 账号模型与小米模型各发一轮 | 两轮都按公开价目计价（小米含 v2.5 / ultraspeed 等社区表未收录的型号）；逐请求明细仍显示原始 provider；换成未知 provider 仍显示 `—` |
| AC-35 | 失败请求 | 用服务端拒绝的模型发一轮（如小米返回 400 Unsupported model） | 该轮不显示金额、不计请求数；后续成功轮正常计价 |
| AC-36 | 第三方 provider | 配一个只在 DSH 目录里有价目、公开表没有的 provider（如 HuggingFace / Google / Together）发一轮 | 金额按目录单价显示；`unpriced` 不增加；`cost.pricing.catalog: off` 后回到「未定价」 |

平台归属：**AC-1 ~ AC-14 在 macOS 上由作者逐条真机验收**；Windows / Linux 先以单元测试与命令生成验证，真机验收由使用者或 CI 补充（见 §14.3）。

验证命令：

```bash
# macOS 持有情况
pmset -g assertions | grep -A2 caffeinate
pgrep -fl "caffeinate -i -w"

# 期望：运行中恰好 1 条；空闲后无输出
```

---

## 12. 里程碑

| 阶段 | 内容 | 预估 |
|---|---|---|
| P0 | FR-1.1~1.3、FR-2、FR-3（macOS + Windows + Linux）、FR-5、FR-6、AC-1~AC-9、AC-13 | 1.5 天 |
| P1 | FR-4.2 范围热切、`batteryPolicy`、FR-8 UI 指示器、AC-10~AC-11、AC-14 | 0.5~1 天 |
| P2 | 计划任务、`minBatteryPercent`、日志导出、`-s`/`-m` 高级参数、等待审批时释放 | 按需 |
| 0.11.0 | FR-20 费用统计：投影、价目/汇率/日历服务、回合页脚 + dock 面板、逐请求明细、子代理聚合、协议 8 | 20–23 天估算（按需求 01 §14 阶段；核心 20–22 天，含子代理 +2.5 天） |
| 0.12.0 | 显示币种扩展到 18 种：语言默认、手动选择持久化、ECB/社区汇率、≈ 近似换算 | 按需增补 |

> P0 从 1 天调到 1.5 天，原因是 Linux 看门狗与 Windows holder 的脚本形态比"一行命令"复杂，且需要各自的失败路径测试。

---

## 13. 已否决方案

| 方案 | 否决理由 |
|---|---|
| 覆盖 DSH 内置终端活动 | 有终端活动几乎等价于"用户在现场"，违反 P1，且 `hasOwnerActivity` 轮询成本不低 |
| 等待审批时自动释放（首版不做） | 持久事件 `approval/asked` / `approval/decided` 可识别等待，但"用户回来前一刻释放"是真实的体验回退；首版用 `maxHoldHours` 兜底，列为 P2 可选项 |
| 用 Electron `powerSaveBlocker` | 插件跑在 `dsh-desktop-host` 子进程，拿不到主进程 API（已核实进程结构），且该方案绑定 Desktop |
| 修改系统电源计划 | 侵入性强、不可逆、需要提权（N2） |
| Fork dsh-dont-sleep | 许可证禁止发布衍生版本 |
| 每次事件增减计数 | 与 P2 冲突，易在异常路径上漂移 |

---

## 14. 待验证与待决策

### 14.1 待验证（编码前先做）

| ID | 问题 | 影响 | 办法 |
|---|---|---|---|
| V1 | `compaction` 失败/中止时是否仍发 `compaction/end` | 不发则括号永不闭合，靠 FR-5.8 兜底 | 构造一次失败压缩，观察会话事件 |
| V2 | Windows Modern Standby 下 `ES_SYSTEM_REQUIRED` 的实际效果 | Windows 能否满足 G1 | 真机 `powercfg /requests` |
| V3 | `schedule` 服务是否暴露"下次触发时间" | FR-1.4 可行性 | inspect 服务契约 |
| V4 | 临时开关状态该用 `storage` 服务还是自管 JSON 文件 | FR-6/FR-8 实现 | inspect `storage` 契约 |

### 14.2 待决策（评审时拍板）

> D1–D4 均已按建议落地（见 §10 与代码）。费用统计的 30 项决策（N1–N12、Q1–Q23）见需求 01 §16，全部已定。

| ID | 问题 | 选项 | 建议 |
|---|---|---|---|
| D1 | 默认是否允许屏幕息屏 | `system` / `display` | `system` |
| D2 | 释放防抖窗口 | 0s / 30s / 60s | 30s |
| D3 | 首版是否要 UI 指示器 | 纯 Host / 带指示器 | 纯 Host 先行，P1 加 |
| D4 | 后台任务是否默认计入 | 计 / 不计 | 计入（这是主要差异化） |

### 14.3 验证局限

| 平台 | 谁验 | 能验到什么 |
|---|---|---|
| macOS | 作者真机 | AC-1~AC-14 全部；`pmset -g assertions` 是内核账本，结论可靠 |
| Windows | 使用者 / CI | 单元测试与命令生成可验；**电源效果只能真机 `powercfg /requests` 验**，作者无法代验 |
| Linux | 使用者 / CI | 同上，`systemd-inhibit --list` 验；容器内不可验 |

结论：发布说明里必须写清"Windows / Linux 未实机验证"，不得以"已实现"代替"已验证"。

---

## 15. 实现与需求的差异（截至 0.12.0）

| 需求 | 状态 | 说明 |
|---|---|---|
| FR-20 费用统计 | ✅ 实现，自动化测试 + 真实公开源刷新验证 | 新增 `lib/cost/*`（日历/计价/来源/服务/投影）、`stayAwakeCost` 投影、回合页脚与 dock 费用面板、按需明细路由；协议 8；价目每日自动更新（DeepSeek/ECB/gov.cn + 社区回退）并持久化缓存；子代理聚合分列；GUI 交互与真实账单核对待真机（见 VERIFICATION） |
| FR-1.1 会话运行 | ✅ 实现并真机验证 | `agent/status` + `ctx.agents.list()` 对账 |
| FR-1.2 维护期 | ✅ 实现，逻辑测试覆盖 | 事件接线由 `test/wiring.test.js` 验证；真机需用户手动 `/compact` 观察 |
| FR-1.3 后台任务 | ✅ 实现，逻辑测试覆盖 | `ctx.jobs` 事件 + `jobs.list(sessionId)` 对账；真机需用户在 agent idle 时跑后台任务观察 |
| FR-1.4 计划任务 | ❌ 未实现 | 仍为 P2 |
| FR-11 更新与发布运维 | ✅ 流程落地 | 更新由 DSH 插件管理器负责（registry 安装可一键更新、失败回滚）；索引首选 GitHub raw，jsDelivr 发布后 purge；发布清单见 docs/RELEASING.md |
| FR-19 下载走势图 | ✅ 实现 | 每周自动生成 SVG 并双端同步 | 
| FR-18 快捷停止 | ✅ 实现 | 状态栏 ⏹、即时停止按钮、恢复上次 | 
| FR-17 自定义提示音 | ✅ 实现 | 三类音可自选本地文件、停止播放、状态回传，协议 6 | 
| FR-16 多语言 README | ✅ 实现 | 19 种语言文档 + 每语言示意图 + 本地化详情页（语言切换 + 三张界面预览 + QQ 群卡片），根目录仅保留中文 README | 
| FR-15 支持项目 | ✅ 实现 | 弹层二级捐赠视图 + 配置驱动通道 + README 二维码章节 | 
| FR-14 界面语言选择器 | ✅ 实现 | 弹层内 19 种语言选择，默认跟随 DSH、可插件级覆盖并持久化，方向随生效语言 | 
| FR-13 多语言 | ✅ 实现 | 19 种语言（含泰语），i18n JSON 为源、构建脚本生成、8 项测试校验；语言由弹层自管 | 
| FR-12 断网自动重试 | ✅ 实现 | TCP 探测后调用宿主 `sessionController.prompt`：普通轮次空内容 retry；`schedule` / `tool-jobs` 自动轮次发非空续跑提示（`rpcId` 登记，不重置预算）；失败码集合、探测目标、预算均可配置；真实合盖断网场景需用户在真机验收（见 VERIFICATION） |
| FR-10 提示音 | ✅ 实现 | 工作段结束（完成/失败）+ 需要你回答（提问/审批）三类音效、最短时长、仅用户任务、宿主端播放、弹层总开关 + 三种试听、提醒音配置；开关持久化 |
| FR-2 释放判定 | ✅ 实现并真机验证 | 防抖释放、竞争重算、禁用立即释放 |
| FR-3 三平台后端 | macOS ✅ 真机；Windows / Linux ✅ 实现 + 单测 | Windows/Linux 电源效果未真机验证 |
| FR-4.2 `scope` 热切换 | ✅ 实现 | 弹层切换时先起新断言再停旧的；改 `cordis.patch.yml` 的 scope 仍需要插件重载 |
| FR-5 兜底与自愈 | ✅ 实现并真机验证 | 失败退避在真机用 `kill` 断言进程验证过 |
| FR-6 配置 | ✅ 除 `batteryPolicy` / `minBatteryPercent` | 两项未实现，也未暴露，避免"配置了却不生效" |
| FR-6.2 状态文件 | ✅ 实现 | `~/.dsh/plugin-data/dsh-stay-awake/state.json`，只存弹层里的 enabled/scope/sound；原子写（tmp+rename），损坏或非法值回落默认并记 warning |
| FR-7 可观测 | 🟡 部分 | 有内存环形日志与 `/api/stay-awake` 状态；无日志导出 |
| FR-8 UI | ✅ 可交互指示器 + 设置弹层（简中/繁中/英文） | 点击状态栏「守夜」打开 `shell.overlay` 弹层：总开关、允许屏幕休眠、提示音（含完成/失败/提醒三种试听）、断网自动重试、临时保持（30 分钟 / 2 小时 / 取消）、状态详情、源码链接；面板与指示器共享单例状态，一个页面只有一个轮询 |
| FR-9 生命周期 | ✅ 实现并真机验证 | 禁用即释放、重新启用即重取、宿主 SIGKILL 不残留 |

**配置优先级**：`cordis.patch.yml` 提供默认值，弹层改过的 `enabled` / `scope` 以状态文件为准；其余参数（防抖、兜底时长、对账间隔等）只能改 patch。

**刻意偏差**：未声明 `Config` schema（不引入 schemastery），因此插件管理器没有配置表单，配置只从 `cordis.patch.yml` 生效；代价是少一个图形配置入口，收益是零第三方依赖、安装不会因依赖解析失败。

**真机验收明细**见 [VERIFICATION.md](VERIFICATION.md)。

## 附录 A 已核实的 DSH 事实（本机 0.2.2-rc.5）

| 事实 | 证据 |
|---|---|
| 会话状态事件存在 | `agent/status`、`agent/created`、`agent/disposed`（Event 目录） |
| 可全量列出运行中会话 | `ctx.agents.list()`（Service `agents`） |
| 会话事件含压缩括号 | `compaction/start`（`{compactionId, sourceCommandId?, turn}`）/ `compaction/end` |
| 会话事件含后台任务生命周期 | `job/registered` / `job/settled`，载荷 `JobRegisteredData` / `JobSettledData` |
| 会话事件含审批问答 | `approval/asked` / `approval/decided` / `approval/policy` |
| 后台任务事件与查询 | `ctx.jobs.events.subscribe()`、`ctx.jobs.list(caller?)`（Service `jobs`） |
| UI 插槽可用 | `conversation.composer.dock` 在客户端插槽树中存在 |
| 插件运行位置 | Electron 主进程 spawn 的 `dsh-desktop-host` 子进程，非 Electron 主进程 |
| DSH 自身无防休眠逻辑 | 扫描 `app.asar` 9628 个 js/json 文件，`powerSaveBlocker`/`caffeinate` 零命中 |
| macOS 断言机制有效 | 本机实测 `caffeinate -i -w <pid>` 产生 `PreventUserIdleSystemSleep` 并随进程结束消失 |
| 会话投影可用于插件 wire | `ctx.sessionProjections.register({key,stateSchema,init,apply,stateVersion,wire:{viewSchema,view}})`；handle 提供同步 `stateOf` / `readerFor`，`wire.view` 随事件重算 |
| usage 与路由随消息下发 | `assistant/message` 载荷含 `{turn,step,usage,message.source{provider,model}}`；`assistant/attempt` 的 usage 为原始 chunk；`compaction/summary` 带 provider/model/usage |
| 子代理是独立会话 | `subagent/start` / `subagent/end` 载荷为 `SubagentRunInfo`（runId/provider/parentSessionId/id/local），可在 `ctx.agents` 查询 |
| token 计量口径 | `inputTokens` 为未命中输入，另有 `cacheReadTokens` / `cacheWriteTokens` / `outputTokens`（reasoning 计入 output），与 token-meter 口径一致 |

## 附录 B 与现有插件的能力对比

| 能力 | 守夜 | dsh-dont-sleep | dsh-mac-keep-awake | dsh-nightowl |
|---|---|---|---|---|
| 会话运行保持 | ✅ | ✅ | ✅ | ✅ |
| 后台任务 | ✅ | ❌ | ❌ | ❌ |
| 维护期 | ✅ | ❌ | ✅ | ❌ |
| 默认允许息屏 | ✅ | ❌ | ✅ | ✅ |
| 释放防抖 | ✅ | ❌ | 立即 | — |
| 兜底时长 | ✅ | ❌ | 可选 | — |
| 电池策略 | ✅ | ❌ | ❌ | ❌ |
| Windows | ✅（待实机） | ✅（未实机） | ❌ | ❌ |
| UI | P1 | ✅ | ❌ | ✅ |
| 许可证 | 待定 | 禁止衍生 | MIT | MIT |
