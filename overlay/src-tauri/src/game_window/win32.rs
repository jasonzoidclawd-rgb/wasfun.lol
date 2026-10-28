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

/// The in-game window: class `RiotWindowClass`, title `League of Legends (TM) Client`.
/// The lobby client uses another class, so it is never matched.
pub fn find_game_window() -> Option<GameWindow> {
    // SAFETY: plain window queries on a handle returned by the system.
    unsafe {
        let hwnd = FindWindowW(
            w!("RiotWindowClass"),
            w!("League of Legends (TM) Client"),
        )
        .ok()?;
        client_area(hwnd)
    }
}

/// The League client window, where champion select is drawn: class `RCLIENT`,
/// title `League of Legends`. A match on the title alone is the fallback for a
/// client whose class differs; the in-game window's title is longer, and the
/// Riot Client's is another, so neither is matched. A client hidden to the
/// tray or minimised is not found.
pub fn find_client_window() -> Option<GameWindow> {
    // SAFETY: plain window queries on a handle returned by the system.
    unsafe {
        let hwnd = FindWindowW(w!("RCLIENT"), w!("League of Legends"))
            .or_else(|_| FindWindowW(PCWSTR::null(), w!("League of Legends")))
            .ok()?;
        if !IsWindowVisible(hwnd).as_bool() {
            return None;
        }
        client_area(hwnd)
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
