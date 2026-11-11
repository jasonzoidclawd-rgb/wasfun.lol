import type { Guide } from "@/lib/guides/catalog";

/**
 * Combo guide from the 2026-11-11 套路 list (short-video combos checked
 * against our data). Mechanics are Riot's tooltip text as stored in
 * public/data/abilities.json and the wiki text in public/data/augments.json
 * (Draw Your Sword: melee at 200 range, the five stat bonuses, growth set by
 * the range given up; Heavy Is The Crown; Archmage refunds 30% of the cast's
 * cooldown to another random ability; Infinite Recursion 60 haste +3 per
 * takedown). Rocket Jump: 900 range, 14 s at rank 5; 14 / 1.6 = 8.75 s at 60
 * haste. Ranks are 26.22 build-feed data (Draw Your Sword first at picks 1-3,
 * second at pick 4; Archmage and Infinite Recursion in the bottom quarter of
 * her list); the prose never writes an augment's win rate, the live tables do.
 */
export const tristanaDrawYourSword: Guide = {
  slug: "tristana-draw-your-sword",
  published: "2026-11-11",
  patch: "26.22",
  translations: {
    en: {
      title: "Tristana with Draw Your Sword: melee Tristana in ARAM Mayhem",
      description:
        "Why Draw Your Sword is Tristana's strongest augment in ARAM Mayhem, what it gives her, the partner that fits, and why the infinite Rocket Jump combo falls short.",
      body: `
{{champion:tristana}} with {{augment:draw-your-sword}} gives up her range to fight in melee, and on 26.22 data it is her best augment: first at the first three picks and second at the fourth. The infinite Rocket Jump combo from short videos, {{augment:archmage}} with {{augment:infinite-recursion}}, is the opposite: both cards sit in the bottom quarter of her list.

- **Take it when it shows up,** above all at the first pick.
- **Good partner:** {{augment:heavy-is-the-crown}}, if it comes next.
- **Skip the infinite jump.** It looks great in a clip and wins less than her average.

> The tables update with every data refresh. The text was written for patch 26.22.

{{combo:tristana:draw-your-sword}}

## What the card gives her

Draw Your Sword makes you melee, with 200 attack range. In return you gain 24% bonus attack damage, 20% bonus attack speed, 24% bonus health, 20% bonus movement speed and 20% life steal, and those bonuses grow by up to 100% with the range you gave up. Tristana starts at 550 range, so she gives up a lot and gets a large share of the bonus.

Her kit already works up close. Rocket Jump carries her 900 units and slows the enemies where she lands, Rapid Fire adds attack speed, and Explosive Charge sticks a bomb on a target. The extra health and life steal let her stay in the fight that Rocket Jump starts.

## The partner: Heavy Is The Crown

{{augment:heavy-is-the-crown}} adds 10 attack damage and 25 ability power and raises your bonus attack damage, ability power and attack speed by 10%. Each takedown adds 5% more. The cost is movement speed: 5% less after 1.5 seconds in combat, 2.5% more per stack, up to 50%. Rocket Jump covers a fixed 900 units whatever your speed, and Draw Your Sword's 20% movement speed offsets part of the slow.

## Why the infinite jump falls short

{{augment:archmage}} refunds 30% of a cast's cooldown, but to another ability chosen at random, so most refunds miss Rocket Jump. {{augment:infinite-recursion}} gives 60 ability haste, plus 3 per takedown: at rank 5, Rocket Jump's 14 seconds become about 8.75. That's a lot more jumps, but jumps are not the damage. Neither card gives her the stats that Draw Your Sword does.

{{combo:tristana:archmage}}

## Which pick

{{combo-rounds:tristana:draw-your-sword}}

Offered three cards? [Open the Pick screen for Tristana](/pick/tristana), tap the three you got, and it grades each one.
`,
    },
    "zh-TW": {
      title: "崔絲塔娜拿拔劍吧：近戰小砲怎麼玩（ARAM 大混戰）",
      description:
        "大混戰崔絲塔娜拿拔劍吧為什麼是她最強的增幅：這張卡給了什麼、搭哪張最好，以及短影音很紅的無限火箭跳躍為什麼不如預期。",
      body: `
{{champion:tristana}} 拿 {{augment:draw-your-sword}} 是放棄射程、改打近戰。在 26.22 的數據裡，這是她最強的增幅：前三輪都排第一，第四輪排第二。短影音很紅的「無限火箭跳躍」是 {{augment:archmage}} 加 {{augment:infinite-recursion}}，結果剛好相反：這兩張都排在她增幅清單的最後四分之一。

- **看到就拿，** 尤其是第一輪。
- **最搭的下一張：** {{augment:heavy-is-the-crown}}，有出現的話。
- **無限跳不要追。** 剪成影片很好看，但贏得比她的平均還少。

> 下面的表格會隨每次資料更新而變動。文字是依 26.22 版本寫的。

{{combo:tristana:draw-your-sword}}

## 這張卡給了什麼

拔劍吧讓你變成近戰，攻擊距離變 200。換來的是 24% 額外物攻、20% 額外攻速、24% 額外生命、20% 額外跑速和 20% 吸血，而且犧牲的距離越多，這些加成最多再多 100%。崔絲塔娜原本射程 550，犧牲得多，拿到的加成也大。

她的技能本來就能貼身打。火箭跳躍一次跳 900 距離，落地緩速附近的敵人；急速射擊加攻速；爆炸射擊把炸藥黏在目標身上。多出來的生命和吸血，讓她跳進去之後站得住。

## 最搭的卡：沉重王冠

{{augment:heavy-is-the-crown}} 給 10 物攻、25 魔攻，並讓額外物攻、魔攻和攻速再多 10%，每次參與擊殺再多 5%。代價是跑速：進入戰鬥 1.5 秒後少 5%，每層再多 2.5%，最多少 50%。火箭跳躍不管跑速多少都是固定跳 900，拔劍吧的 20% 跑速也能抵掉一部分。

## 無限跳為什麼不如預期

{{augment:archmage}} 會返還這次施放冷卻的 30%，但返還給「隨機另一個技能」，所以大多不會落在火箭跳躍上。{{augment:infinite-recursion}} 給 60 技能加速，每次參與擊殺再加 3：火箭跳躍 5 級的 14 秒會變成約 8.75 秒。跳得更多次，但跳躍本身不是傷害來源，這兩張也都沒有拔劍吧那些能力值。

{{combo:tristana:archmage}}

## 第幾輪拿

{{combo-rounds:tristana:draw-your-sword}}

拿到三張卡不知道選哪張？[打開崔絲塔娜的選擇畫面](/pick/tristana)，點你拿到的三張，每張都會打分數。
`,
    },
  },
};
