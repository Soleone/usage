/** @typedef {'openai' | 'anthropic' | 'google'} Provider */
/** @typedef {{left: number, resets?: number}} UsageWindow */
/** @typedef {{fiveHour: UsageWindow, sevenDay: UsageWindow}} Usage */
/** @typedef {{provider: Provider, usage?: Usage, asOf?: number, message?: string}} Reading */

export const providerNames = { openai: 'OpenAI', anthropic: 'Anthropic', google: 'Google' }

/** @param {Usage} usage */
export function trayValues({ fiveHour, sevenDay }) {
  const usable = sevenDay.left <= 0 ? 0 : fiveHour.left
  return { label: String(Math.min(99, Math.round(usable))), week: sevenDay.left, usable }
}

/** @param {number} now @returns {Record<Provider, Reading>} */
export function sampleReadings(now = Date.now()) {
  const hour = 3_600_000
  return {
    openai: {
      provider: 'openai',
      usage: { fiveHour: { left: 68, resets: now + 2.4 * hour }, sevenDay: { left: 84, resets: now + 3.25 * 24 * hour } },
    },
    anthropic: {
      provider: 'anthropic',
      usage: { fiveHour: { left: 17, resets: now + 0.6 * hour }, sevenDay: { left: 52, resets: now + 2.125 * 24 * hour } },
    },
    google: {
      provider: 'google',
      usage: { fiveHour: { left: 82, resets: now + 3.1 * hour }, sevenDay: { left: 71, resets: now + 4.5 * 24 * hour } },
    },
  }
}
