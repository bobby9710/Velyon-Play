import type { Item } from "./catalog";
import {liveIdentity} from "./liveIdentity.ts";

const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().trim().replace(/\s+/g, " ");

function edition(item: Item): string | undefined {
  const title = normalize(item.title);
  if (item.kind === "Canal") return item.epgId ? JSON.stringify([item.kind, liveIdentity(item.epgId)]) : undefined;
  if (!item.year) return;
  if (item.kind === "Filme") return JSON.stringify([item.kind, title, item.year]);
  if (item.seriesId && item.season && item.episode) {
    return JSON.stringify([item.kind, title, item.year, item.seriesId, item.season, item.episode]);
  }
}

function compatible(first: Item, other: Item) {
  if (first.kind !== other.kind) return false;
  if (first.kind === "Canal" && first.epgId && other.epgId) {
    return liveIdentity(first.epgId) === liveIdentity(other.epgId);
  }
  if (normalize(first.title) !== normalize(other.title)) return false;
  return (!first.year || !other.year || first.year === other.year) &&
    (first.seriesId || "") === (other.seriesId || "") &&
    (first.season || 0) === (other.season || 0) &&
    (first.episode || 0) === (other.episode || 0) &&
    (!first.epgId || !other.epgId || liveIdentity(first.epgId) === liveIdentity(other.epgId)) &&
    (!first.durationMinutes || !other.durationMinutes || Math.abs(first.durationMinutes - other.durationMinutes) <= 1);
}

function withSources(item: Item, other: Item): Item {
  const retainsPortuguese = (key: "audioLanguages" | "subtitleLanguages") =>
    !item[key]?.includes("pt-BR") || other[key]?.includes("pt-BR");
  if (!retainsPortuguese("audioLanguages") || !retainsPortuguese("subtitleLanguages")) return item;
  const stream = item.stream || other.stream;
  const sources = Array.from(new Set([...(item.sources || []), other.stream, ...(other.sources || [])]))
    .filter((url): url is string => !!url && url !== stream);
  return { ...item, stream, sources, youtubeId: item.youtubeId || other.youtubeId };
}

export function catalogIdentities(items: Item[]) {
  const identities = new Map<string, string>();
  for (const item of items) {
    const signature = edition(item);
    if (signature) identities.set(signature, item.id);
  }
  return identities;
}

// An edition seen on more than one provider keeps the first card and all its playable URLs.
export function mergeCatalogs(catalogs: Item[][], previous = new Map<string, string>()): Item[] {
  const merged = new Map<string, Item>();
  const editions = new Map<string, string>();

  for (const catalog of catalogs) {
    for (const item of catalog) {
      const signature = edition(item);
      const exact = merged.get(item.id);
      if (exact && !compatible(exact, item)) continue;
      const canonicalId = exact?.id || (signature && (editions.get(signature) || previous.get(signature))) || item.id;
      const current = merged.get(canonicalId);
      if (current && !compatible(current, item)) continue;
      merged.set(canonicalId, current ? withSources(current, item) : { ...item, id: canonicalId });
      if (signature) editions.set(signature, canonicalId);
    }
  }

  return [...merged.values()];
}
