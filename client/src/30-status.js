// Status icons and the status line.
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

