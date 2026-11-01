//! Champion portraits for the champion select panel and item icons for the
//! build card, read from the League client's own game data
//! (`/lol-game-data/assets/v1/champion-icons/<id>.png` and
//! `/lol-game-data/assets/v1/items/<id>.png`): the same square icons the
//! client draws, always the client's patch, and no download from anywhere
//! else. Read-only, one request per icon, kept for the life of the app.

use crate::lcu::{self, LeagueClientCredentials};
use base64::Engine;
use std::collections::HashMap;
use std::sync::{LazyLock, Mutex};
use std::time::Duration;

/// The client's icons are about 20 KB; anything far bigger is not one.
const MAX_ICON_BYTES: usize = 512 * 1024;
const PNG_SIGNATURE: [u8; 8] = [0x89, b'P', b'N', b'G', b'\r', b'\n', 0x1a, b'\n'];

static ICONS: LazyLock<Mutex<HashMap<u32, String>>> = LazyLock::new(|| Mutex::new(HashMap::new()));
static ITEM_ICONS: LazyLock<Mutex<HashMap<u32, String>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

/// `champion_id` is a number, so nothing else can be put in the path.
pub(crate) fn champion_icon_path(champion_id: u32) -> String {
    format!("/lol-game-data/assets/v1/champion-icons/{champion_id}.png")
}

/// The shop's icon for an item, by the id the game reports it under (a Mayhem
/// copy's id included); a number, so nothing else can be put in the path.
pub(crate) fn item_icon_path(item_id: u32) -> String {
    format!("/lol-game-data/assets/v1/items/{item_id}.png")
}

/// The icon as a `data:` URL (the panel's CSP takes no other image source);
/// None for anything that is not a PNG of a sane size.
pub(crate) fn icon_data_url(bytes: &[u8]) -> Option<String> {
    if bytes.len() > MAX_ICON_BYTES || !bytes.starts_with(&PNG_SIGNATURE) {
        return None;
    }
    let encoded = base64::engine::general_purpose::STANDARD.encode(bytes);
    Some(format!("data:image/png;base64,{encoded}"))
}

async fn fetch_icon(credentials: &LeagueClientCredentials, path: &str) -> Result<Vec<u8>, String> {
    let bytes = reqwest::Client::builder()
        .danger_accept_invalid_certs(true)
        .timeout(Duration::from_secs(5))
        .build()
        .map_err(|error| error.to_string())?
        .get(format!("https://127.0.0.1:{}{}", credentials.port, path))
        .basic_auth("riot", Some(&credentials.auth_token))
        .send()
        .await
        .map_err(|error| error.to_string())?
        .error_for_status()
        .map_err(|error| error.to_string())?
        .bytes()
        .await
        .map_err(|error| error.to_string())?;
    Ok(bytes.to_vec())
}

/// One champion's portrait for the panel; None when the client is not running
/// or has no icon for it, and the panel then draws a plain tile.
#[tauri::command]
pub async fn get_champion_icon(champion_id: u32) -> Result<Option<String>, String> {
    if champion_id == 0 {
        return Ok(None);
    }
    if let Some(icon) = ICONS
        .lock()
        .map_err(|error| error.to_string())?
        .get(&champion_id)
    {
        return Ok(Some(icon.clone()));
    }
    let Some(credentials) = lcu::discover_lcu_credentials() else {
        return Ok(None);
    };
    let Some(icon) =
        icon_data_url(&fetch_icon(&credentials, &champion_icon_path(champion_id)).await?)
    else {
        return Ok(None);
    };
    ICONS
        .lock()
        .map_err(|error| error.to_string())?
        .insert(champion_id, icon.clone());
    Ok(Some(icon))
}

/// One item's shop icon for the build card; None when the client is not
/// running or has no icon for it, and the card then draws a plain tile.
#[tauri::command]
pub async fn get_item_icon(item_id: u32) -> Result<Option<String>, String> {
    if item_id == 0 {
        return Ok(None);
    }
    if let Some(icon) = ITEM_ICONS
        .lock()
        .map_err(|error| error.to_string())?
        .get(&item_id)
    {
        return Ok(Some(icon.clone()));
    }
    let Some(credentials) = lcu::discover_lcu_credentials() else {
        return Ok(None);
    };
    let Some(icon) = icon_data_url(&fetch_icon(&credentials, &item_icon_path(item_id)).await?)
    else {
        return Ok(None);
    };
    ITEM_ICONS
        .lock()
        .map_err(|error| error.to_string())?
        .insert(item_id, icon.clone());
    Ok(Some(icon))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_number_goes_in_the_path() {
        assert_eq!(
            champion_icon_path(266),
            "/lol-game-data/assets/v1/champion-icons/266.png"
        );
        assert_eq!(
            item_icon_path(223153),
            "/lol-game-data/assets/v1/items/223153.png"
        );
    }

    #[test]
    fn encodes_a_png() {
        let mut png = PNG_SIGNATURE.to_vec();
        png.extend_from_slice(b"rest");
        let url = icon_data_url(&png).unwrap();
        assert!(url.starts_with("data:image/png;base64,iVBORw0KGg"));
    }

    #[test]
    fn refuses_anything_that_is_not_a_png_of_a_sane_size() {
        assert_eq!(icon_data_url(b"<html>not found</html>"), None);
        assert_eq!(icon_data_url(&[]), None);
        let mut huge = PNG_SIGNATURE.to_vec();
        huge.resize(MAX_ICON_BYTES + 1, 0);
        assert_eq!(icon_data_url(&huge), None);
    }
}
