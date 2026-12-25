import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { demoConfig, emptyConfig, findLogins, normalizeUsage, parseConfig, readUsage, usageReadings } from '../src/providers.mjs'
import { trayValues } from '../shared/usage.mjs'

const reset = 1_800_000_000_000
const io = (request, home = tmpdir(), runAgyUsage) => ({
  home, request, runAgyUsage, readText: path => readFile(path, 'utf8').catch(error => error.code === 'ENOENT' ? null : Promise.reject(error)),
})
const codexUsage = { rate_limit: {
  primary_window: { used_percent: 32, reset_at: reset / 1000 },
  secondary_window: null,
} }
const agyUsage = { command: { data: { groups: [
  { id: '3p', buckets: [{ id: '3p-5h', remaining_fraction: 0.1, reset_time: new Date(reset).toISOString() }] },
  { id: 'gemini', buckets: [
    { id: 'gemini-5h', remaining_fraction: 0.82, reset_time: new Date(reset).toISOString() },
    { id: 'gemini-weekly', remaining_fraction: 0.71, reset_time: '1970-01-01T00:00:00Z' },
  ] },
] } } }

test('normalizes provider quotas to remaining percent and epoch milliseconds', () => {
  assert.deepEqual(normalizeUsage('openai', codexUsage), { fiveHour: { left: 68, resets: reset }, sevenDay: { left: 100 } })
  assert.deepEqual(normalizeUsage('anthropic', {
    five_hour: null, seven_day: { utilization: 104, resets_at: new Date(reset).toISOString() },
  }), { fiveHour: { left: 100 }, sevenDay: { left: 0, resets: reset } })
  assert.deepEqual(normalizeUsage('google', agyUsage), { fiveHour: { left: 82, resets: reset }, sevenDay: { left: 71 } })
  assert.throws(() => normalizeUsage('openai', { rate_limit: {} }), /unrecognized usage window/)
  assert.throws(() => normalizeUsage('google', { command: { data: { groups: [] } } }), /unrecognized usage window/)
})

test('weekly exhaustion makes the 5h balance unusable; full fits in two digits', () => {
  assert.deepEqual(trayValues({ fiveHour: { left: 68 }, sevenDay: { left: 0 } }), { label: '0', week: 0, usable: 0 })
  assert.deepEqual(trayValues({ fiveHour: { left: 100 }, sevenDay: { left: 100 } }), { label: '99', week: 100, usable: 100 })
})

test('settings limit sources to providers that understand them', () => {
  assert.equal(parseConfig(demoConfig), demoConfig)
  assert.equal(parseConfig(emptyConfig), emptyConfig)
  assert.throws(() => parseConfig({ defaultProvider: 'openai', providers: {} }), /defaultProvider/)
  assert.throws(() => parseConfig({ defaultProvider: 'openai', providers: { openai: { source: 'claude-code' } } }), /supported provider/)
  assert.throws(() => parseConfig({ defaultProvider: 'openai', providers: { openai: { source: 'pi', authFile: 'relative.json' } } }), /absolute path/)
  assert.throws(() => parseConfig({ defaultProvider: 'openai', providers: { anthropic: { source: 'pi' } } }), /defaultProvider/)
})

test('reads existing client logins without refreshing them or following redirects', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'usage-test-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const authFile = join(dir, 'auth.json')
  const mockAuth = JSON.stringify({
    'openai-codex': { access: 'pi-openai-fixture', accountId: 'pi-account' },
    anthropic: { access: 'pi-anthropic-fixture' },
    tokens: { access_token: 'codex-fixture', account_id: 'codex-account' },
    claudeAiOauth: { accessToken: 'claude-code-fixture' },
  })
  await writeFile(authFile, mockAuth)
  for (const [provider, source, token, account] of [
    ['openai', 'pi', 'pi-openai-fixture', 'pi-account'],
    ['openai', 'codex', 'codex-fixture', 'codex-account'],
    ['anthropic', 'pi', 'pi-anthropic-fixture', undefined],
    ['anthropic', 'claude-code', 'claude-code-fixture', undefined],
  ]) {
    await readUsage(provider, { source, authFile }, io(async (url, options) => {
      assert.equal(options.headers.Authorization, `Bearer ${token}`)
      assert.equal(options.maxRedirections, 0)
      if (provider === 'openai') {
        assert.equal(url, 'https://chatgpt.com/backend-api/wham/usage')
        assert.equal(options.headers['ChatGPT-Account-Id'], account)
        return Response.json(codexUsage)
      }
      assert.equal(url, 'https://api.anthropic.com/api/oauth/usage')
      assert.equal(options.headers['anthropic-beta'], 'oauth-2025-04-20')
      return Response.json({ five_hour: null, seven_day: null })
    }))
  }
})

test('setup prefers a working local login and falls back when credentials are missing or rejected', async t => {
  const home = await mkdtemp(join(tmpdir(), 'usage-setup-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  await mkdir(join(home, '.pi', 'agent'), { recursive: true })
  await mkdir(join(home, '.codex'))
  await writeFile(join(home, '.pi', 'agent', 'auth.json'), JSON.stringify({
    'openai-codex': { access: 'pi-openai' }, anthropic: { access: 'pi-anthropic' },
  }))
  await writeFile(join(home, '.codex', 'auth.json'), JSON.stringify({ tokens: { access_token: 'codex' } }))
  const requests = []
  const readings = usageReadings(io(async (url, { headers }) => {
    requests.push(headers.Authorization)
    return url.includes('anthropic')
      ? Response.json({ five_hour: null, seven_day: null })
      : Response.json(codexUsage)
  }, home))
  const [openai, anthropic, google] = await findLogins(readings)
  assert.deepEqual(openai.attempts.map(({ entry }) => entry.source), ['codex'])
  assert.match(anthropic.attempts[0].reading.message, /file not found\. Install the Claude Code CLI/)
  assert.equal(anthropic.attempts[1].reading.usage.fiveHour.left, 100)
  assert.equal(google.attempts[0].entry.source, 'agy')
  assert.match(google.attempts[0].reading.message, /not available/)
  assert.deepEqual(await readings.read('openai', { source: 'codex' }), openai.attempts[0].reading)
  assert.deepEqual(requests.sort(), ['Bearer codex', 'Bearer pi-anthropic'])

  const rejected = usageReadings(io(async (_, { headers }) => headers.Authorization === 'Bearer codex'
    ? new Response(null, { status: 401 }) : Response.json(codexUsage), home))
  const [fallback] = await findLogins(rejected)
  assert.match(fallback.attempts[0].reading.message, /Login rejected \(401\)/)
  assert.equal(fallback.attempts[1].entry.source, 'pi')
  assert.equal(fallback.attempts[1].reading.usage.fiveHour.left, 68)

  const limited = usageReadings(io(async () => new Response(null, { status: 429 }), home))
  const [first] = await findLogins(limited)
  const [retry] = await findLogins(limited)
  assert.equal(first.attempts.length, 1)
  assert.match(first.attempts[0].reading.message, /429/)
  assert.strictEqual(retry.attempts[0].reading, first.attempts[0].reading)
})

test('a chosen file is checked for every login it holds', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'usage-file-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const authFile = join(dir, 'auth.json')
  await writeFile(authFile, JSON.stringify({ 'openai-codex': { access: 'pi-openai' }, anthropic: { access: 'pi-anthropic' } }))
  const readings = usageReadings(io(async url => url.includes('anthropic')
    ? Response.json({ five_hour: null, seven_day: null }) : Response.json(codexUsage)))
  const [openai, anthropic] = await findLogins(readings, authFile)
  assert.deepEqual(openai.attempts.map(({ entry }) => entry), [{ source: 'codex', authFile }, { source: 'pi', authFile }])
  assert.match(openai.attempts[0].reading.message, /No subscription login/)
  assert.equal(openai.attempts[1].reading.usage.fiveHour.left, 68)
  assert.deepEqual(anthropic.attempts.at(-1).entry, { source: 'pi', authFile })
})

test('switching providers shares pending reads, respects the refresh interval, and preserves stale quota on 429', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'usage-test-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const authFile = join(dir, 'auth.json')
  await writeFile(authFile, JSON.stringify({ 'openai-codex': { access: 'fixture' }, anthropic: { access: 'fixture' } }))
  const config = { source: 'pi', authFile }
  const minute = 60_000
  const start = Date.UTC(2026, 0, 1)
  let now = start
  t.mock.method(Date, 'now', () => now)
  let random = 0.5
  t.mock.method(Math, 'random', () => random)
  let openaiCalls = 0
  let anthropicCalls = 0
  const readings = usageReadings(io(async (url) => {
    if (url.includes('anthropic')) {
      anthropicCalls++
      return Response.json({ five_hour: null, seven_day: null })
    }
    switch (++openaiCalls) {
      case 2: return new Response(null, { status: 429, headers: { 'Retry-After': new Date(now + 2 * minute).toUTCString() } })
      case 3: return new Response(null, { status: 429 })
      default: return Response.json(codexUsage)
    }
  }))

  const [first, second] = await Promise.all([readings.read('openai', config), readings.read('openai', config)])
  assert.equal(first.usage.fiveHour.left, 68)
  assert.deepEqual(second, first)
  await readings.read('anthropic', config)
  assert.equal(readings.nextRefreshAt('openai', config), start + minute + 5000)
  now += minute + 5000 - 1
  assert.deepEqual(await readings.read('openai', config), first)
  assert.equal(openaiCalls, 1)

  now++
  const stale = await readings.read('openai', config)
  assert.deepEqual(stale.usage, first.usage)
  assert.equal(stale.asOf, start)
  assert.match(stale.message, /429/)
  assert.equal((await readings.read('anthropic', config)).usage.fiveHour.left, 100)
  assert.equal(anthropicCalls, 1)
  assert.equal(readings.nextRefreshAt('openai', config), now + 2 * minute + 10_000)
  now += 2 * minute + 10_000 - 1
  assert.deepEqual(await readings.read('openai', config), stale)
  assert.equal(openaiCalls, 2)

  now++
  random = 0.9
  assert.match((await readings.read('openai', config)).message, /429/)
  assert.equal(readings.nextRefreshAt('openai', config), now + 20 * minute + 14_000)
  now += 20 * minute + 14_000 - 1
  assert.equal((await readings.read('openai', config)).asOf, start)
  assert.equal(openaiCalls, 3)
  now++
  assert.deepEqual(await readings.read('openai', config), first)
  assert.equal(readings.nextRefreshAt('openai', config), now + minute + 9000)
  assert.equal(openaiCalls, 4)
})

test('Retry-After: 0 still backs off, doubling on each rate limit', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'usage-test-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const authFile = join(dir, 'auth.json')
  await writeFile(authFile, JSON.stringify({ anthropic: { access: 'fixture' } }))
  const config = { source: 'pi', authFile }
  const minute = 60_000
  let now = Date.UTC(2026, 0, 1)
  t.mock.method(Date, 'now', () => now)
  t.mock.method(Math, 'random', () => 0)
  const readings = usageReadings(io(async () => new Response(null, { status: 429, headers: { 'Retry-After': '0' } })))
  for (const wait of [10, 20, 40, 60, 60]) {
    await readings.read('anthropic', config)
    assert.equal(readings.nextRefreshAt('anthropic', config), now + wait * minute + 5000)
    now = readings.nextRefreshAt('anthropic', config)
  }
})

test('reads Google usage from the official agy CLI runner and maps auth/missing errors', async () => {
  const ok = await readUsage('google', { source: 'agy' }, io(async () => { throw new Error('unused') }, tmpdir(), async () => JSON.stringify(agyUsage)))
  assert.deepEqual(ok, { fiveHour: { left: 82, resets: reset }, sevenDay: { left: 71 } })

  await assert.rejects(
    readUsage('google', { source: 'agy' }, io(async () => { throw new Error('unused') }, tmpdir(), async () => {
      throw 'NOT_FOUND: Antigravity CLI (agy) not found. Install agy and run `agy login`.'
    })),
    /^Error: Antigravity CLI \(agy\) not found/,
  )

  await assert.rejects(
    readUsage('google', { source: 'agy' }, io(async () => { throw new Error('unused') }, tmpdir(), async () => {
      throw 'Error: Please sign in to view account usage.'
    })),
    /agy login/,
  )
})

test('has Claude Code renew an expired or rejected login once, only in its default file', async t => {
  const home = await mkdtemp(join(tmpdir(), 'usage-renew-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  await mkdir(join(home, '.claude'))
  const file = join(home, '.claude', '.credentials.json')
  const save = (accessToken, expiresAt) => writeFile(file, JSON.stringify({ claudeAiOauth: { accessToken, expiresAt } }))
  const later = Date.now() + 3_600_000
  let requests = []
  let renewals = 0
  const read = (config, renew) => {
    requests = []
    renewals = 0
    return readUsage('anthropic', { source: 'claude-code', ...config }, {
      ...io(async (_, { headers }) => {
        requests.push(headers.Authorization)
        return headers.Authorization === 'Bearer new'
          ? Response.json({ five_hour: null, seven_day: null }) : new Response(null, { status: 401 })
      }, home),
      renewClaudeLogin: async () => { renewals++; await renew() },
    })
  }

  await save('old', 1)
  assert.equal((await read({}, () => save('new', later))).fiveHour.left, 100)
  assert.deepEqual(requests, ['Bearer new'])

  await save('old', later)
  assert.equal((await read({}, () => save('new', later))).fiveHour.left, 100)
  assert.deepEqual(requests, ['Bearer old', 'Bearer new'])

  await save('old', later)
  await assert.rejects(read({}, async () => {}), /Login rejected \(401\)/)
  assert.equal(renewals, 1)

  await save('old', 1)
  await assert.rejects(read({}, () => Promise.reject('program not found')), /Login expired/)
  await assert.rejects(read({}, () => save('', 0)), /Sign in to Claude Code/)

  await save('old', 1)
  await assert.rejects(read({ authFile: file }, async () => {}), /Login expired/)
  assert.equal(renewals, 0)
  assert.deepEqual(requests, [])
})

test('a manual retry can skip a rate limit wait after a minute', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'usage-test-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const authFile = join(dir, 'auth.json')
  await writeFile(authFile, JSON.stringify({ anthropic: { access: 'fixture' } }))
  const config = { source: 'pi', authFile }
  let now = Date.UTC(2026, 0, 1)
  t.mock.method(Date, 'now', () => now)
  let limited = true
  const readings = usageReadings(io(async () => limited
    ? new Response(null, { status: 429 }) : Response.json({ five_hour: null, seven_day: null })))
  await readings.read('anthropic', config)
  limited = false
  now += 59_000
  assert.match((await readings.read('anthropic', config, { retry: true })).message, /429/)
  now += 1000
  assert.match((await readings.read('anthropic', config)).message, /429/)
  assert.equal((await readings.read('anthropic', config, { retry: true })).usage.fiveHour.left, 100)
})
