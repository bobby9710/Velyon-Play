import type { Item } from "./catalog";

export function isCompleteTitle(item: Item) {
  if (item.demo) return false;
  if (item.kind === "Canal") return true;
  if (item.kind !== "Anime" && !item.audioLanguages?.includes("pt-BR")) return false;
  const minutes = item.durationMinutes || 0;
  if (item.kind === "Filme") return minutes >= 40;
  if (item.kind === "Anime" && !item.seriesId) return minutes >= 40;
  return minutes >= 18 && !!item.seriesId && !!item.season && !!item.episode;
}

export function catalogTitle(item: Item) {
  return item.seriesTitle || item.title;
}
