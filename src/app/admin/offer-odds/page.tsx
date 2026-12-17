import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { createClient } from "@/lib/supabase/server";
import { augmentStatsEnabled } from "@/lib/stats/kill-switch";
import { canViewVitals } from "@/lib/vitals/access";
import { championDeck, displayNames, loadOfferModel } from "@/lib/offer-odds/load";
import { gameOdds } from "@/lib/offer-odds/model";
import { formatDecimal } from "@/lib/i18n/format-decimal";
import { OfferOddsClient } from "./OfferOddsClient";
import { copy } from "./copy";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Offer odds | wasfun.lol",
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
};

const path = "/admin/offer-odds";

/**
 * Owner-only test page for the augment offer model. Same gate as /admin/vitals
 * (WASFUN_VITALS_OWNER): only the owner's account sees numbers. When it is ready for
 * members it moves behind requireActiveEntitlement() instead.
 */
export default async function OfferOddsPage({ searchParams }: { searchParams: Promise<{ champion?: string }> }) {
  const owner = process.env.WASFUN_VITALS_OWNER;
  if (!owner?.trim() || !process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) notFound();
  const { data, error } = await (await createClient()).auth.getUser();
  if (!data.user || error || !canViewVitals(data.user, owner)) {
    return (
      <main className="mx-auto max-w-xl px-4 py-12 text-[var(--color-text-primary)]">
        <h1 className="text-2xl font-bold">{copy.title}</h1>
        <p className="mt-2 text-[var(--color-text-secondary)]">{data.user ? copy.wrongAccount(data.user.email || "another account") : copy.signInPrompt}</p>
        <div className="mt-4"><GoogleSignInButton label={copy.signIn} next={path} /></div>
      </main>
    );
  }
  if (!augmentStatsEnabled()) {
    return (
      <main className="mx-auto max-w-xl px-4 py-12 text-[var(--color-text-primary)]">
        <h1 className="text-2xl font-bold">{copy.title}</h1>
        <p className="mt-2">{copy.statsOff}</p>
      </main>
    );
  }

  const model = loadOfferModel();
  const names = displayNames();
  const champions = Object.keys(model.pools)
    .map((slug) => ({ slug, name: names.champions.get(slug) ?? slug }))
    .sort((a, b) => a.name.localeCompare(b.name, "zh-TW"));
  const { champion: requested } = await searchParams;
  const champion = requested && model.pools[requested] ? requested : model.pools.yasuo ? "yasuo" : champions[0].slug;
  const cards = championDeck(model, champion);
  const rows = gameOdds({ model, cards });
  const weights = Object.fromEntries(cards.map((c) => [c.slug, model.weights[c.slug] ?? 1]));

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 text-[var(--color-text-primary)]">
      <h1 className="text-2xl font-bold">{copy.title}</h1>
      <p className="mt-1 text-sm text-[var(--color-text-secondary)]">{copy.lead}</p>
      <p className="mt-1 text-xs text-[var(--color-text-muted)]">
        {copy.sample(model.sample.cleanGames, model.sample.cleanRounds, model.patch, model.sample.patches)} ·{" "}
        {model.poolSource?.patch && copy.poolSource(model.poolSource.provider, model.poolSource.patch, model.patch)}{" "}
        {copy.deadCheck(model.checks.deadCards.reappeared, formatDecimal(model.checks.deadCards.expectedIfNotRemoved, 0, "zh-TW"))}
      </p>
      <OfferOddsClient
        champion={champion}
        champions={champions}
        cards={cards.map((c) => ({ ...c, name: names.augments.get(c.slug) ?? c.slug }))}
        rows={rows}
        model={{ patch: model.patch, weights, rarityChain: model.rarityChain, rarityJoint: model.rarityJoint }}
      />
      <details className="mt-6 text-sm text-[var(--color-text-secondary)]">
        <summary className="cursor-pointer font-semibold">{copy.method}</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {copy.methodLines(model.rarityJointSource).map((line) => <li key={line}>{line}</li>)}
        </ul>
      </details>
      <section className="mt-4 text-sm">
        <h2 className="font-bold">{copy.gapsTitle}</h2>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-[var(--color-text-secondary)]">
          {copy.gaps.map((line) => <li key={line}>{line}</li>)}
        </ul>
      </section>
    </main>
  );
}
