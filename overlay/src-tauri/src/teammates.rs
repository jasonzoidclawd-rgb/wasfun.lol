//! Teammates' recent ARAM: Mayhem games for the champion select panel's
//! "本隊五人" table (owner decision 2026-11-07, "照抄 alunhex 實力分+馬標籤",
//! an owner-accepted Riot developer-policy risk: Riot's policy lists only a
//! player's own stats and aggregate stats as approved uses).
//!
//! - Read only in ARAM Mayhem champion select, only for the players on the
//!   player's own side (`myTeam`), never `theirTeam`, and only with GETs of
//!   the client's own match-history list, which the client shows anyone who
//!   opens a teammate's profile.
//! - A player who hides their name (streamer mode) is skipped: nothing is
//!   read for them and the panel shows no name.
//! - Shown on this computer only. Nothing here is uploaded or written to
//!   disk; the games are kept in memory for `CACHE_TTL` so the panel's
//!   polling does not ask the client again. Match sharing (`collector.rs`)
//!   still reads only the player's own games.
//! - The tray switch "Show teammates' recent games" turns it off
//!   (`teammate_scores` in `settings.json`).
//!
//! The scores and labels are worked out in the panel (`model/teammates.ts`)
//! from these games and the site's champion averages.

use serde::Serialize;
use serde_json::Value;
use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use crate::lcu::{self, LeagueClientCredentials};
use crate::sanitize::is_mayhem_game;

/// Games of a teammate's history page kept, newest first.
pub const MAX_GAMES: usize = 20;
/// How long a teammate's games are reused before the client is asked again.
pub const CACHE_TTL: Duration = Duration::from_secs(10 * 60);
/// One request per teammate at most this long.
pub const READ_TIMEOUT: Duration = Duration::from_secs(5);

/// A player on the player's own side of champion select.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TeamSlot {
    pub cell_id: i64,
    pub champion_id: u32,
    pub is_self: bool,
    /// None when the player hides their name (streamer mode) or the client gives no PUUID.
    pub puuid: Option<String>,
    pub name: Option<String>,
}

/// The players on the player's own side, in cell order. `theirTeam` is never read.
pub fn team_slots(session: &Value) -> Vec<TeamSlot> {
    let local_cell = session.get("localPlayerCellId").and_then(Value::as_i64);
    let mut slots = session
        .get("myTeam")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|player| {
            let cell_id = player.get("cellId").and_then(Value::as_i64)?;
            let champion_id = player
                .get("championId")
                .and_then(Value::as_u64)
                .and_then(|id| u32::try_from(id).ok())
                .unwrap_or(0);
            let hidden = player
                .get("nameVisibilityType")
                .and_then(Value::as_str)
                .is_some_and(|kind| kind.eq_ignore_ascii_case("HIDDEN"));
            let text = |key: &str| {
                player
                    .get(key)
                    .and_then(Value::as_str)
                    .map(str::trim)
                    .filter(|value| !value.is_empty())
                    .map(str::to_string)
            };
            let puuid = if hidden {
                None
            } else {
                text("puuid").filter(|id| lcu::is_safe_puuid(id))
            };
            let name = if hidden || puuid.is_none() {
                None
            } else {
                text("gameName").map(|name| match text("tagLine") {
                    Some(tag) => format!("{name}#{tag}"),
                    None => name,
                })
            };
            Some(TeamSlot {
                cell_id,
                champion_id,
                is_self: local_cell == Some(cell_id),
                puuid,
                name,
            })
        })
        .collect::<Vec<_>>();
    slots.sort_by_key(|slot| slot.cell_id);
    slots
}

/// One finished Mayhem game of a teammate, as the client's history list gives it.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentGame {
    pub champion_id: u32,
    pub win: bool,
    pub duration_seconds: u32,
    pub kills: u32,
    pub deaths: u32,
    pub assists: u32,
    pub damage: u64,
    /// Damage taken plus damage self-mitigated; None when the client leaves either out.
    pub soaked: Option<u64>,
    pub gold: u64,
}

fn count(stats: &Value, key: &str) -> Option<u64> {
    stats.get(key).and_then(Value::as_u64)
}

/// The Mayhem games in a history page, newest first, at most MAX_GAMES. The
/// page lists only the player asked about, so each game's one participant is
/// theirs; remakes (under five minutes) are left out.
pub fn recent_games(history: &Value) -> Vec<RecentGame> {
    let mut games = history
        .pointer("/games/games")
        .or_else(|| history.get("games"))
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter(|game| is_mayhem_game(game))
        .filter_map(|game| {
            let created = game
                .get("gameCreation")
                .and_then(Value::as_i64)
                .unwrap_or(0);
            let duration = game.get("gameDuration").and_then(Value::as_u64)?;
            if duration < 300 {
                return None;
            }
            let participant = game.get("participants")?.as_array()?.first()?;
            let stats = participant.get("stats")?;
            let soaked = match (
                count(stats, "totalDamageTaken"),
                count(stats, "damageSelfMitigated"),
            ) {
                (Some(taken), Some(mitigated)) => Some(taken + mitigated),
                _ => None,
            };
            Some((
                created,
                RecentGame {
                    champion_id: u32::try_from(participant.get("championId")?.as_u64()?).ok()?,
                    win: stats.get("win")?.as_bool()?,
                    duration_seconds: u32::try_from(duration).ok()?,
                    kills: u32::try_from(count(stats, "kills")?).ok()?,
                    deaths: u32::try_from(count(stats, "deaths")?).ok()?,
                    assists: u32::try_from(count(stats, "assists")?).ok()?,
                    damage: count(stats, "totalDamageDealtToChampions")?,
                    soaked,
                    gold: count(stats, "goldEarned")?,
                },
            ))
        })
        .collect::<Vec<_>>();
    games.sort_by(|a, b| b.0.cmp(&a.0));
    games
        .into_iter()
        .take(MAX_GAMES)
        .map(|(_, game)| game)
        .collect()
}

/// A row of the panel's table.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TeammateRecord {
    pub cell_id: i64,
    pub champion_id: u32,
    pub is_self: bool,
    /// The Riot ID; None for a player who hides it.
    pub name: Option<String>,
    pub hidden: bool,
    /// None until read, or when the client would not give the history.
    pub games: Option<Vec<RecentGame>>,
}

struct Cached {
    at: Instant,
    games: Vec<RecentGame>,
}

static CACHE: Mutex<Option<HashMap<String, Cached>>> = Mutex::new(None);

fn cached(puuid: &str) -> Option<Vec<RecentGame>> {
    let guard = CACHE.lock().ok()?;
    let entry = guard.as_ref()?.get(puuid)?;
    (entry.at.elapsed() < CACHE_TTL).then(|| entry.games.clone())
}

fn remember(puuid: &str, games: &[RecentGame]) {
    if let Ok(mut guard) = CACHE.lock() {
        let map = guard.get_or_insert_with(HashMap::new);
        map.retain(|_, entry| entry.at.elapsed() < CACHE_TTL);
        map.insert(
            puuid.to_string(),
            Cached {
                at: Instant::now(),
                games: games.to_vec(),
            },
        );
    }
}

async fn read_history(
    credentials: &LeagueClientCredentials,
    puuid: &str,
) -> Option<Vec<RecentGame>> {
    if let Some(games) = cached(puuid) {
        return Some(games);
    }
    let history = lcu::get_match_history(credentials, puuid, READ_TIMEOUT)
        .await
        .ok()?;
    let games = recent_games(&history);
    remember(puuid, &games);
    Some(games)
}

/// The panel's "本隊五人" rows: every player on the player's side, with their
/// recent Mayhem games. Empty outside ARAM Mayhem champion select or with the
/// tray switch off; the client is not asked then.
#[tauri::command]
pub async fn get_teammate_records(
    detection: tauri::State<'_, crate::detection::DetectionState>,
    settings: tauri::State<'_, crate::settings::SettingsState>,
) -> Result<Vec<TeammateRecord>, String> {
    let latest = detection.latest();
    if !settings.get().teammate_scores
        || !latest.is_mayhem
        || latest.phase != lcu::NormalizedGameflowPhase::ChampSelect
    {
        return Ok(Vec::new());
    }
    let Some(credentials) = lcu::discover_lcu_credentials() else {
        return Ok(Vec::new());
    };
    let session = lcu::get_allowed_lcu_json(&credentials, "/lol-champ-select/v1/session").await?;
    let slots = team_slots(&session);
    // One read per teammate, all at once; a slow or failed one leaves that row without games.
    let mut reads = tokio::task::JoinSet::new();
    for (index, slot) in slots.iter().enumerate() {
        if let Some(puuid) = slot.puuid.clone() {
            let credentials = credentials.clone();
            reads.spawn(async move { (index, read_history(&credentials, &puuid).await) });
        }
    }
    let mut histories: Vec<Option<Vec<RecentGame>>> = vec![None; slots.len()];
    while let Some(Ok((index, games))) = reads.join_next().await {
        histories[index] = games;
    }
    Ok(slots
        .into_iter()
        .zip(histories)
        .map(|(slot, games)| TeammateRecord {
            cell_id: slot.cell_id,
            champion_id: slot.champion_id,
            is_self: slot.is_self,
            hidden: slot.puuid.is_none(),
            name: slot.name,
            games,
        })
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn game(created: i64, queue: i64, champion: u64, win: bool, duration: u64) -> Value {
        json!({
            "gameCreation": created,
            "gameDuration": duration,
            "queueId": queue,
            "participants": [{
                "championId": champion,
                "stats": {
                    "win": win, "kills": 10, "deaths": 8, "assists": 20,
                    "totalDamageDealtToChampions": 40000, "totalDamageTaken": 30000,
                    "damageSelfMitigated": 20000, "goldEarned": 15000
                }
            }]
        })
    }

    #[test]
    fn reads_only_my_side_and_skips_players_who_hide_their_name() {
        let session = json!({
            "localPlayerCellId": 1,
            "myTeam": [
                { "cellId": 2, "championId": 22, "puuid": "abc-2", "gameName": "Hidden", "tagLine": "TW2", "nameVisibilityType": "HIDDEN" },
                { "cellId": 0, "championId": 11, "puuid": "abc-0", "gameName": "Alpha", "tagLine": "TW2", "nameVisibilityType": "VISIBLE" },
                { "cellId": 1, "championId": 901, "puuid": "abc-1", "gameName": "Me", "tagLine": "" },
                { "cellId": 3, "championId": 4, "puuid": "" },
                { "cellId": 4, "championId": 5, "puuid": "bad/../path" }
            ],
            "theirTeam": [{ "cellId": 5, "championId": 99, "puuid": "enemy" }]
        });
        let slots = team_slots(&session);
        assert_eq!(
            slots.iter().map(|slot| slot.cell_id).collect::<Vec<_>>(),
            vec![0, 1, 2, 3, 4]
        );
        assert_eq!(slots[0].name.as_deref(), Some("Alpha#TW2"));
        assert_eq!(slots[1].name.as_deref(), Some("Me"));
        assert!(slots[1].is_self);
        // Streamer mode: no PUUID kept, so nothing is read, and no name.
        assert_eq!(slots[2].puuid, None);
        assert_eq!(slots[2].name, None);
        assert_eq!(slots[3].puuid, None);
        assert_eq!(slots[4].puuid, None);
        assert!(slots
            .iter()
            .all(|slot| slot.puuid.as_deref() != Some("enemy")));
    }

    #[test]
    fn keeps_mayhem_games_newest_first_without_remakes() {
        let history = json!({ "games": { "games": [
            game(100, 2400, 1, true, 1200),
            game(300, 2400, 2, false, 1000),
            game(200, 450, 3, true, 1200),
            game(400, 2400, 4, true, 200),
        ]}});
        let games = recent_games(&history);
        assert_eq!(
            games
                .iter()
                .map(|game| game.champion_id)
                .collect::<Vec<_>>(),
            vec![2, 1]
        );
        assert_eq!(
            games[1],
            RecentGame {
                champion_id: 1,
                win: true,
                duration_seconds: 1200,
                kills: 10,
                deaths: 8,
                assists: 20,
                damage: 40000,
                soaked: Some(50000),
                gold: 15000,
            }
        );
    }

    #[test]
    fn keeps_at_most_twenty_games_and_copes_with_missing_fields() {
        let many = (0..30)
            .map(|index| game(index, 2400, 1, true, 900))
            .collect::<Vec<_>>();
        assert_eq!(
            recent_games(&json!({ "games": { "games": many } })).len(),
            MAX_GAMES
        );
        let mut thin = game(1, 2400, 1, true, 900);
        thin["participants"][0]["stats"]
            .as_object_mut()
            .unwrap()
            .remove("damageSelfMitigated");
        assert_eq!(recent_games(&json!({ "games": [thin] }))[0].soaked, None);
        let mut broken = game(1, 2400, 1, true, 900);
        broken["participants"][0]["stats"]
            .as_object_mut()
            .unwrap()
            .remove("win");
        assert!(recent_games(&json!({ "games": [broken] })).is_empty());
        assert!(recent_games(&json!({})).is_empty());
    }

    #[test]
    fn serializes_for_the_panel() {
        let record = TeammateRecord {
            cell_id: 0,
            champion_id: 11,
            is_self: false,
            name: Some("Alpha#TW2".into()),
            hidden: false,
            games: Some(vec![]),
        };
        assert_eq!(
            serde_json::to_value(record).unwrap(),
            json!({ "cellId": 0, "championId": 11, "isSelf": false, "name": "Alpha#TW2", "hidden": false, "games": [] })
        );
    }
}
