// Credit (积分) rendering: the 免 label, the credit figure, and the three
// display modes. Host data arrives as `view.unitMix` / per-turn `points` and
// `gift`; this module only decides how to draw it.
//
// TWO RULES THAT SHAPE THE MARKUP
//
// 1. Credits are drawn as `<number><unit>` with the number in its OWN node and
//    the unit in another, never one concatenated string. The amount animations
//    rewrite a single text node, so a suffix glued to the figure would either
//    animate with it or force the whole row to re-render.
// 2. Credits are whole numbers on screen. The wire keeps six decimals (the
//    calibration divides small ratios); only the display is rounded.
    /**
     * Which unit a row should be drawn in, honouring the three display modes.
     *
     * `both` shows whatever exists (money and credits stay separate), `money`
     * converts credits into the display currency and adds them, `points` shows
     * credits only but must still fall back to money when a session spent no
     * credits at all — a money-only session has no credit figure to show.
     *
     * @returns {'both'|'money'|'points'}
     */
    function costUnitMode(setting) {
      const mode = setting?.display
      return mode === 'money' || mode === 'points' ? mode : 'both'
    }

    /** The credit total for a summary, or null when there is none. */
    function costPointsTotal(summary) {
      const total = summary?.points?.total
      return typeof total === 'number' && Number.isFinite(total) ? total : null
    }

    /** Whether a session spent any credits at all. */
    function costHasPoints(summary) {
      const requests = summary?.points?.requests
      return typeof requests === 'number' && Number.isFinite(requests) && requests > 0
    }

    /** Whether every credit request this session made was a free-tier model. */
    function costAllFree(summary) {
      const points = summary?.points
      if (points === null || points === undefined) return false
      const free = points.free
      const requests = points.requests
      if (typeof free !== 'number' || typeof requests !== 'number') return false
      // "All free" means there WAS usage and none of it cost credits.
      return requests > 0 && free >= requests
    }

    /** Whether every credit request is one we cannot price (§3.7.3 row 5). */
    function costPointsUnpriced(summary) {
      const points = summary?.points
      if (points === null || points === undefined) return false
      const requests = points.requests
      const unpriced = points.unpriced
      if (typeof requests !== 'number' || typeof unpriced !== 'number') return false
      return requests > 0 && unpriced >= requests
    }

    /**
     * The credit figure as a NUMBER the animation can interpolate, or null when
     * the row must show a word instead (免费 / 积分未知).
     */
    function costPointsNumber(summary) {
      if (costAllFree(summary)) return null
      if (costPointsUnpriced(summary)) return null
      return costPointsTotal(summary)
    }

    /**
     * A credit figure as text: whole numbers only, no currency symbol.
     *
     * Deliberately implemented here rather than delegating to `formatCost`: the
     * credit row has no currency, so it does not need the symbol/FX machinery,
     * and keeping the module free of that dependency lets it be unit-tested on
     * its own. The `<1` rule matches `formatCost`'s zero-decimal threshold, so a
     * real-but-tiny cost never renders as a confident `0`.
     */
    function costPointsIntegerText(value) {
      if (typeof value !== 'number' || !Number.isFinite(value)) return '\u2014'
      if (value > 0 && value < 0.5) return '<1'
      return String(Math.round(value))
    }

    /** Credits as text: `269` / `免费` / `积分未知` — no unit, no icon. */
    function costPointsText(summary, t) {
      // A free-tier session really did spend zero credits. Saying "free" is the
      // truth; showing 0 reads as a broken meter, and "unknown" would be a lie
      // because we do know.
      if (costAllFree(summary)) return t('cost.pointsFree')
      // A5: a model with no coefficient must read as UNKNOWN, never as 0. The
      // wire reports `total: 0` for an all-unpriced session (0 is a real number
      // there), so the count — not the total — decides.
      if (costPointsUnpriced(summary)) return t('cost.pointsUnknown')
      const total = costPointsTotal(summary)
      if (total === null) return t('cost.pointsUnknown')
      return costPointsIntegerText(total)
    }

    /**
     * The 免 label, as a node to place BEFORE the money figure.
     *
     * The label marks the MONEY, never the credits: the credits were really
     * spent, only the money was not. Putting it in front of a credit figure
     * would read as "these credits were not used", which is the opposite of
     * what happened.
     *
     * It only appears when the WHOLE amount came from gift credits (§3.7.3
     * rule 2): a mixed session whose money includes real spend must not wear
     * the label inline — the panel splits the two instead.
     *
     * @param {object} summary
     * @param {Function} t
     * @param {Function} h React createElement
     * @param {{ moneyRequests?: number }} [options]
     */
    function costGiftBadge(summary, t, h, options = {}) {
      if (summary?.gift !== true) return null
      // Only an all-credit amount can be wholly free. Any real-money request
      // means part of the figure was actually paid, so no inline 免.
      if ((options.moneyRequests ?? 0) > 0) return null
      // No credits → nothing was gifted. A money-only session never shows it.
      if (costHasPoints(summary) !== true) return null
      return h('span', {
        className: 'dsc-gift-badge',
        role: 'status',
        'aria-label': t('cost.giftAria'),
        title: t('cost.giftHint'),
      }, t('cost.gift'))
    }

    /**
     * A money figure as an animatable node.
     *
     * The movement (smooth chase / gear roll / none) is a user preference and
     * applies to BOTH units: credits are not a second-class reading. `active`
     * means "more is still arriving", which is what makes the chase read as a
     * live counter rather than a settle.
     */
    function costMoneyFigure(moneyRow, setting, h, active) {
      const animation = setting?.animation
      if (animation !== 'smooth' && animation !== 'roll') {
        return h('span', { className: 'dsc-amount' }, costAmountText(moneyRow, setting.currency, setting.decimals))
      }
      const Animated = animation === 'roll' ? CostRollAmount : CostSmoothAmount
      return h(Animated, {
        value: costValue(moneyRow, setting.currency),
        currency: setting.currency,
        decimals: setting.decimals,
        active: active === true,
      })
    }

    /**
     * A credit figure as an animatable node: whole number only.
     *
     * `currency: null` / `decimals: 0` reuse the money animation engine — with
     * no currency symbol it emits a bare integer, which is exactly what the
     * credit reading needs. The unit is rendered by the caller as a sibling so
     * the animation never has to rewrite it.
     */
    function costPointsFigure(value, setting, h, active) {
      const animation = setting?.animation
      if (animation !== 'smooth' && animation !== 'roll') {
        return h('span', { className: 'dsc-amount' }, costPointsIntegerText(value))
      }
      const Animated = animation === 'roll' ? CostRollAmount : CostSmoothAmount
      return h(Animated, {
        value,
        currency: null,
        decimals: 0,
        active: active === true,
      })
    }

    /**
     * `[≈][number][unit]` for a row that shows one credit reading.
     *
     * The dollar-free equivalent of {@link costPointsNode}: no title, no
     * wrapper, no badge — just the pieces a text row needs, each animatable.
     * Returns a single text node when the row must show a word instead.
     */
    function costPointsValue(summary, setting, t, active = false) {
      const value = costPointsNumber(summary)
      if (value === null) return [h('span', { className: 'dsc-amount' }, costPointsText(summary, t))]
      const nodes = []
      if (summary?.points?.estimated === true) nodes.push(h('span', { className: 'dsc-approx' }, '\u2248'))
      nodes.push(costPointsFigure(value, setting, h, active))
      nodes.push(h('span', { className: 'dsc-unit' }, t('cost.pointsUnit')))
      return nodes
    }

    /**
     * The credit figure: `[≈]<number><unit>` as three separate nodes.
     *
     * No icon any more (it read as decoration, not a unit); the unit word
     * follows the figure, translated per locale. Never carries 免 (§3.7.3).
     *
     * Returns null when the mode hides credits or the session spent none.
     */
    function costPointsNode(summary, setting, t, h, force = false, active = false) {
      const mode = costUnitMode(setting)
      // `force` lets `money` mode fall back to this node for an all-free
      // session, which has no money figure to show at all.
      if (mode === 'money' && force !== true) return null
      if (!costHasPoints(summary)) return null
      const value = costPointsNumber(summary)
      const nodes = costPointsValue(summary, setting, t, active)
      // The standalone pill adds the hover text and marks the unit; the estimate
      // marker also explains itself (money announces its ≈ through the currency
      // string, so hiding this one would make credits look exact).
      if (value !== null && summary?.points?.estimated === true) {
        nodes[0] = h('span', { className: 'dsc-approx', title: t('cost.pointsEstimate') }, '\u2248')
      }
      return h('span', { className: 'dsc-points', title: t('cost.pointsPanelHint'), 'data-unit': 'points' }, ...nodes)
    }

    /**
     * The money figure for a summary, with the 免 label in front when the
     * credits behind it were a gift.
     *
     * `moneyRow` is the figure to draw. In `money` mode the caller passes the
     * COMBINED money (own money + credits × plan rate) so the two units merge
     * into one same-dimension figure (§3.9.2); in `both`/`points` the money
     * half stays the own-money figure, never summed with credits.
     *
     * In `points` mode the money is still returned when the session spent no
     * credits: a money-only session has nothing else to show.
     */
    /**
     * One money reading: an optional 免 badge plus the amount.
     *
     * `withBadge` is decided by the CALLER, not by the summary: in `money` mode
     * the credit-derived part is a separate node the user can see, so it may
     * carry 免 on its own even when the session also paid real money (§3.9.2's
     * split). The direct-spend part never carries it.
     */
    function costMoneyPartNode(row, summary, setting, t, h, active, withBadge) {
      const badge = withBadge
        ? costGiftBadge(summary, t, h, { moneyRequests: 0 })
        : null
      return h('span', { className: 'dsc-money', 'data-unit': 'money' },
        badge, badge === null ? null : ' ', costMoneyFigure(row, setting, h, active))
    }

    /** Whether the money half is drawn at all under this mode. */
    function costShowsMoney(summary, setting) {
      if (costAllFree(summary)) return false
      return costUnitMode(setting) !== 'points' || !costHasPoints(summary)
    }

    /**
     * The money reading(s) for a mode.
     *
     * `money` mode splits the two billing kinds instead of summing them into one
     * number: `¥5.0000 + 免 ¥17.5000` says exactly which part is direct spend and
     * which part is converted credits. A single `¥22.5000` hides that — the user
     * could not tell how much of it was real money.
     *
     * `both`/`points` draw ONE money node (the direct spend, falling back to the
     * credit equivalent for a pure-credit session) because the credits already
     * have their own node there.
     */
    function costMoneyNodes(summary, setting, t, h, moneyRow, active) {
      if (!costShowsMoney(summary, setting)) return []
      const direct = costDirectMoneyRow(summary)
      const credit = costCreditMoneyRow(summary)
      if (costUnitMode(setting) === 'money') {
        const parts = []
        if (direct !== null) parts.push(costMoneyPartNode(direct, summary, setting, t, h, active, false))
        if (credit !== null) parts.push(costMoneyPartNode(credit, summary, setting, t, h, active, true))
        if (parts.length > 0) return joinWithSeparator(parts, h)
      }
      // One node: direct spend when there is any, else the credit equivalent.
      const own = direct ?? credit ?? moneyRow
      // Nothing was priced at all: no money to state (the credit node says 未知).
      if (costPointsUnpriced(summary) && costMoneyIsZero(own) === true) return []
      // A pure-credit session's money row is the gift/reset-cost reading, so it
      // carries the badge; a row with real spend does not.
      const withBadge = direct === null
      return [costMoneyPartNode(own, summary, setting, t, h, active, withBadge)]
    }

    /** Join nodes with the ` + ` separator (19 languages, no translation). */
    function joinWithSeparator(nodes, h) {
      const out = []
      nodes.forEach((node, index) => {
        if (index > 0) out.push(h('span', { className: 'dsc-unit-sep', 'aria-hidden': 'true' }, ' + '))
        out.push(node)
      })
      return out
    }

    /**
     * The DIRECT-API spend of a summary, or null when it has none.
     *
     * Requires the host's split (`money.cny`). An older host wire has only
     * `money.requests`, so this returns null and the caller falls back to the
     * merged total — the previous behaviour, which at least printed a number.
     */
    function costDirectMoneyRow(summary) {
      const direct = summary?.money
      if (direct === null || typeof direct !== 'object') return null
      const cny = direct.cny
      if (typeof cny !== 'number' || !Number.isFinite(cny) || cny <= 0) return null
      return { cny, usd: typeof direct.usd === 'number' ? direct.usd : null }
    }

    /**
     * The credit equivalent of a summary as money, or null when there is none.
     *
     * This is the "reset cost": what the consumed credits would have cost at the
     * configured plan rate. It is a conversion, not a charge.
     */
    function costCreditMoneyRow(summary) {
      const cny = summary?.points?.cny
      if (typeof cny !== 'number' || !Number.isFinite(cny) || cny <= 0) return null
      return { cny, usd: typeof summary?.points?.usd === 'number' ? summary.points.usd : null }
    }

    /**
     * Build the amount node(s) for a summary under the current display mode.
     *
     * `both` with both units present returns two nodes joined by a separator —
     * deliberately NOT one added figure, because money and credits are
     * different quantities (see `cost.unitMixedNote`). `money` merges the
     * credit equivalent into a single amount; `points` shows credits, falling
     * back to money when there are none.
     *
     * @param {boolean} [active] whether more usage is still arriving
     */
    function costAmountNodes(summary, setting, t, h, moneyRow, active = false) {
      const mode = costUnitMode(setting)
      const pointsNode = costPointsNode(summary, setting, t, h, false, active)
      const moneyNodes = costMoneyNodes(summary, setting, t, h, moneyRow, active)
      if (mode === 'money') {
        if (moneyNodes.length > 0) return moneyNodes
        // An all-free session has no money figure by design (a `¥0.0000` would
        // read as broken). `money` mode must still say something: fall back to
        // the credit reading, which states 免费.
        const fallback = costPointsNode(summary, setting, t, h, true, active)
        return fallback === null ? [] : [fallback]
      }
      if (mode === 'points') {
        if (pointsNode !== null) return [pointsNode]
        return moneyNodes
      }
      // both
      const nodes = [...moneyNodes]
      if (pointsNode !== null) {
        if (nodes.length > 0) nodes.push(h('span', { className: 'dsc-unit-sep', 'aria-hidden': 'true' }, ' + '))
        nodes.push(pointsNode)
      }
      return nodes
    }

    /** Whether a money row carries no actual amount. */
    function costMoneyIsZero(row) {
      if (row === null || row === undefined) return true
      if (typeof row !== 'object') return false
      const cny = row.cny
      return typeof cny === 'number' && Number.isFinite(cny) && cny === 0
    }

    /** Whether a mixed session should warn that the two figures are not summed. */
    function costUnitMixedNote(summary) {
      return summary?.display === 'mixed'
    }
