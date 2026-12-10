import type {Item} from "./catalog";
import {httpsUrl} from "./catalogValidation";
export const IPTV_BR="https://iptv-org.github.io/iptv/countries/br.m3u";
export function parseIPTV(text:string):Item[]{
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
 const old=channels.get(id);if(old){if(old.stream!==url.href&&!old.sources?.includes(url.href))old.sources=[...(old.sources||[]),url.href];continue}
 const logo=attr("tvg-logo");channels.set(id,{id,title:channelTitle,kind:"Canal",genre:attr("group-title")||"TV brasileira",description:"Transmissão externa indexada pelo IPTV-org. Disponibilidade e direitos dependem da emissora.",image:httpsUrl(logo)||import.meta.env.BASE_URL+"favicon.svg",stream:url.href,sourcePage:IPTV_BR,epgId:attr("tvg-id")||undefined});
 if(channels.size>=2000)break;
 }return [...channels.values()];
}
export async function fetchIPTV(signal:AbortSignal){const r=await fetch(IPTV_BR,{signal,cache:"no-store"});if(!r.ok)throw Error("HTTP "+r.status);const raw=await r.text();if(raw.length>5000000)throw Error("Lista muito grande");const list=parseIPTV(raw);if(!list.length)throw Error("Lista sem canais HTTPS");try{localStorage.setItem("velyon-iptv-br-cache",raw)}catch{}return list}

export function cachedIPTV():Item[]{try{return parseIPTV(localStorage.getItem("velyon-iptv-br-cache")||"")}catch{return []}}
