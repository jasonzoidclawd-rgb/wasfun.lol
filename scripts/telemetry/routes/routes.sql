-- wasfun.lol ARAM: Mayhem Play Route Discovery (PostgreSQL 15, single read-only query)
-- Discovers 2-4 genuinely distinct play routes per champion using counts, shares, and lifts only.
-- To run for all champions on a new patch, update target_patch and set target_champions to NULL::text[] in params.

WITH
params AS (
  SELECT
    '26.23'::text AS target_patch,
    ARRAY['gangplank', 'ezreal', 'draven']::text[] AS target_champions, -- set to NULL::text[] for all champions
    2::int AS min_finished_items_per_row,      -- minimum finished items in end-of-game inventory to show a multi-item build
    80::int AS min_champion_eligible_rows,     -- minimum >=2-item rows required on a champion to discover routes
    25::int AS min_item_rows,                  -- minimum eligible rows holding a finished item to consider it a candidate
    0.025::numeric AS min_item_share,          -- minimum share of eligible rows (2.5%) for a candidate finished item
    35::int AS min_seed_rows,                  -- minimum co-occurrence rows for a 2-item seed pair
    0.30::numeric AS min_partner_presence,     -- at least 30% of rarer-item builders must also hold the partner item
    0.80::numeric AS min_seed_pair_lift,       -- blocks mutually exclusive items from forming a seed pair
    0.30::numeric AS min_core_3rd_presence,    -- conditional presence (>=30%) to expand a 2-item seed to a 3rd core item
    0.35::numeric AS min_core_4th_presence,    -- conditional presence (>=35%) to expand a 3-item core to a 4th core item
    1.08::numeric AS min_core_expand_lift,     -- minimum lift (>=1.08) required to add a 3rd or 4th core item
    2::int AS min_matched_core_items,          -- participant row must hold >=2 items of a route's core to match that route
    0.25::numeric AS max_core_jaccard,         -- max |A cap B| / |A cup B| (<=0.25 blocks 1-item swaps on 2/3/4-item cores & subsets)
    0.35::numeric AS min_shared_staple_share,  -- any item shared between two route cores must be built in >=35% of eligible rows
    0.50::numeric AS max_existing_row_overlap, -- <=50% of candidate rows may hold >=2 non-shared core items of an earlier route
    50::int AS min_route_rows,                 -- minimum rows required for any discovered route
    0.030::numeric AS min_route_share,         -- minimum fraction (3.0%) of champion total rows required for any route
    2::int AS min_routes,                      -- minimum routes per champion (if <2 survive, report as a gap)
    4::int AS max_routes,                      -- maximum routes per champion
    25::int AS min_augment_rows,               -- minimum rows on champion to evaluate which route an augment leads to
    10::int AS min_key_augment_route_rows,     -- minimum count on route to appear in route key_augments
    1.25::numeric AS min_key_augment_lift,     -- minimum lift on route to appear in route key_augments
    8::int AS max_key_augments,                -- maximum key_augments emitted per route to keep JSON compact
    10::int AS min_routing_route_rows,         -- minimum count on winning route to assign an augment to that route
    5::int AS min_runner_up_route_rows,        -- minimum count on another route to count as a competing runner-up route
    1.18::numeric AS min_routing_lift,         -- minimum lift over champion baseline to assign an augment to a route
    1.15::numeric AS min_routing_lift_ratio    -- winning route lift must be >=1.15x runner-up route lift (else null gap)
),
catalog_items(item_id, item_name, is_finished) AS (
  VALUES
    ('1001', 'Boots', false),
    ('1004', 'Faerie Charm', false),
    ('1006', 'Rejuvenation Bead', false),
    ('1011', 'Giant''s Belt', false),
    ('1018', 'Cloak of Agility', false),
    ('1026', 'Blasting Wand', false),
    ('1027', 'Sapphire Crystal', false),
    ('1028', 'Ruby Crystal', false),
    ('1029', 'Cloth Armor', false),
    ('1031', 'Chain Vest', false),
    ('1033', 'Null-Magic Mantle', false),
    ('1036', 'Long Sword', false),
    ('1037', 'Pickaxe', false),
    ('1038', 'B. F. Sword', false),
    ('1040', 'Obsidian Edge', false),
    ('1042', 'Dagger', false),
    ('1043', 'Recurve Bow', false),
    ('1052', 'Amplifying Tome', false),
    ('1053', 'Vampiric Scepter', false),
    ('1054', 'Doran''s Shield', false),
    ('1055', 'Doran''s Blade', false),
    ('1056', 'Doran''s Ring', false),
    ('1057', 'Negatron Cloak', false),
    ('1058', 'Needlessly Large Rod', false),
    ('1082', 'Dark Seal', false),
    ('1083', 'Cull', false),
    ('1086', 'Doran''s Bow', false),
    ('1101', 'Scorchclaw Pup', false),
    ('1102', 'Gustwalker Hatchling', false),
    ('1103', 'Mosstomper Seedling', false),
    ('1105', 'Mosstomper Seedling', false),
    ('1106', 'Gustwalker Hatchling', false),
    ('1107', 'Scorchclaw Pup', false),
    ('1120', 'Doran''s Helm', false),
    ('2003', 'Health Potion', false),
    ('2019', 'Steel Sigil', false),
    ('2020', 'The Brutalizer', false),
    ('2021', 'Tunneler', false),
    ('2022', 'Glowing Mote', false),
    ('2031', 'Refillable Potion', false),
    ('2049', 'Guardian''s Amulet', false),
    ('2050', 'Guardian''s Shroud', false),
    ('2051', 'Guardian''s Horn', false),
    ('2055', 'Control Ward', false),
    ('2065', 'Shurelya''s Battlesong', true),
    ('2138', 'Elixir of Iron', false),
    ('2139', 'Elixir of Sorcery', false),
    ('2140', 'Elixir of Wrath', false),
    ('2141', 'Cappa Juice', false),
    ('2142', 'Juice of Power', false),
    ('2143', 'Juice of Vitality', false),
    ('2144', 'Juice of Haste', false),
    ('2147', 'Augment Level', false),
    ('2161', 'Bandle Juice of Power', false),
    ('2162', 'Bandle Juice of Vitality', false),
    ('2163', 'Bandle Juice of Haste', false),
    ('2420', 'Seeker''s Armguard', false),
    ('2421', 'Shattered Armguard', false),
    ('2501', 'Overlord''s Bloodmail', true),
    ('2502', 'Unending Despair', true),
    ('2503', 'Blackfire Torch', true),
    ('2504', 'Kaenic Rookern', true),
    ('2508', 'Fated Ashes', false),
    ('2510', 'Dusk and Dawn', true),
    ('2512', 'Fiendhunter Bolts', true),
    ('2517', 'Endless Hunger', true),
    ('2520', 'Bastionbreaker', true),
    ('2522', 'Actualizer', true),
    ('2523', 'Hexoptics C44', true),
    ('2524', 'Bandlepipes', true),
    ('2525', 'Protoplasm Harness', true),
    ('2526', 'Whispering Circlet', true),
    ('3003', 'Archangel''s Staff', true),
    ('3004', 'Manamune', true),
    ('3005', 'Ghostcrawlers', false),
    ('3006', 'Berserker''s Greaves', false),
    ('3008', 'Gluttonous Greaves', false),
    ('3009', 'Boots of Swiftness', false),
    ('3020', 'Sorcerer''s Shoes', false),
    ('3024', 'Glacial Buckler', false),
    ('3026', 'Guardian Angel', true),
    ('3031', 'Infinity Edge', true),
    ('3032', 'Yun Tal Wildarrows', true),
    ('3033', 'Mortal Reminder', true),
    ('3035', 'Last Whisper', false),
    ('3036', 'Lord Dominik''s Regards', true),
    ('3039', 'Atma''s Reckoning', true),
    ('3041', 'Mejai''s Soulstealer', true),
    ('3044', 'Phage', false),
    ('3046', 'Phantom Dancer', true),
    ('3047', 'Plated Steelcaps', false),
    ('3050', 'Zeke''s Convergence', true),
    ('3051', 'Hearthbound Axe', false),
    ('3053', 'Sterak''s Gage', true),
    ('3057', 'Sheen', false),
    ('3065', 'Spirit Visage', true),
    ('3066', 'Winged Moonplate', false),
    ('3067', 'Kindlegem', false),
    ('3068', 'Sunfire Aegis', true),
    ('3070', 'Tear of the Goddess', false),
    ('3071', 'Black Cleaver', true),
    ('3072', 'Bloodthirster', true),
    ('3073', 'Experimental Hexplate', true),
    ('3074', 'Ravenous Hydra', true),
    ('3075', 'Thornmail', true),
    ('3076', 'Bramble Vest', false),
    ('3077', 'Tiamat', false),
    ('3078', 'Trinity Force', true),
    ('3082', 'Warden''s Mail', false),
    ('3083', 'Warmog''s Armor', true),
    ('3084', 'Heartsteel', true),
    ('3085', 'Runaan''s Hurricane', true),
    ('3086', 'Zeal', false),
    ('3087', 'Statikk Shiv', true),
    ('3089', 'Rabadon''s Deathcap', true),
    ('3091', 'Wit''s End', true),
    ('3094', 'Rapid Firecannon', true),
    ('3095', 'Stormrazor', true),
    ('3100', 'Lich Bane', true),
    ('3102', 'Banshee''s Veil', true),
    ('3105', 'Aegis of the Legion', false),
    ('3107', 'Redemption', true),
    ('3108', 'Fiendish Codex', false),
    ('3109', 'Knight''s Vow', true),
    ('3110', 'Frozen Heart', true),
    ('3111', 'Mercury''s Treads', false),
    ('3112', 'Guardian''s Orb', false),
    ('3113', 'Aether Wisp', false),
    ('3114', 'Forbidden Idol', false),
    ('3115', 'Nashor''s Tooth', true),
    ('3116', 'Rylai''s Crystal Scepter', true),
    ('3118', 'Malignance', true),
    ('3119', 'Winter''s Approach', true),
    ('3123', 'Executioner''s Calling', false),
    ('3124', 'Guinsoo''s Rageblade', true),
    ('3128', 'Deathfire Grasp', true),
    ('3131', 'Sword of the Divine', true),
    ('3133', 'Caulfield''s Warhammer', false),
    ('3134', 'Serrated Dirk', false),
    ('3135', 'Void Staff', true),
    ('3137', 'Cryptbloom', true),
    ('3139', 'Mercurial Scimitar', true),
    ('3140', 'Quicksilver Sash', false),
    ('3142', 'Youmuu''s Ghostblade', true),
    ('3143', 'Randuin''s Omen', true),
    ('3144', 'Scout''s Slingshot', false),
    ('3145', 'Hextech Alternator', false),
    ('3146', 'Hextech Gunblade', true),
    ('3147', 'Haunting Guise', false),
    ('3152', 'Hextech Rocketbelt', true),
    ('3153', 'Blade of The Ruined King', true),
    ('3155', 'Hexdrinker', false),
    ('3156', 'Maw of Malmortius', true),
    ('3157', 'Zhonya''s Hourglass', true),
    ('3158', 'Ionian Boots of Lucidity', false),
    ('3161', 'Spear of Shojin', true),
    ('3165', 'Morellonomicon', true),
    ('3168', 'Immortal Path', false),
    ('3170', 'Swiftmarch', false),
    ('3171', 'Crimson Lucidity', false),
    ('3172', 'Gunmetal Greaves', false),
    ('3173', 'Chainlaced Crushers', false),
    ('3174', 'Armored Advance', false),
    ('3175', 'Spellslinger''s Shoes', false),
    ('3177', 'Guardian''s Blade', false),
    ('3179', 'Umbral Glaive', true),
    ('3181', 'Hullbreaker', true),
    ('3184', 'Guardian''s Hammer', false),
    ('3190', 'Locket of the Iron Solari', true),
    ('3211', 'Spectre''s Cowl', false),
    ('3222', 'Mikael''s Blessing', true),
    ('3302', 'Terminus', true),
    ('3430', 'Rite Of Ruin', true),
    ('3504', 'Ardent Censer', true),
    ('3508', 'Essence Reaver', true),
    ('3742', 'Dead Man''s Plate', true),
    ('3748', 'Titanic Hydra', true),
    ('3801', 'Crystalline Bracer', false),
    ('3802', 'Lost Chapter', false),
    ('3803', 'Catalyst of Aeons', false),
    ('3814', 'Edge of Night', true),
    ('3865', 'World Atlas', false),
    ('3869', 'Celestial Opposition', false),
    ('3870', 'Dream Maker', false),
    ('3871', 'Zaz''Zak''s Realmspike', false),
    ('3876', 'Solstice Sleigh', false),
    ('3877', 'Bloodsong', false),
    ('3916', 'Oblivion Orb', false),
    ('4003', 'Lifeline', false),
    ('4004', 'Spectral Cutlass', true),
    ('4005', 'Imperial Mandate', true),
    ('4010', 'Bloodletter''s Curse', true),
    ('4011', 'Sword of Blossoming Dawn', true),
    ('4012', 'Sin Eater', true),
    ('4013', 'Lightning Braid', true),
    ('4015', 'Perplexity', true),
    ('4016', 'Wordless Promise', true),
    ('4017', 'Hellfire Hatchet', true),
    ('4401', 'Force of Nature', true),
    ('4402', 'Innervating Locket', true),
    ('4403', 'The Golden Spatula', true),
    ('4628', 'Horizon Focus', true),
    ('4629', 'Cosmic Drive', true),
    ('4630', 'Blighting Jewel', false),
    ('4632', 'Verdant Barrier', false),
    ('4633', 'Riftmaker', true),
    ('4638', 'Watchful Wardstone', false),
    ('4642', 'Bandleglass Mirror', false),
    ('4643', 'Vigilant Wardstone', true),
    ('4645', 'Shadowflame', true),
    ('4646', 'Stormsurge', true),
    ('6032', 'Stat Bonus', false),
    ('6333', 'Death''s Dance', true),
    ('6609', 'Chempunk Chainsword', true),
    ('6610', 'Sundered Sky', true),
    ('6616', 'Staff of Flowing Water', true),
    ('6617', 'Moonstone Renewer', true),
    ('6620', 'Echoes of Helia', true),
    ('6621', 'Dawncore', true),
    ('6631', 'Stridebreaker', true),
    ('6653', 'Liandry''s Torment', true),
    ('6655', 'Luden''s Echo', true),
    ('6657', 'Rod of Ages', true),
    ('6660', 'Bami''s Cinder', false),
    ('6662', 'Iceborn Gauntlet', true),
    ('6664', 'Hollow Radiance', true),
    ('6665', 'Jak''Sho, The Protean', true),
    ('6670', 'Noonquiver', false),
    ('6672', 'Kraken Slayer', true),
    ('6673', 'Immortal Shieldbow', true),
    ('6675', 'Navori Flickerblade', true),
    ('6676', 'The Collector', true),
    ('6690', 'Rectrix', false),
    ('6692', 'Eclipse', true),
    ('6694', 'Serylda''s Grudge', true),
    ('6695', 'Serpent''s Fang', true),
    ('6696', 'Axiom Arc', true),
    ('6697', 'Hubris', true),
    ('6698', 'Profane Hydra', true),
    ('6699', 'Voltaic Cyclosword', true),
    ('8010', 'Bloodletter''s Curse', true),
    ('8020', 'Abyssal Mask', true),
    ('123430', 'Rite of Ruin', true),
    ('124011', 'Sword of Blossoming Dawn', true),
    ('126697', 'Hubris', true),
    ('220000', 'Stat Bonus', false),
    ('220001', 'Legendary Fighter Item', false),
    ('220002', 'Legendary Marksman Item', false),
    ('220003', 'Legendary Assassin Item', false),
    ('220004', 'Legendary Mage Item', false),
    ('220005', 'Legendary Tank Item', false),
    ('220006', 'Legendary Support Item', false),
    ('220007', 'Prismatic Item', false),
    ('221038', 'B. F. Sword', false),
    ('222051', 'Guardian''s Horn', false),
    ('222065', 'Shurelya''s Battlesong', true),
    ('222141', 'Cappa Juice', false),
    ('222502', 'Unending Despair', true),
    ('222503', 'Blackfire Torch', true),
    ('222504', 'Kaenic Rookern', true),
    ('222510', 'Dusk and Dawn', true),
    ('222512', 'Fiendhunter Bolts', true),
    ('222517', 'Endless Hunger', true),
    ('222522', 'Actualizer', true),
    ('222523', 'Hexoptics C44', true),
    ('222524', 'Bandlepipes', true),
    ('222525', 'Protoplasm Harness', true),
    ('222526', 'Whispering Circlet', true),
    ('223002', 'Trailblazer', true),
    ('223003', 'Archangel''s Staff', true),
    ('223004', 'Manamune', true),
    ('223005', 'Ghostcrawlers', false),
    ('223006', 'Berserker''s Greaves', false),
    ('223008', 'Gluttonous Greaves', false),
    ('223009', 'Boots of Swiftness', false),
    ('223020', 'Sorcerer''s Shoes', false),
    ('223026', 'Guardian Angel', true),
    ('223031', 'Infinity Edge', true),
    ('223032', 'Yun Tal Wildarrows', true),
    ('223033', 'Mortal Reminder', true),
    ('223036', 'Lord Dominik''s Regards', true),
    ('223039', 'Atma''s Reckoning', true),
    ('223046', 'Phantom Dancer', true),
    ('223047', 'Plated Steelcaps', false),
    ('223050', 'Zeke''s Convergence', true),
    ('223053', 'Sterak''s Gage', true),
    ('223065', 'Spirit Visage', true),
    ('223068', 'Sunfire Aegis', true),
    ('223069', 'Void Immolation', true),
    ('223071', 'Black Cleaver', true),
    ('223072', 'Bloodthirster', true),
    ('223073', 'Experimental Hexplate', true),
    ('223074', 'Ravenous Hydra', true),
    ('223075', 'Thornmail', true),
    ('223078', 'Trinity Force', true),
    ('223084', 'Heartsteel', true),
    ('223085', 'Runaan''s Hurricane', true),
    ('223087', 'Statikk Shiv', true),
    ('223089', 'Rabadon''s Deathcap', true),
    ('223091', 'Wit''s End', true),
    ('223094', 'Rapid Firecannon', true),
    ('223095', 'Stormrazor', true),
    ('223100', 'Lich Bane', true),
    ('223102', 'Banshee''s Veil', true),
    ('223107', 'Redemption', true),
    ('223109', 'Knight''s Vow', true),
    ('223110', 'Frozen Heart', true),
    ('223111', 'Mercury''s Treads', false),
    ('223112', 'Guardian''s Orb', false),
    ('223115', 'Nashor''s Tooth', true),
    ('223116', 'Rylai''s Crystal Scepter', true),
    ('223118', 'Malignance', true),
    ('223119', 'Winter''s Approach', true),
    ('223124', 'Guinsoo''s Rageblade', true),
    ('223135', 'Void Staff', true),
    ('223137', 'Cryptbloom', true),
    ('223139', 'Mercurial Scimitar', true),
    ('223142', 'Youmuu''s Ghostblade', true),
    ('223143', 'Randuin''s Omen', true),
    ('223146', 'Hextech Gunblade', true),
    ('223152', 'Hextech Rocketbelt', true),
    ('223153', 'Blade of The Ruined King', true),
    ('223156', 'Maw of Malmortius', true),
    ('223157', 'Zhonya''s Hourglass', true),
    ('223158', 'Ionian Boots of Lucidity', false),
    ('223161', 'Spear of Shojin', true),
    ('223165', 'Morellonomicon', true),
    ('223172', 'Zephyr', true),
    ('223177', 'Guardian''s Blade', false),
    ('223181', 'Hullbreaker', true),
    ('223184', 'Guardian''s Hammer', false),
    ('223185', 'Guardian''s Dirk', false),
    ('223190', 'Locket of the Iron Solari', true),
    ('223222', 'Mikael''s Blessing', true),
    ('223302', 'Terminus', true),
    ('223504', 'Ardent Censer', true),
    ('223508', 'Essence Reaver', true),
    ('223742', 'Dead Man''s Plate', true),
    ('223748', 'Titanic Hydra', true),
    ('223814', 'Edge of Night', true),
    ('224004', 'Spectral Cutlass', true),
    ('224005', 'Imperial Mandate', true),
    ('224401', 'Force of Nature', true),
    ('224403', 'The Golden Spatula', true),
    ('224628', 'Horizon Focus', true),
    ('224629', 'Cosmic Drive', true),
    ('224633', 'Riftmaker', true),
    ('224645', 'Shadowflame', true),
    ('224646', 'Stormsurge', true),
    ('226333', 'Death''s Dance', true),
    ('226609', 'Chempunk Chainsword', true),
    ('226610', 'Sundered Sky', true),
    ('226616', 'Staff of Flowing Water', true),
    ('226617', 'Moonstone Renewer', true),
    ('226620', 'Echoes of Helia', true),
    ('226621', 'Dawncore', true),
    ('226630', 'Goredrinker', true),
    ('226631', 'Stridebreaker', true),
    ('226653', 'Liandry''s Anguish', true),
    ('226655', 'Luden''s Echo', true),
    ('226657', 'Rod of Ages', true),
    ('226662', 'Iceborn Gauntlet', true),
    ('226664', 'Hollow Radiance', true),
    ('226665', 'Jak''Sho, The Protean', true),
    ('226668', 'Ultra Hydra', true),
    ('226672', 'Kraken Slayer', true),
    ('226673', 'Immortal Shieldbow', true),
    ('226675', 'Navori Flickerblades', true),
    ('226676', 'The Collector', true),
    ('226692', 'Eclipse', true),
    ('226693', 'Prowler''s Claw', true),
    ('226694', 'Serylda''s Grudge', true),
    ('226695', 'Serpent''s Fang', true),
    ('226696', 'Axiom Arc', true),
    ('226697', 'Hubris', true),
    ('226698', 'Profane Hydra', true),
    ('226699', 'Voltaic Cyclosword', true),
    ('226701', 'Opportunity', true),
    ('228001', 'Anathema''s Chains', true),
    ('228002', 'Wooglet''s Witchcap', true),
    ('228009', 'Multitool', false),
    ('228020', 'Abyssal Mask', true),
    ('322065', 'Shurelya''s Battlesong', true),
    ('322526', 'Whispering Circlet', true),
    ('323003', 'Archangel''s Staff', true),
    ('323004', 'Manamune', true),
    ('323050', 'Zeke''s Convergence', true),
    ('323070', 'Tear of the Goddess', false),
    ('323075', 'Thornmail', true),
    ('323107', 'Redemption', true),
    ('323109', 'Knight''s Vow', true),
    ('323110', 'Frozen Heart', true),
    ('323119', 'Winter''s Approach', true),
    ('323190', 'Locket of the Iron Solari', true),
    ('323222', 'Mikael''s Blessing', true),
    ('323504', 'Ardent Censer', true),
    ('324005', 'Imperial Mandate', true),
    ('326616', 'Staff of Flowing Water', true),
    ('326617', 'Moonstone Renewer', true),
    ('326620', 'Echoes of Helia', true),
    ('326621', 'Dawncore', true),
    ('326657', 'Rod of Ages', true),
    ('328020', 'Abyssal Mask', true),
    ('443054', 'Darksteel Talons', true),
    ('443055', 'Fulmination', true),
    ('443056', 'Demon King''s Crown', true),
    ('443058', 'Shield of Molten Stone', true),
    ('443059', 'Cloak of Starry Night', true),
    ('443060', 'Sword of the Divine', true),
    ('443061', 'Force Of Entropy', true),
    ('443062', 'Sanguine Gift', true),
    ('443063', 'Eleisa''s Miracle', true),
    ('443064', 'Talisman Of Ascension', true),
    ('443069', 'Hamstringer', true),
    ('443079', 'Turbo Chemtank', true),
    ('443081', 'Hexbolt Companion', true),
    ('443083', 'Warmog''s Armor', true),
    ('443090', 'Reaper''s Toll', true),
    ('443193', 'Gargoyle Stoneplate', true),
    ('444636', 'Night Harvester', true),
    ('444637', 'Demonic Embrace', true),
    ('444644', 'Crown of the Shattered Queen', true),
    ('446632', 'Divine Sunderer', true),
    ('446656', 'Everfrost', true),
    ('446667', 'Radiant Virtue', true),
    ('446671', 'Galeforce', true),
    ('446691', 'Duskblade of Draktharr', true),
    ('446693', 'Prowler''s Claw', false),
    ('447100', 'Mirage Blade', true),
    ('447101', 'Gambler''s Blade', true),
    ('447102', 'Reality Fracture', true),
    ('447103', 'Hemomancer''s Helm', true),
    ('447104', 'Innervating Locket', true),
    ('447105', 'Empyrean Promise', true),
    ('447106', 'Dragonheart', true),
    ('447107', 'Decapitator', true),
    ('447108', 'Runecarver', true),
    ('447109', 'Cruelty', true),
    ('447110', 'Moonflair Spellblade', true),
    ('447111', 'Overlord''s Bloodmail', true),
    ('447112', 'Flesheater', true),
    ('447113', 'Detonation Orb', true),
    ('447114', 'Reverberation', true),
    ('447115', 'Regicide', true),
    ('447116', 'Kinkou Jitte', true),
    ('447118', 'Pyromancer''s Cloak', true),
    ('447119', 'Lightning Rod', true),
    ('447120', 'Diamond-Tipped Spear', true),
    ('447121', 'Twilight''s Edge', true),
    ('447122', 'Black Hole Gauntlet', true),
    ('447123', 'Puppeteer', true),
    ('663039', 'Atma''s Reckoning', true),
    ('663056', 'Demon King''s Crown', true),
    ('663058', 'Shield of Molten Stone', true),
    ('663059', 'Cloak of Starry Night', true),
    ('663060', 'Sword of the Divine', true),
    ('663064', 'Veigar''s Talisman of Ascension', false),
    ('663146', 'Hextech Gunblade', true),
    ('663172', 'Zephyr', true),
    ('663193', 'Gargoyle Stoneplate', true),
    ('664011', 'Sword of Blossoming Dawn', true),
    ('664644', 'Crown of the Shattered Queen', true),
    ('667101', 'Gambler''s Blade', true),
    ('667109', 'Cruelty', true),
    ('667112', 'Flesheater', true),
    ('667666', 'The Collector', true),
    ('771001', 'Boots of Speed', false),
    ('771004', 'Faerie Charm', false),
    ('771006', 'Rejuvenation Bead', false),
    ('771011', 'Giant''s Belt', false),
    ('771018', 'Cloak of Agility', false),
    ('771026', 'Blasting Wand', false),
    ('771027', 'Sapphire Crystal', false),
    ('771028', 'Ruby Crystal', false),
    ('771029', 'Cloth Armor', false),
    ('771031', 'Chain Vest', false),
    ('771033', 'Null-Magic Mantle', false),
    ('771036', 'Long Sword', false),
    ('771037', 'Pickaxe', false),
    ('771038', 'B. F. Sword', false),
    ('771039', 'Hunter''s Machete', false),
    ('771042', 'Dagger', false),
    ('771043', 'Recurve Bow', false),
    ('771051', 'Brawler''s Gloves', false),
    ('771052', 'Amplifying Tome', false),
    ('771053', 'Vampiric Scepter', false),
    ('771054', 'Doran''s Shield', false),
    ('771055', 'Doran''s Blade', false),
    ('771056', 'Doran''s Ring', false),
    ('771057', 'Negatron Cloak', false),
    ('771058', 'Needlessly Large Rod', false),
    ('771080', 'Spirit Stone', false),
    ('772003', 'Health Potion', false),
    ('772004', 'Mana Potion', false),
    ('772037', 'Elixir of Fortitude', false),
    ('772038', 'Elixir of Agility', false),
    ('772039', 'Elixir of Brilliance', false),
    ('772041', 'Crystalline Flask', false),
    ('772042', 'Oracle''s Elixir', false),
    ('772043', 'Vision Ward', false),
    ('772044', 'Sight Ward', false),
    ('772045', 'Ruby Sightstone', false),
    ('772049', 'Sightstone', false),
    ('773001', 'Abyssal Scepter', true),
    ('773003', 'Archangel''s Staff', true),
    ('773004', 'Manamune', true),
    ('773005', 'Atma''s Impaler', true),
    ('773006', 'Berserker''s Greaves', false),
    ('773009', 'Boots of Swiftness', false),
    ('773010', 'Catalyst the Protector', false),
    ('773020', 'Sorcerer''s Shoes', false),
    ('773022', 'Frozen Mallet', true),
    ('773023', 'Twin Shadows', false),
    ('773024', 'Glacial Shroud', false),
    ('773025', 'Iceborn Gauntlet', true),
    ('773026', 'Guardian Angel', true),
    ('773027', 'Rod of Ages', true),
    ('773028', 'Chalice of Harmony', false),
    ('773031', 'Infinity Edge', true),
    ('773035', 'Last Whisper', false),
    ('773037', 'Mana Manipulator', false),
    ('773041', 'Mejai''s Soulstealer', true),
    ('773044', 'Phage', false),
    ('773046', 'Phantom Dancer', true),
    ('773047', 'Ninja Tabi', false),
    ('773050', 'Stark''s Fervor', true),
    ('773052', 'Emblem of Valor', false),
    ('773056', 'Ohmwrecker', true),
    ('773057', 'Sheen', false),
    ('773060', 'Banner of Command', true),
    ('773063', 'Soul Shroud', false),
    ('773064', 'Force of Nature', true),
    ('773065', 'Spirit Visage', true),
    ('773067', 'Kindlegem', false),
    ('773068', 'Sunfire Cape', true),
    ('773069', 'Shurelya''s Reverie', false),
    ('773070', 'Tear of the Goddess', false),
    ('773071', 'The Black Cleaver', true),
    ('773072', 'The Bloodthirster', true),
    ('773073', 'Stack of Sunfire Capes', true),
    ('773074', 'Ravenous Hydra', true),
    ('773075', 'Thornmail', true),
    ('773077', 'Tiamat', false),
    ('773078', 'Trinity Force', true),
    ('773082', 'Warden''s Mail', false),
    ('773083', 'Warmog''s Armor', true),
    ('773084', 'Innervating Locket', false),
    ('773085', 'Runaan''s Hurricane', true),
    ('773086', 'Zeal', false),
    ('773087', 'Statikk Shiv', true),
    ('773089', 'Rabadon''s Deathcap', true),
    ('773091', 'Wit''s End', true),
    ('773092', 'Shard of True Ice', false),
    ('773093', 'Avarice Blade', false),
    ('773096', 'Philosopher''s Stone', false),
    ('773098', 'Lucky Pick', false),
    ('773100', 'Lich Bane', true),
    ('773101', 'Stinger', false),
    ('773102', 'Banshee''s Veil', true),
    ('773105', 'Aegis of the Legion', false),
    ('773106', 'Madred''s Razors', false),
    ('773107', 'Runic Bulwark', true),
    ('773108', 'Fiendish Codex', false),
    ('773109', 'Madred''s Bloodrazor', true),
    ('773110', 'Frozen Heart', true),
    ('773111', 'Mercury''s Treads', false),
    ('773114', 'Malady', false),
    ('773115', 'Nashor''s Tooth', true),
    ('773116', 'Rylai''s Crystal Scepter', true),
    ('773117', 'Boots of Mobility', false),
    ('773123', 'Executioner''s Calling', false),
    ('773124', 'Guinsoo''s Rageblade', true),
    ('773128', 'Deathfire Grasp', true),
    ('773131', 'Sword of the Divine', false),
    ('773132', 'Heart of Gold', false),
    ('773134', 'The Brutalizer', false),
    ('773135', 'Void Staff', true),
    ('773136', 'Haunting Guise', false),
    ('773138', 'Leviathan', false),
    ('773139', 'Mercurial Scimitar', true),
    ('773140', 'Quicksilver Sash', false),
    ('773141', 'Sword of the Occult', false),
    ('773142', 'Youmuu''s Ghostblade', true),
    ('773143', 'Randuin''s Omen', true),
    ('773144', 'Bilgewater Cutlass', false),
    ('773145', 'Hextech Revolver', false),
    ('773146', 'Hextech Gunblade', true),
    ('773151', 'Liandry''s Torment', true),
    ('773152', 'Will of the Ancients', true),
    ('773153', 'Blade of The Ruined King', true),
    ('773154', 'Wriggle''s Lantern', false),
    ('773155', 'Hexdrinker', false),
    ('773156', 'Maw of Malmortius', true),
    ('773157', 'Zhonya''s Hourglass', true),
    ('773158', 'Ionian Boots of Lucidity', false),
    ('773161', 'Moonflair Spellblade', true),
    ('773162', 'Cloak and Dagger', false),
    ('773165', 'Morellonomicon', true),
    ('773172', 'Zephyr', true),
    ('773173', 'Eleisa''s Miracle', false),
    ('773174', 'Shushei''s Mana Jug', true),
    ('773178', 'Ionic Spark', false),
    ('773190', 'Locket of the Iron Solari', true),
    ('773191', 'Seeker''s Armguard', false),
    ('773206', 'Spirit of the Spectral Wraith', false),
    ('773207', 'Spirit of the Ancient Golem', false),
    ('773209', 'Spirit of the Elder Lizard', false),
    ('773211', 'Spectre''s Cowl', false),
    ('773222', 'Mikael''s Crucible', true),
    ('773504', 'Ardent Censer', true),
    ('773512', 'Zz''Rot Portal', true),
    ('773513', 'Prototype Hex Core', false),
    ('773514', 'Hex Core mk-1', false),
    ('773515', 'Hex Core mk-2', false),
    ('773516', 'Perfect Hex Core', true),
    ('773521', 'Health Potion', false),
    ('994403', 'Golden Spatula', true)
),
catalog_augments(augment_slug) AS (
  VALUES
    ('adamant'),
    ('adapt'),
    ('adaptive-ward'),
    ('all-for-you'),
    ('apex-inventor'),
    ('arcane-axiom'),
    ('archmage'),
    ('armored-impact'),
    ('back-to-basics'),
    ('bees'),
    ('big-brain'),
    ('big-shot'),
    ('biggest-snowball-ever'),
    ('blade-waltz'),
    ('blue-barrier'),
    ('blunt-force'),
    ('bonk'),
    ('bounce-of-the-poro-king'),
    ('bouncing-bees'),
    ('brass-blast'),
    ('bread-and-butter'),
    ('bread-and-cheese'),
    ('bread-and-jam'),
    ('buff-buddies'),
    ('cant-touch-this'),
    ('celestial-body'),
    ('cerberus'),
    ('chain-reaction'),
    ('cheating'),
    ('circle-of-death'),
    ('clown-college'),
    ('combusting-interest'),
    ('courage-of-the-colossus'),
    ('crack-open-that-egg'),
    ('crimson-cobalt'),
    ('crit-n-cast'),
    ('critical-healing'),
    ('critical-missile'),
    ('critical-rhythm'),
    ('cruelty'),
    ('dashing'),
    ('dawnbringers-resolve'),
    ('deft'),
    ('demons-dance'),
    ('devil-on-your-shoulder'),
    ('dimension-shift'),
    ('dive-bomber'),
    ('divine-intervention'),
    ('do-or-die'),
    ('donation'),
    ('dont-blink'),
    ('dont-change-the-channel'),
    ('dont-stop-cleavin'),
    ('dorans-biggest-fan'),
    ('double-defense'),
    ('double-strike'),
    ('double-tap'),
    ('double-time'),
    ('draw-your-sword'),
    ('drink-up'),
    ('dropbear'),
    ('dropkick'),
    ('droppybara'),
    ('dual-wield'),
    ('dust-to-diamonds'),
    ('earthwake'),
    ('echo-cast'),
    ('empowered-by-the-faithful'),
    ('empyrean-promise'),
    ('en-passant'),
    ('enchanting-butterflies'),
    ('endless-decimation'),
    ('erosion'),
    ('escapade'),
    ('escape-plan'),
    ('ethereal-weapon'),
    ('eureka'),
    ('executioner'),
    ('fan-the-hammer'),
    ('feel-the-burn'),
    ('fey-magic'),
    ('final-city-transit'),
    ('final-form'),
    ('firebrand'),
    ('firefox'),
    ('first-aid-kit'),
    ('flash-2'),
    ('flashbang'),
    ('flashy'),
    ('flow-of-spirit'),
    ('forged-by-the-master'),
    ('fortified'),
    ('from-beginning-to-end'),
    ('from-downtown'),
    ('frost-wraith'),
    ('fruitify'),
    ('fully-automated'),
    ('gash'),
    ('get-excited'),
    ('get-jinxed'),
    ('giant-slayer'),
    ('gift-of-the-drowned'),
    ('glass-cannon'),
    ('goldrend'),
    ('goliath'),
    ('goredrink'),
    ('grandmas-chili-oil'),
    ('group-hug'),
    ('growth-spurt'),
    ('guilty-pleasure'),
    ('hand-of-baron'),
    ('hands-off-the-talent'),
    ('haste-makes-waste'),
    ('hat-on-a-hat'),
    ('heads-up-cupcake'),
    ('heavy-hitter'),
    ('heavy-is-the-crown'),
    ('hellbent'),
    ('hextech-soul'),
    ('hide-on-bush'),
    ('high-roller'),
    ('holy-fire'),
    ('holy-snowball'),
    ('homeguard'),
    ('ice-cold'),
    ('im-a-baby-kitty-where-is-mama'),
    ('impassable'),
    ('infernal-conduit'),
    ('infernal-soul'),
    ('infinite-recursion'),
    ('its-critical'),
    ('its-go-time'),
    ('its-killing-time'),
    ('jeweled-bracelet'),
    ('jeweled-gauntlet'),
    ('juiced'),
    ('keystone-conjurer'),
    ('kill-secured'),
    ('king-me'),
    ('laser-heal'),
    ('leg-day'),
    ('lich-brain'),
    ('light-em-up'),
    ('lightning-strikes'),
    ('lil-extra-help'),
    ('lonely-warrior'),
    ('mad-scientist'),
    ('magic-missile'),
    ('marksmage'),
    ('master-of-duality'),
    ('mercys-strike'),
    ('mighty-shield'),
    ('mind-to-matter'),
    ('minionmancer'),
    ('mosh-monster'),
    ('mountainsoul'),
    ('multishot'),
    ('mystic-guard'),
    ('mystic-punch'),
    ('nature-is-healing'),
    ('nightstalking'),
    ('no-mana-no-problem'),
    ('ocean-soul'),
    ('ok-boomerang'),
    ('ominous-pact'),
    ('omni-soul'),
    ('one-hit-wonder'),
    ('one-trick-pony'),
    ('orbitallaser'),
    ('our-healing'),
    ('outlaws-grit'),
    ('overextender'),
    ('overflow'),
    ('overloaded'),
    ('pandorasbox'),
    ('pat-on-the-back'),
    ('perseverance'),
    ('phenomenal-evil'),
    ('pin-cushion'),
    ('pinball'),
    ('poltergeist'),
    ('porcupine'),
    ('poro-blaster'),
    ('poro-stampede'),
    ('pressure-cooker'),
    ('prom-queen'),
    ('protein-shake'),
    ('purist-caster'),
    ('pursuit-of-haste'),
    ('pursuit-of-power'),
    ('quantum-computing'),
    ('quest-steel-your-heart'),
    ('quest-urfs-champion'),
    ('quest-wooglets-witchcap'),
    ('quickstep'),
    ('ravenous-bind'),
    ('recoil'),
    ('recursion'),
    ('red-envelopes'),
    ('reenergize'),
    ('rejuvenation'),
    ('reload'),
    ('repulsor'),
    ('restless-restoration'),
    ('rise'),
    ('rite-of-ascension'),
    ('salvation'),
    ('sap-magic'),
    ('scoped-weapons'),
    ('scopier-weapons'),
    ('scopiest-weapons'),
    ('searing-dawn'),
    ('self-destruct'),
    ('shadow-runner'),
    ('shark-bait'),
    ('shark-tempest'),
    ('shrink-engine'),
    ('shrink-ray'),
    ('siphon'),
    ('skilled-sniper'),
    ('slap-around'),
    ('slime-time'),
    ('slow-and-steady'),
    ('slow-cooker'),
    ('snap-back'),
    ('sneakerhead'),
    ('snowball-roulette'),
    ('snowball-upgrade'),
    ('snowblast'),
    ('snowday'),
    ('sonata'),
    ('sonic-boom'),
    ('soul-eater'),
    ('soul-siphon'),
    ('sound-barrier'),
    ('speed-demon'),
    ('spell-split'),
    ('spin-me-right-round'),
    ('spin-to-win'),
    ('spirit-bomb'),
    ('spiritual-purification'),
    ('squishy-slappy-grab'),
    ('stabby-stabby'),
    ('stackosaurusrex'),
    ('stats'),
    ('stats-on-stats'),
    ('stats-on-stats-on-stats'),
    ('stay-resolute'),
    ('steadfaster-presence'),
    ('still-here'),
    ('stuck-in-here-with-me'),
    ('support-main'),
    ('surge-field'),
    ('swift-and-safe'),
    ('symphony-of-war'),
    ('takeem-down-down-down'),
    ('tank-engine'),
    ('tank-it-or-leave-it'),
    ('tap-dancer'),
    ('terraind'),
    ('terror'),
    ('the-boom-and-the-bass'),
    ('the-brutalizer'),
    ('third-times-the-harm'),
    ('thread-the-needle'),
    ('tickle-monster'),
    ('time-warp-heartsteel'),
    ('titans-resolve'),
    ('tooth-fairy'),
    ('tormentor'),
    ('totentanz'),
    ('trailblazer'),
    ('transmute-chaos'),
    ('transmute-gold'),
    ('transmute-prismatic'),
    ('triggered-inferno'),
    ('tripleshot'),
    ('trueshotprodigy'),
    ('trusty-weapon'),
    ('twice-thrice'),
    ('twin-fire'),
    ('typhoon'),
    ('ult-bot'),
    ('ultimate-awakening'),
    ('ultimate-recursion'),
    ('ultimate-revolution'),
    ('ultimate-unstoppable'),
    ('ultra-hydra'),
    ('upgrade-collector'),
    ('upgrade-cutlass'),
    ('upgrade-deathfire-grasp'),
    ('upgrade-deaths-dance'),
    ('upgrade-hubris'),
    ('upgrade-immolate'),
    ('upgrade-infinity-edge'),
    ('upgrade-innervating-locket'),
    ('upgrade-mikaels-blessing'),
    ('upgrade-ravenous-hydra'),
    ('upgrade-sheen'),
    ('upgrade-stormsurge'),
    ('upgrade-sundered-sky'),
    ('upgrade-sword-of-blossoming-dawn'),
    ('upgrade-thornmail'),
    ('upgrade-zhonyas'),
    ('upgrade-zzrot-portal'),
    ('vampirism'),
    ('veil-of-warding'),
    ('virtuous-cycle'),
    ('void-dash'),
    ('void-immolation'),
    ('void-rift'),
    ('vulnerability'),
    ('warlock-juicebox'),
    ('weapon-of-destiny'),
    ('wee-woo-wee-woo'),
    ('weighted-popoffs'),
    ('wind-beneath-blade'),
    ('windspeakers-blessing'),
    ('witchful-thinking'),
    ('with-haste'),
    ('yowch-my-coins'),
    ('zealot')
),
base_participants AS (
  SELECT
    tp.champion_slug,
    ROW_NUMBER() OVER (PARTITION BY tp.champion_slug ORDER BY tp.game_hash, tp.slot, tp.team)::int AS row_num,
    tp.item_ids,
    tp.augment_slugs
  FROM telemetry_participants tp
  JOIN telemetry_matches tm
    ON tm.game_hash = tp.game_hash
  CROSS JOIN params p
  WHERE tm.patch = p.target_patch
    AND tp.champion_slug IS NOT NULL
    AND (p.target_champions IS NULL OR tp.champion_slug = ANY(p.target_champions))
),
champ_universe AS (
  SELECT DISTINCT u.champion_slug
  FROM params p
  CROSS JOIN LATERAL unnest(p.target_champions) AS u(champion_slug)
  WHERE p.target_champions IS NOT NULL
  UNION
  SELECT DISTINCT bp.champion_slug
  FROM base_participants bp
),
row_items_distinct AS (
  SELECT DISTINCT
    bp.champion_slug,
    bp.row_num,
    raw_item.item_id
  FROM base_participants bp
  CROSS JOIN LATERAL unnest(COALESCE(bp.item_ids, ARRAY[]::text[])) AS raw_item(item_id)
  WHERE raw_item.item_id IS NOT NULL
    AND raw_item.item_id <> ''
),
row_augments_distinct AS (
  SELECT DISTINCT
    bp.champion_slug,
    bp.row_num,
    raw_aug.augment_slug
  FROM base_participants bp
  CROSS JOIN LATERAL unnest(COALESCE(bp.augment_slugs, ARRAY[]::text[])) AS raw_aug(augment_slug)
  WHERE raw_aug.augment_slug IS NOT NULL
    AND raw_aug.augment_slug <> ''
    AND raw_aug.augment_slug !~ '^roster-'
),
row_finished_counts AS (
  SELECT
    ri.champion_slug,
    ri.row_num,
    COUNT(*)::int AS n_finished
  FROM row_items_distinct ri
  JOIN catalog_items ci
    ON ci.item_id = ri.item_id
   AND ci.is_finished
  GROUP BY ri.champion_slug, ri.row_num
),
participant_eligibility AS (
  SELECT
    bp.champion_slug,
    bp.row_num,
    COALESCE(rfc.n_finished, 0) AS n_finished,
    (COALESCE(rfc.n_finished, 0) >= p.min_finished_items_per_row) AS is_eligible
  FROM base_participants bp
  CROSS JOIN params p
  LEFT JOIN row_finished_counts rfc
    ON rfc.champion_slug = bp.champion_slug
   AND rfc.row_num = bp.row_num
),
champ_totals AS (
  SELECT
    cu.champion_slug,
    COUNT(pe.row_num)::int AS total_rows,
    COUNT(pe.row_num) FILTER (WHERE pe.is_eligible)::int AS eligible_rows,
    COUNT(pe.row_num) FILTER (WHERE NOT pe.is_eligible)::int AS insufficient_item_rows
  FROM champ_universe cu
  LEFT JOIN participant_eligibility pe
    ON pe.champion_slug = cu.champion_slug
  GROUP BY cu.champion_slug
),
unknown_item_counts AS (
  SELECT
    ri.champion_slug,
    ri.item_id,
    COUNT(*)::int AS item_rows
  FROM row_items_distinct ri
  LEFT JOIN catalog_items ci
    ON ci.item_id = ri.item_id
  WHERE ci.item_id IS NULL
  GROUP BY ri.champion_slug, ri.item_id
),
unknown_augment_counts AS (
  SELECT
    ra.champion_slug,
    ra.augment_slug,
    COUNT(*)::int AS aug_rows
  FROM row_augments_distinct ra
  LEFT JOIN catalog_augments ca
    ON ca.augment_slug = ra.augment_slug
  WHERE ca.augment_slug IS NULL
  GROUP BY ra.champion_slug, ra.augment_slug
),
elig_item_rows AS (
  SELECT
    ri.champion_slug,
    ri.row_num,
    ri.item_id
  FROM row_items_distinct ri
  JOIN catalog_items ci
    ON ci.item_id = ri.item_id
   AND ci.is_finished
  JOIN participant_eligibility pe
    ON pe.champion_slug = ri.champion_slug
   AND pe.row_num = ri.row_num
   AND pe.is_eligible
  JOIN champ_totals ct
    ON ct.champion_slug = ri.champion_slug
  CROSS JOIN params p
  WHERE ct.eligible_rows >= p.min_champion_eligible_rows
),
cand_items AS (
  SELECT
    eir.champion_slug,
    eir.item_id,
    COUNT(*)::int AS item_rows,
    COUNT(*)::numeric / NULLIF(ct.eligible_rows, 0) AS item_elig_share,
    ROW_NUMBER() OVER (
      PARTITION BY eir.champion_slug
      ORDER BY COUNT(*) ASC, eir.item_id ASC
    )::int AS pop_rank
  FROM elig_item_rows eir
  JOIN champ_totals ct
    ON ct.champion_slug = eir.champion_slug
  CROSS JOIN params p
  GROUP BY eir.champion_slug, eir.item_id, ct.eligible_rows, p.min_item_rows, p.min_item_share
  HAVING COUNT(*) >= p.min_item_rows
     AND (COUNT(*)::numeric / NULLIF(ct.eligible_rows, 0)) >= p.min_item_share
),
seed_pairs AS (
  SELECT
    a.champion_slug,
    ca.item_id AS item_1,
    cb.item_id AS item_2,
    COUNT(*)::int AS pair_rows
  FROM elig_item_rows a
  JOIN elig_item_rows b
    ON b.champion_slug = a.champion_slug
   AND b.row_num = a.row_num
  JOIN cand_items ca
    ON ca.champion_slug = a.champion_slug
   AND ca.item_id = a.item_id
  JOIN cand_items cb
    ON cb.champion_slug = b.champion_slug
   AND cb.item_id = b.item_id
   AND ca.pop_rank < cb.pop_rank
  JOIN champ_totals ct
    ON ct.champion_slug = a.champion_slug
  CROSS JOIN params p
  GROUP BY
    a.champion_slug,
    ca.item_id,
    cb.item_id,
    ca.item_rows,
    cb.item_rows,
    ct.eligible_rows,
    p.min_seed_rows,
    p.min_partner_presence,
    p.min_seed_pair_lift
  HAVING COUNT(*) >= p.min_seed_rows
     AND (COUNT(*)::numeric / NULLIF(ca.item_rows, 0)) >= p.min_partner_presence
     AND ((COUNT(*)::numeric * ct.eligible_rows) / NULLIF(ca.item_rows::numeric * cb.item_rows, 0)) >= p.min_seed_pair_lift
),
seed_triples_ranked AS (
  SELECT
    sp.champion_slug,
    sp.item_1,
    sp.item_2,
    ck.item_id AS item_3,
    COUNT(*)::int AS triple_rows,
    ROW_NUMBER() OVER (
      PARTITION BY sp.champion_slug, sp.item_1, sp.item_2
      ORDER BY
        COUNT(*) DESC,
        ((COUNT(*)::numeric * ct.eligible_rows) / NULLIF(sp.pair_rows::numeric * ck.item_rows, 0)) DESC,
        ck.item_id ASC
    )::int AS rn
  FROM seed_pairs sp
  JOIN elig_item_rows e1
    ON e1.champion_slug = sp.champion_slug
   AND e1.item_id = sp.item_1
  JOIN elig_item_rows e2
    ON e2.champion_slug = sp.champion_slug
   AND e2.row_num = e1.row_num
   AND e2.item_id = sp.item_2
  JOIN elig_item_rows e3
    ON e3.champion_slug = sp.champion_slug
   AND e3.row_num = e1.row_num
  JOIN cand_items ck
    ON ck.champion_slug = sp.champion_slug
   AND ck.item_id = e3.item_id
   AND ck.item_id <> sp.item_1
   AND ck.item_id <> sp.item_2
  JOIN champ_totals ct
    ON ct.champion_slug = sp.champion_slug
  CROSS JOIN params p
  GROUP BY
    sp.champion_slug,
    sp.item_1,
    sp.item_2,
    sp.pair_rows,
    ck.item_id,
    ck.item_rows,
    ct.eligible_rows,
    p.min_core_3rd_presence,
    p.min_core_expand_lift
  HAVING (COUNT(*)::numeric / NULLIF(sp.pair_rows, 0)) >= p.min_core_3rd_presence
     AND ((COUNT(*)::numeric * ct.eligible_rows) / NULLIF(sp.pair_rows::numeric * ck.item_rows, 0)) >= p.min_core_expand_lift
),
seed_triples AS (
  SELECT champion_slug, item_1, item_2, item_3, triple_rows
  FROM seed_triples_ranked
  WHERE rn = 1
),
seed_quads_ranked AS (
  SELECT
    st.champion_slug,
    st.item_1,
    st.item_2,
    st.item_3,
    cm.item_id AS item_4,
    COUNT(*)::int AS quad_rows,
    ROW_NUMBER() OVER (
      PARTITION BY st.champion_slug, st.item_1, st.item_2, st.item_3
      ORDER BY
        COUNT(*) DESC,
        ((COUNT(*)::numeric * ct.eligible_rows) / NULLIF(st.triple_rows::numeric * cm.item_rows, 0)) DESC,
        cm.item_id ASC
    )::int AS rn
  FROM seed_triples st
  JOIN elig_item_rows e1
    ON e1.champion_slug = st.champion_slug
   AND e1.item_id = st.item_1
  JOIN elig_item_rows e2
    ON e2.champion_slug = st.champion_slug
   AND e2.row_num = e1.row_num
   AND e2.item_id = st.item_2
  JOIN elig_item_rows e3
    ON e3.champion_slug = st.champion_slug
   AND e3.row_num = e1.row_num
   AND e3.item_id = st.item_3
  JOIN elig_item_rows e4
    ON e4.champion_slug = st.champion_slug
   AND e4.row_num = e1.row_num
  JOIN cand_items cm
    ON cm.champion_slug = st.champion_slug
   AND cm.item_id = e4.item_id
   AND cm.item_id <> st.item_1
   AND cm.item_id <> st.item_2
   AND cm.item_id <> st.item_3
  JOIN champ_totals ct
    ON ct.champion_slug = st.champion_slug
  CROSS JOIN params p
  GROUP BY
    st.champion_slug,
    st.item_1,
    st.item_2,
    st.item_3,
    st.triple_rows,
    cm.item_id,
    cm.item_rows,
    ct.eligible_rows,
    p.min_core_4th_presence,
    p.min_core_expand_lift
  HAVING (COUNT(*)::numeric / NULLIF(st.triple_rows, 0)) >= p.min_core_4th_presence
     AND ((COUNT(*)::numeric * ct.eligible_rows) / NULLIF(st.triple_rows::numeric * cm.item_rows, 0)) >= p.min_core_expand_lift
),
seed_quads AS (
  SELECT champion_slug, item_1, item_2, item_3, item_4, quad_rows
  FROM seed_quads_ranked
  WHERE rn = 1
),
raw_core_sets AS (
  SELECT sp.champion_slug, sorted.core_items
  FROM seed_pairs sp
  CROSS JOIN LATERAL (
    SELECT array_agg(x ORDER BY x) AS core_items
    FROM unnest(ARRAY[sp.item_1, sp.item_2]) AS x
  ) sorted
  UNION
  SELECT st.champion_slug, sorted.core_items
  FROM seed_triples st
  CROSS JOIN LATERAL (
    SELECT array_agg(x ORDER BY x) AS core_items
    FROM unnest(ARRAY[st.item_1, st.item_2, st.item_3]) AS x
  ) sorted
  UNION
  SELECT sq.champion_slug, sorted.core_items
  FROM seed_quads sq
  CROSS JOIN LATERAL (
    SELECT array_agg(x ORDER BY x) AS core_items
    FROM unnest(ARRAY[sq.item_1, sq.item_2, sq.item_3, sq.item_4]) AS x
  ) sorted
),
candidate_cores AS (
  SELECT
    rcs.champion_slug,
    ROW_NUMBER() OVER (
      PARTITION BY rcs.champion_slug
      ORDER BY cardinality(rcs.core_items) DESC, rcs.core_items ASC
    )::int AS cand_id,
    rcs.core_items,
    cardinality(rcs.core_items)::int AS core_size
  FROM raw_core_sets rcs
),
cand_core_items AS (
  SELECT
    cc.champion_slug,
    cc.cand_id,
    cc.core_size,
    u.item_id
  FROM candidate_cores cc
  CROSS JOIN LATERAL unnest(cc.core_items) AS u(item_id)
),
cand_row_matches AS (
  SELECT
    cci.champion_slug,
    cci.cand_id,
    eir.row_num,
    COUNT(*)::int AS matched_count,
    SUM(ct.eligible_rows::numeric / NULLIF(ci.item_rows, 0)) / NULLIF(cci.core_size, 0) AS specificity_score
  FROM cand_core_items cci
  JOIN elig_item_rows eir
    ON eir.champion_slug = cci.champion_slug
   AND eir.item_id = cci.item_id
  JOIN cand_items ci
    ON ci.champion_slug = cci.champion_slug
   AND ci.item_id = cci.item_id
  JOIN champ_totals ct
    ON ct.champion_slug = cci.champion_slug
  CROSS JOIN params p
  GROUP BY cci.champion_slug, cci.cand_id, cci.core_size, eir.row_num, p.min_matched_core_items
  HAVING COUNT(*) >= p.min_matched_core_items
),
valid_candidates AS (
  SELECT
    cc.champion_slug,
    cc.cand_id,
    cc.core_items,
    cc.core_size,
    COUNT(*)::int AS m_rows
  FROM candidate_cores cc
  JOIN cand_row_matches crm
    ON crm.champion_slug = cc.champion_slug
   AND crm.cand_id = cc.cand_id
  JOIN champ_totals ct
    ON ct.champion_slug = cc.champion_slug
  CROSS JOIN params p
  GROUP BY cc.champion_slug, cc.cand_id, cc.core_items, cc.core_size, ct.total_rows, p.min_route_rows, p.min_route_share
  HAVING COUNT(*) >= p.min_route_rows
     AND (COUNT(*)::numeric / NULLIF(ct.total_rows, 0)) >= p.min_route_share
),
cand_shared_items AS (
  SELECT
    i1.champion_slug,
    i1.cand_id AS cand_a,
    i2.cand_id AS cand_b,
    COUNT(*)::int AS shared_cnt,
    COUNT(*) FILTER (WHERE ci.item_elig_share < p.min_shared_staple_share)::int AS non_staple_shared_cnt
  FROM cand_core_items i1
  JOIN cand_core_items i2
    ON i2.champion_slug = i1.champion_slug
   AND i2.item_id = i1.item_id
   AND i2.cand_id <> i1.cand_id
  JOIN cand_items ci
    ON ci.champion_slug = i1.champion_slug
   AND ci.item_id = i1.item_id
  CROSS JOIN params p
  GROUP BY i1.champion_slug, i1.cand_id, i2.cand_id
),
cand_pair_compat AS (
  SELECT
    c1.champion_slug,
    c1.cand_id AS cand_a,
    c2.cand_id AS cand_b
  FROM valid_candidates c1
  JOIN valid_candidates c2
    ON c2.champion_slug = c1.champion_slug
   AND c2.cand_id <> c1.cand_id
  LEFT JOIN cand_shared_items csi
    ON csi.champion_slug = c1.champion_slug
   AND csi.cand_a = c1.cand_id
   AND csi.cand_b = c2.cand_id
  CROSS JOIN params p
  WHERE COALESCE(csi.non_staple_shared_cnt, 0) = 0
    AND (
      COALESCE(csi.shared_cnt, 0)::numeric
      / NULLIF(c1.core_size + c2.core_size - COALESCE(csi.shared_cnt, 0), 0)
    ) <= p.max_core_jaccard
),
route_pick_1 AS (
  SELECT champion_slug, 1::int AS pick_step, cand_id
  FROM (
    SELECT
      vc.champion_slug,
      vc.cand_id,
      ROW_NUMBER() OVER (
        PARTITION BY vc.champion_slug
        ORDER BY vc.m_rows DESC, vc.core_size DESC, vc.core_items ASC
      )::int AS rn
    FROM valid_candidates vc
    CROSS JOIN params p
    WHERE 1 <= p.max_routes
  ) ranked
  WHERE rn = 1
),
step2_compat AS (
  SELECT
    vc.champion_slug,
    vc.cand_id,
    vc.core_items,
    vc.core_size,
    vc.m_rows
  FROM valid_candidates vc
  JOIN route_pick_1 p1
    ON p1.champion_slug = vc.champion_slug
  JOIN cand_pair_compat cpc
    ON cpc.champion_slug = vc.champion_slug
   AND cpc.cand_a = vc.cand_id
   AND cpc.cand_b = p1.cand_id
  CROSS JOIN params p
  WHERE 2 <= p.max_routes
),
step2_overlap AS (
  SELECT
    champion_slug,
    cand_id,
    COUNT(DISTINCT row_num)::int AS strongly_prev_rows
  FROM (
    SELECT
      sc.champion_slug,
      sc.cand_id,
      crm.row_num
    FROM step2_compat sc
    JOIN cand_row_matches crm
      ON crm.champion_slug = sc.champion_slug
     AND crm.cand_id = sc.cand_id
    JOIN route_pick_1 prev
      ON prev.champion_slug = sc.champion_slug
    JOIN cand_core_items si
      ON si.champion_slug = prev.champion_slug
     AND si.cand_id = prev.cand_id
    JOIN elig_item_rows eir
      ON eir.champion_slug = crm.champion_slug
     AND eir.row_num = crm.row_num
     AND eir.item_id = si.item_id
    LEFT JOIN cand_core_items ci_self
      ON ci_self.champion_slug = sc.champion_slug
     AND ci_self.cand_id = sc.cand_id
     AND ci_self.item_id = si.item_id
    CROSS JOIN params p
    WHERE ci_self.item_id IS NULL
    GROUP BY sc.champion_slug, sc.cand_id, crm.row_num, prev.cand_id, p.min_matched_core_items
    HAVING COUNT(*) >= p.min_matched_core_items
  ) ov
  GROUP BY champion_slug, cand_id
),
route_pick_2 AS (
  SELECT champion_slug, 2::int AS pick_step, cand_id
  FROM (
    SELECT
      sc.champion_slug,
      sc.cand_id,
      ROW_NUMBER() OVER (
        PARTITION BY sc.champion_slug
        ORDER BY
          (sc.m_rows - COALESCE(so.strongly_prev_rows, 0)) DESC,
          sc.core_size DESC,
          sc.m_rows DESC,
          sc.core_items ASC
      )::int AS rn
    FROM step2_compat sc
    LEFT JOIN step2_overlap so
      ON so.champion_slug = sc.champion_slug
     AND so.cand_id = sc.cand_id
    JOIN champ_totals ct
      ON ct.champion_slug = sc.champion_slug
    CROSS JOIN params p
    WHERE (sc.m_rows - COALESCE(so.strongly_prev_rows, 0)) >= p.min_route_rows
      AND ((sc.m_rows - COALESCE(so.strongly_prev_rows, 0))::numeric / NULLIF(ct.total_rows, 0)) >= p.min_route_share
      AND (COALESCE(so.strongly_prev_rows, 0)::numeric / NULLIF(sc.m_rows, 0)) <= p.max_existing_row_overlap
  ) ranked
  WHERE rn = 1
),
prev_1_2 AS (
  SELECT champion_slug, pick_step, cand_id FROM route_pick_1
  UNION ALL
  SELECT champion_slug, pick_step, cand_id FROM route_pick_2
),
step3_compat AS (
  SELECT
    vc.champion_slug,
    vc.cand_id,
    vc.core_items,
    vc.core_size,
    vc.m_rows
  FROM valid_candidates vc
  JOIN route_pick_2 p2_exists
    ON p2_exists.champion_slug = vc.champion_slug
  JOIN prev_1_2 prev
    ON prev.champion_slug = vc.champion_slug
  JOIN cand_pair_compat cpc
    ON cpc.champion_slug = vc.champion_slug
   AND cpc.cand_a = vc.cand_id
   AND cpc.cand_b = prev.cand_id
  CROSS JOIN params p
  WHERE 3 <= p.max_routes
  GROUP BY vc.champion_slug, vc.cand_id, vc.core_items, vc.core_size, vc.m_rows
  HAVING COUNT(*) = 2
),
step3_overlap AS (
  SELECT
    champion_slug,
    cand_id,
    COUNT(DISTINCT row_num)::int AS strongly_prev_rows
  FROM (
    SELECT
      sc.champion_slug,
      sc.cand_id,
      crm.row_num
    FROM step3_compat sc
    JOIN cand_row_matches crm
      ON crm.champion_slug = sc.champion_slug
     AND crm.cand_id = sc.cand_id
    JOIN prev_1_2 prev
      ON prev.champion_slug = sc.champion_slug
    JOIN cand_core_items si
      ON si.champion_slug = prev.champion_slug
     AND si.cand_id = prev.cand_id
    JOIN elig_item_rows eir
      ON eir.champion_slug = crm.champion_slug
     AND eir.row_num = crm.row_num
     AND eir.item_id = si.item_id
    LEFT JOIN cand_core_items ci_self
      ON ci_self.champion_slug = sc.champion_slug
     AND ci_self.cand_id = sc.cand_id
     AND ci_self.item_id = si.item_id
    CROSS JOIN params p
    WHERE ci_self.item_id IS NULL
    GROUP BY sc.champion_slug, sc.cand_id, crm.row_num, prev.cand_id, p.min_matched_core_items
    HAVING COUNT(*) >= p.min_matched_core_items
  ) ov
  GROUP BY champion_slug, cand_id
),
route_pick_3 AS (
  SELECT champion_slug, 3::int AS pick_step, cand_id
  FROM (
    SELECT
      sc.champion_slug,
      sc.cand_id,
      ROW_NUMBER() OVER (
        PARTITION BY sc.champion_slug
        ORDER BY
          (sc.m_rows - COALESCE(so.strongly_prev_rows, 0)) DESC,
          sc.core_size DESC,
          sc.m_rows DESC,
          sc.core_items ASC
      )::int AS rn
    FROM step3_compat sc
    LEFT JOIN step3_overlap so
      ON so.champion_slug = sc.champion_slug
     AND so.cand_id = sc.cand_id
    JOIN champ_totals ct
      ON ct.champion_slug = sc.champion_slug
    CROSS JOIN params p
    WHERE (sc.m_rows - COALESCE(so.strongly_prev_rows, 0)) >= p.min_route_rows
      AND ((sc.m_rows - COALESCE(so.strongly_prev_rows, 0))::numeric / NULLIF(ct.total_rows, 0)) >= p.min_route_share
      AND (COALESCE(so.strongly_prev_rows, 0)::numeric / NULLIF(sc.m_rows, 0)) <= p.max_existing_row_overlap
  ) ranked
  WHERE rn = 1
),
prev_1_3 AS (
  SELECT champion_slug, pick_step, cand_id FROM prev_1_2
  UNION ALL
  SELECT champion_slug, pick_step, cand_id FROM route_pick_3
),
step4_compat AS (
  SELECT
    vc.champion_slug,
    vc.cand_id,
    vc.core_items,
    vc.core_size,
    vc.m_rows
  FROM valid_candidates vc
  JOIN route_pick_3 p3_exists
    ON p3_exists.champion_slug = vc.champion_slug
  JOIN prev_1_3 prev
    ON prev.champion_slug = vc.champion_slug
  JOIN cand_pair_compat cpc
    ON cpc.champion_slug = vc.champion_slug
   AND cpc.cand_a = vc.cand_id
   AND cpc.cand_b = prev.cand_id
  CROSS JOIN params p
  WHERE 4 <= p.max_routes
  GROUP BY vc.champion_slug, vc.cand_id, vc.core_items, vc.core_size, vc.m_rows
  HAVING COUNT(*) = 3
),
step4_overlap AS (
  SELECT
    champion_slug,
    cand_id,
    COUNT(DISTINCT row_num)::int AS strongly_prev_rows
  FROM (
    SELECT
      sc.champion_slug,
      sc.cand_id,
      crm.row_num
    FROM step4_compat sc
    JOIN cand_row_matches crm
      ON crm.champion_slug = sc.champion_slug
     AND crm.cand_id = sc.cand_id
    JOIN prev_1_3 prev
      ON prev.champion_slug = sc.champion_slug
    JOIN cand_core_items si
      ON si.champion_slug = prev.champion_slug
     AND si.cand_id = prev.cand_id
    JOIN elig_item_rows eir
      ON eir.champion_slug = crm.champion_slug
     AND eir.row_num = crm.row_num
     AND eir.item_id = si.item_id
    LEFT JOIN cand_core_items ci_self
      ON ci_self.champion_slug = sc.champion_slug
     AND ci_self.cand_id = sc.cand_id
     AND ci_self.item_id = si.item_id
    CROSS JOIN params p
    WHERE ci_self.item_id IS NULL
    GROUP BY sc.champion_slug, sc.cand_id, crm.row_num, prev.cand_id, p.min_matched_core_items
    HAVING COUNT(*) >= p.min_matched_core_items
  ) ov
  GROUP BY champion_slug, cand_id
),
route_pick_4 AS (
  SELECT champion_slug, 4::int AS pick_step, cand_id
  FROM (
    SELECT
      sc.champion_slug,
      sc.cand_id,
      ROW_NUMBER() OVER (
        PARTITION BY sc.champion_slug
        ORDER BY
          (sc.m_rows - COALESCE(so.strongly_prev_rows, 0)) DESC,
          sc.core_size DESC,
          sc.m_rows DESC,
          sc.core_items ASC
      )::int AS rn
    FROM step4_compat sc
    LEFT JOIN step4_overlap so
      ON so.champion_slug = sc.champion_slug
     AND so.cand_id = sc.cand_id
    JOIN champ_totals ct
      ON ct.champion_slug = sc.champion_slug
    CROSS JOIN params p
    WHERE (sc.m_rows - COALESCE(so.strongly_prev_rows, 0)) >= p.min_route_rows
      AND ((sc.m_rows - COALESCE(so.strongly_prev_rows, 0))::numeric / NULLIF(ct.total_rows, 0)) >= p.min_route_share
      AND (COALESCE(so.strongly_prev_rows, 0)::numeric / NULLIF(sc.m_rows, 0)) <= p.max_existing_row_overlap
  ) ranked
  WHERE rn = 1
),
selected_routes_raw AS (
  SELECT champion_slug, pick_step, cand_id FROM prev_1_3
  UNION ALL
  SELECT champion_slug, pick_step, cand_id FROM route_pick_4
),
pass1_row_assignment AS (
  SELECT champion_slug, row_num, cand_id
  FROM (
    SELECT
      sr.champion_slug,
      crm.row_num,
      sr.cand_id,
      ROW_NUMBER() OVER (
        PARTITION BY sr.champion_slug, crm.row_num
        ORDER BY crm.specificity_score DESC, crm.matched_count DESC, sr.pick_step ASC
      )::int AS rn
    FROM selected_routes_raw sr
    JOIN cand_row_matches crm
      ON crm.champion_slug = sr.champion_slug
     AND crm.cand_id = sr.cand_id
  ) r
  WHERE rn = 1
),
pass1_surviving_routes AS (
  SELECT
    sr.champion_slug,
    sr.pick_step,
    sr.cand_id,
    COUNT(*) OVER (PARTITION BY sr.champion_slug)::int AS surviving_route_cnt
  FROM selected_routes_raw sr
  JOIN pass1_row_assignment p1a
    ON p1a.champion_slug = sr.champion_slug
   AND p1a.cand_id = sr.cand_id
  JOIN champ_totals ct
    ON ct.champion_slug = sr.champion_slug
  CROSS JOIN params p
  GROUP BY sr.champion_slug, sr.pick_step, sr.cand_id, ct.total_rows, p.min_route_rows, p.min_route_share
  HAVING COUNT(*) >= p.min_route_rows
     AND (COUNT(*)::numeric / NULLIF(ct.total_rows, 0)) >= p.min_route_share
),
champ_valid_route_set AS (
  SELECT
    psr.champion_slug,
    psr.pick_step,
    psr.cand_id
  FROM pass1_surviving_routes psr
  CROSS JOIN params p
  WHERE psr.surviving_route_cnt >= p.min_routes
),
final_row_assignment AS (
  SELECT champion_slug, row_num, cand_id
  FROM (
    SELECT
      cvr.champion_slug,
      crm.row_num,
      cvr.cand_id,
      ROW_NUMBER() OVER (
        PARTITION BY cvr.champion_slug, crm.row_num
        ORDER BY crm.specificity_score DESC, crm.matched_count DESC, cvr.pick_step ASC
      )::int AS rn
    FROM champ_valid_route_set cvr
    JOIN cand_row_matches crm
      ON crm.champion_slug = cvr.champion_slug
     AND crm.cand_id = cvr.cand_id
  ) r
  WHERE rn = 1
),
final_routes AS (
  SELECT
    cvr.champion_slug,
    ROW_NUMBER() OVER (
      PARTITION BY cvr.champion_slug
      ORDER BY COUNT(fra.row_num) DESC, cc.core_items ASC
    )::int AS route_id,
    cvr.cand_id,
    COUNT(fra.row_num)::int AS route_rows,
    COUNT(fra.row_num)::numeric / NULLIF(ct.total_rows, 0) AS route_share
  FROM champ_valid_route_set cvr
  JOIN candidate_cores cc
    ON cc.champion_slug = cvr.champion_slug
   AND cc.cand_id = cvr.cand_id
  JOIN final_row_assignment fra
    ON fra.champion_slug = cvr.champion_slug
   AND fra.cand_id = cvr.cand_id
  JOIN champ_totals ct
    ON ct.champion_slug = cvr.champion_slug
  GROUP BY cvr.champion_slug, cvr.cand_id, cc.core_items, ct.total_rows
),
champ_route_counts AS (
  SELECT
    champion_slug,
    COUNT(*)::int AS n_routes
  FROM final_routes
  GROUP BY champion_slug
),
final_route_item_counts AS (
  SELECT
    fra.champion_slug,
    fra.cand_id,
    eir.item_id,
    COUNT(*)::int AS rows_on_route
  FROM final_row_assignment fra
  JOIN elig_item_rows eir
    ON eir.champion_slug = fra.champion_slug
   AND eir.row_num = fra.row_num
  GROUP BY fra.champion_slug, fra.cand_id, eir.item_id
),
route_core_item_stats AS (
  SELECT
    fr.champion_slug,
    fr.route_id,
    cci.item_id,
    cat.item_name,
    COALESCE(fric.rows_on_route, 0)::int AS rows_on_route,
    ROUND(COALESCE(fric.rows_on_route, 0)::numeric / NULLIF(fr.route_rows, 0), 4) AS share_on_route,
    ROUND(
      (COALESCE(fric.rows_on_route, 0)::numeric * ct.eligible_rows)
      / NULLIF(fr.route_rows::numeric * ci.item_rows, 0),
      3
    ) AS lift_on_route
  FROM final_routes fr
  JOIN cand_core_items cci
    ON cci.champion_slug = fr.champion_slug
   AND cci.cand_id = fr.cand_id
  JOIN catalog_items cat
    ON cat.item_id = cci.item_id
  JOIN cand_items ci
    ON ci.champion_slug = fr.champion_slug
   AND ci.item_id = cci.item_id
  JOIN champ_totals ct
    ON ct.champion_slug = fr.champion_slug
  LEFT JOIN final_route_item_counts fric
    ON fric.champion_slug = fr.champion_slug
   AND fric.cand_id = fr.cand_id
   AND fric.item_id = cci.item_id
),
route_core_items_json AS (
  SELECT
    rcis.champion_slug,
    rcis.route_id,
    jsonb_agg(rcis.item_id ORDER BY rcis.rows_on_route DESC, rcis.lift_on_route DESC, rcis.item_id ASC) AS core_items_arr,
    jsonb_agg(
      jsonb_build_object(
        'item_id', rcis.item_id,
        'name', rcis.item_name,
        'rows_on_route', rcis.rows_on_route,
        'share_on_route', rcis.share_on_route,
        'lift_on_route', rcis.lift_on_route
      )
      ORDER BY rcis.rows_on_route DESC, rcis.lift_on_route DESC, rcis.item_id ASC
    ) AS core_items_detail_arr
  FROM route_core_item_stats rcis
  GROUP BY rcis.champion_slug, rcis.route_id
),
champ_augment_counts AS (
  SELECT
    ra.champion_slug,
    ra.augment_slug,
    COUNT(*)::int AS champion_aug_rows
  FROM row_augments_distinct ra
  GROUP BY ra.champion_slug, ra.augment_slug
),
champ_low_sample_augments AS (
  SELECT
    cac.champion_slug,
    COUNT(*)::int AS low_sample_cnt
  FROM champ_augment_counts cac
  CROSS JOIN params p
  WHERE cac.champion_aug_rows < p.min_augment_rows
  GROUP BY cac.champion_slug
),
qualified_augments AS (
  SELECT
    cac.champion_slug,
    cac.augment_slug,
    cac.champion_aug_rows
  FROM champ_augment_counts cac
  CROSS JOIN params p
  WHERE cac.champion_aug_rows >= p.min_augment_rows
),
final_route_augment_counts AS (
  SELECT
    fra.champion_slug,
    fra.cand_id,
    ra.augment_slug,
    COUNT(*)::int AS route_aug_rows
  FROM final_row_assignment fra
  JOIN row_augments_distinct ra
    ON ra.champion_slug = fra.champion_slug
   AND ra.row_num = fra.row_num
  GROUP BY fra.champion_slug, fra.cand_id, ra.augment_slug
),
route_augment_matrix AS (
  SELECT
    qa.champion_slug,
    qa.augment_slug,
    qa.champion_aug_rows,
    fr.route_id,
    fr.route_rows,
    COALESCE(frac.route_aug_rows, 0)::int AS route_aug_rows,
    (COALESCE(frac.route_aug_rows, 0)::numeric * ct.total_rows)
      / NULLIF(fr.route_rows::numeric * qa.champion_aug_rows, 0) AS aug_lift
  FROM qualified_augments qa
  JOIN final_routes fr
    ON fr.champion_slug = qa.champion_slug
  JOIN champ_totals ct
    ON ct.champion_slug = qa.champion_slug
  LEFT JOIN final_route_augment_counts frac
    ON frac.champion_slug = fr.champion_slug
   AND frac.cand_id = fr.cand_id
   AND frac.augment_slug = qa.augment_slug
),
route_key_augments_ranked AS (
  SELECT
    ram.champion_slug,
    ram.route_id,
    ram.augment_slug,
    ram.route_aug_rows,
    ram.champion_aug_rows,
    ROUND(ram.route_aug_rows::numeric / NULLIF(ram.route_rows, 0), 4) AS share_on_route,
    ROUND(ram.aug_lift, 3) AS lift,
    ROW_NUMBER() OVER (
      PARTITION BY ram.champion_slug, ram.route_id
      ORDER BY ram.aug_lift DESC, ram.route_aug_rows DESC, ram.augment_slug ASC
    )::int AS rn
  FROM route_augment_matrix ram
  CROSS JOIN params p
  WHERE ram.route_aug_rows >= p.min_key_augment_route_rows
    AND ram.aug_lift >= p.min_key_augment_lift
),
route_key_augments_json AS (
  SELECT
    rka.champion_slug,
    rka.route_id,
    jsonb_agg(
      jsonb_build_object(
        'slug', rka.augment_slug,
        'rows_on_route', rka.route_aug_rows,
        'champion_rows', rka.champion_aug_rows,
        'share_on_route', rka.share_on_route,
        'lift', rka.lift
      )
      ORDER BY rka.rn ASC
    ) AS key_augments_arr
  FROM route_key_augments_ranked rka
  CROSS JOIN params p
  WHERE rka.rn <= p.max_key_augments
  GROUP BY rka.champion_slug, rka.route_id
),
augment_best_eligible_route AS (
  SELECT champion_slug, augment_slug, route_id AS best_route_id, route_aug_rows AS best_route_rows, aug_lift AS best_lift
  FROM (
    SELECT
      ram.champion_slug,
      ram.augment_slug,
      ram.route_id,
      ram.route_aug_rows,
      ram.aug_lift,
      ROW_NUMBER() OVER (
        PARTITION BY ram.champion_slug, ram.augment_slug
        ORDER BY ram.aug_lift DESC, ram.route_aug_rows DESC, ram.route_id ASC
      )::int AS rn
    FROM route_augment_matrix ram
    CROSS JOIN params p
    WHERE ram.route_aug_rows >= p.min_routing_route_rows
  ) ranked
  WHERE rn = 1
),
augment_max_route_any AS (
  SELECT champion_slug, augment_slug, route_id AS max_any_route_id, route_aug_rows AS max_any_route_rows, aug_lift AS max_any_lift
  FROM (
    SELECT
      ram.champion_slug,
      ram.augment_slug,
      ram.route_id,
      ram.route_aug_rows,
      ram.aug_lift,
      ROW_NUMBER() OVER (
        PARTITION BY ram.champion_slug, ram.augment_slug
        ORDER BY ram.route_aug_rows DESC, ram.aug_lift DESC, ram.route_id ASC
      )::int AS rn
    FROM route_augment_matrix ram
  ) ranked
  WHERE rn = 1
),
augment_runner_up_route AS (
  SELECT champion_slug, augment_slug, route_id AS runner_up_route_id, route_aug_rows AS runner_up_rows, aug_lift AS runner_up_lift
  FROM (
    SELECT
      ram.champion_slug,
      ram.augment_slug,
      ram.route_id,
      ram.route_aug_rows,
      ram.aug_lift,
      ROW_NUMBER() OVER (
        PARTITION BY ram.champion_slug, ram.augment_slug
        ORDER BY ram.aug_lift DESC, ram.route_aug_rows DESC, ram.route_id ASC
      )::int AS rn
    FROM route_augment_matrix ram
    JOIN augment_best_eligible_route aber
      ON aber.champion_slug = ram.champion_slug
     AND aber.augment_slug = ram.augment_slug
     AND ram.route_id <> aber.best_route_id
    CROSS JOIN params p
    WHERE ram.route_aug_rows >= p.min_runner_up_route_rows
  ) ranked
  WHERE rn = 1
),
augment_decisions AS (
  SELECT
    qa.champion_slug,
    qa.augment_slug,
    qa.champion_aug_rows,
    ROUND(qa.champion_aug_rows::numeric / NULLIF(ct.total_rows, 0), 4) AS share_overall,
    CASE
      WHEN COALESCE(crc.n_routes, 0) = 0 THEN NULL::int
      WHEN aber.best_route_id IS NULL THEN NULL::int
      WHEN aber.best_lift < p.min_routing_lift THEN NULL::int
      WHEN arur.runner_up_lift IS NOT NULL
       AND arur.runner_up_lift > 0
       AND (aber.best_lift / NULLIF(arur.runner_up_lift, 0)) < p.min_routing_lift_ratio THEN NULL::int
      ELSE aber.best_route_id
    END AS route_id,
    CASE
      WHEN COALESCE(crc.n_routes, 0) = 0 THEN 'no_valid_routes_for_champion'
      WHEN aber.best_route_id IS NULL THEN 'insufficient_rows_on_any_route'
      WHEN aber.best_lift < p.min_routing_lift THEN 'below_min_lift'
      WHEN arur.runner_up_lift IS NOT NULL
       AND arur.runner_up_lift > 0
       AND (aber.best_lift / NULLIF(arur.runner_up_lift, 0)) < p.min_routing_lift_ratio THEN 'ambiguous_with_runner_up'
      ELSE NULL::text
    END AS gap_reason,
    COALESCE(aber.best_route_id, amra.max_any_route_id) AS top_route_id,
    COALESCE(aber.best_route_rows, amra.max_any_route_rows) AS top_route_rows,
    ROUND(COALESCE(aber.best_lift, amra.max_any_lift), 3) AS top_route_lift,
    arur.runner_up_route_id,
    arur.runner_up_rows,
    ROUND(arur.runner_up_lift, 3) AS runner_up_lift,
    CASE
      WHEN aber.best_lift IS NOT NULL AND arur.runner_up_lift IS NOT NULL AND arur.runner_up_lift > 0
        THEN ROUND(aber.best_lift / NULLIF(arur.runner_up_lift, 0), 3)
      ELSE NULL::numeric
    END AS lift_ratio
  FROM qualified_augments qa
  JOIN champ_totals ct
    ON ct.champion_slug = qa.champion_slug
  CROSS JOIN params p
  LEFT JOIN champ_route_counts crc
    ON crc.champion_slug = qa.champion_slug
  LEFT JOIN augment_best_eligible_route aber
    ON aber.champion_slug = qa.champion_slug
   AND aber.augment_slug = qa.augment_slug
  LEFT JOIN augment_max_route_any amra
    ON amra.champion_slug = qa.champion_slug
   AND amra.augment_slug = qa.augment_slug
  LEFT JOIN augment_runner_up_route arur
    ON arur.champion_slug = qa.champion_slug
   AND arur.augment_slug = qa.augment_slug
),
champ_augment_routing_json AS (
  SELECT
    ad.champion_slug,
    COUNT(*) FILTER (WHERE ad.route_id IS NULL)::int AS undecided_cnt,
    jsonb_agg(
      jsonb_build_object(
        'slug', ad.augment_slug,
        'route_id', ad.route_id,
        'gap_reason', ad.gap_reason,
        'champion_rows', ad.champion_aug_rows,
        'share_overall', ad.share_overall,
        'top_route_id', ad.top_route_id,
        'top_route_rows', ad.top_route_rows,
        'top_route_lift', ad.top_route_lift,
        'runner_up_route_id', ad.runner_up_route_id,
        'runner_up_rows', ad.runner_up_rows,
        'runner_up_lift', ad.runner_up_lift,
        'lift_ratio', ad.lift_ratio
      )
      ORDER BY ad.route_id ASC NULLS LAST, ad.top_route_lift DESC NULLS LAST, ad.champion_aug_rows DESC, ad.augment_slug ASC
    ) AS augment_routing_arr
  FROM augment_decisions ad
  GROUP BY ad.champion_slug
),
champ_unknown_items_json AS (
  SELECT
    uic.champion_slug,
    jsonb_agg(
      jsonb_build_object(
        'item_id', uic.item_id,
        'rows', uic.item_rows,
        'share', ROUND(uic.item_rows::numeric / NULLIF(ct.total_rows, 0), 4)
      )
      ORDER BY uic.item_rows DESC, uic.item_id ASC
    ) AS unknown_items_arr
  FROM unknown_item_counts uic
  JOIN champ_totals ct
    ON ct.champion_slug = uic.champion_slug
  WHERE ct.total_rows > 0
  GROUP BY uic.champion_slug
),
champ_unknown_augments_json AS (
  SELECT
    uac.champion_slug,
    jsonb_agg(
      jsonb_build_object(
        'slug', uac.augment_slug,
        'rows', uac.aug_rows,
        'share', ROUND(uac.aug_rows::numeric / NULLIF(ct.total_rows, 0), 4)
      )
      ORDER BY uac.aug_rows DESC, uac.augment_slug ASC
    ) AS unknown_augments_arr
  FROM unknown_augment_counts uac
  JOIN champ_totals ct
    ON ct.champion_slug = uac.champion_slug
  WHERE ct.total_rows > 0
  GROUP BY uac.champion_slug
),
routes_json_per_champ AS (
  SELECT
    fr.champion_slug,
    SUM(fr.route_rows)::int AS routed_rows,
    jsonb_agg(
      jsonb_build_object(
        'route_id', fr.route_id,
        'rows', fr.route_rows,
        'share', ROUND(fr.route_share, 4),
        'core_items', rcij.core_items_arr,
        'core_items_detail', rcij.core_items_detail_arr,
        'key_augments', COALESCE(rkaj.key_augments_arr, '[]'::jsonb)
      )
      ORDER BY fr.route_id ASC
    ) AS routes_arr
  FROM final_routes fr
  JOIN route_core_items_json rcij
    ON rcij.champion_slug = fr.champion_slug
   AND rcij.route_id = fr.route_id
  LEFT JOIN route_key_augments_json rkaj
    ON rkaj.champion_slug = fr.champion_slug
   AND rkaj.route_id = fr.route_id
  GROUP BY fr.champion_slug
)
SELECT
  ct.champion_slug,
  jsonb_build_object(
    'patch', p.target_patch,
    'champion_slug', ct.champion_slug,
    'row_accounting', jsonb_build_object(
      'total_rows', ct.total_rows,
      'eligible_rows', ct.eligible_rows,
      'routed_rows', COALESCE(rj.routed_rows, 0),
      'routed_share', CASE WHEN ct.total_rows > 0 THEN ROUND(COALESCE(rj.routed_rows, 0)::numeric / NULLIF(ct.total_rows, 0), 4) ELSE NULL END,
      'unassigned_insufficient_items_rows', ct.insufficient_item_rows,
      'unassigned_insufficient_items_share', CASE WHEN ct.total_rows > 0 THEN ROUND(ct.insufficient_item_rows::numeric / NULLIF(ct.total_rows, 0), 4) ELSE NULL END,
      'unassigned_other_builds_rows', (ct.eligible_rows - COALESCE(rj.routed_rows, 0)),
      'unassigned_other_builds_share', CASE WHEN ct.total_rows > 0 THEN ROUND((ct.eligible_rows - COALESCE(rj.routed_rows, 0))::numeric / NULLIF(ct.total_rows, 0), 4) ELSE NULL END
    ),
    'routes', COALESCE(rj.routes_arr, '[]'::jsonb),
    'augment_routing', COALESCE(carj.augment_routing_arr, '[]'::jsonb),
    'gaps', jsonb_build_object(
      'route_discovery_gap', CASE
        WHEN ct.total_rows = 0 THEN 'no_rows_for_champion_on_patch'
        WHEN ct.eligible_rows < p.min_champion_eligible_rows THEN 'insufficient_eligible_rows'
        WHEN rj.routes_arr IS NULL THEN 'fewer_than_min_routes_discovered'
        ELSE NULL
      END,
      'unknown_item_ids', COALESCE(cuij.unknown_items_arr, '[]'::jsonb),
      'unknown_augment_slugs', COALESCE(cuaj.unknown_augments_arr, '[]'::jsonb),
      'low_sample_augments_excluded', jsonb_build_object(
        'distinct_augments_below_threshold', COALESCE(clsa.low_sample_cnt, 0),
        'min_augment_rows_required', p.min_augment_rows
      ),
      'undecided_augments_count', COALESCE(carj.undecided_cnt, 0)
    )
  ) AS routes
FROM champ_totals ct
CROSS JOIN params p
LEFT JOIN routes_json_per_champ rj
  ON rj.champion_slug = ct.champion_slug
LEFT JOIN champ_augment_routing_json carj
  ON carj.champion_slug = ct.champion_slug
LEFT JOIN champ_unknown_items_json cuij
  ON cuij.champion_slug = ct.champion_slug
LEFT JOIN champ_unknown_augments_json cuaj
  ON cuaj.champion_slug = ct.champion_slug
LEFT JOIN champ_low_sample_augments clsa
  ON clsa.champion_slug = ct.champion_slug
ORDER BY ct.champion_slug ASC;
