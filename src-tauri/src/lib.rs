//! The tray, popup and usage polling live in the webview (src/tray.ts). Rust adds file access
//! outside the app's own folders and runs the official `agy usage --json` command for Google.

use std::{fs, io::ErrorKind, path::PathBuf, process::Command};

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

/// Runs `agy usage --json` and returns its stdout. Uses the official CLI so we never touch OAuth tokens.
#[tauri::command]
fn run_agy_usage() -> Result<String, String> {
  let mut command = Command::new("agy");
  command.args(["usage", "--json"]);
  #[cfg(windows)]
  {
    use std::os::windows::process::CommandExt;
    command.creation_flags(0x08000000); // CREATE_NO_WINDOW
  }
  let output = command.output().map_err(|error| {
    if error.kind() == ErrorKind::NotFound {
      "NOT_FOUND: Antigravity CLI (agy) not found. Install agy and run `agy login`.".into()
    } else {
      error.to_string()
    }
  })?;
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
    .invoke_handler(tauri::generate_handler![read_text, write_text, run_agy_usage, demo, quit])
    .run(tauri::generate_context!())
    .expect("error while running Usage Tray");
}
