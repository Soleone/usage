# Usage Tray

A Windows notification-area icon for OpenAI and Anthropic subscription limits. It only reads usage. It does not run agents, sign in for you, or renew credentials.

- **At a glance:** the number is 5-hour capacity left (white for OpenAI, orange for Anthropic). The neutral bar underneath is 7-day capacity left. `99` also covers a full 100%; if the week is empty, the number is `0` even when the 5-hour window has capacity. `?` means no reading. A faded icon means the last reading could not be refreshed.
- **Hover** for the shared usage tooltip, with exact percentages and reset times. Move away to close it.
- **Left-click** to cycle through the configured providers.
- **Right-click** to pick a provider directly, edit provider settings, or quit. Pin the icon in Windows taskbar settings if it appears in the overflow area.

## Quick design review

`pnpm install && pnpm review` builds `review/index.html`, a standalone HTML artifact with sample data. Open it directly in a browser, or run `pnpm dev`. Hover over the icon for details, left-click to cycle providers, or right-click (Shift+F10 on the focused icon) for the provider menu. The review uses the same icon rasterizer and tooltip markup as the Windows app; the taskbar and menu are simulated.

## Windows x64

Download `Usage-Tray-Windows-x64.zip` from [GitHub Releases](https://github.com/Soleone/usage/releases/latest). Extract the entire ZIP, then launch `Usage Tray.exe` inside the extracted folder. The release also includes a standalone `Usage-Tray-Preview.html` with sample data.

Build with `pnpm pack:win`. Copy the whole `release/Usage Tray-win32-x64/` folder to a local Windows drive (not `\\wsl.localhost\…`) and start `Usage Tray.exe` inside it. It's portable, not a signed installer. Run `& '.\Usage Tray.exe' --demo` in PowerShell to try the native tray without reading credentials or contacting providers.

### Providers

Right-click **Edit providers…** to open `%APPDATA%\Usage Tray\providers.json`. Save the file and choose **Reload providers**. Include only the providers you want in the menu. `defaultProvider` picks the startup selection. The default config is:

```json
{
  "defaultProvider": "openai",
  "providers": {
    "openai": { "source": "pi" },
    "anthropic": { "source": "claude-code" }
  }
}
```

| Provider | Source | Default file under your Windows home folder |
| --- | --- | --- |
| OpenAI | `pi` | `.pi/agent/auth.json` (`openai-codex`) |
| OpenAI | `codex` | `.codex/auth.json` (ChatGPT sign-in) |
| Anthropic | `claude-code` | `.claude/.credentials.json` |
| Anthropic | `pi` | `.pi/agent/auth.json` (`anthropic`) |

Set `authFile` to an absolute path if the client stores credentials elsewhere, for example `"authFile": "C:/Users/you/.pi/agent/auth.json"`. For a client running in WSL, use a Windows-readable path; in JSON, UNC paths require escaped backslashes. Do not paste tokens into the settings file. Only the selected provider is polled, once a minute and on switch. The app reads the original file without modifying it and sends the token only to its corresponding provider. The usage endpoints are the same undocumented endpoints Factory uses; they can change or reject some accounts. If auth expires, sign in again in the source client.

## Reuse

This takes Kit's Vite/React/Tailwind and shadcn Base Nova conventions, and adapts `@soleone/usage-ring` for a 16px tray icon and a hover tooltip. It does not bring in Kit's theme picker or Factory's job runner. Provider mappings follow Factory, with a Codex file option.

Run `pnpm check` for type checking and provider/usage tests. Tests use fake client credentials and intercepted requests.

## Releasing

Update `version` in `package.json`, commit on `main`, then push `main` and a matching annotated `v<version>` tag. GitHub Actions checks the version, runs the tests, and publishes the portable Windows ZIP and HTML preview.
