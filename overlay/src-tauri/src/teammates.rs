//! Teammates' recent ARAM: Mayhem games for the champion select panel's
//! "本隊五人" table (owner decision 2026-11-07, "照抄 alunhex 實力分+馬標籤",
//! an owner-accepted Riot developer-policy risk: Riot's policy lists only a
//! player's own stats and aggregate stats as approved uses).
//!
//! - Read only in ARAM Mayhem champion select, only for the players on the
//!   player's own side (`myTeam`), never `theirTeam`, and only with GETs of
//!   the client's own match-history pages, which the client shows anyone who
//!   opens a teammate's profile: their history list (a second page only when
//!   the first has too few Mayhem games), then the game page of their newest
//!   `DETAIL_GAMES` Mayhem games for their share of their team's damage. Of a
//!   game page only the teammate's own side is kept, and only its damage and
//!   healing numbers; the other side is dropped as it is read.
//! - A player who hides their name (streamer mode) is skipped: nothing is
//!   read for them and the panel shows no name.
//! - The scores are shown on this computer only; the games are kept in
//!   memory for `CACHE_TTL` so the panel's polling does not ask the client
//!   again. The game pages read are also handed to match sharing
//!   (`collector.rs` `queue_teammate_games`, owner decision 2026-11-07), which
//!   uploads them de-identified like the player's own games: no Riot ID, name
//!   or account id of anyone, at most `TEAMMATE_DAILY_LIMIT` a day.
//! - The tray switch "Show teammates' recent games" turns it off
//!   (`teammate_scores` in `settings.json`).
//!
//! The scores and labels are worked out in the panel (`model/teammates.ts`)
//! from these games and the site's champion averages.

use serde::Serialize;
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use crate::lcu::{self, LeagueClientCredentials};
use crate::sanitize::is_mayhem_game;

/// Games of a teammate's history page kept, newest first.
pub const MAX_GAMES: usize = 20;
/// How long a teammate's games are reused before the client is asked again.
pub const CACHE_TTL: Duration = Duration::from_secs(10 * 60);
/// How long a history the client would not give (private, throttled) is left alone.
pub const FAILURE_TTL: Duration = Duration::from_secs(60);
/// One history page at most this long.
pub const READ_TIMEOUT: Duration = Duration::from_secs(5);
/// Fewer Mayhem games than this on the first history page and the second is read too (the panel's MIN_GAMES).
pub const MIN_GAMES: usize = 3;
/// A teammate's newest Mayhem games whose game page is read for their damage share.
pub const DETAIL_GAMES: usize = 10;
/// Game pages read at once. The client asks Riot's servers for each, so this is kept low.
pub const DETAIL_PARALLEL: usize = 4;
/// One game page at most this long.
pub const DETAIL_TIMEOUT: Duration = Duration::from_secs(10);
/// Game pages remembered; games do not change, so only the count is bounded.
const DETAILS_KEPT: usize = 600;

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
    /// Finished and unfinished items held at the end (`item0`..`item5`, empty slots left out).
    pub items: Vec<u32>,
    /// Their side's damage to champions, theirs included; None until the game page is read, or when it cannot be.
    pub team_damage: Option<u64>,
    /// Healing plus shielding on teammates; None when the game page is not read or leaves either out.
    pub support: Option<u64>,
    #[serde(skip)]
    pub game_id: u64,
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
                    items: (0..6)
                        .filter_map(|slot| count(stats, &format!("item{slot}")))
                        .filter(|id| *id > 0)
                        .filter_map(|id| u32::try_from(id).ok())
                        .collect(),
                    team_damage: None,
                    support: None,
                    game_id: game.get("gameId").and_then(Value::as_u64).unwrap_or(0),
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

/// A teammate's numbers from one game page: their side's damage and their own healing and shielding.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SideRow {
    pub puuid: String,
    pub team_damage: u64,
    pub support: Option<u64>,
}

/// The rows of `puuid`'s side of a game page, `puuid` included; empty when
/// the page does not have them on it or lacks a side's damage. The other side
/// is never kept.
pub fn side_rows(game: &Value, puuid: &str) -> Vec<SideRow> {
    let identities = game
        .get("participantIdentities")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|identity| {
            Some((
                identity.get("participantId")?.as_u64()?,
                identity.pointer("/player/puuid")?.as_str()?.to_string(),
            ))
        })
        .collect::<HashMap<_, _>>();
    let players = game
        .get("participants")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|player| {
            let id = player.get("participantId")?.as_u64()?;
            let team = player.get("teamId")?.as_i64()?;
            let stats = player.get("stats")?;
            let damage = count(stats, "totalDamageDealtToChampions");
            let support = match (
                count(stats, "totalHealsOnTeammates"),
                count(stats, "totalDamageShieldedOnTeammates"),
            ) {
                (Some(heals), Some(shields)) => Some(heals + shields),
                _ => None,
            };
            Some((id, team, damage, support))
        })
        .collect::<Vec<_>>();
    let Some(team) = players
        .iter()
        .find(|(id, ..)| identities.get(id).map(String::as_str) == Some(puuid))
        .map(|(_, team, ..)| *team)
    else {
        return Vec::new();
    };
    let side = players
        .iter()
        .filter(|(_, player_team, ..)| *player_team == team)
        .collect::<Vec<_>>();
    let Some(team_damage) = side
        .iter()
        .map(|(_, _, damage, _)| *damage)
        .sum::<Option<u64>>()
        .filter(|total| *total > 0)
    else {
        return Vec::new();
    };
    side.iter()
        .filter_map(|(id, _, _, support)| {
            Some(SideRow {
                puuid: identities.get(id)?.clone(),
                team_damage,
                support: *support,
            })
        })
        .collect()
}

/// Game pages read so far by game id; None for a page the client would not give.
static DETAILS: Mutex<Option<HashMap<u64, Option<Vec<SideRow>>>>> = Mutex::new(None);
static IN_FLIGHT: Mutex<Option<HashSet<u64>>> = Mutex::new(None);

/// What the game pages read so far say about these games of `puuid`.
fn fill_details(puuid: &str, games: &mut [RecentGame]) {
    let Ok(guard) = DETAILS.lock() else { return };
    let Some(details) = guard.as_ref() else {
        return;
    };
    for game in games.iter_mut() {
        if let Some(Some(rows)) = details.get(&game.game_id) {
            if let Some(row) = rows.iter().find(|row| row.puuid == puuid) {
                game.team_damage = Some(row.team_damage);
                game.support = row.support;
            }
        }
    }
}

/// The newest games of `puuid` whose page is neither read nor being read; marks them as being read.
fn claim_missing(puuid: &str, games: &[RecentGame], claimed: &mut Vec<(u64, String)>) {
    let (Ok(details), Ok(mut flight)) = (DETAILS.lock(), IN_FLIGHT.lock()) else {
        return;
    };
    let flight = flight.get_or_insert_with(HashSet::new);
    for game in games.iter().take(DETAIL_GAMES) {
        let read = details
            .as_ref()
            .is_some_and(|map| map.contains_key(&game.game_id));
        if game.game_id > 0 && !read && flight.insert(game.game_id) {
            claimed.push((game.game_id, puuid.to_string()));
        }
    }
}

fn store_detail(game_id: u64, rows: Option<Vec<SideRow>>) {
    if let Ok(mut guard) = DETAILS.lock() {
        let map = guard.get_or_insert_with(HashMap::new);
        if map.len() >= DETAILS_KEPT {
            map.clear();
        }
        map.insert(game_id, rows);
    }
    if let Ok(mut flight) = IN_FLIGHT.lock() {
        if let Some(flight) = flight.as_mut() {
            flight.remove(&game_id);
        }
    }
}

/// Reads the claimed game pages, `DETAIL_PARALLEL` at a time, in the background;
/// the panel's next poll picks the numbers up, and match sharing gets the pages.
fn read_details(
    app: tauri::AppHandle,
    credentials: LeagueClientCredentials,
    claimed: Vec<(u64, String)>,
    self_puuid: Option<String>,
) {
    if claimed.is_empty() {
        return;
    }
    tauri::async_runtime::spawn(async move {
        let mut pages = Vec::new();
        for chunk in claimed.chunks(DETAIL_PARALLEL) {
            let mut reads = tokio::task::JoinSet::new();
            for (game_id, puuid) in chunk.iter().cloned() {
                let credentials = credentials.clone();
                reads.spawn(async move {
                    let page = lcu::get_game(&credentials, game_id, DETAIL_TIMEOUT)
                        .await
                        .ok();
                    let rows = page.as_ref().map(|game| side_rows(game, &puuid));
                    (game_id, rows, page)
                });
            }
            while let Some(Ok((game_id, rows, page))) = reads.join_next().await {
                store_detail(game_id, rows);
                pages.extend(page);
            }
        }
        use tauri::Manager;
        let collector = app.state::<crate::collector::CollectorState>();
        let _ = collector.queue_teammate_games(&pages, self_puuid.as_deref());
    });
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
/// When the client last refused each player's history.
static FAILED: Mutex<Option<HashMap<String, Instant>>> = Mutex::new(None);

fn failed_recently(puuid: &str) -> bool {
    let Ok(guard) = FAILED.lock() else {
        return false;
    };
    guard
        .as_ref()
        .and_then(|map| map.get(puuid))
        .is_some_and(|at| at.elapsed() < FAILURE_TTL)
}

fn remember_failure(puuid: &str) {
    if let Ok(mut guard) = FAILED.lock() {
        let map = guard.get_or_insert_with(HashMap::new);
        map.retain(|_, at| at.elapsed() < FAILURE_TTL);
        map.insert(puuid.to_string(), Instant::now());
    }
}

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
    if failed_recently(puuid) {
        return None;
    }
    let history = match lcu::get_match_history(credentials, puuid, 0, READ_TIMEOUT).await {
        Ok(history) => history,
        Err(_) => {
            remember_failure(puuid);
            return None;
        }
    };
    let mut games = recent_games(&history);
    if games.len() < MIN_GAMES {
        if let Ok(older) = lcu::get_match_history(credentials, puuid, 1, READ_TIMEOUT).await {
            games.extend(recent_games(&older));
            games.truncate(MAX_GAMES);
        }
    }
    remember(puuid, &games);
    Some(games)
}

/// The panel's "本隊五人" rows: every player on the player's side, with their
/// recent Mayhem games. Empty outside ARAM Mayhem champion select or with the
/// tray switch off; the client is not asked then.
#[tauri::command]
pub async fn get_teammate_records(
    app: tauri::AppHandle,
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
    let mut claimed = Vec::new();
    for (slot, games) in slots.iter().zip(histories.iter_mut()) {
        if let (Some(puuid), Some(games)) = (slot.puuid.as_deref(), games.as_mut()) {
            fill_details(puuid, games);
            claim_missing(puuid, games, &mut claimed);
        }
    }
    let self_puuid = slots
        .iter()
        .find(|slot| slot.is_self)
        .and_then(|slot| slot.puuid.clone());
    read_details(app, credentials, claimed, self_puuid);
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
            "gameId": created + 9000,
            "gameCreation": created,
            "gameDuration": duration,
            "queueId": queue,
            "participants": [{
                "championId": champion,
                "stats": {
                    "win": win, "kills": 10, "deaths": 8, "assists": 20,
                    "totalDamageDealtToChampions": 40000, "totalDamageTaken": 30000,
                    "damageSelfMitigated": 20000, "goldEarned": 15000,
                    "item0": 3031, "item1": 0, "item2": 223032, "item6": 3340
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
                items: vec![3031, 223032],
                team_damage: None,
                support: None,
                game_id: 9100,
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
    fn keeps_only_the_teammates_side_of_a_game_page() {
        let player = |id: u64, team: i64, damage: u64| {
            json!({ "participantId": id, "teamId": team, "stats": {
                "totalDamageDealtToChampions": damage,
                "totalHealsOnTeammates": 100 * id, "totalDamageShieldedOnTeammates": 10
            }})
        };
        let mut page = json!({
            "participants": (1..=10).map(|id| player(id, if id <= 5 { 100 } else { 200 }, 1000 * id)).collect::<Vec<_>>(),
            "participantIdentities": (1..=10).map(|id| json!({ "participantId": id, "player": { "puuid": format!("p{id}") } })).collect::<Vec<_>>(),
        });
        let rows = side_rows(&page, "p7");
        // 6000 + 7000 + 8000 + 9000 + 10000
        assert_eq!(rows.len(), 5);
        assert!(rows.iter().all(|row| row.team_damage == 40_000));
        assert!(rows
            .iter()
            .all(|row| !["p1", "p2", "p3", "p4", "p5"].contains(&row.puuid.as_str())));
        assert_eq!(
            rows.iter().find(|row| row.puuid == "p7").unwrap().support,
            Some(710)
        );
        assert!(side_rows(&page, "nobody").is_empty());
        page["participants"][0]["stats"]
            .as_object_mut()
            .unwrap()
            .remove("totalDamageDealtToChampions");
        // A side missing someone's damage has no share; the other side still does.
        assert!(side_rows(&page, "p2").is_empty());
        assert_eq!(side_rows(&page, "p6").len(), 5);
    }

    #[test]
    fn fills_games_from_read_pages_and_claims_each_page_once() {
        let mut games = recent_games(&json!({ "games": [game(424_242, 2400, 1, true, 900)] }));
        let id = games[0].game_id;
        let mut claimed = Vec::new();
        claim_missing("me-x", &games, &mut claimed);
        claim_missing("mate-x", &games, &mut claimed);
        assert_eq!(claimed, vec![(id, "me-x".to_string())]);
        store_detail(
            id,
            Some(vec![SideRow {
                puuid: "mate-x".into(),
                team_damage: 90_000,
                support: Some(5),
            }]),
        );
        fill_details("mate-x", &mut games);
        assert_eq!(
            (games[0].team_damage, games[0].support),
            (Some(90_000), Some(5))
        );
        let mut again = Vec::new();
        claim_missing("mate-x", &games, &mut again);
        assert!(again.is_empty());
    }

    #[test]
    fn a_refused_history_is_not_asked_for_again_straight_away() {
        assert!(!failed_recently("private-x"));
        remember_failure("private-x");
        assert!(failed_recently("private-x"));
        assert!(!failed_recently("someone-else-x"));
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
