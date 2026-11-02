//! The League client behind `item_sets.rs`, and the two commands the overlay's
//! frontend calls: which champion the player has in champion select, and
//! adding their build paths to the client's item sets.

use crate::item_sets::{
    import_with, local_champion_id, ImportOutcome, ItemSetClient, SetSpec,
};
use crate::lcu::{self, LeagueClientCredentials};
use serde_json::Value;

/// The running League client.
pub(crate) struct LcuItemSets<'a> {
    pub credentials: &'a LeagueClientCredentials,
}

impl ItemSetClient for LcuItemSets<'_> {
    async fn champ_select_session(&self) -> Result<Value, String> {
        lcu::get_allowed_lcu_json(self.credentials, "/lol-champ-select/v1/session").await
    }

    async fn gameflow_session(&self) -> Result<Value, String> {
        lcu::get_allowed_lcu_json(self.credentials, "/lol-gameflow/v1/session").await
    }

    async fn read_item_sets(&self, summoner_id: u64) -> Result<Value, String> {
        lcu::get_item_sets(self.credentials, summoner_id).await
    }

    async fn write_item_sets(&self, summoner_id: u64, list: &Value) -> Result<(), String> {
        lcu::put_item_sets(self.credentials, summoner_id, list).await
    }
}

/// One import at a time: two overlapping ones would each plan from the same
/// list and the second write would undo the first.
static IMPORT_LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

/// The champion the local player has in champion select, for the overlay to
/// look up builds for before the game starts. None outside champion select.
#[tauri::command]
pub async fn get_champ_select_champion() -> Option<u32> {
    let credentials = lcu::discover_lcu_credentials()?;
    let session = LcuItemSets { credentials: &credentials }
        .champ_select_session()
        .await
        .ok()?;
    local_champion_id(&session)
}

/// What the champion select panel shows right now: the player's champion, the
/// bench and their team (`champ_select.rs`). `None` outside ARAM Mayhem
/// champion select, and then nothing is asked of the client.
#[tauri::command]
pub async fn get_champ_select_view(
    detection: tauri::State<'_, crate::detection::DetectionState>,
) -> Result<Option<crate::champ_select::ChampSelectView>, String> {
    let latest = detection.latest();
    if !latest.is_mayhem || latest.phase != lcu::NormalizedGameflowPhase::ChampSelect {
        return Ok(None);
    }
    let Some(credentials) = lcu::discover_lcu_credentials() else {
        crate::champ_select_window::note_view_read(false);
        return Ok(None);
    };
    let session = LcuItemSets { credentials: &credentials }
        .champ_select_session()
        .await;
    crate::champ_select_window::note_view_read(session.is_ok());
    Ok(Some(crate::champ_select::view_from_session(&session?)))
}

/// Adds `sets` (laid out by the overlay, titled `wasfun.lol: …`) to the local
/// player's item sets for `champion_id`. Only while the client is in ARAM
/// Mayhem champion select and the tray switch is on.
#[tauri::command]
pub async fn import_item_sets(
    detection: tauri::State<'_, crate::detection::DetectionState>,
    settings: tauri::State<'_, crate::settings::SettingsState>,
    champion_id: u32,
    sets: Vec<SetSpec>,
) -> Result<ImportOutcome, String> {
    if !settings.get().import_item_sets {
        return Ok(ImportOutcome::Disabled);
    }
    let latest = detection.latest();
    if !latest.is_mayhem || latest.phase != lcu::NormalizedGameflowPhase::ChampSelect {
        return Ok(ImportOutcome::NotInChampSelect);
    }
    let Some(credentials) = lcu::discover_lcu_credentials() else {
        return Ok(ImportOutcome::ClientUnavailable);
    };
    let _one_at_a_time = IMPORT_LOCK.lock().await;
    Ok(import_with(&LcuItemSets { credentials: &credentials }, champion_id, &sets).await)
}
