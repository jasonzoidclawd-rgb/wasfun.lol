//! Finds the League game window and keeps the overlay on top of it.
//!
//! The overlay is an ordinary topmost window that never takes focus and never
//! catches the mouse. It appears only while the game window is in front, sits
//! exactly on the game's client area, and is hidden when the player leaves the
//! game. No handle to the game process is opened and nothing is injected.
//!
//! On Windows League has to run in Borderless or Windowed mode: in exclusive
//! fullscreen no ordinary window can be drawn over the game. On macOS the
//! overlay sits above League's Fullscreen level too.

#![cfg_attr(not(any(target_os = "windows", target_os = "macos")), allow(dead_code))]

use crate::calibration::Rect;
use serde::Serialize;

#[cfg(target_os = "macos")]
mod macos;
#[cfg(target_os = "windows")]
mod win32;
#[cfg(any(target_os = "macos", test))]
mod window_list;

#[cfg(target_os = "macos")]
pub use macos::{has_capture_access, request_capture_access};

/// Smallest game window worth covering; anything smaller is a transient state.
const MIN_WIDTH: u32 = 640;
const MIN_HEIGHT: u32 = 480;

/// Event the frontend listens to for lock-on feedback.
pub const GAME_WINDOW_EVENT: &str = "game-window";

#[derive(Clone, Debug, PartialEq)]
pub struct GameWindow {
    /// Client area in the screen units the platform's window list uses:
    /// physical pixels on Windows, points on macOS (as xcap's monitors are).
    pub rect: Rect,
    pub foreground: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameWindowState {
    pub found: bool,
    pub foreground: bool,
}

impl GameWindowState {
    pub fn of(game: Option<&GameWindow>) -> Self {
        Self {
            found: game.is_some(),
            foreground: game.is_some_and(|game| game.foreground),
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub enum OverlayPlan {
    Hide,
    Show(Rect),
}

/// Show the overlay only while the game is in front and big enough to cover.
pub fn plan_overlay(game: Option<&GameWindow>) -> OverlayPlan {
    match game {
        Some(game)
            if game.foreground && game.rect.width >= MIN_WIDTH && game.rect.height >= MIN_HEIGHT =>
        {
            OverlayPlan::Show(game.rect.clone())
        }
        _ => OverlayPlan::Hide,
    }
}

/// The in-game window right now, or `None` when it is absent or minimised.
#[cfg(target_os = "windows")]
pub fn find() -> Option<GameWindow> {
    win32::find_game_window()
}

#[cfg(target_os = "macos")]
pub fn find() -> Option<GameWindow> {
    macos::find_game_window()
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
pub fn find() -> Option<GameWindow> {
    None
}

/// The League client's window right now (champion select is drawn there), or
/// `None` when it is absent, hidden or minimised.
#[cfg(target_os = "windows")]
pub fn find_client() -> Option<GameWindow> {
    win32::find_client_window()
}

#[cfg(target_os = "macos")]
pub fn find_client() -> Option<GameWindow> {
    macos::find_client_window()
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
pub fn find_client() -> Option<GameWindow> {
    None
}

/// The game window right now. `None` where the window is not followed, so the
/// frontend falls back to asking whether League is in front.
#[tauri::command]
pub fn get_game_window_state() -> Option<GameWindowState> {
    #[cfg(any(target_os = "windows", target_os = "macos"))]
    {
        Some(GameWindowState::of(find().as_ref()))
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        None
    }
}

/// Windows and macOS: follow the game window once a second.
#[cfg(any(target_os = "windows", target_os = "macos"))]
pub fn start_follow_loop(app: tauri::AppHandle) {
    std::thread::spawn(move || follow_loop(app));
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
pub fn start_follow_loop(_app: tauri::AppHandle) {}

#[cfg(target_os = "windows")]
pub(crate) fn place(window: &tauri::WebviewWindow, rect: &Rect) -> Result<(), String> {
    window
        .hwnd()
        .map_err(|error| error.to_string())
        .and_then(|hwnd| win32::place_overlay(hwnd.0 as isize, rect))
}

#[cfg(target_os = "macos")]
pub(crate) fn place(window: &tauri::WebviewWindow, rect: &Rect) -> Result<(), String> {
    macos::place_overlay(window, rect)
}

#[cfg(any(target_os = "windows", target_os = "macos"))]
fn follow_loop(app: tauri::AppHandle) {
    use std::time::Duration;
    use tauri::{Emitter, Manager};

    // Start hidden and click-through; the loop shows it over the game.
    if let Some(window) = app.get_webview_window("overlay") {
        let _ = window.set_ignore_cursor_events(true);
        let _ = window.hide();
    }

    let mut last: Option<GameWindowState> = None;
    loop {
        let game = find();

        if let Some(window) = app.get_webview_window("overlay") {
            match plan_overlay(game.as_ref()) {
                OverlayPlan::Show(_) if crate::visibility::is_hidden(&app) => {
                    let _ = window.hide();
                }
                OverlayPlan::Show(rect) => {
                    if let Err(error) = place(&window, &rect) {
                        eprintln!("{error}");
                    }
                }
                OverlayPlan::Hide => {
                    let _ = window.hide();
                }
            }
        }

        let state = GameWindowState::of(game.as_ref());
        if last != Some(state) {
            let _ = app.emit(GAME_WINDOW_EVENT, state);
            last = Some(state);
        }

        std::thread::sleep(Duration::from_millis(1000));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn window(width: u32, height: u32, foreground: bool) -> GameWindow {
        GameWindow {
            rect: Rect {
                x: 100,
                y: 50,
                width,
                height,
            },
            foreground,
        }
    }

    #[test]
    fn shows_over_a_foreground_game_window() {
        let game = window(1920, 1080, true);
        assert_eq!(plan_overlay(Some(&game)), OverlayPlan::Show(game.rect.clone()));
    }

    #[test]
    fn hides_when_the_game_is_not_in_front_or_absent() {
        assert_eq!(plan_overlay(Some(&window(1920, 1080, false))), OverlayPlan::Hide);
        assert_eq!(plan_overlay(None), OverlayPlan::Hide);
    }

    #[test]
    fn hides_while_the_game_window_is_tiny() {
        assert_eq!(plan_overlay(Some(&window(300, 200, true))), OverlayPlan::Hide);
    }

    #[test]
    fn state_reports_found_and_foreground() {
        assert_eq!(
            GameWindowState::of(Some(&window(1920, 1080, true))),
            GameWindowState { found: true, foreground: true }
        );
        assert_eq!(
            GameWindowState::of(None),
            GameWindowState { found: false, foreground: false }
        );
    }
}
