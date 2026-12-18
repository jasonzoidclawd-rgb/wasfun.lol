//! Plain Win32 window queries for the League game window.
//!
//! Nothing here opens the game process: the window is found by class and
//! title, its client rectangle is read, and our own overlay window is moved
//! on top of it.

use super::GameWindow;
use crate::calibration::Rect;
use windows::core::{w, PCWSTR};
use windows::Win32::Foundation::{HWND, POINT, RECT};
use windows::Win32::Graphics::Gdi::ClientToScreen;
use windows::Win32::UI::WindowsAndMessaging::{
    FindWindowW, GetClientRect, GetForegroundWindow, GetWindowLongPtrW, IsIconic, IsWindowVisible,
    SetWindowLongPtrW, SetWindowPos, GWL_EXSTYLE, HWND_TOPMOST, SWP_NOACTIVATE, SWP_SHOWWINDOW,
    WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
};

/// The in-game window: class `RiotWindowClass`, usually titled
/// `League of Legends (TM) Client`, falling back to class alone for localized
/// builds. The lobby client uses another class, so it is never matched.
pub fn find_game_window() -> Option<GameWindow> {
    // SAFETY: plain window queries on a handle returned by the system.
    unsafe {
        for (class_name, window_name) in [
            (w!("RiotWindowClass"), w!("League of Legends (TM) Client")),
            (w!("RiotWindowClass"), PCWSTR::null()),
        ] {
            if let Ok(hwnd) = FindWindowW(class_name, window_name) {
                if IsWindowVisible(hwnd).as_bool() {
                    if let Some(area) = client_area(hwnd) {
                        return Some(area);
                    }
                }
            }
        }
        None
    }
}

/// The League client window, where champion select is drawn: class `RCLIENT`,
/// matching English (`League of Legends`), Simplified Chinese (`英雄联盟`),
/// class alone for any other localization, or exact title fallbacks when class
/// differs. A client hidden to the tray or minimised is not found.
pub fn find_client_window() -> Option<GameWindow> {
    // SAFETY: plain window queries on a handle returned by the system.
    unsafe {
        for (class_name, window_name) in [
            (w!("RCLIENT"), w!("League of Legends")),
            (w!("RCLIENT"), w!("英雄联盟")),
            (w!("RCLIENT"), PCWSTR::null()),
            (PCWSTR::null(), w!("League of Legends")),
            (PCWSTR::null(), w!("英雄联盟")),
        ] {
            if let Ok(hwnd) = FindWindowW(class_name, window_name) {
                if IsWindowVisible(hwnd).as_bool() {
                    if let Some(area) = client_area(hwnd) {
                        return Some(area);
                    }
                }
            }
        }
        None
    }
}

/// The window's client area on screen and whether it is in front; `None` when
/// minimised.
///
/// # Safety
/// `hwnd` must be a window handle the system returned.
unsafe fn client_area(hwnd: HWND) -> Option<GameWindow> {
    if IsIconic(hwnd).as_bool() {
        return None;
    }

    let mut client = RECT::default();
    GetClientRect(hwnd, &mut client).ok()?;

    // The client rectangle is relative to the window; the overlay and the
    // card crops need screen pixels.
    let mut origin = POINT {
        x: client.left,
        y: client.top,
    };
    if !ClientToScreen(hwnd, &mut origin).as_bool() {
        return None;
    }

    let width = (client.right - client.left).max(0) as u32;
    let height = (client.bottom - client.top).max(0) as u32;

    Some(GameWindow {
        rect: Rect {
            x: origin.x,
            y: origin.y,
            width,
            height,
        },
        foreground: GetForegroundWindow() == hwnd,
    })
}

/// Puts the overlay window over `rect`, above the game, without activating it.
/// `raw_hwnd` is the overlay's window handle. Safe to call every second.
pub fn place_overlay(raw_hwnd: isize, rect: &Rect) -> Result<(), String> {
    let hwnd = HWND(raw_hwnd as *mut core::ffi::c_void);

    // SAFETY: `hwnd` is the overlay window of this process.
    unsafe {
        // Never take focus from the game, and stay out of alt-tab.
        let current = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
        let wanted = current | (WS_EX_NOACTIVATE.0 | WS_EX_TOOLWINDOW.0) as isize;
        if wanted != current {
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, wanted);
        }

        SetWindowPos(
            hwnd,
            Some(HWND_TOPMOST),
            rect.x,
            rect.y,
            rect.width as i32,
            rect.height as i32,
            SWP_NOACTIVATE | SWP_SHOWWINDOW,
        )
        .map_err(|error| format!("Overlay placement failed: {error}"))
    }
}
