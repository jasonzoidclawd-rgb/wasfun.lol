import type { Guide } from "@/lib/guides/catalog";

/**
 * Combo guide from the 2026-11-11 套路 list ("小蜜蜂蒙多"). Mechanics are
 * Riot's tooltip text (public/data/abilities.json: Infected Bonesaw 975
 * range, 4 s, current-health damage to the first enemy hit; Blunt Force
 * Trauma's passive bonus attack damage from max health; the passive's
 * regeneration, Heart Zapper's and Maximum Dosage's healing) and the wiki
 * text in public/data/augments.json (BEES!!! 75-140 + 150% bonus AD + 70% AP;
 * Riot's 26.22 notes cut 200 to 140, see patch-26-22-new-augments.ts; Circle
 * of Death 70% of healing and regeneration as damage within 1000 units).
 * Ranks are 26.22 build-feed data: BEES!!! below his average at every pick;
 * Circle of Death first at every pick; Weapon of Destiny offered at picks 1-2
 * only and above his average. The prose never writes an augment's win rate.
 */
export const drMundoBees: Guide = {
  slug: "dr-mundo-bees",
  published: "2026-11-11",
  patch: "26.22",
  translations: {
    en: {
      title: "Is Dr. Mundo with BEES!!! good in ARAM Mayhem?",
      description:
        "Dr. Mundo with BEES!!! in ARAM Mayhem: how the hive works with his Bonesaw, why it wins less than his average on 26.22, and the card that beats it at every pick.",
      body: `
{{champion:drmundo}} with {{augment:bees}} is fun: every Bonesaw that hits a champion can throw a hive. But on 26.22 data it wins less than his average at every pick. {{augment:circle-of-death}} is his best card at every pick, and it is not close.

- **Take Circle of Death over it** whenever both show up: {{augment:circle-of-death}}.
- **Want the bees combo? Take Weapon of Destiny first:** {{augment:weapon-of-destiny}} only appears at the first two picks, and BEES!!! can still show up later.
- **BEES!!! got weaker in 26.22.** The hive's top damage went from 200 to 140.

> The tables update with every data refresh. The text was written for patch 26.22.

{{combo:drmundo:bees}}

## How the hive works with Mundo

BEES!!! throws a hive at a champion each time one of your abilities hits one, once every 15 seconds at level 1 and every 10 at level 18. The hive lands 1.1 seconds later and for 2 seconds the bees sting every enemy champion within 425 units: 75 to 140 magic damage by level, plus 150% of your bonus attack damage and 70% of your ability power, a 20% slow, and your on-hit effects four times at 40%.

Infected Bonesaw is the natural trigger. It flies 975 units, comes back every 4 seconds, and deals damage based on the target's current health, so a hit on a full-health target is the biggest one. Blunt Force Trauma passively gives Mundo bonus attack damage from his maximum health, and the bees scale with bonus attack damage, so a tankier Mundo gets stronger bees.

## The card that beats it: Circle of Death

{{augment:circle-of-death}} turns 70% of your healing and health regeneration into magic damage to the nearest enemy champion within 1000 units. Mundo heals all the time: his passive greatly increases his health regeneration, Heart Zapper heals him from stored damage, and Maximum Dosage heals part of his missing health and then regenerates his maximum health over a long time. Every bit of that becomes damage.

{{combo:drmundo:circle-of-death}}

## Which pick

{{combo-rounds:drmundo:bees}}

Offered three cards? [Open the Pick screen for Dr. Mundo](/pick/drmundo), tap the three you got, and it grades each one.
`,
    },
    "zh-TW": {
      title: "小蜜蜂蒙多強嗎？蒙多拿蜜蜂來襲的實際表現（ARAM 大混戰）",
      description:
        "大混戰蒙多拿蜜蜂來襲：蜂巢怎麼跟病毒骨鋸配合、為什麼在 26.22 贏得比他的平均少，以及每一輪都比它強的那張卡。",
      body: `
{{champion:drmundo}} 拿 {{augment:bees}} 很好玩：每次病毒骨鋸丟中英雄都可能丟出蜂巢。但在 26.22 的數據裡，它每一輪都贏得比蒙多的平均少。每一輪最強的都是 {{augment:circle-of-death}}，而且差很多。

- **兩張同時出現，選死亡循環：** {{augment:circle-of-death}}。
- **想玩蜜蜂套路，先拿命定武器：** {{augment:weapon-of-destiny}} 只會在前兩輪出現，蜜蜂來襲後面幾輪還有機會看到。
- **蜜蜂來襲在 26.22 被削弱了。** 蜂巢最高傷害從 200 降到 140。

> 下面的表格會隨每次資料更新而變動。文字是依 26.22 版本寫的。

{{combo:drmundo:bees}}

## 蜂巢怎麼跟蒙多配合

蜜蜂來襲會在你的技能打中敵方英雄時丟出蜂巢，1 級時每 15 秒一次、18 級時每 10 秒一次。蜂巢 1.1 秒後落地，接下來 2 秒蜜蜂會叮 425 距離內所有敵方英雄：隨等級 75 到 140 的魔法傷害，加 150% 額外物攻和 70% 魔攻，緩速 20%，並以每次 40% 的效果觸發你的命中效果四次。

病毒骨鋸就是最自然的觸發。它飛 975 距離、4 秒就好，傷害看目標的當前生命，所以打滿血的人最痛。鈍擊創傷的被動會依蒙多的最大生命給額外物攻，而蜜蜂吃額外物攻加成，所以蒙多越肉，蜜蜂越痛。

## 每輪都比它強的卡：死亡循環

{{augment:circle-of-death}} 會把你 70% 的治療和生命回復，變成魔法傷害打在 1000 距離內最近的敵方英雄身上。蒙多一直在回血：被動大幅提升生命回復，心臟電擊器用儲存的傷害回血，最大劑量立刻回復已損失生命的一部分，接著長時間回復最大生命。這些全部都會變成傷害。

{{combo:drmundo:circle-of-death}}

## 第幾輪拿

{{combo-rounds:drmundo:bees}}

拿到三張卡不知道選哪張？[打開蒙多的選擇畫面](/pick/drmundo)，點你拿到的三張，每張都會打分數。
`,
    },
  },
};
