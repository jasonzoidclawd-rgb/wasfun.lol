import type { Guide } from "@/lib/guides/catalog";

/**
 * The tables are live ({{role-augments:…}} reads the current data and goes
 * with the augment-stats kill switch). The prose names champions and augments
 * but never writes an augment's rate: a number in text could neither update
 * nor be switched off.
 */
export const bestAugmentsForMarksmen: Guide = {
  slug: "best-augments-for-marksmen",
  published: "2026-10-29",
  patch: "26.21",
  translations: {
    en: {
      title: "Best ARAM Mayhem augments for marksmen",
      description:
        "Which augments marksmen win most with in ARAM Mayhem, which ones lose games, and why. Live win rates from every marksman's own games.",
      body: `
One augment stands far above the rest for marksmen, and one sits far below the rest for every class. This guide ranks every augment marksmen take often enough to measure, using each champion's own games, then explains what the top and the bottom of the list have in common.

> The tables update with every data refresh. The text was written for patch 26.21.

## The best augments for marksmen

{{role-augments:marksman:best}}

### {{augment:draw-your-sword}} is in a class of its own

{{augment:draw-your-sword}} makes you melee: your attack range drops to 200. In return you get bonus attack damage, attack speed, health, movement speed and life steal, and those bonuses grow with your champion's normal attack range. Marksmen start with the longest range in the game, so they get close to the full bonus. No other class has a single augment this far above its own average.

It works best on marksmen whose damage already comes from attacks and short dashes: {{champion:samira}}, {{champion:caitlyn}}, {{champion:graves}} and {{champion:aphelios}} win the most with it. Champions whose kit needs range or hop-and-attack movement gain little: {{champion:kalista}}, {{champion:akshan}} and {{champion:kogmaw}} stay close to their usual win rate.

### Augments that pay you for fighting

{{augment:weapon-of-destiny}} upgrades your first legendary item every time you score a takedown on a champion you damaged in the last 3 seconds. Marksmen stay in fights from range and touch most enemies, which is exactly what that condition asks for, and the item keeps growing for the whole game. {{champion:lucian}} and {{champion:graves}} gain the most.

{{augment:hand-of-baron}} and {{augment:mad-scientist}} are plain power: adaptive force and stronger minions, or a choice of size and health or haste and speed every time you respawn. Neither asks anything of your build, which is why both sit high for almost every marksman.

{{augment:bees}} throws a beehive whenever your ability hits a champion. It does the most for marksmen who land abilities often, such as {{champion:kaisa}}.

## The augments that lose games

{{role-augments:marksman:worst}}

### {{augment:king-me}}

{{augment:king-me}} gives a random prismatic augment and a large item upgrade, but only after you reach the enemy team's gate or Catapult near their spawn. A marksman who walks in there usually dies, and the team plays four against five while it tries. It is the worst augment for every champion class in the data, not just marksmen.

### Anything that takes your Flash slot

Three of the worst augments for marksmen replace one of your summoner spells: {{augment:brass-blast}}, {{augment:spin-me-right-round}} and {{augment:snowblast}} (which brings Mark if you do not have it). A marksman without Flash has one fewer way out of a dive, and the spells you get are built for going in, not for getting out. Unless your champion plays at the front, skip them.

### {{augment:glass-cannon}}

{{augment:glass-cannon}} caps your health at 70% of its maximum in exchange for bonus true damage. Marksmen are already the easiest members of a team to burst, and losing 30% of your health means one spell fewer kills you. Even the marksmen who do best with it win less than they usually do.

## How to read the tables

- **Win rate** pools the games of every marksman who took the augment, counting only champions with enough games on it.
- **vs. class** is the gap to marksmen's own win rate across all their games. Above zero, marksmen win more often when they take it.
- **Champions** is how many marksmen took it often enough to count. An augment needs a third of all marksmen before it is ranked, so augments only one or two champions can get are left out here. You will find those on each champion's page.
- A high win rate shows which augments win, not that one will win your game. Take the pick that fits what your team is missing.

Every champion page lists all its augments with that champion's own win rate, and every augment page lists the champions it is strongest with.
`,
    },
    "zh-TW": {
      title: "大混戰射手最強增幅裝置",
      description: "隨機單中：大混戰（大亂鬥、海斗）裡，射手拿哪些增幅裝置勝率最高、哪些會輸，以及背後的原因。勝率來自每位射手自己的對局，隨資料即時更新。",
      body: `
對射手來說，有一個增幅裝置遠遠強過其他所有選擇；也有一個增幅裝置，對所有職業都遠遠落後。這篇用每位英雄自己的對局，把射手常拿、場數足夠的增幅裝置全部排名，再說明排在最前面和最後面的有什麼共通點。

> 下面的表格會隨每次資料更新而變動。文字依 26.21 版本撰寫。

## 射手最強的增幅裝置

{{role-augments:marksman:best}}

### {{augment:draw-your-sword}}：一枝獨秀

{{augment:draw-your-sword}} 會讓你變成近戰，攻擊距離降到 200。換來的是額外攻擊力、攻擊速度、生命、跑速和吸血，而且這些加成會隨英雄原本的攻擊距離變大。射手原本的射程是全遊戲最遠的，所以幾乎能拿到全額加成。沒有其他職業有哪一個增幅裝置能領先自己職業的平均這麼多。

最適合靠普攻和短位移輸出的射手：{{champion:samira}}、{{champion:caitlyn}}、{{champion:graves}}、{{champion:aphelios}} 拿它的勝率最高。需要射程、或是靠「跳一下打一下」移動的英雄就沒什麼幫助：{{champion:kalista}}、{{champion:akshan}}、{{champion:kogmaw}} 拿它和平常差不多。

### 越打越強的增幅裝置

{{augment:weapon-of-destiny}} 會在你對 3 秒內傷害過的英雄取得擊殺或助攻時，強化你的第一件傳說道具。射手在團戰裡從遠處持續輸出，幾乎每個敵人都打得到，正好符合這個條件，而且道具會一路成長到遊戲結束。{{champion:lucian}} 和 {{champion:graves}} 受益最多。

{{augment:hand-of-baron}} 和 {{augment:mad-scientist}} 是單純的戰力：適性之力加上更強的小兵，或是每次復活時在「變大、加血」和「變小、加急速與跑速」之間二選一。兩個都不挑出裝，所以對幾乎每位射手都排得很前面。

{{augment:bees}} 會在你的技能命中英雄時丟出蜂巢。常常用技能命中敵人的射手效果最好，例如 {{champion:kaisa}}。

## 會讓你輸的增幅裝置

{{role-augments:marksman:worst}}

### {{augment:king-me}}

{{augment:king-me}} 會給你一個隨機稜彩增幅裝置和大幅強化的道具，但要先走到敵方主堡附近的傳送門才會生效。射手走進去通常就是送頭，隊伍在你嘗試的時候等於四打五。它在資料裡對每個職業都是最差的增幅裝置，不只是射手。

### 會佔掉閃現的增幅裝置

射手最差的增幅裝置裡，有三個會取代你的一個召喚師技能：{{augment:brass-blast}}、{{augment:spin-me-right-round}}，以及 {{augment:snowblast}}（沒帶雪球時會要你換成雪球）。沒有閃現的射手被切入時少了一條退路，而換來的技能是用來衝進去的，不是用來逃的。除非你的英雄站在前排，不然別拿。

### {{augment:glass-cannon}}

{{augment:glass-cannon}} 會把你的生命鎖在最大值的 70%，換取額外真實傷害。射手本來就是隊上最容易被秒的人，少了 30% 生命，代表少一個技能就能殺死你。就算是拿它表現最好的射手，勝率也比平常低。

## 表格怎麼看

- **勝率**：把拿過這個增幅裝置的射手的對局合在一起計算，只算場數足夠的英雄。
- **比職業平均**：和射手所有對局整體勝率的差距。大於零，代表射手拿它時贏得比較多。
- **英雄數**：有多少位射手拿它的場數足夠列入計算。一個增幅裝置至少要有三分之一的射手拿過才會排名，所以只有一兩位英雄能拿到的增幅裝置不會出現在這裡，可以到各英雄頁面查看。
- 勝率高代表這個增幅裝置常贏，不代表它一定會讓你贏。選隊伍缺的那一個。

每個英雄頁都列出該英雄自己拿每個增幅裝置的勝率，每個增幅裝置頁也列出它最適合的英雄。
`,
    },
    de: {
      title: "Die besten Augmentierungen für Schützen in ARAM: Chaos",
      description:
        "Mit welchen Augmentierungen Schützen in ARAM: Chaos am häufigsten gewinnen, welche Spiele kosten und warum. Live-Siegesraten aus den eigenen Spielen jedes Schützen.",
      body: `
Für Schützen steht eine Augmentierung weit über allen anderen, und eine liegt für jede Klasse weit unter allen anderen. Dieser Guide ordnet jede Augmentierung, die Schützen oft genug nehmen, nach den eigenen Spielen jedes Champions und erklärt, was die Spitze und das Ende der Liste gemeinsam haben.

> Die Tabellen aktualisieren sich mit jeder Datenaktualisierung. Der Text wurde für Patch 26.21 geschrieben.

## Die besten Augmentierungen für Schützen

{{role-augments:marksman:best}}

### {{augment:draw-your-sword}} spielt in einer eigenen Liga

{{augment:draw-your-sword}} macht dich zum Nahkämpfer: Deine Angriffsreichweite sinkt auf 200. Dafür erhältst du zusätzlichen Angriffsschaden, Angriffstempo, Leben, Lauftempo und Lebensraub, und diese Boni wachsen mit der normalen Angriffsreichweite deines Champions. Schützen haben die größte Reichweite im Spiel und bekommen daher fast den vollen Bonus. Keine andere Klasse hat eine einzelne Augmentierung, die so weit über dem eigenen Schnitt liegt.

Am besten funktioniert sie bei Schützen, deren Schaden ohnehin aus Angriffen und kurzen Sprüngen kommt: {{champion:samira}}, {{champion:caitlyn}}, {{champion:graves}} und {{champion:aphelios}} gewinnen damit am häufigsten. Champions, deren Kit Reichweite oder Hüpfen zwischen Angriffen braucht, profitieren kaum: {{champion:kalista}}, {{champion:akshan}} und {{champion:kogmaw}} bleiben nahe ihrer üblichen Siegesrate.

### Augmentierungen, die Kämpfe belohnen

{{augment:weapon-of-destiny}} verbessert deinen ersten legendären Gegenstand bei jeder Kill-Beteiligung an einem Champion, dem du in den letzten 3 Sekunden Schaden zugefügt hast. Schützen bleiben aus der Distanz im Kampf und treffen fast jeden Gegner, genau das verlangt die Bedingung, und der Gegenstand wächst das ganze Spiel über weiter. {{champion:lucian}} und {{champion:graves}} profitieren am meisten.

{{augment:hand-of-baron}} und {{augment:mad-scientist}} sind reine Stärke: adaptive Kraft und stärkere Vasallen, oder bei jedem Wiederbeleben die Wahl zwischen Größe und Leben oder Tempo und Fähigkeitstempo. Beide stellen keine Ansprüche an deinen Build und liegen deshalb für fast jeden Schützen weit oben.

{{augment:bees}} wirft einen Bienenstock, wenn deine Fähigkeit einen Champion trifft. Am meisten bringt sie Schützen, die oft mit Fähigkeiten treffen, etwa {{champion:kaisa}}.

## Die Augmentierungen, die Spiele kosten

{{role-augments:marksman:worst}}

### {{augment:king-me}}

{{augment:king-me}} gibt dir eine zufällige prismatische Augmentierung und eine große Gegenstandsaufwertung, aber erst, wenn du den gegnerischen Transport nahe ihrer Basis erreichst. Ein Schütze, der dort hineinläuft, stirbt meistens, und das Team spielt währenddessen vier gegen fünf. In den Daten ist sie für jede Champion-Klasse die schlechteste Augmentierung, nicht nur für Schützen.

### Alles, was deinen Blitz ersetzt

Drei der schlechtesten Augmentierungen für Schützen ersetzen einen deiner Beschwörerzauber: {{augment:brass-blast}}, {{augment:spin-me-right-round}} und {{augment:snowblast}} (sie bringt Schneeball mit, falls du ihn nicht hast). Ein Schütze ohne Blitz hat einen Ausweg weniger, wenn er angesprungen wird, und die neuen Zauber sind zum Reingehen gebaut, nicht zum Rauskommen. Wenn dein Champion nicht vorne steht, lass sie liegen.

### {{augment:glass-cannon}}

{{augment:glass-cannon}} begrenzt dein Leben auf 70 % des Maximums und gibt dir dafür zusätzlichen absoluten Schaden. Schützen sind ohnehin am leichtesten zu bursten, und 30 % weniger Leben heißt, dass dich eine Fähigkeit weniger tötet. Selbst die Schützen, die am besten damit zurechtkommen, gewinnen seltener als sonst.

## So liest du die Tabellen

- **Siegesrate** fasst die Spiele aller Schützen zusammen, die die Augmentierung genommen haben, und zählt nur Champions mit genug Spielen damit.
- **vs. Klasse** ist der Abstand zur Siegesrate der Schützen über alle ihre Spiele. Über null gewinnen Schützen häufiger, wenn sie sie nehmen.
- **Champions** zeigt, wie viele Schützen sie oft genug genommen haben. Eine Augmentierung braucht ein Drittel aller Schützen, bevor sie eingeordnet wird. Augmentierungen, die nur ein oder zwei Champions bekommen können, fehlen deshalb hier; du findest sie auf der Seite des jeweiligen Champions.
- Eine hohe Siegesrate zeigt, welche Augmentierungen gewinnen, nicht dass eine davon dein Spiel gewinnt. Nimm, was deinem Team fehlt.

Jede Champion-Seite listet alle Augmentierungen mit der eigenen Siegesrate dieses Champions, und jede Augmentierungsseite nennt die Champions, mit denen sie am stärksten ist.
`,
    },
  },
};
