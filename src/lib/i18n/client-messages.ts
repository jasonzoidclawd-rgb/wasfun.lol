import type { AbstractIntlMessages } from "next-intl";

type Keys = Record<string, readonly string[] | null>;

const SHELL_KEYS: Keys = {
  nav: null,
  bc: null,
  auth: null,
  gameText: null,
  dashboard: ["searchTriggerLabel", "searchPlaceholder", "searchKindPatchNote", "searchFailed", "searchNoResults"],
  patchNotes: ["patchLabel", "sections"],
  planMeter: ["member", "memberShort", "vip", "vipShort", "counter"],
};

// What each route's hydrated controls add to the shell. null = the whole
// namespace. client-messages.test.ts checks every key a route's client code can
// reach, including closed dialogs and error states, against its scope.
const SCOPE_KEYS = {
  shell: {},
  champion: {
    champion: null,
    planMeter: ["tabOpen", "tabUses", "tabLocked"],
    member: ["followFree", "seePlans", "following", "follow"],
    memberDepth: null,
  },
  augment: {
    augments: ["whoStrong", "whoWeak", "whoNone", "whoMoreLead", "whoMoreCta"],
    augList: ["synVsAll", "released", "patchN", "riotNotes", "noDiffLines", "riotLinesEnglish"],
    memberDepth: null,
  },
  home: {
    member: ["alertMoved", "followingEmpty", "followingTitle", "letterLabel"],
    plans: ["homeLine", "seePlans"],
  },
  plan: {
    champion: ["augTableAllPicks", "pickStagesGames", "pickStagesPick"],
    itemBuild: null,
    loadout: null,
    planMeter: null,
  },
  championList: { tierList: null },
  augmentList: { augList: null, gameTooltip: null, pick: null },
  itemList: { items: null },
  planPicker: { planMeter: ["filterChamps", "openedToday", "pickerLead", "pickerTitle"] },
  feedback: { feedback: null },
  account: {
    member: ["currentGame", "savedEmpty", "savedExtraPick", "savedGame", "savedPick", "savedTitle"],
    memberPage: null,
  },
  damageSim: { damageSim: null },
  pick: { itemBuild: null, pick: null },
  plans: { plans: null },
} satisfies Record<string, Keys>;

export type ClientMessageScope = keyof typeof SCOPE_KEYS;
export const CLIENT_MESSAGE_SCOPES = Object.keys(SCOPE_KEYS) as ClientMessageScope[];

// Server translations still use the full catalog. Only copy needed by hydrated
// controls crosses the Flight boundary, including their signed-in/error states.
export function clientMessages(messages: AbstractIntlMessages, scope: ClientMessageScope): AbstractIntlMessages {
  const keys: Keys = { ...SHELL_KEYS };
  for (const [namespace, names] of Object.entries(SCOPE_KEYS[scope] as Keys)) {
    const shell = keys[namespace];
    keys[namespace] = names === null || shell === null ? null : [...(shell ?? []), ...names];
  }
  return Object.fromEntries(Object.entries(keys).map(([namespace, names]) => {
    const source = messages[namespace];
    if (!source || typeof source === "string") throw new Error(`Missing message namespace: ${namespace}`);
    return [namespace, names === null ? source : Object.fromEntries(names.map((name) => {
      if (source[name] === undefined) throw new Error(`Missing client message: ${namespace}.${name}`);
      return [name, source[name]];
    }))];
  }));
}
