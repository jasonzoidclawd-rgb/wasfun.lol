use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct LeagueClientCredentials {
    pub port: u16,
    pub auth_token: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum NormalizedGameflowPhase {
    None,
    Lobby,
    Matchmaking,
    ReadyCheck,
    ChampSelect,
    GameStart,
    InProgress,
    Reconnect,
    WaitingForStats,
    PreEndOfGame,
    EndOfGame,
    Unknown,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct GameflowState {
    pub raw_phase: Option<String>,
    pub phase: NormalizedGameflowPhase,
    pub live_capture_allowed: bool,
    pub blocks_background_collection: bool,
}

const READONLY_GAMEFLOW_PATHS: [&str; 3] = [
    "/lol-gameflow/v1/gameflow-phase",
    "/lol-gameflow/v1/session",
    "/lol-champ-select/v1/session",
];

pub(crate) fn parse_lockfile_content(content: &str) -> Option<LeagueClientCredentials> {
    let parts: Vec<&str> = content.trim().split(':').collect();
    if parts.len() < 5 {
        return None;
    }
    let port = parts.get(2)?.parse().ok()?;
    let auth_token = parts.get(3)?.trim();
    if auth_token.is_empty() {
        return None;
    }
    Some(LeagueClientCredentials {
        port,
        auth_token: auth_token.to_string(),
    })
}

pub(crate) fn parse_lockfile(path: &Path) -> Option<LeagueClientCredentials> {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|content| parse_lockfile_content(&content))
}

pub(crate) fn parse_command_line_credentials(
    command_line: &str,
) -> Option<LeagueClientCredentials> {
    let tokens = tokenize_command_line(command_line);
    let auth_token = extract_flag_value(&tokens, "--remoting-auth-token")?;
    if auth_token.trim().is_empty() {
        return None;
    }
    let port = extract_flag_value(&tokens, "--app-port")?.parse().ok()?;
    Some(LeagueClientCredentials { port, auth_token })
}

pub(crate) fn parse_log_credentials(log_contents: &str) -> Option<LeagueClientCredentials> {
    parse_command_line_credentials(log_contents).or_else(|| parse_local_auth_url(log_contents))
}

/// The first folder whose credentials answer on their port. The client writes
/// `lockfile` when it starts and deletes it on a clean exit, so a folder
/// without one has no running client; when the lockfile is there but
/// unreadable, the client's logs carry the same port and token. A crash leaves
/// a stale lockfile behind, and with no process check the port is the only
/// sign that the client is still running. A lockfile whose port does not
/// answer falls back to the same folder's logs: the China client (WeGame)
/// can leave a lockfile from an earlier start while the running client's
/// port and token are only in its log.
pub(crate) fn discover_credentials_in(
    directories: &[PathBuf],
    is_live: impl Fn(u16) -> bool,
) -> Option<LeagueClientCredentials> {
    discover_client_in(directories, &[], is_live).map(|(_, credentials)| credentials)
}

/// `discover_credentials_in`, with the folder the credentials came from.
/// A China client folder is also read without a lockfile: other China-server
/// tools find that client from `LeagueClientUx.log` alone when there is none
/// (aramgg's manual folder fallback; not yet seen on a China install by us).
/// The port must still answer.
fn discover_client_in(
    directories: &[PathBuf],
    china_directories: &[PathBuf],
    is_live: impl Fn(u16) -> bool,
) -> Option<(PathBuf, LeagueClientCredentials)> {
    directories.iter().find_map(|directory| {
        let from_logs = || {
            discover_credentials_from_logs(directory)
                .filter(|credentials| is_live(credentials.port))
        };
        let credentials = if directory.join("lockfile").is_file() {
            parse_lockfile(&directory.join("lockfile"))
                .filter(|credentials| is_live(credentials.port))
                .or_else(from_logs)
        } else if is_china_client_directory(directory, china_directories) {
            from_logs()
        } else {
            None
        };
        credentials.map(|credentials| (directory.clone(), credentials))
    })
}

/// The running client's credentials, and whether it is the China client.
pub(crate) struct FoundClient {
    pub credentials: LeagueClientCredentials,
    pub china: bool,
}

/// `discover_lcu_credentials`, telling the China client apart, for the one
/// client write (the item-set list), which the overlay does not make there
/// (owner decision 2026-12-13: China-server support reads only, until it has
/// been tried on a China account).
pub(crate) fn discover_lcu_client() -> Option<FoundClient> {
    let china_directories = tencent_install_directories(&tencent_install_roots());
    discover_client_in(
        &league_install_directories(),
        &china_directories,
        local_port_is_open,
    )
    .map(|(directory, credentials)| FoundClient {
        china: is_china_client_directory(&directory, &china_directories),
        credentials,
    })
}

/// A folder is the China client's when Tencent's registry or the usual WeGame
/// folders name it, or when its path carries the China install's names (the
/// folder a player names in settings.json is only known by its path). When in
/// doubt it counts as China, which only turns the item-set write off.
pub(crate) fn is_china_client_directory(directory: &Path, china_directories: &[PathBuf]) -> bool {
    if china_directories.iter().any(|china| china == directory) {
        return true;
    }
    let path = directory.to_string_lossy().to_lowercase();
    ["英雄联盟", "wegame", "tencent"]
        .iter()
        .any(|name| path.contains(name))
}

/// The client is found through files only: the lockfile it writes in its
/// install folder, located from Riot's install metadata (and, for the China
/// client, Tencent's InstallPath registry value). Nothing here lists, opens
/// or reads another process, so the game process is never touched.
pub(crate) fn discover_lcu_credentials() -> Option<LeagueClientCredentials> {
    discover_credentials_in(&league_install_directories(), local_port_is_open)
}

fn local_port_is_open(port: u16) -> bool {
    let address = std::net::SocketAddr::from(([127, 0, 0, 1], port));
    std::net::TcpStream::connect_timeout(&address, std::time::Duration::from_millis(100)).is_ok()
}

/// Install folders to search, most specific first: those Riot's own metadata
/// names, then the default locations.
pub(crate) fn league_install_directories() -> Vec<PathBuf> {
    league_install_directories_with(client_dir_override())
}

/// `league_install_directories` with the settings folder passed in. The named
/// folder is searched first, and also in its `LeagueClient` folder, so a
/// player can name a China client's install folder as it is.
fn league_install_directories_with(client_dir: Option<PathBuf>) -> Vec<PathBuf> {
    let mut directories = Vec::new();
    if let Some(client_dir) = client_dir {
        directories.extend(tencent_install_directories(&[client_dir]));
    }
    for root in riot_metadata_roots() {
        directories.extend(install_directories_from_metadata(&root));
    }
    directories.extend(default_lcu_directories());
    directories.extend(tencent_install_directories(&tencent_install_roots()));

    let mut unique: Vec<PathBuf> = Vec::new();
    for directory in directories
        .into_iter()
        .flat_map(|directory| expand_install_directory(&directory))
    {
        if !unique.contains(&directory) {
            unique.push(directory);
        }
    }
    unique
}

/// The folders Riot's metadata files name for League: the product settings
/// file's `product_install_full_path`, then `RiotClientInstalls.json`'s
/// `associated_client` keys.
pub(crate) fn install_directories_from_metadata(root: &Path) -> Vec<PathBuf> {
    let mut directories = Vec::new();
    if let Ok(content) = std::fs::read_to_string(product_settings_path(root)) {
        directories.extend(parse_product_settings_install_path(&content));
    }
    if let Ok(content) = std::fs::read_to_string(root.join("RiotClientInstalls.json")) {
        directories.extend(parse_riot_client_installs(&content));
    }
    directories
}

pub(crate) fn parse_product_settings_install_path(content: &str) -> Option<PathBuf> {
    content.lines().find_map(|line| {
        let value = line.trim().strip_prefix("product_install_full_path:")?;
        let value = trim_quotes(value.trim());
        (!value.is_empty()).then(|| PathBuf::from(value))
    })
}

pub(crate) fn parse_riot_client_installs(content: &str) -> Vec<PathBuf> {
    let Ok(installs) = serde_json::from_str::<serde_json::Value>(content) else {
        return Vec::new();
    };
    installs
        .get("associated_client")
        .and_then(serde_json::Value::as_object)
        .map(|clients| {
            clients
                .keys()
                .filter(|path| path.to_lowercase().contains("league of legends"))
                .map(|path| PathBuf::from(path.trim_end_matches(['/', '\\'])))
                .collect()
        })
        .unwrap_or_default()
}

/// On macOS the metadata names the app bundle; the lockfile and Config live
/// in `Contents/LoL` inside it.
fn expand_install_directory(directory: &Path) -> Vec<PathBuf> {
    let is_app_bundle = directory
        .extension()
        .is_some_and(|extension| extension.eq_ignore_ascii_case("app"));
    if is_app_bundle {
        vec![
            directory.join("Contents").join("LoL"),
            directory.to_path_buf(),
        ]
    } else {
        vec![directory.to_path_buf()]
    }
}

fn product_settings_path(root: &Path) -> PathBuf {
    root.join("Metadata")
        .join("league_of_legends.live")
        .join("league_of_legends.live.product_settings.yaml")
}

/// The client's display language (`zh_TW`, `ko_KR`, ...), read from its
/// settings files: Riot's product settings, then each install folder's
/// `Config/LeagueClientSettings.yaml`.
pub(crate) fn detect_client_locale() -> Option<String> {
    let mut files: Vec<PathBuf> = riot_metadata_roots()
        .iter()
        .map(|root| product_settings_path(root))
        .collect();
    files.extend(
        league_install_directories()
            .iter()
            .map(|directory| directory.join("Config").join("LeagueClientSettings.yaml")),
    );
    newest_client_locale(&files)
}

/// The Riot Client launches League with the product settings' locale, and the
/// client rewrites its own Config file from that launch value. The two can
/// disagree after a language change or a launch with another `--locale`, so
/// the most recently written file wins; on a tie the earlier file in `files`
/// does.
pub(crate) fn newest_client_locale(files: &[PathBuf]) -> Option<String> {
    let mut newest: Option<(Option<std::time::SystemTime>, String)> = None;
    for file in files {
        let Some(locale) = std::fs::read_to_string(file)
            .ok()
            .and_then(|content| parse_client_locale(&content))
        else {
            continue;
        };
        let modified = std::fs::metadata(file)
            .and_then(|metadata| metadata.modified())
            .ok();
        if newest
            .as_ref()
            .is_none_or(|(newest_modified, _)| modified > *newest_modified)
        {
            newest = Some((modified, locale));
        }
    }
    newest.map(|(_, locale)| locale)
}

/// The first `locale:` setting; `default_locale` and `available_locales`
/// lists are not the chosen language.
pub(crate) fn parse_client_locale(content: &str) -> Option<String> {
    content.lines().find_map(|line| {
        let value = line.trim().strip_prefix("locale:")?;
        let value = trim_quotes(value.trim());
        (!value.is_empty()).then(|| value.to_string())
    })
}

fn riot_metadata_roots() -> Vec<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        let program_data = std::env::var_os("PROGRAMDATA")
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from(r"C:\ProgramData"));
        vec![program_data.join("Riot Games")]
    }

    #[cfg(target_os = "macos")]
    {
        vec![PathBuf::from("/Users/Shared/Riot Games")]
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        Vec::new()
    }
}

pub(crate) fn normalize_gameflow_phase(raw_phase: Option<&str>) -> GameflowState {
    let phase = match raw_phase.unwrap_or("None") {
        "None" => NormalizedGameflowPhase::None,
        "Lobby" => NormalizedGameflowPhase::Lobby,
        "Matchmaking" => NormalizedGameflowPhase::Matchmaking,
        "ReadyCheck" => NormalizedGameflowPhase::ReadyCheck,
        "ChampSelect" => NormalizedGameflowPhase::ChampSelect,
        "GameStart" => NormalizedGameflowPhase::GameStart,
        "InProgress" => NormalizedGameflowPhase::InProgress,
        "Reconnect" => NormalizedGameflowPhase::Reconnect,
        "WaitingForStats" => NormalizedGameflowPhase::WaitingForStats,
        "PreEndOfGame" => NormalizedGameflowPhase::PreEndOfGame,
        "EndOfGame" => NormalizedGameflowPhase::EndOfGame,
        _ => NormalizedGameflowPhase::Unknown,
    };
    let live_capture_allowed = phase == NormalizedGameflowPhase::InProgress;
    let blocks_background_collection = matches!(
        phase,
        NormalizedGameflowPhase::ChampSelect
            | NormalizedGameflowPhase::GameStart
            | NormalizedGameflowPhase::InProgress
            | NormalizedGameflowPhase::Reconnect
            | NormalizedGameflowPhase::WaitingForStats
            | NormalizedGameflowPhase::PreEndOfGame
    );

    GameflowState {
        raw_phase: raw_phase.map(str::to_string),
        phase,
        live_capture_allowed,
        blocks_background_collection,
    }
}

/// How long a read from the League client or the Live Client may take. A
/// client that accepts the connection and never answers (hung, or shutting
/// down) otherwise holds the detection loop, which awaits each read, forever.
pub(crate) const LOCAL_READ_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(5);

pub(crate) fn is_allowed_gameflow_path(path: &str) -> bool {
    READONLY_GAMEFLOW_PATHS.contains(&path)
}

/// The local player's own account document, read (GET) once, only to take the
/// summoner id the item-set list is filed under when the overlay starts after
/// champion select (`item_sets.rs` `import_in_game_with`). The collector reads
/// the same path for the PUUID (`collector.rs` `CLIENT_READS`). Not part of
/// the read-only gameflow gate.
pub(crate) const CURRENT_SUMMONER_PATH: &str = "/lol-summoner/v1/current-summoner";

pub(crate) async fn get_current_summoner(
    credentials: &LeagueClientCredentials,
) -> Result<serde_json::Value, String> {
    reqwest::Client::builder()
        .danger_accept_invalid_certs(true)
        .timeout(LOCAL_READ_TIMEOUT)
        .build()
        .map_err(|error| error.to_string())?
        .get(format!(
            "https://127.0.0.1:{}{}",
            credentials.port, CURRENT_SUMMONER_PATH
        ))
        .basic_auth("riot", Some(&credentials.auth_token))
        .send()
        .await
        .map_err(|error| error.to_string())?
        .error_for_status()
        .map_err(|error| error.to_string())?
        .json()
        .await
        .map_err(|error| error.to_string())
}

/// The local player's item-set list. The one place the overlay writes to the
/// client (`item_sets.rs`); `summoner_id` is a number, so nothing else can be
/// put in the path.
pub(crate) fn item_sets_path(summoner_id: u64) -> String {
    format!("/lol-item-sets/v1/item-sets/{summoner_id}/sets")
}

pub(crate) async fn read_gameflow_state(
    credentials: &LeagueClientCredentials,
) -> Result<GameflowState, String> {
    let phase = get_allowed_lcu_json(credentials, "/lol-gameflow/v1/gameflow-phase").await?;
    Ok(normalize_gameflow_phase(phase.as_str()))
}

pub(crate) async fn get_allowed_lcu_json(
    credentials: &LeagueClientCredentials,
    path: &str,
) -> Result<serde_json::Value, String> {
    if !is_allowed_gameflow_path(path) {
        return Err("LCU path is not allowed for gameflow state".to_string());
    }

    reqwest::Client::builder()
        .danger_accept_invalid_certs(true)
        .timeout(LOCAL_READ_TIMEOUT)
        .build()
        .map_err(|error| error.to_string())?
        .get(format!("https://127.0.0.1:{}{}", credentials.port, path))
        .basic_auth("riot", Some(&credentials.auth_token))
        .send()
        .await
        .map_err(|error| error.to_string())?
        .error_for_status()
        .map_err(|error| error.to_string())?
        .json()
        .await
        .map_err(|error| error.to_string())
}

fn item_sets_request(
    credentials: &LeagueClientCredentials,
    method: reqwest::Method,
    summoner_id: u64,
) -> Result<reqwest::RequestBuilder, String> {
    Ok(reqwest::Client::builder()
        .danger_accept_invalid_certs(true)
        .timeout(std::time::Duration::from_secs(5))
        .build()
        .map_err(|error| error.to_string())?
        .request(
            method,
            format!(
                "https://127.0.0.1:{}{}",
                credentials.port,
                item_sets_path(summoner_id)
            ),
        )
        .basic_auth("riot", Some(&credentials.auth_token)))
}

/// A PUUID as the client gives it: letters, digits, `-` and `_`, so nothing
/// else can be put into a path built from it.
pub(crate) fn is_safe_puuid(puuid: &str) -> bool {
    !puuid.is_empty()
        && puuid.len() <= 128
        && puuid.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

/// History pages read per teammate at most: the second only when the first
/// holds too few Mayhem games (a player who mostly plays other modes).
pub(crate) const HISTORY_PAGES: u8 = 2;

/// A page of the history the client shows on a player's profile: 50 recent
/// games, each with only their own row. Read for the players on the player's
/// own side in champion select (`teammates.rs`); never for the other team.
pub(crate) fn match_history_path(puuid: &str, page: u8) -> Option<String> {
    (is_safe_puuid(puuid) && page < HISTORY_PAGES).then(|| {
        let begin = u32::from(page) * 50;
        format!(
            "/lol-match-history/v1/products/lol/{puuid}/matches?begIndex={begin}&endIndex={}",
            begin + 49
        )
    })
}

/// One game as the client's game page shows it, all ten players. Read for
/// games in a teammate's history (`teammates.rs`, for their share of their
/// team's damage) and by match sharing for the player's own games.
pub(crate) fn game_path(game_id: u64) -> Option<String> {
    (game_id > 0).then(|| format!("/lol-match-history/v1/games/{game_id}"))
}

async fn get_history_json(
    credentials: &LeagueClientCredentials,
    path: &str,
    timeout: std::time::Duration,
) -> Result<serde_json::Value, String> {
    reqwest::Client::builder()
        .danger_accept_invalid_certs(true)
        .timeout(timeout)
        .build()
        .map_err(|error| error.to_string())?
        .get(format!("https://127.0.0.1:{}{}", credentials.port, path))
        .basic_auth("riot", Some(&credentials.auth_token))
        .send()
        .await
        .map_err(|error| error.to_string())?
        .error_for_status()
        .map_err(|error| error.to_string())?
        .json()
        .await
        .map_err(|error| error.to_string())
}

pub(crate) async fn get_match_history(
    credentials: &LeagueClientCredentials,
    puuid: &str,
    page: u8,
    timeout: std::time::Duration,
) -> Result<serde_json::Value, String> {
    let path = match_history_path(puuid, page).ok_or("bad puuid")?;
    get_history_json(credentials, &path, timeout).await
}

pub(crate) async fn get_game(
    credentials: &LeagueClientCredentials,
    game_id: u64,
    timeout: std::time::Duration,
) -> Result<serde_json::Value, String> {
    let path = game_path(game_id).ok_or("bad game id")?;
    get_history_json(credentials, &path, timeout).await
}

/// The player's item-set list as the client keeps it.
pub(crate) async fn get_item_sets(
    credentials: &LeagueClientCredentials,
    summoner_id: u64,
) -> Result<serde_json::Value, String> {
    item_sets_request(credentials, reqwest::Method::GET, summoner_id)?
        .send()
        .await
        .map_err(|error| error.to_string())?
        .error_for_status()
        .map_err(|error| error.to_string())?
        .json()
        .await
        .map_err(|error| error.to_string())
}

/// Replaces the player's whole item-set list with `list`.
pub(crate) async fn put_item_sets(
    credentials: &LeagueClientCredentials,
    summoner_id: u64,
    list: &serde_json::Value,
) -> Result<(), String> {
    item_sets_request(credentials, reqwest::Method::PUT, summoner_id)?
        .json(list)
        .send()
        .await
        .map_err(|error| error.to_string())?
        .error_for_status()
        .map_err(|error| error.to_string())?;
    Ok(())
}

/// Where the China client (Tencent, launched from WeGame) keeps its lockfile and
/// logs: `<install>\LeagueClient`, then the install folder itself (one
/// open-source China-server tool reads the first, another both); not yet
/// checked against a running China client by us.
pub(crate) fn tencent_install_directories(roots: &[PathBuf]) -> Vec<PathBuf> {
    roots
        .iter()
        .flat_map(|root| [root.join("LeagueClient"), root.clone()])
        .collect()
}

/// China client install folders: Tencent's InstallPath registry values, then
/// the usual WeGame folders. Windows only; there is no China client for macOS.
fn tencent_install_roots() -> Vec<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        let mut roots = tencent_registry_install_paths();
        for drive in ["C", "D", "E", "F"] {
            for folder in ["英雄联盟", "英雄联盟（含经典模式）"] {
                roots.push(PathBuf::from(format!(r"{drive}:\WeGameApps\{folder}")));
            }
            roots.push(PathBuf::from(format!(
                r"{drive}:\League of Legends\英雄联盟"
            )));
        }
        roots.push(PathBuf::from(r"C:\Program Files\WeGameApps\英雄联盟"));
        roots.push(PathBuf::from(r"C:\Program Files (x86)\WeGameApps\英雄联盟"));
        // Numbered installs such as `E:\wegame\英雄联盟(26)` (aramgg's
        // troubleshooting guide lists that one): every 英雄联盟… folder there.
        for drive in ["C", "D", "E", "F"] {
            for parent in ["WeGameApps", "WeGame"] {
                roots.extend(league_folders_in(&PathBuf::from(format!(
                    r"{drive}:\{parent}"
                ))));
            }
        }
        roots
    }

    #[cfg(not(target_os = "windows"))]
    {
        Vec::new()
    }
}

/// The folders in `parent` whose name starts with 英雄联盟: a directory listing
/// only, nothing in them is opened.
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
fn league_folders_in(parent: &Path) -> Vec<PathBuf> {
    let Ok(entries) = std::fs::read_dir(parent) else {
        return Vec::new();
    };
    let mut folders: Vec<PathBuf> = entries
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| {
            path.is_dir()
                && path
                    .file_name()
                    .and_then(|name| name.to_str())
                    .is_some_and(|name| name.starts_with("英雄联盟"))
        })
        .collect();
    folders.sort();
    folders
}

/// The League client's region, from its own read-only `/riotclient/region-locale`
/// (GET). The China client answers `TENCENT` there, which other China-server
/// tools check (LeagueAkari, lol-hextech-aram-overlay: TENCENT / CN / CHINA);
/// not yet seen on a China install by us.
pub(crate) const CLIENT_REGION_PATH: &str = "/riotclient/region-locale";

pub(crate) fn is_china_region(region_locale: &serde_json::Value) -> bool {
    region_locale
        .get("region")
        .and_then(|region| region.as_str())
        .map(|region| region.trim().to_ascii_uppercase())
        .is_some_and(|region| matches!(region.as_str(), "TENCENT" | "CN" | "CHINA"))
}

pub(crate) async fn get_client_region(
    credentials: &LeagueClientCredentials,
) -> Result<serde_json::Value, String> {
    reqwest::Client::builder()
        .danger_accept_invalid_certs(true)
        .timeout(LOCAL_READ_TIMEOUT)
        .build()
        .map_err(|error| error.to_string())?
        .get(format!(
            "https://127.0.0.1:{}{}",
            credentials.port, CLIENT_REGION_PATH
        ))
        .basic_auth("riot", Some(&credentials.auth_token))
        .send()
        .await
        .map_err(|error| error.to_string())?
        .error_for_status()
        .map_err(|error| error.to_string())?
        .json()
        .await
        .map_err(|error| error.to_string())
}

/// `InstallPath` under `HKCU\SOFTWARE\Tencent\LOL` and
/// `HKLM\SOFTWARE\WOW6432Node\Tencent\LOL`: read-only registry values.
#[cfg(target_os = "windows")]
fn tencent_registry_install_paths() -> Vec<PathBuf> {
    use windows::core::{w, PCWSTR};
    use windows::Win32::System::Registry::{
        RegGetValueW, HKEY, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, RRF_RT_REG_SZ,
    };

    let keys: [(HKEY, PCWSTR); 2] = [
        (HKEY_CURRENT_USER, w!(r"SOFTWARE\Tencent\LOL")),
        (HKEY_LOCAL_MACHINE, w!(r"SOFTWARE\WOW6432Node\Tencent\LOL")),
    ];
    keys.iter()
        .filter_map(|(hive, key)| {
            let mut buffer = [0u16; 1024];
            let mut size = (buffer.len() * 2) as u32;
            let status = unsafe {
                RegGetValueW(
                    *hive,
                    *key,
                    w!("InstallPath"),
                    RRF_RT_REG_SZ,
                    None,
                    Some(buffer.as_mut_ptr().cast()),
                    Some(&mut size),
                )
            };
            if status.is_err() {
                return None;
            }
            let length = (size as usize / 2).min(buffer.len());
            let value = String::from_utf16_lossy(&buffer[..length]);
            let value = value.trim_end_matches('\0').trim();
            (!value.is_empty()).then(|| PathBuf::from(value))
        })
        .collect()
}

static CLIENT_DIR_OVERRIDE: std::sync::Mutex<Option<PathBuf>> = std::sync::Mutex::new(None);

/// The client folder the player named in settings.json (`league_client_dir`),
/// for an install none of the usual places finds (owner decision 2026-12-13:
/// China-server support, whose install folders are unverified). Empty clears it.
pub(crate) fn set_client_dir_override(directory: &str) {
    let directory = directory.trim();
    let value = (!directory.is_empty()).then(|| PathBuf::from(directory));
    if let Ok(mut current) = CLIENT_DIR_OVERRIDE.lock() {
        *current = value;
    }
}

fn client_dir_override() -> Option<PathBuf> {
    CLIENT_DIR_OVERRIDE
        .lock()
        .ok()
        .and_then(|current| current.clone())
}

fn default_lcu_directories() -> Vec<PathBuf> {
    #[cfg(target_os = "macos")]
    {
        vec![PathBuf::from(
            "/Applications/League of Legends.app/Contents/LoL",
        )]
    }

    #[cfg(target_os = "windows")]
    {
        vec![
            PathBuf::from(r"C:\Riot Games\League of Legends"),
            PathBuf::from(r"D:\Riot Games\League of Legends"),
        ]
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        Vec::new()
    }
}

fn discover_credentials_from_logs(path: &Path) -> Option<LeagueClientCredentials> {
    let mut candidates = Vec::new();
    for directory in [
        path.join("Logs").join("LeagueClient Logs"),
        path.join("Logs"),
        path.to_path_buf(),
    ] {
        let Ok(entries) = std::fs::read_dir(directory) else {
            continue;
        };
        for entry in entries.flatten() {
            let entry_path = entry.path();
            if !entry_path.is_file() {
                continue;
            }
            let file_name = entry_path
                .file_name()
                .and_then(|name| name.to_str())
                .unwrap_or("")
                .to_lowercase();
            // Logs only: the China client keeps LeagueClient*.exe in the same folder.
            if !file_name.ends_with(".log") {
                continue;
            }
            let modified = entry
                .metadata()
                .and_then(|metadata| metadata.modified())
                .ok();
            candidates.push((modified, entry_path));
        }
    }

    candidates.sort_by(|left, right| right.0.cmp(&left.0));
    // Lossy: the China client's logs can hold GBK-encoded install paths.
    candidates.into_iter().take(8).find_map(|(_, path)| {
        std::fs::read(path)
            .ok()
            .and_then(|bytes| parse_log_credentials(&String::from_utf8_lossy(&bytes)))
    })
}

fn tokenize_command_line(command_line: &str) -> Vec<String> {
    let mut tokens = Vec::new();
    let mut current = String::new();
    let mut quoted = false;

    for character in command_line.chars() {
        match character {
            '"' => quoted = !quoted,
            character if character.is_whitespace() && !quoted => {
                if !current.is_empty() {
                    tokens.push(std::mem::take(&mut current));
                }
            }
            character => current.push(character),
        }
    }
    if !current.is_empty() {
        tokens.push(current);
    }
    tokens
}

fn extract_flag_value(tokens: &[String], flag: &str) -> Option<String> {
    for (index, token) in tokens.iter().enumerate() {
        if token == flag {
            return tokens.get(index + 1).map(|value| trim_quotes(value));
        }
        if let Some(value) = token.strip_prefix(&format!("{flag}=")) {
            return Some(trim_quotes(value));
        }
    }
    None
}

fn trim_quotes(value: &str) -> String {
    value.trim_matches('"').to_string()
}

fn parse_local_auth_url(contents: &str) -> Option<LeagueClientCredentials> {
    for candidate in contents.split("https://riot:").skip(1) {
        let Some((auth_token, rest)) = candidate.split_once("@127.0.0.1:") else {
            continue;
        };
        let Ok(port) = rest
            .chars()
            .take_while(|character| character.is_ascii_digit())
            .collect::<String>()
            .parse()
        else {
            continue;
        };
        if auth_token.is_empty() {
            continue;
        }
        return Some(LeagueClientCredentials {
            port,
            auth_token: auth_token.to_string(),
        });
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    #[test]
    fn parses_lcu_lockfile_content() {
        let credentials =
            parse_lockfile_content("LeagueClient:42876:51234:secret-token:https").unwrap();

        assert_eq!(credentials.port, 51234);
        assert_eq!(credentials.auth_token, "secret-token");
    }

    #[test]
    fn rejects_bad_lockfile_content() {
        assert!(parse_lockfile_content("LeagueClient:pid:not-a-port:token:https").is_none());
        assert!(parse_lockfile_content("LeagueClient:42876:51234::https").is_none());
        assert!(parse_lockfile_content("too-short").is_none());
    }

    #[test]
    fn handles_bad_manual_directory_without_panicking() {
        let missing = std::env::temp_dir().join(format!(
            "mayhem-missing-lcu-{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));

        assert!(discover_credentials_in(&[missing], |_| true).is_none());
    }

    #[test]
    fn parses_command_line_token_and_port() {
        let credentials = parse_command_line_credentials(
            r#""C:\Riot Games\League of Legends\LeagueClientUx.exe" --app-port=61001 --remoting-auth-token=cmd-token --locale=en_US"#,
        )
        .unwrap();

        assert_eq!(credentials.port, 61001);
        assert_eq!(credentials.auth_token, "cmd-token");
    }

    #[test]
    fn parses_quoted_command_line_values() {
        let credentials = parse_command_line_credentials(
            r#"LeagueClientUx.exe --remoting-auth-token "quoted token" --app-port "61234""#,
        )
        .unwrap();

        assert_eq!(credentials.port, 61234);
        assert_eq!(credentials.auth_token, "quoted token");
    }

    #[test]
    fn parses_log_fallback_credentials() {
        let credentials = parse_log_credentials(
            "connecting to https://riot:log-token@127.0.0.1:52222/ with local auth",
        )
        .unwrap();

        assert_eq!(credentials.port, 52222);
        assert_eq!(credentials.auth_token, "log-token");
    }

    #[test]
    fn a_log_line_without_a_port_does_not_hide_a_later_one() {
        let credentials = parse_log_credentials(
            "redacted https://riot:old@127.0.0.1:<port>/\nconnecting to https://riot:log-token@127.0.0.1:52222/",
        )
        .unwrap();

        assert_eq!(credentials.port, 52222);
        assert_eq!(credentials.auth_token, "log-token");
    }

    #[test]
    fn reads_install_path_from_product_settings() {
        let content = "product_install_full_path: \"C:/Riot Games/League of Legends\"\nproduct_install_root: \"C:/Riot Games\"\nsettings:\n    locale: \"zh_TW\"\n";

        assert_eq!(
            parse_product_settings_install_path(content),
            Some(PathBuf::from("C:/Riot Games/League of Legends"))
        );
        assert_eq!(parse_product_settings_install_path("settings: {}\n"), None);
    }

    #[test]
    fn reads_league_installs_from_riot_client_installs() {
        let content = r#"{
            "associated_client": {
                "C:/Riot Games/League of Legends/": "C:/Riot Games/Riot Client/RiotClientServices.exe",
                "C:/Riot Games/VALORANT/live/": "C:/Riot Games/Riot Client/RiotClientServices.exe"
            },
            "rc_default": "C:/Riot Games/Riot Client/RiotClientServices.exe"
        }"#;

        assert_eq!(
            parse_riot_client_installs(content),
            vec![PathBuf::from("C:/Riot Games/League of Legends")]
        );
        assert!(parse_riot_client_installs("not json").is_empty());
    }

    #[test]
    fn finds_lockfile_in_folder_named_by_riot_metadata() {
        let root = tempfile::tempdir().unwrap();
        let install = tempfile::tempdir().unwrap();
        let metadata = root.path().join("Metadata").join("league_of_legends.live");
        std::fs::create_dir_all(&metadata).unwrap();
        std::fs::write(
            metadata.join("league_of_legends.live.product_settings.yaml"),
            format!(
                "product_install_full_path: \"{}\"\n",
                install.path().display()
            ),
        )
        .unwrap();
        std::fs::write(
            install.path().join("lockfile"),
            "LeagueClient:7:61333:lockfile-token:https",
        )
        .unwrap();

        let directories = install_directories_from_metadata(root.path());
        let credentials = discover_credentials_in(&directories, |_| true).unwrap();

        assert_eq!(directories, vec![install.path().to_path_buf()]);
        assert_eq!(credentials.port, 61333);
        assert_eq!(credentials.auth_token, "lockfile-token");
    }

    #[test]
    fn reads_client_logs_when_the_lockfile_is_unreadable() {
        let install = tempfile::tempdir().unwrap();
        let logs = install.path().join("Logs").join("LeagueClient Logs");
        std::fs::create_dir_all(&logs).unwrap();
        std::fs::write(install.path().join("lockfile"), "being written").unwrap();
        std::fs::write(
            logs.join("LeagueClientUx.log"),
            "League started with --app-port=61444 --remoting-auth-token=log-file-token",
        )
        .unwrap();

        let credentials =
            discover_credentials_in(&[install.path().to_path_buf()], |_| true).unwrap();

        assert_eq!(credentials.port, 61444);
        assert_eq!(credentials.auth_token, "log-file-token");
    }

    #[test]
    fn ignores_old_logs_when_the_client_has_exited() {
        let install = tempfile::tempdir().unwrap();
        let logs = install.path().join("Logs").join("LeagueClient Logs");
        std::fs::create_dir_all(&logs).unwrap();
        std::fs::write(
            logs.join("LeagueClientUx.log"),
            "League started with --app-port=61444 --remoting-auth-token=log-file-token",
        )
        .unwrap();

        assert!(discover_credentials_in(&[install.path().to_path_buf()], |_| true).is_none());
    }

    #[test]
    fn china_client_folders_are_told_apart_from_riot_ones() {
        let registry = [PathBuf::from(r"G:\Games\LOL")];
        let china = tencent_install_directories(&registry);
        assert!(is_china_client_directory(
            &registry[0].join("LeagueClient"),
            &china
        ));
        assert!(is_china_client_directory(
            &PathBuf::from(r"D:\WeGameApps\英雄联盟\LeagueClient"),
            &[]
        ));
        assert!(is_china_client_directory(
            &PathBuf::from(r"E:\Tencent\LOL"),
            &[]
        ));
        assert!(!is_china_client_directory(
            &PathBuf::from(r"C:\Riot Games\League of Legends"),
            &china
        ));
        assert!(!is_china_client_directory(
            &PathBuf::from("/Applications/League of Legends.app/Contents/LoL"),
            &china
        ));
    }

    #[test]
    fn a_china_folder_without_a_lockfile_is_read_from_its_log() {
        let install = tempfile::tempdir().unwrap();
        std::fs::write(
            install.path().join("LeagueClientUx.log"),
            "--app-port=61888 --remoting-auth-token=abc",
        )
        .unwrap();
        let directory = install.path().to_path_buf();
        let china = vec![directory.clone()];
        let (_, credentials) = discover_client_in(&[directory.clone()], &china, |_| true).unwrap();
        assert_eq!(credentials.port, 61888);
        assert!(discover_client_in(&[directory.clone()], &china, |_| false).is_none());
        // A Riot folder without a lockfile still has no running client.
        assert!(discover_client_in(&[directory], &[], |_| true).is_none());
    }

    #[test]
    fn numbered_wegame_installs_are_found_by_listing_only_league_folders() {
        let parent = tempfile::tempdir().unwrap();
        for name in ["英雄联盟(26)", "英雄联盟", "其他游戏"] {
            std::fs::create_dir(parent.path().join(name)).unwrap();
        }
        std::fs::write(parent.path().join("英雄联盟.txt"), "").unwrap();
        let found: Vec<String> = league_folders_in(parent.path())
            .iter()
            .map(|path| path.file_name().unwrap().to_string_lossy().into_owned())
            .collect();
        assert_eq!(found, vec!["英雄联盟", "英雄联盟(26)"]);
        assert!(league_folders_in(&parent.path().join("missing")).is_empty());
    }

    #[test]
    fn the_china_region_is_told_from_the_clients_region_locale() {
        assert!(is_china_region(
            &serde_json::json!({ "region": "TENCENT", "locale": "zh_CN" })
        ));
        assert!(is_china_region(&serde_json::json!({ "region": "cn" })));
        assert!(!is_china_region(
            &serde_json::json!({ "region": "TW", "locale": "zh_TW" })
        ));
        assert!(!is_china_region(&serde_json::json!({ "locale": "zh_CN" })));
        assert!(!is_china_region(&serde_json::Value::Null));
    }

    #[test]
    fn the_found_folder_comes_back_with_the_credentials() {
        let install = tempfile::tempdir().unwrap();
        std::fs::write(
            install.path().join("lockfile"),
            "LeagueClient:1:61888:token:https",
        )
        .unwrap();
        let (directory, credentials) =
            discover_client_in(&[install.path().to_path_buf()], &[], |_| true).unwrap();
        assert_eq!(directory, install.path());
        assert_eq!(credentials.port, 61888);
    }

    #[test]
    fn the_settings_client_folder_is_searched_first() {
        let named = PathBuf::from("E:").join("Games").join("英雄联盟");
        let directories = league_install_directories_with(Some(named.clone()));
        assert_eq!(
            &directories[..2],
            &[named.join("LeagueClient"), named.clone()]
        );
        assert!(!league_install_directories_with(None).contains(&named));
    }

    #[test]
    fn a_tencent_install_is_searched_in_its_league_client_folder_first() {
        let root = PathBuf::from("WeGameApps").join("英雄联盟");

        assert_eq!(
            tencent_install_directories(&[root.clone()]),
            vec![root.join("LeagueClient"), root]
        );
    }

    #[test]
    fn finds_a_tencent_client_with_an_empty_lockfile_and_a_gbk_log() {
        // The China client (WeGame) leaves a 0-byte lockfile in <install>\LeagueClient
        // and writes its start arguments to *LeagueClientUx.log in the same folder.
        let root = tempfile::tempdir().unwrap();
        let client = root.path().join("LeagueClient");
        std::fs::create_dir_all(&client).unwrap();
        std::fs::write(client.join("lockfile"), "").unwrap();
        let mut log = b"D:\\WeGameApps\\\xd3\xa2\xd0\xdb\xc1\xaa\xc3\xcb ".to_vec(); // GBK, not UTF-8
        log.extend_from_slice(b"--app-port=61777 --remoting-auth-token=tencent-token");
        std::fs::write(
            client.join("2026-12-13T10-00-00_4242_LeagueClientUx.log"),
            log,
        )
        .unwrap();

        let directories = tencent_install_directories(&[root.path().to_path_buf()]);
        let credentials = discover_credentials_in(&directories, |_| true).unwrap();

        assert_eq!(credentials.port, 61777);
        assert_eq!(credentials.auth_token, "tencent-token");
    }

    #[test]
    fn only_log_files_are_read_for_credentials() {
        // The China client's LeagueClient folder holds the executables next to
        // the logs; a newer LeagueClientUx.exe must not be read as a log.
        let install = tempfile::tempdir().unwrap();
        std::fs::write(install.path().join("lockfile"), "").unwrap();
        std::fs::write(
            install.path().join("LeagueClientUx.log"),
            "--app-port=61999 --remoting-auth-token=log-token",
        )
        .unwrap();
        std::thread::sleep(std::time::Duration::from_millis(20));
        std::fs::write(
            install.path().join("LeagueClientUx.exe"),
            "--app-port=61998 --remoting-auth-token=binary-token",
        )
        .unwrap();

        let credentials =
            discover_credentials_in(&[install.path().to_path_buf()], |_| true).unwrap();

        assert_eq!(credentials.auth_token, "log-token");
    }

    #[test]
    fn a_lockfile_left_by_an_old_client_falls_back_to_the_logs() {
        let install = tempfile::tempdir().unwrap();
        std::fs::write(
            install.path().join("lockfile"),
            "LeagueClient:7:61001:months-old-token:https",
        )
        .unwrap();
        std::fs::write(
            install.path().join("LeagueClientUx.log"),
            "--app-port=61888 --remoting-auth-token=running-token",
        )
        .unwrap();

        let credentials =
            discover_credentials_in(&[install.path().to_path_buf()], |port| port == 61888).unwrap();

        assert_eq!(credentials.port, 61888);
        assert_eq!(credentials.auth_token, "running-token");
    }

    #[test]
    fn skips_missing_folders_and_uses_the_next_one() {
        let missing = std::env::temp_dir().join("wasfun-missing-lcu-folder");
        let install = tempfile::tempdir().unwrap();
        std::fs::write(
            install.path().join("lockfile"),
            "LeagueClient:7:61555:manual-token:https",
        )
        .unwrap();

        let credentials =
            discover_credentials_in(&[missing, install.path().to_path_buf()], |_| true).unwrap();

        assert_eq!(credentials.port, 61555);
        assert_eq!(credentials.auth_token, "manual-token");
    }

    #[test]
    fn skips_a_stale_lockfile_for_the_client_that_answers() {
        let stale = tempfile::tempdir().unwrap();
        let running = tempfile::tempdir().unwrap();
        let closed = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let closed_port = closed.local_addr().unwrap().port();
        let open_port = listener.local_addr().unwrap().port();
        drop(closed);
        std::fs::write(
            stale.path().join("lockfile"),
            format!("LeagueClient:7:{closed_port}:crashed-token:https"),
        )
        .unwrap();
        std::fs::write(
            running.path().join("lockfile"),
            format!("LeagueClient:8:{open_port}:running-token:https"),
        )
        .unwrap();
        let directories = [stale.path().to_path_buf(), running.path().to_path_buf()];

        let credentials = discover_credentials_in(&directories, local_port_is_open).unwrap();

        assert_eq!(credentials.port, open_port);
        assert_eq!(credentials.auth_token, "running-token");
        drop(listener);
        assert!(discover_credentials_in(&directories, local_port_is_open).is_none());
    }

    #[test]
    fn newest_settings_file_decides_the_locale() {
        let folder = tempfile::tempdir().unwrap();
        let product_settings = folder.path().join("product_settings.yaml");
        let client_settings = folder.path().join("LeagueClientSettings.yaml");
        std::fs::write(&product_settings, "settings:\n    locale: \"zh_TW\"\n").unwrap();
        std::fs::write(
            &client_settings,
            "install:\n    globals:\n        locale: \"en_US\"\n",
        )
        .unwrap();
        let set_modified = |path: &Path, seconds: u64| {
            std::fs::File::options()
                .write(true)
                .open(path)
                .unwrap()
                .set_modified(std::time::UNIX_EPOCH + std::time::Duration::from_secs(seconds))
                .unwrap();
        };
        let files = [product_settings.clone(), client_settings.clone()];

        set_modified(&product_settings, 2_000_000_000);
        set_modified(&client_settings, 1_000_000_000);
        assert_eq!(newest_client_locale(&files), Some("zh_TW".to_string()));

        set_modified(&client_settings, 2_000_000_100);
        assert_eq!(newest_client_locale(&files), Some("en_US".to_string()));

        set_modified(&client_settings, 2_000_000_000);
        assert_eq!(newest_client_locale(&files), Some("zh_TW".to_string()));
    }

    #[test]
    fn looks_inside_mac_app_bundles() {
        let bundle = PathBuf::from("/Applications/League of Legends.app");

        assert_eq!(
            expand_install_directory(&bundle),
            vec![bundle.join("Contents").join("LoL"), bundle.clone()]
        );
        assert_eq!(
            expand_install_directory(Path::new("C:/Riot Games/League of Legends")),
            vec![PathBuf::from("C:/Riot Games/League of Legends")]
        );
    }

    #[test]
    fn reads_chosen_client_locale_not_defaults_or_lists() {
        let client_settings = "install:\n    globals:\n        default_locale: \"en_US\"\n        available_locales:\n            - \"en_US\"\n            - \"zh_TW\"\n        locale: \"zh_TW\"\n        region: \"TW2\"\n";

        assert_eq!(
            parse_client_locale(client_settings),
            Some("zh_TW".to_string())
        );
        assert_eq!(
            parse_client_locale("settings:\n    locale: ko_KR\n"),
            Some("ko_KR".to_string())
        );
        assert_eq!(parse_client_locale("default_locale: \"en_US\"\n"), None);
    }

    #[test]
    fn normalizes_gameflow_phase_for_capture_and_background_collection() {
        let in_progress = normalize_gameflow_phase(Some("InProgress"));
        assert_eq!(in_progress.phase, NormalizedGameflowPhase::InProgress);
        assert!(in_progress.live_capture_allowed);
        assert!(in_progress.blocks_background_collection);

        let champ_select = normalize_gameflow_phase(Some("ChampSelect"));
        assert_eq!(champ_select.phase, NormalizedGameflowPhase::ChampSelect);
        assert!(!champ_select.live_capture_allowed);
        assert!(champ_select.blocks_background_collection);

        let lobby = normalize_gameflow_phase(Some("Lobby"));
        assert_eq!(lobby.phase, NormalizedGameflowPhase::Lobby);
        assert!(!lobby.live_capture_allowed);
        assert!(!lobby.blocks_background_collection);

        let unknown = normalize_gameflow_phase(Some("UnexpectedPhase"));
        assert_eq!(unknown.phase, NormalizedGameflowPhase::Unknown);
        assert!(!unknown.live_capture_allowed);
    }

    /// Compliance pin: the overlay reads these three read-only LCU paths, plus
    /// the item-set list pinned below and the collector's reads of the player's
    /// own history (`collector.rs` `CLIENT_READS`, pinned there), and nothing
    /// else. Any change here is a Riot-compliance review, not a refactor.
    #[test]
    fn readonly_lcu_path_list_is_unchanged() {
        assert_eq!(
            READONLY_GAMEFLOW_PATHS,
            [
                "/lol-gameflow/v1/gameflow-phase",
                "/lol-gameflow/v1/session",
                "/lol-champ-select/v1/session",
            ]
        );
        assert_eq!(READONLY_GAMEFLOW_PATHS.len(), 3);
    }

    #[test]
    fn a_client_that_never_answers_gives_an_error_not_a_hang() {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        // Accepts the connection, then never writes a byte.
        let _held = std::thread::spawn(move || {
            let (stream, _) = listener.accept().unwrap();
            std::thread::sleep(std::time::Duration::from_secs(30));
            drop(stream);
        });
        let credentials = LeagueClientCredentials { port, auth_token: "x".to_string() };
        let outcome = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap()
            .block_on(async {
                tokio::time::timeout(
                    LOCAL_READ_TIMEOUT + std::time::Duration::from_secs(5),
                    get_allowed_lcu_json(&credentials, "/lol-gameflow/v1/gameflow-phase"),
                )
                .await
            });
        assert!(matches!(outcome, Ok(Err(_))), "the read must fail on its own: {outcome:?}");
    }

    /// The requests in `source` that go to this machine (the client, which takes
    /// its password, or the game's Live Client API) and are not a plain GET:
    /// each `.post(` / `.put(` / `.patch(` / `.delete(` / `.request(` call whose
    /// statement names 127.0.0.1 or the client's password, and each HTTP method
    /// other than GET named anywhere. A file's `mod tests` is not overlay code.
    fn local_writes(name: &str, source: &str) -> Vec<String> {
        let code = source.split("#[cfg(test)]\nmod tests").next().unwrap_or(source);
        let mut found = Vec::new();
        for call in [".post(", ".put(", ".patch(", ".delete(", ".request("] {
            for (at, _) in code.match_indices(call) {
                let statement = &code[at..code[at..].find(';').map_or(code.len(), |end| at + end)];
                if statement.contains("127.0.0.1") || statement.contains("basic_auth(\"riot\"") {
                    found.push(format!("{name} {call}"));
                }
            }
        }
        for (at, _) in code.match_indices("Method::") {
            let method: String = code[at + 8..].chars().take_while(char::is_ascii_uppercase).collect();
            if method != "GET" {
                found.push(format!("{name} Method::{method}"));
            }
        }
        found
    }

    /// Compliance pin: the one thing the overlay writes to the client is the
    /// local player's item-set list, and the read-only gate never opens it.
    /// Every other request the overlay's code sends to the client or the game
    /// is a GET (read from the source of every file, so a new write anywhere
    /// fails here).
    #[test]
    fn the_only_client_write_is_the_item_set_list() {
        assert_eq!(item_sets_path(4242), "/lol-item-sets/v1/item-sets/4242/sets");
        assert!(!is_allowed_gameflow_path(&item_sets_path(4242)));

        fn read_sources(dir: &std::path::Path, out: &mut Vec<(String, String)>) {
            for entry in std::fs::read_dir(dir).unwrap() {
                let path = entry.unwrap().path();
                if path.is_dir() {
                    read_sources(&path, out);
                } else if path.extension().is_some_and(|ext| ext == "rs") {
                    let name = path.file_name().unwrap().to_string_lossy().into_owned();
                    out.push((name, std::fs::read_to_string(&path).unwrap()));
                }
            }
        }
        let mut sources = Vec::new();
        read_sources(&std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("src"), &mut sources);
        assert!(sources.len() > 20, "read the overlay's sources");
        let mut writes: Vec<String> = sources
            .iter()
            .flat_map(|(name, source)| local_writes(name, source))
            .collect();
        writes.sort();
        // item_sets_request (the one `.request(`, to the item-set path only) and its
        // one PUT, in put_item_sets
        assert_eq!(writes, ["lcu.rs .request(", "lcu.rs Method::PUT"]);

        // the scan sees a write in another file, and a server POST is not one
        let added = "async fn f(c: &LeagueClientCredentials) {\n    client\n        .post(format!(\"https://127.0.0.1:{}/lol-lobby/v2/lobby\", c.port))\n        .basic_auth(\"riot\", Some(&c.auth_token))\n        .send();\n}\nfn g() { client.post(api_endpoint_from_env(PATH)?).send(); cache.put(1, x); }\n";
        assert_eq!(local_writes("lobby.rs", added), ["lobby.rs .post("]);
    }

    /// Compliance pin: the player's own summoner id is read from one GET path,
    /// which the read-only gate does not open for anything else.
    #[test]
    fn the_players_own_summoner_is_one_get_path_outside_the_gate() {
        assert_eq!(CURRENT_SUMMONER_PATH, "/lol-summoner/v1/current-summoner");
        assert!(!is_allowed_gameflow_path(CURRENT_SUMMONER_PATH));
    }

    /// Compliance pin: teammates' histories (owner decision 2026-11-07) are
    /// read through two GET paths, the history pages built only from a
    /// checked PUUID and the game page from a numeric id, and the read-only
    /// gate never opens them for anything else.
    #[test]
    fn teammate_history_is_two_get_paths_from_checked_ids() {
        assert_eq!(
            match_history_path("abc-DEF_123", 0).as_deref(),
            Some("/lol-match-history/v1/products/lol/abc-DEF_123/matches?begIndex=0&endIndex=49")
        );
        assert_eq!(
            match_history_path("abc", 1).as_deref(),
            Some("/lol-match-history/v1/products/lol/abc/matches?begIndex=50&endIndex=99")
        );
        assert_eq!(match_history_path("abc", HISTORY_PAGES), None);
        for bad in ["", "a/b", "../x", "a?b", "a b", "%2e"] {
            assert_eq!(match_history_path(bad, 0), None, "{bad}");
        }
        assert_eq!(
            game_path(4_242_000_111).as_deref(),
            Some("/lol-match-history/v1/games/4242000111")
        );
        assert_eq!(game_path(0), None);
        assert!(!is_allowed_gameflow_path(&match_history_path("abc", 0).unwrap()));
        assert!(!is_allowed_gameflow_path(&game_path(1).unwrap()));
    }

    #[test]
    fn allows_only_readonly_gameflow_paths_for_new_phase_client() {
        assert!(is_allowed_gameflow_path("/lol-gameflow/v1/gameflow-phase"));
        assert!(is_allowed_gameflow_path("/lol-gameflow/v1/session"));
        assert!(is_allowed_gameflow_path("/lol-champ-select/v1/session"));
        assert!(!is_allowed_gameflow_path("/lol-champ-select/v1/session/choice/1"));
    }
}
