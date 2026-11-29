import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'

const sources = {
  openai: ['pi', 'codex'],
  anthropic: ['claude-code', 'pi'],
}

export const defaultConfig = {
  defaultProvider: 'openai',
  providers: { openai: { source: 'pi' }, anthropic: { source: 'claude-code' } },
}

export function parseConfig(config) {
  const providers = Object.entries(config?.providers ?? {})
  if (!providers.length) throw new Error('Configure at least one provider.')
  for (const [provider, entry] of providers) {
    if (!Object.hasOwn(sources, provider) || !sources[provider].includes(entry?.source)) {
      throw new Error('Use a supported provider and credential source.')
    }
    if (entry.authFile !== undefined && (typeof entry.authFile !== 'string' || !isAbsolute(entry.authFile))) {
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

async function credentials(provider, { source, authFile = join(homedir(), ...paths[source]) }) {
  let auth
  try {
    auth = JSON.parse((await readFile(authFile, 'utf8')).replace(/^\uFEFF/, ''))
  } catch {
    throw new Error(`Cannot read ${source} credentials. Sign in there or check authFile in settings.`)
  }
  const token = source === 'pi' ? auth?.[provider === 'openai' ? 'openai-codex' : 'anthropic']?.access
    : source === 'codex' ? auth?.tokens?.access_token : auth?.claudeAiOauth?.accessToken
  if (typeof token !== 'string' || !token.trim()) {
    throw new Error(`No subscription login in ${source}. Sign in there first.`)
  }
  const accountId = source === 'pi' ? auth?.['openai-codex']?.accountId : auth?.tokens?.account_id
  return { token, accountId }
}

function windowLeft(used, resets) {
  if (!Number.isFinite(used) || !Number.isFinite(resets) || resets <= 0 || resets > 8.64e15) {
    throw new Error('Provider returned an unrecognized usage window.')
  }
  return { left: 100 - Math.min(100, Math.max(0, used)), resets }
}

// Match Factory's null-window convention: no quota window has started yet.
export function normalizeUsage(provider, data) {
  if (provider === 'openai') {
    const convert = (w) => w === null ? { left: 100 } : windowLeft(w?.used_percent, w?.reset_at * 1000)
    return { fiveHour: convert(data?.rate_limit?.primary_window), sevenDay: convert(data?.rate_limit?.secondary_window) }
  }
  const convert = (w) => w === null ? { left: 100 } : windowLeft(w?.utilization, Date.parse(w?.resets_at))
  return { fiveHour: convert(data?.five_hour), sevenDay: convert(data?.seven_day) }
}

// Same read-only subscription routes as Factory. The source CLI owns OAuth renewal.
export async function readUsage(provider, config, request = fetch) {
  const { token, accountId } = await credentials(provider, config)
  const openai = provider === 'openai'
  const url = openai ? 'https://chatgpt.com/backend-api/wham/usage' : 'https://api.anthropic.com/api/oauth/usage'
  const headers = { Authorization: `Bearer ${token}` }
  if (openai && typeof accountId === 'string' && accountId) headers['ChatGPT-Account-Id'] = accountId
  if (!openai) headers['anthropic-beta'] = 'oauth-2025-04-20'
  let response
  try {
    response = await request(url, { headers, signal: AbortSignal.timeout(10_000), redirect: 'error' })
  } catch {
    throw new Error('Could not reach the provider. Usage will retry in a minute.')
  }
  if (response.status === 401 || response.status === 403) {
    throw new Error(`Usage access denied. Sign in again in ${config.source}.`)
  }
  if (!response.ok) throw new Error(`Usage unavailable (${response.status}). Retrying in a minute.`)
  const data = await response.json().catch(() => null)
  return normalizeUsage(provider, data)
}