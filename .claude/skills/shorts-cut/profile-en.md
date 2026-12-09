# EN 口味檔：英語 YouTube Shorts 和 TikTok（2026-12-09）

剪英語版讀這份。**市場資料，不是 Jason 的話**：`taste.md` 和 `SKILL.md` 的硬規則優先，衝突列在最後。
第一輪的逐條字幕、模板細節在 `creators.md`「EN」段，長度在 `markets.md`，這裡只寫結論和第三輪新增的部分。

標記：**看到**＝看了畫面、讀了 metadata 或量了；**推論**＝我們的解讀；**未驗證**＝沒查到或沒人確認。
套到我們片上的每一條都是推論，Jason 評分前都未驗證。

## 證據

- 第一輪（`creators.md`）：TikTok @aramcore 7 支、YouTube STheHero 3、Vandiril 2、Body Those Fools（BTF）2。
- 第三輪（2026-12-09，研究 agent 的報告，`/Users/Shared/wasfun-shorts/creator-study/2026-12-09/r3-en/report.md`）：
  - YouTube 補到每個頻道 5 支：STheHero +7tr3C9wKv8g、vX4Ync7wcus；BTF +drBoYupthqI、er-CgMaf43U、P2sPhpISIE8；Vandiril +HPia_aT2e0I（8 分鐘長片）、V772ojs1VBQ、hQkPlQjgmy8。
  - TikTok 排名（窗口 10-10..12-04 貼文的觀看中位數，yt-dlp 讀清單，每帳號最多 80 則）：@aramcore 157,500（25 則）、@augment_lab 18,000（49）、@tradertaco 5,632（24）、@sthehero 4,436（9）。
    沒遇到驗證碼。@dailyleagu3、@ggitsryan_、@stheh3ro 讀不到（私人或關閉嵌入），沒試別的方法。
  - 研究 TikTok 第 2、3 名各 3 支：@augment_lab 7702681051876904222、7705240636806434078、7708088003171831071；@tradertaco 7711365916461698335、7704319162394463519、7709890646814805278。
  - @aramcore 低播對照：7712997339136298262（30.4K）、7706291688267861270（33.1K）、7712636893011119382（36.1K），窗口內 25 則裡最低的 3 則；3/3 有 #arammayhem、是海鬥遊戲畫面、沒有業配。是不是轉載從清單看不出來（未驗證）。
- 我自己抽查：7702681051876904222 的 0–6 秒 10 fps 截圖（封面標題只在 0–0.2 秒、單字塊字幕、紅色關鍵字「CRIT」）和 7712997339136298262（頂欄「MUST'VE BEEN THE WIND」、沒字幕、約 2 秒和 4 秒切），和報告一致。其他是 agent 報告。
- Whisper：agent 報告時完成 8 支；之後跑完的 8 支（7708088003171831071、7711365916461698335、vX4Ync7wcus、er-CgMaf43U、V772ojs1VBQ、hQkPlQjgmy8、@aramcore 低播 2 支）是我用同一套篩法（no_speech < 0.5、log-prob > −0.8、壓縮比 ≤ 2.4）讀的。17 支新片只缺 HPia_aT2e0I。
- 第四輪（補缺口，`r4-en/report.md`）：補了 HPia 的轉寫、8 支片的字幕對 Whisper 比對，以及 9 支片逐刀數的切點（10 fps 逐對看，次數也寫在 `truth.json`，我讀過，和報告一樣）。
- 缺口：見最後；沒人用耳朵聽。

## YouTube Shorts 和 TikTok 差在哪

- 看到：STheHero 同一支片 YouTube 和 TikTok 都放：4/4 長度一樣、響度差 0.1 LU 以內、2/2 逐格比對相同。TikTok／YouTube 觀看比 1.38、0.51、0.27、0.94，**沒有哪邊固定比較好**。
- 看到：兩邊只差包裝：TikTok 標題＋4 個 hashtag、沒有說明；YouTube 說明欄有配樂出處、網站、Discord。
- 看到：TikTok 前 3 名彼此差很多：@aramcore 8–13 秒沒字幕梗片；@augment_lab 67–84 秒全片配音的資料片；@tradertaco 22–40 秒模糊填底、幾乎沒字。**沒有一種「TikTok 風格」**。
- 推論：同一支剪輯兩邊都放可以（STheHero 這樣做），TikTok 標題換成短句＋hashtag。要不要做 TikTok 版、誰開帳號，由 Jason 決定。

## 目標長度

- 看到：@aramcore 8.4–13.5 秒（高低播一樣）；@augment_lab 67–84；@tradertaco 22–40；STheHero 84–159；BTF 28–126；Vandiril 92–484（橫式）。
- 推論：兩種：8–15 秒的一個畫面梗（aramcore 式），或 60–100 秒全片配音講一個增幅（STheHero、augment_lab 式）。我們的全片配音（SKILL.md）屬於後者。

## 開場（逐秒）

- 看到：@aramcore 高播 6/7、低播 3/3 第 0 格就在打架中間，只有頂欄標題。
- 看到：@augment_lab 3/3 和 STheHero 2/2（新）第 0–0.2 秒閃一張封面標題卡（例「EVERY BULLET / IS A CRIT」＋傷害數字「1980」），再進遊戲。這張是給 TikTok／YouTube 縮圖用的 [推論]。
- 看到：創作者有配音的 9 支裡 7 支從 0.0 秒開口（@augment_lab 3/3、STheHero 2/2、BTF drBo 和 P2sPh）；BTF er-CgMaf43U 可信段落 27.5 秒才開始（1.5 秒已有字幕「you guys」，前段被篩掉）；@tradertaco 7711365916461698335 13 秒才講話。@tradertaco 7704319162394463519 那 6 個字可能是遊戲聲，不算。
- 推論：第 0 秒是結果畫面＋第一句配音直接講結果（taste.md §2）；可以學第 0–0.2 秒閃一張封面卡當縮圖，但要在安全區內。

## 剪輯節奏

- 看到：@aramcore 高播每 10 秒 2.46 刀、低播 1.85，都在高播的範圍（0–4.74）裡，**沒有差別**。
- 看到：第一、三輪用門檻數：STheHero 0.25–0.28（新的兩支）、BTF 0.50–1.10、Vandiril 0.68–1.68、@augment_lab 0.60–1.79。
- 看到：第四輪逐刀數（每 10 秒的刀數；括號是看不出來是不是切點的）：
  - @tradertaco：7704319 2.35（8 刀，34.1 秒）、7709890 1.34（3 刀；第三輪的數字是上限，這次 10 fps 看完整支沒有多的）。
  - @augment_lab：7705240 2.98（20 刀＋6）；7708088 0.95，另有 8 次模板換頁和 2 次換底圖（第三輪少算）。
  - STheHero vX4Y：0.38，另有 6 次換頁。
  - BTF：drBo 0 刀，只有 1 次淡入；er-Cg 1.5；P2sPh 1.41（2 刀硬切、1 次 wipe、1 次溶接）。
  - Vandiril HPia：1.36（66 刀＋9，8 分鐘長片，其中約 40 刀是插入的提示框特寫）。
  - 門檻要多少，每支片不一樣（0.10–0.25）；沒有一個門檻能抓到 P2sPh 的 wipe 和溶接。
- 推論：講解片每 10 秒 0.4–3 刀，大部分換的是模板頁或字幕塊，不是遊戲畫面硬切。
- 推論：講解片不需要快剪；多殺整段演完（taste.md §2）不衝突。

## 字幕

- 看到：@augment_lab 3/3、STheHero 5/5 是白色粗體黑邊單字塊字幕，1–4 個詞一塊；@augment_lab 每塊一個關鍵字上色（紅、洋紅）。
- 看到：Whisper 對燒錄字幕：@augment_lab 3/3 塊、STheHero 6/6 塊逐字相同。字幕＝配音。
- 看到：第四輪用抽樣字詞時間比對，31/31 一致：STheHero 14/14、@augment_lab 8/8、BTF P2sPh 6/6、er-Cg 3/3；但 er-Cg 只有 3/8 個抽樣字詞有字幕。@tradertaco、Vandiril、HPia 抽 6–8 個點都沒有語音字幕。Whisper small.en 會聽錯遊戲名詞（「Aera Mayhem」），字幕是對的。
- 看到：@aramcore 0/10（高 7＋低 3）有字幕，只有頂欄標題，全大寫 1–9 個詞，梗或台詞，不寫數據。
- 推論：英語版字幕一次 1–4 個詞、一個關鍵字上色（增幅名或數字）；不是整句兩行。

## 配音

- 看到：@augment_lab、STheHero、BTF drBoYupthqI 每秒 2.77–2.99 個詞（4 支），STheHero 第一輪 3.7–4.0。
- 看到：@augment_lab 說話佔 75–78% 時間、STheHero 65%（只算可信段落）。
- 看到：BTF drBoYupthqI 126 秒 4 個髒話；其他 5 支可用轉寫 0。
- 看到：第四輪補的講話比例和語速：@augment_lab 7708088 0.79、每秒 3.1 詞；STheHero vX4Y 0.87、3.3 詞；BTF er-Cg 0.71（嚴格篩法 0.42，會漏掉 5 段和字幕對得上的話）；@tradertaco 7711365 0.30、1.6 詞、13 秒才開口。Vandiril HPia 沒有配音（Whisper 只幻覺出「The」，是文字卡片的格式）；hQkPl 和兩支 9 秒 TikTok 沒有能確認的語音；Vandiril V772 0.08–0.60，分不出來。
- 看到：講話起點落在切點 0.15 秒內的只有 0–9%。推論：配音和切點沒有對拍。
- 推論：TTS 語速約每秒 3 個詞；不要罵髒話（BTF 那組觀看最低）。

## 音樂、音效（am.sh 量的，曲名來自說明欄或畫面）

- 看到：響度：@augment_lab −14.1 到 −14.4 LUFS（LRA 1.6–2.3，很平）；@aramcore −14 到 −20；STheHero −23 到 −26；Vandiril −18.7 到 −21.8。
- 看到：STheHero 和 Vandiril 說明欄寫曲名（任天堂遊戲配樂、古典樂、Zero-project），@aramcore 每支一首不同的 TikTok 音樂（低播 3/3 也是）。
- 看到：響度起點（**含講話音節**，不只音效）在切點 0.15 秒內：@augment_lab 8/11、11/12、2/5，但它 75–78% 時間在講話，起點每 10 秒 11–14 個，所以**不能當成音效卡在切點上**；Vandiril 0/15、0/22、1/33；@aramcore 低播 0/5。
- 推論：不要用版權音樂（任天堂配樂、TikTok 熱門曲我們不能用）；SKILL.md 和 taste.md 已經規定只用遊戲檔裡的聲音。

## 標題公式

- 看到：STheHero 5/5 以「!」結尾、新的 2 支 0/2 寫增幅名（增幅名在封面卡上），例「Keep Attacking for Infinite AP!」。
- 看到：@augment_lab「〈一句結論〉 + emoji + 增幅名」，例「Every Bullet Is a CRIT 🎯 Jhin Big Shot」。
- 看到：Vandiril 3/3 有一個全大寫字（CRAZY、PRETTY GOOD、TITAN）。BTF 新的 2/3 是全大寫片語＋數字（「10,000 DAMAGE CAITLYN AUTO ATTACKS」）。
- 推論：「〈結論句，一個大寫字〉!」；數字要有 ledger 出處（`markets.md` 有人留「fake tho」）。

## 結尾

- 看到：@aramcore 10/10 打到一半結束，沒有 CTA。
- 看到：@augment_lab 3/3 以口說問句收：2 支「What should I try next?」（其中一支前一句「Tell me if you took destiny before or after finishing it.」），7708088003171831071 畫面停在排名表、口說「Which silver would you take over these?」。
- 看到：STheHero 第一輪 3/3 說「Like, follow, and subscribe for more tech.」；新的 2 支 0/2：最後一句是結論（7tr3「It's pretty much an AP attack speed augment.」、vX4Y「Which is still quite strong, I would say.」）。
- 看到：Vandiril 新的兩支沒有旁白：hQkPlQjgmy8 Whisper 0 段；V772ojs1VBQ 12 段只有 5 段可信、共 8.7 秒，像遊戲台詞（未驗證，沒用耳朵聽）。
- 看到：BTF P2sPhpISIE8 最後 9 秒是預測市場業配（代碼、QR code）。
- 推論：SKILL.md 的結尾問題和 @augment_lab 一致；問具體的事，例「Would you take it before or after Rabadon's?」。

## 避免

- 勝率排行：@augment_lab 7708088003171831071 封面寫「54.40% WIN RATE」，SKILL.md 不放勝率，這種片我們不做。
- 業配、推薦碼、賭博類（BTF P2sPhpISIE8）[看到]。
- 版權音樂和角色貼圖（Pingu、任天堂配樂）[推論]。
- 臉部鏡頭（BTF 4/5，觀看最低的那組；我們也沒有臉）。
- 不念對手英雄名（SKILL.md）。

## 和 taste.md／SKILL.md 衝突（照 taste.md／SKILL.md）

1. 打到一半結束、沒有問題（@aramcore 10/10）vs SKILL.md 主堡＋結尾問題：照 SKILL.md。@augment_lab 的問句收尾和 SKILL.md 一致。
2. @aramcore 8–13 秒、沒配音沒字幕 vs SKILL.md 全片配音：照 SKILL.md。
3. 頂欄在 y 0 附近（@aramcore 上 11%、STheHero 名牌）vs taste.md §6 安全區 y 280–1510：往下移。
4. 封面卡只閃 0.1–0.2 秒 vs taste.md §2 第 0 秒最震撼的遊戲畫面：封面卡要用就做成遊戲畫面＋字，不要整張設計圖。

## 缺口

- Whisper：已經全部轉完（HPia 沒有配音）。Vandiril V772 的講話比例分不出來（0.08 或 0.60），要有人用耳朵聽。字幕比對每支只抽了 6–14 個字詞時間。
- 切點：第四輪逐刀數了 9 支。還是只有門檻數的有 @tradertaco 7711365、Vandiril V772 和 hQkPl、兩支 9 秒 TikTok。vX4Y 低於門檻的 62 個事件沒看；HPia 的提示框特寫算不算刀，數字會在 26 到 75 之間；鏡頭跳動不算刀。
- TikTok 檔案下載到的是 1080×1920，超過 ≤720p 的規定。
- @augment_lab 清單只讀到 10-30 以後的 50 則。
- 除了 STheHero，沒找其他人的 YouTube／TikTok 雙平台版本。
- 曲目沒用耳朵確認，響度和起點都是工具量的。
