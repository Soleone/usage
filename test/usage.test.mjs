import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { defaultConfig, normalizeUsage, parseConfig, readUsage } from '../desktop/providers.mjs'
import { trayValues } from '../shared/usage.mjs'

const reset = 1_800_000_000_000
const codexUsage = { rate_limit: {
  primary_window: { used_percent: 32, reset_at: reset / 1000 },
  secondary_window: null,
} }

test('normalizes provider quotas to remaining percent and epoch milliseconds', () => {
  assert.deepEqual(normalizeUsage('openai', codexUsage), { fiveHour: { left: 68, resets: reset }, sevenDay: { left: 100 } })
  assert.deepEqual(normalizeUsage('anthropic', {
    five_hour: null, seven_day: { utilization: 104, resets_at: new Date(reset).toISOString() },
  }), { fiveHour: { left: 100 }, sevenDay: { left: 0, resets: reset } })
  assert.throws(() => normalizeUsage('openai', { rate_limit: {} }), /unrecognized usage window/)
})

test('weekly exhaustion makes the 5h balance unusable; full fits in two digits', () => {
  assert.deepEqual(trayValues({ fiveHour: { left: 68 }, sevenDay: { left: 0 } }), { label: '0', week: 0, usable: 0 })
  assert.deepEqual(trayValues({ fiveHour: { left: 100 }, sevenDay: { left: 100 } }), { label: '99', week: 100, usable: 100 })
})

test('settings limit sources to providers that understand them', () => {
  assert.equal(parseConfig(defaultConfig), defaultConfig)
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
    await readUsage(provider, { source, authFile }, async (url, options) => {
      assert.equal(options.headers.Authorization, `Bearer ${token}`)
      assert.equal(options.redirect, 'error')
      if (provider === 'openai') {
        assert.equal(url, 'https://chatgpt.com/backend-api/wham/usage')
        assert.equal(options.headers['ChatGPT-Account-Id'], account)
        return Response.json(codexUsage)
      }
      assert.equal(url, 'https://api.anthropic.com/api/oauth/usage')
      assert.equal(options.headers['anthropic-beta'], 'oauth-2025-04-20')
      return Response.json({ five_hour: null, seven_day: null })
    })
  }
})
