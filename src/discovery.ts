import type { Item } from "./catalog";

const work = (item: Item) => item.seriesId || item.id;
const genre = (item: Item) => item.genre.trim().toLowerCase();

export function discover(items: Item[], history: string[], favorites: string[], year: number) {
  const videos = items.filter(item => item.kind !== "Canal" && !item.demo);
  const byId = new Map(videos.map(item => [item.id, item]));
  const known = new Set<string>();
  const scores = new Map<string, number>();
  // A long series should not dominate the recommendations just because it has many episodes.
  for (const id of [...history, ...favorites]) {
    const item = byId.get(id);
    if (!item || known.has(work(item))) continue;
    known.add(work(item));
    const key = genre(item);
    if (key && key !== "outros") scores.set(key, (scores.get(key) || 0) + (known.size <= 3 ? 2 : 1));
  }
  const unique = new Map<string, Item>();
  for (const item of videos) {
    const prev = unique.get(work(item));
    if (!prev || (item.season || 1) < (prev.season || 1) ||
      ((item.season || 1) === (prev.season || 1) && (item.episode || 1) < (prev.episode || 1))) {
      unique.set(work(item), item);
    }
  }
  const works = Array.from(unique.values());
  const releases = works.filter(item => item.year === year || item.year === year - 1)
    .sort((a,b) => b.year! - a.year!).slice(0, 12);
  const reserved = new Set(releases.map(work));
  const recommended = works.filter(item => !known.has(work(item)) && !reserved.has(work(item)) && scores.has(genre(item)))
    .sort((a,b) => scores.get(genre(b))! - scores.get(genre(a))!).slice(0, 12);
  return { releases, recommended };
}
