/**
 * Google sign-in is unreachable from Mainland China without a proxy, so
 * visitors there (or reading zh-CN) see the email code first. Everyone else
 * keeps Google first.
 */
export function emailOtpFirst(country: string | null, locale: string): boolean {
  return country === "CN" || locale === "zh-CN";
}
