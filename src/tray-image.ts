import { trayValues, type Reading } from "../shared/usage.mjs"

// Rasterize at the actual Windows notification-area size, including common DPI scales.
export function trayImage(reading: Reading, scale = 1) {
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = 16 * scale
  const ctx = canvas.getContext("2d")!
  ctx.scale(scale, scale)
  ctx.globalAlpha = reading.asOf === undefined ? 1 : 0.62
  const { label, week, usable } = reading.usage ? trayValues(reading.usage) : { label: "?", week: 0, usable: -1 }
  ctx.font = "bold 13px Arial, sans-serif"
  ctx.textAlign = "center"
  ctx.lineWidth = 1
  ctx.strokeStyle = "#141417"
  ctx.strokeText(label, 8, 11)
  ctx.fillStyle = usable === 0 ? "#ff9c9c" : usable > 0 && usable <= 20 ? "#ffd27b" : "#ffffff"
  ctx.fillText(label, 8, 11)

  if (reading.usage) {
    ctx.fillStyle = "#141417"
    ctx.fillRect(0, 12, 16, 4)
    ctx.fillStyle = "#76767d"
    ctx.fillRect(1, 13, 14, 2)
    if (week > 0) {
      ctx.fillStyle = reading.provider === "anthropic" ? "#ef956f" : "#ffffff"
      ctx.fillRect(1, 13, Math.max(1, Math.round(14 * week / 100)), 2)
    }
  }
  return canvas.toDataURL("image/png")
}
