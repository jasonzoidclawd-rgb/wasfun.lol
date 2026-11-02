//! Picks the League game window out of the macOS window list. Pure, so the
//! rules are tested on every platform; `macos.rs` feeds it the real list.

use super::GameWindow;
use crate::calibration::Rect;

/// The in-game window's title. The lobby client's windows are titled
/// differently, so they never match. Reading titles needs the Screen Recording
/// permission, which card reading needs anyway.
const GAME_TITLE_PREFIX: &str = "League of Legends (TM)";

/// The League client's window, where champion select is drawn; its title is
/// exactly this, which no other League window has.
const CLIENT_TITLE: &str = "League of Legends";

/// The client process's name in the window list (LeagueClientUx on the Mac
/// mini, Nov 1 2026). Unlike a title it is listed without the Screen Recording
/// permission, so the client is found even when its window has no title. The
/// game's process is "League Of Legends", with a capital O.
const CLIENT_OWNER: &str = "League of Legends";

/// Windows this small (tooltips, invisible helper windows) never count as the
/// window in front of the game.
const MIN_BLOCKING_SIDE: u32 = 64;

/// One on-screen window, as the window list reports it, front to back.
#[derive(Clone, Debug, PartialEq)]
pub struct ListedWindow {
    pub owner_pid: i32,
    /// The owning process's name; listed without any permission.
    pub owner_name: String,
    /// Empty when the title is unreadable (no Screen Recording permission).
    pub title: String,
    /// 0 for ordinary app windows; the menu bar, Dock and our own overlay sit
    /// higher. League in Fullscreen draws at a shielding level.
    pub layer: i32,
    pub alpha: f64,
    /// Screen points, top-left origin.
    pub rect: Rect,
}

fn is_game(window: &ListedWindow) -> bool {
    window.title.starts_with(GAME_TITLE_PREFIX)
        && window.alpha > 0.0
        && window.rect.width > 0
        && window.rect.height > 0
}

/// Could this window be what the player is looking at instead of the game?
fn can_cover_game(window: &ListedWindow, own_pid: i32) -> bool {
    window.owner_pid != own_pid
        && window.layer == 0
        && window.alpha > 0.0
        && window.rect.width >= MIN_BLOCKING_SIDE
        && window.rect.height >= MIN_BLOCKING_SIDE
}

/// Whether two rects share any area.
fn overlaps(a: &Rect, b: &Rect) -> bool {
    let (a_right, a_bottom) = (i64::from(a.x) + i64::from(a.width), i64::from(a.y) + i64::from(a.height));
    let (b_right, b_bottom) = (i64::from(b.x) + i64::from(b.width), i64::from(b.y) + i64::from(b.height));
    i64::from(a.x) < b_right && i64::from(b.x) < a_right && i64::from(a.y) < b_bottom && i64::from(b.y) < a_bottom
}

/// Whether no other app's ordinary window lies above `windows[index]` and
/// over part of it: it is in front. A window above it elsewhere on the screen
/// (a chat beside the client) hides nothing. `windows` is ordered front to
/// back; system layers (menu bar, Dock, notifications) and our overlay are
/// ignored.
fn in_front(windows: &[ListedWindow], index: usize, own_pid: i32) -> bool {
    let target = &windows[index];
    !windows[..index].iter().any(|window| {
        window.owner_pid != target.owner_pid
            && can_cover_game(window, own_pid)
            && overlaps(&window.rect, &target.rect)
    })
}

/// The game window and whether it is in front. `windows` is ordered front to
/// back.
pub fn pick_game_window(windows: &[ListedWindow], own_pid: i32) -> Option<GameWindow> {
    let game = windows.iter().position(is_game)?;
    Some(GameWindow {
        rect: windows[game].rect.clone(),
        foreground: in_front(windows, game, own_pid),
    })
}

fn is_client(window: &ListedWindow) -> bool {
    (window.title == CLIENT_TITLE || window.owner_name == CLIENT_OWNER)
        && !is_game(window)
        && window.layer == 0
        && window.alpha > 0.0
        && window.rect.width >= MIN_BLOCKING_SIDE
        && window.rect.height >= MIN_BLOCKING_SIDE
}

/// The League client's window and whether it is in front. The client has
/// helper windows of the same title; the biggest one is the client.
pub fn pick_client_window(windows: &[ListedWindow], own_pid: i32) -> Option<GameWindow> {
    let client = windows
        .iter()
        .enumerate()
        .filter(|(_, window)| is_client(window))
        .max_by_key(|(_, window)| u64::from(window.rect.width) * u64::from(window.rect.height))?
        .0;
    Some(GameWindow {
        rect: windows[client].rect.clone(),
        foreground: in_front(windows, client, own_pid),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const OWN: i32 = 10;
    const LEAGUE: i32 = 20;

    fn listed(owner_pid: i32, title: &str, layer: i32, width: u32, height: u32) -> ListedWindow {
        ListedWindow {
            owner_pid,
            owner_name: String::new(),
            title: title.to_string(),
            layer,
            alpha: 1.0,
            rect: Rect { x: 0, y: 25, width, height },
        }
    }

    fn game() -> ListedWindow {
        listed(LEAGUE, "League of Legends (TM) Client", 0, 1920, 1080)
    }

    #[test]
    fn finds_the_game_under_the_menu_bar_and_our_overlay() {
        let windows = [
            listed(1, "Menubar", 24, 1920, 25),
            listed(OWN, "wasfun.lol", 2_147_483_639, 1920, 1080),
            game(),
            listed(30, "Safari", 0, 1200, 800),
        ];
        let found = pick_game_window(&windows, OWN).unwrap();
        assert_eq!(found.rect, game().rect);
        assert!(found.foreground);
    }

    #[test]
    fn the_game_is_behind_when_another_app_window_is_above_it() {
        let windows = [listed(30, "Safari", 0, 1200, 800), game()];
        assert!(!pick_game_window(&windows, OWN).unwrap().foreground);
    }

    #[test]
    fn tiny_and_invisible_windows_do_not_cover_the_game() {
        let mut invisible = listed(30, "", 0, 1200, 800);
        invisible.alpha = 0.0;
        let windows = [listed(31, "", 0, 20, 20), invisible, game()];
        assert!(pick_game_window(&windows, OWN).unwrap().foreground);
    }

    #[test]
    fn fullscreen_league_at_a_shielding_level_still_counts() {
        let mut fullscreen = game();
        fullscreen.layer = 2_147_483_629;
        let found = pick_game_window(&[fullscreen.clone()], OWN).unwrap();
        assert_eq!(found.rect, fullscreen.rect);
        assert!(found.foreground);
    }

    #[test]
    fn finds_the_client_by_its_exact_title_and_never_takes_it_for_the_game() {
        let client = listed(LEAGUE + 1, "League of Legends", 0, 1280, 720);
        let windows = [
            listed(OWN, "wasfun.lol", 2_147_483_639, 1280, 720),
            client.clone(),
            listed(LEAGUE + 1, "League of Legends", 0, 300, 200),
            game(),
        ];
        let found = pick_client_window(&windows, OWN).unwrap();
        assert_eq!(found.rect, client.rect, "the biggest window of that title");
        assert!(found.foreground);
        assert_eq!(pick_game_window(&windows, OWN).unwrap().rect, game().rect);
    }

    #[test]
    fn the_client_is_behind_when_another_app_window_is_above_it() {
        let windows = [
            listed(30, "Safari", 0, 1200, 800),
            listed(LEAGUE + 1, "League of Legends", 0, 1280, 720),
        ];
        assert!(!pick_client_window(&windows, OWN).unwrap().foreground);
    }

    #[test]
    fn a_window_above_the_client_elsewhere_on_screen_does_not_hide_it() {
        let mut client = listed(LEAGUE + 1, "League of Legends", 0, 1024, 576);
        client.rect = Rect { x: 130, y: 90, width: 1024, height: 576 };
        let mut beside = listed(30, "Claude", 0, 400, 600);
        beside.rect = Rect { x: 1160, y: 90, width: 400, height: 600 };
        assert!(pick_client_window(&[beside.clone(), client.clone()], OWN).unwrap().foreground);

        // Over part of it, or all of it (the Mac mini on Nov 1): behind.
        let mut corner = beside.clone();
        corner.rect.x = 1100;
        assert!(!pick_client_window(&[corner, client.clone()], OWN).unwrap().foreground);
        let mut covering = beside;
        covering.rect = Rect { x: 2, y: 26, width: 1280, height: 695 };
        assert!(!pick_client_window(&[covering, client], OWN).unwrap().foreground);
    }

    #[test]
    fn finds_the_client_by_its_process_name_when_the_title_is_empty() {
        let mut client = listed(LEAGUE + 1, "", 0, 1024, 576);
        client.owner_name = "League of Legends".to_string();
        let mut helper = listed(LEAGUE + 1, "", 0, 500, 500);
        helper.owner_name = client.owner_name.clone();
        let mut game_process = listed(LEAGUE, "", 0, 1920, 1080);
        game_process.owner_name = "League Of Legends".to_string();
        let found = pick_client_window(&[helper, client.clone(), game_process], OWN).unwrap();
        assert_eq!(found.rect, client.rect, "the biggest window of the client process, never the game's");
        assert!(found.foreground);
    }

    #[test]
    fn no_client_when_only_the_game_or_untitled_windows_are_listed() {
        let windows = [
            game(),
            listed(LEAGUE + 1, "", 0, 1280, 720),
            listed(LEAGUE + 1, "League of Legends", 24, 1280, 720),
            listed(LEAGUE + 1, "Riot Client", 0, 1280, 720),
        ];
        assert_eq!(pick_client_window(&windows, OWN), None);
    }

    #[test]
    fn ignores_the_lobby_client_and_untitled_windows() {
        let windows = [
            listed(LEAGUE + 1, "League of Legends", 0, 1280, 720),
            listed(LEAGUE, "", 0, 1920, 1080),
        ];
        assert_eq!(pick_game_window(&windows, OWN), None);
    }
}
