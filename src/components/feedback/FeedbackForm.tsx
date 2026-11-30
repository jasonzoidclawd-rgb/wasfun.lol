"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import {
  EMAIL_MAX,
  EMAIL_PATTERN,
  FEEDBACK_KINDS,
  IMAGE_MAX_BYTES,
  MAX_IMAGES,
  MESSAGE_MAX,
  MESSAGE_MIN,
  SOURCE_IMAGE_MAX_MB,
  type FeedbackKind,
} from "@/lib/feedback/limits";
import { readContext } from "@/lib/feedback/context";

const ACCEPTED = ["image/png", "image/jpeg", "image/webp"];
// Long side of a shrunk screenshot: still readable, and three fit under the server's cap.
const MAX_SIDE = 1920;

/** A file the server takes as is, or the same picture shrunk to a JPEG that fits under IMAGE_MAX_BYTES. */
async function fitImage(file: File): Promise<Blob> {
  if (file.size <= IMAGE_MAX_BYTES) return file;
  const bitmap = await createImageBitmap(file);
  let scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (blob && blob.size <= IMAGE_MAX_BYTES) return blob;
    scale *= 0.75;
  }
  throw new Error("image too large");
}

type Picked = { file: File; preview: string };

const noSubscription = () => () => {};

/**
 * "Help us improve": what went wrong or what to add, with optional screenshots;
 * success lands on the thank-you page, which links to the report's own page.
 * `offerEmail` adds an optional email field for replies; `offerPublic` adds a
 * box, ticked by default, to also post the text as a public GitHub issue.
 */
export function FeedbackForm({ offerEmail = false, offerPublic = false }: { offerEmail?: boolean; offerPublic?: boolean } = {}) {
  const t = useTranslations("feedback");
  const locale = useLocale();
  const router = useRouter();
  const [chosenKind, setKind] = useState<FeedbackKind | null>(null);
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [postPublicly, setPostPublicly] = useState(true);
  const [picked, setPicked] = useState<Picked[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  // The address that opened the form says what the report is about; the page itself stays static and cacheable.
  const opened = useSyncExternalStore(
    noSubscription,
    () => `${window.location.href}\n${document.referrer}`,
    () => "",
  );
  const { kind: linkedKind, context } = useMemo(() => {
    const [href, referrer] = opened.split("\n");
    return href ? readContext(href, referrer ?? "") : { kind: null, context: { page: null, source: "web" as const, version: null } };
  }, [opened]);
  const kind = chosenKind ?? linkedKind ?? "bug";

  // Previews are freed on removal and when the page goes; not on every change, while still shown.
  const previews = useRef<Picked[]>([]);
  useEffect(() => {
    previews.current = picked;
  }, [picked]);
  useEffect(() => () => previews.current.forEach((p) => URL.revokeObjectURL(p.preview)), []);

  const addFiles = (files: FileList | null) => {
    if (!files) return;
    setError(null);
    const next = [...picked];
    for (const file of Array.from(files)) {
      if (!ACCEPTED.includes(file.type)) {
        setError(t("errorImageType"));
        continue;
      }
      if (file.size > SOURCE_IMAGE_MAX_MB * 1024 * 1024) {
        setError(t("errorImageSize", { size: SOURCE_IMAGE_MAX_MB }));
        continue;
      }
      if (next.length >= MAX_IMAGES) {
        setError(t("errorTooMany", { count: MAX_IMAGES }));
        break;
      }
      next.push({ file, preview: URL.createObjectURL(file) });
    }
    setPicked(next);
  };

  const remove = (index: number) => {
    URL.revokeObjectURL(picked[index].preview);
    setPicked(picked.filter((_, i) => i !== index));
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (message.trim().length < MESSAGE_MIN) {
      setError(t("errorTooShort", { min: MESSAGE_MIN }));
      return;
    }
    if (offerEmail && email.trim() && !EMAIL_PATTERN.test(email.trim())) {
      setError(t("errorEmail"));
      return;
    }
    setSending(true);
    setError(null);
    try {
      const body = new FormData();
      body.set("kind", kind);
      body.set("message", message);
      body.set("locale", locale);
      body.set("website", String(new FormData(event.currentTarget).get("website") ?? ""));
      body.set("source", context.source);
      if (context.page) body.set("page", context.page);
      if (context.version) body.set("version", context.version);
      if (offerEmail && email.trim()) body.set("email", email.trim());
      if (offerPublic && postPublicly) body.set("public", "on");
      for (const [i, p] of picked.entries()) body.append("images", await fitImage(p.file), `screenshot-${i + 1}`);

      const response = await fetch("/api/feedback", { method: "POST", body });
      if (response.ok) {
        const sent = (await response.json().catch(() => ({}))) as { id?: unknown };
        const id = typeof sent.id === "string" ? sent.id : null;
        router.push(id ? `/feedback/thanks?r=${encodeURIComponent(id)}` : "/feedback/thanks");
        return;
      }
      const failed = (await response.json().catch(() => ({}))) as { error?: unknown };
      setError(response.status === 429 ? t("errorRateLimited") : failed.error === "bad-email" ? t("errorEmail") : t("errorGeneric"));
    } catch {
      setError(t("errorGeneric"));
    }
    setSending(false);
  };

  return (
    <form onSubmit={submit} className="mt-8 flex max-w-[720px] flex-col gap-6">
      <fieldset className="flex flex-col gap-3">
        <legend className="bc-label mb-3">{t("kindLabel")}</legend>
        <div className="flex flex-wrap gap-2">
          {FEEDBACK_KINDS.map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={kind === k}
              onClick={() => setKind(k)}
              className={`bc-btn h-10 px-4 text-[14px] ${kind === k ? "bc-btn-primary" : "bc-btn-ghost"}`}
            >
              {t(`kind_${k}`)}
            </button>
          ))}
        </div>
      </fieldset>

      <label className="flex flex-col gap-3">
        <span className="bc-label">{t("messageLabel")}</span>
        <textarea
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          placeholder={t("messagePlaceholder")}
          maxLength={MESSAGE_MAX}
          rows={7}
          required
          className="bc-input h-auto min-h-[160px] resize-y py-3 text-[15.5px] leading-normal"
        />
        {kind === "data" && <span className="text-[13.5px] leading-normal text-[var(--color-text-muted)]">{t("dataHint")}</span>}
      </label>

      <div className="flex flex-col gap-3">
        <span className="bc-label">{t("imagesLabel")}</span>
        <p className="text-[13.5px] text-[var(--color-text-muted)]">{t("imagesHelp", { count: MAX_IMAGES, size: SOURCE_IMAGE_MAX_MB })}</p>
        {picked.length > 0 && (
          <ul className="flex flex-wrap gap-3">
            {picked.map((p, i) => (
              <li key={p.preview} className="bc-card relative h-[96px] w-[140px] overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element -- a local preview of the visitor's own file */}
                <img src={p.preview} alt={t("imageAlt", { n: i + 1 })} className="h-full w-full object-cover" />
                <button
                  type="button"
                  onClick={() => remove(i)}
                  className="absolute right-1 top-1 bg-[rgba(11,10,16,0.85)] px-2 py-1 font-display text-[12px] font-bold uppercase tracking-[.06em] text-[var(--color-text-primary)] hover:text-[var(--color-neon-primary)]"
                >
                  {t("removeImage")}
                </button>
              </li>
            ))}
          </ul>
        )}
        {picked.length < MAX_IMAGES && (
          <label className="bc-btn bc-btn-ghost h-10 w-fit px-4 text-[14px]">
            {t("addImages")}
            <input
              type="file"
              accept={ACCEPTED.join(",")}
              multiple
              className="sr-only"
              onChange={(event) => {
                addFiles(event.target.files);
                event.target.value = "";
              }}
            />
          </label>
        )}
      </div>

      {offerEmail && (
        <label className="flex flex-col gap-3">
          <span className="bc-label">{t("emailLabel")}</span>
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            maxLength={EMAIL_MAX}
            autoComplete="email"
            className="bc-input max-w-[420px]"
          />
          <span className="text-[13.5px] leading-normal text-[var(--color-text-muted)]">{t("emailHelp")}</span>
        </label>
      )}

      {offerPublic && (
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            checked={postPublicly}
            onChange={(event) => setPostPublicly(event.target.checked)}
            className="mt-1 h-4 w-4 accent-[var(--color-neon-primary)]"
          />
          <span className="flex flex-col gap-1">
            <span className="text-[15px] text-[var(--color-text-primary)]">{t("publicLabel")}</span>
            <span className="text-[13.5px] leading-normal text-[var(--color-text-muted)]">{t("publicHelp")}</span>
          </span>
        </label>
      )}

      {/* Never shown: only a bot fills it in. */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />

      <p className="text-[13.5px] leading-normal text-[var(--color-text-muted)]">
        {context.source === "overlay"
          ? t("attachedOverlay", { version: context.version ?? "?" })
          : context.page
            ? t("attached", { page: context.page })
            : null}{" "}
        {offerPublic && postPublicly ? t("privacyNotePublic") : t("privacyNote")}
      </p>

      <div className="flex flex-col gap-3">
        <button
          type="submit"
          disabled={sending}
          className="bc-btn bc-btn-primary w-fit disabled:cursor-default disabled:opacity-40"
        >
          {sending ? t("sending") : t("submit")}
        </button>
        {error && (
          <p role="alert" className="text-sm text-[var(--color-wr-low)]">
            {error}
          </p>
        )}
      </div>
    </form>
  );
}
