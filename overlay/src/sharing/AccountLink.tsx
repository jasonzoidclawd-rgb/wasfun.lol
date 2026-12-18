import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { SharingStrings } from "./strings";

/** How often the page asks whether the account page approved the code. The
 * server allows 120 asks in ten minutes, the life of a code. */
export const LINK_POLL_MS = 5000;

export type LinkStep =
  | { step: "idle" }
  | { step: "code"; code: string }
  | { step: "linked" }
  | { step: "expired" }
  | { step: "failed" };

/** The next step after one answer about a shown code (collector.rs poll_account_link). */
export function afterPoll(current: LinkStep, answer: "pending" | "linked" | "expired"): LinkStep {
  if (current.step !== "code") return current;
  if (answer === "linked") return { step: "linked" };
  if (answer === "expired") return { step: "expired" };
  return current;
}

/**
 * Optional: links this install to the player's wasfun.lol account so their own
 * games are kept in their collection. Shows a code to type into the account
 * page, then waits for the page to approve it.
 */
export function AccountLink({ strings }: { strings: SharingStrings }) {
  const [state, setState] = useState<LinkStep>({ step: "idle" });

  useEffect(() => {
    let cancelled = false;
    invoke<boolean>("get_account_link")
      .then((linked) => {
        if (!cancelled && linked) setState({ step: "linked" });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const code = state.step === "code" ? state.code : null;
  useEffect(() => {
    if (!code) return;
    const timer = setInterval(() => {
      invoke<"pending" | "linked" | "expired">("poll_account_link", { code })
        .then((answer) => setState((current) => afterPoll(current, answer)))
        // wasfun.lol did not answer: the code is still good, ask again.
        .catch(() => {});
    }, LINK_POLL_MS);
    return () => clearInterval(timer);
  }, [code]);

  const start = () => {
    invoke<{ code: string }>("start_account_link")
      .then((answer) => setState({ step: "code", code: answer.code }))
      .catch(() => setState({ step: "failed" }));
  };
  const unlink = () => {
    invoke<boolean>("unlink_account")
      .then((linked) => setState(linked ? { step: "linked" } : { step: "idle" }))
      .catch(() => {});
  };

  return (
    <section className="sharing-list account-link">
      <h2>{strings.linkHeading}</h2>
      {state.step === "linked" ? (
        <>
          <p className="summary">{strings.linked}</p>
          <button type="button" onClick={unlink}>
            {strings.unlink}
          </button>
        </>
      ) : (
        <>
          <p className="summary">{strings.linkLead}</p>
          {state.step === "code" ? (
            <>
              <p className="link-code" aria-live="polite">
                {state.code}
              </p>
              <p className="summary">{strings.linkCodeHelp}</p>
              <p className="summary">{strings.linkWaiting}</p>
            </>
          ) : (
            <>
              {state.step === "expired" && <p className="summary">{strings.linkExpired}</p>}
              {state.step === "failed" && <p className="summary">{strings.linkFailed}</p>}
              <button type="button" onClick={start}>
                {strings.linkStart}
              </button>
            </>
          )}
        </>
      )}
    </section>
  );
}
