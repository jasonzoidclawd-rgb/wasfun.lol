//! The stat panel the game itself computed for the local player, as the Live
//! Client API's `activeplayer.championStats` reports it, with the items and
//! runes held at that moment. The game's damage rules run on Riot's servers
//! and are not in the game files; these readings are the engine's own answer
//! to "what do these items and augments add up to" (crit chance past 100%,
//! the base crit multiplier, how percent bonuses combine). Read-only, the
//! game's public endpoint, numbers only: no name or id of any player.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

use crate::live_player::LivePlayerData;

/// The most stats one reading keeps; the API sends about 35.
const MAX_STATS: usize = 48;
const MAX_ITEMS: usize = 8;
const MAX_RUNES: usize = 12;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StatSample {
    pub champ_level: u32,
    /// Game clock at the reading, whole seconds.
    pub game_seconds: u32,
    /// Item ids held, in slot order (empty slots left out).
    pub item_ids: Vec<u32>,
    /// Rune ids, keystone first, then the stat shards.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub rune_ids: Vec<u32>,
    /// Every numeric field of `championStats` under the API's own name.
    pub stats: BTreeMap<String, f64>,
}

/// A stat name the upload may carry: the API's camelCase names, and never one
/// the server's identity filter would refuse (src/lib/telemetry/validate.ts),
/// since a refused key costs the whole batch.
fn stat_key(key: &str) -> bool {
    let lower = key.to_ascii_lowercase();
    (2..=40).contains(&key.len())
        && key.starts_with(|c: char| c.is_ascii_lowercase())
        && key.chars().all(|c| c.is_ascii_alphanumeric())
        && !["puuid", "riotid", "summoner", "displayname", "accountid", "chat", "email"]
            .iter()
            .any(|token| lower.contains(token))
        && !["name", "ip", "ipaddress", "account"].contains(&lower.as_str())
}

fn rune_ids(active: &serde_json::Value) -> Vec<u32> {
    let runes = &active["fullRunes"];
    ["generalRunes", "statRunes"]
        .iter()
        .filter_map(|list| runes[*list].as_array())
        .flatten()
        .filter_map(|rune| u32::try_from(rune.get("id")?.as_u64()?).ok())
        .filter(|id| *id > 0)
        .take(MAX_RUNES)
        .collect()
}

/// One reading from the `activeplayer` answer and the player already parsed
/// from the same poll. None when the game sent no stats: a missing panel is
/// unknown, never zeros.
pub(crate) fn stat_sample(active: &serde_json::Value, player: &LivePlayerData) -> Option<StatSample> {
    let stats = active
        .get("championStats")?
        .as_object()?
        .iter()
        .filter(|(key, _)| stat_key(key))
        .filter_map(|(key, value)| {
            let number = value.as_f64().filter(|n| n.is_finite())?;
            // Four decimals keep every stat the panel shows and a fraction such as crit chance.
            Some((key.clone(), (number * 10_000.0).round() / 10_000.0))
        })
        .take(MAX_STATS)
        .collect::<BTreeMap<_, _>>();
    if stats.is_empty() {
        return None;
    }
    let mut items = player.items.clone();
    items.sort_by_key(|item| item.slot);
    Some(StatSample {
        champ_level: player.level,
        game_seconds: player.game_time.max(0.0) as u32,
        item_ids: items.iter().map(|item| item.id).take(MAX_ITEMS).collect(),
        rune_ids: rune_ids(active),
        stats,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::live_player::LiveItem;
    use serde_json::json;

    fn player() -> LivePlayerData {
        LivePlayerData {
            champion: "Caitlyn".to_string(),
            champion_names: vec!["Caitlyn".to_string()],
            raw_champion: "game_character_displayname_Caitlyn".to_string(),
            level: 16,
            is_dead: false,
            game_time: 912.7,
            game_mode: "KIWI".to_string(),
            gold: 300.0,
            items: vec![
                LiveItem { id: 3036, count: 1, slot: 1 },
                LiveItem { id: 3031, count: 1, slot: 0 },
            ],
        }
    }

    #[test]
    fn keeps_the_numbers_the_game_reported_with_items_and_runes() {
        let active = json!({
            "riotId": "Jason#TW1",
            "championStats": {
                "critChance": 1.0,
                "critDamage": 230.00004,
                "attackDamage": 301.123456,
                "resourceType": "MANA",
                "summonerSpellHaste": 70.0,
                "bad key": 1.0
            },
            "fullRunes": {
                "generalRunes": [{ "id": 8008, "displayName": "Lethal Tempo" }, { "id": 9111 }],
                "statRunes": [{ "id": 5005 }, { "id": 0 }]
            }
        });
        let sample = stat_sample(&active, &player()).expect("sample");
        assert_eq!(sample.champ_level, 16);
        assert_eq!(sample.game_seconds, 912);
        // Slot order, so the same build always reads the same.
        assert_eq!(sample.item_ids, [3031, 3036]);
        assert_eq!(sample.rune_ids, [8008, 9111, 5005]);
        assert_eq!(
            sample.stats,
            BTreeMap::from([
                ("attackDamage".to_string(), 301.1235),
                ("critChance".to_string(), 1.0),
                ("critDamage".to_string(), 230.0),
            ])
        );
        let sent = serde_json::to_value(&sample).unwrap();
        assert_eq!(sent["champLevel"], 16);
        assert_eq!(sent["itemIds"], json!([3031, 3036]));
        // Nothing that names a player leaves the machine.
        assert!(!sent.to_string().contains("Jason"));
    }

    #[test]
    fn is_none_without_a_stat_panel() {
        assert!(stat_sample(&json!({ "level": 3 }), &player()).is_none());
        assert!(stat_sample(&json!({ "championStats": {} }), &player()).is_none());
        assert!(stat_sample(&json!({ "championStats": { "resourceType": "MANA" } }), &player()).is_none());
    }
}
