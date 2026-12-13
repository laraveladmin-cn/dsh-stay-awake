# 推广与曝光材料 · Promotion kit

> 目标：提高被官方/社区发现的机会。**注意**：目前 DSH 没有「官方推荐」的申请表或审核通道——官方推荐是团队成员
> 主动点名（如 X 上的社区插件推荐系列），社区列表是自动抓取或人工精选。本文件提供可直接使用的投稿文案与渠道清单。
> 最后核对：2026-12-07。

## 1. 已完成的曝光（无需操作）

- [x] GitHub 仓库 Topic `dsh-plugin`（自动抓取入口）
- [x] awesome-dsh-plugin 社区目录（PR #20982 已合并；详情页有描述与截图）
- [x] npm 包 `@laraveladmin/dsh-stay-awake`，`description` 含 DSH 插件说明
- [x] GitHub Discussions 已开启，Showcase 首帖：
      https://github.com/laraveladmin-cn/dsh-stay-awake/discussions/1
- [x] 官方仓库「Show Your Plugins!」分类已发帖（含"非官方项目"声明）：
      https://github.com/deepseek-ai/deepseek-harness/discussions/15047
- [x] README（19 语言）、插件详情页（19 语言）、真实截图、下载走势图（每周自动更新）

## 2. 待你手动完成的动作

### 2.1 X / 社区投稿（英文，两条主帖 + 一条补充）

主帖（约 262 字符）：

```
Your DSH agent is mid-task and the laptop sleeps. Stay Awake holds the OS awake
only while unattended work runs, then releases. Done/failed/question cues,
auto-retry after offline, 19 languages. macOS/Win/Linux, MIT.
dsh plugin --profile web add @laraveladmin/dsh-stay-awake
```

补充（回复在主帖下，展示细节）：

```
Only real work counts: agent turns, background jobs, manual /compact. Releases
the instant everything finishes; zero runtime deps, one system power assertion.
Custom audio cues + dock stop button, network-retry, 19 UI languages/RTL.
https://github.com/laraveladmin-cn/dsh-stay-awake
```

建议配图：`docs/preview.webp`（真实面板截图）+ `docs/images/downloads.svg`（走势）。

### 2.2 官方渠道（GitHub 部分已完成）

- ~~官方 GitHub Discussions：https://github.com/deepseek-ai/deepseek-harness/discussions~~
  → 已由维护者代为发布到 **Show Your Plugins!** 分类：https://github.com/deepseek-ai/deepseek-harness/discussions/15047
  （发帖标题用本仓库 Discussions 首帖标题，正文见 `docs/PROMOTION.md` 第 3 节；**不要**声称"官方推荐"）
- 关注官方公告的「官方插件市场 + 作者扶持计划」（token 赠助、技术讨论支持、作品推广）：开放申请后按表单提交，
  材料直接复用第 3 节描述 + 第 1 节链接。

### 2.3 其他社区目录（可选，需要 PR 或按其 CONTRIBUTING 操作）

| 目录 | 入口 | 方式 |
| --- | --- | --- |
| awesome-dsh-plugin | https://github.com/awesome-dsh-plugin/awesome-dsh-plugin | 已收录 ✅ |
| awesome-deepseek-harness | https://github.com/Dominic789654/awesome-deepseek-harness | 按 CONTRIBUTING 提 PR |
| 1024 Store / 其他 awesome 列表 | 见各自仓库 CONTRIBUTING | 多为 topic 自动抓取，无需重复提交 |
| dsh-plugin.org / dsh-market-pro | 各自提交入口 | 可选 |

> 规则会变，提交前以对应仓库 `CONTRIBUTING.md` 为准。

## 3. GitHub Discussions 展示帖（已发布 #1，可复用到官方讨论区）

### English

**Stay Awake — keep the machine awake only while DSH has unattended work (macOS / Windows / Linux)**

Long DSH turns die quietly when the OS idles: processes suspend, streams drop, model requests time out, background
builds stop halfway. Stay Awake holds exactly one system power assertion while work is running — agent turns,
background jobs, manual `/compact` — and releases it the moment everything finishes.

```bash
dsh plugin --profile web add @laraveladmin/dsh-stay-awake
```

- Real work, not "session running": agent turns, background jobs and manual compaction all count.
- Automatic release with debounce and a hold cap; nothing to remember.
- Cues you'll notice: completion / failure / needs-your-answer; custom local audio per cue; dock stop button.
- Network-retry: a turn that died with the connection is retried once the network is back (bounded).
- 19 UI languages incl. RTL; light/dark; panel language follows DSH or can be pinned.
- macOS / Windows / Linux, zero runtime dependencies, MIT, 148 tests.

Only system effect is the power assertion; the plugin reads agent/job/session events and keeps its own tiny
`state.json`. No telemetry; the optional reachability probe is a TCP connect to a host you configure.

Links: repo https://github.com/laraveladmin-cn/dsh-stay-awake · npm
https://www.npmjs.com/package/@laraveladmin/dsh-stay-awake · listing
https://awesome-dsh-plugin.com/p/laraveladmin-cn/dsh-stay-awake/

### 中文

只在 DSH 有「无人值守仍在继续」的工作（会话执行、后台任务、手动压缩）时保持系统不休眠，工作结束自动释放；
断网失败在恢复后自动重试；完成 / 失败 / 需要你回答时各响不同提示音，可换成本地音频并随时停止；19 种界面语言、
支持 RTL。macOS / Windows / Linux，零运行时依赖，MIT，148 项测试。

> 诚实声明：这是社区插件，收录于社区目录；**不是** DeepSeek 官方产品，也未获官方推荐。

## 4. 不要做的事

- 不要在任何地方写「DeepSeek Harness 官方推荐」——除非官方账号亲自发布过、并能给出链接；
- 不要用「官方审核通过」描述社区目录收录；
- 不要在提审材料里承诺未验证的平台行为（Windows/Linux 提示音与保活只做过程序化验证）。
