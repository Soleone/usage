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
    {
      name: "usage-content-policy",
      apply: "build",
      transformIndexHtml(html) {
        const policy = mode === "review"
          ? "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:"
          : "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:"
        // The single-file plugin checks the raw CSP and does not decode HTML entities.
        return html.replace("<head>", `<head>\n    <meta http-equiv="Content-Security-Policy" content="${policy}">`)
      },
    },
  ],
}))
