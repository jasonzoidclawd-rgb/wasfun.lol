# 短片骨架與週五回顧

**Status:** DRAFT / FUTURE PLAN — 離線短片製作流程草案，待擁有者採納（pending owner adoption）。

搭配 [口吻規則](voice.zh-TW.md) 和 `data/shorts/ledger.json`。
每支只選一個骨架、一個連招重點和一個攻略落點。以下是製作時間表，
不是送檢腳本；方括號內容須換成有來源的口播／畫面，不能直接上片。
每段秒數是剪輯預算，錄完實際量一次，總長維持 30–40 秒。

## hook/setup/payoff：先讓人看見差別（35 秒）

| 時間 | 秒數 | 口播與畫面任務 |
| --- | --- | --- |
| 0–4 s | 4 | Hook：放結果畫面，問「同一套，怎麼差這麼多？」不能假造比較。 |
| 4–12 s | 8 | Setup：交代英雄、增幅和前置條件；只選一句有素材引用的操作。 |
| 12–25 s | 13 | 操作：連續鏡頭對上口播，圈出觸發時機，別用剪接冒充連招。 |
| 25–31 s | 6 | Payoff：重播關鍵一下，用一句有來源的因果解釋。 |
| 31–35 s | 4 | 收尾：「完整連招在藍寶攻略，連結放說明欄。」畫面和說明欄放 `/zh-TW/guides/rumble-bees-combo`。 |

## myth/test/verdict：猜法、畫面、結論（36 秒）

| 時間 | 秒數 | 口播與畫面任務 |
| --- | --- | --- |
| 0–5 s | 5 | Myth：把常見猜法寫成問題，不能把沒有來源的機制說成事實。 |
| 5–11 s | 6 | 條件：只用已有來源與可核對的片段；交代足以理解畫面的條件。 |
| 11–25 s | 14 | Test：展示已有證據的操作片段，不請觀眾幫忙測、不拿片段推論勝率。 |
| 25–32 s | 7 | Verdict：回答開頭的問題；結論超出證據就換題，不用含糊語氣補洞。 |
| 32–36 s | 4 | 收尾：「連招順序放在藍寶攻略，照著看就好。」放 `/zh-TW/guides/rumble-bees-combo`。 |

## before/after：同一件事，改一個操作（34 秒）

| 時間 | 秒數 | 口播與畫面任務 |
| --- | --- | --- |
| 0–4 s | 4 | Before：先放原操作；不虛構「大家都這樣玩」。 |
| 4–12 s | 8 | 差別：指出這次只改哪個時機，附上支持該機制的引用。 |
| 12–24 s | 12 | After：放改過的操作；條件不同就別宣稱傷害差距只來自連招。 |
| 24–30 s | 6 | 記憶點：一句短口訣配關鍵畫面，笑點接操作，不嘲笑玩家。 |
| 30–34 s | 4 | 收尾：「想看整套，去說明欄的藍寶攻略。」放 `/zh-TW/guides/rumble-bees-combo`。 |

## 增幅卡開場 → 遊戲原音 → 結果收尾（20–35 秒）

2026-11-21 照高播放海斗短片的共同點重寫，完整提示詞在 [prompt-highlight-hook.zh-TW.md](prompt-highlight-hook.zh-TW.md)。
固定兩行標題、第 0 秒放增幅卡、全程遊戲原音、最大的結果放最後，不放片尾卡。

換題時必須把口播、畫面和說明欄一起換成該題的既有 `/guides` 頁。
例如新版增幅題落在 `/zh-TW/guides/patch-26-22-new-augments`，不能導去不相關攻略。
這些是編輯模板，不是機制證據；不放進素材帳冒充遊戲事實。

## 寫完到發布

先讀素材帳的 patch、checked_at、source_ref；種子只代表本機已有的證據。
每句事實對照原文，保留版本、假設和影片來源歸屬；不要拿有引用的句子夾帶其他主張。
無數字的事實也要引用。畫面中增幅勝率要裁掉，不能只刪口播。
依口吻檔整理送檢稿，再執行：

```sh
python3 scripts/shorts_ledger.py check PATH_TO_SCRIPT.md
```

過關後人工看完片，核對字幕、素材、實際長度和攻略連結。
若本機 structural.patch 已前進，舊素材被擋就重新找證據，不把舊數字換標籤。

## 週五回顧：兩份手動 CSV

兩份資料使用同一個日期區間與時區；只比較已完整觀察的影片。
這個工具不登入帳號、不抓資料，也不推算收益或流量歸因。

`shorts.csv` 每支一列，short_id 不重複。average_retention 用百分比數值，
例如 72 表示 72%，不是 0.72；允許因重播超過 100%，不截斷；
各列須使用相同平台、相同留存指標口徑，不能把平均觀看秒數當成百分比。
沒有觀看可填 views=0、average_retention=0，不算已觀看影片。
同一骨架名稱保持一致；guide_path 是片尾連到的實際攻略路徑。

```csv
short_id,views,average_retention,skeleton,guide_path
rumble-a,600,75,hook/setup/payoff,/zh-TW/guides/rumble-bees-combo
rumble-b,500,70,hook/setup/payoff,/zh-TW/guides/rumble-bees-combo
rumble-c,400,80,hook/setup/payoff,/zh-TW/guides/rumble-bees-combo
```

`visits.csv` 每個路徑一列，填該期間整頁的 visits；缺資料就不放該列，別填假零。
重複路徑會拒絕，避免把重複匯出加兩次。

```csv
guide_path,visits
/zh-TW/guides/rumble-bees-combo,40
```

路徑可含語系，不能放完整網址或查詢字串。

```sh
python3 scripts/shorts_review.py shorts.csv visits.csv
```

判斷規則是可檢視的編輯起點，不是業界基準或統計結論：

- 少於 3 支有觀看影片，或合計不足 1000 views：change，先補觀察資料，不能據此淘汰。
- 足夠資料時，以 views 加權的平均留存達 70%：keep，下批沿用骨架。
- 足夠資料時，留存低於 40%：drop，下批停用該骨架。
- 中間區間：change，改開頭、縮短鋪陳。

輸出附觀看量、加權留存和理由。每個攻略的 visits 只列一次，缺值明示 missing。
同頁可能有多個骨架、搜尋和其他流量，所以 visits 不拿來算某骨架的轉換率，
也不影響 keep/change/drop。週五人工對照頁面流量與影片內容找下一批題目；
這兩份匯出不能證明是哪一支帶來訪客。
