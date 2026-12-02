/** Strips leading `[001] ` serial prefixes and AI-style dashes from display titles. */
export function formatDayTitle(title?: string | null): string {
  return String(title || "")
    .replace(/^\s*\[\d+\]\s*/, "")
    .replace(/\s*[—–]\s*/g, " - ")
    .trim();
}
