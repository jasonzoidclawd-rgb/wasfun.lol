//! How League is set to display: Fullscreen, Windowed or Borderless.
//!
//! Read from League's own settings files (plain file reads, nothing from the
//! game process). The overlay is an ordinary window, so it shows on the game in
//! Borderless and Windowed; Fullscreen only works where Windows composes the
//! game like a borderless window, which varies by PC. The app tells the player
//! which mode they are in so a missing overlay is never a mystery.

use serde::Serialize;
use std::path::{Path, PathBuf};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum DisplayMode {
    Fullscreen,
    Windowed,
    Borderless,
    Unknown,
}

/// League stores the mode as a number: 0 fullscreen, 1 windowed, 2 borderless.
fn from_value(value: &str) -> DisplayMode {
    match value.trim().trim_matches('"') {
        "0" => DisplayMode::Fullscreen,
        "1" => DisplayMode::Windowed,
        "2" => DisplayMode::Borderless,
        _ => DisplayMode::Unknown,
    }
}

/// `PersistedSettings.json` lists settings as `{"name": "WindowMode", "value": "2"}`
/// objects nested under files and sections.
pub fn parse_persisted_settings(content: &str) -> DisplayMode {
    let Ok(root) = serde_json::from_str::<serde_json::Value>(content) else {
        return DisplayMode::Unknown;
    };
    find_window_mode(&root)
}

fn find_window_mode(value: &serde_json::Value) -> DisplayMode {
    match value {
        serde_json::Value::Object(map) => {
            if map.get("name").and_then(serde_json::Value::as_str) == Some("WindowMode") {
                if let Some(found) = map.get("value").and_then(scalar_text) {
                    return from_value(&found);
                }
            }
            map.values()
                .map(find_window_mode)
                .find(|mode| *mode != DisplayMode::Unknown)
                .unwrap_or(DisplayMode::Unknown)
        }
        serde_json::Value::Array(items) => items
            .iter()
            .map(find_window_mode)
            .find(|mode| *mode != DisplayMode::Unknown)
            .unwrap_or(DisplayMode::Unknown),
        _ => DisplayMode::Unknown,
    }
}

fn scalar_text(value: &serde_json::Value) -> Option<String> {
    match value {
        serde_json::Value::String(text) => Some(text.clone()),
        serde_json::Value::Number(number) => Some(number.to_string()),
        _ => None,
    }
}

/// `game.cfg` is an ini file with a `WindowMode=2` line.
pub fn parse_game_cfg(content: &str) -> DisplayMode {
    content
        .lines()
        .find_map(|line| {
            let (key, value) = line.split_once('=')?;
            key.trim()
                .eq_ignore_ascii_case("WindowMode")
                .then(|| from_value(value))
        })
        .unwrap_or(DisplayMode::Unknown)
}

fn read_in(config: &Path) -> DisplayMode {
    if let Ok(content) = std::fs::read_to_string(config.join("PersistedSettings.json")) {
        let mode = parse_persisted_settings(&content);
        if mode != DisplayMode::Unknown {
            return mode;
        }
    }
    for name in ["game.cfg", "Game.cfg"] {
        if let Ok(content) = std::fs::read_to_string(config.join(name)) {
            let mode = parse_game_cfg(&content);
            if mode != DisplayMode::Unknown {
                return mode;
            }
        }
    }
    DisplayMode::Unknown
}

/// The mode from the first install folder that has a readable setting in
/// either `<dir>/Config` (Riot) or `<dir>/Game/Config` (Tencent WeGame root).
pub fn read_display_mode(install_directories: &[PathBuf]) -> DisplayMode {
    install_directories
        .iter()
        .flat_map(|directory| [directory.join("Config"), directory.join("Game").join("Config")])
        .map(|config| read_in(&config))
        .find(|mode| *mode != DisplayMode::Unknown)
        .unwrap_or(DisplayMode::Unknown)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn numbers_map_to_modes() {
        assert_eq!(from_value("0"), DisplayMode::Fullscreen);
        assert_eq!(from_value("1"), DisplayMode::Windowed);
        assert_eq!(from_value(" 2 "), DisplayMode::Borderless);
        assert_eq!(from_value("3"), DisplayMode::Unknown);
        assert_eq!(from_value(""), DisplayMode::Unknown);
    }

    #[test]
    fn reads_the_nested_persisted_setting() {
        let json = r#"{"files":[{"name":"Game.cfg","sections":[{"name":"General","settings":[
            {"name":"Colors","value":"1"},{"name":"WindowMode","value":"2"}]}]}]}"#;
        assert_eq!(parse_persisted_settings(json), DisplayMode::Borderless);
    }

    #[test]
    fn accepts_a_numeric_value_and_ignores_other_settings() {
        let json = r#"{"files":[{"sections":[{"settings":[{"name":"WindowMode","value":0}]}]}]}"#;
        assert_eq!(parse_persisted_settings(json), DisplayMode::Fullscreen);
        assert_eq!(
            parse_persisted_settings(r#"{"files":[{"name":"Other","value":"2"}]}"#),
            DisplayMode::Unknown
        );
    }

    #[test]
    fn bad_json_is_unknown() {
        assert_eq!(parse_persisted_settings("not json"), DisplayMode::Unknown);
        assert_eq!(parse_persisted_settings(""), DisplayMode::Unknown);
    }

    #[test]
    fn reads_the_game_cfg_line() {
        let cfg = "[General]\nColors=1\nWindowMode=1\nHeight=1080\n";
        assert_eq!(parse_game_cfg(cfg), DisplayMode::Windowed);
        assert_eq!(parse_game_cfg("[General]\nColors=1\n"), DisplayMode::Unknown);
    }

    #[test]
    fn reads_from_the_first_install_that_has_a_setting() {
        let root = std::env::temp_dir().join(format!("wasfun-display-mode-{}", std::process::id()));
        let empty = root.join("empty");
        let league = root.join("league");
        std::fs::create_dir_all(empty.join("Config")).unwrap();
        std::fs::create_dir_all(league.join("Config")).unwrap();
        std::fs::write(league.join("Config").join("game.cfg"), "[General]\nWindowMode=2\n").unwrap();

        assert_eq!(read_display_mode(&[empty.clone(), league.clone()]), DisplayMode::Borderless);
        assert_eq!(read_display_mode(&[empty]), DisplayMode::Unknown);
        assert_eq!(read_display_mode(&[]), DisplayMode::Unknown);

        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn reads_from_game_config_under_tencent_install_root() {
        let root = tempfile::tempdir().unwrap();
        let tencent_game_cfg = root.path().join("Game").join("Config");
        std::fs::create_dir_all(&tencent_game_cfg).unwrap();
        std::fs::write(
            tencent_game_cfg.join("game.cfg"),
            "[General]\nWindowMode=2\n",
        )
        .unwrap();

        assert_eq!(
            read_display_mode(&[root.path().to_path_buf()]),
            DisplayMode::Borderless
        );
    }
}
