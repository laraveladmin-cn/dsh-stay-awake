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
| `node --test test/*.test.js` | **30 passed** | 配置校验、活跃源记账、三平台命令生成、状态机（防抖/重建/退避/禁用/不支持平台） |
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

## 未验证（明确记录，不代替验证）

| ID / 项 | 原因 | 何时可验 |
|---|---|---|
| AC-2 后台任务单独持有 | 验证需要「会话已 idle 但后台任务仍在跑」，而验收时本会话始终处于 running | 用户结束对话后用 `run_in_background` 跑一个 300s 任务观察 |
| AC-3 手动 `/compact` 期间保持 | `/compact` 是用户命令，Agent 无法自行触发 | 用户手动压缩时观察 |
| AC-5 等待审批时保持 | 审批等待期间会话本就 running，无法与普通运行区分 | 人工验证 |
| AC-9 不支持平台 | 本机为 macOS，无法构造 | Linux 容器/CI |
| AC-10 电池策略 | P1 未实现 | — |
| AC-11 运行中切换 `scope` | P1 未实现热切换（配置需重载） | — |
| UI 指示器渲染 | 需要浏览器刷新后目视确认 | 用户刷新页面查看 |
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
