//! Tray menu and the `main` settings window.

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};

pub const MAIN_WINDOW_LABEL: &str = "main";
pub const MAIN_WINDOW_URL: &str = "/?window=main";
pub const MAIN_WINDOW_SIZE: (f64, f64) = (420.0, 600.0);
pub const CHECK_FOR_UPDATES_EVENT: &str = "check-for-updates";

pub const TRAY_OPEN_MAIN: &str = "open-main";
pub const TRAY_CHECK_UPDATES: &str = "check-updates";
pub const TRAY_QUIT: &str = "quit";

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct AppInfo {
    pub version: String,
    pub api_base: String,
}

pub fn resolve_api_base_string() -> String {
    let from_env = std::env::var("MAYHEM_API_BASE").ok();
    crate::member::resolve_api_base(from_env.as_deref())
        .map(|url| url.to_string().trim_end_matches('/').to_string())
        .unwrap_or_else(|_| crate::member::DEFAULT_API_BASE.to_string())
}

#[tauri::command]
pub fn get_app_info(app: AppHandle) -> AppInfo {
    AppInfo {
        version: app.package_info().version.to_string(),
        api_base: resolve_api_base_string(),
    }
}

/// Shows the `main` window, creating it when it does not exist yet.
pub fn show_main_window(app: &AppHandle) -> tauri::Result<()> {
    if let Some(window) = app.get_webview_window(MAIN_WINDOW_LABEL) {
        window.show()?;
        window.unminimize()?;
        window.set_focus()?;
        return Ok(());
    }
    let window = WebviewWindowBuilder::new(
        app,
        MAIN_WINDOW_LABEL,
        WebviewUrl::App(MAIN_WINDOW_URL.into()),
    )
    .title("wasfun.lol")
    .inner_size(MAIN_WINDOW_SIZE.0, MAIN_WINDOW_SIZE.1)
    .decorations(true)
    .resizable(false)
    .visible(true)
    .build()?;
    window.set_focus()?;
    Ok(())
}

pub fn handle_tray_menu_event(app: &AppHandle, id: &str) {
    match id {
        TRAY_OPEN_MAIN => {
            let _ = show_main_window(app);
        }
        TRAY_CHECK_UPDATES => {
            let _ = app.emit(CHECK_FOR_UPDATES_EVENT, ());
        }
        TRAY_QUIT => app.exit(0),
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn api_base_falls_back_to_the_default_site() {
        if std::env::var_os("MAYHEM_API_BASE").is_none() {
            assert_eq!(resolve_api_base_string(), "https://wasfun.lol");
        }
    }

    #[test]
    fn main_window_contract() {
        assert_eq!(MAIN_WINDOW_LABEL, "main");
        assert_eq!(MAIN_WINDOW_URL, "/?window=main");
        assert_eq!(MAIN_WINDOW_SIZE, (420.0, 600.0));
        assert_eq!(CHECK_FOR_UPDATES_EVENT, "check-for-updates");
    }
}
