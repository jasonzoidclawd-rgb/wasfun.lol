//! What the card names were read as on each pick screen, kept on this computer
//! only (never uploaded), so a missed or stale offer can be traced afterwards:
//! the collector keeps only confirmed offers, which says nothing about a card
//! that never matched. One JSON line per change in what the overlay read;
//! the file is replaced by a fresh one past `MAX_BYTES`, keeping one older file.

use std::io::Write;
use std::path::Path;
use std::sync::Mutex;

use serde_json::Value;
use tauri::Manager;

pub const LOG_FILE: &str = "offer-reads.jsonl";
pub const OLD_LOG_FILE: &str = "offer-reads.1.jsonl";
pub const MAX_BYTES: u64 = 1024 * 1024;
/// A line is a few card names; anything longer is not what the overlay sends.
const MAX_LINE_BYTES: usize = 4096;

static WRITE_LOCK: Mutex<()> = Mutex::new(());

pub fn append_read(dir: &Path, entry: &Value, now_ms: i64) -> Result<(), String> {
    let mut entry = entry.clone();
    let object = entry
        .as_object_mut()
        .ok_or_else(|| "a read is a JSON object".to_string())?;
    object.insert("at".to_string(), Value::from(now_ms));
    let mut line = serde_json::to_vec(&entry).map_err(|e| e.to_string())?;
    if line.len() > MAX_LINE_BYTES {
        return Err("a read line is too long".to_string());
    }
    line.push(b'\n');

    let _guard = WRITE_LOCK.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let path = dir.join(LOG_FILE);
    let size = std::fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
    if size + line.len() as u64 > MAX_BYTES {
        std::fs::rename(&path, dir.join(OLD_LOG_FILE)).map_err(|e| e.to_string())?;
    }
    std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)
        .and_then(|mut file| file.write_all(&line))
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn log_offer_read(app: tauri::AppHandle, entry: Value) -> Result<(), String> {
    let dir = app.path().app_data_dir().map_err(|e| format!("No data folder: {}", e))?;
    append_read(&dir, &entry, chrono::Utc::now().timestamp_millis())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn appends_one_stamped_line_per_read() {
        let dir = tempfile::tempdir().unwrap();
        append_read(dir.path(), &json!({"screen": 2, "read": [[0, "三連射"]]}), 10).unwrap();
        append_read(dir.path(), &json!({"screen": 2, "read": []}), 11).unwrap();
        let text = std::fs::read_to_string(dir.path().join(LOG_FILE)).unwrap();
        let lines: Vec<Value> = text.lines().map(|l| serde_json::from_str(l).unwrap()).collect();
        assert_eq!(lines.len(), 2);
        assert_eq!(lines[0]["at"], 10);
        assert_eq!(lines[0]["read"][0][1], "三連射");
    }

    #[test]
    fn keeps_one_older_file_once_the_log_is_full() {
        let dir = tempfile::tempdir().unwrap();
        let big = "x".repeat(3000);
        let entry = json!({ "read": [[0, big]] });
        let per_line = serde_json::to_vec(&json!({ "read": [[0, "x".repeat(3000)]], "at": 1 })).unwrap().len() as u64 + 1;
        let lines_to_fill = MAX_BYTES / per_line + 1;
        for _ in 0..lines_to_fill {
            append_read(dir.path(), &entry, 1).unwrap();
        }
        assert!(dir.path().join(OLD_LOG_FILE).exists());
        assert!(std::fs::metadata(dir.path().join(LOG_FILE)).unwrap().len() <= MAX_BYTES);
        assert!(std::fs::metadata(dir.path().join(OLD_LOG_FILE)).unwrap().len() <= MAX_BYTES);
    }

    #[test]
    fn refuses_anything_but_a_small_object() {
        let dir = tempfile::tempdir().unwrap();
        assert!(append_read(dir.path(), &json!(["not", "an", "object"]), 1).is_err());
        assert!(append_read(dir.path(), &json!({ "read": "y".repeat(5000) }), 1).is_err());
        assert!(!dir.path().join(LOG_FILE).exists());
    }
}
