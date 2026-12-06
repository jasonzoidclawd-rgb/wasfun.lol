"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCountry } from "@/lib/plans/usePlan";
import { EmailOtpSignIn } from "./EmailOtpSignIn";
import { GoogleSignInButton } from "./GoogleSignInButton";
import { emailOtpFirst } from "./sign-in-order";

/** Google and the email code together; the email code leads in Mainland China. */
export function SignInOptions({ next, label, size }: { next: string; label: string; size?: "large" | "medium" }) {
  const t = useTranslations("auth.emailOtp");
  const locale = useLocale();
  const country = useCountry();
  const google = <GoogleSignInButton key="google" next={next} label={label} size={size} />;
  const email = <EmailOtpSignIn key="email" next={next} />;
  const divider = (
    <p key="or" className="text-xs uppercase tracking-widest text-white/40">{t("or")}</p>
  );
  const ordered = emailOtpFirst(country, locale) ? [email, divider, google] : [google, divider, email];
  return <div className="flex flex-col items-center gap-3">{ordered}</div>;
}
