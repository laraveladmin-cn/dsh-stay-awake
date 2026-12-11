# xdpool 平台计费适配（分析 + 实现规划）

> 状态：**规划中**（2026-12-11 成文）。决策待确认项见 §10，确认后再排期实施。
> 背景：需求 01/03 解决的是「DSH 目录里的模型按 USD/百万 token 计价」。装了 `dsh-xdpool` 之后，
> 会话实际走的是 xdpool 的 provider（`xdpool` / `xdpool-global` / `xdpool-aggregate` / `xdpool-free` …），
> 这些上游**多数不是按美元计价**，而是积分、token 额度、百分比额度或订阅套餐。现有计费模型
> （货币 × 单价 × token）表达不了，结果是大面积「未定价」，或者更糟——按错误的 USD 价目算出误导金额。

## 0. 结论摘要

- **xdpool 不是「又一个 provider」**，它是 **24 个登录渠道 + 77 个 API-key 供应商 + 4 条自有 lane** 的
  扇出层，**四种互不兼容的计费体制**并存：积分（points）、token 额度、百分比额度、美元。
- **xdpool 全包没有任何「美元/百万 token」价目表**可用于第三方供应商。唯一的每百万系数
  `RATE_TABLE`（`lib/index.js:41450-41521`）是 **14 个 WorkBuddy 模型的「积分/百万 token」**，
  官方注释明确标注是积分而非美元。
- **xdpool 刻意拒绝给出积分↔美元换算**，也刻意把 pi-ai 模型描述里的 `cost` 全部写成 0
  （`NO_COST`，`lib/index.js:29693`）。所以**任何按 USD 单价计价的消费方都拿不到有意义的数字**。
- **推荐方案**：新增**第二套计量维度**——在现有 `currency: CNY|USD` 之外引入
  `unit: 'money' | 'points' | 'tokens' | 'percent'`，让「未定价」升级为「已知单位但非货币」。
  数据来源优先用 xdpool 的**只读 HTTP 路由**（`/dsh-xdpool/*`）与**磁盘账本**，不猜测、不换算。
- **不做**：把积分换算成人民币/美元（xdpool 自己都不做）；伪造第三方供应商的单次价格。
- **核心工作量**：约 10 天（P1–P7 合计，不含 19 语言翻译工时），单文件均 < 800 行。

## 1. 问题与目标

### 1.1 用户问题

1. 用 xdpool 的模型聊天，回合金额显示 `¥ —` / 「未定价」，或显示一个明显不对的金额。
2. 用户真正想知道的是「**这个号还剩多少积分 / 今天用掉多少**」，而不是「花了多少钱」——
   因为 xdpool 的号是**包月/包积分的额度**，边际成本常常是 0。
3. 换一个渠道就复现一次；24 个登录渠道 + 77 个供应商，用户无法预期哪些能看。

### 1.2 目标

- 走 xdpool 的会话，**每一轮都能显示一个有单位、有出处的量**：积分 / token / 百分比 / 货币。
- **绝不换算**：积分不显示成 ¥，token 额度不显示成 ¥，百分比额度不显示成 ¥。
- 金额与额度**不混算**：积分消耗不进「会话累计金额」，另立一行「积分/额度」。
- 只读、离线优先、失败降级到现状（显示「未定价」），不影响插件其它功能。
- 可关闭（配置项），失败只 warning 一次。

### 1.3 非目标

- 不把积分换算成货币（xdpool 明确拒绝，且实测 priced/measured 差 0.34×–0.51×）。
- 不做真实账单对账。
- 不伪造第三方供应商（77 个）的单次价格——只有 WorkBuddy 有真实的按次扣费记录。
- 不读取/不展示任何凭据；不写 xdpool 的任何状态文件。
- 不改 xdpool 的代码、不依赖它的内部实现（只依赖公开 HTTP 路由 + 文档化磁盘格式）。

## 2. 现状盘点

### 2.1 stay-awake 现有计费模型（要扩展的那一套）

| 层 | 文件 | 职责 |
|---|---|---|
| 投影折叠 | `lib/cost/projection.js` | 宿主事件 → 每次 attempt 的 token 事实（纯 JSON，不含价格） |
| 计价 | `lib/cost/pricing.js` | `quoteAttempt()` → `{cny, usd, parts, priced}` |
| 规则 | `lib/cost/service.js` | 5 组价目源 `config > file > 快照 > catalog > builtin` |
| 视图 | `lib/cost/projection/detail.js` | `buildView()` → wire view（cny/usd 双币） |
| 展示 | `client/src/60-cost.js`、`61-*`、`62-cost-panel.js` | 格式化、面板、明细 |

**关键约束（决定了改造方式）**：

- `quoteAttempt` 的返回值**只有 `{cny, usd}` 两个货币字段**，`priced: false` 是唯一的「未知」表达。
- wire view 的金额字段是 `{cny, usd}`；客户端 `costValue()` 只认 `CNY`/`USD` 与 FX 换算。
- 现有 18 种显示币种**全部从 CNY/USD 换算**，没有第三种基准单位。
- 「未定价」目前在 UI 上是一个**降级态**，不是一等公民。

### 2.2 xdpool 的四种计费体制（审计结论）

来源：`REGISTERED_CHANNELS`（`lib/index.js:21498-21754`，24 条）的 `credits` 描述符 + 各渠道 RPC 实现。

| 体制 | 含义 | 渠道数 | 具体渠道 |
|---|---|---:|---|
| **积分余额**（points） | 绝对积分，按次扣减 | ~14 | `buddy`、`workbuddy`、`codearts`、`lobsterai`、`qoder`、`qodercn`、`trae`、`minimax`、`raccoon`、`zcode`、`autoclaw`、`autoclaw-cn`、`magicrew`、`magicrew-intl`、`astudio` |
| **百分比额度**（percent） | 0–100 剩余比例 | 2 | `gemini`（5 小时 + 周窗口）、`doubao`（5h/周/激励窗口） |
| **token 额度**（tokens） | 绝对 token 预算 | 4+ | `marvis`（每日 1000 万）、`zcode`、`monkeycode`、`monkeycode-intl`、`accio` |
| **美元余额**（money） | 真钱 | 2 | `cline`、`baizhi` |

`credits` 描述符原文（`lib/index.d.ts:2210-2227`）：

```ts
credits?: {
  claim?: boolean;
  status?: boolean;
  unit?: 'tokens' | 'dollars';
  /** Percentages per quota bucket rather than a credit total. */
  quota?: boolean;
};
```

> ⚠️ **类型比数据窄**：实际数据里还有 `unit: "积分"`（4 个渠道），类型声明没有。消费方不能只 switch `'tokens' | 'dollars'`。

### 2.3 xdpool 暴露给宿主的 provider id

注册在 `ctx.llm.registerAdapter`（`lib/index.js:46286-46351`）：

| provider id | 说明 |
|---|---|
| `xdpool` | 国内版账号池（`XDPOOL_PROVIDER`） |
| `xdpool-global` | 国际版账号池 |
| `xdpool-aggregate` | 77 个 API-key 供应商聚合 lane |
| `xdpool-free` | 免密免费 lane（默认关） |
| `xdpool-magpie` | Magpie 模式 |
| `doubao`、`marvis`、`astudio`、`accio`、`monkeycode`、`monkeycode-intl`、`baizhi`、`autoclaw`、`autoclaw-cn` | 单渠道自有 lane |
| `codearts`、`buddy`、`workbuddy`、`lobsterai`、`qoder`、`qodercn`、`trae`、`cline`、`loomy`、`raccoon`、`minimax`、`gemini`、`zcode`、`opencode` | 打包的 channel-pack 注册 |

**虚拟模型 id 前缀**（会出现在会话事件里，必须解析）：

| 前缀 | 含义 | 出处 |
|---|---|---|
| `group:<id>` | 路由组虚拟模型 | `lib/index.js:28478` |
| `combo:<slug>` | 路由链虚拟模型 | `lib/index.js:27264` |
| `free:<model>` | 免密免费 lane | `lib/index.js:40028` |
| `buddy:<model>` | 网关列出的池模型 | `lib/index.js:39650` |
| `<providerId>/<modelId>` | 聚合行的复合 id | `lib/index.js:39619` |

> **这是最容易算错的地方**：`group:`/`combo:` 背后是**动态路由**，同一个虚拟模型 id 这一轮打到 Kimi、下一轮打到 GLM。只按虚拟 id 建价目规则必然错。

### 2.4 xdpool 里真实存在的「消耗」数据

| 数据 | 粒度 | 单位 | 位置 |
|---|---|---|---|
| 每账号积分余额 | 快照 | 积分 | `/dsh-xdpool/status` → `accounts[].credits` |
| 每账号每日扣费 | 天 × 模型 | 积分 | `/dsh-xdpool/spend/report?days=N` |
| 今日消耗 | 天 | 积分 | `/dsh-xdpool/credits/today` |
| 按渠道/模型估算消耗 | 窗口 | 积分（估算） | `/dsh-xdpool/credits/spend?days=N` |
| 每调用 token | 调用 | token | `/dsh-xdpool/usage` → `UsageCall` |
| token 账本 | 天 × 渠道 × 账号 × 模型 | token | 磁盘 `~/.dsh/channel-pack/token-ledger.json` |
| 渠道计费体制 | 渠道 | 描述符 | `/dsh-xdpool/channels` → `credits` |

**注意**：`UsageCall` **没有 cost/points/money 字段**，只有 token（`lib/index.d.ts:3421-3465`）。
真实扣费只在 `spend/report` 里，且**只有 WorkBuddy 有**。

### 2.5 关键数字

- 登录渠道 **24** 个（代码为准；README 说 22、注释说 13，都是文档漂移）。
- 聚合供应商 **77** 个（`PROVIDERS`，`lib/client.js:3324`）。
- `RATE_TABLE` 仅 **14** 个 WorkBuddy 模型的积分系数。
- 估算 vs 实测差：**0.34×–0.51×**（`lib/index.js:42009-42010`，五个实测日）。
- 唯一同时给 `cost` + `currency` 的接口是 Magpie（`/dsh-xdpool/magpie/usage`），需配对，默认不可用。

## 3. 方案比较

| 方案 | 覆盖 | 准确性 | 工作量 | 结论 |
|---|---|---|---|---|
| A. 给 xdpool 的 provider 配 USD 价目（复用需求 03 的 catalog） | 部分 | **低**：xdpool 的模型描述 cost 全 0；上游是积分制，套 USD 价目会算出与账单无关的数 | 小 | **不做**，会误导 |
| B. 按积分系数反推货币 | 中 | **低**：无公开换算比，实测差 0.34×–0.51× | 中 | **不做** |
| C. **新增 `unit` 计量维度 + 读 xdpool 只读接口** | **高**（全部体制都能表达） | **高**（只搬运，不换算） | 中 | **主方案** |
| D. 只显示 token（放弃费用） | 高 | 高 | 小 | 可作为 C 的降级子集 |
| E. 解析 `group:`/`combo:` 路由链还原真实模型 | 中 | 中 | 大 | 后续可选（§11） |

**选择 C**：唯一能同时满足「四种体制都能表达」「不编造换算」「只读不侵入」「失败可降级」的方案。

## 4. 推荐方案：新增 `unit` 计量维度

### 4.1 核心概念：从「金额」升级为「计量量」

现有 `quoteAttempt` 只回答「多少钱」。改为回答「**多少、什么单位**」：

```js
// 现状
{ priced: true, cny: 1234, usd: 171, parts: {...} }

// 目标（向后兼容：money 分支字段完全不变）
{ priced: true, unit: 'money', cny: 1234, usd: 171, parts: {...} }
{ priced: true, unit: 'points',  points: 12.34, unitLabel: '积分', source: 'xdpool-spend' }
{ priced: true, unit: 'tokens',  tokens: 1234567, unitLabel: 'token', source: 'xdpool-ledger' }
{ priced: true, unit: 'percent', percent: 42.5, unitLabel: '%', source: 'xdpool-quota' }
{ priced: false }  // 仍然保留：真的什么都不知道
```

**关键规则**：

1. `unit === 'money'` 时，所有既有字段与语义**完全不变**——这是向后兼容的锚点。
2. 非 money 单位**不进入** `totalMicros`/`selfMicros`/`subMicros`，也不进 `costByTurn[].cny/usd`。
   它们进独立的 `usage` 汇总块，UI 另起一行。
3. **永不换算**：`points` 不乘汇率，`tokens` 不套单价，`percent` 不当金额。
4. `unitLabel` 由服务端给出（「积分」/「token」/「%」/货币符号），客户端只渲染，便于 19 语言。

### 4.2 数据来源与优先级

```
config（用户手填 unit 规则）
  > xdpool spend/report 实测扣费（仅 WorkBuddy，最准）
  > xdpool credits/spend 估算（积分，标注「估算」）
  > xdpool usage / token-ledger（token）
  > xdpool channels 描述符（只决定「有没有单位」，不产生数值）
  > 现有 5 组价目源（仅当 provider 不是 xdpool 系时）
```

- **为什么实测优先**：`spend/report` 是上游 `get-user-request-usage` 的真实扣费记录。
- **为什么估算要标注**：`credits/spend` 是按 `RATE_TABLE` 系数算的，实测差 0.34×–0.51×，必须显示「估算」。
- **为什么描述符不产生数值**：`credits` 只说明体制，没有任何数字；它用来**决定走哪条取数路径**。

### 4.3 provider 识别（决定是否走新路径）

```js
const XDPOOL_PROVIDERS = new Set([
  'xdpool', 'xdpool-global', 'xdpool-aggregate', 'xdpool-free', 'xdpool-magpie',
  'doubao', 'marvis', 'astudio', 'accio', 'monkeycode', 'monkeycode-intl',
  'baizhi', 'autoclaw', 'autoclaw-cn',
  // channel-pack 注册的单渠道
  'codearts', 'buddy', 'workbuddy', 'lobsterai', 'qoder', 'qodercn', 'trae',
  'cline', 'loomy', 'raccoon', 'minimax', 'gemini', 'zcode', 'opencode',
])
```

**不能只靠 provider 前缀判断**：channel-pack 的 14 个渠道用的是**裸 id**（`trae`、`qoder`），
和 DSH 目录里的同名 provider 无法区分。所以：

- 启动时读一次 `/dsh-xdpool/channels`（或探测 `/dsh-xdpool/status` 是否 200）→ **xdpool 是否在场**。
- 在场才启用新路径；不在场完全退回现状（零风险）。
- 单渠道 id 的归属用「xdpool 在场 + 该 id 在 channels 列表里」双重判定。

### 4.4 虚拟模型 id 处理

| id 形态 | 处理 |
|---|---|
| `group:<id>` / `combo:<slug>` | **不建价目规则**；按 provider 取渠道级额度（§4.2 的通道）。标注「路由组」 |
| `free:<model>` | 归 `xdpool-free`，通常 `unit: 'tokens'` 或免定价 |
| `buddy:<model>` | 剥前缀 → 按池模型处理 |
| `<provider>/<model>` | 按 `/` 切成 provider + model 两段 |
| 裸 id | 按当前 provider 处理 |

> 若后续要精确到「这一轮真实打到哪个模型」，需要读 `/dsh-xdpool/route-trace`（进程内环形缓冲，
> 最近 8 条）。它**不含凭据**，但**重启即空**，只能做「尽力而为」的展示，不能作为计价依据。列入 §11。

### 4.5 加载时序

```
start.js
  ├─ createPricingService()        同步，现状规则先可用
  ├─ xdpoolProbe()                 异步：GET /dsh-xdpool/status（1.5s 超时）
  │    ├─ 200 → 启用 xdpool 数据源，读 channels + 首次 spend/report
  │    └─ 非 200 / 超时 / 无 webServer → 记一次 debug，永久关闭本功能（本进程内）
  └─ catalog.load()                异步（需求 03，已实现）
```

- **绝不阻塞启动**：探测在后台，失败静默降级。
- **轮询节奏**：`status` 30s（xdpool 自己的节奏）、`spend/report` 5 分钟（它自带 5 分钟缓存，
  且冷读要 ~30 次上游请求，**不能频繁调**）、`usage` 30s。
- **只在金额可见时轮询**：`cost.enabled === false` 时不探测、不轮询。

### 4.6 数据模型改动

**投影 state**：**不改**。state 只存 token 事实，与单位无关——这是现有设计的优点，继续沿用。

**wire view 新增（全部可选，旧客户端忽略）**：

```js
{
  // 既有字段一律不变
  cost: { cny, usd }, selfCost: {...}, subCost: {...},

  // 新增：非货币计量
  usageUnits: {
    points:  { total: 12.34, estimated: false, requests: 3, label: '积分', source: 'xdpool-spend' },
    tokens:  { total: 1234567, requests: 3, label: 'token' },
    percent: { worst: 42.5, label: '%' },   // 取最紧张的窗口
  },
  unitNote: 'xdpool-spend',   // 面板显示数据来源
  unpriced: { requests, models, reason: 'no-unit' | 'not-xdpool' | 'probe-failed' },
}
```

**兼容性**：`unpriced` 现在是数字（`result.unpriced`），改为对象会破坏客户端。
→ 保持 `unpriced: number` 不变，**新增** `unpricedDetail: {reason, models}`。

### 4.7 展示

| 场景 | 显示 |
|---|---|
| money 且已计价 | 现状不变：`¥0.0123` |
| points 实测 | `12.34 积分`（不带 ≈） |
| points 估算 | `≈12.34 积分` + 面板「按系数估算，与账单可能差 3×」 |
| tokens | `1.23M token` |
| percent | `剩 42.5%`（取最紧张窗口） |
| 未知单位 | 现状：`—`，但面板文案从「未定价」改「未识别单位」 |
| xdpool 不在场 | 完全现状，不显示任何新增内容 |

- **位置**：会话累计行在金额旁边另起一段；回合页脚同理。**不与金额相加**。
- **面板**：新增「额度」小节——各渠道余额、今日消耗、数据来源、估算标记。
- **i18n**：19 语言新增约 12 个 key（`cost.unitPoints`、`cost.unitTokens`、`cost.unitPercent`、
  `cost.unitUnknown`、`cost.unitEstimated`、`cost.unitSource`、`cost.quotaSection`、
  `cost.quotaBalance`、`cost.quotaToday`、`cost.quotaChannels`、`cost.quotaNoData`、`cost.quotaHint`）。

### 4.8 安全与隐私

- **只读**：只发 GET；不写 xdpool 任何文件；不读凭据。
- **只访问 loopback**：`http://127.0.0.1:<宿主端口>`。xdpool 的 `originTrusted` 对**无 Origin 头**放行
  （`lib/index.js:3579-3585`），服务端 fetch 天然满足。
- **端口来源**：从 `ctx.webServer` 的监听信息取，不硬编码。取不到则关闭本功能。
- **超时**：所有请求 1.5s 超时 + `AbortSignal`；失败只 debug 日志，不刷屏。
- **不落盘**：xdpool 的数据只存内存，重启重新探测；不写缓存文件（避免与 xdpool 状态不一致）。

## 5. 实现步骤

| 阶段 | 内容 | 交付物 | 估时 |
|---|---|---|---|
| **P1** | `lib/cost/xdpool.js`：探测 + 4 个 GET 客户端 + 响应校验 + 超时降级 | 模块 + mock HTTP 单测 | 2d |
| **P2** | `lib/cost/pricing.js`：`quoteAttempt` 增加 `unit` 维度（money 分支零行为变化） | 单测：money 回归 + 4 种 unit | 1.5d |
| **P3** | `lib/cost/projection/detail.js`：`usageUnits` 汇总、`unpricedDetail`、不污染货币汇总 | 视图单测 | 1.5d |
| **P4** | `lib/cost/service.js`：xdpool 数据源接入（优先于现有价目源，仅对 xdpool provider 生效） | 服务单测：优先级/降级 | 1d |
| **P5** | `lib/runtime/start.js`：异步探测、轮询、配置项 `cost.xdpool`（`auto`/`off`） | 接线测试 | 1d |
| **P6** | 客户端：`60-cost.js` 单位格式化、`62-cost-panel.js` 额度小节、19 语言 | 构建 + UI 测试 | 2d |
| **P7** | 文档：README/REQUIREMENTS/CHANGELOG/VERIFICATION、真机验收 | 文档 + 验证记录 | 1d |

合计约 **10 天**（不含 19 语言翻译的实际工时，按现有机器翻译流程约 +1 天）。

**新增配置**（`cordis.patch.yml`，全部可选、默认安全）：

```yaml
cost:
  xdpool:
    mode: auto        # auto | off
    baseUrl: ''       # 空 = 自动从 webServer 推导
    pollStatus: 30    # 秒
    pollUsage: 30
    pollSpend: 300    # 秒；spend/report 很贵，不能短
    timeoutMs: 1500
```

## 6. 测试计划

1. **P1 客户端**：mock HTTP 覆盖 200 / 403 / 503 / 超时 / 非法 JSON / 字段缺失；断言永不抛异常。
2. **P2 计价**：`unit: 'money'` 的**全部现有用例逐字节不变**（回归红线）；4 种 unit 各自正确。
3. **P3 视图**：非货币单位**不进** `cny/usd` 汇总；`unpriced` 保持 number；`usageUnits` 累加正确。
4. **P4 优先级**：xdpool 在场时 provider 命中新路径；不在场时完全走现状；`group:`/`combo:` 不建规则。
5. **P5 接线**：探测失败 → 无轮询、无日志刷屏；`cost.enabled: false` → 不探测。
6. **P6 UI**：四种单位的渲染；「估算」标记；「未识别单位」文案；19 语言 key 一致性。
7. **端到端**：本机真实 xdpool（作者环境）抽样 24 渠道 + `npm test` 全绿（当前基线 313 项）。

## 7. 风险与缓解

| 风险 | 缓解 |
|---|---|
| xdpool 路由路径/字段随版本变化 | 每个响应逐字段校验；任何异常降级为「未知单位」，不猜测 |
| xdpool 未安装 / 版本不支持该路由 | 探测失败即永久关闭（本进程），完全退回现状 |
| `spend/report` 太贵（冷读 ~30 次上游、可能触发 429） | 默认 300s 轮询 + 只读缓存结果；用户可关 |
| 虚拟模型 id 导致归因错误 | 明确不按虚拟 id 建价目；标注「路由组」 |
| 积分与货币混算导致错误总额 | 数据结构上物理隔离：不同字段、不同汇总、不同 UI 行 |
| 用户误以为积分=钱 | 面板写明「积分不是金额，不参与会话累计」；不提供换算 |
| `unit: "积分"` 违反类型声明 | 消费方按**字符串黑名单**处理，未知 unit 一律降级为「未知单位」 |
| 日界不一致（token-ledger 用 UTC+8，xdpool 用本地） | 只在「今天」级展示时注明时区；不做跨日精确对账 |
| 单文件超 800 行 | `lib/cost/xdpool.js` 只放探测与客户端；单位汇总放 `projection/detail.js`；UI 拆 `62-cost-panel.js` |

## 8. 版本与发布

- 版本：**0.17.0**（minor；新增计量维度与配置项，wire 只增字段）。
- 协议：**10**（宿主端改动，需 ⌘Q 重启）。
- 回滚：`cost.xdpool.mode: off` 即回到 0.16.x 行为。
- 发布清单：`npm test`、`npm pack --dry-run` 体积、19 语言、`build-index.mjs`、双远端。

## 9. 与需求 01/03 的关系

- **不修改** 01/03 的既有结论与实现。
- 03 的「DSH 目录价目源」继续服务**非 xdpool** 的 provider。
- 04 新增的 xdpool 数据源**排在所有现有源之前**，但**只对 xdpool 系 provider 生效**——
  其余 provider 的解析路径完全不变，这是「零回归」的结构保证。

## 10. 待确认问题（需要产品决策）

1. **是否接受「积分/额度单独一行、不与金额相加」？**（推荐：是）
   - 备选：折算成「≈¥」显示——需要你给一个换算比，且与账单可能差 3 倍。
2. **`spend/report` 的 5 分钟轮询是否可接受？**（它会给上游发几十个请求）
   - 备选：只在打开面板时按需拉取（默认不轮询）。
3. **`percent` 类额度（Gemini/Doubao）怎么显示？**「剩 42.5%」还是「已用 57.5%」？
4. **是否要做 §11 的路由追踪**（还原 `group:`/`combo:` 的真实模型）？
   - 收益：明细能显示「这一轮实际打到 Kimi」；成本：+2 天，且重启后丢数据。
5. **19 语言的新 key 是否走现有机器翻译流程**，还是只做 zh/zh-Hant/en 精修？
6. **面板要不要显示「各渠道余额列表」**（24 个渠道），还是只显示当前会话用到的渠道？

## 11. 后续可选（不在本版）

- **路由追踪**：读 `/dsh-xdpool/route-trace` 还原 `group:`/`combo:` 的真实模型，
  让明细显示「路由组 → Kimi K3」。限制：进程内环形缓冲、重启即空、只保留最近 8 条。
- **Magpie 模式**：`/dsh-xdpool/magpie/usage` 是唯一同时给 `cost` + `currency: "USD"` 的接口，
  若用户开 Magpie，可直接复用现有货币计价路径。需配对，默认不可用。
- **`/api/channel-pack` RPC**：能一次拿到全部 24 渠道的余额，但（a）被 `dsh-our-free-model`
  抢走路由时 404；（b）xdpool 自己的宿主端都刻意不用它。**不列为正式依赖**。
- **跨会话额度看板**：今日消耗、本周趋势。属于新需求，不是本需求的一部分。

## 附录 A：xdpool 关键接口速查

| 接口 | 方法 | 返回 | 适用 |
|---|---|---|---|
| `/dsh-xdpool/status?region=cn\|global` | GET | `PoolWebStatus`，含 `accounts[].credits` | 各账号积分余额 |
| `/dsh-xdpool/channels` | GET | 24 渠道 + `credits` 描述符 | 判定计费体制 |
| `/dsh-xdpool/usage` | GET | `UsageSummary`（token，无费用） | 每调用 token |
| `/dsh-xdpool/credits/spend?days=N` | GET | 按渠道/模型的积分估算 | 积分估算 |
| `/dsh-xdpool/credits/today` | GET | 今日实测消耗 + `available` 标志 | 今日消耗 |
| `/dsh-xdpool/spend/report?days=N&refresh=1` | GET | 每账号/每天/每模型真实扣费 | **最准的积分数据** |
| `/dsh-xdpool/relay` | GET | 中继状态 + `stats` | LAN 中继用量 |
| `/dsh-xdpool/magpie/usage` | GET | 含 `cost` + `currency: "USD"` | Magpie 模式（需配对） |
| `/dsh-xdpool/route-trace?limit=N` | GET | 最近 N 次路由决策 | 路由还原（§11） |

**响应示例**（`/dsh-xdpool/status` 关键片段）：

```json
{
  "ok": true,
  "accounts": [{
    "id": "7bf276847ae872aa", "label": "聆听#9a2af14e",
    "credits": { "total": 4072, "packages": [{ "packageName": "月度套餐", "remain": 4072, "size": 10000, "monthly": true }], "nearestExpiryMs": 1799573461000 }
  }],
  "creditReserves": {}, "cooling": 0
}
```

## 附录 B：审计记录（2026-12-11）

- 环境：macOS，`dsh-xdpool@3.3.1`（`~/.dsh/profiles/desktop/node_modules/dsh-xdpool`），
  `dsh-stay-awake@0.16.2`，DSH Desktop。
- **本机实测存在的状态文件**：`~/.dsh/.xdpool/accounts.json`、`credit-balances.json`
  （`{"version":1,"at":1796982695048,"balances":{"7bf276847ae872aa":4072}}`）、
  `~/.dsh/channel-pack/state.json`。
- **本机不存在**：`~/.dsh/channel-pack/token-ledger.json`（尚无经 xdpool 的请求）、
  `~/.dsh/storages/cost-meter/`（cost-meter 未安装）。
  → 因此 `/credits/today` 的一级数据源在本机不可测，该路径为**只读代码证据**，需真机验收补测。
- **真实会话 provider 分布**（扫描 61 个会话）：`deepseek-official` 4588、`deepseek` 3866、
  `spawn` 45、`session-title-first-prompt-llm` 18。**当前未发现 xdpool 系 provider 的真实会话**，
  说明本机尚未用 xdpool 跑过对话——**所有 xdpool 路径都必须真机验收**。
- **未执行任何 xdpool 路由**（无运行中的宿主可打）。所有响应形状来自
  `lib/index.d.ts` 声明 + 实现代码交叉验证。
- 现有测试基线：`npm test` → **313 项通过**。
