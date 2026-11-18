//! Putting the released app in place of a build that cannot update itself.
//!
//! A build without the release key (a PR test build, or one made on the
//! player's own computer) carries no public key, so the updater would refuse
//! every download. Such a copy used to say "install a release to get updates"
//! and leave the player to find the download; the owner ran a test build for
//! days without noticing (2026-11-13). Now "Check for updates" on such a build
//! reads the latest release's manifest and installs that release over this
//! copy the way the updater would: on macOS the app archive is unpacked into
//! /Applications and opened, on Windows the installer runs and restarts the
//! app. The manifest's signature is not checked, there being no key, so this
//! path serves test builds only; release builds keep the signed updater.

use serde::Serialize;
use std::path::Path;
use std::time::Duration;

/// The release manifest the updater reads too (tauri.conf.json `endpoints`).
pub const LATEST_JSON_URL: &str =
    "https://github.com/jasonzoidclawd-rgb/wasfun.lol-releases/releases/latest/download/latest.json";

#[cfg(target_os = "macos")]
const PLATFORM: &str = "darwin-aarch64";
#[cfg(target_os = "windows")]
const PLATFORM: &str = "windows-x86_64";
#[cfg(not(any(target_os = "macos", target_os = "windows")))]
const PLATFORM: &str = "";

/// Where the released app lives on macOS (release-overlay.yml ships `wasfun.lol.app`).
#[cfg(target_os = "macos")]
const MAC_APP_PATH: &str = "/Applications/wasfun.lol.app";

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct LatestRelease {
    pub version: String,
    pub url: String,
}

/// The latest release's version and this platform's download, from latest.json.
pub fn parse_latest(manifest: &serde_json::Value, platform: &str) -> Result<LatestRelease, String> {
    let version = manifest
        .get("version")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .ok_or_else(|| "the release manifest names no version".to_string())?;
    let url = manifest
        .get("platforms")
        .and_then(|p| p.get(platform))
        .and_then(|p| p.get("url"))
        .and_then(|u| u.as_str())
        .filter(|u| u.starts_with("https://"))
        .ok_or_else(|| format!("no release for {platform} yet"))?;
    Ok(LatestRelease {
        version: version.to_string(),
        url: url.to_string(),
    })
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent(crate::USER_AGENT)
        .timeout(Duration::from_secs(180))
        .build()
        .map_err(|e| format!("HTTP client failed: {e}"))
}

async fn fetch_latest() -> Result<LatestRelease, String> {
    let manifest: serde_json::Value = client()?
        .get(LATEST_JSON_URL)
        .send()
        .await
        .and_then(|r| r.error_for_status())
        .map_err(|e| format!("release manifest request failed: {e}"))?
        .json()
        .await
        .map_err(|e| format!("release manifest unreadable: {e}"))?;
    parse_latest(&manifest, PLATFORM)
}

/// The latest release the player could install, for the tray's update line.
#[tauri::command]
pub async fn latest_release() -> Result<LatestRelease, String> {
    fetch_latest().await
}

/// Download the latest release and install it over this copy, then leave
/// the app so the installed one can start. Returns only when it fails.
#[tauri::command]
pub async fn install_release(app: tauri::AppHandle) -> Result<(), String> {
    let release = fetch_latest().await?;
    let bytes = client()?
        .get(&release.url)
        .send()
        .await
        .and_then(|r| r.error_for_status())
        .map_err(|e| format!("release download failed: {e}"))?
        .bytes()
        .await
        .map_err(|e| format!("release download cut off: {e}"))?;
    if bytes.len() < 1024 * 1024 {
        return Err("release download too small to be the app".to_string());
    }
    // Kept until the installer or the new app no longer needs it: the
    // download is small and the OS clears its temporary folder.
    let dir = tempfile::Builder::new()
        .prefix("wasfun-release-")
        .tempdir()
        .map_err(|e| format!("no temporary folder: {e}"))?
        .keep();
    install(&dir, &bytes)?;
    app.exit(0);
    Ok(())
}

fn run(program: &str, args: &[&std::ffi::OsStr]) -> Result<(), String> {
    let output = std::process::Command::new(program)
        .args(args)
        .output()
        .map_err(|e| format!("{program} could not start: {e}"))?;
    if output.status.success() {
        return Ok(());
    }
    let err = String::from_utf8_lossy(&output.stderr);
    Err(format!(
        "{program} failed: {}",
        err.lines().last().unwrap_or("").trim()
    ))
}

/// macOS: unpack the app archive, swap it into /Applications, clear the
/// quarantine flag the download would otherwise carry, and open it once
/// this process has gone.
#[cfg(target_os = "macos")]
fn install(dir: &Path, bytes: &[u8]) -> Result<(), String> {
    let archive = dir.join("release.app.tar.gz");
    std::fs::write(&archive, bytes).map_err(|e| format!("could not save the download: {e}"))?;
    run("/usr/bin/tar", &[
        "-xzf".as_ref(),
        archive.as_os_str(),
        "-C".as_ref(),
        dir.as_os_str(),
    ])?;
    let unpacked = std::fs::read_dir(dir)
        .map_err(|e| format!("could not read the unpacked release: {e}"))?
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .find(|path| path.extension().is_some_and(|ext| ext == "app"))
        .ok_or_else(|| "the release archive holds no app".to_string())?;
    let target = Path::new(MAC_APP_PATH);
    if target.exists() {
        // Aside on the same volume (a rename, never a copy), then gone once
        // the new app is in place; a copy that is running keeps working from
        // its open files until it quits.
        let aside = tempfile::Builder::new()
            .prefix(".wasfun.lol-old-")
            .tempdir_in("/Applications")
            .map_err(|e| format!("cannot write to /Applications: {e}"))?;
        swap_app(target, aside, || {
            run("/usr/bin/ditto", &[unpacked.as_os_str(), target.as_os_str()])
        })?;
    } else {
        run("/usr/bin/ditto", &[unpacked.as_os_str(), target.as_os_str()])?;
    }
    let _ = run("/usr/bin/xattr", &[
        "-dr".as_ref(),
        "com.apple.quarantine".as_ref(),
        target.as_os_str(),
    ]);
    std::process::Command::new("/bin/sh")
        .args(["-c", "sleep 1; /usr/bin/open -a /Applications/wasfun.lol.app"])
        .spawn()
        .map_err(|e| format!("could not schedule the relaunch: {e}"))?;
    Ok(())
}

/// Moves the app at `target` into `aside`, then puts the new one in place with
/// `copy`. When the copy fails, its partial result is removed and the old app
/// goes back, so a failed update never leaves the computer without the app;
/// `aside` (and the old app in it) is deleted only once the copy succeeded.
#[cfg(any(target_os = "macos", test))]
fn swap_app(
    target: &Path,
    aside: tempfile::TempDir,
    copy: impl FnOnce() -> Result<(), String>,
) -> Result<(), String> {
    let old = aside.path().join("wasfun.lol.app");
    std::fs::rename(target, &old).map_err(|e| format!("could not move the old app aside: {e}"))?;
    if let Err(e) = copy() {
        let _ = std::fs::remove_dir_all(target);
        if let Err(back) = std::fs::rename(&old, target) {
            let kept = aside.keep();
            return Err(format!("{e}; the old app could not be put back ({back}) and is in {}", kept.display()));
        }
        return Err(e);
    }
    drop(aside);
    Ok(())
}

/// Windows: run the release's installer the way the updater does (passive
/// progress window, restart the app when done); it replaces this copy.
#[cfg(target_os = "windows")]
fn install(dir: &Path, bytes: &[u8]) -> Result<(), String> {
    let installer = dir.join("wasfun.lol-setup.exe");
    std::fs::write(&installer, bytes).map_err(|e| format!("could not save the download: {e}"))?;
    std::process::Command::new(&installer)
        .args(["/P", "/R"])
        .spawn()
        .map_err(|e| format!("the installer could not start: {e}"))?;
    Ok(())
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn install(_dir: &Path, _bytes: &[u8]) -> Result<(), String> {
    Err("no release for this computer".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn manifest() -> serde_json::Value {
        json!({
            "version": "0.3.7",
            "platforms": {
                "windows-x86_64": { "signature": "x", "url": "https://github.com/o/r/releases/download/overlay-v0.3.7/wasfun.lol_0.3.7_x64-setup.exe" },
                "darwin-aarch64": { "signature": "y", "url": "https://github.com/o/r/releases/download/overlay-v0.3.7/wasfun.lol_0.3.7_aarch64.app.tar.gz" }
            }
        })
    }

    fn app_at(dir: &Path, marker: &str) -> std::path::PathBuf {
        let app = dir.join("wasfun.lol.app");
        std::fs::create_dir_all(app.join("Contents")).unwrap();
        std::fs::write(app.join("Contents/marker"), marker).unwrap();
        app
    }

    #[test]
    fn a_failed_copy_puts_the_old_app_back() {
        let apps = tempfile::tempdir().unwrap();
        let target = app_at(apps.path(), "old");
        let aside = tempfile::Builder::new().prefix(".old-").tempdir_in(apps.path()).unwrap();
        let aside_path = aside.path().to_path_buf();
        let err = swap_app(&target, aside, || {
            std::fs::create_dir_all(target.join("Contents")).unwrap();
            std::fs::write(target.join("Contents/partial"), "half").unwrap();
            Err("ditto failed: disk full".to_string())
        })
        .unwrap_err();
        assert_eq!(err, "ditto failed: disk full");
        assert_eq!(std::fs::read_to_string(target.join("Contents/marker")).unwrap(), "old");
        assert!(!target.join("Contents/partial").exists());
        assert!(!aside_path.exists());
    }

    #[test]
    fn a_finished_copy_removes_the_old_app() {
        let apps = tempfile::tempdir().unwrap();
        let target = app_at(apps.path(), "old");
        let aside = tempfile::Builder::new().prefix(".old-").tempdir_in(apps.path()).unwrap();
        let aside_path = aside.path().to_path_buf();
        swap_app(&target, aside, || {
            app_at(apps.path(), "new");
            Ok(())
        })
        .unwrap();
        assert_eq!(std::fs::read_to_string(target.join("Contents/marker")).unwrap(), "new");
        assert!(!aside_path.exists());
    }

    #[test]
    fn reads_this_platforms_download_from_the_updater_manifest() {
        let mac = parse_latest(&manifest(), "darwin-aarch64").unwrap();
        assert_eq!(mac.version, "0.3.7");
        assert!(mac.url.ends_with(".app.tar.gz"));
        let win = parse_latest(&manifest(), "windows-x86_64").unwrap();
        assert!(win.url.ends_with("-setup.exe"));
    }

    #[test]
    fn says_when_the_manifest_has_nothing_for_this_computer() {
        assert_eq!(
            parse_latest(&manifest(), "linux-x86_64").unwrap_err(),
            "no release for linux-x86_64 yet"
        );
        assert!(parse_latest(&json!({ "platforms": {} }), "darwin-aarch64").is_err());
        let http = json!({ "version": "1", "platforms": { "darwin-aarch64": { "url": "http://x" } } });
        assert!(parse_latest(&http, "darwin-aarch64").is_err());
    }

    #[test]
    fn manifest_url_is_the_updaters() {
        let config = include_str!("../tauri.conf.json");
        assert!(config.contains(LATEST_JSON_URL));
    }
}
