import { invoke } from "@tauri-apps/api/core"
import { getVersion } from "@tauri-apps/api/app"
import { CheckMenuItem, Menu, MenuItem, PredefinedMenuItem } from "@tauri-apps/api/menu"
import { dataDir, homeDir, join } from "@tauri-apps/api/path"
import { TrayIcon, type TrayIconEvent } from "@tauri-apps/api/tray"
import { cursorPosition, getCurrentWindow, monitorFromPoint, PhysicalPosition } from "@tauri-apps/api/window"
import { message } from "@tauri-apps/plugin-dialog"
import { fetch } from "@tauri-apps/plugin-http"
import { openPath } from "@tauri-apps/plugin-opener"
import { check, type Update } from "@tauri-apps/plugin-updater"
import { providerNames, sampleReadings, type Provider, type Reading } from "../shared/usage.mjs"
import { demoConfig, emptyConfig, parseConfig, usageReadings } from "./providers.mjs"
import { chooseLogins } from "./setup"
import { trayImage } from "./tray-image"

type Config = { defaultProvider: Provider | null, providers: Partial<Record<Provider, { source: string, authFile?: string }>> }

const readText = (path: string) => invoke<string | null>("read_text", { path })
const errorBox = (title: string, text: string) => message(text, { title, kind: "error" })

/** Runs the tray from the hidden popup window; `show` renders the selected reading and the overview of all configured providers. */
export async function startTray(show: (reading: Reading, overview: Reading[]) => void) {
  // Not at module level: the browser preview imports this file without a Tauri window.
  const popup = getCurrentWindow()
  const demo = await invoke<boolean>("demo")
  const configFile = await join(await dataDir(), "Usage Tray", "providers.json")
  // The http plugin adds the webview's Origin by default, and Anthropic rejects OAuth calls that carry one (401).
  // An empty Origin tells the plugin to drop it.
  const request = ((url, init) => fetch(url, { ...init, headers: { ...init?.headers, Origin: "" } })) as typeof fetch
  const readings = usageReadings({
    home: await homeDir(), readText, request,
    runAgyUsage: () => invoke<string>("run_agy_usage"),
    renewClaudeLogin: () => invoke<void>("renew_claude_login"),
  })
  const sample = demo ? sampleReadings() : null
  let config = (demo ? demoConfig : emptyConfig) as Config
  let selected = config.defaultProvider
  let reading: Reading
  const polls = new Map<Provider, ReturnType<typeof setTimeout>>()
  let hoverTimer: ReturnType<typeof setTimeout> | undefined
  let hoverId = 0
  let popupActive = false
  let requestId = 0
  let configError = false
  let setupOpen = false
  let update: Update | null = null

  async function loadConfig() {
    const text = await readText(configFile)
    if (text === null) await invoke("write_text", { path: configFile, text: JSON.stringify(emptyConfig, null, 2) + "\n" })
    return { value: parseConfig(text === null ? emptyConfig : JSON.parse(text.replace(/^\u{FEFF}/u, ""))) as Config, created: text === null }
  }

  function applyConfig(next: Config) {
    config = next
    configError = false
    if (!selected || !Object.hasOwn(config.providers, selected)) selected = config.defaultProvider
    void updateMenu()
  }

  async function setupProviders() {
    if (setupOpen) return
    setupOpen = true
    hidePopup()
    try {
      const working = await chooseLogins(readings)
      if (!working) return
      const next: Config = {
        defaultProvider: config.defaultProvider ?? Object.keys(working)[0] as Provider,
        providers: { ...config.providers, ...working },
      }
      await invoke("write_text", { path: configFile, text: JSON.stringify(next, null, 2) + "\n" })
      applyConfig(next)
      refresh()
    } catch {
      await errorBox("Usage Tray setup", "Could not finish setup. Check that providers.json is writable, then try Set up providers again.")
    } finally {
      setupOpen = false
    }
  }

  function readingOf(provider: Provider): Reading {
    return sample?.[provider] ?? readings.cached(provider, config.providers[provider]) ?? { provider, message: "Checking usage…" }
  }

  function selectedReading(): Reading {
    if (configError) return { provider: selected ?? "openai", message: "Fix providers.json and reload providers from the tray menu." }
    if (!selected) return { provider: "openai", message: "Click to set up a provider." }
    return readingOf(selected)
  }

  function render() {
    reading = selectedReading()
    show(reading, (Object.keys(config.providers) as Provider[]).map(readingOf))
    void setIcon()
  }

  async function setIcon() {
    const png = Uint8Array.from(atob(trayImage(reading, window.devicePixelRatio).split(",")[1]), (c) => c.charCodeAt(0))
    await tray.setIcon(png)
  }

  /** Restarts polling of every configured provider. */
  function refresh(retry = false) {
    polls.forEach(clearTimeout)
    polls.clear()
    const id = ++requestId
    render()
    if (sample) return
    for (const provider of Object.keys(config.providers) as Provider[]) void poll(provider, id, retry)
  }

  async function poll(provider: Provider, id: number, retry = false) {
    const entry = config.providers[provider]
    await readings.read(provider, entry, { retry })
    if (id !== requestId) return
    render()
    // Use a one-shot timer so neither the refresh jitter nor Retry-After is rounded to a minute tick.
    const delay = Math.min(2 ** 31 - 1, Math.max(0, readings.nextRefreshAt(provider, entry) - Date.now()))
    polls.set(provider, setTimeout(() => void poll(provider, id), delay))
  }

  async function showPopup({ rect }: TrayIconEvent, id: number) {
    const cursor = await cursorPosition()
    if (id !== hoverId) return
    const { position: icon, size: iconSize } = rect
    if (cursor.x < icon.x || cursor.x >= icon.x + iconSize.width ||
        cursor.y < icon.y || cursor.y >= icon.y + iconSize.height) {
      popupActive = false
      return
    }
    const monitor = await monitorFromPoint(cursor.x, cursor.y)
    if (id !== hoverId) return
    if (!monitor) {
      popupActive = false
      return
    }
    const { position: area, size: areaSize } = monitor.workArea
    const { width, height } = await popup.outerSize()
    if (id !== hoverId) return
    const x = Math.min(area.x + areaSize.width - width, Math.max(area.x, icon.x + iconSize.width + Math.round(12 * monitor.scaleFactor) - width))
    const below = icon.y - height < area.y
    // The window is taller than most tooltips, so the content sits at the edge next to the icon.
    document.documentElement.dataset.popupSide = below ? "below" : "above"
    const anchorY = below ? icon.y + iconSize.height : icon.y - height
    const y = Math.max(area.y, Math.min(area.y + areaSize.height - height, anchorY))
    await popup.setPosition(new PhysicalPosition(x, y))
    if (id !== hoverId) return
    await popup.show()
    // tao skips setAlwaysOnTop(true) when its cached flag is already set; toggling forces HWND_TOPMOST above the taskbar.
    await popup.setAlwaysOnTop(false)
    await popup.setAlwaysOnTop(true)
  }

  function schedulePopup(event: TrayIconEvent, force = false) {
    if (popupActive && !force) return
    clearTimeout(hoverTimer)
    popupActive = true
    const id = ++hoverId
    hoverTimer = setTimeout(() => {
      hoverTimer = undefined
      void showPopup(event, id)
    }, 350)
  }

  function hidePopup() {
    hoverId++
    popupActive = false
    clearTimeout(hoverTimer)
    hoverTimer = undefined
    void popup.hide()
  }

  function selectProvider(provider: Provider) {
    if (selected === provider) return
    selected = provider
    void updateMenu()
    render()
  }

  function cycleProvider() {
    const providers = Object.keys(config.providers) as Provider[]
    if (!providers.length && !configError) return void setupProviders()
    if (providers.length) selectProvider(providers[(providers.indexOf(selected!) + 1) % providers.length])
  }

  async function findUpdate() {
    update = await check().catch(() => null)
    await updateMenu()
  }

  // On Windows the installer quits Usage Tray and starts the new version.
  async function updateApp() {
    const title = "Usage Tray updates"
    try {
      update ??= await check()
      if (!update) return void message(`Usage Tray ${await getVersion()} is up to date.`, { title })
      await update.downloadAndInstall()
    } catch {
      await errorBox(title, "Could not check for or install the update. Try again or visit github.com/Soleone/usage/releases.")
    }
  }

  async function reloadProviders() {
    try {
      applyConfig((await loadConfig()).value)
      refresh(true)
    } catch {
      await errorBox("Usage Tray settings", "Could not load providers.json. Check its JSON, sources and defaultProvider. Previous settings are still active.")
    }
  }

  async function updateMenu() {
    const providers = await Promise.all((Object.keys(config.providers) as Provider[]).map((provider) => CheckMenuItem.new({
      text: providerNames[provider], checked: selected === provider, action: () => selectProvider(provider),
    })))
    const separator = () => PredefinedMenuItem.new({ item: "Separator" })
    const items = [
      ...providers,
      ...(providers.length ? [await separator()] : []),
      ...(!demo ? [
        await MenuItem.new({ text: "Set up providers…", enabled: !configError, action: () => void setupProviders() }),
        await MenuItem.new({ text: "Edit providers…", action: () => void openPath(configFile).catch(() =>
          errorBox("Usage Tray settings", `Open this file in a text editor:\n${configFile}`)) }),
        await MenuItem.new({ text: "Reload providers", action: () => void reloadProviders() }),
        await separator(),
        await MenuItem.new({ text: update ? `Install Usage Tray ${update.version}` : "Check for updates…", action: () => void updateApp() }),
      ] : []),
      await MenuItem.new({ text: "Quit", action: () => void invoke("quit") }),
    ]
    await tray.setMenu(await Menu.new({ items }))
  }

  await popup.setIgnoreCursorEvents(true)
  const tray = await TrayIcon.new({
    showMenuOnLeftClick: false,
    action: (event) => {
      // tray-icon 0.27 only starts its leave timer on Move, so Enter can get stuck and suppress later Enters.
      if (event.type === "Enter") schedulePopup(event, true)
      else if (event.type === "Move") schedulePopup(event)
      else if (event.type === "Leave") hidePopup()
      else if (event.type === "Click" && event.button !== "Left") hidePopup()
      else if (event.type === "Click" && event.buttonState === "Up") cycleProvider()
    },
  })
  let firstRun = false
  if (!demo) {
    try {
      const { value, created } = await loadConfig()
      firstRun = created
      applyConfig(value)
    } catch {
      configError = true
    }
  }
  await updateMenu()
  refresh()
  if (firstRun) void setupProviders()
  if (!demo) {
    void findUpdate()
    setInterval(() => void findUpdate(), 12 * 3_600_000)
  }
}
