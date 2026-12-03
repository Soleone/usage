import { useEffect, useState } from "react"
import { createRoot } from "react-dom/client"
import { BatteryFull, ChevronUp, Volume2, Wifi } from "lucide-react"
import { Corner, DownloadButton } from "@/components/live/corners"
import { Button } from "@/components/ui/button"
import { TooltipProvider } from "@/components/ui/tooltip"
import {
  ContextMenu, ContextMenuContent, ContextMenuGroup, ContextMenuLabel,
  ContextMenuRadioGroup, ContextMenuRadioItem, ContextMenuTrigger,
} from "@/components/ui/context-menu"
import { UsageTooltip } from "@/components/soleone/usage-ring/usage-ring"
import { providerNames, sampleReadings, trayScales, type Provider, type Reading } from "../shared/usage.mjs"
import { trayImage } from "./tray-image"
import "./index.css"

interface TrayBridge {
  getReading(): Promise<Reading>
  onReading(callback: (reading: Reading) => void): () => void
  setIcon(images: string[]): void
}

declare global {
  interface Window { usageTray?: TrayBridge }
}

function DesktopPopup({ bridge }: { bridge: TrayBridge }) {
  const [reading, setReading] = useState<Reading>()
  useEffect(() => {
    const unsubscribe = bridge.onReading(setReading)
    void bridge.getReading().then(setReading)
    return unsubscribe
  }, [bridge])
  useEffect(() => {
    if (reading) bridge.setIcon(trayScales.map((scale) => trayImage(reading, scale)))
  }, [bridge, reading])

  return reading && <main className="flex h-dvh items-end justify-end p-2 font-sans"><UsageTooltip {...reading} /></main>
}

function TrayPreview() {
  const [now] = useState(() => new Date())
  const [samples] = useState(() => sampleReadings(now.getTime()))
  const [provider, setProvider] = useState<Provider>("openai")
  const [showUsage, setShowUsage] = useState(true)
  const reading = samples[provider]
  const icon = trayImage(reading, window.devicePixelRatio)
  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col justify-center gap-5 px-5 pt-10 pb-24 font-sans sm:px-10">
      <header className="grid gap-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">Usage Tray</h1>
        <p className="text-sm text-muted-foreground">Simulated Windows taskbar with sample quotas. No sign-in or provider requests.</p>
      </header>
      <section aria-label="Interactive taskbar preview" className="overflow-hidden rounded-lg border border-border bg-muted">
        <div className="flex h-32 items-end justify-end p-4 sm:pr-40">
          {showUsage && <div id="usage-preview"><UsageTooltip {...reading} /></div>}
        </div>
        <div className="flex h-12 items-center justify-end gap-1 border-t border-border bg-background px-2 sm:px-4">
          <ChevronUp size={14} className="mx-2 text-muted-foreground" aria-hidden />
          <ContextMenu onOpenChange={(open) => { if (open) setShowUsage(false) }}>
            <ContextMenuTrigger render={
              <Button variant="ghost" size="icon-sm" className="cursor-pointer bg-muted" aria-describedby={showUsage ? "usage-preview" : undefined}
                aria-label={`${providerNames[provider]}: ${reading.usage?.fiveHour.left}% left for 5 hours, ${reading.usage?.sevenDay.left}% left for 7 days. Activate to cycle providers.`}
                aria-keyshortcuts="Shift+F10"
                onMouseEnter={() => setShowUsage(true)}
                onMouseLeave={() => setShowUsage(false)}
                onFocus={() => setShowUsage(true)}
                onBlur={() => setShowUsage(false)}
                onClick={() => {
                  setProvider((current) => current === "openai" ? "anthropic" : "openai")
                  setShowUsage(true)
                }}
                onKeyDown={(event) => {
                  if (event.key === "Escape") setShowUsage(false)
                  if (event.key !== "ContextMenu" && !(event.key === "F10" && event.shiftKey)) return
                  event.preventDefault()
                  const rect = event.currentTarget.getBoundingClientRect()
                  event.currentTarget.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: rect.left, clientY: rect.top }))
                }} />
            }>
              <img alt="" src={icon} width="16" height="16" />
            </ContextMenuTrigger>
            <ContextMenuContent side="top" align="end">
              <ContextMenuGroup>
                <ContextMenuLabel>Provider</ContextMenuLabel>
                <ContextMenuRadioGroup value={provider} onValueChange={(next) => {
                  setProvider(next)
                  setShowUsage(true)
                }}>
                  <ContextMenuRadioItem value="openai" closeOnClick>OpenAI</ContextMenuRadioItem>
                  <ContextMenuRadioItem value="anthropic" closeOnClick>Anthropic</ContextMenuRadioItem>
                </ContextMenuRadioGroup>
              </ContextMenuGroup>
            </ContextMenuContent>
          </ContextMenu>
          <div aria-hidden className="ml-1 flex items-center gap-2 px-2 text-foreground">
            <Wifi size={15} /><Volume2 size={15} /><BatteryFull size={17} />
          </div>
          <div aria-hidden className="w-18 px-1 text-right text-[11px] leading-tight tabular-nums">
            {now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}<br />
            {now.toLocaleDateString("en-GB")}
          </div>
        </div>
      </section>
      <footer className="grid gap-2 text-sm text-muted-foreground">
        <p>Hover or focus the icon for resets. Click or tap to switch. Right-click or press Shift+F10 for the menu.</p>
        <div className="flex flex-wrap justify-between gap-x-4 gap-y-2 text-xs">
          <p><strong className="font-medium text-foreground">Number</strong> 5h left <span className="mx-1">·</span> <strong className="font-medium text-foreground">Bar</strong> 7d left</p>
          <a className="underline underline-offset-4 hover:text-foreground" href="https://github.com/Soleone/usage">Source on GitHub</a>
        </div>
      </footer>
      <Corner side="left">
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          Theme
          <select className="rounded-md border border-input bg-background px-2 py-1 text-foreground focus-visible:outline-ring"
            defaultValue="neutral" onChange={(event) => { document.documentElement.dataset.theme = event.currentTarget.value }}>
            <option value="neutral">Neutral</option>
            <option value="gilt">Gilt</option>
          </select>
        </label>
      </Corner>
      <Corner side="right">
        <TooltipProvider>
          <DownloadButton href="https://github.com/Soleone/usage/releases/latest" />
        </TooltipProvider>
      </Corner>
    </main>
  )
}

const bridge = window.usageTray
if (!bridge) document.body.className = "bg-background text-foreground"
createRoot(document.getElementById("root")!).render(bridge ? <DesktopPopup bridge={bridge} /> : <TrayPreview />)
