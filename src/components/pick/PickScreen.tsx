"use client";

/**
 * The Pick screen (v3). Everything it needs is in the payload, so once the page
 * is loaded it works with no network. No ads and no upgrade prompts render
 * here, for anyone: a mis-tap during a death timer costs a real decision.
 */
import { useEffect, useMemo, useReducer, useState, useSyncExternalStore } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { AugmentIcon } from "@/components/augments/AugmentIcon";
import { EntityFrame, frameGrade } from "@/components/entities/EntityFrame";
import { LetterChip } from "@/components/grades/LetterChip";
import type { Rarity } from "@/lib/score/engine";
import { HeadlinerBackdrop } from "@/components/headliners/HeadlinerBackdrop";
import type { LocalizedHeadliner } from "@/lib/headliners";
import type { PickCard, PickPayload } from "@/lib/score/pick-payload";
import type { BuildItemInfo, ChampionBuilds } from "@/lib/champions/champion-builds";
import { PickItemBuild } from "./PickItemBuild";
import { rememberChampion } from "@/lib/recent-champions";
import { memberPickEnabled } from "@/lib/plans/flags";
import { usePlan } from "@/lib/plans/usePlan";
import { initialPickState, pickReducer, readScreen, SCREEN_SIZE } from "@/lib/score/pick-state";
import { bandOf, SITE_LETTER } from "@/lib/score/grade";
import { heldIds, isLive, logScreen, newGame, nextLevel, PANDORAS_BOX, seenIds, undoLast } from "@/lib/score/this-game";
import { saveGame, setThisGame, useThisGame } from "@/lib/member/local-store";
import { formatDecimal } from "@/lib/i18n/format-decimal";

const RARITIES: Rarity[] = ["prismatic", "gold", "silver"];
export const LAST_CHAMPION_KEY = "wasfun:pick:champion";

type Card = PickCard & { rarity: Rarity };

function Icon({ src, rarity, size = 40 }: { src: string | null; rarity?: Rarity; size?: number }) {
  // Augments wear the same chrome rarity ring as everywhere else; the name sits next to the icon.
  if (rarity) {
    return (
      <span aria-hidden="true" className="shrink-0">
        <AugmentIcon src={src} name="" rarity={rarity} label="" size={size} />
      </span>
    );
  }
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)]"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- build-time local asset, fixed size
        <img src={src} alt="" width={size} height={size} loading="lazy" decoding="async" />
      ) : (
        <span className="h-3 w-3 rotate-45 rounded-sm bg-[var(--color-text-muted)]" />
      )}
    </span>
  );
}

export type PickBuilds = { builds: ChampionBuilds; items: Record<string, BuildItemInfo>; source: string; minGames: number };

export function PickScreen({
  payload,
  championTier = null,
  headliners = null,
  builds = null,
}: {
  payload: PickPayload;
  championTier?: string | null;
  headliners?: LocalizedHeadliner[] | null;
  /** The champion's ARAMKit item builds, when the provider publishes them. */
  builds?: PickBuilds | null;
}) {
  const locale = useLocale();
  // Member extras stay off unless their flag is on; the plan is only asked for then.
  const memberExtras = memberPickEnabled();
  const plan = usePlan(memberExtras);
  const member = memberExtras && (plan === "member" || plan === "vip");
  const showOdds = member;
  const t = useTranslations("pick");
  const tb = useTranslations("bc");
  const champion = payload.champion.name;
  const championGrade = frameGrade(championTier);
  const cards = useMemo(() => {
    const map = new Map<string, Card>();
    for (const r of RARITIES) for (const c of payload.rarities[r]) map.set(c.id, { ...c, rarity: r });
    return map;
  }, [payload]);
  const firstRarity = RARITIES.find((r) => payload.rarities[r].length) ?? "gold";
  const [state, dispatch] = useReducer(pickReducer, initialPickState(firstRarity === "prismatic" ? "gold" : firstRarity));
  // This game (members): the log lives in this browser. Another champion's,
  // another patch's, a finished or an idle log is not this game: it is saved
  // when the next one starts, and never applied to this screen.
  const stored = useThisGame();
  const now = useSyncExternalStore(noSubscribe, minuteNow, () => 0);
  const live = isLive(stored, payload.champion.slug, payload.meta.patch, now) ? stored : null;
  const game = member ? live : null;
  // Anyone can say which card they took, for the items that fit their augments;
  // the log then also shapes the grades, the odds and "This game", for members only.
  const fitsShown = !!builds && (Object.keys(builds.builds.fits).length > 0 || Object.keys(builds.builds.byAugment).length > 0);
  const canTake = member || fitsShown;
  // a just-finished game's augments still pick the items until the next game starts
  const finished = stored && stored.champion === payload.champion.slug && stored.patch === payload.meta.patch && nextLevel(stored) === null ? stored : null;
  const lastGame = live ?? finished;
  const held = lastGame ? heldIds(lastGame) : [];
  // a just-finished game stays on show until the next one starts
  const shown = member ? lastGame : null;
  const reading = readScreen(state, cards, payload.meta.tau, game ? { seen: seenIds(game), held: heldIds(game) } : null);
  const takeCard = (id: string) => {
    const current = live ?? newGame(payload.champion.slug, payload.meta.patch);
    // a finished game, or another champion's, is saved before a new one starts (members keep saved games)
    if (member && stored && stored !== live) saveGame(stored, stored.patch ?? payload.meta.patch);
    const logged = logScreen(current, {
      rarity: cards.get(id)!.rarity,
      onScreen: state.slots.map((s) => s.id),
      rerolledAway: state.rerolledAway,
      taken: id,
    });
    if (logged === current) return;
    setThisGame(logged);
    dispatch({ type: "clear" });
  };
  const startNewGame = () => {
    if (stored) saveGame(stored, stored.patch ?? payload.meta.patch);
    setThisGame(null);
    dispatch({ type: "clear" });
  };

  // No ads on the Pick screen, for anyone. The page renders no ad slot, but the
  // AdSense script can survive a client-side navigation from a page that had
  // one, and auto ads would then inject units here: remove any that appear.
  useEffect(() => {
    const AD = "ins.adsbygoogle, .google-auto-placed, iframe[id^='aswift_'], [data-ad-slot]";
    const sweep = () => document.querySelectorAll(AD).forEach((node) => node.remove());
    sweep();
    const observer = new MutationObserver(sweep);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(LAST_CHAMPION_KEY, payload.champion.slug);
      rememberChampion(payload.champion.slug);
    } catch {
      // private mode: the screen still works, it just won't reopen here
    }
  }, [payload.champion.slug]);

  // Offline: a champion opened from the chooser arrives by client-side
  // navigation, which the service worker does not cache as a page. Ask for this
  // page as a document once, so the worker keeps its HTML for the next visit.
  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.serviceWorker?.controller) return;
    // a page loaded as a document was cached by that load already
    const landing = performance.getEntriesByType?.("navigation")[0]?.name;
    if (landing && new URL(landing).pathname === window.location.pathname) return;
    fetch(window.location.pathname, { credentials: "same-origin", headers: { Accept: "text/html" } }).catch(() => {});
  }, [payload.champion.slug]);

  const rateLine = (c: Card) =>
    c.pick !== null
      ? t("cardLine", { win: formatDecimal(c.winRate, 1, locale), pick: formatDecimal(c.pick, 1, locale), champion })
      : t("cardLineUnlisted", { win: formatDecimal(c.winRate, 1, locale), champion });
  const chipLabel = (c: Card) => (c.outlined ? t("gradeLabelThin", { letter: SITE_LETTER[c.letter] }) : t("gradeLabel", { letter: SITE_LETTER[c.letter] }));
  const named = reading?.verdict ?? null;
  const ordered = named ? [...state.slots].sort((a, b) => (a.id === named.pick ? -1 : b.id === named.pick ? 1 : 0)) : state.slots;

  const takePanel = (
    <section aria-labelledby="pick-take" className="rounded-[var(--radius-card)] border border-[var(--color-border-default)] bg-[var(--color-bg-card)] p-4">
      <h2 id="pick-take" className="mb-3 text-xs font-bold uppercase tracking-wider text-[var(--color-text-secondary)]">
        {t("take")}
      </h2>
      {state.slots.length === 0 && <p className="text-sm text-[var(--color-text-secondary)]">{t("emptyScreen")}</p>}
      <ol className="space-y-3" aria-live="polite">
        {ordered.map((slot) => {
          const c = cards.get(slot.id)!;
          const index = state.slots.findIndex((s) => s.id === slot.id);
          // a close call names no winner, so no card is enlarged
          const isPick = named !== null && !named.closeCall && named.pick === c.id;
          const pending = state.pendingReroll === index;
          return (
            <li key={slot.id} className={`flex items-center gap-3 ${isPick ? "" : "border-t border-[var(--color-border-default)] pt-3"}`}>
              <Icon src={c.icon} rarity={c.rarity} size={isPick ? 52 : 36} />
              <div className="min-w-0 flex-1">
                <div className={`font-bold leading-tight ${isPick ? "text-2xl" : "text-base"}`}>{c.name}</div>
                <div className="mt-1 flex items-center gap-2">
                  <LetterChip letter={SITE_LETTER[c.letter]} thin={c.outlined} label={chipLabel(c)} />
                  <span className="text-xs text-[var(--color-text-secondary)]">{rateLine(c)}</span>
                </div>
                {c.gamble && <span className="mt-1 inline-block text-[11px] uppercase text-[var(--color-text-muted)]">{t("gamble")}</span>}
                {c.id === PANDORAS_BOX &&
                  (reading?.pandorasBox ? (
                    <div className="mt-1 flex items-center gap-2 text-xs text-[var(--color-text-secondary)]">
                      <LetterChip
                        letter={SITE_LETTER[bandOf(reading.pandorasBox.m)]}
                        thin
                        label={t("pandoraForGameLabel", { letter: SITE_LETTER[bandOf(reading.pandorasBox.m)] })}
                      />
                      <span>{t("pandoraForGame")}</span>
                    </div>
                  ) : (
                    <p className="mt-1 text-xs text-[var(--color-text-secondary)]">{t("pandoraDepends")}</p>
                  ))}
                {canTake && state.slots.length === SCREEN_SIZE && (
                  <button
                    type="button"
                    onClick={() => takeCard(c.id)}
                    className="mt-1 min-h-11 rounded-lg border border-[var(--color-border-hover)] px-3 text-sm font-semibold"
                  >
                    {t("tookThis")}
                  </button>
                )}
              </div>
              <div className="flex shrink-0 flex-col items-center gap-1 text-right">
                {pending && <span className="text-[11px] text-[var(--color-neon-primary)]">{t("rerollPending")}</span>}
                {!slot.rerolled && reading?.reroll[c.id] && !pending && (
                  <span className="text-[11px] leading-tight text-[var(--color-text-secondary)]">
                    <b className="text-[var(--color-text-primary)]">{t("reroll")}</b>
                    <br />
                    {t("usuallyHelps")}
                  </span>
                )}
                {slot.rerolled ? (
                  <span className="text-[11px] text-[var(--color-text-muted)]">{t("noRerollLeft")}</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => dispatch({ type: "tapReroll", slot: index })}
                    aria-pressed={pending}
                    aria-label={t("rerollCard", { card: c.name })}
                    className={`h-11 w-11 rounded-lg border text-lg ${pending ? "border-[var(--color-neon-primary)]" : "border-[var(--color-border-hover)]"}`}
                  >
                    ↻
                  </button>
                )}
                {showOdds && reading && reading.odds[c.id] != null && (
                  <span className="text-[11px] text-[var(--color-text-secondary)]">
                    {t("oddsBetter", { pct: Math.round((reading.odds[c.id] as number) * 100) })}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {state.slots.length > 0 && state.slots.length < SCREEN_SIZE && (
        <p className="mt-3 text-sm text-[var(--color-text-secondary)]">{t("moreToTap", { count: SCREEN_SIZE - state.slots.length })}</p>
      )}
      {named?.closeCall && named.runnerUp && (
        <p className="mt-3 rounded-lg border border-[var(--color-border-hover)] p-3 text-sm font-semibold">
          {t("closeCall", { a: cards.get(named.pick)!.name, b: cards.get(named.runnerUp)!.name })}
        </p>
      )}
      {reading?.mixedRarities && (
        <p className="mt-3 rounded-lg border border-[var(--color-border-hover)] p-3 text-sm">{t("mixedRarities")}</p>
      )}
      <div className="mt-3 flex items-center justify-between gap-3 text-xs text-[var(--color-text-secondary)]">
        <span>{t("rerolledHint")}</span>
        <button type="button" onClick={() => dispatch({ type: "clear" })} className="min-h-11 px-2 underline">
          {t("clear")}
        </button>
      </div>
    </section>
  );

  const thisGame = member ? (
    <section aria-labelledby="pick-this-game" className="rounded-[var(--radius-card)] border border-[var(--color-border-default)] bg-[var(--color-bg-card)] p-4">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 id="pick-this-game" className="text-xs font-bold uppercase tracking-wider text-[var(--color-text-secondary)]">
          {t("thisGame")}
        </h2>
        <span className="text-xs text-[var(--color-text-muted)]">
          {shown && nextLevel(shown) === null ? t("thisGameDone") : t("thisGameNext", { level: nextLevel(game ?? newGame("")) as number })}
        </span>
      </div>
      {!shown || shown.screens.length === 0 ? (
        <p className="text-sm text-[var(--color-text-secondary)]">{t("thisGameEmpty")}</p>
      ) : (
        <ol className="space-y-2">
          {shown.screens.map((screen, i) => {
            const c = cards.get(screen.taken);
            return (
              <li key={i} className="flex items-center gap-3">
                <span className="w-10 shrink-0 text-xs text-[var(--color-text-muted)]">
                  {screen.level === null ? t("extraScreen") : t("level", { level: screen.level })}
                </span>
                <Icon src={c?.icon ?? null} rarity={screen.rarity} size={28} />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold">{c?.name ?? screen.taken}</div>
                  {c && <div className="text-xs text-[var(--color-text-secondary)]">{t("thisGameLine", { win: formatDecimal(c.winRate, 1, locale), offered: screen.offered.length })}</div>}
                </div>
                {c && <LetterChip letter={SITE_LETTER[c.letter]} thin={c.outlined} label={chipLabel(c)} />}
              </li>
            );
          })}
        </ol>
      )}
      <div className="mt-3 flex justify-end gap-3 text-xs">
        {shown && shown.screens.length > 0 && (
          <button type="button" onClick={() => setThisGame(undoLast(shown))} className="min-h-11 px-2 underline">
            {t("undoLast")}
          </button>
        )}
        <button type="button" onClick={startNewGame} className="min-h-11 px-2 underline">
          {t("newGame")}
        </button>
      </div>
    </section>
  ) : null;

  const grid = (
    <section aria-labelledby="pick-grid" className="rounded-[var(--radius-card)] border border-[var(--color-border-default)] bg-[var(--color-bg-card)] p-4">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="pick-grid" className="text-lg font-bold">{t("tapPrompt")}</h2>
        <span className="text-xs text-[var(--color-text-muted)]">{t("fixedOrder")}</span>
      </div>
      <div role="tablist" className="mb-3 flex border-b border-[var(--color-border-default)]">
        {RARITIES.map((r) => (
          <button
            key={r}
            type="button"
            role="tab"
            id={`pick-tab-${r}`}
            aria-controls="pick-grid"
            aria-selected={state.rarity === r}
            onClick={() => dispatch({ type: "tab", rarity: r })}
            className={`min-h-11 px-4 font-semibold ${state.rarity === r ? "border-b-2 border-[var(--color-text-primary)]" : "text-[var(--color-text-secondary)]"}`}
          >
            {t(`rarity_${r}`)}
          </button>
        ))}
      </div>
      <ul
        id="pick-grid"
        role="tabpanel"
        aria-labelledby={`pick-tab-${state.rarity}`}
        className="grid grid-cols-[repeat(4,minmax(0,1fr))] gap-2 sm:grid-cols-[repeat(6,minmax(0,1fr))]"
      >
        {payload.rarities[state.rarity].map((c) => {
          const card = cards.get(c.id)!;
          const selected = state.slots.some((s) => s.id === c.id);
          return (
            <li key={c.id} className="min-w-0">
              <button
                type="button"
                onClick={() => dispatch({ type: "tapCard", id: c.id })}
                aria-pressed={selected}
                className={`relative flex min-h-[88px] w-full flex-col items-center gap-1 rounded-xl p-1.5 text-center ${selected ? "outline outline-2 outline-[var(--color-text-primary)]" : ""}`}
              >
                <span className="relative">
                  <Icon src={c.icon} rarity={card.rarity} size={48} />
                  <span className="absolute -bottom-2 -right-3 scale-75">
                    <LetterChip letter={SITE_LETTER[c.letter]} thin={c.outlined} label={chipLabel(card)} />
                  </span>
                </span>
                <span className="mt-1 line-clamp-2 text-[11px] leading-tight">{c.name}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-[11px] leading-snug text-[var(--color-text-muted)]">
        {t("legendSource", { champion })} {t("legendThin")}
      </p>
    </section>
  );

  const items = builds && (
    <PickItemBuild
      slug={payload.champion.slug}
      builds={builds.builds}
      items={builds.items}
      source={builds.source}
      minGames={builds.minGames}
      held={held.flatMap((id) => {
        const c = cards.get(id);
        return c ? [{ id, name: c.name, icon: c.icon, rarity: c.rarity }] : [];
      })}
      // members clear their log under "This game"
      onClearHeld={member ? null : () => setThisGame(null)}
    />
  );

  return (
    <div className="mx-auto max-w-6xl px-4 pb-8 pt-4" data-pick-screen>
      <header className="mb-4 flex items-center gap-3">
        <EntityFrame
          src={payload.champion.icon}
          name={champion}
          grade={championGrade}
          label={championGrade ? tb("tierGrade", { grade: championGrade }) : undefined}
          size={48}
        />
        <div>
          <h1 className="text-2xl font-bold">{champion}</h1>
          <Link href="/pick?change=1" className="inline-flex min-h-11 items-center text-sm text-[var(--color-text-secondary)] underline">
            {t("notChampion", { champion })}
          </Link>
        </div>
      </header>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="order-2 min-w-0 lg:order-1">{grid}</div>
        <div className="order-1 min-w-0 space-y-4 lg:order-2">
          {takePanel}
          {thisGame}
          {headliners && headliners.length > 0 && <HeadlinerNote bands={headliners} />}
          <div className="hidden lg:block">{items}</div>
        </div>
        <div className="order-3 min-w-0 lg:hidden">{items}</div>
      </div>
      <FreshnessLine patch={payload.meta.patch} dataDate={payload.meta.dataDate} provider={payload.meta.provider} />
      <p className="mt-1 text-xs text-[var(--color-text-muted)]">{t("noAds")}</p>
    </div>
  );
}

/** The band headlining this game, as Riot states its rule. It changes no grade on this screen. */
function HeadlinerNote({ bands }: { bands: LocalizedHeadliner[] }) {
  const t = useTranslations("pick");
  const [chosen, setChosen] = useState<string | null>(null);
  const band = bands.find((b) => b.id === chosen) ?? null;
  return (
    <section aria-labelledby="pick-headliner" className="rounded-[var(--radius-card)] border border-[var(--color-border-default)] bg-[var(--color-bg-card)] p-4">
      <h2 id="pick-headliner" className="mb-2 text-xs font-bold uppercase tracking-wider text-[var(--color-text-secondary)]">
        {t("headliner")}
      </h2>
      <p className="mb-2 text-sm text-[var(--color-text-secondary)]">{t("headlinerPrompt")}</p>
      <div className="flex flex-wrap gap-2">
        {bands.map((b) => (
          <button
            key={b.id}
            type="button"
            onClick={() => setChosen(chosen === b.id ? null : b.id)}
            aria-pressed={chosen === b.id}
            className={`group relative isolate min-h-11 overflow-hidden rounded-lg border px-3 text-sm font-semibold [text-shadow:0_1px_2px_rgb(0_0_0/0.9)] ${chosen === b.id ? "border-[var(--color-text-primary)]" : "border-[var(--color-border-hover)] text-[var(--color-text-secondary)]"}`}
          >
            <HeadlinerBackdrop bandId={b.id} scrim="even" />
            {b.title}
          </button>
        ))}
      </div>
      {band && (
        <div className="mt-3" aria-live="polite">
          <p className="text-sm font-semibold">{band.rule}</p>
          {band.details && band.details !== band.rule && <p className="mt-1 text-sm text-[var(--color-text-secondary)]">{band.details}</p>}
        </div>
      )}
      <p className="mt-3 text-[11px] leading-snug text-[var(--color-text-muted)]">
        {t("headlinerNoEffect")}{" "}
        <Link href="/headliners" className="underline">
          {t("headlinerAll")}
        </Link>
      </p>
    </section>
  );
}

const STALE_MS = 48 * 60 * 60 * 1000;
const noSubscribe = () => () => {};
// a stable snapshot for useSyncExternalStore: the current minute
const minuteNow = () => Math.floor(Date.now() / 60_000) * 60_000;

/** "Patch 26.19 · updated Sep 21 · CN Mayhem aggregate via …"; a warning past 48 hours. */
function FreshnessLine({ patch, dataDate, provider }: { patch: string; dataDate: string; provider: string }) {
  const t = useTranslations("pick");
  const locale = useLocale();
  // Computed on the client (the page is static): stale once the data is 48 h old.
  const stale = useSyncExternalStore(
    noSubscribe,
    () => Date.now() - Date.parse(`${dataDate}T23:59:59Z`) > STALE_MS,
    () => false,
  );
  const date = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${dataDate}T12:00:00Z`));
  return (
    <p className={`mt-4 text-xs ${stale ? "font-semibold text-amber-300" : "text-[var(--color-text-muted)]"}`} role={stale ? "status" : undefined}>
      {stale ? "⚠ " : ""}
      {t("freshness", { patch, date, provider })}
      {stale ? ` · ${t("staleWarning")}` : ""}
    </p>
  );
}
