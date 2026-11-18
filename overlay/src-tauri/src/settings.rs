//! User settings persisted as `settings.json` in the app data folder.
//!
//! Every field has a default, unknown keys are ignored and a missing or
//! corrupt file reads as the defaults, so a settings file written by any
//! other version of the app never prevents start-up.

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

pub const SETTINGS_FILE_NAME: &str = "settings.json";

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
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            show_popup_on_detection: true,
            overlay_enabled: true,
            auto_check_updates: true,
            import_item_sets: true,
            teammate_scores: true,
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
