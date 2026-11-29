import { ringValues, type Reading } from "../shared/usage.mjs"

// Rasterize at the actual Windows notification-area size, including common DPI scales.
export function trayImage(reading: Reading, scale = 1) {
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = 16 * scale
  const ctx = canvas.getContext("2d")!
  ctx.scale(scale, scale)
  ctx.globalAlpha = reading.asOf === undefined ? 1 : 0.62
  const { label, week, usable } = reading.usage ? ringValues(reading.usage) : { label: "?", week: 0, usable: -1 }
  const start = -Math.PI / 2
  const end = start + 2 * Math.PI
  const track = () => {
    ctx.beginPath()
    ctx.arc(8, 8, 6.9, start, end)
  }
  track()
  ctx.strokeStyle = "#141417"
  ctx.lineWidth = 2.1
  ctx.stroke()
  ctx.strokeStyle = "#818187"
  ctx.lineWidth = 1
  ctx.stroke()
  if (week > 0) {
    ctx.beginPath()
    ctx.arc(8, 8, 6.9, start, start + (end - start) * week / 100)
    ctx.lineWidth = 1.65
    ctx.lineCap = "round"
    ctx.strokeStyle = reading.provider === "anthropic" ? "#ef956f" : "#ffffff"
    ctx.stroke()
  }
  ctx.font = "bold 8px Arial, sans-serif"
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  ctx.lineWidth = 1.35
  ctx.strokeStyle = "#141417"
  ctx.strokeText(label, 8, 8.5)
  ctx.fillStyle = usable === 0 ? "#ff9c9c" : usable > 0 && usable <= 20 ? "#ffd27b" : "#ffffff"
  ctx.fillText(label, 8, 8.5)
  return canvas.toDataURL("image/png")
}
