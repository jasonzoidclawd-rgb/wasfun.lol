use image::GenericImageView;
use serde::{Deserialize, Serialize};

#[cfg(feature = "aramhex-test")]
mod aramhex;
pub mod calibration;
mod champ_select;
mod champ_select_window;
mod champion_icons;
mod collector;
pub mod detection;
mod display_mode;
#[cfg(target_os = "windows")]
mod fast_capture;
mod game_window;
mod item_sets;
mod item_sets_lcu;
mod lcu;
pub mod live_player;
pub mod member;
pub mod ocr;
mod offer_reads;
mod overlay_data;
mod read_cache;
mod release_install;
mod replay_stats;
mod sanitize;
mod screen_recording;
pub mod settings;
mod setup_window;
mod share_card;
mod stat_sample;
mod teammates;
mod tray;
mod tray_labels;
mod upload_queue;
mod visibility;
mod version_gate;

// ─── Types ──────────────────────────────────────────────────────────────────

pub use live_player::{LiveItem, LivePlayerData};

// ─── Tauri Commands ─────────────────────────────────────────────────────────

// Async so the port check in discovery never waits on the UI thread.
#[tauri::command]
async fn detect_league_client() -> bool {
    lcu::discover_lcu_credentials().is_some()
}

#[tauri::command]
async fn get_game_phase() -> Option<String> {
    let credentials = lcu::discover_lcu_credentials()?;
    lcu::read_gameflow_state(&credentials).await.ok()?.raw_phase
}

#[tauri::command]
async fn get_lcu_gameflow_state() -> Option<lcu::GameflowState> {
    let credentials = lcu::discover_lcu_credentials()?;
    lcu::read_gameflow_state(&credentials).await.ok()
}

#[tauri::command]
async fn get_game_hash() -> Option<String> {
    let credentials = lcu::discover_lcu_credentials()?;
    let url = format!(
        "https://127.0.0.1:{}/lol-gameflow/v1/session",
        credentials.port
    );
    let session: serde_json::Value = lcu::local_http_client(lcu::LOCAL_READ_TIMEOUT)
        .ok()?
        .get(url)
        .basic_auth("riot", Some(&credentials.auth_token))
        .send()
        .await
        .ok()?
        .json()
        .await
        .ok()?;
    let game_id = session
        .pointer("/gameData/gameId")
        .or_else(|| session.get("gameId"))
        .and_then(|value| {
            value
                .as_str()
                .map(str::to_string)
                .or_else(|| value.as_u64().map(|number| number.to_string()))
        })?;
    Some(member::hash_game_id(&game_id))
}

#[tauri::command]
async fn get_live_player_data(
    collector: tauri::State<'_, collector::CollectorState>,
) -> Result<Option<LivePlayerData>, String> {
    Ok(read_live_player(&collector).await)
}

/// The local player from the Live Client API; the stat panel of the same
/// answer goes to the collector for the game's export (stat_sample.rs).
async fn read_live_player(collector: &collector::CollectorState) -> Option<LivePlayerData> {
    let client = lcu::local_http_client(lcu::LOCAL_READ_TIMEOUT).ok()?;
    let read = |path: &str| {
        let url = format!("https://127.0.0.1:2999/liveclientdata/{path}");
        let client = client.clone();
        async move {
            client
                .get(url)
                .send()
                .await
                .ok()?
                .json::<serde_json::Value>()
                .await
                .ok()
        }
    };
    let active = read("activeplayer").await?;
    let players = read("playerlist").await?;
    let game_data = read("gamestats").await?;
    let player = live_player::live_player_data(&active, &players, &game_data)?;
    if let Some(sample) = stat_sample::stat_sample(&active, &player) {
        collector::note_live_stats(collector, sample).await;
    }
    Some(player)
}

// ─── OCR Types ──────────────────────────────────────────────────────────────

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct DetectedAugment {
    pub text: String,
    pub region_index: usize,
}

// ─── OCR Commands ───────────────────────────────────────────────────────────

#[tauri::command]
fn check_ocr() -> bool {
    ocr::is_available()
}

/// Whether the card reader can read the language the client is set to, and
/// which OCR languages Windows has; the setup guide and the panel use it.
#[tauri::command]
fn get_card_reading() -> ocr::CardReading {
    ocr::card_reading()
}

struct MonitorSnapshot {
    monitor: xcap::Monitor,
    info: calibration::MonitorInfo,
}

fn monitor_info_from_xcap(monitor: &xcap::Monitor) -> Result<calibration::MonitorInfo, String> {
    Ok(calibration::MonitorInfo {
        x: monitor.x().map_err(|e| format!("Monitor x failed: {}", e))?,
        y: monitor.y().map_err(|e| format!("Monitor y failed: {}", e))?,
        width: monitor
            .width()
            .map_err(|e| format!("Monitor width failed: {}", e))?,
        height: monitor
            .height()
            .map_err(|e| format!("Monitor height failed: {}", e))?,
        scale_factor: monitor.scale_factor().unwrap_or(1.0) as f64,
    })
}

fn list_monitors() -> Result<Vec<MonitorSnapshot>, String> {
    let monitors = xcap::Monitor::all().map_err(|e| format!("Failed to list monitors: {}", e))?;
    let mut snapshots = Vec::with_capacity(monitors.len());

    for monitor in monitors {
        let info = monitor_info_from_xcap(&monitor)?;
        snapshots.push(MonitorSnapshot { monitor, info });
    }

    if snapshots.is_empty() {
        return Err("No monitor found".to_string());
    }

    Ok(snapshots)
}

/// The monitor list, shared between looks.
struct SharedMonitors(std::sync::Arc<Vec<MonitorSnapshot>>);

// SAFETY: a monitor is a system handle (an HMONITOR, a display id): a number
// that names the display, not something tied to the thread that listed it. The
// capture crate only reads through it.
unsafe impl Send for SharedMonitors {}

/// How long a monitor list is trusted. Listing takes several system calls per
/// monitor, too many to repeat at every look (a few dozen a second); a monitor
/// moved or resized mid-game is picked up within this.
const MONITORS_KEPT: std::time::Duration = std::time::Duration::from_secs(3);

static MONITORS: std::sync::Mutex<Option<(std::time::Instant, SharedMonitors)>> =
    std::sync::Mutex::new(None);

fn monitor_snapshots() -> Result<std::sync::Arc<Vec<MonitorSnapshot>>, String> {
    let mut kept = MONITORS.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    if let Some((at, monitors)) = kept.as_ref() {
        if at.elapsed() < MONITORS_KEPT {
            return Ok(monitors.0.clone());
        }
    }
    let monitors = std::sync::Arc::new(list_monitors()?);
    *kept = Some((std::time::Instant::now(), SharedMonitors(monitors.clone())));
    Ok(monitors)
}

/// Forgets the monitor list, so the next look lists them again.
fn forget_monitors() {
    *MONITORS.lock().unwrap_or_else(|poisoned| poisoned.into_inner()) = None;
}

fn selected_monitor_index(
    monitors: &[MonitorSnapshot],
    game_window: Option<&calibration::Rect>,
) -> usize {
    if let Some(window) = game_window {
        if let Some((index, _)) = monitors
            .iter()
            .enumerate()
            .map(|(index, monitor)| (index, calibration::overlap_area(window, &monitor.info)))
            .filter(|(_, overlap)| *overlap > 0)
            .max_by_key(|(_, overlap)| *overlap)
        {
            return index;
        }
    }

    monitors
        .iter()
        .position(|snapshot| snapshot.monitor.is_primary().unwrap_or(false))
        .unwrap_or(0)
}

/// Captures `rect`, in screen units, from `monitor`: just that region when the
/// capture API takes it, else the whole monitor. Returns the image and the
/// screen area it shows.
fn capture_area(
    monitor: &MonitorSnapshot,
    rect: &calibration::Rect,
) -> Result<(image::RgbaImage, calibration::MonitorInfo), String> {
    if let Some((x, y, width, height)) = calibration::region_on_monitor(rect, &monitor.info) {
        // The screen area a region capture shows is the region itself.
        let area = calibration::MonitorInfo {
            x: rect.x,
            y: rect.y,
            width: rect.width,
            height: rect.height,
            scale_factor: monitor.info.scale_factor,
        };
        // On Windows the copy is made without asking the system about the
        // monitor again (see `fast_capture`); the capture crate is the fallback.
        #[cfg(target_os = "windows")]
        if let Ok(image) =
            fast_capture::region(monitor.info.x + x as i32, monitor.info.y + y as i32, width, height)
        {
            return Ok((image, area));
        }
        if let Ok(image) = monitor.monitor.capture_region(x, y, width, height) {
            return Ok((image, area));
        }
    }
    let image = monitor
        .monitor
        .capture_image()
        .map_err(|e| format!("Capture failed: {}", e))?;
    Ok((image, monitor.info.clone()))
}

/// What one look at the screen found, and where its time went.
struct Looked {
    button: bool,
    crops: Vec<(usize, image::DynamicImage)>,
    /// How many cards the screen offers (the crops are of that layout's names).
    card_count: usize,
    monitors_ms: f32,
    button_ms: f32,
    names_ms: f32,
}

fn since_ms(started: std::time::Instant) -> f32 {
    started.elapsed().as_secs_f32() * 1000.0
}

/// One look at the screen: whether the pick button is up, and the card-name
/// crops when it is or when `read_cards` asks for them anyway. Only the button
/// and the band of card names are captured, not the whole screen, so a look
/// that finds no pick costs a few milliseconds.
fn capture_pick_screen(
    game_window: Option<&calibration::Rect>,
    read_cards: bool,
) -> Result<Looked, String> {
    let looked = look_at_pick_screen(game_window, read_cards);
    if looked.is_err() {
        // A display that changed is the likeliest reason; list them again.
        forget_monitors();
    }
    looked
}

fn look_at_pick_screen(
    game_window: Option<&calibration::Rect>,
    read_cards: bool,
) -> Result<Looked, String> {
    let started = std::time::Instant::now();
    let monitors = monitor_snapshots()?;
    let monitor = &monitors[selected_monitor_index(&monitors, game_window)];
    let viewport = calibration::select_viewport(&monitor.info, game_window).viewport;
    let monitors_ms = since_ms(started);

    let started = std::time::Instant::now();
    let button_rect = calibration::physical_rect_for_region(&calibration::PICK_BUTTON_REGION, &viewport);
    let (image, area) = capture_area(monitor, &button_rect)?;
    let button = calibration::rect_in_capture(&button_rect, &area, image.width(), image.height())
        .is_some_and(|rect| {
            calibration::pick_button_visible(&rect, |x, y| {
                let [r, g, b, _] = image.get_pixel(x, y).0;
                [r, g, b]
            })
        });
    let button_ms = since_ms(started);
    if !button && !read_cards {
        return Ok(Looked {
            button: false,
            crops: Vec::new(),
            card_count: calibration::CardLayout::Three.count(),
            monitors_ms,
            button_ms,
            names_ms: 0.0,
        });
    }

    let started = std::time::Instant::now();
    // One capture holds the names of either layout and the strip of card
    // frames that says which layout the screen is in.
    let probe = calibration::layout_probe_rect(&viewport);
    let mut all_rects = calibration::physical_card_rects(&viewport, calibration::CardLayout::Three);
    all_rects.extend(calibration::physical_card_rects(&viewport, calibration::CardLayout::Four));
    all_rects.push(probe.clone());
    let Some(band) = calibration::bounding_rect(&all_rects) else {
        return Ok(Looked {
            button,
            crops: Vec::new(),
            card_count: calibration::CardLayout::Three.count(),
            monitors_ms,
            button_ms,
            names_ms: since_ms(started),
        });
    };
    let (image, area) = capture_area(monitor, &band)?;
    let layout = calibration::card_layout_in_capture(&viewport, &probe, &area, &image);
    let name_rects = calibration::physical_card_rects(&viewport, layout);
    let mut crops = Vec::with_capacity(name_rects.len());
    for (i, rect) in name_rects.iter().enumerate() {
        let Some(crop) = calibration::rect_in_capture(rect, &area, image.width(), image.height())
        else {
            continue;
        };
        crops.push((
            i,
            image::DynamicImage::ImageRgba8(
                image
                    .view(crop.x as u32, crop.y as u32, crop.width, crop.height)
                    .to_image(),
            ),
        ));
    }

    Ok(Looked {
        button,
        crops,
        card_count: layout.count(),
        monitors_ms,
        button_ms,
        names_ms: since_ms(started),
    })
}

/// Where the time of one look went, in milliseconds, for the diagnostics. The
/// card figures are the slowest card's: the three are read side by side.
#[derive(Serialize, Clone, Debug, Default)]
pub struct ScanStages {
    /// Finding the game window.
    pub window_ms: f32,
    /// Getting the monitor list (kept for a few seconds, so mostly nothing).
    pub monitors_ms: f32,
    /// Copying the button's pixels and checking them.
    pub button_ms: f32,
    /// Copying the band of card names and cutting out the three names.
    pub names_ms: f32,
    /// Enlarging a crop for the recognizer.
    pub upscale_ms: f32,
    /// Converting the picture and recognizing it, without waiting for a recognizer.
    pub read_ms: f32,
    /// Cards whose picture was read before and not read again.
    pub cards_remembered: u32,
    /// The whole command in Rust, from finding the window to the answer.
    pub total_ms: f32,
}

#[derive(Serialize, Clone, Debug)]
pub struct PickScreenScan {
    /// The blue button under the cards is on screen: a pick is open.
    pub button: bool,
    pub cards: Vec<DetectedAugment>,
    /// Cards the screen offers: 3, or 4 when four frames stand where the
    /// four-card layout puts them. `region_index` runs from 0 to this less one.
    pub card_count: usize,
    /// Time spent capturing the screen and reading the names, for diagnostics.
    pub capture_ms: u32,
    pub ocr_ms: u32,
    /// Of `ocr_ms`, the longest a card waited for its recognizer to be built
    /// (Windows builds one when none is kept; 0 once they are).
    pub engine_ms: u32,
    pub stages: ScanStages,
}

/// Looks for the pick button and reads the card names while it is up. With
/// `read_cards` the names are read even without the button, so a pick whose
/// button sits under a tooltip is not taken for a finished one. A name whose
/// picture was read before is not read again (see `read_cache`), so looking
/// often while a pick is up costs little. `known_names` replaces the names
/// the recognizer expects when given; `set_ocr_words` does the same once.
#[tauri::command]
async fn scan_pick_screen(
    known_names: Option<Vec<String>>,
    read_cards: Option<bool>,
) -> Result<PickScreenScan, String> {
    let whole = std::time::Instant::now();
    let game = game_window::find_recent();
    #[cfg(any(target_os = "macos", target_os = "windows"))]
    if !game.as_ref().is_some_and(|game| game.foreground) {
        return Err("League of Legends is not the foreground application".to_string());
    }
    if let Some(names) = known_names {
        ocr::set_known_names(names);
    }
    let window_ms = since_ms(whole);

    let started = std::time::Instant::now();
    let looked =
        capture_pick_screen(game.as_ref().map(|game| &game.rect), read_cards.unwrap_or(false))?;
    let capture_ms = started.elapsed().as_millis() as u32;
    let mut stages = ScanStages {
        window_ms,
        monitors_ms: looked.monitors_ms,
        button_ms: looked.button_ms,
        names_ms: looked.names_ms,
        ..ScanStages::default()
    };
    let (button, crops, card_count) = (looked.button, looked.crops, looked.card_count);
    if crops.is_empty() {
        stages.total_ms = since_ms(whole);
        return Ok(PickScreenScan {
            button,
            cards: Vec::new(),
            card_count,
            capture_ms,
            ocr_ms: 0,
            engine_ms: 0,
            stages,
        });
    }
    let started = std::time::Instant::now();
    let locale = ocr::detect_game_locale();
    // Vision biases language correction toward these names; the Windows
    // backend ignores them (fuzzy matching happens in the frontend).
    let known_names = ocr::known_names_for(locale);

    let mut cards = Vec::with_capacity(crops.len());
    let mut handles = Vec::with_capacity(crops.len());
    for (i, crop) in crops {
        let (print, remembered) = ocr::remembered_read(&crop, locale);
        if let Some(text) = remembered {
            stages.cards_remembered += 1;
            cards.extend(text.map(|text| DetectedAugment {
                text,
                region_index: i,
            }));
            continue;
        }
        let known_names = known_names.clone();
        handles.push(tokio::task::spawn_blocking(move || {
            let read = ocr::read_card_text(&crop, locale, &known_names)?;
            if let Some(print) = print {
                ocr::remember_read(print, locale, read.text.clone(), &known_names);
            }
            Ok::<_, String>((
                read.text.map(|text| DetectedAugment {
                    text,
                    region_index: i,
                }),
                read.engine_ms,
                read.upscale_ms,
                read.read_ms,
            ))
        }));
    }

    let mut engine_ms = 0;
    for handle in handles {
        match handle.await {
            Ok(Ok((card, waited, upscale_ms, read_ms))) => {
                cards.extend(card);
                engine_ms = engine_ms.max(waited);
                stages.upscale_ms = stages.upscale_ms.max(upscale_ms);
                stages.read_ms = stages.read_ms.max(read_ms);
            }
            Ok(Err(error)) => return Err(error),
            Err(error) => return Err(format!("OCR worker failed: {}", error)),
        }
    }
    cards.sort_by_key(|card| card.region_index);
    stages.total_ms = since_ms(whole);
    Ok(PickScreenScan {
        button,
        cards,
        card_count,
        capture_ms,
        ocr_ms: started.elapsed().as_millis() as u32,
        engine_ms,
        stages,
    })
}

/// The augment names the card reader should expect, in every language; the
/// overlay sends them when the champion's list changes.
#[tauri::command]
fn set_ocr_words(names: Vec<String>) {
    ocr::set_known_names(names);
}

// ─── Champion rates ─────────────────────────────────────────────────────────

/// What the overlay calls itself to wasfun.lol. Without one the HTTP client
/// sends nothing, and the host's bot screen treats that as a script.
pub const USER_AGENT: &str = concat!("wasfun-overlay/", env!("CARGO_PKG_VERSION"));

/// GET `path` on wasfun.lol's overlay API and pass the body through for the
/// frontend to check. `what` names the request in the error it returns.
async fn get_overlay_json(
    path: &str,
    query: &[(&str, &str)],
    what: &str,
) -> Result<serde_json::Value, String> {
    get_overlay_json_limited(path, query, what, std::time::Duration::from_secs(8), usize::MAX).await
}

/// `get_overlay_json` with its own timeout and a cap on the body: a larger
/// answer (by its declared length, or as it arrives) is an error, unread.
pub(crate) async fn get_overlay_json_limited(
    path: &str,
    query: &[(&str, &str)],
    what: &str,
    timeout: std::time::Duration,
    max_bytes: usize,
) -> Result<serde_json::Value, String> {
    let base = member::resolve_api_base(std::env::var("MAYHEM_API_BASE").ok().as_deref())?;
    let mut url = base
        .join(path)
        .map_err(|e| format!("Bad {} URL: {}", what, e))?;
    if !query.is_empty() {
        url.query_pairs_mut().extend_pairs(query);
    }
    let response = reqwest::Client::builder()
        .user_agent(USER_AGENT)
        .timeout(timeout)
        .build()
        .map_err(|e| format!("HTTP client failed: {}", e))?
        .get(url)
        .send()
        .await
        .map_err(|e| format!("{} request failed: {}", what, e))?;
    let status = response.status();
    if !status.is_success() {
        return Err(format!("{} request failed: HTTP {}", what, status.as_u16()));
    }
    if max_bytes == usize::MAX {
        return response
            .json()
            .await
            .map_err(|e| format!("{} response unreadable: {}", what, e));
    }
    if response.content_length().is_some_and(|len| len > max_bytes as u64) {
        return Err(format!("{} response too large", what));
    }
    let mut body: Vec<u8> = Vec::new();
    let mut response = response;
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|e| format!("{} response unreadable: {}", what, e))?
    {
        if body.len() + chunk.len() > max_bytes {
            return Err(format!("{} response too large", what));
        }
        body.extend_from_slice(&chunk);
    }
    serde_json::from_slice(&body).map_err(|e| format!("{} response unreadable: {}", what, e))
}

/// The champion's augment win and pick rates from wasfun.lol, fetched once a
/// game so the installer carries no statistics. The body is passed through for
/// the frontend to check; any failure leaves the badges with their tier only.
/// A local test build (`--features aramhex-test`, never released) swaps in
/// aramhex's numbers from the app's data folder (aramhex.rs).
#[tauri::command]
async fn fetch_champion_rates(
    app: tauri::AppHandle,
    champion: String,
) -> Result<serde_json::Value, String> {
    if champion.is_empty()
        || champion.len() > 40
        || !champion
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
    {
        return Err(format!("Bad champion: {}", champion));
    }
    let body = get_overlay_json(
        "/api/overlay/champion-rates",
        &[("champion", &champion)],
        "Rates",
    )
    .await?;
    #[cfg(feature = "aramhex-test")]
    let body = {
        use tauri::Manager;
        match app.path().app_data_dir() {
            Ok(dir) => aramhex::overlay(body, &dir.join("aramhex-rates.json"), &champion),
            Err(_) => body,
        }
    };
    #[cfg(not(feature = "aramhex-test"))]
    let _ = &app;
    Ok(body)
}

/// Every champion's tier, win rate and pick rate, for the champion select
/// panel (see `champ_select.rs`); passed through for the frontend to check.
#[tauri::command]
async fn fetch_champion_strength() -> Result<serde_json::Value, String> {
    get_overlay_json("/api/overlay/champion-strength", &[], "Champion strength").await
}

// ─── API Probe (check if augment data available via Live Client) ────────────

#[cfg(debug_assertions)]
#[tauri::command]
async fn probe_augment_api() -> Result<String, String> {
    let client = lcu::local_http_client(lcu::LOCAL_READ_TIMEOUT)?;

    let mut out = String::new();

    // Full game data — search for augment-related fields
    if let Ok(resp) = client
        .get("https://127.0.0.1:2999/liveclientdata/allgamedata")
        .send()
        .await
    {
        if let Ok(text) = resp.text().await {
            let lower = text.to_lowercase();
            if lower.contains("augment") || lower.contains("perk") || lower.contains("mayhem") {
                out.push_str("FOUND augment-related data in allgamedata:\n");
                out.push_str(&text);
            } else {
                out.push_str("allgamedata: no augment fields found\n");
                // Still log full runes section if present (augments might be under runes)
                if let Ok(json) = serde_json::from_str::<serde_json::Value>(&text) {
                    if let Some(active) = json.get("activePlayer") {
                        if let Some(runes) = active.get("fullRunes") {
                            out.push_str("activePlayer.fullRunes:\n");
                            out.push_str(&serde_json::to_string_pretty(runes).unwrap_or_default());
                            out.push('\n');
                        }
                    }
                }
            }
        }
    } else {
        out.push_str("Live Client API not reachable (not in game?)\n");
    }

    Ok(out)
}

#[cfg(not(debug_assertions))]
#[tauri::command]
async fn probe_augment_api() -> Result<String, String> {
    Err("Augment API probe is available in debug builds only.".to_string())
}

// ─── Dock & Settings Commands ───────────────────────────────────────────────

/// How League is set to display, read from its settings files. The tray status
/// line uses it to explain why the overlay cannot show in Fullscreen.
#[tauri::command]
fn get_display_mode() -> display_mode::DisplayMode {
    display_mode::read_display_mode(&lcu::league_install_directories())
}

/// Returns true if the League game window is in front.
#[tauri::command]
fn is_league_foreground() -> bool {
    #[cfg(any(target_os = "macos", target_os = "windows"))]
    {
        game_window::find_recent().is_some_and(|game| game.foreground)
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        true
    }
}

/// macOS: whether Screen Recording is allowed, without which nothing can be
/// read. `None` where no such permission exists.
#[tauri::command]
fn get_capture_access() -> Option<bool> {
    #[cfg(target_os = "macos")]
    {
        Some(game_window::has_capture_access())
    }
    #[cfg(not(target_os = "macos"))]
    {
        None
    }
}

// ─── App Entry ──────────────────────────────────────────────────────────────

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state() == tauri_plugin_global_shortcut::ShortcutState::Pressed {
                        visibility::toggle(app);
                    }
                })
                .build(),
        )
        .invoke_handler({
            fn typed<F: Fn(tauri::ipc::Invoke<tauri::Wry>) -> bool>(handler: F) -> F {
                handler
            }
            let commands = typed(tauri::generate_handler![
                version_gate::overlay_version_status,
                version_gate::install_required_overlay,
                detect_league_client,
                get_game_phase,
                get_lcu_gameflow_state,
                get_game_hash,
                get_live_player_data,
                check_ocr,
                get_card_reading,
                scan_pick_screen,
                set_ocr_words,
                fetch_champion_rates,
                fetch_champion_strength,
                overlay_data::fetch_overlay_data,
                overlay_data::read_overlay_data_cache,
                overlay_data::write_overlay_data_cache,
                item_sets_lcu::get_champ_select_view,
                teammates::get_teammate_records,
                champ_select_window::get_champ_select_panel_state,
                champion_icons::get_champion_icon,
                champion_icons::get_item_icon,
                probe_augment_api,
                is_league_foreground,
                get_capture_access,
                get_display_mode,
                game_window::get_game_window_state,
                tray::set_tray_status,
                tray::set_update_status,
                tray::set_tray_labels,
                tray::update_source,
                release_install::latest_release,
                release_install::install_release,
                setup_window::open_setup_guide,
                setup_window::close_setup_guide,
                setup_window::close_sharing,
                setup_window::open_language_settings,
                collector::get_collector_status,
                collector::get_last_game,
                share_card::open_share_card,
                share_card::save_share_card,
                collector::set_collector_consent,
                collector::get_account_link,
                collector::start_account_link,
                collector::poll_account_link,
                collector::unlink_account,
                collector::set_collector_catalog,
                collector::record_offer_screen,
                offer_reads::log_offer_read,
                member::member_bootstrap,
                member::member_game_start,
                detection::get_game_detection,
                item_sets_lcu::get_champ_select_champion,
                item_sets_lcu::import_item_sets,
                item_sets_lcu::switch_item_sets,
                settings::get_settings,
                settings::set_settings,
            ]);
            move |invoke: tauri::ipc::Invoke<tauri::Wry>| {
                if !version_gate::allowed() && !version_gate::recovery_command(invoke.message.command()) {
                    invoke.resolver.reject("overlay_update_required");
                    return true;
                }
                commands(invoke)
            }
        })
        .setup(|app| {
            use tauri::Manager;

            app.manage(settings::SettingsState::new(app.path().app_data_dir()?));
            app.manage(detection::DetectionState::default());
            app.manage(visibility::OverlayVisibility::default());

            let collector_state = collector::CollectorState::new(app.path().app_data_dir()?)
                .map_err(std::io::Error::other)?
                .with_app_version(app.package_info().version.to_string());
            app.manage(collector_state);
            let member_state = member::MemberState::new(app.path().app_data_dir()?.join("member-models"))
                .map_err(std::io::Error::other)?;
            app.manage(member_state);

            // The tray is the only interface besides the overlay itself.
            tray::build(app.handle())?;
            version_gate::start(app.handle().clone());
            detection::start_detection_loop(app.handle().clone());
            // The card reader is made ready when a Mayhem game is detected
            // (detection.rs, from champion select on), minutes before the first
            // pick, so it is not kept in memory from the start of the app.
            game_window::start_follow_loop(app.handle().clone());
            champ_select_window::start_follow_loop(app.handle().clone());
            collector::start_collection_loop(app.handle().clone());

            // macOS: no Dock icon or app menu, and ask for the Screen
            // Recording permission card reading needs when this build lacks
            // it, clearing an older build's stale grant first.
            #[cfg(target_os = "macos")]
            {
                app.set_activation_policy(tauri::ActivationPolicy::Accessory);
                screen_recording::request_access(&app.config().identifier, &app.path().app_data_dir()?);
            }

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
