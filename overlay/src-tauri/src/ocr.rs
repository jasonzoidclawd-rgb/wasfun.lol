//! Native OS OCR backends: Apple Vision on macOS, Windows.Media.Ocr on
//! Windows. No external install — replaces the former tesseract subprocess
//! pipeline.

use crate::read_cache::{names_in_script, Fingerprint, ReadCache, Script};
use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum GameLocale {
    ZhTw,
    ZhCn,
    Ja,
    Ko,
    En,
    Es,
    PtBr,
    De,
    Fr,
    Ru,
    Vi,
    Tr,
    Pl,
}

impl GameLocale {
    /// The same code the site and the overlay's own strings use.
    pub fn code(self) -> &'static str {
        match self {
            GameLocale::ZhTw => "zh-TW",
            GameLocale::ZhCn => "zh-CN",
            GameLocale::Ja => "ja",
            GameLocale::Ko => "ko",
            GameLocale::En => "en",
            GameLocale::Es => "es",
            GameLocale::PtBr => "pt-BR",
            GameLocale::De => "de",
            GameLocale::Fr => "fr",
            GameLocale::Ru => "ru",
            GameLocale::Vi => "vi",
            GameLocale::Tr => "tr",
            GameLocale::Pl => "pl",
        }
    }

    /// The letters the language's augment names are written in.
    fn script(self) -> Script {
        match self {
            GameLocale::ZhTw | GameLocale::ZhCn => Script::Han,
            GameLocale::Ja => Script::Japanese,
            GameLocale::Ko => Script::Hangul,
            GameLocale::Ru => Script::Cyrillic,
            GameLocale::En
            | GameLocale::Es
            | GameLocale::PtBr
            | GameLocale::De
            | GameLocale::Fr
            | GameLocale::Vi
            | GameLocale::Tr
            | GameLocale::Pl => Script::Latin,
        }
    }
}

/// How long the language read from the client's settings files is trusted
/// before they are read again; it changes only when the player switches
/// language, and the files are slow to read on every look.
const LOCALE_REFRESH: Duration = Duration::from_secs(30);
static LOCALE: Mutex<Option<(Instant, Option<String>)>> = Mutex::new(None);
static LOCALE_REFRESHING: AtomicBool = AtomicBool::new(false);

/// The League client's language tag (such as `zh_TW` or `zh_CN`), read first
/// from the running client's cached `/riotclient/region-locale` answer and
/// falling back to its settings files (`lcu::detect_client_locale`), never from
/// the game process. Past its refresh time the last answer is given and the
/// files are read again on another thread, so a look at a pick screen never
/// waits for them.
fn client_locale_tag() -> Option<String> {
    if let Some(tag) = crate::lcu::cached_client_locale() {
        return Some(tag);
    }
    let mut cached = LOCALE.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    if let Some((read_at, tag)) = cached.as_ref() {
        if read_at.elapsed() >= LOCALE_REFRESH && !LOCALE_REFRESHING.swap(true, Ordering::AcqRel) {
            std::thread::spawn(|| {
                let tag = crate::lcu::detect_client_locale();
                *LOCALE.lock().unwrap_or_else(|poisoned| poisoned.into_inner()) =
                    Some((Instant::now(), tag));
                LOCALE_REFRESHING.store(false, Ordering::Release);
            });
        }
        return tag.clone();
    }
    let tag = crate::lcu::detect_client_locale();
    *cached = Some((Instant::now(), tag.clone()));
    tag
}

/// Pick OCR languages from the League client's language setting. `None` for
/// a language the overlay has no card names for, as well as for an unreadable one.
pub fn detect_game_locale() -> Option<GameLocale> {
    client_locale_tag().and_then(|tag| game_locale_from_tag(&tag))
}

fn script_of(locale: Option<GameLocale>) -> Option<Script> {
    locale.map(GameLocale::script)
}

/// The augment names the recognizer is told to expect, all languages, and the
/// share of them written in each game language.
struct Words {
    all: Vec<String>,
    by_locale: Vec<(Option<GameLocale>, Arc<Vec<String>>)>,
}

static WORDS: Mutex<Words> = Mutex::new(Words {
    all: Vec::new(),
    by_locale: Vec::new(),
});
static READS: Mutex<ReadCache<Option<GameLocale>>> = Mutex::new(ReadCache::new());

/// Replaces the names the recognizer expects. The frontend sends them once per
/// champion instead of with every look.
pub fn set_known_names(names: Vec<String>) {
    let mut names: Vec<String> = names
        .into_iter()
        .map(|name| name.trim().to_string())
        .filter(|name| !name.is_empty())
        .collect();
    names.sort();
    names.dedup();
    let mut words = WORDS.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    if words.all == names {
        return;
    }
    *words = Words {
        all: names,
        by_locale: Vec::new(),
    };
    // A name may read differently with other hints.
    READS.lock().unwrap_or_else(|poisoned| poisoned.into_inner()).clear();
}

/// The expected names written in the game's language.
pub fn known_names_for(locale: Option<GameLocale>) -> Arc<Vec<String>> {
    let mut words = WORDS.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    if let Some((_, names)) = words.by_locale.iter().find(|(key, _)| *key == locale) {
        return names.clone();
    }
    let names = Arc::new(names_in_script(&words.all, script_of(locale)));
    words.by_locale.push((locale, names.clone()));
    names
}

/// What an earlier look read from the same picture: Some(text, None for no
/// text) when it was read before, None when it must be read.
pub fn remembered_read(
    crop: &image::DynamicImage,
    locale: Option<GameLocale>,
) -> (Option<Fingerprint>, Option<Option<String>>) {
    let Some(print) = Fingerprint::of(crop) else {
        return (None, None);
    };
    let text = READS
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .get(&locale, &print);
    (Some(print), text)
}

/// Keeps a fresh read for later looks. A read that is one of `known` (the
/// augment names expected in the game's language) is reused at once; any
/// other read only once a second read of the same picture agrees
/// (read_cache.rs), so a card caught mid fade-in is read again.
pub fn remember_read(print: Fingerprint, locale: Option<GameLocale>, text: Option<String>, known: &[String]) {
    let expected = text.as_deref().is_some_and(|text| is_expected_name(text, known));
    READS
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .put(locale, print, text, expected);
}

/// The read is one of the expected names, ignoring spaces and letter case.
fn is_expected_name(text: &str, known: &[String]) -> bool {
    let plain = |value: &str| -> String {
        value.chars().filter(|c| !c.is_whitespace()).flat_map(char::to_lowercase).collect()
    };
    let read = plain(text);
    !read.is_empty() && known.iter().any(|name| plain(name) == read)
}

fn game_locale_from_tag(locale: &str) -> Option<GameLocale> {
    let normalized = locale.trim().to_ascii_lowercase().replace('-', "_");
    if normalized.is_empty() {
        return None;
    }
    if normalized.starts_with("zh_tw")
        || normalized.starts_with("zh_hk")
        || normalized.starts_with("zh_mo")
        || normalized.contains("hant")
    {
        return Some(GameLocale::ZhTw);
    }
    if normalized.starts_with("zh_cn")
        || normalized.starts_with("zh_sg")
        || normalized.starts_with("zh_my")
        || normalized.contains("hans")
    {
        return Some(GameLocale::ZhCn);
    }
    match normalized.split('_').next().unwrap_or("") {
        "ja" => Some(GameLocale::Ja),
        "ko" => Some(GameLocale::Ko),
        "en" => Some(GameLocale::En),
        // Spain, Mexico and Latin America share one set of names here.
        "es" => Some(GameLocale::Es),
        "pt" => Some(GameLocale::PtBr),
        "de" => Some(GameLocale::De),
        "fr" => Some(GameLocale::Fr),
        "ru" => Some(GameLocale::Ru),
        "vi" => Some(GameLocale::Vi),
        "tr" => Some(GameLocale::Tr),
        "pl" => Some(GameLocale::Pl),
        _ => None,
    }
}

/// True when the OS OCR engine can run at all. On macOS Vision ships with the
/// OS; on Windows this requires at least one OCR-capable language pack.
pub fn is_available() -> bool {
    backend::is_available()
}

/// The language part of a BCP-47 tag, lowercased: `zh-Hant-TW` is `zh`.
fn primary_subtag(tag: &str) -> String {
    tag.split(['-', '_']).next().unwrap_or("").to_lowercase()
}

/// Whether an installed OCR language `tag` (a BCP-47 tag as Windows lists it,
/// such as `zh-Hant-TW`) is the game's own language.
fn locale_tag_matches(locale: GameLocale, tag: &str) -> bool {
    let tag = tag.to_lowercase();
    let language = primary_subtag(&tag);
    match locale {
        GameLocale::ZhTw => {
            tag.contains("hant") || tag.starts_with("zh-tw") || tag.starts_with("zh-hk")
        }
        GameLocale::ZhCn => {
            tag.contains("hans") || tag.starts_with("zh-cn") || tag.starts_with("zh-sg")
        }
        GameLocale::Ja => language == "ja",
        GameLocale::Ko => language == "ko",
        GameLocale::En => language == "en",
        GameLocale::Es => language == "es",
        GameLocale::PtBr => language == "pt",
        GameLocale::De => language == "de",
        GameLocale::Fr => language == "fr",
        GameLocale::Ru => language == "ru",
        GameLocale::Vi => language == "vi",
        GameLocale::Tr => language == "tr",
        GameLocale::Pl => language == "pl",
    }
}

/// Whether an installed OCR language `tag` is written in Latin letters. Windows
/// offers text recognition for these languages; none for Vietnamese, which an
/// engine for another Latin-script language reads.
fn latin_pack(tag: &str) -> bool {
    const LATIN: &[&str] = &[
        "en", "de", "fr", "es", "pt", "pl", "tr", "vi", "it", "nl", "sv", "da", "nb", "nn", "no", "fi", "cs", "sk",
        "sl", "hr", "hu", "ro", "bs",
    ];
    let lower = tag.to_lowercase();
    LATIN.contains(&primary_subtag(&lower).as_str()) || lower.contains("latn")
}

/// Whether the installed OCR language `tag` can read the game's cards. Its own
/// pack can. So can a pack for another language in Latin letters when the
/// cards are in Latin letters: the recognizer drops or adds an accent now and
/// then, which the card lookup forgives. English cards need no particular pack.
fn pack_reads(locale: GameLocale, tag: &str) -> bool {
    locale == GameLocale::En
        || locale_tag_matches(locale, tag)
        || (locale.script() == Script::Latin && latin_pack(tag))
}

/// The installed OCR languages (by index into `tags`) in the order to try them
/// on the game's cards: the game's own language first; for cards in Latin
/// letters then English, then any other Latin-script pack. Packs that cannot
/// read the cards are left out, so the caller can fall back to the PC's own.
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
fn pack_order(locale: GameLocale, tags: &[String]) -> Vec<usize> {
    let mut order: Vec<usize> = Vec::new();
    let mut take = |keep: &dyn Fn(&str) -> bool| {
        for (index, tag) in tags.iter().enumerate() {
            if keep(tag) && !order.contains(&index) {
                order.push(index);
            }
        }
    };
    take(&|tag| locale_tag_matches(locale, tag));
    if locale.script() == Script::Latin {
        take(&|tag| primary_subtag(tag) == "en");
        take(&|tag| latin_pack(tag));
    }
    order
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum CardReadingState {
    /// An engine for the game's language runs.
    Ready,
    /// Engines run, but none reads the game's language: the cards would be
    /// read with the wrong one.
    MissingLanguage,
    /// No engine at all.
    Unavailable,
}

/// What the card reader can do for the language the client is set to.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct CardReading {
    pub state: CardReadingState,
    /// The client's language as a site locale code; `None` until it is known,
    /// and for a language the overlay has no card names for.
    pub game_language: Option<&'static str>,
    /// The client's own language tag (`de_DE`), so such a language can be named.
    pub client_locale: Option<String>,
    /// The OCR languages Windows has installed (empty on macOS), for the panel.
    pub installed: Vec<String>,
}

/// Judges the installed OCR languages against the client's language. An
/// unknown client language cannot be judged, so any engine passes. Cards in
/// Latin letters can be read by an engine for another language in Latin
/// letters, so only the others (Chinese, Japanese, Korean, Russian) need
/// their own pack.
fn assess_card_reading(
    game: Option<GameLocale>,
    client_locale: Option<String>,
    installed: Vec<String>,
) -> CardReading {
    let state = if installed.is_empty() {
        CardReadingState::Unavailable
    } else {
        match game {
            Some(locale) if !installed.iter().any(|tag| pack_reads(locale, tag)) => {
                CardReadingState::MissingLanguage
            }
            _ => CardReadingState::Ready,
        }
    };
    CardReading {
        state,
        game_language: game.map(GameLocale::code),
        client_locale,
        installed,
    }
}

/// The site language matching the client's language, when it is one the game and the site share.
pub fn game_language() -> Option<&'static str> {
    client_locale_tag()
        .as_deref()
        .and_then(game_locale_from_tag)
        .map(GameLocale::code)
}

/// The card reader's state for the client's current language.
pub fn card_reading() -> CardReading {
    let client_locale = client_locale_tag();
    let game = client_locale.as_deref().and_then(game_locale_from_tag);
    match backend::installed_languages() {
        Some(installed) => assess_card_reading(game, client_locale, installed),
        None => CardReading {
            state: if backend::is_available() {
                CardReadingState::Ready
            } else {
                CardReadingState::Unavailable
            },
            game_language: game.map(GameLocale::code),
            client_locale,
            installed: Vec::new(),
        },
    }
}

/// Recognizers kept ready per game language: a pick reads its three cards at once.
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
const ENGINES_KEPT: usize = 3;

/// Recognizers built and not in use. Building one loads the language's model
/// and took the better part of a second on a slow PC, which every card paid on
/// every look until they were kept. A recognizer is held by one read at a
/// time, so reads that run together never share one.
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
struct EnginePool<E> {
    /// The OCR languages Windows had when the engines were built.
    installed: Vec<String>,
    /// Bumped when `installed` changes: an engine built before is not kept.
    generation: u32,
    ready: Vec<(Option<GameLocale>, Vec<E>)>,
}

#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
impl<E> EnginePool<E> {
    const fn new() -> Self {
        Self {
            installed: Vec::new(),
            generation: 0,
            ready: Vec::new(),
        }
    }

    /// Notes the OCR languages installed now; a change (a pack added or
    /// removed) drops every kept engine, since the right one may differ.
    fn note_installed(&mut self, now: Vec<String>) {
        if now != self.installed {
            self.installed = now;
            self.generation = self.generation.wrapping_add(1);
            self.ready.clear();
        }
    }

    fn free(&self, locale: Option<GameLocale>) -> usize {
        self.ready
            .iter()
            .find(|(kept_for, _)| *kept_for == locale)
            .map_or(0, |(_, engines)| engines.len())
    }

    fn take(&mut self, locale: Option<GameLocale>) -> Option<E> {
        self.ready
            .iter_mut()
            .find(|(kept_for, _)| *kept_for == locale)?
            .1
            .pop()
    }

    /// Keeps an engine built under `generation` when it is still current and
    /// there is room; true when it was kept.
    fn keep(&mut self, locale: Option<GameLocale>, engine: E, generation: u32) -> bool {
        if generation != self.generation {
            return false;
        }
        match self.ready.iter_mut().find(|(kept_for, _)| *kept_for == locale) {
            Some((_, engines)) if engines.len() < ENGINES_KEPT => engines.push(engine),
            Some(_) => return false,
            None => self.ready.push((locale, vec![engine])),
        }
        true
    }
}

/// What a backend read from a picture.
pub(crate) struct Recognized {
    pub text: String,
    /// Milliseconds spent getting a recognizer ready for it: building one on
    /// Windows when none was kept, nothing where there is none to build.
    pub engine_ms: u32,
    /// Milliseconds the recognizing itself took, once it had a recognizer:
    /// the picture's conversion and the system call, without the wait above.
    pub read_ms: f32,
}

/// A card name as read, and what getting the recognizer cost (see `Recognized`).
pub struct CardRead {
    /// `None` when no text was found.
    pub text: Option<String>,
    pub engine_ms: u32,
    /// Milliseconds spent enlarging the crop, and recognizing it (see `Recognized`).
    pub upscale_ms: f32,
    pub read_ms: f32,
}

/// Gets the recognizers ready for the language the client is set to, so the
/// first pick of a game does not wait for them (Windows builds one per card
/// read at once, which was seconds on a slow PC). Safe to call again: it only
/// builds what is missing. Blocks, so run it off the main thread.
pub fn warm_up() {
    backend::warm_up(detect_game_locale());
}

/// OCR one card-name crop: 2x Lanczos upscale (parity with the old pipeline;
/// helps small glyphs) then native recognition. Whitespace is stripped to
/// match what the frontend matcher was tuned against. The text is `None` when
/// none was found.
pub fn read_card_text(
    crop: &image::DynamicImage,
    locale: Option<GameLocale>,
    known_names: &[String],
) -> Result<CardRead, String> {
    let started = std::time::Instant::now();
    let scaled = image::imageops::resize(
        crop,
        crop.width() * 2,
        crop.height() * 2,
        image::imageops::FilterType::Lanczos3,
    );
    let upscale_ms = started.elapsed().as_secs_f32() * 1000.0;
    let read = backend::recognize(
        &image::DynamicImage::ImageRgba8(scaled),
        locale,
        known_names,
    )?;
    let text: String = read.text.chars().filter(|c| !c.is_whitespace()).collect();
    Ok(CardRead {
        text: (!text.is_empty()).then_some(text),
        engine_ms: read.engine_ms,
        upscale_ms,
        read_ms: read.read_ms,
    })
}

/// A white picture the size of a card name, to run a recognizer once before it is needed.
#[cfg(any(target_os = "macos", target_os = "windows"))]
fn blank_card() -> image::DynamicImage {
    image::DynamicImage::ImageRgba8(image::RgbaImage::from_pixel(
        240,
        48,
        image::Rgba([255, 255, 255, 255]),
    ))
}

#[cfg(target_os = "macos")]
mod backend {
    use super::{GameLocale, Recognized, Script};
    use image::codecs::png::{CompressionType, FilterType as PngFilter, PngEncoder};
    use image::ImageEncoder;
    use objc2::rc::autoreleasepool;
    use objc2::runtime::AnyClass;
    use objc2::AllocAnyThread;
    use objc2_foundation::{NSArray, NSData, NSDictionary, NSString};
    use objc2_vision::{
        VNImageRequestHandler, VNRecognizeTextRequest, VNRequest, VNRequestTextRecognitionLevel,
    };
    use std::sync::Mutex;

    pub fn is_available() -> bool {
        AnyClass::get(c"VNRecognizeTextRequest").is_some()
    }

    /// Vision brings its own languages; nothing to install.
    pub fn installed_languages() -> Option<Vec<String>> {
        None
    }

    fn recognition_languages(locale: Option<GameLocale>) -> Vec<&'static str> {
        match locale {
            Some(GameLocale::ZhTw) => vec!["zh-Hant", "en-US"],
            Some(GameLocale::ZhCn) => vec!["zh-Hans", "en-US"],
            Some(GameLocale::Ja) => vec!["ja-JP", "en-US"],
            Some(GameLocale::Ko) => vec!["ko-KR", "en-US"],
            Some(GameLocale::En) => vec!["en-US"],
            Some(GameLocale::Es) => vec!["es-ES", "en-US"],
            Some(GameLocale::PtBr) => vec!["pt-BR", "en-US"],
            Some(GameLocale::De) => vec!["de-DE", "en-US"],
            Some(GameLocale::Fr) => vec!["fr-FR", "en-US"],
            Some(GameLocale::Ru) => vec!["ru-RU", "en-US"],
            Some(GameLocale::Vi) => vec!["vi-VT", "en-US"],
            // Vision has no model of its own for these; the Latin letters read as English.
            Some(GameLocale::Tr | GameLocale::Pl) => vec!["en-US"],
            None => vec!["en-US", "zh-Hant", "zh-Hans", "ja-JP", "ko-KR"],
        }
    }

    fn string_array(values: &[&str]) -> objc2::rc::Retained<NSArray<NSString>> {
        let strings: Vec<_> = values.iter().map(|value| NSString::from_str(value)).collect();
        NSArray::from_retained_slice(&strings)
    }

    /// Vision loads its model for a language the first time a request uses it;
    /// one pass over a blank picture, once per language, moves that off the first pick.
    pub fn warm_up(locale: Option<GameLocale>) {
        static WARMED: Mutex<Vec<Option<GameLocale>>> = Mutex::new(Vec::new());
        {
            let mut warmed = WARMED.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
            if warmed.contains(&locale) {
                return;
            }
            warmed.push(locale);
        }
        let _ = recognize(&super::blank_card(), locale, &[]);
    }

    pub fn recognize(
        image: &image::DynamicImage,
        locale: Option<GameLocale>,
        known_names: &[String],
    ) -> Result<Recognized, String> {
        let started = std::time::Instant::now();
        // Fast compression: the PNG only carries the pixels to Vision, and
        // the default level costs more time than the bytes it saves.
        let rgba = image.to_rgba8();
        let mut png = Vec::new();
        PngEncoder::new_with_quality(&mut png, CompressionType::Fast, PngFilter::NoFilter)
            .write_image(
                rgba.as_raw(),
                rgba.width(),
                rgba.height(),
                image::ExtendedColorType::Rgba8,
            )
            .map_err(|e| format!("OCR failed: PNG encode: {}", e))?;

        if !is_available() {
            return Err("OCR unavailable: Vision text recognition requires macOS 10.15+".to_string());
        }

        // A language the macOS version lacks makes the whole request fail. For
        // cards in Latin letters English still reads them, so try it before giving up.
        let languages = recognition_languages(locale);
        let latin = locale.is_some_and(|locale| locale.script() == Script::Latin);
        match perform(&png, &languages, known_names) {
            Err(_) if latin && languages != ["en-US"] => perform(&png, &["en-US"], known_names),
            result => result,
        }
        .map(|text| Recognized {
            text,
            engine_ms: 0,
            read_ms: started.elapsed().as_secs_f32() * 1000.0,
        })
    }

    fn perform(png: &[u8], languages: &[&str], known_names: &[String]) -> Result<String, String> {
        autoreleasepool(|_| {
            let request = VNRecognizeTextRequest::new();
            request.setRecognitionLevel(VNRequestTextRecognitionLevel::Accurate);
            request.setUsesLanguageCorrection(true);
            request.setRecognitionLanguages(&string_array(languages));
            if !known_names.is_empty() {
                let words: Vec<&str> = known_names.iter().map(String::as_str).collect();
                request.setCustomWords(&string_array(&words));
            }

            let data = NSData::with_bytes(png);
            let options = NSDictionary::new();
            let handler =
                VNImageRequestHandler::initWithData_options(VNImageRequestHandler::alloc(), &data, &options);

            let as_request: &VNRequest = &request;
            let requests = NSArray::from_slice(&[as_request]);
            handler
                .performRequests_error(&requests)
                .map_err(|error| format!("OCR failed: {}", error.localizedDescription()))?;

            let mut out = String::new();
            for observation in request.results().unwrap_or_default().iter() {
                if let Some(candidate) = observation.topCandidates(1).firstObject() {
                    out.push_str(&candidate.string().to_string());
                }
            }
            Ok(out)
        })
    }
}

#[cfg(target_os = "windows")]
mod backend {
    use super::{pack_order, EnginePool, GameLocale, Recognized, ENGINES_KEPT};
    use std::sync::{Mutex, MutexGuard};
    use std::time::{Duration, Instant};
    use windows::Graphics::Imaging::{BitmapPixelFormat, SoftwareBitmap};
    use windows::Media::Ocr::OcrEngine;
    use windows::Storage::Streams::DataWriter;

    pub fn is_available() -> bool {
        OcrEngine::AvailableRecognizerLanguages()
            .map(|languages| languages.Size().unwrap_or(0) > 0)
            .unwrap_or(false)
    }

    /// The language tags of the OCR engines installed (none without a pack).
    pub fn installed_languages() -> Option<Vec<String>> {
        let languages = OcrEngine::AvailableRecognizerLanguages().ok();
        Some(
            languages
                .into_iter()
                .flatten()
                .filter_map(|language| language.LanguageTag().ok())
                .map(|tag| tag.to_string())
                .collect(),
        )
    }

    /// How long the installed OCR languages are trusted before they are listed
    /// again; a pack the player has just installed is picked up within this.
    const PACKS_REFRESH: Duration = Duration::from_secs(30);

    struct Pool {
        checked: Option<Instant>,
        engines: EnginePool<OcrEngine>,
    }

    static POOL: Mutex<Pool> = Mutex::new(Pool {
        checked: None,
        engines: EnginePool::new(),
    });

    fn pool() -> MutexGuard<'static, Pool> {
        POOL.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    impl Pool {
        /// Lists the installed languages again when it has been a while.
        fn refresh(&mut self) {
            if self.checked.is_some_and(|at| at.elapsed() < PACKS_REFRESH) {
                return;
            }
            self.checked = Some(Instant::now());
            self.engines
                .note_installed(installed_languages().unwrap_or_default());
        }
    }

    /// Prefer an installed OCR language that reads the game locale (see
    /// `pack_order`); otherwise fall back to the user's profile languages.
    fn create_engine(locale: Option<GameLocale>) -> Result<OcrEngine, String> {
        if let Some(locale) = locale {
            if let Ok(languages) = OcrEngine::AvailableRecognizerLanguages() {
                let languages: Vec<_> = languages.into_iter().collect();
                let tags: Vec<String> = languages
                    .iter()
                    .map(|language| {
                        language
                            .LanguageTag()
                            .map(|tag| tag.to_string())
                            .unwrap_or_default()
                    })
                    .collect();
                for index in pack_order(locale, &tags) {
                    if let Ok(engine) = OcrEngine::TryCreateFromLanguage(&languages[index]) {
                        return Ok(engine);
                    }
                }
            }
        }
        OcrEngine::TryCreateFromUserProfileLanguages().map_err(|_| {
            "OCR unavailable: no Windows OCR language pack installed \
             (Settings > Time & Language > Language & Region)"
                .to_string()
        })
    }

    /// A recognizer for `locale`, with the pool generation it belongs to: one
    /// that is kept, else a new one. Each read holds its own, so reads that
    /// run together never share one.
    fn checkout(locale: Option<GameLocale>) -> Result<(OcrEngine, u32), String> {
        let generation = {
            let mut pool = pool();
            pool.refresh();
            if let Some(engine) = pool.engines.take(locale) {
                return Ok((engine, pool.engines.generation));
            }
            pool.engines.generation
        };
        Ok((create_engine(locale)?, generation))
    }

    fn give_back(locale: Option<GameLocale>, engine: OcrEngine, generation: u32) {
        pool().engines.keep(locale, engine, generation);
    }

    fn bitmap_of(image: &image::DynamicImage) -> Result<SoftwareBitmap, String> {
        let rgba = image.to_rgba8();
        let (width, height) = rgba.dimensions();
        let mut bgra = rgba.into_raw();
        for pixel in bgra.chunks_exact_mut(4) {
            pixel.swap(0, 2);
        }

        let writer = DataWriter::new().map_err(|e| format!("OCR failed: {}", e))?;
        writer
            .WriteBytes(&bgra)
            .map_err(|e| format!("OCR failed: {}", e))?;
        let buffer = writer
            .DetachBuffer()
            .map_err(|e| format!("OCR failed: {}", e))?;

        SoftwareBitmap::CreateCopyFromBuffer(
            &buffer,
            BitmapPixelFormat::Bgra8,
            width as i32,
            height as i32,
        )
        .map_err(|e| format!("OCR failed: {}", e))
    }

    fn read(engine: &OcrEngine, bitmap: &SoftwareBitmap) -> Result<String, String> {
        let result = engine
            .RecognizeAsync(bitmap)
            .and_then(|operation| operation.get())
            .map_err(|e| format!("OCR failed: {}", e))?;
        result
            .Text()
            .map(|text| text.to_string())
            .map_err(|e| format!("OCR failed: {}", e))
    }

    /// Fills the pool for `locale`: builds the recognizers it lacks, side by
    /// side, and runs each once on a blank picture so the first real read does
    /// not pay for the model's first use either.
    pub fn warm_up(locale: Option<GameLocale>) {
        let (missing, generation) = {
            let mut pool = pool();
            pool.refresh();
            (
                ENGINES_KEPT.saturating_sub(pool.engines.free(locale)),
                pool.engines.generation,
            )
        };
        let Ok(blank) = bitmap_of(&super::blank_card()) else {
            return;
        };
        std::thread::scope(|scope| {
            for _ in 0..missing {
                scope.spawn(|| {
                    if let Ok(engine) = create_engine(locale) {
                        let _ = read(&engine, &blank);
                        give_back(locale, engine, generation);
                    }
                });
            }
        });
    }

    pub fn recognize(
        image: &image::DynamicImage,
        locale: Option<GameLocale>,
        // Windows.Media.Ocr has no custom-words hook; fuzzy matching happens
        // downstream in the frontend.
        _known_names: &[String],
    ) -> Result<Recognized, String> {
        let started = Instant::now();
        let bitmap = bitmap_of(image)?;
        let converted = started.elapsed();
        let (engine, generation) = checkout(locale)?;
        let engine_ms = (started.elapsed() - converted).as_millis() as u32;
        let reading = Instant::now();
        let text = read(&engine, &bitmap)?;
        let read_ms = (converted + reading.elapsed()).as_secs_f32() * 1000.0;
        // An engine that failed a read is dropped, not kept.
        give_back(locale, engine, generation);
        Ok(Recognized { text, engine_ms, read_ms })
    }
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
mod backend {
    use super::{GameLocale, Recognized};

    pub fn is_available() -> bool {
        false
    }

    pub fn installed_languages() -> Option<Vec<String>> {
        Some(Vec::new())
    }

    pub fn warm_up(_locale: Option<GameLocale>) {}

    pub fn recognize(
        _image: &image::DynamicImage,
        _locale: Option<GameLocale>,
        _known_names: &[String],
    ) -> Result<Recognized, String> {
        Err("OCR unavailable: unsupported platform".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_expected_name_ignores_spaces_and_case() {
        let known = vec!["沉重王冠".to_string(), "Heavy Crown".to_string()];
        assert!(is_expected_name("沉 重王冠", &known));
        assert!(is_expected_name("heavy crown", &known));
        assert!(!is_expected_name("物理防禦碎片", &known));
        assert!(!is_expected_name("沉重王", &known));
        assert!(!is_expected_name(" ", &known));
    }

    #[test]
    fn maps_client_locale_tags_to_ocr_languages() {
        assert_eq!(game_locale_from_tag("zh_TW"), Some(GameLocale::ZhTw));
        assert_eq!(game_locale_from_tag("zh_CN"), Some(GameLocale::ZhCn));
        assert_eq!(game_locale_from_tag("ja_JP"), Some(GameLocale::Ja));
        assert_eq!(game_locale_from_tag("ko_KR"), Some(GameLocale::Ko));
        assert_eq!(game_locale_from_tag("en_US"), Some(GameLocale::En));
        assert_eq!(game_locale_from_tag("it_IT"), None);
    }

    fn installed(tags: &[&str]) -> Vec<String> {
        tags.iter().map(|tag| tag.to_string()).collect()
    }

    #[test]
    fn a_pack_for_the_game_language_is_ready() {
        let reading = assess_card_reading(Some(GameLocale::ZhTw), None, installed(&["en-US", "zh-Hant-TW"]));
        assert_eq!(reading.state, CardReadingState::Ready);
        assert_eq!(reading.game_language, Some("zh-TW"));
        assert_eq!(reading.installed, installed(&["en-US", "zh-Hant-TW"]));
    }

    #[test]
    fn an_english_only_pc_cannot_read_chinese_cards() {
        let reading = assess_card_reading(Some(GameLocale::ZhTw), None, installed(&["en-US"]));
        assert_eq!(reading.state, CardReadingState::MissingLanguage);
        // Simplified and Traditional are different packs.
        let simplified = assess_card_reading(Some(GameLocale::ZhTw), None, installed(&["zh-Hans-CN"]));
        assert_eq!(simplified.state, CardReadingState::MissingLanguage);
        let ja = assess_card_reading(Some(GameLocale::Ja), None, installed(&["ko-KR"]));
        assert_eq!(ja.state, CardReadingState::MissingLanguage);
    }

    #[test]
    fn english_cards_read_with_any_engine() {
        let reading = assess_card_reading(Some(GameLocale::En), None, installed(&["ja-JP"]));
        assert_eq!(reading.state, CardReadingState::Ready);
    }

    #[test]
    fn no_engine_is_unavailable_and_an_unknown_language_is_not_judged() {
        let none = assess_card_reading(Some(GameLocale::Ko), None, Vec::new());
        assert_eq!(none.state, CardReadingState::Unavailable);
        let unknown = assess_card_reading(None, None, installed(&["en-US"]));
        assert_eq!(unknown.state, CardReadingState::Ready);
        assert_eq!(unknown.game_language, None);

        // A client language with no card names keeps its tag, so it can be named.
        let italian = assess_card_reading(None, Some("it_IT".to_string()), installed(&["it-IT"]));
        assert_eq!(italian.state, CardReadingState::Ready);
        assert_eq!(italian.game_language, None);
        assert_eq!(italian.client_locale.as_deref(), Some("it_IT"));
    }

    #[test]
    fn maps_the_other_client_languages() {
        assert_eq!(game_locale_from_tag("es_ES"), Some(GameLocale::Es));
        assert_eq!(game_locale_from_tag("es_MX"), Some(GameLocale::Es));
        assert_eq!(game_locale_from_tag("es_419"), Some(GameLocale::Es));
        assert_eq!(game_locale_from_tag("pt_BR"), Some(GameLocale::PtBr));
        assert_eq!(game_locale_from_tag("de_DE"), Some(GameLocale::De));
        assert_eq!(game_locale_from_tag("fr_FR"), Some(GameLocale::Fr));
        assert_eq!(game_locale_from_tag("ru_RU"), Some(GameLocale::Ru));
        assert_eq!(game_locale_from_tag("vi_VN"), Some(GameLocale::Vi));
        assert_eq!(game_locale_from_tag("tr_TR"), Some(GameLocale::Tr));
        assert_eq!(game_locale_from_tag("pl_PL"), Some(GameLocale::Pl));
        assert_eq!(game_locale_from_tag("zh-CN"), Some(GameLocale::ZhCn));
        assert_eq!(game_locale_from_tag("zh_cn"), Some(GameLocale::ZhCn));
        assert_eq!(game_locale_from_tag("zh_SG"), Some(GameLocale::ZhCn));
        assert_eq!(game_locale_from_tag("zh_MY"), Some(GameLocale::ZhCn));
        assert_eq!(game_locale_from_tag("zh_HK"), Some(GameLocale::ZhTw));
        assert_eq!(game_locale_from_tag("en_SG"), Some(GameLocale::En));
        assert_eq!(game_locale_from_tag("en_PH"), Some(GameLocale::En));
        assert_eq!(game_locale_from_tag("en_AU"), Some(GameLocale::En));
        assert_eq!(game_locale_from_tag("ko"), Some(GameLocale::Ko));
        assert_eq!(game_locale_from_tag("ja"), Some(GameLocale::Ja));
        // No names for these yet.
        assert_eq!(game_locale_from_tag("it_IT"), None);
        assert_eq!(game_locale_from_tag("cs_CZ"), None);
        assert_eq!(game_locale_from_tag("th_TH"), None);
        assert_eq!(GameLocale::PtBr.code(), "pt-BR");
    }

    #[test]
    fn a_latin_script_language_is_read_by_any_latin_pack() {
        // German cards on a PC with only the English pack: readable, accents are forgiven later.
        let german = assess_card_reading(Some(GameLocale::De), Some("de_DE".to_string()), installed(&["en-US"]));
        assert_eq!(german.state, CardReadingState::Ready);
        assert_eq!(german.game_language, Some("de"));
        // Vietnamese has no pack of its own on Windows.
        let vietnamese = assess_card_reading(Some(GameLocale::Vi), None, installed(&["en-US"]));
        assert_eq!(vietnamese.state, CardReadingState::Ready);
        let polish = assess_card_reading(Some(GameLocale::Pl), None, installed(&["fr-FR"]));
        assert_eq!(polish.state, CardReadingState::Ready);
        // A pack for Chinese, Japanese or Korean does not read these accents.
        let cjk_only = assess_card_reading(Some(GameLocale::De), None, installed(&["zh-Hant-TW", "ja-JP"]));
        assert_eq!(cjk_only.state, CardReadingState::MissingLanguage);
    }

    #[test]
    fn russian_cards_need_a_russian_pack() {
        let english = assess_card_reading(Some(GameLocale::Ru), None, installed(&["en-US", "de-DE"]));
        assert_eq!(english.state, CardReadingState::MissingLanguage);
        let russian = assess_card_reading(Some(GameLocale::Ru), None, installed(&["en-US", "ru-RU"]));
        assert_eq!(russian.state, CardReadingState::Ready);
    }

    #[test]
    fn packs_are_tried_own_language_first_then_english_then_any_latin() {
        let tags = installed(&["fr-FR", "en-US", "ja-JP", "de-DE"]);
        assert_eq!(pack_order(GameLocale::De, &tags), vec![3, 1, 0]);
        // Vietnamese: no pack of its own, so English first.
        assert_eq!(pack_order(GameLocale::Vi, &tags), vec![1, 0, 3]);
        // Japanese cards: only the Japanese pack.
        assert_eq!(pack_order(GameLocale::Ja, &tags), vec![2]);
        // Russian: none installed, so the caller falls back to the PC's own languages.
        assert!(pack_order(GameLocale::Ru, &tags).is_empty());
        // Traditional Chinese is told apart from Simplified.
        let chinese = installed(&["zh-Hans-CN", "zh-Hant-TW"]);
        assert_eq!(pack_order(GameLocale::ZhTw, &chinese), vec![1]);
        assert_eq!(pack_order(GameLocale::ZhCn, &chinese), vec![0]);
    }

    #[test]
    fn script_of_the_new_languages() {
        assert_eq!(script_of(Some(GameLocale::Ru)), Some(Script::Cyrillic));
        assert_eq!(script_of(Some(GameLocale::Vi)), Some(Script::Latin));
        assert_eq!(script_of(Some(GameLocale::De)), Some(Script::Latin));
        assert_eq!(script_of(None), None);
    }

    #[test]
    fn serializes_for_the_frontend() {
        let json = serde_json::to_value(assess_card_reading(
            Some(GameLocale::Ko),
            Some("ko_KR".to_string()),
            installed(&["en-US"]),
        ))
        .unwrap();
        assert_eq!(json["state"], "missing-language");
        assert_eq!(json["game_language"], "ko");
        assert_eq!(json["client_locale"], "ko_KR");
        assert_eq!(json["installed"], serde_json::json!(["en-US"]));
    }

    #[test]
    fn a_recognizer_kept_is_handed_out_once_and_to_its_own_language() {
        let mut pool = EnginePool::new();
        assert!(pool.keep(Some(GameLocale::ZhTw), "zh-1", 0));
        assert!(pool.keep(Some(GameLocale::En), "en-1", 0));
        assert_eq!(pool.free(Some(GameLocale::ZhTw)), 1);
        assert_eq!(pool.take(Some(GameLocale::Ko)), None);
        assert_eq!(pool.take(Some(GameLocale::ZhTw)), Some("zh-1"));
        assert_eq!(pool.take(Some(GameLocale::ZhTw)), None);
        assert_eq!(pool.take(None), None);
        assert_eq!(pool.free(Some(GameLocale::En)), 1);
    }

    #[test]
    fn a_language_keeps_enough_for_the_three_cards_and_no_more() {
        let mut pool = EnginePool::new();
        for engine in 0..ENGINES_KEPT {
            assert!(pool.keep(None, engine, 0), "engine {engine}");
        }
        assert!(!pool.keep(None, 99, 0));
        assert_eq!(pool.free(None), ENGINES_KEPT);
    }

    #[test]
    fn installing_a_language_pack_drops_what_was_built_before_it() {
        let mut pool = EnginePool::new();
        pool.note_installed(installed(&["en-US"]));
        let before = pool.generation;
        assert!(pool.keep(Some(GameLocale::De), "english-only", before));
        pool.note_installed(installed(&["en-US"]));
        assert_eq!(pool.free(Some(GameLocale::De)), 1, "same packs keep them");

        pool.note_installed(installed(&["en-US", "de-DE"]));
        assert_eq!(pool.free(Some(GameLocale::De)), 0);
        // A recognizer built from the old list, still in use when the list changed, is not kept.
        assert!(!pool.keep(Some(GameLocale::De), "late", before));
        assert!(pool.keep(Some(GameLocale::De), "german", pool.generation));
        assert_eq!(pool.take(Some(GameLocale::De)), Some("german"));
    }
}
