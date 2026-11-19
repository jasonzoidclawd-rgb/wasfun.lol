use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MonitorInfo {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    pub scale_factor: f64,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CardRegion {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct OverlayCalibration {
    pub monitor: MonitorInfo,
    pub game_window: Option<Rect>,
    pub viewport: Rect,
    pub mode: String,
    pub warnings: Vec<String>,
}

pub const CARD_NAME_REGIONS: [CardRegion; 3] = [
    CardRegion {
        x: 0.219,
        y: 0.347,
        w: 0.172,
        h: 0.083,
    },
    CardRegion {
        x: 0.414,
        y: 0.347,
        w: 0.172,
        h: 0.083,
    },
    CardRegion {
        x: 0.609,
        y: 0.347,
        w: 0.172,
        h: 0.083,
    },
];

/// The names when the game offers four cards (seen 2026-11-19, first pick of a
/// game): the cards keep their size and the 368-pixel (1920 wide) pitch, so
/// the four sit centred on the screen's middle. Each crop is kept inside its
/// own card (269 of its 297 pixels) so a neighbour's frame never reaches it.
pub const CARD_NAME_REGIONS_FOUR: [CardRegion; 4] = [
    CardRegion {
        x: 0.142,
        y: 0.347,
        w: 0.140,
        h: 0.083,
    },
    CardRegion {
        x: 0.334,
        y: 0.347,
        w: 0.140,
        h: 0.083,
    },
    CardRegion {
        x: 0.526,
        y: 0.347,
        w: 0.140,
        h: 0.083,
    },
    CardRegion {
        x: 0.717,
        y: 0.347,
        w: 0.140,
        h: 0.083,
    },
];

/// How many cards the pick screen offers.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
pub enum CardLayout {
    Three,
    Four,
}

impl CardLayout {
    pub fn count(self) -> usize {
        match self {
            CardLayout::Three => 3,
            CardLayout::Four => 4,
        }
    }

    pub fn name_regions(self) -> &'static [CardRegion] {
        match self {
            CardLayout::Three => &CARD_NAME_REGIONS,
            CardLayout::Four => &CARD_NAME_REGIONS_FOUR,
        }
    }
}

/// Where the cards' frames stand, in a 1920-wide 16:9 box (measured on
/// 1920x1080 captures of zh-TW games: ten with three cards, one with four):
/// each card's left edge, and the distance from its left frame to its right.
/// The straight sides are drawn in every tier's colour (silver, gold,
/// prismatic) as a light band about 17 px wide on a dark card.
const THREE_CARD_FRAMES: [f64; 3] = [444.0, 812.0, 1180.0];
const FOUR_CARD_FRAMES: [f64; 4] = [260.0, 628.0, 996.0, 1364.0];
const CARD_FRAME_SPAN: f64 = 297.0;
/// The rows of the frames' straight sides, as shares of the box height: below
/// the card text and above the card's lower corners.
pub const LAYOUT_PROBE_Y: (f64, f64) = (0.50, 0.60);
/// A frame is there when its band is this much lighter (0-255) than the
/// lighter of the strips just outside and inside it.
const FRAME_CONTRAST: f64 = 30.0;
/// Frames needed to call a four-card offer; a tooltip or a card lifted under
/// the pointer can hide a few.
const FOUR_CARD_MIN_FRAMES: usize = 6;

/// The strip of the screen the frames are looked for in (the box's full width
/// between 10% and 90%, rows `LAYOUT_PROBE_Y`).
pub fn layout_probe_rect(viewport: &Rect) -> Rect {
    let content = content_box(viewport);
    let region = CardRegion {
        x: 0.10,
        y: LAYOUT_PROBE_Y.0,
        w: 0.80,
        h: LAYOUT_PROBE_Y.1 - LAYOUT_PROBE_Y.0,
    };
    physical_rect_for_region(&region, &content)
}

/// Three cards or four, from the frames on screen. `column_luma(x)` is the mean
/// brightness (0-255) over the probe rows at screen column `x`. Anything that
/// does not show four cards' frames is read as three, as it always was.
pub fn choose_card_layout(viewport: &Rect, column_luma: impl Fn(i32) -> f64) -> CardLayout {
    let content = content_box(viewport);
    let scale = content.width as f64 / 1920.0;
    let mean = |centre: f64, from: f64, to: f64| -> f64 {
        let first = (content.x as f64 + (centre + from) * scale).round() as i32;
        let last = (content.x as f64 + (centre + to) * scale).round() as i32;
        let mut sum = 0.0;
        let mut count = 0;
        for x in first..=last.max(first) {
            sum += column_luma(x);
            count += 1;
        }
        sum / count as f64
    };
    let frames_seen = |lefts: &[f64]| -> usize {
        lefts
            .iter()
            .flat_map(|left| [*left, left + CARD_FRAME_SPAN])
            .filter(|centre| {
                let band = mean(*centre, -10.0, 10.0);
                let outside = mean(*centre, -34.0, -20.0).max(mean(*centre, 20.0, 34.0));
                band - outside >= FRAME_CONTRAST
            })
            .count()
    };
    let four = frames_seen(&FOUR_CARD_FRAMES);
    let three = frames_seen(&THREE_CARD_FRAMES);
    if four >= FOUR_CARD_MIN_FRAMES && four > three {
        CardLayout::Four
    } else {
        CardLayout::Three
    }
}

/// The inside of the blue button under the cards (the one that hides and shows
/// them). The game shows it for every pick: augments, Pentakill ability
/// upgrades and stat anvils, and takes it away once the pick is made. Kept a
/// little inside the button so a slightly different scale still lands on it.
pub const PICK_BUTTON_REGION: CardRegion = CardRegion {
    x: 0.465,
    y: 0.784,
    w: 0.07,
    h: 0.02,
};

/// Share of sampled points that must be the button's teal for it to count.
const PICK_BUTTON_MIN_FILL: f64 = 0.75;
const PICK_BUTTON_SAMPLES_X: u32 = 24;
const PICK_BUTTON_SAMPLES_Y: u32 = 5;

/// The button's fill: a dark teal, (9, 81, 99) at its middle, shading from
/// (8, 62, 76) at the top to (10, 114, 139) at the bottom.
pub fn is_pick_button_fill([r, g, b]: [u8; 3]) -> bool {
    let (r, g, b) = (r as i32, g as i32, b as i32);
    r <= 40
        && (45..=150).contains(&g)
        && (60..=175).contains(&b)
        && b >= g
        && g - r >= 35
        && b - r >= 50
}

/// Whether the pick button fills `rect`, a rect in capture pixels; `pixel`
/// reads one RGB pixel of the capture.
pub fn pick_button_visible(rect: &Rect, pixel: impl Fn(u32, u32) -> [u8; 3]) -> bool {
    if rect.width == 0 || rect.height == 0 || rect.x < 0 || rect.y < 0 {
        return false;
    }
    let mut hits = 0;
    for row in 0..PICK_BUTTON_SAMPLES_Y {
        let y = rect.y as u32 + (rect.height * (2 * row + 1)) / (2 * PICK_BUTTON_SAMPLES_Y);
        for column in 0..PICK_BUTTON_SAMPLES_X {
            let x = rect.x as u32 + (rect.width * (2 * column + 1)) / (2 * PICK_BUTTON_SAMPLES_X);
            if is_pick_button_fill(pixel(x, y)) {
                hits += 1;
            }
        }
    }
    hits as f64 >= PICK_BUTTON_MIN_FILL * (PICK_BUTTON_SAMPLES_X * PICK_BUTTON_SAMPLES_Y) as f64
}

const FULLSCREEN_TOLERANCE_PX: i32 = 24;
const FULLSCREEN_TOLERANCE_RATIO: f64 = 0.02;

pub fn select_viewport(monitor: &MonitorInfo, game_window: Option<&Rect>) -> OverlayCalibration {
    match game_window {
        Some(window) if rect_approximately_matches_monitor(monitor, window) => {
            OverlayCalibration {
                monitor: monitor.clone(),
                game_window: Some(window.clone()),
                viewport: monitor_rect(monitor),
                mode: "borderless-monitor-fallback".to_string(),
                warnings: Vec::new(),
            }
        }
        Some(window) => OverlayCalibration {
            monitor: monitor.clone(),
            game_window: Some(window.clone()),
            viewport: window.clone(),
            mode: "league-window".to_string(),
            warnings: Vec::new(),
        },
        None => OverlayCalibration {
            monitor: monitor.clone(),
            game_window: None,
            viewport: monitor_rect(monitor),
            mode: "monitor-fallback".to_string(),
            warnings: vec!["League window not detected; using monitor bounds.".to_string()],
        },
    }
}

pub fn rect_approximately_matches_monitor(monitor: &MonitorInfo, rect: &Rect) -> bool {
    let tolerance = fullscreen_tolerance(monitor);

    (monitor.x - rect.x).abs() <= tolerance
        && (monitor.y - rect.y).abs() <= tolerance
        && (right_monitor(monitor) - right_rect(rect)).abs() <= tolerance
        && (bottom_monitor(monitor) - bottom_rect(rect)).abs() <= tolerance
}

/// `choose_card_layout` on a capture: `probe` is `layout_probe_rect` and `area`
/// the screen area the image shows (as `rect_in_capture` takes it).
pub fn card_layout_in_capture(
    viewport: &Rect,
    probe: &Rect,
    area: &MonitorInfo,
    image: &image::RgbaImage,
) -> CardLayout {
    let Some(strip) = rect_in_capture(probe, area, image.width(), image.height()) else {
        return CardLayout::Three;
    };
    if strip.width == 0 || strip.height == 0 {
        return CardLayout::Three;
    }
    let scale_x = image.width() as f64 / area.width.max(1) as f64;
    let step = (strip.height / 24).max(1) as usize;
    choose_card_layout(viewport, |x| {
        let column = ((x - area.x) as f64 * scale_x).round() as i64;
        if column < strip.x as i64 || column >= strip.x as i64 + strip.width as i64 {
            return 0.0;
        }
        let (mut sum, mut count) = (0.0, 0u32);
        let top = strip.y as u32;
        for row in (top..top + strip.height).step_by(step) {
            let [r, g, b, _] = image.get_pixel(column as u32, row).0;
            sum += (r as f64 + g as f64 + b as f64) / 3.0;
            count += 1;
        }
        sum / count.max(1) as f64
    })
}

pub fn physical_card_rects(viewport: &Rect, layout: CardLayout) -> Vec<Rect> {
    layout
        .name_regions()
        .iter()
        .map(|region| physical_rect_for_region(region, viewport))
        .collect()
}

/// League lays its centred screens out in a 16:9 box scaled to the window
/// height. In a window wider than 16:9 (ultrawide) that box sits in the middle;
/// otherwise the whole viewport is used, as before.
pub fn content_box(viewport: &Rect) -> Rect {
    let wider_than_16_9 = viewport.width as u64 * 9 > viewport.height as u64 * 16;
    if !wider_than_16_9 {
        return viewport.clone();
    }

    let width = (viewport.height as f64 * 16.0 / 9.0).round() as u32;
    let margin = (viewport.width - width) / 2;
    Rect {
        x: viewport.x + margin as i32,
        y: viewport.y,
        width,
        height: viewport.height,
    }
}

pub fn physical_rect_for_region(region: &CardRegion, viewport: &Rect) -> Rect {
    let content = content_box(viewport);
    let x = content.x + (region.x * content.width as f64).round() as i32;
    let y = content.y + (region.y * content.height as f64).round() as i32;
    let width = (region.w * content.width as f64).round() as u32;
    let height = (region.h * content.height as f64).round() as u32;
    let max_width = (right_rect(viewport) - x).max(0) as u32;
    let max_height = (bottom_rect(viewport) - y).max(0) as u32;

    Rect {
        x,
        y,
        width: width.min(max_width),
        height: height.min(max_height),
    }
}

pub fn physical_to_logical_rect(rect: &Rect, scale_factor: f64) -> Rect {
    let divisor = safe_scale_factor(scale_factor);

    Rect {
        x: (rect.x as f64 / divisor).round() as i32,
        y: (rect.y as f64 / divisor).round() as i32,
        width: (rect.width as f64 / divisor).round() as u32,
        height: (rect.height as f64 / divisor).round() as u32,
    }
}

/// Where a screen rect lies inside a capture of `monitor`, in capture pixels.
/// Screen coordinates are points on macOS while a Retina capture is in pixels,
/// so the capture's own size sets the scale (1 on Windows). `None` when the
/// rect does not fit inside the capture.
pub fn rect_in_capture(
    rect: &Rect,
    monitor: &MonitorInfo,
    capture_width: u32,
    capture_height: u32,
) -> Option<Rect> {
    if monitor.width == 0 || monitor.height == 0 {
        return None;
    }
    let scale_x = capture_width as f64 / monitor.width as f64;
    let scale_y = capture_height as f64 / monitor.height as f64;

    let x = ((rect.x - monitor.x) as f64 * scale_x).round() as i64;
    let y = ((rect.y - monitor.y) as f64 * scale_y).round() as i64;
    let width = (rect.width as f64 * scale_x).round() as i64;
    let height = (rect.height as f64 * scale_y).round() as i64;

    let fits = x >= 0
        && y >= 0
        && x + width <= capture_width as i64
        && y + height <= capture_height as i64;
    fits.then_some(Rect {
        x: x as i32,
        y: y as i32,
        width: width as u32,
        height: height as u32,
    })
}

/// The smallest rect holding every rect in `rects`; `None` for none.
pub fn bounding_rect(rects: &[Rect]) -> Option<Rect> {
    let first = rects.first()?;
    let (mut left, mut top) = (first.x, first.y);
    let (mut right, mut bottom) = (right_rect(first), bottom_rect(first));
    for rect in &rects[1..] {
        left = left.min(rect.x);
        top = top.min(rect.y);
        right = right.max(right_rect(rect));
        bottom = bottom.max(bottom_rect(rect));
    }
    Some(Rect {
        x: left,
        y: top,
        width: (right - left) as u32,
        height: (bottom - top) as u32,
    })
}

/// `rect` relative to the monitor's top-left corner, as a region capture takes
/// it: (x, y, width, height). `None` when it is empty or not wholly on the
/// monitor.
pub fn region_on_monitor(rect: &Rect, monitor: &MonitorInfo) -> Option<(u32, u32, u32, u32)> {
    let x = rect.x as i64 - monitor.x as i64;
    let y = rect.y as i64 - monitor.y as i64;
    let fits = rect.width > 0
        && rect.height > 0
        && x >= 0
        && y >= 0
        && x + rect.width as i64 <= monitor.width as i64
        && y + rect.height as i64 <= monitor.height as i64;
    fits.then_some((x as u32, y as u32, rect.width, rect.height))
}

pub fn overlap_area(left: &Rect, right: &MonitorInfo) -> u64 {
    let x1 = left.x.max(right.x);
    let y1 = left.y.max(right.y);
    let x2 = right_rect(left).min(right_monitor(right));
    let y2 = bottom_rect(left).min(bottom_monitor(right));

    if x2 <= x1 || y2 <= y1 {
        return 0;
    }

    ((x2 - x1) as u64) * ((y2 - y1) as u64)
}

fn monitor_rect(monitor: &MonitorInfo) -> Rect {
    Rect {
        x: monitor.x,
        y: monitor.y,
        width: monitor.width,
        height: monitor.height,
    }
}

fn fullscreen_tolerance(monitor: &MonitorInfo) -> i32 {
    FULLSCREEN_TOLERANCE_PX.max(
        (monitor.width.max(monitor.height) as f64 * FULLSCREEN_TOLERANCE_RATIO).round() as i32,
    )
}

fn right_rect(rect: &Rect) -> i32 {
    rect.x + rect.width as i32
}

fn bottom_rect(rect: &Rect) -> i32 {
    rect.y + rect.height as i32
}

fn right_monitor(monitor: &MonitorInfo) -> i32 {
    monitor.x + monitor.width as i32
}

fn bottom_monitor(monitor: &MonitorInfo) -> i32 {
    monitor.y + monitor.height as i32
}

fn safe_scale_factor(scale_factor: f64) -> f64 {
    if scale_factor.is_finite() && scale_factor > 0.0 {
        scale_factor
    } else {
        1.0
    }
}
