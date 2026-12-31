import { providerNames, trayValues, type Provider, type Reading, type UsageWindow } from "../../../../shared/usage.mjs"
import { ClaudeLogo, GoogleLogo, OpenAILogo } from "./logos"

const LOGOS = { anthropic: ClaudeLogo, openai: OpenAILogo, google: GoogleLogo }
const MINUTE = 60_000
const DAY = 1440 * MINUTE
const ROW = "grid grid-cols-[0.875rem_1fr_1fr] items-center gap-x-3"

// Factory's @soleone/usage-ring tooltip, with visibility controlled by the tray.
export function UsageTooltip({ reading, overview }: { reading: Reading; overview: Reading[] }) {
  const { provider, usage, asOf, message } = reading
  const usable = usage ? trayValues(usage).usable : undefined
  const ink = usable === undefined ? undefined : tone(usable)
  return (
    <section aria-label={`${providerNames[provider]} usage`} className="w-fit max-w-full rounded-md bg-foreground px-3 py-1.5 text-xs text-background shadow-lg">
      <div className="mb-1 flex items-center gap-1.5 font-semibold">
        <ProviderLogo provider={provider} />
        {providerNames[provider]}
      </div>
      {usage && (
        <div className="grid w-52 gap-1.5 whitespace-nowrap">
          <Section label="5 hours" at={usage.fiveHour.resets}>
            <span>Resets</span>
            <Countdown resets={usage.fiveHour.resets} ink={ink} />
          </Section>
          <div className="border-t border-background/15" />
          <Section label="7 days" at={usage.sevenDay.resets} withDay>
            <span>
              <span className="font-mono text-[1.6em] font-bold tabular-nums" style={{ color: tone(usage.sevenDay.left) }}>
                {Math.max(0, Math.round(usage.sevenDay.left))}%
              </span>{" "}
              left
            </span>
            <Countdown resets={usage.sevenDay.resets} />
          </Section>
          <div className="h-1.5 rounded-full bg-background/15">
            <div
              className="h-full rounded-full bg-background"
              style={{ width: `${Math.max(0, Math.min(100, usage.sevenDay.left))}%`, backgroundColor: tone(usage.sevenDay.left) }}
            />
          </div>
        </div>
      )}
      {asOf !== undefined && (
        <div className="mt-1 opacity-75">As of {clock(asOf, Date.now() - asOf > DAY)}, no newer reading</div>
      )}
      {message && <div className="max-w-52 opacity-80">{message}</div>}
      {overview.length > 1 && <Overview readings={overview} selected={provider} />}
    </section>
  )
}

function ProviderLogo({ provider }: { provider: Provider }) {
  const Logo = LOGOS[provider]
  return <Logo className="size-3.5" style={{ color: provider === "anthropic" ? "#b65032" : provider === "google" ? "#3b82f6" : undefined }} aria-hidden />
}

/** One row per provider with the percent left and time to reset of both windows. */
function Overview({ readings, selected }: { readings: Reading[]; selected: Provider }) {
  return (
    <div className="mt-2 grid w-52 gap-px whitespace-nowrap border-t border-background/15 pt-1.5">
      <div className={`${ROW} text-[0.85em] font-semibold uppercase tracking-wider opacity-60`}>
        <span className="col-start-2">5 hours</span>
        <span>7 days</span>
      </div>
      {readings.map(({ provider, usage, asOf, message }) => (
        <div
          key={provider}
          aria-label={providerNames[provider]}
          role="group"
          className={`${ROW} -mx-1.5 rounded-sm px-1.5 py-0.5 ${provider === selected ? "bg-background/10" : ""} ${asOf === undefined ? "" : "opacity-65"}`}
        >
          <ProviderLogo provider={provider} />
          {usage ? (
            <>
              <WindowStats left={trayValues(usage).usable} resets={usage.fiveHour.resets} blocked={usage.sevenDay.left <= 0} />
              <WindowStats {...usage.sevenDay} />
            </>
          ) : (
            <span className="col-span-2 truncate opacity-75">{message?.split(". ")[0].replace(/\.$/, "")}</span>
          )}
        </div>
      ))}
    </div>
  )
}

/** `blocked` hides the countdown when this window's reset would not free any capacity. */
function WindowStats({ left, resets, blocked }: UsageWindow & { blocked?: boolean }) {
  return (
    <span className="grid grid-cols-[4ch_6ch] items-baseline gap-1 font-mono tabular-nums">
      <span className="font-bold" style={{ color: tone(left) }}>{Math.round(left)}%</span>
      <span className="text-right text-[0.92em] opacity-70">{blocked ? "-" : resets === undefined ? "unused" : until(resets)}</span>
    </span>
  )
}

/** One window: a small caps heading with the reset clock time, then a line with its value and countdown. */
function Section({ label, at, withDay, children }: { label: string; at?: number; withDay?: boolean; children: React.ReactNode }) {
  return (
    <div className="grid gap-0.5">
      <div className="flex items-baseline justify-between opacity-60">
        <span className="text-[0.85em] font-semibold uppercase tracking-wider">{label}</span>
        {at !== undefined && <span>{clock(at, withDay)}</span>}
      </div>
      <div className="flex items-baseline justify-between">{children}</div>
    </div>
  )
}

function Countdown({ resets, ink }: { resets?: number; ink?: string }) {
  if (resets === undefined) return <span className="opacity-60">on first use</span>
  return (
    <span>
      in{" "}
      <span className="whitespace-pre font-mono text-[1.25em] font-bold tabular-nums" style={{ color: ink }}>
        {until(resets)}
      </span>
    </span>
  )
}

function tone(left: number) {
  return left <= 0 ? "#a51d25" : left <= 20 ? "#8a4b00" : undefined
}

function clock(at: number, withDay?: boolean) {
  return new Date(at).toLocaleString(undefined, {
    ...(withDay && { weekday: "short" }),
    hour: "numeric",
    minute: "2-digit",
  })
}

// Fixed width (" 3d06h", " 2h24m", "   36m") so the units of both countdowns line up when right aligned.
function until(at: number) {
  const minutes = Math.max(0, Math.round((at - Date.now()) / MINUTE))
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  const two = (n: number) => String(n).padStart(2, "0")
  const [major, minor] = days ? [`${days}d`, `${two(hours)}h`] : hours ? [`${hours}h`, `${two(minutes % 60)}m`] : ["", `${two(minutes)}m`]
  return `${major.padStart(3)}${minor}`
}
