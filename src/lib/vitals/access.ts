import type { User } from "@supabase/supabase-js";

export function canViewVitals(user: User | null, owner: string | undefined): boolean {
  const identity = owner?.trim().toLowerCase();
  if (!user || !identity) return false;
  if (/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(identity)) {
    return user.id.toLowerCase() === identity;
  }
  return Boolean(
    identity.includes("@") &&
    user.email_confirmed_at &&
    user.email?.toLowerCase() === identity &&
    user.identities?.some(({ provider, identity_data }) =>
      provider === "google" &&
      identity_data?.email_verified === true &&
      typeof identity_data.email === "string" &&
      identity_data.email.toLowerCase() === identity),
  );
}
