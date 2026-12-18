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
use std::sync::Mutex;
use std::time::{Duration, Instant};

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

/// How long the follow loops wait before looking at the window again. The
/// overlay trails the window by up to this long when the player drags or
/// resizes it, or switches to it, so it is short while the window is in front
/// and the player can see the overlay, longer while it is behind something
/// (a quick look is still wanted for the switch back), and a second when there
/// is no window at all (League is not running; nothing to follow). One look
/// took about 0.15 ms on the Mac mini with 13 windows on screen (Nov 27 2026,
/// `measure_one_look` in `macos.rs`), so 50 ms is a fraction of a percent of a core.
pub const POLL_FRONT: Duration = Duration::from_millis(50);
pub const POLL_BEHIND: Duration = Duration::from_millis(250);
pub const POLL_ABSENT: Duration = Duration::from_millis(1000);

/// Even when the window has not moved, the overlay is put on top again this
/// often (the game can raise itself above it, and the hide key shows it again
/// by this route).
pub const PLACE_REFRESH: Duration = Duration::from_millis(1000);

/// The wait before the next look at `window`.
pub fn poll_interval(window: Option<&GameWindow>) -> Duration {
    match window {
        Some(window) if window.foreground => POLL_FRONT,
        Some(_) => POLL_BEHIND,
        None => POLL_ABSENT,
    }
}

/// Where a follow loop last put its overlay window and when, so that the
/// operating system is asked to move it only when the game window moved (at
/// once) or as a refresh, not on every fast look.
#[derive(Default)]
pub struct Placement {
    last: Option<(Rect, Instant)>,
}

impl Placement {
    /// Whether the window should be put on `rect` now: it is not where it was
    /// last put, or that was a refresh ago.
    pub fn due(&self, rect: &Rect, now: Instant) -> bool {
        match &self.last {
            Some((last, at)) => last != rect || now.saturating_duration_since(*at) >= PLACE_REFRESH,
            None => true,
        }
    }

    /// Records that the window was put on `rect` at `now` (also when the
    /// attempt failed, so a failure is retried at the refresh pace, not every look).
    pub fn placed(&mut self, rect: &Rect, now: Instant) {
        self.last = Some((rect.clone(), now));
    }

    /// Records that the window is now hidden; true when it was shown before,
    /// that is, when the window has to be hidden.
    pub fn cleared(&mut self) -> bool {
        self.last.take().is_some()
    }
}

/// How old the follow loop's last look may be for a caller that wants the
/// window "now" (a screen scan, the foreground question). The loop looks every
/// `POLL_FRONT` while the game is in front, so there it is always fresher than
/// this; behind another window the loop is slower and the caller looks itself.
pub const RECENT_LOOK: Duration = Duration::from_millis(100);

/// The follow loop's last look, absent windows included.
static LAST_LOOK: Mutex<Option<(Option<GameWindow>, Instant)>> = Mutex::new(None);

/// `last` when it is not older than `max_age` at `now`.
fn recent_look(
    last: &Option<(Option<GameWindow>, Instant)>,
    now: Instant,
    max_age: Duration,
) -> Option<Option<GameWindow>> {
    match last {
        Some((game, at)) if now.saturating_duration_since(*at) <= max_age => Some(game.clone()),
        _ => None,
    }
}

/// Records what the follow loop just saw.
fn note_look(game: &Option<GameWindow>) {
    if let Ok(mut last) = LAST_LOOK.lock() {
        *last = Some((game.clone(), Instant::now()));
    }
}

/// The in-game window now, from the follow loop's last look when that is at
/// most `RECENT_LOOK` old, and from a look of its own otherwise.
pub fn find_recent() -> Option<GameWindow> {
    let recent = LAST_LOOK
        .lock()
        .ok()
        .and_then(|last| recent_look(&last, Instant::now(), RECENT_LOOK));
    recent.unwrap_or_else(find)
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
        Some(GameWindowState::of(find_recent().as_ref()))
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        None
    }
}

/// Windows and macOS: follow the game window (every `POLL_FRONT` while it is
/// in front, see `poll_interval`).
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
    use tauri::{Emitter, Manager};

    // Start hidden and click-through; the loop shows it over the game.
    if let Some(window) = app.get_webview_window("overlay") {
        let _ = window.set_ignore_cursor_events(true);
        let _ = window.hide();
    }

    let mut last: Option<GameWindowState> = None;
    let mut placement = Placement::default();
    loop {
        if !crate::version_gate::allowed() {
            if let Some(window) = app.get_webview_window("overlay") { let _ = window.hide(); }
            placement = Placement::default();
            std::thread::sleep(std::time::Duration::from_millis(500));
            continue;
        }
        let game = find();
        note_look(&game);

        if let Some(window) = app.get_webview_window("overlay") {
            // The hide key keeps the overlay off until pressed again.
            let wanted = match plan_overlay(game.as_ref()) {
                OverlayPlan::Show(rect) if !crate::visibility::is_hidden(&app) => Some(rect),
                _ => None,
            };
            let now = Instant::now();
            match wanted {
                Some(rect) if placement.due(&rect, now) => {
                    if let Err(error) = place(&window, &rect) {
                        eprintln!("{error}");
                    }
                    placement.placed(&rect, now);
                }
                Some(_) => {}
                None => {
                    if placement.cleared() {
                        let _ = window.hide();
                    }
                }
            }
        }

        let state = GameWindowState::of(game.as_ref());
        if last != Some(state) {
            let _ = app.emit(GAME_WINDOW_EVENT, state);
            last = Some(state);
        }

        std::thread::sleep(poll_interval(game.as_ref()));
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
    fn looks_often_while_the_game_is_in_front_less_when_behind_and_rarely_when_absent() {
        assert_eq!(poll_interval(Some(&window(1920, 1080, true))), POLL_FRONT);
        assert_eq!(poll_interval(Some(&window(1920, 1080, false))), POLL_BEHIND);
        assert_eq!(poll_interval(None), POLL_ABSENT);
        assert!(POLL_FRONT < POLL_BEHIND && POLL_BEHIND < POLL_ABSENT);
        // The overlay trails a move by at most one wait; it was a second before.
        assert!(POLL_FRONT <= Duration::from_millis(50));
    }

    #[test]
    fn moves_the_overlay_at_once_when_the_game_moves_and_refreshes_when_it_does_not() {
        let rect = |x: i32| Rect { x, y: 50, width: 1920, height: 1080 };
        let start = Instant::now();
        let mut placement = Placement::default();

        // Nothing placed yet.
        assert!(placement.due(&rect(100), start));
        placement.placed(&rect(100), start);

        // Still, a moment later: left alone. Moved: placed at once.
        assert!(!placement.due(&rect(100), start + POLL_FRONT));
        assert!(placement.due(&rect(140), start + POLL_FRONT));

        // Still after a refresh: put on top again.
        assert!(!placement.due(&rect(100), start + PLACE_REFRESH - Duration::from_millis(1)));
        assert!(placement.due(&rect(100), start + PLACE_REFRESH));
    }

    #[test]
    fn hides_the_window_once_and_places_it_again_when_it_returns() {
        let rect = Rect { x: 0, y: 0, width: 1920, height: 1080 };
        let start = Instant::now();
        let mut placement = Placement::default();
        assert!(!placement.cleared(), "nothing was shown, nothing to hide");

        placement.placed(&rect, start);
        assert!(placement.cleared(), "it was shown, so it is hidden now");
        assert!(!placement.cleared(), "hidden already: not hidden again on every look");

        // Back in front at the same place a moment later: placed at once.
        assert!(placement.due(&rect, start + POLL_FRONT));
    }

    #[test]
    fn a_recent_look_is_reused_and_an_old_or_missing_one_is_not() {
        let start = Instant::now();
        let game = Some(window(1920, 1080, true));
        let last = Some((game.clone(), start));

        assert_eq!(recent_look(&last, start + POLL_FRONT, RECENT_LOOK), Some(game.clone()));
        assert_eq!(recent_look(&last, start + RECENT_LOOK, RECENT_LOOK), Some(game));
        assert_eq!(recent_look(&last, start + RECENT_LOOK + Duration::from_millis(1), RECENT_LOOK), None);
        assert_eq!(recent_look(&None, start, RECENT_LOOK), None);

        // "No window" is an answer too, not a reason to look again.
        let absent = Some((None, start));
        assert_eq!(recent_look(&absent, start + POLL_FRONT, RECENT_LOOK), Some(None));
    }

    #[test]
    fn the_loop_looks_more_often_than_a_look_stays_recent() {
        assert!(POLL_FRONT < RECENT_LOOK);
        assert!(POLL_BEHIND > RECENT_LOOK, "behind another window callers look for themselves");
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
