const repository = 'Soleone/usage'

export async function findUpdate(currentVersion, request = fetch) {
  const response = await request(`https://api.github.com/repos/${repository}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json' },
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  })
  if (!response.ok) throw new Error(`GitHub returned HTTP ${response.status}`)
  const release = await response.json()
  const version = typeof release?.tag_name === 'string' && /^v(\d+\.\d+\.\d+)$/.exec(release.tag_name)?.[1]
  if (!version) throw new Error('GitHub returned an unexpected release tag')

  const installed = currentVersion.split('.').map(Number)
  const latest = version.split('.').map(Number)
  const difference = latest.map((part, index) => part - installed[index]).find(part => part !== 0)
  return difference > 0 ? { version, url: `https://github.com/${repository}/releases/tag/v${version}` } : null
}
