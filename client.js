window.__ModuleLoader__.load({
  id: '@laraveladmin/dsh-stay-awake',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'stay-awake'
    const ROUTE = '/api/stay-awake'
    const REPO_URL = 'https://gitee.com/laravel-admin/dsh-stay-awake'
    const POLL_MIN_MS = 3000
    const POLL_MAX_MS = 60000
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
      'detail.title': '守夜',
      'detail.state': '状态',
      'detail.backend': '后端',
      'detail.scope': '范围',
      'detail.sources': '活跃源',
      'detail.since': '已持续',
      'detail.manual': '手动保持剩余',
      'detail.error': '原因',
      'detail.version': '版本',
      'link.repo': '打开代码仓库',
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
      'detail.title': 'Stay awake',
      'detail.state': 'State',
      'detail.backend': 'Backend',
      'detail.scope': 'Scope',
      'detail.sources': 'Sources',
      'detail.since': 'Held for',
      'detail.manual': 'Manual hold left',
      'detail.error': 'Reason',
      'detail.version': 'Version',
      'link.repo': 'Open the source repository',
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
    }

    function useLocaleRevision(locale) {
      const [, bump] = React.useState(0)
      React.useEffect(() => {
        try {
          return locale.subscribe(() => bump((value) => value + 1))
        } catch {
          return undefined
        }
      }, [locale])
    }

    /** Poll the host route with backoff; never let a stale value claim "holding". */
    function useStatus() {
      const [snapshot, setSnapshot] = React.useState({ status: null, failures: 0 })
      React.useEffect(() => {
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
            setSnapshot({ status: value, failures: 0 })
          } catch {
            if (cancelled) return
            delay = Math.min(Math.max(delay * 2, POLL_MIN_MS), POLL_MAX_MS)
            setSnapshot((previous) => ({ status: previous.status, failures: previous.failures + 1 }))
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
      }, [])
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

    function errorText(t, status) {
      if (status.lastErrorCode === 'exited') return t('error.exited')
      if (status.lastErrorCode === 'backend-failed') return t('error.backend')
      if (status.lastErrorCode === 'unsupported') return t('error.unsupported')
      return typeof status.lastError === 'string' && status.lastError !== '' ? status.lastError : null
    }

    function tooltip(t, status, failures, view) {
      if (status === null || failures >= UNKNOWN_AFTER_FAILURES) {
        return [t('brand'), t('hint.unreachable')].join('\n')
      }
      const counts = status.counts ?? { agents: 0, maintenance: 0, jobs: 0 }
      const lines = [
        t('brand'),
        `${t('detail.state')}: ${t(`state.${view.key}`)}`,
        `${t('detail.backend')}: ${status.backend ?? t('unit.none')}`,
        `${t('detail.scope')}: ${status.scope === 'display' ? t('scope.display') : t('scope.system')}`,
        `${t('detail.sources')}: ${t('sources.agents')} ${counts.agents ?? 0} · ${t('sources.maintenance')} ${counts.maintenance ?? 0} · ${t('sources.jobs')} ${counts.jobs ?? 0}`,
      ]
      if (typeof status.since === 'number' && status.since > 0) {
        lines.push(`${t('detail.since')}: ${formatDuration(Date.now() - status.since)}`)
      }
      if (typeof status.manualUntil === 'number' && status.manualUntil > Date.now()) {
        lines.push(`${t('detail.manual')}: ${formatDuration(status.manualUntil - Date.now())}`)
      }
      const reason = errorText(t, status)
      if (reason !== null) lines.push(`${t('detail.error')}: ${reason}`)
      if (typeof status.version === 'string') lines.push(`v${status.version}`)
      return lines.join('\n')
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

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const t = ctx.locale.bind(NS)

        const registerDictionaries = () => {
          const disposers = []
          try {
            // Atomic form: both baseline locales register in one call.
            disposers.push(ctx.locale.register(NS, { zh: ZH, en: EN }))
            return () => {
              for (const dispose of disposers) {
                try {
                  dispose()
                } catch {
                  // best effort
                }
              }
            }
          } catch {
            // Older clients: fall back to per-locale registration, independently.
          }
          for (const [locale, dict] of [['zh', ZH], ['en', EN]]) {
            try {
              disposers.push(ctx.locale.register(NS, locale, dict))
            } catch {
              // A duplicate owner is not fatal; the remaining locale still renders.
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
        }

        if (typeof ctx.effect === 'function') ctx.effect(registerDictionaries)
        else registerDictionaries()

        function Indicator() {
          useLocaleRevision(ctx.locale)
          const { status, failures } = useStatus()
          const view = classify(status, failures)
          const color = toneColor(view.tone)
          const textColor = view.tone === 'error'
            ? 'var(--dsw-alias-state-error-primary)'
            : 'var(--dsw-alias-label-secondary)'

          return h(
            'span',
            {
              role: 'status',
              'aria-live': 'polite',
              title: tooltip(t, status, failures, view),
              style: {
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                minWidth: 0,
                flex: '0 1 auto',
                color: textColor,
                fontSize: 'calc(var(--dsh-content-font-size-secondary, 13px) - 1px)',
                lineHeight: 'calc(20px + var(--dsh-content-font-delta-secondary, 0px))',
                whiteSpace: 'nowrap',
                userSelect: 'none',
                cursor: 'default',
              },
            },
            h(Moon, { key: 'icon', color }),
            h(
              'span',
              {
                key: 'label',
                style: { overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 },
              },
              h(
                'a',
                {
                  key: 'brand',
                  href: REPO_URL,
                  target: '_blank',
                  rel: 'noreferrer noopener',
                  title: t('link.repo'),
                  onClick: (event) => event.stopPropagation(),
                  style: {
                    color: 'inherit',
                    textDecoration: 'none',
                    cursor: 'pointer',
                  },
                },
                t('brand'),
              ),
              ` · ${t(`state.${view.key}`)}`,
            ),
            view.tone === 'idle'
              ? null
              : h('span', {
                  key: 'dot',
                  'aria-hidden': true,
                  style: {
                    width: '5px',
                    height: '5px',
                    borderRadius: '50%',
                    background: color,
                    flex: '0 0 auto',
                  },
                }),
          )
        }

        ctx.slots.inject('conversation.composer.dock', () =>
          ctx.slots.register(
            { name: 'conversation.composer.dock', id: 'stay-awake', order: 20 },
            Indicator,
          ),
        )
      },
    }
  },
})
