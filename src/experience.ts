import type { Item } from "./catalog";

/** Resume order is history order, with one entry per series and independent films. */
export function resumeGroup(item: Item) {
  return item.seriesId ? "series:" + item.kind + ":" + item.seriesId : "item:" + item.id;
}

export function resumeCandidates(items: Item[], history: string[], progressOf: (id: string) => number) {
  const byId = new Map(items.map(item => [item.id, item]));
  const groups = new Set<string>();
  const result: Item[] = [];
  for (const id of history) {
    const item = byId.get(id);
    if (!item || item.kind === "Canal") continue;
    const seconds = progressOf(id);
    if (!Number.isFinite(seconds) || seconds <= 0) continue;
    const group = resumeGroup(item);
    if (groups.has(group)) continue;
    groups.add(group);
    result.push(item);
  }
  return result;
}

export const dismissalKey = (item: Item) => "velyon-resume-dismissed:" + resumeGroup(item);
export const dismissalMarker = (item: Item, seconds: number) => JSON.stringify([item.id, seconds]);
export function isResumeDismissed(item: Item, seconds: number, marker: string | null) {
  return !!item.seriesId && marker === dismissalMarker(item, seconds);
}

export const playbackRates = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;
export function playbackRate(value: unknown): number {
  const number = typeof value === "string" ? Number(value) : value;
  return playbackRates.find(rate => rate === number) ?? 1;
}
