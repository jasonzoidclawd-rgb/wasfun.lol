# Microsoft Store submission (wasfun.app for Windows)

The owner chose Microsoft Store distribution on 2026-10-28. Verify each
release in Partner Center before claiming Store availability. The
[December 10 release run](https://github.com/jasonzoidclawd-rgb/wasfun.lol/actions/runs/48530591798)
published the [0.3.20 assets](https://github.com/jasonzoidclawd-rgb/wasfun.lol-releases/releases/tag/overlay-v0.3.20)
but logged `not submitted` under a successful submission step. That run
does not establish the status of any manual submission.

**Listing drafts for review.** Check [Riot policy and distribution rights](monetization-launch.zh-TW.md),
the [collector and access handoff](../handoffs/overlay-current-state.md)
and the exact shipping package before submitting. The current client can
display augment win rates. Resolve that policy conflict first. Editing
these drafts does not change a published listing.

## What the repo does

- `overlay/scripts/pack-msix.mjs` packs the release exe into an unsigned MSIX
  (the Store signs it). It runs on the Mac mini; no Windows SDK is needed.
  Identity from Partner Center → Product identity:
  - `Package/Identity/Name` = `holeinpants.wasfun.app`
  - `Package/Identity/Publisher` = `CN=2B98FAEA-64D9-445E-8B8F-4A1235A017A8`
  - `Package/Properties/PublisherDisplayName` = `hole in pants`
  - Display name `wasfun.app` (must equal the reserved app name).
- Release Overlay attaches `wasfun.app_<version>_x64.msix` to every release in
  `wasfun.lol-releases`. Overlay Builds packs one as a check for eligible PRs. It skips `claude/lead-*`.
- Installed from the Store, the app does not update itself (Store policy); the
  tray's update line says updates come from the Microsoft Store
  (`tray.rs` `update_source`). The website's .exe keeps its own updater.
- The package declares English and Traditional Chinese, so Partner Center asks
  for those two listings.

## Automatic submission (added 2026-12-02)

After the first submission below is done by hand, Release Overlay submits each
new MSIX itself (`overlay/scripts/store-submit.mjs`, Microsoft Store submission
API): it copies the last published submission, swaps the package, empties each
listing's "What's new" text (a copy would repeat the last version's), uploads,
commits. Certification and publishing then run as for a hand-made submission.
The app is on Pricing Version 2 ("Review price per market" in Partner Center),
so the script never sends pricing; pricing stays as set in Partner Center.
`OVERLAY_AUTO_RELEASE` governs automatic release decisions after Update
Data. Store submission has its own conditions and runs after publication.

- With none of the four settings the script logs `not submitted` and
  returns success. A partial configuration fails. Check the log for the
  specific package, then confirm certification and publication separately.
- A submission already open in Partner Center (a draft, or the previous version
  still in certification) is never touched: the run warns and skips that
  version. A draft the script itself created is deleted if its upload fails.
- Actions → Store Submit: `check` signs in and reads the app without writing;
  `submit` with a version (e.g. `0.3.17`) submits that release's MSIX.

One-time owner setup (Microsoft's prerequisites page,
https://learn.microsoft.com/en-us/windows/uwp/monetize/create-and-manage-submissions-using-windows-store-services):

1. Make the first submission by hand (steps below), including the age ratings.
   The API refuses an app with no completed submission.
2. Partner Center → Account settings → User management → Microsoft Entra
   applications: associate the account with an Entra (Azure AD) directory if
   asked, then add or create an application and give it the **Manager** role.
3. Open that application: copy the Tenant ID and Client ID, then Add new key
   and copy the key (shown once).
4. Partner Center → the app → Product identity: copy the Store ID (`9N…`).
5. In this repo, from a terminal (each command asks for the value):
   `gh secret set MS_STORE_TENANT_ID`, `gh secret set MS_STORE_CLIENT_ID`,
   `gh secret set MS_STORE_CLIENT_SECRET`, `gh secret set MS_STORE_APP_ID`.
6. Actions → Store Submit → mode `check`. It should print the app name and the
   last published submission.

The key expires (Partner Center shows the date); after a new key, update
`MS_STORE_CLIENT_SECRET`. The repository tests use a fake Partner Center. Verify the live result
separately.

## Owner steps in Partner Center

1. Obtain the approved `wasfun.app_<version>_x64.msix` from the matching release.
2. In Partner Center, verify the app identity and start the submission.
3. Confirm free availability and eligible markets with the owner.
4. Use the [privacy notice](https://wasfun.lol/privacy), [website](https://wasfun.lol)
   and [support form](https://wasfun.lol/feedback). Verify each link.
5. Answer the age-rating questionnaire for the packaged app. Review
   sharing, location, purchase and external-link questions against what
   it actually does. Record the returned rating.
6. **Packages:** upload the .msix. Device family: Desktop only.
7. Review the English (United States) and Chinese (Traditional)
   listing drafts below against the packaged version. Screenshots: `screenshot-en-1920x1080.png` and
   `screenshot-zh-TW-1920x1080.png` (made from the site's overlay pictures).
8. Review the `runFullTrust` explanation with the owner.

   > wasfun.app is a Tauri desktop application. It locates the League of
   > Legends window, uses Windows OCR on the cards and draws a click-through
   > overlay. It uses the local League client API for champion select,
   > match history and item sets. It can read statistics from locally saved
   > replays of games already shared. The app can update its own entries
   > in the client's item-set list. It skips writes when it recognizes
   > the China client.

9. Explain how to test the build.

   > On first launch the app displays the game-sharing terms. Declining
   > quits the app. After acceptance it waits in the system tray. No
   > account is needed. To see the panel, enter ARAM Mayhem champion
   > select. Run League in Borderless or Windowed mode to see the overlay.

10. After submission, record the version and verify the certification
    result and the published listing separately.

## Store listing: English (United States)

**Description**

wasfun.app helps you compare augment choices and find item builds in League of Legends' ARAM Mayhem.

- When data is available, the overlay shows a tier for your champion above recognized augment cards.
- On supported clients, the app can add builds to the shop's Item Sets tab during champion select. You can turn this off in the tray menu. Item sets are unavailable on the China client.
- The overlay lets clicks pass through to the game. Use Borderless or Windowed mode.
- Available in 13 languages, including English and Traditional Chinese.

Game sharing is required to use the free app. It sends de-identified match data from your games, teammates' recent games and other players' match histories. Your games may include augment choices and rerolls. For games already shared, the app can read healing, shielding and augment damage from saved replays. The service can store an approximate location from your connection. See [Privacy](https://wasfun.lol/privacy).

wasfun.app isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.

**Product features**
- Tiers for supported augment cards
- Optional builds in Item Sets on supported clients
- Click-through overlay
- 13 languages

**Search terms:** ARAM, Mayhem, League of Legends, augments, overlay, tier list, builds

**Copyright:** © 2026 hole in pants

## Store listing: Chinese (Traditional)

**描述**

wasfun.app 協助你在《英雄聯盟》「大混戰」比較增幅裝置並查找出裝。

- 有資料時，在辨識出的增幅裝置卡片上方顯示該英雄的評級。
- 選角時，可將出裝加入商店的「道具組合」分頁。可從系統匣選單關閉。中國大陸版遊戲用戶端不支援此功能。
- 滑鼠點擊可穿過畫面標示。遊戲需設為「無邊框」或「視窗」模式。
- 支援 13 種語言，包含繁體中文。

使用免費版須同意分享對戰資料。程式會傳送去識別化的紀錄，範圍涵蓋自己的對戰、隊友近期的對戰，以及其他玩家的對戰歷史。自己的對戰可能包含增幅裝置選項及重抽紀錄。若已分享的對戰有儲存重播，程式可讀取其中的治療、護盾及增幅裝置傷害數據。服務也可能記錄連線的大致位置。詳見[隱私權政策](https://wasfun.lol/zh-TW/privacy)。

wasfun.app isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.

**產品功能**
- 顯示有資料的增幅裝置評級
- 支援的用戶端可選擇將出裝加入道具組合
- 滑鼠點擊可穿過畫面標示
- 支援 13 種語言

**搜尋字詞：** ARAM, 大混戰, 英雄聯盟, 增幅裝置, overlay, 出裝, 等級

**著作權：** © 2026 hole in pants

## Package acceptance

Record a Windows installation and launch from the exact MSIX, including
WebView2 availability, the sharing prompt, item sets and the Store update
path. The cross-build and package checks alone cannot establish these.
Match both drafts to the submitted version. For a build that includes
[WeGame detection](../handoffs/overlay-current-state.md#client-discovery),
confirm the shop list stays unchanged on a recognized China client. Keep
client support claims out of the listing until tested on that build.
