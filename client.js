window.__ModuleLoader__.load({
  id: '@laraveladmin/dsh-stay-awake',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    // Package-owned stylesheet insertion; falls back to an inline <style> node
    // when this client version does not expose the builtin.
    const stylesheet = (() => {
      try {
        const candidate = require('styles')
        return candidate && typeof candidate.insert === 'function' ? candidate : null
      } catch {
        return null
      }
    })()

    // Popovers must be positioned against the viewport. Slot ancestors can carry
    // transforms (which then become the containing block of a position:fixed
    // child), so an in-place panel gets shifted by the ancestor's offset and is
    // clipped at the window edge. The host's own dock popovers solve this with a
    // body portal; react-dom is in the client module table, so mirror that, and
    // fall back to the in-place render when the module is unavailable.
    // The same helper also portals the per-turn amount into the host's action
    // row (right after the usage display) instead of the turn-tail column.
    const reactDomModule = (() => {
      try {
        const reactDom = require('react-dom')
        return reactDom !== null && typeof reactDom.createPortal === 'function' ? reactDom : null
      } catch {
        return null
      }
    })()
    const portalTo = (node, target) => (reactDomModule === null || node === null || target === null || target === undefined
      ? node
      : reactDomModule.createPortal(node, target))
    const inPortal = (node) => (typeof document === 'undefined' || document.body === null ? node : portalTo(node, document.body))

    const NS = 'stay-awake'
    const ROUTE = '/api/stay-awake'
    const PACKAGE_NAME = '@laraveladmin/dsh-stay-awake'
    const REPO_URL = 'https://gitee.com/laravel-admin/dsh-stay-awake'
    const NPM_URL = `https://www.npmjs.com/package/${PACKAGE_NAME}/v/`
    const POLL_MIN_MS = 3000
    const POLL_MAX_MS = 60000
    // Host protocol this client understands: 7 adds restore-previous-cue (6
    // added custom cue management, 5 the donation channels, 4 the interface
    // language override).
    const PROTOCOL = 8
    // A protection indicator must never claim "holding" while it cannot prove it.
    const UNKNOWN_AFTER_FAILURES = 2

    // i18n:begin — generated from i18n/*.json by `npm run i18n`; do not edit by hand.
    const DICTS = {
      "zh": {
        "brand": "守夜",
        "state.connecting": "连接中",
        "state.idle": "未保持",
        "state.releasing": "释放中",
        "state.holding": "保持中",
        "state.failed": "异常",
        "state.disabled": "已关闭",
        "state.unknown": "状态未知",
        "detail.backend": "后端",
        "detail.scope": "范围",
        "detail.sources": "活跃源",
        "detail.since": "已持续",
        "detail.error": "原因",
        "sources.agents": "会话",
        "sources.maintenance": "维护",
        "sources.jobs": "后台任务",
        "scope.system": "仅系统",
        "scope.display": "含屏幕",
        "unit.none": "无",
        "hint.unreachable": "无法连接宿主状态服务，DSH 可能正在重启",
        "error.exited": "电源断言被意外终止，正在重试",
        "error.backend": "无法启动电源断言后端",
        "error.unsupported": "当前平台没有可用的电源后端",
        "error.unknown": "电源断言出现未知错误",
        "backend.caffeinate": "macOS 系统唤醒（caffeinate）",
        "backend.setthreadexecutionstate": "Windows 执行状态锁",
        "panel.enabled": "总开关",
        "panel.allowDisplaySleep": "允许屏幕休眠",
        "panel.allowDisplaySleepHint": "开启后只防系统休眠，屏幕按系统设置熄灭",
        "panel.hold": "临时保持",
        "panel.hold30": "30 分钟",
        "panel.hold120": "2 小时",
        "panel.holdCancel": "取消",
        "panel.sound": "提示音",
        "panel.testSound": "试听",
        "panel.testSuccess": "完成",
        "panel.testError": "失败",
        "panel.testQuestion": "提醒",
        "panel.testPlayed": "试听已播放",
        "panel.testUnavailable": "试听失败：没有可用的播放器",
        "panel.autoResume": "断网自动重试",
        "panel.autoResumeHint": "网络恢复后自动重试因断网失败的那一轮",
        "panel.resumeWaiting": "等待网络恢复…",
        "panel.resumeRetrying": "正在自动重试…",
        "panel.resumeFailed": "自动重试未成功",
        "panel.resumeRetried": "已自动重试（网络已恢复）",
        "panel.holdDisabled": "总开关关闭时无法临时保持",
        "panel.holdLeft": "剩余",
        "panel.saved": "已保存",
        "panel.saveFailed": "保存失败，请重试",
        "panel.staleHost": "宿主端未加载最新版本：请在插件页禁用再启用「守夜」，或重启 DSH",
        "panel.advanced": "防抖、兜底时长等高级参数在 profile 的 cordis.patch.yml 中配置",
        "panel.repo": "打开代码仓库",
        "panel.npm": "在 npm 查看该版本",
        "panel.language": "界面语言",
        "panel.languageFollow": "跟随 DSH",
        "panel.open": "打开守夜设置",
        "support.open": "支持项目",
        "support.title": "支持守夜",
        "support.hint": "如果「守夜」帮到了你，可以请作者喝杯咖啡。赞助完全自愿，不影响开源许可、功能与更新。",
        "support.back": "返回",
        "support.imageFailed": "二维码加载失败，点此打开原图",
        "support.channel.alipay": "支付宝",
        "support.channel.wechat": "微信支付",
        "support.enlarge": "点击放大",
        "support.close": "关闭",
        "support.openOriginal": "打开原图",
        "detail.alt": "「守夜」设置弹层示意图",
        "panel.advancedShort": "高级参数在 cordis.patch.yml 中配置",
        "sounds.title": "提示音设置",
        "sounds.manage": "管理",
        "sounds.choose": "选择文件",
        "sounds.reset": "恢复默认",
        "sounds.stop": "停止播放",
        "sounds.playing": "正在播放",
        "sounds.builtin": "内置",
        "sounds.tooLarge": "文件过大（最大 5 MB）",
        "sounds.badFormat": "不支持的音频格式",
        "sounds.uploadFailed": "上传失败",
        "sounds.restorePrevious": "恢复上次",
        "cost.turn": "本轮",
        "cost.turnTotal": "本轮合计",
        "cost.turnDetail": "本轮费用明细",
        "cost.total": "合计",
        "cost.self": "主代理",
        "cost.sub": "子代理",
        "cost.withSub": "含子代理",
        "cost.maintenance": "压缩/维护",
        "cost.requests": "请求",
        "cost.peak": "高峰",
        "cost.offpeak": "空闲",
        "cost.tokens": "Token",
        "cost.inputMiss": "输入（未命中）",
        "cost.inputHit": "输入（命中）",
        "cost.cacheWrite": "缓存写",
        "cost.output": "输出",
        "cost.unpriced": "未定价",
        "cost.unpricedItem": "该模型未定价",
        "cost.unpricedShort": "未定价",
        "cost.rules": "计算规则",
        "cost.workday": "工作日",
        "cost.fxPolicy": "汇率策略",
        "cost.fx": "汇率",
        "cost.calendar": "日历",
        "cost.prices": "价目",
        "cost.sources": "数据源",
        "cost.stale": "价目可能已过期（使用缓存）",
        "cost.refresh": "立即更新",
        "cost.saved": "已保存",
        "cost.actionFailed": "操作失败，请重试",
        "cost.detailLoading": "明细加载中…",
        "cost.detailFailed": "明细加载失败；上方为汇总",
        "cost.panelTitle": "费用统计",
        "cost.enabled": "计费统计",
        "cost.on": "开",
        "cost.off": "关",
        "cost.currency": "默认币种",
        "cost.subagents": "子代理费用",
        "cost.aggregate": "并入合计",
        "cost.selfOnly": "仅主代理",
        "cost.sessionTotal": "本会话",
        "cost.turnsRequests": "轮次 / 请求",
        "cost.openPanel": "打开费用统计",
        "cost.close": "关闭",
        "cost.footnote": "金额按请求发生时的单价与汇率计算；含本会话子代理树，不含标题生成与跨工作区。",
        "cost.firstNotice": "新增费用统计：按请求发生时的单价与汇率计算；开关、币种与子代理口径都在守夜设置里调整。",
        "cost.gotIt": "知道了",
        "cost.subagentList": "子代理明细",
        "cost.subagentRunning": "运行中",
        "cost.subagentSettled": "已结束",
        "cost.coveragePartial": "部分子代理未计入（历史/fork/已删除）",
        "cost.unattributedNote": "其中未归属",
        "cost.formula": "公式：token 费 = 未命中×单价 + 命中×单价 + 缓存写×单价 + 输出×单价；空闲时段×系数；再×倍率 + 按次费。",
        "cost.panelHint": "金额按请求发生时的单价与汇率计算；关闭后费用胶囊与回合金额隐藏，可随时在这里重新打开。",
        "cost.byModel": "按模型",
        "cost.cacheHit": "缓存命中率",
        "cost.masterHint": "总开关关闭时，计费统计会一并隐藏（偏好保留，重新打开总开关即恢复）。",
        "cost.breakdown": "费用构成",
        "cost.fxApprox": "非人民币 / 美元金额按最新公开汇率换算并标 ≈，仅供参考；CNY / USD 使用请求时的单价与汇率精确值。",
        "sounds.pause": "暂停",
        "sounds.play": "播放",
        "sounds.paused": "已暂停"
      },
      "zh-Hant": {
        "brand": "守夜",
        "state.connecting": "連線中",
        "state.idle": "未保持",
        "state.releasing": "釋放中",
        "state.holding": "保持中",
        "state.failed": "異常",
        "state.disabled": "已關閉",
        "state.unknown": "狀態未知",
        "detail.backend": "後端",
        "detail.scope": "範圍",
        "detail.sources": "作用中來源",
        "detail.since": "已持續",
        "detail.error": "原因",
        "sources.agents": "會話",
        "sources.maintenance": "維護",
        "sources.jobs": "背景工作",
        "scope.system": "僅系統",
        "scope.display": "含螢幕",
        "unit.none": "無",
        "hint.unreachable": "無法連線宿主狀態服務，DSH 可能正在重新啟動",
        "error.exited": "電源斷言被意外終止，正在重試",
        "error.backend": "無法啟動電源斷言後端",
        "error.unsupported": "目前平台沒有可用的電源後端",
        "error.unknown": "電源斷言發生未知錯誤",
        "backend.caffeinate": "macOS 系統喚醒（caffeinate）",
        "backend.setthreadexecutionstate": "Windows 執行狀態鎖",
        "panel.enabled": "總開關",
        "panel.allowDisplaySleep": "允許螢幕休眠",
        "panel.allowDisplaySleepHint": "開啟後只防止系統休眠，螢幕依系統設定熄滅",
        "panel.hold": "臨時保持",
        "panel.hold30": "30 分鐘",
        "panel.hold120": "2 小時",
        "panel.holdCancel": "取消",
        "panel.sound": "提示音",
        "panel.testSound": "試聽",
        "panel.testSuccess": "完成",
        "panel.testError": "失敗",
        "panel.testQuestion": "提醒",
        "panel.testPlayed": "試聽已播放",
        "panel.testUnavailable": "試聽失敗：沒有可用的播放程式",
        "panel.autoResume": "斷網自動重試",
        "panel.autoResumeHint": "網路恢復後自動重試因斷網失敗的那一輪",
        "panel.resumeWaiting": "等待網路恢復…",
        "panel.resumeRetrying": "正在自動重試…",
        "panel.resumeFailed": "自動重試未成功",
        "panel.resumeRetried": "已自動重試（網路已恢復）",
        "panel.holdDisabled": "總開關關閉時無法臨時保持",
        "panel.holdLeft": "剩餘",
        "panel.saved": "已儲存",
        "panel.saveFailed": "儲存失敗，請重試",
        "panel.staleHost": "宿主端未載入最新版本：請在外掛頁面停用再啟用「守夜」，或重新啟動 DSH",
        "panel.advanced": "防抖、兜底時長等進階參數在 profile 的 cordis.patch.yml 中設定",
        "panel.repo": "開啟程式碼倉庫",
        "panel.npm": "在 npm 查看此版本",
        "panel.language": "介面語言",
        "panel.languageFollow": "跟隨 DSH",
        "panel.open": "開啟守夜設定",
        "support.open": "支持專案",
        "support.title": "支持守夜",
        "support.hint": "如果「守夜」幫到了你，可以請作者喝杯咖啡。贊助完全自願，不影響開源授權、功能與更新。",
        "support.back": "返回",
        "support.imageFailed": "二維碼載入失敗，點此開啟原圖",
        "support.channel.alipay": "支付寶",
        "support.channel.wechat": "微信支付",
        "support.enlarge": "點擊放大",
        "support.close": "關閉",
        "support.openOriginal": "開啟原圖",
        "detail.alt": "「守夜」設定彈層示意圖",
        "panel.advancedShort": "進階參數在 cordis.patch.yml 中設定",
        "sounds.title": "提示音設定",
        "sounds.manage": "管理",
        "sounds.choose": "選擇檔案",
        "sounds.reset": "恢復預設",
        "sounds.stop": "停止播放",
        "sounds.playing": "正在播放",
        "sounds.builtin": "內建",
        "sounds.tooLarge": "檔案過大（最大 5 MB）",
        "sounds.badFormat": "不支援的音訊格式",
        "sounds.uploadFailed": "上傳失敗",
        "sounds.restorePrevious": "恢復上次",
        "cost.turn": "本輪",
        "cost.turnTotal": "本輪合計",
        "cost.turnDetail": "本輪費用明細",
        "cost.total": "合計",
        "cost.self": "主代理",
        "cost.sub": "子代理",
        "cost.withSub": "含子代理",
        "cost.maintenance": "壓縮/維護",
        "cost.requests": "請求",
        "cost.peak": "高峰",
        "cost.offpeak": "空閒",
        "cost.tokens": "Token",
        "cost.inputMiss": "輸入（未命中）",
        "cost.inputHit": "輸入（命中）",
        "cost.cacheWrite": "快取寫入",
        "cost.output": "輸出",
        "cost.unpriced": "未定價",
        "cost.unpricedItem": "該模型未定價",
        "cost.unpricedShort": "未定價",
        "cost.rules": "計算規則",
        "cost.workday": "工作日",
        "cost.fxPolicy": "匯率策略",
        "cost.fx": "匯率",
        "cost.calendar": "日曆",
        "cost.prices": "價目",
        "cost.sources": "資料來源",
        "cost.stale": "價目可能已過期（使用快取）",
        "cost.refresh": "立即更新",
        "cost.saved": "已儲存",
        "cost.actionFailed": "操作失敗，請重試",
        "cost.detailLoading": "明細載入中…",
        "cost.detailFailed": "明細載入失敗；上方為彙總",
        "cost.panelTitle": "費用統計",
        "cost.enabled": "計費統計",
        "cost.on": "開",
        "cost.off": "關",
        "cost.currency": "預設幣別",
        "cost.subagents": "子代理費用",
        "cost.aggregate": "併入合計",
        "cost.selfOnly": "僅主代理",
        "cost.sessionTotal": "本會話",
        "cost.turnsRequests": "輪次 / 請求",
        "cost.openPanel": "開啟費用統計",
        "cost.close": "關閉",
        "cost.footnote": "金額按請求發生時的單價與匯率計算；含本會話子代理樹，不含標題生成與跨工作區。",
        "cost.firstNotice": "新增費用統計：按請求發生時的單價與匯率計算；開關、幣別與子代理口徑都在守夜設定裡調整。",
        "cost.gotIt": "知道了",
        "cost.subagentList": "子代理明細",
        "cost.subagentRunning": "執行中",
        "cost.subagentSettled": "已結束",
        "cost.coveragePartial": "部分子代理未計入（歷史/fork/已刪除）",
        "cost.unattributedNote": "其中未歸屬",
        "cost.formula": "公式：token 費 = 未命中×單價 + 命中×單價 + 快取寫入×單價 + 輸出×單價；空閒時段×係數；再×倍率 + 按次費。",
        "cost.panelHint": "金額按請求發生時的單價與匯率計算；關閉後費用膠囊與回合金額隱藏，可隨時在這裡重新開啟。",
        "cost.byModel": "按模型",
        "cost.cacheHit": "快取命中率",
        "cost.masterHint": "總開關關閉時，計費統計會一併隱藏（偏好保留，重新開啟總開關即恢復）。",
        "cost.breakdown": "費用構成",
        "cost.fxApprox": "非人民幣 / 美元金額按最新公開匯率換算並標 ≈，僅供參考；CNY / USD 使用請求時的單價與匯率精確值。",
        "sounds.pause": "暫停",
        "sounds.play": "播放",
        "sounds.paused": "已暫停"
      },
      "en": {
        "brand": "Stay awake",
        "state.connecting": "Connecting",
        "state.idle": "Not holding",
        "state.releasing": "Releasing",
        "state.holding": "Holding",
        "state.failed": "Error",
        "state.disabled": "Off",
        "state.unknown": "Unknown",
        "detail.backend": "Backend",
        "detail.scope": "Scope",
        "detail.sources": "Sources",
        "detail.since": "Held for",
        "detail.error": "Reason",
        "sources.agents": "Agents",
        "sources.maintenance": "Maintenance",
        "sources.jobs": "Jobs",
        "scope.system": "system only",
        "scope.display": "incl. display",
        "unit.none": "none",
        "hint.unreachable": "Cannot reach the host status service; DSH may be restarting",
        "error.exited": "The power assertion exited unexpectedly; retrying",
        "error.backend": "Could not start the power assertion backend",
        "error.unsupported": "No power backend is available on this platform",
        "error.unknown": "The power assertion reported an unknown error",
        "backend.caffeinate": "macOS wake lock (caffeinate)",
        "backend.setthreadexecutionstate": "Windows execution state lock",
        "panel.enabled": "Enabled",
        "panel.allowDisplaySleep": "Allow display sleep",
        "panel.allowDisplaySleepHint": "Only system sleep is blocked; the screen follows the OS setting",
        "panel.hold": "Hold for",
        "panel.hold30": "30 min",
        "panel.hold120": "2 h",
        "panel.holdCancel": "Cancel",
        "panel.sound": "Sounds",
        "panel.testSound": "Test",
        "panel.testSuccess": "Done",
        "panel.testError": "Error",
        "panel.testQuestion": "Alert",
        "panel.testPlayed": "Test sound played",
        "panel.testUnavailable": "Test failed: no player found",
        "panel.autoResume": "Retry after reconnect",
        "panel.autoResumeHint": "Retry the turn that failed offline once the network is back",
        "panel.resumeWaiting": "Waiting for the network…",
        "panel.resumeRetrying": "Retrying automatically…",
        "panel.resumeFailed": "Automatic retry did not go through",
        "panel.resumeRetried": "Retried after the network came back",
        "panel.holdDisabled": "Enable the plugin first to hold",
        "panel.holdLeft": "left",
        "panel.saved": "Saved",
        "panel.saveFailed": "Could not save, please retry",
        "panel.staleHost": "The host half is running an older build: disable and re-enable Stay awake in Plugins, or restart DSH",
        "panel.advanced": "Debounce, hold cap and other advanced options live in the profile cordis.patch.yml",
        "panel.repo": "Open the source repository",
        "panel.npm": "View this version on npm",
        "panel.language": "Interface language",
        "panel.languageFollow": "Follow DSH",
        "panel.open": "Open Stay awake settings",
        "support.open": "Support",
        "support.title": "Support Stay awake",
        "support.hint": "If Stay awake helps you, you can buy the author a coffee. Donations are voluntary and never change the licence, features or updates.",
        "support.back": "Back",
        "support.imageFailed": "Could not load the QR image — open it directly",
        "support.channel.alipay": "Alipay",
        "support.channel.wechat": "WeChat Pay",
        "support.enlarge": "Click to enlarge",
        "support.close": "Close",
        "support.openOriginal": "Open original",
        "detail.alt": "Stay awake settings panel schematic",
        "panel.advancedShort": "Advanced options in cordis.patch.yml",
        "sounds.title": "Sound settings",
        "sounds.manage": "Manage",
        "sounds.choose": "Choose file",
        "sounds.reset": "Reset",
        "sounds.stop": "Stop playback",
        "sounds.playing": "Playing",
        "sounds.builtin": "Built-in",
        "sounds.tooLarge": "File too large (max 5 MB)",
        "sounds.badFormat": "Unsupported audio format",
        "sounds.uploadFailed": "Upload failed",
        "sounds.restorePrevious": "Restore last",
        "cost.turn": "Turn",
        "cost.turnTotal": "Turn total",
        "cost.turnDetail": "Turn cost detail",
        "cost.total": "Total",
        "cost.self": "Main agent",
        "cost.sub": "Subagents",
        "cost.withSub": "incl. subagents",
        "cost.maintenance": "Compaction / maintenance",
        "cost.requests": "Requests",
        "cost.peak": "Peak",
        "cost.offpeak": "Off-peak",
        "cost.tokens": "Tokens",
        "cost.inputMiss": "Input (miss)",
        "cost.inputHit": "Input (hit)",
        "cost.cacheWrite": "Cache write",
        "cost.output": "Output",
        "cost.unpriced": "Unpriced",
        "cost.unpricedItem": "This model is not priced",
        "cost.unpricedShort": "unpriced",
        "cost.rules": "Calculation rules",
        "cost.workday": "Workday",
        "cost.fxPolicy": "FX policy",
        "cost.fx": "FX",
        "cost.calendar": "Calendar",
        "cost.prices": "Prices",
        "cost.sources": "Sources",
        "cost.stale": "Prices may be stale (using cache)",
        "cost.refresh": "Refresh now",
        "cost.saved": "Saved",
        "cost.actionFailed": "Action failed; try again",
        "cost.detailLoading": "Loading detail…",
        "cost.detailFailed": "Detail failed; summary above",
        "cost.panelTitle": "Cost statistics",
        "cost.enabled": "Cost statistics",
        "cost.on": "On",
        "cost.off": "Off",
        "cost.currency": "Display currency",
        "cost.subagents": "Subagent costs",
        "cost.aggregate": "Include",
        "cost.selfOnly": "Main only",
        "cost.sessionTotal": "This session",
        "cost.turnsRequests": "Turns / requests",
        "cost.openPanel": "Open cost statistics",
        "cost.close": "Close",
        "cost.footnote": "Amounts use the price and FX snapshot at each request time; includes this session’s subagent tree, excludes title generation and other workspaces.",
        "cost.firstNotice": "New: cost statistics price each request with its unit price and FX at request time. Toggle, currency and subagent scope live in the Stay Awake settings.",
        "cost.gotIt": "Got it",
        "cost.subagentList": "Subagent detail",
        "cost.subagentRunning": "running",
        "cost.subagentSettled": "settled",
        "cost.coveragePartial": "Some subagents are not included (history/fork/deleted)",
        "cost.unattributedNote": "including unattributed",
        "cost.formula": "Formula: token fee = miss×rate + hit×rate + cache write×rate + output×rate; off-peak×factor; ×multiplier + per-request fee.",
        "cost.panelHint": "Amounts use the unit price and FX at request time; turning this off hides the cost pill and turn amounts — you can turn it back on here at any time.",
        "cost.byModel": "By model",
        "cost.cacheHit": "Cache hit rate",
        "cost.masterHint": "Cost statistics are hidden while the main switch is off; the preference is kept and restored when you turn the main switch back on.",
        "cost.breakdown": "Cost breakdown",
        "cost.fxApprox": "Amounts in other currencies are converted with the latest public FX rates and marked ≈; CNY / USD use the exact request-time price and rate.",
        "sounds.pause": "Pause",
        "sounds.play": "Play",
        "sounds.paused": "Paused"
      },
      "ar": {
        "brand": "ابقَ مستيقظًا",
        "state.connecting": "جارٍ الاتصال",
        "state.idle": "لا يمنع النوم",
        "state.releasing": "جارٍ التحرير",
        "state.holding": "قيد التثبيت",
        "state.failed": "خطأ",
        "state.disabled": "مغلق",
        "state.unknown": "غير معروف",
        "detail.backend": "الخلفية",
        "detail.scope": "النطاق",
        "detail.sources": "المصادر النشطة",
        "detail.since": "مثبّت منذ",
        "detail.error": "السبب",
        "sources.agents": "الجلسات",
        "sources.maintenance": "الصيانة",
        "sources.jobs": "المهام الخلفية",
        "scope.system": "النظام فقط",
        "scope.display": "بما في ذلك الشاشة",
        "unit.none": "لا شيء",
        "hint.unreachable": "تعذّر الوصول إلى خدمة حالة المضيف؛ قد يكون DSH قيد إعادة التشغيل",
        "error.exited": "توقف تثبيت الطاقة بشكل غير متوقع؛ جارٍ إعادة المحاولة",
        "error.backend": "تعذّر بدء خلفية تثبيت الطاقة",
        "error.unsupported": "لا تتوفر خلفية طاقة على هذه المنصة",
        "error.unknown": "أفاد تثبيت الطاقة بخطأ غير معروف",
        "backend.caffeinate": "قفل السكون في macOS (caffeinate)",
        "backend.setthreadexecutionstate": "قفل حالة التنفيذ في Windows",
        "panel.enabled": "مفعّل",
        "panel.allowDisplaySleep": "السماح بسكون الشاشة",
        "panel.allowDisplaySleepHint": "يُمنع سكون النظام فقط؛ تتبع الشاشة إعدادات النظام",
        "panel.hold": "ثبّت لمدة",
        "panel.hold30": "30 دقيقة",
        "panel.hold120": "ساعتان",
        "panel.holdCancel": "إلغاء",
        "panel.sound": "الأصوات",
        "panel.testSound": "تجربة",
        "panel.testSuccess": "تم",
        "panel.testError": "خطأ",
        "panel.testQuestion": "تنبيه",
        "panel.testPlayed": "تم تشغيل صوت التجربة",
        "panel.testUnavailable": "فشلت التجربة: لا يوجد مشغّل",
        "panel.autoResume": "أعد المحاولة بعد إعادة الاتصال",
        "panel.autoResumeHint": "يعيد تشغيل الدور الذي فشل دون اتصال عند عودة الشبكة",
        "panel.resumeWaiting": "بانتظار الشبكة…",
        "panel.resumeRetrying": "جارٍ إعادة المحاولة تلقائيًا…",
        "panel.resumeFailed": "لم تنجح إعادة المحاولة التلقائية",
        "panel.resumeRetried": "أُعيدت المحاولة بعد عودة الشبكة",
        "panel.holdDisabled": "فعّل الإضافة أولًا للتثبيت",
        "panel.holdLeft": "متبقٍ",
        "panel.saved": "تم الحفظ",
        "panel.saveFailed": "تعذّر الحفظ، يرجى إعادة المحاولة",
        "panel.staleHost": "جانب المضيف يعمل بإصدار أقدم: عطّل Stay awake في الإضافات ثم أعد تفعيله، أو أعد تشغيل DSH",
        "panel.advanced": "خفض الاهتزاز وحد التثبيت وخيارات أخرى في cordis.patch.yml للملف الشخصي",
        "panel.repo": "فتح مستودع المصدر",
        "panel.npm": "اعرض هذا الإصدار على npm",
        "panel.language": "لغة الواجهة",
        "panel.languageFollow": "اتبع DSH",
        "panel.open": "فتح إعدادات Stay awake",
        "support.open": "الدعم",
        "support.title": "دعم Stay awake",
        "support.hint": "إذا كان Stay awake مفيدًا لك، يمكنك دعوة المؤلف إلى فنجان قهوة. التبرعات طوعية ولا تغيّر الترخيص أو الميزات أو التحديثات.",
        "support.back": "رجوع",
        "support.imageFailed": "تعذّر تحميل صورة QR — افتحها مباشرة",
        "support.channel.alipay": "Alipay",
        "support.channel.wechat": "WeChat Pay",
        "support.enlarge": "انقر للتكبير",
        "support.close": "إغلاق",
        "support.openOriginal": "فتح الأصل",
        "detail.alt": "مخطط لوحة إعدادات Stay awake",
        "panel.advancedShort": "خيارات متقدمة في cordis.patch.yml",
        "sounds.title": "إعدادات الصوت",
        "sounds.manage": "إدارة",
        "sounds.choose": "اختيار ملف",
        "sounds.reset": "إعادة التعيين",
        "sounds.stop": "إيقاف التشغيل",
        "sounds.playing": "قيد التشغيل",
        "sounds.builtin": "مدمج",
        "sounds.tooLarge": "الملف كبير جدًا (5 ميغابايت كحد أقصى)",
        "sounds.badFormat": "تنسيق صوت غير مدعوم",
        "sounds.uploadFailed": "فشل الرفع",
        "sounds.restorePrevious": "استعادة السابق",
        "cost.turn": "Turn",
        "cost.turnTotal": "Turn total",
        "cost.turnDetail": "Turn cost detail",
        "cost.total": "Total",
        "cost.self": "Main agent",
        "cost.sub": "Subagents",
        "cost.withSub": "incl. subagents",
        "cost.maintenance": "Compaction / maintenance",
        "cost.requests": "Requests",
        "cost.peak": "Peak",
        "cost.offpeak": "Off-peak",
        "cost.tokens": "Tokens",
        "cost.inputMiss": "Input (miss)",
        "cost.inputHit": "Input (hit)",
        "cost.cacheWrite": "Cache write",
        "cost.output": "Output",
        "cost.unpriced": "Unpriced",
        "cost.unpricedItem": "This model is not priced",
        "cost.unpricedShort": "unpriced",
        "cost.rules": "Calculation rules",
        "cost.workday": "Workday",
        "cost.fxPolicy": "FX policy",
        "cost.fx": "FX",
        "cost.calendar": "Calendar",
        "cost.prices": "Prices",
        "cost.sources": "Sources",
        "cost.stale": "Prices may be stale (using cache)",
        "cost.refresh": "Refresh now",
        "cost.saved": "Saved",
        "cost.actionFailed": "Action failed; try again",
        "cost.detailLoading": "Loading detail…",
        "cost.detailFailed": "Detail failed; summary above",
        "cost.panelTitle": "Cost statistics",
        "cost.enabled": "Cost statistics",
        "cost.on": "On",
        "cost.off": "Off",
        "cost.currency": "Display currency",
        "cost.subagents": "Subagent costs",
        "cost.aggregate": "Include",
        "cost.selfOnly": "Main only",
        "cost.sessionTotal": "This session",
        "cost.turnsRequests": "Turns / requests",
        "cost.openPanel": "Open cost statistics",
        "cost.close": "Close",
        "cost.footnote": "Amounts use the price and FX snapshot at each request time; includes this session’s subagent tree, excludes title generation and other workspaces.",
        "cost.firstNotice": "New: cost statistics price each request with its unit price and FX at request time. Toggle, currency and subagent scope live in the Stay Awake settings.",
        "cost.gotIt": "Got it",
        "cost.subagentList": "Subagent detail",
        "cost.subagentRunning": "running",
        "cost.subagentSettled": "settled",
        "cost.coveragePartial": "Some subagents are not included (history/fork/deleted)",
        "cost.unattributedNote": "including unattributed",
        "cost.formula": "Formula: token fee = miss×rate + hit×rate + cache write×rate + output×rate; off-peak×factor; ×multiplier + per-request fee.",
        "cost.panelHint": "Amounts use the unit price and FX at request time; turning this off hides the cost pill and turn amounts — you can turn it back on here at any time.",
        "cost.byModel": "By model",
        "cost.cacheHit": "Cache hit rate",
        "cost.masterHint": "Cost statistics are hidden while the main switch is off; the preference is kept and restored when you turn the main switch back on.",
        "cost.breakdown": "Cost breakdown",
        "cost.fxApprox": "Amounts in other currencies are converted with the latest public FX rates and marked ≈; CNY / USD use the exact request-time price and rate.",
        "sounds.pause": "Pause",
        "sounds.play": "Play",
        "sounds.paused": "Paused"
      },
      "de": {
        "brand": "Wach bleiben",
        "state.connecting": "Verbinden",
        "state.idle": "Hält nicht",
        "state.releasing": "Wird freigegeben",
        "state.holding": "Hält",
        "state.failed": "Fehler",
        "state.disabled": "Aus",
        "state.unknown": "Unbekannt",
        "detail.backend": "Backend",
        "detail.scope": "Umfang",
        "detail.sources": "Aktive Quellen",
        "detail.since": "Hält seit",
        "detail.error": "Grund",
        "sources.agents": "Sitzungen",
        "sources.maintenance": "Wartung",
        "sources.jobs": "Hintergrundjobs",
        "scope.system": "nur System",
        "scope.display": "inkl. Bildschirm",
        "unit.none": "keine",
        "hint.unreachable": "Der Host-Statusdienst ist nicht erreichbar; DSH startet möglicherweise neu",
        "error.exited": "Die Energiesperre wurde unerwartet beendet; neuer Versuch läuft",
        "error.backend": "Das Energiesperren-Backend konnte nicht gestartet werden",
        "error.unsupported": "Für diese Plattform ist kein Energiesperren-Backend verfügbar",
        "error.unknown": "Die Energiesperre meldete einen unbekannten Fehler",
        "backend.caffeinate": "macOS-Wachhaltesperre (caffeinate)",
        "backend.setthreadexecutionstate": "Windows-Ausführungsstatus-Sperre",
        "panel.enabled": "Aktiviert",
        "panel.allowDisplaySleep": "Bildschirm schlafen lassen",
        "panel.allowDisplaySleepHint": "Nur der Systemschlaf wird blockiert; der Bildschirm folgt der OS-Einstellung",
        "panel.hold": "Halten für",
        "panel.hold30": "30 Min.",
        "panel.hold120": "2 Std.",
        "panel.holdCancel": "Abbrechen",
        "panel.sound": "Töne",
        "panel.testSound": "Test",
        "panel.testSuccess": "Fertig",
        "panel.testError": "Fehler",
        "panel.testQuestion": "Hinweis",
        "panel.testPlayed": "Testton abgespielt",
        "panel.testUnavailable": "Test fehlgeschlagen: kein Player gefunden",
        "panel.autoResume": "Nach Wiederverbindung wiederholen",
        "panel.autoResumeHint": "Wiederholt den offline gescheiterten Durchlauf, sobald das Netzwerk zurück ist",
        "panel.resumeWaiting": "Warte auf das Netzwerk…",
        "panel.resumeRetrying": "Automatischer neuer Versuch…",
        "panel.resumeFailed": "Automatischer neuer Versuch fehlgeschlagen",
        "panel.resumeRetried": "Nach der Netzwerkrückkehr wiederholt",
        "panel.holdDisabled": "Zuerst das Plugin aktivieren",
        "panel.holdLeft": "übrig",
        "panel.saved": "Gespeichert",
        "panel.saveFailed": "Speichern fehlgeschlagen, bitte erneut versuchen",
        "panel.staleHost": "Die Host-Hälfte läuft mit einem älteren Build: Stay awake in den Plugins deaktivieren und wieder aktivieren oder DSH neu starten",
        "panel.advanced": "Entprellung, Haltegrenze und weitere Optionen stehen in cordis.patch.yml des Profils",
        "panel.repo": "Quell-Repository öffnen",
        "panel.npm": "Diese Version auf npm ansehen",
        "panel.language": "Anzeigesprache",
        "panel.languageFollow": "DSH folgen",
        "panel.open": "Stay-awake-Einstellungen öffnen",
        "support.open": "Unterstützen",
        "support.title": "Stay awake unterstützen",
        "support.hint": "Wenn Stay awake hilft, kannst du dem Autor einen Kaffee spendieren. Spenden sind freiwillig und ändern Lizenz, Funktionen und Updates nicht.",
        "support.back": "Zurück",
        "support.imageFailed": "QR-Bild konnte nicht geladen werden – hier direkt öffnen",
        "support.channel.alipay": "Alipay",
        "support.channel.wechat": "WeChat Pay",
        "support.enlarge": "Klicken zum Vergrößern",
        "support.close": "Schließen",
        "support.openOriginal": "Original öffnen",
        "detail.alt": "Schematische Darstellung des Stay-awake-Panels",
        "panel.advancedShort": "Erweiterte Optionen in cordis.patch.yml",
        "sounds.title": "Toneinstellungen",
        "sounds.manage": "Verwalten",
        "sounds.choose": "Datei wählen",
        "sounds.reset": "Zurücksetzen",
        "sounds.stop": "Wiedergabe stoppen",
        "sounds.playing": "Wird abgespielt",
        "sounds.builtin": "Integriert",
        "sounds.tooLarge": "Datei zu groß (max. 5 MB)",
        "sounds.badFormat": "Nicht unterstütztes Audioformat",
        "sounds.uploadFailed": "Upload fehlgeschlagen",
        "sounds.restorePrevious": "Letztes wiederherstellen",
        "cost.turn": "Turn",
        "cost.turnTotal": "Turn total",
        "cost.turnDetail": "Turn cost detail",
        "cost.total": "Total",
        "cost.self": "Main agent",
        "cost.sub": "Subagents",
        "cost.withSub": "incl. subagents",
        "cost.maintenance": "Compaction / maintenance",
        "cost.requests": "Requests",
        "cost.peak": "Peak",
        "cost.offpeak": "Off-peak",
        "cost.tokens": "Tokens",
        "cost.inputMiss": "Input (miss)",
        "cost.inputHit": "Input (hit)",
        "cost.cacheWrite": "Cache write",
        "cost.output": "Output",
        "cost.unpriced": "Unpriced",
        "cost.unpricedItem": "This model is not priced",
        "cost.unpricedShort": "unpriced",
        "cost.rules": "Calculation rules",
        "cost.workday": "Workday",
        "cost.fxPolicy": "FX policy",
        "cost.fx": "FX",
        "cost.calendar": "Calendar",
        "cost.prices": "Prices",
        "cost.sources": "Sources",
        "cost.stale": "Prices may be stale (using cache)",
        "cost.refresh": "Refresh now",
        "cost.saved": "Saved",
        "cost.actionFailed": "Action failed; try again",
        "cost.detailLoading": "Loading detail…",
        "cost.detailFailed": "Detail failed; summary above",
        "cost.panelTitle": "Cost statistics",
        "cost.enabled": "Cost statistics",
        "cost.on": "On",
        "cost.off": "Off",
        "cost.currency": "Display currency",
        "cost.subagents": "Subagent costs",
        "cost.aggregate": "Include",
        "cost.selfOnly": "Main only",
        "cost.sessionTotal": "This session",
        "cost.turnsRequests": "Turns / requests",
        "cost.openPanel": "Open cost statistics",
        "cost.close": "Close",
        "cost.footnote": "Amounts use the price and FX snapshot at each request time; includes this session’s subagent tree, excludes title generation and other workspaces.",
        "cost.firstNotice": "New: cost statistics price each request with its unit price and FX at request time. Toggle, currency and subagent scope live in the Stay Awake settings.",
        "cost.gotIt": "Got it",
        "cost.subagentList": "Subagent detail",
        "cost.subagentRunning": "running",
        "cost.subagentSettled": "settled",
        "cost.coveragePartial": "Some subagents are not included (history/fork/deleted)",
        "cost.unattributedNote": "including unattributed",
        "cost.formula": "Formula: token fee = miss×rate + hit×rate + cache write×rate + output×rate; off-peak×factor; ×multiplier + per-request fee.",
        "cost.panelHint": "Amounts use the unit price and FX at request time; turning this off hides the cost pill and turn amounts — you can turn it back on here at any time.",
        "cost.byModel": "By model",
        "cost.cacheHit": "Cache hit rate",
        "cost.masterHint": "Cost statistics are hidden while the main switch is off; the preference is kept and restored when you turn the main switch back on.",
        "cost.breakdown": "Cost breakdown",
        "cost.fxApprox": "Amounts in other currencies are converted with the latest public FX rates and marked ≈; CNY / USD use the exact request-time price and rate.",
        "sounds.pause": "Pause",
        "sounds.play": "Play",
        "sounds.paused": "Paused"
      },
      "es": {
        "brand": "Mantener despierto",
        "state.connecting": "Conectando",
        "state.idle": "Sin mantener",
        "state.releasing": "Liberando",
        "state.holding": "Manteniendo",
        "state.failed": "Error",
        "state.disabled": "Apagado",
        "state.unknown": "Desconocido",
        "detail.backend": "Motor",
        "detail.scope": "Alcance",
        "detail.sources": "Fuentes activas",
        "detail.since": "Mantenido desde",
        "detail.error": "Motivo",
        "sources.agents": "Sesiones",
        "sources.maintenance": "Mantenimiento",
        "sources.jobs": "Tareas en segundo plano",
        "scope.system": "solo sistema",
        "scope.display": "incl. pantalla",
        "unit.none": "ninguno",
        "hint.unreachable": "No se puede acceder al servicio de estado del host; DSH puede estar reiniciándose",
        "error.exited": "La aserción de energía terminó inesperadamente; reintentando",
        "error.backend": "No se pudo iniciar el motor de aserción de energía",
        "error.unsupported": "No hay motor de energía disponible en esta plataforma",
        "error.unknown": "La aserción de energía informó un error desconocido",
        "backend.caffeinate": "Bloqueo de reposo de macOS (caffeinate)",
        "backend.setthreadexecutionstate": "Bloqueo de estado de ejecución de Windows",
        "panel.enabled": "Activado",
        "panel.allowDisplaySleep": "Permitir reposo de pantalla",
        "panel.allowDisplaySleepHint": "Solo se bloquea el reposo del sistema; la pantalla sigue la configuración del sistema",
        "panel.hold": "Mantener",
        "panel.hold30": "30 min",
        "panel.hold120": "2 h",
        "panel.holdCancel": "Cancelar",
        "panel.sound": "Sonidos",
        "panel.testSound": "Probar",
        "panel.testSuccess": "Hecho",
        "panel.testError": "Error",
        "panel.testQuestion": "Aviso",
        "panel.testPlayed": "Sonido de prueba reproducido",
        "panel.testUnavailable": "Prueba fallida: no se encontró reproductor",
        "panel.autoResume": "Reintentar al reconectar",
        "panel.autoResumeHint": "Reintenta el turno que falló sin conexión cuando vuelve la red",
        "panel.resumeWaiting": "Esperando la red…",
        "panel.resumeRetrying": "Reintentando automáticamente…",
        "panel.resumeFailed": "El reintento automático no funcionó",
        "panel.resumeRetried": "Reintentado tras volver la red",
        "panel.holdDisabled": "Activa el plugin primero para mantener",
        "panel.holdLeft": "restante",
        "panel.saved": "Guardado",
        "panel.saveFailed": "No se pudo guardar, inténtalo de nuevo",
        "panel.staleHost": "La parte host usa una versión antigua: desactiva y reactiva Stay awake en Plugins, o reinicia DSH",
        "panel.advanced": "El antirrebote, el límite de mantenimiento y otras opciones están en cordis.patch.yml del perfil",
        "panel.repo": "Abrir el repositorio de código",
        "panel.npm": "Ver esta versión en npm",
        "panel.language": "Idioma de la interfaz",
        "panel.languageFollow": "Seguir DSH",
        "panel.open": "Abrir ajustes de Stay awake",
        "support.open": "Apoyar",
        "support.title": "Apoyar Stay awake",
        "support.hint": "Si Stay awake te ayuda, puedes invitar al autor a un café. Las donaciones son voluntarias y no afectan a la licencia, las funciones ni las actualizaciones.",
        "support.back": "Volver",
        "support.imageFailed": "No se pudo cargar la imagen QR: ábrela directamente",
        "support.channel.alipay": "Alipay",
        "support.channel.wechat": "WeChat Pay",
        "support.enlarge": "Clic para ampliar",
        "support.close": "Cerrar",
        "support.openOriginal": "Abrir original",
        "detail.alt": "Esquema del panel de Stay awake",
        "panel.advancedShort": "Opciones avanzadas en cordis.patch.yml",
        "sounds.title": "Ajustes de sonido",
        "sounds.manage": "Gestionar",
        "sounds.choose": "Elegir archivo",
        "sounds.reset": "Restablecer",
        "sounds.stop": "Detener reproducción",
        "sounds.playing": "Reproduciendo",
        "sounds.builtin": "Integrado",
        "sounds.tooLarge": "Archivo demasiado grande (máx. 5 MB)",
        "sounds.badFormat": "Formato de audio no compatible",
        "sounds.uploadFailed": "Error al subir",
        "sounds.restorePrevious": "Restaurar la última",
        "cost.turn": "Turn",
        "cost.turnTotal": "Turn total",
        "cost.turnDetail": "Turn cost detail",
        "cost.total": "Total",
        "cost.self": "Main agent",
        "cost.sub": "Subagents",
        "cost.withSub": "incl. subagents",
        "cost.maintenance": "Compaction / maintenance",
        "cost.requests": "Requests",
        "cost.peak": "Peak",
        "cost.offpeak": "Off-peak",
        "cost.tokens": "Tokens",
        "cost.inputMiss": "Input (miss)",
        "cost.inputHit": "Input (hit)",
        "cost.cacheWrite": "Cache write",
        "cost.output": "Output",
        "cost.unpriced": "Unpriced",
        "cost.unpricedItem": "This model is not priced",
        "cost.unpricedShort": "unpriced",
        "cost.rules": "Calculation rules",
        "cost.workday": "Workday",
        "cost.fxPolicy": "FX policy",
        "cost.fx": "FX",
        "cost.calendar": "Calendar",
        "cost.prices": "Prices",
        "cost.sources": "Sources",
        "cost.stale": "Prices may be stale (using cache)",
        "cost.refresh": "Refresh now",
        "cost.saved": "Saved",
        "cost.actionFailed": "Action failed; try again",
        "cost.detailLoading": "Loading detail…",
        "cost.detailFailed": "Detail failed; summary above",
        "cost.panelTitle": "Cost statistics",
        "cost.enabled": "Cost statistics",
        "cost.on": "On",
        "cost.off": "Off",
        "cost.currency": "Display currency",
        "cost.subagents": "Subagent costs",
        "cost.aggregate": "Include",
        "cost.selfOnly": "Main only",
        "cost.sessionTotal": "This session",
        "cost.turnsRequests": "Turns / requests",
        "cost.openPanel": "Open cost statistics",
        "cost.close": "Close",
        "cost.footnote": "Amounts use the price and FX snapshot at each request time; includes this session’s subagent tree, excludes title generation and other workspaces.",
        "cost.firstNotice": "New: cost statistics price each request with its unit price and FX at request time. Toggle, currency and subagent scope live in the Stay Awake settings.",
        "cost.gotIt": "Got it",
        "cost.subagentList": "Subagent detail",
        "cost.subagentRunning": "running",
        "cost.subagentSettled": "settled",
        "cost.coveragePartial": "Some subagents are not included (history/fork/deleted)",
        "cost.unattributedNote": "including unattributed",
        "cost.formula": "Formula: token fee = miss×rate + hit×rate + cache write×rate + output×rate; off-peak×factor; ×multiplier + per-request fee.",
        "cost.panelHint": "Amounts use the unit price and FX at request time; turning this off hides the cost pill and turn amounts — you can turn it back on here at any time.",
        "cost.byModel": "By model",
        "cost.cacheHit": "Cache hit rate",
        "cost.masterHint": "Cost statistics are hidden while the main switch is off; the preference is kept and restored when you turn the main switch back on.",
        "cost.breakdown": "Cost breakdown",
        "cost.fxApprox": "Amounts in other currencies are converted with the latest public FX rates and marked ≈; CNY / USD use the exact request-time price and rate.",
        "sounds.pause": "Pause",
        "sounds.play": "Play",
        "sounds.paused": "Paused"
      },
      "fr": {
        "brand": "Rester éveillé",
        "state.connecting": "Connexion",
        "state.idle": "Inactif",
        "state.releasing": "Libération",
        "state.holding": "Maintien",
        "state.failed": "Erreur",
        "state.disabled": "Désactivé",
        "state.unknown": "Inconnu",
        "detail.backend": "Moteur",
        "detail.scope": "Portée",
        "detail.sources": "Sources actives",
        "detail.since": "Maintenu depuis",
        "detail.error": "Raison",
        "sources.agents": "Sessions",
        "sources.maintenance": "Maintenance",
        "sources.jobs": "Tâches de fond",
        "scope.system": "système seul",
        "scope.display": "écran inclus",
        "unit.none": "aucun",
        "hint.unreachable": "Service d'état de l'hôte injoignable ; DSH redémarre peut-être",
        "error.exited": "L'assertion d'alimentation s'est arrêtée de façon inattendue ; nouvelle tentative",
        "error.backend": "Impossible de démarrer le moteur d'assertion d'alimentation",
        "error.unsupported": "Aucun moteur d'alimentation disponible sur cette plateforme",
        "error.unknown": "L'assertion d'alimentation a signalé une erreur inconnue",
        "backend.caffeinate": "Verrou de veille macOS (caffeinate)",
        "backend.setthreadexecutionstate": "Verrou d'état d'exécution Windows",
        "panel.enabled": "Activé",
        "panel.allowDisplaySleep": "Autoriser la veille de l'écran",
        "panel.allowDisplaySleepHint": "Seule la veille système est bloquée ; l'écran suit le réglage de l'OS",
        "panel.hold": "Maintenir",
        "panel.hold30": "30 min",
        "panel.hold120": "2 h",
        "panel.holdCancel": "Annuler",
        "panel.sound": "Sons",
        "panel.testSound": "Tester",
        "panel.testSuccess": "Terminé",
        "panel.testError": "Erreur",
        "panel.testQuestion": "Alerte",
        "panel.testPlayed": "Son de test joué",
        "panel.testUnavailable": "Test échoué : aucun lecteur trouvé",
        "panel.autoResume": "Réessayer après reconnexion",
        "panel.autoResumeHint": "Relance le tour échoué hors ligne dès que le réseau revient",
        "panel.resumeWaiting": "En attente du réseau…",
        "panel.resumeRetrying": "Nouvelle tentative automatique…",
        "panel.resumeFailed": "La nouvelle tentative automatique a échoué",
        "panel.resumeRetried": "Relancé après le retour du réseau",
        "panel.holdDisabled": "Activez d'abord l'extension",
        "panel.holdLeft": "restant",
        "panel.saved": "Enregistré",
        "panel.saveFailed": "Échec de l'enregistrement, veuillez réessayer",
        "panel.staleHost": "La moitié hôte utilise une version plus ancienne : désactivez puis réactivez Stay awake dans Plugins, ou redémarrez DSH",
        "panel.advanced": "Anti-rebond, plafond de maintien et autres options dans cordis.patch.yml du profil",
        "panel.repo": "Ouvrir le dépôt source",
        "panel.npm": "Voir cette version sur npm",
        "panel.language": "Langue de l'interface",
        "panel.languageFollow": "Suivre DSH",
        "panel.open": "Ouvrir les réglages de Stay awake",
        "support.open": "Soutenir",
        "support.title": "Soutenir Stay awake",
        "support.hint": "Si Stay awake vous aide, vous pouvez offrir un café à l'auteur. Les dons sont volontaires et ne changent ni la licence, ni les fonctionnalités, ni les mises à jour.",
        "support.back": "Retour",
        "support.imageFailed": "Impossible de charger l'image QR — ouvrez-la directement",
        "support.channel.alipay": "Alipay",
        "support.channel.wechat": "WeChat Pay",
        "support.enlarge": "Cliquer pour agrandir",
        "support.close": "Fermer",
        "support.openOriginal": "Ouvrir l'original",
        "detail.alt": "Schéma du panneau Stay awake",
        "panel.advancedShort": "Options avancées dans cordis.patch.yml",
        "sounds.title": "Réglages du son",
        "sounds.manage": "Gérer",
        "sounds.choose": "Choisir un fichier",
        "sounds.reset": "Réinitialiser",
        "sounds.stop": "Arrêter la lecture",
        "sounds.playing": "Lecture en cours",
        "sounds.builtin": "Intégré",
        "sounds.tooLarge": "Fichier trop volumineux (5 Mo max)",
        "sounds.badFormat": "Format audio non pris en charge",
        "sounds.uploadFailed": "Échec de l'envoi",
        "sounds.restorePrevious": "Restaurer la précédente",
        "cost.turn": "Turn",
        "cost.turnTotal": "Turn total",
        "cost.turnDetail": "Turn cost detail",
        "cost.total": "Total",
        "cost.self": "Main agent",
        "cost.sub": "Subagents",
        "cost.withSub": "incl. subagents",
        "cost.maintenance": "Compaction / maintenance",
        "cost.requests": "Requests",
        "cost.peak": "Peak",
        "cost.offpeak": "Off-peak",
        "cost.tokens": "Tokens",
        "cost.inputMiss": "Input (miss)",
        "cost.inputHit": "Input (hit)",
        "cost.cacheWrite": "Cache write",
        "cost.output": "Output",
        "cost.unpriced": "Unpriced",
        "cost.unpricedItem": "This model is not priced",
        "cost.unpricedShort": "unpriced",
        "cost.rules": "Calculation rules",
        "cost.workday": "Workday",
        "cost.fxPolicy": "FX policy",
        "cost.fx": "FX",
        "cost.calendar": "Calendar",
        "cost.prices": "Prices",
        "cost.sources": "Sources",
        "cost.stale": "Prices may be stale (using cache)",
        "cost.refresh": "Refresh now",
        "cost.saved": "Saved",
        "cost.actionFailed": "Action failed; try again",
        "cost.detailLoading": "Loading detail…",
        "cost.detailFailed": "Detail failed; summary above",
        "cost.panelTitle": "Cost statistics",
        "cost.enabled": "Cost statistics",
        "cost.on": "On",
        "cost.off": "Off",
        "cost.currency": "Display currency",
        "cost.subagents": "Subagent costs",
        "cost.aggregate": "Include",
        "cost.selfOnly": "Main only",
        "cost.sessionTotal": "This session",
        "cost.turnsRequests": "Turns / requests",
        "cost.openPanel": "Open cost statistics",
        "cost.close": "Close",
        "cost.footnote": "Amounts use the price and FX snapshot at each request time; includes this session’s subagent tree, excludes title generation and other workspaces.",
        "cost.firstNotice": "New: cost statistics price each request with its unit price and FX at request time. Toggle, currency and subagent scope live in the Stay Awake settings.",
        "cost.gotIt": "Got it",
        "cost.subagentList": "Subagent detail",
        "cost.subagentRunning": "running",
        "cost.subagentSettled": "settled",
        "cost.coveragePartial": "Some subagents are not included (history/fork/deleted)",
        "cost.unattributedNote": "including unattributed",
        "cost.formula": "Formula: token fee = miss×rate + hit×rate + cache write×rate + output×rate; off-peak×factor; ×multiplier + per-request fee.",
        "cost.panelHint": "Amounts use the unit price and FX at request time; turning this off hides the cost pill and turn amounts — you can turn it back on here at any time.",
        "cost.byModel": "By model",
        "cost.cacheHit": "Cache hit rate",
        "cost.masterHint": "Cost statistics are hidden while the main switch is off; the preference is kept and restored when you turn the main switch back on.",
        "cost.breakdown": "Cost breakdown",
        "cost.fxApprox": "Amounts in other currencies are converted with the latest public FX rates and marked ≈; CNY / USD use the exact request-time price and rate.",
        "sounds.pause": "Pause",
        "sounds.play": "Play",
        "sounds.paused": "Paused"
      },
      "hi": {
        "brand": "जागते रहें",
        "state.connecting": "कनेक्ट हो रहा है",
        "state.idle": "नहीं रोका हुआ",
        "state.releasing": "छोड़ा जा रहा है",
        "state.holding": "रोका हुआ",
        "state.failed": "त्रुटि",
        "state.disabled": "बंद",
        "state.unknown": "अज्ञात",
        "detail.backend": "बैकएंड",
        "detail.scope": "दायरा",
        "detail.sources": "सक्रिय स्रोत",
        "detail.since": "कितनी देर से",
        "detail.error": "कारण",
        "sources.agents": "सत्र",
        "sources.maintenance": "रखरखाव",
        "sources.jobs": "पृष्ठभूमि कार्य",
        "scope.system": "केवल सिस्टम",
        "scope.display": "स्क्रीन सहित",
        "unit.none": "कोई नहीं",
        "hint.unreachable": "होस्ट स्टेटस सेवा तक नहीं पहुँच सके; DSH पुनः आरंभ हो रहा हो सकता है",
        "error.exited": "पावर असेर्शन अचानक बंद हो गया; फिर से प्रयास किया जा रहा है",
        "error.backend": "पावर असेर्शन बैकएंड शुरू नहीं हो सका",
        "error.unsupported": "इस प्लेटफ़ॉर्म पर कोई पावर बैकएंड उपलब्ध नहीं है",
        "error.unknown": "पावर असेर्शन ने अज्ञात त्रुटि बताई",
        "backend.caffeinate": "macOS स्लीप लॉक (caffeinate)",
        "backend.setthreadexecutionstate": "Windows निष्पादन-स्थिति लॉक",
        "panel.enabled": "सक्षम",
        "panel.allowDisplaySleep": "स्क्रीन स्लीप की अनुमति दें",
        "panel.allowDisplaySleepHint": "केवल सिस्टम स्लीप रोकी जाती है; स्क्रीन OS सेटिंग का पालन करती है",
        "panel.hold": "इतने समय तक रोकें",
        "panel.hold30": "30 मिनट",
        "panel.hold120": "2 घंटे",
        "panel.holdCancel": "रद्द करें",
        "panel.sound": "ध्वनियाँ",
        "panel.testSound": "सुनें",
        "panel.testSuccess": "पूर्ण",
        "panel.testError": "त्रुटि",
        "panel.testQuestion": "सूचना",
        "panel.testPlayed": "परीक्षण ध्वनि चलाई गई",
        "panel.testUnavailable": "परीक्षण विफल: कोई प्लेयर नहीं मिला",
        "panel.autoResume": "फिर कनेक्ट होने पर पुनः प्रयास",
        "panel.autoResumeHint": "नेटवर्क लौटने पर ऑफ़लाइन विफल हुआ राउंड फिर चलाता है",
        "panel.resumeWaiting": "नेटवर्क की प्रतीक्षा…",
        "panel.resumeRetrying": "स्वतः पुनः प्रयास…",
        "panel.resumeFailed": "स्वतः पुनः प्रयास सफल नहीं हुआ",
        "panel.resumeRetried": "नेटवर्क लौटने पर पुनः प्रयास किया",
        "panel.holdDisabled": "पहले प्लगइन सक्षम करें",
        "panel.holdLeft": "शेष",
        "panel.saved": "सहेजा गया",
        "panel.saveFailed": "सहेजा नहीं जा सका, कृपया फिर प्रयास करें",
        "panel.staleHost": "होस्ट भाग पुराने बिल्ड पर है: प्लगइन्स में Stay awake को बंद करके फिर चालू करें, या DSH पुनः आरंभ करें",
        "panel.advanced": "डिबाउंस, अधिकतम अवधि और अन्य विकल्प प्रोफ़ाइल के cordis.patch.yml में हैं",
        "panel.repo": "स्रोत रिपॉज़िटरी खोलें",
        "panel.npm": "यह संस्करण npm पर देखें",
        "panel.language": "इंटरफ़ेस भाषा",
        "panel.languageFollow": "DSH का पालन करें",
        "panel.open": "Stay awake सेटिंग खोलें",
        "support.open": "सहयोग करें",
        "support.title": "Stay awake का सहयोग करें",
        "support.hint": "अगर Stay awake आपके काम आया है, तो लेखक को कॉफ़ी दे सकते हैं। सहयोग पूरी तरह स्वैच्छिक है और लाइसेंस, सुविधाओं या अपडेट को प्रभावित नहीं करता।",
        "support.back": "वापस",
        "support.imageFailed": "QR छवि लोड नहीं हो सकी — सीधे खोलें",
        "support.channel.alipay": "Alipay",
        "support.channel.wechat": "WeChat Pay",
        "support.enlarge": "बड़ा करने के लिए क्लिक करें",
        "support.close": "बंद करें",
        "support.openOriginal": "मूल खोलें",
        "detail.alt": "Stay awake सेटिंग पैनल का योजनाबद्ध चित्र",
        "panel.advancedShort": "उन्नत विकल्प cordis.patch.yml में",
        "sounds.title": "ध्वनि सेटिंग",
        "sounds.manage": "प्रबंधित करें",
        "sounds.choose": "फ़ाइल चुनें",
        "sounds.reset": "रीसेट करें",
        "sounds.stop": "चलाना बंद करें",
        "sounds.playing": "चल रहा है",
        "sounds.builtin": "अंतर्निहित",
        "sounds.tooLarge": "फ़ाइल बहुत बड़ी (अधिकतम 5 MB)",
        "sounds.badFormat": "असमर्थित ऑडियो प्रारूप",
        "sounds.uploadFailed": "अपलोड विफल",
        "sounds.restorePrevious": "पिछला पुनर्स्थापित करें",
        "cost.turn": "Turn",
        "cost.turnTotal": "Turn total",
        "cost.turnDetail": "Turn cost detail",
        "cost.total": "Total",
        "cost.self": "Main agent",
        "cost.sub": "Subagents",
        "cost.withSub": "incl. subagents",
        "cost.maintenance": "Compaction / maintenance",
        "cost.requests": "Requests",
        "cost.peak": "Peak",
        "cost.offpeak": "Off-peak",
        "cost.tokens": "Tokens",
        "cost.inputMiss": "Input (miss)",
        "cost.inputHit": "Input (hit)",
        "cost.cacheWrite": "Cache write",
        "cost.output": "Output",
        "cost.unpriced": "Unpriced",
        "cost.unpricedItem": "This model is not priced",
        "cost.unpricedShort": "unpriced",
        "cost.rules": "Calculation rules",
        "cost.workday": "Workday",
        "cost.fxPolicy": "FX policy",
        "cost.fx": "FX",
        "cost.calendar": "Calendar",
        "cost.prices": "Prices",
        "cost.sources": "Sources",
        "cost.stale": "Prices may be stale (using cache)",
        "cost.refresh": "Refresh now",
        "cost.saved": "Saved",
        "cost.actionFailed": "Action failed; try again",
        "cost.detailLoading": "Loading detail…",
        "cost.detailFailed": "Detail failed; summary above",
        "cost.panelTitle": "Cost statistics",
        "cost.enabled": "Cost statistics",
        "cost.on": "On",
        "cost.off": "Off",
        "cost.currency": "Display currency",
        "cost.subagents": "Subagent costs",
        "cost.aggregate": "Include",
        "cost.selfOnly": "Main only",
        "cost.sessionTotal": "This session",
        "cost.turnsRequests": "Turns / requests",
        "cost.openPanel": "Open cost statistics",
        "cost.close": "Close",
        "cost.footnote": "Amounts use the price and FX snapshot at each request time; includes this session’s subagent tree, excludes title generation and other workspaces.",
        "cost.firstNotice": "New: cost statistics price each request with its unit price and FX at request time. Toggle, currency and subagent scope live in the Stay Awake settings.",
        "cost.gotIt": "Got it",
        "cost.subagentList": "Subagent detail",
        "cost.subagentRunning": "running",
        "cost.subagentSettled": "settled",
        "cost.coveragePartial": "Some subagents are not included (history/fork/deleted)",
        "cost.unattributedNote": "including unattributed",
        "cost.formula": "Formula: token fee = miss×rate + hit×rate + cache write×rate + output×rate; off-peak×factor; ×multiplier + per-request fee.",
        "cost.panelHint": "Amounts use the unit price and FX at request time; turning this off hides the cost pill and turn amounts — you can turn it back on here at any time.",
        "cost.byModel": "By model",
        "cost.cacheHit": "Cache hit rate",
        "cost.masterHint": "Cost statistics are hidden while the main switch is off; the preference is kept and restored when you turn the main switch back on.",
        "cost.breakdown": "Cost breakdown",
        "cost.fxApprox": "Amounts in other currencies are converted with the latest public FX rates and marked ≈; CNY / USD use the exact request-time price and rate.",
        "sounds.pause": "Pause",
        "sounds.play": "Play",
        "sounds.paused": "Paused"
      },
      "id": {
        "brand": "Tetap bangun",
        "state.connecting": "Menghubungkan",
        "state.idle": "Tidak menahan",
        "state.releasing": "Melepas",
        "state.holding": "Menahan",
        "state.failed": "Galat",
        "state.disabled": "Mati",
        "state.unknown": "Tidak diketahui",
        "detail.backend": "Backend",
        "detail.scope": "Cakupan",
        "detail.sources": "Sumber aktif",
        "detail.since": "Ditahan selama",
        "detail.error": "Alasan",
        "sources.agents": "Sesi",
        "sources.maintenance": "Pemeliharaan",
        "sources.jobs": "Tugas latar belakang",
        "scope.system": "hanya sistem",
        "scope.display": "termasuk layar",
        "unit.none": "tidak ada",
        "hint.unreachable": "Layanan status host tidak terjangkau; DSH mungkin sedang memulai ulang",
        "error.exited": "Asersi daya berhenti tak terduga; mencoba lagi",
        "error.backend": "Tidak dapat memulai backend asersi daya",
        "error.unsupported": "Tidak ada backend daya di platform ini",
        "error.unknown": "Asersi daya melaporkan galat tak dikenal",
        "backend.caffeinate": "Kunci tidur macOS (caffeinate)",
        "backend.setthreadexecutionstate": "Kunci status eksekusi Windows",
        "panel.enabled": "Aktif",
        "panel.allowDisplaySleep": "Izinkan tidur layar",
        "panel.allowDisplaySleepHint": "Hanya tidur sistem yang dicegah; layar mengikuti pengaturan OS",
        "panel.hold": "Tahan selama",
        "panel.hold30": "30 mnt",
        "panel.hold120": "2 j",
        "panel.holdCancel": "Batal",
        "panel.sound": "Suara",
        "panel.testSound": "Uji",
        "panel.testSuccess": "Selesai",
        "panel.testError": "Galat",
        "panel.testQuestion": "Peringatan",
        "panel.testPlayed": "Suara uji diputar",
        "panel.testUnavailable": "Uji gagal: pemutar tidak ditemukan",
        "panel.autoResume": "Coba lagi setelah tersambung",
        "panel.autoResumeHint": "Mengulang giliran yang gagal offline saat jaringan kembali",
        "panel.resumeWaiting": "Menunggu jaringan…",
        "panel.resumeRetrying": "Mencoba ulang otomatis…",
        "panel.resumeFailed": "Percobaan ulang otomatis gagal",
        "panel.resumeRetried": "Dicoba ulang setelah jaringan kembali",
        "panel.holdDisabled": "Aktifkan plugin dulu untuk menahan",
        "panel.holdLeft": "tersisa",
        "panel.saved": "Tersimpan",
        "panel.saveFailed": "Tidak dapat menyimpan, coba lagi",
        "panel.staleHost": "Bagian host memakai build lama: nonaktifkan lalu aktifkan lagi Stay awake di Plugin, atau mulai ulang DSH",
        "panel.advanced": "Debounce, batas tahan, dan opsi lain ada di cordis.patch.yml profil",
        "panel.repo": "Buka repositori sumber",
        "panel.npm": "Lihat versi ini di npm",
        "panel.language": "Bahasa antarmuka",
        "panel.languageFollow": "Ikuti DSH",
        "panel.open": "Buka pengaturan Stay awake",
        "support.open": "Dukung",
        "support.title": "Dukung Stay awake",
        "support.hint": "Jika Stay awake membantu, Anda bisa mentraktir penulis secangkir kopi. Donasi bersifat sukarela dan tidak mengubah lisensi, fitur, atau pembaruan.",
        "support.back": "Kembali",
        "support.imageFailed": "Gambar QR gagal dimuat — buka langsung",
        "support.channel.alipay": "Alipay",
        "support.channel.wechat": "WeChat Pay",
        "support.enlarge": "Klik untuk memperbesar",
        "support.close": "Tutup",
        "support.openOriginal": "Buka asli",
        "detail.alt": "Skema panel pengaturan Stay awake",
        "panel.advancedShort": "Opsi lanjutan di cordis.patch.yml",
        "sounds.title": "Pengaturan suara",
        "sounds.manage": "Kelola",
        "sounds.choose": "Pilih file",
        "sounds.reset": "Setel ulang",
        "sounds.stop": "Hentikan pemutaran",
        "sounds.playing": "Sedang diputar",
        "sounds.builtin": "Bawaan",
        "sounds.tooLarge": "File terlalu besar (maks. 5 MB)",
        "sounds.badFormat": "Format audio tidak didukung",
        "sounds.uploadFailed": "Unggahan gagal",
        "sounds.restorePrevious": "Pulihkan sebelumnya",
        "cost.turn": "Turn",
        "cost.turnTotal": "Turn total",
        "cost.turnDetail": "Turn cost detail",
        "cost.total": "Total",
        "cost.self": "Main agent",
        "cost.sub": "Subagents",
        "cost.withSub": "incl. subagents",
        "cost.maintenance": "Compaction / maintenance",
        "cost.requests": "Requests",
        "cost.peak": "Peak",
        "cost.offpeak": "Off-peak",
        "cost.tokens": "Tokens",
        "cost.inputMiss": "Input (miss)",
        "cost.inputHit": "Input (hit)",
        "cost.cacheWrite": "Cache write",
        "cost.output": "Output",
        "cost.unpriced": "Unpriced",
        "cost.unpricedItem": "This model is not priced",
        "cost.unpricedShort": "unpriced",
        "cost.rules": "Calculation rules",
        "cost.workday": "Workday",
        "cost.fxPolicy": "FX policy",
        "cost.fx": "FX",
        "cost.calendar": "Calendar",
        "cost.prices": "Prices",
        "cost.sources": "Sources",
        "cost.stale": "Prices may be stale (using cache)",
        "cost.refresh": "Refresh now",
        "cost.saved": "Saved",
        "cost.actionFailed": "Action failed; try again",
        "cost.detailLoading": "Loading detail…",
        "cost.detailFailed": "Detail failed; summary above",
        "cost.panelTitle": "Cost statistics",
        "cost.enabled": "Cost statistics",
        "cost.on": "On",
        "cost.off": "Off",
        "cost.currency": "Display currency",
        "cost.subagents": "Subagent costs",
        "cost.aggregate": "Include",
        "cost.selfOnly": "Main only",
        "cost.sessionTotal": "This session",
        "cost.turnsRequests": "Turns / requests",
        "cost.openPanel": "Open cost statistics",
        "cost.close": "Close",
        "cost.footnote": "Amounts use the price and FX snapshot at each request time; includes this session’s subagent tree, excludes title generation and other workspaces.",
        "cost.firstNotice": "New: cost statistics price each request with its unit price and FX at request time. Toggle, currency and subagent scope live in the Stay Awake settings.",
        "cost.gotIt": "Got it",
        "cost.subagentList": "Subagent detail",
        "cost.subagentRunning": "running",
        "cost.subagentSettled": "settled",
        "cost.coveragePartial": "Some subagents are not included (history/fork/deleted)",
        "cost.unattributedNote": "including unattributed",
        "cost.formula": "Formula: token fee = miss×rate + hit×rate + cache write×rate + output×rate; off-peak×factor; ×multiplier + per-request fee.",
        "cost.panelHint": "Amounts use the unit price and FX at request time; turning this off hides the cost pill and turn amounts — you can turn it back on here at any time.",
        "cost.byModel": "By model",
        "cost.cacheHit": "Cache hit rate",
        "cost.masterHint": "Cost statistics are hidden while the main switch is off; the preference is kept and restored when you turn the main switch back on.",
        "cost.breakdown": "Cost breakdown",
        "cost.fxApprox": "Amounts in other currencies are converted with the latest public FX rates and marked ≈; CNY / USD use the exact request-time price and rate.",
        "sounds.pause": "Pause",
        "sounds.play": "Play",
        "sounds.paused": "Paused"
      },
      "it": {
        "brand": "Resta sveglio",
        "state.connecting": "Connessione",
        "state.idle": "Non attivo",
        "state.releasing": "Rilascio",
        "state.holding": "Mantengo",
        "state.failed": "Errore",
        "state.disabled": "Spento",
        "state.unknown": "Sconosciuto",
        "detail.backend": "Backend",
        "detail.scope": "Ambito",
        "detail.sources": "Sorgenti attive",
        "detail.since": "Attivo da",
        "detail.error": "Motivo",
        "sources.agents": "Sessioni",
        "sources.maintenance": "Manutenzione",
        "sources.jobs": "Attività in background",
        "scope.system": "solo sistema",
        "scope.display": "incl. schermo",
        "unit.none": "nessuno",
        "hint.unreachable": "Servizio di stato dell'host irraggiungibile; DSH potrebbe essere in riavvio",
        "error.exited": "L'asserzione di alimentazione è terminata inaspettatamente; nuovo tentativo",
        "error.backend": "Non è stato possibile avviare il backend dell'asserzione di alimentazione",
        "error.unsupported": "Nessun backend di alimentazione disponibile su questa piattaforma",
        "error.unknown": "L'asserzione di alimentazione ha segnalato un errore sconosciuto",
        "backend.caffeinate": "Blocco di sospensione macOS (caffeinate)",
        "backend.setthreadexecutionstate": "Blocco dello stato di esecuzione di Windows",
        "panel.enabled": "Attivo",
        "panel.allowDisplaySleep": "Consenti sospensione dello schermo",
        "panel.allowDisplaySleepHint": "Viene bloccata solo la sospensione del sistema; lo schermo segue le impostazioni del sistema",
        "panel.hold": "Mantieni per",
        "panel.hold30": "30 min",
        "panel.hold120": "2 h",
        "panel.holdCancel": "Annulla",
        "panel.sound": "Suoni",
        "panel.testSound": "Prova",
        "panel.testSuccess": "Fatto",
        "panel.testError": "Errore",
        "panel.testQuestion": "Avviso",
        "panel.testPlayed": "Suono di prova riprodotto",
        "panel.testUnavailable": "Prova non riuscita: nessun lettore trovato",
        "panel.autoResume": "Riprova dopo la riconnessione",
        "panel.autoResumeHint": "Riprova il turno fallito offline quando la rete torna",
        "panel.resumeWaiting": "In attesa della rete…",
        "panel.resumeRetrying": "Nuovo tentativo automatico…",
        "panel.resumeFailed": "Il nuovo tentativo automatico non è riuscito",
        "panel.resumeRetried": "Riprovato dopo il ritorno della rete",
        "panel.holdDisabled": "Attiva prima il plugin per mantenere",
        "panel.holdLeft": "rimanente",
        "panel.saved": "Salvato",
        "panel.saveFailed": "Salvataggio non riuscito, riprova",
        "panel.staleHost": "La parte host usa una build più vecchia: disattiva e riattiva Stay awake nei Plugin, o riavvia DSH",
        "panel.advanced": "Antirimbalzo, limite di mantenimento e altre opzioni in cordis.patch.yml del profilo",
        "panel.repo": "Apri il repository sorgente",
        "panel.npm": "Vedi questa versione su npm",
        "panel.language": "Lingua dell'interfaccia",
        "panel.languageFollow": "Segui DSH",
        "panel.open": "Apri impostazioni di Stay awake",
        "support.open": "Sostieni",
        "support.title": "Sostieni Stay awake",
        "support.hint": "Se Stay awake ti è utile, puoi offrire un caffè all'autore. Le donazioni sono volontarie e non cambiano licenza, funzioni o aggiornamenti.",
        "support.back": "Indietro",
        "support.imageFailed": "Impossibile caricare l'immagine QR: aprila direttamente",
        "support.channel.alipay": "Alipay",
        "support.channel.wechat": "WeChat Pay",
        "support.enlarge": "Clicca per ingrandire",
        "support.close": "Chiudi",
        "support.openOriginal": "Apri originale",
        "detail.alt": "Schema del pannello Stay awake",
        "panel.advancedShort": "Opzioni avanzate in cordis.patch.yml",
        "sounds.title": "Impostazioni audio",
        "sounds.manage": "Gestisci",
        "sounds.choose": "Scegli file",
        "sounds.reset": "Ripristina",
        "sounds.stop": "Ferma riproduzione",
        "sounds.playing": "In riproduzione",
        "sounds.builtin": "Integrato",
        "sounds.tooLarge": "File troppo grande (max 5 MB)",
        "sounds.badFormat": "Formato audio non supportato",
        "sounds.uploadFailed": "Caricamento non riuscito",
        "sounds.restorePrevious": "Ripristina l'ultima",
        "cost.turn": "Turn",
        "cost.turnTotal": "Turn total",
        "cost.turnDetail": "Turn cost detail",
        "cost.total": "Total",
        "cost.self": "Main agent",
        "cost.sub": "Subagents",
        "cost.withSub": "incl. subagents",
        "cost.maintenance": "Compaction / maintenance",
        "cost.requests": "Requests",
        "cost.peak": "Peak",
        "cost.offpeak": "Off-peak",
        "cost.tokens": "Tokens",
        "cost.inputMiss": "Input (miss)",
        "cost.inputHit": "Input (hit)",
        "cost.cacheWrite": "Cache write",
        "cost.output": "Output",
        "cost.unpriced": "Unpriced",
        "cost.unpricedItem": "This model is not priced",
        "cost.unpricedShort": "unpriced",
        "cost.rules": "Calculation rules",
        "cost.workday": "Workday",
        "cost.fxPolicy": "FX policy",
        "cost.fx": "FX",
        "cost.calendar": "Calendar",
        "cost.prices": "Prices",
        "cost.sources": "Sources",
        "cost.stale": "Prices may be stale (using cache)",
        "cost.refresh": "Refresh now",
        "cost.saved": "Saved",
        "cost.actionFailed": "Action failed; try again",
        "cost.detailLoading": "Loading detail…",
        "cost.detailFailed": "Detail failed; summary above",
        "cost.panelTitle": "Cost statistics",
        "cost.enabled": "Cost statistics",
        "cost.on": "On",
        "cost.off": "Off",
        "cost.currency": "Display currency",
        "cost.subagents": "Subagent costs",
        "cost.aggregate": "Include",
        "cost.selfOnly": "Main only",
        "cost.sessionTotal": "This session",
        "cost.turnsRequests": "Turns / requests",
        "cost.openPanel": "Open cost statistics",
        "cost.close": "Close",
        "cost.footnote": "Amounts use the price and FX snapshot at each request time; includes this session’s subagent tree, excludes title generation and other workspaces.",
        "cost.firstNotice": "New: cost statistics price each request with its unit price and FX at request time. Toggle, currency and subagent scope live in the Stay Awake settings.",
        "cost.gotIt": "Got it",
        "cost.subagentList": "Subagent detail",
        "cost.subagentRunning": "running",
        "cost.subagentSettled": "settled",
        "cost.coveragePartial": "Some subagents are not included (history/fork/deleted)",
        "cost.unattributedNote": "including unattributed",
        "cost.formula": "Formula: token fee = miss×rate + hit×rate + cache write×rate + output×rate; off-peak×factor; ×multiplier + per-request fee.",
        "cost.panelHint": "Amounts use the unit price and FX at request time; turning this off hides the cost pill and turn amounts — you can turn it back on here at any time.",
        "cost.byModel": "By model",
        "cost.cacheHit": "Cache hit rate",
        "cost.masterHint": "Cost statistics are hidden while the main switch is off; the preference is kept and restored when you turn the main switch back on.",
        "cost.breakdown": "Cost breakdown",
        "cost.fxApprox": "Amounts in other currencies are converted with the latest public FX rates and marked ≈; CNY / USD use the exact request-time price and rate.",
        "sounds.pause": "Pause",
        "sounds.play": "Play",
        "sounds.paused": "Paused"
      },
      "ja": {
        "brand": "スリープ防止",
        "state.connecting": "接続中",
        "state.idle": "未保持",
        "state.releasing": "解放中",
        "state.holding": "保持中",
        "state.failed": "エラー",
        "state.disabled": "オフ",
        "state.unknown": "不明",
        "detail.backend": "バックエンド",
        "detail.scope": "範囲",
        "detail.sources": "アクティブ源",
        "detail.since": "継続時間",
        "detail.error": "理由",
        "sources.agents": "セッション",
        "sources.maintenance": "メンテナンス",
        "sources.jobs": "バックグラウンドジョブ",
        "scope.system": "システムのみ",
        "scope.display": "画面も含む",
        "unit.none": "なし",
        "hint.unreachable": "ホストの状態サービスに接続できません。DSH が再起動中の可能性があります",
        "error.exited": "電源アサーションが予期せず終了しました。再試行中です",
        "error.backend": "電源アサーションのバックエンドを起動できませんでした",
        "error.unsupported": "このプラットフォームで利用できる電源バックエンドがありません",
        "error.unknown": "電源アサーションで不明なエラーが発生しました",
        "backend.caffeinate": "macOS スリープ防止（caffeinate）",
        "backend.setthreadexecutionstate": "Windows 実行状態ロック",
        "panel.enabled": "有効",
        "panel.allowDisplaySleep": "画面スリープを許可",
        "panel.allowDisplaySleepHint": "オンにするとシステムスリープのみ防止し、画面は OS 設定に従います",
        "panel.hold": "一時保持",
        "panel.hold30": "30 分",
        "panel.hold120": "2 時間",
        "panel.holdCancel": "キャンセル",
        "panel.sound": "サウンド",
        "panel.testSound": "試聴",
        "panel.testSuccess": "完了",
        "panel.testError": "失敗",
        "panel.testQuestion": "通知",
        "panel.testPlayed": "試聴音を再生しました",
        "panel.testUnavailable": "試聴できません: プレイヤーが見つかりません",
        "panel.autoResume": "再接続後に再試行",
        "panel.autoResumeHint": "ネットワーク復帰後、オフラインで失敗したターンを再試行します",
        "panel.resumeWaiting": "ネットワーク復帰を待っています…",
        "panel.resumeRetrying": "自動再試行中…",
        "panel.resumeFailed": "自動再試行できませんでした",
        "panel.resumeRetried": "ネットワーク復帰後に再試行しました",
        "panel.holdDisabled": "まずプラグインを有効にしてください",
        "panel.holdLeft": "残り",
        "panel.saved": "保存しました",
        "panel.saveFailed": "保存できませんでした。再試行してください",
        "panel.staleHost": "ホスト側が古いビルドです。プラグイン画面で Stay awake を無効→有効にするか、DSH を再起動してください",
        "panel.advanced": "デバウンスや保持上限などの詳細設定は profile の cordis.patch.yml にあります",
        "panel.repo": "ソースリポジトリを開く",
        "panel.npm": "npm でこのバージョンを見る",
        "panel.language": "表示言語",
        "panel.languageFollow": "DSH に従う",
        "panel.open": "守夜の設定を開く",
        "support.open": "支援",
        "support.title": "守夜を支援",
        "support.hint": "「守夜」が役に立ったら、作者にコーヒーをおごれます。支援は任意で、ライセンス・機能・更新には影響しません。",
        "support.back": "戻る",
        "support.imageFailed": "QR 画像を読み込めません。こちらで直接開けます",
        "support.channel.alipay": "アリペイ",
        "support.channel.wechat": "WeChat Pay",
        "support.enlarge": "クリックで拡大",
        "support.close": "閉じる",
        "support.openOriginal": "元画像を開く",
        "detail.alt": "「守夜」設定パネルのイメージ図",
        "panel.advancedShort": "詳細設定は cordis.patch.yml にあります",
        "sounds.title": "サウンド設定",
        "sounds.manage": "管理",
        "sounds.choose": "ファイルを選択",
        "sounds.reset": "既定に戻す",
        "sounds.stop": "再生を停止",
        "sounds.playing": "再生中",
        "sounds.builtin": "内蔵",
        "sounds.tooLarge": "ファイルが大きすぎます（最大 5 MB）",
        "sounds.badFormat": "未対応の音声形式",
        "sounds.uploadFailed": "アップロードに失敗しました",
        "sounds.restorePrevious": "前回を復元",
        "cost.turn": "Turn",
        "cost.turnTotal": "Turn total",
        "cost.turnDetail": "Turn cost detail",
        "cost.total": "Total",
        "cost.self": "Main agent",
        "cost.sub": "Subagents",
        "cost.withSub": "incl. subagents",
        "cost.maintenance": "Compaction / maintenance",
        "cost.requests": "Requests",
        "cost.peak": "Peak",
        "cost.offpeak": "Off-peak",
        "cost.tokens": "Tokens",
        "cost.inputMiss": "Input (miss)",
        "cost.inputHit": "Input (hit)",
        "cost.cacheWrite": "Cache write",
        "cost.output": "Output",
        "cost.unpriced": "Unpriced",
        "cost.unpricedItem": "This model is not priced",
        "cost.unpricedShort": "unpriced",
        "cost.rules": "Calculation rules",
        "cost.workday": "Workday",
        "cost.fxPolicy": "FX policy",
        "cost.fx": "FX",
        "cost.calendar": "Calendar",
        "cost.prices": "Prices",
        "cost.sources": "Sources",
        "cost.stale": "Prices may be stale (using cache)",
        "cost.refresh": "Refresh now",
        "cost.saved": "Saved",
        "cost.actionFailed": "Action failed; try again",
        "cost.detailLoading": "Loading detail…",
        "cost.detailFailed": "Detail failed; summary above",
        "cost.panelTitle": "Cost statistics",
        "cost.enabled": "Cost statistics",
        "cost.on": "On",
        "cost.off": "Off",
        "cost.currency": "Display currency",
        "cost.subagents": "Subagent costs",
        "cost.aggregate": "Include",
        "cost.selfOnly": "Main only",
        "cost.sessionTotal": "This session",
        "cost.turnsRequests": "Turns / requests",
        "cost.openPanel": "Open cost statistics",
        "cost.close": "Close",
        "cost.footnote": "Amounts use the price and FX snapshot at each request time; includes this session’s subagent tree, excludes title generation and other workspaces.",
        "cost.firstNotice": "New: cost statistics price each request with its unit price and FX at request time. Toggle, currency and subagent scope live in the Stay Awake settings.",
        "cost.gotIt": "Got it",
        "cost.subagentList": "Subagent detail",
        "cost.subagentRunning": "running",
        "cost.subagentSettled": "settled",
        "cost.coveragePartial": "Some subagents are not included (history/fork/deleted)",
        "cost.unattributedNote": "including unattributed",
        "cost.formula": "Formula: token fee = miss×rate + hit×rate + cache write×rate + output×rate; off-peak×factor; ×multiplier + per-request fee.",
        "cost.panelHint": "Amounts use the unit price and FX at request time; turning this off hides the cost pill and turn amounts — you can turn it back on here at any time.",
        "cost.byModel": "By model",
        "cost.cacheHit": "Cache hit rate",
        "cost.masterHint": "Cost statistics are hidden while the main switch is off; the preference is kept and restored when you turn the main switch back on.",
        "cost.breakdown": "Cost breakdown",
        "cost.fxApprox": "Amounts in other currencies are converted with the latest public FX rates and marked ≈; CNY / USD use the exact request-time price and rate.",
        "sounds.pause": "Pause",
        "sounds.play": "Play",
        "sounds.paused": "Paused"
      },
      "ko": {
        "brand": "절전 방지",
        "state.connecting": "연결 중",
        "state.idle": "유지 안 함",
        "state.releasing": "해제 중",
        "state.holding": "유지 중",
        "state.failed": "오류",
        "state.disabled": "꺼짐",
        "state.unknown": "알 수 없음",
        "detail.backend": "백엔드",
        "detail.scope": "범위",
        "detail.sources": "활성 소스",
        "detail.since": "유지 시간",
        "detail.error": "원인",
        "sources.agents": "세션",
        "sources.maintenance": "유지보수",
        "sources.jobs": "백그라운드 작업",
        "scope.system": "시스템만",
        "scope.display": "화면 포함",
        "unit.none": "없음",
        "hint.unreachable": "호스트 상태 서비스에 연결할 수 없습니다. DSH가 재시작 중일 수 있습니다",
        "error.exited": "전원 어서션이 예기치 않게 종료되어 재시도 중입니다",
        "error.backend": "전원 어서션 백엔드를 시작할 수 없습니다",
        "error.unsupported": "이 플랫폼에서 사용할 수 있는 전원 백엔드가 없습니다",
        "error.unknown": "전원 어서션에서 알 수 없는 오류가 발생했습니다",
        "backend.caffeinate": "macOS 절전 방지(caffeinate)",
        "backend.setthreadexecutionstate": "Windows 실행 상태 잠금",
        "panel.enabled": "활성화",
        "panel.allowDisplaySleep": "화면 절전 허용",
        "panel.allowDisplaySleepHint": "켜면 시스템 절전만 막고 화면은 OS 설정을 따릅니다",
        "panel.hold": "임시 유지",
        "panel.hold30": "30분",
        "panel.hold120": "2시간",
        "panel.holdCancel": "취소",
        "panel.sound": "소리",
        "panel.testSound": "미리 듣기",
        "panel.testSuccess": "완료",
        "panel.testError": "실패",
        "panel.testQuestion": "알림",
        "panel.testPlayed": "미리 듣기 재생됨",
        "panel.testUnavailable": "재생 실패: 플레이어를 찾을 수 없습니다",
        "panel.autoResume": "재연결 후 재시도",
        "panel.autoResumeHint": "네트워크가 돌아오면 오프라인에서 실패한 턴을 자동 재시도합니다",
        "panel.resumeWaiting": "네트워크 복구를 기다리는 중…",
        "panel.resumeRetrying": "자동 재시도 중…",
        "panel.resumeFailed": "자동 재시도에 실패했습니다",
        "panel.resumeRetried": "네트워크 복구 후 재시도했습니다",
        "panel.holdDisabled": "먼저 플러그인을 활성화하세요",
        "panel.holdLeft": "남음",
        "panel.saved": "저장됨",
        "panel.saveFailed": "저장하지 못했습니다. 다시 시도해 주세요",
        "panel.staleHost": "호스트 측이 이전 빌드입니다. 플러그인 화면에서 Stay awake를 끈 뒤 다시 켜거나 DSH를 재시작하세요",
        "panel.advanced": "디바운스, 유지 상한 등 고급 설정은 profile의 cordis.patch.yml에 있습니다",
        "panel.repo": "소스 저장소 열기",
        "panel.npm": "npm에서 이 버전 보기",
        "panel.language": "인터페이스 언어",
        "panel.languageFollow": "DSH 따르기",
        "panel.open": "절전 방지 설정 열기",
        "support.open": "후원",
        "support.title": "후원하기",
        "support.hint": "「절전 방지」가 도움이 되었다면 작성자에게 커피 한 잔을 사 줄 수 있습니다. 후원은 자발적이며 라이선스와 기능, 업데이트에 영향을 주지 않습니다.",
        "support.back": "뒤로",
        "support.imageFailed": "QR 이미지를 불러오지 못했습니다. 여기서 직접 여세요",
        "support.channel.alipay": "알리페이",
        "support.channel.wechat": "위챗페이",
        "support.enlarge": "클릭하여 확대",
        "support.close": "닫기",
        "support.openOriginal": "원본 열기",
        "detail.alt": "「절전 방지」설정 패널 도식",
        "panel.advancedShort": "고급 설정은 cordis.patch.yml 에 있습니다",
        "sounds.title": "소리 설정",
        "sounds.manage": "관리",
        "sounds.choose": "파일 선택",
        "sounds.reset": "기본값으로",
        "sounds.stop": "재생 중지",
        "sounds.playing": "재생 중",
        "sounds.builtin": "내장",
        "sounds.tooLarge": "파일이 너무 큽니다(최대 5 MB)",
        "sounds.badFormat": "지원하지 않는 오디오 형식",
        "sounds.uploadFailed": "업로드 실패",
        "sounds.restorePrevious": "이전 선택 복원",
        "cost.turn": "Turn",
        "cost.turnTotal": "Turn total",
        "cost.turnDetail": "Turn cost detail",
        "cost.total": "Total",
        "cost.self": "Main agent",
        "cost.sub": "Subagents",
        "cost.withSub": "incl. subagents",
        "cost.maintenance": "Compaction / maintenance",
        "cost.requests": "Requests",
        "cost.peak": "Peak",
        "cost.offpeak": "Off-peak",
        "cost.tokens": "Tokens",
        "cost.inputMiss": "Input (miss)",
        "cost.inputHit": "Input (hit)",
        "cost.cacheWrite": "Cache write",
        "cost.output": "Output",
        "cost.unpriced": "Unpriced",
        "cost.unpricedItem": "This model is not priced",
        "cost.unpricedShort": "unpriced",
        "cost.rules": "Calculation rules",
        "cost.workday": "Workday",
        "cost.fxPolicy": "FX policy",
        "cost.fx": "FX",
        "cost.calendar": "Calendar",
        "cost.prices": "Prices",
        "cost.sources": "Sources",
        "cost.stale": "Prices may be stale (using cache)",
        "cost.refresh": "Refresh now",
        "cost.saved": "Saved",
        "cost.actionFailed": "Action failed; try again",
        "cost.detailLoading": "Loading detail…",
        "cost.detailFailed": "Detail failed; summary above",
        "cost.panelTitle": "Cost statistics",
        "cost.enabled": "Cost statistics",
        "cost.on": "On",
        "cost.off": "Off",
        "cost.currency": "Display currency",
        "cost.subagents": "Subagent costs",
        "cost.aggregate": "Include",
        "cost.selfOnly": "Main only",
        "cost.sessionTotal": "This session",
        "cost.turnsRequests": "Turns / requests",
        "cost.openPanel": "Open cost statistics",
        "cost.close": "Close",
        "cost.footnote": "Amounts use the price and FX snapshot at each request time; includes this session’s subagent tree, excludes title generation and other workspaces.",
        "cost.firstNotice": "New: cost statistics price each request with its unit price and FX at request time. Toggle, currency and subagent scope live in the Stay Awake settings.",
        "cost.gotIt": "Got it",
        "cost.subagentList": "Subagent detail",
        "cost.subagentRunning": "running",
        "cost.subagentSettled": "settled",
        "cost.coveragePartial": "Some subagents are not included (history/fork/deleted)",
        "cost.unattributedNote": "including unattributed",
        "cost.formula": "Formula: token fee = miss×rate + hit×rate + cache write×rate + output×rate; off-peak×factor; ×multiplier + per-request fee.",
        "cost.panelHint": "Amounts use the unit price and FX at request time; turning this off hides the cost pill and turn amounts — you can turn it back on here at any time.",
        "cost.byModel": "By model",
        "cost.cacheHit": "Cache hit rate",
        "cost.masterHint": "Cost statistics are hidden while the main switch is off; the preference is kept and restored when you turn the main switch back on.",
        "cost.breakdown": "Cost breakdown",
        "cost.fxApprox": "Amounts in other currencies are converted with the latest public FX rates and marked ≈; CNY / USD use the exact request-time price and rate.",
        "sounds.pause": "Pause",
        "sounds.play": "Play",
        "sounds.paused": "Paused"
      },
      "nl": {
        "brand": "Wakker blijven",
        "state.connecting": "Verbinden",
        "state.idle": "Houdt niet vast",
        "state.releasing": "Vrijgeven",
        "state.holding": "Vasthouden",
        "state.failed": "Fout",
        "state.disabled": "Uit",
        "state.unknown": "Onbekend",
        "detail.backend": "Backend",
        "detail.scope": "Bereik",
        "detail.sources": "Actieve bronnen",
        "detail.since": "Vastgehouden",
        "detail.error": "Reden",
        "sources.agents": "Sessies",
        "sources.maintenance": "Onderhoud",
        "sources.jobs": "Achtergrondtaken",
        "scope.system": "alleen systeem",
        "scope.display": "incl. scherm",
        "unit.none": "geen",
        "hint.unreachable": "Hoststatusservice niet bereikbaar; DSH start mogelijk opnieuw",
        "error.exited": "De energieclaim is onverwacht gestopt; opnieuw proberen",
        "error.backend": "De energieclaim-backend kon niet worden gestart",
        "error.unsupported": "Geen energieclaim-backend beschikbaar op dit platform",
        "error.unknown": "De energieclaim meldde een onbekende fout",
        "backend.caffeinate": "macOS-waakslot (caffeinate)",
        "backend.setthreadexecutionstate": "Windows-uitvoeringsstatusvergrendeling",
        "panel.enabled": "Ingeschakeld",
        "panel.allowDisplaySleep": "Schermslaap toestaan",
        "panel.allowDisplaySleepHint": "Alleen systeemslaap wordt geblokkeerd; het scherm volgt de OS-instelling",
        "panel.hold": "Vasthouden",
        "panel.hold30": "30 min",
        "panel.hold120": "2 uur",
        "panel.holdCancel": "Annuleren",
        "panel.sound": "Geluiden",
        "panel.testSound": "Testen",
        "panel.testSuccess": "Klaar",
        "panel.testError": "Fout",
        "panel.testQuestion": "Melding",
        "panel.testPlayed": "Testgeluid afgespeeld",
        "panel.testUnavailable": "Test mislukt: geen speler gevonden",
        "panel.autoResume": "Opnieuw proberen na herverbinden",
        "panel.autoResumeHint": "Probeert de offline mislukte beurt opnieuw zodra het netwerk terug is",
        "panel.resumeWaiting": "Wachten op netwerk…",
        "panel.resumeRetrying": "Automatisch opnieuw proberen…",
        "panel.resumeFailed": "Automatisch opnieuw proberen is mislukt",
        "panel.resumeRetried": "Opnieuw geprobeerd na terugkeer van het netwerk",
        "panel.holdDisabled": "Schakel eerst de plug-in in",
        "panel.holdLeft": "resterend",
        "panel.saved": "Opgeslagen",
        "panel.saveFailed": "Opslaan mislukt, probeer het opnieuw",
        "panel.staleHost": "De hosthelft draait een oudere build: schakel Stay awake uit en weer in bij Plug-ins, of herstart DSH",
        "panel.advanced": "Debounce, vasthoudlimiet en andere opties staan in cordis.patch.yml van het profiel",
        "panel.repo": "Open de bronrepository",
        "panel.npm": "Bekijk deze versie op npm",
        "panel.language": "Weergavetaal",
        "panel.languageFollow": "DSH volgen",
        "panel.open": "Stay-awake-instellingen openen",
        "support.open": "Steunen",
        "support.title": "Stay awake steunen",
        "support.hint": "Als Stay awake je helpt, kun je de auteur een koffie aanbieden. Donaties zijn vrijwillig en veranderen niets aan licentie, functies of updates.",
        "support.back": "Terug",
        "support.imageFailed": "QR-afbeelding kon niet worden geladen — open hem direct",
        "support.channel.alipay": "Alipay",
        "support.channel.wechat": "WeChat Pay",
        "support.enlarge": "Klik om te vergroten",
        "support.close": "Sluiten",
        "support.openOriginal": "Origineel openen",
        "detail.alt": "Schema van het Stay-awake-paneel",
        "panel.advancedShort": "Geavanceerde opties in cordis.patch.yml",
        "sounds.title": "Geluidsinstellingen",
        "sounds.manage": "Beheren",
        "sounds.choose": "Bestand kiezen",
        "sounds.reset": "Herstellen",
        "sounds.stop": "Afspelen stoppen",
        "sounds.playing": "Wordt afgespeeld",
        "sounds.builtin": "Ingebouwd",
        "sounds.tooLarge": "Bestand te groot (max. 5 MB)",
        "sounds.badFormat": "Niet-ondersteund audioformaat",
        "sounds.uploadFailed": "Uploaden mislukt",
        "sounds.restorePrevious": "Vorige herstellen",
        "cost.turn": "Turn",
        "cost.turnTotal": "Turn total",
        "cost.turnDetail": "Turn cost detail",
        "cost.total": "Total",
        "cost.self": "Main agent",
        "cost.sub": "Subagents",
        "cost.withSub": "incl. subagents",
        "cost.maintenance": "Compaction / maintenance",
        "cost.requests": "Requests",
        "cost.peak": "Peak",
        "cost.offpeak": "Off-peak",
        "cost.tokens": "Tokens",
        "cost.inputMiss": "Input (miss)",
        "cost.inputHit": "Input (hit)",
        "cost.cacheWrite": "Cache write",
        "cost.output": "Output",
        "cost.unpriced": "Unpriced",
        "cost.unpricedItem": "This model is not priced",
        "cost.unpricedShort": "unpriced",
        "cost.rules": "Calculation rules",
        "cost.workday": "Workday",
        "cost.fxPolicy": "FX policy",
        "cost.fx": "FX",
        "cost.calendar": "Calendar",
        "cost.prices": "Prices",
        "cost.sources": "Sources",
        "cost.stale": "Prices may be stale (using cache)",
        "cost.refresh": "Refresh now",
        "cost.saved": "Saved",
        "cost.actionFailed": "Action failed; try again",
        "cost.detailLoading": "Loading detail…",
        "cost.detailFailed": "Detail failed; summary above",
        "cost.panelTitle": "Cost statistics",
        "cost.enabled": "Cost statistics",
        "cost.on": "On",
        "cost.off": "Off",
        "cost.currency": "Display currency",
        "cost.subagents": "Subagent costs",
        "cost.aggregate": "Include",
        "cost.selfOnly": "Main only",
        "cost.sessionTotal": "This session",
        "cost.turnsRequests": "Turns / requests",
        "cost.openPanel": "Open cost statistics",
        "cost.close": "Close",
        "cost.footnote": "Amounts use the price and FX snapshot at each request time; includes this session’s subagent tree, excludes title generation and other workspaces.",
        "cost.firstNotice": "New: cost statistics price each request with its unit price and FX at request time. Toggle, currency and subagent scope live in the Stay Awake settings.",
        "cost.gotIt": "Got it",
        "cost.subagentList": "Subagent detail",
        "cost.subagentRunning": "running",
        "cost.subagentSettled": "settled",
        "cost.coveragePartial": "Some subagents are not included (history/fork/deleted)",
        "cost.unattributedNote": "including unattributed",
        "cost.formula": "Formula: token fee = miss×rate + hit×rate + cache write×rate + output×rate; off-peak×factor; ×multiplier + per-request fee.",
        "cost.panelHint": "Amounts use the unit price and FX at request time; turning this off hides the cost pill and turn amounts — you can turn it back on here at any time.",
        "cost.byModel": "By model",
        "cost.cacheHit": "Cache hit rate",
        "cost.masterHint": "Cost statistics are hidden while the main switch is off; the preference is kept and restored when you turn the main switch back on.",
        "cost.breakdown": "Cost breakdown",
        "cost.fxApprox": "Amounts in other currencies are converted with the latest public FX rates and marked ≈; CNY / USD use the exact request-time price and rate.",
        "sounds.pause": "Pause",
        "sounds.play": "Play",
        "sounds.paused": "Paused"
      },
      "pl": {
        "brand": "Nie usypiaj",
        "state.connecting": "Łączenie",
        "state.idle": "Nie utrzymuje",
        "state.releasing": "Zwalnianie",
        "state.holding": "Utrzymuje",
        "state.failed": "Błąd",
        "state.disabled": "Wyłączone",
        "state.unknown": "Nieznane",
        "detail.backend": "Silnik",
        "detail.scope": "Zakres",
        "detail.sources": "Aktywne źródła",
        "detail.since": "Utrzymywane",
        "detail.error": "Powód",
        "sources.agents": "Sesje",
        "sources.maintenance": "Konserwacja",
        "sources.jobs": "Zadania w tle",
        "scope.system": "tylko system",
        "scope.display": "z ekranem",
        "unit.none": "brak",
        "hint.unreachable": "Usługa stanu hosta niedostępna; DSH może się restartować",
        "error.exited": "Asercja zasilania zakończyła się nieoczekiwanie; ponawianie",
        "error.backend": "Nie udało się uruchomić silnika asercji zasilania",
        "error.unsupported": "Na tej platformie nie ma dostępnego silnika zasilania",
        "error.unknown": "Asercja zasilania zgłosiła nieznany błąd",
        "backend.caffeinate": "Blokada uśpienia macOS (caffeinate)",
        "backend.setthreadexecutionstate": "Blokada stanu wykonania Windows",
        "panel.enabled": "Włączone",
        "panel.allowDisplaySleep": "Zezwól na uśpienie ekranu",
        "panel.allowDisplaySleepHint": "Blokowane jest tylko uśpienie systemu; ekran działa zgodnie z ustawieniami OS",
        "panel.hold": "Utrzymaj",
        "panel.hold30": "30 min",
        "panel.hold120": "2 godz.",
        "panel.holdCancel": "Anuluj",
        "panel.sound": "Dźwięki",
        "panel.testSound": "Test",
        "panel.testSuccess": "Gotowe",
        "panel.testError": "Błąd",
        "panel.testQuestion": "Alert",
        "panel.testPlayed": "Odtworzono dźwięk testowy",
        "panel.testUnavailable": "Test nie powiódł się: nie znaleziono odtwarzacza",
        "panel.autoResume": "Ponów po ponownym połączeniu",
        "panel.autoResumeHint": "Ponawia nieudaną offline turę, gdy sieć wróci",
        "panel.resumeWaiting": "Oczekiwanie na sieć…",
        "panel.resumeRetrying": "Automatyczne ponawianie…",
        "panel.resumeFailed": "Automatyczne ponowienie nie powiodło się",
        "panel.resumeRetried": "Ponowiono po powrocie sieci",
        "panel.holdDisabled": "Najpierw włącz wtyczkę",
        "panel.holdLeft": "pozostało",
        "panel.saved": "Zapisano",
        "panel.saveFailed": "Nie udało się zapisać, spróbuj ponownie",
        "panel.staleHost": "Strona hosta ma starszą kompilację: wyłącz i włącz Stay awake w Wtyczkach albo uruchom DSH ponownie",
        "panel.advanced": "Debounce, limit utrzymania i inne opcje w cordis.patch.yml profilu",
        "panel.repo": "Otwórz repozytorium źródłowe",
        "panel.npm": "Zobacz tę wersję na npm",
        "panel.language": "Język interfejsu",
        "panel.languageFollow": "Zgodnie z DSH",
        "panel.open": "Otwórz ustawienia Stay awake",
        "support.open": "Wesprzyj",
        "support.title": "Wesprzyj Stay awake",
        "support.hint": "Jeśli Stay awake Ci pomaga, możesz postawić autorowi kawę. Wpłaty są dobrowolne i nie zmieniają licencji, funkcji ani aktualizacji.",
        "support.back": "Wstecz",
        "support.imageFailed": "Nie udało się wczytać obrazu QR — otwórz go bezpośrednio",
        "support.channel.alipay": "Alipay",
        "support.channel.wechat": "WeChat Pay",
        "support.enlarge": "Kliknij, aby powiększyć",
        "support.close": "Zamknij",
        "support.openOriginal": "Otwórz oryginał",
        "detail.alt": "Schemat panelu Stay awake",
        "panel.advancedShort": "Opcje zaawansowane w cordis.patch.yml",
        "sounds.title": "Ustawienia dźwięku",
        "sounds.manage": "Zarządzaj",
        "sounds.choose": "Wybierz plik",
        "sounds.reset": "Przywróć domyślne",
        "sounds.stop": "Zatrzymaj odtwarzanie",
        "sounds.playing": "Odtwarzanie",
        "sounds.builtin": "Wbudowany",
        "sounds.tooLarge": "Plik za duży (maks. 5 MB)",
        "sounds.badFormat": "Nieobsługiwany format audio",
        "sounds.uploadFailed": "Przesyłanie nie powiodło się",
        "sounds.restorePrevious": "Przywróć poprzedni",
        "cost.turn": "Turn",
        "cost.turnTotal": "Turn total",
        "cost.turnDetail": "Turn cost detail",
        "cost.total": "Total",
        "cost.self": "Main agent",
        "cost.sub": "Subagents",
        "cost.withSub": "incl. subagents",
        "cost.maintenance": "Compaction / maintenance",
        "cost.requests": "Requests",
        "cost.peak": "Peak",
        "cost.offpeak": "Off-peak",
        "cost.tokens": "Tokens",
        "cost.inputMiss": "Input (miss)",
        "cost.inputHit": "Input (hit)",
        "cost.cacheWrite": "Cache write",
        "cost.output": "Output",
        "cost.unpriced": "Unpriced",
        "cost.unpricedItem": "This model is not priced",
        "cost.unpricedShort": "unpriced",
        "cost.rules": "Calculation rules",
        "cost.workday": "Workday",
        "cost.fxPolicy": "FX policy",
        "cost.fx": "FX",
        "cost.calendar": "Calendar",
        "cost.prices": "Prices",
        "cost.sources": "Sources",
        "cost.stale": "Prices may be stale (using cache)",
        "cost.refresh": "Refresh now",
        "cost.saved": "Saved",
        "cost.actionFailed": "Action failed; try again",
        "cost.detailLoading": "Loading detail…",
        "cost.detailFailed": "Detail failed; summary above",
        "cost.panelTitle": "Cost statistics",
        "cost.enabled": "Cost statistics",
        "cost.on": "On",
        "cost.off": "Off",
        "cost.currency": "Display currency",
        "cost.subagents": "Subagent costs",
        "cost.aggregate": "Include",
        "cost.selfOnly": "Main only",
        "cost.sessionTotal": "This session",
        "cost.turnsRequests": "Turns / requests",
        "cost.openPanel": "Open cost statistics",
        "cost.close": "Close",
        "cost.footnote": "Amounts use the price and FX snapshot at each request time; includes this session’s subagent tree, excludes title generation and other workspaces.",
        "cost.firstNotice": "New: cost statistics price each request with its unit price and FX at request time. Toggle, currency and subagent scope live in the Stay Awake settings.",
        "cost.gotIt": "Got it",
        "cost.subagentList": "Subagent detail",
        "cost.subagentRunning": "running",
        "cost.subagentSettled": "settled",
        "cost.coveragePartial": "Some subagents are not included (history/fork/deleted)",
        "cost.unattributedNote": "including unattributed",
        "cost.formula": "Formula: token fee = miss×rate + hit×rate + cache write×rate + output×rate; off-peak×factor; ×multiplier + per-request fee.",
        "cost.panelHint": "Amounts use the unit price and FX at request time; turning this off hides the cost pill and turn amounts — you can turn it back on here at any time.",
        "cost.byModel": "By model",
        "cost.cacheHit": "Cache hit rate",
        "cost.masterHint": "Cost statistics are hidden while the main switch is off; the preference is kept and restored when you turn the main switch back on.",
        "cost.breakdown": "Cost breakdown",
        "cost.fxApprox": "Amounts in other currencies are converted with the latest public FX rates and marked ≈; CNY / USD use the exact request-time price and rate.",
        "sounds.pause": "Pause",
        "sounds.play": "Play",
        "sounds.paused": "Paused"
      },
      "pt": {
        "brand": "Manter acordado",
        "state.connecting": "Conectando",
        "state.idle": "Sem manter",
        "state.releasing": "Liberando",
        "state.holding": "Mantendo",
        "state.failed": "Erro",
        "state.disabled": "Desligado",
        "state.unknown": "Desconhecido",
        "detail.backend": "Mecanismo",
        "detail.scope": "Escopo",
        "detail.sources": "Fontes ativas",
        "detail.since": "Mantido há",
        "detail.error": "Motivo",
        "sources.agents": "Sessões",
        "sources.maintenance": "Manutenção",
        "sources.jobs": "Tarefas em segundo plano",
        "scope.system": "só sistema",
        "scope.display": "incl. tela",
        "unit.none": "nenhum",
        "hint.unreachable": "Serviço de estado do host inacessível; o DSH pode estar reiniciando",
        "error.exited": "A asserção de energia terminou inesperadamente; tentando novamente",
        "error.backend": "Não foi possível iniciar o mecanismo de asserção de energia",
        "error.unsupported": "Nenhum mecanismo de energia disponível nesta plataforma",
        "error.unknown": "A asserção de energia relatou um erro desconhecido",
        "backend.caffeinate": "Bloqueio de repouso do macOS (caffeinate)",
        "backend.setthreadexecutionstate": "Bloqueio de estado de execução do Windows",
        "panel.enabled": "Ativado",
        "panel.allowDisplaySleep": "Permitir repouso da tela",
        "panel.allowDisplaySleepHint": "Somente o repouso do sistema é bloqueado; a tela segue a configuração do sistema",
        "panel.hold": "Manter por",
        "panel.hold30": "30 min",
        "panel.hold120": "2 h",
        "panel.holdCancel": "Cancelar",
        "panel.sound": "Sons",
        "panel.testSound": "Testar",
        "panel.testSuccess": "Concluído",
        "panel.testError": "Erro",
        "panel.testQuestion": "Aviso",
        "panel.testPlayed": "Som de teste reproduzido",
        "panel.testUnavailable": "Teste falhou: nenhum reprodutor encontrado",
        "panel.autoResume": "Repetir após reconectar",
        "panel.autoResumeHint": "Repete o turno que falhou offline quando a rede voltar",
        "panel.resumeWaiting": "Aguardando a rede…",
        "panel.resumeRetrying": "Repetindo automaticamente…",
        "panel.resumeFailed": "A repetição automática não funcionou",
        "panel.resumeRetried": "Repetido após a volta da rede",
        "panel.holdDisabled": "Ative o plugin primeiro para manter",
        "panel.holdLeft": "restante",
        "panel.saved": "Salvo",
        "panel.saveFailed": "Não foi possível salvar, tente novamente",
        "panel.staleHost": "A parte host está numa versão mais antiga: desative e reative Stay awake em Plugins, ou reinicie o DSH",
        "panel.advanced": "Debounce, limite de manutenção e outras opções ficam no cordis.patch.yml do perfil",
        "panel.repo": "Abrir o repositório do código",
        "panel.npm": "Ver esta versão no npm",
        "panel.language": "Idioma da interface",
        "panel.languageFollow": "Seguir o DSH",
        "panel.open": "Abrir ajustes do Stay awake",
        "support.open": "Apoiar",
        "support.title": "Apoiar o Stay awake",
        "support.hint": "Se o Stay awake ajuda você, pode pagar um café ao autor. As doações são voluntárias e não alteram licença, recursos ou atualizações.",
        "support.back": "Voltar",
        "support.imageFailed": "Não foi possível carregar a imagem QR — abra diretamente",
        "support.channel.alipay": "Alipay",
        "support.channel.wechat": "WeChat Pay",
        "support.enlarge": "Clique para ampliar",
        "support.close": "Fechar",
        "support.openOriginal": "Abrir original",
        "detail.alt": "Esquema do painel do Stay awake",
        "panel.advancedShort": "Opções avançadas em cordis.patch.yml",
        "sounds.title": "Configurações de som",
        "sounds.manage": "Gerenciar",
        "sounds.choose": "Escolher arquivo",
        "sounds.reset": "Restaurar",
        "sounds.stop": "Parar reprodução",
        "sounds.playing": "Reproduzindo",
        "sounds.builtin": "Integrado",
        "sounds.tooLarge": "Arquivo muito grande (máx. 5 MB)",
        "sounds.badFormat": "Formato de áudio não suportado",
        "sounds.uploadFailed": "Falha no envio",
        "sounds.restorePrevious": "Restaurar a anterior",
        "cost.turn": "Turn",
        "cost.turnTotal": "Turn total",
        "cost.turnDetail": "Turn cost detail",
        "cost.total": "Total",
        "cost.self": "Main agent",
        "cost.sub": "Subagents",
        "cost.withSub": "incl. subagents",
        "cost.maintenance": "Compaction / maintenance",
        "cost.requests": "Requests",
        "cost.peak": "Peak",
        "cost.offpeak": "Off-peak",
        "cost.tokens": "Tokens",
        "cost.inputMiss": "Input (miss)",
        "cost.inputHit": "Input (hit)",
        "cost.cacheWrite": "Cache write",
        "cost.output": "Output",
        "cost.unpriced": "Unpriced",
        "cost.unpricedItem": "This model is not priced",
        "cost.unpricedShort": "unpriced",
        "cost.rules": "Calculation rules",
        "cost.workday": "Workday",
        "cost.fxPolicy": "FX policy",
        "cost.fx": "FX",
        "cost.calendar": "Calendar",
        "cost.prices": "Prices",
        "cost.sources": "Sources",
        "cost.stale": "Prices may be stale (using cache)",
        "cost.refresh": "Refresh now",
        "cost.saved": "Saved",
        "cost.actionFailed": "Action failed; try again",
        "cost.detailLoading": "Loading detail…",
        "cost.detailFailed": "Detail failed; summary above",
        "cost.panelTitle": "Cost statistics",
        "cost.enabled": "Cost statistics",
        "cost.on": "On",
        "cost.off": "Off",
        "cost.currency": "Display currency",
        "cost.subagents": "Subagent costs",
        "cost.aggregate": "Include",
        "cost.selfOnly": "Main only",
        "cost.sessionTotal": "This session",
        "cost.turnsRequests": "Turns / requests",
        "cost.openPanel": "Open cost statistics",
        "cost.close": "Close",
        "cost.footnote": "Amounts use the price and FX snapshot at each request time; includes this session’s subagent tree, excludes title generation and other workspaces.",
        "cost.firstNotice": "New: cost statistics price each request with its unit price and FX at request time. Toggle, currency and subagent scope live in the Stay Awake settings.",
        "cost.gotIt": "Got it",
        "cost.subagentList": "Subagent detail",
        "cost.subagentRunning": "running",
        "cost.subagentSettled": "settled",
        "cost.coveragePartial": "Some subagents are not included (history/fork/deleted)",
        "cost.unattributedNote": "including unattributed",
        "cost.formula": "Formula: token fee = miss×rate + hit×rate + cache write×rate + output×rate; off-peak×factor; ×multiplier + per-request fee.",
        "cost.panelHint": "Amounts use the unit price and FX at request time; turning this off hides the cost pill and turn amounts — you can turn it back on here at any time.",
        "cost.byModel": "By model",
        "cost.cacheHit": "Cache hit rate",
        "cost.masterHint": "Cost statistics are hidden while the main switch is off; the preference is kept and restored when you turn the main switch back on.",
        "cost.breakdown": "Cost breakdown",
        "cost.fxApprox": "Amounts in other currencies are converted with the latest public FX rates and marked ≈; CNY / USD use the exact request-time price and rate.",
        "sounds.pause": "Pause",
        "sounds.play": "Play",
        "sounds.paused": "Paused"
      },
      "ru": {
        "brand": "Не спать",
        "state.connecting": "Подключение",
        "state.idle": "Не удерживается",
        "state.releasing": "Освобождение",
        "state.holding": "Удерживается",
        "state.failed": "Ошибка",
        "state.disabled": "Выключено",
        "state.unknown": "Неизвестно",
        "detail.backend": "Бэкенд",
        "detail.scope": "Область",
        "detail.sources": "Активные источники",
        "detail.since": "Удерживается",
        "detail.error": "Причина",
        "sources.agents": "Сессии",
        "sources.maintenance": "Обслуживание",
        "sources.jobs": "Фоновые задачи",
        "scope.system": "только система",
        "scope.display": "включая экран",
        "unit.none": "нет",
        "hint.unreachable": "Служба состояния хоста недоступна; возможно, DSH перезапускается",
        "error.exited": "Утверждение питания завершилось неожиданно; повторная попытка",
        "error.backend": "Не удалось запустить бэкенд утверждения питания",
        "error.unsupported": "На этой платформе нет доступного бэкенда питания",
        "error.unknown": "Утверждение питания сообщило о неизвестной ошибке",
        "backend.caffeinate": "Блокировка сна macOS (caffeinate)",
        "backend.setthreadexecutionstate": "Блокировка состояния выполнения Windows",
        "panel.enabled": "Включено",
        "panel.allowDisplaySleep": "Разрешить сон экрана",
        "panel.allowDisplaySleepHint": "Блокируется только сон системы; экран следует настройкам ОС",
        "panel.hold": "Удерживать",
        "panel.hold30": "30 мин",
        "panel.hold120": "2 ч",
        "panel.holdCancel": "Отмена",
        "panel.sound": "Звуки",
        "panel.testSound": "Проверить",
        "panel.testSuccess": "Готово",
        "panel.testError": "Ошибка",
        "panel.testQuestion": "Внимание",
        "panel.testPlayed": "Тестовый звук воспроизведён",
        "panel.testUnavailable": "Проверка не удалась: плеер не найден",
        "panel.autoResume": "Повторить после переподключения",
        "panel.autoResumeHint": "Повторяет неудачный офлайн-ход, когда сеть вернётся",
        "panel.resumeWaiting": "Ожидание сети…",
        "panel.resumeRetrying": "Автоматическая повторная попытка…",
        "panel.resumeFailed": "Автоматическая повторная попытка не удалась",
        "panel.resumeRetried": "Повторено после возврата сети",
        "panel.holdDisabled": "Сначала включите плагин",
        "panel.holdLeft": "осталось",
        "panel.saved": "Сохранено",
        "panel.saveFailed": "Не удалось сохранить, попробуйте ещё раз",
        "panel.staleHost": "На хосте старая сборка: отключите и снова включите Stay awake в «Плагинах» или перезапустите DSH",
        "panel.advanced": "Задержка, предел удержания и другие параметры — в cordis.patch.yml профиля",
        "panel.repo": "Открыть репозиторий",
        "panel.npm": "Посмотреть эту версию на npm",
        "panel.language": "Язык интерфейса",
        "panel.languageFollow": "Как в DSH",
        "panel.open": "Открыть настройки Stay awake",
        "support.open": "Поддержать",
        "support.title": "Поддержать Stay awake",
        "support.hint": "Если Stay awake помогает, можно угостить автора кофе. Пожертвования добровольны и не влияют на лицензию, функции и обновления.",
        "support.back": "Назад",
        "support.imageFailed": "Не удалось загрузить QR-изображение — откройте его напрямую",
        "support.channel.alipay": "Alipay",
        "support.channel.wechat": "WeChat Pay",
        "support.enlarge": "Нажмите, чтобы увеличить",
        "support.close": "Закрыть",
        "support.openOriginal": "Открыть оригинал",
        "detail.alt": "Схема панели Stay awake",
        "panel.advancedShort": "Дополнительные параметры в cordis.patch.yml",
        "sounds.title": "Настройки звука",
        "sounds.manage": "Управление",
        "sounds.choose": "Выбрать файл",
        "sounds.reset": "Сбросить",
        "sounds.stop": "Остановить воспроизведение",
        "sounds.playing": "Воспроизведение",
        "sounds.builtin": "Встроенный",
        "sounds.tooLarge": "Файл слишком большой (макс. 5 МБ)",
        "sounds.badFormat": "Неподдерживаемый аудиоформат",
        "sounds.uploadFailed": "Не удалось загрузить",
        "sounds.restorePrevious": "Восстановить последний",
        "cost.turn": "Turn",
        "cost.turnTotal": "Turn total",
        "cost.turnDetail": "Turn cost detail",
        "cost.total": "Total",
        "cost.self": "Main agent",
        "cost.sub": "Subagents",
        "cost.withSub": "incl. subagents",
        "cost.maintenance": "Compaction / maintenance",
        "cost.requests": "Requests",
        "cost.peak": "Peak",
        "cost.offpeak": "Off-peak",
        "cost.tokens": "Tokens",
        "cost.inputMiss": "Input (miss)",
        "cost.inputHit": "Input (hit)",
        "cost.cacheWrite": "Cache write",
        "cost.output": "Output",
        "cost.unpriced": "Unpriced",
        "cost.unpricedItem": "This model is not priced",
        "cost.unpricedShort": "unpriced",
        "cost.rules": "Calculation rules",
        "cost.workday": "Workday",
        "cost.fxPolicy": "FX policy",
        "cost.fx": "FX",
        "cost.calendar": "Calendar",
        "cost.prices": "Prices",
        "cost.sources": "Sources",
        "cost.stale": "Prices may be stale (using cache)",
        "cost.refresh": "Refresh now",
        "cost.saved": "Saved",
        "cost.actionFailed": "Action failed; try again",
        "cost.detailLoading": "Loading detail…",
        "cost.detailFailed": "Detail failed; summary above",
        "cost.panelTitle": "Cost statistics",
        "cost.enabled": "Cost statistics",
        "cost.on": "On",
        "cost.off": "Off",
        "cost.currency": "Display currency",
        "cost.subagents": "Subagent costs",
        "cost.aggregate": "Include",
        "cost.selfOnly": "Main only",
        "cost.sessionTotal": "This session",
        "cost.turnsRequests": "Turns / requests",
        "cost.openPanel": "Open cost statistics",
        "cost.close": "Close",
        "cost.footnote": "Amounts use the price and FX snapshot at each request time; includes this session’s subagent tree, excludes title generation and other workspaces.",
        "cost.firstNotice": "New: cost statistics price each request with its unit price and FX at request time. Toggle, currency and subagent scope live in the Stay Awake settings.",
        "cost.gotIt": "Got it",
        "cost.subagentList": "Subagent detail",
        "cost.subagentRunning": "running",
        "cost.subagentSettled": "settled",
        "cost.coveragePartial": "Some subagents are not included (history/fork/deleted)",
        "cost.unattributedNote": "including unattributed",
        "cost.formula": "Formula: token fee = miss×rate + hit×rate + cache write×rate + output×rate; off-peak×factor; ×multiplier + per-request fee.",
        "cost.panelHint": "Amounts use the unit price and FX at request time; turning this off hides the cost pill and turn amounts — you can turn it back on here at any time.",
        "cost.byModel": "By model",
        "cost.cacheHit": "Cache hit rate",
        "cost.masterHint": "Cost statistics are hidden while the main switch is off; the preference is kept and restored when you turn the main switch back on.",
        "cost.breakdown": "Cost breakdown",
        "cost.fxApprox": "Amounts in other currencies are converted with the latest public FX rates and marked ≈; CNY / USD use the exact request-time price and rate.",
        "sounds.pause": "Pause",
        "sounds.play": "Play",
        "sounds.paused": "Paused"
      },
      "th": {
        "brand": "กันหลับ",
        "state.connecting": "กำลังเชื่อมต่อ",
        "state.idle": "ไม่ได้คงไว้",
        "state.releasing": "กำลังปลด",
        "state.holding": "กำลังคงไว้",
        "state.failed": "ผิดพลาด",
        "state.disabled": "ปิด",
        "state.unknown": "ไม่ทราบ",
        "detail.backend": "แบ็กเอนด์",
        "detail.scope": "ขอบเขต",
        "detail.sources": "แหล่งที่ใช้งาน",
        "detail.since": "คงไว้เป็นเวลา",
        "detail.error": "สาเหตุ",
        "sources.agents": "เซสชัน",
        "sources.maintenance": "การบำรุงรักษา",
        "sources.jobs": "งานเบื้องหลัง",
        "scope.system": "ระบบเท่านั้น",
        "scope.display": "รวมหน้าจอ",
        "unit.none": "ไม่มี",
        "hint.unreachable": "เชื่อมต่อบริการสถานะของโฮสต์ไม่ได้ DSH อาจกำลังรีสตาร์ท",
        "error.exited": "การยืนยันพลังงานหยุดอย่างไม่คาดคิด กำลังลองใหม่",
        "error.backend": "เริ่มแบ็กเอนด์การยืนยันพลังงานไม่ได้",
        "error.unsupported": "ไม่มีแบ็กเอนด์พลังงานที่ใช้ได้บนแพลตฟอร์มนี้",
        "error.unknown": "การยืนยันพลังงานรายงานข้อผิดพลาดที่ไม่รู้จัก",
        "backend.caffeinate": "ตัวล็อกการหลับของ macOS (caffeinate)",
        "backend.setthreadexecutionstate": "ตัวล็อกสถานะการทำงานของ Windows",
        "panel.enabled": "เปิดใช้งาน",
        "panel.allowDisplaySleep": "อนุญาตให้หน้าจอหลับ",
        "panel.allowDisplaySleepHint": "บล็อกเฉพาะการหลับของระบบ หน้าจอเป็นไปตามการตั้งค่า OS",
        "panel.hold": "คงไว้",
        "panel.hold30": "30 นาที",
        "panel.hold120": "2 ชั่วโมง",
        "panel.holdCancel": "ยกเลิก",
        "panel.sound": "เสียง",
        "panel.testSound": "ทดลอง",
        "panel.testSuccess": "เสร็จสิ้น",
        "panel.testError": "ผิดพลาด",
        "panel.testQuestion": "แจ้งเตือน",
        "panel.testPlayed": "เล่นเสียงทดลองแล้ว",
        "panel.testUnavailable": "ทดลองไม่สำเร็จ: ไม่พบเครื่องเล่น",
        "panel.autoResume": "ลองใหม่หลังเชื่อมต่อกลับ",
        "panel.autoResumeHint": "ลองรอบที่ล้มเหลวขณะออฟไลน์อีกครั้งเมื่อเครือข่ายกลับมา",
        "panel.resumeWaiting": "กำลังรอเครือข่าย…",
        "panel.resumeRetrying": "กำลังลองใหม่โดยอัตโนมัติ…",
        "panel.resumeFailed": "ลองใหม่อัตโนมัติไม่สำเร็จ",
        "panel.resumeRetried": "ลองใหม่แล้วหลังเครือข่ายกลับมา",
        "panel.holdDisabled": "เปิดปลั๊กอินก่อนเพื่อคงไว้",
        "panel.holdLeft": "เหลือ",
        "panel.saved": "บันทึกแล้ว",
        "panel.saveFailed": "บันทึกไม่ได้ โปรดลองใหม่",
        "panel.staleHost": "ฝั่งโฮสต์เป็นบิลด์เก่า: ปิดแล้วเปิด Stay awake ใหม่ในหน้าปลั๊กอิน หรือรีสตาร์ท DSH",
        "panel.advanced": "ค่า debounce ขีดจำกัดการคงไว้ และตัวเลือกอื่นอยู่ใน cordis.patch.yml ของโปรไฟล์",
        "panel.repo": "เปิดที่เก็บซอร์ส",
        "panel.npm": "ดูเวอร์ชันนี้บน npm",
        "panel.language": "ภาษาของอินเทอร์เฟซ",
        "panel.languageFollow": "ตาม DSH",
        "panel.open": "เปิดการตั้งค่า Stay awake",
        "support.open": "สนับสนุน",
        "support.title": "สนับสนุน Stay awake",
        "support.hint": "ถ้า Stay awake มีประโยชน์ คุณสามารถเลี้ยงกาแฟผู้เขียนได้ การสนับสนุนเป็นไปโดยสมัครใจและไม่กระทบสัญญาอนุญาต ฟีเจอร์ หรือการอัปเดต",
        "support.back": "กลับ",
        "support.imageFailed": "โหลดภาพ QR ไม่ได้ — เปิดโดยตรง",
        "support.channel.alipay": "Alipay",
        "support.channel.wechat": "WeChat Pay",
        "support.enlarge": "คลิกเพื่อขยาย",
        "support.close": "ปิด",
        "support.openOriginal": "เปิดต้นฉบับ",
        "detail.alt": "แผนภาพแผงการตั้งค่า Stay awake",
        "panel.advancedShort": "ตัวเลือกขั้นสูงใน cordis.patch.yml",
        "sounds.title": "ตั้งค่าเสียง",
        "sounds.manage": "จัดการ",
        "sounds.choose": "เลือกไฟล์",
        "sounds.reset": "รีเซ็ต",
        "sounds.stop": "หยุดเล่น",
        "sounds.playing": "กำลังเล่น",
        "sounds.builtin": "ในตัว",
        "sounds.tooLarge": "ไฟล์ใหญ่เกินไป (สูงสุด 5 MB)",
        "sounds.badFormat": "รูปแบบเสียงไม่รองรับ",
        "sounds.uploadFailed": "อัปโหลดไม่สำเร็จ",
        "sounds.restorePrevious": "คืนค่าครั้งก่อน",
        "cost.turn": "Turn",
        "cost.turnTotal": "Turn total",
        "cost.turnDetail": "Turn cost detail",
        "cost.total": "Total",
        "cost.self": "Main agent",
        "cost.sub": "Subagents",
        "cost.withSub": "incl. subagents",
        "cost.maintenance": "Compaction / maintenance",
        "cost.requests": "Requests",
        "cost.peak": "Peak",
        "cost.offpeak": "Off-peak",
        "cost.tokens": "Tokens",
        "cost.inputMiss": "Input (miss)",
        "cost.inputHit": "Input (hit)",
        "cost.cacheWrite": "Cache write",
        "cost.output": "Output",
        "cost.unpriced": "Unpriced",
        "cost.unpricedItem": "This model is not priced",
        "cost.unpricedShort": "unpriced",
        "cost.rules": "Calculation rules",
        "cost.workday": "Workday",
        "cost.fxPolicy": "FX policy",
        "cost.fx": "FX",
        "cost.calendar": "Calendar",
        "cost.prices": "Prices",
        "cost.sources": "Sources",
        "cost.stale": "Prices may be stale (using cache)",
        "cost.refresh": "Refresh now",
        "cost.saved": "Saved",
        "cost.actionFailed": "Action failed; try again",
        "cost.detailLoading": "Loading detail…",
        "cost.detailFailed": "Detail failed; summary above",
        "cost.panelTitle": "Cost statistics",
        "cost.enabled": "Cost statistics",
        "cost.on": "On",
        "cost.off": "Off",
        "cost.currency": "Display currency",
        "cost.subagents": "Subagent costs",
        "cost.aggregate": "Include",
        "cost.selfOnly": "Main only",
        "cost.sessionTotal": "This session",
        "cost.turnsRequests": "Turns / requests",
        "cost.openPanel": "Open cost statistics",
        "cost.close": "Close",
        "cost.footnote": "Amounts use the price and FX snapshot at each request time; includes this session’s subagent tree, excludes title generation and other workspaces.",
        "cost.firstNotice": "New: cost statistics price each request with its unit price and FX at request time. Toggle, currency and subagent scope live in the Stay Awake settings.",
        "cost.gotIt": "Got it",
        "cost.subagentList": "Subagent detail",
        "cost.subagentRunning": "running",
        "cost.subagentSettled": "settled",
        "cost.coveragePartial": "Some subagents are not included (history/fork/deleted)",
        "cost.unattributedNote": "including unattributed",
        "cost.formula": "Formula: token fee = miss×rate + hit×rate + cache write×rate + output×rate; off-peak×factor; ×multiplier + per-request fee.",
        "cost.panelHint": "Amounts use the unit price and FX at request time; turning this off hides the cost pill and turn amounts — you can turn it back on here at any time.",
        "cost.byModel": "By model",
        "cost.cacheHit": "Cache hit rate",
        "cost.masterHint": "Cost statistics are hidden while the main switch is off; the preference is kept and restored when you turn the main switch back on.",
        "cost.breakdown": "Cost breakdown",
        "cost.fxApprox": "Amounts in other currencies are converted with the latest public FX rates and marked ≈; CNY / USD use the exact request-time price and rate.",
        "sounds.pause": "Pause",
        "sounds.play": "Play",
        "sounds.paused": "Paused"
      },
      "tr": {
        "brand": "Uyanık kal",
        "state.connecting": "Bağlanıyor",
        "state.idle": "Tutmuyor",
        "state.releasing": "Bırakılıyor",
        "state.holding": "Tutuyor",
        "state.failed": "Hata",
        "state.disabled": "Kapalı",
        "state.unknown": "Bilinmiyor",
        "detail.backend": "Arka uç",
        "detail.scope": "Kapsam",
        "detail.sources": "Etkin kaynaklar",
        "detail.since": "Tutulma süresi",
        "detail.error": "Neden",
        "sources.agents": "Oturumlar",
        "sources.maintenance": "Bakım",
        "sources.jobs": "Arka plan işleri",
        "scope.system": "yalnızca sistem",
        "scope.display": "ekran dahil",
        "unit.none": "yok",
        "hint.unreachable": "Ana makine durum servisine ulaşılamıyor; DSH yeniden başlatılıyor olabilir",
        "error.exited": "Güç kilidi beklenmedik şekilde sona erdi; yeniden deneniyor",
        "error.backend": "Güç kilidi arka ucu başlatılamadı",
        "error.unsupported": "Bu platformda kullanılabilir güç arka ucu yok",
        "error.unknown": "Güç kilidi bilinmeyen bir hata bildirdi",
        "backend.caffeinate": "macOS uyku kilidi (caffeinate)",
        "backend.setthreadexecutionstate": "Windows yürütme durumu kilidi",
        "panel.enabled": "Etkin",
        "panel.allowDisplaySleep": "Ekran uykusuna izin ver",
        "panel.allowDisplaySleepHint": "Yalnızca sistem uykusu engellenir; ekran işletim sistemi ayarına uyar",
        "panel.hold": "Süre tut",
        "panel.hold30": "30 dk",
        "panel.hold120": "2 sa",
        "panel.holdCancel": "İptal",
        "panel.sound": "Sesler",
        "panel.testSound": "Dene",
        "panel.testSuccess": "Tamam",
        "panel.testError": "Hata",
        "panel.testQuestion": "Uyarı",
        "panel.testPlayed": "Test sesi çalındı",
        "panel.testUnavailable": "Test başarısız: oynatıcı bulunamadı",
        "panel.autoResume": "Yeniden bağlanınca dene",
        "panel.autoResumeHint": "Ağ dönünce çevrimdışı başarısız olan turu yeniden dener",
        "panel.resumeWaiting": "Ağ bekleniyor…",
        "panel.resumeRetrying": "Otomatik yeniden deneniyor…",
        "panel.resumeFailed": "Otomatik yeniden deneme başarısız",
        "panel.resumeRetried": "Ağ döndükten sonra yeniden denendi",
        "panel.holdDisabled": "Önce eklentiyi etkinleştir",
        "panel.holdLeft": "kaldı",
        "panel.saved": "Kaydedildi",
        "panel.saveFailed": "Kaydedilemedi, lütfen yeniden deneyin",
        "panel.staleHost": "Ana makine tarafı eski bir sürümde: Eklentiler'de Stay awake'i kapatıp açın veya DSH'yi yeniden başlatın",
        "panel.advanced": "Titreşim önleme, tutma sınırı ve diğer seçenekler profil cordis.patch.yml dosyasında",
        "panel.repo": "Kaynak deposunu aç",
        "panel.npm": "Bu sürümü npm'de görüntüle",
        "panel.language": "Arayüz dili",
        "panel.languageFollow": "DSH'yi izle",
        "panel.open": "Stay awake ayarlarını aç",
        "support.open": "Destekle",
        "support.title": "Stay awake'i destekle",
        "support.hint": "Stay awake işine yaradıysa yazara bir kahve ısmarlayabilirsin. Bağışlar isteğe bağlıdır; lisansı, özellikleri veya güncellemeleri değiştirmez.",
        "support.back": "Geri",
        "support.imageFailed": "QR görseli yüklenemedi — doğrudan aç",
        "support.channel.alipay": "Alipay",
        "support.channel.wechat": "WeChat Pay",
        "support.enlarge": "Büyütmek için tıklayın",
        "support.close": "Kapat",
        "support.openOriginal": "Orijinali aç",
        "detail.alt": "Stay awake ayar paneli şeması",
        "panel.advancedShort": "Gelişmiş seçenekler cordis.patch.yml içinde",
        "sounds.title": "Ses ayarları",
        "sounds.manage": "Yönet",
        "sounds.choose": "Dosya seç",
        "sounds.reset": "Sıfırla",
        "sounds.stop": "Çalmayı durdur",
        "sounds.playing": "Çalıyor",
        "sounds.builtin": "Yerleşik",
        "sounds.tooLarge": "Dosya çok büyük (en fazla 5 MB)",
        "sounds.badFormat": "Desteklenmeyen ses biçimi",
        "sounds.uploadFailed": "Yükleme başarısız",
        "sounds.restorePrevious": "Öncekini geri yükle",
        "cost.turn": "Turn",
        "cost.turnTotal": "Turn total",
        "cost.turnDetail": "Turn cost detail",
        "cost.total": "Total",
        "cost.self": "Main agent",
        "cost.sub": "Subagents",
        "cost.withSub": "incl. subagents",
        "cost.maintenance": "Compaction / maintenance",
        "cost.requests": "Requests",
        "cost.peak": "Peak",
        "cost.offpeak": "Off-peak",
        "cost.tokens": "Tokens",
        "cost.inputMiss": "Input (miss)",
        "cost.inputHit": "Input (hit)",
        "cost.cacheWrite": "Cache write",
        "cost.output": "Output",
        "cost.unpriced": "Unpriced",
        "cost.unpricedItem": "This model is not priced",
        "cost.unpricedShort": "unpriced",
        "cost.rules": "Calculation rules",
        "cost.workday": "Workday",
        "cost.fxPolicy": "FX policy",
        "cost.fx": "FX",
        "cost.calendar": "Calendar",
        "cost.prices": "Prices",
        "cost.sources": "Sources",
        "cost.stale": "Prices may be stale (using cache)",
        "cost.refresh": "Refresh now",
        "cost.saved": "Saved",
        "cost.actionFailed": "Action failed; try again",
        "cost.detailLoading": "Loading detail…",
        "cost.detailFailed": "Detail failed; summary above",
        "cost.panelTitle": "Cost statistics",
        "cost.enabled": "Cost statistics",
        "cost.on": "On",
        "cost.off": "Off",
        "cost.currency": "Display currency",
        "cost.subagents": "Subagent costs",
        "cost.aggregate": "Include",
        "cost.selfOnly": "Main only",
        "cost.sessionTotal": "This session",
        "cost.turnsRequests": "Turns / requests",
        "cost.openPanel": "Open cost statistics",
        "cost.close": "Close",
        "cost.footnote": "Amounts use the price and FX snapshot at each request time; includes this session’s subagent tree, excludes title generation and other workspaces.",
        "cost.firstNotice": "New: cost statistics price each request with its unit price and FX at request time. Toggle, currency and subagent scope live in the Stay Awake settings.",
        "cost.gotIt": "Got it",
        "cost.subagentList": "Subagent detail",
        "cost.subagentRunning": "running",
        "cost.subagentSettled": "settled",
        "cost.coveragePartial": "Some subagents are not included (history/fork/deleted)",
        "cost.unattributedNote": "including unattributed",
        "cost.formula": "Formula: token fee = miss×rate + hit×rate + cache write×rate + output×rate; off-peak×factor; ×multiplier + per-request fee.",
        "cost.panelHint": "Amounts use the unit price and FX at request time; turning this off hides the cost pill and turn amounts — you can turn it back on here at any time.",
        "cost.byModel": "By model",
        "cost.cacheHit": "Cache hit rate",
        "cost.masterHint": "Cost statistics are hidden while the main switch is off; the preference is kept and restored when you turn the main switch back on.",
        "cost.breakdown": "Cost breakdown",
        "cost.fxApprox": "Amounts in other currencies are converted with the latest public FX rates and marked ≈; CNY / USD use the exact request-time price and rate.",
        "sounds.pause": "Pause",
        "sounds.play": "Play",
        "sounds.paused": "Paused"
      },
      "vi": {
        "brand": "Giữ thức",
        "state.connecting": "Đang kết nối",
        "state.idle": "Không giữ",
        "state.releasing": "Đang nhả",
        "state.holding": "Đang giữ",
        "state.failed": "Lỗi",
        "state.disabled": "Tắt",
        "state.unknown": "Không rõ",
        "detail.backend": "Backend",
        "detail.scope": "Phạm vi",
        "detail.sources": "Nguồn hoạt động",
        "detail.since": "Giữ được",
        "detail.error": "Lý do",
        "sources.agents": "Phiên",
        "sources.maintenance": "Bảo trì",
        "sources.jobs": "Tác vụ nền",
        "scope.system": "chỉ hệ thống",
        "scope.display": "gồm màn hình",
        "unit.none": "không có",
        "hint.unreachable": "Không kết nối được dịch vụ trạng thái máy chủ; DSH có thể đang khởi động lại",
        "error.exited": "Cam kết nguồn đã thoát bất ngờ; đang thử lại",
        "error.backend": "Không khởi động được backend cam kết nguồn",
        "error.unsupported": "Không có backend nguồn khả dụng trên nền tảng này",
        "error.unknown": "Cam kết nguồn báo lỗi không rõ",
        "backend.caffeinate": "Khóa ngủ macOS (caffeinate)",
        "backend.setthreadexecutionstate": "Khóa trạng thái thực thi Windows",
        "panel.enabled": "Bật",
        "panel.allowDisplaySleep": "Cho phép màn hình ngủ",
        "panel.allowDisplaySleepHint": "Chỉ chặn ngủ hệ thống; màn hình theo cài đặt OS",
        "panel.hold": "Giữ trong",
        "panel.hold30": "30 phút",
        "panel.hold120": "2 giờ",
        "panel.holdCancel": "Hủy",
        "panel.sound": "Âm thanh",
        "panel.testSound": "Nghe thử",
        "panel.testSuccess": "Xong",
        "panel.testError": "Lỗi",
        "panel.testQuestion": "Nhắc nhở",
        "panel.testPlayed": "Đã phát âm thanh thử",
        "panel.testUnavailable": "Thử thất bại: không tìm thấy trình phát",
        "panel.autoResume": "Thử lại sau khi kết nối lại",
        "panel.autoResumeHint": "Thử lại lượt đã lỗi khi mất mạng khi có mạng trở lại",
        "panel.resumeWaiting": "Đang chờ mạng…",
        "panel.resumeRetrying": "Đang tự động thử lại…",
        "panel.resumeFailed": "Tự động thử lại không thành công",
        "panel.resumeRetried": "Đã thử lại sau khi mạng trở lại",
        "panel.holdDisabled": "Bật plugin trước để giữ",
        "panel.holdLeft": "còn lại",
        "panel.saved": "Đã lưu",
        "panel.saveFailed": "Không lưu được, vui lòng thử lại",
        "panel.staleHost": "Phần máy chủ dùng bản dựng cũ: tắt rồi bật lại Stay awake trong Plugin, hoặc khởi động lại DSH",
        "panel.advanced": "Độ trễ, giới hạn giữ và các tùy chọn khác nằm trong cordis.patch.yml của profile",
        "panel.repo": "Mở kho mã nguồn",
        "panel.npm": "Xem phiên bản này trên npm",
        "panel.language": "Ngôn ngữ giao diện",
        "panel.languageFollow": "Theo DSH",
        "panel.open": "Mở cài đặt Stay awake",
        "support.open": "Ủng hộ",
        "support.title": "Ủng hộ Stay awake",
        "support.hint": "Nếu Stay awake hữu ích, bạn có thể mời tác giả một ly cà phê. Quyên góp là tự nguyện và không ảnh hưởng đến giấy phép, tính năng hay bản cập nhật.",
        "support.back": "Quay lại",
        "support.imageFailed": "Không tải được ảnh QR — mở trực tiếp",
        "support.channel.alipay": "Alipay",
        "support.channel.wechat": "WeChat Pay",
        "support.enlarge": "Nhấn để phóng to",
        "support.close": "Đóng",
        "support.openOriginal": "Mở bản gốc",
        "detail.alt": "Sơ đồ bảng cài đặt Stay awake",
        "panel.advancedShort": "Tùy chọn nâng cao trong cordis.patch.yml",
        "sounds.title": "Cài đặt âm thanh",
        "sounds.manage": "Quản lý",
        "sounds.choose": "Chọn tệp",
        "sounds.reset": "Đặt lại",
        "sounds.stop": "Dừng phát",
        "sounds.playing": "Đang phát",
        "sounds.builtin": "Tích hợp",
        "sounds.tooLarge": "Tệp quá lớn (tối đa 5 MB)",
        "sounds.badFormat": "Định dạng âm thanh không hỗ trợ",
        "sounds.uploadFailed": "Tải lên thất bại",
        "sounds.restorePrevious": "Khôi phục lần trước",
        "cost.turn": "Turn",
        "cost.turnTotal": "Turn total",
        "cost.turnDetail": "Turn cost detail",
        "cost.total": "Total",
        "cost.self": "Main agent",
        "cost.sub": "Subagents",
        "cost.withSub": "incl. subagents",
        "cost.maintenance": "Compaction / maintenance",
        "cost.requests": "Requests",
        "cost.peak": "Peak",
        "cost.offpeak": "Off-peak",
        "cost.tokens": "Tokens",
        "cost.inputMiss": "Input (miss)",
        "cost.inputHit": "Input (hit)",
        "cost.cacheWrite": "Cache write",
        "cost.output": "Output",
        "cost.unpriced": "Unpriced",
        "cost.unpricedItem": "This model is not priced",
        "cost.unpricedShort": "unpriced",
        "cost.rules": "Calculation rules",
        "cost.workday": "Workday",
        "cost.fxPolicy": "FX policy",
        "cost.fx": "FX",
        "cost.calendar": "Calendar",
        "cost.prices": "Prices",
        "cost.sources": "Sources",
        "cost.stale": "Prices may be stale (using cache)",
        "cost.refresh": "Refresh now",
        "cost.saved": "Saved",
        "cost.actionFailed": "Action failed; try again",
        "cost.detailLoading": "Loading detail…",
        "cost.detailFailed": "Detail failed; summary above",
        "cost.panelTitle": "Cost statistics",
        "cost.enabled": "Cost statistics",
        "cost.on": "On",
        "cost.off": "Off",
        "cost.currency": "Display currency",
        "cost.subagents": "Subagent costs",
        "cost.aggregate": "Include",
        "cost.selfOnly": "Main only",
        "cost.sessionTotal": "This session",
        "cost.turnsRequests": "Turns / requests",
        "cost.openPanel": "Open cost statistics",
        "cost.close": "Close",
        "cost.footnote": "Amounts use the price and FX snapshot at each request time; includes this session’s subagent tree, excludes title generation and other workspaces.",
        "cost.firstNotice": "New: cost statistics price each request with its unit price and FX at request time. Toggle, currency and subagent scope live in the Stay Awake settings.",
        "cost.gotIt": "Got it",
        "cost.subagentList": "Subagent detail",
        "cost.subagentRunning": "running",
        "cost.subagentSettled": "settled",
        "cost.coveragePartial": "Some subagents are not included (history/fork/deleted)",
        "cost.unattributedNote": "including unattributed",
        "cost.formula": "Formula: token fee = miss×rate + hit×rate + cache write×rate + output×rate; off-peak×factor; ×multiplier + per-request fee.",
        "cost.panelHint": "Amounts use the unit price and FX at request time; turning this off hides the cost pill and turn amounts — you can turn it back on here at any time.",
        "cost.byModel": "By model",
        "cost.cacheHit": "Cache hit rate",
        "cost.masterHint": "Cost statistics are hidden while the main switch is off; the preference is kept and restored when you turn the main switch back on.",
        "cost.breakdown": "Cost breakdown",
        "cost.fxApprox": "Amounts in other currencies are converted with the latest public FX rates and marked ≈; CNY / USD use the exact request-time price and rate.",
        "sounds.pause": "Pause",
        "sounds.play": "Play",
        "sounds.paused": "Paused"
      }
    }
    const RTL_LOCALES = ["ar"]
    const LOCALE_ALIASES = {
      "zh": "zh",
      "zh-cn": "zh",
      "zh-hans": "zh",
      "zh-sg": "zh",
      "zh-hant": "zh-Hant",
      "zh-tw": "zh-Hant",
      "zh-hk": "zh-Hant",
      "zh-mo": "zh-Hant",
      "en": "en",
      "ar": "ar",
      "de": "de",
      "es": "es",
      "fr": "fr",
      "hi": "hi",
      "id": "id",
      "it": "it",
      "ja": "ja",
      "ko": "ko",
      "nl": "nl",
      "pl": "pl",
      "pt": "pt",
      "ru": "ru",
      "th": "th",
      "tr": "tr",
      "vi": "vi"
    }
    const LANGUAGE_IDS = ["zh","zh-Hant","en","ar","de","es","fr","hi","id","it","ja","ko","nl","pl","pt","ru","th","tr","vi"]
    const LANGUAGE_LABELS = {
      "zh": "简体中文",
      "zh-Hant": "繁體中文",
      "en": "English",
      "ar": "العربية",
      "de": "Deutsch",
      "es": "Español",
      "fr": "Français",
      "hi": "हिन्दी",
      "id": "Bahasa Indonesia",
      "it": "Italiano",
      "ja": "日本語",
      "ko": "한국어",
      "nl": "Nederlands",
      "pl": "Polski",
      "pt": "Português",
      "ru": "Русский",
      "th": "ไทย",
      "tr": "Türkçe",
      "vi": "Tiếng Việt"
    }
    const LANGUAGE_NAMES = {
      "zh": {
        "zh": "简体中文",
        "zh-Hant": "繁体中文",
        "en": "英语",
        "ar": "阿拉伯语",
        "de": "德语",
        "es": "西班牙语",
        "fr": "法语",
        "hi": "印地语",
        "id": "印尼语",
        "it": "意大利语",
        "ja": "日语",
        "ko": "韩语",
        "nl": "荷兰语",
        "pl": "波兰语",
        "pt": "葡萄牙语",
        "ru": "俄语",
        "th": "泰语",
        "tr": "土耳其语",
        "vi": "越南语"
      },
      "zh-Hant": {
        "zh": "簡體中文",
        "zh-Hant": "繁體中文",
        "en": "英文",
        "ar": "阿拉伯語",
        "de": "德語",
        "es": "西班牙語",
        "fr": "法語",
        "hi": "印地語",
        "id": "印尼語",
        "it": "義大利語",
        "ja": "日語",
        "ko": "韓語",
        "nl": "荷蘭語",
        "pl": "波蘭語",
        "pt": "葡萄牙語",
        "ru": "俄語",
        "th": "泰語",
        "tr": "土耳其語",
        "vi": "越南語"
      },
      "en": {
        "zh": "Simplified Chinese",
        "zh-Hant": "Traditional Chinese",
        "en": "English",
        "ar": "Arabic",
        "de": "German",
        "es": "Spanish",
        "fr": "French",
        "hi": "Hindi",
        "id": "Indonesian",
        "it": "Italian",
        "ja": "Japanese",
        "ko": "Korean",
        "nl": "Dutch",
        "pl": "Polish",
        "pt": "Portuguese",
        "ru": "Russian",
        "th": "Thai",
        "tr": "Turkish",
        "vi": "Vietnamese"
      },
      "ar": {
        "zh": "الصينية المبسطة",
        "zh-Hant": "الصينية التقليدية",
        "en": "الإنجليزية",
        "ar": "العربية",
        "de": "الألمانية",
        "es": "الإسبانية",
        "fr": "الفرنسية",
        "hi": "الهندية",
        "id": "الإندونيسية",
        "it": "الإيطالية",
        "ja": "اليابانية",
        "ko": "الكورية",
        "nl": "الهولندية",
        "pl": "البولندية",
        "pt": "البرتغالية",
        "ru": "الروسية",
        "th": "التايلاندية",
        "tr": "التركية",
        "vi": "الفيتنامية"
      },
      "de": {
        "zh": "Chinesisch (vereinfacht)",
        "zh-Hant": "Chinesisch (traditionell)",
        "en": "Englisch",
        "ar": "Arabisch",
        "de": "Deutsch",
        "es": "Spanisch",
        "fr": "Französisch",
        "hi": "Hindi",
        "id": "Indonesisch",
        "it": "Italienisch",
        "ja": "Japanisch",
        "ko": "Koreanisch",
        "nl": "Niederländisch",
        "pl": "Polnisch",
        "pt": "Portugiesisch",
        "ru": "Russisch",
        "th": "Thailändisch",
        "tr": "Türkisch",
        "vi": "Vietnamesisch"
      },
      "es": {
        "zh": "Chino simplificado",
        "zh-Hant": "Chino tradicional",
        "en": "Inglés",
        "ar": "Árabe",
        "de": "Alemán",
        "es": "Español",
        "fr": "Francés",
        "hi": "Hindi",
        "id": "Indonesio",
        "it": "Italiano",
        "ja": "Japonés",
        "ko": "Coreano",
        "nl": "neerlandés",
        "pl": "polaco",
        "pt": "Portugués",
        "ru": "Ruso",
        "th": "Tailandés",
        "tr": "Turco",
        "vi": "Vietnamita"
      },
      "fr": {
        "zh": "Chinois simplifié",
        "zh-Hant": "Chinois traditionnel",
        "en": "Anglais",
        "ar": "Arabe",
        "de": "Allemand",
        "es": "Espagnol",
        "fr": "Français",
        "hi": "Hindi",
        "id": "Indonésien",
        "it": "Italien",
        "ja": "Japonais",
        "ko": "Coréen",
        "nl": "néerlandais",
        "pl": "polonais",
        "pt": "Portugais",
        "ru": "Russe",
        "th": "Thaï",
        "tr": "Turc",
        "vi": "Vietnamien"
      },
      "hi": {
        "zh": "सरलीकृत चीनी",
        "zh-Hant": "पारंपरिक चीनी",
        "en": "अंग्रेज़ी",
        "ar": "अरबी",
        "de": "जर्मन",
        "es": "स्पेनिश",
        "fr": "फ़्रेंच",
        "hi": "हिन्दी",
        "id": "इंडोनेशियाई",
        "it": "इतालवी",
        "ja": "जापानी",
        "ko": "कोरियाई",
        "nl": "डच",
        "pl": "पोलिश",
        "pt": "पुर्तगाली",
        "ru": "रूसी",
        "th": "थाई",
        "tr": "तुर्की",
        "vi": "वियतनामी"
      },
      "id": {
        "zh": "Tionghoa Sederhana",
        "zh-Hant": "Tionghoa Tradisional",
        "en": "Inggris",
        "ar": "Arab",
        "de": "Jerman",
        "es": "Spanyol",
        "fr": "Prancis",
        "hi": "Hindi",
        "id": "Indonesia",
        "it": "Italia",
        "ja": "Jepang",
        "ko": "Korea",
        "nl": "Belanda",
        "pl": "Polski",
        "pt": "Portugis",
        "ru": "Rusia",
        "th": "Thailand",
        "tr": "Turki",
        "vi": "Vietnam"
      },
      "it": {
        "zh": "Cinese semplificato",
        "zh-Hant": "Cinese tradizionale",
        "en": "Inglese",
        "ar": "Arabo",
        "de": "Tedesco",
        "es": "Spagnolo",
        "fr": "Francese",
        "hi": "Hindi",
        "id": "Indonesiano",
        "it": "Italiano",
        "ja": "Giapponese",
        "ko": "Coreano",
        "nl": "olandese",
        "pl": "polacco",
        "pt": "Portoghese",
        "ru": "Russo",
        "th": "Thailandese",
        "tr": "Turco",
        "vi": "Vietnamita"
      },
      "ja": {
        "zh": "簡体字中国語",
        "zh-Hant": "繁体字中国語",
        "en": "英語",
        "ar": "アラビア語",
        "de": "ドイツ語",
        "es": "スペイン語",
        "fr": "フランス語",
        "hi": "ヒンディー語",
        "id": "インドネシア語",
        "it": "イタリア語",
        "ja": "日本語",
        "ko": "韓国語",
        "nl": "オランダ語",
        "pl": "ポーランド語",
        "pt": "ポルトガル語",
        "ru": "ロシア語",
        "th": "タイ語",
        "tr": "トルコ語",
        "vi": "ベトナム語"
      },
      "ko": {
        "zh": "중국어(간체)",
        "zh-Hant": "중국어(번체)",
        "en": "영어",
        "ar": "아랍어",
        "de": "독일어",
        "es": "스페인어",
        "fr": "프랑스어",
        "hi": "힌디어",
        "id": "인도네시아어",
        "it": "이탈리아어",
        "ja": "일본어",
        "ko": "한국어",
        "nl": "네덜란드어",
        "pl": "폴란드어",
        "pt": "포르투갈어",
        "ru": "러시아어",
        "th": "태국어",
        "tr": "터키어",
        "vi": "베트남어"
      },
      "nl": {
        "zh": "Chinees (Vereenvoudigd)",
        "zh-Hant": "Chinees (Traditioneel)",
        "en": "Engels",
        "ar": "Arabisch",
        "de": "Duits",
        "es": "Spaans",
        "fr": "Frans",
        "hi": "Hindi",
        "id": "Indonesisch",
        "it": "Italiaans",
        "ja": "Japans",
        "ko": "Koreaans",
        "nl": "Nederlands",
        "pl": "Pools",
        "pt": "Portugees",
        "ru": "Russisch",
        "th": "Thai",
        "tr": "Turks",
        "vi": "Vietnamees"
      },
      "pl": {
        "zh": "chiński uproszczony",
        "zh-Hant": "chiński tradycyjny",
        "en": "angielski",
        "ar": "arabski",
        "de": "niemiecki",
        "es": "hiszpański",
        "fr": "francuski",
        "hi": "hindi",
        "id": "indonezyjski",
        "it": "włoski",
        "ja": "japoński",
        "ko": "koreański",
        "nl": "niderlandzki",
        "pl": "polski",
        "pt": "portugalski",
        "ru": "rosyjski",
        "th": "tajski",
        "tr": "turecki",
        "vi": "wietnamski"
      },
      "pt": {
        "zh": "Chinês simplificado",
        "zh-Hant": "Chinês tradicional",
        "en": "Inglês",
        "ar": "Árabe",
        "de": "Alemão",
        "es": "Espanhol",
        "fr": "Francês",
        "hi": "Híndi",
        "id": "Indonésio",
        "it": "Italiano",
        "ja": "Japonês",
        "ko": "Coreano",
        "nl": "holandês",
        "pl": "polonês",
        "pt": "Português",
        "ru": "Russo",
        "th": "Tailandês",
        "tr": "Turco",
        "vi": "Vietnamita"
      },
      "ru": {
        "zh": "Китайский (упрощённый)",
        "zh-Hant": "Китайский (традиционный)",
        "en": "Английский",
        "ar": "Арабский",
        "de": "Немецкий",
        "es": "Испанский",
        "fr": "Французский",
        "hi": "Хинди",
        "id": "Индонезийский",
        "it": "Итальянский",
        "ja": "Японский",
        "ko": "Корейский",
        "nl": "нидерландский",
        "pl": "польский",
        "pt": "Португальский",
        "ru": "Русский",
        "th": "Тайский",
        "tr": "Турецкий",
        "vi": "Вьетнамский"
      },
      "th": {
        "zh": "ภาษาจีนตัวย่อ",
        "zh-Hant": "ภาษาจีนตัวเต็ม",
        "en": "ภาษาอังกฤษ",
        "ar": "ภาษาอาหรับ",
        "de": "ภาษาเยอรมัน",
        "es": "ภาษาสเปน",
        "fr": "ภาษาฝรั่งเศส",
        "hi": "ฮินดี",
        "id": "อินโดนีเซีย",
        "it": "ภาษาอิตาลี",
        "ja": "ภาษาญี่ปุ่น",
        "ko": "ภาษาเกาหลี",
        "nl": "ดัตช์",
        "pl": "โปแลนด์",
        "pt": "ภาษาโปรตุเกส",
        "ru": "ภาษารัสเซีย",
        "th": "ไทย",
        "tr": "ตุรกี",
        "vi": "เวียดนาม"
      },
      "tr": {
        "zh": "Basitleştirilmiş Çince",
        "zh-Hant": "Geleneksel Çince",
        "en": "İngilizce",
        "ar": "Arapça",
        "de": "Almanca",
        "es": "İspanyolca",
        "fr": "Fransızca",
        "hi": "Hintçe",
        "id": "Endonezce",
        "it": "İtalyanca",
        "ja": "Japonca",
        "ko": "Korece",
        "nl": "Felemenkçe",
        "pl": "Lehçe",
        "pt": "Portekizce",
        "ru": "Rusça",
        "th": "Tayca",
        "tr": "Türkçe",
        "vi": "Vietnamca"
      },
      "vi": {
        "zh": "Tiếng Trung giản thể",
        "zh-Hant": "Tiếng Trung phồn thể",
        "en": "Tiếng Anh",
        "ar": "Tiếng Ả Rập",
        "de": "Tiếng Đức",
        "es": "Tiếng Tây Ban Nha",
        "fr": "Tiếng Pháp",
        "hi": "Tiếng Hindi",
        "id": "Tiếng Indonesia",
        "it": "Tiếng Italia",
        "ja": "Tiếng Nhật",
        "ko": "Tiếng Hàn",
        "nl": "tiếng Hà Lan",
        "pl": "tiếng Ba Lan",
        "pt": "Tiếng Bồ Đào Nha",
        "ru": "Tiếng Nga",
        "th": "Tiếng Thái",
        "tr": "Tiếng Thổ Nhĩ Kỳ",
        "vi": "Tiếng Việt"
      }
    }
    // i18n:end

    const CSS = `
.dsa-pill-main{display:inline-flex;align-items:center;gap:6px;min-width:0;padding:0;border:0;background:0 0;font:inherit;color:inherit;cursor:pointer}
.dsa-pill-main:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px;border-radius:var(--dsw-radius-sm)}
.dsa-pill-main svg{flex:none;width:14px;height:14px}
.dsa-pill-slot{flex:none;width:20px;height:20px;display:inline-flex;align-items:center;justify-content:center;margin-inline-start:-2px}
.dsa-pill-stop{flex:none;width:18px;height:18px;padding:0;border:0;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;background:0 0;color:var(--dsw-alias-state-warn-primary);cursor:pointer;transition:background-color .12s ease,color .12s ease}
.dsa-pill-stop:hover{background:var(--dsw-alias-state-warn-primary);color:var(--dsw-alias-bg-layer-1)}
.dsa-pill-stop:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dsa-pill-stop svg{width:9px;height:9px}
.dsa-pill{box-sizing:border-box;border-radius:var(--dsw-radius-sm);max-width:100%;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);line-height:calc(20px + var(--dsh-content-font-delta-secondary,0px));font-variant-numeric:tabular-nums;white-space:nowrap;background:0 0;border:none;align-items:center;gap:6px;padding:1px 8px;display:inline-flex;cursor:pointer}
.dsa-pill[data-expanded="true"]{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}
@media (hover:hover){.dsa-pill:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}}
.dsa-pill:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dsa-pill > svg{flex:none;width:14px;height:14px}
.dsa-label{text-overflow:ellipsis;min-width:0;overflow:hidden}
.dsa-dot{width:5px;height:5px;border-radius:50%;flex:none}
/* Narrow docks: the host activity/usage pills truncate first; collapse our
   state label (the moon + state dot stay) and tighten both plugin pills so the
   cost amount keeps its full value instead of adding to the squeeze. */
@media (max-width:1180px){.dsa-label{display:none}.dsa-pill{gap:4px;padding-inline:6px;flex:0 0 auto}.dsa-pill-slot{margin-inline-start:0}.dsc-pill{margin-inline:2px 4px}.dsc-pill .dsc-trigger{gap:4px;padding-inline:6px}}
@media (max-width:900px){.dsc-pill{margin-inline:0 2px}.dsc-pill .dsc-trigger{gap:4px;padding-inline:4px}}
.dsa-panel{position:fixed;z-index:1100;box-sizing:border-box;height:fit-content;min-height:0;border:0;border-radius:var(--dsw-radius-lg);background:var(--dsw-specific-menu);backdrop-filter:var(--dsw-menu-backdrop-filter);--dsw-elevation-stroke-color:var(--dsw-alias-border-l1);box-shadow:var(--dsw-elevation-prominent);color:var(--dsw-alias-label-secondary);width:max-content;min-width:min(300px,100vw - 24px);max-width:min(440px,100vw - 24px);max-height:calc(100dvh - 24px);overflow:hidden auto;margin:0;padding:16px;font-size:12px;line-height:18px;cursor:default;pointer-events:auto;text-align:start;visibility:hidden}
.dsa-panel[data-positioned="true"]{visibility:visible}
.dsa-head{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:8px;color:var(--dsw-alias-label-primary);font-weight:500}
.dsa-head-label{display:inline-flex;align-items:center;gap:6px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsa-head-label svg{flex:none;width:14px;height:14px}
.dsa-head-value{display:inline-flex;align-items:center;gap:8px;color:var(--dsw-alias-label-primary);font-weight:400;flex:none}
.dsa-state{font-variant-numeric:tabular-nums}


.dsa-rule{border-top:.5px solid var(--dsw-alias-border-l2);margin:0 0 10px}
.dsa-grid{display:grid;grid-template-columns:minmax(76px,auto) minmax(0,1fr);gap:6px 16px;margin:0}
.dsa-key{color:var(--dsw-alias-label-tertiary);margin:0;min-width:0}
.dsa-val{color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;text-align:end;margin:0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsa-section{margin-top:14px}
.dsa-row{display:flex;align-items:center;gap:12px;min-height:24px}
.dsa-row+.dsa-row{margin-top:6px}
.dsa-grow{flex:1 1 auto;min-width:0}
.dsa-row-label{display:inline-flex;align-items:center;gap:6px;min-width:0}
.dsa-row-label svg{flex:none;color:var(--dsw-alias-label-tertiary)}
.dsa-sub{color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:16px}
.dsa-switch{flex:0 0 auto;width:34px;height:18px;border-radius:9px;border:0;background:var(--dsw-alias-state-idle-primary);position:relative;cursor:pointer;padding:0;transition:background .15s ease}
.dsa-switch::after{content:'';position:absolute;top:3px;left:3px;width:12px;height:12px;border-radius:50%;background:var(--dsw-alias-bg-base);transition:transform .15s ease}
.dsa-switch[aria-checked="true"]{background:var(--dsw-alias-state-success-primary)}
.dsa-switch[aria-checked="true"]::after{transform:translateX(16px)}
.dsa-switch:disabled{opacity:.5;cursor:default}
.dsa-switch:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dsa-actions{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
.dsa-button{border:0;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);border-radius:var(--dsw-radius-sm);padding:4px 10px;cursor:pointer;font:inherit;line-height:16px}
.dsa-button:active:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.dsa-select{flex:0 1 auto;max-width:190px;min-width:0;border:0;border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:11px;line-height:16px;padding:2px 6px;cursor:pointer}
.dsa-select:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.dsa-select:disabled{opacity:.5;cursor:default}
.dsa-choices{display:inline-flex;align-items:center;gap:2px;padding:2px;border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-bg-layer-2);flex:none}
.dsa-choice{border:0;background:0 0;border-radius:calc(var(--dsw-radius-sm) - 1px);padding:2px 6px;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:14px;cursor:pointer}
@media (hover:hover){.dsa-choice:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}}
.dsa-choice:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.dsa-choice:disabled{opacity:.5;cursor:default}
.dsa-button:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dsa-button:disabled{opacity:.5;cursor:default}
.dsa-button:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dsa-note{color:var(--dsw-alias-label-tertiary);margin-top:8px}
/* The hint stays in flow (it decides the panel width) and the transient notice
   is layered on top of it: swapping the text instead resized the fit-content
   panel, first in height, then in width. */
.dsa-status{position:relative;overflow:hidden}
.dsa-status-hint,.dsa-status-note{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsa-status-hint{transition:opacity .14s ease}
.dsa-status-hint[data-hidden="true"]{opacity:0}
.dsa-status-note{position:absolute;inset:0;opacity:0;transform:translateY(2px);transition:opacity .16s ease,transform .16s ease;pointer-events:none}
.dsa-status-note[data-visible="true"]{opacity:1;transform:none}
.dsa-ok{color:var(--dsw-alias-label-secondary)}
@media (prefers-reduced-motion:reduce){.dsa-status-hint,.dsa-status-note{transition:none}}
.dsa-error{color:var(--dsw-alias-state-error-primary)}
.dsa-foot{display:flex;gap:10px;align-items:center;margin-top:14px;padding-top:10px;border-top:.5px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:16px}
.dsa-foot .dsa-grow{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsa-icon-link{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;padding:0;border:0;background:0 0;font:inherit;color:var(--dsw-alias-label-tertiary);border-radius:var(--dsw-radius-sm);text-decoration:none;flex:none;cursor:pointer;-webkit-appearance:none;appearance:none}
.dsa-icon-link:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}
.dsa-icon-link:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dsa-version{color:var(--dsw-alias-label-tertiary);text-decoration:none;flex:none;font-variant-numeric:tabular-nums}
.dsa-version:hover{color:var(--dsw-alias-label-secondary);text-decoration:underline}
.dsa-tip{position:relative}
.dsa-tip::after{content:attr(data-tip);position:absolute;inset-inline-start:50%;bottom:calc(100% + 6px);transform:translateX(-50%);z-index:1200;background:var(--dsw-specific-menu);border:.5px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-sm);box-shadow:var(--dsw-elevation-prominent);color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px;padding:2px 6px;white-space:nowrap;opacity:0;pointer-events:none;transition:opacity .12s ease}
.dsa-tip:hover::after,.dsa-tip:focus-visible::after{opacity:1}
@media (prefers-reduced-motion:reduce){.dsa-tip::after{transition:none}}
.dsa-support-hint{color:var(--dsw-alias-label-tertiary);margin:0 0 8px}
.dsa-sounds-view{width:380px;max-width:calc(100vw - 24px);box-sizing:border-box}
.dsa-sound-row{display:flex;align-items:center;gap:8px;padding:7px 0;min-width:0}
.dsa-sound-row + .dsa-sound-row{border-top:.5px solid var(--dsw-alias-border-l2)}
.dsa-sound-info{display:flex;flex-direction:column;gap:2px;flex:1 1 0;min-width:0;max-width:100%}
.dsa-sound-label{font-size:12px;color:var(--dsw-alias-label-primary)}
.dsa-sound-name{font-size:11px;line-height:15px;height:30px;color:var(--dsw-alias-label-tertiary);overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;word-break:break-all}
.dsa-playing{color:var(--dsw-alias-brand-primary)}
.dsa-sound-actions{display:flex;gap:4px;flex:none;flex-wrap:wrap;justify-content:flex-end}
.dsa-sound-stop-row{min-height:36px;display:flex;align-items:center;justify-content:center;margin-top:8px}
.dsa-sound-stop-btn{display:inline-flex;align-items:center;gap:6px;padding:5px 14px;border:0;border-radius:999px;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:16px;cursor:pointer;transition:background-color .12s ease,color .12s ease}
.dsa-sound-stop-btn:hover{background:var(--dsw-alias-label-secondary);color:var(--dsw-alias-bg-layer-1)}
.dsa-sound-stop-btn svg{color:var(--dsw-alias-state-warn-primary)}
.dsa-sound-stop-btn:hover svg{color:inherit}
.dsa-sound-stop-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dsa-tabs{display:flex;flex-wrap:nowrap;gap:4px;margin:0 0 8px;min-height:22px;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;-ms-overflow-style:none}
.dsa-tabs::-webkit-scrollbar{display:none}
.dsa-tab{flex:none;white-space:nowrap;border:0;border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:16px;padding:2px 8px;cursor:pointer;transition:background-color .16s ease,color .16s ease}
.dsa-tab[aria-selected="true"]{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dsa-tab:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.dsa-qr-wrap{display:flex;justify-content:center;align-items:center;margin:0 0 4px;padding:0;border:0;background:0 0;cursor:zoom-in;text-decoration:none;-webkit-appearance:none;appearance:none}
.dsa-zoom{position:fixed;inset:0;z-index:1300;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(8,10,14,.72);-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px)}
.dsa-zoom-img{max-width:min(88vw,640px);max-height:82vh;width:auto;height:auto;border-radius:var(--dsw-radius-lg);background:#fff;box-shadow:var(--dsw-elevation-prominent)}
.dsa-zoom-bar{position:absolute;inset-inline:0;bottom:max(20px,env(safe-area-inset-bottom,20px));display:flex;justify-content:center;gap:10px}
.dsa-zoom-btn{border:0;border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:18px;padding:5px 12px;cursor:pointer;text-decoration:none}
.dsa-zoom-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dsa-zoom-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
@media (prefers-reduced-motion:no-preference){.dsa-zoom-img{animation:dsa-zoom-in .14s ease-out}}
@keyframes dsa-zoom-in{from{opacity:0;transform:scale(.96)}to{opacity:1;transform:scale(1)}}
.dsa-view{animation-duration:.18s;animation-timing-function:cubic-bezier(.2,.7,.3,1);animation-fill-mode:both}
.dsa-view-forward{animation-name:dsa-view-forward}
.dsa-view-back{animation-name:dsa-view-back}
.dsa-panel[dir="rtl"].dsa-view-forward{animation-name:dsa-view-forward-rtl}
.dsa-panel[dir="rtl"].dsa-view-back{animation-name:dsa-view-back-rtl}
@keyframes dsa-view-forward{from{opacity:0;transform:translateX(10px)}to{opacity:1;transform:none}}
@keyframes dsa-view-back{from{opacity:0;transform:translateX(-10px)}to{opacity:1;transform:none}}
@keyframes dsa-view-forward-rtl{from{opacity:0;transform:translateX(-10px)}to{opacity:1;transform:none}}
@keyframes dsa-view-back-rtl{from{opacity:0;transform:translateX(10px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.dsa-view{animation:none}}
.dsa-qr-box{display:flex;align-items:center;justify-content:center;width:196px;height:250px;border-radius:var(--dsw-radius-md);background:#fff;overflow:hidden}
.dsa-qr{display:block;max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain;border-radius:var(--dsw-radius-sm);background:#fff}
.dsa-qr-swap{animation:dsa-qr-in .18s ease-out}
@keyframes dsa-qr-in{from{opacity:0;transform:scale(.985)}to{opacity:1;transform:scale(1)}}
@media (prefers-reduced-motion:reduce){.dsa-tab{transition:none}.dsa-qr-swap{animation:none}}
.dsa-support-fallback{display:inline-block;color:var(--dsw-alias-label-secondary);text-decoration:underline;cursor:pointer;padding:12px 0}
.dsc-root{display:inline-flex;align-items:center;min-height:20px;font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.dsc-trigger{display:inline-flex;align-items:center;gap:4px;border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:inherit;font:inherit;padding:1px 4px;cursor:pointer;white-space:nowrap;text-decoration:underline dotted transparent;text-underline-offset:3px}
.dsc-trigger:hover,.dsc-trigger:focus-visible{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover);text-decoration-color:currentColor;outline:none}
.dsc-amount{font-variant-numeric:tabular-nums}
.dsc-badge{font-size:10px;line-height:14px;padding:0 4px;border-radius:999px;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-tertiary)}
/* The composer cost pill mirrors the host StatsPills geometry (same font,
   line-height, 1px 8px padding, 6px gap, tertiary color and hover surface). */
.dsc-pill{display:inline-flex;align-items:center;flex:0 0 auto;min-width:max-content;white-space:nowrap;margin-inline-start:8px;font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);line-height:calc(20px + var(--dsh-content-font-delta-secondary,0px))}
.dsc-pill .dsc-trigger{box-sizing:border-box;border-radius:var(--dsw-radius-sm);max-width:100%;color:var(--dsw-alias-label-tertiary);font:inherit;font-variant-numeric:tabular-nums;line-height:inherit;white-space:nowrap;background:0 0;border:none;align-items:center;gap:6px;padding:1px 8px;display:inline-flex;cursor:pointer;text-decoration:none}
.dsc-pill .dsc-trigger:hover,.dsc-pill .dsc-trigger:focus-visible,.dsc-pill .dsc-trigger[aria-expanded=true]{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary);text-decoration:none;outline:none}
@media (hover:hover){.dsc-pill .dsc-trigger:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}}
.dsc-inline-slot{display:inline-flex;align-items:center;margin-inline-start:8px}
.dsc-tip,.dsc-panel{position:fixed;z-index:1100;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-lg);background:var(--dsw-specific-menu);backdrop-filter:var(--dsw-menu-backdrop-filter);-webkit-backdrop-filter:var(--dsw-menu-backdrop-filter);box-shadow:var(--dsw-elevation-prominent);color:var(--dsw-alias-label-primary);font-size:12px;line-height:18px}
.dsc-tip{padding:8px 10px;min-width:150px;max-width:280px;pointer-events:auto;cursor:default;user-select:text}
.dsc-tip::before{content:'';position:absolute;left:0;right:0;height:4px;pointer-events:auto}
.dsc-tip[data-side="above"]::before{bottom:-4px}
.dsc-tip[data-side="below"]::before{top:-4px}
.dsc-panel{padding:12px;width:min(360px,calc(100vw - 24px));max-height:min(560px,calc(100vh - 24px));overflow:auto}
.dsc-anchored{position-anchor:--dsh-dsc-anchor;top:max(12px,calc(anchor(bottom) + 4px));left:max(12px,anchor(left));right:auto;bottom:auto;max-height:calc(100dvh - 24px);position-try-fallbacks:--dsh-dsc-above,--dsh-dsc-wide}
@position-try --dsh-dsc-above{top:auto;bottom:max(12px,calc(100dvh - anchor(top) + 8px));left:max(12px,anchor(left))}
@position-try --dsh-dsc-wide{left:auto;right:12px;top:max(12px,calc(anchor(bottom) + 4px));bottom:auto}
.dsc-tip-row,.dsc-row{display:flex;align-items:baseline;justify-content:space-between;gap:12px}
.dsc-tip-row{color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px}
.dsc-tip-row strong{color:var(--dsw-alias-label-primary);font-weight:600}
.dsc-title{display:flex;align-items:center;justify-content:space-between;gap:8px;font-weight:600;font-size:13px;line-height:20px;margin-bottom:6px}
.dsc-close{border:0;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;padding:2px 4px;border-radius:var(--dsw-radius-sm)}
.dsc-close:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dsc-rule{border:0;border-top:1px solid var(--dsw-alias-border-l1);margin:8px 0}
.dsc-muted{color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:16px}
.dsc-section{margin:8px 0}
.dsc-section-title{font-size:11px;color:var(--dsw-alias-label-tertiary);margin-bottom:4px}
.dsc-setting{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:3px 0}
.dsc-seg{display:inline-flex;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-sm);overflow:hidden}
.dsc-seg button{border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:18px;padding:1px 8px;cursor:pointer}
.dsc-seg button[data-active="true"]{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary);font-weight:600}
.dsc-switch{border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:18px;padding:1px 8px;cursor:pointer}
.dsc-switch[data-on="true"]{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dsc-attempt{display:grid;grid-template-columns:1fr auto;gap:2px 8px;padding:5px 0;border-bottom:1px solid var(--dsw-alias-border-l1)}
.dsc-attempt:last-child{border-bottom:0}
.dsc-attempt-main{font-size:11px;line-height:16px}
.dsc-attempt-sub{color:var(--dsw-alias-label-tertiary);font-size:10px;line-height:15px}
.dsc-error{color:var(--dsw-alias-label-error)}
.dsc-link{border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:18px;padding:1px 4px;cursor:pointer;text-decoration:underline;text-underline-offset:2px}
.dsc-action{display:inline-flex;align-items:center;gap:4px;height:calc(24px + var(--dsh-content-font-delta,0px));padding:0 4px;border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:11px;line-height:16px;cursor:pointer;font-variant-numeric:tabular-nums}
.dsc-action:hover,.dsc-action:focus-visible{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary);outline:none}
.dsc-inline-slot{display:inline-flex;align-items:center}
.dsc-model{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:210px}
.dsc-first-notice{position:fixed;right:16px;bottom:64px;z-index:1101;max-width:320px;padding:10px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-lg);background:var(--dsw-specific-menu);backdrop-filter:var(--dsw-menu-backdrop-filter);-webkit-backdrop-filter:var(--dsw-menu-backdrop-filter);box-shadow:var(--dsw-elevation-prominent);color:var(--dsw-alias-label-primary);font-size:12px;line-height:18px;display:flex;flex-direction:column;gap:6px}
.dsc-first-notice button{align-self:flex-end;border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;cursor:pointer;text-decoration:underline}
`

    function createStore() {
      let state = { open: false, support: false, sounds: false, status: null, failures: 0, notice: null, localeRevision: 0 }
      const listeners = new Set()
      const store = {
        get: () => state,
        set(patch) {
          state = { ...state, ...patch }
          for (const listener of [...listeners]) listener()
        },
        subscribe(listener) {
          listeners.add(listener)
          return () => listeners.delete(listener)
        },
        toggle() {
          store.set({ open: !state.open, support: false, sounds: false, notice: null })
        },
        close() {
          if (state.open) store.set({ open: false, support: false, sounds: false })
        },
      }
      return store
    }

    /** Re-render once per second while the panel is open (live countdown). */
    function useTick(active) {
      const [, bump] = React.useState(0)
      React.useEffect(() => {
        if (!active) return undefined
        const timer = globalThis.setInterval(() => bump((value) => value + 1), 1000)
        return () => globalThis.clearInterval(timer)
      }, [active])
    }

    function useStore(store) {
      const [snapshot, setSnapshot] = React.useState(store.get())
      React.useEffect(() => store.subscribe(() => setSnapshot(store.get())), [store])
      return snapshot
    }

    function formatDuration(ms) {
      const total = Math.max(0, Math.floor(ms / 1000))
      const hours = String(Math.floor(total / 3600)).padStart(2, '0')
      const minutes = String(Math.floor((total % 3600) / 60)).padStart(2, '0')
      const seconds = String(total % 60).padStart(2, '0')
      return `${hours}:${minutes}:${seconds}`
    }

    function classify(status, failures) {
      if (status === null) {
        return failures >= 1 ? { key: 'unknown', tone: 'error' } : { key: 'connecting', tone: 'idle' }
      }
      if (failures >= UNKNOWN_AFTER_FAILURES) return { key: 'unknown', tone: 'error' }
      if (status.enabled === false) return { key: 'disabled', tone: 'idle' }
      if (status.state === 'failed') return { key: 'failed', tone: 'error' }
      if (status.holding === true) return { key: 'holding', tone: 'success' }
      if (status.state === 'releasing') return { key: 'releasing', tone: 'idle' }
      return { key: 'idle', tone: 'idle' }
    }

    function toneColor(tone) {
      if (tone === 'success') return 'var(--dsw-alias-state-success-primary)'
      if (tone === 'error') return 'var(--dsw-alias-state-error-primary)'
      return 'var(--dsw-alias-state-idle-primary)'
    }

    const KNOWN_BACKENDS = new Set(['caffeinate', 'setthreadexecutionstate', 'systemd-inhibit'])

    /** Localized backend name; the raw identifier stays available as a tooltip. */
    function backendInfo(t, status) {
      const id = status && status.backend
      if (typeof id !== 'string' || id === '') return { text: t('unit.none') }
      if (KNOWN_BACKENDS.has(id)) return { text: t(`backend.${id}`), raw: id }
      return { text: id }
    }

    /** Known error codes are localized; an unknown one gets a generic message plus the raw text. */
    function errorInfo(t, status) {
      if (status.lastErrorCode === 'exited') return { text: t('error.exited') }
      if (status.lastErrorCode === 'backend-failed') return { text: t('error.backend') }
      if (status.lastErrorCode === 'unsupported') return { text: t('error.unsupported') }
      if (typeof status.lastError === 'string' && status.lastError !== '') {
        return { text: t('error.unknown'), raw: status.lastError }
      }
      return null
    }

    /**
     * Transient feedback, rendered by replacing the footer's hint line instead
     * of adding a row: the panel is bottom-anchored with `height: fit-content`,
     * so a new row moved its top edge on every click. `stale` is not transient
     * (it asks the user to restart something) and keeps its own persistent row.
     */
    function noticeStatus(t, snapshot) {
      const notice = snapshot.notice
      if (notice === null || notice === undefined || notice === 'stale') return null
      if (notice === 'testPlayed') return { text: `\u2713 ${t('panel.testPlayed')}` }
      if (notice === 'testUnavailable') return { text: t('panel.testUnavailable'), tone: 'error' }
      if (notice === 'resumeRetried') return { text: `\u2713 ${t('panel.resumeRetried')}` }
      if (notice === 'resumeFailed') return { text: t('panel.resumeFailed'), tone: 'error' }
      if (notice === 'soundTooLarge') return { text: t('sounds.tooLarge'), tone: 'error' }
      if (notice === 'soundBadFormat') return { text: t('sounds.badFormat'), tone: 'error' }
      if (notice === 'soundUploadFailed') return { text: t('sounds.uploadFailed'), tone: 'error' }
      if (notice === 'soundStopped') return { text: `\u2713 ${t('sounds.stop')}` }
      if (notice === 'failed') {
        return {
          text: `${t('panel.saveFailed')}${snapshot.noticeStatus ? ` (${snapshot.noticeStatus})` : ''}`,
          tone: 'error',
        }
      }
      return { text: `\u2713 ${t('panel.saved')}` }
    }

    const useLayoutEffect = typeof React.useLayoutEffect === 'function' ? React.useLayoutEffect : React.useEffect

    /**
     * Place the popover above its trigger, clamped to the viewport.
     *
     * CSS anchor positioning kept the panel attached but did not keep it inside
     * a smaller window: anchoring `left` to the trigger let a wide panel run
     * off the right edge, and the `@position-try` fallbacks only moved it
     * vertically. Measuring here means a resized window, a scrolled composer
     * and a re-wrapped toolbar all end with the panel fully on screen.
     * @param {HTMLElement} panel
     */
    function placePanel(panel) {
      const doc = globalThis.document
      const win = globalThis.window
      if (!panel || !doc || !win) return
      const viewportW = win.innerWidth || doc.documentElement?.clientWidth || 0
      const viewportH = win.innerHeight || doc.documentElement?.clientHeight || 0
      if (viewportW === 0 || viewportH === 0) return
      const margin = 12
      // Same distance as the dock statistics dialogs (activity/usage) and the cost
      // card: 4px between the trigger and the panel, whichever side it opens on.
      const gap = 4
      const clamp = (value, min, max) => Math.min(Math.max(value, min), max)
      // The height cap belongs to the viewport, not to the content: a taller
      // panel scrolls instead of poking out of a short window.
      panel.style.maxHeight = `${Math.max(160, viewportH - margin * 2)}px`
      const width = panel.offsetWidth
      const height = panel.offsetHeight
      const trigger = doc.querySelector('[data-dsa-anchor="stay-awake"]')
      const rect = trigger && typeof trigger.getBoundingClientRect === 'function' ? trigger.getBoundingClientRect() : null
      const anchored = rect !== null && (rect.width > 0 || rect.height > 0)
        && rect.bottom > 0 && rect.top < viewportH
      // RTL panels grow from the trigger's right edge, the same way an LTR
      // panel grows from its left edge.
      const rtl = panel.getAttribute('dir') === 'rtl'
      let left
      let top
      if (anchored) {
        const preferred = rtl ? rect.right - width : rect.left
        left = clamp(preferred, margin, Math.max(margin, viewportW - width - margin))
        const above = rect.top - gap - height
        if (above >= margin) {
          top = above
        } else {
          const below = rect.bottom + gap
          top = below + height <= viewportH - margin ? below : Math.max(margin, viewportH - height - margin)
        }
      } else {
        // Trigger hidden (narrow layout) or scrolled away: stay reachable above
        // the composer instead of anchoring to a zero-sized box.
        left = clamp(Math.round((viewportW - width) / 2), margin, Math.max(margin, viewportW - width - margin))
        top = Math.max(margin, viewportH - height - 120)
      }
      panel.style.left = `${Math.round(left)}px`
      panel.style.top = `${Math.round(Math.max(margin, top))}px`
      panel.dataset.positioned = 'true'
    }

    function Moon({ color }) {
      return h(
        'svg',
        {
          viewBox: '0 0 16 16',
          width: 14,
          height: 14,
          'aria-hidden': true,
          style: { display: 'block', flex: '0 0 auto' },
        },
        h('path', {
          d: 'M10.2 1.6a6.6 6.6 0 1 0 4.2 9.6A5.4 5.4 0 0 1 10.2 1.6z',
          style: { fill: color },
        }),
      )
    }

    function HeartIcon() {
      // Solid heart, slightly larger than the 14px line icons around it: the
      // support entry reads as a filled glyph instead of a hollow outline.
      return h(
        'svg',
        {
          viewBox: '0 0 16 16',
          width: 16,
          height: 16,
          'aria-hidden': true,
          style: { display: 'block' },
        },
        h('path', {
          // Two mirrored cubic lobes: the earlier path ended with a flat top
          // segment on the left, which made the glyph look tilted.
          d: 'M8 13.4C6.2 11.9 2 8.4 2 5.3 2 3.3 3.5 1.9 5.3 1.9c1.1 0 2.1.6 2.7 1.5.6-.9 1.6-1.5 2.7-1.5C12.5 1.9 14 3.3 14 5.3c0 3.1-4.2 6.6-6 8.1Z',
          fill: 'currentColor',
        }),
      )
    }

    function StopIcon() {
      return h(
        'svg',
        { viewBox: '0 0 16 16', width: 10, height: 10, 'aria-hidden': true, style: { display: 'block' } },
        h('rect', { x: 4, y: 4, width: 8, height: 8, rx: 2, fill: 'currentColor' }),
      )
    }

    function SpeakerIcon() {
      return h(
        'svg',
        { viewBox: '0 0 16 16', width: 16, height: 16, 'aria-hidden': true, style: { display: 'block' } },
        h('path', {
          d: 'M3 6.2h2.1L8.4 3.6v8.8L5.1 9.8H3Z',
          fill: 'currentColor',
        }),
        h('path', {
          d: 'M10.4 5.6a3.3 3.3 0 0 1 0 4.8M12.3 4a5.7 5.7 0 0 1 0 8',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.3,
          strokeLinecap: 'round',
        }),
      )
    }

    function BackIcon({ rtl }) {
      // A full arrow reads as "go back"; the bare chevron looked like a menu
      // affordance. Mirrored in RTL so it still points towards the start.
      return h(
        'svg',
        {
          viewBox: '0 0 16 16',
          width: 16,
          height: 16,
          'aria-hidden': true,
          style: { display: 'block', transform: rtl ? 'scaleX(-1)' : undefined },
        },
        h('path', {
          d: 'M12.5 8H4.4M8 3.8 3.8 8 8 12.2',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.6,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
      )
    }

    function LanguageIcon() {
      // A globe makes the "interface language" row self-explanatory at a glance.
      return h(
        'svg',
        { viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': true, style: { display: 'block' } },
        h('circle', { cx: 8, cy: 8, r: 5.8, fill: 'none', stroke: 'currentColor', strokeWidth: 1.3 }),
        h('path', { d: 'M2.2 8h11.6', fill: 'none', stroke: 'currentColor', strokeWidth: 1.2, strokeLinecap: 'round' }),
        h('path', {
          d: 'M8 2.2c1.8 1.6 2.8 3.6 2.8 5.8S9.8 12.4 8 14c-1.8-1.6-2.8-3.6-2.8-5.8S6.2 3.8 8 2.2Z',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.2,
          strokeLinejoin: 'round',
        }),
      )
    }

    function RepoIcon() {
      return h(
        'svg',
        {
          viewBox: '0 0 16 16',
          width: 14,
          height: 14,
          'aria-hidden': true,
          style: { display: 'block' },
        },
        h('path', {
          d: 'M5.6 4.4 2.2 8l3.4 3.6M10.4 4.4 13.8 8l-3.4 3.6',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.5,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
      )
    }

    function StatusLine({ t, view, color }) {
      return h(
        'span',
        {
          className: 'dsa-line',
          style: {
            color: view.tone === 'error'
              ? 'var(--dsw-alias-state-error-primary)'
              : 'var(--dsw-alias-label-secondary)',
          },
        },
        h(Moon, { key: 'icon', color }),
        h(
          'span',
          { key: 'label', style: { overflow: 'hidden', textOverflow: 'ellipsis' } },
          `${t('brand')} · ${t(`state.${view.key}`)}`,
        ),
        view.tone === 'idle'
          ? null
          : h('span', {
              key: 'dot',
              'aria-hidden': true,
              style: { width: '5px', height: '5px', borderRadius: '50%', background: color, flex: '0 0 auto' },
            }),
      )
    }

    function Indicator({ store, t, rtlOf, act }) {
      const snapshot = useStore(store)
      const rtl = rtlOf()
      const view = classify(snapshot.status, snapshot.failures)
      const stateText = `${t('brand')} · ${t(`state.${view.key}`)}`
      const playingAt = snapshot.status?.sounds?.playing?.startedAt ?? null
      // The stop glyph sits outside the pill's flow, so showing/hiding it never
      // reflows the dock. It stays a moment after the cue ends so a short chime
      // does not make it flash.
      const [showStop, setShowStop] = React.useState(false)
      // Pressing stop hides the control at once; otherwise it lingers 1.5 s so a
      // short chime does not make it flash.
      const [stoppedByUser, setStoppedByUser] = React.useState(false)
      React.useEffect(() => {
        if (playingAt !== null) {
          setStoppedByUser(false)
          setShowStop(true)
          return undefined
        }
        if (stoppedByUser) {
          setShowStop(false)
          return undefined
        }
        const timer = globalThis.setTimeout(() => setShowStop(false), 1_500)
        return () => globalThis.clearTimeout(timer)
      }, [playingAt, stoppedByUser])
      return h(
        React.Fragment,
        null,
        stylesheet === null ? h('style', { key: 'css' }, CSS) : null,
        h(
          'span',
          {
            className: 'dsa-pill dsa-root',
            'data-dsa-anchor': 'stay-awake',
            'data-expanded': snapshot.open === true ? 'true' : 'false',
            dir: rtl ? 'rtl' : 'ltr',
            title: stateText,
            'aria-label': stateText,
            onClick: () => store.toggle(),
          },
          h(
            'button',
            {
              type: 'button',
              className: 'dsa-pill-main',
              title: stateText,
              'aria-label': stateText,
              'aria-expanded': snapshot.open === true,
              'aria-haspopup': 'dialog',
              onClick: (event) => {
                event.stopPropagation()
                store.toggle()
              },
            },
            h(Moon, { key: 'icon', color: toneColor(view.tone) }),
            h('span', { key: 'label', className: 'dsa-label' }, stateText),
          ),
          view.tone === 'idle'
            ? null
            : h('span', {
                key: 'dot',
                className: 'dsa-dot',
                'aria-hidden': true,
                style: { background: toneColor(view.tone) },
              }),
          // The slot is always rendered, so showing/hiding the stop control
          // never changes the pill width (it used to reflow the dock row).
          h(
            'span',
            { className: 'dsa-pill-slot', 'aria-hidden': showStop ? undefined : 'true' },
            showStop
              ? h('button', {
                  type: 'button',
                  className: 'dsa-pill-stop dsa-tip',
                  'data-tip': t('sounds.stop'),
                  title: t('sounds.stop'),
                  'aria-label': t('sounds.stop'),
                  onClick: (event) => {
                    event.stopPropagation()
                    setStoppedByUser(true)
                    setShowStop(false)
                    act({ action: 'stop-sound' })
                  },
                }, h(StopIcon))
              : null,
          ),
        ),
      )
    }

    function Panel({ store, t, act, rtlOf, followOption, languageLabel, currencyLabel }) {
      const snapshot = useStore(store)
      const rtl = rtlOf()
      const open = snapshot.open === true
      const panelRef = React.useRef(null)
      // Support view: which donation channel tab is selected and which QR images
      // failed to load. Both live for the panel's lifetime, not the status poll.
      const [channelIndex, setChannelIndex] = React.useState(0)
      const [qrAttempt, setQrAttempt] = React.useState({})
      // Enlarged QR preview lives inside the app; nothing navigates to a browser
      // unless the user explicitly opens the original.
      const [zoom, setZoom] = React.useState(false)
      // Which way the last view swap went, so enter slides from the inline end
      // and back slides from the inline start.
      const [viewDir, setViewDir] = React.useState('forward')
      // Custom cue management: one hidden file input per kind, plus direct
      // status updates so a selection/stop is visible without waiting a poll.
      const fileInputs = React.useRef({})
      // The test button previews through an <audio> element so pause/resume is
      // real browser playback; OS-level SIGSTOP made afplay stutter.
      const previewRef = React.useRef(new Map())
      const [preview, setPreview] = React.useState(null) // { kind, paused }
      React.useEffect(() => () => {
        for (const audio of previewRef.current.values()) {
          try { audio.pause() } catch { /* ignore */ }
        }
        previewRef.current.clear()
      }, [])
      const applyStatus = (value) => {
        if (value !== null && typeof value === 'object') store.set({ status: value, failures: 0 })
      }
      // Status poll may be up to 3 s away; after a cue starts/stops the popover
      // needs the fresh "playing" snapshot immediately.
      const refreshNow = () => {
        globalThis.fetch(ROUTE, { credentials: 'same-origin', headers: { accept: 'application/json' } })
          .then((response) => (response.ok ? response.json() : null))
          .then((value) => { if (value !== null) applyStatus(value) })
          .catch(() => {})
      }
      const refreshSoon = () => {
        globalThis.setTimeout(refreshNow, 250)
        globalThis.setTimeout(refreshNow, 900)
        globalThis.setTimeout(refreshNow, 1800)
      }
      const audition = (kind, name = '') => {
        const hostFallback = () => {
          act({ action: 'test-sound', kind }).then(refreshSoon)
        }
        try {
          let audio = previewRef.current.get(kind)
          if (audio === undefined) {
            audio = new globalThis.Audio(`${ROUTE}?view=cue&kind=${encodeURIComponent(kind)}&v=${encodeURIComponent(name)}`)
            audio.preload = 'auto'
            audio.addEventListener('ended', () => setPreview((current) => (current?.kind === kind ? null : current)))
            audio.addEventListener('pause', () => setPreview((current) => (current?.kind === kind ? { kind, paused: true } : current)))
            audio.addEventListener('play', () => setPreview({ kind, paused: false }))
            audio.addEventListener('error', () => {
              previewRef.current.delete(kind)
              setPreview((current) => (current?.kind === kind ? null : current))
              hostFallback()
            })
            previewRef.current.set(kind, audio)
          }
          if (preview !== null && preview.kind !== kind) {
            const other = previewRef.current.get(preview.kind)
            try { other?.pause?.() } catch { /* ignore */ }
          }
          if (audio.paused) {
            if (audio.ended === true) audio.currentTime = 0
            const started = audio.play()
            if (started !== undefined && typeof started.catch === 'function') {
              started.catch(() => { previewRef.current.delete(kind); hostFallback() })
            }
            setPreview({ kind, paused: false })
          } else {
            audio.pause()
            setPreview({ kind, paused: true })
          }
        } catch {
          hostFallback()
        }
      }
      const notifyLocal = (key) => {
        store.set({ notice: key })
        globalThis.setTimeout(() => {
          if (store.get().notice === key) store.set({ notice: null })
        }, 2500)
      }
      const postSound = async (body) => {
        const response = await globalThis.fetch(ROUTE, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify(body),
        })
        const value = await response.json().catch(() => null)
        if (!response.ok || value === null) throw new Error('failed')
        applyStatus(value)
        refreshSoon()
        return value
      }
      const uploadCue = (kind, file) => {
        if (file.size > 5 * 1024 * 1024) return notifyLocal('soundTooLarge')
        const ext = (file.name.match(/\.[a-z0-9]+$/i)?.[0] ?? '').toLowerCase()
        if (!['.wav', '.mp3', '.m4a', '.ogg', '.aiff', '.aif', '.flac'].includes(ext)) return notifyLocal('soundBadFormat')
        const reader = new globalThis.FileReader()
        reader.onload = () => {
          const data = String(reader.result ?? '').split(',')[1] ?? ''
          postSound({ action: 'upload-sound', kind, name: file.name, data })
            .then(() => notifyLocal('soundSaved'))
            .catch(() => notifyLocal('soundUploadFailed'))
        }
        reader.onerror = () => notifyLocal('soundUploadFailed')
        reader.readAsDataURL(file)
      }
      const resetCue = (kind) => {
        postSound({ action: 'reset-sound', kind }).then(() => notifyLocal('soundSaved')).catch(() => notifyLocal('soundUploadFailed'))
      }
      const restoreCue = (kind) => {
        postSound({ action: 'restore-sound', kind }).then(() => notifyLocal('soundSaved')).catch(() => notifyLocal('soundUploadFailed'))
      }
      const stopCue = () => {
        postSound({ action: 'stop-sound' }).then(() => notifyLocal('soundStopped')).catch(() => notifyLocal('soundUploadFailed'))
      }

      // Reposition on open, on viewport changes, on composer scroll and when
      // the panel's own size changes (status rows, locale switch, notice).
      useLayoutEffect(() => {
        if (!open) return undefined
        const panel = panelRef.current
        if (panel === null) return undefined
        let frame = 0
        const schedule = () => {
          if (frame !== 0) return
          if (typeof globalThis.requestAnimationFrame === 'function') {
            frame = globalThis.requestAnimationFrame(() => {
              frame = 0
              placePanel(panel)
            })
          } else {
            placePanel(panel)
          }
        }
        placePanel(panel)
        const observer = typeof globalThis.ResizeObserver === 'function' ? new globalThis.ResizeObserver(schedule) : null
        observer?.observe(panel)
        globalThis.window?.addEventListener('resize', schedule)
        globalThis.window?.addEventListener('scroll', schedule, true)
        return () => {
          observer?.disconnect()
          globalThis.window?.removeEventListener('resize', schedule)
          globalThis.window?.removeEventListener('scroll', schedule, true)
          if (frame !== 0 && typeof globalThis.cancelAnimationFrame === 'function') globalThis.cancelAnimationFrame(frame)
        }
      }, [open, snapshot.support, snapshot.sounds])
      useTick(open)
      const status = snapshot.status
      const failures = snapshot.failures
      const view = classify(status, failures)
      const unreachable = status === null || failures >= UNKNOWN_AFTER_FAILURES
      const enabled = status === null ? true : status.enabled !== false
      const allowDisplaySleep = (status === null ? 'system' : status.scope) === 'system'
      const soundOn = status === null ? true : status.sound !== false
      const autoResumeOn = status === null ? true : status.autoResume !== false
      const languageOverride = status !== null && typeof status.language === 'string' && LANGUAGE_IDS.includes(status.language)
        ? status.language
        : null
      const resume = status !== null && status.resume !== null && typeof status.resume === 'object' ? status.resume : null
      const staleHost = status !== null && status.protocol !== PROTOCOL
      const counts = status && status.counts ? status.counts : { agents: 0, maintenance: 0, jobs: 0 }
      const holdLeft = status && typeof status.manualUntil === 'number' && status.manualUntil > Date.now()
        ? status.manualUntil - Date.now()
        : null

      React.useEffect(() => {
        if (!open) return undefined
        const onKey = (event) => {
          if (event.key !== 'Escape') return
          // Escape closes the enlarged preview first, the panel second.
          if (zoom) setZoom(false)
          else store.close()
        }
        const onPointerDown = (event) => {
          const target = event.target
          if (target && typeof target.closest === 'function'
            && (target.closest('.dsa-panel') || target.closest('.dsa-root') || target.closest('.dsa-zoom'))) return
          store.close()
        }
        globalThis.document?.addEventListener('keydown', onKey)
        globalThis.document?.addEventListener('mousedown', onPointerDown, true)
        return () => {
          globalThis.document?.removeEventListener('keydown', onKey)
          globalThis.document?.removeEventListener('mousedown', onPointerDown, true)
        }
      }, [open, store, zoom])

      if (!open) return null

      const resumeHint = resume === null
        ? t('panel.autoResumeHint')
        : resume.state === 'waiting'
          ? t('panel.resumeWaiting')
          : resume.state === 'retrying'
            ? t('panel.resumeRetrying')
            : resume.state === 'failed'
              ? t('panel.resumeFailed')
              : t('panel.autoResumeHint')

      const backend = backendInfo(t, status)
      const rows = [
        [t('detail.sources'), `${t('sources.agents')} ${counts.agents ?? 0} · ${t('sources.maintenance')} ${counts.maintenance ?? 0} · ${t('sources.jobs')} ${counts.jobs ?? 0}`],
        [t('detail.scope'), allowDisplaySleep ? t('scope.system') : t('scope.display')],
        [t('detail.backend'), backend.text, backend.raw],
      ]
      if (status && typeof status.since === 'number' && status.since > 0) {
        rows.push([t('detail.since'), formatDuration(Date.now() - status.since)])
      }
      if (holdLeft !== null) rows.push([t('panel.hold'), `${t('panel.holdLeft')} ${formatDuration(holdLeft)}`])
      const reason = status !== null && !unreachable ? errorInfo(t, status) : null
      if (reason !== null) rows.push([t('detail.error'), reason.text, reason.raw])

      const notice = noticeStatus(t, snapshot)
      // Cost preferences live in the main status payload, so they can be edited
      // here as well as in the cost panel: closing the cost pill must never
      // leave the feature without a way back on.
      const costView = costSetting(store)

      const switchOf = (checked, onClick, label, extraDisabled = false) => h('button', {
        type: 'button',
        className: 'dsa-switch',
        role: 'switch',
        'aria-checked': checked,
        'aria-label': label,
        title: label,
        disabled: unreachable || extraDisabled,
        onClick,
      })

      const soundsMode = snapshot.sounds === true
      if (soundsMode) {
        const admin = status !== null && typeof status === 'object' && status.sounds !== null && typeof status.sounds === 'object'
          ? status.sounds
          : null
        const playing = admin !== null ? (admin.playing ?? null) : null
        const sources = admin !== null && admin.sources !== null && typeof admin.sources === 'object' ? admin.sources : {}
        const rows = [['success', t('panel.testSuccess')], ['error', t('panel.testError')], ['question', t('panel.testQuestion')]]
        return h(
          'div',
          {
            className: `dsa-panel dsa-view dsa-view-${viewDir} dsa-sounds-view`,
            key: 'sounds-view',
            role: 'dialog',
            'aria-label': t('sounds.title'),
            ref: panelRef,
            dir: rtl ? 'rtl' : 'ltr',
          },
          stylesheet === null ? h('style', { key: 'css' }, CSS) : null,
          h(
            'div',
            { className: 'dsa-head', key: 'head' },
            h(
              'span',
              { className: 'dsa-head-label', style: { gap: '6px' } },
              h('button', {
                type: 'button',
                className: 'dsa-icon-link dsa-tip',
                'data-tip': t('support.back'),
                title: t('support.back'),
                'aria-label': t('support.back'),
                onClick: () => {
                  setViewDir('back')
                  store.set({ sounds: false })
                },
              }, h(BackIcon, { rtl })),
              h(SpeakerIcon),
              t('sounds.title'),
            ),
          ),
          h('div', { className: 'dsa-rule', key: 'rule' }),
          admin === null
            ? h('div', { className: 'dsa-note dsa-error', key: 'unsupported' }, t('panel.staleHost'))
            : rows.map(([kind, label]) => {
              const source = sources[kind] ?? { custom: false, name: '' }
              const previewing = preview !== null && preview.kind === kind
              const hostPlaying = !previewing && playing !== null && playing.kind === kind
              const isActive = previewing || hostPlaying
              const isPaused = previewing ? preview.paused : (hostPlaying && playing.paused === true)
              const isPlaying = isActive && !isPaused
              const testLabel = isActive
                ? (isPaused ? t('sounds.play') : t('sounds.pause'))
                : t('panel.testSound')
              return h(
                'div',
                { className: 'dsa-sound-row', key: kind },
                h(
                  'div',
                  { className: 'dsa-sound-info' },
                  h('span', { className: 'dsa-sound-label' }, label),
                  h('span', { className: 'dsa-sound-name', title: source.name },
                    source.custom ? source.name : `${t('sounds.builtin')} · ${source.name}`,
                    isActive
                      ? h('span', { className: 'dsa-playing' }, ` · ${t(isPaused ? 'sounds.paused' : 'sounds.playing')}`)
                      : null),
                ),
                h(
                  'div',
                  { className: 'dsa-sound-actions' },
                  h('button', {
                    type: 'button',
                    className: 'dsa-tab',
                    title: `${t('sounds.choose')} — ${label}`,
                    onClick: () => fileInputs.current?.[kind]?.click?.(),
                  }, t('sounds.choose')),
                  h('button', {
                    type: 'button',
                    className: 'dsa-tab',
                    title: `${testLabel} — ${label}`,
                    onClick: () => audition(kind, source.name),
                  }, testLabel),
                  source.custom
                    ? h('button', {
                        type: 'button',
                        className: 'dsa-tab',
                        title: `${t('sounds.reset')} — ${label}`,
                        onClick: () => resetCue(kind),
                      }, t('sounds.reset'))
                    : source.previous
                      ? h('button', {
                          type: 'button',
                          className: 'dsa-tab',
                          title: source.previous,
                          'data-tip': `${t('sounds.restorePrevious')} — ${source.previous}`,
                          onClick: () => restoreCue(kind),
                        }, t('sounds.restorePrevious'))
                      : null,
                ),
                h('input', {
                  key: `file:${kind}`,
                  type: 'file',
                  accept: 'audio/*,.wav,.mp3,.m4a,.ogg,.aiff,.aif,.flac',
                  style: { display: 'none' },
                  ref: (element) => { fileInputs.current[kind] = element },
                  onChange: (event) => {
                    const file = event.target.files?.[0]
                    event.target.value = ''
                    if (file) uploadCue(kind, file)
                  },
                }),
              )
            }),
          admin === null
            ? null
            : h(
                'div',
                { className: 'dsa-sound-stop-row', key: 'stop' },
                playing !== null
                  ? h('button', {
                      type: 'button',
                      className: 'dsa-sound-stop-btn',
                      title: t('sounds.stop'),
                      onClick: stopCue,
                    }, h(StopIcon), t('sounds.stop'))
                  : null,
              ),
          h(
            'div',
            { className: 'dsa-foot', key: 'foot' },
            h('span', { className: 'dsa-grow' }),
            h('a', {
              className: 'dsa-icon-link dsa-tip',
              href: REPO_URL,
              target: '_blank',
              rel: 'noreferrer noopener',
              title: t('panel.repo'),
              'aria-label': t('panel.repo'),
              'data-tip': t('panel.repo'),
              onClick: (event) => event.stopPropagation(),
            }, h(RepoIcon)),
            status && typeof status.version === 'string'
              ? h('a', {
                  className: 'dsa-version',
                  dir: 'ltr',
                  href: `${NPM_URL}${status.version}`,
                  target: '_blank',
                  rel: 'noreferrer noopener',
                  title: t('panel.npm'),
                  'aria-label': t('panel.npm'),
                  onClick: (event) => event.stopPropagation(),
                }, `v${status.version}`)
              : null,
          ),
        )
      }

      const supportMode = snapshot.support === true
      const channels = Array.isArray(status?.support)
        ? status.support.filter((channel) => channel !== null && typeof channel === 'object'
          && typeof channel.id === 'string' && typeof channel.image === 'string')
        : []
      const channelLabel = (channel) => {
        const key = `support.channel.${channel.id}`
        const translated = t(key)
        return translated !== key ? translated : (typeof channel.label === 'string' && channel.label !== '' ? channel.label : channel.id)
      }

      if (supportMode) {
        const index = Math.min(channelIndex, Math.max(0, channels.length - 1))
        const current = channels[index] ?? null
        // Each channel may list mirrors after its primary image (the primary is
        // the maintainer's own host; mirrors cover a slow or blocked network).
        // A failed load advances to the next URL instead of giving up.
        const sourcesOf = (channel) => [channel.image]
          .concat(Array.isArray(channel.fallbackImages) ? channel.fallbackImages : [])
          .filter((url) => typeof url === 'string' && url.trim() !== '')
        const sources = current === null ? [] : sourcesOf(current)
        const attempt = current === null ? 0 : (qrAttempt[current.id] ?? 0)
        const exhausted = current !== null && attempt >= sources.length
        const source = sources[Math.min(attempt, Math.max(0, sources.length - 1))]
        const panel = h(
          'div',
          {
            className: `dsa-panel dsa-view dsa-view-${viewDir}`,
            key: 'support-view',
            role: 'dialog',
            'aria-label': t('support.title'),
            ref: panelRef,
            dir: rtl ? 'rtl' : 'ltr',
          },
          stylesheet === null ? h('style', { key: 'css' }, CSS) : null,
          h(
            'div',
            { className: 'dsa-head', key: 'head' },
            h(
              'span',
              { className: 'dsa-head-label', style: { gap: '6px' } },
              h('button', {
                type: 'button',
                className: 'dsa-icon-link dsa-tip',
                'data-tip': t('support.back'),
                title: t('support.back'),
                'aria-label': t('support.back'),
                onClick: () => {
                  setViewDir('back')
                  setZoom(false)
                  store.set({ support: false })
                },
              }, h(BackIcon, { rtl })),
              h(HeartIcon),
              t('support.title'),
            ),
          ),
          h('div', { className: 'dsa-rule', key: 'rule' }),
          h('p', { className: 'dsa-support-hint', key: 'hint' }, t('support.hint')),
          channels.length > 1
            ? h(
                'div',
                { className: 'dsa-tabs', key: 'tabs', role: 'tablist' },
                channels.map((channel, i) => h('button', {
                  key: channel.id,
                  type: 'button',
                  role: 'tab',
                  className: 'dsa-tab',
                  'aria-selected': i === index,
                  onClick: () => {
                    setChannelIndex(i)
                    setQrAttempt((previous) => ({ ...previous, [channel.id]: 0 }))
                  },
                }, channelLabel(channel))),
              )
            : null,
          current === null
            ? h('a', {
                key: 'empty',
                className: 'dsa-support-fallback',
                href: REPO_URL,
                target: '_blank',
                rel: 'noreferrer noopener',
              }, t('support.imageFailed'))
            : exhausted
              ? h('a', {
                  key: `fallback:${current.id}`,
                  className: 'dsa-support-fallback',
                  href: current.url ?? current.image,
                  target: '_blank',
                  rel: 'noreferrer noopener',
                }, t('support.imageFailed'))
              : h('button', {
                  key: `qr:${current.id}:${attempt}`,
                  type: 'button',
                  className: 'dsa-qr-wrap',
                  title: t('support.enlarge'),
                  'aria-label': `${channelLabel(current)} — ${t('support.enlarge')}`,
                  onClick: () => setZoom(true),
                }, h('span', { className: 'dsa-qr-box' }, h('img', {
                  className: 'dsa-qr dsa-qr-swap',
                  src: source,
                  alt: channelLabel(current),
                  loading: 'lazy',
                  decoding: 'async',
                  referrerPolicy: 'no-referrer',
                  onError: () => setQrAttempt((previous) => ({ ...previous, [current.id]: (previous[current.id] ?? 0) + 1 })),
                }))),
          h(
            'div',
            { className: 'dsa-foot', key: 'foot' },
            h('span', { className: 'dsa-grow' }),
            h('a', {
              className: 'dsa-icon-link dsa-tip',
              href: REPO_URL,
              target: '_blank',
              rel: 'noreferrer noopener',
              title: t('panel.repo'),
              'aria-label': t('panel.repo'),
              'data-tip': t('panel.repo'),
              onClick: (event) => event.stopPropagation(),
            }, h(RepoIcon)),
            status && typeof status.version === 'string'
              ? h('a', {
                  className: 'dsa-version',
                  dir: 'ltr',
                  href: `${NPM_URL}${status.version}`,
                  target: '_blank',
                  rel: 'noreferrer noopener',
                  title: t('panel.npm'),
                  'aria-label': t('panel.npm'),
                  onClick: (event) => event.stopPropagation(),
                }, `v${status.version}`)
              : null,
          ),
        )
        const layer = zoom && current !== null
          ? h(
              'div',
              {
                className: 'dsa-zoom',
                role: 'dialog',
                'aria-modal': 'true',
                'aria-label': `${channelLabel(current)} — ${t('support.enlarge')}`,
                onClick: () => setZoom(false),
              },
              h('img', {
                className: 'dsa-zoom-img',
                src: source,
                alt: channelLabel(current),
                referrerPolicy: 'no-referrer',
                onClick: (event) => event.stopPropagation(),
              }),
              h(
                'div',
                { className: 'dsa-zoom-bar', onClick: (event) => event.stopPropagation() },
                h('button', {
                  type: 'button',
                  className: 'dsa-zoom-btn',
                  onClick: () => setZoom(false),
                }, t('support.close')),
                h('a', {
                  className: 'dsa-zoom-btn',
                  href: current.url ?? current.image,
                  target: '_blank',
                  rel: 'noreferrer noopener',
                }, t('support.openOriginal')),
              ),
            )
          : null
        return h(React.Fragment, null, panel, layer)
      }

      return h(
        'div',
        {
          className: `dsa-panel dsa-view dsa-view-${viewDir}`,
          key: 'settings-view',
          role: 'dialog',
          'aria-label': t('brand'),
          ref: panelRef,
          dir: rtl ? 'rtl' : 'ltr',
        },
        stylesheet === null ? h('style', { key: 'css' }, CSS) : null,
        h(
          'div',
          { className: 'dsa-head', key: 'head' },
          h(
            'span',
            { className: 'dsa-head-label' },
            h(Moon, { key: 'icon', color: toneColor(view.tone) }),
            t('brand'),
          ),
          h('span', { className: 'dsa-head-value' }, h('span', { className: 'dsa-state', dir: 'auto' }, t(`state.${view.key}`))),
        ),
        h('div', { className: 'dsa-rule', key: 'rule' }),
        staleHost || snapshot.notice === 'stale'
          ? h('div', { className: 'dsa-note dsa-error', key: 'stale' }, t('panel.staleHost'))
          : null,
        unreachable
          ? h('div', { className: 'dsa-note dsa-error', key: 'unreachable' }, t('hint.unreachable'))
          : h(
              'dl',
              { className: 'dsa-grid', key: 'grid' },
              rows.flatMap(([key, value, tip], index) => [
                h('dt', { key: `k${index}`, className: 'dsa-key' }, key),
                h('dd', { key: `v${index}`, className: 'dsa-val', title: tip ?? value, dir: 'auto' }, value),
              ]),
            ),
        h(
          'div',
          { className: 'dsa-section', key: 'switches' },
          h(
            'div',
            { className: 'dsa-row' },
            h('span', { className: 'dsa-grow' }, t('panel.enabled')),
            switchOf(enabled, () => act({ action: 'set-enabled', enabled: !enabled }), t('panel.enabled')),
          ),
          h(
            'div',
            { className: 'dsa-row' },
            h('span', { className: 'dsa-grow' },
              h('div', null, t('panel.allowDisplaySleep')),
              h('div', { className: 'dsa-sub' }, t('panel.allowDisplaySleepHint')),
            ),
            switchOf(allowDisplaySleep, () => act({ action: 'set-scope', scope: allowDisplaySleep ? 'display' : 'system' }), t('panel.allowDisplaySleep')),
          ),
          h(
            'div',
            { className: 'dsa-row' },
            h('span', { className: 'dsa-grow' }, t('panel.sound')),
            h(
              'span',
              {
                className: 'dsa-choices',
                role: 'group',
                'aria-label': t('panel.testSound'),
                title: t('panel.testSound'),
              },
              [['success', 'panel.testSuccess'], ['error', 'panel.testError'], ['question', 'panel.testQuestion']]
                .map(([kind, key]) => h('button', {
                  key: kind,
                  type: 'button',
                  className: 'dsa-choice',
                  disabled: unreachable || staleHost,
                  title: `${t('panel.testSound')} · ${t(key)}`,
                  onClick: () => audition(kind),
                }, t(key))),
            ),
            switchOf(soundOn, () => act({ action: 'set-sound', enabled: !soundOn }), t('panel.sound')),
          ),
          h(
            'div',
            { className: 'dsa-row' },
            h('span', { className: 'dsa-grow' }, t('sounds.title')),
            h('button', {
              type: 'button',
              className: 'dsa-tab',
              title: t('sounds.title'),
              disabled: unreachable || staleHost || status?.sounds?.customAllowed !== true,
              onClick: () => {
                setViewDir('forward')
                store.set({ support: false, sounds: true })
              },
            }, t('sounds.manage')),
          ),
          h(
            'div',
            { className: 'dsa-row' },
            h('span', { className: 'dsa-grow' },
              h('div', null, t('panel.autoResume')),
              h('div', { className: 'dsa-sub' }, resumeHint),
            ),
            switchOf(autoResumeOn, () => act({ action: 'set-auto-resume', enabled: !autoResumeOn }), t('panel.autoResume'), staleHost),
          ),
          h(
            'div',
            { className: 'dsa-row' },
            h('span', { className: 'dsa-grow' },
              h('div', null, t('cost.enabled')),
              h('div', { className: 'dsa-sub' }, enabled ? t('cost.panelHint') : t('cost.masterHint')),
            ),
            switchOf(costView.enabled, () => act({ action: 'set-cost-enabled', enabled: !costView.enabled }), t('cost.enabled'), !enabled),
          ),
          // Both preference rows stay mounted while "Cost statistics" is off:
          // unmounting them changed the fit-content panel height on every
          // toggle, which made the card visibly jump. They are merely disabled.
          h(React.Fragment, { key: 'cost-preferences' },
            h(
              'div',
              { className: 'dsa-row' },
              h('span', { className: 'dsa-grow' }, t('cost.currency')),
              h(
                'select',
                {
                  className: 'dsa-select',
                  value: costView.currency,
                  disabled: unreachable || staleHost || !costView.enabled,
                  'aria-label': t('cost.currency'),
                  title: t('cost.currency'),
                  onChange: (event) => act({ action: 'set-currency', currency: event.target.value }),
                },
                COST_CURRENCY_CODES.map((code) => h('option', { key: code, value: code }, currencyLabel(code))),
              ),
            ),
            h(
              'div',
              { className: 'dsa-row' },
              h('span', { className: 'dsa-grow' }, t('cost.subagents')),
              h(
                'select',
                {
                  className: 'dsa-select',
                  value: costView.subagents,
                  disabled: unreachable || staleHost || !costView.enabled,
                  'aria-label': t('cost.subagents'),
                  title: t('cost.subagents'),
                  onChange: (event) => act({ action: 'set-cost-subagents', mode: event.target.value }),
                },
                [['aggregate', t('cost.aggregate')], ['self-only', t('cost.selfOnly')]]
                  .map(([mode, label]) => h('option', { key: mode, value: mode }, label)),
              ),
            )),
          h(
            'div',
            { className: 'dsa-row' },
            h('span', { className: 'dsa-grow dsa-row-label' }, h(LanguageIcon), t('panel.language')),
            h(
              'select',
              {
                className: 'dsa-select',
                value: languageOverride ?? '',
                disabled: unreachable || staleHost,
                'aria-label': t('panel.language'),
                title: t('panel.language'),
                onChange: (event) => {
                  const next = event.target.value
                  act({ action: 'set-language', language: next === '' ? null : next })
                },
              },
              h('option', { value: '' }, followOption()),
              LANGUAGE_IDS.map((id) => h('option', { key: id, value: id }, languageLabel(id))),
            ),
          ),
        ),
        h(
          'div',
          { className: 'dsa-section', key: 'hold' },
          h('div', { className: 'dsa-sub' }, t('panel.hold')),
          h(
            'div',
            { className: 'dsa-actions' },
            h('button', {
              type: 'button', className: 'dsa-button',
              disabled: unreachable || !enabled,
              title: enabled ? undefined : t('panel.holdDisabled'),
              onClick: () => act({ action: 'hold', minutes: 30 }),
            }, t('panel.hold30')),
            h('button', {
              type: 'button', className: 'dsa-button',
              disabled: unreachable || !enabled,
              title: enabled ? undefined : t('panel.holdDisabled'),
              onClick: () => act({ action: 'hold', minutes: 120 }),
            }, t('panel.hold120')),
            holdLeft === null ? null : h('button', {
              type: 'button', className: 'dsa-button',
              disabled: unreachable,
              onClick: () => act({ action: 'cancel-hold' }),
            }, t('panel.holdCancel')),
          ),
        ),
        h(
          'div',
          { className: 'dsa-foot', key: 'foot' },
          h('span', {
            className: 'dsa-grow dsa-status',
            title: notice === null ? t('panel.advanced') : notice.text,
          },
          h('span', {
            // Always in flow: it is the widest row in most panels, so keeping
            // it mounted is what keeps the fit-content width steady.
            className: 'dsa-status-hint',
            dir: 'auto',
            'data-hidden': notice === null ? undefined : 'true',
          }, t('panel.advanced')),
          h('span', {
            className: `dsa-status-note${notice === null ? '' : notice.tone === 'error' ? ' dsa-error' : ' dsa-ok'}`,
            dir: 'auto',
            'data-visible': notice === null ? 'false' : 'true',
            role: 'status',
            'aria-live': 'polite',
          }, notice === null ? '' : notice.text)),
          staleHost
            ? null
            : h('button', {
                type: 'button',
                className: 'dsa-icon-link dsa-tip',
                'data-tip': t('support.open'),
                title: t('support.open'),
                'aria-label': t('support.open'),
                onClick: (event) => {
                  event.stopPropagation()
                  setViewDir('forward')
                  setChannelIndex(0)
                  store.set({ support: true, sounds: false })
                },
              }, h(HeartIcon)),
          h('a', {
            className: 'dsa-icon-link dsa-tip',
            href: REPO_URL,
            target: '_blank',
            rel: 'noreferrer noopener',
            title: t('panel.repo'),
            'aria-label': t('panel.repo'),
            'data-tip': t('panel.repo'),
            onClick: (event) => event.stopPropagation(),
          }, h(RepoIcon, null)),
          status && typeof status.version === 'string'
            ? h('a', {
                className: 'dsa-version dsa-tip',
                dir: 'ltr',
                'data-tip': t('panel.npm'),
                href: `${NPM_URL}${status.version}`,
                target: '_blank',
                rel: 'noreferrer noopener',
                title: t('panel.npm'),
                'aria-label': t('panel.npm'),
                onClick: (event) => event.stopPropagation(),
              }, `v${status.version}`)
            : null,
        ),
      )
    }


    // ---- cost statistics UI -------------------------------------------------
    const COST_KEY = 'stayAwakeCost'
    const COST_CURRENCY_CODES = ['CNY', 'TWD', 'HKD', 'USD', 'EUR', 'GBP', 'JPY', 'KRW', 'INR', 'IDR', 'THB', 'VND', 'RUB', 'TRY', 'PLN', 'SAR', 'AED', 'BRL']
    const COST_SYMBOLS = {
      CNY: '\u00a5', TWD: 'NT$', HKD: 'HK$', USD: '$', EUR: '\u20ac', GBP: '\u00a3',
      JPY: '\u00a5', KRW: '\u20a9', INR: '\u20b9', IDR: 'Rp', THB: '\u0e3f', VND: '\u20ab',
      RUB: '\u20bd', TRY: '\u20ba', PLN: 'z\u0142', SAR: 'SR', AED: '\u062f.\u0625', BRL: 'R$',
    }
    // Display currency defaults per shipped UI language (see lib/cost/currencies.js).
    const COST_LANGUAGE_CURRENCY = {
      zh: 'CNY', 'zh-Hant': 'TWD', en: 'USD', ar: 'SAR', de: 'EUR', es: 'EUR', fr: 'EUR',
      hi: 'INR', id: 'IDR', it: 'EUR', ja: 'JPY', ko: 'KRW', nl: 'EUR', pl: 'PLN',
      pt: 'EUR', ru: 'RUB', th: 'THB', tr: 'TRY', vi: 'VND',
    }
    // Set by costSetting() on every render: CNY/USD come straight from the wire,
    // other currencies are converted with the latest public FX rates and shown
    // with a leading "≈".
    let activeDisplayFx = null

    function formatCost(value, currency, decimals = 4) {
      const symbol = COST_SYMBOLS[currency] ?? ''
      if (typeof value !== 'number' || !Number.isFinite(value)) return '\u2014'
      const digits = Math.max(0, Math.min(8, Number.isFinite(decimals) ? Math.round(decimals) : 4))
      if (value > 0 && value < 10 ** -digits / 2) return `<${symbol}${(10 ** -digits).toFixed(digits)}`
      return `${symbol}${value.toFixed(digits)}`
    }

    function displayFx(currency) {
      if (activeDisplayFx === null || activeDisplayFx.currency !== currency) return null
      if (currency === 'CNY' || currency === 'USD') return null
      const rate = activeDisplayFx.rates?.[currency]
      const usdPerCny = activeDisplayFx.usdPerCny
      if (!Number.isFinite(rate) || rate <= 0 || !Number.isFinite(usdPerCny)) return null
      return { rate, usdPerCny }
    }

    function approximateCurrency(currency) {
      return displayFx(currency) !== null
    }

    function costValue(row, currency) {
      if (row === null || row === undefined) return null
      if (currency === 'CNY' || currency === 'USD') {
        const value = row[currency === 'USD' ? 'usd' : 'cny']
        return typeof value === 'number' && Number.isFinite(value) ? value : null
      }
      const fx = displayFx(currency)
      if (fx === null) return null
      if (typeof row.cny === 'number' && Number.isFinite(row.cny)) return (row.cny * fx.usdPerCny) / fx.rate
      if (typeof row.usd === 'number' && Number.isFinite(row.usd)) return row.usd / fx.rate
      return null
    }

    function costText(value, currency, decimals) {
      if (typeof value !== 'number' || !Number.isFinite(value)) return '\u2014'
      return `${approximateCurrency(currency) ? '\u2248' : ''}${formatCost(value, currency, decimals)}`
    }

    function costAmountText(row, currency, decimals) {
      return costText(costValue(row, currency), currency, decimals)
    }

    function costNumberText(value, currency, decimals) {
      return costText(value, currency, decimals)
    }

    /** Token-bucket costs for the selected display currency. */
    function costPartsFor(summary, currency) {
      const parts = summary?.bucketCost
      if (parts === null || parts === undefined) return null
      if (currency === 'CNY') return parts.cny ?? null
      if (currency === 'USD') return parts.usd ?? null
      const cny = parts.cny
      const fx = displayFx(currency)
      if (cny === null || cny === undefined || fx === null) return null
      return {
        miss: (cny.miss * fx.usdPerCny) / fx.rate,
        hit: (cny.hit * fx.usdPerCny) / fx.rate,
        write: (cny.write * fx.usdPerCny) / fx.rate,
        out: (cny.out * fx.usdPerCny) / fx.rate,
      }
    }

    /** Per-turn cost composition: the four token buckets and peak/off-peak. */
    function costCompositionRows(t, summary, currency, decimals, includePeriod = true) {
      const rows = []
      const parts = costPartsFor(summary, currency)
      if (parts !== null && parts !== undefined) {
        rows.push([t('cost.inputMiss'), costNumberText(parts.miss, currency, decimals)])
        rows.push([t('cost.inputHit'), costNumberText(parts.hit, currency, decimals)])
        rows.push([t('cost.cacheWrite'), costNumberText(parts.write, currency, decimals)])
        rows.push([t('cost.output'), costNumberText(parts.out, currency, decimals)])
      }
      if (includePeriod && summary?.peak !== undefined) rows.push([t('cost.peak'), `${costAmountText(summary.peak, currency, decimals)} / ${summary.peak.requests ?? 0}`])
      if (includePeriod && summary?.offpeak !== undefined) rows.push([t('cost.offpeak'), `${costAmountText(summary.offpeak, currency, decimals)} / ${summary.offpeak.requests ?? 0}`])
      return rows
    }

    function turnCostRows(t, summary, currency, decimals) {
      const total = `${summary?.converted?.[currency.toLowerCase()] === true ? '\u2248' : ''}${costAmountText(summary?.cost ?? summary, currency, decimals)}`
      const rows = [[t('cost.turnTotal'), total], ...costCompositionRows(t, summary, currency, decimals)]
      rows.push([t('cost.self'), costAmountText(summary?.selfCost, currency, decimals)])
      if (summary?.subCost !== undefined) rows.push([t('cost.sub'), costAmountText(summary.subCost, currency, decimals)])
      if (summary?.unpriced > 0) rows.push([t('cost.unpriced'), String(summary.unpriced)])
      return rows
    }

    function turnSummaryFor(view, turn) {
      if (view === null || view === undefined) return null
      const full = Array.isArray(view.turns) ? view.turns.find((entry) => entry.turn === turn) : null
      if (full !== undefined && full !== null) return full
      const compact = view.costByTurn?.[turn]
      if (compact === undefined || compact === null) return null
      return {
        ...compact,
        selfCost: compact.self ?? compact.selfCost ?? { cny: 0, usd: 0 },
        subCost: compact.sub ?? compact.subCost ?? { cny: 0, usd: 0 },
      }
    }

    function costSetting(store) {
      const status = store.get().status
      const cost = status !== null && typeof status === 'object' ? status.cost : null
      const prefEnabled = cost === null ? true : cost.enabled !== false
      // The stay-awake master switch hides every feature UI, cost statistics
      // included; the cost preference itself is kept so turning the master back
      // on restores the previous choice.
      const masterEnabled = status === null || typeof status !== 'object' ? true : status.enabled !== false
      const currency = COST_CURRENCY_CODES.includes(cost?.currency) ? cost.currency : 'CNY'
      const info = cost !== null && cost.status !== null && typeof cost.status === 'object' ? cost.status : null
      const fx = info !== null && info.fx !== null && typeof info.fx === 'object' ? info.fx : null
      activeDisplayFx = {
        currency,
        usdPerCny: Number.isFinite(fx?.usdPerCny) ? fx.usdPerCny : null,
        rates: fx?.rates !== null && typeof fx?.rates === 'object' ? fx.rates : null,
      }
      return {
        status,
        enabled: prefEnabled,
        active: masterEnabled && prefEnabled,
        currency,
        currencyExplicit: cost?.currencyExplicit === true,
        fx,
        decimals: cost !== null && Number.isFinite(cost.decimals) ? cost.decimals : 4,
        subagents: cost !== null && cost.subagents === 'self-only' ? 'self-only' : 'aggregate',
        noticeShown: cost !== null && cost.noticeShown === true,
        info,
      }
    }

    const COST_ANCHOR = '--dsh-dsc-anchor'
    // The CSS-anchor path is kept for a later, visually verified rollout. In the
    // current Electron runtime the panel rendered at its static position (i.e. it
    // never appeared), so the shipped behaviour is the JS fallback, calibrated to
    // the same host geometry (12px margin, 4px gap on both sides).
    const COST_ANCHOR_ENABLED = false
    function costAnchorSupported() {
      if (!COST_ANCHOR_ENABLED) return false
      try {
        return typeof globalThis.CSS?.supports === 'function'
          && globalThis.CSS.supports('position-anchor', COST_ANCHOR)
          && globalThis.CSS.supports('anchor-name', COST_ANCHOR)
          && globalThis.document?.documentElement?.dir !== 'rtl'
      } catch {
        return false
      }
    }
    /** The open trigger becomes the anchor; only one cost card is open at a time. */
    function markCostAnchor(element) {
      if (!costAnchorSupported() || element === null || element === undefined) return
      try {
        element.style?.setProperty('anchor-name', COST_ANCHOR)
      } catch {
        // styling is cosmetic
      }
    }

    /** Raw trigger rect for dialogs: top/bottom describe the trigger, not the tooltip. */
    function costTriggerRect(event) {
      const rect = event.currentTarget.getBoundingClientRect()
      return { left: rect.left, top: rect.top, bottom: rect.bottom }
    }

    /** Vertical anchor shared with the host usage control, when it is visible. */
    function costDockRect(base) {
      try {
        const host = globalThis.document?.querySelector?.('[data-composer-stat="usage"]')
        if (host === null || host === undefined || typeof host.getBoundingClientRect !== 'function') return base
        const rect = host.getBoundingClientRect()
        if (!(rect.width > 0 || rect.height > 0)) return base
        return { left: base.left, top: rect.top, bottom: rect.bottom }
      } catch {
        return base
      }
    }

    function costTipRect(event) {
      const rect = event.currentTarget.getBoundingClientRect()
      const viewportWidth = globalThis.innerWidth ?? 1024
      const viewportHeight = globalThis.innerHeight ?? 800
      const width = Math.min(240, Math.max(120, viewportWidth - 24))
      const left = Math.min(Math.max(12, rect.left), Math.max(12, viewportWidth - width - 12))
      // Same distance convention as the click card: 4px below, 8px above.
      const above = viewportHeight - rect.bottom < 230
      return { left, top: above ? rect.top - 4 : rect.bottom + 4, above, width }
    }

    /**
     * Fallback geometry when CSS anchor positioning is unavailable (or in RTL).
     * Numbers mirror the host statistics dialogs: 12px viewport margin, 4px gap
     * below, 8px gap when flipped above, left edge aligned to the trigger.
     */
    function costPanelStyle(rect) {
      const viewportWidth = globalThis.innerWidth ?? 1024
      const viewportHeight = globalThis.innerHeight ?? 800
      const margin = 12
      const width = Math.min(360, Math.max(180, viewportWidth - margin * 2))
      const left = Math.min(Math.max(margin, rect.left), Math.max(margin, viewportWidth - width - margin))
      const spaceBelow = viewportHeight - rect.bottom - 4 - margin
      const spaceAbove = rect.top - 4 - margin
      if (spaceBelow >= 260 || spaceBelow >= spaceAbove) {
        return {
          left,
          top: Math.max(margin, Math.min(rect.bottom + 4, viewportHeight - 120)),
          width,
          maxHeight: Math.max(120, Math.min(560, spaceBelow)),
        }
      }
      return {
        left,
        bottom: Math.max(margin, viewportHeight - (rect.top - 4)),
        width,
        maxHeight: Math.max(120, Math.min(560, spaceAbove)),
      }
    }

    const COST_TIP_CLOSE_DELAY = 160
    /**
     * Hover cards are interactive: the pointer may move from the amount into
     * the card (and back) without the card disappearing. The short grace
     * period covers the 4px visual gap; the card's ::before hit area bridges
     * that gap while the pointer travels.
     */
    function useCostTipHover() {
      const [tip, setTip] = React.useState(null)
      const closeTimer = React.useRef(null)
      const cancel = React.useCallback(() => {
        if (closeTimer.current !== null) {
          globalThis.clearTimeout(closeTimer.current)
          closeTimer.current = null
        }
      }, [])
      const show = React.useCallback((event) => {
        cancel()
        setTip(costTipRect(event))
      }, [cancel])
      const scheduleClose = React.useCallback(() => {
        cancel()
        closeTimer.current = globalThis.setTimeout(() => {
          closeTimer.current = null
          setTip(null)
        }, COST_TIP_CLOSE_DELAY)
      }, [cancel])
      React.useEffect(() => cancel, [cancel])
      return { tip, show, scheduleClose, cancel }
    }

    function CostTip({ rows, rect, t, onMouseEnter, onMouseLeave }) {
      if (rows.length === 0) return null
      const anchored = costAnchorSupported()
      return inPortal(h('div', {
        className: anchored ? 'dsc-tip dsc-anchored' : 'dsc-tip',
        dir: 'auto',
        style: anchored ? undefined : { left: rect.left, top: rect.top, transform: rect.above ? 'translateY(-100%)' : 'none' },
        role: 'tooltip',
        'data-side': rect.above ? 'above' : 'below',
        onMouseEnter,
        onMouseLeave,
      }, rows.map((row, index) => h('div', { key: `${index}`, className: 'dsc-tip-row' },
        h('span', null, row[0]),
        h('strong', null, row[1])))))
    }

    function CostAttempt({ attempt, currency, decimals, t }) {
      const line = attempt.unit !== null
        ? `${attempt.tokens?.miss ?? 0} \u00d7 ${attempt.unit.inputMiss} / M, ${attempt.tokens?.hit ?? 0} \u00d7 ${attempt.unit.inputHit} / M, ${attempt.tokens?.out ?? 0} \u00d7 ${attempt.unit.output} / M`
        : t('cost.unpricedItem')
      return h('div', { className: 'dsc-attempt' },
        h('div', { className: 'dsc-attempt-main' }, `${attempt.provider ?? '?'}/${attempt.model ?? '?'} \u00b7 ${attempt.period ?? 'flat'}`),
        h('div', null, attempt.priced ? costAmountText(attempt.cost, currency, decimals) : '\u2014'),
        h('div', { className: 'dsc-attempt-sub' }, line))
    }

    function CostDetails({ turn, sessionId, view, t, currency, decimals, onClose, rect, anchorElement }) {
      const panelRef = React.useRef(null)
      const [detail, setDetail] = React.useState(null)
      const [error, setError] = React.useState(false)
      React.useEffect(() => {
        let cancelled = false
        const query = new globalThis.URLSearchParams({ view: 'detail', sessionId: String(sessionId), turn: String(turn) })
        globalThis.fetch(`${ROUTE}?${query.toString()}`, { credentials: 'same-origin', headers: { accept: 'application/json' } })
          .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
          .then((value) => { if (!cancelled) setDetail(value) })
          .catch(() => { if (!cancelled) setError(true) })
        return () => { cancelled = true }
      }, [turn, sessionId])
      React.useEffect(() => {
        const onKey = (event) => { if (event.key === 'Escape') onClose() }
        const onPointer = (event) => {
          const target = event.target
          // The trigger toggles the card in its own click handler; closing here
          // first made a second click flash the card closed and open again.
          if (target !== null && typeof target.closest === 'function' && target.closest('[data-dsc-trigger]') === anchorElement) return
          if (panelRef.current !== null && !panelRef.current.contains(target)) onClose()
        }
        globalThis.document?.addEventListener('keydown', onKey)
        globalThis.document?.addEventListener('pointerdown', onPointer, true)
        return () => {
          globalThis.document?.removeEventListener('keydown', onKey)
          globalThis.document?.removeEventListener('pointerdown', onPointer, true)
        }
      }, [onClose, anchorElement])
      const summary = turnSummaryFor(view, turn)
      const groups = Array.isArray(detail?.groups) ? detail.groups : []
      const rules = detail?.rules ?? null
      const anchored = costAnchorSupported()
      const style = anchored ? undefined : costPanelStyle(rect)
      const tokenRows = summary?.tokens === undefined
        ? null
        : h('div', { className: 'dsc-section' },
          h('div', { className: 'dsc-section-title' }, t('cost.tokens')),
          h('div', { className: 'dsc-tip-row' }, h('span', null, t('cost.inputMiss')), h('span', null, `${summary.tokens.miss}`)),
          h('div', { className: 'dsc-tip-row' }, h('span', null, t('cost.inputHit')), h('span', null, `${summary.tokens.hit}`)),
          h('div', { className: 'dsc-tip-row' }, h('span', null, t('cost.cacheWrite')), h('span', null, `${summary.tokens.write}`)),
          h('div', { className: 'dsc-tip-row' }, h('span', null, t('cost.output')), h('span', null, `${summary.tokens.out}`)))
      const groupNodes = groups.length === 0
        ? [h('div', { key: 'loading', className: 'dsc-muted' }, error ? t('cost.detailFailed') : t('cost.detailLoading'))]
        : groups.map((group, groupIndex) => h('div', { key: `g${groupIndex}`, className: 'dsc-section' },
          h('div', { className: 'dsc-section-title' }, group.role === 'self' ? t('cost.self') : (group.sessionName ?? group.sessionId)),
          (group.attempts ?? []).map((attempt, index) => h(CostAttempt, { key: `a${index}`, attempt, currency, decimals, t }))))
      return inPortal(h('div', { ref: panelRef, className: anchored ? 'dsc-panel dsc-anchored' : 'dsc-panel', style, role: 'dialog', 'aria-label': t('cost.turnDetail') },
        h('div', { className: 'dsc-title' },
          h('span', null, `${t('cost.turn')} ${turn}`),
          h('button', { type: 'button', className: 'dsc-close', onClick: onClose, 'aria-label': t('cost.close') }, '\u00d7')),
        h('div', { className: 'dsc-row dsc-tip-row' }, h('span', null, t('cost.total')), h('strong', null, costAmountText(summary?.cost ?? summary, currency, decimals))),
        h('div', { className: 'dsc-row dsc-tip-row' }, h('span', null, t('cost.self')), h('strong', null, costAmountText(summary?.selfCost, currency, decimals))),
        h('div', { className: 'dsc-row dsc-tip-row' }, h('span', null, t('cost.sub')), h('strong', null, costAmountText(summary?.subCost, currency, decimals))),
        (() => {
          const composition = costCompositionRows(t, summary, currency, decimals)
          return composition.length === 0 ? null : h('div', { className: 'dsc-section' },
            h('div', { className: 'dsc-section-title' }, t('cost.breakdown')),
            composition.map((row, index) => h('div', { key: `c${index}`, className: 'dsc-tip-row' },
              h('span', null, row[0]), h('span', null, row[1]))))
        })(),
        tokenRows,
        h('hr', { className: 'dsc-rule' }),
        groupNodes,
        rules !== null
          ? h('div', { className: 'dsc-section' },
            h('div', { className: 'dsc-section-title' }, t('cost.rules')),
            h('div', { className: 'dsc-muted' }, `${t('cost.workday')}: ${rules.workdayRule} \u00b7 ${rules.timezone}`),
            h('div', { className: 'dsc-muted' }, `${t('cost.fxPolicy')}: ${rules.fxPolicy}`),
            h('div', { className: 'dsc-muted' }, t('cost.formula')))
          : null))
    }

    function CostTurnTail({ turn, seq, sessionId, useProjection, store, t }) {
      const snapshot = useStore(store)
      const setting = costSetting(store)
      const view = useProjection(COST_KEY)
      const tipHover = useCostTipHover()
      const [dialog, setDialog] = React.useState(null)
      const triggerRef = React.useRef(null)
      const turnNumber = typeof turn === 'number' ? turn : Number(turn?.turn ?? NaN)
      if (!setting.active || !Number.isSafeInteger(turnNumber) || view === null || view === undefined) return null
      const summary = turnSummaryFor(view, turnNumber)
      if (summary === null) return null
      // Turns with an inline amount in the host action row render there instead
      // (CostMessageAction). The inline component registers its turn so this
      // fallback line disappears even when the host wire predates messageId.
      if (typeof summary.messageId === 'string' && summary.messageId !== '') return null
      const inlineTurns = snapshot.inlineCostTurns
      if (inlineTurns instanceof Set && inlineTurns.has(turnNumber)) return null
      const currency = setting.currency
      const amount = costAmountText(summary.cost ?? summary, currency, setting.decimals)
      const converted = summary.converted?.[currency.toLowerCase()] === true
      const rows = turnCostRows(t, summary, currency, setting.decimals)
      return h(React.Fragment, null,
        h('span', { className: 'dsc-root dsc-turn', dir: 'auto' },
          h('button', {
            type: 'button',
            ref: triggerRef,
            className: 'dsc-trigger',
            'aria-haspopup': 'dialog',
            'aria-expanded': dialog !== null,
            'data-dsc-trigger': 'true',
            onMouseEnter: (event) => { markCostAnchor(event.currentTarget); tipHover.show(event) },
            onMouseLeave: tipHover.scheduleClose,
            onClick: (event) => {
              markCostAnchor(event.currentTarget)
              triggerRef.current = event.currentTarget
              // Resolve the rect before setState: React may run the updater
              // during a later render, when event.currentTarget is already null.
              const rect = costTriggerRect(event)
              setDialog((current) => (current === null ? rect : null))
            },
          },
          h('span', { className: 'dsc-amount' }, `${converted ? '\u2248' : ''}${amount}`),
          summary.subCost !== undefined && summary.subCost?.cny > 0 ? h('span', { className: 'dsc-badge' }, t('cost.withSub')) : null)),
        tipHover.tip !== null && dialog === null ? h(CostTip, { rows, rect: tipHover.tip, t, onMouseEnter: tipHover.cancel, onMouseLeave: tipHover.scheduleClose }) : null,
        dialog !== null ? h(CostDetails, { turn: turnNumber, sessionId, view, t, currency, decimals: setting.decimals, status: snapshot.status, rect: dialog, anchorElement: triggerRef.current, onClose: () => setDialog(null) }) : null)
    }

    /**
     * Per-turn amount shown in the host's message action row. The host opens
     * `conversation.chat.assistant-actions` for the closing assistant message,
     * so its `messageId` resolves the turn through the projection wire; the
     * trigger then lives directly after the "usage" element in that row.
     */
    function CostMessageAction({ messageId, sessionId, useProjection, store, t }) {
      const snapshot = useStore(store)
      const setting = costSetting(store)
      const view = useProjection(COST_KEY)
      const tipHover = useCostTipHover()
      const [dialog, setDialog] = React.useState(null)
      const placeholderRef = React.useRef(null)
      const triggerRef = React.useRef(null)
      const [hostSlot, setHostSlot] = React.useState(null)
      const [inlineFallback, setInlineFallback] = React.useState(false)
      const [domTurn, setDomTurn] = React.useState(null)
      // The host usage button is the row's dialog trigger; aligning our card to
      // its rect (not to the bare ¥ text) keeps both dialogs on one baseline.
      const [rowAnchor, setRowAnchor] = React.useState(null)
      React.useLayoutEffect(() => {
        const placeholder = placeholderRef.current
        if (placeholder === null || typeof document === 'undefined') return undefined
        // The usage trigger is the only dialog button in the action row; custom
        // performance-usage modes may omit it, so fall back to the slot's own
        // position in the icon cluster instead of dropping the amount.
        const row = placeholder.parentElement
        // The host marks the enclosing turn wrapper with data-turn-tail. This
        // boundary is load-bearing: a turn whose footer omits the usage trigger
        // used to keep walking ancestors and find the *next* turn's usage, so
        // several historical amounts piled into the newest action row.
        const turnRoot = typeof placeholder.closest === 'function' ? placeholder.closest('[data-turn-tail]') : null
        // Resolve the turn from the wrapper when the wire has no messageId yet
        // (older host code).
        let resolvedTurn = null
        try {
          const parsed = turnRoot === null ? NaN : Number(turnRoot.getAttribute('data-turn-tail'))
          if (Number.isSafeInteger(parsed)) resolvedTurn = parsed
        } catch {
          resolvedTurn = null
        }
        setDomTurn(resolvedTurn)
        // Walk up to this turn's action row and find the trailing group holding
        // the usage trigger (a dialog button) plus the timestamp. Some host
        // builds may wrap slot children, so resolve by structure rather than by
        // one fixed parent. Never leave the turn wrapper: when the host omits
        // the usage trigger (custom performance-usage modes) keep the amount in
        // the icon cluster instead of borrowing another turn's footer.
        const boundary = turnRoot === null ? row : turnRoot
        let endInfo = null
        let usage = null
        for (let node = row; node !== null; node = node.parentElement) {
          const last = node.lastElementChild
          const candidate = last === null ? null : last.querySelector('button[aria-haspopup="dialog"]')
          if (candidate !== null) {
            endInfo = last
            usage = candidate
            break
          }
          if (node === boundary) break
        }
        if (endInfo === null || usage === null) {
          setInlineFallback(true)
          return undefined
        }
        // A hot-reloaded bundle can leave an unreferenced slot behind in the
        // same footer; remove it before mounting this instance's trigger so one
        // action row always shows exactly one amount.
        const stale = endInfo.querySelectorAll('.dsc-inline-slot')
        for (const old of Array.from(stale)) old.remove()
        const slot = document.createElement('span')
        slot.className = 'dsc-inline-slot'
        usage.after(slot)
        setHostSlot(slot)
        setRowAnchor(usage)
        setInlineFallback(false)
        return () => {
          if (slot.parentNode !== null) slot.parentNode.removeChild(slot)
        }
      }, [messageId])
      const entry = view !== null && view !== undefined && Array.isArray(view.turns)
        ? view.turns.find((item) => item.messageId === messageId)
        : undefined
      const turnNumber = entry !== undefined ? entry.turn : Number.isSafeInteger(domTurn) ? domTurn : NaN
      // Claim the turn for the action row so the turn-tail fallback line hides
      // in the same paint (a passive effect would flash the old line once).
      React.useLayoutEffect(() => {
        if (!Number.isSafeInteger(turnNumber) || !setting.active) return undefined
        const claim = () => {
          const current = store.get().inlineCostTurns
          const next = new Set(current instanceof Set ? current : [])
          next.add(turnNumber)
          return next
        }
        store.set({ inlineCostTurns: claim() })
        return () => {
          const current = store.get().inlineCostTurns
          const next = new Set(current instanceof Set ? current : [])
          next.delete(turnNumber)
          store.set({ inlineCostTurns: next })
        }
      }, [turnNumber, setting.enabled])
      const summary = Number.isSafeInteger(turnNumber) ? turnSummaryFor(view, turnNumber) : null
      const placeholder = h('span', { key: 'placeholder', ref: placeholderRef, style: { display: 'none' } })
      if (!setting.active || !Number.isSafeInteger(turnNumber) || summary === null) return placeholder
      const currency = setting.currency
      const amount = costAmountText(summary.cost ?? summary, currency, setting.decimals)
      const converted = summary.converted?.[currency.toLowerCase()] === true
      const rows = turnCostRows(t, summary, currency, setting.decimals)
      const dialogRect = (event) => {
        const base = costTriggerRect(event)
        if (rowAnchor === null || typeof rowAnchor.getBoundingClientRect !== 'function' || rowAnchor.isConnected === false) return base
        try {
          const rect = rowAnchor.getBoundingClientRect()
          return { left: base.left, top: rect.top, bottom: rect.bottom }
        } catch {
          return base
        }
      }
      const trigger = h('button', {
        type: 'button',
        ref: triggerRef,
        className: 'dsc-action',
        dir: 'auto',
        title: t('cost.turnDetail'),
        'aria-haspopup': 'dialog',
        'aria-expanded': dialog !== null,
        'data-dsc-trigger': 'true',
        onMouseEnter: (event) => tipHover.show(event),
        onMouseLeave: tipHover.scheduleClose,
        onClick: (event) => {
          triggerRef.current = event.currentTarget
          const rect = dialogRect(event)
          setDialog((current) => (current === null ? rect : null))
        },
      },
      h('span', { key: 'amount', className: 'dsc-amount' }, `${converted ? '\u2248' : ''}${amount}`))
      return h(React.Fragment, null,
        placeholder,
        hostSlot !== null ? portalTo(trigger, hostSlot) : inlineFallback ? trigger : null,
        tipHover.tip !== null && dialog === null ? h(CostTip, { rows, rect: tipHover.tip, t, onMouseEnter: tipHover.cancel, onMouseLeave: tipHover.scheduleClose }) : null,
        dialog !== null ? h(CostDetails, { turn: turnNumber, sessionId, view, t, currency, decimals: setting.decimals, status: snapshot.status, rect: dialog, anchorElement: triggerRef.current, onClose: () => setDialog(null) }) : null)
    }

    function CostPanel({ view, setting, store, t, rect, onClose, anchorElement }) {
      const panelRef = React.useRef(null)
      const [notice, setNotice] = React.useState('')
      React.useEffect(() => {
        const onKey = (event) => { if (event.key === 'Escape') onClose() }
        const onPointer = (event) => {
          const target = event.target
          // Same toggle contract as the per-turn detail: the trigger owns the
          // open/close transition, outside clicks close the card.
          if (target !== null && typeof target.closest === 'function' && target.closest('[data-dsc-trigger]') === anchorElement) return
          if (panelRef.current !== null && !panelRef.current.contains(target)) onClose()
        }
        globalThis.document?.addEventListener('keydown', onKey)
        globalThis.document?.addEventListener('pointerdown', onPointer, true)
        return () => {
          globalThis.document?.removeEventListener('keydown', onKey)
          globalThis.document?.removeEventListener('pointerdown', onPointer, true)
        }
      }, [onClose, anchorElement])
      // Read-only statistics: every preference (toggle / currency / subagent
      // split) lives in the stay-awake settings panel. The only action here is
      // refreshing the public price/fx/calendar data.
      const refresh = async () => {
        try {
          const response = await globalThis.fetch(ROUTE, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify({ action: 'refresh-pricing' }),
          })
          const value = await response.json().catch(() => null)
          if (!response.ok || value === null) throw new Error('failed')
          store.set({ status: value })
          setNotice(t('cost.saved'))
          globalThis.setTimeout(() => setNotice(''), 1800)
        } catch {
          setNotice(t('cost.actionFailed'))
        }
      }
      const totals = view?.totals ?? null
      const info = setting.info
      const currency = setting.currency
      const decimals = setting.decimals
      const tokens = totals?.tokens ?? null
      const byModel = totals?.byModel !== null && typeof totals?.byModel === 'object' ? totals.byModel : {}
      const models = Object.entries(byModel)
        .map(([name, entry]) => ({ name, entry, value: costValue(entry.cost, currency) ?? 0 }))
        .sort((left, right) => right.value - left.value)
      const anchored = costAnchorSupported()
      const style = anchored ? undefined : costPanelStyle(rect)
      return inPortal(h('div', { ref: panelRef, className: anchored ? 'dsc-panel dsc-anchored' : 'dsc-panel', style, role: 'dialog', 'aria-label': t('cost.panelTitle') },
        h('div', { className: 'dsc-title' },
          h('span', null, t('cost.panelTitle')),
          h('button', { type: 'button', className: 'dsc-close', onClick: onClose, 'aria-label': t('cost.close') }, '\u00d7')),
        h('div', { className: 'dsc-row dsc-tip-row' }, h('span', null, t('cost.total')), h('strong', null, costAmountText(totals?.cost, currency, decimals))),
        h('div', { className: 'dsc-row dsc-tip-row' }, h('span', null, t('cost.self')), h('span', null, costAmountText(totals?.selfCost, currency, decimals))),
        h('div', { className: 'dsc-row dsc-tip-row' }, h('span', null, t('cost.sub')), h('span', null, costAmountText(totals?.subCost, currency, decimals))),
        h('div', { className: 'dsc-row dsc-tip-row' }, h('span', null, t('cost.maintenance')), h('span', null, costAmountText(totals?.maintenance, currency, decimals))),
        tokens !== null
          ? h('div', { className: 'dsc-section' },
            h('div', { className: 'dsc-section-title' }, t('cost.tokens')),
            h('div', { className: 'dsc-tip-row' }, h('span', null, t('cost.inputMiss')), h('span', null, `${tokens.miss ?? 0}`)),
            h('div', { className: 'dsc-tip-row' }, h('span', null, t('cost.inputHit')), h('span', null, `${tokens.hit ?? 0}`)),
            h('div', { className: 'dsc-tip-row' }, h('span', null, t('cost.cacheWrite')), h('span', null, `${tokens.write ?? 0}`)),
            h('div', { className: 'dsc-tip-row' }, h('span', null, t('cost.output')), h('span', null, `${tokens.out ?? 0}`)),
            typeof totals?.cacheHitRate === 'number'
              ? h('div', { className: 'dsc-tip-row' }, h('span', null, t('cost.cacheHit')), h('span', null, `${(totals.cacheHitRate * 100).toFixed(1)}%`))
              : null)
          : null,
        (() => {
          const composition = costCompositionRows(t, totals, currency, decimals, false)
          return composition.length === 0 ? null : h('div', { className: 'dsc-section' },
            h('div', { className: 'dsc-section-title' }, t('cost.breakdown')),
            composition.map((row, index) => h('div', { key: `b${index}`, className: 'dsc-tip-row' },
              h('span', null, row[0]), h('span', null, row[1]))))
        })(),
        h('hr', { className: 'dsc-rule' }),
        h('div', { className: 'dsc-row dsc-tip-row' }, h('span', null, t('cost.turnsRequests')), h('span', null, `${totals?.turns ?? 0} / ${totals?.requests ?? 0}`)),
        h('div', { className: 'dsc-row dsc-tip-row' }, h('span', null, t('cost.peak')), h('span', null, `${costAmountText(totals?.peak, currency, decimals)} / ${totals?.peak?.requests ?? 0}`)),
        h('div', { className: 'dsc-row dsc-tip-row' }, h('span', null, t('cost.offpeak')), h('span', null, `${costAmountText(totals?.offpeak, currency, decimals)} / ${totals?.offpeak?.requests ?? 0}`)),
        totals?.unpriced?.requests > 0
          ? h('div', { className: 'dsc-section' },
            h('div', { className: 'dsc-tip-row' }, h('span', null, t('cost.unpriced')), h('span', null, `${totals.unpriced.requests}`)),
            (Array.isArray(totals.unpriced.models) && totals.unpriced.models.length > 0)
              ? h('div', { className: 'dsc-muted' }, totals.unpriced.models.join(', '))
              : null)
          : null,
        models.length > 0
          ? h('div', { className: 'dsc-section' },
            h('div', { className: 'dsc-section-title' }, t('cost.byModel')),
            models.map(({ name, entry }) => h('div', { key: name, className: 'dsc-tip-row', title: `${t('cost.requests')}: ${entry.requests ?? 0}` },
              h('span', { className: 'dsc-model' }, name),
              h('span', null, costAmountText(entry.cost, currency, decimals)))))
          : null,
        (Array.isArray(totals?.subagents?.children) && totals.subagents.children.length > 0)
          ? h('div', { className: 'dsc-section' },
            h('div', { className: 'dsc-section-title' }, t('cost.subagentList')),
            totals.subagents.children.map((child) => h('div', { key: child.sessionId, className: 'dsc-tip-row' },
              h('span', { className: 'dsc-model' }, `${child.name}${child.status === 'running' ? ` · ${t('cost.subagentRunning')}` : ''}`),
              h('span', null, costAmountText(child.cost, currency, decimals)))))
          : null,
        (view?.meta?.subagentCoverage === 'partial')
          ? h('div', { className: 'dsc-muted' }, t('cost.coveragePartial'))
          : null,
        info !== null
          ? h('div', { className: 'dsc-section' },
            h('div', { className: 'dsc-section-title' }, t('cost.sources')),
            h('div', { className: 'dsc-muted' }, `${t('cost.prices')}: ${(info.priceVersions ?? []).join(', ') || '\u2014'}`),
            h('div', { className: 'dsc-muted' }, `${t('cost.fx')}: ${info.fx?.date ?? '\u2014'} (${info.fx?.usdPerCny ?? '\u2014'})`),
            h('div', { className: 'dsc-muted' }, `${t('cost.calendar')}: ${(info.calendar?.years ?? []).join(', ') || '\u2014'}`),
            info.stale === true ? h('div', { className: 'dsc-muted' }, t('cost.stale')) : null)
          : null,
        h('div', { className: 'dsc-setting' },
          h('button', { type: 'button', className: 'dsc-link', onClick: refresh }, t('cost.refresh')),
          h('span', { className: 'dsc-muted' }, notice)),
        approximateCurrency(setting.currency)
          ? h('div', { className: 'dsc-muted' }, t('cost.fxApprox'))
          : null,
        h('div', { className: 'dsc-muted' }, t('cost.footnote'))))
    }

    function CostDock({ sessionId, useProjection, store, t, localeTag }) {
      const snapshot = useStore(store)
      const setting = costSetting(store)
      const view = useProjection(COST_KEY)
      const tipHover = useCostTipHover()
      const [open, setOpen] = React.useState(null)
      const [notice, setNotice] = React.useState(false)
      const triggerRef = React.useRef(null)
      React.useEffect(() => {
        if (setting.active && snapshot.status !== null && setting.noticeShown === false) setNotice(true)
      }, [setting.enabled, setting.noticeShown, snapshot.status])
      // No explicit currency (state or cordis.patch.yml) yet → follow the
      // active interface language's country default and persist it. The effect
      // keeps following language switches until the user picks a currency.
      const autoCurrencyBlocked = React.useRef(false)
      React.useEffect(() => {
        const status = snapshot.status
        const cost = status !== null && typeof status === 'object' ? status.cost : null
        if (cost === null || typeof cost !== 'object') return
        if (autoCurrencyBlocked.current) return
        if (cost.currencyExplicit === true || cost.currencyConfigured === true) return
        const mapped = typeof localeTag === 'function' ? COST_LANGUAGE_CURRENCY[localeTag()] : undefined
        if (typeof mapped !== 'string' || mapped === cost.currency) return
        globalThis.fetch(ROUTE, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({ action: 'set-currency', currency: mapped }),
        }).then((response) => (response.ok ? response.json() : null)).then((value) => {
          if (value !== null) store.set({ status: value })
        }).catch(() => {
          // Older hosts reject unknown currencies; stop retrying every poll.
          autoCurrencyBlocked.current = true
        })
      }, [snapshot.status, localeTag, store])
      const dismissNotice = () => {
        setNotice(false)
        globalThis.fetch(ROUTE, {
          method: 'POST', credentials: 'same-origin',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({ action: 'cost-notice-shown' }),
        }).then((response) => (response.ok ? response.json() : null)).then((value) => { if (value !== null) store.set({ status: value }) }).catch(() => {})
      }
      if (!setting.active) return null
      const currency = setting.currency
      const totals = view?.totals ?? null
      const amount = costAmountText(totals?.cost, currency, setting.decimals)
      const rows = [
        [t('cost.sessionTotal'), amount],
        ...costCompositionRows(t, totals, currency, setting.decimals),
        [t('cost.self'), costAmountText(totals?.selfCost, currency, setting.decimals)],
        [t('cost.sub'), costAmountText(totals?.subCost, currency, setting.decimals)],
        [t('cost.turnsRequests'), `${totals?.turns ?? 0} / ${totals?.requests ?? 0}`],
      ]
      return h(React.Fragment, null,
        notice ? inPortal(h('div', { className: 'dsc-first-notice', role: 'status', dir: 'auto' },
          h('span', null, t('cost.firstNotice')),
          h('button', { type: 'button', onClick: dismissNotice }, t('cost.gotIt')))) : null,
        h('span', { className: 'dsc-root dsc-pill', dir: 'auto' },
          h('button', {
            type: 'button',
            ref: triggerRef,
            className: 'dsc-trigger',
            'aria-haspopup': 'dialog',
            'aria-expanded': open !== null,
            title: t('cost.openPanel'),
            'data-dsc-trigger': 'true',
            onMouseEnter: (event) => { markCostAnchor(event.currentTarget); tipHover.show(event) },
            onMouseLeave: tipHover.scheduleClose,
            onClick: (event) => {
              markCostAnchor(event.currentTarget)
              triggerRef.current = event.currentTarget
              const rect = costDockRect(costTriggerRect(event))
              setOpen((current) => (current === null ? rect : null))
            },
          }, h('span', { className: 'dsc-amount' }, amount))),
        tipHover.tip !== null && open === null ? h(CostTip, { rows, rect: tipHover.tip, t, onMouseEnter: tipHover.cancel, onMouseLeave: tipHover.scheduleClose }) : null,
        open !== null ? h(CostPanel, { view, setting, store, t, rect: open, anchorElement: triggerRef.current, onClose: () => setOpen(null) }) : null)
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const store = createStore()

        const dshLocale = () => {
          try {
            return ctx.locale.getLocale().active
          } catch {
            return null
          }
        }
        /** Collapse any spelling of a language onto the one dictionary we ship. */
        const normalizeLocale = (raw) => {
          if (typeof raw !== 'string') return null
          const tag = raw.trim().toLowerCase().replaceAll('_', '-')
          if (tag === '') return null
          if (LOCALE_ALIASES[tag] !== undefined) return LOCALE_ALIASES[tag]
          const base = tag.split('-')[0]
          return LOCALE_ALIASES[base] ?? null
        }
        /** Follow DSH unless the popover stores an override; unknown → English. */
        const effectiveLocale = () => {
          const override = store.get().status?.language
          return normalizeLocale(override) ?? normalizeLocale(dshLocale()) ?? 'en'
        }
        const t = (key) => {
          const dict = DICTS[effectiveLocale()] ?? DICTS.en
          return dict[key] ?? DICTS.en[key] ?? key
        }
        const rtlOf = () => RTL_LOCALES.includes(effectiveLocale())
        /**
         * `native（translated）`, the convention the reference admin UI uses:
         * the native name always shows, and the current interface language's
         * name is added when it differs (English（英语）).
         */
        const languageOptionLabel = (id) => {
          const native = LANGUAGE_LABELS[id] ?? id
          const table = LANGUAGE_NAMES[effectiveLocale()] ?? LANGUAGE_NAMES.en ?? {}
          const translated = table[id]
          return typeof translated === 'string' && translated.trim() !== '' && translated !== native
            ? `${native}（${translated}）`
            : native
        }
        const followOption = () => {
          const native = normalizeLocale(dshLocale())
          return native === null
            ? t('panel.languageFollow')
            : `${t('panel.languageFollow')} · ${languageOptionLabel(native)}`
        }
        /** Localized currency name via Intl, with the code as a stable suffix. */
        const currencyLabel = (code) => {
          try {
            const locale = effectiveLocale()
            const tag = locale === 'zh-Hant' ? 'zh-TW' : locale === 'zh' ? 'zh-CN' : locale
            const name = new globalThis.Intl.DisplayNames([tag], { type: 'currency' }).of(code)
            if (typeof name === 'string' && name.trim() !== '' && name !== code) return `${name}（${code}）`
          } catch {
            // Older runtimes without Intl.DisplayNames fall back to the code.
          }
          return code
        }

        if (stylesheet !== null) {
          ctx.effect(() => stylesheet.insert(CSS), 'stay-awake: styles')
        }

        // The DSH locale is one input to `effectiveLocale()`; this subscription
        // bumps `localeRevision` so a DSH language switch re-renders the pill and
        // the panel even when the popover stores an override.
        ctx.effect(() => {
          try {
            return ctx.locale.subscribe(() => store.set({ localeRevision: store.get().localeRevision + 1 }))
          } catch {
            return undefined
          }
        }, 'stay-awake: locale')

        // One poller for the whole page: several sessions share one state.
        ctx.effect(() => {
          let cancelled = false
          let timer = null
          let delay = POLL_MIN_MS

          async function poll() {
            if (cancelled) return
            if (globalThis.document?.visibilityState === 'hidden') {
              timer = globalThis.setTimeout(poll, POLL_MAX_MS)
              return
            }
            try {
              const response = await globalThis.fetch(ROUTE, {
                credentials: 'same-origin',
                headers: { accept: 'application/json' },
              })
              if (!response.ok) throw new Error(`HTTP ${response.status}`)
              const value = await response.json()
              if (cancelled) return
              delay = value?.sounds?.playing ? 400 : POLL_MIN_MS
              const before = store.get().status
              const clearStale = store.get().notice === 'stale' && value.protocol === PROTOCOL
              store.set({ status: value, failures: 0, ...(clearStale ? { notice: null, noticeStatus: null } : {}) })
              // The host performs the retry on its own clock, so the only way
              // to report it is a transition between two polls.
              const was = before && before.resume ? before.resume : null
              const now = value && value.resume ? value.resume : null
              if (was !== null && now !== null && was.state !== now.state) {
                if (was.state !== 'retrying' && now.state === 'idle' && now.retries > was.retries) flashNotice('resumeRetried', null)
                else if (was.state !== 'failed' && now.state === 'failed') flashNotice('resumeFailed', null)
              }
            } catch {
              if (cancelled) return
              delay = Math.min(Math.max(delay * 2, POLL_MIN_MS), POLL_MAX_MS)
              store.set({ failures: store.get().failures + 1 })
            }
            if (cancelled) return
            timer = globalThis.setTimeout(poll, delay)
          }

          poll()

          const onVisibility = () => {
            if (globalThis.document?.visibilityState !== 'visible') return
            if (timer !== null) globalThis.clearTimeout(timer)
            delay = POLL_MIN_MS
            poll()
          }
          globalThis.document?.addEventListener('visibilitychange', onVisibility)

          return () => {
            cancelled = true
            if (timer !== null) globalThis.clearTimeout(timer)
            globalThis.document?.removeEventListener('visibilitychange', onVisibility)
          }
        }, 'stay-awake: status polling')

        let noticeTimer = null
        function flashNotice(notice, noticeStatus) {
          if (noticeTimer !== null) globalThis.clearTimeout(noticeTimer)
          noticeTimer = null
          store.set({ notice, noticeStatus })
          // `stale` and `failed` stay until the next action; everything else is
          // an acknowledgement of a click and clears itself.
          if (notice !== 'stale' && notice !== 'failed') {
            noticeTimer = globalThis.setTimeout(() => {
              noticeTimer = null
              store.set({ notice: null, noticeStatus: null })
            }, 2500)
          }
        }

        /**
         * `test-sound` answers with whether a player was spawned, so the note
         * says what happened instead of claiming a preference was saved.
         */
        function noticeFor(body, value) {
          if (body?.action !== 'test-sound') return 'saved'
          if (value?.testSound === 'unavailable') return 'testUnavailable'
          // Pause/resume is visible in the button itself; do not flash a toast.
          if (value?.testSound === 'paused' || value?.testSound === 'resumed') return null
          return 'testPlayed'
        }

        async function act(body) {
          let statusCode = 'network'
          try {
            const response = await globalThis.fetch(ROUTE, {
              method: 'POST',
              credentials: 'same-origin',
              headers: { 'content-type': 'application/json', accept: 'application/json' },
              body: JSON.stringify(body),
            })
            statusCode = String(response.status)
            if (!response.ok) {
              let reason = null
              try {
                reason = (await response.json())?.error ?? null
              } catch {
                reason = null
              }
              throw new Error(reason === 'invalid-action' ? 'stale-host' : `HTTP ${response.status}`)
            }
            const value = await response.json()
            store.set({ status: value, failures: 0 })
            const notice = noticeFor(body, value)
            if (notice !== null) flashNotice(notice, null)
          } catch (error) {
            const stale = error instanceof Error && error.message === 'stale-host'
            flashNotice(stale ? 'stale' : 'failed', statusCode)
          }
        }

        ctx.slots.inject('conversation.chat.assistant-actions', () =>
          ctx.slots.register(
            { name: 'conversation.chat.assistant-actions', id: 'stay-awake-cost', order: 50 },
            function MessageCostAction(props) {
              return h(CostMessageAction, { ...props, store, t })
            },
          ),
        )

        ctx.slots.inject('conversation.chat.turnTail', () =>
          ctx.slots.register(
            { name: 'conversation.chat.turnTail', id: 'stay-awake-cost', order: 50 },
            function TurnCost(props) {
              return h(CostTurnTail, { ...props, store, t })
            },
          ),
        )

        ctx.slots.inject('conversation.composer.dock', () =>
          ctx.slots.register(
            { name: 'conversation.composer.dock', id: 'cost', order: 2 },
            function DockCost(props) {
              return h(CostDock, { ...props, store, t, localeTag: effectiveLocale })
            },
          ),
        )

        ctx.slots.inject('conversation.composer.dock', () =>
          ctx.slots.register(
            { name: 'conversation.composer.dock', id: 'stay-awake', order: 20 },
            function DockIndicator() {
              return h(Indicator, { store, t, rtlOf, act })
            },
          ),
        )

        ctx.slots.inject('shell.overlay', () =>
          ctx.slots.register(
            { name: 'shell.overlay', id: 'stay-awake-panel', order: 40 },
            function StayAwakePanel() {
              return h(Panel, { store, t, act, rtlOf, followOption, languageLabel: languageOptionLabel, currencyLabel })
            },
          ),
        )
      },
    }
  },
})
