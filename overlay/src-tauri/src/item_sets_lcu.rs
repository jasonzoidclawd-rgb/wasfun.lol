//! The League client behind `item_sets.rs`, and the two commands the overlay's
//! frontend calls: which champion the player has in champion select, and
//! adding their build paths to the client's item sets.

use crate::item_sets::{
    clear_with, import_in_game_with, import_with, local_champion_id, resolve_placement, shop_names_for, shop_record,
    switch_with, ImportOutcome, ItemSetClient, Placement, SetSpec, ShopRecord, ShopSets,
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

    async fn current_summoner(&self) -> Result<Value, String> {
        lcu::get_current_summoner(self.credentials).await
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

/// The sets of ours the shop has after the last import, for the champion
/// select panel to name. Forgotten when the app restarts; the next champion
/// select writes (or finds) them again.
static SHOP_SETS: std::sync::Mutex<Option<ShopSets>> = std::sync::Mutex::new(None);

/// Where the last champion select import put our sets, for an in-game switch
/// to rewrite. Forgotten when the app restarts (the switch then does nothing).
static PLACEMENT: std::sync::Mutex<Option<Placement>> = std::sync::Mutex::new(None);

fn note_shop(record: ShopRecord) {
    let Ok(mut shop) = SHOP_SETS.lock() else { return };
    match record {
        ShopRecord::Set(sets) => *shop = Some(sets),
        ShopRecord::Clear => *shop = None,
        ShopRecord::Keep => {}
    }
}

/// The names of our sets in the shop for `own`, empty when none were written for it.
pub(crate) fn shop_sets_for(own: Option<u32>) -> Vec<String> {
    SHOP_SETS
        .lock()
        .map(|shop| shop_names_for(shop.as_ref(), own))
        .unwrap_or_default()
}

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
    let mut view = crate::champ_select::view_from_session(&session?);
    view.shop_sets = shop_sets_for(view.own);
    Ok(Some(view))
}

/// The running client's credentials for the item-set write, or why there are
/// none: no client, or the China client, where the overlay only reads (owner
/// decision 2026-12-13, until it has been tried on a China account).
/// The China client is known by its folder or, failing that, by the region the
/// client itself reports (`lcu::read_client_region_locale`); an unanswered
/// region read leaves the folder's answer.
async fn writable_client_credentials() -> Result<LeagueClientCredentials, ImportOutcome> {
    let found = lcu::discover_lcu_client().ok_or(ImportOutcome::ClientUnavailable)?;
    if found.china {
        return Err(ImportOutcome::ChinaClient);
    }
    if lcu::read_client_region_locale(&found.credentials)
        .await
        .is_some_and(|region| region.is_china())
    {
        return Err(ImportOutcome::ChinaClient);
    }
    Ok(found.credentials)
}

/// Adds `sets` (laid out by the overlay, titled `wasfun.lol: …`) to the local
/// player's item sets for `champion_id`. Only in ARAM Mayhem and with the tray
/// switch on: in champion select, during GameStart loading, or in game when
/// the overlay was opened late or re-enabled (a repeat finds the sets already
/// there and writes nothing).
#[tauri::command]
pub async fn import_item_sets(
    detection: tauri::State<'_, crate::detection::DetectionState>,
    settings: tauri::State<'_, crate::settings::SettingsState>,
    champion_id: u32,
    sets: Vec<SetSpec>,
) -> Result<ImportOutcome, String> {
    if !settings.get().import_item_sets {
        note_shop(ShopRecord::Clear);
        return Ok(ImportOutcome::Disabled);
    }
    let latest = detection.latest();
    let in_game_or_loading = matches!(
        latest.phase,
        lcu::NormalizedGameflowPhase::GameStart
            | lcu::NormalizedGameflowPhase::InProgress
            | lcu::NormalizedGameflowPhase::Reconnect
    );
    if !latest.is_mayhem || !(in_game_or_loading || latest.phase == lcu::NormalizedGameflowPhase::ChampSelect) {
        return Ok(ImportOutcome::NotInChampSelect);
    }
    let credentials = match writable_client_credentials().await {
        Ok(credentials) => credentials,
        Err(outcome) => return Ok(outcome),
    };
    let _one_at_a_time = IMPORT_LOCK.lock().await;
    let client = LcuItemSets { credentials: &credentials };
    let (outcome, placement) = if in_game_or_loading {
        import_in_game_with(&client, champion_id, &sets).await
    } else {
        import_with(&client, champion_id, &sets).await
    };
    if let (Some(placement), Ok(mut placed)) = (placement, PLACEMENT.lock()) {
        *placed = Some(placement);
    }
    note_shop(shop_record(outcome, champion_id, &sets));
    Ok(outcome)
}

/// In an ARAM Mayhem game, after the player took an augment: rewrites our
/// sets for `champion_id` in the list, in the order given (the taken augment's
/// set first). Reuses champion select's placement when present, or resolves it
/// from the live client if the overlay started or re-enabled mid-game.
#[tauri::command]
pub async fn switch_item_sets(
    detection: tauri::State<'_, crate::detection::DetectionState>,
    settings: tauri::State<'_, crate::settings::SettingsState>,
    champion_id: u32,
    sets: Vec<SetSpec>,
) -> Result<ImportOutcome, String> {
    if !settings.get().import_item_sets {
        note_shop(ShopRecord::Clear);
        return Ok(ImportOutcome::Disabled);
    }
    let latest = detection.latest();
    if !latest.is_mayhem
        || !matches!(
            latest.phase,
            lcu::NormalizedGameflowPhase::InProgress | lcu::NormalizedGameflowPhase::Reconnect
        )
    {
        return Ok(ImportOutcome::NotInGame);
    }
    let credentials = match writable_client_credentials().await {
        Ok(credentials) => credentials,
        Err(outcome) => return Ok(outcome),
    };
    let _one_at_a_time = IMPORT_LOCK.lock().await;
    let client = LcuItemSets { credentials: &credentials };
    let stored = PLACEMENT
        .lock()
        .ok()
        .and_then(|placed| *placed)
        .filter(|placed| placed.champion_id == champion_id);
    let placement = match stored {
        Some(placed) => placed,
        None => match resolve_placement(&client, champion_id).await {
            Ok(placed) => {
                if let Ok(mut guard) = PLACEMENT.lock() {
                    *guard = Some(placed);
                }
                placed
            }
            Err(outcome) => return Ok(outcome),
        },
    };
    let outcome = switch_with(&client, placement, champion_id, &sets).await;
    note_shop(shop_record(outcome, champion_id, &sets));
    Ok(outcome)
}

/// Removes `wasfun.lol: ` item sets from the local player's list when toggled
/// off in the tray, leaving all of the player's own sets untouched (and never
/// writing on the China client).
pub(crate) async fn clear_own_item_sets() -> ImportOutcome {
    let credentials = match writable_client_credentials().await {
        Ok(credentials) => credentials,
        Err(outcome) => return outcome,
    };
    let _one_at_a_time = IMPORT_LOCK.lock().await;
    let outcome = clear_with(&LcuItemSets { credentials: &credentials }).await;
    if matches!(
        outcome,
        ImportOutcome::Written | ImportOutcome::Unchanged | ImportOutcome::Unverified
    ) {
        note_shop(ShopRecord::Clear);
        if let Ok(mut placed) = PLACEMENT.lock() {
            *placed = None;
        }
    }
    outcome
}
