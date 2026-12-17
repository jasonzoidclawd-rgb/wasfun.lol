//! The champion select panel's window.
//!
//! In ARAM Mayhem champion select the player sees their champion, the bench
//! and their team in the League client's window, not the game's. The panel is
//! a second overlay window, transparent and click-through like the in-game
//! one, laid over the client's client area while that champion select is on
//! and the client is in front, and hidden otherwise. It never takes focus or
//! the mouse, and it only looks at the client's window position the way
//! `game_window.rs` does for the game: no process handle, no injection.
//!
//! The page in it is the same bundle as the overlay's; it picks the panel by
//! the window's label.

use crate::calibration::Rect;
use crate::game_window::{plan_overlay, poll_interval, GameWindow, OverlayPlan, Placement};
use std::time::Duration;

pub const PANEL_WINDOW: &str = "champselect";

/// What the panel did on its last tick and what the last read of the client's
/// champion select came to, for the tray's status line (so one screenshot of
/// the tray tells why no panel shows).
static WINDOW_STATE: std::sync::atomic::AtomicU8 = std::sync::atomic::AtomicU8::new(0);
static VIEW_STATE: std::sync::atomic::AtomicU8 = std::sync::atomic::AtomicU8::new(0);

const WINDOW_STATES: [&str; 5] = ["idle", "shown", "clientBehind", "clientNotFound", "hiddenByPlayer"];
const VIEW_STATES: [&str; 3] = ["notRead", "read", "readFailed"];

/// Records the outcome of reading the client's champion select for the panel.
pub fn note_view_read(ok: bool) {
    VIEW_STATE.store(if ok { 1 } else { 2 }, std::sync::atomic::Ordering::Relaxed);
}

/// Where the panel stands, for the tray: `window` is one of WINDOW_STATES,
/// `view` one of VIEW_STATES.
#[derive(Clone, Debug, PartialEq, Eq, serde::Serialize)]
pub struct PanelState {
    pub window: &'static str,
    pub view: &'static str,
}

#[tauri::command]
pub fn get_champ_select_panel_state() -> PanelState {
    use std::sync::atomic::Ordering::Relaxed;
    PanelState {
        window: WINDOW_STATES[usize::from(WINDOW_STATE.load(Relaxed)).min(WINDOW_STATES.len() - 1)],
        view: VIEW_STATES[usize::from(VIEW_STATE.load(Relaxed)).min(VIEW_STATES.len() - 1)],
    }
}

/// The window state to report for a tick: why it is hidden, or that it shows.
fn window_state(wanted: bool, client: Option<&GameWindow>, plan: &PanelPlan, hidden: bool) -> u8 {
    match (wanted, plan, client) {
        (false, _, _) => 0,
        (true, _, _) if hidden => 4,
        (true, PanelPlan::Show(_), _) => 1,
        (true, _, Some(_)) => 2,
        (true, _, None) => 3,
    }
}

/// How long the window is kept once champion select is over; the next game
/// builds it again, so an idle overlay holds no second web view.
const KEEP_AFTER: Duration = Duration::from_secs(60);

#[derive(Clone, Debug, PartialEq)]
pub enum PanelPlan {
    Show(Rect),
    Hide,
    Close,
}

/// What to do with the panel window. `wanted`: an ARAM Mayhem champion select
/// is on. `idle`: how long it has not been.
pub fn plan_panel(wanted: bool, client: Option<&GameWindow>, idle: Duration) -> PanelPlan {
    if !wanted {
        return if idle >= KEEP_AFTER { PanelPlan::Close } else { PanelPlan::Hide };
    }
    match plan_overlay(client) {
        OverlayPlan::Show(rect) => PanelPlan::Show(rect),
        OverlayPlan::Hide => PanelPlan::Hide,
    }
}

/// Windows and macOS: follow the League client's window (every `POLL_FRONT`
/// while it is in front during champion select, see `poll_interval`).
#[cfg(any(target_os = "windows", target_os = "macos"))]
pub fn start_follow_loop(app: tauri::AppHandle) {
    std::thread::spawn(move || follow_loop(app));
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
pub fn start_follow_loop(_app: tauri::AppHandle) {}

#[cfg(any(target_os = "windows", target_os = "macos"))]
fn create(app: &tauri::AppHandle) -> tauri::Result<tauri::WebviewWindow> {
    use tauri::{WebviewUrl, WebviewWindowBuilder};

    let window = WebviewWindowBuilder::new(app, PANEL_WINDOW, WebviewUrl::App("index.html".into()))
        .title("wasfun.lol")
        .inner_size(960.0, 540.0)
        .transparent(true)
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focused(false)
        .shadow(false)
        .visible(false)
        .build()?;
    window.set_ignore_cursor_events(true)?;
    Ok(window)
}

#[cfg(any(target_os = "windows", target_os = "macos"))]
fn follow_loop(app: tauri::AppHandle) {
    use crate::detection::DetectionState;
    use crate::lcu::NormalizedGameflowPhase;
    use std::time::Instant;
    use tauri::Manager;

    let mut idle_since = Some(Instant::now());
    let mut retry_at = Instant::now();
    let mut placement = Placement::default();
    loop {
        if !crate::version_gate::allowed() {
            if let Some(window) = app.get_webview_window(PANEL_WINDOW) { let _ = window.hide(); }
            placement = Placement::default();
            std::thread::sleep(Duration::from_millis(500));
            continue;
        }
        let latest = app.state::<DetectionState>().latest();
        let wanted = latest.is_mayhem && latest.phase == NormalizedGameflowPhase::ChampSelect;
        if wanted {
            idle_since = None;
        } else if idle_since.is_none() {
            idle_since = Some(Instant::now());
        }
        // Nothing asks the system about the client's window outside champion select.
        let client = if wanted { crate::game_window::find_client() } else { None };
        let idle = idle_since.map_or(Duration::ZERO, |since| since.elapsed());

        let window = app.get_webview_window(PANEL_WINDOW);
        let plan = plan_panel(wanted, client.as_ref(), idle);
        let hidden = crate::visibility::is_hidden(&app);
        // The player's hide key keeps the panel off until pressed again; the
        // window stays built so showing it again is instant.
        let plan = match plan {
            PanelPlan::Show(_) if hidden => PanelPlan::Hide,
            other => other,
        };
        WINDOW_STATE.store(window_state(wanted, client.as_ref(), &plan, hidden), std::sync::atomic::Ordering::Relaxed);
        if !wanted {
            VIEW_STATE.store(0, std::sync::atomic::Ordering::Relaxed);
        }
        match plan {
            PanelPlan::Show(rect) => {
                let window = match window {
                    Some(window) => Some(window),
                    // A failed build is tried again in a few seconds, not every tick.
                    None if Instant::now() >= retry_at => match create(&app) {
                        Ok(window) => {
                            // A new window starts hidden: it has to be placed
                            // even where the last one was.
                            placement.cleared();
                            Some(window)
                        }
                        Err(error) => {
                            eprintln!("Champion select panel failed to open: {error}");
                            retry_at = Instant::now() + Duration::from_secs(5);
                            None
                        }
                    },
                    None => None,
                };
                if let Some(window) = window {
                    let now = Instant::now();
                    if placement.due(&rect, now) {
                        if let Err(error) = crate::game_window::place(&window, &rect) {
                            eprintln!("{error}");
                        }
                        placement.placed(&rect, now);
                    }
                }
            }
            PanelPlan::Hide => {
                if placement.cleared() {
                    if let Some(window) = window {
                        let _ = window.hide();
                    }
                }
            }
            PanelPlan::Close => {
                placement.cleared();
                if let Some(window) = window {
                    let _ = window.close();
                }
            }
        }
        // Quick while the client is in front during champion select; the old
        // half second where there is no client to follow or no champion select.
        let wait = match (wanted, client.as_ref()) {
            (true, Some(client)) => poll_interval(Some(client)),
            _ => Duration::from_millis(500),
        };
        std::thread::sleep(wait);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn client(width: u32, height: u32, foreground: bool) -> GameWindow {
        GameWindow {
            rect: Rect { x: 100, y: 50, width, height },
            foreground,
        }
    }

    #[test]
    fn shows_over_the_client_in_front_during_champion_select() {
        let window = client(1280, 720, true);
        assert_eq!(
            plan_panel(true, Some(&window), Duration::ZERO),
            PanelPlan::Show(window.rect.clone())
        );
    }

    #[test]
    fn hides_when_the_client_is_behind_gone_or_tiny() {
        assert_eq!(plan_panel(true, Some(&client(1280, 720, false)), Duration::ZERO), PanelPlan::Hide);
        assert_eq!(plan_panel(true, None, Duration::ZERO), PanelPlan::Hide);
        assert_eq!(plan_panel(true, Some(&client(300, 200, true)), Duration::ZERO), PanelPlan::Hide);
    }

    #[test]
    fn reports_why_the_panel_is_hidden() {
        let front = client(1280, 720, true);
        let behind = client(1280, 720, false);
        let state = |wanted, window: Option<&GameWindow>| {
            WINDOW_STATES[usize::from(window_state(wanted, window, &plan_panel(wanted, window, Duration::ZERO), false))]
        };
        assert_eq!(state(true, Some(&front)), "shown");
        assert_eq!(state(true, Some(&behind)), "clientBehind");
        assert_eq!(state(true, None), "clientNotFound");
        assert_eq!(state(false, Some(&front)), "idle");
    }

    #[test]
    fn hides_outside_champion_select_and_closes_after_a_minute() {
        let window = client(1280, 720, true);
        assert_eq!(plan_panel(false, Some(&window), Duration::from_secs(5)), PanelPlan::Hide);
        assert_eq!(plan_panel(false, None, Duration::from_secs(59)), PanelPlan::Hide);
        assert_eq!(plan_panel(false, None, Duration::from_secs(60)), PanelPlan::Close);
    }
}
