# 变更记录 · Changelog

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
