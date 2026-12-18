//! The tray icon: the only visible part of the app besides the game overlay.
//!
//! The menu shows one status line (what the overlay is doing, or what blocks
//! it) and has these actions: open the setup guide, toggle the on-screen
//! diagnostics, check for updates and exit, plus the switches for adding builds
//! to the game's shop, and the game-sharing terms. On macOS it also opens the Screen Recording settings,
//! because a missing grant hides the overlay along with its status. The
//! frontend writes the status line; the icon tooltip repeats it. Under "Check
//! for updates" a second line says which version runs and what the last check
//! found, so a check that finds nothing still answers. "Report a problem or
//! idea…" opens the site's report form in the player's browser, in the game's
//! language and naming this version; the overlay itself sends nothing.

use crate::settings::SettingsState;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use crate::tray_labels::{TrayLabels, TrayLabelsState};
use tauri::tray::{TrayIcon, TrayIconBuilder};
use tauri::{AppHandle, Emitter, Manager, Wry};

pub const TRAY_STATUS: &str = "status";
pub const TRAY_SETUP: &str = "setup";
pub const TRAY_VISIBILITY: &str = "visibility";
pub const TRAY_HIDE_KEY: &str = "hide-key";
pub const TRAY_DIAGNOSTICS: &str = "diagnostics";
pub const TRAY_ITEM_SETS: &str = "item-sets";
pub const TRAY_TEAMMATES: &str = "teammates";
pub const TRAY_BUILD_CARD: &str = "build-card";
pub const TRAY_SHARING: &str = "sharing";
pub const TRAY_SHARE_CARD: &str = "share-card";
pub const TRAY_CHECK_UPDATES: &str = "check-updates";
pub const TRAY_UPDATE_STATUS: &str = "update-status";
pub const TRAY_FEEDBACK: &str = "feedback";
pub const TRAY_QUIT: &str = "quit";
#[cfg(target_os = "macos")]
pub const TRAY_SCREEN_RECORDING: &str = "screen-recording";

/// System Settings › Privacy & Security › Screen Recording.
#[cfg(target_os = "macos")]
const SCREEN_RECORDING_SETTINGS: &str =
    "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture";

/// The site's report form (src/app/[locale]/feedback); English has no prefix.
fn feedback_url(language: Option<&str>, version: &str) -> String {
    let prefix = match language {
        None | Some("en") => String::new(),
        Some(code) => format!("/{code}"),
    };
    let version: String = version
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '+'))
        .collect();
    format!("{}{prefix}/feedback?source=overlay&version={version}", crate::member::DEFAULT_API_BASE)
}

pub const CHECK_FOR_UPDATES_EVENT: &str = "check-for-updates";
pub const TOGGLE_DIAGNOSTICS_EVENT: &str = "toggle-diagnostics";
/// Carries the build card mode word ("auto", "always", "hidden") to the overlay.
pub const BUILD_CARD_MODE_EVENT: &str = "build-card-mode";
/// Carries the item-sets toggle state (`bool`) to the overlay when flipped in the tray.
pub const ITEM_SETS_ENABLED_EVENT: &str = "item-sets-enabled";

/// Windows cuts a tray tooltip at 127 UTF-16 units; leave room for the title.
const MAX_STATUS_CHARS: usize = 90;
const IDLE_STATUS: &str = "Starting…";

/// The tray's item-set check mark, kept to show the setting after a click.
struct ItemSetsSwitch(CheckMenuItem<Wry>);

/// The tray's teammates check mark (`teammates.rs`).
struct TeammatesSwitch(CheckMenuItem<Wry>);

/// The tray's build card line, whose text names the mode a click leaves.
struct BuildCardSwitch(MenuItem<Wry>);

/// The line that picks the hide key, kept to change its text after a click.
struct HideKeySwitch(MenuItem<Wry>);

/// The fixed menu lines, kept to put them in the client's language (`set_tray_labels`).
struct TrayItems {
    setup: MenuItem<Wry>,
    diagnostics: MenuItem<Wry>,
    sharing: MenuItem<Wry>,
    share_card: MenuItem<Wry>,
    updates: MenuItem<Wry>,
    feedback: MenuItem<Wry>,
    quit: MenuItem<Wry>,
    screen_recording: Option<MenuItem<Wry>>,
}

/// The pieces of the tray the frontend updates after startup.
pub struct TrayHandles {
    status: MenuItem<Wry>,
    update_status: MenuItem<Wry>,
    icon: TrayIcon<Wry>,
}

/// A status line short enough for the tray tooltip.
pub fn clip_status(text: &str) -> String {
    let line = text.lines().next().unwrap_or("").trim();
    if line.chars().count() <= MAX_STATUS_CHARS {
        return line.to_string();
    }
    let mut clipped: String = line.chars().take(MAX_STATUS_CHARS - 1).collect();
    clipped.push('…');
    clipped
}

pub fn build(app: &AppHandle) -> tauri::Result<()> {
    // English until the overlay sends the words in the client's language (tray_labels.rs).
    let labels = TrayLabels::default();
    let status = MenuItem::with_id(app, TRAY_STATUS, IDLE_STATUS, false, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let setup = MenuItem::with_id(app, TRAY_SETUP, &labels.setup, true, None::<&str>)?;
    let hide_key = crate::visibility::key_in_force(
        crate::visibility::KEY_CHOICE_ON,
        &app.state::<SettingsState>().get().hide_key,
    );
    let visibility = MenuItem::with_id(
        app,
        TRAY_VISIBILITY,
        crate::visibility::menu_label(&labels, false, hide_key),
        true,
        None::<&str>,
    )?;
    let hide_key_switch = MenuItem::with_id(
        app,
        TRAY_HIDE_KEY,
        crate::visibility::key_menu_label(&labels, hide_key),
        true,
        None::<&str>,
    )?;
    let diagnostics = MenuItem::with_id(
        app,
        TRAY_DIAGNOSTICS,
        &labels.diagnostics,
        true,
        None::<&str>,
    )?;
    let item_sets = CheckMenuItem::with_id(
        app,
        TRAY_ITEM_SETS,
        &labels.item_sets,
        true,
        app.state::<SettingsState>().get().import_item_sets,
        None::<&str>,
    )?;
    let teammates = CheckMenuItem::with_id(
        app,
        TRAY_TEAMMATES,
        &labels.teammates,
        true,
        app.state::<SettingsState>().get().teammate_scores,
        None::<&str>,
    )?;
    let build_card = MenuItem::with_id(
        app,
        TRAY_BUILD_CARD,
        app.state::<SettingsState>().get().build_card.menu_label(&labels),
        true,
        None::<&str>,
    )?;
    let sharing = MenuItem::with_id(app, TRAY_SHARING, &labels.sharing, true, None::<&str>)?;
    let share_card = MenuItem::with_id(app, TRAY_SHARE_CARD, &labels.share_card, true, None::<&str>)?;
    let updates = MenuItem::with_id(
        app,
        TRAY_CHECK_UPDATES,
        &labels.check_updates,
        true,
        None::<&str>,
    )?;
    let update_status = MenuItem::with_id(
        app,
        TRAY_UPDATE_STATUS,
        version_line(&app.package_info().version.to_string()),
        false,
        None::<&str>,
    )?;
    let feedback = MenuItem::with_id(app, TRAY_FEEDBACK, &labels.feedback, true, None::<&str>)?;
    let quit = MenuItem::with_id(app, TRAY_QUIT, &labels.exit, true, None::<&str>)?;
    let menu = Menu::with_items(
        app,
        &[
            &status,
            &separator,
            &setup,
            &visibility,
            &diagnostics,
            &item_sets,
            &teammates,
            &build_card,
            &sharing,
            &share_card,
            &PredefinedMenuItem::separator(app)?,
            &updates,
            &update_status,
            &PredefinedMenuItem::separator(app)?,
            &feedback,
            &quit,
        ],
    )?;
    // Off until membership exists (`visibility::KEY_CHOICE_ON`); right after
    // the hide line, before the Mac-only line is put in above both.
    if crate::visibility::KEY_CHOICE_ON {
        menu.insert(&hide_key_switch, 4)?;
    }
    #[cfg(target_os = "macos")]
    let screen_recording = {
        let item = MenuItem::with_id(app, TRAY_SCREEN_RECORDING, &labels.screen_recording, true, None::<&str>)?;
        menu.insert(&item, 3)?;
        Some(item)
    };
    #[cfg(not(target_os = "macos"))]
    let screen_recording: Option<MenuItem<Wry>> = None;

    let mut builder = TrayIconBuilder::with_id("wasfun")
        .menu(&menu)
        .tooltip(tooltip(IDLE_STATUS))
        .on_menu_event(|app, event| handle_menu_event(app, event.id.as_ref()));
    if let Some(icon) = app.default_window_icon().cloned() {
        builder = builder.icon(icon);
    }
    let icon = builder.build(app)?;

    app.manage(TrayHandles {
        status,
        update_status,
        icon,
    });
    app.manage(TrayItems {
        setup,
        diagnostics,
        sharing,
        share_card,
        updates,
        feedback,
        quit,
        screen_recording,
    });
    app.manage(TrayLabelsState::default());
    app.manage(ItemSetsSwitch(item_sets));
    app.manage(TeammatesSwitch(teammates));
    app.manage(BuildCardSwitch(build_card));
    app.manage(HideKeySwitch(hide_key_switch));
    app.manage(crate::visibility::ToggleItem(visibility));
    Ok(())
}

fn tooltip(status: &str) -> String {
    format!("wasfun.lol\n{status}")
}

/// The update line before the frontend's first check.
fn version_line(version: &str) -> String {
    format!("Version {version}")
}

/// Whether this build can install updates: release builds carry the updater's
/// public key; a build made on the player's own computer has none, and the
/// updater would refuse every download.
fn has_updater_key(plugins: &tauri::utils::config::PluginConfig) -> bool {
    plugins
        .0
        .get("updater")
        .and_then(|updater| updater.get("pubkey"))
        .and_then(|key| key.as_str())
        .is_some_and(|key| !key.trim().is_empty())
}

fn handle_menu_event(app: &AppHandle, id: &str) {
    match id {
        TRAY_SETUP => {
            // Built off the event loop's thread, which the new window needs free.
            let app = app.clone();
            tauri::async_runtime::spawn(async move {
                let _ = crate::setup_window::open(&app);
            });
        }
        TRAY_VISIBILITY => crate::visibility::toggle(app),
        TRAY_HIDE_KEY => {
            // Home → End → Page Up → Page Down → Ctrl+Shift+H → Home. Nothing
            // changes (line included) if the choice cannot be saved.
            if let Some(next) = crate::visibility::change_key(app) {
                let _ = app
                    .state::<HideKeySwitch>()
                    .0
                    .set_text(crate::visibility::key_menu_label(&crate::tray_labels::current(app), next));
            }
        }
        TRAY_DIAGNOSTICS => {
            let _ = app.emit(TOGGLE_DIAGNOSTICS_EVENT, ());
        }
        TRAY_CHECK_UPDATES => {
            let _ = app.emit(CHECK_FOR_UPDATES_EVENT, ());
        }
        TRAY_ITEM_SETS => {
            // The menu flips the check mark itself; the setting follows it, and
            // goes back if it cannot be saved. When saved, tell the frontend and
            // clear our own sets from the shop if toggled off.
            let switch = app.state::<ItemSetsSwitch>();
            let state = app.state::<SettingsState>();
            let wanted = switch.0.is_checked().unwrap_or(true);
            let saved = state.set(crate::settings::Settings {
                import_item_sets: wanted,
                ..state.get()
            });
            if saved.is_err() {
                let _ = switch.0.set_checked(!wanted);
            } else {
                let _ = app.emit(ITEM_SETS_ENABLED_EVENT, wanted);
                if !wanted {
                    tauri::async_runtime::spawn(async {
                        let _ = crate::item_sets_lcu::clear_own_item_sets().await;
                    });
                }
            }
        }
        TRAY_TEAMMATES => {
            let switch = app.state::<TeammatesSwitch>();
            let state = app.state::<SettingsState>();
            let wanted = switch.0.is_checked().unwrap_or(true);
            let saved = state.set(crate::settings::Settings {
                teammate_scores: wanted,
                ..state.get()
            });
            if saved.is_err() {
                let _ = switch.0.set_checked(!wanted);
            }
        }
        TRAY_BUILD_CARD => {
            // Auto → kept on screen → hidden → auto. The line names the mode
            // now in force; the overlay is told the new one, and nothing
            // changes (line included) if it cannot be saved.
            let line = app.state::<BuildCardSwitch>();
            let state = app.state::<SettingsState>();
            let settings = state.get();
            let next = settings.build_card.next();
            if state
                .set(crate::settings::Settings {
                    build_card: next,
                    ..settings
                })
                .is_ok()
            {
                let _ = line.0.set_text(next.menu_label(&crate::tray_labels::current(app)));
                let _ = app.emit(BUILD_CARD_MODE_EVENT, next.word());
            }
        }
        TRAY_SHARING => {
            // The page that says what is sent; sharing is a condition of use,
            // so there is nothing to switch.
            let app = app.clone();
            tauri::async_runtime::spawn(async move {
                let _ = crate::setup_window::open_sharing(&app);
            });
        }
        TRAY_SHARE_CARD => {
            // The player's last finished game as a picture to save or copy.
            let app = app.clone();
            tauri::async_runtime::spawn(async move {
                let _ = crate::share_card::open(&app);
            });
        }
        TRAY_FEEDBACK => {
            // Reading the client's language touches its settings file: off the event loop.
            let app = app.clone();
            tauri::async_runtime::spawn(async move {
                use tauri_plugin_opener::OpenerExt;
                let url = feedback_url(crate::ocr::game_language(), &app.package_info().version.to_string());
                let _ = app.opener().open_url(url, None::<&str>);
            });
        }
        TRAY_QUIT => app.exit(0),
        #[cfg(target_os = "macos")]
        TRAY_SCREEN_RECORDING => {
            let _ = std::process::Command::new("/usr/bin/open")
                .arg(SCREEN_RECORDING_SETTINGS)
                .spawn();
        }
        _ => {}
    }
}

/// The frontend reports what the overlay is doing; show it in the menu and tooltip.
#[tauri::command]
pub fn set_tray_status(handles: tauri::State<'_, TrayHandles>, text: String) {
    let status = clip_status(&text);
    let _ = handles.status.set_text(&status);
    let _ = handles.icon.set_tooltip(Some(tooltip(&status)));
}

/// The overlay sends the menu's words in the client's language (trayWords.ts);
/// every line, the ones that name a key or a mode included, is rewritten in them.
#[tauri::command]
pub fn set_tray_labels(app: AppHandle, labels: TrayLabels) {
    if !crate::tray_labels::replace(&app, &labels) {
        return;
    }
    if let Some(items) = app.try_state::<TrayItems>() {
        let _ = items.setup.set_text(&labels.setup);
        let _ = items.diagnostics.set_text(&labels.diagnostics);
        let _ = items.sharing.set_text(&labels.sharing);
        let _ = items.share_card.set_text(&labels.share_card);
        let _ = items.updates.set_text(&labels.check_updates);
        let _ = items.feedback.set_text(&labels.feedback);
        let _ = items.quit.set_text(&labels.exit);
        if let Some(item) = &items.screen_recording {
            let _ = item.set_text(&labels.screen_recording);
        }
    }
    if let Some(switch) = app.try_state::<ItemSetsSwitch>() {
        let _ = switch.0.set_text(&labels.item_sets);
    }
    if let Some(switch) = app.try_state::<TeammatesSwitch>() {
        let _ = switch.0.set_text(&labels.teammates);
    }
    let settings = app.state::<SettingsState>().get();
    if let Some(line) = app.try_state::<BuildCardSwitch>() {
        let _ = line.0.set_text(settings.build_card.menu_label(&labels));
    }
    let key = crate::visibility::current_key(&app);
    if let Some(line) = app.try_state::<HideKeySwitch>() {
        let _ = line.0.set_text(crate::visibility::key_menu_label(&labels, key));
    }
    if let Some(item) = app.try_state::<crate::visibility::ToggleItem>() {
        let _ = item
            .0
            .set_text(crate::visibility::menu_label(&labels, crate::visibility::is_hidden(&app), key));
    }
}

/// The frontend reports which version runs and what the last update check found.
#[tauri::command]
pub fn set_update_status(handles: tauri::State<'_, TrayHandles>, text: String) {
    let _ = handles.update_status.set_text(clip_status(&text));
}

/// Where this copy's updates come from: "store" when the Microsoft Store
/// installed it (Store apps must not update themselves), "release" when it
/// carries the release key and installs updates itself, "local" otherwise.
fn update_source_for(from_store: bool, has_key: bool) -> &'static str {
    if from_store {
        "store"
    } else if has_key {
        "release"
    } else {
        "local"
    }
}

/// Whether Windows runs this copy from an installed package (the Store's
/// MSIX); a packaged app has a package name, a plain install has none.
#[cfg(target_os = "windows")]
fn installed_from_store() -> bool {
    use windows::Win32::Foundation::APPMODEL_ERROR_NO_PACKAGE;
    use windows::Win32::Storage::Packaging::Appx::GetCurrentPackageFullName;
    let mut length = 0u32;
    // Asked with no buffer: a packaged app answers "buffer too small".
    let result = unsafe { GetCurrentPackageFullName(&mut length, None) };
    result != APPMODEL_ERROR_NO_PACKAGE
}

#[cfg(not(target_os = "windows"))]
fn installed_from_store() -> bool {
    false
}

#[tauri::command]
pub fn update_source(app: AppHandle) -> &'static str {
    update_source_for(
        installed_from_store(),
        has_updater_key(&app.config().plugins),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn events_match_what_the_frontend_listens_for() {
        assert_eq!(CHECK_FOR_UPDATES_EVENT, "check-for-updates");
        assert_eq!(TOGGLE_DIAGNOSTICS_EVENT, "toggle-diagnostics");
        assert_eq!(BUILD_CARD_MODE_EVENT, "build-card-mode");
    }

    #[test]
    fn short_status_is_kept_as_is() {
        assert_eq!(
            clip_status("Mayhem game · reading the augment screen"),
            "Mayhem game · reading the augment screen"
        );
    }

    #[test]
    fn long_status_is_cut_to_fit_the_tooltip() {
        let clipped = clip_status(&"x".repeat(300));
        assert_eq!(clipped.chars().count(), MAX_STATUS_CHARS);
        assert!(clipped.ends_with('…'));
        assert!(tooltip(&clipped).encode_utf16().count() <= 127);
    }

    #[test]
    fn only_the_first_line_is_shown() {
        assert_eq!(clip_status("  first line  \nsecond"), "first line");
        assert_eq!(clip_status(""), "");
    }

    #[test]
    fn the_update_line_starts_with_the_version() {
        assert_eq!(version_line("0.3.0"), "Version 0.3.0");
    }

    #[test]
    fn only_a_build_with_the_release_key_updates_itself() {
        let plugins = |value: serde_json::Value| {
            tauri::utils::config::PluginConfig(serde_json::from_value(value).unwrap())
        };
        assert!(has_updater_key(&plugins(
            serde_json::json!({ "updater": { "pubkey": "dW50cnVzdGVk" } })
        )));
        assert!(!has_updater_key(&plugins(
            serde_json::json!({ "updater": { "pubkey": "" } })
        )));
        assert!(!has_updater_key(&plugins(serde_json::json!({}))));
    }

    #[test]
    fn a_store_install_leaves_updates_to_the_store() {
        assert_eq!(update_source_for(true, true), "store");
        assert_eq!(update_source_for(true, false), "store");
        assert_eq!(update_source_for(false, true), "release");
        assert_eq!(update_source_for(false, false), "local");
    }

    #[test]
    fn the_report_form_opens_in_the_game_language_with_this_version() {
        assert_eq!(
            feedback_url(Some("zh-TW"), "0.3.12"),
            "https://wasfun.lol/zh-TW/feedback?source=overlay&version=0.3.12"
        );
        assert_eq!(
            feedback_url(Some("en"), "0.3.12"),
            "https://wasfun.lol/feedback?source=overlay&version=0.3.12"
        );
        assert_eq!(
            feedback_url(None, "0.3.12&x=<y>"),
            "https://wasfun.lol/feedback?source=overlay&version=0.3.12xy"
        );
    }

    #[test]
    fn multibyte_text_is_cut_on_characters() {
        let clipped = clip_status(&"字".repeat(200));
        assert_eq!(clipped.chars().count(), MAX_STATUS_CHARS);
    }
}
