import {validEpisodeCues,type EpisodeCues} from "./episodeCues.ts";
import type {MetadataProvider} from "./metadataSources.ts";
import type { Item } from "./catalog.ts";
import { httpsUrl } from "./catalogValidation.ts";
import { seriesName, videoSource } from "./sharedCatalog.ts";

export const catalogImportUrl = "/api/catalog-import";
export const importLimit = 20;
export const importPageSizes = [5, 10, 20] as const;
export type ImportPageSize = typeof importPageSizes[number];
export type ImportKind = Exclude<Item["kind"], "Canal">;
export type ImportDraft = EpisodeCues & {
  url: string;
  original: string;
  title: string;
  kind: ImportKind;
  seriesTitle: string;
  season: number;
  episode: number;
  genre: string;
  description: string;
  image: string;
  metadataSources?:MetadataProvider[];
  durationMinutes?: number;
  year?: number;
  trailerId?: string;
  playlistPosition?: number;
  notice?: string;
  blocked?: boolean;
};
export type ImportResult = { drafts: ImportDraft[]; messages: string[]; nextPlaylistPage?: string };

export function youtubePlaylistId(link: string) {
  const url = httpsUrl(link.replace(/\\&/g, "&"));
  if (!url) return;
  const { hostname, pathname, searchParams } = new URL(url);
  if (!["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"].includes(hostname) ||
      !/^\/playlist\/?$/.test(pathname)) return;
  const id = searchParams.get("list");
  if (id && /^[A-Za-z0-9_-]{8,100}$/.test(id)) return id;
}

/** Only official YouTube channel URLs/IDs, never arbitrary URLs. */
export function youtubeChannelInput(input:string):Record<string,string>|undefined {
  const value=input.trim();
  if(/^UC[\w-]{22}$/.test(value))return {id:value};
  if(/^@[^\s/?#@]{1,100}$/u.test(value))return {forHandle:value};
  const link=httpsUrl(value);
  if(!link)return;
  try {
    const u=new URL(link);
    if(!["youtube.com","www.youtube.com","m.youtube.com"].includes(u.hostname)||u.username||u.password)return;
    const [first,second,third,...rest]=u.pathname.split("/").filter(Boolean).map(decodeURIComponent);
    if(rest.length)return;
    const section=(part?:string)=>!part||["videos","featured","playlists","shorts","streams"].includes(part);
    if(first==="channel"&&/^UC[\w-]{22}$/.test(second||"")&&section(third))return {id:second};
    if(first==="user"&&/^[\w.-]{1,100}$/.test(second||"")&&section(third))return {forUsername:second};
    if(/^@[^\s/?#@]{1,100}$/u.test(first||"")&&!third&&section(second))return {forHandle:first};
  } catch {}
}

export function sourceKey(item: Pick<Item, "youtubeId" | "stream">) {
  return item.youtubeId ? "youtube:" + item.youtubeId : item.stream;
}

const markers = [
  /\b(?:s|t)\s*(\d{1,3})\s*e\s*(\d{1,4})\b/i,
  /\b(\d{1,3})\s*x\s*(\d{1,4})\b/i,
  /\b(?:temporada|season)\s*(\d{1,3})[\s:|.–—,-]*(?:epis[oó]dio|episode|ep\.?)\s*(\d{1,4})\b/i,
];
const episodeMarker = /\b(?:epis[oó]dio|episode|ep\.?|cap[ií]tulo|cap\.?)\s*#?\s*(\d{1,4})\b/i;
const styleWords = /\b(?:1080p|720p|2160p|4k|full\s*hd|hd|dublad[oa]|legendad[oa]|pt[- ]?br|(?:filme\s+)?completo|oficial)\b/gi;
const separators = /^[\s:|_.–—-]+|[\s:|_.–—-]+$/g;

function cleanTitle(value: string) {
  return value.replace(/[\[【][^\]】]*[\]】]/g, bracket =>
    bracket.replace(/[\[\]【】]/g, "").replace(styleWords, "").trim() ? bracket : "")
    .replace(/(?:\s*[|–—-]\s*|\s+)(?:(?:em\s+)?(?:4k|2160p|1080p|720p|full\s*hd|hd|dublad[oa]|legendad[oa]|pt[- ]?br|(?:filme\s+)?completo|oficial)\b[\s|,–—-]*)+$/gi, "")
    .replace(/\s+/g, " ").replace(separators, "").trim();
}

function filename(url: string) {
  const leaf = new URL(url).pathname.split("/").pop() ?? "";
  let decoded = leaf;
  try { decoded = decodeURIComponent(leaf); } catch {}
  return decoded.replace(/\.(?:mp4|webm|mkv|m3u8)$/i, "").replace(/_/g, " ").slice(0, 250);
}

export function draftFromSource(url: string, metadata?: Partial<Pick<ImportDraft, "original" | "description" | "image" |
  "durationMinutes" | "notice" | "blocked">>): ImportDraft {
  const source = videoSource(url);
  const label = metadata?.original?.trim() || (source.stream ? filename(source.stream) : "");
  const marker = markers.map(pattern => pattern.exec(label)).find(Boolean);
  const simple = marker ? null : episodeMarker.exec(label);
  const match = marker ?? simple;
  const seriesTitle = match ? cleanTitle(label.slice(0, match.index).replace(/\b(?:temporada|season)\s*\d{1,3}\s*[-–—:|]?\s*$/i, "")) : "";
  const episode = Number(marker?.[2] ?? simple?.[1] ?? 0);
  const season = Number(marker?.[1] ?? /\b(?:temporada|season)\s*(\d{1,3})\b/i.exec(label)?.[1] ?? 1);
  const dorama = /\b(?:dorama|k-drama|kdrama|c-drama|j-drama)\b/i.test(label);
  const anime = /\banime\b/i.test(label);
  const series = seriesTitle.replace(/^\s*[\[(]?(?:anime|dorama|k-?drama)[\])]?(?:\s*[|:–—-]\s*|\s+)/i, "")
    .replace(/\s*[\[(](?:anime|dorama|k-?drama)[\])]\s*$/i, "");
  const title = match ? cleanTitle(label.slice(match.index + match[0].length)) : cleanTitle(label);
  return {
    url: source.sourcePage ?? url,
    original: label,
    title: (title || (episode ? "Episódio " + episode : "")).slice(0, 250),
    kind: anime ? "Anime" : match || dorama ? "Série" : "Filme",
    seriesTitle: series,
    season: season || 1, episode,
    genre: dorama ? "Dorama" : anime ? "Animação" : "",
    description: metadata?.description ?? "",
    image: metadata?.image || (source.youtubeId ? "https://i.ytimg.com/vi/" + source.youtubeId + "/hqdefault.jpg" : ""),
    durationMinutes: metadata?.durationMinutes,
    notice: metadata?.notice,
    blocked: metadata?.blocked,
  };
}

export function alignImportGroups(drafts: ImportDraft[]) {
  const kinds = new Map<string, Set<string>>();
  for (const draft of drafts) {
    if (draft.blocked || draft.kind === "Filme" || !draft.seriesTitle) continue;
    const name = seriesName(draft.seriesTitle);
    if (!kinds.has(name)) kinds.set(name, new Set());
    if (draft.kind === "Anime") kinds.get(name)!.add("Anime");
    if (draft.genre === "Dorama") kinds.get(name)!.add("Dorama");
  }
  return drafts.map(draft => {
    if (draft.kind === "Filme" || !draft.seriesTitle) return draft;
    const hints = kinds.get(seriesName(draft.seriesTitle));
    if (hints?.size !== 1) return draft;
    return hints.has("Anime") ? { ...draft, kind: "Anime" as const, genre: draft.genre || "Animação" }
      : { ...draft, kind: "Série" as const, genre: "Dorama" };
  });
}

function episodePrefix(title: string) {
  const label = title.trim().replace(/^[\p{P}\p{S}\s]+/u, "");
  const match = /^([^:|–—]+?)\s*(?:[:|–—]|\p{Extended_Pictographic}\uFE0F?|\s-\s)\s*(.+)$/u.exec(label);
  if (!match) return;
  const name = match[1].trim();
  const subtitle = cleanTitle(match[2].replace(/\s*\p{Extended_Pictographic}+[\s\uFE0F]*filmes?\b.*$/iu, ""));
  if (name.length < 3 || name.length > 80 || !subtitle ||
      /^(?:(?:filmes?|series|animes?|doramas?|episodios?|temporada)\b|(?:hd|full hd|1080p|dublado|legendado|estreia|lancamento)\b)/i.test(seriesName(name))) return;
  return { name, subtitle };
}

function playlistSeriesTag(title: string, expected: string) {
  if (!expected) return;
  const tags = /\p{Extended_Pictographic}\uFE0F?\s*([^|:–—\p{Extended_Pictographic}]{3,80})\s*\p{Extended_Pictographic}\uFE0F?/gu;
  for (const match of title.matchAll(tags)) {
    const name = match[1].trim();
    if (seriesName(name) !== expected) continue;
    const subtitle = cleanTitle(title.slice(0, match.index).split("|")[0]);
    if (subtitle) return { name, subtitle };
  }
}

export function inferPlaylistEpisodes(drafts: ImportDraft[], positions: ReadonlyMap<string, number>, playlistTitle = "") {
  const prefixByUrl = new Map<string, NonNullable<ReturnType<typeof episodePrefix>>>();
  const counts = new Map<string, Set<string>>();
  const nameOfPlaylist = playlistTitle.replace(/\s*[-–—:|]?\s*\b(?:temporada|season)\s*\d{1,3}\s*$/i, "");
  const expected = seriesName(episodePrefix(nameOfPlaylist)?.name ?? nameOfPlaylist);
  const playlistSeason = Number(/\b(?:temporada|season)\s*(\d{1,3})\b/i.exec(playlistTitle)?.[1] ?? 1) || 1;
  for (const draft of drafts) {
    if (draft.blocked) continue;
    const prefix = playlistSeriesTag(draft.original, expected) ??
      episodePrefix(draft.original) ?? episodePrefix(draft.title);
    if (!prefix) continue;
    prefixByUrl.set(draft.url, prefix);
    const key = seriesName(prefix.name);
    const subtitles = counts.get(key) ?? new Set();
    subtitles.add(seriesName(prefix.subtitle));
    counts.set(key, subtitles);
  }

  const used = new Set<string>();
  const episodeSlot = (name: string, season: number, episode: number) => JSON.stringify([seriesName(name), season, episode]);
  for (const draft of drafts) {
    if (draft.blocked || !draft.episode || !draft.seriesTitle) continue;
    used.add(episodeSlot(draft.seriesTitle, draft.season, draft.episode));
  }
  return drafts.map(draft => {
    if (draft.blocked || draft.episode) return draft;
    const prefix = prefixByUrl.get(draft.url);
    const prefixKey = prefix ? seriesName(prefix.name) : "";
    const confirmed = prefix && (expected === prefixKey || (counts.get(prefixKey)?.size ?? 0) >= 2);
    const name = confirmed ? prefix.name : draft.kind !== "Filme" ? draft.seriesTitle : "";
    if (!name) return draft;
    const position = positions.get(draft.url);
    if (position === undefined) return draft;
    const season = draft.season > 1 ? draft.season : expected === seriesName(name) ? playlistSeason : draft.season;
    const episode = position + 1;
    const slot = episodeSlot(name, season, episode);
    const conflict = used.has(slot);
    used.add(slot);
    return {
      ...draft, title: confirmed ? prefix.subtitle : draft.title, kind: draft.kind === "Filme" ? "Série" as const : draft.kind,
      seriesTitle: name, season, episode: conflict ? 0 : episode,
      notice: conflict ? "A posição na playlist coincide com outro episódio. Revise o número."
        : [draft.notice, "Episódio sugerido pela ordem da playlist."].filter(Boolean).join(" "),
    };
  });
}

export function canReclassifyImport(draft: ImportDraft, existing?: Item) {
  return !draft.blocked && existing?.kind === "Filme" && !existing.seriesId &&
    draft.kind !== "Filme" && !!draft.seriesTitle.trim() && Number.isInteger(draft.episode) && draft.episode > 0 &&
    Number.isInteger(draft.season) && draft.season > 0;
}

export function importedEntries(drafts: ImportDraft[], existing: Item[], license: string, newId: () => string) {
  const ids = new Map<string, string>();
  const published = new Map(existing.map(item => [sourceKey(item), item]));
  const sources = new Set<string | undefined>();
  const episodeKey = (seriesId: string, season: number, episode: number) => JSON.stringify([seriesId, season, episode]);
  const episodes = new Set<string>();
  const groupKey = (kind: ImportKind, title: string) => JSON.stringify([kind, seriesName(title)]);
  // Existing series keep their IDs and existing episode numbers.
  for (const item of existing) {
    if (!item.seriesId || !item.seriesTitle || item.kind === "Canal") continue;
    ids.set(groupKey(item.kind, item.seriesTitle), item.seriesId);
    episodes.add(episodeKey(item.seriesId, item.season ?? 1, item.episode ?? 1));
  }
  const entries: Item[] = [];
  const updates: Item[] = [];
  let duplicates = 0;
  for (const draft of drafts) {
    if (draft.blocked) throw new Error("Desmarque os vídeos indisponíveis para incorporar.");
    const source = videoSource(draft.url);
    const key = sourceKey(source);
    const current = published.get(key);
    const musicalRefresh = !!current && draft.genre === "Musical" && current.kind === "Série" &&
      !!current.seriesId && seriesName(current.seriesTitle || "") === seriesName(draft.seriesTitle);
    if (sources.has(key) || (current && !canReclassifyImport(draft, current) && !musicalRefresh)) { duplicates++; continue; }
    const title = draft.title.trim();
    const seriesTitle = draft.seriesTitle.trim();
    const image = httpsUrl(draft.image);
    if (!current && (!title || !image)) throw new Error("Revise o título e a capa HTTPS de cada item selecionado.");
    if (!current && !license.trim()) throw new Error("Informe a licença ou autorização para os novos títulos.");
    const episodic = draft.kind !== "Filme";
    if(episodic&&!validEpisodeCues(draft))throw Error("Marcações de episódio inválidas.");
    if (episodic && (!seriesTitle || !Number.isInteger(draft.season) || draft.season < 1 ||
      !Number.isInteger(draft.episode) || draft.episode < 1)) {
      throw new Error("Informe a série, a temporada e o episódio de cada item selecionado.");
    }
    let coordinates = {};
    if (episodic) {
      const group = groupKey(draft.kind, seriesTitle);
      const seriesId = ids.get(group) ?? "shared-series-" + newId();
      const slot = episodeKey(seriesId, draft.season, draft.episode);
      const sameExistingEpisode = current?.seriesId === seriesId &&
        (current.season ?? 1) === draft.season && (current.episode ?? 1) === draft.episode;
      if (episodes.has(slot) && !sameExistingEpisode) throw new Error(seriesTitle + " já tem um episódio com esse número na temporada.");
      ids.set(group, seriesId);
      if (!episodes.has(slot)) episodes.add(slot);
      coordinates = { seriesId, seriesTitle, season: draft.season, episode: draft.episode };
    }
    sources.add(key);
    if (current) {
      updates.push({ ...current, ...coordinates, kind: draft.kind, genre: draft.genre.trim() || current.genre });
      continue;
    }
    entries.push({
      ...source, ...coordinates, ...(episodic?{...(draft.intro?{intro:draft.intro}:{}),...(draft.creditsStart!==undefined?{creditsStart:draft.creditsStart}:{})}:{}), id: "shared-" + newId(), title, kind: draft.kind, image: image!,
      genre: draft.genre.trim() || "Outros", description: draft.description.trim() || "Sinopse não disponível.",
      durationMinutes: draft.durationMinutes, year: draft.year, metadataSources:draft.metadataSources, trailerId: draft.trailerId, license: license.trim(),
    });
  }
  return { entries, updates, duplicates };
}
