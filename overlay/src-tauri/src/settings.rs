//! User settings persisted as `settings.json` in the app data folder.
//!
//! Every field has a default, unknown keys are ignored and a missing or
//! corrupt file reads as the defaults, so a settings file written by any
//! other version of the app never prevents start-up.

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

pub const SETTINGS_FILE_NAME: &str = "settings.json";

/// When the in-game build card shows over the game (the tray has the switch,
/// `tray.rs`; the card itself is `BuildCardView` in the frontend).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum BuildCardMode {
    /// At the shop: the first minute and while the player is dead, and only
    /// when the champion's build is not already in the game's shop.
    #[default]
    Auto,
    /// Whenever the game runs, even with the build in the shop.
    Always,
    /// Never over the game.
    Hidden,
}

impl BuildCardMode {
    /// The mode the tray's click switches to.
    pub fn next(self) -> Self {
        match self {
            Self::Auto => Self::Always,
            Self::Always => Self::Hidden,
            Self::Hidden => Self::Auto,
        }
    }

    /// The tray's line for this mode, in the tray's language (`tray_labels.rs`); clicking it picks the next one.
    pub fn menu_label(self, labels: &crate::tray_labels::TrayLabels) -> &str {
        match self {
            Self::Auto => &labels.build_card_auto,
            Self::Always => &labels.build_card_always,
            Self::Hidden => &labels.build_card_hidden,
        }
    }

    /// The word the frontend receives (`build-card-mode` event, `get_settings`).
    pub fn word(self) -> &'static str {
        match self {
            Self::Auto => "auto",
            Self::Always => "always",
            Self::Hidden => "hidden",
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    pub show_popup_on_detection: bool,
    pub overlay_enabled: bool,
    pub auto_check_updates: bool,
    /// Add the champion's build paths to the game's shop 建議 tab as item sets
    /// (`item_sets.rs`). The tray has the switch.
    pub import_item_sets: bool,
    /// Show the players on the player's side with their recent Mayhem games,
    /// score and in-team label in champion select (`teammates.rs`). The tray
    /// has the switch.
    pub teammate_scores: bool,
    /// When the build card shows over the game (`BuildCardMode`).
    pub build_card: BuildCardMode,
    /// The key that hides and shows the overlay, as an accelerator from
    /// `visibility::HIDE_KEYS`; anything else reads as the default
    /// (`visibility::hide_key`). Kept as text so a key a later version
    /// offers never makes an older version drop the whole file.
    pub hide_key: String,
    /// Owner test features not yet ready for players (owner decision
    /// 2026-12-09: the offer odds are his alone until he says they are
    /// ready). No tray switch: set `"owner_preview": true` in settings.json by
    /// hand. Off for everyone else.
    pub owner_preview: bool,
    /// The League client folder, for an install the app cannot find by itself
    /// (`lcu.rs`; mostly China-server installs, owner decision 2026-12-13).
    /// No tray switch yet: set `"league_client_dir"` in settings.json by
    /// hand. Empty means search the usual places only.
    pub league_client_dir: String,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            show_popup_on_detection: true,
            overlay_enabled: true,
            auto_check_updates: true,
            import_item_sets: true,
            teammate_scores: true,
            build_card: BuildCardMode::Auto,
            hide_key: crate::visibility::SHORTCUT_KEY.to_string(),
            owner_preview: false,
            league_client_dir: String::new(),
        }
    }
}

/// Parses a settings document; anything unreadable falls back to defaults,
/// field by field where the document is valid JSON.
pub fn parse_settings(content: &str) -> Settings {
    serde_json::from_str(content).unwrap_or_default()
}

pub fn load_settings(path: &Path) -> Settings {
    std::fs::read_to_string(path)
        .map(|content| parse_settings(&content))
        .unwrap_or_default()
}

pub fn save_settings(path: &Path, settings: &Settings) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    let content = serde_json::to_string_pretty(settings).map_err(|error| error.to_string())?;
    write_whole(path, content.as_bytes())
}

/// Writes a sibling temp file and renames it over `path`, so a crash or a
/// full disk mid-write leaves the old file whole. A torn settings file reads
/// as the defaults, which would turn back on a switch the player turned off.
pub fn write_whole(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let mut tmp = path.as_os_str().to_owned();
    tmp.push(".tmp");
    let tmp = PathBuf::from(tmp);
    std::fs::write(&tmp, bytes).map_err(|error| error.to_string())?;
    std::fs::rename(&tmp, path).map_err(|error| error.to_string())
}

pub struct SettingsState {
    path: PathBuf,
    current: Mutex<Settings>,
}

impl SettingsState {
    pub fn new(app_data_dir: PathBuf) -> Self {
        let path = app_data_dir.join(SETTINGS_FILE_NAME);
        let current = load_settings(&path);
        crate::lcu::set_client_dir_override(&current.league_client_dir);
        Self {
            path,
            current: Mutex::new(current),
        }
    }

    pub fn get(&self) -> Settings {
        self.current
            .lock()
            .map(|guard| guard.clone())
            .unwrap_or_default()
    }

    pub fn set(&self, settings: Settings) -> Result<Settings, String> {
        save_settings(&self.path, &settings)?;
        crate::lcu::set_client_dir_override(&settings.league_client_dir);
        let mut guard = self.current.lock().map_err(|error| error.to_string())?;
        *guard = settings.clone();
        Ok(settings)
    }
}

#[tauri::command]
pub fn get_settings(state: tauri::State<'_, SettingsState>) -> Settings {
    state.get()
}

#[tauri::command]
pub fn set_settings(
    state: tauri::State<'_, SettingsState>,
    settings: Settings,
) -> Result<Settings, String> {
    state.set(settings)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_are_all_enabled() {
        let settings = Settings::default();
        assert!(settings.show_popup_on_detection);
        assert!(settings.overlay_enabled);
        assert!(settings.auto_check_updates);
        assert!(settings.import_item_sets);
        assert!(settings.teammate_scores);
    }

    #[test]
    fn missing_file_reads_as_defaults() {
        let folder = tempfile::tempdir().unwrap();
        let state = SettingsState::new(folder.path().join("nested").join("app"));
        assert_eq!(state.get(), Settings::default());
    }

    #[test]
    fn round_trips_through_the_file() {
        let folder = tempfile::tempdir().unwrap();
        let state = SettingsState::new(folder.path().to_path_buf());
        let wanted = Settings {
            show_popup_on_detection: false,
            overlay_enabled: true,
            auto_check_updates: false,
            import_item_sets: false,
            teammate_scores: false,
            build_card: BuildCardMode::Hidden,
            hide_key: "PageDown".to_string(),
            owner_preview: true,
            league_client_dir: r"D:\Games\英雄联盟".to_string(),
        };

        let saved = state.set(wanted.clone()).unwrap();

        assert_eq!(saved, wanted);
        assert_eq!(state.get(), wanted);
        let reloaded = SettingsState::new(folder.path().to_path_buf());
        assert_eq!(reloaded.get(), wanted);
        let on_disk: serde_json::Value = serde_json::from_str(
            &std::fs::read_to_string(folder.path().join(SETTINGS_FILE_NAME)).unwrap(),
        )
        .unwrap();
        assert_eq!(on_disk["show_popup_on_detection"], false);
        assert_eq!(on_disk["overlay_enabled"], true);
        assert_eq!(on_disk["auto_check_updates"], false);
        assert_eq!(on_disk["import_item_sets"], false);
        assert_eq!(on_disk["teammate_scores"], false);
        assert_eq!(on_disk["build_card"], "hidden");
        assert_eq!(on_disk["owner_preview"], true);
    }

    #[test]
    fn owner_preview_is_off_unless_the_file_turns_it_on() {
        assert!(!Settings::default().owner_preview);
        assert!(!parse_settings(r#"{"overlay_enabled": true}"#).owner_preview);
        assert!(parse_settings(r#"{"owner_preview": true}"#).owner_preview);
    }

    #[test]
    fn the_build_card_defaults_to_the_shop_moments_and_cycles_through_all_three() {
        assert_eq!(Settings::default().build_card, BuildCardMode::Auto);
        // A settings file from before the switch existed keeps the old behaviour.
        assert_eq!(parse_settings(r#"{"overlay_enabled": true}"#).build_card, BuildCardMode::Auto);
        let mut mode = BuildCardMode::Auto;
        let mut seen = Vec::new();
        for _ in 0..3 {
            seen.push(mode.word());
            mode = mode.next();
        }
        assert_eq!(seen, ["auto", "always", "hidden"]);
        assert_eq!(mode, BuildCardMode::Auto);
        // The word the frontend gets is the one written to the file.
        for mode in [BuildCardMode::Auto, BuildCardMode::Always, BuildCardMode::Hidden] {
            assert_eq!(serde_json::to_value(mode).unwrap(), mode.word());
        }
        // An unknown word reads as the whole file's defaults, not a crash.
        assert_eq!(parse_settings(r#"{"build_card": "sideways"}"#), Settings::default());
    }

    #[test]
    fn tolerates_unknown_and_missing_keys() {
        let settings = parse_settings(r#"{"overlay_enabled": false, "future_setting": 42}"#);
        assert!(!settings.overlay_enabled);
        assert!(settings.show_popup_on_detection);
        assert!(settings.auto_check_updates);
        assert!(settings.import_item_sets);
    }

    #[test]
    fn a_failed_save_leaves_the_old_settings_whole() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join(SETTINGS_FILE_NAME);
        let off = Settings { import_item_sets: false, ..Settings::default() };
        save_settings(&path, &off).unwrap();
        // The temp file cannot be written: the save fails before touching settings.json.
        std::fs::create_dir(folder.path().join(format!("{SETTINGS_FILE_NAME}.tmp"))).unwrap();
        assert!(save_settings(&path, &Settings::default()).is_err());
        assert_eq!(load_settings(&path), off);
    }

    #[test]
    fn corrupt_file_reads_as_defaults() {
        assert_eq!(parse_settings("not json {"), Settings::default());
        assert_eq!(parse_settings(""), Settings::default());
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join(SETTINGS_FILE_NAME);
        std::fs::write(&path, "garbage").unwrap();
        assert_eq!(load_settings(&path), Settings::default());
    }
}
