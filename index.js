/**
 * Stay awake — a DeepSeek Harness plugin that holds a system power assertion
 * only while unattended work is still running. The activation body lives in
 * lib/runtime/start.js so this entry stays a small, stable registration surface.
 */

import { start as startRuntime } from './lib/runtime/start.js'

export const inject = ['agents']

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {Record<string, unknown> | undefined} rawConfig
 */
export function apply(ctx, rawConfig) {
  return startRuntime(ctx, rawConfig, {})
}

/**
 * Activation body. `deps` is a test seam: production leaves it empty, tests
 * inject a fake power backend and a deterministic clock.
 *
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {Record<string, unknown> | undefined} rawConfig
 * @param {{ power?: object, sound?: object, platform?: string, statePath?: string | false, now?: () => number, setTimer?: Function, clearTimer?: Function, fetch?: typeof fetch, autoRefresh?: boolean }} deps
 */
export function start(ctx, rawConfig, deps = {}) {
  return startRuntime(ctx, rawConfig, deps)
}
