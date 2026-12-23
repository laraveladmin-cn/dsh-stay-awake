// Module loader, constants and host interop helpers.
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
    // Build marker: lets a user confirm WHICH client bundle the host actually
    // loaded (right-click the pill → inspect → data-dsa-build). A stale bundle
    // is the one failure mode that looks exactly like "the fix did nothing".
    const CLIENT_BUILD = '0.18.8'
    const PACKAGE_NAME = '@laraveladmin/dsh-stay-awake'
    const REPO_URL = 'https://gitee.com/laravel-admin/dsh-stay-awake'
    const NPM_URL = `https://www.npmjs.com/package/${PACKAGE_NAME}/v/`
    const POLL_MIN_MS = 3000
    const POLL_MAX_MS = 60000
    // Host protocol this client understands: 14 adds the per-session completion
    // cue toggle (`soundPerSession` status + `set-sound-per-session` action),
    // 13 the indefinite manual hold
    // (`manualForever` status + `hold-forever` action), 12 the work-hours
    // country selector (legal holidays per country + holiday availability), 11
    // the zero-price state, 10 the xdpool credit display, 9 the work-hours cue
    // schedule and the preview `source` selector, 8 the cost statistics, 7
    // restore-previous-cue, 6 custom cue management, 5 donation channels, 4
    // the interface language override.
    //
    // The comparison is what surfaces `panel.staleHost`: a host that was not
    // restarted still serves the previous protocol, and the user is told to
    // reload instead of silently getting a stale interface.
    const PROTOCOL = 14
    // A protection indicator must never claim "holding" while it cannot prove it.
    const UNKNOWN_AFTER_FAILURES = 2
