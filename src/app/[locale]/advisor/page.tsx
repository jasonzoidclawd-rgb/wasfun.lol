import type { Metadata } from "next";
import {
  AdvisorMemberClient,
  type AdvisorAugmentOption,
  type AdvisorChampionOption,
} from "@/components/advisor/AdvisorMemberClient";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { MembershipGate } from "@/components/membership/MembershipGate";
import type { DecisionGrade } from "@/lib/contracts/decision";
import { isConfirmedLive } from "@/lib/augments/availability";
import { loadPublicJson } from "@/lib/data/public-loader";
import { readMemberAccess } from "@/lib/membership/read-member-access";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { localizedName } from "@/lib/i18n/localized-name";
import { pageMetadata } from "@/lib/seo/page-metadata";

type RawChampion = {
  slug: string;
  name: string;
  name_zh_TW?: string;
  name_zh_CN?: string;
  name_ja?: string;
  name_ko?: string;
  icon?: string;
};
type RawAugment = {
  slug: string;
  name: string;
  displayName?: string;
  name_zh_TW?: string;
  name_zh_CN?: string;
  name_ja?: string;
  name_ko?: string;
  rarity?: "silver" | "gold" | "prismatic";
  icon?: string;
  availability?: { status?: string };
};

// Every code the decision engine (src/lib/decision/evaluate.ts) and the pool
// (src/lib/scoring/pool-orchestrator.ts) can attach to a candidate.
const ADVISOR_CODES = [
  "reliability:no-data", "reliability:high-confidence", "reliability:bounded-confidence", "reliability:rarity-prior",
  "synergy:combo", "synergy:mechanical", "synergy:ability-fit", "synergy:current-items", "synergy:planned-items",
  "novelty:system-breaker", "round:value-positive", "round:value-negative",
  "hard-incompatible", "mechanical-trap", "kit-mismatch",
  "excluded:wrong-rarity", "excluded:not-in-residual-pool", "excluded:disabled", "excluded:removed",
  "excluded:candidate_registry_present", "excluded:unverified_legacy", "excluded:conflict", "excluded:owned",
  "excluded:mutually-exclusive", "excluded:seen-offer", "excluded:hard-exclusion", "excluded:ability-ineligible",
  "excluded:resource-mismatch", "excluded:tag-mismatch", "excluded:item-exclusion",
] as const;

/** "excluded:wrong-rarity" → "excluded_wrong_rarity" (message keys cannot hold ":" or "-" cleanly). */
const advisorCodeKey = (code: string) => code.replace(/[:-]/g, "_");

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "advisor" });
  const route = "/advisor";
  const title = t("title");
  const description = t("description");
  // Member tool behind sign-in (and out of the sitemap): kept out of search like /account.
  return { ...pageMetadata({ locale, path: route, title, description }), robots: { index: false, follow: true } };
}

// The Advisor is a member tool: this page ships only the public picker catalog
// (slug/name/icon/rarity). All scoring — pools, weights, grades — comes from
// the entitlement-gated /api/decision/evaluate endpoint, never the client.
export default async function AdvisorPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("membership");
  const tg = await getTranslations("grades");

  // Gate the member tool. Non-members get an upsell instead of the live form.
  const { active, signedIn } = await readMemberAccess();
  if (!active) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-5 py-16">
        <MembershipGate title={t("lockedTitle")} body={t("lockedBody")} cta={t("lockedCta")} />
        {!signedIn ? (
          <GoogleSignInButton next="/advisor" label={t("signInCta")} size="medium" />
        ) : null}
      </div>
    );
  }

  const { champions } = loadPublicJson<{ champions: RawChampion[] }>("champions.json");
  const { augments } = loadPublicJson<{ augments: RawAugment[] }>("augments.json");

  const championOptions: AdvisorChampionOption[] = champions
    .map((champion) => ({
      slug: champion.slug,
      name: localizedName(champion, locale),
      icon: champion.icon,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, locale));

  // only augments the game can offer now: a retired one only ever scores "excluded"
  const augmentOptions: AdvisorAugmentOption[] = augments.filter(isConfirmedLive).map((augment) => ({
    slug: augment.slug,
    displayName: localizedName(augment, locale),
    rarity: augment.rarity ?? "gold",
    icon: augment.icon,
  }));

  const gradeLabels: Record<DecisionGrade, string> = {
    hot: tg("hot"),
    strong: tg("strong"),
    steady: tg("steady"),
    average: tg("average"),
    weak: tg("weak"),
    "no-data": tg("noData"),
  };

  return (
    <div className="py-8">
      <AdvisorMemberClient
        champions={championOptions}
        augments={augmentOptions}
        copy={{
          title: t("advTitle"),
          subtitle: t("advSubtitle"),
          champion: t("advChampion"),
          championPlaceholder: t("advChampionPlaceholder"),
          mode: t("advMode"),
          modeCompetitive: t("advModeCompetitive"),
          modeExploration: t("advModeExploration"),
          round: t("advRound"),
          rarity: t("advRarity"),
          raritySilver: t("advRaritySilver"),
          rarityGold: t("advRarityGold"),
          rarityPrismatic: t("advRarityPrismatic"),
          offered: t("advOffered"),
          offeredHelp: t("advOfferedHelp"),
          owned: t("advOwned"),
          ownedHelp: t("advOwnedHelp"),
          ownedSearch: t("advOwnedSearch"),
          rerolls: t("advRerolls"),
          goldenReroll: t("advGoldenReroll"),
          evaluate: t("advEvaluate"),
          evaluating: t("advEvaluating"),
          results: t("advResults"),
          poolSize: t("advPoolSize"),
          probability: t("advProbability"),
          confidence: t("advConfidence"),
          confHigh: t("advConfHigh"),
          confMedium: t("advConfMedium"),
          confLow: t("advConfLow"),
          warnings: t("advWarnings"),
          reasons: t("advReasons"),
          rerollStance: t("advRerollStance"),
          stanceKeep: t("advStanceKeep"),
          stanceConsider: t("advStanceConsider"),
          stanceReroll: t("advStanceReroll"),
          stanceGolden: t("advStanceGolden"),
          needOffers: t("advNeedOffers"),
          requestFailed: t("advRequestFailed"),
          signIn: t("advSignIn"),
          gradeLabels,
          codeLabels: Object.fromEntries(ADVISOR_CODES.map((code) => [code, t(`advCode.${advisorCodeKey(code)}`)])),
          lockedTitle: t("lockedTitle"),
          lockedBody: t("lockedBody"),
          lockedCta: t("lockedCta"),
        }}
      />
    </div>
  );
}
