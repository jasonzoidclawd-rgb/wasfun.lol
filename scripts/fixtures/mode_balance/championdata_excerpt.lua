-- Excerpt of Module:ChampionData/data (LoL Wiki, CC BY-SA 3.0), trimmed to
-- the fields scrape_mode_balance.py reads.
return {
  ["Cho'Gath"] = {
    ["id"]         = 31,
    ["apiname"]    = "Chogath",
    ["title"]      = "the Terror of the Void",
    ["stats"]      = {
      ["hp_base"]          = 644,
    },
    ["aram"] = {
        ["dmg_dealt"] = 1,
        ["dmg_taken"] = 1.1,
      },
  },
  ["Kled"] = {
    ["id"]         = 240,
    ["apiname"]    = "Kled",
    ["aram"] = {
        ["dmg_dealt"] = 1.05,
        ["dmg_taken"] = 1,
      },
  },
  ["Kled & Skaarl"] = {
    ["id"]         = 240,
    ["apiname"]    = "Kled",
    ["aram"] = {
        ["dmg_dealt"] = 1.05,
        ["dmg_taken"] = 1,
      },
  },
  ["Malphite"] = {
    ["id"]         = 54,
    ["apiname"]    = "Malphite",
  },
  ["Teemo"] = {
    ["id"]         = 17,
    ["apiname"]    = "Teemo",
    ["aram"] = {
        ["dmg_dealt"] = 0.95,
        ["dmg_taken"] = 1.1,
        ["ability_haste"] = -15,
      },
  },
  ["Wukong"] = {
    ["id"]         = 62,
    ["apiname"]    = "MonkeyKing",
    ["aram"] = {
        ["dmg_dealt"] = 1,
        ["dmg_taken"] = 1,
      },
  },
  ["Xayah"] = {
    ["id"]         = 498,
    ["apiname"]    = "Xayah",
    ["aram"] = {
        ["total_as"] = 1.03,
        ["dmg_dealt"] = 1.05,
        ["dmg_taken"] = 1,
      },
  },
}
