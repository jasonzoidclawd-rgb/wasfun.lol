//! Match sharing, a condition of using the free app (owner decision
//! 2026-10-29): after a game, the player's own recent ARAM: Mayhem games are
//! read from the League client's match history, reduced to the de-identified
//! `SafeMatchExport` (sanitize.rs) and uploaded to wasfun.lol.
//!
//! - The app does nothing until the player accepts the sharing terms, shown at
//!   launch; declining quits. `CONSENT_VERSION` asks again when what is sent
//!   changes. There is no pause: sharing stops by uninstalling.
//! - Reads match-history pages, game pages and the saved-replay folder's
//!   path only, with GETs (`CLIENT_READS`), and never while a game or
//!   champion select runs. From replays of games it already shared it takes
//!   three numbers per player (`replay_stats.rs`).
//! - The game pages the champion select teammate table reads (`teammates.rs`)
//!   are queued here too, in the same de-identified form as `snowball` games
//!   without contributor rounds, at most `TEAMMATE_DAILY_LIMIT` a day (owner
//!   decision 2026-11-07, "照著Ａ做都能順便收集數據").
//! - Each augment screen the overlay read in the game rides along as a
//!   contributor round: the cards on offer, rerolls, and the card taken.
//! - The wide lane (owner decision 2026-11-18, "B. 再往外一層", an
//!   owner-accepted Riot developer-policy risk like the teammate table's):
//!   while the client is idle and the player's own games are all sent, the
//!   collector reads the history of the players in those games and, one step
//!   further, of the players in the games it finds there (`WIDE_DEPTH`). Only
//!   Mayhem games on the newest patch it has seen are read and sent, as
//!   `snowball` games, at most `WIDE_DAILY_LIMIT` a day. Player ids are held
//!   in memory to know whose history to read next; they are never written to
//!   disk and never sent.
//! - At most `DAILY_EXPORT_LIMIT` own games, `TEAMMATE_DAILY_LIMIT`
//!   teammates' games and `WIDE_DAILY_LIMIT` wide-lane games a day; a game is
//!   sent once.

use std::collections::{HashMap, HashSet, VecDeque};
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State};

use crate::lcu::{discover_lcu_credentials, normalize_gameflow_phase, LeagueClientCredentials};
use crate::sanitize::{
    game_hash, is_mayhem_game, participant_augments, sanitize_match, ContributorRound,
    MatchCatalog, MatchSource, SafeMatchExport,
};
use crate::replay_stats::{
    pending_replays, read_metadata, replay_players, ReplayStatsAnswer, ReplayStatsGame,
    REPLAY_STATS_PATH,
};
use crate::stat_sample::StatSample;
use crate::upload_queue::UploadQueue;

/// Nobody plays more Mayhem games than this in a day; more is a broken client
/// or an abuse of the upload.
pub const DAILY_EXPORT_LIMIT: u16 = 40;
/// Teammates' games (`teammates.rs`) sent a day at most, on top of the
/// player's own: about four champion selects' worth. The server's
/// `ANONYMOUS_DAILY_GAMES` is the sum of the three limits.
pub const TEAMMATE_DAILY_LIMIT: u16 = 160;
/// Teammate game pages held for the wide lane between two ticks.
const DETAIL_SEEDS_KEPT: usize = 80;
/// Wide-lane games sent a day at most (owner decision 2026-11-18).
pub const WIDE_DAILY_LIMIT: u16 = 800;
/// Steps out from the player's own games: 1 is the players in those games, 2
/// the players in the games read from them.
const WIDE_DEPTH: u8 = 2;
/// Wide-lane game pages read per tick, one after another. The client asks
/// Riot's servers for each, so this stays low.
const WIDE_GAMES_PER_TICK: usize = 8;
/// Players waiting to have their history read; more are dropped.
const WIDE_FRONTIER_KEPT: usize = 400;
/// Players remembered as queued or read this session, so nobody is read twice.
const WIDE_PLAYERS_KEPT: usize = 5000;
/// Bump when the export gains a field, so players are asked again. 2: the
/// terms became required (1 was the opt-in ask). 3: the terms say the
/// champion select panel reads teammates' recent games and shares those games
/// in the same anonymous form (`teammates.rs`, 2026-11-07). 4: the terms say
/// the app also reads and shares other players' recent games (the wide lane,
/// 2026-11-18) and name the new daily cap. The terms that add the three
/// replay numbers (replay_stats.rs) keep version 4: players are not asked
/// again for them (owner decision 2026-11-27).
pub const CONSENT_VERSION: u8 = 4;
/// How often the collector looks at the client while it is allowed to.
pub const TICK_INTERVAL: Duration = Duration::from_secs(60);
/// Games read per tick, so a first look at 20 games spreads over minutes.
const GAMES_PER_TICK: usize = 3;
/// Game hashes remembered as sent: a day's own, teammates' and wide-lane games, several times over.
const SENT_GAMES_KEPT: usize = 4000;
const REPLAYS_KEPT: usize = 1000;
/// A replay whose game the server cannot take yet is offered again after this.
const REPLAY_RETRY_AFTER: Duration = Duration::from_secs(3600);
/// Augment screens a game can hold (four picks plus Headliner extras).
pub const MAX_SCREENS: u8 = 6;
/// Screens recorded per pick: the first one plus rerolls.
const MAX_SCREENS_PER_PICK: usize = 8;
/// Recorded screens older than this belong to no game the history will show.
const SCREEN_RETENTION_MS: i64 = 3 * 3600 * 1000;

pub const UPLOAD_PATH: &str = "/api/telemetry/upload";
pub const REGISTER_PATH: &str = "/api/device/register";
/// Asks wasfun.lol for a short code the player types into their account page.
pub const LINK_CODE_PATH: &str = "/api/device/code";
/// Trades that code, once the account page approved it, for the account's upload key.
pub const LINK_TOKEN_PATH: &str = "/api/device/token";

/// `path` on the API base (`MAYHEM_API_BASE`, else production), so a build
/// pointed elsewhere registers and uploads there and never to production.
fn api_endpoint(api_base: Option<&str>, path: &str) -> Result<String, String> {
    let base = crate::member::resolve_api_base(api_base)?;
    base.join(path)
        .map(|url| url.to_string())
        .map_err(|error| error.to_string())
}

fn api_endpoint_from_env(path: &str) -> Result<String, String> {
    api_endpoint(std::env::var("MAYHEM_API_BASE").ok().as_deref(), path)
}

/// Every client path the collector reads, all with GET. Pinned by a test.
/// The last one is where the client keeps saved replays (replay_stats.rs).
pub const CLIENT_READS: [&str; 5] = [
    "/lol-gameflow/v1/gameflow-phase",
    "/lol-summoner/v1/current-summoner",
    "/lol-match-history/v1/products/lol/{puuid}/matches?begIndex=0&endIndex=20",
    "/lol-match-history/v1/games/{gameId}",
    "/lol-replays/v1/rofls/path",
];

#[derive(Clone, Debug, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", default)]
struct CollectorSettings {
    consent: Option<bool>,
    consent_version: u8,
    export_date: String,
    exported_today: u16,
    teammate_exported_today: u16,
    wide_exported_today: u16,
    sent_games: VecDeque<String>,
    /// Shared games whose replay numbers were sent, or whose replay cannot be read.
    replay_sent: VecDeque<String>,
    /// The upload key wasfun.lol issued this install: anonymous, or the
    /// account's own once the player linked it (`account_linked`).
    device_token: Option<String>,
    /// The player linked this install to their wasfun.lol account, so
    /// `device_token` is that account's key and their own games name their row.
    account_linked: bool,
    /// Set by linking: the next history read offers every recent own game
    /// again, so the games already shared anonymously reach the account too.
    resend_own: bool,
}

impl CollectorSettings {
    fn refresh_day(&mut self) {
        let today = today();
        if self.export_date != today {
            self.export_date = today;
            self.exported_today = 0;
            self.teammate_exported_today = 0;
            self.wide_exported_today = 0;
        }
    }

    fn accepted(&self) -> bool {
        self.consent == Some(true) && self.consent_version == CONSENT_VERSION
    }

    /// Drops the upload key and with it the account link: the next upload
    /// registers an anonymous key, and games stop naming the player's row.
    fn drop_key(&mut self) {
        self.device_token = None;
        self.account_linked = false;
        self.resend_own = false;
    }

    fn remember_sent(&mut self, hash: String) {
        self.sent_games.push_back(hash);
        while self.sent_games.len() > SENT_GAMES_KEPT {
            self.sent_games.pop_front();
        }
    }

    fn remember_replay_sent(&mut self, hash: String) {
        if self.replay_sent.contains(&hash) {
            return;
        }
        self.replay_sent.push_back(hash);
        while self.replay_sent.len() > REPLAYS_KEPT {
            self.replay_sent.pop_front();
        }
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CollectorStatus {
    consent: &'static str,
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
    /// The grades the badges showed on the latest offer, when they showed any.
    grades: Option<ShownGrades>,
    /// The player's level at the first sight of this screen, when the game
    /// reported it.
    champ_level: Option<u32>,
}

/// The grade letter on each card of one offer (lined up with it, `None` where
/// no badge showed one) and the name of the grade table they came from.
#[derive(Clone, Debug, PartialEq)]
struct ShownGrades {
    tiers: Vec<Option<String>>,
    version: String,
}

const TIER_LETTERS: [&str; 5] = ["S+", "S", "A", "B", "C"];

/// The grades the overlay sent, kept only when they fit the offer: one per
/// card, a known letter or none, never a letter on the unread card, and a
/// short plain table name. Anything else is dropped; the offer still counts.
fn shown_grades(
    offer: &Offer,
    tiers: Option<Vec<Option<String>>>,
    version: Option<String>,
) -> Option<ShownGrades> {
    let (tiers, version) = (tiers?, version?);
    let fits = tiers.len() == offer.len()
        && tiers.iter().zip(offer).all(|(tier, card)| match tier {
            None => true,
            Some(letter) => card.is_some() && TIER_LETTERS.contains(&letter.as_str()),
        })
        && !version.is_empty()
        && version.len() <= 80
        && version
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "._:+-".contains(c));
    fits.then_some(ShownGrades { tiers, version })
}

/// How old a stat reading may be and still count as "at this augment screen".
const SAMPLE_FRESH_MS: i64 = 30_000;
/// Two readings whose game clocks started within this of each other are one game's.
const SAME_GAME_MS: i64 = 90_000;
const MAX_GAME_SAMPLES: usize = 8;

/// The newest stat reading of one game.
#[derive(Clone, Debug)]
struct GameSample {
    /// When the game clock read zero, by this machine's clock.
    started_ms: i64,
    updated_ms: i64,
    sample: StatSample,
}

#[derive(Clone, Debug)]
struct ScreenSample {
    screen: u8,
    seen_ms: i64,
    sample: StatSample,
}

/// The stat panel readings waiting for their game to be exported
/// (stat_sample.rs): the newest of each recent game, and the one current when
/// each augment screen was first seen. Memory only.
#[derive(Default)]
struct LiveStats {
    games: Vec<GameSample>,
    screens: Vec<ScreenSample>,
}

impl LiveStats {
    fn note(&mut self, sample: StatSample, now_ms: i64) {
        let started_ms = now_ms - i64::from(sample.game_seconds) * 1000;
        match self.games.last_mut() {
            Some(last) if (last.started_ms - started_ms).abs() < SAME_GAME_MS => {
                last.updated_ms = now_ms;
                last.sample = sample;
            }
            _ => {
                self.games.push(GameSample { started_ms, updated_ms: now_ms, sample });
                if self.games.len() > MAX_GAME_SAMPLES {
                    self.games.remove(0);
                }
            }
        }
    }

    /// Keeps the current reading for an augment screen seen for the first time.
    fn note_screen(&mut self, screen: u8, now_ms: i64) {
        self.screens.retain(|kept| now_ms - kept.seen_ms < SCREEN_RETENTION_MS);
        let known = self
            .screens
            .iter()
            .any(|kept| kept.screen == screen && now_ms - kept.seen_ms < 15 * 60 * 1000);
        let fresh = self.games.last().filter(|game| now_ms - game.updated_ms <= SAMPLE_FRESH_MS);
        if let (false, Some(game)) = (known, fresh) {
            self.screens.push(ScreenSample { screen, seen_ms: now_ms, sample: game.sample.clone() });
        }
    }

    /// Adds this game's readings to its export: one per round whose screen had
    /// one, and the last one of the game on the contributor's own row.
    fn attach(&self, export: &mut SafeMatchExport, start_epoch_ms: i64) {
        let end = start_epoch_ms.saturating_add(export.duration_seconds as i64 * 1000);
        for round in export.contributor_rounds.iter_mut().flatten() {
            round.live_stats = self
                .screens
                .iter()
                .find(|kept| kept.screen == round.round && (start_epoch_ms..=end).contains(&kept.seen_ms))
                .map(|kept| kept.sample.clone());
        }
        if export.contributor_slot.is_some() {
            // The game clock starts after the loading screen and before the game's length has passed.
            export.contributor_final_stats = self
                .games
                .iter()
                .find(|game| (start_epoch_ms - 60_000..end).contains(&game.started_ms))
                .map(|game| game.sample.clone());
        }
    }
}

#[derive(Default)]
struct CollectorRuntime {
    credentials: Option<LeagueClientCredentials>,
    puuid: Option<String>,
    picks: Vec<RecordedPick>,
    live: LiveStats,
    /// Games from the history still to read, newest first.
    pending: VecDeque<String>,
    wide: WideRuntime,
    /// Replays the server asked for again later, with when they were last sent.
    replay_waiting: HashMap<String, std::time::Instant>,
}

impl CollectorRuntime {
    /// Clears session-scoped PUUID, pending games and wide frontier when the
    /// client restarts or the player switches accounts or regions.
    fn sync_credentials(&mut self, next: &LeagueClientCredentials) {
        if self.credentials.as_ref() != Some(next) {
            self.credentials = Some(next.clone());
            self.puuid = None;
            self.pending.clear();
            self.wide = WideRuntime::default();
        }
    }
}

/// The wide lane's state, in memory only: it starts empty with each launch.
#[derive(Default)]
struct WideRuntime {
    /// The player's newest game was read once this session to find players.
    seeded: bool,
    /// Players whose history is still to read, with their step from the player.
    frontier: VecDeque<(String, u8)>,
    /// Players queued or read this session.
    players: HashSet<String>,
    /// Games of the history being worked through, with that player's step.
    pending: VecDeque<(String, u8)>,
    /// The newest patch seen on any Mayhem game, as (major, minor).
    newest_patch: Option<(u32, u32)>,
}

/// A game's patch as numbers, for telling the newest patch from older ones.
fn patch_pair(game: &serde_json::Value) -> Option<(u32, u32)> {
    let patch = crate::sanitize::patch_from_version(game.get("gameVersion")?.as_str()?)?;
    let (major, minor) = patch.split_once('.')?;
    Some((major.parse().ok()?, minor.parse().ok()?))
}

/// The PUUIDs of the people in a game page (bots have none worth reading).
fn players_of(detail: &serde_json::Value) -> Vec<String> {
    detail
        .get("participantIdentities")
        .and_then(serde_json::Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|identity| {
            identity
                .pointer("/player/puuid")
                .or_else(|| identity.get("puuid"))
                .and_then(serde_json::Value::as_str)
        })
        .filter(|puuid| puuid.chars().any(|c| c != '0' && c != '-'))
        .map(str::to_string)
        .collect()
}

impl WideRuntime {
    /// Notes a game's patch; returns whether the game is on the newest patch
    /// seen so far. A game without a readable version counts as not current.
    fn is_current(&mut self, game: &serde_json::Value) -> bool {
        let Some(patch) = patch_pair(game) else {
            return false;
        };
        if self.newest_patch.map_or(true, |newest| patch > newest) {
            self.newest_patch = Some(patch);
        }
        self.newest_patch == Some(patch)
    }

    /// Queues the players of a game page `depth` steps out, each once a
    /// session, while there is room and the step is within `WIDE_DEPTH`.
    fn add_players(&mut self, detail: &serde_json::Value, depth: u8) {
        if depth > WIDE_DEPTH {
            return;
        }
        if self.players.len() > WIDE_PLAYERS_KEPT {
            self.players.clear();
        }
        for puuid in players_of(detail) {
            if self.frontier.len() >= WIDE_FRONTIER_KEPT {
                break;
            }
            if self.players.insert(puuid.clone()) {
                self.frontier.push_back((puuid, depth));
            }
        }
    }
}

/// The player's most recent finished Mayhem game, for the "Share this game"
/// card. Their own champion, result and augments only; it stays on this PC.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LastGame {
    pub game_id: String,
    pub champion_slug: String,
    pub won: bool,
    /// Augment slugs in the client's slot order.
    pub augment_slugs: Vec<String>,
    created_ms: i64,
}

pub struct CollectorState {
    last_game: Mutex<Option<LastGame>>,
    settings_path: PathBuf,
    settings: Mutex<CollectorSettings>,
    catalog: Mutex<Option<MatchCatalog>>,
    runtime: tokio::sync::Mutex<CollectorRuntime>,
    queue: UploadQueue,
    /// Game pages the teammate table read, kept until the next tick takes
    /// their players into the wide lane.
    wide_seeds: Mutex<Vec<serde_json::Value>>,
    last_error: Mutex<Option<String>>,
    /// The released version (the release build overrides tauri.conf.json's
    /// version, not Cargo.toml's, so CARGO_PKG_VERSION stays at 0.3.0).
    app_version: String,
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
            last_game: Mutex::new(None),
            settings_path,
            settings: Mutex::new(settings),
            catalog: Mutex::new(None),
            runtime: tokio::sync::Mutex::new(CollectorRuntime::default()),
            queue,
            wide_seeds: Mutex::new(Vec::new()),
            last_error: Mutex::new(None),
            app_version: env!("CARGO_PKG_VERSION").to_string(),
        })
    }

    /// Reports `version` (the app's package version) when registering.
    pub fn with_app_version(mut self, version: String) -> Self {
        self.app_version = version;
        self
    }

    pub fn status(&self) -> CollectorStatus {
        let settings = self.read(|settings| settings.clone());
        CollectorStatus {
            consent: if settings.accepted() {
                "accepted"
            } else {
                "pending"
            },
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

    /// Keeps the newest finished game seen; older ones read later never replace it.
    fn remember_last_game(&self, game: Option<LastGame>) {
        let Some(game) = game else { return };
        if let Ok(mut last) = self.last_game.lock() {
            if last
                .as_ref()
                .map_or(true, |kept| game.created_ms > kept.created_ms)
            {
                *last = Some(game);
            }
        }
    }

    /// The player accepted the current sharing terms, so the app may run.
    pub fn accepted(&self) -> bool {
        self.read(CollectorSettings::accepted)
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
        crate::settings::write_whole(&self.settings_path, &bytes)?;
        Ok(result)
    }

    /// Drops the saved upload key (the server refused it); the next upload registers again.
    fn forget_device_token(&self) -> Result<(), String> {
        self.update(CollectorSettings::drop_key)
    }

    /// The player's games name their own row only on a linked install.
    fn account_linked(&self) -> bool {
        self.read(|settings| settings.account_linked && settings.device_token.is_some())
    }

    /// Keeps the account's upload key and offers the recent own games again.
    fn link_account(&self, device_token: String) -> Result<(), String> {
        self.update(|settings| {
            settings.device_token = Some(device_token);
            settings.account_linked = true;
            settings.resend_own = true;
        })
    }

    /// Whether the next history read offers every recent own game; asked once.
    fn take_resend_own(&self) -> Result<bool, String> {
        if !self.read(|settings| settings.resend_own) {
            return Ok(false);
        }
        self.update(|settings| std::mem::take(&mut settings.resend_own))
    }

    pub fn accept(&self) -> Result<(), String> {
        self.update(|settings| {
            settings.consent = Some(true);
            settings.consent_version = CONSENT_VERSION;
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

    /// Queues the game pages the teammate table read, de-identified, as one
    /// batch; returns how many were queued. Nothing before the terms are
    /// accepted or the frontend has sent the champion and augment lists. A
    /// game with `self_puuid` in it is left to the player's own sharing, which
    /// adds the augment screens they saw.
    pub fn queue_teammate_games(
        &self,
        pages: &[serde_json::Value],
        self_puuid: Option<&str>,
    ) -> Result<usize, String> {
        if !self.accepted() {
            return Ok(0);
        }
        let Some(catalog) = self.catalog.lock().ok().and_then(|catalog| catalog.clone()) else {
            return Ok(0);
        };
        let mut exports = Vec::new();
        for page in pages {
            let Some(game_id) = page.get("gameId").and_then(crate::sanitize::value_as_string) else {
                continue;
            };
            let hash = game_hash(&game_id);
            let mine = self_puuid.is_some_and(|puuid| has_player(page, puuid));
            if mine || self.read(|settings| settings.sent_games.contains(&hash)) {
                continue;
            }
            match sanitize_match(page, &catalog, MatchSource::Snowball, None) {
                Ok(export) => {
                    if !self.reserve_teammate_export(&hash)? {
                        break;
                    }
                    exports.push(export);
                    if let Ok(mut seeds) = self.wide_seeds.lock() {
                        if seeds.len() < DETAIL_SEEDS_KEPT {
                            seeds.push(serde_json::json!({
                                "participantIdentities": page.get("participantIdentities"),
                            }));
                        }
                    }
                }
                Err(_) => self.update(|settings| settings.remember_sent(hash))?,
            }
        }
        if !exports.is_empty() {
            self.queue.enqueue_batch(&exports)?;
        }
        Ok(exports.len())
    }

    /// Takes one of today's teammate exports, or says the day's limit is reached.
    fn reserve_teammate_export(&self, hash: &str) -> Result<bool, String> {
        self.update(|settings| {
            if settings.teammate_exported_today >= TEAMMATE_DAILY_LIMIT {
                return false;
            }
            settings.teammate_exported_today += 1;
            settings.remember_sent(hash.to_string());
            true
        })
    }

    /// Takes one of today's wide-lane exports, or says the day's limit is reached.
    fn reserve_wide_export(&self, hash: &str) -> Result<bool, String> {
        self.update(|settings| {
            if settings.wide_exported_today >= WIDE_DAILY_LIMIT {
                return false;
            }
            settings.wide_exported_today += 1;
            settings.remember_sent(hash.to_string());
            true
        })
    }

    /// Whether today's wide-lane limit still has room.
    fn wide_room_left(&self) -> bool {
        self.read(|settings| {
            settings.export_date != today() || settings.wide_exported_today < WIDE_DAILY_LIMIT
        })
    }

    fn set_error(&self, error: Option<String>) {
        if let Ok(mut last_error) = self.last_error.lock() {
            *last_error = error;
        }
    }
}

/// Whether a game page lists the player with this PUUID.
fn has_player(page: &serde_json::Value, puuid: &str) -> bool {
    page.get("participantIdentities")
        .and_then(serde_json::Value::as_array)
        .is_some_and(|identities| {
            identities.iter().any(|identity| {
                identity.pointer("/player/puuid").and_then(serde_json::Value::as_str) == Some(puuid)
            })
        })
}

struct LcuClient {
    credentials: LeagueClientCredentials,
    client: reqwest::Client,
}

impl LcuClient {
    fn new(credentials: LeagueClientCredentials) -> Result<Self, String> {
        Ok(Self {
            credentials,
            client: crate::lcu::local_http_client(Duration::from_secs(10))?,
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
                shown_tiers: pick.grades.as_ref().map(|grades| grades.tiers.clone()),
                tier_version: pick.grades.as_ref().map(|grades| grades.version.clone()),
                champ_level: pick.champ_level,
                live_stats: None,
            })
        })
        .collect()
}

/// The player's own row of a finished game: champion, result and augments.
fn last_game_of(
    detail: &serde_json::Value,
    catalog: &MatchCatalog,
    puuid: &str,
    game_id: &str,
) -> Option<LastGame> {
    let participant = &detail["participants"][participant_index(detail, puuid)?];
    let champion_id = participant
        .get("championId")?
        .as_i64()
        .filter(|id| *id > 0)?;
    let augment_slugs = participant_augments(participant, catalog);
    if augment_slugs.is_empty() {
        return None;
    }
    Some(LastGame {
        game_id: game_id.to_string(),
        champion_slug: catalog.champion_slug(champion_id),
        won: participant.pointer("/stats/win")?.as_bool()?,
        augment_slugs,
        created_ms: detail.get("gameCreation")?.as_i64()?,
    })
}

/// The export of one game from the client, with the contributor's rounds.
///
/// `own_row` is true on an install linked to the player's account: the game
/// then names which of the ten rows is theirs even when no augment screen was
/// read, so the site can keep it in their collection. An anonymous install
/// names the row only alongside the rounds that need it.
fn export_game(
    detail: &serde_json::Value,
    catalog: &MatchCatalog,
    puuid: &str,
    picks: &[RecordedPick],
    own_row: bool,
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
    if own_row || !rounds.is_empty() {
        export.contributor_slot = Some(export.participants[index].slot.clone());
    }
    if !rounds.is_empty() {
        export.contributor_rounds = Some(rounds);
    }
    Ok(export)
}

/// Adds a confirmed offer to its pick: a new pick for a new screen, a reroll
/// when the cards changed, nothing when it is the offer already recorded. The
/// grades follow the latest offer: a reroll takes the new screen's, and the
/// same offer seen again takes newer ones (the site's grades arrive after the
/// bundled ones) but never loses the ones it has.
fn record_offer(
    picks: &mut Vec<RecordedPick>,
    screen: u8,
    offer: Offer,
    confidence: f64,
    now_ms: i64,
    grades: Option<ShownGrades>,
    champ_level: Option<u32>,
) {
    picks.retain(|pick| now_ms - pick.first_seen_epoch_ms < SCREEN_RETENTION_MS);
    // A screen number seen again after a long gap is a new game's.
    let current = picks
        .iter_mut()
        .rev()
        .find(|pick| pick.screen == screen && now_ms - pick.first_seen_epoch_ms < 15 * 60 * 1000);
    match current {
        Some(pick) => {
            if pick.offers.last() == Some(&offer) {
                if grades.is_some() {
                    pick.grades = grades;
                }
            } else if pick.offers.len() < MAX_SCREENS_PER_PICK {
                pick.offers.push(offer);
                pick.ocr_confidence = pick.ocr_confidence.min(confidence);
                pick.grades = grades;
            }
        }
        None => picks.push(RecordedPick {
            screen,
            offers: vec![offer],
            ocr_confidence: confidence,
            first_seen_epoch_ms: now_ms,
            grades,
            champ_level,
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
        .user_agent(crate::USER_AGENT)
        .timeout(Duration::from_secs(15))
        .build()
        .map_err(|error| error.to_string())?
        .post(api_endpoint_from_env(REGISTER_PATH)?)
        .json(&serde_json::json!({
            "platform": platform,
            "overlayVersion": state.app_version,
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
    if !state.accepted() {
        return Ok(());
    }
    let client = LcuClient::new(credentials)?;
    let mut runtime = state.runtime.lock().await;
    runtime.sync_credentials(&client.credentials);
    if client.in_game().await? {
        return Ok(());
    }

    if state.queue.queued_count() > 0 {
        let endpoint = match std::env::var("MAYHEM_TELEMETRY_ENDPOINT") {
            Ok(endpoint) => endpoint,
            Err(_) => api_endpoint_from_env(UPLOAD_PATH)?,
        };
        if !crate::version_gate::allowed() { return Ok(()); }
        let token = device_token(state).await?;
        if !crate::version_gate::allowed() { return Ok(()); }
        let report = state
            .queue
            .upload_due(&endpoint, &token, &state.app_version, chrono::Utc::now().timestamp())
            .await?;
        if report.token_rejected {
            // Revoked or unknown: forget it so the next tick registers a new one.
            state.forget_device_token()?;
        }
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
    runtime.wide.players.insert(puuid.clone());
    let mut newest_own = None;
    if runtime.pending.is_empty() {
        let sent =
            state.read(|settings| settings.sent_games.iter().cloned().collect::<HashSet<_>>());
        let own = mayhem_game_ids(&client.history(&puuid).await?);
        newest_own = own.first().cloned();
        // Just linked: the recent games go again, this time naming the player's row.
        let resend = state.take_resend_own()?;
        runtime.pending = own
            .into_iter()
            .filter(|game_id| resend || !sent.contains(&game_hash(game_id)))
            .collect();
    }

    read_pending_games(state, &client, &mut runtime, &catalog, &puuid).await?;
    if !runtime.pending.is_empty() {
        return Ok(()); // the player's own games come first
    }
    // A replay that fails to send waits for a later tick; it never stops the rest.
    if let Err(error) = send_replay_stats(state, &client, &mut runtime.replay_waiting).await {
        eprintln!("collector: replay numbers not sent: {error}");
    }
    if let Ok(mut seeds) = state.wide_seeds.lock() {
        for page in seeds.drain(..) {
            runtime.wide.add_players(&page, WIDE_DEPTH);
        }
    }
    if !runtime.wide.seeded {
        // Own games sent on an earlier day are not read again above, so the
        // newest one is read once a session for the players in it.
        // Marked first: a page that will not read is not asked for every tick.
        runtime.wide.seeded = true;
        if let Some(game_id) = newest_own {
            let detail = client.game(&game_id).await?;
            runtime.wide.is_current(&detail);
            runtime.wide.add_players(&detail, 1);
        }
    }
    read_wide_games(state, &client, &mut runtime.wide, &catalog).await
}

/// Sends the replay-only numbers (replay_stats.rs) of shared games the player
/// saved a replay of. A replay that cannot be read is not tried again; one the
/// server cannot take yet, or that failed to send, waits `REPLAY_RETRY_AFTER`.
async fn send_replay_stats(
    state: &CollectorState,
    client: &LcuClient,
    waiting: &mut HashMap<String, std::time::Instant>,
) -> Result<(), String> {
    let directory = match client.get_json(CLIENT_READS[4]).await? {
        serde_json::Value::String(path) if !path.trim().is_empty() => PathBuf::from(path),
        _ => return Ok(()),
    };
    waiting.retain(|_, sent| sent.elapsed() < REPLAY_RETRY_AFTER);
    let (shared, mut skip) = state.read(|settings| {
        (
            settings.sent_games.iter().cloned().collect::<HashSet<_>>(),
            settings.replay_sent.iter().cloned().collect::<HashSet<_>>(),
        )
    });
    skip.extend(waiting.keys().cloned());
    let mut games = Vec::new();
    for (path, hash) in pending_replays(&directory, &shared, &skip, std::time::SystemTime::now()) {
        match read_metadata(&path).ok().as_ref().and_then(replay_players) {
            Some(players) => games.push(ReplayStatsGame { game_hash: hash, players }),
            None => state.update(|settings| settings.remember_replay_sent(hash))?,
        }
    }
    if games.is_empty() {
        return Ok(());
    }
    // Whatever the answer (an older server without this route, a network
    // failure), these wait an hour before they are offered again.
    for game in &games {
        waiting.insert(game.game_hash.clone(), std::time::Instant::now());
    }
    let token = device_token(state).await?;
    let response = reqwest::Client::builder()
        .user_agent(crate::USER_AGENT)
        .timeout(Duration::from_secs(15))
        .build()
        .map_err(|error| error.to_string())?
        .post(api_endpoint_from_env(REPLAY_STATS_PATH)?)
        .bearer_auth(token)
        .json(&serde_json::json!({ "games": games }))
        .send()
        .await
        .map_err(|error| error.to_string())?;
    let status = response.status();
    if status.as_u16() == 400 {
        // The server will never take these: do not send them again.
        for game in &games {
            state.update(|settings| settings.remember_replay_sent(game.game_hash.clone()))?;
        }
        return Err("HTTP 400: replay numbers refused".to_string());
    }
    let answer: ReplayStatsAnswer = response
        .error_for_status()
        .map_err(|error| error.to_string())?
        .json()
        .await
        .map_err(|error| error.to_string())?;
    for hash in answer.done {
        waiting.remove(&hash);
        state.update(|settings| settings.remember_replay_sent(hash))?;
    }
    Ok(())
}

/// The reads the history loops make of the client.
trait GameReads {
    async fn history(&self, puuid: &str) -> Result<serde_json::Value, String>;
    async fn game(&self, game_id: &str) -> Result<serde_json::Value, String>;
    async fn in_game(&self) -> Result<bool, String>;
}

impl GameReads for LcuClient {
    async fn history(&self, puuid: &str) -> Result<serde_json::Value, String> {
        LcuClient::history(self, puuid).await
    }

    async fn game(&self, game_id: &str) -> Result<serde_json::Value, String> {
        LcuClient::game(self, game_id).await
    }

    async fn in_game(&self) -> Result<bool, String> {
        LcuClient::in_game(self).await
    }
}

/// Reads and queues up to `GAMES_PER_TICK` pending games. A game counts as
/// sent once it is reserved, so the reserved ones are queued even when a later
/// read fails; the failure is returned after.
async fn read_pending_games(
    state: &CollectorState,
    client: &impl GameReads,
    runtime: &mut CollectorRuntime,
    catalog: &MatchCatalog,
    puuid: &str,
) -> Result<(), String> {
    let mut exports = Vec::new();
    let mut failure = None;
    for _ in 0..GAMES_PER_TICK {
        let Some(game_id) = runtime.pending.pop_front() else {
            break;
        };
        let detail = match client.game(&game_id).await {
            Ok(detail) => detail,
            // Not put back first: a game that never reads would block every
            // game behind it. It is not marked sent, so the next history read
            // (once this round's games are done) offers it again.
            Err(error) => {
                failure = Some(error);
                break;
            }
        };
        // The player started a game meanwhile: stop reading the client.
        match client.in_game().await {
            Ok(false) => {}
            Ok(true) => {
                runtime.pending.push_front(game_id);
                break;
            }
            Err(error) => {
                runtime.pending.push_front(game_id);
                failure = Some(error);
                break;
            }
        }
        state.remember_last_game(last_game_of(&detail, catalog, puuid, &game_id));
        runtime.wide.is_current(&detail);
        runtime.wide.add_players(&detail, 1);
        let hash = game_hash(&game_id);
        match export_game(&detail, catalog, puuid, &runtime.picks, state.account_linked()) {
            Ok(mut export) => match state.reserve_export(&hash) {
                Ok(true) => {
                    if let Some(start) = detail.get("gameCreation").and_then(serde_json::Value::as_i64) {
                        runtime.live.attach(&mut export, start);
                    }
                    exports.push(export)
                }
                Ok(false) => {
                    runtime.pending.clear();
                    break;
                }
                Err(error) => {
                    failure = Some(error);
                    break;
                }
            },
            // A game that is not usable (remake, wrong shape) is not read again.
            Err(_) => {
                if let Err(error) = state.update(|settings| settings.remember_sent(hash)) {
                    failure = Some(error);
                    break;
                }
            }
        }
    }
    if !exports.is_empty() {
        state.queue.enqueue_batch(&exports)?;
    }
    failure.map_or(Ok(()), Err)
}

/// The Mayhem games of another player's history page that are on the newest
/// patch seen, newest first. A row whose patch cannot be read is kept: its
/// game page decides.
fn current_patch_game_ids(history: &serde_json::Value, wide: &mut WideRuntime) -> Vec<String> {
    let rows = history
        .pointer("/games/games")
        .or_else(|| history.get("games"))
        .and_then(serde_json::Value::as_array)
        .cloned()
        .unwrap_or_default();
    let mayhem = rows.iter().filter(|game| is_mayhem_game(game)).collect::<Vec<_>>();
    // Every row is noted first, so one newer game makes the rest of the page old.
    for game in &mayhem {
        wide.is_current(game);
    }
    mayhem
        .into_iter()
        .filter(|game| patch_pair(game).map_or(true, |patch| Some(patch) == wide.newest_patch))
        .filter_map(|game| game.get("gameId").and_then(crate::sanitize::value_as_string))
        .collect()
}

const WIDE_HISTORIES_PER_TICK: usize = 3;

/// One step of the wide lane: when no history is being worked through, reads
/// up to `WIDE_HISTORIES_PER_TICK` waiting players' histories until one yields
/// unsent current-patch games; then reads and queues up to
/// `WIDE_GAMES_PER_TICK` of those games and queues the players in them.
/// Stops the moment the player starts a game. Reserved games are queued
/// even when a later read fails; the failure is returned after.
async fn read_wide_games(
    state: &CollectorState,
    client: &impl GameReads,
    wide: &mut WideRuntime,
    catalog: &MatchCatalog,
) -> Result<(), String> {
    if !state.wide_room_left() {
        wide.pending.clear();
        return Ok(());
    }
    if wide.pending.is_empty() {
        let mut last_history_error = None;
        let mut any_history_succeeded = false;
        let sent =
            state.read(|settings| settings.sent_games.iter().cloned().collect::<HashSet<_>>());
        for _ in 0..WIDE_HISTORIES_PER_TICK {
            let Some((player, depth)) = wide.frontier.pop_front() else {
                break;
            };
            match client.history(&player).await {
                Ok(history) => {
                    any_history_succeeded = true;
                    if client.in_game().await? {
                        return Ok(());
                    }
                    wide.pending = current_patch_game_ids(&history, wide)
                        .into_iter()
                        .filter(|game_id| !sent.contains(&game_hash(game_id)))
                        .map(|game_id| (game_id, depth))
                        .collect();
                    if !wide.pending.is_empty() {
                        break;
                    }
                }
                Err(error) => match client.in_game().await {
                    Ok(true) => return Ok(()),
                    Err(_) => return Err(error),
                    Ok(false) => {
                        // A private or cross-server history the client cannot give drops that player.
                        last_history_error = Some(error);
                    }
                },
            }
        }
        if wide.pending.is_empty() {
            if let (Some(error), false) = (last_history_error, any_history_succeeded) {
                return Err(error);
            }
            return Ok(());
        }
    }

    let mut exports = Vec::new();
    let mut failure = None;
    for _ in 0..WIDE_GAMES_PER_TICK {
        let Some((game_id, depth)) = wide.pending.pop_front() else {
            break;
        };
        let hash = game_hash(&game_id);
        if state.read(|settings| settings.sent_games.contains(&hash)) {
            continue;
        }
        let detail = match client.game(&game_id).await {
            Ok(detail) => detail,
            Err(error) => {
                failure = Some(error);
                break;
            }
        };
        match client.in_game().await {
            Ok(false) => {}
            Ok(true) => {
                wide.pending.push_front((game_id, depth));
                break;
            }
            Err(error) => {
                wide.pending.push_front((game_id, depth));
                failure = Some(error);
                break;
            }
        }
        let export = if wide.is_current(&detail) {
            sanitize_match(&detail, catalog, MatchSource::Snowball, None).ok()
        } else {
            None
        };
        let reserved = match export {
            Some(export) => state.reserve_wide_export(&hash).map(|room| room.then_some(export)),
            // An older patch, a remake or a wrong shape: not read again.
            None => state.update(|settings| settings.remember_sent(hash)).map(|_| None),
        };
        match reserved {
            Ok(Some(export)) => {
                exports.push(export);
                wide.add_players(&detail, depth + 1);
            }
            Ok(None) if !state.wide_room_left() => {
                wide.pending.clear();
                break;
            }
            Ok(None) => {}
            Err(error) => {
                failure = Some(error);
                break;
            }
        }
    }
    if !exports.is_empty() {
        state.queue.enqueue_batch(&exports)?;
    }
    failure.map_or(Ok(()), Err)
}

/// Runs the collector every `TICK_INTERVAL` for the life of the app, and
/// shows the sharing terms at launch until the player accepts them.
pub fn start_collection_loop(app: AppHandle) {
    if !app.state::<CollectorState>().accepted() {
        let _ = crate::setup_window::open_sharing(&app);
    }
    tauri::async_runtime::spawn(async move {
        loop {
            if !crate::version_gate::allowed() {
                tokio::time::sleep(TICK_INTERVAL).await;
                continue;
            }
            let state = app.state::<CollectorState>();
            let result = tick(&state).await;
            state.set_error(result.err());
            tokio::time::sleep(TICK_INTERVAL).await;
        }
    });
}

/// The latest finished game for the share card, or none yet this session.
#[tauri::command]
pub fn get_last_game(state: State<'_, CollectorState>) -> Option<LastGame> {
    state.last_game.lock().ok().and_then(|last| last.clone())
}

#[tauri::command]
pub fn get_collector_status(state: State<'_, CollectorState>) -> CollectorStatus {
    state.status()
}

/// The player's answer to the sharing terms: accepting lets the app run,
/// declining quits it.
#[tauri::command]
pub fn set_collector_consent(
    app: AppHandle,
    state: State<'_, CollectorState>,
    accepted: bool,
) -> Result<CollectorStatus, String> {
    if !accepted {
        app.exit(0);
        return Ok(state.status());
    }
    state.accept()?;
    Ok(state.status())
}

/// A code the player types into their wasfun.lol account page to link this install.
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountLinkCode {
    code: String,
    expires_in_seconds: u32,
}

/// What wasfun.lol said about a link code: the account page has not approved
/// it yet, it handed over the account's key, or the code is spent or expired.
#[derive(Clone, Debug, PartialEq)]
enum LinkAnswer {
    Pending,
    Issued(String),
    Expired,
}

/// Reads the reply of `LINK_TOKEN_PATH`. Anything else (an outage, a rate
/// limit) is an error, so the page keeps the code and asks again.
fn parse_link_answer(status: u16, body: &str) -> Result<LinkAnswer, String> {
    match status {
        202 => Ok(LinkAnswer::Pending),
        400 => Ok(LinkAnswer::Expired),
        200 => serde_json::from_str::<RegisterAnswer>(body)
            .map(|answer| LinkAnswer::Issued(answer.device_token))
            .map_err(|error| error.to_string()),
        other => Err(format!("HTTP {other}")),
    }
}

fn link_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent(crate::USER_AGENT)
        .timeout(Duration::from_secs(15))
        .build()
        .map_err(|error| error.to_string())
}

/// Whether this install is linked to a wasfun.lol account.
#[tauri::command]
pub fn get_account_link(state: State<'_, CollectorState>) -> bool {
    state.account_linked()
}

/// Asks wasfun.lol for a link code to show. Only after the terms are accepted.
#[tauri::command]
pub async fn start_account_link(
    state: State<'_, CollectorState>,
) -> Result<AccountLinkCode, String> {
    if !state.accepted() {
        return Err("terms-not-accepted".to_string());
    }
    let platform = if cfg!(target_os = "macos") {
        "macos"
    } else {
        "windows"
    };
    link_client()?
        .post(api_endpoint_from_env(LINK_CODE_PATH)?)
        .json(&serde_json::json!({ "platform": platform }))
        .send()
        .await
        .map_err(|error| error.to_string())?
        .error_for_status()
        .map_err(|error| error.to_string())?
        .json()
        .await
        .map_err(|error| error.to_string())
}

/// Asks whether the account page approved `code`: "pending", "linked" (the
/// account's key is saved and replaces the anonymous one) or "expired".
#[tauri::command]
pub async fn poll_account_link(
    state: State<'_, CollectorState>,
    code: String,
) -> Result<&'static str, String> {
    let response = link_client()?
        .post(api_endpoint_from_env(LINK_TOKEN_PATH)?)
        .json(&serde_json::json!({ "code": code }))
        .send()
        .await
        .map_err(|error| error.to_string())?;
    let status = response.status().as_u16();
    let body = response.text().await.map_err(|error| error.to_string())?;
    match parse_link_answer(status, &body)? {
        LinkAnswer::Pending => Ok("pending"),
        LinkAnswer::Expired => Ok("expired"),
        LinkAnswer::Issued(device_token) => {
            state.link_account(device_token)?;
            Ok("linked")
        }
    }
}

/// Ends the link on this install: its games go back to the anonymous form
/// under a new anonymous key. Games already in the account stay there.
#[tauri::command]
pub fn unlink_account(state: State<'_, CollectorState>) -> Result<bool, String> {
    state.forget_device_token()?;
    Ok(state.account_linked())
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
/// the badges, with the grade each badge showed and the grade table's name.
/// Ignored until the player accepts the sharing terms.
#[tauri::command]
pub async fn record_offer_screen(
    state: State<'_, CollectorState>,
    screen: u8,
    augment_slugs: Vec<Option<String>>,
    ocr_confidence: f64,
    shown_tiers: Option<Vec<Option<String>>>,
    tier_version: Option<String>,
    champ_level: Option<u32>,
) -> Result<(), String> {
    if !state.accepted() {
        return Ok(());
    }
    if !(1..=MAX_SCREENS).contains(&screen) {
        return Err(format!("screen must be between 1 and {MAX_SCREENS}"));
    }
    if !valid_offer(&augment_slugs) {
        return Err("an offer is three cards with at most one unread".to_string());
    }
    let grades = shown_grades(&augment_slugs, shown_tiers, tier_version);
    let now_ms = chrono::Utc::now().timestamp_millis();
    let mut runtime = state.runtime.lock().await;
    runtime.live.note_screen(screen, now_ms);
    record_offer(
        &mut runtime.picks,
        screen,
        augment_slugs,
        ocr_confidence.clamp(0.0, 1.0),
        now_ms,
        grades,
        champ_level.filter(|level| (1..=30).contains(level)),
    );
    Ok(())
}

/// The stat panel the game reported on this poll (stat_sample.rs), kept in
/// memory for the game's export. Ignored until the player accepts the sharing
/// terms.
pub async fn note_live_stats(state: &CollectorState, sample: StatSample) {
    if state.accepted() {
        state
            .runtime
            .lock()
            .await
            .live
            .note(sample, chrono::Utc::now().timestamp_millis());
    }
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
    fn endpoints_follow_the_api_base_and_default_to_production() {
        assert_eq!(
            api_endpoint(None, REGISTER_PATH).unwrap(),
            "https://wasfun.lol/api/device/register"
        );
        assert_eq!(
            api_endpoint(Some(" "), UPLOAD_PATH).unwrap(),
            "https://wasfun.lol/api/telemetry/upload"
        );
        assert_eq!(
            api_endpoint(Some("http://localhost:3000"), UPLOAD_PATH).unwrap(),
            "http://localhost:3000/api/telemetry/upload"
        );
        assert!(api_endpoint(Some("not a url"), UPLOAD_PATH).is_err());
    }

    #[test]
    fn a_refused_device_token_is_forgotten_and_saved_so_the_install_registers_again() {
        let temp = tempfile::tempdir().unwrap();
        let state = CollectorState::new(temp.path().to_path_buf()).unwrap();
        state
            .update(|settings| settings.device_token = Some("revoked".to_string()))
            .unwrap();
        assert_eq!(
            state.read(|settings| settings.device_token.clone()),
            Some("revoked".to_string())
        );
        state.forget_device_token().unwrap();
        assert_eq!(state.read(|settings| settings.device_token.clone()), None);
        let reopened = CollectorState::new(temp.path().to_path_buf()).unwrap();
        assert_eq!(reopened.read(|settings| settings.device_token.clone()), None);
    }

    #[test]
    fn the_collector_reads_only_history_pages_and_game_pages() {
        assert_eq!(
            CLIENT_READS,
            [
                "/lol-gameflow/v1/gameflow-phase",
                "/lol-summoner/v1/current-summoner",
                "/lol-match-history/v1/products/lol/{puuid}/matches?begIndex=0&endIndex=20",
                "/lol-match-history/v1/games/{gameId}",
                "/lol-replays/v1/rofls/path",
            ]
        );
    }

    #[test]
    fn the_last_game_is_the_players_own_row_and_the_newest_one_wins() {
        let game = last_game_of(&detail(), &catalog(), "forbidden-puuid-1", "991240001")
            .expect("the fixture holds the player");
        assert_eq!(game.champion_slug, "twistedfate");
        assert!(!game.augment_slugs.is_empty());
        assert_eq!(last_game_of(&detail(), &catalog(), "nobody", "1"), None);

        let directory = tempfile::tempdir().unwrap();
        let state = CollectorState::new(directory.path().to_path_buf()).unwrap();
        let older = LastGame {
            created_ms: 1,
            game_id: "old".into(),
            ..game.clone()
        };
        let newer = LastGame {
            created_ms: 2,
            game_id: "new".into(),
            ..game
        };
        state.remember_last_game(Some(newer));
        state.remember_last_game(Some(older));
        state.remember_last_game(None);
        assert_eq!(
            state.last_game.lock().unwrap().as_ref().unwrap().game_id,
            "new"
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
                grades: None,
                champ_level: None,
            },
            RecordedPick {
                screen: 2,
                offers: vec![offer(["heavy-hitter", "", "eureka"])],
                ocr_confidence: 0.8,
                first_seen_epoch_ms: START + 500_000,
                grades: None,
                champ_level: None,
            },
            // A screen from another game, an hour later.
            RecordedPick {
                screen: 3,
                offers: vec![offer(["goliath", "eureka", "dropkick"])],
                ocr_confidence: 1.0,
                first_seen_epoch_ms: START + 3_600_000,
                grades: None,
                champ_level: None,
            },
        ];

        let export = export_game(&detail(), &catalog(), "forbidden-puuid-1", &picks, false).unwrap();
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
            grades: None,
            champ_level: None,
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
    fn a_linked_install_names_its_own_row_without_any_augment_screen() {
        let anonymous = export_game(&detail(), &catalog(), "forbidden-puuid-1", &[], false).unwrap();
        assert!(anonymous.contributor_slot.is_none());

        let linked = export_game(&detail(), &catalog(), "forbidden-puuid-1", &[], true).unwrap();
        assert_eq!(
            linked.contributor_slot.as_deref(),
            Some(linked.participants[0].slot.as_str())
        );
        assert!(linked.contributor_rounds.is_none());
        // Still no name or account id: only which of the ten rows is theirs.
        let sent = serde_json::to_string(&linked).unwrap();
        assert!(!sent.contains("forbidden-puuid-1"));

        // A game the player is not in names no row, linked or not.
        let other = export_game(&detail(), &catalog(), "someone-else", &[], true).unwrap();
        assert!(other.contributor_slot.is_none());
    }

    #[test]
    fn linking_keeps_the_accounts_key_and_offers_recent_games_once() {
        let directory = tempfile::tempdir().unwrap();
        let state = CollectorState::new(directory.path().to_path_buf()).unwrap();
        state
            .update(|settings| settings.device_token = Some("anonymous".to_string()))
            .unwrap();
        assert!(!state.account_linked());
        assert!(!state.take_resend_own().unwrap());

        state.link_account("account-key".to_string()).unwrap();
        let reopened = CollectorState::new(directory.path().to_path_buf()).unwrap();
        assert!(reopened.account_linked());
        assert_eq!(
            reopened.read(|settings| settings.device_token.clone()),
            Some("account-key".to_string())
        );
        assert!(reopened.take_resend_own().unwrap());
        assert!(!reopened.take_resend_own().unwrap());
    }

    #[test]
    fn a_refused_or_dropped_key_ends_the_link() {
        let directory = tempfile::tempdir().unwrap();
        let state = CollectorState::new(directory.path().to_path_buf()).unwrap();
        state.link_account("account-key".to_string()).unwrap();
        state.forget_device_token().unwrap();
        assert!(!state.account_linked());
        assert!(!state.take_resend_own().unwrap());
        let reopened = CollectorState::new(directory.path().to_path_buf()).unwrap();
        assert!(!reopened.account_linked());
        assert_eq!(reopened.read(|settings| settings.device_token.clone()), None);
    }

    #[test]
    fn the_link_reply_is_read_as_pending_issued_or_expired() {
        assert_eq!(parse_link_answer(202, r#"{"status":"pending"}"#), Ok(LinkAnswer::Pending));
        assert_eq!(
            parse_link_answer(200, r#"{"deviceToken":"key"}"#),
            Ok(LinkAnswer::Issued("key".to_string()))
        );
        assert_eq!(
            parse_link_answer(400, r#"{"error":"invalid or expired code"}"#),
            Ok(LinkAnswer::Expired)
        );
        // An outage or a rate limit is not a verdict on the code.
        assert!(parse_link_answer(429, "").is_err());
        assert!(parse_link_answer(503, "").is_err());
        assert!(parse_link_answer(200, "{}").is_err());
    }

    #[test]
    fn link_routes_sit_on_the_api_base() {
        assert_eq!(
            api_endpoint(None, LINK_CODE_PATH).unwrap(),
            "https://wasfun.lol/api/device/code"
        );
        assert_eq!(
            api_endpoint(None, LINK_TOKEN_PATH).unwrap(),
            "https://wasfun.lol/api/device/token"
        );
    }

    #[test]
    fn a_round_carries_the_level_of_its_first_sight() {
        let mut picks = Vec::new();
        record_offer(&mut picks, 1, offer(["dropkick", "goliath", "eureka"]), 0.9, START + 180_000, None, Some(3));
        // A reroll a level later keeps the level the screen was first seen at.
        record_offer(&mut picks, 1, offer(["dropkick", "tank-engine", "eureka"]), 0.9, START + 190_000, None, Some(4));
        record_offer(&mut picks, 2, offer(["heavy-hitter", "", "eureka"]), 0.8, START + 500_000, None, None);

        let export = export_game(&detail(), &catalog(), "forbidden-puuid-1", &picks, false).unwrap();
        let rounds = export.contributor_rounds.unwrap();
        assert_eq!(rounds[0].champ_level, Some(3));
        assert_eq!(rounds[1].champ_level, None);
        let serialized = serde_json::to_value(&rounds).unwrap();
        assert_eq!(serialized[0]["champLevel"], 3);
        assert!(serialized[1].get("champLevel").is_none());
    }

    fn reading(game_seconds: u32, crit_chance: f64) -> StatSample {
        StatSample {
            champ_level: 3,
            game_seconds,
            item_ids: vec![3031],
            rune_ids: vec![],
            stats: std::collections::BTreeMap::from([("critChance".to_string(), crit_chance)]),
        }
    }

    #[test]
    fn a_game_carries_the_stat_readings_of_its_screens_and_its_end() {
        let mut live = LiveStats::default();
        // The game before: its last reading belongs to that game only.
        live.note(reading(900, 0.25), START - 600_000);
        // This game's clock read zero 90 s after the game was created.
        let zero = START + 90_000;
        live.note(reading(88, 0.0), zero + 88_000);
        live.note_screen(1, START + 180_000);
        live.note(reading(900, 1.0), zero + 900_000);
        // The next game has started before this one is exported.
        live.note(reading(30, 0.5), START + 1_800_000);

        let mut picks = Vec::new();
        record_offer(&mut picks, 1, offer(["dropkick", "goliath", "eureka"]), 0.9, START + 180_000, None, Some(3));
        record_offer(&mut picks, 2, offer(["heavy-hitter", "", "eureka"]), 0.8, START + 500_000, None, None);
        let mut export = export_game(&detail(), &catalog(), "forbidden-puuid-1", &picks, false).unwrap();
        live.attach(&mut export, START);

        let rounds = export.contributor_rounds.clone().unwrap();
        assert_eq!(rounds[0].live_stats, Some(reading(88, 0.0)));
        // No reading was current when the second screen showed: unknown, not a guess.
        assert_eq!(rounds[1].live_stats, None);
        assert_eq!(export.contributor_final_stats, Some(reading(900, 1.0)));

        let sent = serde_json::to_value(&export).unwrap();
        assert_eq!(sent["contributorRounds"][0]["liveStats"]["stats"]["critChance"], 0.0);
        assert!(sent["contributorRounds"][1].get("liveStats").is_none());
        assert_eq!(sent["contributorFinalStats"]["gameSeconds"], 900);
    }

    #[test]
    fn a_stale_reading_is_not_taken_for_a_screen_and_none_leaves_the_export_bare() {
        let mut live = LiveStats::default();
        live.note(reading(88, 0.0), START + 100_000);
        live.note_screen(1, START + 100_000 + SAMPLE_FRESH_MS + 1);
        assert!(live.screens.is_empty());

        let mut export = export_game(&detail(), &catalog(), "forbidden-puuid-1", &[], true).unwrap();
        LiveStats::default().attach(&mut export, START);
        assert!(export.contributor_final_stats.is_none());
        assert!(serde_json::to_value(&export).unwrap().get("contributorFinalStats").is_none());

        // A game that names no row of the uploader's carries no reading either.
        let mut other = export_game(&detail(), &catalog(), "someone-else", &[], false).unwrap();
        live.attach(&mut other, START);
        assert!(other.contributor_final_stats.is_none());
    }

    #[test]
    fn a_game_without_the_contributor_or_screens_carries_no_rounds() {
        let export = export_game(&detail(), &catalog(), "someone-else", &[], false).unwrap();

        assert!(export.contributor_rounds.is_none());
        assert!(export.contributor_slot.is_none());
    }

    #[test]
    fn a_reroll_adds_a_screen_and_a_repeat_adds_nothing() {
        let mut picks = Vec::new();
        record_offer(&mut picks, 1, offer(["a", "b", "c"]), 0.9, START, None, None);
        record_offer(&mut picks, 1, offer(["a", "b", "c"]), 0.9, START + 1000, None, None);
        record_offer(&mut picks, 1, offer(["a", "d", "c"]), 0.7, START + 5000, None, None);
        record_offer(&mut picks, 2, offer(["e", "f", "g"]), 1.0, START + 300_000, None, None);

        assert_eq!(picks.len(), 2);
        assert_eq!(picks[0].offers.len(), 2);
        assert_eq!(picks[0].ocr_confidence, 0.7);
        assert_eq!(picks[0].first_seen_epoch_ms, START);
    }

    fn grades(tiers: [&str; 3], version: &str) -> Option<ShownGrades> {
        Some(ShownGrades {
            tiers: tiers
                .iter()
                .map(|tier| (!tier.is_empty()).then(|| tier.to_string()))
                .collect(),
            version: version.to_string(),
        })
    }

    #[test]
    fn the_grades_follow_the_latest_offer_and_reach_the_round() {
        let mut picks = Vec::new();
        record_offer(&mut picks, 1, offer(["a", "b", "c"]), 0.9, START, None, None);
        // The site's grades arrive after the first sight of the same offer.
        let site = grades(["S+", "", "B"], "aramkit:26.22:2026-11-14");
        record_offer(&mut picks, 1, offer(["a", "b", "c"]), 0.9, START + 1000, site.clone(), None);
        // The same offer again without grades keeps the ones it has.
        record_offer(&mut picks, 1, offer(["a", "b", "c"]), 0.9, START + 2000, None, None);
        assert_eq!(picks[0].grades, site);
        // A reroll takes the new screen's grades.
        let after = grades(["S+", "A", "B"], "aramkit:26.22:2026-11-14");
        record_offer(&mut picks, 1, offer(["a", "d", "c"]), 0.9, START + 5000, after.clone(), None);
        assert_eq!(picks[0].grades, after);

        let rounds = rounds_for_game(&picks, START, 1265, &["d".to_string()]);
        assert_eq!(
            rounds[0].shown_tiers,
            Some(vec![Some("S+".to_string()), Some("A".to_string()), Some("B".to_string())])
        );
        assert_eq!(rounds[0].tier_version.as_deref(), Some("aramkit:26.22:2026-11-14"));
        let sent = serde_json::to_value(&rounds[0]).unwrap();
        assert_eq!(sent["shownTiers"], json!(["S+", "A", "B"]));
        assert_eq!(sent["tierVersion"], json!("aramkit:26.22:2026-11-14"));
    }

    #[test]
    fn grades_that_do_not_fit_the_offer_are_dropped() {
        let read = offer(["a", "", "c"]);
        let tiers = |list: [Option<&str>; 3]| Some(list.iter().map(|t| t.map(str::to_string)).collect::<Vec<_>>());
        let version = || Some("aramkit:26.22:2026-11-14".to_string());
        assert!(shown_grades(&read, tiers([Some("S"), None, Some("C")]), version()).is_some());
        // A letter on the unread card, an unknown letter, a short list.
        assert!(shown_grades(&read, tiers([Some("S"), Some("A"), Some("C")]), version()).is_none());
        assert!(shown_grades(&read, tiers([Some("D"), None, Some("C")]), version()).is_none());
        assert!(shown_grades(&read, Some(vec![None, None]), version()).is_none());
        // No grades, no table name, or a table name that is not plain text.
        assert!(shown_grades(&read, None, version()).is_none());
        assert!(shown_grades(&read, tiers([None, None, None]), None).is_none());
        assert!(shown_grades(&read, tiers([None, None, None]), Some("bad name!".to_string())).is_none());
        assert!(shown_grades(&read, tiers([None, None, None]), Some("x".repeat(81))).is_none());
        // A round without grades sends neither field.
        let rounds = rounds_for_game(
            &[RecordedPick {
                screen: 1,
                offers: vec![read.clone()],
                ocr_confidence: 0.67,
                first_seen_epoch_ms: START,
                grades: None,
                champ_level: None,
            }],
            START,
            1265,
            &[],
        );
        let sent = serde_json::to_value(&rounds[0]).unwrap();
        assert!(sent.get("shownTiers").is_none());
        assert!(sent.get("tierVersion").is_none());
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
        assert!(settings.accepted());
        // An opt-in yes from before the terms were required asks again.
        settings.consent_version = CONSENT_VERSION - 1;
        assert!(!settings.accepted());
        assert!(!CollectorSettings::default().accepted());
    }

    #[test]
    fn settings_from_the_opt_in_version_still_load() {
        let old = r#"{"consent":false,"consentVersion":1,"paused":true,"asked":true,"exportDate":"2026-10-28","exportedToday":3,"sentGames":["abc"]}"#;
        let settings: CollectorSettings = serde_json::from_str(old).unwrap();
        assert!(!settings.accepted());
        assert_eq!(settings.sent_games, VecDeque::from(["abc".to_string()]));
    }

    #[test]
    fn a_read_that_fails_after_a_game_was_reserved_still_queues_that_game() {
        struct SecondReadFails(std::sync::Mutex<usize>);
        impl GameReads for SecondReadFails {
            async fn history(&self, _puuid: &str) -> Result<serde_json::Value, String> {
                Err("not read".to_string())
            }
            async fn game(&self, _game_id: &str) -> Result<serde_json::Value, String> {
                let mut reads = self.0.lock().unwrap();
                *reads += 1;
                if *reads == 1 { Ok(detail()) } else { Err("client gone".to_string()) }
            }
            async fn in_game(&self) -> Result<bool, String> {
                Ok(false)
            }
        }
        let temp = tempfile::tempdir().unwrap();
        let state = CollectorState::new(temp.path().to_path_buf()).unwrap();
        let mut runtime = CollectorRuntime::default();
        runtime.pending = VecDeque::from(["1".to_string(), "2".to_string()]);

        let result = tokio::runtime::Builder::new_current_thread()
            .build()
            .unwrap()
            .block_on(read_pending_games(
                &state,
                &SecondReadFails(std::sync::Mutex::new(0)),
                &mut runtime,
                &catalog(),
                "forbidden-puuid-1",
            ));

        assert_eq!(result, Err("client gone".to_string()));
        assert!(state.read(|settings| settings.sent_games.contains(&game_hash("1"))));
        assert_eq!(state.queue.queued_count(), 1);
        // The game that failed leaves this round; the next history read offers it again.
        assert!(runtime.pending.is_empty());
        assert!(!state.read(|settings| settings.sent_games.contains(&game_hash("2"))));
    }

    #[test]
    fn a_game_that_never_reads_does_not_block_the_games_behind_it() {
        struct FirstGameNeverReads;
        impl GameReads for FirstGameNeverReads {
            async fn history(&self, _puuid: &str) -> Result<serde_json::Value, String> {
                Err("not read".to_string())
            }
            async fn game(&self, game_id: &str) -> Result<serde_json::Value, String> {
                if game_id == "1" { Err("404 Not Found".to_string()) } else { Ok(detail()) }
            }
            async fn in_game(&self) -> Result<bool, String> {
                Ok(false)
            }
        }
        let temp = tempfile::tempdir().unwrap();
        let state = CollectorState::new(temp.path().to_path_buf()).unwrap();
        let mut runtime = CollectorRuntime::default();
        runtime.pending = VecDeque::from(["1".to_string(), "2".to_string()]);
        let tokio = tokio::runtime::Builder::new_current_thread().build().unwrap();

        for _ in 0..2 {
            let _ = tokio.block_on(read_pending_games(
                &state,
                &FirstGameNeverReads,
                &mut runtime,
                &catalog(),
                "forbidden-puuid-1",
            ));
        }

        assert!(state.read(|settings| settings.sent_games.contains(&game_hash("2"))));
        assert_eq!(state.queue.queued_count(), 1);
        // The unreadable game is not marked sent: the next history read offers it again.
        assert!(!state.read(|settings| settings.sent_games.contains(&game_hash("1"))));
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
    fn queues_teammates_games_de_identified_once_and_leaves_the_players_own_alone() {
        let temp = tempfile::tempdir().unwrap();
        let state = CollectorState::new(temp.path().to_path_buf()).unwrap();
        let page = detail();
        // Not before the terms are accepted and the lists are in.
        assert_eq!(state.queue_teammate_games(&[page.clone()], None).unwrap(), 0);
        state.accept().unwrap();
        assert_eq!(state.queue_teammate_games(&[page.clone()], None).unwrap(), 0);
        *state.catalog.lock().unwrap() = Some(catalog());

        // A game the player is in is theirs to share, with their augment screens.
        assert_eq!(
            state.queue_teammate_games(&[page.clone()], Some("forbidden-puuid-1")).unwrap(),
            0
        );
        assert_eq!(state.queue_teammate_games(&[page.clone(), page.clone()], Some("me")).unwrap(), 1);
        assert_eq!(state.queue.queued_count(), 1);
        // Sent once.
        assert_eq!(state.queue_teammate_games(&[page.clone()], Some("me")).unwrap(), 0);
        let batch = std::fs::read_dir(temp.path().join("telemetry-queue"))
            .unwrap()
            .flatten()
            .map(|entry| entry.path())
            .find(|path| path.to_string_lossy().ends_with(".json.gz"))
            .map(|path| {
                use std::io::Read;
                let mut text = String::new();
                flate2::read::GzDecoder::new(std::fs::File::open(path).unwrap())
                    .read_to_string(&mut text)
                    .unwrap();
                text
            })
            .expect("a queued batch");
        assert!(batch.contains("\"source\":\"snowball\""));
        for forbidden in ["forbidden-puuid", "Forbidden Riot", "Forbidden Summoner", "991240001"] {
            assert!(!batch.contains(forbidden), "{forbidden}");
        }
    }

    #[test]
    fn teammates_games_have_their_own_daily_limit() {
        let temp = tempfile::tempdir().unwrap();
        let state = CollectorState::new(temp.path().to_path_buf()).unwrap();
        for index in 0..TEAMMATE_DAILY_LIMIT {
            assert!(state.reserve_teammate_export(&format!("mate-{index}")).unwrap());
        }
        assert!(!state.reserve_teammate_export("one-more").unwrap());
        // The player's own games still have theirs.
        assert!(state.reserve_export("own").unwrap());
    }

    /// A client with one history page per player and the fixture game under
    /// any id, on the patch the id's first digits name ("1622-7" is 16.22).
    struct WideClient {
        in_game_after: usize,
        reads: std::sync::Mutex<Vec<String>>,
    }

    impl WideClient {
        fn new() -> Self {
            Self { in_game_after: usize::MAX, reads: std::sync::Mutex::new(Vec::new()) }
        }

        fn page(game_id: &str) -> serde_json::Value {
            let mut page = detail();
            let (major, minor) = game_id.split_at(2);
            page["gameVersion"] = format!("{major}.{}.1.1", &minor[..2]).into();
            page["gameId"] = game_id.into();
            page
        }
    }

    impl GameReads for WideClient {
        async fn history(&self, puuid: &str) -> Result<serde_json::Value, String> {
            self.reads.lock().unwrap().push(format!("history {puuid}"));
            if puuid == "private" {
                return Err("403 Forbidden".to_string());
            }
            let rows = ["1623-1", "1622-2", "1623-3"]
                .map(|id| {
                    let page = Self::page(&format!("{id}-{puuid}"));
                    serde_json::json!({
                        "gameId": page["gameId"], "queueId": page["queueId"],
                        "gameMode": page["gameMode"], "gameVersion": page["gameVersion"],
                    })
                });
            Ok(serde_json::json!({ "games": { "games": rows } }))
        }

        async fn game(&self, game_id: &str) -> Result<serde_json::Value, String> {
            self.reads.lock().unwrap().push(format!("game {game_id}"));
            Ok(Self::page(game_id))
        }

        async fn in_game(&self) -> Result<bool, String> {
            Ok(self.reads.lock().unwrap().len() >= self.in_game_after)
        }
    }

    fn wide_state() -> (tempfile::TempDir, CollectorState) {
        let temp = tempfile::tempdir().unwrap();
        let state = CollectorState::new(temp.path().to_path_buf()).unwrap();
        (temp, state)
    }

    fn run<T>(future: impl std::future::Future<Output = T>) -> T {
        tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(future)
    }

    fn queued_text(directory: &std::path::Path) -> String {
        use std::io::Read;
        std::fs::read_dir(directory.join("telemetry-queue"))
            .unwrap()
            .flatten()
            .map(|entry| entry.path())
            .filter(|path| path.to_string_lossy().ends_with(".json.gz"))
            .map(|path| {
                let mut text = String::new();
                flate2::read::GzDecoder::new(std::fs::File::open(path).unwrap())
                    .read_to_string(&mut text)
                    .unwrap();
                text
            })
            .collect()
    }

    #[test]
    fn the_wide_lane_sends_only_newest_patch_games_without_anyones_identity() {
        let (temp, state) = wide_state();
        let client = WideClient::new();
        let mut wide = WideRuntime::default();
        wide.frontier.push_back(("seed".to_string(), 1));

        run(read_wide_games(&state, &client, &mut wide, &catalog())).unwrap();

        // The history, then the two 16.23 games; the 16.22 game page is never asked for.
        assert_eq!(
            *client.reads.lock().unwrap(),
            ["history seed", "game 1623-1-seed", "game 1623-3-seed"]
        );
        assert_eq!(wide.newest_patch, Some((26, 23)));
        assert_eq!(state.read(|settings| settings.wide_exported_today), 2);
        let batch = queued_text(temp.path());
        assert_eq!(batch.matches("\"source\":\"snowball\"").count(), 2);
        assert!(batch.contains("\"patch\":\"26.23\""));
        for forbidden in ["forbidden-puuid", "Forbidden Riot", "Forbidden Summoner", "991240001", "seed"] {
            assert!(!batch.contains(forbidden), "{forbidden}");
        }
        // The players of those games wait one step further out, each once.
        let waiting = wide.frontier.iter().cloned().collect::<Vec<_>>();
        assert_eq!(waiting.len(), players_of(&detail()).len());
        assert!(waiting.iter().all(|(_, depth)| *depth == 2));
    }

    #[test]
    fn the_wide_lane_stops_two_steps_out_and_reads_nobody_twice() {
        let (_temp, state) = wide_state();
        let client = WideClient::new();
        let mut wide = WideRuntime::default();
        wide.frontier.push_back(("far".to_string(), WIDE_DEPTH));

        run(read_wide_games(&state, &client, &mut wide, &catalog())).unwrap();

        // Games two steps out are sent, but their players are not queued.
        assert_eq!(state.read(|settings| settings.wide_exported_today), 2);
        assert!(wide.frontier.is_empty());

        wide.add_players(&detail(), 1);
        let once = wide.frontier.len();
        wide.add_players(&detail(), 1);
        assert_eq!(wide.frontier.len(), once);
    }

    #[test]
    fn the_wide_lane_stops_reading_when_the_player_starts_a_game() {
        let (_temp, state) = wide_state();
        let mut client = WideClient::new();
        client.in_game_after = 2; // after the history and the first game page
        let mut wide = WideRuntime::default();
        wide.frontier.push_back(("seed".to_string(), 1));

        run(read_wide_games(&state, &client, &mut wide, &catalog())).unwrap();

        assert_eq!(*client.reads.lock().unwrap(), ["history seed", "game 1623-1-seed"]);
        // The page read as the game started is kept for later, not sent.
        assert_eq!(state.read(|settings| settings.wide_exported_today), 0);
        assert_eq!(wide.pending.len(), 2);
    }

    #[test]
    fn a_private_history_drops_that_player_and_the_lane_goes_on() {
        let (_temp, state) = wide_state();
        let client = WideClient::new();
        let mut wide = WideRuntime::default();
        wide.frontier.push_back(("private".to_string(), 1));
        wide.frontier.push_back(("next".to_string(), 2));

        // Skips the private player and collects the next player in the same tick.
        run(read_wide_games(&state, &client, &mut wide, &catalog())).unwrap();

        assert_eq!(state.read(|settings| settings.wide_exported_today), 2);
        assert_eq!(
            *client.reads.lock().unwrap(),
            ["history private", "history next", "game 1623-1-next", "game 1623-3-next"]
        );
    }

    #[test]
    fn all_private_histories_in_a_tick_return_error_and_advance_frontier() {
        let (_temp, state) = wide_state();
        let client = WideClient::new();
        let mut wide = WideRuntime::default();
        for _ in 0..WIDE_HISTORIES_PER_TICK {
            wide.frontier.push_back(("private".to_string(), 1));
        }
        wide.frontier.push_back(("later".to_string(), 1));

        assert!(run(read_wide_games(&state, &client, &mut wide, &catalog())).is_err());
        assert_eq!(wide.frontier.len(), 1);
        run(read_wide_games(&state, &client, &mut wide, &catalog())).unwrap();
        assert_eq!(state.read(|settings| settings.wide_exported_today), 2);
    }

    #[test]
    fn client_disconnect_after_history_error_aborts_wide_lane_immediately() {
        struct DisconnectAfterHistoryError {
            reads: std::sync::Mutex<Vec<String>>,
        }
        impl GameReads for DisconnectAfterHistoryError {
            async fn history(&self, puuid: &str) -> Result<serde_json::Value, String> {
                self.reads.lock().unwrap().push(format!("history {puuid}"));
                Err("connection refused".to_string())
            }
            async fn game(&self, _game_id: &str) -> Result<serde_json::Value, String> {
                unreachable!()
            }
            async fn in_game(&self) -> Result<bool, String> {
                Err("lcu gone".to_string())
            }
        }
        let (_temp, state) = wide_state();
        let client = DisconnectAfterHistoryError {
            reads: std::sync::Mutex::new(Vec::new()),
        };
        let mut wide = WideRuntime::default();
        wide.frontier.push_back(("first".to_string(), 1));
        wide.frontier.push_back(("second".to_string(), 1));

        assert_eq!(
            run(read_wide_games(&state, &client, &mut wide, &catalog())),
            Err("connection refused".to_string())
        );
        assert_eq!(*client.reads.lock().unwrap(), ["history first"]);
        assert_eq!(wide.frontier.len(), 1);
    }

    #[test]
    fn switching_credentials_clears_cached_session_state() {
        let mut runtime = CollectorRuntime::default();
        let first = LeagueClientCredentials {
            port: 51111,
            auth_token: "token-a".to_string(),
        };
        let second = LeagueClientCredentials {
            port: 51112,
            auth_token: "token-b".to_string(),
        };

        runtime.sync_credentials(&first);
        runtime.puuid = Some("puuid-a".to_string());
        runtime.pending.push_back("123".to_string());
        runtime.wide.seeded = true;
        runtime.wide.frontier.push_back(("mate".to_string(), 1));

        // Same credentials keep cached session state intact.
        runtime.sync_credentials(&first);
        assert_eq!(runtime.puuid.as_deref(), Some("puuid-a"));
        assert_eq!(runtime.pending.len(), 1);
        assert!(runtime.wide.seeded);

        // Switching account/client port or token clears stale session state.
        runtime.sync_credentials(&second);
        assert_eq!(runtime.credentials.as_ref(), Some(&second));
        assert_eq!(runtime.puuid, None);
        assert!(runtime.pending.is_empty());
        assert!(!runtime.wide.seeded);
        assert!(runtime.wide.frontier.is_empty());
    }

    #[test]
    fn the_wide_lane_has_its_own_daily_limit_and_reads_nothing_past_it() {
        let (_temp, state) = wide_state();
        for index in 0..WIDE_DAILY_LIMIT {
            assert!(state.reserve_wide_export(&format!("wide-{index}")).unwrap());
        }
        assert!(!state.reserve_wide_export("one-more").unwrap());
        // The other two limits are untouched.
        assert!(state.reserve_export("own").unwrap());
        assert!(state.reserve_teammate_export("mate").unwrap());

        let client = WideClient::new();
        let mut wide = WideRuntime::default();
        wide.frontier.push_back(("seed".to_string(), 1));
        run(read_wide_games(&state, &client, &mut wide, &catalog())).unwrap();
        assert!(client.reads.lock().unwrap().is_empty());
    }

    #[test]
    fn games_the_teammate_table_read_seed_the_wide_lane_with_ids_only() {
        let (_temp, state) = wide_state();
        state.accept().unwrap();
        *state.catalog.lock().unwrap() = Some(catalog());
        assert_eq!(state.queue_teammate_games(&[detail()], Some("me")).unwrap(), 1);
        let seeds = state.wide_seeds.lock().unwrap();
        assert_eq!(seeds.len(), 1);
        assert_eq!(seeds[0].as_object().unwrap().len(), 1);
        assert_eq!(players_of(&seeds[0]), players_of(&detail()));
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
