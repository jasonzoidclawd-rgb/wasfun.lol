//! Opt-in match sharing: after a game, the player's own recent ARAM: Mayhem
//! games are read from the League client's match history, reduced to the
//! de-identified `SafeMatchExport` (sanitize.rs) and uploaded to wasfun.lol.
//!
//! - Off until the player says yes (tray switch or the one-time ask after a
//!   game); `CONSENT_VERSION` re-asks when what is sent changes.
//! - Reads only the signed-in player's own history and those games' details,
//!   with GETs (`CLIENT_READS`), and never while a game or champion select runs.
//!   It never reads other players' histories.
//! - Each augment screen the overlay read in the game rides along as a
//!   contributor round: the cards on offer, rerolls, and the card taken.
//! - At most `DAILY_EXPORT_LIMIT` games a day; a game is sent once.

use std::collections::{HashMap, HashSet, VecDeque};
use std::path::PathBuf;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Mutex,
};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State};

use crate::lcu::{discover_lcu_credentials, normalize_gameflow_phase, LeagueClientCredentials};
use crate::sanitize::{
    game_hash, is_mayhem_game, participant_augments, sanitize_match, ContributorRound,
    MatchCatalog, MatchSource, SafeMatchExport,
};
use crate::upload_queue::UploadQueue;

/// Nobody plays more Mayhem games than this in a day; more is a broken client
/// or an abuse of the upload.
pub const DAILY_EXPORT_LIMIT: u16 = 40;
/// Bump when the export gains a field, so players are asked again.
pub const CONSENT_VERSION: u8 = 1;
/// How often the collector looks at the client while it is allowed to.
pub const TICK_INTERVAL: Duration = Duration::from_secs(60);
/// Games read per tick, so a first look at 20 games spreads over minutes.
const GAMES_PER_TICK: usize = 3;
/// Game hashes remembered as sent; the client keeps about the last 20 games.
const SENT_GAMES_KEPT: usize = 200;
/// Augment screens a game can hold (four picks plus Headliner extras).
pub const MAX_SCREENS: u8 = 6;
/// Screens recorded per pick: the first one plus rerolls.
const MAX_SCREENS_PER_PICK: usize = 8;
/// Recorded screens older than this belong to no game the history will show.
const SCREEN_RETENTION_MS: i64 = 3 * 3600 * 1000;

pub const UPLOAD_ENDPOINT: &str = "https://wasfun.lol/api/telemetry/upload";
pub const REGISTER_ENDPOINT: &str = "https://wasfun.lol/api/device/register";

/// Every client path the collector reads, all with GET. Pinned by a test.
pub const CLIENT_READS: [&str; 4] = [
    "/lol-gameflow/v1/gameflow-phase",
    "/lol-summoner/v1/current-summoner",
    "/lol-match-history/v1/products/lol/{puuid}/matches?begIndex=0&endIndex=20",
    "/lol-match-history/v1/games/{gameId}",
];

#[derive(Clone, Debug, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", default)]
struct CollectorSettings {
    consent: Option<bool>,
    consent_version: u8,
    paused: bool,
    /// The one-time ask after a game was shown (answered or not).
    asked: bool,
    export_date: String,
    exported_today: u16,
    sent_games: VecDeque<String>,
    /// The anonymous upload key wasfun.lol issued this install.
    device_token: Option<String>,
}

impl CollectorSettings {
    fn refresh_day(&mut self) {
        let today = today();
        if self.export_date != today {
            self.export_date = today;
            self.exported_today = 0;
        }
    }

    fn consented(&self) -> bool {
        self.consent == Some(true) && self.consent_version == CONSENT_VERSION
    }

    fn active(&self) -> bool {
        self.consented() && !self.paused
    }

    fn remember_sent(&mut self, hash: String) {
        self.sent_games.push_back(hash);
        while self.sent_games.len() > SENT_GAMES_KEPT {
            self.sent_games.pop_front();
        }
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CollectorStatus {
    consent: &'static str,
    paused: bool,
    exported_today: u16,
    daily_limit: u16,
    queued_batches: usize,
    last_error: Option<String>,
}

/// One augment screen as the overlay read it: cards left to right, `None` for
/// a card that matched no augment.
type Offer = Vec<Option<String>>;

#[derive(Clone, Debug)]
struct RecordedPick {
    screen: u8,
    /// Every confirmed offer of this pick, oldest first; a reroll adds one.
    offers: Vec<Offer>,
    ocr_confidence: f64,
    first_seen_epoch_ms: i64,
}

#[derive(Default)]
struct CollectorRuntime {
    puuid: Option<String>,
    picks: Vec<RecordedPick>,
    /// Games from the history still to read, newest first.
    pending: VecDeque<String>,
    /// The last phase blocked collection (a game was on).
    was_in_game: bool,
}

pub struct CollectorState {
    settings_path: PathBuf,
    settings: Mutex<CollectorSettings>,
    catalog: Mutex<Option<MatchCatalog>>,
    runtime: tokio::sync::Mutex<CollectorRuntime>,
    queue: UploadQueue,
    ask_due: AtomicBool,
    last_error: Mutex<Option<String>>,
}

impl CollectorState {
    pub fn new(data_directory: PathBuf) -> Result<Self, String> {
        std::fs::create_dir_all(&data_directory).map_err(|error| error.to_string())?;
        let settings_path = data_directory.join("collector-settings.json");
        let settings = std::fs::read(&settings_path)
            .ok()
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or_default();
        let queue = UploadQueue::new(data_directory.join("telemetry-queue"))?;

        Ok(Self {
            settings_path,
            settings: Mutex::new(settings),
            catalog: Mutex::new(None),
            runtime: tokio::sync::Mutex::new(CollectorRuntime::default()),
            queue,
            ask_due: AtomicBool::new(false),
            last_error: Mutex::new(None),
        })
    }

    pub fn status(&self) -> CollectorStatus {
        let settings = self.read(|settings| settings.clone());
        CollectorStatus {
            consent: match (settings.consent, settings.consented()) {
                (Some(true), true) => "accepted",
                (Some(false), _) => "declined",
                _ => "pending",
            },
            paused: settings.paused,
            exported_today: if settings.export_date == today() {
                settings.exported_today
            } else {
                0
            },
            daily_limit: DAILY_EXPORT_LIMIT,
            queued_batches: self.queue.queued_count(),
            last_error: self.last_error.lock().ok().and_then(|error| error.clone()),
        }
    }

    pub fn sharing(&self) -> bool {
        self.read(CollectorSettings::active)
    }

    pub fn consented(&self) -> bool {
        self.read(CollectorSettings::consented)
    }

    pub fn set_paused(&self, paused: bool) -> Result<(), String> {
        self.update(|settings| settings.paused = paused)
    }

    fn read<T>(&self, read: impl FnOnce(&CollectorSettings) -> T) -> T {
        let settings = self
            .settings
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        read(&settings)
    }

    fn update<T>(&self, update: impl FnOnce(&mut CollectorSettings) -> T) -> Result<T, String> {
        let mut settings = self
            .settings
            .lock()
            .map_err(|_| "collector settings mutex poisoned".to_string())?;
        settings.refresh_day();
        let result = update(&mut settings);
        let bytes = serde_json::to_vec(&*settings).map_err(|error| error.to_string())?;
        std::fs::write(&self.settings_path, bytes).map_err(|error| error.to_string())?;
        Ok(result)
    }

    pub fn set_consent(&self, accepted: bool) -> Result<(), String> {
        self.update(|settings| {
            settings.consent = Some(accepted);
            settings.consent_version = CONSENT_VERSION;
            settings.asked = true;
            settings.paused = false;
        })
    }

    /// Takes one of today's exports, or says the day's limit is reached.
    fn reserve_export(&self, hash: &str) -> Result<bool, String> {
        self.update(|settings| {
            if settings.exported_today >= DAILY_EXPORT_LIMIT {
                return false;
            }
            settings.exported_today += 1;
            settings.remember_sent(hash.to_string());
            true
        })
    }

    fn set_error(&self, error: Option<String>) {
        if let Ok(mut last_error) = self.last_error.lock() {
            *last_error = error;
        }
    }

    /// True once, after the first finished Mayhem game, while the player has
    /// never been asked.
    pub fn take_ask(&self) -> bool {
        self.ask_due.swap(false, Ordering::Relaxed)
    }
}

struct LcuClient {
    credentials: LeagueClientCredentials,
    client: reqwest::Client,
}

impl LcuClient {
    fn new(credentials: LeagueClientCredentials) -> Result<Self, String> {
        Ok(Self {
            credentials,
            client: reqwest::Client::builder()
                .danger_accept_invalid_certs(true)
                .timeout(Duration::from_secs(10))
                .build()
                .map_err(|error| error.to_string())?,
        })
    }

    async fn get_json(&self, path: &str) -> Result<serde_json::Value, String> {
        self.client
            .get(format!(
                "https://127.0.0.1:{}{}",
                self.credentials.port, path
            ))
            .basic_auth("riot", Some(&self.credentials.auth_token))
            .send()
            .await
            .map_err(|error| error.to_string())?
            .error_for_status()
            .map_err(|error| error.to_string())?
            .json()
            .await
            .map_err(|error| error.to_string())
    }

    /// Champion select, loading, the game and its end screen all block collection.
    async fn in_game(&self) -> Result<bool, String> {
        let phase = self.get_json(CLIENT_READS[0]).await?;
        Ok(normalize_gameflow_phase(phase.as_str()).blocks_background_collection)
    }

    async fn puuid(&self) -> Result<String, String> {
        self.get_json(CLIENT_READS[1])
            .await?
            .get("puuid")
            .and_then(serde_json::Value::as_str)
            .map(str::to_string)
            .ok_or("current summoner is missing puuid".to_string())
    }

    async fn history(&self, puuid: &str) -> Result<serde_json::Value, String> {
        self.get_json(&CLIENT_READS[2].replace("{puuid}", puuid))
            .await
    }

    async fn game(&self, game_id: &str) -> Result<serde_json::Value, String> {
        self.get_json(&CLIENT_READS[3].replace("{gameId}", game_id))
            .await
    }
}

/// The Mayhem games of a history page, newest first.
pub fn mayhem_game_ids(history: &serde_json::Value) -> Vec<String> {
    history
        .pointer("/games/games")
        .or_else(|| history.get("games"))
        .and_then(serde_json::Value::as_array)
        .into_iter()
        .flatten()
        .filter(|game| is_mayhem_game(game))
        .filter_map(|game| game.get("gameId"))
        .filter_map(|game_id| {
            game_id
                .as_str()
                .map(str::to_string)
                .or_else(|| game_id.as_u64().map(|value| value.to_string()))
        })
        .collect()
}

/// The index in `participants` of the player with this PUUID.
fn participant_index(detail: &serde_json::Value, puuid: &str) -> Option<usize> {
    let participant_id = detail
        .get("participantIdentities")
        .and_then(serde_json::Value::as_array)?
        .iter()
        .find(|identity| {
            identity
                .pointer("/player/puuid")
                .or_else(|| identity.get("puuid"))
                .and_then(serde_json::Value::as_str)
                == Some(puuid)
        })?
        .get("participantId")?
        .as_u64()?;
    detail
        .get("participants")?
        .as_array()?
        .iter()
        .position(|participant| {
            participant
                .get("participantId")
                .and_then(serde_json::Value::as_u64)
                == Some(participant_id)
        })
}

/// The recorded screens that fall inside this game, as contributor rounds. A
/// round's selected card is the one offered card the contributor ended the
/// game with that no earlier round already claimed; otherwise it stays unset.
fn rounds_for_game(
    picks: &[RecordedPick],
    start_epoch_ms: i64,
    duration_seconds: u64,
    final_augments: &[String],
) -> Vec<ContributorRound> {
    let end = start_epoch_ms.saturating_add(duration_seconds as i64 * 1000);
    let mut picks = picks
        .iter()
        .filter(|pick| (start_epoch_ms..=end).contains(&pick.first_seen_epoch_ms))
        .collect::<Vec<_>>();
    picks.sort_by_key(|pick| pick.screen);

    let mut claimed = HashSet::new();
    picks
        .into_iter()
        .filter_map(|pick| {
            let (last, earlier) = pick.offers.split_last()?;
            let candidates = last
                .iter()
                .flatten()
                .filter(|slug| final_augments.contains(slug) && !claimed.contains(*slug))
                .collect::<Vec<_>>();
            let selected = (candidates.len() == 1).then(|| candidates[0].clone());
            if let Some(slug) = &selected {
                claimed.insert(slug.clone());
            }
            Some(ContributorRound {
                round: pick.screen,
                offered_augment_slugs: last.clone(),
                rerolled_from: earlier.to_vec(),
                selected_augment_slug: selected,
                offset_seconds: ((pick.first_seen_epoch_ms - start_epoch_ms) / 1000) as u32,
                ocr_confidence: pick.ocr_confidence,
            })
        })
        .collect()
}

/// The export of one game from the client, with the contributor's rounds.
fn export_game(
    detail: &serde_json::Value,
    catalog: &MatchCatalog,
    puuid: &str,
    picks: &[RecordedPick],
) -> Result<SafeMatchExport, String> {
    let mut export = sanitize_match(detail, catalog, MatchSource::OwnedHistory, None)?;
    let (Some(index), Some(start)) = (
        participant_index(detail, puuid),
        detail
            .get("gameCreation")
            .and_then(serde_json::Value::as_i64),
    ) else {
        return Ok(export);
    };
    let final_augments = participant_augments(&detail["participants"][index], catalog);
    let rounds = rounds_for_game(picks, start, export.duration_seconds, &final_augments);
    if !rounds.is_empty() {
        export.contributor_slot = Some(export.participants[index].slot.clone());
        export.contributor_rounds = Some(rounds);
    }
    Ok(export)
}

/// Adds a confirmed offer to its pick: a new pick for a new screen, a reroll
/// when the cards changed, nothing when it is the offer already recorded.
fn record_offer(
    picks: &mut Vec<RecordedPick>,
    screen: u8,
    offer: Offer,
    confidence: f64,
    now_ms: i64,
) {
    picks.retain(|pick| now_ms - pick.first_seen_epoch_ms < SCREEN_RETENTION_MS);
    // A screen number seen again after a long gap is a new game's.
    let current = picks
        .iter_mut()
        .rev()
        .find(|pick| pick.screen == screen && now_ms - pick.first_seen_epoch_ms < 15 * 60 * 1000);
    match current {
        Some(pick) => {
            if pick.offers.last() != Some(&offer) && pick.offers.len() < MAX_SCREENS_PER_PICK {
                pick.offers.push(offer);
                pick.ocr_confidence = pick.ocr_confidence.min(confidence);
            }
        }
        None => picks.push(RecordedPick {
            screen,
            offers: vec![offer],
            ocr_confidence: confidence,
            first_seen_epoch_ms: now_ms,
        }),
    }
}

fn valid_offer(offer: &Offer) -> bool {
    offer.len() == 3 && offer.iter().filter(|card| card.is_none()).count() <= 1
}

fn today() -> String {
    chrono::Utc::now().date_naive().to_string()
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RegisterAnswer {
    device_token: String,
}

/// The install's upload key: the one saved, else a new anonymous one from
/// wasfun.lol, else (for development) `MAYHEM_DEVICE_TOKEN`.
async fn device_token(state: &CollectorState) -> Result<String, String> {
    if let Some(token) = state.read(|settings| settings.device_token.clone()) {
        return Ok(token);
    }
    if let Ok(token) = std::env::var("MAYHEM_DEVICE_TOKEN") {
        return Ok(token);
    }
    let platform = if cfg!(target_os = "macos") {
        "macos"
    } else {
        "windows"
    };
    let answer: RegisterAnswer = reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .build()
        .map_err(|error| error.to_string())?
        .post(REGISTER_ENDPOINT)
        .json(&serde_json::json!({
            "platform": platform,
            "overlayVersion": env!("CARGO_PKG_VERSION"),
            "consentVersion": CONSENT_VERSION,
        }))
        .send()
        .await
        .map_err(|error| error.to_string())?
        .error_for_status()
        .map_err(|error| error.to_string())?
        .json()
        .await
        .map_err(|error| error.to_string())?;
    state.update(|settings| settings.device_token = Some(answer.device_token.clone()))?;
    Ok(answer.device_token)
}

/// One look at the client: send what is queued, then read and queue up to
/// `GAMES_PER_TICK` new games of the player's own history.
async fn tick(state: &CollectorState) -> Result<(), String> {
    let Some(credentials) = discover_lcu_credentials() else {
        return Ok(());
    };
    let client = LcuClient::new(credentials)?;
    let mut runtime = state.runtime.lock().await;
    if client.in_game().await? {
        runtime.was_in_game = true;
        return Ok(());
    }
    let game_just_ended = std::mem::take(&mut runtime.was_in_game);
    let (asked, active) = state.read(|settings| (settings.asked, settings.active()));
    if !active {
        if game_just_ended && !asked {
            state.ask_due.store(true, Ordering::Relaxed);
        }
        return Ok(());
    }

    if state.queue.queued_count() > 0 {
        let endpoint = std::env::var("MAYHEM_TELEMETRY_ENDPOINT")
            .unwrap_or_else(|_| UPLOAD_ENDPOINT.to_string());
        let token = device_token(state).await?;
        state
            .queue
            .upload_due(&endpoint, &token, chrono::Utc::now().timestamp())
            .await?;
    }

    let Some(catalog) = state
        .catalog
        .lock()
        .ok()
        .and_then(|catalog| catalog.clone())
    else {
        return Ok(()); // the frontend has not sent the champion and augment lists yet
    };
    let puuid = match runtime.puuid.clone() {
        Some(puuid) => puuid,
        None => {
            let puuid = client.puuid().await?;
            runtime.puuid = Some(puuid.clone());
            puuid
        }
    };
    if runtime.pending.is_empty() {
        let sent =
            state.read(|settings| settings.sent_games.iter().cloned().collect::<HashSet<_>>());
        runtime.pending = mayhem_game_ids(&client.history(&puuid).await?)
            .into_iter()
            .filter(|game_id| !sent.contains(&game_hash(game_id)))
            .collect();
    }

    let mut exports = Vec::new();
    for _ in 0..GAMES_PER_TICK {
        let Some(game_id) = runtime.pending.pop_front() else {
            break;
        };
        let detail = client.game(&game_id).await?;
        // The player started a game meanwhile: stop reading the client.
        if client.in_game().await? {
            runtime.pending.push_front(game_id);
            runtime.was_in_game = true;
            break;
        }
        let hash = game_hash(&game_id);
        match export_game(&detail, &catalog, &puuid, &runtime.picks) {
            Ok(export) => {
                if !state.reserve_export(&hash)? {
                    runtime.pending.clear();
                    break;
                }
                exports.push(export);
            }
            // A game that is not usable (remake, wrong shape) is not read again.
            Err(_) => state.update(|settings| settings.remember_sent(hash))?,
        }
    }
    if !exports.is_empty() {
        state.queue.enqueue_batch(&exports)?;
    }
    Ok(())
}

/// Runs the collector every `TICK_INTERVAL` for the life of the app. It does
/// nothing until the player opts in, except noticing the first finished game
/// so the overlay can ask once.
pub fn start_collection_loop(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        loop {
            let state = app.state::<CollectorState>();
            let result = tick(&state).await;
            state.set_error(result.err());
            if state.take_ask() {
                let _ = crate::setup_window::open_sharing(&app);
            }
            tokio::time::sleep(TICK_INTERVAL).await;
        }
    });
}

#[tauri::command]
pub fn get_collector_status(state: State<'_, CollectorState>) -> CollectorStatus {
    state.status()
}

#[tauri::command]
pub fn set_collector_consent(
    app: AppHandle,
    state: State<'_, CollectorState>,
    accepted: bool,
) -> Result<CollectorStatus, String> {
    state.set_consent(accepted)?;
    crate::tray::set_sharing(&app, state.sharing());
    Ok(state.status())
}

#[tauri::command]
pub fn set_collector_paused(
    app: AppHandle,
    state: State<'_, CollectorState>,
    paused: bool,
) -> Result<CollectorStatus, String> {
    state.set_paused(paused)?;
    crate::tray::set_sharing(&app, state.sharing());
    Ok(state.status())
}

/// The player closed the sharing page without answering: it is not shown by
/// itself again (the tray still opens it).
#[tauri::command]
pub fn dismiss_collector_ask(state: State<'_, CollectorState>) -> Result<(), String> {
    state.update(|settings| settings.asked = true)
}

/// The bundled champion ids and augment roster ids, sent once by the frontend.
#[tauri::command]
pub fn set_collector_catalog(
    state: State<'_, CollectorState>,
    champions: HashMap<i64, String>,
    augments: HashMap<i64, String>,
) {
    if let Ok(mut catalog) = state.catalog.lock() {
        *catalog = Some(MatchCatalog {
            champions,
            augments,
        });
    }
}

/// One confirmed offer on an augment screen, sent by the overlay as it shows
/// the badges. Ignored unless the player shares games.
#[tauri::command]
pub async fn record_offer_screen(
    state: State<'_, CollectorState>,
    screen: u8,
    augment_slugs: Vec<Option<String>>,
    ocr_confidence: f64,
) -> Result<(), String> {
    if !state.sharing() {
        return Ok(());
    }
    if !(1..=MAX_SCREENS).contains(&screen) {
        return Err(format!("screen must be between 1 and {MAX_SCREENS}"));
    }
    if !valid_offer(&augment_slugs) {
        return Err("an offer is three cards with at most one unread".to_string());
    }
    record_offer(
        &mut state.runtime.lock().await.picks,
        screen,
        augment_slugs,
        ocr_confidence.clamp(0.0, 1.0),
        chrono::Utc::now().timestamp_millis(),
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn detail() -> serde_json::Value {
        serde_json::from_str(include_str!("../fixtures/lcu_match_mayhem.json")).unwrap()
    }

    fn catalog() -> MatchCatalog {
        MatchCatalog {
            champions: HashMap::from([(4, "twistedfate".to_string())]),
            augments: HashMap::from([
                (1353, "tank-engine".to_string()),
                (1152, "quest-steel-your-heart".to_string()),
                (1181, "heavy-hitter".to_string()),
                (1336, "upgrade-infinity-edge".to_string()),
            ]),
        }
    }

    fn offer(cards: [&str; 3]) -> Offer {
        cards
            .iter()
            .map(|card| (!card.is_empty()).then(|| card.to_string()))
            .collect()
    }

    const START: i64 = 1_793_100_000_000;

    #[test]
    fn the_collector_only_reads_the_players_own_history_and_games() {
        assert_eq!(
            CLIENT_READS,
            [
                "/lol-gameflow/v1/gameflow-phase",
                "/lol-summoner/v1/current-summoner",
                "/lol-match-history/v1/products/lol/{puuid}/matches?begIndex=0&endIndex=20",
                "/lol-match-history/v1/games/{gameId}",
            ]
        );
    }

    #[test]
    fn history_rows_are_mayhem_by_queue_or_mode() {
        let history = json!({
            "games": {
                "games": [
                    { "gameId": 991240001, "queueId": 2400 },
                    { "gameId": 991420001, "queueId": 420 },
                    { "gameId": 991240003, "queueId": 3270 },
                    { "gameId": 991240004, "gameMode": "KIWI" },
                    { "gameId": 991450001, "queueId": 450, "gameMode": "ARAM" }
                ]
            }
        });

        assert_eq!(
            mayhem_game_ids(&history),
            vec!["991240001", "991240003", "991240004"]
        );
    }

    #[test]
    fn the_contributors_rounds_join_their_own_row() {
        let picks = vec![
            RecordedPick {
                screen: 1,
                offers: vec![
                    offer(["dropkick", "goliath", "eureka"]),
                    offer(["dropkick", "tank-engine", "eureka"]),
                ],
                ocr_confidence: 0.9,
                first_seen_epoch_ms: START + 180_000,
            },
            RecordedPick {
                screen: 2,
                offers: vec![offer(["heavy-hitter", "", "eureka"])],
                ocr_confidence: 0.8,
                first_seen_epoch_ms: START + 500_000,
            },
            // A screen from another game, an hour later.
            RecordedPick {
                screen: 3,
                offers: vec![offer(["goliath", "eureka", "dropkick"])],
                ocr_confidence: 1.0,
                first_seen_epoch_ms: START + 3_600_000,
            },
        ];

        let export = export_game(&detail(), &catalog(), "forbidden-puuid-1", &picks).unwrap();
        let rounds = export.contributor_rounds.clone().unwrap();

        assert_eq!(rounds.len(), 2);
        assert_eq!(rounds[0].round, 1);
        assert_eq!(
            rounds[0].offered_augment_slugs,
            offer(["dropkick", "tank-engine", "eureka"])
        );
        assert_eq!(
            rounds[0].rerolled_from,
            vec![offer(["dropkick", "goliath", "eureka"])]
        );
        assert_eq!(
            rounds[0].selected_augment_slug.as_deref(),
            Some("tank-engine")
        );
        assert_eq!(rounds[0].offset_seconds, 180);
        assert_eq!(rounds[1].offered_augment_slugs[1], None);
        assert_eq!(
            rounds[1].selected_augment_slug.as_deref(),
            Some("heavy-hitter")
        );
        // The contributor is participant 1 (Twisted Fate), the first row.
        assert_eq!(
            export.contributor_slot.as_deref(),
            Some(export.participants[0].slot.as_str())
        );

        let text = serde_json::to_string(&export).unwrap();
        assert!(!text.contains("puuid"));
        assert!(!text.contains("Forbidden"));
    }

    #[test]
    fn a_selection_stays_unset_when_two_offered_cards_were_kept() {
        let picks = vec![RecordedPick {
            screen: 1,
            offers: vec![offer(["tank-engine", "heavy-hitter", "eureka"])],
            ocr_confidence: 1.0,
            first_seen_epoch_ms: START + 60_000,
        }];

        let rounds = rounds_for_game(
            &picks,
            START,
            1265,
            &["tank-engine".to_string(), "heavy-hitter".to_string()],
        );

        assert_eq!(rounds[0].selected_augment_slug, None);
    }

    #[test]
    fn a_game_without_the_contributor_or_screens_carries_no_rounds() {
        let export = export_game(&detail(), &catalog(), "someone-else", &[]).unwrap();

        assert!(export.contributor_rounds.is_none());
        assert!(export.contributor_slot.is_none());
    }

    #[test]
    fn a_reroll_adds_a_screen_and_a_repeat_adds_nothing() {
        let mut picks = Vec::new();
        record_offer(&mut picks, 1, offer(["a", "b", "c"]), 0.9, START);
        record_offer(&mut picks, 1, offer(["a", "b", "c"]), 0.9, START + 1000);
        record_offer(&mut picks, 1, offer(["a", "d", "c"]), 0.7, START + 5000);
        record_offer(&mut picks, 2, offer(["e", "f", "g"]), 1.0, START + 300_000);

        assert_eq!(picks.len(), 2);
        assert_eq!(picks[0].offers.len(), 2);
        assert_eq!(picks[0].ocr_confidence, 0.7);
        assert_eq!(picks[0].first_seen_epoch_ms, START);
    }

    #[test]
    fn an_offer_is_three_cards_with_at_most_one_unread() {
        assert!(valid_offer(&offer(["a", "b", "c"])));
        assert!(valid_offer(&offer(["a", "", "c"])));
        assert!(!valid_offer(&offer(["a", "", ""])));
        assert!(!valid_offer(&vec![Some("a".to_string())]));
    }

    #[test]
    fn consent_counts_only_for_the_current_version() {
        let mut settings = CollectorSettings {
            consent: Some(true),
            consent_version: CONSENT_VERSION,
            ..CollectorSettings::default()
        };
        assert!(settings.active());
        settings.paused = true;
        assert!(!settings.active());
        settings.paused = false;
        settings.consent_version = CONSENT_VERSION - 1;
        assert!(!settings.active());
    }

    #[test]
    fn reserves_at_most_the_daily_limit_and_remembers_what_was_sent() {
        let temp = tempfile::tempdir().unwrap();
        let state = CollectorState::new(temp.path().to_path_buf()).unwrap();

        for index in 0..DAILY_EXPORT_LIMIT {
            assert!(state.reserve_export(&format!("hash-{index}")).unwrap());
        }
        assert!(!state.reserve_export("one-more").unwrap());
        assert_eq!(state.status().exported_today, DAILY_EXPORT_LIMIT);

        // The count and the sent games survive a restart.
        let again = CollectorState::new(temp.path().to_path_buf()).unwrap();
        assert_eq!(again.status().exported_today, DAILY_EXPORT_LIMIT);
        assert!(again.read(|settings| settings.sent_games.contains(&"hash-0".to_string())));
    }

    #[test]
    fn sent_games_keep_only_the_latest() {
        let mut settings = CollectorSettings::default();
        for index in 0..SENT_GAMES_KEPT + 5 {
            settings.remember_sent(format!("hash-{index}"));
        }

        assert_eq!(settings.sent_games.len(), SENT_GAMES_KEPT);
        assert_eq!(
            settings.sent_games.front().map(String::as_str),
            Some("hash-5")
        );
    }
}
