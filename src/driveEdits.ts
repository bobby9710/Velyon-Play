import {validEpisodeCues,type EpisodeCues} from "./episodeCues.ts";
import {parseMetadataSources,type MetadataProvider} from "./metadataSources.ts";
import type { Item } from "./catalog";
import { httpsUrl } from "./catalogValidation.ts";

// Only presentation fields may be changed. Playback URLs, IDs and access stay with the scanner.
export type DriveEdit = EpisodeCues & {
  key: string;
  title: string;
  season?: number;
  episode?: number;
  genre?: string;
  description?: string;
  image?: string;
  year?: number;
  audio?: string;
  subtitles?: boolean;
  trailerId?: string;
  metadataSources?:MetadataProvider[];
};

export function parseDriveEdits(value: unknown): DriveEdit[] {
  if (!Array.isArray(value) || value.length > 10000) throw new Error("Edições do acervo inválidas.");
  const keys = new Set<string>();
  return value.map((entry: DriveEdit) => {
    if (!entry || typeof entry.key !== "string" || !/^(drive-|cloud-series-).+/.test(entry.key) ||
        entry.key.length > 1500 || keys.has(entry.key)) throw new Error("Identificador do acervo inválido.");
    const { key, title, season, episode, genre, description, image, year, audio, subtitles, trailerId } = entry;
    keys.add(key);
    if (typeof title !== "string" || !title.trim() || title.length > 500) throw new Error("Confira o nome do título.");
    if (episode !== undefined || season !== undefined) {
      if (!key.startsWith("drive-") || ![season, episode].every(n => Number.isSafeInteger(n) && n! > 0))
        throw new Error("Confira a temporada e o episódio.");
      if(!validEpisodeCues(entry))throw new Error("Intervalo de abertura ou créditos inválido.");
      return { key, title, season, episode, ...(entry.intro!==undefined?{intro:entry.intro}:{}), ...(entry.creditsStart!==undefined?{creditsStart:entry.creditsStart}:{}) };
    }
    if (typeof genre !== "string" || !genre.trim() || typeof description !== "string" ||
        typeof audio !== "string" || !["", "ja", "pt-BR", "en"].includes(audio) || typeof subtitles !== "boolean" ||
        (image !== undefined && !httpsUrl(image)) ||
        (year !== undefined && (!Number.isInteger(year) || year < 1888 || year > 2100)) ||
        (trailerId !== undefined && (typeof trailerId !== "string" || !/^[\w-]{11}$/.test(trailerId))))
      throw new Error("Confira os dados do acervo e use HTTPS para a capa.");
    return { key, title, genre, description, image, year, audio, subtitles, trailerId, metadataSources:parseMetadataSources(entry.metadataSources) };
  });
}

export function applyDriveEdits(items: Item[], edits?: DriveEdit[]) {
  if (!edits?.length) return items;
  const byKey = new Map(edits.map(edit => [edit.key, edit]));
  return items.map(item => {
    const meta = byKey.get(item.seriesId || item.id);
    const episode = item.seriesId && byKey.get(item.id);
    const result = { ...item };
    if (meta && !meta.episode) {
      if (item.seriesId) result.seriesTitle = meta.title;
      else result.title = meta.title;
      result.genre = meta.genre || item.genre;
      result.description = meta.description || item.description;
      if(meta.image && meta.image!==item.image) result.fallbackImage=item.image;
      result.image = meta.image || item.image;
      result.year = meta.year;
      result.trailerId = meta.trailerId;
      result.metadataSources=meta.metadataSources;
      result.audioLanguages = meta.audio ? [meta.audio] : undefined;
      result.subtitleLanguages = meta.subtitles ? ["pt-BR"] : undefined;
    }
    if (episode && episode.episode) {
      result.title = episode.title;
      result.episode = episode.episode;
      result.season = episode.season;
      if(episode.intro!==undefined)result.intro=episode.intro;
      if(episode.creditsStart!==undefined)result.creditsStart=episode.creditsStart;
    }
    return result;
  });
}
