// Shared by the "Help us improve" form and its route (./report.ts).

// "data": a number or text on a page looks wrong (the augment and champion pages link here with it set).
export const FEEDBACK_KINDS = ["bug", "data", "idea", "other"] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

export const MESSAGE_MIN = 10;
export const MESSAGE_MAX = 4000;
export const MAX_IMAGES = 3;
/** What the form accepts from the visitor's disk; larger photos are shrunk before upload. */
export const SOURCE_IMAGE_MAX_MB = 10;
/** What the server accepts per image after the form has shrunk it. */
export const IMAGE_MAX_BYTES = 1_300_000;

/** Where a report was started: the site, or the overlay's tray (which opens the site's form). */
export const FEEDBACK_SOURCES = ["web", "overlay"] as const;
export type FeedbackSource = (typeof FEEDBACK_SOURCES)[number];

/** Longest email address the form accepts (RFC 5321 path limit). */
export const EMAIL_MAX = 254;
/** A plain shape check; the address is only ever used to send this report's replies. */
export const EMAIL_PATTERN = /^[^\s@<>()",;:]{1,64}@[^\s@<>()",;:]+\.[^\s@<>()",;:]{2,}$/;

/** A report's id: the UTC day it came in and 8 random hex digits (./report.ts). */
export const REPORT_ID_PATTERN = /^\d{4}-\d{2}-\d{2}-[0-9a-f]{8}$/;

/** The page where a visitor follows one report and reads the team's replies. */
export function reportStatusPath(id: string): string {
  return `/feedback/r/${id}`;
}
