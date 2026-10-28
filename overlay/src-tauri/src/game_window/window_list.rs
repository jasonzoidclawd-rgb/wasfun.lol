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

/// Windows this small (tooltips, invisible helper windows) never count as the
/// window in front of the game.
const MIN_BLOCKING_SIDE: u32 = 64;

/// One on-screen window, as the window list reports it, front to back.
#[derive(Clone, Debug, PartialEq)]
pub struct ListedWindow {
    pub owner_pid: i32,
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

/// Whether no other app's ordinary window lies above `windows[index]`: it is
/// in front. `windows` is ordered front to back; system layers (menu bar,
/// Dock, notifications) and our overlay are ignored.
fn in_front(windows: &[ListedWindow], index: usize, own_pid: i32) -> bool {
    let pid = windows[index].owner_pid;
    !windows[..index]
        .iter()
        .any(|window| window.owner_pid != pid && can_cover_game(window, own_pid))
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
    window.title == CLIENT_TITLE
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
