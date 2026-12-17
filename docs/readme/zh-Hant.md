# Stay Awake · 守夜

**一款 DeepSeek Harness 外掛：只在無人值守但仍在繼續的工作存在時讓機器保持清醒，工作結束後自動釋放。**

[简体中文](../README.md) · **繁體中文** · [English](en.md) · [العربية](ar.md) · [Deutsch](de.md) · [Español](es.md) · [Français](fr.md) · [हिन्दी](hi.md) · [Bahasa Indonesia](id.md) · [Italiano](it.md) · [日本語](ja.md) · [한국어](ko.md) · [Nederlands](nl.md) · [Polski](pl.md) · [Português](pt.md) · [Русский](ru.md) · [ไทย](th.md) · [Türkçe](tr.md) · [Tiếng Việt](vi.md)

*機器輔助翻譯；以中文版 README 為準。*

`@laraveladmin/dsh-stay-awake` · macOS / Windows / Linux

<p>
  <img alt="version" src="https://img.shields.io/badge/version-0.16.0-blue">
  <img alt="platform" src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-4c6ef5">
  <img alt="ci" src="https://github.com/laraveladmin-cn/dsh-stay-awake/actions/workflows/ci.yml/badge.svg">
  <img alt="license" src="https://img.shields.io/badge/license-MIT-green">
  <a href="https://www.npmjs.com/package/@laraveladmin/dsh-stay-awake"><img alt="npm monthly downloads" src="https://img.shields.io/npm/dm/@laraveladmin/dsh-stay-awake"></a>
  <a href="https://www.npmjs.com/package/@laraveladmin/dsh-stay-awake"><img alt="npm total downloads" src="https://img.shields.io/npm/dt/@laraveladmin/dsh-stay-awake"></a>
</p>

---

## 它解決什麼

DSH 執行長時間任務時，你離開電腦，系統便依閒置策略休眠：行程被暫停、串流連線中斷、模型請求逾時、背景建置只跑了一半。作業系統不知道「這個行程還在幹活」，**守夜**替它知道——有工作在跑就釘住，沒有就放開，你不必記得開，也不必記得關。

## 「還在幹活」的判定

現有外掛大多把「任務」等同於「處於執行狀態的會話」。但 DSH 至少有三種狀態是**會話沒有在執行、工作卻仍在繼續**：

| 來源 | 訊號 | 為什麼必須單獨處理 |
|---|---|---|
| 執行中的代理回合 | `agent/status` + `ctx.agents.list()` | 主要路徑：串流輸出與工具執行 |
| 背景工作 | `ctx.jobs` 加上持久事件 `job/registered` / `job/settled` | `run_in_background` 在代理閒置後仍持續執行 |
| 維護 | 會話事件 `compaction/start` → `compaction/end` | 手動執行 `/compact` 時，`Agent.status` 會回報閒置 |

判定規則是純函式：`wanted = enabled && (agents + maintenance + jobs > 0)`。整個行程只持有一個系統電源斷言。

## 提示音

三個時機各有一聲提示，在執行 DSH 主機的那台機器上播放——即使視窗最小化，也聽得到。

- **完成**：每個工作區段（從工作開始到全部結束）響一聲，包含背景工作與多個會話。預設為 `Glass`。
- **你按下停止**：靜音。你人就在鍵盤前，再響「完成」音只是騙人。
- **目標／自主工作**：各階段完成時保持安靜；整個目標解除時響一次；中途出現提問或核准時仍會響。
- **失敗**：只有該回合**真的發生錯誤**（`error`）時才響。你主動按下停止、核准被拒、子代理被父代理收尾、`max-tokens` 或 `forked` 都不算；當一個工作區段包含多個回合時，由**最後一個普通會話回合**決定，因此重試成功後不會再響失敗提示音。
- **輪到你**：代理提出問題（`ask_user_question`），或工具呼叫正在等待核准——立即響起，預設為 `Ping`。這是唯一能在回合尚未結束時發出的提示；沒有它，代理只會默默等你。偵測方式是每 1.5 秒讀取一次主機的 `sessionState.pendingInput`（在本機進行，不連網）。單短提示音容易被忽略，因此會**每 20 秒重複一次，直到你回答**（最多 10 分鐘），並在問題被回答的那一刻停止。
- 預設**每一輪使用者任務完成都響**（包括一兩秒的「你好」）；需要安靜時可把 `soundMinSeconds` 設成最短時長（0 = 不限制，預設 0）。自主的目標／排程回合仍保持安靜（提問與核准會響）。
- 面板的**提示音**總開關涵蓋以上三種；三個小按鈕（完成／失敗／提醒）可分別試聽。
- 音效檔案、音量、最短時長，以及提問是否響鈴，都在 `cordis.patch.yml` 中設定。

## 斷網自動重試

闔上筆電上蓋會讓執行中的回合失去連線：DSH 會以退避方式重試 `TRANSPORT` / `TIMEOUT` 五次，然後停下來等你按下「重試」。這項功能會在**網路恢復後替你按下那個按鈕**。

- **觸發條件**：某個回合以網路類錯誤結束（預設 `TRANSPORT` / `TIMEOUT`），而且你確實送出過輸入、模型請求也確實曾發出。另外，錯誤碼為 `SERVER` 但訊息明確是 DNS/代理解析失敗（如 `ENOTFOUND`、`cannot resolve tunnel destination`）時也視為網路失敗；使用者主動中止、等待核准、速率限制與真正的伺服器錯誤都不會觸發。
- **觸發時機**：外掛每 15 秒對 `api.deepseek.com:443` 做一次 **TCP 連線探測**——只進行握手，不傳送任何請求資料，也不讀取會話內容。第一次探測成功時就會重試。主機休眠期間計時器會暫停，因此喚醒後它只會繼續等待，直到 Wi-Fi 真正連上。
- **重試方式**：與「重試」按鈕完全相同——送出一則**空的 `retry` 訊息**重跑失敗的步驟。不會把文字注入對話，已完成的工具呼叫也不會重播。
- **額度**：每次失敗最多自動重試 **3** 次，有效期 **60 分鐘**。你自己送出的訊息，或之後成功的回合，都會重設額度。子代理會話不受處理（由父代理負責該次失敗）。
- **關掉即關掉**：將面板開關關閉會立即清除佇列；主機重新啟動後不會保留待重試項目。
- **相依性**：需要 DSH 的 `sessionController` 服務（Desktop 與 Web 皆有）。缺少時功能會靜默降級——保持清醒與提示音仍可運作。

## 費用統計

每次模型請求花了多少錢，直接顯示在對話裡——資料來自宿主事件的 usage，純本機計算，不上傳會話內容。

![費用統計示意圖](../images/cost.zh-Hant.svg)

> ① 回合操作列（「用量」右側）顯示本輪金額：懸停看分項費用（輸入未命中 / 命中、快取寫入、輸出、高峰 / 空閒），點擊看逐請求明細；② 輸入框下方的費用膠囊點開是本會話唯讀統計（含分項費用構成）；③ 計費統計開關、預設幣別與子代理口徑都在守夜設定彈層統一設定。

- **每輪金額**：每則回覆底部的操作列（「用量」右側、時間之前）顯示本輪金額（如「¥0.0123」），不單獨佔一行；子代理費用預設併入建立它的那一輪，明細分「主代理 / 子代理 / 合計」。
- **會話累計 + 使用明細**：輸入框下方（`activity` / `usage` 之後）新增費用膠囊，顯示本會話累計，含目前會話的子代理樹；點擊展開為**唯讀統計**：合計 / 主代理 / 子代理 / 壓縮維護、Token 四桶與快取命中率、輪次 / 請求、高峰 / 空閒、按模型、子代理明細與資料源日期（設定項不在這裡改）。
- **金額即入口**：**懸停** 200ms 出現分項小計（輸入未命中 / 命中 / 快取寫入 / 輸出、峰谷、請求數）；**點擊**展開逐請求明細與計算規則——模型、時間、token 四桶、單價、倍率與最終金額。沒有「點擊展開」按鈕文案。
- **計費規則**：按每次請求發生時的單價 / 匯率快照計價，改價不影響歷史；支援分檔、按次費、倍率、CNY/USD 與快取讀寫；內部以 1e-6 元整數累加，顯示 4 位小數（不足 `0.0001` 顯示 `<0.0001`）。DeepSeek 按**中國法定工作日（含調休）**區分峰谷：高峰 09:00–12:00、14:00–18:00（台北時間），空閒時段五折；`workdayRule` 可切 `official`（週一至五扣假日）或 `weekday`（非中國 provider）。
- **價目 / 匯率 / 日曆自動更新**：每日從公開源組裝——DeepSeek 官方定價頁（Markdown）、ECB 官方匯率 XML、gov.cn 節假日通知；官方源不可用時回退社群源（LiteLLM、holiday-cn）並在面板標註來源；失敗保留上次成功快取，內建 2025–2027 為最後退路，**不需要手工維護價格表**。刷新結果寫入 `pricing-cache.json`，重啟後立即可用。
- **第三方模型**：按每次請求的 `assistant/message.source` 匹配 provider/model；常見模型由社群源提供 list price，網關加價或私有價用 `cost.pricing.models` / `cost.pricing.file` 覆蓋；會話中途切換模型，舊輪保留舊規則。
- **開關與幣別**：費用面板僅做唯讀統計；「計費統計」開關、全域幣別（CNY / TWD / HKD / USD / EUR / GBP / JPY / KRW / INR / IDR / THB / VND / RUB / TRY / PLN / SAR / AED / BRL）與子代理口徑統一在守夜設定彈層修改，偏好寫入 `state.json`。首次使用預設跟隨介面語言（zh→CNY、zh-Hant→TWD、en→USD、de/es/fr/it/nl/pt→EUR、ja→JPY、ko→KRW、hi→INR、id→IDR、pl→PLN、ru→RUB、ar→SAR、th→THB、tr→TRY、vi→VND），之後手動選擇會持久化；CNY / USD 使用請求時的精確單價與匯率，其他幣別按最新公開匯率換算並標 ≈。關閉後兩處 UI 隱藏且不再更新價目。 總開關關閉時計費統計一併隱藏（偏好保留，重新開啟總開關即恢復）。
- **未定價**：token 照常累計，金額顯示 `—` 並提示設定；不會靜默用其它模型的價格頂替。
- **隱私**：只讀宿主事件裡的模型名與 token 用量，不讀提示詞/回覆內容，不向第三方傳送會話資料。

## 釋放與自癒

- **釋放防抖（30 秒）**：最後一個工作項目結束時不會立即釋放；在這段視窗內出現新回合會取消釋放。
- **保持上限（8 小時）**：斷言會重新建立而非被放棄，因此長達一整天的任務不受影響。
- **崩潰安全**：斷言綁定 DSH 主機行程——macOS 為 `caffeinate -w <pid>`、Windows 為 stdin EOF、Linux 為宿主看門狗。主機崩潰絕不會讓機器永遠保持清醒。
- **重試階梯**：斷言意外結束時會以 1 秒 → 60 秒的退避重試，永不放棄，且每輪失敗只記錄一次。
- **對帳**：每 60 秒由即時登錄表校正狀態，涵蓋漏接的事件與外掛重新載入。

## 效果預覽

示意圖會依語言分別產生。實際執行中面板的截圖收錄在[中文版 README](../README.md#效果预览)中，因為 GUI 只以中文擷取過。

## 介面

**輸入框狀態列指示器**（位於輸入框下方，在內建的 `activity` 與 `usage` 項目之後）：

![狀態列指示器](../images/indicator.zh-Hant.svg)

**設定彈層**（點擊指示器）：

![設定彈層](../images/panel.zh-Hant.svg)

> 以上是依實際版面繪製的**示意圖**；配色會跟隨目前啟用的 DSH 主題，文字與控制項均與實作一致。真實截圖必須從執行中的 GUI 擷取，目前尚未隨附。
>
> DSH 外掛頁面的詳情頁會依序顯示狀態列、設定彈層與費用統計三張本地化示意圖，頂部可用 19 種語言跳轉到對應語言的完整 README（`meta.detail` 指向 `docs/DETAIL*.md`）。

## 安裝

**需求**：DSH 0.2.x（Desktop 或 `dsh web`）。此外掛沒有第三方執行階段相依套件，也不需要 Node 工具鏈。

已發布至 npm：[`@laraveladmin/dsh-stay-awake@0.16.0`](https://www.npmjs.com/package/@laraveladmin/dsh-stay-awake)

### 方式 1 — 從 npm 安裝（推薦）

在 DSH 會話中執行：

```text
plugin_manager action: install_bundle target: @laraveladmin/dsh-stay-awake
```

接著**重新載入會話頁面**（macOS 為 `Cmd + R`，Windows 為 `Ctrl + R`）；輸入框狀態列會出現 `☾ 守夜 · …` 指示器。

### 方式 2 — 從 Discover 安裝（自架索引來源）

DSH 不隨附任何索引來源。加入這個 npm 套件所發布的索引檔後，外掛就會出現在 **Discover**：

1. 開啟 **外掛（Plugins）** → **更多** → **實驗性外掛**，並開啟 **自訂外掛索引**。
2. 開啟 **Discover** → **新增索引來源**，貼上：

   ```text
   https://raw.githubusercontent.com/laraveladmin-cn/dsh-stay-awake/main/market/index.json
   ```

3. 搜尋「守夜」或 `dsh-stay-awake` 並安裝任一版本。

> 索引是外掛市場的 format 1 文件，隨每次發布更新，並已用 DSH 自帶的驗證器驗證。
> 備用來源：jsDelivr `https://cdn.jsdelivr.net/npm/@laraveladmin/dsh-stay-awake/market/index.json`（必須先清除快取，才會顯示新版本）；
> 或使用鎖定版本的鏡像網址：`https://registry.npmmirror.com/@laraveladmin/dsh-stay-awake/0.16.0/files/market/index.json`

### 方式 3 — 從 DSH 介面安裝（本機原始碼目錄）

當你想修改程式碼，或不想使用 npm 時：

1. 複製儲存庫：

   ```bash
   git clone https://gitee.com/laravel-admin/dsh-stay-awake.git
   ```

2. 開啟 DSH 並前往 **外掛（Plugins）**。
3. 選擇 **新增外掛（Add plugin）**，然後挑選複製下來的目錄（包含 `package.json` 的那一層）。
4. 安裝完成後，**重新載入會話頁面**（macOS 為 `Cmd + R`，Windows 為 `Ctrl + R`）。

### 方式 4 — 請代理幫你安裝

在 DSH 中將這段話送給代理：

> 將 @laraveladmin/dsh-stay-awake 安裝到目前的 DSH profile（或複製 https://gitee.com/laravel-admin/dsh-stay-awake 後安裝）。

### 安裝後檢查

| 檢查項目 | 預期結果 |
|---|---|
| 輸入框狀態列 | 出現「守夜」指示器 |
| 外掛頁面 | 出現「守夜」一列，其標題與說明會跟隨介面語言 |
| macOS 斷言 | 會話執行期間，`pmset -g assertions \| grep caffeinate` 會顯示一筆項目 |
| 閒置釋放 | 會話結束後約 30 秒，同一道指令不會輸出任何內容 |

## 更新

外掛的更新方式取決於當初的安裝方式：

| 安裝來源 | 更新方式 |
|---|---|
| **npm／外掛管理員**（推薦） | 開啟 **外掛（Plugins）**：工具列會回報可更新的外掛，卡片會顯示 **Update available**。確認後，DSH 的 `pluginManager.updateBundle` 會驗證目標存在、宣告為 bundle 並接受目前執行的 DSH 版本，失敗時會回復原狀。沒有 HMR 的 profile 會要求重新啟動 |
| **Discover（索引來源）** | 索引列出較新版本後，項目會同時顯示兩者；安裝新版本即可完成更新 |
| **Git 規格** | 更新到新的 commit（DSH 只接受釘選完整 commit 的 Git 目標） |
| **本機目錄（`link:`）** | 沒有版本概念：`git pull` 後外掛會熱重載；若出現提示請重新啟動 |

幾件值得知道的事：

- **設定會保留**：更新只會替換套件；`cordis.patch.yml` 的設定與外掛的狀態檔（`~/.dsh/plugin-data/dsh-stay-awake/state.json`）都會保留。
- **更新會儲存為確切版本**：DSH 會寫入實際安裝的確切版本，因此不會跟隨 `latest`；下一個版本仍需要再手動更新。
- **外掛本身從不檢查更新**——這是刻意設計，因為它承諾不存取網路。更新偵測屬於 DSH 外掛管理員的職責。
- 目前版本：彈出視窗底部會顯示 `vX.Y.Z`；`npm view @laraveladmin/dsh-stay-awake version` 會顯示最新發布版本。

## 設定

在 profile 的 `cordis.patch.yml` 中依 id 覆寫該列：

```yaml
- id: stay-awake
  name: '@laraveladmin/dsh-stay-awake'
  config:
    enabled: true                # 總開關
    scope: system                # system = 僅防止系統休眠；display = 連螢幕也保持開啟
    releaseDelayMs: 30000        # 釋放防抖（毫秒），0 = 立即釋放
    maxHoldHours: 8              # 保持上限（小時），0 = 不設上限
    includeBackgroundJobs: true  # 計入背景工作
    includeMaintenance: true     # 計入手動 /compact 維護
    reconcileSeconds: 60         # 對帳間隔，0 = 停用
    maxMaintenanceMinutes: 120   # 維護區段最長可保持開啟的時間
    caffeinatePath: /usr/bin/caffeinate   # 僅 macOS，進階覆寫
    sound: true                  # 提示音總開關（面板開關）
    soundOnError: true           # 失敗時使用不同音效
    soundMinSeconds: 0          # 低於此時長不響，0 = 一律響
    soundOnlyUserTasks: true     # 忽略自主回合
    soundOnQuestion: true        # 有提問／核准在等待時響（無獨立開關）
    questionSound: ''            # 自訂「輪到你」音效檔（絕對路徑）
    questionRepeatSeconds: 20    # 未回答時重複提示音的間隔，0 = 只響一次
    questionRepeatMaxMinutes: 10 # 重複的最長時間
    language: null               # 介面語言覆寫，null = 跟隨 DSH
    supportChannels:             # 面板「支持」檢視的贊助管道
      - { id: alipay, image: https://www.laraveladmin.cn/dist/img/alipay.jpg }
      - { id: wechat, image: https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg }
      # 每個管道可選用 fallbackImages：主圖載入失敗時依序嘗試鏡像（README 下方有說明）
    questionPollMs: 1500         # 檢查待處理人工輸入的頻率
    soundVolume: 1               # 0-3，macOS/Linux
    successSound: ''             # 自訂完成音效檔（絕對路徑）
    errorSound: ''               # 自訂失敗音效檔
    autoResume: true             # 斷網後自動重試（面板開關）
    autoResumeCodes: [TRANSPORT, TIMEOUT]   # 觸發自動重試的失敗代碼
    autoResumeProbeHost: api.deepseek.com   # 探測目標（TCP，不傳送資料）
    autoResumeProbePort: 443
    autoResumeProbeIntervalMs: 15000        # 探測間隔
    autoResumeWindowMinutes: 60             # 失敗後仍可重試的時限
    autoResumeMaxAttempts: 3                # 每次失敗最多自動重試次數
    cost:                       # 費用統計（面板改開關/幣別會寫入 state.json）
      enabled: true             # 總開關；關閉後兩處 UI 隱藏且不更新價目
      currency: CNY             # CNY / TWD / HKD / USD / EUR / GBP / JPY / KRW / INR / IDR / THB / VND / RUB / TRY / PLN / SAR / AED / BRL，預設跟隨介面語言
      decimals: 4               # 金額最多幾位小數
      timezone: Asia/Shanghai   # 峰谷與「今天」的判定時區
      workdayRule: legal        # legal = 法定工作日含調休；official = 週一至五扣假日；weekday = 只看週末
      includeMaintenance: true  # /compact 期間的用量計入
      subagents: aggregate      # aggregate = 併入建立輪並分列；self-only = 只算主代理
      pricingUpdate:
        mode: auto              # auto = 每日自動更新；off = 只用快取/內建價目
        intervalHours: 24       # 至少間隔多久刷新一次
      pricing:
        unknownModel: unpriced  # 未定價模型顯示 —；token 照算
        file: ''                # 選填：本機價目 JSON，覆蓋自動源
        models: []              # 選填：內聯價目（match + 四種單價/分檔/倍數）
```

無效的值會回退到預設值並記錄一則警告；設定錯誤絕不會阻礙載入。

## 使用

**日常不需要做任何事**——外掛會自行判斷。以下是僅有的幾個值得知道的手動動作。

### 檢查狀態

- 標籤會顯示下列之一：保持中、未保持、釋放中、異常、狀態未知。
- 點擊它可開啟設定彈層，內含作用中來源（會話／維護／背景工作）、範圍、後端、已持續時間、錯誤原因與版本。

### 設定彈層

點擊圖示或「守夜」標籤，會在**狀態列上方**開啟面板，使用與內建 `activity` / `usage` 彈出視窗相同的表面、圓角、陰影與排版：

| 控制項 | 作用 |
|---|---|
| 總開關 | 關閉後會立即釋放斷言 |
| 允許螢幕休眠 | 開 = 僅阻止系統休眠；關 = 連螢幕也保持開啟 |
| 提示音 | 任務結束、失敗或需要你回答時各響一聲；三個按鈕可分別試聽 |
| 斷網自動重試 | 網路恢復後重試因離線而失敗的回合（預設開啟） |
| 介面語言 | 跟隨 DSH，或固定外掛自己的語言（19 種語言，顯示母語名稱與目前語言） |
| 臨時保持 | 30 分鐘／2 小時／4 小時／8 小時／一直保持（直到取消）／取消，用於臨時或長時間保持 |
| 狀態區 | 作用中來源、範圍、後端、保持時間、錯誤原因 |
| 頁尾 | 進階選項的位置、支持（愛心）、原始碼連結、版本 |
| 支持 | 點擊愛心開啟贊助檢視：支付寶／微信支付分頁、延遲載入圖片，點擊 QR 碼可**在應用程式內**放大（不跳轉瀏覽器），另有明確的「開啟原圖」連結 |

**總開關**與**螢幕休眠**偏好會儲存在 `~/.dsh/plugin-data/dsh-stay-awake/state.json`，重新啟動後仍會保留；其餘設定留在 `cordis.patch.yml`（patch 層為預設值，彈層可覆寫）。按 `Esc` 或點擊面板外部即可關閉。

### 變更設定

編輯 profile 的 `cordis.patch.yml`（如上所示）；儲存後外掛會熱重載。若未生效，請重新啟動 DSH。

### 暫時關閉

將 `enabled: false` 寫入設定，或在外掛頁面停用外掛。兩者都會**立即**釋放斷言，不必等待 30 秒防抖。

### 解除安裝

從外掛頁面移除該 bundle；斷言會隨之釋放，不會留下任何行程。

## 驗證

指示器位於輸入框狀態列，在內建的 `activity` 與 `usage` 項目之後。它會回報下列之一：保持中、未保持、釋放中、異常、狀態未知（無法連線主機）或已關閉。**點擊它可開啟設定彈層。**

```bash
# macOS：工作進行中應恰好有一筆斷言，閒置時無輸出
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

## 邊界與限制

**任何使用者空間工具都擋不住的事**：闔上上蓋休眠、手動休眠、電量過低休眠，以及 MDM 政策。在 macOS 上，闔上上蓋後若要繼續執行，只能透過螢幕蓋模式（clamshell mode，接電源加外接螢幕）。在 WSL 內，外掛只能抑制該發行版，無法影響 Windows 主機。

**驗證範圍**：macOS 是作者的真機驗收平台；逐項證據請見[驗證記錄](https://gitee.com/laravel-admin/dsh-stay-awake/blob/main/docs/VERIFICATION.md)（中文）。Windows 與 Linux 隨附實作與單元測試，但其電源效果仍須在對應機器上確認。發布說明絕不會把「已實作」當成「已驗證」。

**相容性**：`package.json` 宣告 `engines.dsh: >=0.2.0`，外掛市場以此顯示相容性徽章；較舊的 DSH 版本會被拒絕。

**本機寫入與網路**：只有一個狀態檔 `~/.dsh/plugin-data/dsh-stay-awake/state.json`（面板偏好設定）。它不會修改系統電源計畫、要求權限、讀取會話內容，也不會連網檢查更新。唯一的外送動作是在「斷網自動重試」啟用期間進行的 **TCP 可達性探測**（預設 `api.deepseek.com:443`，僅握手、不傳資料）；關閉該開關即停止。

## 介面語言

面板的最後一個開關區列是**介面語言**選擇器：

- **跟隨 DSH** 為預設：外掛會跟隨 DSH 的語系，選項會顯示目前語言（`跟隨 DSH · 日本語`）。
- 選擇某種語言只會**覆寫**此外掛的語言——DSH 其餘部分仍維持自己的語系。選擇會立即生效，並儲存在 `~/.dsh/plugin-data/dsh-stay-awake/state.json`，因此重新整理或重新啟動後仍會保留。
- 再次選擇「跟隨 DSH」即可恢復自動行為。
- 每個選項顯示為 `母語名稱（目前介面語言）`，例如中文介面下為 `English（英文）`，英文介面下為 `简体中文（Simplified Chinese）`；名稱資料位於 `i18n/language-names.json`（完整的 19×19 對照表，與 hyperf-admin 的 `common.locales` 對齊，並新增荷蘭文／波蘭文／泰文）。
- 清單來自 `i18n/<locale>.json`，共提供 **19 種語言**：簡體中文、繁體中文、英文、日文、韓文、德文、西班牙文、法文、義大利文、葡萄牙文、俄文、荷蘭文、波蘭文、土耳其文、泰文、印地文、印尼文、越南文與阿拉伯文。
- `zh-CN / zh-Hans → 簡體中文`、`zh-TW / zh-HK → 繁體中文`，其他語系依語言前綴比對，未知語系則回退為英文。
- 文字方向跟隨**實際生效的語言**：覆寫為阿拉伯文時，即使 DSH 其餘部分仍為 LTR，面板也會立即切換為 RTL。

## 多語言

- 介面提供 **19 種語言**：簡體中文、繁體中文、英文、日文、韓文、德文、西班牙文、法文、義大利文、葡萄牙文、俄文、荷蘭文、波蘭文、土耳其文、泰文、印地文、印尼文、越南文與阿拉伯文。
- 語言由外掛自行管理（見上方「介面語言」）：預設跟隨 DSH 語系，彈層也可固定覆寫。它不再向 DSH 的全域選單新增語言，也不註冊共用字典，因此 GUI 其他部分不會改變。
- 翻譯位於 `i18n/<locale>.json`；`npm run i18n` 會產生內嵌字典，測試會強制檢查鍵集合一致、沒有空值、拉丁文字系沒有中日韓殘留，以及產生的 bundle 與來源相符。
- **阿拉伯文為由右至左**（`dir="rtl"`、邏輯對齊、面板從觸發元素的右緣展開）；`v0.6.1`、`cordis.patch.yml` 這類拉丁片段會透過 `dir="auto"` 維持自身方向。
- **翻譯為 AI 產生的初稿**，未經母語者審閱；歡迎透過 PR 修正對應的 `i18n/<locale>.json`（接著執行 `npm run i18n`）。

## 開發

```bash
node --test test/*.test.js              # 134 個單元、接線與 i18n 測試；不需要 DSH 執行階段
node --test test/integration/*.test.js  # macOS 整合測試（真實 caffeinate + 核心帳本）
```

版面配置：

```
index.js          主機入口：事件接線、對帳、路由、生命週期
client.js         瀏覽器端：指示器、彈層與支持檢視（建置時內嵌 19 份字典）
lib/config.js     設定驗證與預設值
lib/activity.js   活動記帳（純資料結構）
lib/controller.js 斷言狀態機（可注入時鐘與電源）
lib/platform.js   各平台指令產生（純函式）
lib/power.js      斷言行程生命週期
lib/resume.js     網路失敗重試資格（對應 conversationContinuation）
lib/probe.js      TCP 可達性探測
lib/auto-resume.js 網路恢復後的重試排程器
lib/server.js     同源狀態路由
i18n/             翻譯來源（每個語系一個 JSON 加一份名稱對照表）
scripts/build-i18n.mjs  產生內嵌字典與 locale/<locale>.json
docs/DETAIL*.md   外掛詳情頁文件（語言切換 + 狀態列/設定彈層/費用三張預覽）
docs/images/{indicator,panel,detail}.*.svg  詳情頁預覽圖（19 語言）
docs/REQUIREMENTS.md  需求與驗收標準
docs/VERIFICATION.md  真機驗證記錄與已知缺口
test/             單元與接線測試
test/integration/ 整合測試（macOS）
```

## 發布（維護者）

```bash
npm login --registry https://registry.npmjs.org   # 需要 @laraveladmin 作用域存取權
npm publish                                        # package.json 設定 publishConfig: public + npmjs registry
```

`npm pack --dry-run` 會顯示 tarball 內容（約 20 個檔案，不含測試）。

## 加入討論

有問題、建議，或只是想聊聊 DSH 外掛？歡迎加入 LaravelAdmin QQ 群：**391528810**。

<img src="https://cdn.jsdelivr.net/gh/laraveladmin-cn/dsh-stay-awake@main/docs/images/qq-group.png" width="320" alt="LaravelAdmin QQ 群 QR 碼">

## 支持專案

如果「守夜」對你有幫助，可以請作者喝杯咖啡。贊助完全出於自願，**絕不會改變授權、功能或更新節奏**，也不會解鎖任何東西。

<p align="center">
  <a href="https://www.laraveladmin.cn/dist/img/alipay.jpg"><img src="https://www.laraveladmin.cn/dist/img/alipay.jpg" width="200" alt="支付寶贊助 QR 碼"></a>
  <a href="https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg"><img src="https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg" width="200" alt="微信支付贊助 QR 碼"></a>
</p>

> 彈層也有相同入口（頁尾愛心圖示 → 支持）；只有開啟該檢視時才會載入圖片。新增付款管道只需在 `cordis.patch.yml` 的 `supportChannels` 下加一行（`id` / `image`，可選 `label` 與 `url`），分頁文字會讀取 `support.channel.<id>`，找不到時回退到 `label` 或 `id`。

## 許可證

以 [MIT](https://gitee.com/laravel-admin/dsh-stay-awake/blob/main/LICENSE) 授權發布：可自由使用、修改、再散布與販售，只要保留著作權與授權聲明即可。
