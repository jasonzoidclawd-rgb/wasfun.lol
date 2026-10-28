"use client";

import { useState } from "react";

interface RedeemCopy {
  /** Empty when the surrounding section already names the form. */
  redeemTitle: string;
  redeemPlaceholder: string;
  redeemButton: string;
  redeemSuccess: string;
  redeemError: string;
  redeemInvalidExpired: string;
  /** This account already used this code. */
  redeemAlreadyUsed: string;
  /** Trial codes are redeemed from the desktop app, not the website. */
  redeemNeedsDevice: string;
}

// Server messages (src/lib/api/invites.ts) → the one localized line that tells
// the person what to do next. Anything else is a generic failure.
const LOCALIZED_REDEEM_ERRORS: [string, keyof RedeemCopy][] = [
  ["invalid invite code", "redeemInvalidExpired"],
  ["invite code expired", "redeemInvalidExpired"],
  ["invite code exhausted", "redeemInvalidExpired"],
  ["invite code revoked", "redeemInvalidExpired"],
  ["invite already redeemed", "redeemAlreadyUsed"],
  ["trial codes require a linked device", "redeemNeedsDevice"],
  ["device not linked to this account", "redeemNeedsDevice"],
];

export function redeemFailureMessage(error: string | undefined, copy: RedeemCopy): string {
  const match = error ? LOCALIZED_REDEEM_ERRORS.find(([known]) => error.includes(known)) : undefined;
  return match ? copy[match[1]] : copy.redeemError;
}

export function RedeemForm({ copy }: { copy: RedeemCopy }) {
  const [code, setCode] = useState("");
  const [state, setState] = useState<"idle" | "pending" | "ok" | "error">("idle");
  const [message, setMessage] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (code.trim().length < 6) return;
    setState("pending");
    setMessage("");
    try {
      const response = await fetch("/api/invites/redeem", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code: code.trim() }),
      });
      if (response.ok) {
        setState("ok");
        setMessage(copy.redeemSuccess);
        setCode("");
        // Reflect the new entitlement in server components.
        setTimeout(() => window.location.reload(), 800);
      } else {
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        setState("error");
        setMessage(redeemFailureMessage(body.error, copy));
      }
    } catch {
      setState("error");
      setMessage(copy.redeemError);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      {copy.redeemTitle ? <h2 className="bc-name">{copy.redeemTitle}</h2> : null}
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          value={code}
          onChange={(event) => setCode(event.target.value.toUpperCase())}
          placeholder={copy.redeemPlaceholder}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          className="bc-input h-[46px] w-full min-w-0 font-mono tracking-wider sm:w-auto sm:flex-1"
        />
        <button
          type="submit"
          disabled={state === "pending" || code.trim().length < 6}
          className="bc-btn bc-btn-primary disabled:cursor-default disabled:opacity-40"
        >
          {copy.redeemButton}
        </button>
      </div>
      {message ? (
        <p
          role="status"
          className={state === "error" ? "text-sm text-[var(--color-wr-low)]" : "text-sm text-[var(--color-wr-high)]"}
        >
          {message}
        </p>
      ) : null}
    </form>
  );
}

interface LinkDeviceCopy {
  linkDeviceTitle: string;
  linkDeviceHelp: string;
  linkDevicePlaceholder: string;
  linkDeviceButton: string;
  linkDeviceSuccess: string;
  linkDeviceError: string;
  linkDeviceInvalidExpired: string;
}

const LOCALIZED_LINK_DEVICE_ERRORS = ["invalid or expired code"];

export function linkDeviceFailureMessage(error: string | undefined, copy: LinkDeviceCopy): string {
  if (error && LOCALIZED_LINK_DEVICE_ERRORS.some((known) => error.includes(known))) {
    return copy.linkDeviceInvalidExpired;
  }
  return copy.linkDeviceError;
}

/**
 * Approves a device code shown by the desktop overlay. This call mints the
 * device token server-side, but the token itself is only ever handed back to
 * the desktop process (via its own poll) — this form never reads or stores
 * it, it only reports success/failure.
 */
export function LinkDeviceForm({
  copy,
  initialCode = "",
}: {
  copy: LinkDeviceCopy;
  initialCode?: string;
}) {
  const [code, setCode] = useState(initialCode);
  const [state, setState] = useState<"idle" | "pending" | "ok" | "error">("idle");
  const [message, setMessage] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (code.trim().length < 4) return;
    setState("pending");
    setMessage("");
    try {
      const response = await fetch("/api/device/link", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code: code.trim() }),
      });
      if (response.ok) {
        setState("ok");
        setMessage(copy.linkDeviceSuccess);
        setCode("");
      } else {
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        setState("error");
        setMessage(linkDeviceFailureMessage(body.error, copy));
      }
    } catch {
      setState("error");
      setMessage(copy.linkDeviceError);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <h2 className="bc-name">{copy.linkDeviceTitle}</h2>
      <p className="text-sm text-[var(--color-text-secondary)]">{copy.linkDeviceHelp}</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          value={code}
          onChange={(event) => setCode(event.target.value.toUpperCase())}
          placeholder={copy.linkDevicePlaceholder}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          className="bc-input h-[46px] w-full min-w-0 font-mono tracking-wider sm:w-auto sm:flex-1"
        />
        <button
          type="submit"
          disabled={state === "pending" || code.trim().length < 4}
          className="bc-btn bc-btn-primary disabled:cursor-default disabled:opacity-40"
        >
          {copy.linkDeviceButton}
        </button>
      </div>
      {message ? (
        <p
          role="status"
          className={state === "error" ? "text-sm text-[var(--color-wr-low)]" : "text-sm text-[var(--color-wr-high)]"}
        >
          {message}
        </p>
      ) : null}
    </form>
  );
}
