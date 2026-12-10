import type { Item } from "./catalog";
import { isAnimeBroadcast } from "./iptv";

type Engine = "web" | "samsung" | "android" | "desktop";
const preferred = new Map<string, string>();

export function sourcesFor(item: Item, engine?: Engine): string[] {
  const animeBroadcast = isAnimeBroadcast(item);
  const all = Array.from(new Set([item.stream, ...(item.sources || [])]
    .filter((url): url is string => typeof url === "string" && url.startsWith("https://"))))
    .filter(url => !animeBroadcast || !/(^|\.)jmp2\.uk$/i.test(new URL(url).hostname));
  const last = engine && preferred.get(engine + ":" + item.id);
  const first = last && all.includes(last) ? last : all[0];
  if (!first) return [];
  const seen = new Set([new URL(first).hostname]);
  const independent = [first];
  const remaining: string[] = [];
  for (const url of all) {
    if (url === first) continue;
    const host = new URL(url).hostname;
    if (seen.has(host)) remaining.push(url);
    else {
      seen.add(host);
      independent.push(url);
    }
  }
  return [...independent, ...remaining];
}

export function sourceWorked(id: string, engine: Engine, url: string) {
  const key = engine + ":" + id;
  if (preferred.size >= 512 && !preferred.has(key)) {
    const oldest = preferred.keys().next().value;
    if (oldest) preferred.delete(oldest);
  }
  preferred.set(key, url);
}

export function sourceFailed(id: string, engine: Engine, url: string) {
  const key = engine + ":" + id;
  if (preferred.get(key) === url) preferred.delete(key);
}

export function episodesFor(items: Item[], seriesId: string) {
  return items.filter(item => (item.kind === "Série" || item.kind === "Anime") && item.seriesId === seriesId)
    .sort((a, b) => (a.season || 0) - (b.season || 0) || (a.episode || 0) - (b.episode || 0));
}
