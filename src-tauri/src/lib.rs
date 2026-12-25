//! The tray, popup and usage polling live in the webview (src/tray.ts). Rust adds file access
//! outside the app's own folders, runs the official `agy usage --json` command for Google, and
//! has Claude Code renew its own expired login.

use std::{
  ffi::OsStr,
  fs,
  io::ErrorKind,
  path::PathBuf,
  process::{Command, Output, Stdio},
  thread::sleep,
  time::{Duration, Instant},
};

/// The file's text, or None when it doesn't exist.
#[tauri::command]
fn read_text(path: PathBuf) -> Result<Option<String>, String> {
  match fs::read_to_string(path) {
    Ok(text) => Ok(Some(text)),
    Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
    Err(error) => Err(error.to_string()),
  }
}

#[tauri::command]
fn write_text(path: PathBuf, text: String) -> Result<(), String> {
  if let Some(dir) = path.parent() {
    fs::create_dir_all(dir).map_err(|error| error.to_string())?;
  }
  fs::write(path, text).map_err(|error| error.to_string())
}

/// Resolves the `agy` binary path: tries `agy` on PATH first, then common per-user install locations
/// so GUI launches (which may inherit a stale PATH without `%LOCALAPPDATA%\agy\bin`) still find it.
fn find_agy() -> PathBuf {
  #[cfg(windows)]
  {
    let candidates = [
      std::env::var_os("LOCALAPPDATA").map(|dir| PathBuf::from(dir).join("agy").join("bin").join("agy.exe")),
      std::env::var_os("USERPROFILE").map(|dir| PathBuf::from(dir).join(".local").join("bin").join("agy.exe")),
      std::env::var_os("LOCALAPPDATA").map(|dir| PathBuf::from(dir).join("Programs").join("agy").join("agy.exe")),
      std::env::var_os("LOCALAPPDATA").map(|dir| PathBuf::from(dir).join("Programs").join("antigravity").join("bin").join("agy.exe")),
    ];
    if let Some(path) = candidates.into_iter().flatten().find(|path| path.is_file()) {
      return path;
    }
  }
  #[cfg(not(windows))]
  {
    let candidates = [
      std::env::var_os("HOME").map(|dir| PathBuf::from(dir).join(".local").join("bin").join("agy")),
      Some(PathBuf::from("/usr/local/bin/agy")),
    ];
    if let Some(path) = candidates.into_iter().flatten().find(|path| path.is_file()) {
      return path;
    }
  }
  PathBuf::from("agy")
}

fn agy_usage_output(program: impl AsRef<OsStr>) -> std::io::Result<Output> {
  let mut command = Command::new(program);
  command.args(["usage", "--json"]);
  // agy's detached background updater runs `agy --version` in a new, visible console window.
  // Only the value "true" turns it off.
  command.env("AGY_CLI_DISABLE_AUTO_UPDATE", "true");
  #[cfg(windows)]
  {
    use std::os::windows::process::CommandExt;
    command.creation_flags(0x08000000); // CREATE_NO_WINDOW
  }
  command.output()
}

/// Runs `agy usage --json` and returns its stdout. Uses the official CLI so we never touch OAuth tokens.
#[tauri::command]
fn run_agy_usage() -> Result<String, String> {
  let output = match agy_usage_output("agy") {
    Ok(output) => output,
    Err(error) if error.kind() == ErrorKind::NotFound => {
      let fallback = find_agy();
      if fallback == PathBuf::from("agy") {
        return Err("NOT_FOUND: Antigravity CLI (agy) not found. Install agy and run `agy login`.".into());
      }
      agy_usage_output(&fallback).map_err(|retry_error| {
        if retry_error.kind() == ErrorKind::NotFound {
          "NOT_FOUND: Antigravity CLI (agy) not found. Install agy and run `agy login`.".into()
        } else {
          retry_error.to_string()
        }
      })?
    }
    Err(error) => return Err(error.to_string()),
  };
  if !output.status.success() {
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let detail = if !stderr.is_empty() { stderr } else { stdout };
    return Err(if detail.is_empty() {
      format!("agy exited with status {}.", output.status)
    } else {
      detail
    });
  }
  Ok(String::from_utf8_lossy(&output.stdout).into_owned())
}

fn find_claude() -> PathBuf {
  #[cfg(windows)]
  {
    let candidates = [
      std::env::var_os("USERPROFILE").map(|dir| PathBuf::from(dir).join(".local").join("bin").join("claude.exe")),
      std::env::var_os("APPDATA").map(|dir| PathBuf::from(dir).join("npm").join("claude.cmd")),
    ];
    if let Some(path) = candidates.into_iter().flatten().find(|path| path.is_file()) {
      return path;
    }
  }
  PathBuf::from("claude")
}

/// Claude Code renews an expired login when it starts. `/usage` is a local command, so this spends no quota.
#[tauri::command(async)]
fn renew_claude_login() -> Result<(), String> {
  let mut command = Command::new(find_claude());
  command.args(["-p", "/usage", "--no-session-persistence"]);
  // Skips the user's hooks, plugins and MCP servers.
  command.env("CLAUDE_CODE_SAFE_MODE", "1");
  command.current_dir(std::env::temp_dir());
  command.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
  #[cfg(windows)]
  {
    use std::os::windows::process::CommandExt;
    command.creation_flags(0x08000000); // CREATE_NO_WINDOW
  }
  let mut child = command.spawn().map_err(|error| error.to_string())?;
  let deadline = Instant::now() + Duration::from_secs(30);
  while child.try_wait().map_err(|error| error.to_string())?.is_none() {
    if Instant::now() >= deadline {
      child.kill().map_err(|error| error.to_string())?;
      return Err("Claude Code did not finish in time.".into());
    }
    sleep(Duration::from_millis(100));
  }
  Ok(())
}

/// Started with `--demo`, the app shows sample quotas and reads no credentials.
#[tauri::command]
fn demo() -> bool {
  std::env::args().any(|arg| arg == "--demo")
}

#[tauri::command]
fn quit(app: tauri::AppHandle) {
  app.exit(0);
}

pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_single_instance::init(|_, _, _| {}))
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_http::init())
    .plugin(tauri_plugin_opener::init())
    .plugin(tauri_plugin_updater::Builder::new().build())
    .invoke_handler(tauri::generate_handler![read_text, write_text, run_agy_usage, renew_claude_login, demo, quit])
    .run(tauri::generate_context!())
    .expect("error while running Usage Tray");
}
