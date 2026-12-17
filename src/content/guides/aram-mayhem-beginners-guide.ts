import type { Guide } from "@/lib/guides/catalog";

/**
 * Evergreen primer covering core ARAM Mayhem mechanics, round cadence,
 * per-slot rerolls, and drafting fundamentals without hardcoded win rates.
 */
export const aramMayhemBeginnersGuide: Guide = {
  slug: "aram-mayhem-beginners-guide",
  published: "2026-12-16",
  patch: "26.24",
  translations: {
    en: {
      title: "ARAM Mayhem beginner's guide: rounds, rerolls, and drafting",
      description:
        "How ARAM Mayhem augment rounds unlock, when to reset for the shop gate, how independent slot rerolls work, and how to avoid common Prismatic traps.",
      body: `
ARAM Mayhem looks like classic Howling Abyss at first glance, yet most games are decided in the augment draft screens rather than through standard ARAM item builds alone. Knowing when augments appear, how each card slot rerolls independently, and why consistent Silver and Gold cards regularly beat flashy Prismatic traps will immediately stabilize your matches.

> Written around durable ARAM Mayhem mechanics on patch 26.24. Explore live champion and augment breakdowns across [all champions](/champions), [all augments](/augments), and our [tier lists](/tier-list).

## 1. How augment selection rounds unlock

A standard ARAM Mayhem game features **four regular augment rounds** triggered by champion level milestones:

| Round | Unlock level | When cards appear | Practical pacing tip |
|---|---|---|---|
| 1 | Level 3 | Immediately at match start | Draft quickly around your champion's early lane identity and team comp. |
| 2 | Level 7 | Next shop-enabled state | Do not starve on sliver health while opponents already shopped an augment ahead. |
| 3 | Level 11 | Next shop-enabled state | Die at good wave states to cash in items and round three together. |
| 4 | Level 15 | Next shop-enabled state | Look for game-ending multipliers or defensive insurance for final base fights. |

Because ARAM Mayhem gates rounds two through four behind the **shop-enabled rule**, reaching level 7 or level 11 in the middle of a skirmish queues your selection screen until you die and respawn or otherwise return to an active shop state. One of the biggest beginner mistakes is sitting alive on very low health with enough gold for an item spike and an unspent augment level threshold while the enemy team resets, claims their second card, and forces an unequal fight.

Check [the patch notes archive](/patch-notes) whenever Riot rotates seasonal quests or extra augment events onto Howling Abyss, since bonus event screens stack on top of the four level rounds when active.

## 2. Silver, Gold, and Prismatic rarities are not automatic upgrades

It is natural to assume every Prismatic round will carry a match harder than Silver or Gold picks, yet augment power comes from **kit reliability**, not border color alone:

- **Consistent stat and utility cards win drawn-out bridge fights.** Silver augments such as {{augment:blue-barrier}}, {{augment:mind-to-matter}}, and {{augment:homeguard}} ask for nothing beyond casting spells and returning cleanly to lane. Gold cards like {{augment:bees}} and {{augment:weapon-of-destiny}} scale passively across every skirmish without forcing awkward positioning.
- **High-variance Prismatic traps demand risky conditions.** {{augment:king-me}} asks a champion carrying a Legendary item to ride the enemy transport, which routinely walks carries straight into five enemies. {{augment:pandorasbox}} scrambles your carefully drafted Silver or Gold synergies into unpredictable Prismatics, and {{augment:glass-cannon}} slices away maximum health in a one-lane brawl where unavoidable AoE damage decides every wave.

Whenever an augment asks you to abandon your safe positioning or throw away earlier synergies, treat the flashy effect skeptically unless your kit genuinely abuses it.

## 3. How independent per-slot rerolls actually work

Every regular three-card screen places an independent reroll button beneath each individual card slot rather than refreshing the entire row at once. That layout changes the math of your draft:

1. **Protect a solid stabilizer first.** If slot one already shows a dependable card that fits your role—like {{augment:weapon-of-destiny}} on a poke or skirmish carry, or {{augment:blue-barrier}} on a mana-hungry caster—leave that slot untouched while spending rerolls strictly on the weaker slots beside it.
2. **Never burn final rerolls out of habit.** Rerolls are a finite resource across all four rounds. Keeping a strong B-plus option on round one or round two gives you insurance for later high-impact Gold or Prismatic screens.
3. **Evaluate the screen as a whole kit.** Your champion's optimal augment shifts based on what your earlier rounds already solved. If round one already fixed your cooldowns or mana sustain, prioritize raw damage amplification or survival later rather than stacking duplicate utility effects.

## 4. Matching augments to your champion's win condition

Rather than memorizing a single global tier list, sort every offer through the lens of what your champion actually does on Howling Abyss:

- **Range-to-brawler conversions favor close-range carries.** {{augment:draw-your-sword}} turns your champion melee in exchange for heavy stats scaled to the attack range lost. Aggressive short-range carries such as {{champion:samira}} thrive with the extra durability and lifesteal, whereas long-range backliners lose the spacing that keeps them alive.
- **Frequent spell touches unlock trigger engines.** Spell-reliant mages such as {{champion:brand}} and {{champion:lux}} trigger {{augment:bees}} reliably from long range, layering extra crowd control and burn damage onto every teamfight poke cycle.
- **Weigh ultimate trade-offs carefully.** {{augment:back-to-basics}} seals your ultimate permanently for massive basic-ability damage, healing, shielding, and ability haste. Champions whose entire threat comes from non-ultimate rotations gain immense sustained pressure, while teamfight-ultimate initiators lose their defining button if picked blindly.

Before locking in your next draft, inspect individual matchup synergies on [the champions directory](/champions) or compare current card tiers across rarities in [our augment tier lists](/tier-list).
`,
    },
    "zh-TW": {
      title: "ARAM Mayhem 新手攻略：回合節奏、獨立重骰與選牌基礎",
      description:
        "一次看懂 ARAM Mayhem 增幅回合的觸發等級與商店等待機制、單格獨立重骰原則，以及如何避開常見的高風險稜鏡陷阱。",
      body: `
ARAM Mayhem 乍看之下與傳統嚎哭深淵相同，但實際勝負往往取決於增幅裝置的選牌節奏，而不只是常規裝備路線。先理解每個回合何時開啟、三個欄位如何獨立重骰，以及為什麼穩定實用的銀級與金級卡片經常勝過花俏的稜鏡陷阱，就能立刻減少大量無謂失誤。

> 本文依 26.24 版本的海鬥常駐機制編寫。你隨時可以搭配 [英雄總覽](/champions)、[增幅裝置圖鑑](/augments) 與 [強度分級榜](/tier-list) 查詢即時版本表現。

## 一、增幅選擇回合何時解鎖

在一般 ARAM Mayhem 對局中，共有**四個常規增幅回合**，依英雄等級門檻依序觸發：

| 回合 | 解鎖等級 | 何時跳出選牌畫面 | 實戰節奏建議 |
|---|---|---|---|
| 第 1 回合 | 等級 3 | 開局立即顯示 | 根據英雄定位與雙方陣容先定調前期強弱。 |
| 第 2 回合 | 等級 7 | 下次啟用商店時 | 別在殘血時硬撐過等級 7，否則對手死亡回家補完牌會直接領先一張卡。 |
| 第 3 回合 | 等級 11 | 下次啟用商店時 | 找好兵線節奏一起陣亡補裝，讓裝備與第三張增幅同步到位。 |
| 第 4 回合 | 等級 15 | 下次啟用商店時 | 補齊終結團戰的傷害倍率或關鍵保命手段。 |

第 2 到第 4 回合受限於**商店啟用機制**：若你在團戰中途升到 7 等或 11 等，選牌介面會先排隊等候，直到你下次陣亡等待復活或回到泉水商店範圍才會出現。新手最常犯的錯誤，就是帶著極低血量與大批金幣站在線外拖延，結果已經陣亡回家的敵方多領先一張增幅直接開戰。

若版本期間推出期間限定事件或額外任務牌（可於 [版本說明存檔](/patch-notes) 追蹤變動），額外畫面會疊加在這四個常規等級回合之上。

## 二、銀、金、稜鏡稀有度不等於自動變強

剛接觸海鬥的玩家常直覺認為稜鏡卡必定輾壓銀卡與金卡，但決定勝率的核心永遠是**觸發穩定度與英雄契合度**：

- **低門檻、穩定生效的功能與屬性卡極為可靠。** 像 {{augment:blue-barrier}}、{{augment:mind-to-matter}} 與 {{augment:homeguard}} 這類銀級增幅，只需要正常施放技能與回線即可穩定發揮；而 {{augment:bees}} 與 {{augment:weapon-of-destiny}} 這類金級卡片，則能在每次拉扯與擊殺助攻中持續累積價值，完全不會強迫你改變安全站位。
- **高風險稜鏡卡常伴隨嚴苛代價。** {{augment:king-me}} 要求帶著傳說裝備搭乘敵方傳送門，在只有一條路的深淵極容易變成集火送頭；{{augment:pandorasbox}} 會把原本配合良好的銀金卡全部重抽成隨機稜鏡；{{augment:glass-cannon}} 則會大幅削減最大生命，在充滿範圍消耗的大亂鬥非常容易瞬間蒸發。

只要一張增幅要求你放棄既有優勢站位，或推翻前兩回合辛苦湊出的核心搭配，都必須先打一個問號。

## 三、善用每格獨立的重骰機制

每次出現三張卡片時，每張卡底下各有獨立的重骰按鈕，而不是一次把整個畫面全部洗掉。這個細節應該直接影響你的留牌習慣：

1. **先鎖住安全牌，不要貪心全洗。** 當其中一格已經出現穩定合拍的選擇——例如輸出位的 {{augment:weapon-of-destiny}} 或高耗魔法師的 {{augment:blue-barrier}}——請保留該格，僅單獨重骰旁邊表現薄弱的欄位。
2. **為後段金級與稜鏡回合保留彈性。** 重骰次數在整場有限；前兩回合若有中上水準且穩定的過渡選項，直接收下並留著重骰去追關鍵金卡或稜鏡卡，通常比硬賭更穩。
3. **把四回合當成完整配置思考。** 若第一回合已經補足冷卻縮減或續戰力，後面就該補傷害倍率或自保機制，避免重複疊出功能重疊的選項。

## 四、依英雄真正的獲勝條件做選擇

與其死背單一總表，不如每次選牌前先確認自己這場需要靠什麼贏下團戰：

- **射程轉換型最適合本來就敢貼臉的英雄。** {{augment:draw-your-sword}} 會將普攻距離降為近戰，並依照失去的射程換算成大量物攻、攻速、生命與生命偷取。像 {{champion:samira}} 這類本身依賴近身進場爆發的射手能徹底吃滿紅利，但純靠長手拉扯的後排則會失去賴以為生的安全距離。
- **高頻技能命中能放大觸發型核心。** 像 {{champion:brand}} 與 {{champion:lux}} 這類頻繁用技能磨血的角色，能穩定在遠處觸發 {{augment:bees}} 的緩速與持續魔法傷害。
- **慎選封印大招的雙面刃。** {{augment:back-to-basics}} 會永久封印終極技能，換取極高的基礎技能傷害、治療護盾與技能急速；這對依靠小技能循環取勝的法師十分致命，但非常依賴大招開戰或保命的英雄則不該盲目選用。

開局前也可先到 [英雄專頁](/champions) 確認該英雄各自對照的配對方向，或在 [增幅裝置強度榜](/tier-list) 交叉檢查不同稀有度的強弱分佈。
`,
    },
    "zh-CN": {
      title: "海克斯大乱斗新手攻略：回合节奏、独立重骰与选牌基础",
      description:
        "系统讲解海克斯大乱斗强化符文回合的触发等级与商店等待机制、单槽位独立重骰原则，以及如何避开常见的高风险棱镜陷阱。",
      body: `
海克斯大乱斗表面看依然是嚎哭深渊的单线对抗，但真正拉开胜负差距的往往不是常规出装顺序，而是每一轮强化符文的选择质量。只要先搞清回合何时解锁、三个槽位如何独立重骰，以及为什么稳健的银色与金色符文常常赢过高风险棱镜陷阱，你的对局发挥就能立刻稳下来。

> 本文基于 26.24 版本的常驻规则编写。你可以随时结合 [英雄列表](/champions)、[强化符文图鉴](/augments) 与 [梯队榜单](/tier-list) 查看当前版本数据。

## 一、强化符文回合何时解锁

在一场常规海克斯大乱斗对局中，共有**四个固定强化符文回合**，按英雄等级节点触发：

| 回合 | 解锁等级 | 卡片何时弹出 | 实战节奏建议 |
|---|---|---|---|
| 第 1 回合 | 等级 3 | 开局直接触发 | 结合双方阵容特征尽早确定前期打法。 |
| 第 2 回合 | 等级 7 | 下次商店可用时 | 不要残血卡着等级 7 硬拖，避免对手阵亡补卡后多一张符文开团。 |
| 第 3 回合 | 等级 11 | 下次商店可用时 | 找好兵线时机一起阵亡买装，让成装与第三枚符文同步落地。 |
| 第 4 回合 | 等级 15 | 下次商店可用时 | 补强终结团战的输出倍率或关键保命手段。 |

第 2 到第 4 回合遵循**商店启用规则**：如果你在交战途中升到 7 级或 11 级，选牌界面会暂时进入队列，直到你下次阵亡等待复活或回到启用商店的出生平台才会弹出。新手最常见的失误之一，就是残血握着大把金币站在外线不敢换血，结果对面提前阵亡拿下下一轮强化符文直接强开。

若版本期间上线了额外活动或任务机制（可在 [版本说明](/patch-notes) 中追踪），额外选择界面会在此基础之上叠加触发。

## 二、银色、金色与棱镜并不代表自动强弱

很多玩家刚上手时会默认棱镜永远最强，但决定实际胜率的关键永远是**触发稳定性与英雄契合度**：

- **稳定生效的功能与属性牌非常扎实。** 银色符文中的 {{augment:blue-barrier}}、{{augment:mind-to-matter}} 和 {{augment:homeguard}} 只需正常施法与走回战场即可稳定生效；金色符文中的 {{augment:bees}} 与 {{augment:weapon-of-destiny}} 也能在持续拉扯与击杀助攻中滚起收益，不需要改变安全站位。
- **条件苛刻的棱镜牌反而可能是陷阱。** {{augment:king-me}} 要求你持有传说装备后去乘坐敌方传送门，在单线地图里极易变成直接进敌阵白给；{{augment:pandorasbox}} 会将前几轮配合良好的银金组合全部洗成随机棱镜；{{augment:glass-cannon}} 则大幅削减最大生命值，在消耗技能密集的大乱斗极易瞬间暴毙。

凡是迫使后排交出安全身位、或者推翻已有联动体系的效果，出手前都要反复掂量风险。

## 三、利用好每格独立的重骰机制

每次选牌屏幕都会在三张卡下方各自提供独立的重骰按钮，而不是一次性把三张全换。这直接决定了正确的留牌思路：

1. **优先保留确定能用的保底卡。** 当某一格已经出现合拍的扎实选项——例如持续输出英雄的 {{augment:weapon-of-destiny}}，或长蓝条法师的 {{augment:blue-barrier}}——不要因为贪心顺手洗掉它，而是只去重骰旁边表现较差的槽位。
2. **不要把重骰在早期全花光。** 整场对局的重骰次数有限，前期拿到稳健的中高强度过渡牌就可以停手，把重骰留给后续关键金色与棱镜回合。
3. **从全局搭配而不是单卡看待选择。** 如果第一回合已经解决了技能急速或蓝量续航，后面就优先挑选伤害放大或防切入保命能力，减少功能重复。

## 四、围绕英雄获胜方式做判断

比起死记通用榜单，选牌前先对照当前英雄的核心发力方式更实用：

- **射程换属性的强转化适合贴脸输出。** {{augment:draw-your-sword}} 会将攻击距离降为近战，并把失去的射程转化为额外攻击力、攻速、生命值、移动速度与生命偷取。像 {{champion:samira}} 这样本就靠进场近距离收割的英雄收益极高，而依赖超远射程风筝的后排则会丧失生存空间。
- **高频技能命中擅长带动触发型符文。** 像 {{champion:brand}} 与 {{champion:lux}} 这类远距离高频技能命中英雄，可以稳定触发 {{augment:bees}} 的减速与持续魔法伤害。
- **评估封印终极技能的真实代价。** {{augment:back-to-basics}} 会封印大招并换取可观的技能伤害、治疗护盾与技能急速提升；依靠小技能高频输出即可统治团战的英雄如虎添翼，但高度依赖大招开团或保命的英雄切忌盲拿。

实战前还可以前往 [英雄页面](/champions) 查看具体英雄自己的符文表，或在 [强化符文榜单](/tier-list) 对比不同稀有度的梯度变化。
`,
    },
  },
};
