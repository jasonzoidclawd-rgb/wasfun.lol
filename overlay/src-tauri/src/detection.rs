//! Automatic ARAM Mayhem game detection.
//!
//! A background task polls the League client every two seconds through the
//! same file-only discovery and read-only gameflow client the rest of the
//! overlay uses (`lcu.rs`). It never lists processes, reads another process'
//! memory, injects into the client or sends anything to it: it reads
//! `/lol-gameflow/v1/session` and nothing else. (The overlay's one write to the
//! client, the item sets in `item_sets.rs`, is a separate, user-switchable
//! step the frontend asks for in Mayhem champion select.)

use crate::lcu::{self, NormalizedGameflowPhase};
use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

/// The queue ids ARAM Mayhem runs under. Riot's list has 2400; a Taiwan client
/// ran a Mayhem game (augment picks on screen) as 3270 on 2026-10-28, patch
/// 26.21. `collector.rs` and `sanitize.rs` accept the same set.
pub const ARAM_MAYHEM_QUEUE_IDS: [i64; 2] = [2400, 3270];
/// What the client's own queue record calls Mayhem, so a queue id nobody has
/// listed yet is still recognised: `queue.type` in the gameflow session, and
/// the `KIWI` game mode the match history and Live Client API use. (`ARAM`
/// alone is no signal: plain ARAM has it too.)
const ARAM_MAYHEM_QUEUE_TYPE: &str = "ARAM_MAYHEM";
const ARAM_MAYHEM_GAME_MODE: &str = "KIWI";
pub const POLL_INTERVAL: Duration = Duration::from_secs(2);
pub const GAME_DETECTION_EVENT: &str = "game-detection";
pub const DETECTED_MAYHEM_GAME_EVENT: &str = "mayhem-game-detected";

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct GameDetection {
    pub client_found: bool,
    pub phase: NormalizedGameflowPhase,
    pub queue_id: Option<i64>,
    /// The queue record's `type` and `gameMode`, for the diagnostics panel.
    pub queue_type: Option<String>,
    pub queue_mode: Option<String>,
    pub is_mayhem: bool,
    pub game_id: Option<String>,
}

impl Default for GameDetection {
    fn default() -> Self {
        Self {
            client_found: false,
            phase: NormalizedGameflowPhase::None,
            queue_id: None,
            queue_type: None,
            queue_mode: None,
            is_mayhem: false,
            game_id: None,
        }
    }
}

impl GameDetection {
    /// The client was reached but the session request failed or came back
    /// empty: the client is known to run, nothing else is.
    pub fn client_without_session() -> Self {
        Self {
            client_found: true,
            ..Self::default()
        }
    }
}

pub fn is_mayhem_queue(queue_id: i64) -> bool {
    ARAM_MAYHEM_QUEUE_IDS.contains(&queue_id)
}

/// Derives the detection from a `/lol-gameflow/v1/session` document.
pub fn detection_from_session(session: &serde_json::Value) -> GameDetection {
    let raw_phase = session.get("phase").and_then(serde_json::Value::as_str);
    let phase = lcu::normalize_gameflow_phase(raw_phase).phase;
    let queue_id = session
        .pointer("/gameData/queue/id")
        .and_then(serde_json::Value::as_i64)
        .filter(|id| *id >= 0);
    let queue_text = |field: &str| {
        session
            .pointer(&format!("/gameData/queue/{field}"))
            .and_then(serde_json::Value::as_str)
            .filter(|text| !text.is_empty())
            .map(str::to_string)
    };
    let queue_type = queue_text("type");
    let queue_mode = queue_text("gameMode");
    let game_id = session
        .pointer("/gameData/gameId")
        .and_then(|value| {
            value
                .as_str()
                .map(str::to_string)
                .or_else(|| value.as_u64().map(|number| number.to_string()))
        })
        .filter(|id| !id.is_empty() && id != "0");

    GameDetection {
        client_found: true,
        phase,
        is_mayhem: queue_id.is_some_and(is_mayhem_queue)
            || queue_type.as_deref() == Some(ARAM_MAYHEM_QUEUE_TYPE)
            || queue_mode.as_deref() == Some(ARAM_MAYHEM_GAME_MODE),
        queue_id,
        queue_type,
        queue_mode,
        game_id,
    }
}

fn is_active_game_phase(phase: NormalizedGameflowPhase) -> bool {
    matches!(
        phase,
        NormalizedGameflowPhase::ChampSelect
            | NormalizedGameflowPhase::GameStart
            | NormalizedGameflowPhase::InProgress
    )
}

/// True when `next` is a Mayhem game entering ChampSelect, GameStart or
/// InProgress from a state that was not already an active Mayhem game.
pub fn is_mayhem_game_transition(previous: &GameDetection, next: &GameDetection) -> bool {
    if !next.is_mayhem || !is_active_game_phase(next.phase) {
        return false;
    }
    !(previous.is_mayhem && is_active_game_phase(previous.phase))
}

#[derive(Default)]
pub struct DetectionState {
    latest: Mutex<GameDetection>,
}

impl DetectionState {
    pub fn latest(&self) -> GameDetection {
        self.latest
            .lock()
            .map(|guard| guard.clone())
            .unwrap_or_default()
    }

    /// Stores `next`; returns `Some(previous)` only when the value changed.
    pub fn replace(&self, next: GameDetection) -> Option<GameDetection> {
        let mut guard = self.latest.lock().ok()?;
        if *guard == next {
            return None;
        }
        Some(std::mem::replace(&mut *guard, next))
    }
}

async fn observe_once() -> GameDetection {
    let Some(credentials) = lcu::discover_lcu_credentials() else {
        lcu::clear_client_region_cache();
        return GameDetection::default();
    };
    match lcu::get_allowed_lcu_json(&credentials, "/lol-gameflow/v1/session").await {
        Ok(session) => {
            let _ = lcu::read_client_region_locale(&credentials).await;
            detection_from_session(&session)
        }
        Err(_) => GameDetection::client_without_session(),
    }
}

/// Applies a fresh observation: updates the state and emits the events the
/// change calls for. Returns the events emitted, for tests and logging.
pub fn apply_observation(state: &DetectionState, next: GameDetection) -> Vec<&'static str> {
    let Some(previous) = state.replace(next.clone()) else {
        return Vec::new();
    };
    let mut events = vec![GAME_DETECTION_EVENT];
    if is_mayhem_game_transition(&previous, &next) {
        events.push(DETECTED_MAYHEM_GAME_EVENT);
    }
    events
}

pub fn start_detection_loop(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        loop {
            if !crate::version_gate::allowed() {
                tokio::time::sleep(POLL_INTERVAL).await;
                continue;
            }
            let next = observe_once().await;
            let payload = next.clone();
            crate::visibility::sync_shortcut(&app, crate::visibility::key_wanted(&next));
            let events = {
                let state = app.state::<DetectionState>();
                apply_observation(&state, next)
            };
            for event in events {
                if event == DETECTED_MAYHEM_GAME_EVENT {
                    // The client's language may have changed since the overlay started.
                    std::thread::spawn(crate::ocr::warm_up);
                }
                let _ = app.emit(event, payload.clone());
            }
            tokio::time::sleep(POLL_INTERVAL).await;
        }
    });
}

#[tauri::command]
pub fn get_game_detection(state: tauri::State<'_, DetectionState>) -> GameDetection {
    state.latest()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mayhem_session() -> serde_json::Value {
        serde_json::from_str(include_str!("../fixtures/lcu_gameflow_session_mayhem.json"))
            .unwrap()
    }

    #[test]
    fn derives_detection_from_a_mayhem_session() {
        let detection = detection_from_session(&mayhem_session());

        assert_eq!(
            detection,
            GameDetection {
                client_found: true,
                phase: NormalizedGameflowPhase::ChampSelect,
                queue_id: Some(2400),
                queue_type: Some("ARAM_MAYHEM".to_string()),
                queue_mode: Some("ARAM".to_string()),
                is_mayhem: true,
                game_id: Some("991240002".to_string()),
            }
        );
    }

    #[test]
    fn other_queues_are_not_mayhem() {
        let mut session = mayhem_session();
        session["gameData"]["queue"] = serde_json::json!({
            "id": 450, "name": "ARAM", "gameMode": "ARAM", "mapId": 12, "type": "ARAM_UNRANKED_5x5"
        });
        session["phase"] = serde_json::json!("InProgress");

        let detection = detection_from_session(&session);

        assert_eq!(detection.queue_id, Some(450));
        assert!(!detection.is_mayhem);
        assert_eq!(detection.phase, NormalizedGameflowPhase::InProgress);
    }

    #[test]
    fn every_known_mayhem_queue_id_is_mayhem() {
        for id in ARAM_MAYHEM_QUEUE_IDS {
            let mut session = mayhem_session();
            session["gameData"]["queue"]["id"] = serde_json::json!(id);
            session["phase"] = serde_json::json!("InProgress");

            let detection = detection_from_session(&session);

            assert!(detection.is_mayhem, "queue {id}");
            assert_eq!(detection.queue_id, Some(id));
        }
        assert!(!is_mayhem_queue(450));
    }

    #[test]
    fn a_queue_id_nobody_listed_is_still_mayhem_by_its_type_or_mode() {
        let mut session = mayhem_session();
        session["gameData"]["queue"]["id"] = serde_json::json!(9999);
        assert!(detection_from_session(&session).is_mayhem, "type ARAM_MAYHEM");

        session["gameData"]["queue"] = serde_json::json!({ "id": 9999, "gameMode": "KIWI" });
        let detection = detection_from_session(&session);
        assert!(detection.is_mayhem, "game mode KIWI");
        assert_eq!(detection.queue_mode.as_deref(), Some("KIWI"));
        assert_eq!(detection.queue_type, None);

        // Plain ARAM shares the game mode "ARAM", which says nothing.
        session["gameData"]["queue"] = serde_json::json!({ "id": 9999, "gameMode": "ARAM" });
        assert!(!detection_from_session(&session).is_mayhem);
    }

    #[test]
    fn idle_client_has_no_queue_or_game() {
        let session = serde_json::json!({
            "phase": "None",
            "gameData": { "gameId": 0, "queue": { "id": -1 } }
        });

        let detection = detection_from_session(&session);

        assert_eq!(
            detection,
            GameDetection {
                client_found: true,
                ..GameDetection::default()
            }
        );
    }

    #[test]
    fn serializes_with_snake_case_field_names() {
        let json = serde_json::to_value(detection_from_session(&mayhem_session())).unwrap();
        let keys: Vec<&String> = json.as_object().unwrap().keys().collect();

        assert_eq!(
            keys,
            ["client_found", "game_id", "is_mayhem", "phase", "queue_id", "queue_mode", "queue_type"]
                .iter()
                .collect::<Vec<_>>()
        );
        assert_eq!(json["is_mayhem"], true);
        assert_eq!(json["queue_id"], 2400);
        assert_eq!(json["game_id"], "991240002");
    }

    #[test]
    fn closed_client_is_the_default() {
        let closed = GameDetection::default();
        assert!(!closed.client_found);
        assert_eq!(closed.phase, NormalizedGameflowPhase::None);
        assert_eq!(closed.queue_id, None);
        assert!(!closed.is_mayhem);
        assert_eq!(closed.game_id, None);
    }

    #[test]
    fn emits_only_on_change_and_mayhem_event_on_transition() {
        let state = DetectionState::default();
        let closed = GameDetection::default();
        assert!(apply_observation(&state, closed.clone()).is_empty());

        let lobby = GameDetection {
            client_found: true,
            phase: NormalizedGameflowPhase::Lobby,
            queue_id: Some(2400),
            is_mayhem: true,
            ..GameDetection::default()
        };
        assert_eq!(apply_observation(&state, lobby.clone()), vec![GAME_DETECTION_EVENT]);
        assert!(apply_observation(&state, lobby.clone()).is_empty());

        let champ_select = detection_from_session(&mayhem_session());
        assert_eq!(
            apply_observation(&state, champ_select.clone()),
            vec![GAME_DETECTION_EVENT, DETECTED_MAYHEM_GAME_EVENT]
        );

        let in_progress = GameDetection {
            phase: NormalizedGameflowPhase::InProgress,
            ..champ_select.clone()
        };
        assert_eq!(apply_observation(&state, in_progress), vec![GAME_DETECTION_EVENT]);

        assert_eq!(apply_observation(&state, closed), vec![GAME_DETECTION_EVENT]);
        assert_eq!(state.latest(), GameDetection::default());
    }

    #[test]
    fn non_mayhem_games_never_emit_the_mayhem_event() {
        let previous = GameDetection::default();
        let aram = GameDetection {
            client_found: true,
            phase: NormalizedGameflowPhase::InProgress,
            queue_id: Some(450),
            game_id: Some("1".to_string()),
            ..GameDetection::default()
        };
        assert!(!is_mayhem_game_transition(&previous, &aram));
    }
}
