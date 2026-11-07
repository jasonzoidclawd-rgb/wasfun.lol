//! The champion select view in ARAM Mayhem: the player's champion, the
//! champions on the bench they can swap to, and the player's own team.
//!
//! It reads `/lol-champ-select/v1/session`, the read-only path the overlay
//! already uses (`lcu.rs` allowlist), and keeps only champion ids from the
//! player's own side: `myTeam` and `benchChampions`. Nothing is written to the
//! client, and the other team (`theirTeam`) is never read. What the panel shows
//! is what the client itself shows in champion select. The command that asks
//! the client is `item_sets_lcu::get_champ_select_view`.

use serde::Serialize;
use serde_json::Value;

/// Riot's champion keys, as the client reports them.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChampSelectView {
    /// The player's champion; `None` until one is assigned.
    pub own: Option<u32>,
    /// Every champion on the player's team that has been assigned, the player's own included.
    pub team: Vec<u32>,
    /// The champions the player can swap to from the bench.
    pub bench: Vec<u32>,
    /// The names of the build sets this overlay put into the shop's 建議 tab
    /// for `own` in this champion select (`item_sets_lcu::shop_sets_for`), so
    /// the panel can tell the player where to find them. Empty until written.
    pub shop_sets: Vec<String>,
}

fn champion_id(value: &Value) -> Option<u32> {
    value
        .as_u64()
        .and_then(|id| u32::try_from(id).ok())
        .filter(|id| *id > 0)
}

/// The view from a `/lol-champ-select/v1/session` document. Unassigned (0)
/// champions are left out, and a champion is listed once.
pub fn view_from_session(session: &Value) -> ChampSelectView {
    let local_cell = session.get("localPlayerCellId").and_then(Value::as_i64);
    let mut own = None;
    let mut team = Vec::new();
    for player in session
        .get("myTeam")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
    {
        let Some(id) = player.get("championId").and_then(champion_id) else {
            continue;
        };
        if local_cell.is_some() && player.get("cellId").and_then(Value::as_i64) == local_cell {
            own = Some(id);
        }
        if !team.contains(&id) {
            team.push(id);
        }
    }

    // Clients report the bench as objects (`benchChampions`) or, older, as bare ids.
    let mut bench = Vec::new();
    let listed = session
        .get("benchChampions")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|entry| entry.get("championId").and_then(champion_id));
    let legacy = session
        .get("benchChampionIds")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(champion_id);
    for id in listed.chain(legacy) {
        if !bench.contains(&id) {
            bench.push(id);
        }
    }

    ChampSelectView { own, team, bench, shop_sets: Vec::new() }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn reads_the_player_the_team_and_the_bench() {
        let session = json!({
            "localPlayerCellId": 2,
            "myTeam": [
                { "cellId": 0, "championId": 11 },
                { "cellId": 1, "championId": 22 },
                { "cellId": 2, "championId": 901 },
                { "cellId": 3, "championId": 4 },
                { "cellId": 4, "championId": 0 },
            ],
            "benchChampions": [{ "championId": 50 }, { "championId": 51 }],
            "theirTeam": [{ "cellId": 5, "championId": 99 }],
        });
        assert_eq!(
            view_from_session(&session),
            ChampSelectView {
                own: Some(901),
                team: vec![11, 22, 901, 4],
                bench: vec![50, 51],
                shop_sets: vec![],
            }
        );
    }

    #[test]
    fn never_reads_the_other_team() {
        let session = json!({
            "localPlayerCellId": 0,
            "myTeam": [{ "cellId": 0, "championId": 1 }],
            "theirTeam": [{ "cellId": 5, "championId": 99 }],
        });
        let view = view_from_session(&session);
        assert!(!view.team.contains(&99));
        assert!(!view.bench.contains(&99));
    }

    #[test]
    fn an_unassigned_player_has_no_champion_yet() {
        let session = json!({
            "localPlayerCellId": 2,
            "myTeam": [{ "cellId": 2, "championId": 0, "championPickIntent": 5 }],
        });
        assert_eq!(view_from_session(&session), ChampSelectView::default());
    }

    #[test]
    fn takes_the_older_bench_list_and_never_repeats_a_champion() {
        let session = json!({
            "myTeam": [{ "cellId": 0, "championId": 7 }, { "cellId": 1, "championId": 7 }],
            "benchChampionIds": [3, 4, 3],
        });
        let view = view_from_session(&session);
        // No local cell in the session: the team is still listed, no one is "own".
        assert_eq!(view.own, None);
        assert_eq!(view.team, vec![7]);
        assert_eq!(view.bench, vec![3, 4]);
    }

    #[test]
    fn copes_with_an_empty_or_odd_session() {
        assert_eq!(view_from_session(&json!({})), ChampSelectView::default());
        assert_eq!(
            view_from_session(&json!({ "myTeam": "no", "benchChampions": [{ "championId": "x" }, 5, null] })),
            ChampSelectView::default()
        );
    }

    #[test]
    fn serializes_for_the_frontend() {
        let json = serde_json::to_value(ChampSelectView {
            own: Some(1),
            team: vec![1, 2],
            bench: vec![3],
            shop_sets: vec!["Crit".to_string()],
        })
        .unwrap();
        assert_eq!(json, json!({ "own": 1, "team": [1, 2], "bench": [3], "shopSets": ["Crit"] }));
    }
}
