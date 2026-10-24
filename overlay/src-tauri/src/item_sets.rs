//! Plans the League client's item-set list once this overlay's own sets are
//! added to it. Pure: it reads and writes no files and talks to no client.
//!
//! The client keeps the player's item sets as one list that a write replaces
//! as a whole. Every set that is not ours is therefore carried over as the raw
//! JSON the client gave, in its place, and the plan is refused when the list
//! could not be read, so a failed read can never turn into a write that wipes
//! the player's sets. Only sets titled `wasfun.lol: …` are ever dropped or
//! replaced.
#![allow(dead_code)] // Wired to the client in the next change.

use serde::Deserialize;
use serde_json::{json, Value};

/// Starts the title of every set this overlay writes.
pub const OWN_PREFIX: &str = "wasfun.lol: ";
/// Howling Abyss, the map ARAM Mayhem is played on.
pub const HOWLING_ABYSS_MAP_ID: i64 = 12;

const MAX_SETS: usize = 4;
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

fn set_json(spec: &SetSpec, champion_id: u32, uid: String, sortrank: i64) -> Value {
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
        "associatedMaps": [HOWLING_ABYSS_MAP_ID],
        "preferredItemSlots": [],
        "blocks": blocks,
    })
}

/// The list to write back: every set that is not ours exactly as the client
/// gave it, then our sets for `champion_id`. A set of ours with the same title
/// as before keeps its `uid` and `sortrank`; `new_uid` supplies the others.
/// Everything else in the list object is carried over untouched.
pub fn plan_item_sets(
    current: &Value,
    champion_id: u32,
    specs: &[SetSpec],
    mut new_uid: impl FnMut() -> String,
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
        let sortrank = before
            .and_then(|set| set.get("sortrank").and_then(Value::as_i64))
            .unwrap_or(index as i64);
        planned.push(set_json(spec, champion_id, uid, sortrank));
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

/// The champion the local player has in champion select, from a
/// `/lol-champ-select/v1/session` document; None until one is assigned.
pub fn local_champion_id(session: &Value) -> Option<u32> {
    let cell = session.get("localPlayerCellId")?.as_i64()?;
    let mine = session
        .get("myTeam")?
        .as_array()?
        .iter()
        .find(|player| player.get("cellId").and_then(Value::as_i64) == Some(cell))?;
    mine.get("championId")
        .and_then(Value::as_u64)
        .and_then(|id| u32::try_from(id).ok())
        .filter(|id| *id > 0)
}

#[cfg(test)]
mod tests {
    use super::*;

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
        let planned = plan_item_sets(&current, 901, &[spec("wasfun.lol: Crit")], uids()).unwrap();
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
        let planned = plan_item_sets(&current, 901, &[spec("wasfun.lol: Crit")], uids()).unwrap();
        let sets = planned["itemSets"].as_array().unwrap();
        assert_eq!(sets.len(), 2);
        assert_eq!(sets[0], players_set("a"));
        assert_eq!(sets[1]["uid"], "keep-me");
        assert_eq!(sets[1]["sortrank"], 3);
    }

    #[test]
    fn refuses_a_list_it_cannot_read() {
        let spec = [spec("wasfun.lol: Crit")];
        assert_eq!(plan_item_sets(&json!({}), 1, &spec, uids()), Err(PlanError::ListUnreadable));
        assert_eq!(plan_item_sets(&json!({ "itemSets": "x" }), 1, &spec, uids()), Err(PlanError::ListUnreadable));
        assert_eq!(plan_item_sets(&Value::Null, 1, &spec, uids()), Err(PlanError::ListUnreadable));
    }

    #[test]
    fn refuses_sets_that_are_not_plainly_ours() {
        let current = list(vec![]);
        assert!(plan_item_sets(&current, 1, &[spec("Crit")], uids()).is_err());

        let mut bad_item = spec("wasfun.lol: Crit");
        bad_item.blocks[0].items[0].id = "22x508".to_string();
        assert_eq!(check_specs(&[bad_item]), Err(PlanError::BadSet("item")));

        let mut no_items = spec("wasfun.lol: Crit");
        no_items.blocks[0].items.clear();
        assert_eq!(check_specs(&[no_items]), Err(PlanError::BadSet("number of items")));

        assert_eq!(check_specs(&[]), Err(PlanError::BadSet("number of sets")));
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
    fn reads_the_local_players_champion_from_champion_select() {
        let session = json!({
            "localPlayerCellId": 2,
            "myTeam": [
                { "cellId": 0, "championId": 11 },
                { "cellId": 2, "championId": 901 },
            ],
        });
        assert_eq!(local_champion_id(&session), Some(901));
        let unassigned = json!({ "localPlayerCellId": 2, "myTeam": [{ "cellId": 2, "championId": 0 }] });
        assert_eq!(local_champion_id(&unassigned), None);
        assert_eq!(local_champion_id(&json!({ "myTeam": [] })), None);
    }
}
