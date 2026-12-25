// Only fixed categories and numeric status codes go to the daemon log. Never print request bodies.
const recent = new Map<string, { since: number; skipped: number }>();

export function report(category: string, reason: unknown): void {
  const now = Date.now();
  const bucket = recent.get(category);
  if (bucket && now - bucket.since < 60_000) {
    bucket.skipped++;
    return;
  }
  const code = (reason as { status?: unknown } | null)?.status;
  const status = typeof code === "number" ? " HTTP " + code : "";
  const summary = bucket?.skipped ? " (" + bucket.skipped + " similar errors suppressed)" : "";
  console.error("Switchboard: " + category + status + summary);
  recent.set(category, { since: now, skipped: 0 });
}
