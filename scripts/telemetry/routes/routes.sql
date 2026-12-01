-- wasfun.lol ARAM: Mayhem Play Route Discovery v2 (PostgreSQL 15/16, single read-only query)
-- Discovers 2-4 genuinely distinct play routes per champion using counts, shares, and lifts only.
-- Reports explicit gaps whenever match data cannot support a decision.
-- To run for all champions on a patch, change target_patch and set target_champions to NULL::text[] in params.

WITH
params AS (
  SELECT
    '26.23'::text AS target_patch,
    ARRAY['gangplank', 'ezreal', 'draven']::text[] AS target_champions, -- set to NULL::text[] for all champions
    2::int AS min_finished_items_per_row,         -- minimum finished items in end-of-game inventory to observe multi-item synergy
    80::int AS min_champion_eligible_rows,        -- minimum >=2-finished-item rows required on a champion to discover routes
    25::int AS min_item_rows,                     -- minimum eligible rows holding a finished item to consider it a candidate core item
    0.025::numeric AS min_item_share,             -- minimum share (2.5%) of champion eligible rows for a candidate core item
    30::int AS min_seed_rows,                     -- minimum co-occurrence rows for a 2-item seed pair
    0.30::numeric AS min_partner_presence,        -- at least 30% of rarer-item builders must also hold the partner item
    0.80::numeric AS min_seed_pair_lift,          -- blocks mutually exclusive or strongly anti-synergistic items from pairing
    0.30::numeric AS min_core_3rd_presence,       -- conditional presence (>=30%) on a seed pair to propose a 3rd core item
    0.35::numeric AS min_core_4th_presence,       -- conditional presence (>=35%) on a 3-item core to propose a 4th core item
    1.05::numeric AS min_core_expand_lift,        -- minimum lift (>=1.05) over eligible baseline to expand to a 3rd or 4th core item
    2::int AS min_matched_core_items,             -- row must hold >=2 items of a route's core to be assigned to that route
    0.50::numeric AS min_core_item_route_share,   -- every core item must be held by >=50% of its route's rows (and <35% signature items >=50% of sub-core)
    0.25::numeric AS max_core_jaccard,            -- max |A cap B| / |A cup B| on canonical cores (<=0.25 blocks 1-item swaps & subsets)
    0.35::numeric AS min_shared_staple_share,     -- any item shared between two route cores must be held in >=35% of champion eligible rows
    0.50::numeric AS max_existing_row_overlap,    -- <=50% of candidate rows may hold >=2 non-shared core items of an earlier route
    0.85::numeric AS max_route_profile_cosine,    -- max whole-build item-share cosine similarity between any two routes of a champion
    0.90::numeric AS max_post_swap_profile_cosine,-- max residual build-profile cosine after removing shared core staple + best 1-for-1 item swap
    50::int AS min_route_rows,                    -- minimum rows required for any discovered route (both independent and final assigned)
    0.030::numeric AS min_route_share,            -- minimum fraction (3.0%) of champion total_rows required for any route
    2::int AS min_routes,                         -- target minimum distinct routes per champion (if <2 survive, report gap instead of inventing one)
    4::int AS max_routes,                         -- maximum routes per champion
    25::int AS min_augment_rows,                  -- minimum eligible rows on champion to evaluate which route an augment leads to
    30::int AS min_key_augment_route_rows,        -- minimum rows on a route (>=30) required to appear in route key_augments
    1.25::numeric AS min_key_augment_lift,        -- minimum lift (>=1.25, eligible rows on both sides) to appear in route key_augments
    8::int AS max_key_augments,                   -- maximum key_augments emitted per route
    15::int AS min_routing_route_rows,            -- minimum rows on winning route to assign an augment in augment_routing
    5::int AS min_runner_up_route_rows,           -- minimum rows on another route to count as a competing runner-up route
    1.15::numeric AS min_routing_lift,            -- minimum lift (>=1.15, eligible rows on both sides) to route an augment
    1.15::numeric AS min_routing_lift_ratio       -- winning route lift must be >=1.15x runner-up route lift (else null gap)
),
catalog_items(item_id, item_name, is_finished, canonical_id) AS (
  VALUES
    ('1001', 'Boots', false, '1001'),
    ('1004', 'Faerie Charm', false, '1004'),
    ('1006', 'Rejuvenation Bead', false, '1006'),
    ('1011', 'Giant''s Belt', false, '1011'),
    ('1018', 'Cloak of Agility', false, '1018'),
    ('1026', 'Blasting Wand', false, '1026'),
    ('1027', 'Sapphire Crystal', false, '1027'),
    ('1028', 'Ruby Crystal', false, '1028'),
    ('1029', 'Cloth Armor', false, '1029'),
    ('1031', 'Chain Vest', false, '1031'),
    ('1033', 'Null-Magic Mantle', false, '1033'),
    ('1035', 'Emberknife', false, '1035'),
    ('1036', 'Long Sword', false, '1036'),
    ('1037', 'Pickaxe', false, '1037'),
    ('1038', 'B. F. Sword', false, '1038'),
    ('1039', 'Hailblade', false, '1039'),
    ('1040', 'Obsidian Edge', false, '1040'),
    ('1042', 'Dagger', false, '1042'),
    ('1043', 'Recurve Bow', false, '1043'),
    ('1052', 'Amplifying Tome', false, '1052'),
    ('1053', 'Vampiric Scepter', false, '1053'),
    ('1054', 'Doran''s Shield', false, '1054'),
    ('1055', 'Doran''s Blade', false, '1055'),
    ('1056', 'Doran''s Ring', false, '1056'),
    ('1057', 'Negatron Cloak', false, '1057'),
    ('1058', 'Needlessly Large Rod', false, '1058'),
    ('1082', 'Dark Seal', false, '1082'),
    ('1083', 'Cull', false, '1083'),
    ('1086', 'Doran''s Bow', false, '1086'),
    ('1090', 'Quest: Top', false, '1090'),
    ('1091', 'Quest: Mid', false, '1091'),
    ('1092', 'Quest: Bot', false, '1092'),
    ('1093', 'Quest: Support', false, '1093'),
    ('1094', 'Quest: Jungle', false, '1094'),
    ('1101', 'Scorchclaw Pup', false, '1101'),
    ('1102', 'Gustwalker Hatchling', false, '1102'),
    ('1103', 'Mosstomper Seedling', false, '1103'),
    ('1104', 'Eye of the Herald', false, '1104'),
    ('1105', 'Mosstomper Seedling', false, '1105'),
    ('1106', 'Gustwalker Hatchling', false, '1106'),
    ('1107', 'Scorchclaw Pup', false, '1107'),
    ('1111', 'Jarvan I''s', false, '1111'),
    ('1120', 'Doran''s Helm', false, '1120'),
    ('1200', 'Top Lane Quest', false, '1200'),
    ('1201', 'Mid Lane Quest', false, '1201'),
    ('1202', 'Bot Lane Quest', false, '1202'),
    ('1203', 'Support Quest', false, '1203'),
    ('1204', 'Jungle Quest', false, '1204'),
    ('1205', 'Jungle Quest Reward', false, '1205'),
    ('1206', 'Mid Lane Quest Reward', false, '1206'),
    ('1207', 'Bot Lane Quest Reward', false, '1207'),
    ('1208', 'Support Quest Reward', false, '1208'),
    ('1209', 'Jungle Quest Reward', false, '1209'),
    ('1210', 'Jungle Quest Reward', false, '1210'),
    ('1211', 'Jungle Quest Reward', false, '1211'),
    ('1220', 'Unleashed Teleport (Top Lane Quest Reward)', false, '1220'),
    ('1221', 'Top Lane Quest Reward', false, '1221'),
    ('1222', 'Top Lane Quest', false, '1222'),
    ('1500', 'Penetrating Bullets', false, '1500'),
    ('1501', 'Fortification', false, '1501'),
    ('1502', 'Reinforced Armor', false, '1502'),
    ('1503', 'Warden''s Eye', false, '1503'),
    ('1504', 'Vanguard', false, '1504'),
    ('1505', 'Reinforced Armor', false, '1505'),
    ('1506', 'Reinforced Armor', false, '1506'),
    ('1507', 'Overcharged', false, '1507'),
    ('1508', 'Anti-tower Socks', false, '1508'),
    ('1509', 'Gusto', false, '1509'),
    ('1510', 'Phreakish Gusto', false, '1510'),
    ('1511', 'Super Mech Armor', false, '1511'),
    ('1512', 'Super Mech Power Field', false, '1512'),
    ('1515', 'Turret Plating', false, '1515'),
    ('1516', 'Structure Bounty', false, '1516'),
    ('1517', 'Structure Bounty', false, '1517'),
    ('1518', 'Structure Bounty', false, '1518'),
    ('1519', 'Structure Bounty', false, '1519'),
    ('1520', 'OvererchargedHA', false, '1520'),
    ('1521', 'Fortification', false, '1521'),
    ('1522', 'Tower Power-Up', false, '1522'),
    ('1523', 'Overcharged', false, '1523'),
    ('1524', 'Overgrowth', false, '1524'),
    ('2001', 'Recall', false, '2001'),
    ('2002', 'Enhanced Recall', false, '2002'),
    ('2003', 'Health Potion', false, '2003'),
    ('2007', 'Disabled Recall', false, '2007'),
    ('2008', '', false, '2008'),
    ('2010', 'Total Biscuit of Everlasting Will', false, '2010'),
    ('2015', 'Kircheis Shard', false, '2015'),
    ('2019', 'Steel Sigil', false, '2019'),
    ('2020', 'The Brutalizer', false, '2020'),
    ('2021', 'Tunneler', false, '2021'),
    ('2022', 'Glowing Mote', false, '2022'),
    ('2031', 'Refillable Potion', false, '2031'),
    ('2033', 'Corrupting Potion', false, '2033'),
    ('2049', 'Guardian''s Amulet', false, '2049'),
    ('2050', 'Guardian''s Shroud', false, '2050'),
    ('2051', 'Guardian''s Horn', false, '2051'),
    ('2052', 'Poro-Snax', false, '2052'),
    ('2055', 'Control Ward', false, '2055'),
    ('2056', 'Stealth Ward', false, '2056'),
    ('2065', 'Shurelya''s Battlesong', true, '2065'),
    ('2138', 'Elixir of Iron', false, '2138'),
    ('2139', 'Elixir of Sorcery', false, '2139'),
    ('2140', 'Elixir of Wrath', false, '2140'),
    ('2141', 'Cappa Juice', false, '2141'),
    ('2142', 'Juice of Power', false, '2142'),
    ('2143', 'Juice of Vitality', false, '2143'),
    ('2144', 'Juice of Haste', false, '2144'),
    ('2145', 'Lucky Dice', false, '2145'),
    ('2146', 'Enhanced Lucky Dice', false, '2146'),
    ('2147', 'Augment Level', false, '2147'),
    ('2150', 'Elixir of Skill', false, '2150'),
    ('2151', 'Elixir of Avarice', false, '2151'),
    ('2152', 'Elixir of Force', false, '2152'),
    ('2161', 'Bandle Juice of Power', false, '2161'),
    ('2162', 'Bandle Juice of Vitality', false, '2162'),
    ('2163', 'Bandle Juice of Haste', false, '2163'),
    ('2403', 'Minion Dematerializer', false, '2403'),
    ('2420', 'Seeker''s Armguard', false, '2420'),
    ('2421', 'Shattered Armguard', false, '2421'),
    ('2422', 'Slightly Magical Footwear', false, '2422'),
    ('2501', 'Overlord''s Bloodmail', true, '2501'),
    ('2502', 'Unending Despair', true, '2502'),
    ('2503', 'Blackfire Torch', true, '2503'),
    ('2504', 'Kaenic Rookern', true, '2504'),
    ('2508', 'Fated Ashes', false, '2508'),
    ('2510', 'Dusk and Dawn', true, '2510'),
    ('2512', 'Fiendhunter Bolts', true, '2512'),
    ('2517', 'Endless Hunger', true, '2517'),
    ('2520', 'Bastionbreaker', true, '2520'),
    ('2522', 'Actualizer', true, '2522'),
    ('2523', 'Hexoptics C44', true, '2523'),
    ('2524', 'Bandlepipes', true, '2524'),
    ('2525', 'Protoplasm Harness', true, '2525'),
    ('2526', 'Whispering Circlet', true, '2530'),
    ('2530', 'Diadem of Songs', true, '2530'),
    ('3001', 'Evenshroud', true, '3001'),
    ('3002', 'Trailblazer', true, '3002'),
    ('3003', 'Archangel''s Staff', true, '3040'),
    ('3004', 'Manamune', true, '3042'),
    ('3005', 'Ghostcrawlers', false, '3005'),
    ('3006', 'Berserker''s Greaves', false, '3006'),
    ('3008', 'Gluttonous Greaves', false, '3008'),
    ('3009', 'Boots of Swiftness', false, '3009'),
    ('3010', 'Symbiotic Soles', false, '3010'),
    ('3011', 'Chemtech Putrifier', true, '3011'),
    ('3012', 'Chalice of Blessing', false, '3012'),
    ('3013', 'Synchronized Souls', false, '3013'),
    ('3020', 'Sorcerer''s Shoes', false, '3020'),
    ('3023', 'Lifewell Pendant', false, '3023'),
    ('3024', 'Glacial Buckler', false, '3024'),
    ('3026', 'Guardian Angel', true, '3026'),
    ('3031', 'Infinity Edge', true, '3031'),
    ('3032', 'Yun Tal Wildarrows', true, '3032'),
    ('3033', 'Mortal Reminder', true, '3033'),
    ('3035', 'Last Whisper', false, '3035'),
    ('3036', 'Lord Dominik''s Regards', true, '3036'),
    ('3039', 'Atma''s Reckoning', true, '3039'),
    ('3040', 'Seraph''s Embrace', true, '3040'),
    ('3041', 'Mejai''s Soulstealer', true, '3041'),
    ('3042', 'Muramana', true, '3042'),
    ('3044', 'Phage', false, '3044'),
    ('3046', 'Phantom Dancer', true, '3046'),
    ('3047', 'Plated Steelcaps', false, '3047'),
    ('3050', 'Zeke''s Convergence', true, '3050'),
    ('3051', 'Hearthbound Axe', false, '3051'),
    ('3053', 'Sterak''s Gage', true, '3053'),
    ('3057', 'Sheen', false, '3057'),
    ('3065', 'Spirit Visage', true, '3065'),
    ('3066', 'Winged Moonplate', false, '3066'),
    ('3067', 'Kindlegem', false, '3067'),
    ('3068', 'Sunfire Aegis', true, '3068'),
    ('3070', 'Tear of the Goddess', false, '3070'),
    ('3071', 'Black Cleaver', true, '3071'),
    ('3072', 'Bloodthirster', true, '3072'),
    ('3073', 'Experimental Hexplate', true, '3073'),
    ('3074', 'Ravenous Hydra', true, '3074'),
    ('3075', 'Thornmail', true, '3075'),
    ('3076', 'Bramble Vest', false, '3076'),
    ('3077', 'Tiamat', false, '3077'),
    ('3078', 'Trinity Force', true, '3078'),
    ('3082', 'Warden''s Mail', false, '3082'),
    ('3083', 'Warmog''s Armor', true, '3083'),
    ('3084', 'Heartsteel', true, '3084'),
    ('3085', 'Runaan''s Hurricane', true, '3085'),
    ('3086', 'Zeal', false, '3086'),
    ('3087', 'Statikk Shiv', true, '3087'),
    ('3089', 'Rabadon''s Deathcap', true, '3089'),
    ('3091', 'Wit''s End', true, '3091'),
    ('3094', 'Rapid Firecannon', true, '3094'),
    ('3095', 'Stormrazor', true, '3095'),
    ('3100', 'Lich Bane', true, '3100'),
    ('3102', 'Banshee''s Veil', true, '3102'),
    ('3105', 'Aegis of the Legion', false, '3105'),
    ('3107', 'Redemption', true, '3107'),
    ('3108', 'Fiendish Codex', false, '3108'),
    ('3109', 'Knight''s Vow', true, '3109'),
    ('3110', 'Frozen Heart', true, '3110'),
    ('3111', 'Mercury''s Treads', false, '3111'),
    ('3112', 'Guardian''s Orb', false, '3112'),
    ('3113', 'Aether Wisp', false, '3113'),
    ('3114', 'Forbidden Idol', false, '3114'),
    ('3115', 'Nashor''s Tooth', true, '3115'),
    ('3116', 'Rylai''s Crystal Scepter', true, '3116'),
    ('3117', 'Mobility Boots', false, '3117'),
    ('3118', 'Malignance', true, '3118'),
    ('3119', 'Winter''s Approach', true, '3121'),
    ('3121', 'Fimbulwinter', true, '3121'),
    ('3123', 'Executioner''s Calling', false, '3123'),
    ('3124', 'Guinsoo''s Rageblade', true, '3124'),
    ('3128', 'Deathfire Grasp', true, '3128'),
    ('3131', 'Sword of the Divine', true, '3131'),
    ('3133', 'Caulfield''s Warhammer', false, '3133'),
    ('3134', 'Serrated Dirk', false, '3134'),
    ('3135', 'Void Staff', true, '3135'),
    ('3137', 'Cryptbloom', true, '3137'),
    ('3139', 'Mercurial Scimitar', true, '3139'),
    ('3140', 'Quicksilver Sash', false, '3140'),
    ('3142', 'Youmuu''s Ghostblade', true, '3142'),
    ('3143', 'Randuin''s Omen', true, '3143'),
    ('3144', 'Scout''s Slingshot', false, '3144'),
    ('3145', 'Hextech Alternator', false, '3145'),
    ('3146', 'Hextech Gunblade', true, '3146'),
    ('3147', 'Haunting Guise', false, '3147'),
    ('3152', 'Hextech Rocketbelt', true, '3152'),
    ('3153', 'Blade of The Ruined King', true, '3153'),
    ('3155', 'Hexdrinker', false, '3155'),
    ('3156', 'Maw of Malmortius', true, '3156'),
    ('3157', 'Zhonya''s Hourglass', true, '3157'),
    ('3158', 'Ionian Boots of Lucidity', false, '3158'),
    ('3161', 'Spear of Shojin', true, '3161'),
    ('3165', 'Morellonomicon', true, '3165'),
    ('3168', 'Immortal Path', false, '3168'),
    ('3170', 'Swiftmarch', false, '3170'),
    ('3171', 'Crimson Lucidity', false, '3171'),
    ('3172', 'Gunmetal Greaves', false, '3172'),
    ('3173', 'Chainlaced Crushers', false, '3173'),
    ('3174', 'Armored Advance', false, '3174'),
    ('3175', 'Spellslinger''s Shoes', false, '3175'),
    ('3176', 'Forever Forward', false, '3176'),
    ('3177', 'Guardian''s Blade', false, '3177'),
    ('3179', 'Umbral Glaive', true, '3179'),
    ('3181', 'Hullbreaker', true, '3181'),
    ('3184', 'Guardian''s Hammer', false, '3184'),
    ('3190', 'Locket of the Iron Solari', true, '3190'),
    ('3193', 'Gargoyle Stoneplate', true, '3193'),
    ('3211', 'Spectre''s Cowl', false, '3211'),
    ('3222', 'Mikael''s Blessing', true, '3222'),
    ('3302', 'Terminus', true, '3302'),
    ('3330', 'Scarecrow Effigy', false, '3330'),
    ('3340', 'Stealth Ward', false, '3340'),
    ('3348', 'Arcane Sweeper', false, '3348'),
    ('3349', 'Lucent Singularity', false, '3349'),
    ('3363', 'Farsight Alteration', false, '3363'),
    ('3364', 'Oracle Lens', false, '3364'),
    ('3398', 'Small Party Favor', false, '3398'),
    ('3399', 'Party Favor', false, '3399'),
    ('3400', 'Your Cut', false, '3400'),
    ('3430', 'Rite Of Ruin', true, '3430'),
    ('3504', 'Ardent Censer', true, '3504'),
    ('3508', 'Essence Reaver', true, '3508'),
    ('3513', 'Eye of the Herald', false, '3513'),
    ('3599', 'Kalista''s Black Spear', false, '3599'),
    ('3600', 'Kalista''s Black Spear', false, '3600'),
    ('3742', 'Dead Man''s Plate', true, '3742'),
    ('3748', 'Titanic Hydra', true, '3748'),
    ('3801', 'Crystalline Bracer', false, '3801'),
    ('3802', 'Lost Chapter', false, '3802'),
    ('3803', 'Catalyst of Aeons', false, '3803'),
    ('3814', 'Edge of Night', true, '3814'),
    ('3850', 'Spellthief''s Edge', false, '3850'),
    ('3851', 'Frostfang', false, '3851'),
    ('3853', 'Shard of True Ice', false, '3853'),
    ('3854', 'Steel Shoulderguards', false, '3854'),
    ('3855', 'Runesteel Spaulders', false, '3855'),
    ('3857', 'Pauldrons of Whiterock', false, '3857'),
    ('3858', 'Relic Shield', false, '3858'),
    ('3859', 'Targon''s Buckler', false, '3859'),
    ('3860', 'Bulwark of the Mountain', false, '3860'),
    ('3862', 'Spectral Sickle', false, '3862'),
    ('3863', 'Harrowing Crescent', false, '3863'),
    ('3864', 'Black Mist Scythe', false, '3864'),
    ('3865', 'World Atlas', false, '3865'),
    ('3866', 'Runic Compass', false, '3866'),
    ('3867', 'Bounty of Worlds', false, '3867'),
    ('3869', 'Celestial Opposition', false, '3869'),
    ('3870', 'Dream Maker', false, '3870'),
    ('3871', 'Zaz''Zak''s Realmspike', false, '3871'),
    ('3876', 'Solstice Sleigh', false, '3876'),
    ('3877', 'Bloodsong', false, '3877'),
    ('3901', '<rarityLegendary>Fire at Will</rarityLegendary><br><subtitleLeft> <silver>500 Silver Serpents</silver></subtitleLeft>', false, '3901'),
    ('3902', '<rarityLegendary>Death''s Daughter</rarityLegendary><br><subtitleLeft> <silver>500 Silver Serpents</silver></subtitleLeft>', false, '3902'),
    ('3903', '<rarityLegendary>Raise Morale</rarityLegendary><br><subtitleLeft> <silver>500 Silver Serpents</silver></subtitleLeft>', false, '3903'),
    ('3916', 'Oblivion Orb', false, '3916'),
    ('4003', 'Lifeline', false, '4003'),
    ('4004', 'Spectral Cutlass', true, '4004'),
    ('4005', 'Imperial Mandate', true, '4005'),
    ('4010', 'Bloodletter''s Curse', true, '4010'),
    ('4011', 'Sword of Blossoming Dawn', true, '4011'),
    ('4012', 'Sin Eater', true, '4012'),
    ('4013', 'Lightning Braid', true, '4013'),
    ('4014', 'Frozen Mallet', true, '4014'),
    ('4015', 'Perplexity', true, '4015'),
    ('4016', 'Wordless Promise', true, '4016'),
    ('4017', 'Hellfire Hatchet', true, '4017'),
    ('4401', 'Force of Nature', true, '4401'),
    ('4402', 'Innervating Locket', true, '4402'),
    ('4403', 'The Golden Spatula', true, '4403'),
    ('4628', 'Horizon Focus', true, '4628'),
    ('4629', 'Cosmic Drive', true, '4629'),
    ('4630', 'Blighting Jewel', false, '4630'),
    ('4632', 'Verdant Barrier', false, '4632'),
    ('4633', 'Riftmaker', true, '4633'),
    ('4635', 'Leeching Leer', false, '4635'),
    ('4636', 'Night Harvester', true, '4636'),
    ('4637', 'Demonic Embrace', true, '4637'),
    ('4638', 'Watchful Wardstone', false, '4638'),
    ('4641', 'Stirring Wardstone', false, '4641'),
    ('4642', 'Bandleglass Mirror', false, '4642'),
    ('4643', 'Vigilant Wardstone', true, '4643'),
    ('4644', 'Crown of the Shattered Queen', true, '4644'),
    ('4645', 'Shadowflame', true, '4645'),
    ('4646', 'Stormsurge', true, '4646'),
    ('6029', 'Ironspike Whip', false, '6029'),
    ('6032', 'Stat Bonus', false, '6032'),
    ('6035', 'Silvermere Dawn', true, '6035'),
    ('6333', 'Death''s Dance', true, '6333'),
    ('6609', 'Chempunk Chainsword', true, '6609'),
    ('6610', 'Sundered Sky', true, '6610'),
    ('6616', 'Staff of Flowing Water', true, '6616'),
    ('6617', 'Moonstone Renewer', true, '6617'),
    ('6620', 'Echoes of Helia', true, '6620'),
    ('6621', 'Dawncore', true, '6621'),
    ('6630', 'Goredrinker', true, '6630'),
    ('6631', 'Stridebreaker', true, '6631'),
    ('6632', 'Divine Sunderer', true, '6632'),
    ('6653', 'Liandry''s Torment', true, '6653'),
    ('6655', 'Luden''s Echo', true, '6655'),
    ('6656', 'Everfrost', true, '6656'),
    ('6657', 'Rod of Ages', true, '6657'),
    ('6660', 'Bami''s Cinder', false, '6660'),
    ('6662', 'Iceborn Gauntlet', true, '6662'),
    ('6664', 'Hollow Radiance', true, '6664'),
    ('6665', 'Jak''Sho, The Protean', true, '6665'),
    ('6667', 'Radiant Virtue', true, '6667'),
    ('6670', 'Noonquiver', false, '6670'),
    ('6671', 'Galeforce', true, '6671'),
    ('6672', 'Kraken Slayer', true, '6672'),
    ('6673', 'Immortal Shieldbow', true, '6673'),
    ('6675', 'Navori Flickerblade', true, '6675'),
    ('6676', 'The Collector', true, '6676'),
    ('6677', 'Rageknife', false, '6677'),
    ('6690', 'Rectrix', false, '6690'),
    ('6691', 'Duskblade of Draktharr', true, '6691'),
    ('6692', 'Eclipse', true, '6692'),
    ('6693', 'Prowler''s Claw', true, '6693'),
    ('6694', 'Serylda''s Grudge', true, '6694'),
    ('6695', 'Serpent''s Fang', true, '6695'),
    ('6696', 'Axiom Arc', true, '6696'),
    ('6697', 'Hubris', true, '6697'),
    ('6698', 'Profane Hydra', true, '6698'),
    ('6699', 'Voltaic Cyclosword', true, '6699'),
    ('6700', 'Shield of the Rakkor', true, '6700'),
    ('6701', 'Opportunity', true, '6701'),
    ('6702', 'Scouting Ahead', false, '6702'),
    ('7050', 'Gangplank Placeholder', false, '7050'),
    ('8001', 'Anathema''s Chains', true, '8001'),
    ('8010', 'Bloodletter''s Curse', true, '8010'),
    ('8020', 'Abyssal Mask', true, '8020'),
    ('9168', 'Locked Weapon Slot', false, '9168'),
    ('9171', 'Cyclonic Slicers', false, '9171'),
    ('9172', 'YuumiBot', false, '9172'),
    ('9173', 'Radiant Field', false, '9173'),
    ('9174', 'Statikk Sword', false, '9174'),
    ('9175', 'Lioness''s Lament', false, '9175'),
    ('9176', 'Gatling Bunny-Guns', false, '9176'),
    ('9177', 'Searing Shortbow', false, '9177'),
    ('9178', 'The Annihilator', false, '9178'),
    ('9179', 'Battle Bunny Crossbow', false, '9179'),
    ('9180', 'UwU Blaster', false, '9180'),
    ('9181', 'Vortex Glove', false, '9181'),
    ('9183', 'Blade-o-rang', false, '9183'),
    ('9184', 'Bunny Mega-Blast', false, '9184'),
    ('9185', 'Anti-Shark Sea Mine', false, '9185'),
    ('9187', 'T.I.B.B.E.R.S', false, '9187'),
    ('9188', 'Ani-Mines', false, '9188'),
    ('9189', 'Final City Transit', false, '9189'),
    ('9190', 'Echoing Batblades', false, '9190'),
    ('9192', 'Paw Print Poisoner', false, '9192'),
    ('9193', 'Iceblast Armor', false, '9193'),
    ('9271', 'Unceasing Cyclone', false, '9271'),
    ('9272', 'YuumiBot_Final_FINAL', false, '9272'),
    ('9273', 'Explosive Embrace', false, '9273'),
    ('9274', 'Prumbis''s Electrocarver', false, '9274'),
    ('9275', 'Enveloping Light', false, '9275'),
    ('9276', 'Double Bun-Bun Barrage', false, '9276'),
    ('9277', 'Evolved Embershot', false, '9277'),
    ('9278', 'Animapocalypse', false, '9278'),
    ('9279', 'Bunny Prime Ballista', false, '9279'),
    ('9280', 'OwO Blaster', false, '9280'),
    ('9281', 'Tempest''s Gauntlet', false, '9281'),
    ('9283', 'Quad-o-rang', false, '9283'),
    ('9284', 'Rapid Rabbit Raindown', false, '9284'),
    ('9285', 'Neverending Mobstomper', false, '9285'),
    ('9287', 'T.I.B.B.E.R.S (B.E.E.G Edition)', false, '9287'),
    ('9288', 'Jinx''s Tri-Namite', false, '9288'),
    ('9289', 'FC Limited Express', false, '9289'),
    ('9290', 'Vayne''s Chromablades', false, '9290'),
    ('9292', 'Bearfoot Chem-Dispenser', false, '9292'),
    ('9293', 'Deep Freeze', false, '9293'),
    ('9300', 'Meow Meow', false, '9300'),
    ('9301', 'Shield Slam', false, '9301'),
    ('9302', 'Sound Wave', false, '9302'),
    ('9303', 'Pillory Swipe', false, '9303'),
    ('9304', 'Steel Tempest', false, '9304'),
    ('9305', 'Tentacle Slam', false, '9305'),
    ('9306', 'Winged Dagger', false, '9306'),
    ('9307', 'Guiding Hex', false, '9307'),
    ('9308', 'Bunny Hop', false, '9308'),
    ('9400', 'Battle Cat Barrage', false, '9400'),
    ('9401', 'Light of the Lion', false, '9401'),
    ('9402', 'Anima Echo', false, '9402'),
    ('9403', 'Savage Slice', false, '9403'),
    ('9404', 'Wandering Storms', false, '9404'),
    ('9405', 'Grizzly Smash', false, '9405'),
    ('9406', 'Lover''s Ricochet', false, '9406'),
    ('9407', 'Hopped-Up Hex', false, '9407'),
    ('9408', 'Carrot Crash', false, '9408'),
    ('123430', 'Rite of Ruin', true, '123430'),
    ('124011', 'Sword of Blossoming Dawn', true, '124011'),
    ('126697', 'Hubris', true, '126697'),
    ('220000', 'Stat Bonus', false, '220000'),
    ('220001', 'Legendary Fighter Item', false, '220001'),
    ('220002', 'Legendary Marksman Item', false, '220002'),
    ('220003', 'Legendary Assassin Item', false, '220003'),
    ('220004', 'Legendary Mage Item', false, '220004'),
    ('220005', 'Legendary Tank Item', false, '220005'),
    ('220006', 'Legendary Support Item', false, '220006'),
    ('220007', 'Prismatic Item', false, '220007'),
    ('220008', 'Anvil Voucher', false, '220008'),
    ('220009', 'Gold Stat Anvil Voucher', false, '220009'),
    ('220010', 'Prismatic Stat Voucher', false, '220010'),
    ('220011', 'Bravery Voucher', false, '220011'),
    ('220012', 'Shardblade', false, '220012'),
    ('220013', 'Poro-Snax', false, '220013'),
    ('221011', 'Giant''s Belt', false, '221011'),
    ('221026', 'Blasting Wand', false, '221026'),
    ('221031', 'Chain Vest', false, '221031'),
    ('221038', 'B. F. Sword', false, '221038'),
    ('221043', 'Recurve Bow', false, '221043'),
    ('221053', 'Vampiric Scepter', false, '221053'),
    ('221057', 'Negatron Cloak', false, '221057'),
    ('221058', 'Needlessly Large Rod', false, '221058'),
    ('222022', 'Glowing Mote', false, '222022'),
    ('222051', 'Guardian''s Horn', false, '222051'),
    ('222065', 'Shurelya''s Battlesong', true, '222065'),
    ('222141', 'Cappa Juice', false, '222141'),
    ('222502', 'Unending Despair', true, '222502'),
    ('222503', 'Blackfire Torch', true, '222503'),
    ('222504', 'Kaenic Rookern', true, '222504'),
    ('222510', 'Dusk and Dawn', true, '222510'),
    ('222512', 'Fiendhunter Bolts', true, '222512'),
    ('222517', 'Endless Hunger', true, '222517'),
    ('222522', 'Actualizer', true, '222522'),
    ('222523', 'Hexoptics C44', true, '222523'),
    ('222524', 'Bandlepipes', true, '222524'),
    ('222525', 'Protoplasm Harness', true, '222525'),
    ('222526', 'Whispering Circlet', true, '222530'),
    ('222530', 'Diadem of Songs', true, '222530'),
    ('223001', 'Evenshroud', true, '223001'),
    ('223002', 'Trailblazer', true, '223002'),
    ('223003', 'Archangel''s Staff', true, '223040'),
    ('223004', 'Manamune', true, '223042'),
    ('223005', 'Ghostcrawlers', false, '223005'),
    ('223006', 'Berserker''s Greaves', false, '223006'),
    ('223008', 'Gluttonous Greaves', false, '223008'),
    ('223009', 'Boots of Swiftness', false, '223009'),
    ('223011', 'Chemtech Putrifier', true, '223011'),
    ('223020', 'Sorcerer''s Shoes', false, '223020'),
    ('223026', 'Guardian Angel', true, '223026'),
    ('223031', 'Infinity Edge', true, '223031'),
    ('223032', 'Yun Tal Wildarrows', true, '223032'),
    ('223033', 'Mortal Reminder', true, '223033'),
    ('223036', 'Lord Dominik''s Regards', true, '223036'),
    ('223039', 'Atma''s Reckoning', true, '223039'),
    ('223040', 'Seraph''s Embrace', true, '223040'),
    ('223042', 'Muramana', true, '223042'),
    ('223046', 'Phantom Dancer', true, '223046'),
    ('223047', 'Plated Steelcaps', false, '223047'),
    ('223050', 'Zeke''s Convergence', true, '223050'),
    ('223053', 'Sterak''s Gage', true, '223053'),
    ('223057', 'Sheen', false, '223057'),
    ('223065', 'Spirit Visage', true, '223065'),
    ('223067', 'Kindlegem', false, '223067'),
    ('223068', 'Sunfire Aegis', true, '223068'),
    ('223069', 'Void Immolation', true, '223069'),
    ('223071', 'Black Cleaver', true, '223071'),
    ('223072', 'Bloodthirster', true, '223072'),
    ('223073', 'Experimental Hexplate', true, '223073'),
    ('223074', 'Ravenous Hydra', true, '223074'),
    ('223075', 'Thornmail', true, '223075'),
    ('223078', 'Trinity Force', true, '223078'),
    ('223084', 'Heartsteel', true, '223084'),
    ('223085', 'Runaan''s Hurricane', true, '223085'),
    ('223087', 'Statikk Shiv', true, '223087'),
    ('223089', 'Rabadon''s Deathcap', true, '223089'),
    ('223091', 'Wit''s End', true, '223091'),
    ('223094', 'Rapid Firecannon', true, '223094'),
    ('223095', 'Stormrazor', true, '223095'),
    ('223100', 'Lich Bane', true, '223100'),
    ('223102', 'Banshee''s Veil', true, '223102'),
    ('223105', 'Aegis of the Legion', false, '223105'),
    ('223107', 'Redemption', true, '223107'),
    ('223109', 'Knight''s Vow', true, '223109'),
    ('223110', 'Frozen Heart', true, '223110'),
    ('223111', 'Mercury''s Treads', false, '223111'),
    ('223112', 'Guardian''s Orb', false, '223112'),
    ('223115', 'Nashor''s Tooth', true, '223115'),
    ('223116', 'Rylai''s Crystal Scepter', true, '223116'),
    ('223118', 'Malignance', true, '223118'),
    ('223119', 'Winter''s Approach', true, '223121'),
    ('223121', 'Fimbulwinter', true, '223121'),
    ('223124', 'Guinsoo''s Rageblade', true, '223124'),
    ('223135', 'Void Staff', true, '223135'),
    ('223137', 'Cryptbloom', true, '223137'),
    ('223139', 'Mercurial Scimitar', true, '223139'),
    ('223142', 'Youmuu''s Ghostblade', true, '223142'),
    ('223143', 'Randuin''s Omen', true, '223143'),
    ('223146', 'Hextech Gunblade', true, '223146'),
    ('223152', 'Hextech Rocketbelt', true, '223152'),
    ('223153', 'Blade of The Ruined King', true, '223153'),
    ('223156', 'Maw of Malmortius', true, '223156'),
    ('223157', 'Zhonya''s Hourglass', true, '223157'),
    ('223158', 'Ionian Boots of Lucidity', false, '223158'),
    ('223161', 'Spear of Shojin', true, '223161'),
    ('223165', 'Morellonomicon', true, '223165'),
    ('223172', 'Zephyr', true, '223172'),
    ('223177', 'Guardian''s Blade', false, '223177'),
    ('223181', 'Hullbreaker', true, '223181'),
    ('223184', 'Guardian''s Hammer', false, '223184'),
    ('223185', 'Guardian''s Dirk', false, '223185'),
    ('223190', 'Locket of the Iron Solari', true, '223190'),
    ('223193', 'Gargoyle Stoneplate', true, '223193'),
    ('223222', 'Mikael''s Blessing', true, '223222'),
    ('223302', 'Terminus', true, '223302'),
    ('223504', 'Ardent Censer', true, '223504'),
    ('223508', 'Essence Reaver', true, '223508'),
    ('223742', 'Dead Man''s Plate', true, '223742'),
    ('223748', 'Titanic Hydra', true, '223748'),
    ('223814', 'Edge of Night', true, '223814'),
    ('224004', 'Spectral Cutlass', true, '224004'),
    ('224005', 'Imperial Mandate', true, '224005'),
    ('224401', 'Force of Nature', true, '224401'),
    ('224403', 'The Golden Spatula', true, '224403'),
    ('224628', 'Horizon Focus', true, '224628'),
    ('224629', 'Cosmic Drive', true, '224629'),
    ('224633', 'Riftmaker', true, '224633'),
    ('224636', 'Night Harvester', true, '224636'),
    ('224637', 'Demonic Embrace', true, '224637'),
    ('224644', 'Crown of the Shattered Queen', true, '224644'),
    ('224645', 'Shadowflame', true, '224645'),
    ('224646', 'Stormsurge', true, '224646'),
    ('226035', 'Silvermere Dawn', true, '226035'),
    ('226333', 'Death''s Dance', true, '226333'),
    ('226609', 'Chempunk Chainsword', true, '226609'),
    ('226610', 'Sundered Sky', true, '226610'),
    ('226616', 'Staff of Flowing Water', true, '226616'),
    ('226617', 'Moonstone Renewer', true, '226617'),
    ('226620', 'Echoes of Helia', true, '226620'),
    ('226621', 'Dawncore', true, '226621'),
    ('226630', 'Goredrinker', true, '226630'),
    ('226631', 'Stridebreaker', true, '226631'),
    ('226632', 'Divine Sunderer', true, '226632'),
    ('226653', 'Liandry''s Anguish', true, '226653'),
    ('226655', 'Luden''s Echo', true, '226655'),
    ('226656', 'Everfrost', true, '226656'),
    ('226657', 'Rod of Ages', true, '226657'),
    ('226660', 'Item_226660_Name', false, '226660'),
    ('226662', 'Iceborn Gauntlet', true, '226662'),
    ('226664', 'Hollow Radiance', true, '226664'),
    ('226665', 'Jak''Sho, The Protean', true, '226665'),
    ('226667', 'Radiant Virtue', true, '226667'),
    ('226668', 'Ultra Hydra', true, '226668'),
    ('226671', 'Galeforce', true, '226671'),
    ('226672', 'Kraken Slayer', true, '226672'),
    ('226673', 'Immortal Shieldbow', true, '226673'),
    ('226675', 'Navori Flickerblades', true, '226675'),
    ('226676', 'The Collector', true, '226676'),
    ('226691', 'Duskblade of Draktharr', true, '226691'),
    ('226692', 'Eclipse', true, '226692'),
    ('226693', 'Prowler''s Claw', true, '226693'),
    ('226694', 'Serylda''s Grudge', true, '226694'),
    ('226695', 'Serpent''s Fang', true, '226695'),
    ('226696', 'Axiom Arc', true, '226696'),
    ('226697', 'Hubris', true, '226697'),
    ('226698', 'Profane Hydra', true, '226698'),
    ('226699', 'Voltaic Cyclosword', true, '226699'),
    ('226701', 'Opportunity', true, '226701'),
    ('228001', 'Anathema''s Chains', true, '228001'),
    ('228002', 'Wooglet''s Witchcap', true, '228002'),
    ('228003', 'Deathblade', true, '228003'),
    ('228004', 'Adaptive Helm', true, '228004'),
    ('228005', 'Obsidian Cleaver', true, '228005'),
    ('228006', 'Sanguine Blade', true, '228006'),
    ('228008', 'Runeglaive', true, '228008'),
    ('228009', 'Multitool', false, '228009'),
    ('228020', 'Abyssal Mask', true, '228020'),
    ('322065', 'Shurelya''s Battlesong', true, '322065'),
    ('322526', 'Whispering Circlet', true, '322530'),
    ('322530', 'Diadem of Songs', true, '322530'),
    ('323002', 'Trailblazer', true, '323002'),
    ('323003', 'Archangel''s Staff', true, '323040'),
    ('323004', 'Manamune', true, '323042'),
    ('323040', 'Seraph''s Embrace', true, '323040'),
    ('323042', 'Muramana', true, '323042'),
    ('323050', 'Zeke''s Convergence', true, '323050'),
    ('323070', 'Tear of the Goddess', false, '323070'),
    ('323075', 'Thornmail', true, '323075'),
    ('323107', 'Redemption', true, '323107'),
    ('323109', 'Knight''s Vow', true, '323109'),
    ('323110', 'Frozen Heart', true, '323110'),
    ('323119', 'Winter''s Approach', true, '323121'),
    ('323121', 'Fimbulwinter', true, '323121'),
    ('323190', 'Locket of the Iron Solari', true, '323190'),
    ('323222', 'Mikael''s Blessing', true, '323222'),
    ('323504', 'Ardent Censer', true, '323504'),
    ('324005', 'Imperial Mandate', true, '324005'),
    ('326616', 'Staff of Flowing Water', true, '326616'),
    ('326617', 'Moonstone Renewer', true, '326617'),
    ('326620', 'Echoes of Helia', true, '326620'),
    ('326621', 'Dawncore', true, '326621'),
    ('326657', 'Rod of Ages', true, '326657'),
    ('328020', 'Abyssal Mask', true, '328020'),
    ('443054', 'Darksteel Talons', true, '443054'),
    ('443055', 'Fulmination', true, '443055'),
    ('443056', 'Demon King''s Crown', true, '443056'),
    ('443058', 'Shield of Molten Stone', true, '443058'),
    ('443059', 'Cloak of Starry Night', true, '443059'),
    ('443060', 'Sword of the Divine', true, '443060'),
    ('443061', 'Force Of Entropy', true, '443061'),
    ('443062', 'Sanguine Gift', true, '443062'),
    ('443063', 'Eleisa''s Miracle', true, '443063'),
    ('443064', 'Talisman Of Ascension', true, '443064'),
    ('443069', 'Hamstringer', true, '443069'),
    ('443079', 'Turbo Chemtank', true, '443079'),
    ('443080', 'Twin Mask', true, '443080'),
    ('443081', 'Hexbolt Companion', true, '443081'),
    ('443083', 'Warmog''s Armor', true, '443083'),
    ('443090', 'Reaper''s Toll', true, '443090'),
    ('443193', 'Gargoyle Stoneplate', true, '443193'),
    ('444636', 'Night Harvester', true, '444636'),
    ('444637', 'Demonic Embrace', true, '444637'),
    ('444644', 'Crown of the Shattered Queen', true, '444644'),
    ('446632', 'Divine Sunderer', true, '446632'),
    ('446656', 'Everfrost', true, '446656'),
    ('446667', 'Radiant Virtue', true, '446667'),
    ('446671', 'Galeforce', true, '446671'),
    ('446691', 'Duskblade of Draktharr', true, '446691'),
    ('446693', 'Prowler''s Claw', true, '446693'),
    ('447100', 'Mirage Blade', true, '447100'),
    ('447101', 'Gambler''s Blade', true, '447101'),
    ('447102', 'Reality Fracture', true, '447102'),
    ('447103', 'Hemomancer''s Helm', true, '447103'),
    ('447104', 'Innervating Locket', true, '447104'),
    ('447105', 'Empyrean Promise', true, '447105'),
    ('447106', 'Dragonheart', true, '447106'),
    ('447107', 'Decapitator', true, '447107'),
    ('447108', 'Runecarver', true, '447108'),
    ('447109', 'Cruelty', true, '447109'),
    ('447110', 'Moonflair Spellblade', true, '447110'),
    ('447111', 'Overlord''s Bloodmail', true, '447111'),
    ('447112', 'Flesheater', true, '447112'),
    ('447113', 'Detonation Orb', true, '447113'),
    ('447114', 'Reverberation', true, '447114'),
    ('447115', 'Regicide', true, '447115'),
    ('447116', 'Kinkou Jitte', true, '447116'),
    ('447118', 'Pyromancer''s Cloak', true, '447118'),
    ('447119', 'Lightning Rod', true, '447119'),
    ('447120', 'Diamond-Tipped Spear', true, '447120'),
    ('447121', 'Twilight''s Edge', true, '447121'),
    ('447122', 'Black Hole Gauntlet', true, '447122'),
    ('447123', 'Puppeteer', true, '447123'),
    ('663039', 'Atma''s Reckoning', true, '663039'),
    ('663056', 'Demon King''s Crown', true, '663056'),
    ('663058', 'Shield of Molten Stone', true, '663058'),
    ('663059', 'Cloak of Starry Night', true, '663059'),
    ('663060', 'Sword of the Divine', true, '663060'),
    ('663064', 'Veigar''s Talisman of Ascension', false, '663064'),
    ('663146', 'Hextech Gunblade', true, '663146'),
    ('663172', 'Zephyr', true, '663172'),
    ('663193', 'Gargoyle Stoneplate', true, '663193'),
    ('664011', 'Sword of Blossoming Dawn', true, '664011'),
    ('664403', 'The Golden Spatula', true, '664403'),
    ('664644', 'Crown of the Shattered Queen', true, '664644'),
    ('667101', 'Gambler''s Blade', true, '667101'),
    ('667109', 'Cruelty', true, '667109'),
    ('667112', 'Flesheater', true, '667112'),
    ('667666', 'The Collector', true, '667666'),
    ('771001', 'Boots of Speed', false, '771001'),
    ('771004', 'Faerie Charm', false, '771004'),
    ('771006', 'Rejuvenation Bead', false, '771006'),
    ('771011', 'Giant''s Belt', false, '771011'),
    ('771018', 'Cloak of Agility', false, '771018'),
    ('771026', 'Blasting Wand', false, '771026'),
    ('771027', 'Sapphire Crystal', false, '771027'),
    ('771028', 'Ruby Crystal', false, '771028'),
    ('771029', 'Cloth Armor', false, '771029'),
    ('771031', 'Chain Vest', false, '771031'),
    ('771033', 'Null-Magic Mantle', false, '771033'),
    ('771036', 'Long Sword', false, '771036'),
    ('771037', 'Pickaxe', false, '771037'),
    ('771038', 'B. F. Sword', false, '771038'),
    ('771039', 'Hunter''s Machete', false, '771039'),
    ('771042', 'Dagger', false, '771042'),
    ('771043', 'Recurve Bow', false, '771043'),
    ('771051', 'Brawler''s Gloves', false, '771051'),
    ('771052', 'Amplifying Tome', false, '771052'),
    ('771053', 'Vampiric Scepter', false, '771053'),
    ('771054', 'Doran''s Shield', false, '771054'),
    ('771055', 'Doran''s Blade', false, '771055'),
    ('771056', 'Doran''s Ring', false, '771056'),
    ('771057', 'Negatron Cloak', false, '771057'),
    ('771058', 'Needlessly Large Rod', false, '771058'),
    ('771080', 'Spirit Stone', false, '771080'),
    ('771500', 'Penetrating Bullets', false, '771500'),
    ('772001', 'Recall', false, '772001'),
    ('772003', 'Health Potion', false, '772003'),
    ('772004', 'Mana Potion', false, '772004'),
    ('772009', 'Total Biscuit of Rejuvenation', false, '772009'),
    ('772037', 'Elixir of Fortitude', false, '772037'),
    ('772038', 'Elixir of Agility', false, '772038'),
    ('772039', 'Elixir of Brilliance', false, '772039'),
    ('772041', 'Crystalline Flask', false, '772041'),
    ('772042', 'Oracle''s Elixir', false, '772042'),
    ('772043', 'Vision Ward', false, '772043'),
    ('772044', 'Sight Ward', false, '772044'),
    ('772045', 'Ruby Sightstone', false, '772045'),
    ('772049', 'Sightstone', false, '772049'),
    ('772050', 'Explorer''s Ward', false, '772050'),
    ('772139', 'AP Rune Replacer', false, '772139'),
    ('772140', 'AD Rune Replacer', false, '772140'),
    ('773001', 'Abyssal Scepter', true, '773001'),
    ('773003', 'Archangel''s Staff', true, '773003'),
    ('773004', 'Manamune', true, '773042'),
    ('773005', 'Atma''s Impaler', true, '773005'),
    ('773006', 'Berserker''s Greaves', false, '773006'),
    ('773009', 'Boots of Swiftness', false, '773009'),
    ('773010', 'Catalyst the Protector', false, '773010'),
    ('773020', 'Sorcerer''s Shoes', false, '773020'),
    ('773022', 'Frozen Mallet', true, '773022'),
    ('773023', 'Twin Shadows', true, '773023'),
    ('773024', 'Glacial Shroud', false, '773024'),
    ('773025', 'Iceborn Gauntlet', true, '773025'),
    ('773026', 'Guardian Angel', true, '773026'),
    ('773027', 'Rod of Ages', true, '773027'),
    ('773028', 'Chalice of Harmony', false, '773028'),
    ('773031', 'Infinity Edge', true, '773031'),
    ('773035', 'Last Whisper', true, '773035'),
    ('773037', 'Mana Manipulator', false, '773037'),
    ('773040', 'Seraph''s Embrace', false, '773040'),
    ('773041', 'Mejai''s Soulstealer', false, '773041'),
    ('773042', 'Muramana', true, '773042'),
    ('773044', 'Phage', false, '773044'),
    ('773046', 'Phantom Dancer', true, '773046'),
    ('773047', 'Ninja Tabi', false, '773047'),
    ('773050', 'Stark''s Fervor', true, '773050'),
    ('773052', 'Emblem of Valor', false, '773052'),
    ('773056', 'Ohmwrecker', true, '773056'),
    ('773057', 'Sheen', false, '773057'),
    ('773060', 'Banner of Command', true, '773060'),
    ('773063', 'Soul Shroud', true, '773063'),
    ('773064', 'Force of Nature', true, '773064'),
    ('773065', 'Spirit Visage', true, '773065'),
    ('773067', 'Kindlegem', false, '773067'),
    ('773068', 'Sunfire Cape', true, '773068'),
    ('773069', 'Shurelya''s Reverie', true, '773069'),
    ('773070', 'Tear of the Goddess', false, '773070'),
    ('773071', 'The Black Cleaver', true, '773071'),
    ('773072', 'The Bloodthirster', true, '773072'),
    ('773073', 'Stack of Sunfire Capes', true, '773073'),
    ('773074', 'Ravenous Hydra', true, '773074'),
    ('773075', 'Thornmail', true, '773075'),
    ('773077', 'Tiamat', false, '773077'),
    ('773078', 'Trinity Force', true, '773078'),
    ('773082', 'Warden''s Mail', false, '773082'),
    ('773083', 'Warmog''s Armor', true, '773083'),
    ('773084', 'Innervating Locket', true, '773084'),
    ('773085', 'Runaan''s Hurricane', true, '773085'),
    ('773086', 'Zeal', false, '773086'),
    ('773087', 'Statikk Shiv', true, '773087'),
    ('773089', 'Rabadon''s Deathcap', true, '773089'),
    ('773091', 'Wit''s End', true, '773091'),
    ('773092', 'Shard of True Ice', true, '773092'),
    ('773093', 'Avarice Blade', false, '773093'),
    ('773096', 'Philosopher''s Stone', false, '773096'),
    ('773098', 'Lucky Pick', false, '773098'),
    ('773100', 'Lich Bane', true, '773100'),
    ('773101', 'Stinger', false, '773101'),
    ('773102', 'Banshee''s Veil', true, '773102'),
    ('773105', 'Aegis of the Legion', false, '773105'),
    ('773106', 'Madred''s Razors', false, '773106'),
    ('773107', 'Runic Bulwark', true, '773107'),
    ('773108', 'Fiendish Codex', false, '773108'),
    ('773109', 'Madred''s Bloodrazor', true, '773109'),
    ('773110', 'Frozen Heart', true, '773110'),
    ('773111', 'Mercury''s Treads', false, '773111'),
    ('773114', 'Malady', true, '773114'),
    ('773115', 'Nashor''s Tooth', true, '773115'),
    ('773116', 'Rylai''s Crystal Scepter', true, '773116'),
    ('773117', 'Boots of Mobility', false, '773117'),
    ('773123', 'Executioner''s Calling', true, '773123'),
    ('773124', 'Guinsoo''s Rageblade', true, '773124'),
    ('773128', 'Deathfire Grasp', true, '773128'),
    ('773131', 'Sword of the Divine', true, '773131'),
    ('773132', 'Heart of Gold', false, '773132'),
    ('773134', 'The Brutalizer', false, '773134'),
    ('773135', 'Void Staff', true, '773135'),
    ('773136', 'Haunting Guise', false, '773136'),
    ('773138', 'Leviathan', false, '773138'),
    ('773139', 'Mercurial Scimitar', true, '773139'),
    ('773140', 'Quicksilver Sash', false, '773140'),
    ('773141', 'Sword of the Occult', false, '773141'),
    ('773142', 'Youmuu''s Ghostblade', true, '773142'),
    ('773143', 'Randuin''s Omen', true, '773143'),
    ('773144', 'Bilgewater Cutlass', false, '773144'),
    ('773145', 'Hextech Revolver', false, '773145'),
    ('773146', 'Hextech Gunblade', true, '773146'),
    ('773151', 'Liandry''s Torment', true, '773151'),
    ('773152', 'Will of the Ancients', true, '773152'),
    ('773153', 'Blade of The Ruined King', true, '773153'),
    ('773154', 'Wriggle''s Lantern', true, '773160'),
    ('773155', 'Hexdrinker', false, '773155'),
    ('773156', 'Maw of Malmortius', true, '773156'),
    ('773157', 'Zhonya''s Hourglass', true, '773157'),
    ('773158', 'Ionian Boots of Lucidity', false, '773158'),
    ('773160', 'Feral Flare', true, '773160'),
    ('773161', 'Moonflair Spellblade', true, '773161'),
    ('773162', 'Cloak and Dagger', false, '773162'),
    ('773165', 'Morellonomicon', true, '773165'),
    ('773172', 'Zephyr', true, '773172'),
    ('773173', 'Eleisa''s Miracle', false, '773173'),
    ('773174', 'Shushei''s Mana Jug', true, '773174'),
    ('773178', 'Ionic Spark', true, '773178'),
    ('773190', 'Locket of the Iron Solari', true, '773190'),
    ('773191', 'Seeker''s Armguard', false, '773191'),
    ('773206', 'Spirit of the Spectral Wraith', true, '773206'),
    ('773207', 'Spirit of the Ancient Golem', true, '773207'),
    ('773209', 'Spirit of the Elder Lizard', true, '773209'),
    ('773211', 'Spectre''s Cowl', false, '773211'),
    ('773222', 'Mikael''s Crucible', true, '773222'),
    ('773340', 'Yellow Trinket', false, '773340'),
    ('773348', 'Red Trinket', false, '773348'),
    ('773504', 'Ardent Censer', true, '773504'),
    ('773512', 'Zz''Rot Portal', true, '773512'),
    ('773513', 'Prototype Hex Core', false, '773513'),
    ('773514', 'Hex Core mk-1', false, '773514'),
    ('773515', 'Hex Core mk-2', false, '773515'),
    ('773516', 'Perfect Hex Core', true, '773516'),
    ('773517', 'Eggnog', false, '773517'),
    ('773518', 'Bag of Tea', false, '773518'),
    ('773519', 'Candy Corn', false, '773519'),
    ('773521', 'Health Potion', false, '773521'),
    ('994403', 'Golden Spatula', true, '994403')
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
catalog_lookup AS MATERIALIZED (
  SELECT
    (SELECT jsonb_object_agg(ci.item_id, true) FROM catalog_items ci WHERE ci.is_finished) AS fin_set,
    (SELECT jsonb_object_agg(ci.item_id, true) FROM catalog_items ci) AS known_item_set,
    (SELECT jsonb_object_agg(ca.augment_slug, true) FROM catalog_augments ca) AS known_aug_set
),
raw_participants AS MATERIALIZED (
  SELECT
    tp.champion_slug,
    tp.item_ids,
    tp.augment_slugs
  FROM telemetry_participants tp
  JOIN telemetry_matches tm
    ON tm.game_hash = tp.game_hash
  WHERE tm.patch = (SELECT target_patch FROM params)
    AND tp.champion_slug IS NOT NULL
    AND (
      (SELECT target_champions FROM params) IS NULL
      OR tp.champion_slug = ANY((SELECT target_champions FROM params)::text[])
    )
),
champ_universe AS (
  SELECT DISTINCT u.champion_slug
  FROM params p
  CROSS JOIN LATERAL unnest(p.target_champions) AS u(champion_slug)
  WHERE p.target_champions IS NOT NULL
  UNION
  SELECT DISTINCT rp.champion_slug
  FROM raw_participants rp
),
champs AS MATERIALIZED (
  SELECT
    ROW_NUMBER() OVER (ORDER BY cu.champion_slug ASC)::smallint AS champ_id,
    cu.champion_slug
  FROM champ_universe cu
),
prepared_rows AS MATERIALIZED (
  SELECT
    c.champ_id,
    ip.fin_items,
    (cardinality(ip.fin_items) >= (SELECT min_finished_items_per_row FROM params)) AS is_eligible,
    ip.unk_items,
    ap.clean_augments,
    ap.unk_augments
  FROM raw_participants rp
  JOIN champs c
    ON c.champion_slug = rp.champion_slug
  CROSS JOIN catalog_lookup cl
  CROSS JOIN LATERAL (
    SELECT
      COALESCE(
        array_agg(DISTINCT u.item_id ORDER BY u.item_id)
          FILTER (WHERE (cl.fin_set -> u.item_id) IS NOT NULL),
        ARRAY[]::text[]
      ) AS fin_items,
      COALESCE(
        array_agg(DISTINCT u.item_id ORDER BY u.item_id)
          FILTER (WHERE (cl.known_item_set -> u.item_id) IS NULL),
        ARRAY[]::text[]
      ) AS unk_items
    FROM unnest(COALESCE(rp.item_ids, ARRAY[]::text[])) AS u(item_id)
    WHERE u.item_id IS NOT NULL
      AND u.item_id <> ''
  ) ip
  CROSS JOIN LATERAL (
    SELECT
      COALESCE(
        array_agg(DISTINCT a.aug_slug ORDER BY a.aug_slug),
        ARRAY[]::text[]
      ) AS clean_augments,
      COALESCE(
        array_agg(DISTINCT a.aug_slug ORDER BY a.aug_slug)
          FILTER (WHERE (cl.known_aug_set -> a.aug_slug) IS NULL),
        ARRAY[]::text[]
      ) AS unk_augments
    FROM unnest(COALESCE(rp.augment_slugs, ARRAY[]::text[])) AS a(aug_slug)
    WHERE a.aug_slug IS NOT NULL
      AND a.aug_slug <> ''
      AND a.aug_slug !~ '^roster-'
  ) ap
),
champ_totals AS MATERIALIZED (
  SELECT
    c.champ_id,
    c.champion_slug,
    COUNT(pr.champ_id)::int AS total_rows,
    COUNT(pr.champ_id) FILTER (WHERE pr.is_eligible)::int AS eligible_rows,
    COUNT(pr.champ_id) FILTER (WHERE NOT pr.is_eligible)::int AS insufficient_item_rows
  FROM champs c
  LEFT JOIN prepared_rows pr
    ON pr.champ_id = c.champ_id
  GROUP BY c.champ_id, c.champion_slug
),
unknown_item_counts AS (
  SELECT
    pr.champ_id,
    u.item_id,
    COUNT(*)::int AS item_rows
  FROM prepared_rows pr
  CROSS JOIN LATERAL unnest(pr.unk_items) AS u(item_id)
  WHERE cardinality(pr.unk_items) > 0
  GROUP BY pr.champ_id, u.item_id
),
unknown_augment_counts AS (
  SELECT
    pr.champ_id,
    u.aug_slug AS augment_slug,
    COUNT(*)::int AS aug_rows
  FROM prepared_rows pr
  CROSS JOIN LATERAL unnest(pr.unk_augments) AS u(aug_slug)
  WHERE cardinality(pr.unk_augments) > 0
  GROUP BY pr.champ_id, u.aug_slug
),
-- Compress eligible participant rows into unique sorted finished-item baskets per champion
champ_baskets AS MATERIALIZED (
  SELECT
    pr.champ_id,
    ROW_NUMBER() OVER (
      PARTITION BY pr.champ_id
      ORDER BY COUNT(*) DESC, pr.fin_items ASC
    )::int AS basket_id,
    pr.fin_items,
    COUNT(*)::int AS basket_rows
  FROM prepared_rows pr
  JOIN champ_totals ct
    ON ct.champ_id = pr.champ_id
  WHERE pr.is_eligible
    AND ct.eligible_rows >= (SELECT min_champion_eligible_rows FROM params)
  GROUP BY pr.champ_id, pr.fin_items
),
-- Canonical finished-item occurrences per basket (groups Tear base/evolved pairs such as 3004/3042)
champ_basket_canon_items AS MATERIALIZED (
  SELECT DISTINCT
    cb.champ_id,
    cb.basket_id,
    cb.basket_rows,
    cat.canonical_id AS canon_id
  FROM champ_baskets cb
  CROSS JOIN LATERAL unnest(cb.fin_items) AS u(item_id)
  JOIN catalog_items cat
    ON cat.item_id = u.item_id
),
champ_canon_totals AS MATERIALIZED (
  SELECT
    cbci.champ_id,
    cbci.canon_id,
    SUM(cbci.basket_rows)::int AS canon_rows,
    SUM(cbci.basket_rows)::numeric / NULLIF(ct.eligible_rows, 0) AS canon_elig_share
  FROM champ_basket_canon_items cbci
  JOIN champ_totals ct
    ON ct.champ_id = cbci.champ_id
  GROUP BY cbci.champ_id, cbci.canon_id, ct.eligible_rows
),
champ_canon_items AS MATERIALIZED (
  SELECT
    champ_id,
    canon_id
  FROM champ_canon_totals
),
-- Raw finished-item counts on eligible rows and 124-bit bitmask assignment per candidate item
raw_cand_items AS (
  SELECT
    cb.champ_id,
    u.item_id,
    cat.canonical_id,
    SUM(cb.basket_rows)::int AS item_rows,
    SUM(cb.basket_rows)::numeric / NULLIF(ct.eligible_rows, 0) AS item_elig_share,
    (ROW_NUMBER() OVER (
      PARTITION BY cb.champ_id
      ORDER BY SUM(cb.basket_rows) DESC, u.item_id ASC
    ) - 1)::int AS bit_pos,
    ROW_NUMBER() OVER (
      PARTITION BY cb.champ_id
      ORDER BY SUM(cb.basket_rows) ASC, u.item_id ASC
    )::smallint AS pop_rank
  FROM champ_baskets cb
  CROSS JOIN LATERAL unnest(cb.fin_items) AS u(item_id)
  JOIN catalog_items cat
    ON cat.item_id = u.item_id
  JOIN champ_totals ct
    ON ct.champ_id = cb.champ_id
  GROUP BY cb.champ_id, u.item_id, cat.canonical_id, ct.eligible_rows
  HAVING SUM(cb.basket_rows) >= (SELECT min_item_rows FROM params)
     AND (SUM(cb.basket_rows)::numeric / NULLIF(ct.eligible_rows, 0)) >= (SELECT min_item_share FROM params)
),
cand_items AS MATERIALIZED (
  SELECT
    rci.champ_id,
    rci.item_id,
    rci.canonical_id,
    rci.item_rows,
    rci.item_elig_share,
    (ct.eligible_rows::numeric / NULLIF(rci.item_rows, 0)) AS inv_share,
    rci.bit_pos,
    rci.pop_rank,
    CASE WHEN rci.bit_pos < 62 THEN (1::bigint << rci.bit_pos) ELSE 0::bigint END AS mask_lo,
    CASE WHEN rci.bit_pos >= 62 THEN (1::bigint << (rci.bit_pos - 62)) ELSE 0::bigint END AS mask_hi
  FROM raw_cand_items rci
  JOIN champ_totals ct
    ON ct.champ_id = rci.champ_id
  WHERE rci.bit_pos < 124
),
basket_masks AS MATERIALIZED (
  SELECT
    cb.champ_id,
    cb.basket_id,
    cb.fin_items,
    cb.basket_rows,
    COALESCE(bm.mask_lo, 0::bigint) AS mask_lo,
    COALESCE(bm.mask_hi, 0::bigint) AS mask_hi,
    COALESCE(bm.cand_ranks, ARRAY[]::smallint[]) AS cand_ranks
  FROM champ_baskets cb
  LEFT JOIN LATERAL (
    SELECT
      bit_or(ci.mask_lo) AS mask_lo,
      bit_or(ci.mask_hi) AS mask_hi,
      array_agg(ci.pop_rank ORDER BY ci.pop_rank ASC) AS cand_ranks
    FROM unnest(cb.fin_items) AS u(item_id)
    JOIN cand_items ci
      ON ci.champ_id = cb.champ_id
     AND ci.item_id = u.item_id
  ) bm ON true
),
masked_baskets AS MATERIALIZED (
  SELECT
    bm.champ_id,
    ROW_NUMBER() OVER (
      PARTITION BY bm.champ_id
      ORDER BY SUM(bm.basket_rows) DESC, bm.mask_lo ASC, bm.mask_hi ASC
    )::int AS mb_id,
    bm.mask_lo,
    bm.mask_hi,
    bm.cand_ranks,
    SUM(bm.basket_rows)::int AS m_rows
  FROM basket_masks bm
  WHERE cardinality(bm.cand_ranks) >= 2
  GROUP BY bm.champ_id, bm.mask_lo, bm.mask_hi, bm.cand_ranks
),
-- 2-item seed pairs directly from compressed masked baskets
seed_pairs AS MATERIALIZED (
  SELECT
    mb.champ_id,
    ca.pop_rank AS rank_1,
    cb.pop_rank AS rank_2,
    ca.item_id AS item_1,
    cb.item_id AS item_2,
    ca.canonical_id AS canon_1,
    cb.canonical_id AS canon_2,
    (ca.mask_lo | cb.mask_lo) AS mask_lo,
    (ca.mask_hi | cb.mask_hi) AS mask_hi,
    SUM(mb.m_rows)::int AS pair_rows
  FROM masked_baskets mb
  CROSS JOIN LATERAL unnest(mb.cand_ranks) WITH ORDINALITY AS a(rank_1, ord_1)
  CROSS JOIN LATERAL unnest(mb.cand_ranks) WITH ORDINALITY AS b(rank_2, ord_2)
  JOIN cand_items ca
    ON ca.champ_id = mb.champ_id
   AND ca.pop_rank = a.rank_1
  JOIN cand_items cb
    ON cb.champ_id = mb.champ_id
   AND cb.pop_rank = b.rank_2
  JOIN champ_totals ct
    ON ct.champ_id = mb.champ_id
  WHERE a.ord_1 < b.ord_2
    AND ca.canonical_id <> cb.canonical_id
  GROUP BY
    mb.champ_id,
    ca.pop_rank, cb.pop_rank,
    ca.item_id, cb.item_id,
    ca.canonical_id, cb.canonical_id,
    ca.mask_lo, cb.mask_lo,
    ca.mask_hi, cb.mask_hi,
    ca.item_rows, cb.item_rows,
    ct.eligible_rows
  HAVING SUM(mb.m_rows) >= (SELECT min_seed_rows FROM params)
     AND (SUM(mb.m_rows)::numeric / NULLIF(ca.item_rows, 0)) >= (SELECT min_partner_presence FROM params)
     AND ((SUM(mb.m_rows)::numeric * ct.eligible_rows) / NULLIF(ca.item_rows::numeric * cb.item_rows, 0)) >= (SELECT min_seed_pair_lift FROM params)
),
-- Apriori 3-item triangles (all 3 sub-pairs are valid seed_pairs, eliminating mutually exclusive items)
triangle_cands AS (
  SELECT
    p1.champ_id,
    p1.rank_1,
    p1.rank_2,
    p2.rank_2 AS rank_3,
    p1.item_1,
    p1.item_2,
    p2.item_2 AS item_3,
    (p1.mask_lo | p2.mask_lo) AS mask_lo,
    (p1.mask_hi | p2.mask_hi) AS mask_hi,
    p1.pair_rows AS pair_12_rows,
    p2.pair_rows AS pair_13_rows,
    p3.pair_rows AS pair_23_rows
  FROM seed_pairs p1
  JOIN seed_pairs p2
    ON p2.champ_id = p1.champ_id
   AND p2.rank_1 = p1.rank_1
   AND p2.rank_2 > p1.rank_2
  JOIN seed_pairs p3
    ON p3.champ_id = p1.champ_id
   AND p3.rank_1 = p1.rank_2
   AND p3.rank_2 = p2.rank_2
  WHERE p1.canon_2 <> p2.canon_2
    AND p1.canon_1 <> p2.canon_2
),
seed_triples AS MATERIALIZED (
  SELECT
    tc.champ_id,
    tc.rank_1,
    tc.rank_2,
    tc.rank_3,
    tc.item_1,
    tc.item_2,
    tc.item_3,
    tc.mask_lo,
    tc.mask_hi,
    SUM(mb.m_rows)::int AS triple_rows
  FROM triangle_cands tc
  JOIN masked_baskets mb
    ON mb.champ_id = tc.champ_id
   AND (mb.mask_lo & tc.mask_lo) = tc.mask_lo
   AND (mb.mask_hi & tc.mask_hi) = tc.mask_hi
  JOIN cand_items c1 ON c1.champ_id = tc.champ_id AND c1.pop_rank = tc.rank_1
  JOIN cand_items c2 ON c2.champ_id = tc.champ_id AND c2.pop_rank = tc.rank_2
  JOIN cand_items c3 ON c3.champ_id = tc.champ_id AND c3.pop_rank = tc.rank_3
  JOIN champ_totals ct ON ct.champ_id = tc.champ_id
  GROUP BY
    tc.champ_id, tc.rank_1, tc.rank_2, tc.rank_3,
    tc.item_1, tc.item_2, tc.item_3,
    tc.mask_lo, tc.mask_hi,
    tc.pair_12_rows, tc.pair_13_rows, tc.pair_23_rows,
    c1.item_rows, c2.item_rows, c3.item_rows, ct.eligible_rows
  HAVING (
       ((SUM(mb.m_rows)::numeric / NULLIF(tc.pair_12_rows, 0)) >= (SELECT min_core_3rd_presence FROM params)
        AND ((SUM(mb.m_rows)::numeric * ct.eligible_rows) / NULLIF(tc.pair_12_rows::numeric * c3.item_rows, 0)) >= (SELECT min_core_expand_lift FROM params))
    OR ((SUM(mb.m_rows)::numeric / NULLIF(tc.pair_13_rows, 0)) >= (SELECT min_core_3rd_presence FROM params)
        AND ((SUM(mb.m_rows)::numeric * ct.eligible_rows) / NULLIF(tc.pair_13_rows::numeric * c2.item_rows, 0)) >= (SELECT min_core_expand_lift FROM params))
    OR ((SUM(mb.m_rows)::numeric / NULLIF(tc.pair_23_rows, 0)) >= (SELECT min_core_3rd_presence FROM params)
        AND ((SUM(mb.m_rows)::numeric * ct.eligible_rows) / NULLIF(tc.pair_23_rows::numeric * c1.item_rows, 0)) >= (SELECT min_core_expand_lift FROM params))
  )
),
-- Apriori 4-item cliques from valid seed_triples
quad_cands AS (
  SELECT
    t1.champ_id,
    t1.rank_1,
    t1.rank_2,
    t1.rank_3,
    t2.rank_3 AS rank_4,
    t1.item_1,
    t1.item_2,
    t1.item_3,
    t2.item_3 AS item_4,
    (t1.mask_lo | t2.mask_lo) AS mask_lo,
    (t1.mask_hi | t2.mask_hi) AS mask_hi,
    t1.triple_rows AS tri_123_rows,
    t2.triple_rows AS tri_124_rows,
    t3.triple_rows AS tri_134_rows,
    t4.triple_rows AS tri_234_rows
  FROM seed_triples t1
  JOIN seed_triples t2
    ON t2.champ_id = t1.champ_id
   AND t2.rank_1 = t1.rank_1
   AND t2.rank_2 = t1.rank_2
   AND t2.rank_3 > t1.rank_3
  JOIN seed_triples t3
    ON t3.champ_id = t1.champ_id
   AND t3.rank_1 = t1.rank_1
   AND t3.rank_2 = t1.rank_3
   AND t3.rank_3 = t2.rank_3
  JOIN seed_triples t4
    ON t4.champ_id = t1.champ_id
   AND t4.rank_1 = t1.rank_2
   AND t4.rank_2 = t1.rank_3
   AND t4.rank_3 = t2.rank_3
),
seed_quads AS MATERIALIZED (
  SELECT
    qc.champ_id,
    qc.item_1,
    qc.item_2,
    qc.item_3,
    qc.item_4,
    qc.mask_lo,
    qc.mask_hi,
    SUM(mb.m_rows)::int AS quad_rows
  FROM quad_cands qc
  JOIN masked_baskets mb
    ON mb.champ_id = qc.champ_id
   AND (mb.mask_lo & qc.mask_lo) = qc.mask_lo
   AND (mb.mask_hi & qc.mask_hi) = qc.mask_hi
  JOIN cand_items c1 ON c1.champ_id = qc.champ_id AND c1.pop_rank = qc.rank_1
  JOIN cand_items c2 ON c2.champ_id = qc.champ_id AND c2.pop_rank = qc.rank_2
  JOIN cand_items c3 ON c3.champ_id = qc.champ_id AND c3.pop_rank = qc.rank_3
  JOIN cand_items c4 ON c4.champ_id = qc.champ_id AND c4.pop_rank = qc.rank_4
  JOIN champ_totals ct ON ct.champ_id = qc.champ_id
  GROUP BY
    qc.champ_id,
    qc.item_1, qc.item_2, qc.item_3, qc.item_4,
    qc.mask_lo, qc.mask_hi,
    qc.tri_123_rows, qc.tri_124_rows, qc.tri_134_rows, qc.tri_234_rows,
    c1.item_rows, c2.item_rows, c3.item_rows, c4.item_rows, ct.eligible_rows
  HAVING (
       ((SUM(mb.m_rows)::numeric / NULLIF(qc.tri_123_rows, 0)) >= (SELECT min_core_4th_presence FROM params)
        AND ((SUM(mb.m_rows)::numeric * ct.eligible_rows) / NULLIF(qc.tri_123_rows::numeric * c4.item_rows, 0)) >= (SELECT min_core_expand_lift FROM params))
    OR ((SUM(mb.m_rows)::numeric / NULLIF(qc.tri_124_rows, 0)) >= (SELECT min_core_4th_presence FROM params)
        AND ((SUM(mb.m_rows)::numeric * ct.eligible_rows) / NULLIF(qc.tri_124_rows::numeric * c3.item_rows, 0)) >= (SELECT min_core_expand_lift FROM params))
    OR ((SUM(mb.m_rows)::numeric / NULLIF(qc.tri_134_rows, 0)) >= (SELECT min_core_4th_presence FROM params)
        AND ((SUM(mb.m_rows)::numeric * ct.eligible_rows) / NULLIF(qc.tri_134_rows::numeric * c2.item_rows, 0)) >= (SELECT min_core_expand_lift FROM params))
    OR ((SUM(mb.m_rows)::numeric / NULLIF(qc.tri_234_rows, 0)) >= (SELECT min_core_4th_presence FROM params)
        AND ((SUM(mb.m_rows)::numeric * ct.eligible_rows) / NULLIF(qc.tri_234_rows::numeric * c1.item_rows, 0)) >= (SELECT min_core_expand_lift FROM params))
  )
),
raw_core_sets AS (
  SELECT
    sp.champ_id,
    sorted.core_items,
    sp.mask_lo,
    sp.mask_hi
  FROM seed_pairs sp
  CROSS JOIN LATERAL (
    SELECT array_agg(x ORDER BY x ASC) AS core_items
    FROM unnest(ARRAY[sp.item_1, sp.item_2]) AS x
  ) sorted
  UNION
  SELECT
    st.champ_id,
    sorted.core_items,
    st.mask_lo,
    st.mask_hi
  FROM seed_triples st
  CROSS JOIN LATERAL (
    SELECT array_agg(x ORDER BY x ASC) AS core_items
    FROM unnest(ARRAY[st.item_1, st.item_2, st.item_3]) AS x
  ) sorted
  UNION
  SELECT
    sq.champ_id,
    sorted.core_items,
    sq.mask_lo,
    sq.mask_hi
  FROM seed_quads sq
  CROSS JOIN LATERAL (
    SELECT array_agg(x ORDER BY x ASC) AS core_items
    FROM unnest(ARRAY[sq.item_1, sq.item_2, sq.item_3, sq.item_4]) AS x
  ) sorted
),
candidate_cores AS MATERIALIZED (
  SELECT
    rcs.champ_id,
    ROW_NUMBER() OVER (
      PARTITION BY rcs.champ_id
      ORDER BY cardinality(rcs.core_items) DESC, rcs.core_items ASC
    )::int AS cand_id,
    rcs.core_items,
    canon_s.canon_items,
    cardinality(rcs.core_items)::int AS core_size,
    rcs.mask_lo,
    rcs.mask_hi
  FROM raw_core_sets rcs
  CROSS JOIN LATERAL (
    SELECT array_agg(cat.canonical_id ORDER BY cat.canonical_id ASC) AS canon_items
    FROM unnest(rcs.core_items) AS u(item_id)
    JOIN catalog_items cat
      ON cat.item_id = u.item_id
  ) canon_s
),
-- Evaluate total matched rows (>= min_matched_core_items) per candidate core via 4-step Kernighan bit count
cand_match_totals AS MATERIALIZED (
  SELECT
    cc.champ_id,
    cc.cand_id,
    SUM(mb.m_rows)::int AS m_rows
  FROM candidate_cores cc
  JOIN masked_baskets mb
    ON mb.champ_id = cc.champ_id
   AND ((mb.mask_lo & cc.mask_lo) <> 0 OR (mb.mask_hi & cc.mask_hi) <> 0)
  CROSS JOIN LATERAL (
    SELECT
      (mb.mask_lo & cc.mask_lo) AS xl0,
      (mb.mask_hi & cc.mask_hi) AS xh0
  ) b0
  CROSS JOIN LATERAL (
    SELECT
      (b0.xl0 & (b0.xl0 - 1)) AS xl1,
      (b0.xh0 & (b0.xh0 - 1)) AS xh1
  ) b1
  CROSS JOIN LATERAL (
    SELECT
      (b1.xl1 & (b1.xl1 - 1)) AS xl2,
      (b1.xh1 & (b1.xh1 - 1)) AS xh2
  ) b2
  CROSS JOIN LATERAL (
    SELECT
      ((b0.xl0 <> 0)::int + (b1.xl1 <> 0)::int + (b2.xl2 <> 0)::int + ((b2.xl2 & (b2.xl2 - 1)) <> 0)::int
       + (b0.xh0 <> 0)::int + (b1.xh1 <> 0)::int + (b2.xh2 <> 0)::int + ((b2.xh2 & (b2.xh2 - 1)) <> 0)::int) AS matched_cnt
  ) bc
  JOIN champ_totals ct
    ON ct.champ_id = cc.champ_id
  WHERE bc.matched_cnt >= (SELECT min_matched_core_items FROM params)
  GROUP BY cc.champ_id, cc.cand_id, ct.total_rows
  HAVING SUM(mb.m_rows) >= (SELECT min_route_rows FROM params)
     AND (SUM(mb.m_rows)::numeric / NULLIF(ct.total_rows, 0)) >= (SELECT min_route_share FROM params)
),
cand_core_items AS MATERIALIZED (
  SELECT
    cc.champ_id,
    cc.cand_id,
    cc.core_size,
    cc.mask_lo AS core_mask_lo,
    cc.mask_hi AS core_mask_hi,
    ci.item_id,
    ci.canonical_id,
    ci.item_elig_share,
    ci.inv_share,
    ci.mask_lo AS item_mask_lo,
    ci.mask_hi AS item_mask_hi
  FROM cand_match_totals cmt
  JOIN candidate_cores cc
    ON cc.champ_id = cmt.champ_id
   AND cc.cand_id = cmt.cand_id
  CROSS JOIN LATERAL unnest(cc.core_items) AS u(item_id)
  JOIN cand_items ci
    ON ci.champ_id = cc.champ_id
   AND ci.item_id = u.item_id
),
-- Enforce Point (2) & Point (3) on candidate cores BEFORE route selection:
-- (a) Every item in C must be held by >= min_core_item_route_share (50%) of C's matched rows M(C).
-- (b) If |C| >= 3 and item i is a signature item (<35% eligible share), i must ALSO be held by >=50% of M(C \ {i}),
--     preventing a signature item (like Axiom Arc on Gangplank) from being absorbed as a minority add-on to a staple core.
cand_item_share_checks AS (
  SELECT
    cci.champ_id,
    cci.cand_id,
    cci.item_id,
    cci.core_size,
    cci.item_elig_share,
    cmt.m_rows,
    SUM(mb.m_rows) FILTER (
      WHERE bc_full.matched_cnt >= (SELECT min_matched_core_items FROM params)
        AND ((mb.mask_lo & cci.item_mask_lo) <> 0 OR (mb.mask_hi & cci.item_mask_hi) <> 0)
    )::int AS item_in_m_rows,
    SUM(mb.m_rows) FILTER (
      WHERE cci.core_size >= 3
        AND bc_sub.sub_matched_cnt >= (SELECT min_matched_core_items FROM params)
    )::int AS sub_m_rows,
    SUM(mb.m_rows) FILTER (
      WHERE cci.core_size >= 3
        AND bc_sub.sub_matched_cnt >= (SELECT min_matched_core_items FROM params)
        AND ((mb.mask_lo & cci.item_mask_lo) <> 0 OR (mb.mask_hi & cci.item_mask_hi) <> 0)
    )::int AS item_in_sub_rows
  FROM cand_core_items cci
  JOIN cand_match_totals cmt
    ON cmt.champ_id = cci.champ_id
   AND cmt.cand_id = cci.cand_id
  JOIN masked_baskets mb
    ON mb.champ_id = cci.champ_id
   AND ((mb.mask_lo & cci.core_mask_lo) <> 0 OR (mb.mask_hi & cci.core_mask_hi) <> 0)
  CROSS JOIN LATERAL (
    SELECT
      (mb.mask_lo & cci.core_mask_lo) AS xl0,
      (mb.mask_hi & cci.core_mask_hi) AS xh0,
      (mb.mask_lo & (cci.core_mask_lo & (~cci.item_mask_lo))) AS sxl0,
      (mb.mask_hi & (cci.core_mask_hi & (~cci.item_mask_hi))) AS sxh0
  ) b0
  CROSS JOIN LATERAL (
    SELECT
      (b0.xl0 & (b0.xl0 - 1)) AS xl1,
      (b0.xh0 & (b0.xh0 - 1)) AS xh1,
      (b0.sxl0 & (b0.sxl0 - 1)) AS sxl1,
      (b0.sxh0 & (b0.sxh0 - 1)) AS sxh1
  ) b1
  CROSS JOIN LATERAL (
    SELECT
      (b1.xl1 & (b1.xl1 - 1)) AS xl2,
      (b1.xh1 & (b1.xh1 - 1)) AS xh2,
      (b1.sxl1 & (b1.sxl1 - 1)) AS sxl2,
      (b1.sxh1 & (b1.sxh1 - 1)) AS sxh2
  ) b2
  CROSS JOIN LATERAL (
    SELECT
      ((b0.xl0 <> 0)::int + (b1.xl1 <> 0)::int + (b2.xl2 <> 0)::int + ((b2.xl2 & (b2.xl2 - 1)) <> 0)::int
       + (b0.xh0 <> 0)::int + (b1.xh1 <> 0)::int + (b2.xh2 <> 0)::int + ((b2.xh2 & (b2.xh2 - 1)) <> 0)::int) AS matched_cnt
  ) bc_full
  CROSS JOIN LATERAL (
    SELECT
      ((b0.sxl0 <> 0)::int + (b1.sxl1 <> 0)::int + (b2.sxl2 <> 0)::int + ((b2.sxl2 & (b2.sxl2 - 1)) <> 0)::int
       + (b0.sxh0 <> 0)::int + (b1.sxh1 <> 0)::int + (b2.sxh2 <> 0)::int + ((b2.sxh2 & (b2.sxh2 - 1)) <> 0)::int) AS sub_matched_cnt
  ) bc_sub
  WHERE bc_full.matched_cnt >= (SELECT min_matched_core_items FROM params)
  GROUP BY cci.champ_id, cci.cand_id, cci.item_id, cci.core_size, cci.item_elig_share, cmt.m_rows
),
valid_candidates AS MATERIALIZED (
  SELECT
    cc.champ_id,
    cc.cand_id,
    cc.core_items,
    cc.canon_items,
    cc.core_size,
    cc.mask_lo,
    cc.mask_hi,
    cmt.m_rows
  FROM candidate_cores cc
  JOIN cand_match_totals cmt
    ON cmt.champ_id = cc.champ_id
   AND cmt.cand_id = cc.cand_id
  JOIN cand_item_share_checks cisc
    ON cisc.champ_id = cc.champ_id
   AND cisc.cand_id = cc.cand_id
  GROUP BY
    cc.champ_id, cc.cand_id, cc.core_items, cc.canon_items,
    cc.core_size, cc.mask_lo, cc.mask_hi, cmt.m_rows
  HAVING BOOL_AND(
    (COALESCE(cisc.item_in_m_rows, 0)::numeric / NULLIF(cisc.m_rows, 0)) >= (SELECT min_core_item_route_share FROM params)
    AND (
      cisc.core_size < 3
      OR cisc.item_elig_share >= (SELECT min_shared_staple_share FROM params)
      OR (COALESCE(cisc.item_in_sub_rows, 0)::numeric / NULLIF(cisc.sub_m_rows, 0)) >= (SELECT min_core_item_route_share FROM params)
    )
  )
),
-- Whole-build canonical finished-item share profiles for every valid candidate
cand_profiles AS MATERIALIZED (
  SELECT
    vc.champ_id,
    vc.cand_id,
    cbci.canon_id,
    (SUM(cbci.basket_rows)::numeric / NULLIF(vc.m_rows, 0)) AS share
  FROM valid_candidates vc
  JOIN basket_masks bm
    ON bm.champ_id = vc.champ_id
   AND ((bm.mask_lo & vc.mask_lo) <> 0 OR (bm.mask_hi & vc.mask_hi) <> 0)
  CROSS JOIN LATERAL (
    SELECT
      (bm.mask_lo & vc.mask_lo) AS xl0,
      (bm.mask_hi & vc.mask_hi) AS xh0
  ) b0
  CROSS JOIN LATERAL (
    SELECT
      (b0.xl0 & (b0.xl0 - 1)) AS xl1,
      (b0.xh0 & (b0.xh0 - 1)) AS xh1
  ) b1
  CROSS JOIN LATERAL (
    SELECT
      (b1.xl1 & (b1.xl1 - 1)) AS xl2,
      (b1.xh1 & (b1.xh1 - 1)) AS xh2
  ) b2
  CROSS JOIN LATERAL (
    SELECT
      ((b0.xl0 <> 0)::int + (b1.xl1 <> 0)::int + (b2.xl2 <> 0)::int + ((b2.xl2 & (b2.xl2 - 1)) <> 0)::int
       + (b0.xh0 <> 0)::int + (b1.xh1 <> 0)::int + (b2.xh2 <> 0)::int + ((b2.xh2 & (b2.xh2 - 1)) <> 0)::int) AS matched_cnt
  ) bc
  JOIN champ_basket_canon_items cbci
    ON cbci.champ_id = bm.champ_id
   AND cbci.basket_id = bm.basket_id
  WHERE bc.matched_cnt >= (SELECT min_matched_core_items FROM params)
  GROUP BY vc.champ_id, vc.cand_id, vc.m_rows, cbci.canon_id
),
cand_shared_items AS (
  SELECT
    c1.champ_id,
    c1.cand_id AS cand_a,
    c2.cand_id AS cand_b,
    COUNT(*)::int AS shared_cnt,
    COUNT(*) FILTER (WHERE cct.canon_elig_share < (SELECT min_shared_staple_share FROM params))::int AS non_staple_shared_cnt
  FROM valid_candidates c1
  CROSS JOIN LATERAL unnest(c1.canon_items) AS u1(canon_id)
  JOIN valid_candidates c2
    ON c2.champ_id = c1.champ_id
   AND c2.cand_id <> c1.cand_id
  JOIN LATERAL unnest(c2.canon_items) AS u2(canon_id)
    ON u2.canon_id = u1.canon_id
  JOIN champ_canon_totals cct
    ON cct.champ_id = c1.champ_id
   AND cct.canon_id = u1.canon_id
  GROUP BY c1.champ_id, c1.cand_id, c2.cand_id
),
cand_pair_compat AS MATERIALIZED (
  SELECT
    c1.champ_id,
    c1.cand_id AS cand_a,
    c2.cand_id AS cand_b,
    (COALESCE(csi.shared_cnt, 0) > 0) AS has_shared_core
  FROM valid_candidates c1
  JOIN valid_candidates c2
    ON c2.champ_id = c1.champ_id
   AND c2.cand_id <> c1.cand_id
  LEFT JOIN cand_shared_items csi
    ON csi.champ_id = c1.champ_id
   AND csi.cand_a = c1.cand_id
   AND csi.cand_b = c2.cand_id
  WHERE COALESCE(csi.non_staple_shared_cnt, 0) = 0
    AND (
      COALESCE(csi.shared_cnt, 0)::numeric
      / NULLIF(c1.core_size + c2.core_size - COALESCE(csi.shared_cnt, 0), 0)
    ) <= (SELECT max_core_jaccard FROM params)
),
-- Step 1: Pick largest mainstream route per champion
route_pick_1 AS MATERIALIZED (
  SELECT champ_id, 1::int AS pick_step, cand_id
  FROM (
    SELECT
      vc.champ_id,
      vc.cand_id,
      ROW_NUMBER() OVER (
        PARTITION BY vc.champ_id
        ORDER BY vc.m_rows DESC, vc.core_size DESC, vc.core_items ASC
      )::int AS rn
    FROM valid_candidates vc
    WHERE 1 <= (SELECT max_routes FROM params)
  ) ranked
  WHERE rn = 1
),
-- Step 2: Filter candidates against route_pick_1 by core Jaccard, staple sharing, AND whole-build profile distinctness
step2_profile_check AS (
  SELECT
    pairs.champ_id,
    pairs.cand_id,
    (SUM(pairs.p_s * pairs.q_s) / NULLIF(SQRT(SUM(pairs.p_s * pairs.p_s)) * SQRT(SUM(pairs.q_s * pairs.q_s)), 0)) AS full_cos,
    CASE
      WHEN COALESCE(SUM(pairs.p_s * pairs.p_s) FILTER (WHERE pairs.in_res), 0) = 0
        OR COALESCE(SUM(pairs.q_s * pairs.q_s) FILTER (WHERE pairs.in_res), 0) = 0
        THEN CASE WHEN pairs.has_shared_core THEN 1.0::numeric ELSE 0.0::numeric END
      ELSE (
        COALESCE(SUM(pairs.p_s * pairs.q_s) FILTER (WHERE pairs.in_res), 0)
        / NULLIF(
            SQRT(SUM(pairs.p_s * pairs.p_s) FILTER (WHERE pairs.in_res))
            * SQRT(SUM(pairs.q_s * pairs.q_s) FILTER (WHERE pairs.in_res)),
            0
          )
      )
    END AS res_cos
  FROM (
    SELECT
      base.*,
      (
        NOT base.is_shared_core
        AND NOT (
          NOT base.is_shared_core AND base.q_s > base.p_s
          AND ROW_NUMBER() OVER (
            PARTITION BY base.champ_id, base.cand_id, (NOT base.is_shared_core AND base.q_s > base.p_s)
            ORDER BY (base.q_s - base.p_s) DESC, base.q_s DESC, base.canon_id ASC
          ) = 1
        )
        AND NOT (
          NOT base.is_shared_core AND base.p_s > base.q_s
          AND ROW_NUMBER() OVER (
            PARTITION BY base.champ_id, base.cand_id, (NOT base.is_shared_core AND base.p_s > base.q_s)
            ORDER BY (base.p_s - base.q_s) DESC, base.p_s DESC, base.canon_id ASC
          ) = 1
        )
      ) AS in_res
    FROM (
      SELECT
        vc.champ_id,
        vc.cand_id,
        cpc.has_shared_core,
        cci.canon_id,
        COALESCE(pa.share, 0::numeric) AS p_s,
        COALESCE(pb.share, 0::numeric) AS q_s,
        (cci.canon_id = ANY(va.canon_items) AND cci.canon_id = ANY(vc.canon_items)) AS is_shared_core
      FROM valid_candidates vc
      JOIN route_pick_1 p1
        ON p1.champ_id = vc.champ_id
      JOIN valid_candidates va
        ON va.champ_id = p1.champ_id
       AND va.cand_id = p1.cand_id
      JOIN cand_pair_compat cpc
        ON cpc.champ_id = vc.champ_id
       AND cpc.cand_a = vc.cand_id
       AND cpc.cand_b = p1.cand_id
      JOIN champ_canon_items cci
        ON cci.champ_id = vc.champ_id
      LEFT JOIN cand_profiles pa
        ON pa.champ_id = vc.champ_id
       AND pa.cand_id = p1.cand_id
       AND pa.canon_id = cci.canon_id
      LEFT JOIN cand_profiles pb
        ON pb.champ_id = vc.champ_id
       AND pb.cand_id = vc.cand_id
       AND pb.canon_id = cci.canon_id
      WHERE 2 <= (SELECT max_routes FROM params)
        AND (pa.share IS NOT NULL OR pb.share IS NOT NULL)
    ) base
  ) pairs
  GROUP BY pairs.champ_id, pairs.cand_id, pairs.has_shared_core
),
step2_pool AS MATERIALIZED (
  SELECT
    vc.champ_id,
    vc.cand_id,
    vc.core_items,
    vc.canon_items,
    vc.core_size,
    vc.mask_lo,
    vc.mask_hi,
    vc.m_rows
  FROM valid_candidates vc
  JOIN step2_profile_check spc
    ON spc.champ_id = vc.champ_id
   AND spc.cand_id = vc.cand_id
  WHERE COALESCE(spc.full_cos, 0) <= (SELECT max_route_profile_cosine FROM params)
    AND COALESCE(spc.res_cos, 0) <= (SELECT max_post_swap_profile_cosine FROM params)
),
step2_overlap AS (
  SELECT
    sc.champ_id,
    sc.cand_id,
    COALESCE(SUM(mb.m_rows) FILTER (WHERE bc_ns.ns_cnt >= (SELECT min_matched_core_items FROM params)), 0)::int AS strongly_prev_rows
  FROM step2_pool sc
  JOIN route_pick_1 p1
    ON p1.champ_id = sc.champ_id
  JOIN valid_candidates vp
    ON vp.champ_id = p1.champ_id
   AND vp.cand_id = p1.cand_id
  JOIN masked_baskets mb
    ON mb.champ_id = sc.champ_id
   AND ((mb.mask_lo & sc.mask_lo) <> 0 OR (mb.mask_hi & sc.mask_hi) <> 0)
  CROSS JOIN LATERAL (
    SELECT
      (mb.mask_lo & sc.mask_lo) AS xl0,
      (mb.mask_hi & sc.mask_hi) AS xh0,
      (mb.mask_lo & (vp.mask_lo & (~sc.mask_lo))) AS nxl0,
      (mb.mask_hi & (vp.mask_hi & (~sc.mask_hi))) AS nxh0
  ) b0
  CROSS JOIN LATERAL (
    SELECT
      (b0.xl0 & (b0.xl0 - 1)) AS xl1,
      (b0.xh0 & (b0.xh0 - 1)) AS xh1,
      (b0.nxl0 & (b0.nxl0 - 1)) AS nxl1,
      (b0.nxh0 & (b0.nxh0 - 1)) AS nxh1
  ) b1
  CROSS JOIN LATERAL (
    SELECT
      (b1.xl1 & (b1.xl1 - 1)) AS xl2,
      (b1.xh1 & (b1.xh1 - 1)) AS xh2,
      (b1.nxl1 & (b1.nxl1 - 1)) AS nxl2,
      (b1.nxh1 & (b1.nxh1 - 1)) AS nxh2
  ) b2
  CROSS JOIN LATERAL (
    SELECT
      ((b0.xl0 <> 0)::int + (b1.xl1 <> 0)::int + (b2.xl2 <> 0)::int + ((b2.xl2 & (b2.xl2 - 1)) <> 0)::int
       + (b0.xh0 <> 0)::int + (b1.xh1 <> 0)::int + (b2.xh2 <> 0)::int + ((b2.xh2 & (b2.xh2 - 1)) <> 0)::int) AS self_cnt,
      ((b0.nxl0 <> 0)::int + (b1.nxl1 <> 0)::int + (b2.nxl2 <> 0)::int + ((b2.nxl2 & (b2.nxl2 - 1)) <> 0)::int
       + (b0.nxh0 <> 0)::int + (b1.nxh1 <> 0)::int + (b2.nxh2 <> 0)::int + ((b2.nxh2 & (b2.nxh2 - 1)) <> 0)::int) AS ns_cnt
  ) bc_ns
  WHERE bc_ns.self_cnt >= (SELECT min_matched_core_items FROM params)
  GROUP BY sc.champ_id, sc.cand_id
),
route_pick_2 AS MATERIALIZED (
  SELECT champ_id, 2::int AS pick_step, cand_id
  FROM (
    SELECT
      sc.champ_id,
      sc.cand_id,
      ROW_NUMBER() OVER (
        PARTITION BY sc.champ_id
        ORDER BY
          (sc.m_rows - COALESCE(so.strongly_prev_rows, 0)) DESC,
          sc.core_size DESC,
          sc.m_rows DESC,
          sc.core_items ASC
      )::int AS rn
    FROM step2_pool sc
    LEFT JOIN step2_overlap so
      ON so.champ_id = sc.champ_id
     AND so.cand_id = sc.cand_id
    JOIN champ_totals ct
      ON ct.champ_id = sc.champ_id
    WHERE (sc.m_rows - COALESCE(so.strongly_prev_rows, 0)) >= (SELECT min_route_rows FROM params)
      AND ((sc.m_rows - COALESCE(so.strongly_prev_rows, 0))::numeric / NULLIF(ct.total_rows, 0)) >= (SELECT min_route_share FROM params)
      AND (COALESCE(so.strongly_prev_rows, 0)::numeric / NULLIF(sc.m_rows, 0)) <= (SELECT max_existing_row_overlap FROM params)
  ) ranked
  WHERE rn = 1
),
prev_1_2 AS (
  SELECT champ_id, pick_step, cand_id FROM route_pick_1
  UNION ALL
  SELECT champ_id, pick_step, cand_id FROM route_pick_2
),
-- Step 3: Filter step2_pool against route_pick_2 by core & whole-build profile distinctness
step3_profile_check AS (
  SELECT
    pairs.champ_id,
    pairs.cand_id,
    (SUM(pairs.p_s * pairs.q_s) / NULLIF(SQRT(SUM(pairs.p_s * pairs.p_s)) * SQRT(SUM(pairs.q_s * pairs.q_s)), 0)) AS full_cos,
    CASE
      WHEN COALESCE(SUM(pairs.p_s * pairs.p_s) FILTER (WHERE pairs.in_res), 0) = 0
        OR COALESCE(SUM(pairs.q_s * pairs.q_s) FILTER (WHERE pairs.in_res), 0) = 0
        THEN CASE WHEN pairs.has_shared_core THEN 1.0::numeric ELSE 0.0::numeric END
      ELSE (
        COALESCE(SUM(pairs.p_s * pairs.q_s) FILTER (WHERE pairs.in_res), 0)
        / NULLIF(
            SQRT(SUM(pairs.p_s * pairs.p_s) FILTER (WHERE pairs.in_res))
            * SQRT(SUM(pairs.q_s * pairs.q_s) FILTER (WHERE pairs.in_res)),
            0
          )
      )
    END AS res_cos
  FROM (
    SELECT
      base.*,
      (
        NOT base.is_shared_core
        AND NOT (
          NOT base.is_shared_core AND base.q_s > base.p_s
          AND ROW_NUMBER() OVER (
            PARTITION BY base.champ_id, base.cand_id, (NOT base.is_shared_core AND base.q_s > base.p_s)
            ORDER BY (base.q_s - base.p_s) DESC, base.q_s DESC, base.canon_id ASC
          ) = 1
        )
        AND NOT (
          NOT base.is_shared_core AND base.p_s > base.q_s
          AND ROW_NUMBER() OVER (
            PARTITION BY base.champ_id, base.cand_id, (NOT base.is_shared_core AND base.p_s > base.q_s)
            ORDER BY (base.p_s - base.q_s) DESC, base.p_s DESC, base.canon_id ASC
          ) = 1
        )
      ) AS in_res
    FROM (
      SELECT
        sc.champ_id,
        sc.cand_id,
        cpc.has_shared_core,
        cci.canon_id,
        COALESCE(pa.share, 0::numeric) AS p_s,
        COALESCE(pb.share, 0::numeric) AS q_s,
        (cci.canon_id = ANY(va.canon_items) AND cci.canon_id = ANY(sc.canon_items)) AS is_shared_core
      FROM step2_pool sc
      JOIN route_pick_2 p2
        ON p2.champ_id = sc.champ_id
      JOIN valid_candidates va
        ON va.champ_id = p2.champ_id
       AND va.cand_id = p2.cand_id
      JOIN cand_pair_compat cpc
        ON cpc.champ_id = sc.champ_id
       AND cpc.cand_a = sc.cand_id
       AND cpc.cand_b = p2.cand_id
      JOIN champ_canon_items cci
        ON cci.champ_id = sc.champ_id
      LEFT JOIN cand_profiles pa
        ON pa.champ_id = sc.champ_id
       AND pa.cand_id = p2.cand_id
       AND pa.canon_id = cci.canon_id
      LEFT JOIN cand_profiles pb
        ON pb.champ_id = sc.champ_id
       AND pb.cand_id = sc.cand_id
       AND pb.canon_id = cci.canon_id
      WHERE 3 <= (SELECT max_routes FROM params)
        AND (pa.share IS NOT NULL OR pb.share IS NOT NULL)
    ) base
  ) pairs
  GROUP BY pairs.champ_id, pairs.cand_id, pairs.has_shared_core
),
step3_pool AS MATERIALIZED (
  SELECT
    sc.champ_id,
    sc.cand_id,
    sc.core_items,
    sc.canon_items,
    sc.core_size,
    sc.mask_lo,
    sc.mask_hi,
    sc.m_rows
  FROM step2_pool sc
  JOIN step3_profile_check spc
    ON spc.champ_id = sc.champ_id
   AND spc.cand_id = sc.cand_id
  WHERE COALESCE(spc.full_cos, 0) <= (SELECT max_route_profile_cosine FROM params)
    AND COALESCE(spc.res_cos, 0) <= (SELECT max_post_swap_profile_cosine FROM params)
),
step3_overlap AS (
  SELECT
    ov.champ_id,
    ov.cand_id,
    COALESCE(SUM(ov.m_rows) FILTER (WHERE ov.is_strong_prev), 0)::int AS strongly_prev_rows
  FROM (
    SELECT
      sc.champ_id,
      sc.cand_id,
      mb.mb_id,
      mb.m_rows,
      BOOL_OR(bc_ns.ns_cnt >= (SELECT min_matched_core_items FROM params)) AS is_strong_prev
    FROM step3_pool sc
    JOIN prev_1_2 prev
      ON prev.champ_id = sc.champ_id
    JOIN valid_candidates vp
      ON vp.champ_id = prev.champ_id
     AND vp.cand_id = prev.cand_id
    JOIN masked_baskets mb
      ON mb.champ_id = sc.champ_id
     AND ((mb.mask_lo & sc.mask_lo) <> 0 OR (mb.mask_hi & sc.mask_hi) <> 0)
    CROSS JOIN LATERAL (
      SELECT
        (mb.mask_lo & sc.mask_lo) AS xl0,
        (mb.mask_hi & sc.mask_hi) AS xh0,
        (mb.mask_lo & (vp.mask_lo & (~sc.mask_lo))) AS nxl0,
        (mb.mask_hi & (vp.mask_hi & (~sc.mask_hi))) AS nxh0
    ) b0
    CROSS JOIN LATERAL (
      SELECT
        (b0.xl0 & (b0.xl0 - 1)) AS xl1,
        (b0.xh0 & (b0.xh0 - 1)) AS xh1,
        (b0.nxl0 & (b0.nxl0 - 1)) AS nxl1,
        (b0.nxh0 & (b0.nxh0 - 1)) AS nxh1
    ) b1
    CROSS JOIN LATERAL (
      SELECT
        (b1.xl1 & (b1.xl1 - 1)) AS xl2,
        (b1.xh1 & (b1.xh1 - 1)) AS xh2,
        (b1.nxl1 & (b1.nxl1 - 1)) AS nxl2,
        (b1.nxh1 & (b1.nxh1 - 1)) AS nxh2
    ) b2
    CROSS JOIN LATERAL (
      SELECT
        ((b0.xl0 <> 0)::int + (b1.xl1 <> 0)::int + (b2.xl2 <> 0)::int + ((b2.xl2 & (b2.xl2 - 1)) <> 0)::int
         + (b0.xh0 <> 0)::int + (b1.xh1 <> 0)::int + (b2.xh2 <> 0)::int + ((b2.xh2 & (b2.xh2 - 1)) <> 0)::int) AS self_cnt,
        ((b0.nxl0 <> 0)::int + (b1.nxl1 <> 0)::int + (b2.nxl2 <> 0)::int + ((b2.nxl2 & (b2.nxl2 - 1)) <> 0)::int
         + (b0.nxh0 <> 0)::int + (b1.nxh1 <> 0)::int + (b2.nxh2 <> 0)::int + ((b2.nxh2 & (b2.nxh2 - 1)) <> 0)::int) AS ns_cnt
    ) bc_ns
    WHERE bc_ns.self_cnt >= (SELECT min_matched_core_items FROM params)
    GROUP BY sc.champ_id, sc.cand_id, mb.mb_id, mb.m_rows
  ) ov
  GROUP BY ov.champ_id, ov.cand_id
),
route_pick_3 AS MATERIALIZED (
  SELECT champ_id, 3::int AS pick_step, cand_id
  FROM (
    SELECT
      sc.champ_id,
      sc.cand_id,
      ROW_NUMBER() OVER (
        PARTITION BY sc.champ_id
        ORDER BY
          (sc.m_rows - COALESCE(so.strongly_prev_rows, 0)) DESC,
          sc.core_size DESC,
          sc.m_rows DESC,
          sc.core_items ASC
      )::int AS rn
    FROM step3_pool sc
    LEFT JOIN step3_overlap so
      ON so.champ_id = sc.champ_id
     AND so.cand_id = sc.cand_id
    JOIN champ_totals ct
      ON ct.champ_id = sc.champ_id
    WHERE (sc.m_rows - COALESCE(so.strongly_prev_rows, 0)) >= (SELECT min_route_rows FROM params)
      AND ((sc.m_rows - COALESCE(so.strongly_prev_rows, 0))::numeric / NULLIF(ct.total_rows, 0)) >= (SELECT min_route_share FROM params)
      AND (COALESCE(so.strongly_prev_rows, 0)::numeric / NULLIF(sc.m_rows, 0)) <= (SELECT max_existing_row_overlap FROM params)
  ) ranked
  WHERE rn = 1
),
prev_1_3 AS (
  SELECT champ_id, pick_step, cand_id FROM prev_1_2
  UNION ALL
  SELECT champ_id, pick_step, cand_id FROM route_pick_3
),
-- Step 4: Filter step3_pool against route_pick_3 by core & whole-build profile distinctness
step4_profile_check AS (
  SELECT
    pairs.champ_id,
    pairs.cand_id,
    (SUM(pairs.p_s * pairs.q_s) / NULLIF(SQRT(SUM(pairs.p_s * pairs.p_s)) * SQRT(SUM(pairs.q_s * pairs.q_s)), 0)) AS full_cos,
    CASE
      WHEN COALESCE(SUM(pairs.p_s * pairs.p_s) FILTER (WHERE pairs.in_res), 0) = 0
        OR COALESCE(SUM(pairs.q_s * pairs.q_s) FILTER (WHERE pairs.in_res), 0) = 0
        THEN CASE WHEN pairs.has_shared_core THEN 1.0::numeric ELSE 0.0::numeric END
      ELSE (
        COALESCE(SUM(pairs.p_s * pairs.q_s) FILTER (WHERE pairs.in_res), 0)
        / NULLIF(
            SQRT(SUM(pairs.p_s * pairs.p_s) FILTER (WHERE pairs.in_res))
            * SQRT(SUM(pairs.q_s * pairs.q_s) FILTER (WHERE pairs.in_res)),
            0
          )
      )
    END AS res_cos
  FROM (
    SELECT
      base.*,
      (
        NOT base.is_shared_core
        AND NOT (
          NOT base.is_shared_core AND base.q_s > base.p_s
          AND ROW_NUMBER() OVER (
            PARTITION BY base.champ_id, base.cand_id, (NOT base.is_shared_core AND base.q_s > base.p_s)
            ORDER BY (base.q_s - base.p_s) DESC, base.q_s DESC, base.canon_id ASC
          ) = 1
        )
        AND NOT (
          NOT base.is_shared_core AND base.p_s > base.q_s
          AND ROW_NUMBER() OVER (
            PARTITION BY base.champ_id, base.cand_id, (NOT base.is_shared_core AND base.p_s > base.q_s)
            ORDER BY (base.p_s - base.q_s) DESC, base.p_s DESC, base.canon_id ASC
          ) = 1
        )
      ) AS in_res
    FROM (
      SELECT
        sc.champ_id,
        sc.cand_id,
        cpc.has_shared_core,
        cci.canon_id,
        COALESCE(pa.share, 0::numeric) AS p_s,
        COALESCE(pb.share, 0::numeric) AS q_s,
        (cci.canon_id = ANY(va.canon_items) AND cci.canon_id = ANY(sc.canon_items)) AS is_shared_core
      FROM step3_pool sc
      JOIN route_pick_3 p3
        ON p3.champ_id = sc.champ_id
      JOIN valid_candidates va
        ON va.champ_id = p3.champ_id
       AND va.cand_id = p3.cand_id
      JOIN cand_pair_compat cpc
        ON cpc.champ_id = sc.champ_id
       AND cpc.cand_a = sc.cand_id
       AND cpc.cand_b = p3.cand_id
      JOIN champ_canon_items cci
        ON cci.champ_id = sc.champ_id
      LEFT JOIN cand_profiles pa
        ON pa.champ_id = sc.champ_id
       AND pa.cand_id = p3.cand_id
       AND pa.canon_id = cci.canon_id
      LEFT JOIN cand_profiles pb
        ON pb.champ_id = sc.champ_id
       AND pb.cand_id = sc.cand_id
       AND pb.canon_id = cci.canon_id
      WHERE 4 <= (SELECT max_routes FROM params)
        AND (pa.share IS NOT NULL OR pb.share IS NOT NULL)
    ) base
  ) pairs
  GROUP BY pairs.champ_id, pairs.cand_id, pairs.has_shared_core
),
step4_pool AS MATERIALIZED (
  SELECT
    sc.champ_id,
    sc.cand_id,
    sc.core_items,
    sc.canon_items,
    sc.core_size,
    sc.mask_lo,
    sc.mask_hi,
    sc.m_rows
  FROM step3_pool sc
  JOIN step4_profile_check spc
    ON spc.champ_id = sc.champ_id
   AND spc.cand_id = sc.cand_id
  WHERE COALESCE(spc.full_cos, 0) <= (SELECT max_route_profile_cosine FROM params)
    AND COALESCE(spc.res_cos, 0) <= (SELECT max_post_swap_profile_cosine FROM params)
),
step4_overlap AS (
  SELECT
    ov.champ_id,
    ov.cand_id,
    COALESCE(SUM(ov.m_rows) FILTER (WHERE ov.is_strong_prev), 0)::int AS strongly_prev_rows
  FROM (
    SELECT
      sc.champ_id,
      sc.cand_id,
      mb.mb_id,
      mb.m_rows,
      BOOL_OR(bc_ns.ns_cnt >= (SELECT min_matched_core_items FROM params)) AS is_strong_prev
    FROM step4_pool sc
    JOIN prev_1_3 prev
      ON prev.champ_id = sc.champ_id
    JOIN valid_candidates vp
      ON vp.champ_id = prev.champ_id
     AND vp.cand_id = prev.cand_id
    JOIN masked_baskets mb
      ON mb.champ_id = sc.champ_id
     AND ((mb.mask_lo & sc.mask_lo) <> 0 OR (mb.mask_hi & sc.mask_hi) <> 0)
    CROSS JOIN LATERAL (
      SELECT
        (mb.mask_lo & sc.mask_lo) AS xl0,
        (mb.mask_hi & sc.mask_hi) AS xh0,
        (mb.mask_lo & (vp.mask_lo & (~sc.mask_lo))) AS nxl0,
        (mb.mask_hi & (vp.mask_hi & (~sc.mask_hi))) AS nxh0
    ) b0
    CROSS JOIN LATERAL (
      SELECT
        (b0.xl0 & (b0.xl0 - 1)) AS xl1,
        (b0.xh0 & (b0.xh0 - 1)) AS xh1,
        (b0.nxl0 & (b0.nxl0 - 1)) AS nxl1,
        (b0.nxh0 & (b0.nxh0 - 1)) AS nxh1
    ) b1
    CROSS JOIN LATERAL (
      SELECT
        (b1.xl1 & (b1.xl1 - 1)) AS xl2,
        (b1.xh1 & (b1.xh1 - 1)) AS xh2,
        (b1.nxl1 & (b1.nxl1 - 1)) AS nxl2,
        (b1.nxh1 & (b1.nxh1 - 1)) AS nxh2
    ) b2
    CROSS JOIN LATERAL (
      SELECT
        ((b0.xl0 <> 0)::int + (b1.xl1 <> 0)::int + (b2.xl2 <> 0)::int + ((b2.xl2 & (b2.xl2 - 1)) <> 0)::int
         + (b0.xh0 <> 0)::int + (b1.xh1 <> 0)::int + (b2.xh2 <> 0)::int + ((b2.xh2 & (b2.xh2 - 1)) <> 0)::int) AS self_cnt,
        ((b0.nxl0 <> 0)::int + (b1.nxl1 <> 0)::int + (b2.nxl2 <> 0)::int + ((b2.nxl2 & (b2.nxl2 - 1)) <> 0)::int
         + (b0.nxh0 <> 0)::int + (b1.nxh1 <> 0)::int + (b2.nxh2 <> 0)::int + ((b2.nxh2 & (b2.nxh2 - 1)) <> 0)::int) AS ns_cnt
    ) bc_ns
    WHERE bc_ns.self_cnt >= (SELECT min_matched_core_items FROM params)
    GROUP BY sc.champ_id, sc.cand_id, mb.mb_id, mb.m_rows
  ) ov
  GROUP BY ov.champ_id, ov.cand_id
),
route_pick_4 AS MATERIALIZED (
  SELECT champ_id, 4::int AS pick_step, cand_id
  FROM (
    SELECT
      sc.champ_id,
      sc.cand_id,
      ROW_NUMBER() OVER (
        PARTITION BY sc.champ_id
        ORDER BY
          (sc.m_rows - COALESCE(so.strongly_prev_rows, 0)) DESC,
          sc.core_size DESC,
          sc.m_rows DESC,
          sc.core_items ASC
      )::int AS rn
    FROM step4_pool sc
    LEFT JOIN step4_overlap so
      ON so.champ_id = sc.champ_id
     AND so.cand_id = sc.cand_id
    JOIN champ_totals ct
      ON ct.champ_id = sc.champ_id
    WHERE (sc.m_rows - COALESCE(so.strongly_prev_rows, 0)) >= (SELECT min_route_rows FROM params)
      AND ((sc.m_rows - COALESCE(so.strongly_prev_rows, 0))::numeric / NULLIF(ct.total_rows, 0)) >= (SELECT min_route_share FROM params)
      AND (COALESCE(so.strongly_prev_rows, 0)::numeric / NULLIF(sc.m_rows, 0)) <= (SELECT max_existing_row_overlap FROM params)
  ) ranked
  WHERE rn = 1
),
selected_routes_raw AS MATERIALIZED (
  SELECT champ_id, pick_step, cand_id FROM prev_1_3
  UNION ALL
  SELECT champ_id, pick_step, cand_id FROM route_pick_4
),
-- ============================================================================
-- POST-ASSIGNMENT REFINEMENT LOOP (Pass 1 -> Pass 2 -> Pass 3 -> Final):
-- Guarantees on final assigned rows:
--   1. Post-assignment near-duplicate build profiles are merged/dropped (Point 4).
--   2. Every core item has >=50% share on its final assigned route rows (Point 2).
--   3. Trimmed cores preserve >=2 items, Jaccard <=0.25, and no shared <35% signature.
-- ============================================================================
p1_basket_assign AS MATERIALIZED (
  SELECT champ_id, basket_id, basket_rows, pick_step, cand_id
  FROM (
    SELECT
      sr.champ_id,
      bm.basket_id,
      bm.basket_rows,
      sr.pick_step,
      sr.cand_id,
      ROW_NUMBER() OVER (
        PARTITION BY sr.champ_id, bm.basket_id
        ORDER BY
          (SUM(cci.inv_share) / NULLIF(cci.core_size, 0)) DESC,
          COUNT(*) DESC,
          sr.pick_step ASC
      )::int AS rn
    FROM selected_routes_raw sr
    JOIN cand_core_items cci
      ON cci.champ_id = sr.champ_id
     AND cci.cand_id = sr.cand_id
    JOIN basket_masks bm
      ON bm.champ_id = sr.champ_id
     AND ((bm.mask_lo & cci.item_mask_lo) <> 0 OR (bm.mask_hi & cci.item_mask_hi) <> 0)
    GROUP BY sr.champ_id, bm.basket_id, bm.basket_rows, sr.pick_step, sr.cand_id, cci.core_size
    HAVING COUNT(*) >= (SELECT min_matched_core_items FROM params)
  ) r
  WHERE rn = 1
),
p1_routes AS MATERIALIZED (
  SELECT
    p1a.champ_id,
    ROW_NUMBER() OVER (PARTITION BY p1a.champ_id ORDER BY p1a.pick_step ASC)::int AS ord,
    p1a.pick_step,
    p1a.cand_id,
    vc.core_items,
    vc.canon_items,
    vc.core_size,
    SUM(p1a.basket_rows)::int AS route_rows
  FROM p1_basket_assign p1a
  JOIN valid_candidates vc
    ON vc.champ_id = p1a.champ_id
   AND vc.cand_id = p1a.cand_id
  JOIN champ_totals ct
    ON ct.champ_id = p1a.champ_id
  GROUP BY p1a.champ_id, p1a.pick_step, p1a.cand_id, vc.core_items, vc.canon_items, vc.core_size, ct.total_rows
  HAVING SUM(p1a.basket_rows) >= (SELECT min_route_rows FROM params)
     AND (SUM(p1a.basket_rows)::numeric / NULLIF(ct.total_rows, 0)) >= (SELECT min_route_share FROM params)
),
p1_profiles AS MATERIALIZED (
  SELECT
    r.champ_id,
    r.ord,
    cbci.canon_id,
    (SUM(cbci.basket_rows)::numeric / NULLIF(r.route_rows, 0)) AS share
  FROM p1_routes r
  JOIN p1_basket_assign p1a
    ON p1a.champ_id = r.champ_id
   AND p1a.pick_step = r.pick_step
  JOIN champ_basket_canon_items cbci
    ON cbci.champ_id = p1a.champ_id
   AND cbci.basket_id = p1a.basket_id
  GROUP BY r.champ_id, r.ord, r.route_rows, cbci.canon_id
),
p1_bad_twins AS (
  SELECT
    pairs.champ_id,
    pairs.ord_a,
    pairs.ord_b
  FROM (
    SELECT
      base.*,
      (
        NOT base.is_shared_core
        AND NOT (
          NOT base.is_shared_core AND base.q_s > base.p_s
          AND ROW_NUMBER() OVER (
            PARTITION BY base.champ_id, base.ord_a, base.ord_b, (NOT base.is_shared_core AND base.q_s > base.p_s)
            ORDER BY (base.q_s - base.p_s) DESC, base.q_s DESC, base.canon_id ASC
          ) = 1
        )
        AND NOT (
          NOT base.is_shared_core AND base.p_s > base.q_s
          AND ROW_NUMBER() OVER (
            PARTITION BY base.champ_id, base.ord_a, base.ord_b, (NOT base.is_shared_core AND base.p_s > base.q_s)
            ORDER BY (base.p_s - base.q_s) DESC, base.p_s DESC, base.canon_id ASC
          ) = 1
        )
      ) AS in_res
    FROM (
      SELECT
        ra.champ_id,
        ra.ord AS ord_a,
        rb.ord AS ord_b,
        EXISTS (
          SELECT 1
          FROM unnest(ra.canon_items) ua(c)
          WHERE ua.c = ANY(rb.canon_items)
        ) AS has_shared_core,
        cci.canon_id,
        COALESCE(pa.share, 0::numeric) AS p_s,
        COALESCE(pb.share, 0::numeric) AS q_s,
        (cci.canon_id = ANY(ra.canon_items) AND cci.canon_id = ANY(rb.canon_items)) AS is_shared_core
      FROM p1_routes ra
      JOIN p1_routes rb
        ON rb.champ_id = ra.champ_id
       AND rb.ord > ra.ord
      JOIN champ_canon_items cci
        ON cci.champ_id = ra.champ_id
      LEFT JOIN p1_profiles pa
        ON pa.champ_id = ra.champ_id
       AND pa.ord = ra.ord
       AND pa.canon_id = cci.canon_id
      LEFT JOIN p1_profiles pb
        ON pb.champ_id = rb.champ_id
       AND pb.ord = rb.ord
       AND pb.canon_id = cci.canon_id
      WHERE pa.share IS NOT NULL OR pb.share IS NOT NULL
    ) base
  ) pairs
  GROUP BY pairs.champ_id, pairs.ord_a, pairs.ord_b, pairs.has_shared_core
  HAVING (SUM(pairs.p_s * pairs.q_s) / NULLIF(SQRT(SUM(pairs.p_s * pairs.p_s)) * SQRT(SUM(pairs.q_s * pairs.q_s)), 0)) > (SELECT max_route_profile_cosine FROM params)
      OR (
        CASE
          WHEN COALESCE(SUM(pairs.p_s * pairs.p_s) FILTER (WHERE pairs.in_res), 0) = 0
            OR COALESCE(SUM(pairs.q_s * pairs.q_s) FILTER (WHERE pairs.in_res), 0) = 0
            THEN CASE WHEN pairs.has_shared_core THEN 1.0::numeric ELSE 0.0::numeric END
          ELSE (
            COALESCE(SUM(pairs.p_s * pairs.q_s) FILTER (WHERE pairs.in_res), 0)
            / NULLIF(
                SQRT(SUM(pairs.p_s * pairs.p_s) FILTER (WHERE pairs.in_res))
                * SQRT(SUM(pairs.q_s * pairs.q_s) FILTER (WHERE pairs.in_res)),
                0
              )
          )
        END
      ) > (SELECT max_post_swap_profile_cosine FROM params)
),
p1_kept_flags AS (
  SELECT
    c_list.champ_id,
    TRUE AS k1,
    NOT COALESCE(b12.is_bad, FALSE) AS k2,
    (NOT COALESCE(b13.is_bad, FALSE))
      AND NOT ((NOT COALESCE(b12.is_bad, FALSE)) AND COALESCE(b23.is_bad, FALSE)) AS k3,
    (NOT COALESCE(b14.is_bad, FALSE))
      AND NOT ((NOT COALESCE(b12.is_bad, FALSE)) AND COALESCE(b24.is_bad, FALSE))
      AND NOT (
        ((NOT COALESCE(b13.is_bad, FALSE)) AND NOT ((NOT COALESCE(b12.is_bad, FALSE)) AND COALESCE(b23.is_bad, FALSE)))
        AND COALESCE(b34.is_bad, FALSE)
      ) AS k4
  FROM (SELECT DISTINCT champ_id FROM p1_routes) c_list
  LEFT JOIN (SELECT champ_id, TRUE AS is_bad FROM p1_bad_twins WHERE ord_a = 1 AND ord_b = 2) b12 ON b12.champ_id = c_list.champ_id
  LEFT JOIN (SELECT champ_id, TRUE AS is_bad FROM p1_bad_twins WHERE ord_a = 1 AND ord_b = 3) b13 ON b13.champ_id = c_list.champ_id
  LEFT JOIN (SELECT champ_id, TRUE AS is_bad FROM p1_bad_twins WHERE ord_a = 2 AND ord_b = 3) b23 ON b23.champ_id = c_list.champ_id
  LEFT JOIN (SELECT champ_id, TRUE AS is_bad FROM p1_bad_twins WHERE ord_a = 1 AND ord_b = 4) b14 ON b14.champ_id = c_list.champ_id
  LEFT JOIN (SELECT champ_id, TRUE AS is_bad FROM p1_bad_twins WHERE ord_a = 2 AND ord_b = 4) b24 ON b24.champ_id = c_list.champ_id
  LEFT JOIN (SELECT champ_id, TRUE AS is_bad FROM p1_bad_twins WHERE ord_a = 3 AND ord_b = 4) b34 ON b34.champ_id = c_list.champ_id
),
p1_kept_routes AS MATERIALIZED (
  SELECT
    r.champ_id,
    r.pick_step,
    r.core_items
  FROM p1_routes r
  JOIN p1_kept_flags kf
    ON kf.champ_id = r.champ_id
  WHERE (r.ord = 1 AND kf.k1)
     OR (r.ord = 2 AND kf.k2)
     OR (r.ord = 3 AND kf.k3)
     OR (r.ord = 4 AND kf.k4)
),
-- Pass 2: Re-assign baskets after twin merging, then drop/re-derive any core item <50% on its assigned rows
p2_basket_assign AS MATERIALIZED (
  SELECT champ_id, basket_id, basket_rows, pick_step
  FROM (
    SELECT
      kr.champ_id,
      bm.basket_id,
      bm.basket_rows,
      kr.pick_step,
      ROW_NUMBER() OVER (
        PARTITION BY kr.champ_id, bm.basket_id
        ORDER BY
          (SUM(ci.inv_share) / NULLIF(cardinality(kr.core_items), 0)) DESC,
          COUNT(*) DESC,
          kr.pick_step ASC
      )::int AS rn
    FROM p1_kept_routes kr
    CROSS JOIN LATERAL unnest(kr.core_items) AS u(item_id)
    JOIN cand_items ci
      ON ci.champ_id = kr.champ_id
     AND ci.item_id = u.item_id
    JOIN basket_masks bm
      ON bm.champ_id = kr.champ_id
     AND ((bm.mask_lo & ci.mask_lo) <> 0 OR (bm.mask_hi & ci.mask_hi) <> 0)
    GROUP BY kr.champ_id, bm.basket_id, bm.basket_rows, kr.pick_step, kr.core_items
    HAVING COUNT(*) >= (SELECT min_matched_core_items FROM params)
  ) r
  WHERE rn = 1
),
p2_routes AS MATERIALIZED (
  SELECT
    p2a.champ_id,
    p2a.pick_step,
    kr.core_items,
    SUM(p2a.basket_rows)::int AS route_rows
  FROM p2_basket_assign p2a
  JOIN p1_kept_routes kr
    ON kr.champ_id = p2a.champ_id
   AND kr.pick_step = p2a.pick_step
  JOIN champ_totals ct
    ON ct.champ_id = p2a.champ_id
  GROUP BY p2a.champ_id, p2a.pick_step, kr.core_items, ct.total_rows
  HAVING SUM(p2a.basket_rows) >= (SELECT min_route_rows FROM params)
     AND (SUM(p2a.basket_rows)::numeric / NULLIF(ct.total_rows, 0)) >= (SELECT min_route_share FROM params)
),
p2_core_item_counts AS (
  SELECT
    r.champ_id,
    r.pick_step,
    r.route_rows,
    ci.item_id,
    ci.canonical_id,
    COALESCE(SUM(p2a.basket_rows) FILTER (
      WHERE (bm.mask_lo & ci.mask_lo) <> 0 OR (bm.mask_hi & ci.mask_hi) <> 0
    ), 0)::int AS item_route_rows
  FROM p2_routes r
  CROSS JOIN LATERAL unnest(r.core_items) AS u(item_id)
  JOIN cand_items ci
    ON ci.champ_id = r.champ_id
   AND ci.item_id = u.item_id
  JOIN p2_basket_assign p2a
    ON p2a.champ_id = r.champ_id
   AND p2a.pick_step = r.pick_step
  JOIN basket_masks bm
    ON bm.champ_id = p2a.champ_id
   AND bm.basket_id = p2a.basket_id
  GROUP BY r.champ_id, r.pick_step, r.route_rows, ci.item_id, ci.canonical_id
),
p2_trimmed_raw AS MATERIALIZED (
  SELECT
    ic.champ_id,
    ROW_NUMBER() OVER (PARTITION BY ic.champ_id ORDER BY ic.pick_step ASC)::int AS ord,
    ic.pick_step,
    array_agg(ic.item_id ORDER BY ic.item_id ASC) AS core_items,
    array_agg(ic.canonical_id ORDER BY ic.canonical_id ASC) AS canon_items,
    COUNT(*)::int AS core_size
  FROM p2_core_item_counts ic
  WHERE (ic.item_route_rows::numeric / NULLIF(ic.route_rows, 0)) >= (SELECT min_core_item_route_share FROM params)
  GROUP BY ic.champ_id, ic.pick_step
  HAVING COUNT(*) >= (SELECT min_matched_core_items FROM params)
),
p2_bad_jaccard AS (
  SELECT
    a.champ_id,
    a.ord AS ord_a,
    b.ord AS ord_b
  FROM p2_trimmed_raw a
  JOIN p2_trimmed_raw b
    ON b.champ_id = a.champ_id
   AND b.ord > a.ord
  LEFT JOIN LATERAL (
    SELECT
      COUNT(*)::int AS shared_cnt,
      COUNT(*) FILTER (WHERE cct.canon_elig_share < (SELECT min_shared_staple_share FROM params))::int AS non_staple_cnt
    FROM unnest(a.canon_items) ua(canon_id)
    JOIN unnest(b.canon_items) ub(canon_id)
      ON ub.canon_id = ua.canon_id
    JOIN champ_canon_totals cct
      ON cct.champ_id = a.champ_id
     AND cct.canon_id = ua.canon_id
  ) sh ON true
  WHERE COALESCE(sh.non_staple_cnt, 0) > 0
     OR (
       COALESCE(sh.shared_cnt, 0)::numeric
       / NULLIF(a.core_size + b.core_size - COALESCE(sh.shared_cnt, 0), 0)
     ) > (SELECT max_core_jaccard FROM params)
),
p2_kept_flags AS (
  SELECT
    c_list.champ_id,
    TRUE AS k1,
    NOT COALESCE(b12.is_bad, FALSE) AS k2,
    (NOT COALESCE(b13.is_bad, FALSE))
      AND NOT ((NOT COALESCE(b12.is_bad, FALSE)) AND COALESCE(b23.is_bad, FALSE)) AS k3,
    (NOT COALESCE(b14.is_bad, FALSE))
      AND NOT ((NOT COALESCE(b12.is_bad, FALSE)) AND COALESCE(b24.is_bad, FALSE))
      AND NOT (
        ((NOT COALESCE(b13.is_bad, FALSE)) AND NOT ((NOT COALESCE(b12.is_bad, FALSE)) AND COALESCE(b23.is_bad, FALSE)))
        AND COALESCE(b34.is_bad, FALSE)
      ) AS k4
  FROM (SELECT DISTINCT champ_id FROM p2_trimmed_raw) c_list
  LEFT JOIN (SELECT champ_id, TRUE AS is_bad FROM p2_bad_jaccard WHERE ord_a = 1 AND ord_b = 2) b12 ON b12.champ_id = c_list.champ_id
  LEFT JOIN (SELECT champ_id, TRUE AS is_bad FROM p2_bad_jaccard WHERE ord_a = 1 AND ord_b = 3) b13 ON b13.champ_id = c_list.champ_id
  LEFT JOIN (SELECT champ_id, TRUE AS is_bad FROM p2_bad_jaccard WHERE ord_a = 2 AND ord_b = 3) b23 ON b23.champ_id = c_list.champ_id
  LEFT JOIN (SELECT champ_id, TRUE AS is_bad FROM p2_bad_jaccard WHERE ord_a = 1 AND ord_b = 4) b14 ON b14.champ_id = c_list.champ_id
  LEFT JOIN (SELECT champ_id, TRUE AS is_bad FROM p2_bad_jaccard WHERE ord_a = 2 AND ord_b = 4) b24 ON b24.champ_id = c_list.champ_id
  LEFT JOIN (SELECT champ_id, TRUE AS is_bad FROM p2_bad_jaccard WHERE ord_a = 3 AND ord_b = 4) b34 ON b34.champ_id = c_list.champ_id
),
p2_kept_routes AS MATERIALIZED (
  SELECT
    r.champ_id,
    r.pick_step,
    r.core_items,
    r.canon_items,
    r.core_size
  FROM p2_trimmed_raw r
  JOIN p2_kept_flags kf
    ON kf.champ_id = r.champ_id
  WHERE (r.ord = 1 AND kf.k1)
     OR (r.ord = 2 AND kf.k2)
     OR (r.ord = 3 AND kf.k3)
     OR (r.ord = 4 AND kf.k4)
),
-- Pass 3: Second trim-and-verify step (exhausts 4 -> 3 -> 2 fixed point) + post-trim profile twin check
p3_basket_assign AS MATERIALIZED (
  SELECT champ_id, basket_id, basket_rows, pick_step
  FROM (
    SELECT
      kr.champ_id,
      bm.basket_id,
      bm.basket_rows,
      kr.pick_step,
      ROW_NUMBER() OVER (
        PARTITION BY kr.champ_id, bm.basket_id
        ORDER BY
          (SUM(ci.inv_share) / NULLIF(kr.core_size, 0)) DESC,
          COUNT(*) DESC,
          kr.pick_step ASC
      )::int AS rn
    FROM p2_kept_routes kr
    CROSS JOIN LATERAL unnest(kr.core_items) AS u(item_id)
    JOIN cand_items ci
      ON ci.champ_id = kr.champ_id
     AND ci.item_id = u.item_id
    JOIN basket_masks bm
      ON bm.champ_id = kr.champ_id
     AND ((bm.mask_lo & ci.mask_lo) <> 0 OR (bm.mask_hi & ci.mask_hi) <> 0)
    GROUP BY kr.champ_id, bm.basket_id, bm.basket_rows, kr.pick_step, kr.core_size
    HAVING COUNT(*) >= (SELECT min_matched_core_items FROM params)
  ) r
  WHERE rn = 1
),
p3_routes AS MATERIALIZED (
  SELECT
    p3a.champ_id,
    p3a.pick_step,
    kr.core_items,
    SUM(p3a.basket_rows)::int AS route_rows
  FROM p3_basket_assign p3a
  JOIN p2_kept_routes kr
    ON kr.champ_id = p3a.champ_id
   AND kr.pick_step = p3a.pick_step
  JOIN champ_totals ct
    ON ct.champ_id = p3a.champ_id
  GROUP BY p3a.champ_id, p3a.pick_step, kr.core_items, ct.total_rows
  HAVING SUM(p3a.basket_rows) >= (SELECT min_route_rows FROM params)
     AND (SUM(p3a.basket_rows)::numeric / NULLIF(ct.total_rows, 0)) >= (SELECT min_route_share FROM params)
),
p3_core_item_counts AS (
  SELECT
    r.champ_id,
    r.pick_step,
    r.route_rows,
    ci.item_id,
    ci.canonical_id,
    COALESCE(SUM(p3a.basket_rows) FILTER (
      WHERE (bm.mask_lo & ci.mask_lo) <> 0 OR (bm.mask_hi & ci.mask_hi) <> 0
    ), 0)::int AS item_route_rows
  FROM p3_routes r
  CROSS JOIN LATERAL unnest(r.core_items) AS u(item_id)
  JOIN cand_items ci
    ON ci.champ_id = r.champ_id
   AND ci.item_id = u.item_id
  JOIN p3_basket_assign p3a
    ON p3a.champ_id = r.champ_id
   AND p3a.pick_step = r.pick_step
  JOIN basket_masks bm
    ON bm.champ_id = p3a.champ_id
   AND bm.basket_id = p3a.basket_id
  GROUP BY r.champ_id, r.pick_step, r.route_rows, ci.item_id, ci.canonical_id
),
p3_trimmed_cores AS MATERIALIZED (
  SELECT
    ic.champ_id,
    ic.pick_step,
    array_agg(ic.item_id ORDER BY ic.item_id ASC) AS core_items,
    array_agg(ic.canonical_id ORDER BY ic.canonical_id ASC) AS canon_items,
    COUNT(*)::int AS core_size
  FROM p3_core_item_counts ic
  WHERE (ic.item_route_rows::numeric / NULLIF(ic.route_rows, 0)) >= (SELECT min_core_item_route_share FROM params)
  GROUP BY ic.champ_id, ic.pick_step
  HAVING COUNT(*) >= (SELECT min_matched_core_items FROM params)
),
p3_post_trim_assign AS MATERIALIZED (
  SELECT champ_id, basket_id, basket_rows, pick_step
  FROM (
    SELECT
      tc.champ_id,
      bm.basket_id,
      bm.basket_rows,
      tc.pick_step,
      ROW_NUMBER() OVER (
        PARTITION BY tc.champ_id, bm.basket_id
        ORDER BY
          (SUM(ci.inv_share) / NULLIF(tc.core_size, 0)) DESC,
          COUNT(*) DESC,
          tc.pick_step ASC
      )::int AS rn
    FROM p3_trimmed_cores tc
    CROSS JOIN LATERAL unnest(tc.core_items) AS u(item_id)
    JOIN cand_items ci
      ON ci.champ_id = tc.champ_id
     AND ci.item_id = u.item_id
    JOIN basket_masks bm
      ON bm.champ_id = tc.champ_id
     AND ((bm.mask_lo & ci.mask_lo) <> 0 OR (bm.mask_hi & ci.mask_hi) <> 0)
    GROUP BY tc.champ_id, bm.basket_id, bm.basket_rows, tc.pick_step, tc.core_size
    HAVING COUNT(*) >= (SELECT min_matched_core_items FROM params)
  ) r
  WHERE rn = 1
),
p3_trimmed_raw AS MATERIALIZED (
  SELECT
    tc.champ_id,
    ROW_NUMBER() OVER (PARTITION BY tc.champ_id ORDER BY tc.pick_step ASC)::int AS ord,
    tc.pick_step,
    tc.core_items,
    tc.canon_items,
    tc.core_size,
    SUM(pta.basket_rows)::int AS route_rows
  FROM p3_trimmed_cores tc
  JOIN p3_post_trim_assign pta
    ON pta.champ_id = tc.champ_id
   AND pta.pick_step = tc.pick_step
  JOIN champ_totals ct
    ON ct.champ_id = tc.champ_id
  GROUP BY tc.champ_id, tc.pick_step, tc.core_items, tc.canon_items, tc.core_size, ct.total_rows
  HAVING SUM(pta.basket_rows) >= (SELECT min_route_rows FROM params)
     AND (SUM(pta.basket_rows)::numeric / NULLIF(ct.total_rows, 0)) >= (SELECT min_route_share FROM params)
),
p3_profiles AS (
  SELECT
    tr.champ_id,
    tr.ord,
    cbci.canon_id,
    (SUM(cbci.basket_rows)::numeric / NULLIF(tr.route_rows, 0)) AS share
  FROM p3_trimmed_raw tr
  JOIN p3_post_trim_assign pta
    ON pta.champ_id = tr.champ_id
   AND pta.pick_step = tr.pick_step
  JOIN champ_basket_canon_items cbci
    ON cbci.champ_id = pta.champ_id
   AND cbci.basket_id = pta.basket_id
  GROUP BY tr.champ_id, tr.ord, tr.route_rows, cbci.canon_id
),
p3_bad_pairs AS (
  SELECT a.champ_id, a.ord AS ord_a, b.ord AS ord_b
  FROM p3_trimmed_raw a
  JOIN p3_trimmed_raw b
    ON b.champ_id = a.champ_id
   AND b.ord > a.ord
  LEFT JOIN LATERAL (
    SELECT
      COUNT(*)::int AS shared_cnt,
      COUNT(*) FILTER (WHERE cct.canon_elig_share < (SELECT min_shared_staple_share FROM params))::int AS non_staple_cnt
    FROM unnest(a.canon_items) ua(canon_id)
    JOIN unnest(b.canon_items) ub(canon_id)
      ON ub.canon_id = ua.canon_id
    JOIN champ_canon_totals cct
      ON cct.champ_id = a.champ_id
     AND cct.canon_id = ua.canon_id
  ) sh ON true
  WHERE COALESCE(sh.non_staple_cnt, 0) > 0
     OR (
       COALESCE(sh.shared_cnt, 0)::numeric
       / NULLIF(a.core_size + b.core_size - COALESCE(sh.shared_cnt, 0), 0)
     ) > (SELECT max_core_jaccard FROM params)
  UNION
  SELECT
    pairs.champ_id,
    pairs.ord_a,
    pairs.ord_b
  FROM (
    SELECT
      base.*,
      (
        NOT base.is_shared_core
        AND NOT (
          NOT base.is_shared_core AND base.q_s > base.p_s
          AND ROW_NUMBER() OVER (
            PARTITION BY base.champ_id, base.ord_a, base.ord_b, (NOT base.is_shared_core AND base.q_s > base.p_s)
            ORDER BY (base.q_s - base.p_s) DESC, base.q_s DESC, base.canon_id ASC
          ) = 1
        )
        AND NOT (
          NOT base.is_shared_core AND base.p_s > base.q_s
          AND ROW_NUMBER() OVER (
            PARTITION BY base.champ_id, base.ord_a, base.ord_b, (NOT base.is_shared_core AND base.p_s > base.q_s)
            ORDER BY (base.p_s - base.q_s) DESC, base.p_s DESC, base.canon_id ASC
          ) = 1
        )
      ) AS in_res
    FROM (
      SELECT
        ra.champ_id,
        ra.ord AS ord_a,
        rb.ord AS ord_b,
        EXISTS (
          SELECT 1
          FROM unnest(ra.canon_items) ua(c)
          WHERE ua.c = ANY(rb.canon_items)
        ) AS has_shared_core,
        cci.canon_id,
        COALESCE(pa.share, 0::numeric) AS p_s,
        COALESCE(pb.share, 0::numeric) AS q_s,
        (cci.canon_id = ANY(ra.canon_items) AND cci.canon_id = ANY(rb.canon_items)) AS is_shared_core
      FROM p3_trimmed_raw ra
      JOIN p3_trimmed_raw rb
        ON rb.champ_id = ra.champ_id
       AND rb.ord > ra.ord
      JOIN champ_canon_items cci
        ON cci.champ_id = ra.champ_id
      LEFT JOIN p3_profiles pa
        ON pa.champ_id = ra.champ_id
       AND pa.ord = ra.ord
       AND pa.canon_id = cci.canon_id
      LEFT JOIN p3_profiles pb
        ON pb.champ_id = rb.champ_id
       AND pb.ord = rb.ord
       AND pb.canon_id = cci.canon_id
      WHERE pa.share IS NOT NULL OR pb.share IS NOT NULL
    ) base
  ) pairs
  GROUP BY pairs.champ_id, pairs.ord_a, pairs.ord_b, pairs.has_shared_core
  HAVING (SUM(pairs.p_s * pairs.q_s) / NULLIF(SQRT(SUM(pairs.p_s * pairs.p_s)) * SQRT(SUM(pairs.q_s * pairs.q_s)), 0)) > (SELECT max_route_profile_cosine FROM params)
      OR (
        CASE
          WHEN COALESCE(SUM(pairs.p_s * pairs.p_s) FILTER (WHERE pairs.in_res), 0) = 0
            OR COALESCE(SUM(pairs.q_s * pairs.q_s) FILTER (WHERE pairs.in_res), 0) = 0
            THEN CASE WHEN pairs.has_shared_core THEN 1.0::numeric ELSE 0.0::numeric END
          ELSE (
            COALESCE(SUM(pairs.p_s * pairs.q_s) FILTER (WHERE pairs.in_res), 0)
            / NULLIF(
                SQRT(SUM(pairs.p_s * pairs.p_s) FILTER (WHERE pairs.in_res))
                * SQRT(SUM(pairs.q_s * pairs.q_s) FILTER (WHERE pairs.in_res)),
                0
              )
          )
        END
      ) > (SELECT max_post_swap_profile_cosine FROM params)
),
p3_kept_flags AS (
  SELECT
    c_list.champ_id,
    TRUE AS k1,
    NOT COALESCE(b12.is_bad, FALSE) AS k2,
    (NOT COALESCE(b13.is_bad, FALSE))
      AND NOT ((NOT COALESCE(b12.is_bad, FALSE)) AND COALESCE(b23.is_bad, FALSE)) AS k3,
    (NOT COALESCE(b14.is_bad, FALSE))
      AND NOT ((NOT COALESCE(b12.is_bad, FALSE)) AND COALESCE(b24.is_bad, FALSE))
      AND NOT (
        ((NOT COALESCE(b13.is_bad, FALSE)) AND NOT ((NOT COALESCE(b12.is_bad, FALSE)) AND COALESCE(b23.is_bad, FALSE)))
        AND COALESCE(b34.is_bad, FALSE)
      ) AS k4
  FROM (SELECT DISTINCT champ_id FROM p3_trimmed_raw) c_list
  LEFT JOIN (SELECT champ_id, TRUE AS is_bad FROM p3_bad_pairs WHERE ord_a = 1 AND ord_b = 2) b12 ON b12.champ_id = c_list.champ_id
  LEFT JOIN (SELECT champ_id, TRUE AS is_bad FROM p3_bad_pairs WHERE ord_a = 1 AND ord_b = 3) b13 ON b13.champ_id = c_list.champ_id
  LEFT JOIN (SELECT champ_id, TRUE AS is_bad FROM p3_bad_pairs WHERE ord_a = 2 AND ord_b = 3) b23 ON b23.champ_id = c_list.champ_id
  LEFT JOIN (SELECT champ_id, TRUE AS is_bad FROM p3_bad_pairs WHERE ord_a = 1 AND ord_b = 4) b14 ON b14.champ_id = c_list.champ_id
  LEFT JOIN (SELECT champ_id, TRUE AS is_bad FROM p3_bad_pairs WHERE ord_a = 2 AND ord_b = 4) b24 ON b24.champ_id = c_list.champ_id
  LEFT JOIN (SELECT champ_id, TRUE AS is_bad FROM p3_bad_pairs WHERE ord_a = 3 AND ord_b = 4) b34 ON b34.champ_id = c_list.champ_id
),
surviving_route_defs AS MATERIALIZED (
  SELECT
    r.champ_id,
    r.pick_step,
    r.core_items,
    r.canon_items,
    r.core_size
  FROM p3_trimmed_raw r
  JOIN p3_kept_flags kf
    ON kf.champ_id = r.champ_id
  WHERE (r.ord = 1 AND kf.k1)
     OR (r.ord = 2 AND kf.k2)
     OR (r.ord = 3 AND kf.k3)
     OR (r.ord = 4 AND kf.k4)
),
-- Final competitive basket assignment onto verified route cores
final_basket_assign_raw AS MATERIALIZED (
  SELECT champ_id, basket_id, fin_items, basket_rows, pick_step
  FROM (
    SELECT
      srd.champ_id,
      bm.basket_id,
      bm.fin_items,
      bm.basket_rows,
      srd.pick_step,
      ROW_NUMBER() OVER (
        PARTITION BY srd.champ_id, bm.basket_id
        ORDER BY
          (SUM(ci.inv_share) / NULLIF(srd.core_size, 0)) DESC,
          COUNT(*) DESC,
          srd.pick_step ASC
      )::int AS rn
    FROM surviving_route_defs srd
    CROSS JOIN LATERAL unnest(srd.core_items) AS u(item_id)
    JOIN cand_items ci
      ON ci.champ_id = srd.champ_id
     AND ci.item_id = u.item_id
    JOIN basket_masks bm
      ON bm.champ_id = srd.champ_id
     AND ((bm.mask_lo & ci.mask_lo) <> 0 OR (bm.mask_hi & ci.mask_hi) <> 0)
    GROUP BY srd.champ_id, bm.basket_id, bm.fin_items, bm.basket_rows, srd.pick_step, srd.core_size
    HAVING COUNT(*) >= (SELECT min_matched_core_items FROM params)
  ) r
  WHERE rn = 1
),
final_routes AS MATERIALIZED (
  SELECT
    srd.champ_id,
    ROW_NUMBER() OVER (
      PARTITION BY srd.champ_id
      ORDER BY SUM(fba.basket_rows) DESC, srd.core_items ASC
    )::int AS route_id,
    srd.pick_step,
    srd.core_items,
    srd.canon_items,
    srd.core_size,
    SUM(fba.basket_rows)::int AS route_rows,
    SUM(fba.basket_rows)::numeric / NULLIF(ct.total_rows, 0) AS route_share,
    SUM(fba.basket_rows)::numeric / NULLIF(ct.eligible_rows, 0) AS route_eligible_share
  FROM surviving_route_defs srd
  JOIN final_basket_assign_raw fba
    ON fba.champ_id = srd.champ_id
   AND fba.pick_step = srd.pick_step
  JOIN champ_totals ct
    ON ct.champ_id = srd.champ_id
  GROUP BY srd.champ_id, srd.pick_step, srd.core_items, srd.canon_items, srd.core_size, ct.total_rows, ct.eligible_rows
  HAVING SUM(fba.basket_rows) >= (SELECT min_route_rows FROM params)
     AND (SUM(fba.basket_rows)::numeric / NULLIF(ct.total_rows, 0)) >= (SELECT min_route_share FROM params)
),
final_basket_assignment AS MATERIALIZED (
  SELECT
    fr.champ_id,
    fr.route_id,
    fba.basket_id,
    fba.fin_items,
    fba.basket_rows
  FROM final_routes fr
  JOIN final_basket_assign_raw fba
    ON fba.champ_id = fr.champ_id
   AND fba.pick_step = fr.pick_step
),
champ_route_counts AS (
  SELECT
    champ_id,
    COUNT(*)::int AS n_routes
  FROM final_routes
  GROUP BY champ_id
),
final_route_item_counts AS (
  SELECT
    fba.champ_id,
    fba.route_id,
    u.item_id,
    SUM(fba.basket_rows)::int AS rows_on_route
  FROM final_basket_assignment fba
  CROSS JOIN LATERAL unnest(fba.fin_items) AS u(item_id)
  GROUP BY fba.champ_id, fba.route_id, u.item_id
),
route_core_item_stats AS (
  SELECT
    fr.champ_id,
    fr.route_id,
    u.item_id,
    cat.item_name,
    COALESCE(fric.rows_on_route, 0)::int AS rows_on_route,
    ci.item_rows AS champion_eligible_rows,
    ROUND(COALESCE(fric.rows_on_route, 0)::numeric / NULLIF(fr.route_rows, 0), 4) AS share_on_route,
    ROUND(
      (COALESCE(fric.rows_on_route, 0)::numeric * ct.eligible_rows)
      / NULLIF(fr.route_rows::numeric * ci.item_rows, 0),
      3
    ) AS lift_on_route
  FROM final_routes fr
  CROSS JOIN LATERAL unnest(fr.core_items) AS u(item_id)
  JOIN catalog_items cat
    ON cat.item_id = u.item_id
  JOIN cand_items ci
    ON ci.champ_id = fr.champ_id
   AND ci.item_id = u.item_id
  JOIN champ_totals ct
    ON ct.champ_id = fr.champ_id
  LEFT JOIN final_route_item_counts fric
    ON fric.champ_id = fr.champ_id
   AND fric.route_id = fr.route_id
   AND fric.item_id = u.item_id
),
route_core_items_json AS (
  SELECT
    rcis.champ_id,
    rcis.route_id,
    jsonb_agg(rcis.item_id ORDER BY rcis.rows_on_route DESC, rcis.lift_on_route DESC, rcis.item_id ASC) AS core_items_arr,
    jsonb_agg(
      jsonb_build_object(
        'item_id', rcis.item_id,
        'name', rcis.item_name,
        'rows_on_route', rcis.rows_on_route,
        'champion_eligible_rows', rcis.champion_eligible_rows,
        'share_on_route', rcis.share_on_route,
        'lift_on_route', rcis.lift_on_route
      )
      ORDER BY rcis.rows_on_route DESC, rcis.lift_on_route DESC, rcis.item_id ASC
    ) AS core_items_detail_arr
  FROM route_core_item_stats rcis
  GROUP BY rcis.champ_id, rcis.route_id
),
-- Final pairwise route similarity diagnostics (Jaccard, full build cosine, post-swap residual cosine)
final_route_profiles AS (
  SELECT
    fba.champ_id,
    fba.route_id,
    cbci.canon_id,
    (SUM(cbci.basket_rows)::numeric / NULLIF(fr.route_rows, 0)) AS share
  FROM final_basket_assignment fba
  JOIN final_routes fr
    ON fr.champ_id = fba.champ_id
   AND fr.route_id = fba.route_id
  JOIN champ_basket_canon_items cbci
    ON cbci.champ_id = fba.champ_id
   AND cbci.basket_id = fba.basket_id
  GROUP BY fba.champ_id, fba.route_id, fr.route_rows, cbci.canon_id
),
final_route_pair_stats AS (
  SELECT
    pairs.champ_id,
    pairs.route_a,
    pairs.route_b,
    ROUND(pairs.core_jaccard, 4) AS core_jaccard,
    ROUND(
      SUM(pairs.p_s * pairs.q_s) / NULLIF(SQRT(SUM(pairs.p_s * pairs.p_s)) * SQRT(SUM(pairs.q_s * pairs.q_s)), 0),
      4
    ) AS full_profile_cosine,
    ROUND(
      CASE
        WHEN COALESCE(SUM(pairs.p_s * pairs.p_s) FILTER (WHERE pairs.in_res), 0) = 0
          OR COALESCE(SUM(pairs.q_s * pairs.q_s) FILTER (WHERE pairs.in_res), 0) = 0
          THEN CASE WHEN pairs.has_shared_core THEN 1.0::numeric ELSE 0.0::numeric END
        ELSE (
          COALESCE(SUM(pairs.p_s * pairs.q_s) FILTER (WHERE pairs.in_res), 0)
          / NULLIF(
              SQRT(SUM(pairs.p_s * pairs.p_s) FILTER (WHERE pairs.in_res))
              * SQRT(SUM(pairs.q_s * pairs.q_s) FILTER (WHERE pairs.in_res)),
              0
            )
        )
      END,
      4
    ) AS post_swap_profile_cosine
  FROM (
    SELECT
      base.*,
      (
        NOT base.is_shared_core
        AND NOT (
          NOT base.is_shared_core AND base.q_s > base.p_s
          AND ROW_NUMBER() OVER (
            PARTITION BY base.champ_id, base.route_a, base.route_b, (NOT base.is_shared_core AND base.q_s > base.p_s)
            ORDER BY (base.q_s - base.p_s) DESC, base.q_s DESC, base.canon_id ASC
          ) = 1
        )
        AND NOT (
          NOT base.is_shared_core AND base.p_s > base.q_s
          AND ROW_NUMBER() OVER (
            PARTITION BY base.champ_id, base.route_a, base.route_b, (NOT base.is_shared_core AND base.p_s > base.q_s)
            ORDER BY (base.p_s - base.q_s) DESC, base.p_s DESC, base.canon_id ASC
          ) = 1
        )
      ) AS in_res
    FROM (
      SELECT
        ra.champ_id,
        ra.route_id AS route_a,
        rb.route_id AS route_b,
        (sh.shared_cnt > 0) AS has_shared_core,
        (sh.shared_cnt::numeric / NULLIF(ra.core_size + rb.core_size - sh.shared_cnt, 0)) AS core_jaccard,
        cci.canon_id,
        COALESCE(pa.share, 0::numeric) AS p_s,
        COALESCE(pb.share, 0::numeric) AS q_s,
        (cci.canon_id = ANY(ra.canon_items) AND cci.canon_id = ANY(rb.canon_items)) AS is_shared_core
      FROM final_routes ra
      JOIN final_routes rb
        ON rb.champ_id = ra.champ_id
       AND rb.route_id > ra.route_id
      CROSS JOIN LATERAL (
        SELECT COUNT(*)::int AS shared_cnt
        FROM unnest(ra.canon_items) ua(c)
        JOIN unnest(rb.canon_items) ub(c)
          ON ub.c = ua.c
      ) sh
      JOIN champ_canon_items cci
        ON cci.champ_id = ra.champ_id
      LEFT JOIN final_route_profiles pa
        ON pa.champ_id = ra.champ_id
       AND pa.route_id = ra.route_id
       AND pa.canon_id = cci.canon_id
      LEFT JOIN final_route_profiles pb
        ON pb.champ_id = rb.champ_id
       AND pb.route_id = rb.route_id
       AND pb.canon_id = cci.canon_id
      WHERE pa.share IS NOT NULL OR pb.share IS NOT NULL
    ) base
  ) pairs
  GROUP BY pairs.champ_id, pairs.route_a, pairs.route_b, pairs.has_shared_core, pairs.core_jaccard
),
champ_route_pairs_json AS (
  SELECT
    frps.champ_id,
    jsonb_agg(
      jsonb_build_object(
        'route_a', frps.route_a,
        'route_b', frps.route_b,
        'core_jaccard', frps.core_jaccard,
        'full_profile_cosine', frps.full_profile_cosine,
        'post_swap_profile_cosine', frps.post_swap_profile_cosine
      )
      ORDER BY frps.route_a ASC, frps.route_b ASC
    ) AS pair_sims_arr
  FROM final_route_pair_stats frps
  GROUP BY frps.champ_id
),
-- ============================================================================
-- AUGMENT COUNTS, KEY AUGMENTS (>=30 rows), AND ROUTING (Point 5: eligible rows on both sides)
-- ============================================================================
champ_elig_augment_counts AS MATERIALIZED (
  SELECT
    pr.champ_id,
    u.aug_slug AS augment_slug,
    COUNT(*)::int AS champion_elig_aug_rows
  FROM prepared_rows pr
  CROSS JOIN LATERAL unnest(pr.clean_augments) AS u(aug_slug)
  WHERE pr.is_eligible
    AND cardinality(pr.clean_augments) > 0
  GROUP BY pr.champ_id, u.aug_slug
),
champ_low_sample_augments AS (
  SELECT
    ceac.champ_id,
    COUNT(*)::int AS low_sample_cnt
  FROM champ_elig_augment_counts ceac
  WHERE ceac.champion_elig_aug_rows < (SELECT min_augment_rows FROM params)
  GROUP BY ceac.champ_id
),
qualified_augments AS MATERIALIZED (
  SELECT
    ceac.champ_id,
    ceac.augment_slug,
    ceac.champion_elig_aug_rows
  FROM champ_elig_augment_counts ceac
  WHERE ceac.champion_elig_aug_rows >= (SELECT min_augment_rows FROM params)
),
final_route_augment_counts AS MATERIALIZED (
  SELECT
    fba.champ_id,
    fba.route_id,
    u.aug_slug AS augment_slug,
    COUNT(*)::int AS route_aug_rows
  FROM prepared_rows pr
  JOIN final_basket_assignment fba
    ON fba.champ_id = pr.champ_id
   AND fba.fin_items = pr.fin_items
  CROSS JOIN LATERAL unnest(pr.clean_augments) AS u(aug_slug)
  WHERE pr.is_eligible
    AND cardinality(pr.clean_augments) > 0
  GROUP BY fba.champ_id, fba.route_id, u.aug_slug
),
route_augment_matrix AS MATERIALIZED (
  SELECT
    qa.champ_id,
    qa.augment_slug,
    qa.champion_elig_aug_rows,
    fr.route_id,
    fr.route_rows,
    COALESCE(frac.route_aug_rows, 0)::int AS route_aug_rows,
    (COALESCE(frac.route_aug_rows, 0)::numeric * ct.eligible_rows)
      / NULLIF(fr.route_rows::numeric * qa.champion_elig_aug_rows, 0) AS aug_lift
  FROM qualified_augments qa
  JOIN final_routes fr
    ON fr.champ_id = qa.champ_id
  JOIN champ_totals ct
    ON ct.champ_id = qa.champ_id
  LEFT JOIN final_route_augment_counts frac
    ON frac.champ_id = fr.champ_id
   AND frac.route_id = fr.route_id
   AND frac.augment_slug = qa.augment_slug
),
route_key_augments_ranked AS (
  SELECT
    ram.champ_id,
    ram.route_id,
    ram.augment_slug,
    ram.route_aug_rows,
    ram.champion_elig_aug_rows,
    ROUND(ram.route_aug_rows::numeric / NULLIF(ram.route_rows, 0), 4) AS share_on_route,
    ROUND(ram.aug_lift, 3) AS lift,
    ROW_NUMBER() OVER (
      PARTITION BY ram.champ_id, ram.route_id
      ORDER BY ram.aug_lift DESC, ram.route_aug_rows DESC, ram.augment_slug ASC
    )::int AS rn
  FROM route_augment_matrix ram
  WHERE ram.route_aug_rows >= (SELECT min_key_augment_route_rows FROM params)
    AND ram.aug_lift >= (SELECT min_key_augment_lift FROM params)
),
route_key_augments_json AS (
  SELECT
    rka.champ_id,
    rka.route_id,
    jsonb_agg(
      jsonb_build_object(
        'slug', rka.augment_slug,
        'rows_on_route', rka.route_aug_rows,
        'champion_eligible_rows', rka.champion_elig_aug_rows,
        'share_on_route', rka.share_on_route,
        'lift', rka.lift
      )
      ORDER BY rka.rn ASC
    ) AS key_augments_arr
  FROM route_key_augments_ranked rka
  WHERE rka.rn <= (SELECT max_key_augments FROM params)
  GROUP BY rka.champ_id, rka.route_id
),
augment_best_eligible_route AS (
  SELECT
    champ_id,
    augment_slug,
    route_id AS best_route_id,
    route_aug_rows AS best_route_rows,
    aug_lift AS best_lift
  FROM (
    SELECT
      ram.champ_id,
      ram.augment_slug,
      ram.route_id,
      ram.route_aug_rows,
      ram.aug_lift,
      ROW_NUMBER() OVER (
        PARTITION BY ram.champ_id, ram.augment_slug
        ORDER BY ram.aug_lift DESC, ram.route_aug_rows DESC, ram.route_id ASC
      )::int AS rn
    FROM route_augment_matrix ram
    WHERE ram.route_aug_rows >= (SELECT min_routing_route_rows FROM params)
  ) ranked
  WHERE rn = 1
),
augment_max_route_any AS (
  SELECT
    champ_id,
    augment_slug,
    route_id AS max_any_route_id,
    route_aug_rows AS max_any_route_rows,
    aug_lift AS max_any_lift
  FROM (
    SELECT
      ram.champ_id,
      ram.augment_slug,
      ram.route_id,
      ram.route_aug_rows,
      ram.aug_lift,
      ROW_NUMBER() OVER (
        PARTITION BY ram.champ_id, ram.augment_slug
        ORDER BY ram.route_aug_rows DESC, ram.aug_lift DESC, ram.route_id ASC
      )::int AS rn
    FROM route_augment_matrix ram
  ) ranked
  WHERE rn = 1
),
augment_runner_up_route AS (
  SELECT
    champ_id,
    augment_slug,
    route_id AS runner_up_route_id,
    route_aug_rows AS runner_up_rows,
    aug_lift AS runner_up_lift
  FROM (
    SELECT
      ram.champ_id,
      ram.augment_slug,
      ram.route_id,
      ram.route_aug_rows,
      ram.aug_lift,
      ROW_NUMBER() OVER (
        PARTITION BY ram.champ_id, ram.augment_slug
        ORDER BY ram.aug_lift DESC, ram.route_aug_rows DESC, ram.route_id ASC
      )::int AS rn
    FROM route_augment_matrix ram
    JOIN augment_best_eligible_route aber
      ON aber.champ_id = ram.champ_id
     AND aber.augment_slug = ram.augment_slug
     AND ram.route_id <> aber.best_route_id
    WHERE ram.route_aug_rows >= (SELECT min_runner_up_route_rows FROM params)
  ) ranked
  WHERE rn = 1
),
augment_decisions AS (
  SELECT
    qa.champ_id,
    qa.augment_slug,
    qa.champion_elig_aug_rows,
    ROUND(qa.champion_elig_aug_rows::numeric / NULLIF(ct.eligible_rows, 0), 4) AS share_eligible,
    CASE
      WHEN COALESCE(crc.n_routes, 0) = 0 THEN NULL::int
      WHEN crc.n_routes < p.min_routes THEN NULL::int
      WHEN aber.best_route_id IS NULL THEN NULL::int
      WHEN aber.best_lift < p.min_routing_lift THEN NULL::int
      WHEN arur.runner_up_lift IS NOT NULL
       AND arur.runner_up_lift > 0
       AND (aber.best_lift / NULLIF(arur.runner_up_lift, 0)) < p.min_routing_lift_ratio THEN NULL::int
      ELSE aber.best_route_id
    END AS route_id,
    CASE
      WHEN COALESCE(crc.n_routes, 0) = 0 THEN 'no_valid_routes_for_champion'
      WHEN crc.n_routes < p.min_routes THEN 'fewer_than_min_routes_for_champion'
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
    ON ct.champ_id = qa.champ_id
  CROSS JOIN params p
  LEFT JOIN champ_route_counts crc
    ON crc.champ_id = qa.champ_id
  LEFT JOIN augment_best_eligible_route aber
    ON aber.champ_id = qa.champ_id
   AND aber.augment_slug = qa.augment_slug
  LEFT JOIN augment_max_route_any amra
    ON amra.champ_id = qa.champ_id
   AND amra.augment_slug = qa.augment_slug
  LEFT JOIN augment_runner_up_route arur
    ON arur.champ_id = qa.champ_id
   AND arur.augment_slug = qa.augment_slug
),
champ_augment_routing_json AS (
  SELECT
    ad.champ_id,
    COUNT(*) FILTER (WHERE ad.route_id IS NULL)::int AS undecided_cnt,
    jsonb_agg(
      jsonb_build_object(
        'slug', ad.augment_slug,
        'route_id', ad.route_id,
        'gap_reason', ad.gap_reason,
        'champion_eligible_rows', ad.champion_elig_aug_rows,
        'share_eligible', ad.share_eligible,
        'top_route_id', ad.top_route_id,
        'top_route_rows', ad.top_route_rows,
        'top_route_lift', ad.top_route_lift,
        'runner_up_route_id', ad.runner_up_route_id,
        'runner_up_rows', ad.runner_up_rows,
        'runner_up_lift', ad.runner_up_lift,
        'lift_ratio', ad.lift_ratio
      )
      ORDER BY ad.route_id ASC NULLS LAST, ad.top_route_lift DESC NULLS LAST, ad.champion_elig_aug_rows DESC, ad.augment_slug ASC
    ) AS augment_routing_arr
  FROM augment_decisions ad
  GROUP BY ad.champ_id
),
champ_unknown_items_json AS (
  SELECT
    uic.champ_id,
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
    ON ct.champ_id = uic.champ_id
  WHERE ct.total_rows > 0
  GROUP BY uic.champ_id
),
champ_unknown_augments_json AS (
  SELECT
    uac.champ_id,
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
    ON ct.champ_id = uac.champ_id
  WHERE ct.total_rows > 0
  GROUP BY uac.champ_id
),
routes_json_per_champ AS (
  SELECT
    fr.champ_id,
    SUM(fr.route_rows)::int AS routed_rows,
    jsonb_agg(
      jsonb_build_object(
        'route_id', fr.route_id,
        'rows', fr.route_rows,
        'share', ROUND(fr.route_share, 4),
        'share_of_eligible', ROUND(fr.route_eligible_share, 4),
        'core_items', rcij.core_items_arr,
        'core_items_detail', rcij.core_items_detail_arr,
        'key_augments', COALESCE(rkaj.key_augments_arr, '[]'::jsonb)
      )
      ORDER BY fr.route_id ASC
    ) AS routes_arr
  FROM final_routes fr
  JOIN route_core_items_json rcij
    ON rcij.champ_id = fr.champ_id
   AND rcij.route_id = fr.route_id
  LEFT JOIN route_key_augments_json rkaj
    ON rkaj.champ_id = fr.champ_id
   AND rkaj.route_id = fr.route_id
  GROUP BY fr.champ_id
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
    'route_pair_similarities', COALESCE(crpj.pair_sims_arr, '[]'::jsonb),
    'augment_routing', COALESCE(carj.augment_routing_arr, '[]'::jsonb),
    'gaps', jsonb_build_object(
      'route_discovery_gap', CASE
        WHEN ct.total_rows = 0 THEN 'no_rows_for_champion_on_patch'
        WHEN ct.eligible_rows < p.min_champion_eligible_rows THEN 'insufficient_eligible_rows'
        WHEN COALESCE(crc.n_routes, 0) = 0 THEN 'no_routes_discovered'
        WHEN crc.n_routes < p.min_routes THEN 'fewer_than_min_routes_discovered'
        ELSE NULL
      END,
      'unknown_item_ids', COALESCE(cuij.unknown_items_arr, '[]'::jsonb),
      'unknown_augment_slugs', COALESCE(cuaj.unknown_augments_arr, '[]'::jsonb),
      'low_sample_augments_excluded', jsonb_build_object(
        'distinct_augments_below_threshold', COALESCE(clsa.low_sample_cnt, 0),
        'min_augment_eligible_rows_required', p.min_augment_rows
      ),
      'undecided_augments_count', COALESCE(carj.undecided_cnt, 0)
    )
  ) AS routes
FROM champ_totals ct
CROSS JOIN params p
LEFT JOIN champ_route_counts crc
  ON crc.champ_id = ct.champ_id
LEFT JOIN routes_json_per_champ rj
  ON rj.champ_id = ct.champ_id
LEFT JOIN champ_route_pairs_json crpj
  ON crpj.champ_id = ct.champ_id
LEFT JOIN champ_augment_routing_json carj
  ON carj.champ_id = ct.champ_id
LEFT JOIN champ_unknown_items_json cuij
  ON cuij.champ_id = ct.champ_id
LEFT JOIN champ_unknown_augments_json cuaj
  ON cuaj.champ_id = ct.champ_id
LEFT JOIN champ_low_sample_augments clsa
  ON clsa.champ_id = ct.champ_id
ORDER BY ct.champion_slug ASC;
