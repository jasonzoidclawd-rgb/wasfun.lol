# Microsoft Store submission (wasfun.app for Windows)

Dated 2026-10-29. Owner decision 2026-10-28: sign the Windows app through the
free Microsoft Store instead of a paid code-signing certificate. Verify the
package code and workflows before trusting this page.

## What the repo does

- `overlay/scripts/pack-msix.mjs` packs the release exe into an unsigned MSIX
  (the Store signs it). It runs on the Mac mini; no Windows SDK is needed.
  Identity from Partner Center → Product identity:
  - `Package/Identity/Name` = `holeinpants.wasfun.app`
  - `Package/Identity/Publisher` = `CN=2B98FAEA-64D9-445E-8B8F-4A1235A017A8`
  - `Package/Properties/PublisherDisplayName` = `hole in pants`
  - Display name `wasfun.app` (must equal the reserved app name).
- Release Overlay attaches `wasfun.app_<version>_x64.msix` to every release in
  `wasfun.lol-releases`. Overlay Builds packs one on every overlay PR as a check.
- Installed from the Store, the app does not update itself (Store policy); the
  tray's update line says updates come from the Microsoft Store
  (`tray.rs` `update_source`). The website's .exe keeps its own updater.
- The package declares English and Traditional Chinese, so Partner Center asks
  for those two listings.

## Owner steps in Partner Center

1. Actions → Release Overlay → Run workflow on `main` (about 25 minutes).
   Download `wasfun.app_<version>_x64.msix` from the new release.
2. Partner Center → the app → Start your submission.
3. **Pricing and availability:** Free; all markets; public.
4. **Properties:** category Utilities & tools. Privacy policy URL
   `https://wasfun.lol/en/privacy`. Website `https://wasfun.lol`. Support
   `https://wasfun.lol/en/feedback`. Leave the rest at defaults.
5. **Age ratings:** start the IARC questionnaire, pick "Utility, productivity,
   communication, or other". Answer No to every content question (violence,
   sexual content, gambling, drugs, language, user-to-user chat or sharing,
   location sharing, digital purchases, unrestricted web access). Expected
   result: 3+ / Everyone.
6. **Packages:** upload the .msix. Device family: Desktop only.
7. **Store listings:** paste the text below for English (United States) and
   Chinese (Traditional). Screenshots: `screenshot-en-1920x1080.png` and
   `screenshot-zh-TW-1920x1080.png` (made from the site's overlay pictures).
8. **Submission options → Restricted capabilities** (runFullTrust), paste:

   > wasfun.app is a desktop program (Tauri, Win32). It needs full trust to
   > find the League of Legends window and draw a click-through overlay above
   > it, to read the augment cards on screen with Windows OCR, to talk to the
   > League client's local API on 127.0.0.1 (the player's own match history
   > and champion select), and to write item sets into the League install
   > folder. It never injects code into, reads the memory of, or automates the
   > game.

9. **Notes for certification**, paste:

   > The overlay only appears while League of Legends (Riot Games) runs an
   > ARAM: Mayhem game. Without League the app stays in the system tray; its
   > menu shows what it is waiting for. On first launch it shows the game
   > sharing terms: press "Accept and continue". No account or sign-in is
   > needed.

10. Submit. Certification usually takes 1 to 3 business days.

## Store listing: English (United States)

**Description**

wasfun.app puts a tier on every augment card in League of Legends' ARAM: Mayhem, right on the pick screen.

• When the augment cards appear, wasfun.app reads the three cards and shows a tier from S+ to C for your champion above each one, from current-patch statistics.
• In champion select it adds your champion's most-played builds to the in-game shop's Recommended tab.
• It runs in the system tray and draws a click-through overlay. It never touches the game itself.
• 13 languages, including English and Traditional Chinese.
• League must run in Borderless or Windowed mode for the overlay to show.

Free, with game sharing: after each game, the app uploads your own match history for that game (champions, augments, items, results) with an anonymous install key. It never sends your Riot ID, name or chat. Details: https://wasfun.lol/en/privacy

wasfun.app isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.

**What's new in this version:** First Microsoft Store release.

**Product features**
- Tier S+ to C above each augment card
- Champion builds added to the in-game shop
- Click-through overlay, never touches the game
- 13 languages

**Search terms:** ARAM, Mayhem, League of Legends, augments, overlay, tier list, builds

**Copyright:** © 2026 hole in pants

## Store listing: Chinese (Traditional)

**描述**

wasfun.app 在英雄聯盟「大混戰」的增幅裝置選擇畫面上，直接替每張卡標出等級。

• 增幅裝置卡片出現時，wasfun.app 會讀取三張卡，依當前版本的數據，在每張卡上方標出你這隻英雄的等級（S+ 到 C）。
• 選角時，會把你這隻英雄最常見的出裝加進遊戲商店的「建議」分頁。
• 平常待在系統匣，畫面上的標示可以直接點穿，不會碰到遊戲本身。
• 支援 13 種語言，包含繁體中文。
• 遊戲需設為「無邊框」或「視窗」模式，標示才會出現。

免費，條件是對戰分享：每場結束後，程式會以匿名安裝金鑰上傳你自己這場的對戰紀錄（英雄、增幅裝置、裝備、勝負）。絕不傳送你的 Riot ID、名稱或聊天內容。詳情：https://wasfun.lol/zh-TW/privacy

wasfun.app isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.

**此版本的新功能：** 第一個 Microsoft Store 版本。

**產品功能**
- 每張增幅裝置卡上方標出 S+ 到 C 等級
- 英雄出裝自動加進遊戲商店
- 可點穿的標示，不碰遊戲本身
- 支援 13 種語言

**搜尋字詞：** ARAM, 大混戰, 英雄聯盟, 增幅裝置, overlay, 出裝, 等級

**著作權：** © 2026 hole in pants

## Not verified yet

- The package has not been installed on a Windows PC. Partner Center checks it
  on upload; certification runs it.
- WebView2 is not bundled in the MSIX. Windows 11 ships it; Windows 10 gets it
  through Windows Update. A PC without it shows a blank overlay.
