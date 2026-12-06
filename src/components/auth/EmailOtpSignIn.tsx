"use client";

import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { useRouter } from "@/i18n/navigation";
import { safeNextPath } from "@/lib/auth/redirects";
import { normalizeGoogleSignInNextPath } from "@/lib/auth/google-identity";
import { createClient } from "@/lib/supabase/client";
import { track } from "@/lib/analytics";
import { refreshPlan } from "@/lib/plans/usePlan";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Passwordless sign-in with a 6-digit code sent by email (Supabase Auth OTP).
 * It works where Google sign-in can't load (Mainland China). The email
 * template in Supabase must contain {{ .Token }} for a code to be sent.
 */
export function EmailOtpSignIn({ next }: { next: string }) {
  const t = useTranslations("auth.emailOtp");
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // the locale-aware router adds the prefix back, as with Google sign-in
  const nextPath = normalizeGoogleSignInNextPath(safeNextPath(next));

  async function send(event: FormEvent) {
    event.preventDefault();
    const address = email.trim();
    if (!EMAIL.test(address)) {
      setMessage(t("invalidEmail"));
      return;
    }
    setBusy(true);
    setMessage(null);
    track("signup_start");
    try {
      const { error } = await createClient().auth.signInWithOtp({ email: address, options: { shouldCreateUser: true } });
      if (error) throw error;
      setSentTo(address);
    } catch (error) {
      console.error("email-otp-send:", error);
      setMessage(t("sendFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    if (!sentTo) return;
    setBusy(true);
    setMessage(null);
    try {
      const { error } = await createClient().auth.verifyOtp({ email: sentTo, token: code.trim(), type: "email" });
      if (error) throw error;
      track("signup_complete");
      refreshPlan();
      router.push(nextPath);
      router.refresh();
    } catch (error) {
      console.error("email-otp-verify:", error);
      setMessage(t("verifyFailed"));
    } finally {
      setBusy(false);
    }
  }

  const input = "h-11 w-full rounded-lg border border-white/15 bg-black/30 px-3 text-sm text-white outline-none focus:border-amber-400/60";
  return (
    <div className="flex w-full max-w-[300px] flex-col gap-2">
      {sentTo === null ? (
        <form onSubmit={send} className="flex flex-col gap-2">
          <label className="sr-only" htmlFor="email-otp-address">{t("emailLabel")}</label>
          <input
            id="email-otp-address"
            type="email"
            autoComplete="email"
            inputMode="email"
            placeholder={t("emailLabel")}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={input}
          />
          <button type="submit" disabled={busy} className="bc-btn h-11 w-full text-sm disabled:opacity-60">
            {busy ? t("sending") : t("send")}
          </button>
        </form>
      ) : (
        <form onSubmit={verify} className="flex flex-col gap-2">
          <p className="text-xs text-white/60">{t("sent", { email: sentTo })}</p>
          <label className="sr-only" htmlFor="email-otp-code">{t("codeLabel")}</label>
          <input
            id="email-otp-code"
            autoComplete="one-time-code"
            inputMode="numeric"
            maxLength={6}
            placeholder={t("codeLabel")}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            className={`${input} text-center font-mono tracking-[0.4em]`}
          />
          <button type="submit" disabled={busy || code.length !== 6} className="bc-btn bc-btn-primary h-11 w-full text-sm disabled:opacity-60">
            {busy ? t("verifying") : t("verify")}
          </button>
          <button
            type="button"
            onClick={() => { setSentTo(null); setCode(""); setMessage(null); }}
            className="text-xs text-white/50 underline-offset-2 hover:underline"
          >
            {t("changeEmail")}
          </button>
        </form>
      )}
      {message ? <p role="alert" className="text-center text-xs text-rose-300">{message}</p> : null}
    </div>
  );
}
