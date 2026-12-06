# 守夜 · Stay Awake

**DeepSeek Harness 插件：只在「无人值守但仍需继续的工作」存在时保持机器不休眠，工作结束自动释放。**

**简体中文** · [繁體中文](https://github.com/laraveladmin-cn/dsh-stay-awake/blob/main/docs/readme/zh-Hant.md) · [English](https://github.com/laraveladmin-cn/dsh-stay-awake/blob/main/docs/readme/en.md) · [العربية](https://github.com/laraveladmin-cn/dsh-stay-awake/blob/main/docs/readme/ar.md) · [Deutsch](https://github.com/laraveladmin-cn/dsh-stay-awake/blob/main/docs/readme/de.md) · [Español](https://github.com/laraveladmin-cn/dsh-stay-awake/blob/main/docs/readme/es.md) · [Français](https://github.com/laraveladmin-cn/dsh-stay-awake/blob/main/docs/readme/fr.md) · [हिन्दी](https://github.com/laraveladmin-cn/dsh-stay-awake/blob/main/docs/readme/hi.md) · [Bahasa Indonesia](https://github.com/laraveladmin-cn/dsh-stay-awake/blob/main/docs/readme/id.md) · [Italiano](https://github.com/laraveladmin-cn/dsh-stay-awake/blob/main/docs/readme/it.md) · [日本語](https://github.com/laraveladmin-cn/dsh-stay-awake/blob/main/docs/readme/ja.md) · [한국어](https://github.com/laraveladmin-cn/dsh-stay-awake/blob/main/docs/readme/ko.md) · [Nederlands](https://github.com/laraveladmin-cn/dsh-stay-awake/blob/main/docs/readme/nl.md) · [Polski](https://github.com/laraveladmin-cn/dsh-stay-awake/blob/main/docs/readme/pl.md) · [Português](https://github.com/laraveladmin-cn/dsh-stay-awake/blob/main/docs/readme/pt.md) · [Русский](https://github.com/laraveladmin-cn/dsh-stay-awake/blob/main/docs/readme/ru.md) · [ไทย](https://github.com/laraveladmin-cn/dsh-stay-awake/blob/main/docs/readme/th.md) · [Türkçe](https://github.com/laraveladmin-cn/dsh-stay-awake/blob/main/docs/readme/tr.md) · [Tiếng Việt](https://github.com/laraveladmin-cn/dsh-stay-awake/blob/main/docs/readme/vi.md)

`@laraveladmin/dsh-stay-awake` · macOS / Windows / Linux

<p>
  <img alt="version" src="https://img.shields.io/badge/version-0.10.6-blue">
  <img alt="platform" src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-4c6ef5">
  <img alt="ci" src="https://github.com/laraveladmin-cn/dsh-stay-awake/actions/workflows/ci.yml/badge.svg">
  <img alt="license" src="https://img.shields.io/badge/license-MIT-green">
  <a href="https://www.npmjs.com/package/@laraveladmin/dsh-stay-awake"><img alt="npm monthly downloads" src="https://img.shields.io/npm/dm/@laraveladmin/dsh-stay-awake"></a>
  <a href="https://www.npmjs.com/package/@laraveladmin/dsh-stay-awake"><img alt="npm total downloads" src="https://img.shields.io/npm/dt/@laraveladmin/dsh-stay-awake"></a>
</p>

---

## 它解决什么

DSH 跑长任务时你离开电脑，系统按空闲策略休眠：进程被挂起、流式连接断开、模型请求超时、后台构建只跑了一半。系统不知道「这个进程还在干活」，**守夜**替它知道——有工作在跑就钉住，没有就松开，不需要你记得开，也不需要你记得关。

## 「还在干活」的判定

已有方案通常把「任务」等同于「会话 running」。而 DSH 里至少三种状态是**会话不 running、工作仍在继续**：

| 活跃源 | 数据来源 | 为什么必须单独处理 |
|---|---|---|
| 会话运行中 | `agent/status` + `ctx.agents.list()` | 主路径：LLM 流式输出、工具执行 |
| 后台任务 | `ctx.jobs` + 持久事件 `job/registered` / `job/settled` | `run_in_background` 的进程在 agent idle 后继续跑 |
| 维护期 | 会话事件 `compaction/start` → `compaction/end` | 手动 `/compact` 时 `Agent.status` 误报 idle |

判定为纯函数：`wanted = enabled && (会话 + 维护期 + 后台任务 > 0)`。全局只持有一个系统电源断言。

## 提示音

三种时机各响一声，不用盯着屏幕——声音在**运行 DSH 的这台机器**上播放，窗口最小化也听得到。

- **音量**：音效仍是原来的系统提示音（macOS `Glass` / `Basso` / `Ping`，Linux freedesktop，Windows 系统音），
  音色不变；macOS 会把它**缓存成一份峰值归一化的 WAV** 再播放（实测 Glass 从约 -14.5 dBFS 提到约 -0.5 dBFS，
  +14 dB 左右），所以是被音乐盖不住的大声版同一声音，而不是换了音源。响度交给**系统音量**；
  `soundVolume` 默认 `1`（= 该平台上能做的最大），设更小才会更小声；自定义音效文件仍按原样播放。
  若归一化转换失败（如系统缺少 `afconvert`），会**回退为直接播放原系统音**，不会静音。
- **完成**：一次「工作段」（从有工作到全部结束）结束时响一次，含后台任务与多会话。
- **失败**：只有这一轮**真的报错**（`error`）才响。你主动按停止、审批被拒、子代理被父轮次收尾、`max-tokens`/`forked` 这类结束都不算失败；一个工作段里有多个回合时，以**最后一个普通会话回合**的结果为准，重试成功不会还响失败音。
- **需要你回答**：agent 用 `ask_user_question` 提问、或工具调用等审批时立刻响——这是唯一一个「回合还没结束也响」的情况，否则它会一直静默等你。检测方式是每 1.5 秒读一次宿主的 `sessionState.pendingInput`（本地、不联网）；单声响容易被错过，所以**在你回答之前每 20 秒重复一次**（最多 10 分钟），一旦回答就立刻停。
- **自定义提示音**：弹层 →「提示音设置 → 管理」，可分别为「完成 / 失败 / 提醒」选择本地音频
  （WAV / MP3 / M4A / OGG / AIFF / FLAC，≤ 5 MB）；文件会复制到插件数据目录，原文件移动或删除不影响播放；
  选好后立即生效并持久化，随时可「恢复默认」。macOS 上 OGG/FLAC 会先自动转成 WAV。
- **状态栏快捷停止**：播放中时，状态栏「守夜」胶囊右侧会出现一个 ⏹ 图标，点一下立即停止（不会打开弹层，
  也不改变胶囊宽度）；播放结束后最多 1.5 秒收起，避免短音闪烁。
- **恢复上次**：「恢复默认」不会丢掉刚才那份自定义音，原位置会出现「恢复上次」按钮，一键换回，不必重新选文件。
- **停止播放**：同一时刻只播一个提示音（新的提示会先停掉正在播的那个）；长音频**默认播完为止**，
  弹层里随时可点「停止播放」；需要防呆时可设置 `soundMaxSeconds`（>0 表示最多播放多少秒，0 = 不限制）。
- **你主动停止**：静音。你就在键盘前按的停止，不需要"过来看看"，也不会再误响完成音。
- **目标（goal）/自主任务**：阶段完成保持静音；整个 goal 结束（activation 解除）后的那一整段结束才响一次；中途需要你回答/审批时照常响。
- 短于 20 秒的任务不响；goal/定时任务等自主轮次不响，避免连响（但提问/审批仍然会提醒你）。
- 弹层「提示音」总开关控制全部三种；旁边三个小按钮「完成 / 失败 / 提醒」可分别试听。
- 音效文件、音量、最短时长、是否提醒提问在 `cordis.patch.yml` 配置。

## 断网自动重试

合盖休眠会让正在跑的那一轮断网失败：DSH 自己会按 `TRANSPORT` / `TIMEOUT` 退避重试 5 次，仍失败就停下等你点「重试」。这个功能在**网络恢复后替你按下那个按钮**。

- **触发条件**：某一轮以网络类错误结束（默认 `TRANSPORT` / `TIMEOUT`），且这一轮有你发出的输入、也真的发起过模型请求。用户主动中断、等待审批、限流/服务端错误都不会触发。
- **生效时机**：每 15 秒对 `api.deepseek.com:443` 做一次 **TCP 连接探测**——只建连，不发任何数据、不读会话内容；通了才重试。宿主休眠时定时器本来就会暂停，唤醒后 Wi-Fi 还没连上就继续等。
- **重试方式**：等价于界面上的「重试」按钮——发一条**空内容的 retry 消息**重跑失败的那一步，不会往对话里塞文字，也不会重放已完成的工具调用。
- **上限**：每个会话每次故障最多自动重试 **3 次**、**60 分钟**内有效；你在这期间自己发了消息、或这一轮后来成功完成，计数就重置。子代理会话不处理（由父会话负责）。
- **关掉即取消**：关闭弹层里的开关会立即清空等待队列；宿主重启后不保留待重试队列。
- **依赖**：需要 DSH 的 `sessionController` 服务（桌面版与 Web 版都提供）；拿不到时功能静默降级，不影响保活与提示音。

## 释放与自愈

- **释放防抖**：最后一个工作结束后等 30 秒再释放，避免回合间隙误放；期间来了新工作就取消。
- **兜底时长**：单次断言最长 8 小时，到时立即重建（不是放弃），长任务不受影响。
- **崩溃安全**：断言进程绑定 DSH 宿主——macOS `caffeinate -w <pid>`、Windows stdin EOF、Linux 宿主看门狗，宿主崩溃不会把机器永久钉住。
- **失败重试**：断言进程意外退出时按 1s→60s 退避重试，永不放弃，也不会刷屏。
- **周期对账**：每 60 秒用实时注册表校正一次，覆盖事件丢失与热重载。

## 效果预览

真实运行截图（macOS + 简体中文，DSH 亮色主题）：

![设置弹层效果预览截图：状态栏指示器、开关、提示音、断网重试与界面语言](https://cdn.jsdelivr.net/npm/@laraveladmin/dsh-stay-awake/docs/preview.png)

> 截图为开发期版本（弹层底部显示宿主版本号 v0.6.0），控件与线上 0.7.x 一致；关闭弹层后底部状态栏仍有「守夜 · 保持中」指示器。

## 界面

**状态栏指示器**（输入框下方，`activity` / `usage` 之后）：

![状态栏指示器示意](https://cdn.jsdelivr.net/npm/@laraveladmin/dsh-stay-awake/docs/images/indicator.zh.svg)

**设置弹层**（点击指示器展开）：

![设置弹层示意](https://cdn.jsdelivr.net/npm/@laraveladmin/dsh-stay-awake/docs/images/panel.zh.svg)

> 以上为按实际布局绘制的**示意图**，实际配色随 DSH 亮/暗主题变化；文字与控件与实现一致。
> 真实截图需要在本机 GUI 中截取，仓库暂未收录。
>
> DSH 插件页的详情页会显示 `docs/preview.svg`（无文字功能预览图，`meta.detail` 指向 `docs/DETAIL*.md`）。

## 安装

**前置条件**：DSH 0.2.x（Desktop 或 `dsh web`）。插件零第三方运行时依赖，不需要 Node 工具链。

已发布到 npm：[`@laraveladmin/dsh-stay-awake@0.10.6`](https://www.npmjs.com/package/@laraveladmin/dsh-stay-awake)

### 方式一：从 npm 安装（推荐）

在 DSH 会话里执行：

```text
plugin_manager action: install_bundle target: @laraveladmin/dsh-stay-awake
```

然后**刷新会话页面**（macOS `Cmd + R`，Windows `Ctrl + R`），输入框下方状态栏出现 `☾ 守夜 · …` 即安装成功。

### 方式二：从 Discover 安装（自建索引源）

DSH 默认不带任何索引源。添加本项目随 npm 包发布的索引文件后，就能在 **Discover** 里搜索并安装：

1. 打开 **插件（Plugins）** → **更多** → **实验性插件**，打开「自定义插件索引」。
2. 切到 **Discover** → **添加索引源**，粘贴：

   ```text
   https://raw.githubusercontent.com/laraveladmin-cn/dsh-stay-awake/main/market/index.json
   ```

3. 搜索「守夜」或 `dsh-stay-awake`，选择版本安装。

> 索引是插件市场的 format 1 文档，随每次发布更新，已用 DSH 自带校验器验证。
> 备用地址：jsDelivr `https://cdn.jsdelivr.net/npm/@laraveladmin/dsh-stay-awake/market/index.json`（发布后需缓存刷新才见到新版本）；
> 或把版本号写死：`https://registry.npmmirror.com/@laraveladmin/dsh-stay-awake/0.10.6/files/market/index.json`

### 方式三：DSH 界面安装（从本地源码目录）

想自己改代码、或暂时不用 npm 时：

1. 克隆仓库：

   ```bash
   git clone https://gitee.com/laravel-admin/dsh-stay-awake.git
   ```

2. 打开 DSH，进入 **插件（Plugins）** 页面。
3. 点 **添加插件（Add plugin）**，选择克隆下来的目录（必须是含 `package.json` 的那一层）。
4. 安装完成后**刷新会话页面**（macOS `Cmd + R`，Windows `Ctrl + R`）。

### 方式四：让 AI 帮你装

把这句话发给 DSH 里的 AI：

> 帮我把 @laraveladmin/dsh-stay-awake 安装到当前 DSH profile（或从 https://gitee.com/laravel-admin/dsh-stay-awake 克隆后安装）。

### 安装后自检

| 检查 | 预期 |
|---|---|
| 状态栏 | 出现「守夜」指示器 |
| 插件管理页 | 出现「守夜」条目，标题与说明随界面语言切换 |
| macOS 断言 | 会话运行中 `pmset -g assertions \| grep caffeinate` 有输出 |
| 空闲释放 | 会话结束后约 30 秒，上面命令无输出 |

## 更新

更新方式取决于当初怎么装的：

| 安装方式 | 怎么更新 |
|---|---|
| **从 npm / 插件管理器**（推荐） | 打开 **插件（Plugins）** 页：有新版时工具栏会提示有插件可更新，卡片显示 **Update available**，点更新并确认即可。DSH 的 `pluginManager.updateBundle` 会先校验目标版本存在、声明了 bundle、且兼容当前 DSH；失败自动回滚到原版本。没有 HMR 的 profile 会提示重启 |
| **从 Discover（索引源）** | 索引更新后条目会显示已安装版本与新版本，安装新版本即完成更新 |
| **从 Git 地址** | 更新到新的 commit（DSH 只接受固定到完整 commit 的 Git 目标） |
| **从本地目录（`link:`）** | 没有版本概念：`git pull` 后插件热重载；需要时按提示重启 DSH |

几点要知道：

- **配置不会丢**：更新只替换插件包，`cordis.patch.yml` 里的 config 与插件状态文件（`~/.dsh/plugin-data/dsh-stay-awake/state.json`）都保留。
- **更新会保存为精确版本**：DSH 更新后把依赖写成确切版本，不会自动跟随 latest，下次有新版本仍需手动更新。
- **插件自己不会联网检查更新**：刻意如此（承诺不联网），更新检测交给 DSH 插件管理器。
- 当前版本：弹层底部有 `vX.Y.Z`；最新发布版本可用 `npm view @laraveladmin/dsh-stay-awake version` 查看。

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
    sound: true                  # 提示音总开关（弹层开关）
    soundOnError: true           # 失败/中断用不同音效
    soundMinSeconds: 20          # 短于该时长不响，0 = 都响
    soundOnlyUserTasks: true     # 只响用户发起的任务，自主轮次不响
    soundOnQuestion: true        # 提问/等待审批时提醒（默认开，无独立开关）
    questionSound: ''            # 自定义「提醒」音文件（绝对路径）
    questionRepeatSeconds: 20    # 未回答时每隔多久再响一次，0 = 只响一次
    questionRepeatMaxMinutes: 10 # 最多重复多久
    language: null               # 界面语言覆盖，null = 跟随 DSH（弹层里改）
    supportChannels:             # 捐赠渠道，面板底部爱心 → 支持项目
      - { id: alipay, image: https://www.laraveladmin.cn/dist/img/alipay.jpg }
      - { id: wechat, image: https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg }
      # 每个通道可选 fallbackImages：主图加载失败时按顺序尝试镜像（README 下方有说明）
    questionPollMs: 1500         # 多久查一次「是否在等你回答」
    soundVolume: 1               # 0~3，1 = 最大限度（macOS 归一化系统音后播放）；调小只会更小声
    soundMaxSeconds: 0           # 长音频上限秒数，0 = 播完为止（弹层「停止播放」随时可停）
    successSound: ''             # 自定义完成音文件（绝对路径，默认用内置归一化音）
    errorSound: ''               # 自定义失败音文件
    autoResume: true             # 断网自动重试（弹层开关）
    autoResumeCodes: [TRANSPORT, TIMEOUT]   # 触发自动重试的失败码
    autoResumeProbeHost: api.deepseek.com   # 探测目标（TCP，不发送数据）
    autoResumeProbePort: 443
    autoResumeProbeIntervalMs: 15000        # 探测间隔
    autoResumeWindowMinutes: 60             # 失败后多久内仍然自动重试
    autoResumeMaxAttempts: 3                # 每次故障最多自动重试几次
```

非法值会回落到默认值并记一条 warning，不会导致插件加载失败。

## 使用

**日常不需要任何操作**：插件自己判断有没有工作。下面是你可能需要手动做的几件事。

### 看状态

- 状态栏文案：`守夜 · 保持中 / 未保持 / 释放中 / 异常 / 状态未知`。
- 点「守夜」：打开设置弹层，里面能看到活跃源（会话 / 维护 / 后台任务）、范围、后端、已持续时长、错误原因与版本号。

### 设置弹层

点状态栏的「守夜」图标或文字，面板会从状态栏**右侧上方弹出**，与 `activity` / `usage` 的弹层使用同一套表面、圆角、阴影与排版（DSH 的浮动面板样式）：

| 项 | 作用 |
|---|---|
| 总开关 | 关掉后立即释放断言，不再自动保持 |
| 允许屏幕休眠 | 开 = 只防系统休眠；关 = 连屏幕一起保持 |
| 提示音 | 完成 / 失败 / 需要你回答时各响一声；旁边三个按钮可分别试听 |
| 断网自动重试 | 网络恢复后自动重试因断网失败的那一轮（默认开） |
| 界面语言 | 跟随 DSH 或单独指定插件文案语言（19 种，母语名＋当前语言译名） |
| 临时保持 | 30 分钟 / 2 小时 / 取消，用于临时不想让机器睡 |
| 状态区 | 活跃源、范围、后端、已持续时长、错误原因 |
| 底部 | 高级参数在哪改、支持项目（爱心）、源码链接、版本号 |
| 支持项目 | 点爱心进入捐赠视图：支付宝 / 微信收款码标签页，图片懒加载；点击二维码可在**应用内放大预览**（不跳浏览器），另有「打开原图」显式外链 |

弹层里改的**总开关**与**屏幕休眠偏好**会写入 `~/.dsh/plugin-data/dsh-stay-awake/state.json`，重启 DSH 后仍生效；其余参数仍在 `cordis.patch.yml`（patch 是默认值，弹层改过的以弹层为准）。按 `Esc` 或点面板外部关闭。

### 改配置

编辑 profile 的 `cordis.patch.yml`（写法见上一节），保存后插件热重载；没生效就重启 DSH。

### 临时关闭

把 `enabled` 设为 `false`，或在插件管理页禁用插件——两种情况都会**立即释放**断言，不等 30 秒防抖。

### 卸载

在插件管理页移除该 bundle；卸载时断言同步释放，不留残留进程。

## 怎么确认它在工作

界面：输入框下方状态栏（`activity` / `usage` 之后）的「守夜 · 保持中 / 未保持 / 释放中 / 异常 / 状态未知」。**点击它打开设置弹层**。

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

**验证范围**：macOS 为作者真机验收平台（逐条证据见 [验证记录](https://gitee.com/laravel-admin/dsh-stay-awake/blob/main/docs/VERIFICATION.md)）；Windows / Linux 提供实现与单元测试，电源效果需在对应真机用上面的命令确认。发布说明不会用「已实现」代替「已验证」。

**兼容性声明**：`package.json` 声明 `engines.dsh: >=0.2.0`，插件市场据此显示兼容性；低于该版本的 DSH 会被拒绝安装。

**本地写入与网络**：只写一个状态文件 `~/.dsh/plugin-data/dsh-stay-awake/state.json`（弹层里的偏好），不碰系统电源计划、不申请提权、不读取会话内容、不联网检查更新。唯一的外发动作是开启「断网自动重试」后对配置的主机做 **TCP 连接探测**（默认 `api.deepseek.com:443`，只建连、不发送任何数据）；关掉该开关即停止。

## 界面语言

弹层里新增「**界面语言**」选择器（开关区最后一行）：

- **默认「跟随 DSH」**：DSH 切换语言时插件自动跟着切，选项后面会显示当前 DSH 语言（如「跟随 DSH · 日本語」）。
- 也可以单独选一种语言**覆盖**：只影响「守夜」自己的文案，DSH 其余界面不变；切换立即生效并写入
  `~/.dsh/plugin-data/dsh-stay-awake/state.json`，刷新/重启后保留。
- 选回「跟随 DSH」即恢复自动跟随。
- 下拉选项按 `母语名（当前界面语言里的名称）` 显示，例如中文界面下是 `English（英语）`、英文界面下是 `简体中文（Simplified Chinese）`；名称数据在 `i18n/language-names.json`（19×19 全量，参考 hyperf-admin 的 `common.locales` 口径并补齐荷兰语/波兰语/泰语）。
- 语言列表来自 `i18n/<locale>.json`，共 **19 种**：简体中文、繁體中文、English、日本語、한국어、Deutsch、
  Español、Français、Italiano、Português、Русский、Nederlands、Polski、Türkçe、ไทย、हिन्दी、Bahasa Indonesia、
  Tiếng Việt、العربية。
- 浏览器/DSH 报告的 `zh-CN / zh-Hans → 简体`、`zh-TW / zh-HK → 繁體`，其余按语言前缀匹配，未知语言回退英文。
- 文字方向跟随**生效语言**：覆盖成阿拉伯语时，弹层立即切成 RTL，不必把 DSH 也切成阿语。

## 多语言

- **README 也有 19 种语言版本**：本文件是简体中文版，其余语言在 [`docs/readme/`](https://github.com/laraveladmin-cn/dsh-stay-awake/blob/main/docs/readme)（顶部可切换）；
  每份语言版使用该语言的界面示意图，真实截图只保留在本页「效果预览」；翻译为机器初译，以中文版为准。
- 界面文案共 **19 种语言**：简体中文、繁體中文、English、日本語、한국어、Deutsch、Español、Français、Italiano、
  Português、Русский、Nederlands、Polski、Türkçe、ไทย、हिन्दी、Bahasa Indonesia、Tiếng Việt、العربية。
- 语言由插件自己管理（见上一节「界面语言」）：默认跟随 DSH，也可以在弹层里覆盖；**不会**再向 DSH 的全局语言
  菜单添加语言项，也不注册共享字典，因此不会影响其它界面。
- 翻译源为 `i18n/<locale>.json`；`npm run i18n` 生成内嵌字典；测试校验键集合一致、无空值、拉丁语系无中日韩残留。
- **阿拉伯语按 RTL 布局**（`dir="rtl"`、逻辑对齐、弹层从触发点右缘展开）；`v0.6.1`、`cordis.patch.yml` 这类
  拉丁内容用 `dir="auto"` 保持自身方向。
- **翻译为 AI 初译**，未经过母语者审校；发现措辞问题欢迎提交 PR 修改对应 `i18n/<locale>.json` 后跑一次 `npm run i18n`。

## 开发

```bash
node --test test/*.test.js              # 134 个单元 + 接线 + i18n 测试，无需 DSH 运行时
node --test test/integration/*.test.js  # macOS 真机集成测试（真实 caffeinate + 内核账本）
```

代码结构：

```
index.js          宿主入口：事件接线、对账、路由、生命周期
client.js         浏览器半边：指示器 + 弹层 + 支持视图（19 语言字典由构建内嵌）
lib/config.js     配置校验与默认值
lib/activity.js   活跃源记账（纯数据结构）
lib/controller.js 断言状态机（可注入时钟与 power）
lib/platform.js   三平台命令行生成（纯函数）
lib/power.js      断言进程生命周期
lib/resume.js     断网可续跑判定（复刻 conversationContinuation 语义）
lib/probe.js      TCP 可达性探测
lib/auto-resume.js 断网恢复后的自动重试调度
lib/server.js     同源状态路由
i18n/             翻译源（每语言一个 JSON + 名称对照表）
scripts/build-i18n.mjs  生成内嵌字典与 locale/<locale>.json
docs/DETAIL*.md   插件详情页文档（一张预览图）
docs/preview.svg  插件详情页预览图
docs/REQUIREMENTS.md  需求规格与验收标准
docs/VERIFICATION.md  真机验证记录与未验证项
test/             单元测试与接线测试
test/integration/ 真机集成测试（macOS）
```

## 发布（维护者）

```bash
npm login --registry https://registry.npmjs.org   # 需要 @laraveladmin 作用域权限
npm publish                                        # package.json 已配置 publishConfig: public + npmjs registry
```

`npm pack --dry-run` 可先确认打包内容（约 20 个文件，不含测试）。

## 下载趋势

![npm 下载趋势（近 90 天，每周自动更新）](https://cdn.jsdelivr.net/gh/laraveladmin-cn/dsh-stay-awake@main/docs/images/downloads.svg)

> 数据来自 npm 官方 Downloads API，由 GitHub Actions **每周一自动重新生成并提交**（同时同步 Gitee），无需手动更新；
> 图片走 jsDelivr，移动端/桌面端都按亮暗主题显示。实时数字看顶部月下载/总下载徽章。

## 支持项目

如果「守夜」帮到了你，可以请作者喝杯咖啡。赞助完全自愿，**不影响开源许可、功能与更新**，也不会解锁任何特权。

<p align="center">
  <a href="https://www.laraveladmin.cn/dist/img/alipay.jpg"><img src="https://www.laraveladmin.cn/dist/img/alipay.jpg" width="200" alt="支付宝收款码"></a>
  <a href="https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg"><img src="https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg" width="200" alt="微信支付收款码"></a>
</p>

> 弹层底部也有同一个入口（爱心图标 → 支持项目），图片只在打开该视图时加载。新增支付通道只需在
> `cordis.patch.yml` 的 `supportChannels` 里加一行（`id` / `image`，可选 `label`、`url`），图标文案
> 按 `support.channel.<id>` 翻译，未翻译时回退到 `label` 或 `id`。

## 许可证

本项目以 [MIT](https://gitee.com/laravel-admin/dsh-stay-awake/blob/main/LICENSE) 协议开源：可自由使用、修改、分发与商用，保留版权与许可声明即可。
