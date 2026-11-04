//! The "Share this game" card: an ordinary window (like the setup guide, the
//! overlay's click-through windows cannot take a click) that draws the card on
//! a canvas, and the command that saves its PNG. Nothing is sent anywhere: the
//! card shows the player's own finished game, and saving writes to their
//! Pictures folder (Downloads when there is none), on Windows and macOS alike.

use std::path::{Path, PathBuf};

use base64::Engine;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

pub const SHARE_CARD_WINDOW: &str = "gamecard";
/// A card is about 1200x630; this is far above any real one.
const MAX_PNG_BYTES: usize = 8 * 1024 * 1024;
const PNG_MAGIC: [u8; 8] = [0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a];

/// Shows the card page, creating its window on first use.
pub fn open(app: &AppHandle) -> tauri::Result<()> {
    if let Some(window) = app.get_webview_window(SHARE_CARD_WINDOW) {
        window.show()?;
        window.unminimize()?;
        window.set_focus()?;
        return Ok(());
    }
    WebviewWindowBuilder::new(app, SHARE_CARD_WINDOW, WebviewUrl::App("index.html".into()))
        .title("wasfun.lol")
        .inner_size(720.0, 640.0)
        .min_inner_size(520.0, 480.0)
        .center()
        .focused(true)
        .build()?;
    Ok(())
}

#[tauri::command]
pub async fn open_share_card(app: AppHandle) -> Result<(), String> {
    open(&app).map_err(|error| error.to_string())
}

/// The PNG bytes of a base64 string, if they are a PNG of sane size.
fn decode_png(base64_png: &str) -> Result<Vec<u8>, String> {
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(base64_png.trim())
        .map_err(|_| "The picture is not valid base64".to_string())?;
    if bytes.len() > MAX_PNG_BYTES || !bytes.starts_with(&PNG_MAGIC) {
        return Err("The picture is not a PNG of a sane size".to_string());
    }
    Ok(bytes)
}

fn file_name(now: chrono::DateTime<chrono::Local>) -> String {
    format!("wasfun-lol-game-{}.png", now.format("%Y%m%d-%H%M%S"))
}

fn write_card(folder: &Path, name: &str, bytes: &[u8]) -> Result<PathBuf, String> {
    std::fs::create_dir_all(folder).map_err(|error| error.to_string())?;
    let path = folder.join(name);
    std::fs::write(&path, bytes).map_err(|error| error.to_string())?;
    Ok(path)
}

/// Saves the card to Pictures, or Downloads when the PC has no Pictures
/// folder; answers with the file's path.
#[tauri::command]
pub fn save_share_card(app: AppHandle, png_base64: String) -> Result<String, String> {
    let bytes = decode_png(&png_base64)?;
    let paths = app.path();
    let folder = paths
        .picture_dir()
        .or_else(|_| paths.download_dir())
        .map_err(|_| "Neither a Pictures nor a Downloads folder was found".to_string())?;
    write_card(&folder, &file_name(chrono::Local::now()), &bytes)
        .map(|path| path.display().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn png_base64() -> String {
        let mut bytes = PNG_MAGIC.to_vec();
        bytes.extend_from_slice(b"rest");
        base64::engine::general_purpose::STANDARD.encode(bytes)
    }

    #[test]
    fn only_a_png_is_saved() {
        assert!(decode_png(&png_base64()).is_ok());
        let not_png = base64::engine::general_purpose::STANDARD.encode(b"<html>");
        assert!(decode_png(&not_png).is_err());
        assert!(decode_png("%%%").is_err());
        let huge = base64::engine::general_purpose::STANDARD
            .encode([PNG_MAGIC.to_vec(), vec![0; MAX_PNG_BYTES]].concat());
        assert!(decode_png(&huge).is_err());
    }

    #[test]
    fn the_card_is_written_under_a_dated_name() {
        let directory = tempfile::tempdir().unwrap();
        let folder = directory.path().join("Pictures");
        let path = write_card(&folder, "wasfun-lol-game-x.png", b"png").unwrap();
        assert_eq!(std::fs::read(path).unwrap(), b"png");
        assert!(file_name(chrono::Local::now()).starts_with("wasfun-lol-game-"));
        assert!(file_name(chrono::Local::now()).ends_with(".png"));
    }
}
