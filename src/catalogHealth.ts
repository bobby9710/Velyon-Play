// Session-only, aggregate measurements. No title, URL, account, token or error detail.
export type CatalogOutcome = "success" | "failure";
export type CatalogHealth = { successes: number; failures: number; totalMs: number; last: CatalogOutcome | null; lastMs: number | null };
export function initialCatalogHealth(): CatalogHealth {
  return { successes: 0, failures: 0, totalMs: 0, last: null, lastMs: null };
}
export function observeCatalog(health: CatalogHealth, outcome: CatalogOutcome, elapsed: number): CatalogHealth {
  const ms = Number.isFinite(elapsed) ? Math.max(0, Math.round(elapsed)) : 0;
  return {
    successes: health.successes + Number(outcome === "success"),
    failures: health.failures + Number(outcome === "failure"),
    totalMs: health.totalMs + (outcome === "success" ? ms : 0),
    last: outcome, lastMs: ms,
  };
}
let health = initialCatalogHealth();
export function recordCatalogHealth(outcome: CatalogOutcome, elapsed: number) {
  health = observeCatalog(health, outcome, elapsed);
}
export function readCatalogHealth(): CatalogHealth { return {...health}; }
