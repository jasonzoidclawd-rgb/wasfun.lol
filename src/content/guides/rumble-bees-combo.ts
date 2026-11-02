import type { Guide } from "@/lib/guides/catalog";

/**
 * First combo guide (owner request 2026-11-02, "高玩專區"): one champion with
 * one augment, how the pair works and how to play it. The numbers come from
 * the live {{combo:…}} block (it goes with the augment-stats kill switch); the
 * prose names game mechanics but never writes a win rate or a game count.
 * Mechanics are from Riot's ability text and the augment's wiki text.
 */
export const rumbleBeesCombo: Guide = {
  slug: "rumble-bees-combo",
  published: "2026-11-02",
  patch: "26.21",
  translations: {
    en: {
      title: "Rumble with BEES!!!: how to play the heat combo",
      description:
        "How Rumble and BEES!!! work together in ARAM Mayhem: what the Danger Zone does, how to keep your heat in it, the order to open a fight, and what to build.",
      body: `
{{champion:rumble}} with {{augment:bees}} is a combo you win by managing heat. Keep Rumble's heat between half and nearly full, the Danger Zone, and never let it overheat in a fight: an overheated Rumble cannot cast, and the bees only come from spells.

> The numbers update with every data refresh. The text was written for patch 26.21.

{{combo:rumble:bees}}

## Why the combo works

{{augment:bees}} throws a beehive every 15 to 10 seconds (shorter at higher levels) at the next enemy champion one of your abilities hits. The hive bursts and the bees swarm every enemy champion nearby for 2 seconds: magic damage that scales with ability power, a 20% slow, and four applications of your on-hit effects at reduced strength.

- **Flamespitter (Q) never misses its first tick.** It burns everything in front of Rumble for 3 seconds, so the hive goes out the moment its cooldown is back.
- **Electro Harpoon (E) throws the hive from range.** It reaches much farther than Flamespitter, so you can open with bees before you walk in.
- **The slows stack.** The harpoon slows, the bees slow, and The Equalizer's (R) fire wall slows. Enemies who cannot walk out of the Flamespitter cone take the whole burn.
- **Rumble builds ability power anyway**, which is what the bees' damage scales with.

## Heat and the Danger Zone

Every spell Rumble casts adds heat.

- **Danger Zone (half heat and above, the bar turns red):** Flamespitter deals more damage, Scrap Shield (W) gives a bigger shield and more speed, and Electro Harpoon deals more damage and slows harder.
- **Overheat (full heat):** Rumble gains attack speed and his basic attacks deal bonus magic damage, but he cannot cast spells for a few seconds. No spells means no Flamespitter, no shield, and no new beehive.
- **Heat drains when you stop casting**, so heat up right before a fight, not long before it.

## How to play a fight

1. Walking into a fight, press Scrap Shield once or twice. It needs no target and comes back quickly, and it brings you to the Danger Zone before anyone sees you.
2. Open with Electro Harpoon on the first enemy in range. The hive flies, the target is slowed and loses magic resistance.
3. Walk in and Flamespitter. The slows keep enemies in the cone while the bees swarm them.
4. When the bar is close to full, stop casting for a moment. A second shield at that point overheats you in the middle of the fight.
5. Save The Equalizer for enemies grouped together, ideally after the hive has landed, so the bees, the fire wall and Flamespitter hit the same people.
6. Overheat on purpose only to finish a low enemy who is already in your attack range. Never overheat while running away: you lose your shield.

## Build and skills

Rumble's usual core is Liandry's Torment, Shadowflame and Rabadon's Deathcap. Players who buy Shadowflame first and Liandry's Torment second win more often, so try that order. Max Flamespitter first, then Electro Harpoon, then Scrap Shield. {{champion:rumble}}'s page has the live build table with win rates.

For a second augment, look for {{augment:from-beginning-to-end}} or {{augment:weapon-of-destiny}}: they are the two that appear with {{augment:bees}} among Rumble's best-winning augment pairs.

## Common mistakes

- **Casting everything at once.** From a cold start that reaches the Danger Zone; keep going and you overheat while the enemy is still alive.
- **Fighting from too far.** Only the harpoon reaches far. Flamespitter is short, so commit once the first enemy is slowed.
- **Treating it as Rumble's best augment.** It is a strong pick for him, not a must-pick: if the offer has a stronger card for your team, take that. {{champion:kaisa}} is the champion who gains the most from {{augment:bees}}.
`,
    },
    "zh-TW": {
      title: "藍寶＋蜜蜂來襲：紅溫（危險禁區）怎麼打",
      description:
        "大混戰裡藍寶拿蜜蜂來襲怎麼玩：危險禁區（紅溫）有什麼效果、怎麼把熱能卡在紅區、開戰順序，以及出裝和技能順序。",
      body: `
{{champion:rumble}} 拿 {{augment:bees}} 的關鍵是管熱能。把熱能卡在一半到快滿之間，也就是危險禁區（紅溫），而且打架時不要讓它過熱：過熱的藍寶不能放技能，而蜜蜂只會從技能丟出來。

> 下面的數字會隨每次資料更新而變動。文字依 26.21 版本撰寫。

{{combo:rumble:bees}}

## 為什麼這個組合強

{{augment:bees}} 每 15 到 10 秒（等級越高越短）一次，會在你下一個技能命中敵方英雄時丟出蜂巢。蜂巢爆開後，蜜蜂會圍攻附近所有敵方英雄 2 秒：造成隨魔攻成長的魔法傷害、緩速 20%，並觸發四次減弱的命中效果。

- **火焰噴射器（Q）第一下一定打得到。** 它會對藍寶前方持續燒 3 秒，所以冷卻一好蜂巢就丟出去。
- **高壓電魚叉（E）可以遠距離丟蜂巢。** 它的射程比火焰噴射器遠得多，還沒走進去就能先讓蜜蜂上場。
- **緩速會疊在一起。** 魚叉緩速、蜜蜂緩速、等離子飛彈（R）的火牆也緩速，敵人走不出火焰噴射器的範圍，就會吃滿整段灼燒。
- **藍寶本來就出魔攻裝**，而蜜蜂的傷害正是吃魔攻。

## 熱能與危險禁區

藍寶每放一個技能都會增加熱能。

- **危險禁區（熱能一半以上，條變紅，就是「紅溫」）：** 火焰噴射器傷害提高、鐵屑電磁盾（W）護盾更厚加速更多、高壓電魚叉傷害和緩速更強。
- **系統過熱（熱能滿）：** 攻速提高、普攻多一段魔法傷害，但幾秒內不能放任何技能。不能放技能就沒有火焰噴射器、沒有護盾，也不會丟新的蜂巢。
- **不放技能時熱能會往下掉**，所以要在開戰前一刻才加熱，不要太早開始按。

## 一波團戰怎麼打

1. 走向團戰時先按一兩下鐵屑電磁盾。它不用目標、冷卻很短，讓你在被看到之前就進入危險禁區。
2. 先用高壓電魚叉打射程內第一個敵人：蜂巢飛出去，目標被緩速並降低魔防。
3. 貼上去開火焰噴射器。緩速讓敵人留在火焰範圍裡，蜜蜂同時圍攻他們。
4. 熱能快滿時先停手一下。這時候再按一次護盾，會讓你在團戰中途過熱。
5. 等離子飛彈留給擠在一起的敵人，最好在蜂巢落地之後放，讓蜜蜂、火牆和火焰噴射器打在同一群人身上。
6. 只有在殘血敵人已經在你普攻範圍內時，才故意過熱用普攻收頭。逃跑時千萬不要過熱，你會沒有護盾。

## 出裝與技能

藍寶最常見的核心是黎安卓的折磨、黯影之炎、死亡之帽。先出黯影之炎、再出黎安卓的折磨的玩家贏得比較多，可以試試這個順序。技能先點滿火焰噴射器，再點高壓電魚叉，最後鐵屑電磁盾。{{champion:rumble}} 的英雄頁有即時出裝表和勝率。

第二個增幅裝置可以找 {{augment:from-beginning-to-end}} 或 {{augment:weapon-of-destiny}}：藍寶勝率最高的增幅裝置組合裡，和 {{augment:bees}} 搭在一起的就是這兩張。

## 常見錯誤

- **一口氣把技能全按光。** 從冷機開始連放會先進入危險禁區，繼續按下去就會在敵人還活著的時候過熱。
- **站太遠打。** 只有魚叉打得遠，火焰噴射器很短，第一個敵人被緩速後就要貼上去。
- **把它當成藍寶最強的增幅裝置。** 它對藍寶是好選擇，不是必拿：如果這次的選項裡有對隊伍更好的卡，就拿那張。從 {{augment:bees}} 得到最多好處的英雄是 {{champion:kaisa}}。
`,
    },
  },
};
