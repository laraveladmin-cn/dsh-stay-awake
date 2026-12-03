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

## 复现命令

```bash
# 持有情况（macOS）
pmset -g assertions | grep -A2 'caffeinate command-line tool'
pgrep -fl 'caffeinate -i -w'

# 自动化测试
node --test test/*.test.js
node --test test/integration/macos-assertion.test.js
```
