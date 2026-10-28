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
use crate::game_window::{plan_overlay, GameWindow, OverlayPlan};
use std::time::Duration;

pub const PANEL_WINDOW: &str = "champselect";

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

/// Windows and macOS: follow the League client's window twice a second.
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
    loop {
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
        match plan_panel(wanted, client.as_ref(), idle) {
            PanelPlan::Show(rect) => {
                let window = match window {
                    Some(window) => Some(window),
                    // A failed build is tried again in a few seconds, not every tick.
                    None if Instant::now() >= retry_at => match create(&app) {
                        Ok(window) => Some(window),
                        Err(error) => {
                            eprintln!("Champion select panel failed to open: {error}");
                            retry_at = Instant::now() + Duration::from_secs(5);
                            None
                        }
                    },
                    None => None,
                };
                if let Some(window) = window {
                    if let Err(error) = crate::game_window::place(&window, &rect) {
                        eprintln!("{error}");
                    }
                }
            }
            PanelPlan::Hide => {
                if let Some(window) = window {
                    let _ = window.hide();
                }
            }
            PanelPlan::Close => {
                if let Some(window) = window {
                    let _ = window.close();
                }
            }
        }
        std::thread::sleep(Duration::from_millis(500));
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
    fn hides_outside_champion_select_and_closes_after_a_minute() {
        let window = client(1280, 720, true);
        assert_eq!(plan_panel(false, Some(&window), Duration::from_secs(5)), PanelPlan::Hide);
        assert_eq!(plan_panel(false, None, Duration::from_secs(59)), PanelPlan::Hide);
        assert_eq!(plan_panel(false, None, Duration::from_secs(60)), PanelPlan::Close);
    }
}
