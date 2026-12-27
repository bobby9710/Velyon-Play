import type { Item, KidsCategory } from "./catalog";
import {detectTopic, suggestedAges} from "./kidsTopics.ts";

const approvalKey = "velyon-kids-approved-media";

export function kidsMediaKey(item: Item) {
  return JSON.stringify([item.id, item.driveId, item.youtubeId, item.stream, item.sources]);
}

export function eligibleForKids(item: Item) {
  return item.kind !== "Canal" && !item.demo && !item.spallaLiveId &&
    !!(item.driveId || item.youtubeId || item.stream || item.sources?.length);
}

export function readKidsApprovals(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(approvalKey) || "[]");
    return Array.isArray(saved) ? saved.filter(value => typeof value === "string") : [];
  } catch { return []; }
}

export function saveKidsApprovals(approvals: string[]) {
  localStorage.setItem(approvalKey, JSON.stringify(approvals));
}

export function kidsItems(local: Item[], shared: Item[], approvals: ReadonlySet<string>, youtube: boolean) {
  const reviewed = [
    ...local.filter(item => approvals.has(kidsMediaKey(item))),
    ...shared.filter(item => item.kidsApproved === true),
  ];
  return reviewed.filter(item => eligibleForKids(item) && (youtube || !item.youtubeId));
}


const normalizedKidsText = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export const kidsCategoryLabels: Record<KidsCategory, string> = {music:"Musicais", videos:"Vídeos", cartoons:"Desenhos", movies:"Filmes"};
export const kidsCategories = ["videos","music","cartoons","movies"] as const;

const musicalNames = /\b(bob zoom|bento e toto|palavra cantada|mundo bita|animadinhos|bolofofos|galinha pintadinha|patati patata|turma do seu lobato)\b/;
const musicalGenre = /^(musica|musicas|musical|musicais|music|cantiga|cantigas|cancao|cancoes|song|songs|karaoke|clipe musical|clipes musicais|videoclipe musical|videoclipes musicais)$/;
const cartoonNames = /\b(masha (e o urso|and the bear)|peppa pig|nick[ .-]*(jr|junior))\b/;
const videoNames = /\b(maria clara (e|&) j[ .-]*p|luluca|luccas neto|manual do mundo|quintal da cultura)\b/;

export function kidsCategoryOf(item: Item): KidsCategory {
  if (item.kidsCategory) return item.kidsCategory;
  const genre = normalizedKidsText(item.genre).trim();
  const collection = normalizedKidsText(item.seriesTitle || item.title);
  const title = normalizedKidsText(item.title);
  // Known non-musical collections take precedence over legacy genre tags.
  // A title mentioning a song is not sufficient evidence for the musical mix.
  if (cartoonNames.test(collection)) return "cartoons";
  if (videoNames.test(collection)) return "videos";
  if (musicalNames.test(collection) || musicalGenre.test(genre)) return "music";
  if (/\b(videos?|vlog|canal|educativo|experimentos|desafios)\b/.test(genre)) return "videos";
  if (item.kind === "Filme" && (/\b(filme|longa|longa-metragem)\b/.test(genre+" "+title) || (item.durationMinutes || 0) >= 40)) return "movies";
  if (/\b(animacao|desenhos?|cartoon)\b/.test(genre) || item.kind === "Anime") return "cartoons";
  if (item.youtubeId) return "videos";
  return item.kind === "Filme" ? "movies" : "cartoons";
}

export function isKidsMusical(item: Item) {
  return kidsCategoryOf(item) === "music";
}

export function kidsMusicalItems(items: Item[]) {
  const seen = new Set<string>();
  return items.filter(item => {
    if (seen.has(item.id) || !isKidsMusical(item)) return false;
    seen.add(item.id);
    return true;
  });
}

// Only call with the already-approved, profile-filtered catalog. Rotate actual
// videos (not series cards), diversify collections, and never repeat the last
// lead if another eligible video exists.
export function recommendKidsVideos(items: Item[], previousLead?: string, random: () => number = Math.random, age?: number) {
  const seen = new Set<string>();
  const groups = new Map<string, Item[]>();
  for (const item of items) {
    const identity = item.youtubeId ? "yt:"+item.youtubeId : item.id;
    if (kidsCategoryOf(item) !== "videos" || seen.has(identity)) continue;
    seen.add(identity);
    const key = item.seriesId || normalizedKidsText(item.seriesTitle || item.id);
    const group = groups.get(key) || [];
    group.push(item); groups.set(key, group);
  }
  const buckets = shuffleMusicQueue([...groups.values()].map(group => {
    const scored = group.map(item => {
      const text = [item.title,item.genre,item.seriesTitle].filter(Boolean).join(" ");
      const topic = detectTopic(text);
      const suitable = age !== undefined && topic && suggestedAges(text,item.seriesTitle || "",topic).includes(age);
      return {item,score:random() + (suitable ? .35 : 0)};
    });
    return scored.sort((a,b)=>a.score-b.score).map(entry=>entry.item);
  }), random);
  const result: Item[] = [];
  // Round-robin without repeated scans of exhausted groups.
  let active = buckets;
  while (active.length) {
    const next: Item[][] = [];
    for (const group of active) {
      result.push(group.pop()!);
      if (group.length) next.push(group);
    }
    active = next;
  }
  if (result.length > 1 && result[0].id === previousLead) {
    const alternate = result.findIndex(item => item.id !== previousLead);
    if (alternate > 0) [result[0],result[alternate]] = [result[alternate],result[0]];
  }
  return result;
}

export function kidsMusicMix(items: Item[]) {
  const collections = new Map<string, Item[]>();
  for (const item of kidsMusicalItems(items)) {
    const key = `${item.kind}:${item.seriesId || item.id}`;
    const group = collections.get(key) || [];
    group.push(item);
    collections.set(key, group);
  }
  return [...collections.values()].flatMap(group => group.sort((a,b) =>
    (a.season || 1) - (b.season || 1) || (a.episode || 0) - (b.episode || 0)));
}

export function shuffleMusicQueue<T>(queue: T[], random: () => number = Math.random) {
  const shuffled = [...queue];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const target = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[target]] = [shuffled[target], shuffled[index]];
  }
  return shuffled;
}
