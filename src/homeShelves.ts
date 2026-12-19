import type { Item } from "./catalog";
import type { SharedCatalog } from "./sharedCatalog";
import { discover, uniqueWorks } from "./discovery.ts";

export const isShort = (item: Item) => item.kind === "Filme" && (/^curtas?(?:-metragem)?$/i.test(item.genre.trim()) || (!!item.durationMinutes && item.durationMinutes > 0 && item.durationMinutes < 40));
export const isDorama = (item: Item) => /\b(doramas?|[kcj][- ]?drama)\b/i.test(item.genre);
export const isMusic = (item: Item) => item.kind !== "Canal" && /^(musicais|musical|m[uú]sicas?|clipes?|videoclipes?)$/i.test(item.genre.trim());

// Preserve historical visibility keys so existing settings and older clients keep working.
export const homeShelves = [
  { id: "recentes", title: "Adicionados recentemente", key: "Lançamentos recentes" },
  { id: "filmes", title: "Filmes dublados PT-BR", key: "Filmes em destaque", page: "Filmes" },
  { id: "series", title: "Séries para maratonar", key: "Séries", page: "Séries" },
  { id: "doramas", title: "Doramas", key: "Doramas", page: "Doramas" },
  { id: "animes", title: "Animes", key: "Animes", page: "Animes" },
  { id: "curtas", title: "Curtas rápidos", key: "Curtas", page: "Curtas" },
  { id: "rs", title: "Ao vivo no RS", key: "Ao vivo no RS" },
  { id: "musica", title: "Música", key: "Música", page: "Música" },
  { id: "tv", title: "TV ao Vivo", key: "TV ao Vivo", page: "TV ao Vivo" },
];

export function orderedShelves(order: string[] = []) {
  const rank = new Map(order.map((id, index) => [id, index]));
  return [...homeShelves].sort((a,b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity));
}

export function buildHome(items: Item[], regional: Item[], history: string[], favorites: string[], catalog: SharedCatalog | null, interests:string[] = []) {
  const videos = items.filter(item => item.kind !== "Canal" && !item.demo);
  const savedIds = new Set(favorites);
  const candidates: Record<string, () => Item[]> = {
    recentes: () => [...videos].reverse().sort((a,b) => (b.addedAt ?? 0) - (a.addedAt ?? 0)),
    filmes: () => videos.filter(i => i.kind === "Filme" && i.audioLanguages?.includes("pt-BR")),
    series: () => videos.filter(i => i.kind === "Série"),
    doramas: () => videos.filter(isDorama),
    animes: () => videos.filter(i => i.kind === "Anime" || /\banimes?\b/i.test(i.genre)),
    curtas: () => videos.filter(isShort),
    musica: () => videos.filter(isMusic),
    rs: () => regional,
    tv: () => items.filter(i => i.kind === "Canal" && !i.demo),
  };
  const shelves = orderedShelves(catalog?.shelfOrder)
    .filter(shelf => !catalog?.hiddenShelves?.includes(shelf.key))
    .map(shelf => ({...shelf, items: uniqueWorks(candidates[shelf.id]()).slice(0, 20)}))
    .filter(shelf => shelf.items.length >= 3);
  const discovery=discover(videos,history,favorites,interests);
  return {
    shelves,
    saved: uniqueWorks(items.filter(item => savedIds.has(item.id))).slice(0, 20),
    ...discovery,
  };
}
