import type { Guide } from "@/lib/guides/catalog";

/**
 * First combo guide (owner request 2026-11-02, "高玩專區"), at the depth a
 * high-level player expects. Rewritten twice the same day: after "not
 * sophisticated enough", then around the owner's point that the combo IS the
 * hive plus deliberate Overheat ("蜂巢跟被動在放出技能達到過熱狀態是重點").
 * Augment numbers come from the live {{combo:…}} and {{combo-rounds:…}}
 * blocks (both go with the augment-stats kill switch); the prose never writes
 * an augment's win rate. Item gaps in the prose are dated to 26.21. Spell
 * mechanics are Riot's tooltip text for 16.21 (= 26.21) plus CommunityDragon
 * spell data (ratios, ranges, "stops at the first hit"); the hive's numbers
 * are its wiki text, current as of 26.22 (75 to 140 damage, 1.1 second toss:
 * public/data/augments.json wikiDescription; Riot's 26.22 notes, as listed in
 * patch-26-22-new-augments.ts: 75-200 becomes 75-140, travel 0.75 s becomes
 * 1.1 s). Heat numbers are the wiki's Junkyard Titan text and
 * CommunityDragon's rumble.bin (owner 2026-11-04: state them, no Practice Tool
 * homework). A harpoon's 20 is the wiki's number and the one Riot's tooltip
 * shows; rumble.bin also has a blank SecondCastHeatCost that no text explains.
 * Whether a hive thrown before Overheat gains its damage is unsettled, so the
 * text makes no claim.
 */
export const rumbleBeesCombo: Guide = {
  slug: "rumble-bees-combo",
  published: "2026-11-02",
  updated: "2026-11-07",
  patch: "26.22",
  translations: {
    en: {
      title: "Rumble with BEES!!!: the Overheat hive, picks and build",
      description:
        "Rumble with BEES!!! in ARAM Mayhem at a high level: the heat, hive and Overheat loop that makes the pair work, which pick to take it at, and the build choices that win.",
      body: `
{{champion:rumble}} with {{augment:bees}} is one loop, and everything else in this guide serves it: build heat with casts that hit no champion, let the cast that tips you into Overheat be the one that throws the hive, then fight inside the swarm while Overheated. The bees apply your on-hit effects to every enemy around the target, so Overheat's bonus damage on attacks reaches enemies you are not even attacking.

- **Save the hive for the cast that Overheats you.** Build heat on minions and with Scrap Shield first; neither spends the hive.
- **Only Overheat with the hive ready.** Overheating with the hive on cooldown locks your spells and gives back only your own attacks.
- **Take the cards that only appear early first.** Pick up {{augment:bees}} at a later pick; the table below shows why.

> The tables update with every data refresh. The text was updated for patch 26.22; item comparisons in the text are from 26.21 data.

{{combo:rumble:bees}}

## The loop: heat, hive, Overheat

Two rules from Riot's text make the loop possible. Flamespitter, Scrap Shield and Electro Harpoon each add 20 heat, whatever they hit. The hive goes only to the next ability that hits an enemy champion. So a cast into the minion wave, or Scrap Shield, which has no target, builds heat and keeps the hive.

1. **Build heat before the fight.** Flamespitter on the wave, Scrap Shield on the way in. Stop at 140 heat, seven casts in, so the next cast Overheats you.
2. **Fill the bar on a champion.** A harpoon from 850 units, or Flamespitter when you are already close. That cast Overheats you, and its hit throws the hive. The harpoon stops at the first unit it touches, so throw it past the minions, not through them.
3. **Fight inside the swarm.** The hive takes 1.1 seconds to land, then for 2 seconds the bees sting every enemy champion within 425 units of the target and apply your on-hit effects four times at 40% each. Overheat's bonus damage is applied on hit, so the bees carry it to everyone in the swarm while you walk in with Overheat's attack speed. Their 20% slow helps a melee champion reach the target. The last sting comes about 3.1 seconds after the cast, inside Overheat's 4 seconds.
4. **Reset.** When Overheat ends, your spells come back. The hive needs 10 to 15 seconds, by level; build heat again while it recharges, so the next Overheat lands with the next hive.

The harpoon is the best cast to Overheat with. It reaches farthest of your basic spells, and the hive lands before Rumble's own attacks can, so the Overheat damage starts before you arrive. If it was the first of two harpoons, you can still fire the second within 3 seconds, even with your other spells locked, and it stacks the slow and the magic resistance cut.

## The heat numbers

- **+20:** each Flamespitter, Scrap Shield or harpoon. Attacks and The Equalizer add none.
- **50:** the Danger Zone, on your third cast.
- **140:** seven casts in. Stop here.
- **150:** Overheat, on the eighth cast. It lasts 4 seconds while the bar drains to 0.

Heat holds for 4 seconds after your last basic spell, or 2 seconds after The Equalizer, then falls 10 per second. Any reading of 130 or more is one cast from Overheat, so after reaching 140 you have about 5 seconds to start the fight.

If the fight is further off, hold at 120. Scrap Shield's cooldown is a flat 6 seconds, and decay takes back exactly its 20 heat in that time, so casting it whenever it is ready keeps the bar level before ability haste. From 120 you are two casts from Overheat.

## The Danger Zone on the way up

At 50 heat, on your third cast, Rumble enters the Danger Zone and every basic spell gets stronger. Building heat early is not only for Overheat: it means the opening harpoon and Flamespitter land already empowered.

- **Flamespitter (Q)** burns for 3 seconds for flat damage plus a share of the target's maximum health, reduced against minions. In the Danger Zone both parts increase. The max-health part is why Rumble keeps up against tanks.
- **Electro Harpoon (E)** slows and lowers magic resistance. A second harpoon on a target already slowed by the first raises both the slow and the magic resistance cut. In the Danger Zone, the slow and the cut are 50% stronger again, and the bees then sting a target with less magic resistance.
- **Scrap Shield (W)** shields and speeds you up, both larger in the Danger Zone. It needs no target and has a 6-second cooldown, so it adds heat without spending the hive: it is your heat button.
- **Overheat** lasts 4 seconds. Attack speed rises by 30% at level 1 up to 100% at level 18, and attacks deal 5 to 40 bonus magic damage by level, plus 25% of ability power and 4% of the target's maximum health, except against structures. Spells are locked, apart from that follow-up harpoon.

## What one hive is worth

{{augment:bees}} throws a hive every 15 seconds at level 1, falling to 10 at level 18. The hive takes 1.1 seconds to land. The swarm then deals 75 to 140 magic damage by level, plus 70% of your ability power and 150% of your bonus attack damage, to each champion it reaches, slows them by 20%, and applies your on-hit effects four times at 40% each.

Rough math for a level 13 Rumble with 200 ability power, assuming the level scaling is linear: the hive's own damage is about 260 to each champion it reaches, about every 11.5 seconds. Flamespitter at rank 5 deals 150 plus 105% ability power, about 360, every 6 seconds. So the hive alone adds about 38% to Flamespitter, to every champion nearby instead of only those in the cone.

The loop adds Overheat on top. Its 4 seconds outlast the swarm's 2, so all four stings of a hive thrown with the Overheating cast land inside it. Four stings at 40% are 1.6 Overheated attacks' worth of bonus damage on every champion in the swarm, plus your own Overheated attacks on the target. For that same Rumble against 3,000 maximum health, one Overheated attack's bonus is about 200: about 30 flat, 50 from ability power and 120 from maximum health. So the stings add about 320 per champion on top of the hive's 260. A hive thrown at low heat carries none of it. That is the whole difference between playing the pair and owning it.

{{video:rumble-bees-tw}}

{{video:rumble-bees-cn}}

> Rumble's segment of [防御塔质检员's roundup of champions for this augment](https://www.youtube.com/watch?v=3v7mq5UpWX0&t=128s), narrated in Chinese. Overheat's tooltip appears at about 2:12. The captions say the bees deal four hits of percent damage, and only during Overheat; that is the creator's claim.

## When to take it

{{combo-rounds:rumble:bees}}

The table answers the real question at the offer screen: not "is this card good" but "is it the best card at this pick". Two things follow from it.

- **At pick 1, a stronger card usually exists.** {{augment:weapon-of-destiny}} and {{augment:from-beginning-to-end}} are Rumble's best first picks, and on Rumble both appear only at the first two picks. {{augment:bees}} can still be offered at every pick. When both show up early, take the one you cannot get later.
- **At picks 3 and 4, it is near the top.** By then the early-only cards are gone, and {{augment:bees}} ranks among Rumble's best few. If you skipped it early and see it late, take it.

Among the augment pairs Rumble's data lists, the ones with {{augment:bees}} pair it with {{augment:from-beginning-to-end}} or {{augment:weapon-of-destiny}}: the plan above played out, early-only card first, bees after.

## Build

The core most Rumble players buy is Liandry's Torment, Shadowflame, then Rabadon's Deathcap. In 26.21 data:

- **Shadowflame first, Liandry's Torment second** won about 2.4 points more than the usual order, though few players buy it that way.
- **Malignance in the core** won about 4 points less than Rabadon's Deathcap. It strengthens the ultimate, and Rumble's damage in this loop comes from Flamespitter, the hive and Overheat, not from The Equalizer.
- **Gluttonous Greaves** won about 2 points more than Sorcerer's Shoes. Long Mayhem fights reward the healing more than the flat penetration.
- **Starting items** compare cleanly, because every game buys one at minute zero. Amplifying Tome with Guardian's Orb, or a Needlessly Large Rod, both won more than Haunting Guise, the most common start. Item rates later in the build favour games that last long enough to buy them, so read them as hints.

Skills: Flamespitter first, then Electro Harpoon, then Scrap Shield. {{champion:rumble}}'s page has the live build table.

## When not to take it

- **A card you can only get now is on the screen.** See the pick table: at the first two picks, Rumble's early-only cards win more.
- **Your team needs a frontline and the screen offers one.** {{augment:bees}} adds damage and a slow, not survival, and an Overheated Rumble cannot shield.

For comparison, {{champion:kaisa}} gains more from {{augment:bees}} than any other champion: on her it is a first pick, not a later one.
`,
    },
    "zh-TW": {
      title: "藍寶＋蜜蜂來襲：蜂巢過熱連招、選卡時機與出裝",
      description:
        "高玩向：大混戰藍寶拿蜜蜂來襲，核心是「熱能、蜂巢、系統過熱」的循環，加上第幾輪拿最好，以及勝率比較高的出裝選擇。",
      body: `
{{champion:rumble}} 拿 {{augment:bees}} 的核心只有一個循環，這篇其他內容都是為它服務：先用打不到英雄的技能累積熱能，讓「把你推進系統過熱的那一招」丟出蜂巢，然後在過熱狀態下貼進蜂群裡打。蜜蜂會把你的命中效果打到目標附近每個敵人身上，所以過熱的普攻額外傷害，連你沒在打的人都吃得到。

- **蜂巢留給讓你過熱的那一招。** 先打小兵、按鐵屑電磁盾累積熱能，這兩種都不會用掉蜂巢。
- **蜂巢好了才過熱。** 蜂巢冷卻中過熱，只是把自己的技能鎖住，換回來的只有自己的普攻。
- **只在前面出現的卡先拿。** {{augment:bees}} 留到後面幾輪再拿，下面的表格說明原因。

> 下面的表格會隨每次資料更新而變動。文字已依 26.22 版本更新；文中的裝備比較來自 26.21 的數據。

{{combo:rumble:bees}}

## 循環：熱能、蜂巢、過熱

Riot 的技能說明裡有兩條規則讓這個循環成立。火焰噴射器、鐵屑電磁盾和高壓電魚叉各加 20 熱能，不管打到什麼。蜂巢只會跟著下一個打中敵方英雄的技能丟出去。所以往兵線放的技能，或是不用目標的鐵屑電磁盾，都能加熱能又留住蜂巢。

1. **開打前先加熱。** 火焰噴射器燒兵線，走進去時按鐵屑電磁盾。停在 140 熱能，也就是放完七招，下一招就會過熱。
2. **在英雄身上把熱能灌滿。** 850 距離的魚叉，或已經貼近時的火焰噴射器。這一招讓你過熱，它的命中丟出蜂巢。魚叉碰到第一個單位就停，所以要從小兵旁邊丟，不要穿過小兵。
3. **在蜂群裡打。** 蜂巢要 1.1 秒才落地，之後 2 秒內蜜蜂會叮目標周圍 425 單位內所有敵方英雄，並以每次 40% 的效果觸發你的命中效果四次。過熱的額外傷害是命中時觸發，所以蜜蜂把它帶到蜂群裡每個人身上，你則帶著過熱的攻速走進去。蜜蜂 20% 的緩速也讓近戰的藍寶追得到人。最後一下叮咬大約在施放後 3.1 秒，落在過熱的 4 秒內。
4. **重來。** 過熱結束就能放技能。蜂巢要 10 到 15 秒（看等級）才好；趁它冷卻時重新加熱，讓下一次過熱剛好配上下一個蜂巢。

最適合拿來過熱的是魚叉。它是你基本技能裡射最遠的，蜂巢會比藍寶的普攻先到，過熱的傷害在你走到之前就開始了。如果它是兩根魚叉的第一根，第二根在 3 秒內還能放，其他技能都鎖住也一樣，緩速和降魔防會再疊一層。

## 熱能數字

- **+20：** 每次火焰噴射器、鐵屑電磁盾或魚叉。普攻和等離子飛彈不加。
- **50：** 危險禁區，第三招就到。
- **140：** 放完七招，停在這裡。
- **150：** 第八招觸發系統過熱，持續 4 秒，期間熱能條降到 0。

最後一個基本技能之後，熱能維持 4 秒（等離子飛彈之後是 2 秒），接著每秒掉 10。只要還有 130 以上，再一招就會過熱，所以到 140 之後，你有大約 5 秒可以開打。

如果離開團還久，就停在 120。鐵屑電磁盾的冷卻固定 6 秒，這段時間熱能剛好掉掉它加的 20，所以一好就按，在沒有技能加速的情況下熱能條會維持不變。從 120 開始，再兩招就會過熱。

## 加熱途中的危險禁區

熱能到 50（第三招）進入危險禁區，所有基本技能都會變強。提早加熱不只是為了過熱，也讓開場的魚叉和火焰噴射器打出去時已經是強化版。

- **火焰噴射器（Q）** 燒 3 秒，傷害是固定值加目標最大生命的一定比例，對小兵打折。危險禁區時兩部分都提高。最大生命傷害就是藍寶打坦克不吃虧的原因。
- **高壓電魚叉（E）** 緩速並降低魔防。第二根魚叉打中已被第一根緩速的目標，緩速和降魔防都會加大；危險禁區時緩速和降魔防再強 50%，蜜蜂叮的就是魔防更低的目標。
- **鐵屑電磁盾（W）** 給護盾和加速，危險禁區時都更大。不用目標、冷卻 6 秒，加熱能又不會用掉蜂巢，就是你的「加熱鍵」。
- **系統過熱（紅溫）** 持續 4 秒。攻速加成從 1 級 30% 到 18 級 100%，普攻額外造成隨等級 5 到 40 的魔法傷害，加 25% 魔攻和目標 4% 最大生命，但對建築物沒有。除了上面那根魚叉，其他技能都不能放。

## 一個蜂巢值多少

{{augment:bees}} 在 1 級時每 15 秒、18 級時每 10 秒丟一次蜂巢。蜂巢要 1.1 秒才落地，之後蜂群對每個被圍攻的英雄造成隨等級 75 到 140 的魔法傷害，加 70% 魔攻和 150% 額外物攻，緩速 20%，並以每次 40% 的效果觸發你的命中效果四次。

粗估一個 13 級、200 魔攻的藍寶（假設等級成長是線性的）：蜂巢本身對每個被圍攻的英雄約 260 傷害，大約每 11.5 秒一次。火焰噴射器 5 級是 150 加 105% 魔攻，約 360，每 6 秒一次。光蜂巢本身就讓火焰噴射器的傷害多出約 38%，而且打的是附近每個人，不只是扇形裡的人。

循環再把過熱疊上去。過熱的 4 秒比蜂群的 2 秒長，所以用讓你過熱的那一招丟出的蜂巢，四次叮咬都在過熱期間。四次 40% 等於 1.6 下過熱普攻的額外傷害，打在蜂群裡每個英雄身上，再加上你自己對目標的過熱普攻。同樣這個藍寶打 3,000 最大生命的目標，一下過熱普攻的額外傷害約 200：固定值約 30、魔攻 50、最大生命 120。所以叮咬在蜂巢本身的 260 之外，每個英雄再多吃約 320。低熱能時丟的蜂巢一點都沒有。會玩和玩懂的差別就在這裡。

{{video:rumble-bees-tw}}

{{video:rumble-bees-cn}}

> 這段是[防御塔质检员的小蜜蜂英雄盤點](https://www.youtube.com/watch?v=3v7mq5UpWX0&t=128s)裡的藍寶片段，簡體中文旁白。約 2:12 會出現過熱的技能說明。字幕說蜜蜂會打出四下百分比傷害，而且只有過熱時才有，這是創作者的說法。

## 第幾輪拿

{{combo-rounds:rumble:bees}}

選卡畫面真正的問題不是「這張好不好」，而是「這張是不是這一輪最好的」。這張表看出兩件事：

- **第 1 輪通常有更強的卡。** {{augment:weapon-of-destiny}} 和 {{augment:from-beginning-to-end}} 是藍寶最強的第一張，而且這兩張對藍寶只會在前兩輪出現。{{augment:bees}} 則四輪都可能出現。兩種同時出現時，先拿之後拿不到的那張。
- **第 3、4 輪它排在最前面幾名。** 那時只在前期出現的卡已經沒了，{{augment:bees}} 是藍寶最好的幾張之一。前面跳過、後面看到就拿。

藍寶數據列出的增幅裝置組合裡，有 {{augment:bees}} 的都是搭 {{augment:from-beginning-to-end}} 或 {{augment:weapon-of-destiny}}，正好是上面的打法：先拿前期限定卡，後面補蜜蜂。

## 出裝

大部分藍寶的核心是黎安卓的折磨、黯影之炎、死亡之帽。在 26.21 的數據裡：

- **先黯影之炎、再黎安卓的折磨**，比常見順序多贏約 2.4 個百分點，但很少人這樣出。
- **核心放惡意**，比死亡之帽少贏約 4 個百分點。惡意強化的是大招，而這個循環裡藍寶的傷害來自火焰噴射器、蜂巢和過熱，不是等離子飛彈。
- **貪婪護脛**比法師之靴多贏約 2 個百分點。大混戰團戰打得久，回血比固定穿透值錢。
- **開局裝可以直接比較**，因為每場都在第 0 分鐘買一個。增幅典籍加保衛者冰玉，或一根巨型魔棒，都比最常見的幽魂面具開局贏得多。後面的裝備勝率會偏向打得夠久、買得到那件裝的對局，只能當參考。

技能：火焰噴射器先點滿，再高壓電魚叉，最後鐵屑電磁盾。{{champion:rumble}} 的英雄頁有即時出裝表。

## 什麼時候不要拿

- **畫面上有只在這一輪才拿得到的卡。** 看上面的輪次表：前兩輪，藍寶的前期限定卡贏得更多。
- **隊伍缺前排，而畫面上剛好有。** {{augment:bees}} 給的是傷害和緩速，不是生存，而且過熱中的藍寶開不了護盾。

對照一下：{{champion:kaisa}} 從 {{augment:bees}} 得到的好處比任何英雄都多，在她身上它是第一輪就該拿的卡。
`,
    },
  },
};
