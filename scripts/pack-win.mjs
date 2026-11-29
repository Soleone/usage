import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { packager } from '@electron/packager'

const stage = await mkdtemp(join(tmpdir(), 'usage-tray-'))
try {
  for (const dir of ['desktop', 'dist', 'shared']) await cp(dir, join(stage, dir), { recursive: true })
  await writeFile(join(stage, 'package.json'), JSON.stringify({
    name: 'usage-tray', productName: 'Usage Tray', version: '0.1.0', main: 'desktop/main.mjs', type: 'module',
  }))
  console.log(await packager({
    dir: stage, name: 'Usage Tray', platform: 'win32', arch: 'x64', electronVersion: '43.1.0',
    out: 'release', overwrite: true, prune: false, asar: true,
  }))
} finally {
  await rm(stage, { recursive: true, force: true })
}
