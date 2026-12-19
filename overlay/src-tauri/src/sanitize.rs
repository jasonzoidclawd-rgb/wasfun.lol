use serde::{Deserialize, Serialize};
use std::collections::HashMap;

use sha2::{Digest, Sha256};

use crate::stat_sample::StatSample;

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SafeMatchExport {
    pub schema_version: u8,
    pub game_hash: String,
    pub patch: String,
    pub queue_id: u16,
    pub duration_seconds: u64,
    pub collected_at: String,
    pub source: MatchSource,
    pub participants: Vec<SafeParticipant>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub contributor_rounds: Option<Vec<ContributorRound>>,
    /// The `slot` of the participant who contributed the rounds, so a round
    /// joins to that player's row. Only set alongside `contributor_rounds`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub contributor_slot: Option<String>,
    /// The server the game was played on (`TW2`, `NA1`, `KR`...), so games
    /// can be split by server (owner decision 2026-12-09). Only a short
    /// upper-case code is copied; anything else is left out.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub platform_id: Option<String>,
    /// The contributor's last stat panel reading of the game
    /// (stat_sample.rs); only alongside `contributor_slot`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub contributor_final_stats: Option<StatSample>,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum MatchSource {
    /// The contributor's own games.
    OwnedHistory,
    /// Games from other players' histories: the TW crawler's alt-account
    /// lane, and the games of the player's own side that the champion select
    /// teammate table reads (`teammates.rs`, owner decision 2026-11-07).
    /// They carry no contributor rounds.
    Snowball,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SafeParticipant {
    pub slot: String,
    pub team: u16,
    pub champion_slug: String,
    pub augment_slugs: Vec<String>,
    pub item_ids: Vec<String>,
    pub won: bool,
    /// The player's two summoner spells as the client numbers them (4 =
    /// Flash), slot order; left out when the game page lacks either. Flash 2
    /// and Flashbang need Flash, so the offer odds need the spells.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub spell_ids: Option<[u64; 2]>,
    pub stats: SafeStats,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SafeStats {
    pub kills: u64,
    pub deaths: u64,
    pub assists: u64,
    pub damage_to_champions: u64,
    /// Play-style numbers, copied only when the client's game page has them
    /// (a missing one is unknown, never zero). ARAMKit has these only as
    /// champion averages; per augment they exist only in our uploads.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub damage_taken: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub damage_self_mitigated: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub heals_on_teammates: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub damage_shielded_on_teammates: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub time_ccing_others: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub gold_earned: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub champ_level: Option<u64>,
    /// The game page's one crit number: the biggest single critical strike.
    /// There is no total crit damage on the page.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub largest_critical_strike: Option<u64>,
    /// How many double, triple, quadra and penta kills the player scored.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub double_kills: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub triple_kills: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub quadra_kills: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub penta_kills: Option<u64>,
    /// `damage_to_champions` split by damage type; the three add up to it
    /// (give or take rounding) on the client's game page.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub physical_damage_to_champions: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub magic_damage_to_champions: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub true_damage_to_champions: Option<u64>,
}

/// One augment screen the contributor saw, as the overlay read it. Only the
/// contributor's own screen is read, so this is never hidden information.
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ContributorRound {
    /// The screen's place in the game, 1 to 6, in the order the overlay saw
    /// them (extra Headliner screens included). The client's augment slot
    /// order is not trusted to be the pick order.
    pub round: u8,
    /// The three cards left to right on the last screen of this pick; `null`
    /// for a card whose name matched no augment (at most one).
    pub offered_augment_slugs: Vec<Option<String>>,
    /// The screens of this pick before rerolls replaced them, oldest first.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub rerolled_from: Vec<Vec<Option<String>>>,
    /// The card taken, when exactly one offered card is among the augments the
    /// contributor ended the game with and no earlier screen claimed it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub selected_augment_slug: Option<String>,
    /// Seconds from the game's start to the first sight of this screen.
    pub offset_seconds: u32,
    pub ocr_confidence: f64,
    /// The grade letter the overlay showed on each card of the last screen,
    /// lined up with `offered_augment_slugs`; `null` where it showed none.
    /// With `tier_version`, it lets the site check its own grades.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub shown_tiers: Option<Vec<Option<String>>>,
    /// Which grade table those letters came from.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tier_version: Option<String>,
    /// The contributor's champion level when the overlay first saw this
    /// screen (Live Client Data), so a late-started overlay's first screen is
    /// not taken for round 1.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub champ_level: Option<u32>,
    /// The contributor's stat panel when the overlay first saw this screen
    /// (stat_sample.rs), with the items held then.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub live_stats: Option<StatSample>,
}

/// What turns the client's numeric ids into the site's slugs: champion id to
/// champion slug, and CDragon roster id (the client's `playerAugmentN`) to
/// augment slug. The frontend fills it from the bundled lists. An id it does
/// not know exports as `champion-<id>` / `roster-<id>`, as the TW crawler does,
/// so a champion or augment newer than the build is kept, not dropped.
#[derive(Clone, Debug, Default)]
pub struct MatchCatalog {
    pub champions: HashMap<i64, String>,
    pub augments: HashMap<i64, String>,
}

impl MatchCatalog {
    pub fn champion_slug(&self, id: i64) -> String {
        self.champion(id)
    }

    fn champion(&self, id: i64) -> String {
        self.champions
            .get(&id)
            .cloned()
            .unwrap_or_else(|| format!("champion-{id}"))
    }

    fn augment(&self, id: i64) -> String {
        self.augments
            .get(&id)
            .cloned()
            .unwrap_or_else(|| format!("roster-{id}"))
    }
}

/// A Mayhem game has five players a side.
const PLAYERS_PER_GAME: usize = 10;
/// `playerAugment1` to `playerAugment6`: four regular picks plus extra screens.
const AUGMENT_SLOTS: u8 = 6;

/// Builds the allowlisted export from one `/lol-match-history/v1/games/{id}`
/// answer, or says why the game is not a usable Mayhem game. Nothing outside
/// the allowlist (names, Riot ids, PUUIDs, participant ids) is copied.
pub fn sanitize_match(
    raw: &serde_json::Value,
    catalog: &MatchCatalog,
    source: MatchSource,
    contributor_rounds: Option<Vec<ContributorRound>>,
) -> Result<SafeMatchExport, String> {
    if !is_mayhem_game(raw) {
        return Err(format!(
            "not a Mayhem game (queue {})",
            raw.get("queueId").unwrap_or(&serde_json::Value::Null)
        ));
    }

    let game_id = raw
        .get("gameId")
        .and_then(value_as_string)
        .ok_or("match is missing gameId")?;
    let game_hash = game_hash(&game_id);
    let patch = raw
        .get("gameVersion")
        .and_then(serde_json::Value::as_str)
        .and_then(patch_from_version)
        .ok_or("match is missing a valid gameVersion")?;
    let duration_seconds = raw
        .get("gameDuration")
        .and_then(serde_json::Value::as_u64)
        .filter(|seconds| *seconds > 0)
        .ok_or("match is missing gameDuration")?;
    let raw_participants = raw
        .get("participants")
        .and_then(serde_json::Value::as_array)
        .ok_or("match is missing participants")?;
    if raw_participants.len() != PLAYERS_PER_GAME {
        return Err(format!(
            "match has {} participants, not {PLAYERS_PER_GAME}",
            raw_participants.len()
        ));
    }
    let participants = raw_participants
        .iter()
        .map(|participant| sanitize_participant(participant, catalog))
        .collect::<Result<Vec<_>, _>>()?;
    let teams = participants
        .iter()
        .map(|participant| participant.team)
        .collect::<std::collections::BTreeSet<_>>();
    if teams.len() != 2 {
        return Err("match does not have two teams".to_string());
    }

    Ok(SafeMatchExport {
        schema_version: 1,
        game_hash,
        patch,
        // Every Mayhem queue id exports as the id the server accepts.
        queue_id: 2400,
        duration_seconds,
        collected_at: chrono::Utc::now().to_rfc3339(),
        source,
        participants,
        contributor_rounds,
        contributor_slot: None,
        contributor_final_stats: None,
        platform_id: raw
            .get("platformId")
            .and_then(serde_json::Value::as_str)
            .and_then(platform_code)
            .or_else(|| {
                raw.get("participantIdentities")
                    .and_then(serde_json::Value::as_array)
                    .and_then(|identities| {
                        identities.iter().find_map(|identity| {
                            identity
                                .pointer("/player/platformId")
                                .or_else(|| identity.pointer("/player/currentPlatformId"))
                                .and_then(serde_json::Value::as_str)
                                .and_then(platform_code)
                        })
                    })
            }),
    })
}

/// A server code as the client reports it (`TW2`, `NA1`, `KR`, `HN10`),
/// stripping an optional `TENCENT_` prefix and upper-cased, or nothing when
/// it is not 2 to 6 letters and digits.
pub fn platform_code(raw: &str) -> Option<String> {
    let trimmed = raw.trim().to_ascii_uppercase();
    let code = trimmed
        .strip_prefix("TENCENT_")
        .unwrap_or(&trimmed)
        .to_string();
    let valid = (2..=6).contains(&code.len()) && code.bytes().all(|b| b.is_ascii_alphanumeric());
    valid.then_some(code)
}

/// The SHA-256 the export carries for a game id; the same digest as the TW
/// crawler's, so overlay and crawler uploads of one game dedupe together.
pub fn game_hash(game_id: &str) -> String {
    hex::encode(Sha256::digest(game_id.as_bytes()))
}

/// A match-history row or game is Mayhem by its queue id or by the `KIWI`
/// game mode (matching `detection.rs`, so a regional queue id using `KIWI` is
/// never dropped).
pub fn is_mayhem_game(raw: &serde_json::Value) -> bool {
    let by_queue = raw
        .get("queueId")
        .and_then(serde_json::Value::as_i64)
        .is_some_and(crate::detection::is_mayhem_queue);
    let by_mode = raw
        .get("gameMode")
        .and_then(serde_json::Value::as_str)
        .is_some_and(|mode| mode.eq_ignore_ascii_case("KIWI"));
    by_queue || by_mode
}

/// The augments one participant ended the game with, in slot order, as slugs.
pub fn participant_augments(raw: &serde_json::Value, catalog: &MatchCatalog) -> Vec<String> {
    let Some(stats) = raw.get("stats") else {
        return Vec::new();
    };
    (1..=AUGMENT_SLOTS)
        .map(|slot| i64_field(stats, &format!("playerAugment{slot}")))
        .filter(|id| *id > 0)
        .map(|id| catalog.augment(id))
        .collect()
}

fn sanitize_participant(
    raw: &serde_json::Value,
    catalog: &MatchCatalog,
) -> Result<SafeParticipant, String> {
    let team = raw
        .get("teamId")
        .and_then(serde_json::Value::as_u64)
        .ok_or("participant is missing teamId")?;
    if team != 100 && team != 200 {
        return Err(format!("unsupported participant team {team}"));
    }
    let champion_id = raw
        .get("championId")
        .and_then(serde_json::Value::as_i64)
        .filter(|id| *id > 0)
        .ok_or("participant is missing championId")?;
    let stats = raw.get("stats").ok_or("participant is missing stats")?;

    Ok(SafeParticipant {
        slot: random_slot(),
        team: team as u16,
        champion_slug: catalog.champion(champion_id),
        augment_slugs: participant_augments(raw, catalog),
        item_ids: (0..=6)
            .map(|index| i64_field(stats, &format!("item{index}")))
            .filter(|item| *item > 0)
            .map(|item| item.to_string())
            .collect(),
        won: stats
            .get("win")
            .and_then(serde_json::Value::as_bool)
            .unwrap_or(false),
        spell_ids: spell_ids(raw),
        stats: SafeStats {
            kills: u64_field(stats, "kills"),
            deaths: u64_field(stats, "deaths"),
            assists: u64_field(stats, "assists"),
            damage_to_champions: u64_field(stats, "totalDamageDealtToChampions"),
            damage_taken: optional_u64(stats, "totalDamageTaken"),
            damage_self_mitigated: optional_u64(stats, "damageSelfMitigated"),
            heals_on_teammates: optional_u64(stats, "totalHealsOnTeammates"),
            damage_shielded_on_teammates: optional_u64(stats, "totalDamageShieldedOnTeammates"),
            time_ccing_others: optional_u64(stats, "timeCCingOthers"),
            gold_earned: optional_u64(stats, "goldEarned"),
            champ_level: optional_u64(stats, "champLevel").filter(|level| *level > 0),
            largest_critical_strike: optional_u64(stats, "largestCriticalStrike"),
            double_kills: optional_u64(stats, "doubleKills"),
            triple_kills: optional_u64(stats, "tripleKills"),
            quadra_kills: optional_u64(stats, "quadraKills"),
            penta_kills: optional_u64(stats, "pentaKills"),
            physical_damage_to_champions: optional_u64(stats, "physicalDamageDealtToChampions"),
            magic_damage_to_champions: optional_u64(stats, "magicDamageDealtToChampions"),
            true_damage_to_champions: optional_u64(stats, "trueDamageDealtToChampions"),
        },
    })
}

/// The participant's `spell1Id` and `spell2Id`, when both are positive
/// whole numbers.
fn spell_ids(raw: &serde_json::Value) -> Option<[u64; 2]> {
    let spell = |field: &str| optional_u64(raw, field).filter(|id| (1..=100_000).contains(id));
    Some([spell("spell1Id")?, spell("spell2Id")?])
}

pub(crate) fn value_as_string(value: &serde_json::Value) -> Option<String> {
    value
        .as_str()
        .map(str::to_string)
        .or_else(|| value.as_u64().map(|number| number.to_string()))
}

/// The client's build string ("16.21.712.1234") as the year-based patch the
/// site, ARAMKit and the TW crawler use ("26.21"): the client's major number
/// runs ten behind. A major already on the year scale is kept.
pub fn patch_from_version(version: &str) -> Option<String> {
    let mut parts = version.split('.');
    let major = parts.next()?.parse::<u32>().ok()?;
    let minor = parts.next()?.parse::<u32>().ok()?;
    let major = if major < 20 { major + 10 } else { major };
    Some(format!("{major}.{minor}"))
}

fn i64_field(value: &serde_json::Value, field: &str) -> i64 {
    value
        .get(field)
        .and_then(serde_json::Value::as_i64)
        .unwrap_or(0)
}

fn u64_field(value: &serde_json::Value, field: &str) -> u64 {
    value
        .get(field)
        .and_then(serde_json::Value::as_u64)
        .unwrap_or(0)
}

/// A whole number the game page may or may not carry.
fn optional_u64(value: &serde_json::Value, field: &str) -> Option<u64> {
    value.get(field).and_then(serde_json::Value::as_u64)
}

fn random_slot() -> String {
    use rand::Rng;

    const ALPHABET: &[u8] = b"abcdefghijkmnopqrstuvwxyz";
    let mut rng = rand::thread_rng();
    (0..16)
        .map(|_| ALPHABET[rng.gen_range(0..ALPHABET.len())] as char)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{json, Value};

    /// A Mayhem game in the shape `/lol-match-history/v1/games/{id}` answers
    /// (championId, stats.playerAugment1..6, participantIdentities[].player).
    fn mayhem_match() -> Value {
        serde_json::from_str(include_str!("../fixtures/lcu_match_mayhem.json")).unwrap()
    }

    fn catalog() -> MatchCatalog {
        MatchCatalog {
            champions: HashMap::from([(4, "twistedfate".to_string()), (17, "teemo".to_string())]),
            augments: HashMap::from([
                (1353, "tank-engine".to_string()),
                (1152, "quest-steel-your-heart".to_string()),
                (1181, "heavy-hitter".to_string()),
                (1336, "upgrade-infinity-edge".to_string()),
            ]),
        }
    }

    #[test]
    fn sanitizer_outputs_only_safe_match_export_fields() {
        let safe =
            sanitize_match(&mayhem_match(), &catalog(), MatchSource::OwnedHistory, None).unwrap();
        let serialized = serde_json::to_value(safe).unwrap();

        assert_eq!(
            serialized
                .as_object()
                .unwrap()
                .keys()
                .cloned()
                .collect::<Vec<_>>(),
            vec![
                "collectedAt",
                "durationSeconds",
                "gameHash",
                "participants",
                "patch",
                "platformId",
                "queueId",
                "schemaVersion",
                "source",
            ]
        );
        // The server code is the only identifying value allowed out: the
        // player's tag line (also "TW2" in the fixture) must not leak.
        assert_eq!(serialized["platformId"], "TW2");
        let mut without_platform = serialized.clone();
        without_platform
            .as_object_mut()
            .unwrap()
            .remove("platformId");
        let text = without_platform.to_string();
        for forbidden in [
            "participantId",
            "participantIdentities",
            "puuid",
            "summonerName",
            "gameName",
            "Forbidden",
            "TW2",
            "991240001",
        ] {
            assert!(
                !text.contains(forbidden),
                "found forbidden field/value: {forbidden}"
            );
        }

        assert_eq!(serialized["participants"].as_array().unwrap().len(), 10);
        assert_eq!(
            serialized["participants"][0],
            json!({
                "slot": serialized["participants"][0]["slot"],
                "team": 100,
                "championSlug": "twistedfate",
                "augmentSlugs": [
                    "tank-engine",
                    "quest-steel-your-heart",
                    "heavy-hitter",
                    "upgrade-infinity-edge"
                ],
                "itemIds": ["3071", "3111", "6655", "3020", "3340"],
                "won": true,
                "spellIds": [32, 4],
                "stats": {
                    "kills": 6,
                    "deaths": 9,
                    "assists": 13,
                    "damageToChampions": 21111,
                    "goldEarned": 15000
                }
            })
        );
    }

    #[test]
    fn server_code_is_left_out_when_missing_or_not_a_short_code() {
        for bad in [json!(null), json!("TW2 Garena"), json!("x"), json!(7), json!("")] {
            let mut raw = mayhem_match();
            // This case verifies that malformed/missing IDs stay absent when
            // there is no participant-level fallback available.
            raw.as_object_mut().unwrap().remove("participantIdentities");
            raw["platformId"] = bad.clone();
            let safe = sanitize_match(&raw, &catalog(), MatchSource::OwnedHistory, None).unwrap();
            assert_eq!(safe.platform_id, None, "kept {bad}");
            let serialized = serde_json::to_value(safe).unwrap();
            assert!(serialized.get("platformId").is_none());
        }
        let mut raw = mayhem_match();
        raw["platformId"] = json!("na1");
        let safe = sanitize_match(&raw, &catalog(), MatchSource::OwnedHistory, None).unwrap();
        assert_eq!(safe.platform_id.as_deref(), Some("NA1"));
    }

    #[test]
    fn summoner_spells_are_copied_only_as_a_pair_of_positive_ids() {
        let safe =
            sanitize_match(&mayhem_match(), &catalog(), MatchSource::OwnedHistory, None).unwrap();
        assert_eq!(safe.participants[0].spell_ids, Some([32, 4]));
        for bad in [json!(null), json!(0), json!(-4), json!("4"), json!(1.5)] {
            let mut raw = mayhem_match();
            raw["participants"][0]["spell2Id"] = bad.clone();
            let safe = sanitize_match(&raw, &catalog(), MatchSource::OwnedHistory, None).unwrap();
            assert_eq!(safe.participants[0].spell_ids, None, "kept {bad}");
            let serialized = serde_json::to_value(&safe.participants[0]).unwrap();
            assert!(serialized.get("spellIds").is_none());
        }
    }

    #[test]
    fn play_style_numbers_are_copied_when_the_game_page_has_them() {
        let mut raw = mayhem_match();
        let stats = &mut raw["participants"][1]["stats"];
        stats["totalDamageTaken"] = json!(31000);
        stats["damageSelfMitigated"] = json!(22000);
        stats["totalHealsOnTeammates"] = json!(9000);
        stats["totalDamageShieldedOnTeammates"] = json!(4000);
        stats["timeCCingOthers"] = json!(41);
        stats["goldEarned"] = json!(15500);
        stats["champLevel"] = json!(18);
        stats["largestCriticalStrike"] = json!(4794);
        // Key names as the Mini's TW client returned them for game 465923362
        // (16.23, read 2026-11-30).
        stats["doubleKills"] = json!(4);
        stats["tripleKills"] = json!(1);
        stats["quadraKills"] = json!(0);
        stats["pentaKills"] = json!(0);
        stats["physicalDamageDealtToChampions"] = json!(3027);
        stats["magicDamageDealtToChampions"] = json!(47284);
        stats["trueDamageDealtToChampions"] = json!(0);
        let safe = sanitize_match(&raw, &catalog(), MatchSource::Snowball, None).unwrap();
        let row = serde_json::to_value(&safe.participants[1].stats).unwrap();
        assert_eq!(
            row,
            json!({
                "kills": row["kills"],
                "deaths": row["deaths"],
                "assists": row["assists"],
                "damageToChampions": row["damageToChampions"],
                "damageTaken": 31000,
                "damageSelfMitigated": 22000,
                "healsOnTeammates": 9000,
                "damageShieldedOnTeammates": 4000,
                "timeCcingOthers": 41,
                "goldEarned": 15500,
                "champLevel": 18,
                "largestCriticalStrike": 4794,
                "doubleKills": 4,
                "tripleKills": 1,
                "quadraKills": 0,
                "pentaKills": 0,
                "physicalDamageToChampions": 3027,
                "magicDamageToChampions": 47284,
                "trueDamageToChampions": 0
            })
        );
        // A row without them sends none: no invented zeros.
        let bare = serde_json::to_value(&safe.participants[2].stats).unwrap();
        assert!(bare.get("damageTaken").is_none());
        assert!(bare.get("champLevel").is_none());
        assert!(bare.get("largestCriticalStrike").is_none());
        assert!(bare.get("pentaKills").is_none());
        assert!(bare.get("magicDamageToChampions").is_none());
    }

    #[test]
    fn ids_this_build_does_not_know_are_kept_under_a_placeholder() {
        let safe =
            sanitize_match(&mayhem_match(), &catalog(), MatchSource::OwnedHistory, None).unwrap();

        // Yasuo (157) is not in the test catalog, nor roster id 99999.
        assert_eq!(safe.participants[2].champion_slug, "champion-157");
        assert!(safe.participants[9]
            .augment_slugs
            .contains(&"roster-99999".to_string()));
        // An empty slot (0) is no augment.
        assert_eq!(safe.participants[1].augment_slugs.len(), 3);
    }

    #[test]
    fn the_client_patch_is_exported_on_the_year_scale() {
        let safe =
            sanitize_match(&mayhem_match(), &catalog(), MatchSource::OwnedHistory, None).unwrap();

        assert_eq!(safe.patch, "26.21");
        assert_eq!(patch_from_version("16.22.1.2").as_deref(), Some("26.22"));
        assert_eq!(patch_from_version("26.22.1.2").as_deref(), Some("26.22"));
        assert_eq!(patch_from_version("garbage"), None);
    }

    #[test]
    fn the_hash_is_the_crawlers_digest_of_the_game_id() {
        let safe =
            sanitize_match(&mayhem_match(), &catalog(), MatchSource::OwnedHistory, None).unwrap();

        assert_eq!(safe.game_hash, game_hash("991240001"));
        assert_eq!(safe.game_hash.len(), 64);
    }

    #[test]
    fn participant_slots_are_random_per_match() {
        let first =
            sanitize_match(&mayhem_match(), &catalog(), MatchSource::OwnedHistory, None).unwrap();
        let mut next_match = mayhem_match();
        next_match["gameId"] = json!(991240002);
        let second =
            sanitize_match(&next_match, &catalog(), MatchSource::OwnedHistory, None).unwrap();

        assert_ne!(first.participants[0].slot, second.participants[0].slot);
        assert!(!first.participants[0].slot.contains('1'));
        assert!(!second.participants[0].slot.contains('1'));
    }

    #[test]
    fn a_game_on_the_other_mayhem_queue_exports_under_the_canonical_id() {
        let mut raw = mayhem_match();
        raw["queueId"] = json!(3270);

        let export = sanitize_match(&raw, &catalog(), MatchSource::OwnedHistory, None).unwrap();

        assert_eq!(export.queue_id, 2400);
    }

    #[test]
    fn a_row_without_a_queue_id_is_mayhem_by_its_game_mode() {
        let mut raw = mayhem_match();
        raw.as_object_mut().unwrap().remove("queueId");
        assert!(is_mayhem_game(&raw));

        raw["gameMode"] = json!("ARAM");
        assert!(!is_mayhem_game(&raw));
    }

    #[test]
    fn rejects_non_mayhem_queue() {
        let raw: Value =
            serde_json::from_str(include_str!("../fixtures/lcu_match_non_mayhem.json")).unwrap();

        assert!(sanitize_match(&raw, &catalog(), MatchSource::OwnedHistory, None).is_err());
    }

    #[test]
    fn rejects_a_game_that_is_not_five_against_five() {
        let mut short = mayhem_match();
        short["participants"].as_array_mut().unwrap().pop();
        assert!(sanitize_match(&short, &catalog(), MatchSource::OwnedHistory, None).is_err());

        let mut one_side = mayhem_match();
        for participant in one_side["participants"].as_array_mut().unwrap() {
            participant["teamId"] = json!(100);
        }
        assert!(sanitize_match(&one_side, &catalog(), MatchSource::OwnedHistory, None).is_err());

        let mut remake = mayhem_match();
        remake["gameDuration"] = json!(0);
        assert!(sanitize_match(&remake, &catalog(), MatchSource::OwnedHistory, None).is_err());
    }

    #[test]
    fn accepts_regional_positive_queue_ids_with_kiwi_game_mode() {
        let mut raw = mayhem_match();
        raw["queueId"] = json!(3299);
        raw["gameMode"] = json!("KIWI");
        assert!(is_mayhem_game(&raw));

        let export = sanitize_match(&raw, &catalog(), MatchSource::OwnedHistory, None).unwrap();
        assert_eq!(export.queue_id, 2400);
    }

    #[test]
    fn sanitizes_tencent_hn10_kiwi_match_and_platform_codes() {
        assert_eq!(platform_code("TENCENT_HN10").as_deref(), Some("HN10"));
        assert_eq!(platform_code("NJ100").as_deref(), Some("NJ100"));
        assert_eq!(platform_code("SG2").as_deref(), Some("SG2"));
        assert_eq!(platform_code("ME1").as_deref(), Some("ME1"));

        let mut raw = mayhem_match();
        raw["gameId"] = json!(8786879262u64);
        raw["queueId"] = json!(2400);
        raw["gameMode"] = json!("KIWI");
        raw["gameVersion"] = json!("16.23.776.5552");
        raw["platformId"] = json!("HN10");

        let export = sanitize_match(&raw, &catalog(), MatchSource::OwnedHistory, None).unwrap();
        assert_eq!(export.patch, "26.23");
        assert_eq!(export.queue_id, 2400);
        assert_eq!(export.platform_id.as_deref(), Some("HN10"));

        // Falls back to participantIdentities[].player.platformId when top-level is absent.
        raw.as_object_mut().unwrap().remove("platformId");
        raw["participantIdentities"][0]["player"]["platformId"] = json!("TENCENT_HN10");
        let fallback_export =
            sanitize_match(&raw, &catalog(), MatchSource::OwnedHistory, None).unwrap();
        assert_eq!(fallback_export.platform_id.as_deref(), Some("HN10"));
    }
}
