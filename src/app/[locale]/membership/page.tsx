import { permanentRedirect } from "@/i18n/navigation";

/**
 * Membership merged into Account (owner decision 2026-10-28): one page for
 * sign-in, plans and billing. Old links, and Stripe returns that still carry
 * ?checkout=, land on /account with the query kept.
 */
export default async function MembershipPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  const query = Object.fromEntries(
    Object.entries(await searchParams).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
  );
  permanentRedirect({ href: { pathname: "/account", query }, locale });
}
