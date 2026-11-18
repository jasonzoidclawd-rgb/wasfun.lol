//! Champion portraits for the champion select panel and item icons for the
//! build card, read from the League client's own game data
//! (`/lol-game-data/assets/v1/champion-icons/<id>.png`; an item's icon is the
//! path the client's own `/lol-game-data/assets/v1/items.json` gives it): the same square icons the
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
/// Item id to the icon path the client's own item list gives it, read once.
static ITEM_ICON_PATHS: LazyLock<Mutex<Option<HashMap<u32, String>>>> =
    LazyLock::new(|| Mutex::new(None));
/// Held while the item list is read, so a card's dozen icons wait for one read
/// instead of each downloading the whole list at once.
static ITEM_LIST_READ: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

/// Not an answer about an icon: the client could not be reached, so the panel asks again.
const CLIENT_UNREACHABLE: &str = "the League client is not reachable";

/// `champion_id` is a number, so nothing else can be put in the path.
pub(crate) fn champion_icon_path(champion_id: u32) -> String {
    format!("/lol-game-data/assets/v1/champion-icons/{champion_id}.png")
}

/// The shop's icon for an item, by the id the game reports it under (a Mayhem
/// copy's id included); a number, so nothing else can be put in the path.
pub(crate) fn item_icon_path(item_id: u32) -> String {
    format!("/lol-game-data/assets/v1/items/{item_id}.png")
}

/// The client's list of every item, with the icon path each one is drawn from.
const ITEM_LIST_PATH: &str = "/lol-game-data/assets/v1/items.json";

/// An icon path taken from the client's item list is used only when it stays
/// under the client's own asset folder and is made of plain path characters.
fn is_safe_asset_path(path: &str) -> bool {
    path.starts_with("/lol-game-data/assets/")
        && !path.contains("..")
        && path
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '/' | '_' | '-' | '.'))
}

/// `[{"id": 3006, "iconPath": "/lol-game-data/assets/ASSETS/Items/Icons2D/..png"}, ..]`
/// to id -> path; entries without a usable id or path are left out.
pub(crate) fn parse_item_icon_paths(json: &[u8]) -> HashMap<u32, String> {
    let Ok(serde_json::Value::Array(rows)) = serde_json::from_slice::<serde_json::Value>(json)
    else {
        return HashMap::new();
    };
    rows.iter()
        .filter_map(|row| {
            let id = u32::try_from(row.get("id")?.as_u64()?).ok()?;
            let path = row.get("iconPath")?.as_str()?;
            is_safe_asset_path(path).then(|| (id, path.to_string()))
        })
        .collect()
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

/// One champion's portrait for the panel; None when the client answered that
/// it has no icon for it (the panel draws a plain tile for good). An Err (the
/// client not reachable, no answer in time) is not an answer: the panel asks again.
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
        return Err(CLIENT_UNREACHABLE.to_string());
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

/// The client's item list, read once per app run (a failed read is asked again).
async fn item_icon_paths(
    credentials: &LeagueClientCredentials,
) -> Result<HashMap<u32, String>, String> {
    if let Some(paths) = ITEM_ICON_PATHS
        .lock()
        .map_err(|error| error.to_string())?
        .as_ref()
    {
        return Ok(paths.clone());
    }
    let _reading = ITEM_LIST_READ.lock().await;
    // Another icon's ask may have read the list while this one waited.
    if let Some(paths) = ITEM_ICON_PATHS
        .lock()
        .map_err(|error| error.to_string())?
        .as_ref()
    {
        return Ok(paths.clone());
    }
    let paths = parse_item_icon_paths(&fetch_icon(credentials, ITEM_LIST_PATH).await?);
    if !paths.is_empty() {
        *ITEM_ICON_PATHS.lock().map_err(|error| error.to_string())? = Some(paths.clone());
    }
    Ok(paths)
}

/// One item's shop icon for the build card; None when the client answered that
/// it has no icon for it (the card draws a plain tile for good). An Err (the
/// client not reachable, no answer in time) is not an answer: the card asks again.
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
        return Err(CLIENT_UNREACHABLE.to_string());
    };
    let listed = match item_icon_paths(&credentials).await {
        Ok(paths) => paths,
        // A client without the list: the plain id path below is still tried.
        Err(error) if error.contains("404") => HashMap::new(),
        Err(error) => return Err(error),
    };
    // The list names the path; the plain id path is the fallback for an id it lacks.
    let path = listed
        .get(&item_id)
        .cloned()
        .unwrap_or_else(|| item_icon_path(item_id));
    let bytes = match fetch_icon(&credentials, &path).await {
        Ok(bytes) => bytes,
        // The client answered that it has no such icon: remember that, draw a tile.
        Err(error) if error.contains("404") => return Ok(None),
        Err(error) => return Err(error),
    };
    let Some(icon) = icon_data_url(&bytes) else {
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
    fn reads_icon_paths_from_the_client_item_list() {
        let list = br#"[
            {"id": 3006, "iconPath": "/lol-game-data/assets/ASSETS/Items/Icons2D/3006_Berserkers_Greaves.png"},
            {"id": 223153, "iconPath": "/lol-game-data/assets/ASSETS/Items/Icons2D/3153_Mayhem.png"},
            {"id": 1, "iconPath": ""},
            {"id": 2},
            {"id": 3, "iconPath": "/etc/passwd"},
            {"id": 4, "iconPath": "/lol-game-data/assets/../../etc/passwd"},
            {"id": 5, "iconPath": "/lol-game-data/assets/a b.png"},
            {"iconPath": "/lol-game-data/assets/x.png"}
        ]"#;
        let paths = parse_item_icon_paths(list);
        assert_eq!(paths.len(), 2);
        assert_eq!(
            paths[&3006],
            "/lol-game-data/assets/ASSETS/Items/Icons2D/3006_Berserkers_Greaves.png"
        );
        assert!(paths.contains_key(&223153));
        assert!(parse_item_icon_paths(b"<html>").is_empty());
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
