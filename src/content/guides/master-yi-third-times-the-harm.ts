import type { Guide } from "@/lib/guides/catalog";

/**
 * Combo guide from the 2026-11-11 套路 list. Mechanics are Riot's tooltip
 * text (public/data/abilities.json; CommunityDragon's Third Times the Harm
 * tooltip: every third consecutive attack on a champion within the mark's
 * duration grants a stack and deals max-health true damage plus a flat part
 * per stack) and the wiki text in public/data/augments.json (4 s mark, the
 * stacks never cap). The wiki's melee/ranged split of the percentage is left
 * out. Ranks are 26.22 build-feed data: offered at picks 1-2 only, 15th of
 * 136 overall, 14th at pick 1 and 26th at pick 2. The prose never writes an
 * augment's win rate; the live tables do.
 */
export const masterYiThirdTimesTheHarm: Guide = {
  slug: "master-yi-third-times-the-harm",
  published: "2026-11-11",
  patch: "26.22",
  translations: {
    en: {
      title: "Master Yi with Third Times the Harm: endless true damage in ARAM Mayhem",
      description:
        "Master Yi with Third Times the Harm in ARAM Mayhem: how the stacking true damage works with his kit, why the first pick matters, and the cards that rank above it.",
      body: `
{{champion:masteryi}} with {{augment:third-times-the-harm}} turns every third hit on a champion into true damage that grows for the rest of the game. On 26.22 data it is one of his stronger cards, in his top fifteen, and best when taken at the first pick.

- **Take it at the first pick.** It only appears at the first two picks, and the stacks are permanent, so every fight before you have it is a stack lost.
- **Attack the same target.** The count resets if you switch.
- **It is not his best card.** The table at the end shows what beats it at each pick.

> The tables update with every data refresh. The text was written for patch 26.22.

{{combo:masteryi:third-times-the-harm}}

## How the true damage grows

Every third attack in a row on an enemy champion, within 4 seconds of the last one, deals a share of that champion's maximum health as true damage, plus a flat amount for every stack you hold. Each of those third hits also adds a stack, and the stacks never cap or reset. Armor and magic resist do nothing against it, and the health part is bigger the more health the target has, so tanks feel it too.

## Why Yi

His kit is built on fast attacks at one target. Highlander raises his attack speed and move speed, makes him immune to slows, and lasts longer with every takedown. Wuju Style adds true damage to his attacks. Meditate pauses Highlander and Wuju Style while he heals, so he can wait out burst and keep the buffs. More attacks per second means more third hits, which means stacks come faster.

{{augment:heavy-is-the-crown}} is a good second card for the same reason: it raises his attack speed by 10%, plus 5% for each takedown.

## Which pick

{{combo-rounds:masteryi:third-times-the-harm}}

Offered three cards? [Open the Pick screen for Master Yi](/pick/masteryi), tap the three you got, and it grades each one.
`,
    },
    "zh-TW": {
      title: "易大師拿三度傷害：無限疊真傷怎麼玩（ARAM 大混戰）",
      description:
        "大混戰易大師拿三度傷害：疊真傷怎麼跟他的技能配合、為什麼第一輪拿最好，以及每一輪有哪些卡比它更強。",
      body: `
{{champion:masteryi}} 拿 {{augment:third-times-the-harm}}，每打英雄第三下就造成真實傷害，而且整場一直變痛。在 26.22 的數據裡，這是他比較強的卡之一，排在前 15 名，第一輪拿最好。

- **第一輪就拿。** 它只會在前兩輪出現，層數又是永久的，晚一輪拿就少疊一整波團戰。
- **盯同一個人打。** 換目標就要重新數。
- **它不是易大師最強的卡。** 文末的表格會列出每一輪比它強的卡。

> 下面的表格會隨每次資料更新而變動。文字是依 26.22 版本寫的。

{{combo:masteryi:third-times-the-harm}}

## 真傷怎麼疊

在 4 秒內連續普攻同一個敵方英雄，每第三下會造成目標最大生命一定比例的真實傷害，再加上每層一筆固定傷害。每次第三下也會多一層，層數沒有上限、死了也不會掉。真實傷害不吃護甲和魔防，而且目標生命越多，比例那部分就越痛，打坦克一樣有效。

## 為什麼是易大師

他的技能就是對一個目標狂打普攻。高原血統提高攻速和跑速、免疫緩速，參與擊殺還會延長時間。無極劍道讓普攻多一段真實傷害。冥想時會暫停高原血統和無極劍道的時間，可以邊回血邊撐過爆發，增益不會浪費。每秒打越多下，第三下就來得越快，層數也疊得越快。

{{augment:heavy-is-the-crown}} 是不錯的第二張，原因一樣：攻速多 10%，每次參與擊殺再多 5%。

## 第幾輪拿

{{combo-rounds:masteryi:third-times-the-harm}}

拿到三張卡不知道選哪張？[打開易大師的選擇畫面](/pick/masteryi)，點你拿到的三張，每張都會打分數。
`,
    },
  },
};
