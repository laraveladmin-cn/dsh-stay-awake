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

    const NS = 'stay-awake'
    const ROUTE = '/api/stay-awake'
    const PACKAGE_NAME = '@laraveladmin/dsh-stay-awake'
    const REPO_URL = 'https://gitee.com/laravel-admin/dsh-stay-awake'
    const NPM_URL = `https://www.npmjs.com/package/${PACKAGE_NAME}/v/`
    const POLL_MIN_MS = 3000
    const POLL_MAX_MS = 60000
    // Host protocol this client understands: 3 adds the auto-resume switch.
    const PROTOCOL = 3
    // A protection indicator must never claim "holding" while it cannot prove it.
    const UNKNOWN_AFTER_FAILURES = 2

    const ZH = {
      'brand': '守夜',
      'state.connecting': '连接中',
      'state.idle': '未保持',
      'state.releasing': '释放中',
      'state.holding': '保持中',
      'state.failed': '异常',
      'state.disabled': '已关闭',
      'state.unknown': '状态未知',
      'detail.backend': '后端',
      'detail.scope': '范围',
      'detail.sources': '活跃源',
      'detail.since': '已持续',
      'detail.error': '原因',
      'sources.agents': '会话',
      'sources.maintenance': '维护',
      'sources.jobs': '后台任务',
      'scope.system': '仅系统',
      'scope.display': '含屏幕',
      'unit.none': '无',
      'hint.unreachable': '无法连接宿主状态服务，DSH 可能正在重启',
      'error.exited': '电源断言被意外终止，正在重试',
      'error.backend': '无法启动电源断言后端',
      'error.unsupported': '当前平台没有可用的电源后端',
      'error.unknown': '电源断言出现未知错误',
      'backend.caffeinate': 'macOS 系统唤醒（caffeinate）',
      'backend.setthreadexecutionstate': 'Windows 执行状态锁',
      'backend.systemd-inhibit': 'systemd 抑制锁',
      'panel.enabled': '总开关',
      'panel.allowDisplaySleep': '允许屏幕休眠',
      'panel.allowDisplaySleepHint': '开启后只防系统休眠，屏幕按系统设置熄灭',
      'panel.hold': '临时保持',
      'panel.hold30': '30 分钟',
      'panel.hold120': '2 小时',
      'panel.holdCancel': '取消',
      'panel.sound': '提示音',
      'panel.testSound': '试听',
      'panel.testSuccess': '完成',
      'panel.testError': '失败',
      'panel.testQuestion': '提醒',
      'panel.testPlayed': '试听已播放',
      'panel.testUnavailable': '试听失败：没有可用的播放器',
      'panel.autoResume': '断网自动重试',
      'panel.autoResumeHint': '网络恢复后自动重试因断网失败的那一轮',
      'panel.resumeWaiting': '等待网络恢复…',
      'panel.resumeRetrying': '正在自动重试…',
      'panel.resumeFailed': '自动重试未成功',
      'panel.resumeRetried': '已自动重试（网络已恢复）',
      'panel.holdDisabled': '总开关关闭时无法临时保持',
      'panel.holdLeft': '剩余',
      'panel.saved': '已保存',
      'panel.saveFailed': '保存失败，请重试',
      'panel.staleHost': '宿主端未加载最新版本：请在插件页禁用再启用「守夜」，或重启 DSH',
      'panel.advanced': '防抖、兜底时长等高级参数在 profile 的 cordis.patch.yml 中配置',
      'panel.repo': '打开代码仓库',
      'panel.npm': '在 npm 查看该版本',
    }

    const EN = {
      'brand': 'Stay awake',
      'state.connecting': 'Connecting',
      'state.idle': 'Not holding',
      'state.releasing': 'Releasing',
      'state.holding': 'Holding',
      'state.failed': 'Error',
      'state.disabled': 'Off',
      'state.unknown': 'Unknown',
      'detail.backend': 'Backend',
      'detail.scope': 'Scope',
      'detail.sources': 'Sources',
      'detail.since': 'Held for',
      'detail.error': 'Reason',
      'sources.agents': 'Agents',
      'sources.maintenance': 'Maintenance',
      'sources.jobs': 'Jobs',
      'scope.system': 'system only',
      'scope.display': 'incl. display',
      'unit.none': 'none',
      'hint.unreachable': 'Cannot reach the host status service; DSH may be restarting',
      'error.exited': 'The power assertion exited unexpectedly; retrying',
      'error.backend': 'Could not start the power assertion backend',
      'error.unsupported': 'No power backend is available on this platform',
      'error.unknown': 'The power assertion reported an unknown error',
      'backend.caffeinate': 'macOS wake lock (caffeinate)',
      'backend.setthreadexecutionstate': 'Windows execution state lock',
      'backend.systemd-inhibit': 'systemd inhibitor',
      'panel.enabled': 'Enabled',
      'panel.allowDisplaySleep': 'Allow display sleep',
      'panel.allowDisplaySleepHint': 'Only system sleep is blocked; the screen follows the OS setting',
      'panel.hold': 'Hold for',
      'panel.hold30': '30 min',
      'panel.hold120': '2 h',
      'panel.holdCancel': 'Cancel',
      'panel.sound': 'Sounds',
      'panel.testSound': 'Test',
      'panel.testSuccess': 'Done',
      'panel.testError': 'Error',
      'panel.testQuestion': 'Alert',
      'panel.testPlayed': 'Test sound played',
      'panel.testUnavailable': 'Test failed: no player found',
      'panel.autoResume': 'Retry after reconnect',
      'panel.autoResumeHint': 'Retry the turn that failed offline once the network is back',
      'panel.resumeWaiting': 'Waiting for the network…',
      'panel.resumeRetrying': 'Retrying automatically…',
      'panel.resumeFailed': 'Automatic retry did not go through',
      'panel.resumeRetried': 'Retried after the network came back',
      'panel.holdDisabled': 'Enable the plugin first to hold',
      'panel.holdLeft': 'left',
      'panel.saved': 'Saved',
      'panel.saveFailed': 'Could not save, please retry',
      'panel.staleHost': 'The host half is running an older build: disable and re-enable Stay awake in Plugins, or restart DSH',
      'panel.advanced': 'Debounce, hold cap and other advanced options live in the profile cordis.patch.yml',
      'panel.repo': 'Open the source repository',
      'panel.npm': 'View this version on npm',
    }

    const ZHT = {
      'brand': '守夜',
      'state.connecting': '連線中',
      'state.idle': '未保持',
      'state.releasing': '釋放中',
      'state.holding': '保持中',
      'state.failed': '異常',
      'state.disabled': '已關閉',
      'state.unknown': '狀態未知',
      'detail.backend': '後端',
      'detail.scope': '範圍',
      'detail.sources': '作用中來源',
      'detail.since': '已持續',
      'detail.error': '原因',
      'sources.agents': '會話',
      'sources.maintenance': '維護',
      'sources.jobs': '背景工作',
      'scope.system': '僅系統',
      'scope.display': '含螢幕',
      'unit.none': '無',
      'hint.unreachable': '無法連線宿主狀態服務，DSH 可能正在重新啟動',
      'error.exited': '電源斷言被意外終止，正在重試',
      'error.backend': '無法啟動電源斷言後端',
      'error.unsupported': '目前平台沒有可用的電源後端',
      'error.unknown': '電源斷言發生未知錯誤',
      'backend.caffeinate': 'macOS 系統喚醒（caffeinate）',
      'backend.setthreadexecutionstate': 'Windows 執行狀態鎖',
      'backend.systemd-inhibit': 'systemd 抑制鎖',
      'panel.enabled': '總開關',
      'panel.allowDisplaySleep': '允許螢幕休眠',
      'panel.allowDisplaySleepHint': '開啟後只防止系統休眠，螢幕依系統設定熄滅',
      'panel.hold': '臨時保持',
      'panel.hold30': '30 分鐘',
      'panel.hold120': '2 小時',
      'panel.holdCancel': '取消',
      'panel.sound': '提示音',
      'panel.testSound': '試聽',
      'panel.testSuccess': '完成',
      'panel.testError': '失敗',
      'panel.testQuestion': '提醒',
      'panel.testPlayed': '試聽已播放',
      'panel.testUnavailable': '試聽失敗：沒有可用的播放程式',
      'panel.autoResume': '斷網自動重試',
      'panel.autoResumeHint': '網路恢復後自動重試因斷網失敗的那一輪',
      'panel.resumeWaiting': '等待網路恢復…',
      'panel.resumeRetrying': '正在自動重試…',
      'panel.resumeFailed': '自動重試未成功',
      'panel.resumeRetried': '已自動重試（網路已恢復）',
      'panel.holdDisabled': '總開關關閉時無法臨時保持',
      'panel.holdLeft': '剩餘',
      'panel.saved': '已儲存',
      'panel.saveFailed': '儲存失敗，請重試',
      'panel.staleHost': '宿主端未載入最新版本：請在外掛頁面停用再啟用「守夜」，或重新啟動 DSH',
      'panel.advanced': '防抖、兜底時長等進階參數在 profile 的 cordis.patch.yml 中設定',
      'panel.repo': '開啟程式碼倉庫',
      'panel.npm': '在 npm 查看此版本',
    }

    const CSS = `
.dsa-pill{box-sizing:border-box;border-radius:var(--dsw-radius-sm);max-width:100%;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);line-height:calc(20px + var(--dsh-content-font-delta-secondary,0px));font-variant-numeric:tabular-nums;white-space:nowrap;background:0 0;border:none;align-items:center;gap:6px;padding:1px 8px;display:inline-flex;cursor:pointer}
.dsa-pill[aria-expanded="true"]{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}
@media (hover:hover){.dsa-pill:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}}
.dsa-pill:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dsa-pill svg{flex:none;width:14px;height:14px}
.dsa-label{text-overflow:ellipsis;min-width:0;overflow:hidden}
.dsa-dot{width:5px;height:5px;border-radius:50%;flex:none}
.dsa-panel{position:fixed;z-index:1100;box-sizing:border-box;height:fit-content;min-height:0;border:0;border-radius:var(--dsw-radius-lg);background:var(--dsw-specific-menu);backdrop-filter:var(--dsw-menu-backdrop-filter);--dsw-elevation-stroke-color:var(--dsw-alias-border-l1);box-shadow:var(--dsw-elevation-prominent);color:var(--dsw-alias-label-secondary);width:max-content;min-width:min(300px,100vw - 24px);max-width:min(440px,100vw - 24px);max-height:calc(100dvh - 24px);overflow:hidden auto;margin:0;padding:16px;font-size:12px;line-height:18px;cursor:default;pointer-events:auto;text-align:left;visibility:hidden}
.dsa-panel[data-positioned="true"]{visibility:visible}
.dsa-head{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:8px;color:var(--dsw-alias-label-primary);font-weight:500}
.dsa-head-label{display:inline-flex;align-items:center;gap:6px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsa-head-label svg{flex:none;width:14px;height:14px}
.dsa-head-value{display:inline-flex;align-items:center;gap:8px;color:var(--dsw-alias-label-primary);font-weight:400;flex:none}
.dsa-state{font-variant-numeric:tabular-nums}


.dsa-rule{border-top:.5px solid var(--dsw-alias-border-l2);margin:0 0 10px}
.dsa-grid{display:grid;grid-template-columns:minmax(76px,auto) minmax(0,1fr);gap:6px 16px;margin:0}
.dsa-key{color:var(--dsw-alias-label-tertiary);margin:0;min-width:0}
.dsa-val{color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;text-align:right;margin:0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsa-section{margin-top:14px}
.dsa-row{display:flex;align-items:center;gap:12px;min-height:24px}
.dsa-row+.dsa-row{margin-top:6px}
.dsa-grow{flex:1 1 auto;min-width:0}
.dsa-sub{color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:16px}
.dsa-switch{flex:0 0 auto;width:34px;height:18px;border-radius:9px;border:0;background:var(--dsw-alias-state-idle-primary);position:relative;cursor:pointer;padding:0;transition:background .15s ease}
.dsa-switch::after{content:'';position:absolute;top:2px;left:2px;width:12px;height:12px;border-radius:50%;background:var(--dsw-alias-bg-base);transition:transform .15s ease}
.dsa-switch[aria-checked="true"]{background:var(--dsw-alias-state-success-primary)}
.dsa-switch[aria-checked="true"]::after{transform:translateX(16px)}
.dsa-switch:disabled{opacity:.5;cursor:default}
.dsa-switch:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dsa-actions{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
.dsa-button{border:0;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);border-radius:var(--dsw-radius-sm);padding:4px 10px;cursor:pointer;font:inherit;line-height:16px}
.dsa-button:active:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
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
.dsa-icon-link{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:var(--dsw-radius-sm);color:var(--dsw-alias-label-tertiary);text-decoration:none;flex:none}
.dsa-icon-link:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}
.dsa-icon-link:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dsa-version{color:var(--dsw-alias-label-tertiary);text-decoration:none;flex:none;font-variant-numeric:tabular-nums}
.dsa-version:hover{color:var(--dsw-alias-label-secondary);text-decoration:underline}
`

    function createStore() {
      let state = { open: false, status: null, failures: 0, notice: null, localeRevision: 0 }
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
          store.set({ open: !state.open, notice: null })
        },
        close() {
          if (state.open) store.set({ open: false })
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
      const gap = 8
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
      let left
      let top
      if (anchored) {
        left = clamp(rect.left, margin, Math.max(margin, viewportW - width - margin))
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

    function Indicator({ store, t }) {
      const snapshot = useStore(store)
      const view = classify(snapshot.status, snapshot.failures)
      return h(
        React.Fragment,
        null,
        stylesheet === null ? h('style', { key: 'css' }, CSS) : null,
        h(
          'button',
          {
            type: 'button',
            className: 'dsa-pill dsa-root',
            'data-dsa-anchor': 'stay-awake',
            'aria-expanded': snapshot.open === true,
            'aria-haspopup': 'dialog',
            onClick: () => store.toggle(),
          },
          h(Moon, { key: 'icon', color: toneColor(view.tone) }),
          h('span', { key: 'label', className: 'dsa-label' }, `${t('brand')} · ${t(`state.${view.key}`)}`),
          view.tone === 'idle'
            ? null
            : h('span', {
                key: 'dot',
                className: 'dsa-dot',
                'aria-hidden': true,
                style: { background: toneColor(view.tone) },
              }),
        ),
      )
    }

    function Panel({ store, t, act }) {
      const snapshot = useStore(store)
      const open = snapshot.open === true
      const panelRef = React.useRef(null)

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
      }, [open])
      useTick(open)
      const status = snapshot.status
      const failures = snapshot.failures
      const view = classify(status, failures)
      const unreachable = status === null || failures >= UNKNOWN_AFTER_FAILURES
      const enabled = status === null ? true : status.enabled !== false
      const allowDisplaySleep = (status === null ? 'system' : status.scope) === 'system'
      const soundOn = status === null ? true : status.sound !== false
      const autoResumeOn = status === null ? true : status.autoResume !== false
      const resume = status !== null && status.resume !== null && typeof status.resume === 'object' ? status.resume : null
      const staleHost = status !== null && status.protocol !== PROTOCOL
      const counts = status && status.counts ? status.counts : { agents: 0, maintenance: 0, jobs: 0 }
      const holdLeft = status && typeof status.manualUntil === 'number' && status.manualUntil > Date.now()
        ? status.manualUntil - Date.now()
        : null

      React.useEffect(() => {
        if (!open) return undefined
        const onKey = (event) => {
          if (event.key === 'Escape') store.close()
        }
        const onPointerDown = (event) => {
          const target = event.target
          if (target && typeof target.closest === 'function' && (target.closest('.dsa-panel') || target.closest('.dsa-root'))) return
          store.close()
        }
        globalThis.document?.addEventListener('keydown', onKey)
        globalThis.document?.addEventListener('mousedown', onPointerDown, true)
        return () => {
          globalThis.document?.removeEventListener('keydown', onKey)
          globalThis.document?.removeEventListener('mousedown', onPointerDown, true)
        }
      }, [open, store])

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

      const switchOf = (checked, onClick, label, extraDisabled = false) => h('button', {
        type: 'button',
        className: 'dsa-switch',
        role: 'switch',
        'aria-checked': checked,
        'aria-label': label,
        disabled: unreachable || extraDisabled,
        onClick,
      })

      return h(
        'div',
        { className: 'dsa-panel', role: 'dialog', 'aria-label': t('brand'), ref: panelRef },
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
          h('span', { className: 'dsa-head-value' }, h('span', { className: 'dsa-state' }, t(`state.${view.key}`))),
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
                h('dd', { key: `v${index}`, className: 'dsa-val', title: tip ?? value }, value),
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
                  onClick: () => act({ action: 'test-sound', kind }),
                }, t(key))),
            ),
            switchOf(soundOn, () => act({ action: 'set-sound', enabled: !soundOn }), t('panel.sound')),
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
            'data-hidden': notice === null ? undefined : 'true',
          }, t('panel.advanced')),
          h('span', {
            className: `dsa-status-note${notice === null ? '' : notice.tone === 'error' ? ' dsa-error' : ' dsa-ok'}`,
            'data-visible': notice === null ? 'false' : 'true',
            role: 'status',
            'aria-live': 'polite',
          }, notice === null ? '' : notice.text)),
          h('a', {
            className: 'dsa-icon-link',
            href: REPO_URL,
            target: '_blank',
            rel: 'noreferrer noopener',
            title: t('panel.repo'),
            'aria-label': t('panel.repo'),
            onClick: (event) => event.stopPropagation(),
          }, h(RepoIcon, null)),
          status && typeof status.version === 'string'
            ? h('a', {
                className: 'dsa-version',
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

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const t = ctx.locale.bind(NS)

        // DSH ships Simplified Chinese but not Traditional; a language pack may
        // extend the catalog. Falling back to `zh` means the rest of the GUI
        // stays readable, and only this plugin's copy switches to 繁體中文.
        ctx.effect(() => {
          try {
            return ctx.locale.addLanguage({ id: 'zh-Hant', label: '繁體中文', fallback: 'zh' })
          } catch {
            // Already contributed (another language pack, or a reload): the
            // dictionary registration below is what actually matters.
            return () => {}
          }
        }, 'stay-awake: zh-Hant language')

        ctx.effect(() => {
          const disposers = []
          try {
            disposers.push(ctx.locale.register(NS, { zh: ZH, en: EN, 'zh-Hant': ZHT }))
          } catch {
            for (const [locale, dict] of [['zh', ZH], ['en', EN], ['zh-Hant', ZHT]]) {
              try {
                disposers.push(ctx.locale.register(NS, locale, dict))
              } catch {
                // A duplicate owner is not fatal.
              }
            }
          }
          return () => {
            for (const dispose of disposers) {
              try {
                dispose()
              } catch {
                // best effort
              }
            }
          }
        }, 'stay-awake: dictionaries')

        if (stylesheet !== null) {
          ctx.effect(() => stylesheet.insert(CSS), 'stay-awake: styles')
        }

        const store = createStore()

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
              delay = POLL_MIN_MS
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
          return value?.testSound === 'unavailable' ? 'testUnavailable' : 'testPlayed'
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
            flashNotice(noticeFor(body, value), null)
          } catch (error) {
            const stale = error instanceof Error && error.message === 'stale-host'
            flashNotice(stale ? 'stale' : 'failed', statusCode)
          }
        }

        ctx.slots.inject('conversation.composer.dock', () =>
          ctx.slots.register(
            { name: 'conversation.composer.dock', id: 'stay-awake', order: 20 },
            function DockIndicator() {
              return h(Indicator, { store, t })
            },
          ),
        )

        ctx.slots.inject('shell.overlay', () =>
          ctx.slots.register(
            { name: 'shell.overlay', id: 'stay-awake-panel', order: 40 },
            function StayAwakePanel() {
              return h(Panel, { store, t, act })
            },
          ),
        )
      },
    }
  },
})
