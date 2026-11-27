//! macOS window queries for the League game window, and placing the overlay
//! over it.
//!
//! The game is found in the system window list (owner, title, layer and
//! bounds); nothing opens or reads the game process. The overlay is a normal
//! window of our own, raised above League (Fullscreen included) without ever
//! taking focus or the mouse.

use super::window_list::{pick_client_window, pick_game_window, ListedWindow};
use super::GameWindow;
use crate::calibration::Rect;
use objc2::rc::Retained;
use objc2::runtime::AnyObject;
use objc2::MainThreadMarker;
use objc2_app_kit::{NSScreen, NSWindow, NSWindowCollectionBehavior};
use objc2_core_foundation::CFString;
use objc2_core_graphics::{
    kCGNullWindowID, kCGWindowAlpha, kCGWindowBounds, kCGWindowLayer, kCGWindowName,
    kCGWindowOwnerName, kCGWindowOwnerPID, CGPreflightScreenCaptureAccess, CGRequestScreenCaptureAccess,
    CGWindowListCopyWindowInfo, CGWindowListOption,
};
use objc2_foundation::{NSArray, NSDictionary, NSNumber, NSPoint, NSRect, NSSize, NSString};

/// INT32_MAX - 8: above the shielding level League uses in Fullscreen
/// (2147483629), so the grades show there too. Windowed and Borderless would
/// only need the floating level.
const OVERLAY_LEVEL: isize = 2_147_483_639;

type WindowInfo = NSDictionary<NSString, AnyObject>;

/// CFString keys are toll-free bridged to NSString.
fn key(name: &CFString) -> &NSString {
    // SAFETY: CFString and NSString are the same object (toll-free bridged).
    unsafe { &*(name as *const CFString).cast::<NSString>() }
}

fn number(info: &WindowInfo, name: &NSString) -> Option<Retained<NSNumber>> {
    info.objectForKey(name)?.downcast::<NSNumber>().ok()
}

fn bounds(info: &WindowInfo) -> Option<Rect> {
    // SAFETY: the key is a constant CFString exported by CoreGraphics.
    let bounds = info.objectForKey(key(unsafe { kCGWindowBounds }))?;
    let bounds = bounds.downcast::<NSDictionary>().ok()?;
    // SAFETY: the window list stores bounds as numbers keyed by "X", "Y",
    // "Width" and "Height".
    let bounds: Retained<WindowInfo> = unsafe { Retained::cast_unchecked(bounds) };
    let side = |name: &str| number(&bounds, &NSString::from_str(name)).map(|n| n.doubleValue());
    let (x, y, width, height) = (side("X")?, side("Y")?, side("Width")?, side("Height")?);
    Some(Rect {
        x: x.round() as i32,
        y: y.round() as i32,
        width: width.max(0.0).round() as u32,
        height: height.max(0.0).round() as u32,
    })
}

/// A string entry of the window list; empty when absent (a title without the
/// Screen Recording permission).
fn text(info: &WindowInfo, name: &NSString) -> String {
    info.objectForKey(name)
        .and_then(|value| value.downcast::<NSString>().ok())
        .map(|value| value.to_string())
        .unwrap_or_default()
}

/// Every on-screen window, front to back. The follow threads are plain
/// threads with no autorelease pool of their own, so the pool here is what
/// lets the Objective-C objects one look touches go again; the loop looks
/// twenty times a second while the game is in front.
fn on_screen_windows() -> Vec<ListedWindow> {
    objc2::rc::autoreleasepool(|_| list_windows())
}

/// One look at the window list, without a pool of its own.
fn list_windows() -> Vec<ListedWindow> {
    let Some(list) = CGWindowListCopyWindowInfo(
        CGWindowListOption::OptionOnScreenOnly | CGWindowListOption::ExcludeDesktopElements,
        kCGNullWindowID,
    ) else {
        return Vec::new();
    };
    // SAFETY: CFArray is toll-free bridged to NSArray, and the window list is
    // an array of dictionaries keyed by strings.
    let list: &NSArray<WindowInfo> = unsafe { &*(&*list as *const _ as *const NSArray<WindowInfo>) };

    // SAFETY: the keys are constant CFStrings exported by CoreGraphics.
    let (pid_key, owner_key, name_key, layer_key, alpha_key) = unsafe {
        (
            key(kCGWindowOwnerPID),
            key(kCGWindowOwnerName),
            key(kCGWindowName),
            key(kCGWindowLayer),
            key(kCGWindowAlpha),
        )
    };

    list.iter()
        .filter_map(|info| {
            Some(ListedWindow {
                owner_pid: number(&info, pid_key)?.intValue(),
                owner_name: text(&info, owner_key),
                title: text(&info, name_key),
                layer: number(&info, layer_key).map_or(0, |n| n.intValue()),
                alpha: number(&info, alpha_key).map_or(1.0, |n| n.doubleValue()),
                rect: bounds(&info)?,
            })
        })
        .collect()
}

/// The in-game window right now, in screen points (top-left origin).
pub fn find_game_window() -> Option<GameWindow> {
    pick_game_window(&on_screen_windows(), std::process::id() as i32)
}

/// The League client's window (champion select), in screen points (top-left origin).
pub fn find_client_window() -> Option<GameWindow> {
    pick_client_window(&on_screen_windows(), std::process::id() as i32)
}

/// Whether screen capture is allowed. Without it the window titles and the
/// card pixels are unreadable, so nothing can be graded.
pub fn has_capture_access() -> bool {
    CGPreflightScreenCaptureAccess()
}

/// Asks once for Screen Recording; macOS shows its own prompt and lists the
/// app under System Settings. Takes effect after the app restarts.
pub fn request_capture_access() {
    if !CGPreflightScreenCaptureAccess() {
        CGRequestScreenCaptureAccess();
    }
}

/// AppKit frame for a top-left-origin rect: AppKit counts y up from the bottom
/// of the primary screen.
fn appkit_frame(rect: &Rect, primary_height: f64) -> NSRect {
    NSRect::new(
        NSPoint::new(
            rect.x as f64,
            primary_height - rect.y as f64 - rect.height as f64,
        ),
        NSSize::new(rect.width as f64, rect.height as f64),
    )
}

/// Puts the overlay over `rect` and above League, without activating it.
/// Safe to call every second.
pub fn place_overlay(window: &tauri::WebviewWindow, rect: &Rect) -> Result<(), String> {
    let rect = rect.clone();
    let handle = window.clone();
    window
        .run_on_main_thread(move || {
            let Some(mtm) = MainThreadMarker::new() else {
                return;
            };
            let Ok(pointer) = handle.ns_window() else {
                return;
            };
            // SAFETY: `ns_window` is this app's own NSWindow, used on the main thread.
            let ns_window: &NSWindow = unsafe { &*pointer.cast::<NSWindow>() };

            let screens = NSScreen::screens(mtm);
            let Some(primary) = screens.firstObject() else {
                return;
            };
            let frame = appkit_frame(&rect, primary.frame().size.height);
            if ns_window.frame() != frame {
                ns_window.setFrame_display(frame, false);
            }

            ns_window.setLevel(OVERLAY_LEVEL);
            ns_window.setCollectionBehavior(
                NSWindowCollectionBehavior::CanJoinAllSpaces
                    | NSWindowCollectionBehavior::Stationary
                    | NSWindowCollectionBehavior::FullScreenAuxiliary
                    | NSWindowCollectionBehavior::IgnoresCycle,
            );
            ns_window.setIgnoresMouseEvents(true);
            ns_window.setHidesOnDeactivate(false);
            // Shows the window without making it key or activating the app.
            ns_window.orderFrontRegardless();
        })
        .map_err(|error| format!("Overlay placement failed: {error}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// What one look at the window list costs on this Mac, to choose how often
    /// the follow loop may look: `cargo test --release measure_one_look --
    /// --ignored --nocapture` on a desktop with the usual apps open. (Titles
    /// are empty unless the terminal has Screen Recording; the cost differs little.)
    #[test]
    #[ignore = "a measurement on a real desktop, not a check"]
    fn measure_one_look() {
        use std::time::{Duration, Instant};

        let own_pid = std::process::id() as i32;
        let mut times: Vec<Duration> = Vec::new();
        let mut listed = 0;
        for _ in 0..300 {
            let start = Instant::now();
            let windows = on_screen_windows();
            let _ = pick_game_window(&windows, own_pid);
            let _ = pick_client_window(&windows, own_pid);
            times.push(start.elapsed());
            listed = windows.len();
        }
        times.sort();
        let at = |part: usize| times[times.len() * part / 100];
        println!(
            "one look: {listed} windows listed, median {:?}, 90th {:?}, worst {:?}",
            at(50),
            at(90),
            times[times.len() - 1]
        );
    }

    /// Whether the process grows over many looks, with the pool the loop uses
    /// and without: `cargo test --release looks_do_not_grow_memory -- --ignored
    /// --nocapture` on a desktop. The growth is read as the resident size
    /// `ps` reports, so it is the whole process, not only these calls.
    #[test]
    #[ignore = "a measurement on a real desktop, not a check"]
    fn looks_do_not_grow_memory() {
        fn resident_kb() -> u64 {
            let out = std::process::Command::new("ps")
                .args(["-o", "rss=", "-p", &std::process::id().to_string()])
                .output()
                .expect("ps runs");
            String::from_utf8_lossy(&out.stdout).trim().parse().unwrap_or(0)
        }
        const LOOKS: usize = 20_000;
        for (name, pooled) in [("without a pool", false), ("with the pool", true)] {
            // One look first, so one-time setup is not counted as growth.
            let _ = if pooled { on_screen_windows() } else { list_windows() };
            let before = resident_kb();
            for _ in 0..LOOKS {
                let _ = if pooled { on_screen_windows() } else { list_windows() };
            }
            let after = resident_kb();
            println!(
                "{name}: {LOOKS} looks, resident {before} KB -> {after} KB ({:+} KB)",
                after as i64 - before as i64
            );
        }
    }

    #[test]
    fn flips_y_to_the_appkit_origin() {
        let rect = Rect { x: 100, y: 50, width: 1280, height: 720 };
        let frame = appkit_frame(&rect, 1080.0);
        assert_eq!(frame.origin.x, 100.0);
        assert_eq!(frame.origin.y, 1080.0 - 50.0 - 720.0);
        assert_eq!(frame.size.width, 1280.0);
        assert_eq!(frame.size.height, 720.0);
    }
}
