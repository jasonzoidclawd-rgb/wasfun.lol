import type { Guide } from "@/lib/guides/catalog";

/**
 * First combo guide (owner request 2026-11-02, "高玩專區"; rewritten the same
 * day after "not sophisticated enough"): one champion with one augment, at the
 * depth a high-level player expects. Augment numbers come from the live
 * {{combo:…}} and {{combo-rounds:…}} blocks (both go with the augment-stats
 * kill switch); the prose never writes an augment's win rate. Item gaps in the
 * prose are dated to 26.21. Spell mechanics are Riot's tooltip text for
 * 16.21 (= 26.21); the hive's numbers are its wiki text.
 */
export const rumbleBeesCombo: Guide = {
  slug: "rumble-bees-combo",
  published: "2026-11-02",
  patch: "26.21",
  translations: {
    en: {
      title: "Rumble with BEES!!!: picks, heat, damage and build",
      description:
        "Rumble with BEES!!! in ARAM Mayhem at a high level: which pick to take it at, how heat changes your spells, what one hive is worth, and the build choices that win.",
      body: `
{{champion:rumble}} with {{augment:bees}} is a good pair, not a broken one, and it rewards the player who plans their picks and their heat. Three rules carry most of the value: take the cards that can only appear early first and pick up {{augment:bees}} later, open every fight with a harpoon from inside the Danger Zone, and never let the bar fill while a hive is on cooldown.

> The tables update with every data refresh. The text was written for patch 26.21; item comparisons in the text are from 26.21 data.

{{combo:rumble:bees}}

## When to take it

{{combo-rounds:rumble:bees}}

The table answers the real question at the offer screen: not "is this card good" but "is it the best card at this pick". Two things follow from it.

- **At pick 1, a stronger card usually exists.** {{augment:weapon-of-destiny}} and {{augment:from-beginning-to-end}} are Rumble's best first picks, and on Rumble both appear only at the first two picks. {{augment:bees}} can still be offered at every pick. When both show up early, take the one you cannot get later.
- **At picks 3 and 4, it is near the top.** By then the early-only cards are gone, and {{augment:bees}} ranks among Rumble's best few. If you skipped it early and see it late, take it.

Among the augment pairs Rumble's data lists, the ones with {{augment:bees}} pair it with {{augment:from-beginning-to-end}} or {{augment:weapon-of-destiny}}: the plan above played out, early-only card first, bees after.

## What one hive is worth

{{augment:bees}} throws a hive every 15 seconds at level 1, falling to 10 at level 18, at the next enemy champion your ability hits. The bees swarm every enemy champion within 425 units of the target for 2 seconds: 75 to 200 magic damage by level, plus 70% of your ability power and 150% of your bonus attack damage, a 20% slow, and four applications of your on-hit effects at 40% each.

Rough math for a level 13 Rumble with 200 ability power, assuming the level scaling is linear: one hive deals about 300 damage to each champion it reaches, and comes back about every 11.5 seconds. Flamespitter at rank 5 deals 150 plus 105% ability power, about 360, every 6 seconds. So in the time one hive recharges, Rumble casts Flamespitter about twice, and the hive adds roughly 40% on top of them, to every champion nearby instead of only those in the cone. That is before ability haste, magic resistance, Flamespitter's max-health damage, and the Danger Zone bonus.

The hive also changes how you open. Flamespitter's first tick and the harpoon both count as an ability hit, but the harpoon throws the hive from 850 units, before the enemy knows the fight has started.

## Heat, precisely

Every spell adds heat. At half heat Rumble enters the Danger Zone; at full heat he Overheats.

- **Flamespitter (Q)** burns for 3 seconds for flat damage plus a share of the target's maximum health, reduced against minions. In the Danger Zone both parts increase. The max-health part is why Rumble keeps up against tanks.
- **Electro Harpoon (E)** slows and lowers magic resistance. A second harpoon on a target already slowed by the first raises both the slow and the magic resistance cut. In the Danger Zone, the slow and the cut are 50% stronger again. Two harpoons from inside the Danger Zone are the strongest setup Rumble has for Flamespitter and the hive.
- **Scrap Shield (W)** shields and speeds you up, both larger in the Danger Zone. It needs no target and has a 6-second cooldown, which makes it your heat button.
- **Overheat**: attack speed and bonus magic damage on attacks, but no spells for a few seconds. No spells means no new hive and no shield.

The sequence that follows: shield once or twice on the way in, so the first harpoon already lands from inside the Danger Zone. Harpoon, second harpoon on the same target, then Flamespitter while they are slowed. Stop casting before the bar fills, because Overheating with the hive on cooldown leaves you with neither.

## Three things to test in Practice Tool

These decide the finer timing, and they are not in Riot's text. Test them on a target dummy before ranked play.

1. **Heat per spell.** From an empty bar, cast each spell once and read the bar. That tells you how many casts reach the Danger Zone and how many reach Overheat.
2. **Bees during Overheat.** Bees apply your on-hit effects, and Overheat adds bonus damage to your attacks. Throw a hive, then Overheat while the bees are still swarming, and compare the bee damage numbers with a hive thrown at low heat. If Overheat's damage rides on the bees, the end of a fight changes: hive first, then Overheat on purpose.
3. **How fast heat drops.** Stop casting at a known heat and time how long the bar takes to start falling. That is how early you can shield before a fight without wasting the heat.

## Build

The core most Rumble players buy is Liandry's Torment, Shadowflame, then Rabadon's Deathcap. In 26.21 data:

- **Shadowflame first, Liandry's Torment second** won about 2.4 points more than the usual order, though few players buy it that way.
- **Malignance in the core** won about 4 points less than Rabadon's Deathcap. It strengthens the ultimate, and Rumble's damage comes from Flamespitter and the hive, not from The Equalizer.
- **Gluttonous Greaves** won about 2 points more than Sorcerer's Shoes. Long Mayhem fights reward the healing more than the flat penetration.
- **Starting items** compare cleanly, because every game buys one at minute zero. Amplifying Tome with Guardian's Orb, or a Needlessly Large Rod, both won more than Haunting Guise, the most common start. Item rates later in the build favour games that last long enough to buy them, so read them as hints.

Skills: Flamespitter first, then Electro Harpoon, then Scrap Shield. {{champion:rumble}}'s page has the live build table.

## When not to take it

- **A card you can only get now is on the screen.** See the pick table: at the first two picks, Rumble's early-only cards win more.
- **Your team needs a frontline and the screen offers one.** {{augment:bees}} adds damage and a slow, not survival.

For comparison, {{champion:kaisa}} gains more from {{augment:bees}} than any other champion: on her it is a first pick, not a later one.
`,
    },
    "zh-TW": {
      title: "藍寶＋蜜蜂來襲：選卡時機、熱能、傷害與出裝",
      description:
        "高玩向：大混戰藍寶拿蜜蜂來襲，第幾輪拿最好、熱能怎麼改變技能、一個蜂巢值多少傷害，以及勝率比較高的出裝選擇。",
      body: `
{{champion:rumble}} 拿 {{augment:bees}} 是好組合，不是無腦變態，強在你有規劃選卡和熱能。三條規則就拿到大部分價值：只會在前面出現的卡先拿，{{augment:bees}} 留到後面再拿；每波團戰都在危險禁區（紅溫）裡用魚叉開場；蜂巢冷卻中絕對不要讓熱能衝滿。

> 下面的表格會隨每次資料更新而變動。文字依 26.21 版本撰寫；文中的裝備比較來自 26.21 的數據。

{{combo:rumble:bees}}

## 第幾輪拿

{{combo-rounds:rumble:bees}}

選卡畫面真正的問題不是「這張好不好」，而是「這張是不是這一輪最好的」。這張表看出兩件事：

- **第 1 輪通常有更強的卡。** {{augment:weapon-of-destiny}} 和 {{augment:from-beginning-to-end}} 是藍寶最強的第一張，而且這兩張對藍寶只會在前兩輪出現。{{augment:bees}} 則四輪都可能出現。兩種同時出現時，先拿之後拿不到的那張。
- **第 3、4 輪它排在最前面幾名。** 那時只在前期出現的卡已經沒了，{{augment:bees}} 是藍寶最好的幾張之一。前面跳過、後面看到就拿。

藍寶數據列出的增幅裝置組合裡，有 {{augment:bees}} 的都是搭 {{augment:from-beginning-to-end}} 或 {{augment:weapon-of-destiny}}，正好是上面的打法：先拿前期限定卡，後面補蜜蜂。

## 一個蜂巢值多少

{{augment:bees}} 在 1 級時每 15 秒、18 級時每 10 秒丟一次蜂巢，目標是你下一個技能命中的敵方英雄。蜜蜂會圍攻目標周圍 425 單位內所有敵方英雄 2 秒：隨等級 75 到 200 的魔法傷害，加 70% 魔攻和 150% 額外物攻，緩速 20%，並以 40% 效果觸發四次你的命中效果。

粗估一個 13 級、200 魔攻的藍寶（假設等級成長是線性的）：一個蜂巢對每個被圍攻的英雄約 300 傷害，大約每 11.5 秒一次。火焰噴射器 5 級是 150 加 105% 魔攻，約 360，每 6 秒一次。所以蜂巢冷卻一輪的時間，藍寶大約放兩次火焰噴射器，蜂巢再多打出約四成，而且打的是附近每個人，不只是扇形裡的人。這還沒算技能急速、魔防、火焰噴射器的最大生命傷害和危險禁區加成。

蜂巢也改變開場方式。火焰噴射器第一下和魚叉都算技能命中，但魚叉能從 850 單位外丟出蜂巢，對方還沒意識到要開打。

## 熱能，講精確

每放一個技能都加熱能。到一半進入危險禁區，滿了就系統過熱。

- **火焰噴射器（Q）** 燒 3 秒，傷害是固定值加目標最大生命的一定比例，對小兵打折。危險禁區時兩部分都提高。最大生命傷害就是藍寶打坦克不吃虧的原因。
- **高壓電魚叉（E）** 緩速並降低魔防。第二根魚叉打中已被第一根緩速的目標，緩速和降魔防都會加大；危險禁區時緩速和降魔防再強 50%。在危險禁區裡連中兩根魚叉，是藍寶給火焰噴射器和蜂巢最強的起手。
- **鐵屑電磁盾（W）** 給護盾和加速，危險禁區時都更大。不用目標、冷卻 6 秒，就是你的「加熱鍵」。
- **系統過熱**：攻速提高、普攻多魔法傷害，但幾秒內不能放技能。不能放技能就沒有新蜂巢，也沒有護盾。

所以順序是：走進去時按一兩下護盾，讓第一根魚叉就從危險禁區裡打出去。魚叉、同一個目標第二根魚叉，趁緩速開火焰噴射器。熱能快滿就停手，蜂巢還在冷卻時過熱，兩樣都沒有。

## 練習模式要測的三件事

這三件決定更細的時機，Riot 的技能說明沒寫。上排位前先在木樁上測。

1. **每個技能加多少熱能。** 從空條開始，每個技能各放一次看條。就知道放幾下進危險禁區、放幾下過熱。
2. **過熱時的蜜蜂。** 蜜蜂會觸發命中效果，而過熱會讓普攻多傷害。丟出蜂巢後趁蜜蜂還在圍攻時故意過熱，和低熱能時丟的蜂巢比較蜜蜂的傷害數字。如果過熱的傷害會跟著蜜蜂打出去，收尾的打法就變了：先丟蜂巢，再故意過熱。
3. **熱能多快開始掉。** 在已知熱能停手，計時看條多久開始下降。這決定你能提早多久按護盾而不浪費熱能。

## 出裝

大部分藍寶的核心是黎安卓的折磨、黯影之炎、死亡之帽。在 26.21 的數據裡：

- **先黯影之炎、再黎安卓的折磨**，比常見順序多贏約 2.4 個百分點，但很少人這樣出。
- **核心放惡意**，比死亡之帽少贏約 4 個百分點。惡意強化的是大招，而藍寶的傷害來自火焰噴射器和蜂巢，不是等離子飛彈。
- **貪婪護脛**比法師之靴多贏約 2 個百分點。大混戰團戰打得久，回血比固定穿透值錢。
- **開局裝可以直接比較**，因為每場都在第 0 分鐘買一個。增幅典籍加保衛者冰玉，或一根巨型魔棒，都比最常見的幽魂面具開局贏得多。後面的裝備勝率會偏向打得夠久、買得到那件裝的對局，只能當參考。

技能：火焰噴射器先點滿，再高壓電魚叉，最後鐵屑電磁盾。{{champion:rumble}} 的英雄頁有即時出裝表。

## 什麼時候不要拿

- **畫面上有只在這一輪才拿得到的卡。** 看上面的輪次表：前兩輪，藍寶的前期限定卡贏得更多。
- **隊伍缺前排，而畫面上剛好有。** {{augment:bees}} 給的是傷害和緩速，不是生存。

對照一下：{{champion:kaisa}} 從 {{augment:bees}} 得到的好處比任何英雄都多，在她身上它是第一輪就該拿的卡。
`,
    },
  },
};
