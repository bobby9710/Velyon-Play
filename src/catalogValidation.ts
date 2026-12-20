import {parseMetadataSources} from "./metadataSources.ts";
import type { Item } from "./catalog.ts";

const kinds = new Set(["Filme", "Série", "Anime", "Canal"]);
const text = (value: unknown): value is string => typeof value === "string" && !!value.trim();

export function httpsUrl(value: unknown): string | undefined {
  if (!text(value)) return;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password) return url.href;
  } catch {}
}

export function parseCatalog(manifest: unknown, base: string, allowPartial = false): Item[] {
  const data = manifest as { version?: number; items?: unknown[] } | null;
  if (data?.version !== 1 || !Array.isArray(data.items) || data.items.length > 10000) {
    throw new Error("Catálogo inválido");
  }

  const ids = new Set<string>();
  const episodes = new Set<string>();
  const parseItem = (entry: unknown): Item => {
    const item = entry as Item | null;
    if (!item || !text(item.id) || ids.has(item.id) || !kinds.has(item.kind) ||
        ![item.title, item.genre, item.description, item.license].every(text)) {
      throw new Error("Item inválido ou duplicado");
    }

    if ("driveId" in item) throw new Error("Arquivos do Drive exigem o servidor local.");

    const stream = httpsUrl(item.stream);
    const youtubeId = item.youtubeId;
    if (youtubeId !== undefined && (typeof youtubeId !== "string" || !/^[A-Za-z0-9_-]{11}$/.test(youtubeId))) {
      throw new Error("Identificador de vídeo inválido em " + item.id);
    }
    const spallaLiveId = item.spallaLiveId;
    if (spallaLiveId !== undefined && (item.kind !== "Canal" || typeof spallaLiveId !== "string" ||
        !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(spallaLiveId))) {
      throw new Error("Identificador de transmissão inválido em " + item.id);
    }
    const sourcePage = httpsUrl(item.sourcePage);
    const image = httpsUrl(item.image) || (text(item.image) &&
      /^covers\/[a-z0-9-]+\.(jpg|png|webp)$/.test(item.image) && new URL(item.image, base).href);
    if ((!stream && !youtubeId && !spallaLiveId) || !sourcePage || !image) throw new Error("URL inválida em " + item.id);

    for (const list of [item.audioLanguages, item.subtitleLanguages]) {
      if (list !== undefined && (!Array.isArray(list) || !list.every(text))) {
        throw new Error("Idioma inválido em " + item.id);
      }
    }
    if (item.alternateTitles !== undefined && (!Array.isArray(item.alternateTitles) || !item.alternateTitles.every(text))) throw new Error("Títulos alternativos inválidos em " + item.id);
    if (item.sources !== undefined &&
        (!Array.isArray(item.sources) || !item.sources.every(url => !!httpsUrl(url)))) {
      throw new Error("Fonte inválida em " + item.id);
    }
    if (item.addedAt !== undefined && (!Number.isSafeInteger(item.addedAt) || item.addedAt < 0) ||
        item.year !== undefined && (!Number.isInteger(item.year) || item.year < 1888 || item.year > 2100) ||
        item.durationMinutes !== undefined && (!Number.isFinite(item.durationMinutes) || item.durationMinutes <= 0) ||
        [item.season, item.episode].some(n => n !== undefined && (!Number.isInteger(n) || n < 1)) ||
        [item.seriesId, item.seriesTitle, item.epgId, item.rating].some(value => value !== undefined && !text(value)) ||
        (item.demo !== undefined && typeof item.demo !== "boolean") ||
        (item.silent !== undefined && typeof item.silent !== "boolean") ||
        (item.kidsApproved !== undefined && typeof item.kidsApproved !== "boolean") ||
        (item.kidsCategory !== undefined && !["music", "videos", "cartoons", "movies"].includes(item.kidsCategory))) {
      throw new Error("Metadados inválidos em " + item.id);
    }
    if (item.intro !== undefined && (!item.seriesId || !item.intro || !Number.isFinite(item.intro.start) ||
        !Number.isFinite(item.intro.end) || item.intro.start < 0 || item.intro.end <= item.intro.start)) {
      throw new Error("Intervalo de abertura inválido em " + item.id);
    }
    if (item.seriesId) {
      const episodeKey = JSON.stringify([item.kind, item.seriesId, item.season, item.episode]);
      if (episodes.has(episodeKey)) throw new Error("Episódio duplicado em " + item.id);
      episodes.add(episodeKey);
    }
    const metadataSources=parseMetadataSources(item.metadataSources);
    ids.add(item.id);
    return { ...item, stream, sourcePage, image, metadataSources, sources: item.sources?.map(url => httpsUrl(url)!) };
  };
  if (!allowPartial) return data.items.map(parseItem);
  const items: Item[] = [];
  for (const entry of data.items) {
    try { items.push(parseItem(entry)); } catch {}
  }
  if (data.items.length && !items.length) throw new Error("Catálogo sem entradas válidas");
  return items;
}
