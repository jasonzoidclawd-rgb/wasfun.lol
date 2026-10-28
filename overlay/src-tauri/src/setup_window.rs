//! The setup guide: an ordinary window that lists what stops the overlay from
//! working on this PC and how to fix it. The overlay opens it when it finds a
//! problem, and the tray reopens it at any time. The page is the same bundle as
//! the overlay's; it picks the guide by the window's label.

use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

pub const SETUP_WINDOW: &str = "setup";
/// The page that asks whether to share games, and says what is sent.
pub const SHARING_WINDOW: &str = "sharing";

/// Shows the guide, creating its window on first use.
pub fn open(app: &AppHandle) -> tauri::Result<()> {
    open_window(app, SETUP_WINDOW, 640.0)
}

/// Shows the game-sharing page, creating its window on first use.
pub fn open_sharing(app: &AppHandle) -> tauri::Result<()> {
    open_window(app, SHARING_WINDOW, 600.0)
}

fn open_window(app: &AppHandle, label: &str, height: f64) -> tauri::Result<()> {
    if let Some(window) = app.get_webview_window(label) {
        window.show()?;
        window.unminimize()?;
        window.set_focus()?;
        return Ok(());
    }
    WebviewWindowBuilder::new(app, label, WebviewUrl::App("index.html".into()))
        .title("wasfun.lol")
        .inner_size(480.0, height)
        .min_inner_size(400.0, 460.0)
        .center()
        .focused(true)
        .build()?;
    Ok(())
}

/// Async so the window is built off the main thread, which is what the event
/// loop needs to be free to do the building.
#[tauri::command]
pub async fn open_setup_guide(app: AppHandle) -> Result<(), String> {
    open(&app).map_err(|error| error.to_string())
}

#[tauri::command]
pub fn close_setup_guide(app: AppHandle) {
    if let Some(window) = app.get_webview_window(SETUP_WINDOW) {
        let _ = window.close();
    }
}

#[tauri::command]
pub fn close_sharing(app: AppHandle) {
    if let Some(window) = app.get_webview_window(SHARING_WINDOW) {
        let _ = window.close();
    }
}

/// Windows' language settings, where an OCR language pack is added.
#[tauri::command]
pub fn open_language_settings() -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer.exe")
            .arg("ms-settings:regionlanguage")
            .spawn()
            .map(|_| ())
            .map_err(|error| error.to_string())
    }

    #[cfg(not(target_os = "windows"))]
    {
        Err("Language settings open on Windows only".to_string())
    }
}
