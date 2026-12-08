import assert from 'node:assert/strict'
import test from 'node:test'
import { findUpdate } from '../desktop/updates.mjs'

const release = tag_name => async () => Response.json({ tag_name })

test('offers the GitHub release page when a newer version is available', async () => {
  for (const tag of ['v0.1.10', 'v0.2.0', 'v1.0.0']) {
    assert.deepEqual(await findUpdate('0.1.9', release(tag)), {
      version: tag.slice(1),
      url: `https://github.com/Soleone/usage/releases/tag/${tag}`,
    })
  }
})

test('does not offer updates for the same version or an older release', async () => {
  assert.equal(await findUpdate('0.1.10', release('v0.1.10')), null)
  assert.equal(await findUpdate('0.1.10', release('v0.1.9')), null)
})

test('reports release lookup failures instead of treating them as up to date', async () => {
  await assert.rejects(findUpdate('0.1.9', async () => new Response(null, { status: 403 })), /HTTP 403/)
  await assert.rejects(findUpdate('0.1.9', release('v0.2.0-beta')), /unexpected release tag/)
})
