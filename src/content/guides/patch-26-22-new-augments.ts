import type { Guide } from "@/lib/guides/catalog";

/**
 * 26.22 new-augments guide (zh-TW and en, owner request 2026-11-03: light, funny, no AI tone). Facts come
 * from the 26.22 materials sheet: Riot's English 26.22 notes plus in-game
 * cards read from clips (YouTube ids: NkduIZSyy38, AK76sNzVHWM, beOcmcA2sYw,
 * LN2ah56b0SY, YshoobFFSM4, V772ojs1VBQ). Salvation, Tickle Monster and
 * Bouncing Bees were listed in Riot's 26.21 notes and only unlock in 26.22
 * (last Worlds pass page); RISE! and One Hit Wonder are not in the catalog
 * yet, so they are plain bold names, not entity tokens. No augment win rates
 * in the prose.
 */
export const patch2622NewAugments: Guide = {
  slug: "patch-26-22-new-augments",
  published: "2026-11-05",
  patch: "26.22",
  translations: {
    en: {
      title: "26.22 new augments: RISE!, One Hit Wonder, Tickle Monster, Bouncing Bees",
      description:
        "Two brand-new ARAM Mayhem augments in 26.22, plus three that Riot listed in 26.21 but you can only get now. What each one does, who wants it, and the nerfs and buffs with numbers.",
      body: `
Five augments to talk about. Two are actually new: **RISE!** and **One Hit Wonder**. The other three, {{augment:salvation}}, {{augment:tickle-monster}} and {{augment:bouncing-bees}}, were in Riot's 26.21 notes, but you can't get them until 26.22.

## RISE!

Prismatic. Kill a champion with your ultimate and the cooldown resets, up to three times according to Riot. The card says you can recast within 5 seconds of the kill, and each cast hits 25% harder than the last.

Who wants it: anyone whose ult kills and who'd like another one, like {{champion:karthus}}, {{champion:chogath}} or {{champion:malphite}}. They hit the ground, your ult lights up again, you press it again. The guy who just died probably doesn't want to watch the replay.

## One Hit Wonder

Gold. The card names one of your abilities. That ability deals 75% more damage per 100 Ability Haste, but it no longer gets any cooldown from Haste.

You only know one song now, and it's really loud. Stack Haste and that one ability hurts more, but the cooldown doesn't get shorter. Good for champs who live off a single spell, like {{champion:amumu}}, {{champion:karthus}} or {{champion:singed}}.

## Salvation ({{augment:salvation}})

Gold. Drop below a health threshold and you deal magic damage, knock nearby enemies back, and heal allies in a big area. 90 second cooldown, 1200 range shockwave.

Backliners hate getting dived, and this is an escape hatch and a first aid kit in one. The assassin jumps in, gets blasted away, and your team's health bars jump back up.

## Tickle Monster ({{augment:tickle-monster}})

Gold, not a quest. Your attack damage turns into attack speed, 1 AD for 1.8% AS, and your attacks add magic damage on hit: 10 at level 3, 31 at level 11, 50 at level 18.

Made for auto-attackers: {{champion:kogmaw}}, {{champion:varus}}, {{champion:vayne}}, {{champion:kaisa}}. One player tried it on {{champion:vayne}} and just gave up tumbling, because kiting costs you DPS. She stands there and shoots. Standing there at 4.11 attack speed, she still died.

The on-hit magic damage only scales with level (10, 31, 50), so no amount of extra attack speed makes each hit hurt more. One streamer straight up said this isn't a blind pick.

## Bouncing Bees ({{augment:bouncing-bees}})

Prismatic, and it's a quest. After you cast an ability, your next attack bounces to the nearest enemy for 50% to 100% of its damage, depending on level. The quest is landing bounces on champions, and each level gives +30 AD and +1 bounce.

Minions count for the bounce, so hit the minions and the bees fly to the champions on their own. Towers don't count.

The steps are 10, 30 and 123 bounces. Between 10 and 30 everyone is muttering "30 more to go", and then you hit 123 and realize that's the end, which feels a bit empty. Someone got 1200 damage out of one minion. Someone else made {{champion:drmundo}} the bee carrier, 7437 HP and 604 AD, a tank slowly slapping you to death.

Champs that fit: {{champion:ezreal}}, {{champion:yasuo}}, {{champion:yone}}, {{champion:hecarim}}.

## Nerfed and buffed

Riot's reasoning: fighters close games too well, poke is too strong early, and tanks are too squishy. So a batch of augments got cut and the survivability ones got buffed.

| Augment | Change |
|---|---|
| {{augment:armored-impact}} | Damage 50-125 + 250% bonus Armor becomes 25-125 + 220% bonus Armor |
| {{augment:bees}} | Base damage 75-200 becomes 75-140; hive travel time 0.75 s becomes 1.1 s |
| {{augment:brass-blast}} | Cooldown 75 s becomes 50 s, and it no longer damages minions |
| {{augment:ravenous-bind}} | Heal bonus-health ratio 0.10 becomes 0.12; base 50-200 becomes 75-300 |
| {{augment:squishy-slappy-grab}} | Shield per pulled target 50-200 + 50% bonus Armor + 50% bonus MR becomes 100-300 + 70% + 70% |
| {{augment:soul-eater}} | Health per stack 20 becomes 30 |
| {{augment:stay-resolute}} | Armor and MR per ability hit: levels 1/7/11 gave 1/2/3, now levels 1/11 give 2/3 |
| {{augment:takeem-down-down-down}} | Five-hit missing-health damage: was 15% plus bonuses from attack speed and Ability Haste, now a flat 17% |
| {{augment:titans-resolve}} | Stacks per level 10 becomes 7 |
| {{augment:weapon-of-destiny}} | Flat Armor Pen 35 becomes 20, flat Magic Pen 25 becomes 15, % Armor Pen 0.25 becomes 0.15, % Magic Pen 0.15 becomes 0.09 |
| {{augment:crimson-cobalt}} | The mark effect is only visible to the person holding it |

Also, {{champion:hecarim}} loses his Ability Haste, 10 down to 0.

The moment {{augment:armored-impact}} got nerfed, people were yelling the sky is falling and telling you to play it while you can. Same channel, two videos: one says it doesn't even tickle now, the other says the early game is over. {{augment:takeem-down-down-down}} is the same story, one change, and some call it a buff while others call it a fatal cut. As for {{augment:squishy-slappy-grab}}, the designers buffed it again and nobody cares.
`,
    },
    "zh-TW": {
      title: "26.22 新增幅裝置：崛起、一片歌手、搔癢怪獸、彈跳蜜蜂",
      description:
        "26.22 大混戰多了兩張全新增幅裝置，加上三張 26.21 公告就列了、這版才真的拿得到的卡，一張一張講它在幹嘛、誰適合，最後附上被砍和被加強的數字。",
      body: `
這版新東西有五張。全新的是 **崛起（RISE!）** 和 **一片歌手（One Hit Wonder）**。另外三張 {{augment:salvation}}、{{augment:tickle-monster}}、{{augment:bouncing-bees}}，26.21 公告就列了，但要到 26.22 才真的拿得到。

## 崛起（RISE!）

稜彩卡。用大招擊殺英雄，大招冷卻直接重置，官方寫最多三次。卡面說擊殺後 5 秒內可以再放一發，每一發傷害比上一發多 25%。

誰要拿：大招殺完人還想再補一發的，像 {{champion:karthus}}、{{champion:chogath}}、{{champion:malphite}}。人剛倒下，大招又亮了，你再按一次。對面剛死的那位大概不太想看回放。

## 一片歌手（One Hit Wonder）

黃金卡。卡面會指定你的一個技能，那一招每 100 技能加速多 75% 傷害，但從此不吃技能加速的冷卻縮減。

意思很直白：你只剩一首歌，但這首歌超大聲。技能加速堆越多，那一招越痛，冷卻卻不會變短。適合靠單一技能吃飯的英雄，像 {{champion:amumu}}、{{champion:karthus}}、{{champion:singed}}。

## 救贖（{{augment:salvation}}）

黃金卡。血量掉到門檻以下，會造成魔法傷害、把附近敵人震退，還幫大範圍內的隊友補血。冷卻 90 秒，震波範圍 1200。

後排最怕被切，這張是逃生門兼急救包。刺客撲上來，被一波震飛，隊友的血條還跳回來一截。

## 搔癢怪獸（{{augment:tickle-monster}}）

黃金卡，不是任務。物理攻擊力轉成攻速，1 點攻擊力換 1.8% 攻速，普攻還附帶魔法傷害：3 級 10，11 級 31，18 級 50。

適合靠普攻吃飯的 {{champion:kogmaw}}、{{champion:varus}}、{{champion:vayne}}、{{champion:kaisa}}。有人拿 {{champion:vayne}} 試，結果直接放棄翻滾，因為邊走邊打會少輸出，最後就站在原地射。站著射，4.11 攻速還是被打死。

附帶的魔法傷害只跟等級走（10、31、50），所以攻速再怎麼堆，每一下也不會變得更痛。有實況主直接說，這張不適合盲選。

## 彈跳蜜蜂（{{augment:bouncing-bees}}）

稜彩卡，是任務。放完技能後，下一發普攻會彈到最近的敵人，傷害是原本的 50% 到 100%（看等級）。任務是讓彈跳打到英雄，每升一階 +30 攻擊力、+1 次彈跳。

小兵也算彈跳，先打小兵，蜜蜂會自己彈去英雄身上。防禦塔不算。

門檻是 10、30、123 次。卡在 10 到 30 之間的人都在碎碎念「還要三十」，拚到 123 才發現已經到頭了，有點空虛。有人用它在一隻小兵身上打出 1200 傷害。還有人拿 {{champion:drmundo}} 當蜜蜂載具，7437 生命、604 攻擊力，坦克慢慢把你拍死。

適合的英雄：{{champion:ezreal}}、{{champion:yasuo}}、{{champion:yone}}、{{champion:hecarim}}。

## 被砍的、被加強的

官方這版的說法：戰士收尾太強，前期消耗太強勢，坦克又太脆。所以一批增幅被砍，保命的被加強。

| 增幅裝置 | 改動 |
|---|---|
| {{augment:armored-impact}} | 傷害 50-125 + 250% 額外護甲，改成 25-125 + 220% 額外護甲 |
| {{augment:bees}} | 基礎傷害 75-200 改 75-140；蜂巢飛行時間 0.75 秒改 1.1 秒 |
| {{augment:brass-blast}} | 冷卻 75 秒改 50 秒，不再打小兵 |
| {{augment:ravenous-bind}} | 回血的額外生命比例 0.10 改 0.12，基礎 50-200 改 75-300 |
| {{augment:squishy-slappy-grab}} | 每個被拉的目標護盾 50-200 + 50% 額外護甲 + 50% 額外魔防，改 100-300 + 70% + 70% |
| {{augment:soul-eater}} | 每層生命 20 改 30 |
| {{augment:stay-resolute}} | 每次技能命中的護甲魔防，原本 1/7/11 級給 1/2/3，改成 1/11 級給 2/3 |
| {{augment:takeem-down-down-down}} | 五擊觸發的已損失生命傷害：原本 15% 加上攻速、技能加速的加成，改成固定 17% |
| {{augment:titans-resolve}} | 每級層數 10 改 7 |
| {{augment:weapon-of-destiny}} | 固定物穿 35 改 20，固定法穿 25 改 15，百分比物穿 0.25 改 0.15，百分比法穿 0.15 改 0.09 |
| {{augment:crimson-cobalt}} | 標記特效只有持有者看得到 |

另外 {{champion:hecarim}} 的技能加速從 10 改成 0。

{{augment:armored-impact}} 一被砍，就有人喊天塌了，說要玩趁現在。同一個頻道兩支影片，一支說砍完連癢都搔不到，一支說前期結束了。{{augment:takeem-down-down-down}} 也一樣，同一個改動，有人說是加強，有人說是致命一刀。至於 {{augment:squishy-slappy-grab}}，設計師又加強了一輪，沒人在意。
`,
    },
  },
};
