import type { Guide } from "@/lib/guides/catalog";

/**
 * In-game augment helpers compared (owner request 2026-11-13: appear where
 * competitors are searched). On 2026-11-13 the first Google page for "best
 * aram mayhem overlay", "blitz aram mayhem overlay", "your.gg aram mayhem
 * overlay" and "aramkit alternative" was third-party lists and reddit threads,
 * with no statistics site's own page, and Korean players are suggested
 * "칼바람 아수라장 증강 티어 프로그램".
 *
 * Every line about another tool is what its own page said on 2026-11-13,
 * read from the Mac mini (/mnt/project-files/market-map-2026-11-13/
 * mini-measurements.md): OP.GG Desktop patch notes (2.0.11_B 2026-02-04,
 * 2.1.1 2026-03-31), blitz.gg/lol/overlays, the valkia/aramgg_client README
 * and releases, aramkit.com/en-US/client, aramhex.com, alunhex.com. YOUR.GG's
 * own site was not read: the one line about it is how its overlay is
 * advertised. Prices, user counts and platforms nobody states are left out,
 * not guessed. The lines about wasfun.app repeat the /overlay page. No win
 * rates, and no ranking of the other tools: we cannot measure their accuracy.
 */
export const aramMayhemOverlayAppsCompared: Guide = {
  slug: "aram-mayhem-overlay-apps-compared",
  published: "2026-11-13",
  patch: "26.22",
  translations: {
    en: {
      title: "ARAM Mayhem overlay apps compared: 8 tools that rate your augments in game",
      description:
        "ARAM Mayhem overlays and in-game augment helpers side by side: wasfun.app, OP.GG Desktop, Blitz, YOUR.GG, the aramgg client, ARAMKit, AramHex, alunhex. What each shows, where it runs, which are free.",
      body: `
An overlay puts a rating on the augment cards while you choose, so you don't have to tab out to a tier list. Eight tools do this for ARAM: Mayhem. This is what each one says it does, read on its own page on November 13, 2026. All are third-party tools; none is made by Riot Games.

## The overlays at a glance

| App | What it shows when you pick an augment | Runs on |
|---|---|---|
| [wasfun.app](/overlay) | A grade from S+ to C on each card for the champion you are playing, with that pick's win rate and pick rate, and the chance a reroll beats your best card | Windows 10 and 11, Mac (Apple silicon) |
| [OP.GG Desktop](https://op.gg/desktop/en/patch-notes) | An Augment Tier Overlay with tier ranks and tips for each choice (added February 4, 2026, reworked March 31, 2026) | Desktop app, in windowed or borderless mode |
| [Blitz](https://blitz.gg/lol/overlays) | Its ARAM Mayhem Augments Overlay: a hand-crafted augment tier list shown in game as you pick | Desktop app |
| [aramgg client](https://github.com/valkia/aramgg_client) | Reads the three augment cards in game and gives champion advice in champion select; its README says it is read-only, with no auto-pick, lock or trade | Windows installer, Mac zip |
| [ARAMKit client](https://aramkit.com/en-US/client) | An in-game companion that runs as a local desktop client | Desktop app |
| [AramHex](https://aramhex.com) | A desktop helper in Simplified Chinese, built on China-server games; it says it uses screen capture only, with no client hook | Windows |
| [alunhex](https://alunhex.com) | A desktop assistant in Simplified Chinese | Windows 10 and 11 |

YOUR.GG also advertises an ARAM MAYHEM Augment Overlay as part of its paid membership.

## Which ARAM Mayhem overlays are free?

[wasfun.app](/overlay) is free and needs no account. The aramgg client is a free download on GitHub. AramHex and alunhex are free downloads from their own sites. YOUR.GG's overlay comes with a paid membership.

## Which ones work on a Mac?

wasfun.app has a Mac version for Apple silicon (M1 or later). The aramgg client publishes a Mac zip next to its Windows installer. AramHex and alunhex are Windows programs.

## What does wasfun.app show that a tier list does not?

A general tier list gives an augment one rank for everyone. wasfun.app grades each card you are offered for the champion you are playing, at the pick you are on, and shows how the numbers moved since the last statistics release. On your best card it adds the chance that a reroll brings something better, and after a reroll it shows whether the new card beats the one it replaced.

It never clicks, picks or plays for you. It reads only your screen and your own champion select, and it does not inject into the game.

## Don't want to install anything?

The same grades are on the web. On the [Pick screen](/pick) you tap the three augments you were offered and get each card's grade for your champion. The [augment tier list](/tier-list) ranks every augment, and each [champion page](/champions) lists that champion's best augments.
`,
    },
    "zh-TW": {
      title: "海克斯大亂鬥增幅裝置輔助工具比較：8 款選卡時顯示評級的程式",
      description:
        "隨機單中：大混戰（海克斯大亂鬥、海鬥）的遊戲內增幅裝置輔助工具一次比較：wasfun.app、OP.GG Desktop、Blitz、YOUR.GG、aramgg 用戶端、ARAMKit、AramHex、alunhex。各自顯示什麼、支援哪些系統、哪些免費。",
      body: `
這類輔助工具會在你選增幅裝置時，直接在卡片上顯示評級，不用切出去查強度榜。隨機單中：大混戰（海克斯大亂鬥）目前有八款這樣的工具。以下是各家在 2026 年 11 月 13 日自己頁面上的說明。這些全部是第三方工具，沒有一款是 Riot Games 做的。

## 一張表看完

| 工具 | 選增幅裝置時顯示什麼 | 支援系統 |
|---|---|---|
| [wasfun.app](/overlay) | 依你正在玩的英雄，在每張卡上顯示 S+ 到 C 的評級，附上這一輪的勝率與選取率，以及重骰勝過你最好那張卡的機率 | Windows 10、11，Mac（Apple 晶片） |
| [OP.GG Desktop](https://op.gg/desktop/en/patch-notes) | 增幅裝置評級 Overlay：每個選項的評級與提示（2026 年 2 月 4 日加入，3 月 31 日改版） | 桌面程式，需視窗或無邊框模式 |
| [Blitz](https://blitz.gg/lol/overlays) | ARAM Mayhem Augments Overlay：選卡時在遊戲內顯示它人工整理的增幅裝置強度榜 | 桌面程式 |
| [aramgg 用戶端](https://github.com/valkia/aramgg_client) | 讀取遊戲內的三張增幅裝置卡，選角階段給英雄建議；它的說明文件寫明只讀取，不會自動選、鎖定或交換 | Windows 安裝檔、Mac 壓縮檔 |
| [ARAMKit 用戶端](https://aramkit.com/en-US/client) | 在本機執行的遊戲內輔助程式 | 桌面程式 |
| [AramHex](https://aramhex.com) | 簡體中文的桌面輔助程式，資料來自中國伺服器；它說只用螢幕擷取，不掛接用戶端 | Windows |
| [alunhex（阿伦海斗）](https://alunhex.com) | 簡體中文的桌面輔助程式 | Windows 10、11 |

另外，YOUR.GG 把 ARAM MAYHEM Augment Overlay 放在它的付費會員方案裡宣傳。

## 哪些是免費的？

[wasfun.app](/overlay) 免費，而且不用帳號。aramgg 用戶端可以在 GitHub 免費下載。AramHex 和 alunhex 在各自的網站免費下載。YOUR.GG 的 Overlay 要付費會員。

## 哪些能在 Mac 上用？

wasfun.app 有 Apple 晶片（M1 或更新）的 Mac 版。aramgg 用戶端除了 Windows 安裝檔，也有 Mac 壓縮檔。AramHex 和 alunhex 是 Windows 程式。

## wasfun.app 比強度榜多了什麼？

一般的強度榜給每個增幅裝置一個對所有人都一樣的排名。wasfun.app 是依你正在玩的英雄、你現在這一輪，替你拿到的每張卡評級，並顯示數字和上一次統計更新相比變動多少。你最好的那張卡會多一個「重骰換到更好卡片的機率」，重骰之後也會顯示新卡有沒有勝過被換掉的那張。

它不會替你點擊、選卡或操作。它只看你的畫面和你自己的選角，不注入遊戲。

## 不想安裝任何東西？

同樣的評級網頁上也有。在[選擇畫面](/pick)點選你拿到的三個增幅裝置，就能看到每張卡對你英雄的評級。[增幅裝置強度榜](/tier-list)排出所有增幅裝置，每個[英雄頁面](/champions)列出該英雄最適合的增幅裝置。
`,
    },
    ko: {
      title: "칼바람 아수라장 증강 티어 프로그램 비교: 게임 중 증강 등급을 보여주는 8가지",
      description:
        "무작위 총력전: 아수라장(칼바람 아수라장) 증강 오버레이와 프로그램을 한눈에 비교합니다. wasfun.app, OP.GG Desktop, Blitz, YOUR.GG, aramgg 클라이언트, ARAMKit, AramHex, alunhex. 무엇을 보여주는지, 어디서 실행되는지, 무료인지.",
      body: `
증강 오버레이는 증강을 고르는 화면에서 카드 위에 등급을 바로 보여주기 때문에, 티어 리스트를 따로 찾아볼 필요가 없습니다. 무작위 총력전: 아수라장(칼바람 아수라장)에는 이런 프로그램이 여덟 가지 있습니다. 아래 내용은 2026년 11월 13일에 각 프로그램의 자체 페이지에서 확인한 설명입니다. 모두 서드파티 프로그램이며, Riot Games가 만든 것은 없습니다.

## 한눈에 보기

| 프로그램 | 증강 선택 화면에서 보여주는 것 | 실행 환경 |
|---|---|---|
| [wasfun.app](/overlay) | 플레이 중인 챔피언 기준으로 카드마다 S+~C 등급, 해당 선택 차례의 승률과 픽률, 가장 좋은 카드보다 리롤이 나을 확률 | Windows 10·11, Mac(Apple 실리콘) |
| [OP.GG Desktop](https://op.gg/desktop/en/patch-notes) | 증강 티어 오버레이: 선택지별 티어와 팁 (2026년 2월 4일 추가, 3월 31일 개편) | 데스크톱 앱, 창 모드 또는 '테두리 없음' 모드 |
| [Blitz](https://blitz.gg/lol/overlays) | ARAM Mayhem Augments Overlay: 직접 만든 증강 티어 리스트를 선택 화면에 표시 | 데스크톱 앱 |
| [aramgg 클라이언트](https://github.com/valkia/aramgg_client) | 게임 속 증강 카드 세 장을 읽고, 챔피언 선택 단계에서 챔피언 조언 제공. README에 읽기 전용이며 자동 선택·잠금·교환을 하지 않는다고 명시 | Windows 설치 파일, Mac zip |
| [ARAMKit 클라이언트](https://aramkit.com/en-US/client) | 로컬 데스크톱 클라이언트로 실행되는 게임 내 도우미 | 데스크톱 앱 |
| [AramHex](https://aramhex.com) | 중국어 간체 데스크톱 도우미, 중국 서버 게임 기반. 화면 캡처만 사용하고 클라이언트 후킹은 없다고 설명 | Windows |
| [alunhex](https://alunhex.com) | 중국어 간체 데스크톱 도우미 | Windows 10·11 |

이 밖에 YOUR.GG는 유료 멤버십의 일부로 ARAM MAYHEM Augment Overlay를 홍보하고 있습니다.

## 무료인 프로그램은?

[wasfun.app](/overlay)은 무료이며 계정이 필요 없습니다. aramgg 클라이언트는 GitHub에서 무료로 받을 수 있습니다. AramHex와 alunhex는 각자의 사이트에서 무료로 받을 수 있습니다. YOUR.GG 오버레이는 유료 멤버십에 포함됩니다.

## Mac에서 되는 프로그램은?

wasfun.app은 Apple 실리콘(M1 이상)용 Mac 버전이 있습니다. aramgg 클라이언트는 Windows 설치 파일과 함께 Mac zip을 제공합니다. AramHex와 alunhex는 Windows 프로그램입니다.

## wasfun.app은 티어 리스트와 무엇이 다른가요?

일반 티어 리스트는 증강 하나에 모두에게 같은 순위를 매깁니다. wasfun.app은 지금 플레이 중인 챔피언과 현재 선택 차례를 기준으로 제시된 카드마다 등급을 매기고, 지난 통계 업데이트 이후 수치가 얼마나 변했는지 보여줍니다. 가장 좋은 카드에는 리롤로 더 좋은 카드가 나올 확률이 표시되고, 리롤 후에는 새 카드가 바뀌기 전 카드보다 나은지 보여 줍니다.

대신 클릭하거나 선택하거나 플레이하지 않습니다. 내 화면과 내 챔피언 선택만 읽으며, 게임에 주입하지 않습니다.

## 설치하고 싶지 않다면?

같은 등급을 웹에서도 볼 수 있습니다. [선택 화면](/pick)에서 제시된 증강 세 개를 누르면 내 챔피언 기준 카드별 등급이 나옵니다. [증강 티어 리스트](/tier-list)는 모든 증강의 순위를, 각 [챔피언 페이지](/champions)는 그 챔피언에게 가장 좋은 증강을 보여줍니다.
`,
    },
  },
};
