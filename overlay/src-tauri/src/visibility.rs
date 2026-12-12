//! The hide/show switch for the overlay windows (the augment overlay and the
//! champion select panel), flipped by a global key or the tray.
//!
//! The key is only listened for: the operating system tells the app the key
//! was pressed, and the app hides or shows its own windows. Nothing is sent to
//! League, and the game window does not have to be found for the switch to
//! work. Macs register an ordinary key through Carbon's hot key call, which
//! needs no Accessibility or Input Monitoring permission (only media keys use
//! an event tap, and Home is not one). The state lives for the session: it
//! survives phase changes and resets to shown when the app starts.
//!
//! A registered global key is taken from every other program (Home would stop
//! moving the cursor in a browser or an editor), so the key is held only while
//! a Mayhem champion select or game is on and let go the rest of the time; the
//! tray item works at any time.
//!
//! The player picks the key from a short list in the tray (`HIDE_KEYS`), kept
//! in `settings.json`; a key the list does not have reads as Home.

use crate::tray_labels::TrayLabels;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use crate::detection::GameDetection;
use crate::lcu::NormalizedGameflowPhase;
use tauri::menu::MenuItem;
use tauri::{AppHandle, Manager, Wry};

/// The default key. League has no binding on Home as far as we know (unverified).
pub const SHORTCUT_KEY: &str = "Home";

/// Whether players may pick the key. Off until membership exists: picking the
/// key is planned as a member feature (owner decision 2026-11-30) and the
/// overlay cannot yet tell a member from anyone else. While off, the tray has
/// no line for it and a key written into `settings.json` by hand is ignored,
/// so everyone gets Home.
pub const KEY_CHOICE_ON: bool = false;

/// The keys the tray offers, as (accelerator, name shown), in the order a
/// click steps through them; the first is the default. Home, End, Page Up and
/// Page Down are Fn + an arrow on a Mac keyboard without them; Ctrl+Shift+H
/// needs no Fn anywhere. Whether League uses any of them is unverified.
pub const HIDE_KEYS: &[(&str, &str)] = &[
    (SHORTCUT_KEY, "Home"),
    ("End", "End"),
    ("PageUp", "Page Up"),
    ("PageDown", "Page Down"),
    ("Control+Shift+H", "Ctrl+Shift+H"),
];

/// The accelerator a saved setting stands for: one of `HIDE_KEYS`, else Home.
pub fn hide_key(saved: &str) -> &'static str {
    HIDE_KEYS
        .iter()
        .find(|(accelerator, _)| *accelerator == saved)
        .map_or(SHORTCUT_KEY, |(accelerator, _)| accelerator)
}

/// The key after `saved` in the tray's list, wrapping to the first.
pub fn next_hide_key(saved: &str) -> &'static str {
    let current = hide_key(saved);
    let index = HIDE_KEYS.iter().position(|(accelerator, _)| *accelerator == current).unwrap_or(0);
    HIDE_KEYS[(index + 1) % HIDE_KEYS.len()].0
}

/// The name players see for an accelerator.
pub fn key_name(accelerator: &str) -> &'static str {
    let current = hide_key(accelerator);
    HIDE_KEYS
        .iter()
        .find(|(candidate, _)| *candidate == current)
        .map_or("Home", |(_, name)| name)
}

/// The tray line that changes the key: the key now, and that a click picks the next,
/// in the tray's language (`tray_labels.rs`).
pub fn key_menu_label(labels: &TrayLabels, saved: &str) -> String {
    crate::tray_labels::fill(&labels.hide_key, key_name(saved), key_name(next_hide_key(saved)))
}

/// The key in force: the player's pick when picking is on, else Home.
pub fn key_in_force(choice_on: bool, saved: &str) -> &'static str {
    if choice_on {
        hide_key(saved)
    } else {
        SHORTCUT_KEY
    }
}

/// The key the app listens for now.
pub fn current_key(app: &AppHandle) -> &'static str {
    app.try_state::<crate::settings::SettingsState>()
        .map_or(SHORTCUT_KEY, |state| key_in_force(KEY_CHOICE_ON, &state.get().hide_key))
}

#[derive(Default)]
pub struct OverlayVisibility(AtomicBool);

impl OverlayVisibility {
    pub fn is_hidden(&self) -> bool {
        self.0.load(Ordering::Relaxed)
    }

    /// Flips the state and returns whether the windows are now hidden.
    pub fn toggle(&self) -> bool {
        !self.0.fetch_xor(true, Ordering::Relaxed)
    }
}

/// Whether a window the follow loop wants shown may be shown.
pub fn may_show(wanted: bool, hidden: bool) -> bool {
    wanted && !hidden
}

/// The tray item's text: what a click does now, and the key that does it,
/// in the tray's language (`tray_labels.rs`).
pub fn menu_label(labels: &TrayLabels, hidden: bool, key: &str) -> String {
    let word = if hidden { &labels.show_overlay } else { &labels.hide_overlay };
    crate::tray_labels::fill(word, key_name(key), "")
}

/// The tray item, kept to change its text after a toggle.
pub struct ToggleItem(pub MenuItem<Wry>);

/// Whether the player has the overlay windows hidden right now.
pub fn is_hidden(app: &AppHandle) -> bool {
    app.try_state::<OverlayVisibility>()
        .is_some_and(|state| state.is_hidden())
}

/// Flips the switch from the key or the tray. Hiding takes effect at once;
/// showing is left to the follow loops, which place the windows within a second.
pub fn toggle(app: &AppHandle) {
    let Some(state) = app.try_state::<OverlayVisibility>() else {
        return;
    };
    let hidden = state.toggle();
    if let Some(item) = app.try_state::<ToggleItem>() {
        let _ = item.0.set_text(menu_label(&crate::tray_labels::current(app), hidden, current_key(app)));
    }
    if hidden {
        for label in ["overlay", crate::champ_select_window::PANEL_WINDOW] {
            if let Some(window) = app.get_webview_window(label) {
                let _ = window.hide();
            }
        }
    }
}

/// Whether the key should be held: a Mayhem champion select or game is on.
pub fn key_wanted(detection: &GameDetection) -> bool {
    detection.is_mayhem
        && matches!(
            detection.phase,
            NormalizedGameflowPhase::ChampSelect
                | NormalizedGameflowPhase::GameStart
                | NormalizedGameflowPhase::InProgress
                | NormalizedGameflowPhase::Reconnect
        )
}

/// The key the app holds right now, if any. Only the detection loop touches
/// it: registering waits on the main thread on macOS, so the tray (which runs
/// there) only saves the new key and the next poll swaps it in.
static KEY_HELD: Mutex<Option<&'static str>> = Mutex::new(None);

/// Holds the picked key while `wanted` and lets it go otherwise; called on
/// every detection poll, so a key changed in the tray is taken within one
/// poll. A key another program holds is logged and skipped (and tried again
/// on the next poll); the tray item keeps working.
pub fn sync_shortcut(app: &AppHandle, wanted: bool) {
    hold(app, wanted.then(|| current_key(app)));
}

/// Picks the next key in the list and saves it; the detection loop takes it
/// up. Returns the saved accelerator, or None if it could not be saved.
pub fn change_key(app: &AppHandle) -> Option<&'static str> {
    if !KEY_CHOICE_ON {
        return None;
    }
    let state = app.try_state::<crate::settings::SettingsState>()?;
    let settings = state.get();
    let next = next_hide_key(&settings.hide_key);
    state
        .set(crate::settings::Settings {
            hide_key: next.to_string(),
            ..settings
        })
        .ok()?;
    if let Some(item) = app.try_state::<ToggleItem>() {
        let _ = item.0.set_text(menu_label(&crate::tray_labels::current(app), is_hidden(app), next));
    }
    Some(next)
}

/// Makes the held key `wanted`: lets go of any other key first.
fn hold(app: &AppHandle, wanted: Option<&'static str>) {
    use tauri_plugin_global_shortcut::GlobalShortcutExt;
    let Ok(mut held) = KEY_HELD.lock() else {
        return;
    };
    if *held == wanted {
        return;
    }
    let shortcuts = app.global_shortcut();
    if let Some(old) = *held {
        match shortcuts.unregister(old) {
            Ok(()) => *held = None,
            Err(error) => {
                eprintln!("Could not let go of the {old} key for hiding the overlay: {error}");
                return;
            }
        }
    }
    if let Some(key) = wanted {
        match shortcuts.register(key) {
            Ok(()) => *held = Some(key),
            Err(error) => eprintln!("Could not take the {key} key for hiding the overlay: {error}"),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn starts_shown_and_flips_each_time() {
        let state = OverlayVisibility::default();
        assert!(!state.is_hidden());
        assert!(state.toggle());
        assert!(state.is_hidden());
        assert!(!state.toggle());
        assert!(!state.is_hidden());
    }

    #[test]
    fn hidden_wins_over_what_the_phase_wants() {
        assert!(may_show(true, false));
        assert!(!may_show(true, true));
        assert!(!may_show(false, false));
        assert!(!may_show(false, true));
    }

    #[test]
    fn the_key_is_held_only_during_a_mayhem_champion_select_or_game() {
        let detection = |phase, is_mayhem| GameDetection {
            phase,
            is_mayhem,
            ..GameDetection::default()
        };
        for phase in [
            NormalizedGameflowPhase::ChampSelect,
            NormalizedGameflowPhase::GameStart,
            NormalizedGameflowPhase::InProgress,
            NormalizedGameflowPhase::Reconnect,
        ] {
            assert!(key_wanted(&detection(phase, true)));
            assert!(!key_wanted(&detection(phase, false)));
        }
        for phase in [
            NormalizedGameflowPhase::None,
            NormalizedGameflowPhase::Lobby,
            NormalizedGameflowPhase::EndOfGame,
        ] {
            assert!(!key_wanted(&detection(phase, true)));
        }
    }

    #[test]
    fn the_tray_text_names_the_action_and_the_key() {
        let english = TrayLabels::default();
        assert_eq!(menu_label(&english, false, "Home"), "Hide overlay (Home)");
        assert_eq!(menu_label(&english, true, "Home"), "Show overlay (Home)");
        assert_eq!(menu_label(&english, false, "Control+Shift+H"), "Hide overlay (Ctrl+Shift+H)");
        let korean = TrayLabels {
            hide_overlay: "오버레이 숨기기({key})".into(),
            ..TrayLabels::default()
        };
        assert_eq!(menu_label(&korean, false, "Home"), "오버레이 숨기기(Home)");
    }

    #[test]
    fn home_is_the_default_and_an_unknown_key_reads_as_home() {
        assert_eq!(HIDE_KEYS[0].0, SHORTCUT_KEY);
        assert_eq!(crate::settings::Settings::default().hide_key, SHORTCUT_KEY);
        assert_eq!(hide_key(""), "Home");
        assert_eq!(hide_key("F13"), "Home");
        assert_eq!(hide_key("PageDown"), "PageDown");
        // A settings file from before the choice existed keeps Home.
        let old = crate::settings::parse_settings(r#"{"overlay_enabled": true}"#);
        assert_eq!(hide_key(&old.hide_key), "Home");
    }

    #[test]
    fn a_click_steps_through_every_key_and_back() {
        let mut key = SHORTCUT_KEY;
        let mut seen = Vec::new();
        for _ in 0..HIDE_KEYS.len() {
            seen.push(key);
            key = next_hide_key(key);
        }
        assert_eq!(seen, ["Home", "End", "PageUp", "PageDown", "Control+Shift+H"]);
        assert_eq!(key, SHORTCUT_KEY);
        assert_eq!(next_hide_key("garbage"), "End");
        let english = TrayLabels::default();
        assert_eq!(key_menu_label(&english, "Home"), "Hide key: Home (click: End)");
        assert_eq!(key_menu_label(&english, "Control+Shift+H"), "Hide key: Ctrl+Shift+H (click: Home)");
    }

    #[test]
    fn while_the_choice_is_off_everyone_gets_home() {
        assert_eq!(key_in_force(false, "PageDown"), "Home");
        assert_eq!(key_in_force(false, "Control+Shift+H"), "Home");
        assert_eq!(key_in_force(true, "PageDown"), "PageDown");
        assert_eq!(key_in_force(true, "nonsense"), "Home");
    }

    #[test]
    fn every_offered_key_is_a_valid_shortcut() {
        use tauri_plugin_global_shortcut::Shortcut;
        for (accelerator, _) in HIDE_KEYS {
            assert!(accelerator.parse::<Shortcut>().is_ok(), "{accelerator}");
        }
    }
}
