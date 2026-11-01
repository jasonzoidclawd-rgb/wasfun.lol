//! Remembers what the OCR read from each card-name crop, so a crop that shows
//! the same picture as one read before is not read again. Reading a name costs
//! the most of any step; comparing two small thumbnails costs next to nothing.
//! While a pick stays up the same three names are on screen pass after pass,
//! and an augment seen earlier in the game reads instantly when it comes back.
//!
//! A read is trusted at once only when it is a name the overlay expects (an
//! augment). Any other read (no text, a misread, a stat shard or ability
//! upgrade, tooltip text) is kept only once a second read of the same picture
//! agrees: a card caught while it fades in is nearly its final picture, and a
//! misread of it reused for the rest of the pick left the cards without
//! badges until the player moved the mouse over them.

use image::DynamicImage;

/// A crop is reduced to this many cells of average brightness: about 4 pixels
/// to a cell on a 1080p card name, so one character is some 5 cells square. A
/// coarser grid (32 by 8) let two names that differ in a character or two, or
/// whose characters are alike in ink, pass for the same picture, and the
/// second name was shown with the first one's badge.
const COLUMNS: u32 = 80;
const ROWS: u32 = 20;
const CELLS: usize = (COLUMNS * ROWS) as usize;
/// Two crops show the same picture when their cells differ by at most this on
/// average and no cell differs by more than `MAX_CELL_DIFF`. A different
/// character moves some cell by far more than the limit (45 or more of 255
/// between any two zh-TW names rendered in a CJK font); a card lit differently
/// or a sparkle over the name only makes a miss, and a miss costs one read.
const MAX_MEAN_DIFF: f64 = 3.0;
const MAX_CELL_DIFF: u8 = 24;
/// Reads kept; the oldest goes first. A game shows a few dozen names at most.
pub const CAPACITY: usize = 64;

#[derive(Clone, Debug, PartialEq)]
pub struct Fingerprint {
    width: u32,
    height: u32,
    cells: Vec<u8>,
}

impl Fingerprint {
    /// None for a crop too small to reduce.
    pub fn of(image: &DynamicImage) -> Option<Self> {
        let luma = image.to_luma8();
        let (width, height) = luma.dimensions();
        if width < COLUMNS || height < ROWS {
            return None;
        }
        let mut sums = vec![0u64; CELLS];
        let mut counts = vec![0u64; CELLS];
        for (x, y, pixel) in luma.enumerate_pixels() {
            let cell = ((y * ROWS / height) * COLUMNS + x * COLUMNS / width) as usize;
            sums[cell] += pixel.0[0] as u64;
            counts[cell] += 1;
        }
        let cells = sums
            .iter()
            .zip(&counts)
            .map(|(sum, count)| (sum / (*count).max(1)) as u8)
            .collect();
        Some(Self { width, height, cells })
    }

    /// The average cell difference, or None when the two are not the same picture.
    fn distance(&self, other: &Self) -> Option<f64> {
        if self.width != other.width || self.height != other.height {
            return None;
        }
        let mut total = 0u64;
        for (a, b) in self.cells.iter().zip(&other.cells) {
            let diff = a.abs_diff(*b);
            if diff > MAX_CELL_DIFF {
                return None;
            }
            total += diff as u64;
        }
        let mean = total as f64 / CELLS as f64;
        (mean <= MAX_MEAN_DIFF).then_some(mean)
    }
}

struct Entry<K> {
    key: K,
    print: Fingerprint,
    text: Option<String>,
    /// Reused for later looks: an expected name, or the same text read twice.
    settled: bool,
}

/// Reads by picture. `K` is whatever else the read depended on (the OCR
/// languages), so a read is reused only under the same settings.
pub struct ReadCache<K> {
    entries: Vec<Entry<K>>,
}

impl<K: PartialEq> ReadCache<K> {
    pub const fn new() -> Self {
        Self { entries: Vec::new() }
    }

    /// The entry whose picture is closest to `print`, under the same settings.
    fn closest(&self, key: &K, print: &Fingerprint) -> Option<usize> {
        self.entries
            .iter()
            .enumerate()
            .filter(|(_, entry)| entry.key == *key)
            .filter_map(|(index, entry)| entry.print.distance(print).map(|d| (index, d)))
            .min_by(|a, b| a.1.total_cmp(&b.1))
            .map(|(index, _)| index)
    }

    /// The text read from the closest matching picture (None inside: no text
    /// was found there), or None when no settled read matches and the picture
    /// must be read.
    pub fn get(&mut self, key: &K, print: &Fingerprint) -> Option<Option<String>> {
        let index = self.closest(key, print)?;
        if !self.entries[index].settled {
            return None;
        }
        let entry = self.entries.remove(index);
        let text = entry.text.clone();
        self.entries.push(entry);
        Some(text)
    }

    /// Keeps a fresh read. `expected`: the text is a name the overlay expects,
    /// trusted at once. Anything else settles only when the closest earlier
    /// read of the same picture found the same text; until then the picture
    /// is read again on every look.
    pub fn put(&mut self, key: K, print: Fingerprint, text: Option<String>, expected: bool) {
        let earlier = self.closest(&key, &print);
        let settled = expected || earlier.is_some_and(|index| self.entries[index].text == text);
        if let Some(index) = earlier.filter(|&index| !self.entries[index].settled) {
            self.entries.remove(index);
        }
        self.entries.push(Entry { key, print, text, settled });
        if self.entries.len() > CAPACITY {
            self.entries.remove(0);
        }
    }

    pub fn clear(&mut self) {
        self.entries.clear();
    }
}

/// The writing system of the game's language, to keep only the augment names
/// written in it as hints for the OCR.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Script {
    /// Chinese characters.
    Han,
    /// Kanji and kana.
    Japanese,
    Hangul,
    Latin,
    Cyrillic,
}

fn is_han(c: char) -> bool {
    matches!(c, '\u{4E00}'..='\u{9FFF}' | '\u{3400}'..='\u{4DBF}' | '\u{F900}'..='\u{FAFF}')
}

fn is_kana(c: char) -> bool {
    matches!(c, '\u{3040}'..='\u{30FF}')
}

fn is_hangul(c: char) -> bool {
    matches!(c, '\u{AC00}'..='\u{D7AF}' | '\u{1100}'..='\u{11FF}' | '\u{3130}'..='\u{318F}')
}

fn is_cyrillic(c: char) -> bool {
    matches!(c, '\u{0400}'..='\u{052F}')
}

/// Latin letters with their accents: Latin-1, Latin Extended-A and -B, and the
/// Extended Additional block Vietnamese stacks its tone marks in.
fn is_latin_text(c: char) -> bool {
    c < '\u{0250}' || matches!(c, '\u{1E00}'..='\u{1EFF}') || c.is_whitespace()
}

/// The names written in `script`; every name when the script is not known.
pub fn names_in_script(names: &[String], script: Option<Script>) -> Vec<String> {
    let keep = |name: &str| match script {
        None => true,
        Some(Script::Han) => name.chars().any(is_han),
        Some(Script::Japanese) => name.chars().any(|c| is_han(c) || is_kana(c)),
        Some(Script::Hangul) => name.chars().any(is_hangul),
        Some(Script::Latin) => name.chars().all(is_latin_text),
        Some(Script::Cyrillic) => name.chars().any(is_cyrillic),
    };
    names.iter().filter(|name| keep(name)).cloned().collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{Rgba, RgbaImage};

    /// A dark crop with light bars where `marks` says, standing in for letters.
    fn crop(marks: &[(u32, u32)], shade: u8) -> DynamicImage {
        let mut image = RgbaImage::from_pixel(320, 48, Rgba([20, 20, 30, 255]));
        for &(from, to) in marks {
            for x in from..to {
                for y in 12..36 {
                    image.put_pixel(x, y, Rgba([shade, shade, shade, 255]));
                }
            }
        }
        DynamicImage::ImageRgba8(image)
    }

    #[test]
    fn the_same_name_reads_from_the_cache() {
        let mut cache = ReadCache::new();
        let first = Fingerprint::of(&crop(&[(20, 60), (80, 140)], 230)).unwrap();
        cache.put(1, first, Some("沉重王冠".to_string()), true);
        // The same card a moment later, a shade lighter.
        let again = Fingerprint::of(&crop(&[(20, 60), (80, 140)], 236)).unwrap();
        assert_eq!(cache.get(&1, &again), Some(Some("沉重王冠".to_string())));
    }

    /// Round 3 (Nov 1): a card caught mid fade-in read as nothing, and that
    /// read was reused for the finished card, so no badge came until the mouse
    /// moved. A read that is not an expected name is reused only once a second
    /// read of the same picture agrees.
    #[test]
    fn an_unexpected_read_is_read_again_until_a_second_read_agrees() {
        let mut cache = ReadCache::new();
        let fading = Fingerprint::of(&crop(&[(20, 60), (80, 140)], 222)).unwrap();
        cache.put(1, fading, None, false);
        let finished = Fingerprint::of(&crop(&[(20, 60), (80, 140)], 230)).unwrap();
        assert_eq!(cache.get(&1, &finished), None, "the fading read must not stand for the finished card");
        // The finished card reads as its name, and that read is reused.
        cache.put(1, finished.clone(), Some("沉重王冠".to_string()), true);
        assert_eq!(cache.get(&1, &finished), Some(Some("沉重王冠".to_string())));

        // A stat shard's name (not an augment) is read twice, then reused.
        let mut cache = ReadCache::new();
        let shard = Fingerprint::of(&crop(&[(20, 60), (90, 150)], 230)).unwrap();
        cache.put(1, shard.clone(), Some("物理防禦碎片".to_string()), false);
        assert_eq!(cache.get(&1, &shard), None);
        cache.put(1, shard.clone(), Some("物理防禦碎片".to_string()), false);
        assert_eq!(cache.get(&1, &shard), Some(Some("物理防禦碎片".to_string())));
        assert_eq!(cache.entries.len(), 1, "the unsettled read is replaced, not kept beside");

        // Two reads that disagree keep it unsettled.
        let mut cache = ReadCache::new();
        cache.put(1, shard.clone(), Some("物理防".to_string()), false);
        cache.put(1, shard.clone(), Some("物理防禦碎片".to_string()), false);
        assert_eq!(cache.get(&1, &shard), None);
    }

    #[test]
    fn another_name_is_read_again() {
        let mut cache = ReadCache::new();
        cache.put(1, Fingerprint::of(&crop(&[(20, 60), (80, 140)], 230)).unwrap(), Some("a".into()), true);
        let other = Fingerprint::of(&crop(&[(20, 60), (90, 150)], 230)).unwrap();
        assert_eq!(cache.get(&1, &other), None);
        let longer = Fingerprint::of(&crop(&[(20, 60), (80, 140), (160, 200)], 230)).unwrap();
        assert_eq!(cache.get(&1, &longer), None);
    }

    /// A card-name crop standing in for a real one: four glyphs of sixteen
    /// strokes each, laid out by the glyph's seed. Every name is alike in size
    /// and ink, as four characters of one font are; only where the strokes
    /// fall differs, and names often share most of their characters.
    fn name_crop(glyphs: [u64; 4]) -> DynamicImage {
        let mut image = RgbaImage::from_pixel(330, 90, Rgba([22, 24, 30, 255]));
        for (slot, seed) in glyphs.into_iter().enumerate() {
            let mut state = seed.wrapping_mul(0x9E37_79B9_7F4A_7C15) | 1;
            let mut next = move |bound: u32| {
                state ^= state << 13;
                state ^= state >> 7;
                state ^= state << 17;
                (state % u64::from(bound)) as u32
            };
            let left = 120 + slot as u32 * 24;
            for _ in 0..16 {
                let (w, h) = if next(2) == 0 { (6 + next(12), 2) } else { (2, 6 + next(14)) };
                let (x, y) = (left + next(23 - w), 56 + next(25 - h));
                for px in x..x + w {
                    for py in y..y + h {
                        image.put_pixel(px, py, Rgba([235, 235, 230, 255]));
                    }
                }
            }
        }
        DynamicImage::ImageRgba8(image)
    }

    /// A name that was not read before must not be taken for another one: the
    /// wrong read comes back as a card the player does not hold, badge and all.
    /// Names that differ in one character ("Jeweled Gauntlet", "Jeweled
    /// Bracelet") are the closest pairs.
    #[test]
    fn a_new_name_is_not_taken_for_another_name() {
        for other in 0..60 {
            let mut cache = ReadCache::new();
            cache.put(1, Fingerprint::of(&name_crop([1, 2, 3, other])).unwrap(), Some("read".into()), true);
            let new = Fingerprint::of(&name_crop([1, 2, 3, other + 1000])).unwrap();
            assert_eq!(cache.get(&1, &new), None, "last character {other} matched another one");
        }
        for other in 0..60 {
            let mut cache = ReadCache::new();
            cache.put(1, Fingerprint::of(&name_crop([other, 2, 3, 4])).unwrap(), Some("read".into()), true);
            let new = Fingerprint::of(&name_crop([other + 1000, 2, 3, 4])).unwrap();
            assert_eq!(cache.get(&1, &new), None, "first character {other} matched another one");
        }
    }

    #[test]
    fn reads_under_other_settings_or_sizes_are_not_reused() {
        let mut cache = ReadCache::new();
        let print = Fingerprint::of(&crop(&[(20, 60)], 230)).unwrap();
        cache.put(1, print.clone(), Some("a".into()), true);
        assert_eq!(cache.get(&2, &print), None);
        let smaller = DynamicImage::ImageRgba8(RgbaImage::from_pixel(160, 24, Rgba([20, 20, 30, 255])));
        assert_eq!(cache.get(&1, &Fingerprint::of(&smaller).unwrap()), None);
    }

    #[test]
    fn the_oldest_read_goes_first() {
        let mut cache = ReadCache::new();
        for i in 0..=CAPACITY as u32 {
            cache.put(i, Fingerprint::of(&crop(&[(20, 60)], 230)).unwrap(), None, true);
        }
        let print = Fingerprint::of(&crop(&[(20, 60)], 230)).unwrap();
        assert_eq!(cache.get(&0, &print), None);
        assert_eq!(cache.get(&1, &print), Some(None));
    }

    #[test]
    fn keeps_the_names_of_the_game_language() {
        let names: Vec<String> = ["Heavy Crown", "沉重王冠", "重い王冠", "무거운 왕관", "Café"]
            .iter()
            .map(|name| name.to_string())
            .collect();
        assert_eq!(names_in_script(&names, Some(Script::Latin)), ["Heavy Crown", "Café"]);
        assert_eq!(names_in_script(&names, Some(Script::Han)), ["沉重王冠", "重い王冠"]);
        assert_eq!(names_in_script(&names, Some(Script::Japanese)), ["沉重王冠", "重い王冠"]);
        assert_eq!(names_in_script(&names, Some(Script::Hangul)), ["무거운 왕관"]);
        assert_eq!(names_in_script(&names, None).len(), 5);
    }

    #[test]
    fn accented_and_cyrillic_names_are_kept_for_their_own_scripts() {
        let names: Vec<String> = [
            "Überheilung",
            "Brylantowa Rękawica",
            "Mücevherli Eldiven",
            "Găng Bảo Thạch",
            "Hồi Máu Thừa",
            "Драгоценная перчатка",
            "沉重王冠",
        ]
        .iter()
        .map(|name| name.to_string())
        .collect();
        assert_eq!(
            names_in_script(&names, Some(Script::Latin)),
            [
                "Überheilung",
                "Brylantowa Rękawica",
                "Mücevherli Eldiven",
                "Găng Bảo Thạch",
                "Hồi Máu Thừa"
            ]
        );
        assert_eq!(names_in_script(&names, Some(Script::Cyrillic)), ["Драгоценная перчатка"]);
    }
}
