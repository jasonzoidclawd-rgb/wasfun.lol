//! Healing and shielding on teammates, and the damage Riot counts as dealt by
//! augments, for the player's own games, read from replay files they saved.
//!
//! The client's game page has neither: its only healing fields are `totalHeal`
//! and `totalUnitsHealed` (read on the Mac mini 2026-11-26), so the uploads'
//! `healsOnTeammates` and `damageShieldedOnTeammates` were always unknown. A
//! replay's end-of-game stats (`statsJson`) have both, and a per-player augment
//! damage count. Only replays of games this install already shared are read,
//! and only the champion, side and these three numbers leave the file: never
//! a name, id or anything else in it.

use crate::sanitize::game_hash;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashSet;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

pub const REPLAY_STATS_PATH: &str = "/api/telemetry/replay-stats";
/// Replays older than this are left alone: their game was shared long ago.
const MAX_REPLAY_AGE: Duration = Duration::from_secs(14 * 24 * 3600);
pub const REPLAYS_PER_TICK: usize = 5;
/// The end of a replay holds its metadata; a bigger tail is not a replay.
const MAX_METADATA_BYTES: u64 = 4_000_000;
/// Riot's counter name starts with a season tag ("2026_S2A2_Kiwi_AugmentDamage").
const AUGMENT_DAMAGE_SUFFIX: &str = "_Kiwi_AugmentDamage";

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReplayPlayerStats {
    pub champion_slug: String,
    pub team: u16,
    pub heals_on_teammates: u64,
    pub damage_shielded_on_teammates: u64,
    /// None when the replay has no augment damage count: unknown, never zero.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub augment_damage: Option<u64>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReplayStatsGame {
    pub game_hash: String,
    pub players: Vec<ReplayPlayerStats>,
}

/// The server's answer, in the hashes that were sent: the games it filled.
/// Every other game sent (its `retry`) waits and is offered again later.
#[derive(Debug, Default, Deserialize)]
#[serde(default)]
pub struct ReplayStatsAnswer {
    pub done: Vec<String>,
}

/// The game id in a replay's file name: "TW2-1234567890.rofl" or
/// "HN10_8786879262.ROFL" -> "1234567890" / "8786879262".
pub fn game_id_of(path: &Path) -> Option<String> {
    if !path.extension()?.to_str()?.eq_ignore_ascii_case("rofl") {
        return None;
    }
    let digits = path.file_stem()?.to_str()?.rsplit(['-', '_']).next()?;
    (!digits.is_empty() && digits.bytes().all(|byte| byte.is_ascii_digit())).then(|| digits.to_string())
}

/// The metadata of a format-2 replay: "RIOT" at the start, and at the end a
/// JSON document followed by its own length (uint32 little-endian). Reads the
/// two ends only, not the recording between.
pub fn read_metadata(path: &Path) -> Result<Value, String> {
    let mut file = std::fs::File::open(path).map_err(|error| error.to_string())?;
    let mut magic = [0u8; 4];
    file.read_exact(&mut magic).map_err(|error| error.to_string())?;
    if &magic != b"RIOT" {
        return Err("not a replay file".to_string());
    }
    let length = file.metadata().map_err(|error| error.to_string())?.len();
    file.seek(SeekFrom::End(-4)).map_err(|error| error.to_string())?;
    let mut size = [0u8; 4];
    file.read_exact(&mut size).map_err(|error| error.to_string())?;
    let size = u64::from(u32::from_le_bytes(size));
    if size == 0 || size > MAX_METADATA_BYTES || size + 8 > length {
        return Err("replay metadata has a bad length".to_string());
    }
    file.seek(SeekFrom::End(-4 - size as i64)).map_err(|error| error.to_string())?;
    let mut body = vec![0u8; size as usize];
    file.read_exact(&mut body).map_err(|error| error.to_string())?;
    serde_json::from_slice(&body).map_err(|error| error.to_string())
}

/// A whole number in the replay's stats, which writes numbers as text.
fn number(row: &Value, key: &str) -> Option<u64> {
    match row.get(key)? {
        Value::String(text) => text.trim().parse().ok(),
        value => value.as_u64(),
    }
}

/// The site's champion slug from the replay's champion name ("MonkeyKing" -> "monkeyking").
fn champion_slug(skin: &str) -> Option<String> {
    let slug: String = skin
        .chars()
        .filter(char::is_ascii_alphanumeric)
        .map(|letter| letter.to_ascii_lowercase())
        .collect();
    (!slug.is_empty()).then_some(slug)
}

/// The ten players' numbers, or None when the replay is not ten players or a
/// player lacks a healing or shielding number (a missing number is never sent as zero).
pub fn replay_players(metadata: &Value) -> Option<Vec<ReplayPlayerStats>> {
    let rows: Vec<Value> = serde_json::from_str(metadata.get("statsJson")?.as_str()?).ok()?;
    if rows.len() != 10 {
        return None;
    }
    let mut players = rows
        .iter()
        .map(|row| {
            let team = number(row, "TEAM")?;
            if team != 100 && team != 200 {
                return None;
            }
            let augment_key = row
                .as_object()?
                .keys()
                .find(|key| key.ends_with(AUGMENT_DAMAGE_SUFFIX))
                .cloned();
            Some(ReplayPlayerStats {
                champion_slug: champion_slug(row.get("SKIN")?.as_str()?)?,
                team: team as u16,
                heals_on_teammates: number(row, "TOTAL_HEAL_ON_TEAMMATES")?,
                damage_shielded_on_teammates: number(row, "TOTAL_DAMAGE_SHIELDED_ON_TEAMMATES")?,
                augment_damage: augment_key.and_then(|key| number(row, &key)),
            })
        })
        .collect::<Option<Vec<_>>>()?;
    // Riot's 16.24 replays keep the counter but fill it with 0 for every player
    // (measured on 24 replays, 240 players): ten zeros is "no data", never zero.
    if players.iter().all(|player| player.augment_damage == Some(0)) {
        for player in &mut players {
            player.augment_damage = None;
        }
    }
    Some(players)
}

/// Replays in `directory` of games this install shared and has not sent the
/// replay numbers of, newest first, at most `REPLAYS_PER_TICK`: (file, game hash).
pub fn pending_replays(
    directory: &Path,
    shared: &HashSet<String>,
    done: &HashSet<String>,
    now: SystemTime,
) -> Vec<(PathBuf, String)> {
    let Ok(entries) = std::fs::read_dir(directory) else {
        return Vec::new();
    };
    let mut found = entries
        .filter_map(Result::ok)
        .filter_map(|entry| {
            let path = entry.path();
            let modified = entry.metadata().ok()?.modified().ok()?;
            if now.duration_since(modified).unwrap_or_default() > MAX_REPLAY_AGE {
                return None;
            }
            let hash = game_hash(&game_id_of(&path)?);
            (shared.contains(&hash) && !done.contains(&hash)).then_some((modified, path, hash))
        })
        .collect::<Vec<_>>();
    found.sort_by(|left, right| right.0.cmp(&left.0));
    found
        .into_iter()
        .take(REPLAYS_PER_TICK)
        .map(|(_, path, hash)| (path, hash))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    const CHAMPIONS: [&str; 10] = [
        "Fiora", "Jayce", "Tristana", "Ekko", "Gangplank", "Aatrox", "Akshan", "Shaco", "Ryze", "MonkeyKing",
    ];

    fn stats_json(augment_damage: bool) -> String {
        let rows = CHAMPIONS
            .iter()
            .enumerate()
            .map(|(index, skin)| {
                let mut row = serde_json::json!({
                    "SKIN": skin,
                    "NAME": "someone",
                    "PUUID": "secret-puuid",
                    "TEAM": if index < 5 { "200" } else { "100" },
                    "TOTAL_HEAL_ON_TEAMMATES": (index * 100).to_string(),
                    "TOTAL_DAMAGE_SHIELDED_ON_TEAMMATES": (index * 10).to_string(),
                });
                if augment_damage {
                    row["2026_S2A2_Kiwi_AugmentDamage"] = Value::String(index.to_string());
                }
                row
            })
            .collect::<Vec<_>>();
        serde_json::to_string(&rows).unwrap()
    }

    fn write_replay(directory: &Path, name: &str, metadata: &Value) -> PathBuf {
        let path = directory.join(name);
        let body = serde_json::to_vec(metadata).unwrap();
        let mut bytes = b"RIOT\0\0".to_vec();
        bytes.extend_from_slice(&[0u8; 5000]); // the recording
        bytes.extend_from_slice(&body);
        bytes.extend_from_slice(&(body.len() as u32).to_le_bytes());
        std::fs::write(&path, bytes).unwrap();
        path
    }

    #[test]
    fn the_game_id_comes_from_the_file_name() {
        assert_eq!(game_id_of(Path::new("TW2-1234567890.rofl")).as_deref(), Some("1234567890"));
        assert_eq!(game_id_of(Path::new("NA1-42.rofl")).as_deref(), Some("42"));
        assert_eq!(game_id_of(Path::new("HN10_8786879262.ROFL")).as_deref(), Some("8786879262"));
        assert_eq!(game_id_of(Path::new("TW2-12x.rofl")), None);
        assert_eq!(game_id_of(Path::new("TW2-123.webm")), None);
    }

    #[test]
    fn only_champion_side_and_the_three_numbers_leave_the_replay() {
        let temp = tempfile::tempdir().unwrap();
        let metadata = serde_json::json!({ "gameLength": 642800, "statsJson": stats_json(true) });
        let path = write_replay(temp.path(), "TW2-1.rofl", &metadata);
        let players = replay_players(&read_metadata(&path).unwrap()).unwrap();
        assert_eq!(players.len(), 10);
        assert_eq!(
            players[9],
            ReplayPlayerStats {
                champion_slug: "monkeyking".into(),
                team: 100,
                heals_on_teammates: 900,
                damage_shielded_on_teammates: 90,
                augment_damage: Some(9),
            }
        );
        let sent = serde_json::to_string(&players).unwrap();
        assert!(!sent.contains("someone") && !sent.contains("secret-puuid"));
    }

    #[test]
    fn a_replay_without_the_augment_count_sends_none_not_zero() {
        let metadata = serde_json::json!({ "statsJson": stats_json(false) });
        let players = replay_players(&metadata).unwrap();
        assert!(players.iter().all(|player| player.augment_damage.is_none()));
        assert!(!serde_json::to_string(&players).unwrap().contains("augmentDamage"));
    }

    #[test]
    fn a_game_whose_augment_counts_are_all_zero_sends_none_not_zero() {
        // Riot's 16.24 replays keep the counter but fill it with 0 for every
        // player: that is "no data" (measured on 24 replays), never a number.
        let mut rows: Vec<Value> = serde_json::from_str(&stats_json(true)).unwrap();
        for row in &mut rows {
            row["2026_S2A2_Kiwi_AugmentDamage"] = Value::String("0".into());
        }
        let metadata = serde_json::json!({ "statsJson": serde_json::to_string(&rows).unwrap() });
        let players = replay_players(&metadata).unwrap();
        assert!(players.iter().all(|player| player.augment_damage.is_none()));
        assert!(!serde_json::to_string(&players).unwrap().contains("augmentDamage"));
    }

    #[test]
    fn a_zero_among_real_augment_counts_stays_zero() {
        let metadata = serde_json::json!({ "statsJson": stats_json(true) });
        let players = replay_players(&metadata).unwrap();
        assert_eq!(players[0].augment_damage, Some(0));
        assert_eq!(players[1].augment_damage, Some(1));
    }

    #[test]
    fn a_player_missing_a_healing_number_drops_the_whole_game() {
        let mut rows: Vec<Value> = serde_json::from_str(&stats_json(true)).unwrap();
        rows[4].as_object_mut().unwrap().remove("TOTAL_HEAL_ON_TEAMMATES");
        let metadata = serde_json::json!({ "statsJson": serde_json::to_string(&rows).unwrap() });
        assert_eq!(replay_players(&metadata), None);
    }

    #[test]
    fn a_file_that_is_not_a_replay_is_refused() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("TW2-5.rofl");
        std::fs::write(&path, b"not a replay at all").unwrap();
        assert!(read_metadata(&path).is_err());
    }

    #[test]
    fn only_shared_games_not_yet_sent_and_recent_are_pending() {
        let temp = tempfile::tempdir().unwrap();
        let metadata = serde_json::json!({ "statsJson": stats_json(true) });
        for id in ["101", "102", "103"] {
            write_replay(temp.path(), &format!("TW2-{id}.rofl"), &metadata);
        }
        let shared = ["101", "102"].iter().map(|id| game_hash(id)).collect::<HashSet<_>>();
        let done = [game_hash("102")].into_iter().collect::<HashSet<_>>();
        let pending = pending_replays(temp.path(), &shared, &done, SystemTime::now());
        assert_eq!(pending.iter().map(|(_, hash)| hash.clone()).collect::<Vec<_>>(), vec![game_hash("101")]);

        let later = SystemTime::now() + MAX_REPLAY_AGE + Duration::from_secs(60);
        assert!(pending_replays(temp.path(), &shared, &HashSet::new(), later).is_empty());
    }
}
