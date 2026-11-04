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

use std::sync::atomic::{AtomicBool, Ordering};

use crate::detection::GameDetection;
use crate::lcu::NormalizedGameflowPhase;
use tauri::menu::MenuItem;
use tauri::{AppHandle, Manager, Wry};

/// The default key. League has no binding on Home as far as we know (unverified).
pub const SHORTCUT_KEY: &str = "Home";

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

/// The tray item's text: what a click does now, and the key that does it.
pub fn menu_label(hidden: bool) -> String {
    let action = if hidden { "Show overlay" } else { "Hide overlay" };
    format!("{action} ({SHORTCUT_KEY})")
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
        let _ = item.0.set_text(menu_label(hidden));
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

/// Whether the app holds the key right now.
static KEY_HELD: AtomicBool = AtomicBool::new(false);

/// Holds the key while `wanted` and lets it go otherwise; called on every
/// detection poll. A key another program holds is logged and skipped (and tried
/// again on the next poll); the tray item keeps working.
pub fn sync_shortcut(app: &AppHandle, wanted: bool) {
    use tauri_plugin_global_shortcut::GlobalShortcutExt;
    if wanted == KEY_HELD.load(Ordering::Relaxed) {
        return;
    }
    let shortcuts = app.global_shortcut();
    let result = if wanted {
        shortcuts.register(SHORTCUT_KEY)
    } else {
        shortcuts.unregister(SHORTCUT_KEY)
    };
    match result {
        Ok(()) => KEY_HELD.store(wanted, Ordering::Relaxed),
        Err(error) => eprintln!("Could not change the {SHORTCUT_KEY} key for hiding the overlay: {error}"),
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
        assert_eq!(menu_label(false), "Hide overlay (Home)");
        assert_eq!(menu_label(true), "Show overlay (Home)");
    }
}
