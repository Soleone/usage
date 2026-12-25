const minute = 60_000
// Anthropic's usage endpoint rate limits sustained polling.
const refreshInterval = { openai: minute, anthropic: 5 * minute, google: 5 * minute }
const jitter = (min, max) => min + Math.floor(Math.random() * (max - min + 1))

class UsageRateLimit extends Error {
  constructor(retryAfter) {
    super('Usage rate limited (429).')
    const at = /^\d+$/.test(retryAfter) ? Date.now() + Number(retryAfter) * 1000 : Date.parse(retryAfter)
    // Anthropic sends Retry-After: 0 while still limited. Treat it as no hint, so the backoff applies.
    this.retryAt = at > Date.now() ? at : null
  }
}

export const sources = {
  openai: ['codex', 'pi'],
  anthropic: ['claude-code', 'pi'],
  google: ['agy'],
}

/** @type {Record<string, string>} */
export const sourceNames = { codex: 'Codex', pi: 'Pi', 'claude-code': 'Claude Code', agy: 'Antigravity' }
export const emptyConfig = { defaultProvider: null, providers: {} }

export const demoConfig = {
  defaultProvider: 'openai',
  providers: { openai: { source: 'pi' }, anthropic: { source: 'claude-code' }, google: { source: 'agy' } },
}

export function parseConfig(config) {
  if (!config?.providers || typeof config.providers !== 'object' || Array.isArray(config.providers)) {
    throw new Error('providers must be an object.')
  }
  const providers = Object.entries(config.providers)
  if (!providers.length && config.defaultProvider === null) return config
  for (const [provider, entry] of providers) {
    if (!Object.hasOwn(sources, provider) || !sources[provider].includes(entry?.source)) {
      throw new Error('Use a supported provider and credential source.')
    }
    if (entry.authFile !== undefined && (typeof entry.authFile !== 'string' || !/^([a-z]:[\\/]|[\\/])/i.test(entry.authFile))) {
      throw new Error('Use an absolute path for authFile.')
    }
  }
  if (!Object.hasOwn(config.providers, config.defaultProvider)) {
    throw new Error('defaultProvider must be a configured provider.')
  }
  return config
}

const paths = {
  pi: ['.pi', 'agent', 'auth.json'],
  codex: ['.codex', 'auth.json'],
  'claude-code': ['.claude', '.credentials.json'],
}

const signIn = {
  pi: 'Sign in to Pi with your subscription.',
  codex: 'Install the Codex app or CLI and sign in with ChatGPT.',
  'claude-code': 'Install the Claude Code CLI, run `claude` and sign in. The Claude desktop app alone may not be enough.',
}

async function credentials(provider, { source, authFile }, io) {
  authFile ??= [io.home, ...paths[source]].join('/')
  let text
  let auth
  try {
    text = await io.readText(authFile)
    if (text !== null) auth = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    throw new Error(`Cannot read the credentials file. Check the path and that the file is valid JSON.`)
  }
  if (text === null) throw new Error(`Credentials file not found. ${signIn[source]}`)
  const token = source === 'pi' ? auth?.[provider === 'openai' ? 'openai-codex' : 'anthropic']?.access
    : source === 'codex' ? auth?.tokens?.access_token : auth?.claudeAiOauth?.accessToken
  if (typeof token !== 'string' || !token.trim()) {
    throw new Error(`No subscription login in this file. Sign in to ${sourceNames[source]} with your subscription.`)
  }
  const accountId = source === 'pi' ? auth?.['openai-codex']?.accountId : auth?.tokens?.account_id
  const expired = source === 'claude-code' && auth.claudeAiOauth.expiresAt <= Date.now()
  return { token, accountId, expired }
}

function windowLeft(used, resets) {
  if (!Number.isFinite(used) || !Number.isFinite(resets) || resets <= 0 || resets > 8.64e15) {
    throw new Error('Provider returned an unrecognized usage window.')
  }
  return { left: 100 - Math.min(100, Math.max(0, used)), resets }
}

function bucketLeft(bucket) {
  const frac = bucket?.remaining_fraction
  if (!Number.isFinite(frac)) throw new Error('Provider returned an unrecognized usage window.')
  const left = Math.min(100, Math.max(0, frac * 100))
  if (bucket?.reset_time === undefined || bucket?.reset_time === null || bucket?.reset_time === '') {
    return { left }
  }
  const resets = Date.parse(bucket.reset_time)
  if (!Number.isFinite(resets) || resets > 8.64e15) {
    throw new Error('Provider returned an unrecognized usage window.')
  }
  // agy reports epoch zero (1970-01-01T00:00:00Z) for an unused bucket whose window has not started.
  return resets <= 0 ? { left } : { left, resets }
}

// Match Factory's null-window convention: no quota window has started yet.
export function normalizeUsage(provider, data) {
  if (provider === 'openai') {
    const convert = (w) => w === null ? { left: 100 } : windowLeft(w?.used_percent, w?.reset_at * 1000)
    return { fiveHour: convert(data?.rate_limit?.primary_window), sevenDay: convert(data?.rate_limit?.secondary_window) }
  }
  if (provider === 'google') {
    const groups = data?.command?.data?.groups ?? data?.groups
    if (!Array.isArray(groups)) throw new Error('Provider returned an unrecognized usage window.')
    const allBuckets = groups.flatMap(g => Array.isArray(g?.buckets) ? g.buckets : [])
    const geminiGroup = groups.find(g => /gemini/i.test(`${g?.id ?? ''} ${g?.name ?? ''} ${g?.display_name ?? ''}`))
    const buckets = geminiGroup && Array.isArray(geminiGroup.buckets) ? geminiGroup.buckets : allBuckets
    const findBucket = (pattern) =>
      buckets.find(b => pattern.test(`${b?.id ?? ''} ${b?.name ?? ''} ${b?.window ?? ''}`))
      ?? allBuckets.find(b => pattern.test(`${b?.id ?? ''} ${b?.name ?? ''} ${b?.window ?? ''}`))
    const fiveHour = findBucket(/5h|five[_-]?hour/i)
    const sevenDay = findBucket(/weekly|7d|seven[_-]?day/i)
    if (!fiveHour || !sevenDay) throw new Error('Provider returned an unrecognized usage window.')
    return { fiveHour: bucketLeft(fiveHour), sevenDay: bucketLeft(sevenDay) }
  }
  const convert = (w) => w === null ? { left: 100 } : windowLeft(w?.utilization, Date.parse(w?.resets_at))
  return { fiveHour: convert(data?.five_hour), sevenDay: convert(data?.seven_day) }
}

/**
 * What reading usage needs from outside: the home folder, a credentials file reader that resolves
 * null for a missing file, fetch, an optional runner for `agy usage --json`, and an optional way to have
 * Claude Code renew the login in its default credentials file.
 * @typedef {{home: string, readText: (path: string) => Promise<string | null>, request: typeof fetch, runAgyUsage?: () => Promise<string>, renewClaudeLogin?: () => Promise<void>}} UsageIO
 */

// Same read-only subscription routes as Factory. The source CLI owns OAuth renewal.
/** @param {UsageIO} io */
export async function readUsage(provider, config, io) {
  if (provider === 'google') {
    if (!io.runAgyUsage) throw new Error('Antigravity CLI (agy) is not available here.')
    let stdout
    try {
      stdout = await io.runAgyUsage()
    } catch (error) {
      const raw = typeof error === 'string' ? error : error?.message ?? 'Could not run agy.'
      if (raw.startsWith('NOT_FOUND:')) throw new Error(raw.slice('NOT_FOUND:'.length).trim())
      if (/sign in|login|unauthenticated|api key/i.test(raw)) {
        throw new Error('Sign in to Antigravity CLI with `agy login` to view account usage.')
      }
      throw new Error(raw)
    }
    const data = (() => { try { return JSON.parse(stdout) } catch { return null } })()
    return normalizeUsage('google', data)
  }
  let login = await credentials(provider, config, io)
  // The CLI only renews its own default file, not a chosen one such as a WSL login.
  let renewable = config.source === 'claude-code' && !config.authFile && io.renewClaudeLogin
  const renew = async () => {
    renewable = undefined
    // The reread file shows whether renewal worked.
    await io.renewClaudeLogin().catch(() => {})
    login = await credentials(provider, config, io)
  }
  if (login.expired && renewable) await renew()
  if (login.expired) throw new Error(`Login expired. Open ${sourceNames[config.source]} to renew it or sign in again.`)
  let response = await requestUsage(provider, login, io)
  if (response.status === 401 && renewable) {
    await renew()
    response = await requestUsage(provider, login, io)
  }
  if (response.status === 401 || response.status === 403) {
    throw new Error(`Login rejected (${response.status}). Open ${sourceNames[config.source]} to renew it or sign in again.`)
  }
  if (response.status === 429) throw new UsageRateLimit(response.headers.get('Retry-After'))
  if (!response.ok) throw new Error(`Usage unavailable (${response.status}).`)
  const data = await response.json().catch(() => null)
  return normalizeUsage(provider, data)
}

async function requestUsage(provider, { token, accountId }, io) {
  const openai = provider === 'openai'
  const url = openai ? 'https://chatgpt.com/backend-api/wham/usage' : 'https://api.anthropic.com/api/oauth/usage'
  const headers = { Authorization: `Bearer ${token}` }
  if (openai && typeof accountId === 'string' && accountId) headers['ChatGPT-Account-Id'] = accountId
  if (!openai) headers['anthropic-beta'] = 'oauth-2025-04-20'
  try {
    return await io.request(url, { headers, signal: AbortSignal.timeout(10_000), maxRedirections: 0 })
  } catch {
    throw new Error('Could not reach the provider.')
  }
}

// Share readings and cooldowns between setup and polling for the same credential source.
/** @param {UsageIO} io */
export function usageReadings(io) {
  const entries = new Map()
  const keyFor = (provider, { source, authFile }) => JSON.stringify([provider, source, authFile])
  return {
    cached: (provider, config) => entries.get(keyFor(provider, config))?.reading,
    nextRefreshAt: (provider, config) => entries.get(keyFor(provider, config)).refreshAt,
    read(provider, config, { retry = false } = {}) {
      const key = keyFor(provider, config)
      const previous = entries.get(key)
      // A manual retry may skip a rate limit wait, since the login can have changed, but at most once a minute.
      const retryable = previous?.reading?.message && previous.refreshAt !== Infinity
        && (!previous.reading.rateLimited || Date.now() >= previous.triedAt + minute)
      if (previous && Date.now() < previous.refreshAt && !(retry && retryable)) return previous.result
      const entry = {
        reading: previous?.reading, at: previous?.at, rateLimits: previous?.rateLimits ?? 0, refreshAt: Infinity,
        triedAt: Date.now(),
      }
      entry.result = readUsage(provider, config, io).then(usage => {
        entry.at = Date.now()
        entry.rateLimits = 0
        entry.refreshAt = entry.at + refreshInterval[provider] + jitter(0, 10_000)
        entry.reading = { provider, usage }
        return entry.reading
      }, error => {
        const now = Date.now()
        let message = error.message
        const rateLimited = error instanceof UsageRateLimit
        if (rateLimited) {
          const backoff = Math.min(60 * minute, 10 * minute * 2 ** entry.rateLimits++)
          entry.refreshAt = Math.max(now + minute, error.retryAt ?? now + backoff) + jitter(5_000, 15_000)
          message += ' Waiting to retry.'
        } else {
          entry.refreshAt = now + minute + jitter(0, 10_000)
        }
        entry.reading = { provider, usage: entry.reading?.usage, asOf: entry.at, message, rateLimited }
        return entry.reading
      })
      entries.set(key, entry)
      return entry.result
    },
  }
}

// Without authFile it tries each client's usual location. A chosen file skips CLI-only sources like agy.
export function findLogins(readings, authFile) {
  const entries = Object.entries(sources).filter(([provider]) => !authFile || provider !== 'google')
  return Promise.all(entries.map(async ([provider, candidates]) => {
    const attempts = []
    for (const source of candidates) {
      const entry = authFile ? { source, authFile } : { source }
      const reading = await readings.read(provider, entry, { retry: true })
      attempts.push({ entry, reading })
      if (!reading.message || reading.rateLimited) break
    }
    return { provider, attempts }
  }))
}
