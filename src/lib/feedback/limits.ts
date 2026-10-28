// Shared by the "Help us improve" form and its route (./report.ts).

export const FEEDBACK_KINDS = ["bug", "idea", "other"] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

export const MESSAGE_MIN = 10;
export const MESSAGE_MAX = 4000;
export const MAX_IMAGES = 3;
/** What the form accepts from the visitor's disk; larger photos are shrunk before upload. */
export const SOURCE_IMAGE_MAX_MB = 10;
/** What the server accepts per image after the form has shrunk it. */
export const IMAGE_MAX_BYTES = 1_300_000;
