/**
 * v3 money flags. Each is off unless its variable is exactly "on" (Donate is
 * the exception: on unless "off"), and production leaves them unset: taking payments, the paid-tier path and moving
 * existing members wait on the owner. `NEXT_PUBLIC_` names are written out in
 * full so Next.js can inline them in client code.
 */
const on = (value: string | undefined): boolean => value === "on";

/** The Plans page (/plans) and the one quiet plan line on Home. */
export const plansEnabled = (): boolean => on(process.env.NEXT_PUBLIC_WASFUN_PLANS);

/** The overlay download link on /overlay. */
export const overlayDownloadEnabled = (): boolean => on(process.env.NEXT_PUBLIC_WASFUN_OVERLAY_DOWNLOAD);

/** Member extras on the Pick screen: This game, reroll odds, and Pandora's Box graded for your game. */
export const memberPickEnabled = (): boolean => on(process.env.NEXT_PUBLIC_WASFUN_MEMBER_PICK);

/** Member extras off the clock: Following with patch alerts, saved games, last patch's letters and rank ranges. */
export const memberExtrasEnabled = (): boolean => on(process.env.NEXT_PUBLIC_WASFUN_MEMBER_EXTRAS);

/**
 * The "Link a desktop device" form on /account. Off until a released overlay
 * build shows a link code (the server half shipped first); with it off the
 * form would ask for a code no app ever displays.
 */
export const deviceLinkEnabled = (): boolean => on(process.env.NEXT_PUBLIC_WASFUN_DEVICE_LINK);

/**
 * The Donate button (header on every page, plus a footer line). On by owner
 * decision 2026-11-26 (he gave the Ko-fi link to turn it on); the one money
 * flag that defaults on, so "off" is the switch that hides it. The link is
 * src/lib/donate/config.ts.
 */
export const donateEnabled = (): boolean => process.env.NEXT_PUBLIC_WASFUN_DONATE !== "off";

/**
 * Gear affiliate links on /about (owner decision 2026-11-28: a 60-day test).
 * Off until the owner has their Amazon / Shopee links in src/lib/affiliate/gear.json
 * and sets this to "on"; Riot counts it as monetisation, the same owner-accepted
 * risk as Donate.
 */
export const affiliateEnabled = (): boolean => on(process.env.NEXT_PUBLIC_WASFUN_AFFILIATE);
