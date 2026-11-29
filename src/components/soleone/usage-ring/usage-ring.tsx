import { cn } from "cn"
import { providerNames, trayValues, type Reading, type UsageWindow } from "../../../../shared/usage.mjs"
import { ClaudeLogo, OpenAILogo } from "./logos"

const LOGOS = { anthropic: ClaudeLogo, openai: OpenAILogo }
const MINUTE = 60_000
const DAY = 1440 * MINUTE

// Factory's @soleone/usage-ring tooltip, detached from hover for the tray's click interaction.
export function UsageTooltip({ provider, usage, asOf, message }: Reading) {
  const Logo = LOGOS[provider]
  const usable = usage ? trayValues(usage).usable : undefined
  const ink = usable === 0 ? "#a51d25" : usable !== undefined && usable <= 20 ? "#8a4b00" : undefined
  return (
    <section aria-label={`${providerNames[provider]} usage`} className="w-fit max-w-full rounded-md bg-foreground px-3 py-1.5 text-xs text-background shadow-lg">
      <div className="mb-1 flex items-center gap-1.5 font-semibold">
        <Logo className="size-3.5" style={{ color: provider === "anthropic" ? "#b65032" : undefined }} aria-hidden />
        {providerNames[provider]}
      </div>
      {usage && (
        <div className="flex items-start gap-7 whitespace-nowrap">
          <Tile label="5 hours" window={usage.fiveHour} ink={ink} />
          <Tile label="7 days" window={usage.sevenDay} withDay className="text-[0.8em] opacity-80" />
        </div>
      )}
      {asOf !== undefined && (
        <div className="mt-1 opacity-75">As of {clock(asOf, Date.now() - asOf > DAY)}, no newer reading</div>
      )}
      {message && <div className="max-w-64 opacity-80">{message}</div>}
    </section>
  )
}

/** One window as a tile led by the time until it resets, the thing you look for first. */
function Tile({ label, window, withDay, ink, className }: {
  label: string
  window: UsageWindow
  withDay?: boolean
  ink?: string
  className?: string
}) {
  const left = window.left <= 0 ? "empty" : `${Math.round(window.left)}% left`
  return (
    <div className={cn("grid", className)}>
      <span className="text-[0.75em] uppercase tracking-wider opacity-70">{label}</span>
      <span className="font-mono text-[1.6em] font-bold leading-tight tabular-nums" style={{ color: ink }}>
        {window.resets === undefined ? "Full" : until(window.resets)}
      </span>
      <span className="opacity-70">
        {window.resets === undefined ? "starts on first use" : `${clock(window.resets, withDay)} · ${left}`}
      </span>
    </div>
  )
}

function clock(at: number, withDay?: boolean) {
  return new Date(at).toLocaleString(undefined, {
    ...(withDay && { weekday: "short" }),
    hour: "numeric",
    minute: "2-digit",
  })
}

function until(at: number) {
  const minutes = Math.max(0, Math.round((at - Date.now()) / MINUTE))
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  const rest = String(minutes % 60).padStart(2, "0")
  return days ? `${days}d ${hours}h` : hours ? `${hours}h ${rest}m` : `${minutes}m`
}
