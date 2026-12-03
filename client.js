window.__ModuleLoader__.load({
  id: '@laraveladmin/dsh-stay-awake',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'stay-awake'
    const ROUTE = '/api/stay-awake'
    const POLL_MS = 3000

    // Dictionary per DSH locale id. DSH ships `zh` and `en`; unknown locales
    // fall back to English through the locale service's fallback chain.
    const ZH = {
      'brand': '守夜',
      'state.idle': '待机',
      'state.holding': '保持中',
      'state.failed': '异常',
      'state.disabled': '已关闭',
      'detail.title': '守夜 · 防休眠',
      'detail.state': '状态',
      'detail.backend': '后端',
      'detail.scope': '范围',
      'detail.sources': '活跃源',
      'detail.since': '已持续',
      'detail.error': '错误',
      'sources.agents': '会话',
      'sources.maintenance': '维护',
      'sources.jobs': '后台任务',
      'scope.system': '仅系统',
      'scope.display': '含屏幕',
      'unit.none': '无',
    }

    const EN = {
      'brand': 'Stay awake',
      'state.idle': 'Idle',
      'state.holding': 'Holding',
      'state.failed': 'Error',
      'state.disabled': 'Off',
      'detail.title': 'Stay awake',
      'detail.state': 'State',
      'detail.backend': 'Backend',
      'detail.scope': 'Scope',
      'detail.sources': 'Sources',
      'detail.since': 'Held for',
      'detail.error': 'Error',
      'sources.agents': 'Agents',
      'sources.maintenance': 'Maintenance',
      'sources.jobs': 'Jobs',
      'scope.system': 'system only',
      'scope.display': 'incl. display',
      'unit.none': 'none',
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

    function useStatus() {
      const [status, setStatus] = React.useState(null)
      React.useEffect(() => {
        let cancelled = false
        async function poll() {
          try {
            const response = await globalThis.fetch(ROUTE, {
              credentials: 'same-origin',
              headers: { accept: 'application/json' },
            })
            if (!response.ok) return
            const value = await response.json()
            if (!cancelled) setStatus(value)
          } catch {
            // The host may be restarting; the next tick retries.
          }
        }
        poll()
        const timer = globalThis.setInterval(() => {
          if (globalThis.document?.visibilityState !== 'hidden') poll()
        }, POLL_MS)
        return () => {
          cancelled = true
          globalThis.clearInterval(timer)
        }
      }, [])
      return status
    }

    function formatDuration(ms) {
      const total = Math.max(0, Math.floor(ms / 1000))
      const hours = String(Math.floor(total / 3600)).padStart(2, '0')
      const minutes = String(Math.floor((total % 3600) / 60)).padStart(2, '0')
      const seconds = String(total % 60).padStart(2, '0')
      return `${hours}:${minutes}:${seconds}`
    }

    function tooltip(t, status) {
      if (status === null) return t('detail.title')
      const scope = status.scope === 'display' ? t('scope.display') : t('scope.system')
      const counts = status.counts ?? { agents: 0, maintenance: 0, jobs: 0 }
      const lines = [
        t('detail.title'),
        `${t('detail.state')}: ${stateLabel(t, status)}`,
        `${t('detail.backend')}: ${status.backend ?? t('unit.none')}`,
        `${t('detail.scope')}: ${scope}`,
        `${t('detail.sources')}: ${t('sources.agents')} ${counts.agents ?? 0} · ${t('sources.maintenance')} ${counts.maintenance ?? 0} · ${t('sources.jobs')} ${counts.jobs ?? 0}`,
      ]
      if (typeof status.since === 'number' && status.since > 0) {
        lines.push(`${t('detail.since')}: ${formatDuration(Date.now() - status.since)}`)
      }
      if (typeof status.lastError === 'string' && status.lastError !== '') {
        lines.push(`${t('detail.error')}: ${status.lastError}`)
      }
      if (status.verify) lines.push(status.verify)
      return lines.join('\n')
    }

    function stateLabel(t, status) {
      if (status === null) return t('state.idle')
      if (status.enabled === false) return t('state.disabled')
      if (status.state === 'failed') return t('state.failed')
      if (status.holding === true) return t('state.holding')
      return t('state.idle')
    }

    function stateColor(status) {
      if (status === null || status.enabled === false) return 'var(--dsw-alias-state-idle-primary)'
      if (status.state === 'failed') return 'var(--dsw-alias-state-error-primary)'
      if (status.holding === true) return 'var(--dsw-alias-state-success-primary)'
      return 'var(--dsw-alias-state-idle-primary)'
    }

    function Moon({ color }) {
      return h(
        'svg',
        {
          viewBox: '0 0 16 16',
          width: 13,
          height: 13,
          'aria-hidden': true,
          style: { display: 'block', flex: '0 0 auto' },
        },
        h('path', {
          d: 'M10.2 1.6a6.6 6.6 0 1 0 4.2 9.6A5.4 5.4 0 0 1 10.2 1.6z',
          fill: color,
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
            disposers.push(ctx.locale.register(NS, 'zh', ZH))
            disposers.push(ctx.locale.register(NS, 'en', EN))
          } catch {
            // A duplicate (ns, locale) owner is not fatal: the indicator still renders with keys.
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
          const status = useStatus()
          const color = stateColor(status)
          const label = stateLabel(t, status)
          const brand = t('brand')
          return h(
            'span',
            {
              title: tooltip(t, status),
              style: {
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                color: status?.holding === true && status.enabled !== false ? color : 'var(--dsw-alias-label-secondary)',
                fontSize: '12px',
                lineHeight: '16px',
                userSelect: 'none',
                whiteSpace: 'nowrap',
                cursor: 'default',
              },
            },
            h(Moon, { color }),
            h('span', { key: 'label' }, `${brand} · ${label}`),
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
