//! The tray, popup and usage polling live in the webview (src/tray.ts). Rust adds file access
//! outside the app's own folders, which credentials and providers.json need.

use std::{fs, io::ErrorKind, path::PathBuf};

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
    .invoke_handler(tauri::generate_handler![read_text, write_text, demo, quit])
    .run(tauri::generate_context!())
    .expect("error while running Usage Tray");
}
