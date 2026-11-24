import type { AbstractIntlMessages } from "next-intl";

export type ClientMessageScope = "shell" | "champion" | "augment";

const SHELL_KEYS: Record<string, readonly string[] | null> = {
  nav: null,
  bc: null,
  auth: null,
  gameText: null,
  dashboard: ["searchTriggerLabel", "searchPlaceholder", "searchKindPatchNote", "searchFailed", "searchNoResults"],
  patchNotes: ["patchLabel", "sections"],
  planMeter: ["member", "memberShort", "counter"],
};

// Server translations still use the full catalog. Only copy needed by hydrated
// controls crosses the Flight boundary, including their signed-in/error states.
export function clientMessages(messages: AbstractIntlMessages, scope: ClientMessageScope): AbstractIntlMessages {
  const keys = { ...SHELL_KEYS };
  if (scope === "champion") {
    keys.champion = null;
    keys.planMeter = [...SHELL_KEYS.planMeter!, "tabOpen", "tabUses", "tabLocked"];
    keys.member = ["followFree", "seePlans", "following", "follow"];
  } else if (scope === "augment") {
    keys.augments = ["whoStrong", "whoWeak", "whoNone", "whoMoreLead", "whoMoreCta"];
    keys.augList = ["synVsAll", "released", "patchN", "riotNotes", "noDiffLines", "riotLinesEnglish"];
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
