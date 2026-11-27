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
