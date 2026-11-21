# 提示詞範本：高光開場 → 綽號標題 → 機制 → 爽局條件

**Status:** DRAFT — Jason 2026-11-21 指定的 zh-TW 短片範本（「intro 用五殺畫面或單場最誇張的傷害場面，
馬上接瘸天帝這種標題，插一張配合標題的 GPT 插圖，然後切入機制，片尾用爽局的條件」）。
第一支照這個結構做的是傑西（`data/shorts/boards/jayce-skilled-sniper-hook.zh-TW.json`）。

搭配 [口吻規則](voice.zh-TW.md)、[骨架](skeletons.md) 和 `data/shorts/ledger.json`。
參考片：显眼煲〈16万8攻击力的瘸天帝，到底是怎么做到的？〉（https://www.youtube.com/shorts/cvBkWpGI9xY）。

## 怎麼用

把下面整個區塊貼給一個新的 Claude 工作階段，換掉 `{…}` 裡的四個值。它在 Mac mini 上跑，
需要 League 客戶端、replay 檔和 `scripts/replay_clips.py` 錄好的片段。

```text
你要用一場 ARAM 大混戰的 replay 做一支 zh-TW 直式短片（1080x1920），照下面五段的順序。
輸入：
- replay：{TW2-遊戲編號.rofl，在 ~/Documents/League of Legends/Replays/}
- 主角：{英雄}（只講英雄，畫面和字幕不出現任何玩家名稱）
- 攻略落點：{/zh-TW/augments/<slug>}，片尾導去這頁
- 素材資料夾：{.shorts-review/<主題>/}（片段、插圖、輸出都放這裡，不進 repository）

規則先講：
- 每個數字和每句機制都要有素材帳 data/shorts/ledger.json 的 [[c:ID]]。沒有的先補素材帳，
  補不到就不講，不改成「大概」「可能」。
- 素材帳的來源只用三種：replay 檔頭（source_kind owner_in_game）、Riot 遊戲資料
  （data/internal/augment-spell-calculations.json 的 CommunityDragon 數值，加上
  public/data/augments.json 的 Riot zh_TW 說明，source_kind riot_game_data）、Riot 公告。
- 不放勝率、出場率，畫面也不行。不講「拿了就贏」「必勝」。
- AI 畫的圖只能出現在第 2 段，渲染器會自動蓋「AI 示意圖」；不能拿來冒充遊戲畫面。
- 不上傳、不發布。做完交給 Jason 看。
- 卡住就停下回報缺口，不要填預設值或猜一個數字照常做下去。

第 0 步：讀這場的資料
1. 用 scripts/replay_clips.py 的 read_rofl 讀檔頭 statsJson，找主角那一列，記下：
   CHAMPIONS_KILLED、NUM_DEATHS、ASSISTS、WIN、PENTA_KILLS、QUADRA_KILLS、LARGEST_MULTI_KILL、
   TOTAL_DAMAGE_DEALT_TO_CHAMPIONS、LARGEST_CRITICAL_STRIKE、LARGEST_ABILITY_DAMAGE、
   PLAYER_AUGMENT_1～4（rosterId，對 data/internal/augment-base-catalog.json 換成增幅）。
2. 擊殺時間從客戶端的對戰時間軸讀（replay 檔頭沒有時間）：
   python3 scripts/replay_clips.py record --game {遊戲編號} --champion {英雄 slug} --windows 6 --dry-run
   印出的 windows 是把擊殺分群後的片段（遊戲秒數）。要每一殺的時間，用同一支程式的
   takedown_times 讀 /lol-match-history/v1/game-timelines/{遊戲編號}。
3. 錄片段：拿掉 --dry-run，客戶端要閒置（沒開房、沒排隊），錄的時候不要動這台 Mac。
   片段存在 .shorts-review/replays/{遊戲編號}/{英雄}-w{N}/，同一個資料夾的 plan.json 記著每段的 start。
   換算：片段裡第幾秒 = 那一殺的遊戲秒數 − 該片段的 start。這只是推算，
   要抽那一格出來看，確認畫面上真的是那一殺。replay 只能在同一個版本播，改版後就錄不了，
   錄好的片段要留在 .shorts-review/。
4. 把要講的戰績寫成一筆 owner_in_game 素材，source_ref 寫檔名、欄位名和數值；
   要講的增幅各寫一筆 riot_game_data 素材，數值逐一對 CommunityDragon 欄位。
5. 兩個不能直接引用的地方：
   - public/data/abilities.json 的 range，在會變身的英雄身上只有一個數字（傑西 Q 寫 600，
     看起來是鎚子型態），不能拿來當砲型態的距離。
   - LARGEST_CRITICAL_STRIKE、LARGEST_ABILITY_DAMAGE 到底怎麼算（單一下？含不含護盾？）沒有查過，
     標題數字先只用擊殺數和 TOTAL_DAMAGE_DEALT_TO_CHAMPIONS。要用這兩個就先查清楚，查不到就標未驗證、不上片。

第 1 段：高光開場（0～4 秒）
照這個順序選，選到就停：
a. PENTA_KILLS ≥ 1：放五殺。從時間軸找出五次擊殺的時間，第五殺落在開場第 2.5～3 秒，
   在那一刻疊「五殺！」（scene 的 banners）。怎麼把擊殺算成一次五殺要寫明，
   算出來的五殺、四殺次數必須和檔頭 PENTA_KILLS、QUADRA_KILLS 一樣，對不上就停下回報。
b. 沒有五殺、有四殺：同樣做法放四殺，疊「四殺！」。
c. 都沒有：用單場最誇張的傷害。檔頭只給數字（LARGEST_CRITICAL_STRIKE、
   LARGEST_ABILITY_DAMAGE，意思還沒查清楚，見第 0 步），沒給時間，所以找不到是哪一下。這時停下來，
   請 Jason 給那一下在 replay 的時間；沒有時間就不能說畫面是那一下，
   改用 a/b 或換一場。
第一格就要是打鬥畫面，前面不放片頭動畫。口播最多一句，可以只有「五殺。」。

第 2 段：綽號標題 + AI 插圖（4～8 秒，scene kind "art"）
標題公式：「{一個有引用的戰績數字}的{綽號}，到底怎麼做到的？」
- 數字只能是第 0 步素材帳裡的戰績（擊殺數、對英雄總傷害）。
  大數字可以用「萬」，例如 399,539 寫「近 40 萬」，換算寫進 sub 前先算過。
- 綽號每支重想，不能直接用「瘸天帝」。從英雄外型、技能或這套打法的特色取，
  2～4 個字，用台灣玩家會懂的詞（例如「人形砲台」「跑跑天帝」）。
  不取笑真人、不用玩家名、不用 Riot 沒有的角色設定。先列 3 個，選 1 個，另外 2 個寫在回報。
- 插圖用 Codex CLI（Jason 的 ChatGPT 登入）的圖片生成來畫，提示詞照下面「插圖提示詞」那段寫，
  直式 9:16，存成素材資料夾裡的 PNG。標題字由渲染器疊，圖上不能有任何字。
- 同一張插圖加上標題字，另存一張當封面。

第 3 段：機制（8～40 秒）
- 先用 cards 場景放他這場真正拿的增幅（檔頭的 PLAYER_AUGMENT_1～4），不要假造三選一畫面；
  replay 不會錄選卡畫面。
- 挑 1～2 張關鍵增幅。每張：先 card 介紹，再用 graphic 畫「圖示 → 箭頭 → 效果」
  （例如「冷卻 -80%」），口播講它怎麼運作，數字照 Riot 遊戲資料。
- 畫面用這場真的觸發效果的片段，不要剪接拼成沒發生過的連招。
- 中間的四殺可以用 banners 再疊一次，時間一樣從時間軸來。

第 4 段：爽局條件（40～50 秒，最後一個或兩個場景）
用「想打出這種局，要湊齊這幾樣：」開頭，列 2～3 條，每條一句、各自引用。只能是兩種：
- 增幅要求：從 Riot 遊戲資料推得出的條件。例如老練狙擊手要在 600 距離外用非大絕技能命中，
  所以英雄要有那種技能。英雄技能距離要另外有 Riot 資料才能寫數字，沒有就只寫增幅那一邊。
- 這場的事實：「這場他還配了巨人殺手」這種 replay 檔頭有的事。
不能寫：勝率、「拿了必贏」、沒資料的出裝或符文建議、對面陣容的猜測。
最後接 end：「{增幅}的完整說明，在 wasfun 的增幅頁。」line 寫「wasfun.lol\n增幅：{增幅}」。

第 5 步：檢查與交付
1. 寫成 data/shorts/boards/<主題>.zh-TW.json，跑
   python3 scripts/shorts_render.py check data/shorts/boards/<主題>.zh-TW.json
   這只證明每句都有引用、沒有禁語、版本對；引用的內容支不支持那句話，要自己逐句對。
2. render 時加 --media 指向素材資料夾，--font 用 CJK 字型。
3. 用 ffprobe 量總長，每秒抽一格看：五殺字卡有沒有落在第五殺、AI 示意圖標籤在不在、
   字幕有沒有擋到重點。
4. 回報給 Jason：影片和封面路徑、總長、選了哪個綽號（另外兩個是什麼）、
   每個數字的來源分四類寫——遊戲內實測（replay 檔頭、時間軸）、兩套獨立實作一致、
   對過官方來源（Riot 遊戲資料、公告）、未驗證（例如擊殺怎麼算成五殺的推算），
   還有沒人從頭看過整支這件事。
```

## 插圖提示詞

給圖片模型用英文寫，比較不會亂加字。`{…}` 換成這支的內容：

```text
Vertical 9:16 stylized comic illustration for a video title card.
Subject: {英雄外型，照官方 splash 描述，例如 a confident young inventor holding a glowing blue hextech hammer that transforms into a cannon}.
Scene: {配合綽號的誇張畫面，例如 standing still like a human turret on a narrow snowy bridge, firing a huge glowing blue energy blast at a crowd of tiny fleeing silhouettes}.
Mood: dramatic lighting, exaggerated and funny, bold colors, painterly digital art, the subject large and centered in the upper two thirds.
Do not include: any text, letters, numbers, logos, watermarks, game UI, HUD, health bars, minimap or anything that looks like a game screenshot.
```

## 和其他骨架不同的地方

- 長度：這個結構比 skeletons.md 的 30～40 秒長。傑西 v3 實測 46.3 秒（ffprobe），
  預算抓 45～55 秒。
- 口吻檔說「別拿誇張數字當笑點」。這裡開場標題用的是有引用的戰績數字，拿來勾人，
  不是拿來當笑點；笑點留給綽號和插圖。
- 「AI 示意圖」標籤由 `scripts/shorts_render.py` 的 art 場景固定畫上，不能關。

## storyboard 骨架

```json
{
  "voice": "zh-TW-YunJheNeural", "rate": "+15%",
  "guide": "/zh-TW/augments/{slug}",
  "background": "https://ddragon.leagueoflegends.com/cdn/img/champion/splash/{Champion}_0.jpg",
  "scenes": [
    {"kind": "clip", "clip": "{penta}.webm", "from": 0, "seconds": 4.0,
     "banners": [{"at": 2.6, "text": "五殺！"}], "say": "五殺。[[c:{game}]]"},
    {"kind": "art", "image": "{hook-art}.png", "seconds": 3.5,
     "title": "*{數字}*的{綽號} [[c:{game}]]",
     "say": "{數字}的{綽號}，到底怎麼做到的？[[c:{game}]]"},
    {"kind": "cards", "title": "他這場的 *{N} 張增幅* [[c:{game}]]", "say": "…", "cards": []},
    {"kind": "clip", "clip": "{w}.webm", "card": {"image": "…", "name": "…", "text": "…"}, "say": "…"},
    {"kind": "clip", "clip": "{w}.webm", "graphic": {"image": "…", "text": "…", "at": 0.8}, "say": "…"},
    {"kind": "clip", "clip": "{w}.webm", "title": "爽局條件", "say": "想打出這種局，要湊齊這幾樣：…"}
  ],
  "end": {"title": "{增幅}怎麼運作？", "say": "{增幅}的完整說明，在 wasfun 的增幅頁。",
          "line": "wasfun.lol\n增幅：{增幅}"}
}
```
