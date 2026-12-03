# 变更记录 · Changelog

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
