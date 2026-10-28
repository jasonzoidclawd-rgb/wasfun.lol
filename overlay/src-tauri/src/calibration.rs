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

pub fn physical_card_rects(viewport: &Rect) -> Vec<Rect> {
    CARD_NAME_REGIONS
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
