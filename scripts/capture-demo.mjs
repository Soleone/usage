import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { preview } from 'vite'

const exec = promisify(execFile)
const browser = (...args) => exec('agent-browser', ['--session', `usage-tray-capture-${process.pid}`, ...args])
const waitFor = (expression) => browser('wait', '--fn', expression, '--timeout', '10000')
const tray = '[aria-keyshortcuts="Shift+F10"]'
const showsUsage = (provider, fiveHour, sevenDay) => `(() => {
  const text = document.querySelector('#usage-preview [aria-label="${provider} usage"]')?.textContent
  return text?.includes('${fiveHour}% left') && text.includes('${sevenDay}% left')
})()`
const openAI = showsUsage('OpenAI', 68, 84)
const host = '127.0.0.1'
const port = 4313
const server = await preview({ build: { outDir: 'review' }, preview: { host, port, strictPort: true } })
const work = await mkdtemp(join(tmpdir(), 'usage-tray-capture-'))
const recording = join(work, 'usage-tray.webm')
const out = 'docs/media/usage-tray.webp'
const sheet = join(tmpdir(), 'usage-tray-frames.png')

try {
  await browser('open', 'about:blank')
  await browser('set', 'viewport', '960', '470')
  // The regular recorder holds still frames, which keeps each tooltip visible for the full pause.
  await browser('record', 'start', recording, `http://${host}:${port}/`)
  await waitFor(`document.fonts.status === 'loaded' && ${openAI}`)
  await browser('wait', '2300')
  await browser('hover', tray)
  await browser('click', tray)
  await waitFor(showsUsage('Anthropic', 17, 52))
  await browser('wait', '2500')
  await browser('press', 'Shift+F10')
  await waitFor(`document.querySelector('[role="menuitemradio"][aria-checked="true"]')?.textContent.trim() === 'Anthropic'`)
  await browser('wait', '1900')
  await browser('find', 'role', 'menuitemradio', 'click', '--name', 'OpenAI')
  await waitFor(openAI)
  await waitFor(`performance.getEntriesByType('resource').every(({ name }) => name.startsWith('data:'))`)
  await browser('wait', '2200')
  await browser('record', 'stop')

  const { stdout } = await exec('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', recording])
  const duration = Number(stdout)
  if (!(duration >= 8 && duration <= 30)) throw new Error(`Unexpected video duration: ${stdout.trim()} seconds`)
  await mkdir('docs/media', { recursive: true })
  await exec('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', recording,
    '-vf', 'scale=in_range=pc:out_range=tv', '-c:v', 'libwebp_anim', '-quality', '75', '-compression_level', '6', '-loop', '0', '-an', out])
  await exec('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', recording,
    '-vf', 'fps=1,scale=400:-2:in_range=pc,tile=3x3:padding=4', '-frames:v', '1', '-update', '1', sheet])
  console.log(`Recorded ${out}\nFrame sheet: ${sheet}`)
} finally {
  await browser('close').catch(() => {})
  await server.close()
  await rm(work, { recursive: true, force: true })
}
