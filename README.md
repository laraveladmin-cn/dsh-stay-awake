# 守夜 · Stay Awake

**DeepSeek Harness 插件：只在「无人值守但仍需继续的工作」存在时保持机器不休眠，工作结束自动释放。**

`@laraveladmin/dsh-stay-awake` · [仓库](https://gitee.com/laravel-admin/dsh-stay-awake) · macOS / Windows / Linux

<p>
  <img alt="version" src="https://img.shields.io/badge/version-0.1.0-blue">
  <img alt="platform" src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-4c6ef5">
  <img alt="license" src="https://img.shields.io/badge/license-MIT-green">
</p>

> English documentation: [jump to English](#english)

---

## 它解决什么

DSH 跑长任务时你离开电脑，系统按空闲策略休眠：进程被挂起、流式连接断开、模型请求超时、后台构建只跑了一半。系统不知道"这个进程还在干活"，**守夜**替它知道——有工作在跑就钉住，没有就松开，不需要你记得开，也不需要你记得关。

## 「还在干活」的判定

已有方案通常把「任务」等同于「会话 running」。而 DSH 里至少三种状态是**会话不 running、工作仍在继续**：

| 活跃源 | 数据来源 | 为什么必须单独处理 |
|---|---|---|
| 会话运行中 | `agent/status` + `ctx.agents.list()` | 主路径：LLM 流式输出、工具执行 |
| 后台任务 | `ctx.jobs` + 持久事件 `job/registered` / `job/settled` | `run_in_background` 的进程在 agent idle 后继续跑 |
| 维护期 | 会话事件 `compaction/start` → `compaction/end` | 手动 `/compact` 时 `Agent.status` 误报 idle |

判定为纯函数：`wanted = enabled && (会话 + 维护期 + 后台任务 > 0)`。全局只持有一个系统电源断言。

## 释放与自愈

- **释放防抖**：最后一个工作结束后等 30 秒再释放，避免回合间隙误放；期间来了新工作就取消。
- **兜底时长**：单次断言最长 8 小时，到时立即重建（不是放弃），长任务不受影响。
- **崩溃安全**：断言进程绑定 DSH 宿主——macOS `caffeinate -w <pid>`、Windows stdin EOF、Linux 宿主看门狗，宿主崩溃不会把机器永久钉住。
- **失败重试**：断言进程意外退出时按 1s→60s 退避重试，永不放弃，也不会刷屏。
- **周期对账**：每 60 秒用实时注册表校正一次，覆盖事件丢失与热重载。

## 安装

**从本地目录安装**（当前推荐，尚未发布到包仓库）：

1. 克隆仓库到本机。
2. 打开 DSH → **插件（Plugins）** → **添加插件（Add plugin）**，选择仓库目录。
3. 刷新会话页面，输入框下方的状态栏出现「守夜」指示器。

或用插件管理器：

```text
plugin_manager action: install_bundle target: /absolute/path/to/dsh-stay-awake
```

## 配置

在 profile 的 `cordis.patch.yml` 里按行 id 覆盖：

```yaml
- id: stay-awake
  name: '@laraveladmin/dsh-stay-awake'
  config:
    enabled: true                # 总开关
    scope: system                # system = 只防系统休眠；display = 连屏幕一起防
    releaseDelayMs: 30000        # 释放防抖（毫秒），0 = 立即释放
    maxHoldHours: 8              # 单次断言最长小时数，0 = 不限制
    includeBackgroundJobs: true  # 后台任务计入
    includeMaintenance: true     # 手动 /compact 计入
    reconcileSeconds: 60         # 对账间隔，0 = 关闭
    maxMaintenanceMinutes: 120   # 维护期括号的最长有效期
    caffeinatePath: /usr/bin/caffeinate   # 仅 macOS，高级覆盖
```

非法值会回落到默认值并记一条 warning，不会导致插件加载失败。

## 怎么确认它在工作

界面：输入框下方状态栏（`activity` / `usage` 之后）的「守夜 · 保持中 / 未保持 / 释放中 / 异常 / 状态未知」，悬停可看活跃源、后端、已持续时长与版本。v0.1 的指示器是只读的，不提供点击操作。

命令行：

```bash
# macOS：运行中应恰好有一条断言，空闲后应无输出
pmset -g assertions | grep -A2 caffeinate
pgrep -fl "caffeinate -i -w"
```

```powershell
# Windows
powercfg /requests
```

```bash
# Linux
systemd-inhibit --list
```

## 边界与限制

**挡不住的**（任何用户态方案都一样）：合盖休眠、手动点「睡眠」、低电量强制睡眠、企业 MDM 策略。macOS 合盖时要继续跑，只能靠「插电 + 外接显示器」进入合盖模式。WSL 内只能约束 WSL，管不到 Windows 宿主。

**验证范围**：macOS 为作者真机验收平台（逐条证据见 [docs/VERIFICATION.md](docs/VERIFICATION.md)）；Windows / Linux 提供实现与单元测试，电源效果需在对应真机用上面的命令确认。发布说明不会用「已实现」代替「已验证」。

**不做的**：不修改系统电源计划、不申请提权、不联网、不读取会话内容、不写任何本地文件（状态全在内存，重启即重置）。

## 多语言

- 状态栏指示器跟随 DSH 当前语言，内置简体中文与英文，其余语言回退到英文。
- 插件管理器中的标题与说明同样提供中英文（`locale/zh.json`、`locale/en.json`）。

## 开发

```bash
node --test test/*.test.js              # 38 个单元 + 接线测试，无需 DSH 运行时
node --test test/integration/*.test.js  # macOS 真机集成测试（真实 caffeinate + 内核账本）
```

代码结构：

```
index.js          宿主入口：事件接线、对账、路由、生命周期
client.js         浏览器半边：状态栏指示器（含中英文字典）
lib/config.js     配置校验与默认值
lib/activity.js   活跃源记账（纯数据结构）
lib/controller.js 断言状态机（可注入时钟与 power）
lib/platform.js   三平台命令行生成（纯函数）
lib/power.js      断言进程生命周期
lib/server.js     同源状态路由
docs/REQUIREMENTS.md  需求规格与验收标准
docs/VERIFICATION.md  真机验证记录与未验证项
test/             单元测试与接线测试
test/integration/ 真机集成测试（macOS）
```

---

## English

**A DeepSeek Harness plugin that keeps the machine awake only while unattended work is still running, then releases automatically.**

### Why

Long DSH tasks die quietly when the machine idle-sleeps: processes are suspended, streams drop, requests time out, and background builds stop halfway. The OS cannot tell that the work is still alive — this plugin can.

### What counts as work

| Source | Signal | Why it needs its own handling |
|---|---|---|
| Running agent turns | `agent/status` + `ctx.agents.list()` | Streaming and tool execution |
| Background jobs | `ctx.jobs` + durable `job/registered` / `job/settled` | `run_in_background` keeps running after the agent idles |
| Maintenance | session events `compaction/start` → `compaction/end` | `Agent.status` reports idle during a manual `/compact` |

`wanted = enabled && (agents + maintenance + jobs > 0)`, and exactly one system power assertion is held process-wide.

### Behaviour

- **Release debounce** (30s): a new turn cancels the pending release.
- **Hold cap** (8h): the assertion is rebuilt, never abandoned.
- **Crash safety**: the assertion dies with the DSH host (`caffeinate -w <pid>` on macOS, stdin EOF on Windows, a host watchdog on Linux).
- **Retry ladder**: 1s → 60s backoff, never gives up, logs once per failure round.
- **Reconciliation**: every 60s from the live registry, covering missed events and reloads.

### Install

Clone the repository, then **Plugins → Add plugin** and pick the directory (or use `plugin_manager action: install_bundle`). The indicator appears in the composer status bar, after the shipped `activity` and `usage` entries. It is read-only in v0.1.

### Configure

```yaml
- id: stay-awake
  name: '@laraveladmin/dsh-stay-awake'
  config:
    enabled: true
    scope: system              # system = allow display sleep; display = keep the screen on too
    releaseDelayMs: 30000
    maxHoldHours: 8
    includeBackgroundJobs: true
    includeMaintenance: true
    reconcileSeconds: 60
    maxMaintenanceMinutes: 120
```

Invalid values fall back to defaults with a warning; a bad config never blocks loading.

### Verify

```bash
pmset -g assertions | grep -A2 caffeinate   # macOS
powercfg /requests                          # Windows
systemd-inhibit --list                      # Linux
```

### Limitations

Lid close, manual sleep, critical battery, and MDM policies still win — no user-space tool can block them. On WSL the plugin can only inhibit inside the distribution, not the Windows host. macOS was verified on real hardware by the author; Windows and Linux ship with implementations and unit tests, and their power effect must be confirmed on the corresponding machine.

The indicator reports one of: holding, not holding, releasing, error, unknown (host unreachable), or off.

### Internationalization

The composer indicator follows the active DSH locale with built-in Simplified Chinese and English (unknown locales fall back to English); the plugin manager title and description are localized as well.

### License

MIT
