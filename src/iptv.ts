import type {Item} from "./catalog";
import {httpsUrl} from "./catalogValidation.ts";
import {liveIdentity} from "./liveIdentity.ts";
export const IPTV_BR="https://iptv-org.github.io/iptv/countries/br.m3u";
export const IPTV_FULL = "https://raw.githubusercontent.com/iptv-com/iptv/main/lists/brazil.m3u";
export const IPTV_PLAYLISTS = [
  { url: IPTV_BR, label: "IPTV-org", cache: "velyon-iptv-br-cache" },
  { url: IPTV_FULL, label: "Brasil Full", cache: "velyon-iptv-full-cache" },
] as const;

const animeChannelIds = new Set([
  "naruto.us@brazil", "onepiece.us@brazil", "onepiece.us@br", "plutotvanime.us@br", "plutotvanimeacao.us@br",
]);

export function isAnimeBroadcast(item: Item) {
  return item.kind === "Canal" && animeChannelIds.has(item.epgId?.toLowerCase() || "");
}

export function parseIPTV(text:string, sourcePage=IPTV_BR):Item[]{
 if(!text.trimStart().startsWith("#EXTM3U"))throw Error("Lista M3U inválida");
 const channels=new Map<string,Item>();let info="";
 for(const raw of text.split(/\r?\n/)){
 const line=raw.trim();if(line.startsWith("#EXTINF:")){info=line;continue}if(!line||line.startsWith("#"))continue;
 if(!info)continue;const entry=info;info="";
 let url:URL;try{url=new URL(line)}catch{continue}if(url.protocol!=="https:"||url.username||url.password)continue;
 const attr=(key:string)=>entry.match(new RegExp(key+'="([^"]*)"'))?.[1]||"";
 const title=entry.replace(/^#EXTINF:(?:[^",]|"[^"]*")*,/,"").trim();if(!title)continue;
 const identity=attr("tvg-id")||title;
 const channelTitle=title.replace(/\s*\(\d{3,4}p\)(?=\s*(?:\[|$))/i,"").trim();const id="iptv-br-"+encodeURIComponent(identity.toLowerCase());
 const key=liveIdentity(attr("tvg-id"))||id;
 const old=channels.get(key);if(old){if(old.stream!==url.href&&!old.sources?.includes(url.href))old.sources=[...(old.sources||[]),url.href];continue}
 const logo=attr("tvg-logo");channels.set(key,{id,title:channelTitle,kind:"Canal",genre:attr("group-title")||"TV brasileira",description:"Transmissão ao vivo de uma lista externa.",image:httpsUrl(logo)||(import.meta.env?.BASE_URL??"/")+"favicon.svg",stream:url.href,sourcePage,epgId:attr("tvg-id")||undefined});
 if(channels.size>=2000)break;
 }return [...channels.values()];
}
type Playlist = (typeof IPTV_PLAYLISTS)[number];

export async function fetchIPTV(playlist: Playlist, signal: AbortSignal): Promise<Item[]> {
  const response = await fetch(playlist.url, { signal, cache: "no-store" });
  if (!response.ok) throw Error("HTTP " + response.status);
  const raw = await response.text();
  if (raw.length > 5000000) throw Error("Lista muito grande");
  const list = parseIPTV(raw, playlist.url);
  if (!list.length) throw Error("Lista sem canais HTTPS");
  try { localStorage.setItem(playlist.cache, raw); } catch {}
  return list;
}

export function cachedIPTV(playlist: Playlist): Item[] {
  try {
    return parseIPTV(localStorage.getItem(playlist.cache) || "", playlist.url);
  } catch {
    return [];
  }
}
