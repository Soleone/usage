import { fileURLToPath } from "node:url"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import { viteSingleFile } from "vite-plugin-singlefile"

export default defineConfig(({ mode }) => ({
  base: "./",
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  plugins: [
    react(), tailwindcss(),
    ...(mode === "review" ? [viteSingleFile()] : []),
    // The desktop app's policy is in src-tauri/tauri.conf.json, since Tauri adds its IPC to it.
    ...(mode === "review" ? [{
      name: "usage-content-policy",
      transformIndexHtml(html: string) {
        const policy = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:"
        // The single-file plugin checks the raw CSP and does not decode HTML entities.
        return html.replace("<head>", `<head>\n    <meta http-equiv="Content-Security-Policy" content="${policy}">`)
      },
    }] : []),
  ],
  // Tauri expects the dev server on a fixed port.
  server: { port: 5173, strictPort: true },
}))
