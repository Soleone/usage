import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, screen, shell, Tray } from 'electron'
import { mkdirSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { providerNames, sampleReadings, trayScales } from '../shared/usage.mjs'
import { defaultConfig, parseConfig, readUsage } from './providers.mjs'

const demo = process.argv.includes('--demo')
const userData = join(app.getPath('appData'), demo ? 'Usage Tray Demo' : 'Usage Tray')
const configFile = join(userData, 'providers.json')
mkdirSync(userData, { recursive: true })
app.setPath('userData', userData)
const sample = demo ? sampleReadings() : null
let config = defaultConfig
let selected = config.defaultProvider
let reading = sample?.[selected] ?? { provider: selected, message: 'Checking usage…' }
let popup
let tray
let poll
let requestId = 0
let configError = false
const last = new Map()

async function loadConfig() {
  await writeFile(configFile, JSON.stringify(defaultConfig, null, 2) + '\n', { flag: 'wx' }).catch((error) => {
    if (error.code !== 'EEXIST') throw error
  })
  return parseConfig(JSON.parse((await readFile(configFile, 'utf8')).replace(/^\uFEFF/, '')))
}

function update(next) {
  reading = next
  popup.webContents.send('usage:updated', reading)
  updateTrayLabel()
}

function updateTrayLabel() {
  const five = reading.usage?.fiveHour.left
  const week = reading.usage?.sevenDay.left
  const limits = five === undefined ? 'No reading' : `5h: ${Math.round(five)}% left · 7d: ${Math.round(week)}% left`
  tray?.setToolTip(`${providerNames[reading.provider]}${demo ? ' (sample)' : ''}: ${limits}${reading.asOf === undefined ? '' : ' (stale)'}`)
}

async function refresh() {
  const id = ++requestId
  const provider = selected
  const old = last.get(provider)
  if (sample) return update(sample[provider])
  if (configError) return update({ provider, message: 'Fix providers.json and reload providers from the tray menu.' })
  if (reading.provider !== provider || !reading.usage) {
    update(old
      ? { provider, usage: old.usage, asOf: old.at }
      : { provider, message: 'Checking usage…' })
  }
  try {
    const usage = await readUsage(provider, config.providers[provider])
    if (id !== requestId) return
    last.set(provider, { usage, at: Date.now() })
    update({ provider, usage })
  } catch (error) {
    if (id !== requestId) return
    update({ provider, usage: old?.usage, asOf: old?.at, message: error.message })
  }
}

function showPopup(bounds) {
  if (popup.isVisible()) return popup.hide()
  const { workArea } = screen.getDisplayMatching(bounds)
  const { width, height } = popup.getBounds()
  const x = Math.min(workArea.x + workArea.width - width, Math.max(workArea.x, bounds.x + bounds.width + 12 - width))
  const y = Math.max(workArea.y, Math.min(workArea.y + workArea.height - height, bounds.y - height))
  popup.setPosition(x, y)
  popup.show()
  popup.focus()
}

function setMenu() {
  tray?.setContextMenu(Menu.buildFromTemplate([
    ...Object.keys(config.providers).map((provider) => ({
      label: providerNames[provider], type: 'radio', checked: selected === provider,
      click: () => {
        popup.hide()
        if (selected === provider) return
        selected = provider
        void refresh()
      },
    })),
    { type: 'separator' },
    ...(!demo ? [
      { label: 'Edit providers…', click: async () => {
        const error = await shell.openPath(configFile)
        if (error) dialog.showErrorBox('Usage Tray settings', `Open this file in a text editor:\n${configFile}`)
      } },
      { label: 'Reload providers', click: async () => {
        try {
          const next = await loadConfig()
          for (const key of last.keys()) {
            if (JSON.stringify(config.providers[key]) !== JSON.stringify(next.providers[key])) last.delete(key)
          }
          config = next
          configError = false
          if (!Object.hasOwn(config.providers, selected)) selected = config.defaultProvider
          reading = { provider: selected }
          setMenu()
          void refresh()
        } catch {
          dialog.showErrorBox('Usage Tray settings', 'Could not load providers.json. Check its JSON, sources and defaultProvider. Previous settings are still active.')
        }
      } },
      { type: 'separator' },
    ] : []),
    { label: 'Quit', click: () => app.quit() },
  ]))
}

async function start() {
  if (!demo) {
    try {
      config = await loadConfig()
      selected = config.defaultProvider
      reading = { provider: selected, message: 'Checking usage…' }
    } catch {
      configError = true
    }
  }
  popup = new BrowserWindow({
    width: 310, height: 140, show: false, frame: false, transparent: true,
    alwaysOnTop: true, resizable: false, skipTaskbar: true, hasShadow: false,
    webPreferences: { preload: fileURLToPath(new URL('./preload.cjs', import.meta.url)), sandbox: true },
  })
  popup.on('blur', () => popup.hide())
  popup.webContents.on('before-input-event', (event, input) => {
    if (input.key === 'Escape') {
      event.preventDefault()
      popup.hide()
    }
  })
  popup.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  popup.webContents.on('will-navigate', (event) => event.preventDefault())
  ipcMain.handle('usage:read', (event) => event.sender === popup.webContents ? reading : null)
  ipcMain.on('usage:icon', (event, images) => {
    if (event.sender !== popup.webContents || !Array.isArray(images) || images.length !== trayScales.length) return
    const icon = nativeImage.createEmpty()
    for (const [index, scaleFactor] of trayScales.entries()) {
      const dataURL = images[index]
      if (typeof dataURL !== 'string' || dataURL.length > 24_000 || !dataURL.startsWith('data:image/png;base64,')) return
      icon.addRepresentation({ scaleFactor, dataURL })
    }
    if (icon.isEmpty()) return
    if (tray) tray.setImage(icon)
    else {
      tray = new Tray(icon)
      tray.on('click', (_event, bounds) => showPopup(bounds))
      tray.on('right-click', () => popup.hide())
      updateTrayLabel()
      setMenu()
    }
  })
  await popup.loadFile(fileURLToPath(new URL('../dist/index.html', import.meta.url)))
  void refresh()
  if (!demo) poll = setInterval(() => void refresh(), 60_000)
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('window-all-closed', () => app.quit())
  app.on('before-quit', () => { clearInterval(poll); tray?.destroy() })
  app.whenReady().then(start).catch((error) => {
    dialog.showErrorBox('Usage Tray', error.message)
    app.quit()
  })
}
