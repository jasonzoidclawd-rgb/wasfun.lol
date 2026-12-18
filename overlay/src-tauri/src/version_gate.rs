use std::{
    io::ErrorKind,
    path::Path,
    sync::atomic::{AtomicU8, Ordering},
    time::Duration,
};
use tauri::{AppHandle, Listener, Manager};
use tauri_plugin_updater::UpdaterExt;

const CHECKING: u8 = 0;
const CURRENT: u8 = 1;
const REQUIRED: u8 = 2;
const UNAVAILABLE: u8 = 3;
const EXEMPT: u8 = 4;
const BLOCKED_CHANNEL: u8 = 5;
static STATE: AtomicU8 = AtomicU8::new(CHECKING);
static RECOVERY_INSTALL: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

pub fn allowed() -> bool {
    matches!(STATE.load(Ordering::Acquire), CURRENT | EXEMPT)
}

#[tauri::command]
pub fn overlay_version_status() -> &'static str {
    match STATE.load(Ordering::Acquire) {
        CURRENT | EXEMPT => "current",
        REQUIRED => "required",
        UNAVAILABLE => "unavailable",
        BLOCKED_CHANNEL => "store",
        _ => "checking",
    }
}

pub fn recovery_command(name: &str) -> bool {
    matches!(
        name,
        "overlay_version_status"
            | "install_required_overlay"
            | "open_setup_guide"
            | "close_setup_guide"
            | "close_sharing"
            | "update_source"
            | "set_update_status"
    )
}

fn next(previous: u8, known_required: bool, update: Option<bool>) -> u8 {
    if known_required || previous == REQUIRED || update == Some(true) {
        REQUIRED
    } else if update == Some(false) {
        CURRENT
    } else {
        UNAVAILABLE
    }
}

fn found_marker(path: &Path) -> std::io::Result<bool> {
    match std::fs::metadata(path) {
        Ok(_) => Ok(true),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(false),
        Err(error) => Err(error),
    }
}

async fn stable_updates(app: &AppHandle) -> (bool, Option<tauri_plugin_updater::Update>) {
    // Tauri stops at the first valid response, even when that mirror is
    // behind. Ask each configured official endpoint independently.
    let config = &app.config().plugins.0;
    let Some(endpoints) = config
        .get("updater")
        .and_then(|v| v.get("endpoints"))
        .and_then(|v| v.as_array())
    else {
        return (false, None);
    };
    let mut checked = false;
    let mut offer = None;
    for endpoint in endpoints.iter().rev() {
        let Some(url) = endpoint.as_str().and_then(|s| s.parse().ok()) else {
            continue;
        };
        let Ok(builder) = app
            .updater_builder()
            .timeout(Duration::from_secs(10))
            .endpoints(vec![url])
        else {
            continue;
        };
        let Ok(updater) = builder.build() else {
            continue;
        };
        if let Ok(update) = updater.check().await {
            checked = true;
            if offer.is_none() {
                offer = update;
            }
        }
    }
    (checked, offer)
}

#[tauri::command]
pub async fn install_required_overlay(app: AppHandle) -> Result<(), String> {
    let _one_at_a_time = RECOVERY_INSTALL
        .try_lock()
        .map_err(|_| "An update is already installing")?;
    if crate::tray::update_source(app.clone()) != "release" || allowed() {
        return Err("Signed recovery is not available for this channel".into());
    }
    let (_, update) = stable_updates(&app).await;
    let update = update.ok_or("No update was offered by the trusted endpoints")?;
    update
        .download_and_install(|_, _| {}, || {})
        .await
        .map_err(|e| e.to_string())
}

pub fn start(app: AppHandle) {
    match crate::tray::update_source(app.clone()) {
        "store" => {
            // The standalone feed is not proof of Store availability. Do not
            // silently exempt packaged public builds from the required update.
            STATE.store(BLOCKED_CHANNEL, Ordering::Release);
            let _ = crate::setup_window::open(&app);
            return;
        }
        "local" if cfg!(debug_assertions) => {
            STATE.store(EXEMPT, Ordering::Release);
            return;
        }
        _ => {}
    }

    let wake = std::sync::Arc::new(tokio::sync::Notify::new());
    let from_tray = wake.clone();
    let tray_app = app.clone();
    app.listen(crate::tray::CHECK_FOR_UPDATES_EVENT, move |_| {
        if !allowed() {
            let _ = crate::setup_window::open(&tray_app);
        }
        from_tray.notify_one();
    });

    tauri::async_runtime::spawn(async move {
        let marker = app.path().app_data_dir().ok().map(|dir| {
            dir.join(format!(
                "overlay-update-required-{}",
                app.package_info().version
            ))
        });
        loop {
            let known = marker.as_deref().and_then(|p| found_marker(p).ok());
            let (checked, offer) = stable_updates(&app).await;
            let update = checked.then_some(offer.is_some());
            let previous = STATE.load(Ordering::Acquire);
            let status = if known.is_none() && previous != REQUIRED && update != Some(true) {
                UNAVAILABLE
            } else {
                next(previous, known == Some(true), update)
            };
            STATE.store(status, Ordering::Release);
            if status == REQUIRED {
                // Do not let an older mirror response undo a newer requirement.
                if let Some(path) = &marker {
                    if let Some(parent) = path.parent() {
                        let _ = std::fs::create_dir_all(parent);
                    }
                    if let Err(error) = crate::settings::write_whole(path, b"required\n") {
                        eprintln!("could not persist overlay update requirement: {error}");
                    }
                }
            }
            if status != CURRENT && (previous != status || previous == CHECKING) {
                let _ = crate::setup_window::open(&app);
            }
            let delay = if status == CURRENT { 15 * 60 } else { 60 };
            tokio::select! {
                _ = tokio::time::sleep(Duration::from_secs(delay)) => {},
                _ = wake.notified() => {},
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn offline_never_admits_and_successful_current_rechecks_recover() {
        assert_eq!(next(CHECKING, false, None), UNAVAILABLE);
        assert_eq!(next(CURRENT, false, None), UNAVAILABLE);
        assert_eq!(next(UNAVAILABLE, false, Some(false)), CURRENT);
    }

    #[test]
    fn known_requirement_survives_outage_older_mirror_and_restart() {
        assert_eq!(next(CURRENT, false, Some(true)), REQUIRED);
        assert_eq!(next(REQUIRED, false, None), REQUIRED);
        assert_eq!(next(REQUIRED, false, Some(false)), REQUIRED);
        assert_eq!(next(CHECKING, true, Some(false)), REQUIRED);
    }

    #[test]
    fn locked_ipc_only_allows_recovery() {
        assert!(recovery_command("update_source"));
        assert!(recovery_command("open_setup_guide"));
        assert!(!recovery_command("get_live_player_data"));
        assert!(!recovery_command("import_item_sets"));
        assert!(!recovery_command("record_offer_screen"));
    }
}
