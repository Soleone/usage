import { message, open } from "@tauri-apps/plugin-dialog"
import { providerNames, type Provider } from "../shared/usage.mjs"
import { findLogins, sourceNames, usageReadings } from "./providers.mjs"

type Readings = ReturnType<typeof usageReadings>
export type Logins = Partial<Record<Provider, { source: string, authFile?: string }>>

const title = "Usage Tray setup"
const check = "Check Windows logins"
const choose = "Choose file…"
const close = "Not now"

// shortcut: no progress while logins are checked, which usually takes a second. Add a progress
// window if slow providers make the wait confusing.
export async function chooseLogins(readings: Readings): Promise<Logins | null> {
  const choice = await message(
    "See your OpenAI, Anthropic, or Google subscription usage in the tray. Check for existing Windows logins (including Antigravity CLI), or choose a credentials file from WSL or a custom location. Usage Tray will not sign you in or change the files.",
    { title, buttons: { yes: check, no: choose, cancel: close } })
  if (choice === check) return checkLogins(readings)
  if (choice === choose) return checkFile(readings)
  return null
}

async function checkFile(readings: Readings) {
  const authFile = await open({ title: "Select a credentials file", filters: [{ name: "JSON credentials", extensions: ["json"] }] })
  return authFile ? checkLogins(readings, authFile) : null
}

async function checkLogins(readings: Readings, authFile?: string): Promise<Logins | null> {
  const results = await findLogins(readings, authFile)
  const working: Logins = {}
  const lines = results.map(({ provider, attempts }) => {
    const { entry, reading } = attempts.at(-1)!
    if (!reading.message) {
      working[provider as Provider] = entry
      const { fiveHour, sevenDay } = reading.usage!
      return `${providerNames[provider as Provider]} via ${sourceNames[entry.source]}: ${Math.round(fiveHour.left)}% left (5h), ${Math.round(sevenDay.left)}% left (7d).`
    }
    return [providerNames[provider as Provider], ...attempts.map(({ entry, reading }) => `  ${sourceNames[entry.source]}: ${reading.message}`)].join("\n")
  })
  const detail = lines.join("\n\n")
  if (Object.keys(working).length) {
    const use = "Use working logins"
    const choice = await message(`${detail}\n\nOnly the working logins above will be saved. Other settings stay as they are.`,
      { title, buttons: { ok: use, cancel: close } })
    return choice === use ? working : null
  }
  const again = authFile ? "Choose another file…" : "Check again"
  const choice = await message(`No working logins found.\n\n${detail}`,
    { title, kind: "warning", buttons: authFile ? { ok: again, cancel: close } : { yes: again, no: choose, cancel: close } })
  if (choice === choose || (authFile && choice === again)) return checkFile(readings)
  if (choice === again) return checkLogins(readings)
  return null
}
