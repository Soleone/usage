import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, screen, shell, Tray } from 'electron'
import { mkdirSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { providerNames, sampleReadings, trayScales } from '../shared/usage.mjs'
import { demoConfig, emptyConfig, parseConfig, usageReadings } from './providers.mjs'
import { chooseLogins } from './setup.mjs'
import { findUpdate } from './updates.mjs'

const demo = process.argv.includes('--demo')
const userData = join(app.getPath('appData'), demo ? 'Usage Tray Demo' : 'Usage Tray')
const configFile = join(userData, 'providers.json')
mkdirSync(userData, { recursive: true })
app.setPath('userData', userData)
const sample = demo ? sampleReadings() : null
let config = demo ? demoConfig : emptyConfig
let selected = config.defaultProvider
let reading = sample?.[selected] ?? { provider: 'openai', message: 'Checking usage…' }
let popup
let tray
let menu
let poll
let hoverTimer
let requestId = 0
let configError = false
let setupOpen = false
let checkingUpdates = false
const readings = usageReadings()

async function loadConfig() {
  const created = await writeFile(configFile, JSON.stringify(emptyConfig, null, 2) + '\n', { flag: 'wx' }).then(
    () => true,
    error => {
      if (error.code === 'EEXIST') return false
      throw error
    },
  )
  const value = parseConfig(JSON.parse((await readFile(configFile, 'utf8')).replace(/^\uFEFF/, '')))
  return { value, created }
}

function applyConfig(next) {
  config = next
  configError = false
  if (!Object.hasOwn(config.providers, selected)) selected = config.defaultProvider
}

async function setupProviders() {
  if (setupOpen) return
  setupOpen = true
  hidePopup()
  try {
    const working = await chooseLogins(readings)
    if (!working) return
    const next = {
      defaultProvider: config.defaultProvider ?? Object.keys(working)[0],
      providers: { ...config.providers, ...working },
    }
    await writeFile(configFile, JSON.stringify(next, null, 2) + '\n')
    applyConfig(next)
    void refresh()
  } catch {
    dialog.showErrorBox('Usage Tray setup', 'Could not finish setup. Check that providers.json is writable, then try Set up providers again.')
  } finally {
    setupOpen = false
  }
}

function update(next) {
  if (reading === next) return
  reading = next
  popup.webContents.send('usage:updated', reading)
}

async function refresh(retry = false) {
  clearTimeout(poll)
  const id = ++requestId
  const provider = selected ?? 'openai'
  if (sample) return update(sample[provider])
  if (configError) return update({ provider, message: 'Fix providers.json and reload providers from the tray menu.' })
  if (!selected) return update({ provider, message: 'Click to set up a provider.' })
  const entry = config.providers[provider]
  update(readings.cached(provider, entry) ?? { provider, message: 'Checking usage…' })
  const next = await readings.read(provider, entry, { retry })
  if (id !== requestId) return
  update(next)
  // Use a one-shot timer so neither the refresh jitter nor Retry-After is rounded to a minute tick.
  const delay = Math.min(2 ** 31 - 1, Math.max(0, readings.nextRefreshAt(provider, entry) - Date.now()))
  poll = setTimeout(() => void refresh(), delay)
}

function showPopup() {
  const bounds = tray.getBounds()
  const cursor = screen.getCursorScreenPoint()
  if (cursor.x < bounds.x || cursor.x >= bounds.x + bounds.width ||
      cursor.y < bounds.y || cursor.y >= bounds.y + bounds.height) return
  const { workArea } = screen.getDisplayMatching(bounds)
  const { width, height } = popup.getBounds()
  const x = Math.min(workArea.x + workArea.width - width, Math.max(workArea.x, bounds.x + bounds.width + 12 - width))
  const anchorY = bounds.y - height < workArea.y ? bounds.y + bounds.height : bounds.y - height
  const y = Math.max(workArea.y, Math.min(workArea.y + workArea.height - height, anchorY))
  popup.setPosition(x, y)
  popup.showInactive()
  // Windows can leave an always-on-top window behind normal ones, and showInactive doesn't raise it.
  popup.moveTop()
}

function hidePopup() {
  clearTimeout(hoverTimer)
  popup.hide()
}

function selectProvider(provider) {
  if (selected === provider) return
  selected = provider
  void refresh()
}

function cycleProvider() {
  const providers = Object.keys(config.providers)
  if (!providers.length && !configError) return void setupProviders()
  if (providers.length) selectProvider(providers[(providers.indexOf(selected) + 1) % providers.length])
}

async function checkForUpdates() {
  checkingUpdates = true
  const title = 'Usage Tray updates'
  const current = app.getVersion()
  try {
    const update = await findUpdate(current)
    if (!update) {
      await dialog.showMessageBox({ title, message: 'Usage Tray is up to date.', detail: `Installed version: ${current}` })
      return
    }
    const { response } = await dialog.showMessageBox({
      title, message: `Usage Tray ${update.version} is available.`,
      detail: `Installed version: ${current}\nDownload the new portable ZIP from GitHub Releases.`,
      buttons: ['Open release page', 'Close'], cancelId: 1, noLink: true,
    })
    if (response === 0) await shell.openExternal(update.url)
  } catch {
    dialog.showErrorBox(title, 'Could not check for updates or open the release page. Try again or visit github.com/Soleone/usage/releases.')
  } finally {
    checkingUpdates = false
  }
}

function openMenu() {
  if (setupOpen) return
  hidePopup()
  menu = Menu.buildFromTemplate([
    ...Object.keys(config.providers).map((provider) => ({
      label: providerNames[provider], type: 'radio', checked: selected === provider,
      click: () => selectProvider(provider),
    })),
    ...(selected ? [{ type: 'separator' }] : []),
    ...(!demo ? [
      { label: 'Set up providers…', enabled: !configError, click: () => void setupProviders() },
      { label: 'Edit providers…', click: async () => {
        const error = await shell.openPath(configFile)
        if (error) dialog.showErrorBox('Usage Tray settings', `Open this file in a text editor:\n${configFile}`)
      } },
      { label: 'Reload providers', click: async () => {
        try {
          const { value } = await loadConfig()
          applyConfig(value)
          void refresh(true)
        } catch {
          dialog.showErrorBox('Usage Tray settings', 'Could not load providers.json. Check its JSON, sources and defaultProvider. Previous settings are still active.')
        }
      } },
      { type: 'separator' },
      { label: 'Check for updates…', enabled: !checkingUpdates, click: () => void checkForUpdates() },
    ] : []),
    { label: 'Quit', click: () => app.quit() },
  ])
  tray.popUpContextMenu(menu)
}

async function start() {
  let firstRun = false
  if (!demo) {
    try {
      const { value, created } = await loadConfig()
      firstRun = created
      applyConfig(value)
      if (selected) reading = { provider: selected, message: 'Checking usage…' }
    } catch {
      configError = true
    }
  }
  popup = new BrowserWindow({
    width: 310, height: 180, show: false, frame: false, transparent: true,
    alwaysOnTop: true, focusable: false, resizable: false, skipTaskbar: true, hasShadow: false,
    webPreferences: { preload: fileURLToPath(new URL('./preload.cjs', import.meta.url)), sandbox: true },
  })
  popup.setIgnoreMouseEvents(true)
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
      tray.on('mouse-enter', () => { hoverTimer = setTimeout(showPopup, 350) })
      tray.on('mouse-leave', hidePopup)
      tray.on('click', cycleProvider)
      tray.on('double-click', cycleProvider)
      tray.on('right-click', openMenu)
    }
  })
  await popup.loadFile(fileURLToPath(new URL('../dist/index.html', import.meta.url)))
  void refresh()
  if (firstRun) void setupProviders()
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('window-all-closed', () => app.quit())
  app.on('before-quit', () => { requestId++; clearTimeout(poll); clearTimeout(hoverTimer); tray?.destroy() })
  app.whenReady().then(start).catch((error) => {
    dialog.showErrorBox('Usage Tray', error.message)
    app.quit()
  })
}
