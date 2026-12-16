import type { Guide } from "@/lib/guides/catalog";

/**
 * Live class-pooled guide for mages ({{role-augments:mage:*}} honors the
 * stats kill switch and updates automatically on each refresh). Prose avoids
 * hardcoded win rates while explaining mechanics verified from tooltips.
 */
export const bestAugmentsForMages: Guide = {
  slug: "best-augments-for-mages",
  published: "2026-12-16",
  patch: "26.24",
  translations: {
    en: {
      title: "Best ARAM Mayhem augments for mages",
      description:
        "Which augments mages win most with in ARAM Mayhem, which traps sink them, and why mana scaling, haste, and range safety decide the class.",
      body: `
Mages in ARAM Mayhem share clear structural strengths and fragile weaknesses: massive long-range wave control and area burst, paired with low base durability whenever enemies force close range. Pooling every mage champion's own augment data separates the cards that silently turn poke and mana builds into raid-boss stats from traps built for melee skirmishers.

> The tables update with every data refresh. The text was written for patch 26.24. Compare specific kits in [the champions directory](/champions) and [all augments](/augments).

## The best augments for mages

{{role-augments:mage:best}}

### {{augment:back-to-basics}} dominates spell-loop casters

{{augment:back-to-basics}} seals your Ultimate Ability in exchange for amplifying Ability Damage, Healing, Shielding, and granting a massive spike of Ability Haste. While every champion has to weigh losing an ultimate carefully, mages whose main damage and wave clear already live on rapid Q/W/E cooldown loops—like {{champion:ryze}} and {{champion:ziggs}}—scale extraordinarily well when basic spells gain raw percentage output and near-permanent uptime.

### Mana conversion turns normal mage items into armor

Silver augments are often treated as minor bridge picks, yet two mana-scaling cards sit near the top of the mage charts because mages already buy Lost Chapter, Seraph's Embrace, or Rod of Ages:

- {{augment:blue-barrier}} converts mana spent directly into a combat shield on short cooldown casts, letting spell-spamming mages like {{champion:ryze}}, {{champion:viktor}}, and {{champion:lux}} soak chip poke or survive initial burst without detours into defensive tank items.
- {{augment:mind-to-matter}} turns your mana pool straight into bonus maximum Health, quietly erasing one of the class's biggest flaws against burst assassins and artillery mirrors.

### Free stats, poke triggers, and scaling carry picks

- {{augment:hand-of-baron}} gives raw Adaptive Force and strongly empowers nearby allied minions. For control mages such as {{champion:viktor}} and {{champion:xerath}}, empowered cannon waves lock enemies under turret and create endless poke angles.
- {{augment:salvation}} fires a shockwave that deals AP-scaling magic damage, knocks enemies back, and heals nearby allies whenever your health is pushed below half—ideal anti-dive insurance for immobile casters.
- {{augment:mad-scientist}} alternates between extra size with Adaptive Force plus Health and compact speed with extra Ability Haste on each respawn. Either half feeds a mage's core stats cleanly.
- {{augment:homeguard}}, {{augment:bees}}, and {{augment:weapon-of-destiny}} reward standard Howling Abyss habits: spacing forward quickly out of base, proccing beehives on long-range spells like {{champion:xerath}} or {{champion:lux}} poke, and stacking stats on your first Legendary item whenever champions you damaged within three seconds go down.

## The mage traps to avoid

{{role-augments:mage:worst}}

### {{augment:king-me}} and dive-forced cards break backline safety

{{augment:king-me}} asks a champion holding a Legendary item to ride the enemy Hexgate transport to become Kinged. While bruised tanks or divers might survive landing behind enemy lines, a backline mage who takes the enemy portal usually explodes on arrival—or ends up playing most of the match a full Prismatic behind just to stay alive.

{{augment:holy-snowball}} fails for a similar reason: converting a Prismatic card into Snowball haste and dash invulnerability encourages deep snowball engages that strand spellcasters far from their front line.

### Auto-attack hooks and close-range zones misfit poke kits

- {{augment:spin-me-right-round}} trades a Summoner Spell for Heroic Swing, automatically firing basic attacks during the swing rather than casting abilities.
- {{augment:shrink-ray}} only debuffs enemy damage through basic attacks—something ability-focused casters rarely weave safely in crowded teamfights.
- {{augment:surge-field}} grants a stationary zone that rewards high uptime inside the ring after casting a Summoner Spell, while sacrificing Flash or Clarity flexibility.

### Fragility traps and random reroll gambles

{{augment:glass-cannon}} chops off a huge chunk of maximum Health for bonus true damage. On paper, glass-cannon damage sounds made for burst mages; in practice, Howling Abyss snowballs and enemy poke clip lowered health pools before mages can finish their rotations. Likewise, {{augment:pandorasbox}} replaces clean Silver and Gold mana or haste cards with blind random Prismatics that easily miss a mage's kit.

Before locking your next round, check how these options rank specifically for your pick inside [our augment tier lists](/tier-list).
`,
    },
    "zh-TW": {
      title: "ARAM Mayhem 法師最強增幅裝置排行與避坑解析",
      description:
        "整理 ARAM Mayhem 所有法師英雄的實戰增幅排行：為何封印大招與魔力轉護盾／生命稱霸榜單，以及哪些稜鏡選項最容易拖垮後排節奏。",
      body: `
法師在 ARAM Mayhem 擁有極強的清線與遠距離群體爆發，但同時普遍面臨血量單薄、一旦被強開貼臉就難以自保的結構弱點。將全體法師英雄各自的對局表現合併檢視後，可以清楚看出哪些牌能悄悄補強續戰與技能輸出，哪些看似炫目的選擇其實與後排法師格格不入。

> 下列排行榜會隨每次資料更新自動重算。內文依 26.24 版本編寫，想看個別法師差異可前往 [英雄總覽](/champions) 與 [增幅裝置圖鑑](/augments)。

## 法師勝率最高的增幅裝置

{{role-augments:mage:best}}

### {{augment:back-to-basics}} 讓小技能循環發揮最大威力

{{augment:back-to-basics}} 會封印終極技能，換取技能傷害、治療量、護盾量以及巨額技能急速加成。雖然拿掉大招並非所有法師都能接受，但像 {{champion:ryze}}、{{champion:ziggs}} 這類主要輸出、清線與消耗原本就圍繞基礎技能高速循環的法師，拿到固定比例的傷害提升與極短冷卻後，往往能直接在整場團戰拉開壓制力。

### 魔力轉換把法師常規出裝直接變成坦度

銀級增幅常被誤認只是小幅度過渡，但法師本就會購買遺失的章節、熾天使的擁抱或時光之杖，因此兩張吃魔力係數的銀卡反而長年名列法師前段：

- {{augment:blue-barrier}} 會在你消耗魔力時即時提供護盾，讓高頻甩技能的 {{champion:ryze}}、{{champion:viktor}} 與 {{champion:lux}} 不必犧牲法強出裝，也能硬扛對方邊緣消耗與突進第一波傷害。
- {{augment:mind-to-matter}} 直接依最大魔力提供額外最大生命，悄悄補齊法師面對刺客爆發或長手對射時最脆弱的血線。

### 無條件增益、技能觸發與裝備疊層

- {{augment:hand-of-baron}} 提供適性之力並大幅強化身旁友方小兵；對於 {{champion:viktor}} 或 {{champion:xerath}} 等控場推進法師來說，強化兵線能把敵軍壓死在防禦塔下不斷製造遠距消耗機會。
- {{augment:salvation}} 會在生命降至半血以下時炸出吃魔攻係數的擊退衝擊波並為周邊隊友回血，是無位移後排對抗進場陣容極佳的保護傘。
- {{augment:mad-scientist}} 每次復活輪流切換高屬性體型或高急速移速型態，兩種效果都不會浪費法師任何需求。
- {{augment:homeguard}}、{{augment:bees}} 與 {{augment:weapon-of-destiny}} 則順應大亂鬥日常：回線走位加速、靠 {{champion:xerath}} 或 {{champion:lux}} 等長手技能穩定送出蜂群緩速與持續魔法傷害，以及在三秒內參與擊殺就永久強化第一件傳說裝。

## 法師最容易踩雷的陷阱增幅

{{role-augments:mage:worst}}

### {{augment:king-me}} 與強迫進場牌會摧毀後排站位

{{augment:king-me}} 要求帶著傳說裝備搭乘敵方海克斯傳送門才能完成加冕升級。前排戰士或刺客或許扛得住飛進敵陣的代價，但脆皮法師一旦坐進對面傳送門幾乎就是原地蒸發；如果整場為了保命而不敢觸發條件，又等同白白少了一整張稜鏡增幅。

{{augment:holy-snowball}} 落後的原因也類似：把寶貴的稜鏡欄位投資在雪球冷卻與突進無敵，等於引誘需要維持距離的法師把自己送離隊友保護範圍。

### 仰賴普攻與定點近身區域的效果難以發揮

- {{augment:spin-me-right-round}} 會蓋掉一個召喚師技能換成擺盪鉤爪並自動普攻，與法師技能施放為主的節奏衝突。
- {{augment:shrink-ray}} 必須靠普通攻擊才能降低敵人傷害，多數法師團戰時幾乎沒有安全穿插普攻的距離。
- {{augment:surge-field}} 需要交出召喚師技能欄位並留在固定範圍內吃增益，對仰賴閃現自保且不斷調整走位的後排相當不友善。

### 削血豪賭與隨機洗牌的風險

{{augment:glass-cannon}} 為了換取額外真實傷害而大幅扣減最大生命。表面看很適合極限爆發，但在節奏極快的深淵裡，降低後的血上限很容易讓你根本交不出第二輪技能就被流彈擊殺；而 {{augment:pandorasbox}} 則可能把原本完美搭配的銀金魔力／急速卡片全數洗成方向完全不合的隨機稜鏡。

下一次開選前，記得先對照 [增幅裝置強度榜](/tier-list) 確認自身英雄定位與當前稀有度競爭選項。
`,
    },
    "zh-CN": {
      title: "海克斯大乱斗法师最强强化符文排行与避坑指南",
      description:
        "汇总海克斯大乱斗法师英雄的实战符文排行：解析为何封印大招与蓝量转护盾生命称霸榜单，以及哪些高风险棱镜陷阱会拖垮后排输出。",
      body: `
法师在海克斯大乱斗拥有极强的清线控制与远距离爆发，但同时也普遍存在基础身板脆、一旦被强开近身就难脱身的短板。将全法师英雄各自的对局数据汇总后可以看到，真正撑起法师胜率的并不是花哨特效，而是顺应法强与蓝量出装、稳定补足续航与站位的核心强化符文。

> 下列数据表会随每次数据刷新自动更新。文字基于 26.24 版本编写，查看具体英雄搭配可前往 [英雄图鉴](/champions) 与 [强化符文大全](/augments)。

## 法师表现最好的强化符文

{{role-augments:mage:best}}

### {{augment:back-to-basics}} 统治基础技能循环流法师

{{augment:back-to-basics}} 会封印你的终极技能，作为交换大幅提高技能伤害、治疗量、护盾值以及海量技能急速。虽然并不是每位法师都能舍弃大招，但像 {{champion:ryze}}、{{champion:ziggs}} 这类核心威胁本就来自小技能高频循环清线与消耗的英雄，拿到成倍的基础技能增伤与冷却缩减后，整场团战压力会直接上升一个档次。

### 蓝量转化把法师常规装备变成坦度

银色符文常常被当成简单过渡，但法师本来就要做遗失的章节、炽天使之拥或时光之杖，因此两张直接吃法力值加成的银卡长期稳居法师榜首梯队：

- {{augment:blue-barrier}} 在你消耗法力值时直接生成护盾，让高频甩技能的 {{champion:ryze}}、{{champion:viktor}} 和 {{champion:lux}} 无需绕路出防装，就能吃掉对面的消耗蹭血与先手爆发。
- {{augment:mind-to-matter}} 把最大法力值直接转化为额外最大生命值，悄无声息地消除了脆皮法师面对突脸刺客和远程互耗时的血线隐患。

### 通用属性加成、技能触发与发育收益

- {{augment:hand-of-baron}} 提供自适应之力并大幅强化附近友方小兵。对 {{champion:viktor}}、{{champion:xerath}} 这类阵地推线法师来说，强化炮车波能牢牢把对手按在防御塔下挨消耗。
- {{augment:salvation}} 在生命值跌破一半时释放吃法强加成的击退冲击波并为周围队友回血，是无位移法师面对冲阵阵容的优质保命底牌。
- {{augment:mad-scientist}} 在每次复活后交替赋予双抗体型增益或移速急速增益，无论哪一侧都非常贴合法师需求。
- {{augment:homeguard}}、{{augment:bees}} 与 {{augment:weapon-of-destiny}} 则完全顺应大乱斗常态：更快回线抢站位、利用 {{champion:xerath}} 或 {{champion:lux}} 的远距技能频繁挂蜂群减速与持续伤害，并在三秒内参与击杀时持续升级第一件传说装。

## 法师最容易踩坑的强化符文

{{role-augments:mage:worst}}

### {{augment:king-me}} 与强制突进牌破坏后排站位

{{augment:king-me}} 要求玩家带着传说装备去乘坐敌方海克斯传送门。前排重装战士或许有资本飞进敌阵，但脆皮法师一旦穿过对面传送门往往瞬间融化；而如果整场为了保命不去完成加冕条件，又等价于白白少拿一枚棱镜符文。

{{augment:holy-snowball}} 表现低迷也是同理：把棱镜位置交给雪球冷却与冲刺无敌，等于诱导需要维持安全射程的施法者主动脱离保护圈。

### 依赖普攻穿插或固定阵地的机制不合拍

- {{augment:spin-me-right-round}} 会替换掉一个召唤师技能变成荡绳索自动普攻，打乱法师安全施法节奏。
- {{augment:shrink-ray}} 必须通过普通攻击才能削弱目标伤害，技能型法师在大乱斗乱战中很少有安全平 A 的空间。
- {{augment:surge-field}} 需要占用召唤师技能槽并站在固定法阵内持续输出，牺牲闪现或清晰术灵活性后极易成为活靶子。

### 削减血上限与随机洗牌豪赌

{{augment:glass-cannon}} 会以大幅削减最大生命值为代价换取额外真实伤害。纸面输出虽然诱人，但在大乱斗雪球和远距飞弹满天飞的环境下，变低后的血量常常让你来不及打完第二套技能就直接暴毙；而 {{augment:pandorasbox}} 则会把原本契合法师的蓝量、急速银金组合全部随机变成不可控棱镜。

下一次选牌碰到抉择时，别忘了顺手结合 [强化符文榜单](/tier-list) 核对同类强度的备选项。
`,
    },
  },
};
