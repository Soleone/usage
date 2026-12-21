import { trayValues, type Reading } from "../shared/usage.mjs"

// Past this age the number misleads more than it informs. The tooltip still shows the old reading with its time.
const MAX_AGE = 30 * 60_000

// Rasterize at the actual Windows notification-area size, including common DPI scales.
export function trayImage(reading: Reading, scale = 1) {
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = 16 * scale
  const ctx = canvas.getContext("2d")!
  ctx.scale(scale, scale)
  ctx.globalAlpha = reading.asOf === undefined ? 1 : 0.62
  const usage = reading.asOf !== undefined && Date.now() - reading.asOf > MAX_AGE ? undefined : reading.usage
  const { label, week } = usage ? trayValues(usage) : { label: "?", week: 0 }
  ctx.font = "bold 13px Arial, sans-serif"
  ctx.textAlign = "center"
  ctx.lineWidth = 1
  ctx.strokeStyle = "#141417"
  ctx.strokeText(label, 8, 11)
  ctx.fillStyle = reading.provider === "anthropic" ? "#ef956f" : reading.provider === "google" ? "#60a5fa" : "#ffffff"
  ctx.fillText(label, 8, 11)

  if (usage) {
    ctx.fillStyle = "#141417"
    ctx.fillRect(0, 12, 16, 4)
    ctx.fillStyle = "#76767d"
    ctx.fillRect(1, 13, 14, 2)
    if (week > 0) {
      ctx.fillStyle = "#ffffff"
      ctx.fillRect(1, 13, Math.max(1, Math.round(14 * week / 100)), 2)
    }
  }
  return canvas.toDataURL("image/png")
}
