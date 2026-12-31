# Usage Tray

See how much OpenAI, Anthropic, and Google (Antigravity) subscription capacity you have left, right in the Windows tray.

[Try it in your browser](https://usage.soleone.xyz)

![Browser tray preview switching from the sample OpenAI quota to Anthropic, then back through the provider menu.](docs/media/usage-tray.webp)

## Try it with sample quotas

Run the [local browser preview](#development) to see an OpenAI reading on the first screen. Hover or focus the tray icon for reset times. Click or tap it to switch to Anthropic, or right-click it (Shift+F10 on the focused icon) to pick a provider. The taskbar and menu are simulated; the preview uses the same icon and tooltip as the Windows app. It uses sample readings only, without signing in or contacting either provider.

## Get the Windows app

Download `Usage-Tray-<version>-Windows-x64-setup.exe` from [GitHub Releases](https://github.com/Soleone/usage/releases/latest) and run it. It installs for your user only (about 4 MB) and uses the WebView2 runtime that ships with Windows. The installer isn't code-signed, so SmartScreen may ask you to confirm. The release also includes an [offline preview](https://github.com/Soleone/usage/releases/latest/download/Usage-Tray-Preview.html).

The Windows app only reads usage. It does not run agents, sign in for you, or renew credentials itself. When your Claude Code login expires (about every 8 hours), it starts Claude Code in the background to renew it, which uses no quota.

- **At a glance:** the number is 5-hour capacity left (white for OpenAI, orange for Anthropic, blue for Google). The neutral bar underneath is 7-day capacity left. `99` also covers a full 100%; if the week is empty, the number is `0` even when the 5-hour window has capacity. `?` means no reading. A faded icon means the last reading could not be refreshed; after 30 minutes without a new one, the number becomes `?` and the tooltip keeps the old reading with its time.
- **Hover** for the shared usage tooltip, with exact percentages and reset times. With two or more providers set up, the bottom section shows all of them at once. Move away to close it.
- **Left-click** to cycle through the configured providers.
- **Right-click** to pick a provider directly, edit provider settings, check for updates, or quit. Pin the icon in Windows taskbar settings if it appears in the overflow area.
- **Updates:** Usage Tray checks GitHub at startup and every 12 hours. When a newer version exists, the menu shows **Install Usage Tray x.y.z**; choosing it downloads the signed update, installs it and restarts the app. Otherwise the item is **Check for updates…**.

Run `& "$env:LOCALAPPDATA\Usage Tray\usage-tray.exe" --demo` in PowerShell to try the native tray with sample quotas, without reading credentials or contacting providers.

### What you need

Install and sign in to the client for each provider you want to see, on Windows:

| Provider | Install | Is the desktop app enough? |
| --- | --- | --- |
| OpenAI | Codex app or CLI, signed in with ChatGPT | The Codex app should be. The ChatGPT app is not Codex, so don't rely on it. |
| Anthropic | [Claude Code CLI](https://code.claude.com/docs/en/setup) (`claude`) | Don't rely on it. Usage Tray reads the CLI's login and runs the CLI to renew it. |
| Google | [Antigravity CLI](https://antigravity.google/docs/install/) (`agy`) | No, Usage Tray runs `agy` to read usage. |

A Pi login also works for OpenAI and Anthropic. If Codex is set to keep its login in the Windows credential store instead of `auth.json`, Usage Tray can't read it.

### Providers

On first launch, choose **Check Windows logins**. Usage Tray tries Codex then Pi for OpenAI, Claude Code then Pi for Anthropic, and `agy usage --json` (Antigravity CLI) for Google. It shows which logins returned live usage before you save them. A missing file means the client hasn't saved credentials at its usual location; a rejected login may need to be renewed by opening the client and using it, or signing in again there.

For a client in WSL or a custom location, choose **Choose file…** and paste the full path into the file picker. Usage Tray checks every login the file holds. For example, `\\wsl.localhost\Ubuntu\home\you\.claude\.credentials.json`. You can add another provider or retry setup any time from **Set up providers…** in the tray menu. Upgrading doesn't change your existing choices.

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
| Google | `agy` | Uses the official `agy usage --json` CLI (OS keyring) |

Set `authFile` to an absolute path if the client stores credentials elsewhere, for example `"authFile": "C:/Users/you/.pi/agent/auth.json"`. For a client running in WSL, use a Windows-readable path; in JSON, UNC paths require escaped backslashes. Do not paste tokens into the settings file. Every configured provider is polled, about every minute for OpenAI and every 5 minutes for Anthropic and Google. The OpenAI and Anthropic readers use the original credential files without modifying them and send each token only to its provider. Google uses the official `agy usage --json` CLI command instead of reading or reusing Antigravity OAuth tokens. An expired Claude Code login is renewed by running `claude -p /usage`, but only for the default Windows file. For any other login that expires, including one from WSL, open the source client to renew it or sign in again there (`agy login` for Google). **Reload providers** retries a failed reading right away, or at most once a minute while rate limited.

## Development

Install dependencies with `pnpm install --frozen-lockfile`, then run the browser preview:

```sh
pnpm demo
```

Open [http://127.0.0.1:4313](http://127.0.0.1:4313). `pnpm review` builds the same preview as `review/index.html`, which can be opened from disk or served as a static site. `pnpm exec showcase capture .` regenerates and checks the README loop. It needs [agent-browser](https://github.com/vercel-labs/agent-browser) with Chromium installed, `ffmpeg` with WebP support, `ffprobe`, and port 4313 free.

Run `pnpm check` for type checking and provider/usage tests with fake client credentials and intercepted requests.

The Windows app is [Tauri](https://tauri.app): the tray, popup and polling run in the popup's webview (`src/tray.ts`), and `src-tauri` adds file access for credentials. Tauri builds for the OS it runs on, so build on Windows: run `win-sync` here (copies to `D:\src\wsl\usage`), then `pnpm install` and `pnpm build:tauri` there in PowerShell. It writes the installer to `src-tauri\target\release\bundle\nsis`. Launch the app from Windows, not through WSL interop: started from a WSL shell, WebView2 fails with "Invalid window handle".

Usage Tray adapts `@soleone/usage-ring` for a 16px tray icon and tooltip. Provider mappings follow Factory, with a Codex file option.

### Releasing

From a clean `main` branch with Git push access, run `pnpm release`. It prompts for a version bump, updates `package.json` and `CHANGELOG.md`, then commits, tags, and pushes. Use `pnpm release --dry-run` to preview without changing files or pushing.

Follow **Actions → Release** on GitHub for the test results and publication of the signed installer, `latest.json` (which the in-app updater reads) and the HTML preview. The update signing key is in `$DATA/secrets/usage` and in the repo's Actions secrets `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.
