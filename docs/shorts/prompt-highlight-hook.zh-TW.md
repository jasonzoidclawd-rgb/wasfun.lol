# 提示詞範本：增幅卡開場 → 遊戲原音 → 結果收尾

**Status:** DRAFT。2026-11-21 Jason 要求「把我給你的提示詞推倒重來」，
改照高播放海斗短片的剪法重寫。舊版（五殺開場 → 綽號標題 → AI 插圖 → 機制 → 爽局條件）
留在 git 歷史（#426）。照這版做的第一支是傑西 v5（`data/shorts/boards/jayce-skilled-sniper-v5.zh-TW.json`）。

搭配 [口吻規則](voice.zh-TW.md)、[骨架](skeletons.md) 和 `data/shorts/ledger.json`。

## 這版根據什麼

2026-11-21 量了 4 組高播放海斗短片，每組都和同頻道的低播放片比過：

- 台灣：寧靜的小貓咪，6 支（4 高 2 低）。
- 韓國：포베，5 支，加上 무지개맛 1 支。
- 中國的 YouTube Shorts：4 支高、2 支低。
- TikTok @aramcore 5 支，加上 Bilibili 2 支。

量法：下載 360p 檔案，用 ffmpeg 量切點、音量和無聲段，用 2 fps 截圖表讀字幕。下面每條都標了支持它的組和支數。

這些是高播放片的**共同點，不是證明有效的原因**：

- 樣本很小。
- 剪法分不開高低播放：卡片開場、切點密度在低播放片裡也有。標題和題目本身可能比剪法更重要。
- 有沒有旁白**未驗證**。語音轉文字的模型沒能下載。只有台灣 7ejRXv_AeSw 可能有旁白，證據是 YouTube 給它自動配音軌，而且它的停頓對得上字幕。

| 規則 | 支持 | 例外 |
|---|---|---|
| 固定兩行標題，第一格到最後一格不換 | 韓 5/5、中 3/3、TikTok 5/5 | 台灣只把標題放在開場卡上 |
| 白字在上、黃字在下，粗黑邊 | 韓 5/5、台 3 支卡片 | 中國那組是橘配白 |
| 遊戲畫面是全寬一條，上下黑底，保留 HUD，不放臉、不模糊填底 | 4 組全部 | B 站實況剪輯有臉 |
| 第 0 秒就是增幅卡（名稱和說明），1～3 秒後進戰鬥 | 台 3/4 高、韓 5/5 | 中國低播放 bn6e 停在選卡畫面 8 秒 |
| 卡片上一句 4～6 字的「結果」 | 台 SsMk「只有一發」、1fcc「半圖擊殺」、uLv | — |
| 遊戲原音從頭到尾，沒有超過 0.4 秒的無聲段 | 中、TikTok 全部；台 6 支中 4 支 | — |
| 切點少，每 10 秒 0.3～2 次；一段戰鬥可以連續 20～40 秒 | 台、韓、中 | TikTok 8～10 秒短片每 10 秒切 3～5 次 |
| 字幕短，白字黑邊，在畫面高度約 70～74% | 韓 4/5、台 7ej、B 站 69～72% | — |
| 不加箭頭、表情、音效字或 AI 圖 | 台 6/6、韓 5/5、TikTok 5/5 | 中國 nO4（23 萬）在旁邊放增幅卡和裝備圖示 |
| 最大的結果放最後，停在動作上，不放片尾卡、不放「快去試試」 | 中 4/4、TikTok、韓、台 5/6 | 台 7ej 有一句 CTA |
| 長度 9～50 秒，看結果需要多長 | 台 9～38、韓 30～50、TikTok 8.5～10 | 中國 39～78 |

我們自己的兩個決定，不是從這些片學來的：

- replay 會把遊戲本身的四殺、五殺播報藏起來，所以片子自己疊「四殺！」「五殺！」。這是 owner 決定，測試裡有記錄。
- replay 錄不到選卡畫面，所以開場的增幅卡由渲染器畫。圖示和說明照 Riot 遊戲資料。

## 怎麼用

把下面整個區塊貼給一個新的 Claude 工作階段，換掉 `{…}` 裡的四個值。

它在 Mac mini 上跑，需要：

- League 客戶端
- replay 檔
- `scripts/replay_clips.py`

```text
你要用一場 ARAM 大混戰的 replay 做一支 zh-TW 直式短片（1080x1920）。
剪法照高播放海斗短片的共同點：固定標題、第 0 秒放增幅卡、全程遊戲原音、少切、最大的結果放最後。

輸入：
- replay：{TW2-遊戲編號.rofl，在 ~/Documents/League of Legends/Replays/}
- 主角：{英雄}（只講英雄，畫面和字幕不出現任何玩家名稱）
- 主題增幅：{增幅中文名}，攻略落點 {/zh-TW/augments/<slug>}（寫進說明欄，不做片尾卡）
- 素材資料夾：{.shorts-review/<主題>/}（片段和輸出都放這裡，不進 repository）

規則先講：
- 每個數字和每句機制都要有素材帳 data/shorts/ledger.json 的 [[c:ID]]。
  沒有的先補素材帳，補不到就不講，不改成「大概」「可能」。
- 素材帳的來源只用三種：
  - replay 檔頭（source_kind owner_in_game）
  - Riot 遊戲資料（source_kind riot_game_data）：
    data/internal/augment-spell-calculations.json 的 CommunityDragon 數值，
    加上 public/data/augments.json 的 Riot zh_TW 說明
  - Riot 公告
- 不放勝率、出場率，畫面也不行。不講「拿了就贏」「必勝」。
- 不用 AI 圖。高播放片沒有人用，這版也不用。
- 不上傳、不發布。做完交給 Jason 看。
- 卡住就停下回報缺口，不要填預設值或猜一個數字照常做下去。

第 0 步：讀這場的資料
1. 用 scripts/replay_clips.py 的 read_rofl 讀檔頭 statsJson，找主角那一列，記下：
   - CHAMPIONS_KILLED、NUM_DEATHS、ASSISTS、WIN
   - PENTA_KILLS、QUADRA_KILLS、LARGEST_MULTI_KILL
   - TOTAL_DAMAGE_DEALT_TO_CHAMPIONS
   - PLAYER_AUGMENT_1～4（rosterId，用 data/internal/augment-base-catalog.json 換成增幅）
2. 擊殺時間從客戶端的對戰時間軸讀，replay 檔頭沒有時間：
   python3 scripts/replay_clips.py record --game {遊戲編號} --champion {英雄 slug} --windows 6 --dry-run
   - 印出的 windows 是把擊殺分群後的片段，單位是遊戲秒數。
   - 要每一殺的時間，用同一支程式的 takedown_times 讀
     /lol-match-history/v1/game-timelines/{遊戲編號}。
3. 錄片段：拿掉 --dry-run。客戶端要閒置（沒開房、沒排隊），錄的時候不要動這台 Mac。
   - 片段存在 .shorts-review/replays/{遊戲編號}/{英雄}-w{N}/。同一個資料夾的 plan.json 記著每段的 start。
   - 錄完用 ffprobe 確認每個片段都有音軌：
     ffprobe -v error -select_streams a -show_entries stream=codec_name -of csv=p=0 {片段}
     沒有音軌就停下回報，不要做成無聲片。傑西 v4 中段 30 秒沒聲音，就是補救步驟只留了畫面。
   - 換算：片段裡第幾秒 = 那一殺的遊戲秒數 − 該片段的 start。
     這只是推算，要抽那一格出來看，確認畫面上真的是那一殺。
   - replay 只能在同一個版本播，改版後就錄不了，錄好的片段要留在 .shorts-review/。
4. 寫素材帳：
   - 要講的戰績寫成一筆 owner_in_game 素材，source_ref 寫檔名、欄位名和數值。
   - 要講的增幅各寫一筆 riot_game_data 素材，數值逐一對 CommunityDragon 欄位。
5. 兩個不能直接引用的地方：
   - public/data/abilities.json 的 range，在會變身的英雄身上只有一個數字。
     傑西 Q 寫 600，看起來是鎚子型態，不能拿來當砲型態的距離。
   - LARGEST_CRITICAL_STRIKE、LARGEST_ABILITY_DAMAGE 的算法沒查過（單一下？含不含護盾？），不上片。

第 1 步：固定標題（board 的 "header"）
- 兩行，整支片不換。
  - 第一行白字「當{英雄}拿到」，6～7 字。
  - 第二行黃字，寫增幅名。
- 標題只寫「誰拿到什麼」，不放數字，數字留給卡片和字幕。

第 2 步：第 0 秒的增幅卡（第一個 clip 場景的 "hook"）
- 卡片一出來就是滿的，不淡入，疊在第一段戰鬥上，停 1.5～2 秒：
  - "image"：增幅圖示，用 CommunityDragon 的 augments/icons
  - "name"：增幅名
  - "text"：Riot 說明濃縮成一句，數字照素材帳
  - "claim"：一句 4～8 字的結果，例如「一場 59 殺」，要引用這場的戰績
- 第一段畫面用主題增幅真的在作用的片段，要能看到技能在丟。

第 3 步：機制，配遊戲原音（clip 場景，每段 2.4～3 秒）
- 每個場景一句字幕（"sub"），6～12 字，用 *星號* 標一個重點詞。整支 4～6 句。
- 順序：
  1. 條件（例如「600 距離外打中英雄」）
  2. 效果（例如「冷卻直接少 80%」）
  3. 所以會發生什麼
  4. 這場的戰績
- 同一個片段連續播，少切。每 10 秒最多切 2 次，一個片段沒有作用畫面了才換下一段。
- 畫面用這場真的觸發效果的片段，不要剪接拼成沒發生過的連招。
- 第二張增幅可以在它出場的片段用 "card" 放一次，只放這場真的拿的增幅。

第 4 步：最大的結果放最後
- 有五殺就把五殺放最後一段，四殺放在它前面。
- 用 "banners" 在擊殺那一刻疊「四殺！」「五殺！」，時間從時間軸換算，再抽格確認。
- 怎麼把擊殺算成一次五殺要寫明。算出來的五殺、四殺次數必須和檔頭 PENTA_KILLS、QUADRA_KILLS 一樣，對不上就停下回報。
- 片子停在最後一殺之後 1 秒左右的動作上。
  - 不放片尾卡（board 不寫 "end"）。
  - 不放「快去試試」。
  - 攻略頁連結寫在說明欄。
- 總長 20～35 秒，看結果需要多長。

第 5 步：聲音
- board 寫 "game_audio": true，每段放該片段同一時間的遊戲原音，整支做響度標準化。
- 預設不配旁白。高播放片有沒有旁白沒查清楚，所以配旁白是我們自己的選擇，不是學來的。
  Jason 要旁白時：
  - board 加 "voice": "zh-TW-YunJheNeural"、"rate": "+15%"
  - 每個場景加 "say"
  - 遊戲原音會自動壓到 0.45 倍墊在下面

第 6 步：YouTube 標題和說明欄（只寫草稿，不上傳）
- 標題用「當{英雄}拿到{增幅}」加一句結果。
- 標題可以加「(已刪除)」「(削弱前)」這類標記：
  - 高播放片常用，但這只是相關，不是原因。
  - 只有 Riot 公告或 CommunityDragon 數值改動證明是真的才寫。
- 說明欄第一行放攻略頁：https://wasfun.lol{攻略落點}

第 7 步：檢查與交付
1. 寫成 data/shorts/boards/<主題>-v{N}.zh-TW.json，跑：
   python3 scripts/shorts_render.py check data/shorts/boards/<主題>-v{N}.zh-TW.json
   這只證明每句都有引用、沒有禁語、版本對。引用的內容支不支持那句話，要自己逐句對。
2. 渲染：
   python3 scripts/shorts_render.py render {board} --media {素材資料夾} --font "/System/Library/Fonts/STHeiti Medium.ttc" --out {素材資料夾}/{主題}-v{N}.mp4
3. 量：
   - ffprobe 量總長。
   - ffmpeg silencedetect=n=-35dB:d=0.4，不能有無聲段。
   - volumedetect 記平均和最大音量。
4. 每秒抽一格看：
   - 第 0 格就有標題和增幅卡。
   - 字幕沒擋到擊殺。
   - 四殺、五殺字卡落在那一殺。
5. 回報給 Jason：
   - 影片路徑和總長
   - YouTube 標題草稿
   - 每個數字的來源，分四類寫：
     - 遊戲內實測：replay 檔頭、時間軸、抽格看過的畫面
     - 兩套獨立實作一致
     - 對過官方來源：Riot 遊戲資料、公告
     - 未驗證：例如擊殺怎麼算成五殺的推算、音畫對齊
   - 沒人從頭看過整支片這件事
```

## storyboard 骨架

```json
{
  "header": ["當{英雄}拿到", "{增幅}"],
  "game_audio": true,
  "guide": "/zh-TW/augments/{slug}",
  "scenes": [
    {"kind": "clip", "clip": "{w}.webm", "from": 0, "seconds": 1.8,
     "hook": {"image": "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/assets/ux/cherry/augments/icons/{icon}_small.png",
              "name": "{增幅}", "text": "{Riot 說明濃縮} [[c:{增幅}]]", "claim": "{結果} [[c:{game}]]"}},
    {"kind": "clip", "clip": "{w}.webm", "seconds": 2.6, "sub": "{條件} [[c:{增幅}]]"},
    {"kind": "clip", "clip": "{w}.webm", "seconds": 2.6, "sub": "{效果} [[c:{增幅}]]"},
    {"kind": "clip", "clip": "{w}.webm", "seconds": 2.6, "sub": "這場 *{戰績}* [[c:{game}]]"},
    {"kind": "clip", "clip": "{quadra}.webm", "from": 0, "seconds": 6.0,
     "sub": "…", "banners": [{"at": 4.3, "text": "四殺！"}]},
    {"kind": "clip", "clip": "{penta}.webm", "from": 0, "seconds": 5.5,
     "sub": "還有一次*五殺* [[c:{game}]]", "banners": [{"at": 4.1, "text": "五殺！"}]}
  ]
}
```

## 和舊版不同的地方

- 拿掉 AI 插圖和綽號標題。高播放片沒有人用 AI 圖，標題是「當 X 拿到 Y」。
- 拿掉「爽局條件」和片尾卡。高播放片停在動作上。
- 開場從五殺改成增幅卡，五殺移到最後。
- 從整支口播改成遊戲原音加短字幕，旁白變成選配。
- 長度從 45～55 秒縮到 20～35 秒。傑西 v5 實測 26.5 秒（ffprobe）。
