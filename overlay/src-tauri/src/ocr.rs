//! Native OS OCR backends: Apple Vision on macOS, Windows.Media.Ocr on
//! Windows. No external install — replaces the former tesseract subprocess
//! pipeline.

use crate::read_cache::{names_in_script, Fingerprint, ReadCache, Script};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum GameLocale {
    ZhTw,
    ZhCn,
    Ja,
    Ko,
    En,
}

/// How long the language read from the client's settings files is trusted
/// before they are read again; it changes only when the player switches
/// language, and the files are slow to read on every look.
const LOCALE_REFRESH: Duration = Duration::from_secs(30);
static LOCALE: Mutex<Option<(Instant, Option<GameLocale>)>> = Mutex::new(None);

/// Pick OCR languages from the League client's language setting, read from
/// its settings files (see `lcu::detect_client_locale`), never from the game
/// process.
pub fn detect_game_locale() -> Option<GameLocale> {
    let mut cached = LOCALE.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    if let Some((read_at, locale)) = *cached {
        if read_at.elapsed() < LOCALE_REFRESH {
            return locale;
        }
    }
    let locale = crate::lcu::detect_client_locale().and_then(|tag| game_locale_from_tag(&tag));
    *cached = Some((Instant::now(), locale));
    locale
}

fn script_of(locale: Option<GameLocale>) -> Option<Script> {
    match locale? {
        GameLocale::ZhTw | GameLocale::ZhCn => Some(Script::Han),
        GameLocale::Ja => Some(Script::Japanese),
        GameLocale::Ko => Some(Script::Hangul),
        GameLocale::En => Some(Script::Latin),
    }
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

pub fn remember_read(print: Fingerprint, locale: Option<GameLocale>, text: Option<String>) {
    READS
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .put(locale, print, text);
}

fn game_locale_from_tag(locale: &str) -> Option<GameLocale> {
    match locale {
        locale if locale.starts_with("zh_TW") => Some(GameLocale::ZhTw),
        locale if locale.starts_with("zh_CN") => Some(GameLocale::ZhCn),
        locale if locale.starts_with("ja_") => Some(GameLocale::Ja),
        locale if locale.starts_with("ko_") => Some(GameLocale::Ko),
        locale if locale.starts_with("en_") => Some(GameLocale::En),
        _ => None,
    }
}

/// True when the OS OCR engine can run at all. On macOS Vision ships with the
/// OS; on Windows this requires at least one OCR-capable language pack.
pub fn is_available() -> bool {
    backend::is_available()
}

/// OCR one card-name crop: 2x Lanczos upscale (parity with the old pipeline;
/// helps small glyphs) then native recognition. Whitespace is stripped to
/// match what the frontend matcher was tuned against. Returns `Ok(None)` when
/// no text was found.
pub fn read_card_text(
    crop: &image::DynamicImage,
    locale: Option<GameLocale>,
    known_names: &[String],
) -> Result<Option<String>, String> {
    let scaled = image::imageops::resize(
        crop,
        crop.width() * 2,
        crop.height() * 2,
        image::imageops::FilterType::Lanczos3,
    );
    let text = backend::recognize(
        &image::DynamicImage::ImageRgba8(scaled),
        locale,
        known_names,
    )?;
    let text: String = text.chars().filter(|c| !c.is_whitespace()).collect();
    Ok((!text.is_empty()).then_some(text))
}

#[cfg(target_os = "macos")]
mod backend {
    use super::GameLocale;
    use image::codecs::png::{CompressionType, FilterType as PngFilter, PngEncoder};
    use image::ImageEncoder;
    use objc2::rc::autoreleasepool;
    use objc2::runtime::AnyClass;
    use objc2::AllocAnyThread;
    use objc2_foundation::{NSArray, NSData, NSDictionary, NSString};
    use objc2_vision::{
        VNImageRequestHandler, VNRecognizeTextRequest, VNRequest, VNRequestTextRecognitionLevel,
    };

    pub fn is_available() -> bool {
        AnyClass::get(c"VNRecognizeTextRequest").is_some()
    }

    fn recognition_languages(locale: Option<GameLocale>) -> Vec<&'static str> {
        match locale {
            Some(GameLocale::ZhTw) => vec!["zh-Hant", "en-US"],
            Some(GameLocale::ZhCn) => vec!["zh-Hans", "en-US"],
            Some(GameLocale::Ja) => vec!["ja-JP", "en-US"],
            Some(GameLocale::Ko) => vec!["ko-KR", "en-US"],
            Some(GameLocale::En) => vec!["en-US"],
            None => vec!["en-US", "zh-Hant", "zh-Hans", "ja-JP", "ko-KR"],
        }
    }

    fn string_array(values: &[&str]) -> objc2::rc::Retained<NSArray<NSString>> {
        let strings: Vec<_> = values.iter().map(|value| NSString::from_str(value)).collect();
        NSArray::from_retained_slice(&strings)
    }

    pub fn recognize(
        image: &image::DynamicImage,
        locale: Option<GameLocale>,
        known_names: &[String],
    ) -> Result<String, String> {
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

        autoreleasepool(|_| {
            let request = VNRecognizeTextRequest::new();
            request.setRecognitionLevel(VNRequestTextRecognitionLevel::Accurate);
            request.setUsesLanguageCorrection(true);
            request.setRecognitionLanguages(&string_array(&recognition_languages(locale)));
            if !known_names.is_empty() {
                let words: Vec<&str> = known_names.iter().map(String::as_str).collect();
                request.setCustomWords(&string_array(&words));
            }

            let data = NSData::with_bytes(&png);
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
    use super::GameLocale;
    use windows::Graphics::Imaging::{BitmapPixelFormat, SoftwareBitmap};
    use windows::Media::Ocr::OcrEngine;
    use windows::Storage::Streams::DataWriter;

    pub fn is_available() -> bool {
        OcrEngine::AvailableRecognizerLanguages()
            .map(|languages| languages.Size().unwrap_or(0) > 0)
            .unwrap_or(false)
    }

    fn locale_tag_matches(locale: GameLocale, tag: &str) -> bool {
        let tag = tag.to_lowercase();
        match locale {
            GameLocale::ZhTw => tag.contains("hant") || tag.starts_with("zh-tw"),
            GameLocale::ZhCn => tag.contains("hans") || tag.starts_with("zh-cn"),
            GameLocale::Ja => tag.starts_with("ja"),
            GameLocale::Ko => tag.starts_with("ko"),
            GameLocale::En => tag.starts_with("en"),
        }
    }

    /// Prefer an installed OCR language matching the game locale; otherwise
    /// fall back to the user's profile languages.
    fn create_engine(locale: Option<GameLocale>) -> Result<OcrEngine, String> {
        if let Some(locale) = locale {
            if let Ok(languages) = OcrEngine::AvailableRecognizerLanguages() {
                for language in languages {
                    let tag = language
                        .LanguageTag()
                        .map(|tag| tag.to_string())
                        .unwrap_or_default();
                    if locale_tag_matches(locale, &tag) {
                        if let Ok(engine) = OcrEngine::TryCreateFromLanguage(&language) {
                            return Ok(engine);
                        }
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

    pub fn recognize(
        image: &image::DynamicImage,
        locale: Option<GameLocale>,
        // Windows.Media.Ocr has no custom-words hook; fuzzy matching happens
        // downstream in the frontend.
        _known_names: &[String],
    ) -> Result<String, String> {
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

        let bitmap = SoftwareBitmap::CreateCopyFromBuffer(
            &buffer,
            BitmapPixelFormat::Bgra8,
            width as i32,
            height as i32,
        )
        .map_err(|e| format!("OCR failed: {}", e))?;

        let engine = create_engine(locale)?;
        let result = engine
            .RecognizeAsync(&bitmap)
            .and_then(|operation| operation.get())
            .map_err(|e| format!("OCR failed: {}", e))?;

        result
            .Text()
            .map(|text| text.to_string())
            .map_err(|e| format!("OCR failed: {}", e))
    }
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
mod backend {
    use super::GameLocale;

    pub fn is_available() -> bool {
        false
    }

    pub fn recognize(
        _image: &image::DynamicImage,
        _locale: Option<GameLocale>,
        _known_names: &[String],
    ) -> Result<String, String> {
        Err("OCR unavailable: unsupported platform".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_client_locale_tags_to_ocr_languages() {
        assert_eq!(game_locale_from_tag("zh_TW"), Some(GameLocale::ZhTw));
        assert_eq!(game_locale_from_tag("zh_CN"), Some(GameLocale::ZhCn));
        assert_eq!(game_locale_from_tag("ja_JP"), Some(GameLocale::Ja));
        assert_eq!(game_locale_from_tag("ko_KR"), Some(GameLocale::Ko));
        assert_eq!(game_locale_from_tag("en_US"), Some(GameLocale::En));
        assert_eq!(game_locale_from_tag("de_DE"), None);
    }
}
