//! The overlay's data-only update: the site's latest augments, champions and
//! tiers (`/api/overlay/data`), fetched without a new release and saved in the
//! app's data folder so an offline start still has them.
//!
//! The frontend decides what to use (dataSource.ts); this side fetches with a
//! size limit and a timeout, keeps the cache file, and refuses to write over a
//! newer copy with an older one. Plain `std::fs` and the app data folder, so it
//! behaves the same on Windows and macOS.

use serde_json::Value;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::Manager;

/// The payload is under 1 MB; anything near this is not what the site serves.
pub const MAX_BYTES: usize = 8 * 1024 * 1024;
const CACHE_FILE: &str = "overlay-data-cache.json";
const FETCH_TIMEOUT_SECS: u64 = 20;

/// The window for the overlay and the one for the champion select panel both
/// ask; one writer at a time keeps the temporary file theirs alone.
static WRITE_LOCK: Mutex<()> = Mutex::new(());

/// The patch as (major, minor), e.g. "26.21" -> (26, 21).
fn patch_parts(patch: &str) -> Option<(u32, u32)> {
    let (major, minor) = patch.split_once('.')?;
    Some((major.parse().ok()?, minor.parse().ok()?))
}

/// (patch, pipeline time in seconds) of a payload, or None when its `version`
/// cannot be read.
fn version_of(payload: &Value) -> Option<((u32, u32), i64)> {
    let version = payload.get("version")?;
    let patch = patch_parts(version.get("patch")?.as_str()?)?;
    let at = chrono::DateTime::parse_from_rfc3339(version.get("scrapedAt")?.as_str()?).ok()?;
    Some((patch, at.timestamp()))
}

/// The shape every payload must have before it is saved: a readable version
/// and the three lists. (The frontend checks the rows themselves.)
fn looks_like_payload(payload: &Value) -> bool {
    version_of(payload).is_some()
        && ["augments", "champions"]
            .iter()
            .all(|key| payload.get(key).and_then(Value::as_array).is_some_and(|a| !a.is_empty()))
        && payload.get("tiers").is_some_and(Value::is_object)
}

/// Whether `new` is strictly newer than `old`: a higher patch, or the same
/// patch written later. An unreadable `old` is older than anything readable.
pub fn is_newer(new: &Value, old: &Value) -> bool {
    match (version_of(new), version_of(old)) {
        (None, _) => false,
        (Some(_), None) => true,
        (Some(a), Some(b)) => a > b,
    }
}

/// The saved copy, or None when there is none or it cannot be read.
pub fn read_cache(dir: &Path) -> Option<Value> {
    let path = dir.join(CACHE_FILE);
    let size = std::fs::metadata(&path).ok()?.len();
    if size == 0 || size as usize > MAX_BYTES {
        return None;
    }
    serde_json::from_slice(&std::fs::read(path).ok()?).ok()
}

/// Save `payload` unless the saved copy is the same or newer. A saved copy that
/// is not older still takes the payload's `withheld` (the site's kill switches
/// flip without a new version): the payload itself at the same version, else the
/// saved data with the new flags, so an offline start obeys the latest switch.
/// Ok(true) when written. The file is replaced whole (written aside, then
/// renamed), so a crash leaves the old copy, never half of a new one.
pub fn write_cache(dir: &Path, payload: &Value) -> Result<bool, String> {
    if !looks_like_payload(payload) {
        return Err("Overlay data has an unexpected shape".to_string());
    }
    let _guard = WRITE_LOCK.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    let mut merged: Option<Value> = None;
    if let Some(existing) = read_cache(dir) {
        if !is_newer(payload, &existing) {
            if payload.get("withheld") == existing.get("withheld") {
                return Ok(false);
            }
            if version_of(payload) != version_of(&existing) {
                let mut kept = existing;
                match payload.get("withheld") {
                    Some(flags) => kept["withheld"] = flags.clone(),
                    None => {
                        kept.as_object_mut().map(|o| o.remove("withheld"));
                    }
                }
                merged = Some(kept);
            }
        }
    }
    let bytes = serde_json::to_vec(merged.as_ref().unwrap_or(payload))
        .map_err(|e| format!("Overlay data unwritable: {}", e))?;
    if bytes.len() > MAX_BYTES {
        return Err("Overlay data is too large".to_string());
    }
    std::fs::create_dir_all(dir).map_err(|e| format!("Overlay data folder failed: {}", e))?;
    let tmp: PathBuf = dir.join(format!("{}.tmp", CACHE_FILE));
    std::fs::write(&tmp, &bytes).map_err(|e| format!("Overlay data not saved: {}", e))?;
    std::fs::rename(&tmp, dir.join(CACHE_FILE)).map_err(|e| {
        let _ = std::fs::remove_file(&tmp);
        format!("Overlay data not saved: {}", e)
    })?;
    Ok(true)
}

/// The site's latest overlay data, passed through for the frontend to check.
/// Any failure (offline, a non-200, too large, not JSON) is an Err.
#[tauri::command]
pub async fn fetch_overlay_data() -> Result<Value, String> {
    crate::get_overlay_json_limited(
        "/api/overlay/data",
        &[],
        "Overlay data",
        std::time::Duration::from_secs(FETCH_TIMEOUT_SECS),
        MAX_BYTES,
    )
    .await
}

/// The copy saved by an earlier run; null when there is none.
#[tauri::command]
pub fn read_overlay_data_cache(app: tauri::AppHandle) -> Result<Option<Value>, String> {
    let dir = app.path().app_data_dir().map_err(|e| format!("No data folder: {}", e))?;
    Ok(read_cache(&dir))
}

/// Save an update the frontend has checked, if it is newer than the saved one.
#[tauri::command]
pub fn write_overlay_data_cache(app: tauri::AppHandle, data: Value) -> Result<bool, String> {
    let dir = app.path().app_data_dir().map_err(|e| format!("No data folder: {}", e))?;
    write_cache(&dir, &data)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn payload(patch: &str, at: &str) -> Value {
        json!({
            "version": { "patch": patch, "scrapedAt": at },
            "augments": [{ "slug": "a" }],
            "champions": [{ "slug": "garen" }],
            "tiers": { "champions": {} },
        })
    }

    #[test]
    fn newer_means_a_higher_patch_or_the_same_patch_later() {
        let base = payload("26.21", "2026-11-03T10:00:00+00:00");
        assert!(is_newer(&payload("26.22", "2026-11-01T00:00:00+00:00"), &base));
        assert!(is_newer(&payload("26.21", "2026-11-03T22:00:00+00:00"), &base));
        assert!(!is_newer(&base, &base));
        assert!(!is_newer(&payload("26.9", "2026-12-01T00:00:00+00:00"), &payload("26.10", "2026-11-01T00:00:00+00:00")));
        assert!(!is_newer(&json!({ "version": { "patch": "latest" } }), &base));
        assert!(is_newer(&base, &json!({})));
    }

    #[test]
    fn writes_then_reads_back() {
        let dir = tempfile::tempdir().unwrap();
        assert!(read_cache(dir.path()).is_none());
        let first = payload("26.21", "2026-11-03T10:00:00+00:00");
        assert!(write_cache(dir.path(), &first).unwrap());
        assert_eq!(read_cache(dir.path()), Some(first));
    }

    #[test]
    fn an_older_or_equal_copy_never_replaces_a_newer_one() {
        let dir = tempfile::tempdir().unwrap();
        let newer = payload("26.22", "2026-11-04T10:00:00+00:00");
        write_cache(dir.path(), &newer).unwrap();
        assert!(!write_cache(dir.path(), &payload("26.21", "2026-11-03T10:00:00+00:00")).unwrap());
        assert!(!write_cache(dir.path(), &newer).unwrap());
        assert_eq!(read_cache(dir.path()), Some(newer));
        let newest = payload("26.22", "2026-11-04T20:00:00+00:00");
        assert!(write_cache(dir.path(), &newest).unwrap());
        assert_eq!(read_cache(dir.path()), Some(newest));
    }

    #[test]
    fn a_flipped_switch_is_saved_without_a_new_version() {
        let dir = tempfile::tempdir().unwrap();
        let on = payload("26.22", "2026-11-04T10:00:00+00:00");
        write_cache(dir.path(), &on).unwrap();
        // same version, the switch turned off: the payload replaces the copy
        let mut off = on.clone();
        off["withheld"] = json!({ "augmentStats": true });
        assert!(write_cache(dir.path(), &off).unwrap());
        assert_eq!(read_cache(dir.path()), Some(off.clone()));
        // an older download with the switch back on: the newer data stays, its flags go
        let mut older_on = payload("26.21", "2026-11-03T10:00:00+00:00");
        older_on["augments"] = json!([{ "slug": "old" }]);
        assert!(write_cache(dir.path(), &older_on).unwrap());
        assert_eq!(read_cache(dir.path()), Some(on.clone()));
        // nothing changed: nothing written
        assert!(!write_cache(dir.path(), &older_on).unwrap());
    }

    #[test]
    fn refuses_a_payload_of_the_wrong_shape() {
        let dir = tempfile::tempdir().unwrap();
        for bad in [
            json!("nope"),
            json!({ "version": { "patch": "26.21", "scrapedAt": "2026-11-03T10:00:00+00:00" } }),
            json!({ "version": { "patch": "x" }, "augments": [1], "champions": [1], "tiers": {} }),
        ] {
            assert!(write_cache(dir.path(), &bad).is_err());
        }
        assert!(read_cache(dir.path()).is_none());
    }

    #[test]
    fn an_unreadable_cache_file_reads_as_none_and_is_replaced() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join(CACHE_FILE), b"{ not json").unwrap();
        assert!(read_cache(dir.path()).is_none());
        let fresh = payload("26.21", "2026-11-03T10:00:00+00:00");
        assert!(write_cache(dir.path(), &fresh).unwrap());
        assert_eq!(read_cache(dir.path()), Some(fresh));
    }
}
