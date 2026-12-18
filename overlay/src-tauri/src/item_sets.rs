//! Puts this overlay's build paths into the League client as item sets, which
//! the game's shop shows on its 建議 (Recommended) tab.
//!
//! This is the one thing the overlay ever writes to the client, and only in
//! ARAM Mayhem champion select. The client keeps the player's item sets as one
//! list that a write replaces as a whole, so the plan is built to never cost
//! the player a set: every set that is not ours is carried over as the raw JSON
//! the client gave, in its place; nothing is written when the list could not be
//! read; the list is read again after the write and the original is put back if
//! any of the player's sets went missing. Only sets titled `wasfun.lol: …` are
//! ever dropped or replaced.
//!
//! `plan_item_sets` and the checks around it are pure. `import_with` is the
//! sequence of requests, written against `ItemSetClient` so the tests can fake
//! the client; `item_sets_lcu.rs` has the real one and the commands.

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

/// Starts the title of every set this overlay writes.
pub const OWN_PREFIX: &str = "wasfun.lol: ";
/// Howling Abyss, the map ARAM Mayhem is played on; used when the client's
/// game session does not name the map.
pub const HOWLING_ABYSS_MAP_ID: i64 = 12;

/// Up to four play-style sets and four augment sets (model/itemSet.ts).
const MAX_SETS: usize = 8;
const MAX_BLOCKS: usize = 12;
const MAX_ITEMS: usize = 12;
const MAX_TEXT: usize = 120;

#[derive(Debug, PartialEq, Eq)]
pub enum PlanError {
    /// The client's list was not an object with an `itemSets` array.
    ListUnreadable,
    /// A set from the frontend is not one this overlay writes.
    BadSet(&'static str),
}

/// One set as the frontend lays it out (`model/itemSet.ts`).
#[derive(Debug, Clone, Deserialize, PartialEq, Eq)]
pub struct SetSpec {
    pub title: String,
    pub blocks: Vec<BlockSpec>,
}

#[derive(Debug, Clone, Deserialize, PartialEq, Eq)]
pub struct BlockSpec {
    #[serde(rename = "type")]
    pub block_type: String,
    pub items: Vec<ItemSpec>,
}

#[derive(Debug, Clone, Deserialize, PartialEq, Eq)]
pub struct ItemSpec {
    pub id: String,
    pub count: u32,
}

pub fn is_own_title(title: &str) -> bool {
    title.starts_with(OWN_PREFIX)
}

fn is_own(set: &Value) -> bool {
    set.get("title").and_then(Value::as_str).is_some_and(is_own_title)
}

/// Refuses anything that is not a plain set of ours: the webview can call the
/// command, so the shape is checked here too.
pub fn check_specs(specs: &[SetSpec]) -> Result<(), PlanError> {
    if specs.is_empty() || specs.len() > MAX_SETS {
        return Err(PlanError::BadSet("number of sets"));
    }
    for spec in specs {
        if !is_own_title(&spec.title) || spec.title.chars().count() > MAX_TEXT {
            return Err(PlanError::BadSet("title"));
        }
        if spec.blocks.is_empty() || spec.blocks.len() > MAX_BLOCKS {
            return Err(PlanError::BadSet("number of blocks"));
        }
        for block in &spec.blocks {
            if block.block_type.is_empty() || block.block_type.chars().count() > MAX_TEXT {
                return Err(PlanError::BadSet("block title"));
            }
            if block.items.is_empty() || block.items.len() > MAX_ITEMS {
                return Err(PlanError::BadSet("number of items"));
            }
            for item in &block.items {
                let digits = !item.id.is_empty()
                    && item.id.len() <= 7
                    && item.id.bytes().all(|b| b.is_ascii_digit());
                if !digits || item.count == 0 || item.count > 9 {
                    return Err(PlanError::BadSet("item"));
                }
            }
        }
    }
    Ok(())
}

fn set_json(spec: &SetSpec, champion_id: u32, map_id: i64, uid: String, sortrank: i64) -> Value {
    let blocks: Vec<Value> = spec
        .blocks
        .iter()
        .map(|block| {
            let items: Vec<Value> = block
                .items
                .iter()
                .map(|item| json!({ "id": item.id, "count": item.count }))
                .collect();
            json!({
                "type": block.block_type,
                "items": items,
                "showIfSummonerSpell": "",
                "hideIfSummonerSpell": "",
            })
        })
        .collect();
    json!({
        "uid": uid,
        "title": spec.title,
        "type": "custom",
        "map": "any",
        "mode": "any",
        "sortrank": sortrank,
        "startedFrom": "blank",
        "associatedChampions": [champion_id],
        "associatedMaps": [map_id],
        "preferredItemSlots": [],
        "blocks": blocks,
    })
}

/// The list to write back: every set that is not ours exactly as the client
/// gave it, then our sets for `champion_id` on `map_id`. A set of ours with the same title
/// as before keeps its `uid` and `sortrank`; `new_uid` supplies the others.
/// Everything else in the list object is carried over untouched.
pub fn plan_item_sets(
    current: &Value,
    champion_id: u32,
    map_id: i64,
    specs: &[SetSpec],
    new_uid: impl FnMut() -> String,
) -> Result<Value, PlanError> {
    plan_item_sets_ranked(current, champion_id, map_id, specs, new_uid, Ranks::Keep)
}

/// How a plan ranks our sets: `Keep` gives a set of ours the `sortrank` it had
/// under the same title; `InOrder` ranks them as `specs` lists them (an in-game
/// switch, which puts the taken augment's set first).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Ranks {
    Keep,
    InOrder,
}

/// `plan_item_sets`, choosing how our sets are ranked.
pub fn plan_item_sets_ranked(
    current: &Value,
    champion_id: u32,
    map_id: i64,
    specs: &[SetSpec],
    mut new_uid: impl FnMut() -> String,
    ranks: Ranks,
) -> Result<Value, PlanError> {
    check_specs(specs)?;
    let sets = current
        .get("itemSets")
        .and_then(Value::as_array)
        .ok_or(PlanError::ListUnreadable)?;

    let previous: Vec<&Value> = sets.iter().filter(|set| is_own(set)).collect();
    let mut planned: Vec<Value> = sets.iter().filter(|set| !is_own(set)).cloned().collect();
    for (index, spec) in specs.iter().enumerate() {
        let before = previous
            .iter()
            .find(|set| set.get("title").and_then(Value::as_str) == Some(spec.title.as_str()));
        let uid = before
            .and_then(|set| set.get("uid").and_then(Value::as_str))
            .map(str::to_string)
            .unwrap_or_else(&mut new_uid);
        let sortrank = match ranks {
            Ranks::Keep => before
                .and_then(|set| set.get("sortrank").and_then(Value::as_i64))
                .unwrap_or(index as i64),
            Ranks::InOrder => index as i64,
        };
        planned.push(set_json(spec, champion_id, map_id, uid, sortrank));
    }

    let mut body = current.clone();
    body["itemSets"] = Value::Array(planned);
    Ok(body)
}

fn uids_of_others(list: &Value) -> Option<Vec<String>> {
    let sets = list.get("itemSets")?.as_array()?;
    Some(
        sets.iter()
            .filter(|set| !is_own(set))
            .map(|set| set.get("uid").and_then(Value::as_str).unwrap_or_default().to_string())
            .collect(),
    )
}

/// After a write: every set of the player's that was in the list before is
/// still there. False when the list cannot be read or a set is gone.
pub fn players_sets_survived(before: &Value, after: &Value) -> bool {
    match (uids_of_others(before), uids_of_others(after)) {
        (Some(before), Some(after)) => before.iter().all(|uid| after.contains(uid)) && before.len() == after.len(),
        _ => false,
    }
}

/// A random version-4 UUID, the form the client gives its own sets.
pub fn random_uid() -> String {
    use rand::RngCore;
    let mut bytes = [0u8; 16];
    rand::thread_rng().fill_bytes(&mut bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    let hex = hex::encode(bytes);
    format!(
        "{}-{}-{}-{}-{}",
        &hex[0..8],
        &hex[8..12],
        &hex[12..16],
        &hex[16..20],
        &hex[20..32]
    )
}

/// The local player in a `/lol-champ-select/v1/session` document.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ChampSelectPlayer {
    /// 0 until a champion is assigned.
    pub champion_id: u32,
    pub summoner_id: u64,
}

pub fn champ_select_player(session: &Value) -> Option<ChampSelectPlayer> {
    let cell = session.get("localPlayerCellId")?.as_i64()?;
    let mine = session
        .get("myTeam")?
        .as_array()?
        .iter()
        .find(|player| player.get("cellId").and_then(Value::as_i64) == Some(cell))?;
    Some(ChampSelectPlayer {
        champion_id: mine
            .get("championId")
            .and_then(Value::as_u64)
            .and_then(|id| u32::try_from(id).ok())
            .unwrap_or(0),
        summoner_id: mine.get("summonerId").and_then(Value::as_u64).unwrap_or(0),
    })
}

/// The champion the local player has in champion select; None until one is
/// assigned.
pub fn local_champion_id(session: &Value) -> Option<u32> {
    champ_select_player(session)
        .map(|player| player.champion_id)
        .filter(|id| *id > 0)
}

/// The map of the game being queued for, from a `/lol-gameflow/v1/session`
/// document.
pub fn session_map_id(gameflow_session: &Value) -> i64 {
    gameflow_session
        .pointer("/gameData/queue/mapId")
        .or_else(|| gameflow_session.pointer("/map/id"))
        .and_then(Value::as_i64)
        .filter(|id| *id > 0)
        .unwrap_or(HOWLING_ABYSS_MAP_ID)
}

/// The sets of ours the shop has for one champion after an import, by their
/// names without the `wasfun.lol: ` prefix. Kept so champion select can tell
/// the player where the builds went.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ShopSets {
    pub champion_id: u32,
    pub names: Vec<String>,
}

/// What an import leaves the shop with: `Some` when our sets for the champion
/// are in the client's list (written, already there, or written but not
/// read back), `None` when they are not, and the previous record stands for
/// an outcome that says nothing about the list (`Keep`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ShopRecord {
    Set(ShopSets),
    Clear,
    Keep,
}

pub fn shop_record(outcome: ImportOutcome, champion_id: u32, specs: &[SetSpec]) -> ShopRecord {
    match outcome {
        ImportOutcome::Written | ImportOutcome::Unchanged | ImportOutcome::Unverified => {
            ShopRecord::Set(ShopSets {
                champion_id,
                names: specs
                    .iter()
                    .map(|spec| spec.title.strip_prefix(OWN_PREFIX).unwrap_or(&spec.title).to_string())
                    .collect(),
            })
        }
        ImportOutcome::Restored | ImportOutcome::Disabled => ShopRecord::Clear,
        _ => ShopRecord::Keep,
    }
}

/// The names to show for `own`: the record's, when it is for that champion.
pub fn shop_names_for(record: Option<&ShopSets>, own: Option<u32>) -> Vec<String> {
    match (record, own) {
        (Some(record), Some(own)) if record.champion_id == own => record.names.clone(),
        _ => Vec::new(),
    }
}

/// What an import came to; the frontend decides from it whether to try again.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ImportOutcome {
    /// Our sets for this champion are in the client's list.
    Written,
    /// They already were, exactly.
    Unchanged,
    /// A set of the player's went missing in the write; their original list was
    /// put back and nothing of ours is in it.
    Restored,
    /// A set of the player's went missing in the write, and putting their
    /// original list back was refused: their list is not as it was.
    RestoreFailed,
    /// Written, but the list could not be read again to check it.
    Unverified,
    /// Switched off in the tray.
    Disabled,
    NotInChampSelect,
    /// An in-game switch asked outside an ARAM Mayhem game.
    NotInGame,
    /// An in-game switch with no champion select write to follow: the overlay
    /// did not write this champion's sets before the game (or restarted since).
    NotPlaced,
    NoChampion,
    /// The player is on another champion than the one asked for.
    ChampionChanged,
    NoSummoner,
    ClientUnavailable,
    /// The China client: the overlay reads it but does not write the list there.
    ChinaClient,
    /// The client's list could not be read, so nothing was written.
    ListUnreadable,
    WriteFailed,
    BadRequest,
}

/// The requests an import makes of the client.
pub(crate) trait ItemSetClient {
    async fn champ_select_session(&self) -> Result<Value, String>;
    async fn gameflow_session(&self) -> Result<Value, String>;
    /// The player's own account document (summoner id), for an import once
    /// champion select is over.
    async fn current_summoner(&self) -> Result<Value, String>;
    async fn read_item_sets(&self, summoner_id: u64) -> Result<Value, String>;
    async fn write_item_sets(&self, summoner_id: u64, list: &Value) -> Result<(), String>;
}

/// Where a champion select import put our sets: the local player's list, the
/// champion and the map. Kept so an in-game switch can rewrite the same list,
/// since the champion select session is gone once the game starts.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Placement {
    pub champion_id: u32,
    pub summoner_id: u64,
    pub map_id: i64,
}

/// Adds our sets for `champion_id` to the local player's list, and checks the
/// player's own sets are all still there afterwards. Also says where they
/// went, when the client named the player.
pub(crate) async fn import_with(
    client: &impl ItemSetClient,
    champion_id: u32,
    specs: &[SetSpec],
) -> (ImportOutcome, Option<Placement>) {
    if champion_id == 0 || check_specs(specs).is_err() {
        return (ImportOutcome::BadRequest, None);
    }
    let Ok(session) = client.champ_select_session().await else {
        return (ImportOutcome::NotInChampSelect, None);
    };
    let Some(player) = champ_select_player(&session) else {
        return (ImportOutcome::NotInChampSelect, None);
    };
    if player.champion_id == 0 {
        return (ImportOutcome::NoChampion, None);
    }
    if player.champion_id != champion_id {
        return (ImportOutcome::ChampionChanged, None);
    }
    if player.summoner_id == 0 {
        return (ImportOutcome::NoSummoner, None);
    }
    let map_id = match client.gameflow_session().await {
        Ok(gameflow) => session_map_id(&gameflow),
        Err(_) => HOWLING_ABYSS_MAP_ID,
    };
    let placement = Placement { champion_id, summoner_id: player.summoner_id, map_id };
    (write_sets(client, placement, specs, Ranks::InOrder).await, Some(placement))
}

/// The summoner id in a `/lol-summoner/v1/current-summoner` document; None
/// when it is missing or not a positive whole number.
pub fn summoner_id_of(summoner: &Value) -> Option<u64> {
    summoner.get("summonerId").and_then(Value::as_u64).filter(|id| *id > 0)
}

/// Resolves the summoner and map placement from the live account and gameflow
/// session (used when champion select has ended or after an app restart).
pub(crate) async fn resolve_placement(
    client: &impl ItemSetClient,
    champion_id: u32,
) -> Result<Placement, ImportOutcome> {
    if champion_id == 0 {
        return Err(ImportOutcome::BadRequest);
    }
    let summoner_id = match client.current_summoner().await {
        Ok(summoner) => summoner_id_of(&summoner).ok_or(ImportOutcome::NoSummoner)?,
        Err(_) => return Err(ImportOutcome::ClientUnavailable),
    };
    let map_id = match client.gameflow_session().await {
        Ok(gameflow) => session_map_id(&gameflow),
        Err(_) => HOWLING_ABYSS_MAP_ID,
    };
    Ok(Placement { champion_id, summoner_id, map_id })
}

/// The same import for an overlay that started after champion select (or
/// during GameStart): there may be no champion select session to name the
/// player, so the summoner id comes from the client's account document and the
/// champion from the caller. Same write, same checks on the player's own sets.
pub(crate) async fn import_in_game_with(
    client: &impl ItemSetClient,
    champion_id: u32,
    specs: &[SetSpec],
) -> (ImportOutcome, Option<Placement>) {
    if champion_id == 0 || check_specs(specs).is_err() {
        return (ImportOutcome::BadRequest, None);
    }
    let placement = match resolve_placement(client, champion_id).await {
        Ok(placement) => placement,
        Err(outcome) => return (outcome, None),
    };
    (write_sets(client, placement, specs, Ranks::InOrder).await, Some(placement))
}

/// Keeps every set that is not ours untouched and strips only `wasfun.lol: ` sets.
pub fn plan_remove_own_item_sets(current: &Value) -> Result<Value, PlanError> {
    let sets = current
        .get("itemSets")
        .and_then(Value::as_array)
        .ok_or(PlanError::ListUnreadable)?;
    let kept: Vec<Value> = sets.iter().filter(|set| !is_own(set)).cloned().collect();
    let mut body = current.clone();
    body["itemSets"] = Value::Array(kept);
    Ok(body)
}

/// Removes only `wasfun.lol: ` sets from the local player's list when toggled
/// off, skipping any write when none exist and restoring on any dropped set.
pub(crate) async fn clear_with(client: &impl ItemSetClient) -> ImportOutcome {
    let summoner_id = match client.current_summoner().await {
        Ok(summoner) => match summoner_id_of(&summoner) {
            Some(id) => id,
            None => return ImportOutcome::NoSummoner,
        },
        Err(_) => return ImportOutcome::ClientUnavailable,
    };
    let Ok(current) = client.read_item_sets(summoner_id).await else {
        return ImportOutcome::ListUnreadable;
    };
    let Ok(planned) = plan_remove_own_item_sets(&current) else {
        return ImportOutcome::ListUnreadable;
    };
    if planned == current {
        return ImportOutcome::Unchanged;
    }
    if client.write_item_sets(summoner_id, &planned).await.is_err() {
        return ImportOutcome::WriteFailed;
    }
    match client.read_item_sets(summoner_id).await {
        Err(_) => ImportOutcome::Unverified,
        Ok(after) if players_sets_survived(&current, &after) => ImportOutcome::Written,
        Ok(_) => match client.write_item_sets(summoner_id, &current).await {
            Ok(()) => ImportOutcome::Restored,
            Err(_) => ImportOutcome::RestoreFailed,
        },
    }
}

/// In game, after the player took an augment: rewrites our sets for the
/// champion champion select wrote them for, in `specs` order (the taken
/// augment's set first), with the same checks on the player's own sets.
pub(crate) async fn switch_with(
    client: &impl ItemSetClient,
    placement: Placement,
    champion_id: u32,
    specs: &[SetSpec],
) -> ImportOutcome {
    if champion_id == 0 || check_specs(specs).is_err() {
        return ImportOutcome::BadRequest;
    }
    if placement.champion_id != champion_id {
        return ImportOutcome::NotPlaced;
    }
    write_sets(client, placement, specs, Ranks::InOrder).await
}

/// Reads the list, writes ours beside the player's, and reads it back: when
/// one of the player's sets went missing, the original list goes back.
async fn write_sets(
    client: &impl ItemSetClient,
    placement: Placement,
    specs: &[SetSpec],
    ranks: Ranks,
) -> ImportOutcome {
    let summoner_id = placement.summoner_id;
    let Ok(current) = client.read_item_sets(summoner_id).await else {
        return ImportOutcome::ListUnreadable;
    };
    let planned = match plan_item_sets_ranked(&current, placement.champion_id, placement.map_id, specs, random_uid, ranks) {
        Ok(planned) => planned,
        Err(PlanError::ListUnreadable) => return ImportOutcome::ListUnreadable,
        Err(PlanError::BadSet(_)) => return ImportOutcome::BadRequest,
    };
    if planned == current {
        return ImportOutcome::Unchanged;
    }
    if client.write_item_sets(summoner_id, &planned).await.is_err() {
        return ImportOutcome::WriteFailed;
    }

    match client.read_item_sets(summoner_id).await {
        Err(_) => ImportOutcome::Unverified,
        Ok(after) if players_sets_survived(&current, &after) => ImportOutcome::Written,
        Ok(_) => {
            // The client dropped one of the player's sets: give back the list
            // exactly as it was.
            match client.write_item_sets(summoner_id, &current).await {
                Ok(()) => ImportOutcome::Restored,
                Err(_) => ImportOutcome::RestoreFailed,
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;

    fn spec(title: &str) -> SetSpec {
        SetSpec {
            title: title.to_string(),
            blocks: vec![BlockSpec {
                block_type: "Core build 1 · 50.7% WR".to_string(),
                items: vec![
                    ItemSpec { id: "223508".to_string(), count: 1 },
                    ItemSpec { id: "2003".to_string(), count: 2 },
                ],
            }],
        }
    }

    fn players_set(uid: &str) -> Value {
        json!({ "uid": uid, "title": "My Garen", "type": "custom", "sortrank": 7,
                "customField": { "kept": true }, "blocks": [] })
    }

    fn list(sets: Vec<Value>) -> Value {
        json!({ "accountId": 42, "itemSets": sets, "timestamp": 1700000000 })
    }

    fn uids() -> impl FnMut() -> String {
        let mut n = 0;
        move || {
            n += 1;
            format!("new-{n}")
        }
    }

    #[test]
    fn keeps_the_players_sets_untouched_and_adds_ours() {
        let current = list(vec![players_set("a"), players_set("b")]);
        let planned = plan_item_sets(&current, 901, 12, &[spec("wasfun.lol: Crit")], uids()).unwrap();
        let sets = planned["itemSets"].as_array().unwrap();
        assert_eq!(sets.len(), 3);
        assert_eq!(sets[0], players_set("a"));
        assert_eq!(sets[1], players_set("b"));
        assert_eq!(sets[2]["title"], "wasfun.lol: Crit");
        assert_eq!(sets[2]["uid"], "new-1");
        assert_eq!(sets[2]["associatedChampions"], json!([901]));
        assert_eq!(sets[2]["associatedMaps"], json!([12]));
        assert_eq!(sets[2]["blocks"][0]["items"][1], json!({ "id": "2003", "count": 2 }));
        assert_eq!(planned["accountId"], 42);
        assert_eq!(planned["timestamp"], 1700000000);
    }

    #[test]
    fn replaces_our_earlier_sets_and_keeps_the_uid_of_the_same_title() {
        let earlier = json!({ "uid": "keep-me", "title": "wasfun.lol: Crit", "sortrank": 3, "blocks": [] });
        let other_champion = json!({ "uid": "old", "title": "wasfun.lol: Bruiser", "blocks": [] });
        let current = list(vec![earlier, players_set("a"), other_champion]);
        let planned = plan_item_sets(&current, 901, 12, &[spec("wasfun.lol: Crit")], uids()).unwrap();
        let sets = planned["itemSets"].as_array().unwrap();
        assert_eq!(sets.len(), 2);
        assert_eq!(sets[0], players_set("a"));
        assert_eq!(sets[1]["uid"], "keep-me");
        assert_eq!(sets[1]["sortrank"], 3);
    }

    #[test]
    fn refuses_a_list_it_cannot_read() {
        let spec = [spec("wasfun.lol: Crit")];
        assert_eq!(plan_item_sets(&json!({}), 1, 12, &spec, uids()), Err(PlanError::ListUnreadable));
        assert_eq!(plan_item_sets(&json!({ "itemSets": "x" }), 1, 12, &spec, uids()), Err(PlanError::ListUnreadable));
        assert_eq!(plan_item_sets(&Value::Null, 1, 12, &spec, uids()), Err(PlanError::ListUnreadable));
    }

    #[test]
    fn refuses_sets_that_are_not_plainly_ours() {
        let current = list(vec![]);
        assert!(plan_item_sets(&current, 1, 12, &[spec("Crit")], uids()).is_err());

        let mut bad_item = spec("wasfun.lol: Crit");
        bad_item.blocks[0].items[0].id = "22x508".to_string();
        assert_eq!(check_specs(&[bad_item]), Err(PlanError::BadSet("item")));

        let mut no_items = spec("wasfun.lol: Crit");
        no_items.blocks[0].items.clear();
        assert_eq!(check_specs(&[no_items]), Err(PlanError::BadSet("number of items")));

        assert_eq!(check_specs(&[]), Err(PlanError::BadSet("number of sets")));
        let eight: Vec<SetSpec> = (0..8).map(|i| spec(&format!("wasfun.lol: Set {i}"))).collect();
        assert_eq!(check_specs(&eight), Ok(()));
        let nine: Vec<SetSpec> = (0..9).map(|i| spec(&format!("wasfun.lol: Set {i}"))).collect();
        assert_eq!(check_specs(&nine), Err(PlanError::BadSet("number of sets")));
    }

    #[test]
    fn notices_a_players_set_that_went_missing() {
        let before = list(vec![players_set("a"), players_set("b"), json!({ "uid": "x", "title": "wasfun.lol: Crit" })]);
        let kept = list(vec![players_set("b"), players_set("a")]);
        let lost = list(vec![players_set("a")]);
        assert!(players_sets_survived(&before, &kept));
        assert!(!players_sets_survived(&before, &lost));
        assert!(!players_sets_survived(&before, &json!({})));
    }

    #[test]
    fn makes_version_4_uids() {
        let uid = random_uid();
        assert_eq!(uid.len(), 36);
        assert_eq!(uid.as_bytes()[14], b'4');
        assert_ne!(uid, random_uid());
    }

    #[test]
    fn reads_the_local_players_champion_and_summoner_from_champion_select() {
        let session = json!({
            "localPlayerCellId": 2,
            "myTeam": [
                { "cellId": 0, "championId": 11, "summonerId": 7 },
                { "cellId": 2, "championId": 901, "summonerId": 4242 },
            ],
        });
        assert_eq!(local_champion_id(&session), Some(901));
        assert_eq!(
            champ_select_player(&session),
            Some(ChampSelectPlayer { champion_id: 901, summoner_id: 4242 })
        );
        let unassigned = json!({ "localPlayerCellId": 2, "myTeam": [{ "cellId": 2, "championId": 0 }] });
        assert_eq!(local_champion_id(&unassigned), None);
        assert_eq!(local_champion_id(&json!({ "myTeam": [] })), None);
    }

    #[test]
    fn takes_the_map_from_the_game_session_and_falls_back_to_howling_abyss() {
        assert_eq!(session_map_id(&json!({ "gameData": { "queue": { "mapId": 30 } } })), 30);
        assert_eq!(session_map_id(&json!({ "map": { "id": 11 } })), 11);
        assert_eq!(session_map_id(&json!({})), HOWLING_ABYSS_MAP_ID);
        assert_eq!(session_map_id(&json!({ "gameData": { "queue": { "mapId": 0 } } })), HOWLING_ABYSS_MAP_ID);
    }

    /// A client with canned answers that records what it was asked.
    struct FakeClient {
        session: Result<Value, String>,
        gameflow: Result<Value, String>,
        summoner: Result<Value, String>,
        reads: Mutex<Vec<Result<Value, String>>>,
        write_ok: bool,
        calls: Mutex<Vec<&'static str>>,
        writes: Mutex<Vec<Value>>,
    }

    impl FakeClient {
        fn new(reads: Vec<Result<Value, String>>) -> Self {
            Self {
                session: Ok(json!({
                    "localPlayerCellId": 1,
                    "myTeam": [{ "cellId": 1, "championId": 901, "summonerId": 4242 }],
                })),
                gameflow: Ok(json!({ "gameData": { "queue": { "mapId": 12 } } })),
                summoner: Ok(json!({ "summonerId": 4242, "puuid": "not-used" })),
                reads: Mutex::new(reads),
                write_ok: true,
                calls: Mutex::new(Vec::new()),
                writes: Mutex::new(Vec::new()),
            }
        }

        fn calls(&self) -> Vec<&'static str> {
            self.calls.lock().unwrap().clone()
        }

        fn writes(&self) -> Vec<Value> {
            self.writes.lock().unwrap().clone()
        }
    }

    impl ItemSetClient for FakeClient {
        async fn champ_select_session(&self) -> Result<Value, String> {
            self.calls.lock().unwrap().push("session");
            self.session.clone()
        }

        async fn gameflow_session(&self) -> Result<Value, String> {
            self.calls.lock().unwrap().push("gameflow");
            self.gameflow.clone()
        }

        async fn current_summoner(&self) -> Result<Value, String> {
            self.calls.lock().unwrap().push("summoner");
            self.summoner.clone()
        }

        async fn read_item_sets(&self, summoner_id: u64) -> Result<Value, String> {
            assert_eq!(summoner_id, 4242);
            self.calls.lock().unwrap().push("read");
            let mut reads = self.reads.lock().unwrap();
            if reads.is_empty() { Err("no more answers".to_string()) } else { reads.remove(0) }
        }

        async fn write_item_sets(&self, summoner_id: u64, list: &Value) -> Result<(), String> {
            assert_eq!(summoner_id, 4242);
            self.calls.lock().unwrap().push("write");
            self.writes.lock().unwrap().push(list.clone());
            if self.write_ok { Ok(()) } else { Err("refused".to_string()) }
        }
    }

    fn import(client: &FakeClient) -> ImportOutcome {
        tokio::runtime::Builder::new_current_thread()
            .build()
            .unwrap()
            .block_on(import_with(client, 901, &[spec("wasfun.lol: Crit")]))
            .0
    }

    #[test]
    fn writes_our_sets_beside_the_players_and_checks_them_afterwards() {
        let before = list(vec![players_set("a")]);
        let client = FakeClient::new(vec![Ok(before.clone()), Ok(before.clone())]);

        assert_eq!(import(&client), ImportOutcome::Written);

        assert_eq!(client.calls(), ["session", "gameflow", "read", "write", "read"]);
        let written = &client.writes()[0];
        assert_eq!(written["itemSets"][0], players_set("a"));
        assert_eq!(written["itemSets"][1]["title"], "wasfun.lol: Crit");
        assert_eq!(written["itemSets"][1]["associatedMaps"], json!([12]));
    }

    fn import_in_game(client: &FakeClient, champion_id: u32) -> (ImportOutcome, Option<Placement>) {
        tokio::runtime::Builder::new_current_thread()
            .build()
            .unwrap()
            .block_on(import_in_game_with(client, champion_id, &[spec("wasfun.lol: Crit")]))
    }

    #[test]
    fn an_overlay_started_in_game_writes_the_sets_for_the_players_champion() {
        let before = list(vec![players_set("a")]);
        let client = FakeClient::new(vec![Ok(before.clone()), Ok(before.clone())]);

        let (outcome, placement) = import_in_game(&client, 901);

        assert_eq!(outcome, ImportOutcome::Written);
        // No champion select session is asked for; the player comes from the account document.
        assert_eq!(client.calls(), ["summoner", "gameflow", "read", "write", "read"]);
        assert_eq!(placement, Some(Placement { champion_id: 901, summoner_id: 4242, map_id: 12 }));
        let written = &client.writes()[0];
        assert_eq!(written["itemSets"][0], players_set("a"));
        assert_eq!(written["itemSets"][1]["associatedChampions"], json!([901]));
        assert_eq!(written["itemSets"][1]["associatedMaps"], json!([12]));
    }

    #[test]
    fn an_in_game_import_without_the_player_writes_nothing() {
        let mut client = FakeClient::new(vec![Ok(list(vec![]))]);
        client.summoner = Ok(json!({ "puuid": "x" }));
        assert_eq!(import_in_game(&client, 901), (ImportOutcome::NoSummoner, None));
        client.summoner = Ok(json!({ "summonerId": 0 }));
        assert_eq!(import_in_game(&client, 901), (ImportOutcome::NoSummoner, None));
        client.summoner = Err("down".to_string());
        assert_eq!(import_in_game(&client, 901), (ImportOutcome::ClientUnavailable, None));
        assert_eq!(import_in_game(&client, 0), (ImportOutcome::BadRequest, None));
        assert!(client.writes().is_empty());
    }

    #[test]
    fn in_game_import_keeps_the_players_list_whole_like_the_champion_select_one() {
        let before = list(vec![players_set("a"), players_set("b")]);
        let client = FakeClient::new(vec![Ok(before.clone()), Ok(list(vec![players_set("a")]))]);

        assert_eq!(import_in_game(&client, 901).0, ImportOutcome::Restored);
        assert_eq!(client.writes()[1], before);
    }

    #[test]
    fn reads_the_summoner_id_only_when_it_is_a_positive_number() {
        assert_eq!(summoner_id_of(&json!({ "summonerId": 4242 })), Some(4242));
        for bad in [json!({}), json!({ "summonerId": 0 }), json!({ "summonerId": "4242" }), json!({ "summonerId": -1 })] {
            assert_eq!(summoner_id_of(&bad), None, "{bad}");
        }
    }

    #[test]
    fn writes_nothing_when_the_list_cannot_be_read() {
        for answer in [Err("down".to_string()), Ok(json!({})), Ok(json!({ "itemSets": null }))] {
            let client = FakeClient::new(vec![answer]);
            assert_eq!(import(&client), ImportOutcome::ListUnreadable);
            assert!(client.writes().is_empty());
        }
    }

    #[test]
    fn leaves_a_list_that_already_has_our_sets_alone() {
        let current = list(vec![players_set("a")]);
        let planned = plan_item_sets(&current, 901, 12, &[spec("wasfun.lol: Crit")], uids()).unwrap();
        let client = FakeClient::new(vec![Ok(planned)]);

        assert_eq!(import(&client), ImportOutcome::Unchanged);
        assert!(client.writes().is_empty());
    }

    #[test]
    fn puts_the_original_list_back_when_a_players_set_went_missing() {
        let before = list(vec![players_set("a"), players_set("b")]);
        let client = FakeClient::new(vec![Ok(before.clone()), Ok(list(vec![players_set("a")]))]);

        assert_eq!(import(&client), ImportOutcome::Restored);

        let writes = client.writes();
        assert_eq!(writes.len(), 2);
        assert_eq!(writes[1], before);
    }

    #[test]
    fn says_so_when_putting_the_players_list_back_fails() {
        struct RestoreRefused(FakeClient);
        impl ItemSetClient for RestoreRefused {
            async fn champ_select_session(&self) -> Result<Value, String> { self.0.champ_select_session().await }
            async fn gameflow_session(&self) -> Result<Value, String> { self.0.gameflow_session().await }
            async fn current_summoner(&self) -> Result<Value, String> { self.0.current_summoner().await }
            async fn read_item_sets(&self, summoner_id: u64) -> Result<Value, String> { self.0.read_item_sets(summoner_id).await }
            async fn write_item_sets(&self, summoner_id: u64, list: &Value) -> Result<(), String> {
                self.0.write_item_sets(summoner_id, list).await?;
                if self.0.writes().len() > 1 { Err("refused".to_string()) } else { Ok(()) }
            }
        }
        let before = list(vec![players_set("a"), players_set("b")]);
        let client = RestoreRefused(FakeClient::new(vec![Ok(before.clone()), Ok(list(vec![players_set("a")]))]));

        let outcome = tokio::runtime::Builder::new_current_thread()
            .build()
            .unwrap()
            .block_on(import_with(&client, 901, &[spec("wasfun.lol: Crit")]))
            .0;

        assert_eq!(outcome, ImportOutcome::RestoreFailed);
        assert_eq!(client.0.writes()[1], before);
    }

    #[test]
    fn does_not_touch_the_list_again_when_it_cannot_be_checked() {
        let before = list(vec![players_set("a")]);
        let client = FakeClient::new(vec![Ok(before), Err("down".to_string())]);

        assert_eq!(import(&client), ImportOutcome::Unverified);
        assert_eq!(client.writes().len(), 1);
    }

    #[test]
    fn reports_a_refused_write() {
        let mut client = FakeClient::new(vec![Ok(list(vec![]))]);
        client.write_ok = false;

        assert_eq!(import(&client), ImportOutcome::WriteFailed);
    }

    #[test]
    fn writes_only_for_the_champion_the_player_has() {
        let mut client = FakeClient::new(vec![Ok(list(vec![]))]);
        client.session = Ok(json!({
            "localPlayerCellId": 1,
            "myTeam": [{ "cellId": 1, "championId": 11, "summonerId": 4242 }],
        }));
        assert_eq!(import(&client), ImportOutcome::ChampionChanged);

        client.session = Ok(json!({
            "localPlayerCellId": 1,
            "myTeam": [{ "cellId": 1, "championId": 0, "summonerId": 4242 }],
        }));
        assert_eq!(import(&client), ImportOutcome::NoChampion);

        client.session = Ok(json!({
            "localPlayerCellId": 1,
            "myTeam": [{ "cellId": 1, "championId": 901 }],
        }));
        assert_eq!(import(&client), ImportOutcome::NoSummoner);

        client.session = Err("404".to_string());
        assert_eq!(import(&client), ImportOutcome::NotInChampSelect);

        assert!(client.writes().is_empty());
        assert!(!client.calls().contains(&"read"));
    }

    #[test]
    fn uses_the_map_the_client_names() {
        let mut client = FakeClient::new(vec![Ok(list(vec![])), Ok(list(vec![]))]);
        client.gameflow = Ok(json!({ "gameData": { "queue": { "mapId": 30 } } }));

        assert_eq!(import(&client), ImportOutcome::Written);
        assert_eq!(client.writes()[0]["itemSets"][0]["associatedMaps"], json!([30]));
    }

    #[test]
    fn refuses_a_request_that_is_not_ours() {
        let client = FakeClient::new(vec![Ok(list(vec![]))]);
        let outcome = tokio::runtime::Builder::new_current_thread()
            .build()
            .unwrap()
            .block_on(import_with(&client, 901, &[spec("My own build")]))
            .0;

        assert_eq!(outcome, ImportOutcome::BadRequest);
        assert!(client.calls().is_empty());
    }

    #[test]
    fn records_the_sets_the_shop_has_for_the_champion() {
        let specs = [spec("wasfun.lol: Crit"), spec("wasfun.lol: 輔助")];
        let expected = ShopSets { champion_id: 901, names: vec!["Crit".into(), "輔助".into()] };
        for outcome in [ImportOutcome::Written, ImportOutcome::Unchanged, ImportOutcome::Unverified] {
            assert_eq!(shop_record(outcome, 901, &specs), ShopRecord::Set(expected.clone()));
        }
        assert_eq!(shop_record(ImportOutcome::Restored, 901, &specs), ShopRecord::Clear);
        assert_eq!(shop_record(ImportOutcome::Disabled, 901, &specs), ShopRecord::Clear);
        assert_eq!(shop_record(ImportOutcome::ClientUnavailable, 901, &specs), ShopRecord::Keep);
        assert_eq!(shop_record(ImportOutcome::ChampionChanged, 901, &specs), ShopRecord::Keep);
    }

    #[test]
    fn names_only_the_champion_the_sets_were_written_for() {
        let record = ShopSets { champion_id: 901, names: vec!["Crit".into()] };
        assert_eq!(shop_names_for(Some(&record), Some(901)), vec!["Crit".to_string()]);
        assert!(shop_names_for(Some(&record), Some(22)).is_empty());
        assert!(shop_names_for(Some(&record), None).is_empty());
        assert!(shop_names_for(None, Some(901)).is_empty());
    }

    fn block<T>(future: impl std::future::Future<Output = T>) -> T {
        tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(future)
    }

    #[test]
    fn says_where_the_sets_went_in_champion_select() {
        let before = list(vec![players_set("a")]);
        let client = FakeClient::new(vec![Ok(before.clone()), Ok(before)]);
        let (outcome, placement) = block(import_with(&client, 901, &[spec("wasfun.lol: Crit")]));
        assert_eq!(outcome, ImportOutcome::Written);
        assert_eq!(placement, Some(Placement { champion_id: 901, summoner_id: 4242, map_id: 12 }));
    }

    #[test]
    fn a_switch_in_game_puts_the_taken_augments_set_first_without_champion_select() {
        let placement = Placement { champion_id: 901, summoner_id: 4242, map_id: 12 };
        let earlier = json!({ "uid": "u1", "title": "wasfun.lol: Crit", "sortrank": 0, "blocks": [] });
        let earlier_augment = json!({ "uid": "u2", "title": "wasfun.lol: Augment · Tank Engine", "sortrank": 1, "blocks": [] });
        let before = list(vec![players_set("a"), earlier, earlier_augment]);
        let client = FakeClient::new(vec![Ok(before.clone()), Ok(before)]);
        let specs = [spec("wasfun.lol: ★ Augment · Tank Engine"), spec("wasfun.lol: Crit")];

        assert_eq!(block(switch_with(&client, placement, 901, &specs)), ImportOutcome::Written);

        // No champion select or game session is asked for: the game has them gone.
        assert_eq!(client.calls(), ["read", "write", "read"]);
        let written = &client.writes()[0]["itemSets"];
        assert_eq!(written[0], players_set("a"));
        assert_eq!(written[1]["title"], "wasfun.lol: ★ Augment · Tank Engine");
        assert_eq!(written[1]["sortrank"], 0);
        assert_eq!(written[2]["title"], "wasfun.lol: Crit");
        assert_eq!(written[2]["uid"], "u1");
        assert_eq!(written[2]["sortrank"], 1);
        assert_eq!(written[1]["associatedMaps"], json!([12]));
    }

    #[test]
    fn a_switch_writes_only_for_the_champion_champion_select_placed() {
        let placement = Placement { champion_id: 11, summoner_id: 4242, map_id: 12 };
        let client = FakeClient::new(vec![Ok(list(vec![]))]);
        assert_eq!(block(switch_with(&client, placement, 901, &[spec("wasfun.lol: Crit")])), ImportOutcome::NotPlaced);
        assert_eq!(block(switch_with(&client, placement, 11, &[spec("My own build")])), ImportOutcome::BadRequest);
        assert!(client.calls().is_empty());
    }

    #[test]
    fn a_switch_puts_the_players_list_back_when_a_set_of_theirs_went_missing() {
        let placement = Placement { champion_id: 901, summoner_id: 4242, map_id: 12 };
        let before = list(vec![players_set("a"), players_set("b")]);
        let client = FakeClient::new(vec![Ok(before.clone()), Ok(list(vec![players_set("a")]))]);
        assert_eq!(block(switch_with(&client, placement, 901, &[spec("wasfun.lol: Crit")])), ImportOutcome::Restored);
        assert_eq!(client.writes()[1], before);
    }

    #[test]
    fn import_with_uses_monotonic_sortrank_without_stale_cross_champion_collisions() {
        let stale = json!({ "uid": "keep-uid", "title": "wasfun.lol: Crit", "sortrank": 5, "blocks": [] });
        let before = list(vec![players_set("a"), stale]);
        let client = FakeClient::new(vec![Ok(before.clone()), Ok(before)]);
        let specs = [spec("wasfun.lol: Crit"), spec("wasfun.lol: Bruiser")];
        let (outcome, placement) = block(import_with(&client, 901, &specs));
        assert_eq!(outcome, ImportOutcome::Written);
        assert!(placement.is_some());
        let written = &client.writes()[0]["itemSets"];
        assert_eq!(written[0], players_set("a"));
        assert_eq!(written[1]["uid"], "keep-uid");
        assert_eq!(written[1]["sortrank"], 0);
        assert_eq!(written[2]["sortrank"], 1);
    }

    #[test]
    fn resolve_placement_and_in_game_import_work_without_champ_select() {
        let before = list(vec![players_set("a")]);
        let client = FakeClient::new(vec![Ok(before.clone()), Ok(before)]);
        let resolved = block(resolve_placement(&client, 901));
        assert_eq!(resolved, Ok(Placement { champion_id: 901, summoner_id: 4242, map_id: 12 }));
        assert_eq!(block(resolve_placement(&client, 0)), Err(ImportOutcome::BadRequest));

        let (outcome, placement) = block(import_in_game_with(&client, 901, &[spec("wasfun.lol: Crit")]));
        assert_eq!(outcome, ImportOutcome::Written);
        assert_eq!(placement, Some(Placement { champion_id: 901, summoner_id: 4242, map_id: 12 }));
        assert_eq!(client.writes()[0]["itemSets"][1]["sortrank"], 0);
    }

    #[test]
    fn plan_remove_own_item_sets_keeps_players_sets_untouched() {
        let own = json!({ "uid": "u1", "title": "wasfun.lol: Crit", "blocks": [] });
        let before = list(vec![players_set("a"), own, players_set("b")]);
        let planned = plan_remove_own_item_sets(&before).unwrap();
        assert_eq!(planned["itemSets"], json!([players_set("a"), players_set("b")]));
        assert_eq!(plan_remove_own_item_sets(&json!({})), Err(PlanError::ListUnreadable));
    }

    #[test]
    fn clear_with_removes_only_own_sets_skips_when_absent_and_restores_on_drop() {
        let only_player = list(vec![players_set("a")]);
        let clean = FakeClient::new(vec![Ok(only_player)]);
        assert_eq!(block(clear_with(&clean)), ImportOutcome::Unchanged);
        assert!(clean.writes().is_empty());

        let with_own = list(vec![players_set("a"), json!({ "uid": "x", "title": "wasfun.lol: Crit" })]);
        let dropped = list(vec![players_set("a")]);
        let remover = FakeClient::new(vec![Ok(with_own), Ok(dropped)]);
        assert_eq!(block(clear_with(&remover)), ImportOutcome::Written);
        assert_eq!(remover.writes()[0]["itemSets"], json!([players_set("a")]));

        let with_two_player_sets = list(vec![
            players_set("a"),
            players_set("b"),
            json!({ "uid": "x", "title": "wasfun.lol: Crit" }),
        ]);
        let lost = FakeClient::new(vec![Ok(with_two_player_sets.clone()), Ok(list(vec![players_set("a")]))]);
        assert_eq!(block(clear_with(&lost)), ImportOutcome::Restored);
        assert_eq!(lost.writes()[1], with_two_player_sets);
    }
}
