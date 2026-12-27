import { homeShelves } from "./homeShelves.ts";
import { parseDriveEdits, type DriveEdit } from "./driveEdits.ts";
import type { Item } from "./catalog";
import { httpsUrl, parseCatalog } from "./catalogValidation.ts";

export type SharedCatalog = { version: 1; revision: number; driveEdits?: DriveEdit[]; items: Item[]; featuredIds?: string[]; hiddenShelves?: string[]; shelfOrder?: string[] };
export function seriesName(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
}
// Leave headroom below the hosting service's request/response payload ceiling.
export const sharedCatalogMaxBytes = 3 * 1024 * 1024;
export const sharedCatalogSizeError = "O catálogo atingiu o limite de 3 MB. Nenhum conteúdo foi alterado. Entre em contato com o administrador para ampliar o armazenamento do catálogo.";
export const sharedCatalogUrl = "/api/catalog-shared";

const youtubeHosts = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "www.youtube-nocookie.com", "youtu.be"]);

export function videoSource(input: string): Pick<Item, "youtubeId" | "stream" | "sourcePage"> {
  const source = httpsUrl(input);
  if (!source) throw new Error("Informe um link HTTPS para o vídeo.");
  const url = new URL(source);
  if (!youtubeHosts.has(url.hostname)) return { stream: source, sourcePage: source };
  const [, path, id] = url.pathname.split("/");
  const video = url.hostname === "youtu.be" ? path
    : path === "watch" ? url.searchParams.get("v")
    : ["embed", "shorts", "live"].includes(path) ? id : null;
  if (!video || !/^[\w-]{11}$/.test(video)) throw new Error("Cole o link de um vídeo do YouTube. Para séries, cadastre os episódios pelos links individuais.");
  return { youtubeId: video, sourcePage: "https://www.youtube.com/watch?v=" + video };
}

export function parseSharedCatalog(value: unknown): SharedCatalog {
  const data = value as SharedCatalog | null;
  if (!data || !Number.isSafeInteger(data.revision) || data.revision < 0) throw new Error("Revisão inválida.");
  const items = parseCatalog(data, "https://localhost/");
  const ids = data.featuredIds;
  if (ids !== undefined && (!Array.isArray(ids) || ids.length > 8 ||
    ids.some(id => typeof id !== "string" || !/^shared-[\w-]{1,128}$/.test(id)) ||
    new Set(ids).size !== ids.length)) throw new Error("Selecione até oito destaques diferentes.");
  const order = data.shelfOrder;
  if (order !== undefined && (!Array.isArray(order) || order.length > homeShelves.length ||
    new Set(order).size !== order.length || order.some(id => !homeShelves.some(s => s.id === id)))) {
    throw new Error("Ordem das prateleiras inválida.");
  }
  const hidden = data.hiddenShelves;
  if (hidden !== undefined && (!Array.isArray(hidden) || hidden.length > homeShelves.length ||
    new Set(hidden).size !== hidden.length || hidden.some(value => !homeShelves.some(shelf => shelf.key === value)))) {
    throw new Error("Seleção de prateleiras inválida.");
  }
  return {
    ...(data.driveEdits !== undefined && { driveEdits: parseDriveEdits(data.driveEdits) }),
    ...(order && { shelfOrder: order }),
    ...(hidden && { hiddenShelves: hidden }),
    ...(ids && { featuredIds: ids.filter(id => items.some(item => item.id === id)) }),
    version: 1,
    revision: data.revision,
    items: items.map(item => {
      const { id, title, kind, genre, description, image, stream, youtubeId, trailerId, sourcePage, license,
        addedAt, year, durationMinutes, seriesId, seriesTitle, alternateTitles, season, episode, audioLanguages, subtitleLanguages, metadataSources, kidsApproved, kidsCategory } = item;
      if (!/^shared-[\w-]{1,128}$/.test(id) || kind === "Canal") throw new Error("Título inválido.");
      if (kind !== "Filme" && (!seriesId?.startsWith("shared-series-") || !seriesTitle || !season || !episode)) {
        throw new Error("Informe a série, a temporada e o número do episódio.");
      }
      if (trailerId !== undefined && (typeof trailerId !== "string" || !/^[\w-]{11}$/.test(trailerId))) throw new Error("Trailer inválido.");
      if (!stream && !youtubeId) throw new Error("Informe uma fonte de vídeo.");
      if (stream && videoSource(stream).youtubeId) throw new Error("Use o identificador do vídeo para fontes do YouTube.");
      return { id, title, kind, genre, description, image, stream, youtubeId, trailerId, sourcePage, license,
        addedAt, year, durationMinutes, seriesId, seriesTitle, alternateTitles, season, episode, audioLanguages, subtitleLanguages, metadataSources, kidsApproved, kidsCategory };
    }),
  };
}
