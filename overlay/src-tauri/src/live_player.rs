//! The local player as the game's Live Client API (127.0.0.1:2999) reports
//! them: champion, level, death, game time and mode, and for the build card
//! their gold and the items they hold. Read-only, the game's own public
//! endpoint; the parse is pure so it can be tested without a game.

use serde::{Deserialize, Serialize};

/// One item in the player's inventory, as the Live Client API lists it.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct LiveItem {
    pub id: u32,
    pub count: u32,
    pub slot: u32,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct LivePlayerData {
    pub champion: String,
    /// Every name the API gave the champion, best first: each part of
    /// `rawChampionName` (last part first), then the localized `championName`.
    /// The overlay takes the first one it knows, so one odd answer (a
    /// placeholder, a new naming) does not leave the player without a champion.
    #[serde(default)]
    pub champion_names: Vec<String>,
    /// `rawChampionName` exactly as the API sent it, for the diagnostics panel.
    #[serde(default)]
    pub raw_champion: String,
    pub level: u32,
    pub is_dead: bool,
    pub game_time: f64,
    pub game_mode: String,
    /// The player's current gold (activeplayer `currentGold`), whole gold.
    pub gold: f64,
    /// What the player holds (playerlist `items`), for the build card's next item.
    pub items: Vec<LiveItem>,
}

/// The local player from the Live Client API's three answers: `activeplayer`
/// (name, level, gold), `playerlist` (their champion, death and items) and
/// `gamestats` (time and mode). None when the player is not in the list.
pub(crate) fn live_player_data(
    active: &serde_json::Value,
    players: &serde_json::Value,
    game_data: &serde_json::Value,
) -> Option<LivePlayerData> {
    let summoner_name = active
        .get("riotId")
        .or_else(|| active.get("summonerName"))
        .and_then(|v| v.as_str())?
        .to_string();

    let level = active.get("level").and_then(|v| v.as_u64()).unwrap_or(1) as u32;
    let gold = active
        .get("currentGold")
        .and_then(|v| v.as_f64())
        .unwrap_or(0.0)
        .max(0.0)
        .floor();

    let me = players.as_array()?.iter().find(|p| {
        p.get("riotId")
            .or_else(|| p.get("summonerName"))
            .and_then(|v| v.as_str())
            .map_or(false, |n| n == summoner_name)
    })?;

    // Prefer rawChampionName (always English internal ID like "Varus")
    // Fall back to championName (may be localized like "法洛士")
    let champion = me
        .get("rawChampionName")
        .and_then(|v| v.as_str())
        .map(|s| {
            // rawChampionName format: "game_character_displayname_Varus"
            // Strip the prefix to get just the champion name
            s.rsplit('_').next().unwrap_or(s).to_string()
        })
        .unwrap_or_else(|| {
            me.get("championName")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string()
        });
    let raw_champion = me
        .get("rawChampionName")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let champion_names = champion_names(&raw_champion, me.get("championName").and_then(|v| v.as_str()));
    let is_dead = me.get("isDead").and_then(|v| v.as_bool()).unwrap_or(false);
    let items = me
        .get("items")
        .and_then(|v| v.as_array())
        .map(|rows| {
            rows.iter()
                .filter_map(|row| {
                    let id = row.get("itemID").and_then(|v| v.as_u64())?;
                    Some(LiveItem {
                        id: u32::try_from(id).ok()?,
                        count: row.get("count").and_then(|v| v.as_u64()).unwrap_or(1) as u32,
                        slot: row.get("slot").and_then(|v| v.as_u64()).unwrap_or(0) as u32,
                    })
                })
                .collect()
        })
        .unwrap_or_default();

    let game_time = game_data
        .get("gameTime")
        .and_then(|v| v.as_f64())
        .unwrap_or(0.0);

    let game_mode = game_data
        .get("gameMode")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();

    Some(LivePlayerData {
        champion,
        champion_names,
        raw_champion,
        level,
        is_dead,
        game_time,
        game_mode,
        gold,
        items,
    })
}

/// The names a player's champion may go by in the Live Client API's answer:
/// the parts of `rawChampionName` ("game_character_displayname_Varus"), last
/// first, then the localized `championName`. Empty and repeated names are dropped.
fn champion_names(raw: &str, localized: Option<&str>) -> Vec<String> {
    let mut names: Vec<String> = Vec::new();
    for part in raw.rsplit('_').chain(localized) {
        let part = part.trim();
        if !part.is_empty() && !names.iter().any(|known| known == part) {
            names.push(part.to_string());
        }
    }
    names
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn answers() -> (serde_json::Value, serde_json::Value, serde_json::Value) {
        let active = json!({ "riotId": "Jason#TW1", "level": 7, "currentGold": 1234.6 });
        let players = json!([
            { "riotId": "Other#TW1", "rawChampionName": "game_character_displayname_Garen", "items": [] },
            {
                "riotId": "Jason#TW1",
                "rawChampionName": "game_character_displayname_Varus",
                "isDead": true,
                "items": [
                    { "itemID": 223153, "count": 1, "slot": 0, "displayName": "Blade of The Ruined King" },
                    { "itemID": 2003, "count": 2, "slot": 1 },
                    { "itemID": "bad", "count": 1, "slot": 2 },
                    { "count": 1, "slot": 3 }
                ]
            }
        ]);
        let game = json!({ "gameTime": 42.5, "gameMode": "ARAM" });
        (active, players, game)
    }

    #[test]
    fn reads_the_local_player_with_gold_and_items() {
        let (active, players, game) = answers();
        let data = live_player_data(&active, &players, &game).expect("player");
        assert_eq!(data.champion, "Varus");
        assert_eq!(data.level, 7);
        assert!(data.is_dead);
        assert_eq!(data.game_time, 42.5);
        assert_eq!(data.game_mode, "ARAM");
        // Whole gold, never a fraction the player cannot spend.
        assert_eq!(data.gold, 1234.0);
        assert_eq!(
            data.items,
            vec![
                LiveItem {
                    id: 223153,
                    count: 1,
                    slot: 0
                },
                LiveItem {
                    id: 2003,
                    count: 2,
                    slot: 1
                },
            ]
        );
    }

    #[test]
    fn is_none_when_the_player_is_not_listed() {
        let (active, _, game) = answers();
        assert!(live_player_data(&active, &json!([]), &game).is_none());
        assert!(live_player_data(&json!({}), &json!([]), &game).is_none());
    }

    #[test]
    fn missing_fields_fall_back_to_empty() {
        let active = json!({ "summonerName": "Me" });
        let players = json!([{ "summonerName": "Me", "championName": "法洛士" }]);
        let data = live_player_data(&active, &players, &json!({})).expect("player");
        assert_eq!(data.champion, "法洛士");
        assert_eq!(data.gold, 0.0);
        assert!(data.items.is_empty());
        assert!(!data.is_dead);
    }

    #[test]
    fn keeps_every_name_the_api_gave_the_champion() {
        let active = json!({ "riotId": "Me#TW1" });
        let players = json!([{
            "riotId": "Me#TW1",
            "rawChampionName": "game_character_displayname_Seraphine_Name",
            "championName": "瑟菈紛"
        }]);
        let data = live_player_data(&active, &players, &json!({})).expect("player");
        // The last part stays `champion`, as before; the others are there to be tried.
        assert_eq!(data.champion, "Name");
        assert_eq!(
            data.champion_names,
            ["Name", "Seraphine", "displayname", "character", "game", "瑟菈紛"]
        );
        assert_eq!(data.raw_champion, "game_character_displayname_Seraphine_Name");
    }

    #[test]
    fn names_are_never_empty_or_repeated() {
        assert_eq!(champion_names("", None), Vec::<String>::new());
        assert_eq!(champion_names("game_Varus_", Some("Varus")), ["Varus", "game"]);
    }
}
