use wasfun_overlay_lib::calibration::{
    bounding_rect, card_layout_in_capture, content_box, is_pick_button_fill, layout_probe_rect,
    physical_card_rects, physical_rect_for_region, CardLayout,
    physical_to_logical_rect, pick_button_visible, rect_in_capture, region_on_monitor,
    select_viewport, MonitorInfo, Rect, PICK_BUTTON_REGION,
};

fn monitor(width: u32, height: u32, scale_factor: f64) -> MonitorInfo {
    MonitorInfo {
        x: 0,
        y: 0,
        width,
        height,
        scale_factor,
    }
}

fn window(width: u32, height: u32) -> Rect {
    Rect {
        x: 0,
        y: 0,
        width,
        height,
    }
}

#[test]
fn uses_monitor_bounds_for_borderless_1920x1080() {
    let calibration = select_viewport(&monitor(1920, 1080, 1.0), Some(&window(1920, 1080)));

    assert_eq!(calibration.mode, "borderless-monitor-fallback");
    assert_eq!(calibration.viewport.width, 1920);
    assert_eq!(calibration.viewport.height, 1080);
    assert!(calibration.warnings.is_empty());
}

#[test]
fn supports_ultrawide_2560x1080_card_regions_without_clipping() {
    let calibration = select_viewport(&monitor(2560, 1080, 1.0), Some(&window(2560, 1080)));
    let rects = physical_card_rects(&calibration.viewport, CardLayout::Three);

    assert_eq!(rects.len(), 3);
    for rect in rects {
        assert!(rect.x >= 0);
        assert!(rect.y >= 0);
        assert!(rect.x as u32 + rect.width <= 2560);
        assert!(rect.y as u32 + rect.height <= 1080);
    }
}

#[test]
fn converts_physical_pixels_to_logical_css_pixels() {
    let logical = physical_to_logical_rect(&window(2560, 1440), 1.25);

    assert_eq!(logical.width, 2048);
    assert_eq!(logical.height, 1152);
}

#[test]
fn falls_back_to_monitor_when_league_window_is_missing() {
    let calibration = select_viewport(&monitor(2560, 1080, 1.0), None);

    assert_eq!(calibration.mode, "monitor-fallback");
    assert_eq!(calibration.viewport.width, 2560);
    assert!(
        calibration
            .warnings
            .contains(&"League window not detected; using monitor bounds.".to_string())
    );
}

#[test]
fn content_box_is_the_whole_viewport_at_16_9_and_narrower() {
    for (width, height) in [(1280, 720), (1920, 1080), (3840, 2160), (1920, 1200), (1280, 1024)] {
        let viewport = window(width, height);
        assert_eq!(content_box(&viewport), viewport);
    }
}

#[test]
fn content_box_centres_16_9_in_ultrawide_windows() {
    let box_2560 = content_box(&window(2560, 1080));
    assert_eq!((box_2560.x, box_2560.width, box_2560.height), (320, 1920, 1080));

    let box_3440 = content_box(&Rect { x: 100, y: 50, width: 3440, height: 1440 });
    assert_eq!((box_3440.x, box_3440.y, box_3440.width), (540, 50, 2560));
}

#[test]
fn cards_stay_centred_at_every_aspect_ratio() {
    for (width, height) in [(1280, 720), (1920, 1080), (2560, 1080), (3440, 1440), (1920, 1200)] {
        let rects = physical_card_rects(&window(width, height), CardLayout::Three);
        let left_margin = rects[0].x;
        let right_margin = width as i32 - (rects[2].x + rects[2].width as i32);

        assert!((left_margin - right_margin).abs() <= 2, "{width}x{height}");
        assert_eq!(rects[0].y, (0.347 * height as f64).round() as i32);
    }
}

#[test]
fn ultrawide_cards_match_the_16_9_layout_shifted_to_the_centre() {
    let ultrawide = physical_card_rects(&window(2560, 1080), CardLayout::Three);
    let standard = physical_card_rects(&window(1920, 1080), CardLayout::Three);

    for (wide, normal) in ultrawide.iter().zip(standard.iter()) {
        assert_eq!(wide.x - normal.x, 320);
        assert_eq!((wide.y, wide.width, wide.height), (normal.y, normal.width, normal.height));
    }
}

#[test]
fn crops_at_the_same_place_when_capture_and_screen_share_units() {
    let monitor = MonitorInfo { x: 1920, y: 0, width: 1920, height: 1080, scale_factor: 1.0 };
    let card = Rect { x: 1920 + 420, y: 375, width: 330, height: 90 };

    assert_eq!(
        rect_in_capture(&card, &monitor, 1920, 1080),
        Some(Rect { x: 420, y: 375, width: 330, height: 90 })
    );
}

#[test]
fn scales_point_rects_into_a_retina_capture() {
    // macOS reports the screen in points; the capture comes back in pixels.
    let monitor = MonitorInfo { x: 0, y: 0, width: 1512, height: 982, scale_factor: 2.0 };
    let card = Rect { x: 331, y: 341, width: 260, height: 82 };

    assert_eq!(
        rect_in_capture(&card, &monitor, 3024, 1964),
        Some(Rect { x: 662, y: 682, width: 520, height: 164 })
    );
}

#[test]
fn skips_rects_outside_the_capture() {
    let monitor = MonitorInfo { x: 0, y: 0, width: 1920, height: 1080, scale_factor: 1.0 };

    assert_eq!(rect_in_capture(&Rect { x: -10, y: 0, width: 100, height: 50 }, &monitor, 1920, 1080), None);
    assert_eq!(rect_in_capture(&Rect { x: 1900, y: 0, width: 100, height: 50 }, &monitor, 1920, 1080), None);
}

#[test]
fn the_three_card_names_share_one_band() {
    let band = bounding_rect(&physical_card_rects(&window(1920, 1080), CardLayout::Three)).unwrap();
    assert_eq!(band, Rect { x: 420, y: 375, width: 1079, height: 90 });
    assert_eq!(bounding_rect(&[]), None);
}

#[test]
fn regions_are_captured_relative_to_their_monitor() {
    // A second monitor to the right, reported in points as macOS does.
    let monitor = MonitorInfo { x: 1512, y: 0, width: 1512, height: 982, scale_factor: 2.0 };

    assert_eq!(
        region_on_monitor(&Rect { x: 1512 + 331, y: 341, width: 260, height: 82 }, &monitor),
        Some((331, 341, 260, 82))
    );
    assert_eq!(region_on_monitor(&Rect { x: 1500, y: 341, width: 260, height: 82 }, &monitor), None);
    assert_eq!(region_on_monitor(&Rect { x: 2900, y: 341, width: 260, height: 82 }, &monitor), None);
    assert_eq!(region_on_monitor(&Rect { x: 1600, y: 341, width: 0, height: 82 }, &monitor), None);
}

/// Bottom-middle crops of 1920x1080 zh-TW captures from 2026-10-21, taken at
/// (768, 756) in the full frame.
fn pick_button_in_corpus_frame(name: &str) -> bool {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../corpus/pick-button")
        .join(name);
    let crop = image::open(&path)
        .unwrap_or_else(|error| panic!("{}: {}", path.display(), error))
        .to_rgb8();
    let rect = physical_rect_for_region(&PICK_BUTTON_REGION, &window(1920, 1080));
    pick_button_visible(&rect, |x, y| crop.get_pixel(x - 768, y - 756).0)
}

#[test]
fn pick_button_is_found_on_every_kind_of_pick_screen() {
    assert!(pick_button_in_corpus_frame("shown-silver.png"));
    assert!(pick_button_in_corpus_frame("shown-gold.png"));
    assert!(pick_button_in_corpus_frame("shown-pentakill.png"));
    // 26.23 (2026-11-19): portraits above the cards, a bonus line in each.
    assert!(pick_button_in_corpus_frame("shown-26-23-with-portraits.png"));
}

#[test]
fn pick_button_covered_by_a_tooltip_is_not_seen() {
    assert!(!pick_button_in_corpus_frame("covered-by-tooltip.png"));
    assert!(!pick_button_in_corpus_frame("covered-by-card-tooltip.png"));
}

#[test]
fn pick_button_fill_is_the_dark_teal_only() {
    assert!(is_pick_button_fill([9, 81, 99]));
    assert!(is_pick_button_fill([8, 62, 76]));
    assert!(is_pick_button_fill([10, 114, 139]));
    // Gold frame, cyan border, tooltip black, mana bar green, map ice.
    assert!(!is_pick_button_fill([155, 127, 78]));
    assert!(!is_pick_button_fill([114, 186, 214]));
    assert!(!is_pick_button_fill([8, 12, 16]));
    assert!(!is_pick_button_fill([0, 89, 11]));
    assert!(!is_pick_button_fill([120, 160, 190]));
}

#[test]
fn pick_button_needs_most_of_its_area() {
    let rect = Rect {
        x: 10,
        y: 10,
        width: 100,
        height: 20,
    };
    assert!(pick_button_visible(&rect, |_, _| [9, 81, 99]));
    // Half the button under something else is not enough.
    assert!(!pick_button_visible(&rect, |x, _| if x < 60 {
        [9, 81, 99]
    } else {
        [8, 12, 16]
    }));
    let empty = Rect {
        width: 0,
        ..rect
    };
    assert!(!pick_button_visible(&empty, |_, _| [9, 81, 99]));
}

/// The strip of card frames (rows 540-648, columns 192-1728 of a 1920x1080
/// capture) cut from real games' screenshots: corpus/card-layout.
fn layout_of_corpus_strip(name: &str) -> CardLayout {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../corpus/card-layout")
        .join(name);
    let strip = image::open(&path)
        .unwrap_or_else(|error| panic!("{}: {}", path.display(), error))
        .to_rgba8();
    let viewport = window(1920, 1080);
    let probe = layout_probe_rect(&viewport);
    assert_eq!((probe.x, probe.y, probe.width, probe.height), (192, 540, 1536, 108));
    let area = MonitorInfo {
        x: probe.x,
        y: probe.y,
        width: probe.width,
        height: probe.height,
        scale_factor: 1.0,
    };
    card_layout_in_capture(&viewport, &probe, &area, &strip)
}

#[test]
fn four_card_offer_is_told_from_the_frames() {
    assert_eq!(layout_of_corpus_strip("four-cards-2026-11-19.png"), CardLayout::Four);
}

#[test]
fn three_card_offers_stay_three_in_every_tier_and_with_a_card_lifted_by_the_pointer() {
    for name in [
        "three-cards-a.png",
        "three-cards-b.png",
        "three-cards-c.png",
        "three-cards-d.png",
        "three-cards-e.png",
        "three-cards-hovered.png",
        // 26.23 draws a champion portrait above each card and a bonus line at
        // the foot of its text; the frames are the same.
        "three-cards-with-portraits-2026-11-19.png",
    ] {
        assert_eq!(layout_of_corpus_strip(name), CardLayout::Three, "{name}");
    }
}

#[test]
fn three_card_names_of_the_26_23_screen_fall_inside_the_name_regions() {
    // Name text of the 2026-11-19 screenshot at 1920x1080: (left, right) at y 433-455.
    let names = [(539, 643), (917, 1002), (1285, 1369)];
    let rects = physical_card_rects(&window(1920, 1080), CardLayout::Three);
    assert_eq!(rects.len(), 3);
    for (rect, (left, right)) in rects.iter().zip(names) {
        assert!(rect.x <= left && rect.x + rect.width as i32 >= right, "{rect:?} misses the name at {left}-{right}");
        assert!(rect.y <= 433 && rect.y + rect.height as i32 >= 455, "{rect:?} misses the name rows");
    }
}

#[test]
fn a_screen_without_cards_is_read_as_three_like_before() {
    for name in ["not-a-pick-a.png", "not-a-pick-b.png", "not-a-pick-c.png"] {
        assert_eq!(layout_of_corpus_strip(name), CardLayout::Three, "{name}");
    }
}

#[test]
fn four_card_names_are_cut_from_inside_each_card_and_clear_of_the_next() {
    // Card frames of the four-card screenshot at 1920x1080 (left edge, right edge).
    let cards = [(260, 556), (628, 924), (996, 1292), (1364, 1660)];
    let rects = physical_card_rects(&window(1920, 1080), CardLayout::Four);
    assert_eq!(rects.len(), 4);
    for (rect, (left, right)) in rects.iter().zip(cards) {
        assert!(rect.x >= left + 8, "{rect:?} starts left of card {left}");
        assert!(rect.x + rect.width as i32 <= right - 8, "{rect:?} ends right of card {right}");
        // The name sits at y 433-455 in the screenshot.
        assert!(rect.y <= 433 && rect.y + rect.height as i32 >= 455);
    }
    // The names stay clear of the frames, and of the reroll buttons below.
    assert!(rects.iter().all(|rect| rect.y + rect.height as i32 <= 470));
}

#[test]
fn four_card_offer_fits_an_ultrawide_window_without_clipping() {
    let viewport = window(3440, 1440);
    let rects = physical_card_rects(&viewport, CardLayout::Four);
    let content = content_box(&viewport);
    for rect in rects {
        assert!(rect.x >= content.x);
        assert!(rect.x + rect.width as i32 <= content.x + content.width as i32);
    }
}
