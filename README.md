# Usage Tray

See how much OpenAI and Anthropic subscription capacity you have left, right in the Windows tray.

[Try it in your browser](https://usage.soleone.xyz)

![Browser tray preview switching from the sample OpenAI quota to Anthropic, then back through the provider menu.](docs/media/usage-tray.webp)

## Try it with sample quotas

Run the [local browser preview](#development) to see an OpenAI reading on the first screen. Hover or focus the tray icon for reset times. Click or tap it to switch to Anthropic, or right-click it (Shift+F10 on the focused icon) to pick a provider. The taskbar and menu are simulated; the preview uses the same icon and tooltip as the Windows app. It uses sample readings only, without signing in or contacting either provider.

## Get the Windows app

Download `Usage-Tray-Windows-x64.zip` from [GitHub Releases](https://github.com/Soleone/usage/releases/latest). Extract the entire ZIP, then launch `Usage Tray.exe` from the extracted folder. It is portable and unsigned. The release also includes an [offline preview](https://github.com/Soleone/usage/releases/latest/download/Usage-Tray-Preview.html).

The Windows app only reads usage. It does not run agents, sign in for you, or renew credentials.

- **At a glance:** the number is 5-hour capacity left (white for OpenAI, orange for Anthropic). The neutral bar underneath is 7-day capacity left. `99` also covers a full 100%; if the week is empty, the number is `0` even when the 5-hour window has capacity. `?` means no reading. A faded icon means the last reading could not be refreshed; after 30 minutes without a new one, the number becomes `?` and the tooltip keeps the old reading with its time.
- **Hover** for the shared usage tooltip, with exact percentages and reset times. Move away to close it.
- **Left-click** to cycle through the configured providers.
- **Right-click** to pick a provider directly, edit provider settings, check for updates, or quit. Pin the icon in Windows taskbar settings if it appears in the overflow area.
- **Check for updates…** compares your version with the latest GitHub release. If a newer version is available, you can open its release page to download the ZIP. Nothing is installed automatically.

Run `& '.\Usage Tray.exe' --demo` in PowerShell to try the native tray with sample quotas, without reading credentials or contacting providers.

### Providers

On first launch, choose **Check Windows logins**. Usage Tray tries Codex then Pi for OpenAI, and Claude Code then Pi for Anthropic. It shows which logins returned live usage before you save them. A missing file means the client hasn't saved credentials at its usual location; a rejected login may need to be renewed by opening the client and using it, or signing in again there.

For a client in WSL or a custom location, choose **Choose file…**, select the provider and client, and paste the full path into the file picker. For example, `\\wsl.localhost\Ubuntu\home\you\.claude\.credentials.json`. You can add another provider or retry setup any time from **Set up providers…** in the tray menu. Upgrading doesn't change your existing choices.

For manual setup, right-click **Edit providers…** to open `%APPDATA%\Usage Tray\providers.json`. Save the file and choose **Reload providers**. Include only the providers you want in the menu. `defaultProvider` picks the startup selection. For example:

```json
{
  "defaultProvider": "openai",
  "providers": {
    "openai": { "source": "codex" },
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

Set `authFile` to an absolute path if the client stores credentials elsewhere, for example `"authFile": "C:/Users/you/.pi/agent/auth.json"`. For a client running in WSL, use a Windows-readable path; in JSON, UNC paths require escaped backslashes. Do not paste tokens into the settings file. Only the selected provider is polled, about every minute for OpenAI and every 5 minutes for Anthropic, which rate limits frequent checks. The app reads the original file without modifying it and sends the token only to its corresponding provider. The usage endpoints are the same undocumented endpoints Factory uses; they can change or reject some accounts. If auth expires, open the source client to renew it or sign in again there.

## Development

Install dependencies with `pnpm install --frozen-lockfile`, then run the browser preview:

```sh
pnpm demo
```

Open [http://127.0.0.1:4313](http://127.0.0.1:4313). `pnpm review` builds the same preview as `review/index.html`, which can be opened from disk or served as a static site. `pnpm exec showcase capture .` regenerates and checks the README loop. It needs [agent-browser](https://github.com/vercel-labs/agent-browser) with Chromium installed, `ffmpeg` with WebP support, `ffprobe`, and port 4313 free.

Run `pnpm check` for type checking and provider/usage tests with fake client credentials and intercepted requests. Use `pnpm pack:win` to build the Windows app. Copy the entire `release/Usage Tray-win32-x64/` folder to a local Windows drive (not `\\wsl.localhost\…`) before launching it.

Usage Tray adapts `@soleone/usage-ring` for a 16px tray icon and tooltip. Provider mappings follow Factory, with a Codex file option.

### Releasing

From a clean `main` branch with Git push access, run `pnpm release`. It prompts for a version bump, updates `package.json` and `CHANGELOG.md`, then commits, tags, and pushes. Use `pnpm release --dry-run` to preview without changing files or pushing.

Follow **Actions → Release** on GitHub for the test results and publication of the portable Windows ZIP and HTML preview.
