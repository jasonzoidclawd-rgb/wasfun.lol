//! The tray menu's words in the League client's language. The overlay sends
//! them (`set_tray_labels`, overlay/src/overlay/trayWords.ts) once it knows the
//! client's language, and again when it changes; until then, and for any word
//! a send leaves out, the menu is in English. `{key}` in a word stands for the
//! hide key's name and `{next}` for the key a click picks.

use serde::Deserialize;
use std::sync::Mutex;
use tauri::{AppHandle, Manager};

/// Field names follow trayWords.ts `TrayLabels`.
#[derive(Clone, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct TrayLabels {
    pub setup: String,
    pub screen_recording: String,
    pub show_overlay: String,
    pub hide_overlay: String,
    pub hide_key: String,
    pub diagnostics: String,
    pub item_sets: String,
    pub teammates: String,
    pub build_card_auto: String,
    pub build_card_always: String,
    pub build_card_hidden: String,
    pub sharing: String,
    pub share_card: String,
    pub check_updates: String,
    pub feedback: String,
    pub exit: String,
}

impl Default for TrayLabels {
    fn default() -> Self {
        Self {
            setup: "Setup guide…".into(),
            screen_recording: "Screen Recording settings…".into(),
            show_overlay: "Show overlay ({key})".into(),
            hide_overlay: "Hide overlay ({key})".into(),
            hide_key: "Hide key: {key} (click: {next})".into(),
            diagnostics: "Show or hide diagnostics".into(),
            item_sets: "Add builds to the in-game shop".into(),
            teammates: "Show teammates' recent games".into(),
            build_card_auto: "Build card in game: at the shop (click: keep on screen)".into(),
            build_card_always: "Build card in game: kept on screen (click: hide)".into(),
            build_card_hidden: "Build card in game: hidden (click: at the shop)".into(),
            sharing: "Game sharing…".into(),
            share_card: "Share last game…".into(),
            check_updates: "Check for updates".into(),
            feedback: "Report a problem or idea…".into(),
            exit: "Exit".into(),
        }
    }
}

/// The words in force, shared by the tray and the lines other modules rewrite.
#[derive(Default)]
pub struct TrayLabelsState(pub Mutex<TrayLabels>);

/// The words in force; English before the overlay's first send.
pub fn current(app: &AppHandle) -> TrayLabels {
    app.try_state::<TrayLabelsState>()
        .and_then(|state| state.0.lock().ok().map(|labels| labels.clone()))
        .unwrap_or_default()
}

/// Keeps `labels`; true when they differ from the words in force.
pub fn replace(app: &AppHandle, labels: &TrayLabels) -> bool {
    let Some(state) = app.try_state::<TrayLabelsState>() else {
        return false;
    };
    let Ok(mut held) = state.0.lock() else {
        return false;
    };
    if *held == *labels {
        return false;
    }
    *held = labels.clone();
    true
}

/// A word with its `{key}` and `{next}` filled in.
pub fn fill(word: &str, key: &str, next: &str) -> String {
    word.replace("{key}", key).replace("{next}", next)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn english_until_the_overlay_sends_words() {
        let labels = TrayLabels::default();
        assert_eq!(
            fill(&labels.hide_overlay, "Home", ""),
            "Hide overlay (Home)"
        );
        assert_eq!(
            fill(&labels.hide_key, "Home", "End"),
            "Hide key: Home (click: End)"
        );
    }

    #[test]
    fn a_send_that_leaves_a_word_out_keeps_english_for_it() {
        let labels: TrayLabels =
            serde_json::from_str(r#"{"exit":"종료","showOverlay":"오버레이 표시({key})"}"#)
                .unwrap();
        assert_eq!(labels.exit, "종료");
        assert_eq!(
            fill(&labels.show_overlay, "Home", ""),
            "오버레이 표시(Home)"
        );
        assert_eq!(labels.setup, TrayLabels::default().setup);
    }
}
