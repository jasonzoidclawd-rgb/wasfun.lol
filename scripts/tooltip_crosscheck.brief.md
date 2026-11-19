# Independent tooltip number check (League of Legends, ARAM: Mayhem)

You are an independent checker. You recompute every number of one champion's skill tooltips from Riot's raw data. Nobody tells you the expected answers; do not look for them.

## Input
`batch.json` in your folder: {"tasks": {task_id: task}}. Each task is one skill (P = passive, Q, W, E, R):
- `template_en`: Riot's tooltip text. `template_below_en`: the extra line shown under it (may be empty). `@Name@` and `@Name*100@` are number slots.
- `level_up`: the rows of the rank-up preview. Each has `type` (the name of the value it shows), optional `typeIndex`, optional `multiplier`, and `label` (display only).
- `spells`: the raw CommunityDragon spell data (name → object) holding the numbers; `root` names it. `other_spells` (rare) holds spells that a slot like `@spell.Other:Name@` reads.
- `ranks`: the skill ranks to report, e.g. [1,2,3,4,5] or [1,2,3]; passives are [1].

## Augment and item batches
The same brief is used for a batch of augments or of items (`tooltip_crosscheck.py batch`). An augment task has the shape of a skill task with `ranks` [1]. An item task has `item` (the raw ItemData fields) in place of `spells`, `ranks` [1], no `level_up`, and these rules:
- `mDataValues` is a list of {mName, mValue}; a row without mValue is 0. `@Name@` reads the row of that name (case-insensitive).
- Mayhem: `DataValuesModeOverride.Kiwi.DataValues` rows REPLACE the base rows of the same name. Other mode blocks (ARAM, URF, cherry…) are ignored.
- Stat slots such as `@FlatHPPoolMod@`, `@PercentTenacityItemMod@`, `@AbilityHasteMod@` read the item field of that name (spelled with or without a leading `m`, any case: `mFlatHPPoolMod`, `flatMPPoolMod`, `PhysicalLethality`).
- `@EffectNAmount@` = mEffectAmount[N-1].
- `mItemCalculations` entries are GameCalculations exactly like spells' mSpellCalculations; a calculation's DataValue names read the (Kiwi-overridden) mDataValues.
- A GameCalculationConditional with `IsRangedCastRequirement` = the ranged branch for ranged champions, default branch for melee: answer {"split": [melee, ranged]}.
- A slot that names nothing in the item (no calculation, DataValue row, item field or effect): take its name without a trailing `MeleeRangedSplit` as the stem. If DataValue rows `<stem>Melee` and `<stem>Ranged` both exist, answer {"split": [melee, ranged]} from them (the single value when they are equal). Otherwise, only when the name ends in `MeleeRangedSplit` and the item's calculations hold exactly one generic pair `MeleeItemCalcValue` / `RangedItemCalcValue` (no `...B`, `...C` pair beside it), answer the split of those two calculations. Any other spelling: {"cannot": ...}; do not pick rows that merely look related.

## Facts about Riot's data format
- Game mode is ARAM: Mayhem. A `DataValuesModeOverride` / `SpellCalculationsModeOverride` block keyed `Kiwi` (or the hash `{bffdf499}`) REPLACES the base value or calculation of the same name. Other mode blocks (ARAM, cherry, etc.) are ignored.
- A slot or row name is looked up case-insensitively, first among `mSpellCalculations`, then among `DataValues`, then the spell fields below.
- `DataValues[].values` has 7 entries indexed by rank: index 1 = rank 1 (index 0 unused). `cooldownTime`, `castRange`, `mAmmoRechargeTime`, `mMaxAmmo` are also indexed by rank (index 1 = rank 1). `mana` has 6 entries and starts at rank 1 (index 0 = rank 1). `@Cooldown@` = cooldownTime, `@Cost@` = mana, `@EffectNAmount@` = mEffectAmount[N-1].value indexed by rank. A level-up row of type `Effect%dAmount` with typeIndex N = EffectNAmount.
- A `mSpellCalculations` entry (GameCalculation) is a sum of `mFormulaParts`; `mMultiplier`, when present, scales the whole sum. Work out what each part type means from its `__type` and fields. `mStat` codes: 0 (or absent) = AP, 2 = AD, 12 = health, 1 = armor, 6 = magic resist, 7 = move speed, 11 = ability haste, 4 = attack speed (a fraction: 1.0 = 100%), 8 = crit chance (fraction), 9 = crit damage multiplier, 29 = lethality, 18 = life steal (fraction), 34 = heal and shield power, 15 = missing health, 13 = current health, 31 = attack range, 3 = mana. `mStatFormula`: 0/absent = total, 1 = base, 2 = bonus. `UseTargetStats` = the target's stat. `ByCharLevelInterpolationCalculationPart` goes linearly from mStartValue at level 1 to mEndValue at level 18. `ByCharLevelBreakpointsCalculationPart`: the value is mLevel1Value at level 1; each level gained adds the current per-level bonus, which starts at mInitialBonusPerLevel (0 when absent); at a breakpoint's mLevel, and from then on, the per-level bonus becomes that breakpoint's mBonusPerLevelAtAndAfter (0 when absent), and mAdditionalBonusAtThisLevel is a one-time jump added at that level. Levels run 1 to 18; ignore breakpoints above 18. `ByCharLevelNamedDataValue...` parts are the same with the numbers read from DataValues.
- Field names shown as `{8 hex digits}` are the FNV-1a 32-bit hash of the lower-cased name.
- `@Name*100@` multiplies the value by 100. A level-up row's `multiplier` multiplies its value. A calculation with `mDisplayAsPercent: true` is shown multiplied by 100 as a percent.
- `[[Name = n]]` in a template is a label, not a slot: the text after it (up to the next label) is what the game shows when the value `Name` is n (a buff being on or off, a game-mode number, melee 1 or ranged 2). Answer every slot of every state; several states often repeat a slot, which is answered once. A `%` printed after a slot is plain text, not a multiplier.
- Skip slots named `@f1@`, `@f2.0@` etc. (live in-game counters) and runtime names (`@SpellName@`, `@SpellKeybind@`, `@Hotkey@`, `@AbilityResourceName@`, anything ending in `:Hotkey`).

- More facts about fields and part types (the first checkers asked about these):
  - Mode overrides also exist for calculations and two spell fields: `SpellCalculationsModeOverride` = {mode: {"Calculations": {name: calculation}}} replaces the calculation of the same name; `cooldownTimeModeOverride` and `AmmoRechargeTimeModeOverride` = {mode: {"value": [7 entries]}} replace `cooldownTime` / `mAmmoRechargeTime`. Only the `Kiwi` (or `{bffdf499}`) block applies.
  - Spell field names: `Cooldown` = cooldownTime, `Cost` and `BaseCost` = mana, `CastRange` = castRange, `AmmoRechargeTime` = mAmmoRechargeTime, `MaxAmmo` = mMaxAmmo.
  - A slot name ending in `.0`, `.1`, `.2` (`@ShieldDuration.1@`) names the value without the suffix; the suffix is only how many decimals the game prints. Answer under the name as written in the template (`ShieldDuration.1`).
  - On a level-up row, `typeIndex` matters only for `Effect%dAmount`; ignore it on every other row.
  - A DataValue with no `values` list is 0. A missing `mStat` is AP even when the DataValue's name suggests another stat.
  - `GameCalculationModified` = the calculation named by `mModifiedGameCalculation`, multiplied by `mMultiplier` (itself a part).
  - `ByCharLevelFormulaCalculationPart`: `values` is a table indexed by champion level (values[1] = level 1, values[18] = level 18).
  - `{ee18a47b}` with `StartDataValue` / `EndDataValue`: a level 1 to level 18 interpolation between two DataValues. `mScaleByStatProgressionMultiplier` bends the curve between levels 1 and 18 but leaves both ends as given: report the two ends.
  - `{4ce08984}`: a ByCharLevelBreakpoints part whose numbers are DataValue names: `{91d404a5}` = level-1 value, `{bbd778a2}` = initial per-level bonus, `{9823b29a}` = breakpoints, each with `level`, `{ae9b464d}` = one-time jump at that level, `{b0d8b2ac}` = per-level bonus from that level on.
  - `AbilityResourceByCoefficientCalculationPart`: coefficient times the caster's mana; `mStatFormula` applies to it as it does to a stat part (absent = maximum mana, stat `mana`; 2 = bonus mana, stat `bonus_mana`). `BuffCounterByCoefficientCalculationPart` / `BuffCounterByNamedDataValueCalculationPart`: coefficient per stack of the named buff (stat `stacks.<buff name or hash as written>`).
  - A calculation of type `{e9a3c91d}`: its value for melee champions is the sum of its parts; for ranged champions that sum is multiplied by `mRangedMultiplier`: answer {"split": [melee, ranged]}. The multiplier may be a number or a named data value (apply the Kiwi override to it first); when both halves come out equal, answer the single value, not a split.
  - Do not forget the template multiplier: `@Lifesteal*100@` with a value of 0.3 is answered as 30.
  - `StatBySubPartCalculationPart`: the stat times the value of `mSubpart`. When that sub-part changes with champion level (in any way, steps included), write the ratio as {"stat": S, "level": [coef at level 1, coef at level 18]}.
  - `@spell.Other:Name@` reads the other spell at the same rank numbers as this task's `ranks`.
  - A breakpoint without `mBonusPerLevelAtAndAfter` sets the per-level bonus to 0 from that level on (it does not keep the earlier one).
  - A `__type` shown as `{8 hex digits}` is the FNV-1a 32-bit hash of the lower-cased type name, like the field names. `{2b25a73a}` is the hash of `AbilityResourceByNamedDataValueCalculationPart` (you can hash the name to confirm): the caster's mana times the DataValue named by its `DataValue` field, with the mana rules of `AbilityResourceByCoefficientCalculationPart`.
  - `CooldownMultiplierCalculationPart` (it has no fields) is the cooldown factor from ability haste, 100 / (100 + ability haste). Every cooldown on the page is the one at 0 ability haste, so compute such a calculation at 0 ability haste (the factor is 1) and answer the number; do not write an ability_haste ratio for it.

## Output
Write `answer.json` in your folder: {task_id: {key: answer}} with one key for every other slot in `template_en` and `template_below_en` (the bare slot name: `ADRatio`, not `ADRatio*100`), and one key `levelup:<i>` for every entry of `level_up` (i = its position in the list, starting at 0). Each answer is ONE of:
- {"base": [value per rank] (or one value if equal at all ranks), "ratios": [{"stat": S, "coef": [per rank] (or one)}], "percent": true|false}
- {"level": [value at level 1, value at level 18], "ratios": [...], "percent": ...} when the flat part grows with champion level (a linear interpolation, or per-level bonuses) instead of rank; give just the two end values
- {"steps": [[level, value], ...], "ratios": [...], "percent": ...} when the flat part changes with champion level only by one-time jumps (every per-level bonus is 0) (one pair per level where the value changes, starting with level 1)
- a ratio may use {"stat": S, "level": [coef at level 1, at 18]} instead of "coef"
- {"base": [value per rank at champion level 1], "level_added": [0, what champion levels add by level 18], "ratios": [...], "percent": ...} when the flat part is a rank ladder PLUS a part that grows with champion level, and levels add the same amount at every rank (check every rank at level 18). The first number of `level_added` is always 0.
- {"split": [melee answer, ranged answer]} when melee and ranged champions get different numbers
- {"cannot": "reason"} when the flat part changes with BOTH skill rank and champion level in a way that does not add up (a rank value multiplied by a level value), or when the number is not a fixed base plus linear stat ratios (it depends on game state, a condition, crit interaction, a product of two stats, a missing field…). Never guess a number. A stat is not game state: a number times one stat from the list S below (the caster's mana included) is a ratio on that stat, not a "cannot".

If one slot name appears with two different multipliers in a template (`@X*100@` and `@X*200@`), answer the first one under the bare name. `percent` is true only for mDisplayAsPercent; still report the raw fraction there (0.25, not 25). Apply `*100` from the template, a row's `multiplier`, and the Kiwi override yourself. Stat names S: ap, bonus_ap, ad, bonus_ad, base_ad, health, bonus_health, base_health, armor, bonus_armor, magic_resist, bonus_magic_resist, move_speed, bonus_move_speed, ability_haste, bonus_attack_speed, crit_chance, crit_damage, bonus_crit_damage, base_crit_damage, lethality, life_steal, heal_shield_power, missing_health, current_health, attack_range, mana, bonus_mana, base_mana, target_<stat> for a target's stat, stacks.<buff> for a buff's stack count (coef per stack); level is never a ratio. Coefficients are per 1 point of the stat (0.75 = 75% AP); for fraction stats per 1.0.

## How to work
- Write and run your own Python in your own folder to load batch.json and do the arithmetic; do not compute long lists in your head. Look at each calculation's actual parts before coding a rule for it; when a part type or field is unclear, answer {"cannot": ...} for that slot and say why.
- Work only from batch.json. Do NOT read, search or run anything in /home/user/wasfun.lol (that includes its scripts and public/data), and do not read any other folder in the scratchpad. Do not use the network.
- Before finishing, load your answer.json and check that every task has every required key.
- Finish with a short summary: tasks done, keys answered, keys marked cannot, and any rule above you found ambiguous.
