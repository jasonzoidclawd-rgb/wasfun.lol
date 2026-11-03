//! macOS: the Screen Recording grant, and clearing a grant an older build of
//! the app left behind.
//!
//! macOS stores the grant with the app's code signature. When a build signed
//! by a different identity (an ad hoc build, or the build before the app had
//! its own certificate) is replaced, the old grant stays in System Settings,
//! switched on, but no longer counts: macOS then asks on every launch, and the
//! player finds the switch already on. So the first time a build starts
//! without the permission it clears its own entry before asking, and the
//! player switches on a fresh one. Later launches of that same build never
//! clear it again, so a "Don't Allow" is respected.
//!
//! The decision is plain logic so it is tested on every system; only the two
//! calls into macOS are macOS-only.

#![cfg_attr(not(target_os = "macos"), allow(dead_code))]

use std::path::Path;

/// File in the app data folder holding the stamp of the build that last
/// cleared its Screen Recording entry.
pub const CLEARED_STAMP_FILE: &str = "screen-recording-cleared";

/// Identifies one build of the running executable: its size and modification
/// time. A rebuilt or updated app changes both; relaunching the same copy
/// changes neither.
pub fn build_stamp(executable: &Path) -> Option<String> {
    let meta = std::fs::metadata(executable).ok()?;
    let modified = meta
        .modified()
        .ok()?
        .duration_since(std::time::UNIX_EPOCH)
        .ok()?
        .as_secs();
    Some(format!("{}:{}", meta.len(), modified))
}

/// Whether this launch should clear the app's Screen Recording entry before
/// asking: only without the permission, and only once per build.
pub fn should_clear_old_grant(has_access: bool, build: Option<&str>, last_cleared: Option<&str>) -> bool {
    match build {
        Some(build) if !has_access => last_cleared.map(str::trim) != Some(build),
        _ => false,
    }
}

/// Asks for Screen Recording if this build does not have it, first clearing
/// a stale entry once per build. macOS shows its own prompt; the permission
/// takes effect after the app restarts.
#[cfg(target_os = "macos")]
pub fn request_access(bundle_identifier: &str, data_dir: &Path) {
    use crate::game_window::{has_capture_access, request_capture_access};

    let has_access = has_capture_access();
    if has_access {
        return;
    }
    let build = std::env::current_exe().ok().and_then(|exe| build_stamp(&exe));
    let stamp_path = data_dir.join(CLEARED_STAMP_FILE);
    let last_cleared = std::fs::read_to_string(&stamp_path).ok();
    if should_clear_old_grant(has_access, build.as_deref(), last_cleared.as_deref()) {
        // `tccutil reset <service> <bundle id>` removes only this app's
        // entry. Without it nothing worse happens than today: macOS asks.
        let cleared = std::process::Command::new("/usr/bin/tccutil")
            .args(["reset", "ScreenCapture", bundle_identifier])
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .status()
            .is_ok_and(|status| status.success());
        if cleared {
            if let Some(build) = &build {
                let _ = std::fs::create_dir_all(data_dir);
                let _ = std::fs::write(&stamp_path, build);
            }
        }
    }
    request_capture_access();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_build_with_access_never_clears() {
        assert!(!should_clear_old_grant(true, Some("10:20"), None));
        assert!(!should_clear_old_grant(true, Some("10:20"), Some("1:2")));
    }

    #[test]
    fn a_build_without_access_clears_once() {
        assert!(should_clear_old_grant(false, Some("10:20"), None));
        assert!(!should_clear_old_grant(false, Some("10:20"), Some("10:20")));
        assert!(!should_clear_old_grant(false, Some("10:20"), Some("10:20\n")));
    }

    #[test]
    fn a_new_build_without_access_clears_again() {
        assert!(should_clear_old_grant(false, Some("11:30"), Some("10:20")));
    }

    #[test]
    fn an_unknown_build_never_clears() {
        // Without a stamp it could clear on every launch, which would
        // undo a "Don't Allow" each time.
        assert!(!should_clear_old_grant(false, None, None));
    }

    #[test]
    fn the_stamp_follows_the_file() {
        let dir = std::env::temp_dir().join(format!("wasfun-stamp-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let exe = dir.join("app");
        std::fs::write(&exe, b"build one").unwrap();
        let first = build_stamp(&exe).unwrap();
        assert_eq!(build_stamp(&exe).as_deref(), Some(first.as_str()));
        std::fs::write(&exe, b"build two, longer").unwrap();
        assert_ne!(build_stamp(&exe).unwrap(), first);
        assert_eq!(build_stamp(&dir.join("missing")), None);
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
