import type { Item } from "./catalog";
import type { ProfileAvatar } from "./profiles";
import { catalogTitle } from "./vodCatalog";

export type AvatarCategory = "Filmes" | "Séries" | "Desenhos" | "Animes";
export const avatarCategories: AvatarCategory[] = ["Filmes", "Séries", "Desenhos", "Animes"];

const animatedSeries = new Set(["tres-espias-demais", "winx-club"]);

export function avatarSearch(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();
}

function category(item: Item): AvatarCategory {
  if (item.kind === "Anime") return "Animes";
  if (animatedSeries.has(item.seriesId ?? "") || /\b(animacao|animation|desenho|cartoon)\b/.test(avatarSearch(item.genre))) {
    return "Desenhos";
  }
  return item.kind === "Série" ? "Séries" : "Filmes";
}

function isCatalogArtwork(item: Item) {
  return item.kind !== "Canal" && !item.demo && !item.driveId && !!item.image && !/\/favicon\.svg(?:$|[?#])/.test(item.image);
}

export function resolveAvatarArtwork(avatar: ProfileAvatar | undefined, items: Item[]) {
  return avatar && typeof avatar !== "string" ? items.find(item => item.id === avatar.mediaId && isCatalogArtwork(item)) : undefined;
}

export function catalogArtwork(items: Item[], selected: AvatarCategory, query: string, avatar: ProfileAvatar) {
  const matches = new Map<string, Item>();
  const search = avatarSearch(query);
  const selectedId = typeof avatar !== "string" ? avatar.mediaId : undefined;
  for (const item of items) {
    if (!isCatalogArtwork(item) || category(item) !== selected) continue;
    const title = avatarSearch(catalogTitle(item));
    if (search && ![title, ...(item.alternateTitles ?? []).map(avatarSearch)].some(name => name.includes(search))) continue;
    const key = item.seriesId ? "series:" + title : JSON.stringify([title, item.year]);
    if (!matches.has(key) || item.id === selectedId) matches.set(key, item);
  }
  return Array.from(matches.values()).sort((a, b) => catalogTitle(a).localeCompare(catalogTitle(b), "pt-BR"));
}
