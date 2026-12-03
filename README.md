# 守夜 · Stay Awake

**DeepSeek Harness 插件：只在「无人值守但仍需继续的工作」存在时保持机器不休眠，工作结束自动释放。**

`@laraveladmin/dsh-stay-awake` · [仓库](https://gitee.com/laravel-admin/dsh-stay-awake) · 状态：需求阶段 v0.1（尚未实现）

<p>
  <img alt="platform" src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-4c6ef5">
  <img alt="status" src="https://img.shields.io/badge/status-spec%20review-orange">
  <img alt="license" src="https://img.shields.io/badge/license-TBD-lightgrey">
</p>

> English: a DeepSeek Harness plugin that keeps your machine awake only while unattended work is still running — agent turns, background jobs, manual compaction — then releases automatically. macOS, Windows and Linux. No native modules, no privileges, no telemetry.

---

## 为什么需要它

DSH 在跑长任务时你离开电脑，系统按空闲策略休眠：进程被挂起、流式连接断开、模型请求超时、后台构建只跑了一半。回来看到的是一个停在半小时前的会话。

系统本身不会知道"这个进程还在干活"。**守夜**替它知道：只看"有没有尚未完成、且没人在看着的工作"，有就钉住，没有就松开——不需要你记得开，也不需要你记得关。

## 与其他插件的差别

已有的几个插件把「任务」等同于「会话处于 running」。而 DSH 至少有三种状态是**会话不 running、但工作仍在继续**：

| 场景 | 会话状态 | 守夜 | dsh-dont-sleep | dsh-mac-keep-awake |
|---|---|---|---|---|
| 会话跑长命令 | running | ✅ | ✅ | ✅ |
| `run_in_background` 后台任务 | idle | ✅ | ❌ | ❌ |
| 手动 `/compact` 维护期 | idle（状态谎报） | ✅ | ❌ | ✅ |
| 默认允许屏幕息屏 | — | ✅ | ❌ | ✅ |
| 释放防抖 / 兜底时长 / 电池策略 | — | ✅ | ❌ | 部分 |
| 平台 | — | macOS · Windows · Linux | macOS · Win · Linux | macOS |

> 对比基于各仓库 2026-12-03 的公开说明，只描述能力差异，不评价实现质量。

## 判定规则

```text
wanted = enabled && (运行中会话 > 0 || 维护期会话 > 0 || 后台任务 > 0)
```

- **有工作** → 持有系统电源断言（全局最多一个）
- **没工作** → 等一个防抖窗口（默认 30s）再释放，避免回合间隙误放
- **DSH 崩了** → 断言随持有进程一起消失，不会把机器永久钉住

## 平台能力

| 平台 | 后端点 | 状态 |
|---|---|---|
| macOS | `caffeinate -i -w <pid>` | 待实现（机制已实测有效） |
| Windows | `SetThreadExecutionState` holder | 待实现（Modern Standby 需真机验证） |
| Linux | `systemd-inhibit` | 待实现 |

**挡不住的**：合盖休眠、主动点"睡眠"、低电量强制睡眠、企业 MDM 策略。任何用户态方案都一样。

## 安装

尚未发布。实现完成后通过 DSH 插件管理器安装本地目录或包。

```bash
git clone https://gitee.com/laravel-admin/dsh-stay-awake.git
```

```text
plugin_manager action: install_bundle target: <克隆后的本地目录 | @laraveladmin/dsh-stay-awake>
```

## 配置（草案）

```yaml
- id: stay-awake
  name: '@laraveladmin/dsh-stay-awake'
  config:
    enabled: true
    scope: system            # system = 允许屏幕息屏；display = 连屏幕一起防
    releaseDelayMs: 30000
    maxHoldHours: 8
    includeBackgroundJobs: true
    includeMaintenance: true
```

完整清单、默认值理由与验收标准见 [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md)。

## 验证方式

```bash
# macOS：运行中应恰好有一条断言，空闲后应无输出
pmset -g assertions | grep -A2 caffeinate
```

## 文档

| 文件 | 内容 |
|---|---|
| [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md) | 需求规格：功能/非功能需求、场景矩阵、状态机、验收标准、待决策项 |

## 许可证

待定（倾向 MIT）。在确定前，本仓库不授权分发修改版本。
