import type { Item } from "./catalog";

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

export function isKidsMusical(item: Item) {
  const text = normalizedKidsText([item.genre, item.title, item.seriesTitle, ...(item.alternateTitles || [])].filter(Boolean).join(" "));
  return /\b(musica|musicas|musical|musicais|music|cantiga|cantigas|cancao|cancoes|song|songs|karaoke|clipe musical|clipes musicais)\b/.test(text);
}

export function kidsMusicalItems(items: Item[]) {
  const musicalSeries = new Set(items.filter(isKidsMusical).filter(item => item.seriesId).map(item => `${item.kind}:${item.seriesId}`));
  const seen = new Set<string>();
  return items.filter(item => {
    if (seen.has(item.id) || !(isKidsMusical(item) || item.seriesId && musicalSeries.has(`${item.kind}:${item.seriesId}`))) return false;
    seen.add(item.id);
    return true;
  });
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

export function shuffleMusicQueue(queue: Item[], random: () => number = Math.random) {
  const shuffled = [...queue];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const target = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[target]] = [shuffled[target], shuffled[index]];
  }
  return shuffled;
}
