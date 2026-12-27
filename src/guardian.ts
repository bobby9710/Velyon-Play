import type { Item } from "./catalog.ts";
import type { SharedCatalog } from "./sharedCatalog.ts";
import { httpsUrl } from "./catalogValidation.ts";
import { parseSharedCatalog } from "./sharedCatalog.ts";

export type HealthState = "ok" | "attention" | "unavailable" | "unknown";
export type Check = { name: string; state: HealthState; detail: string; ms: number };
export type LinkCheck = { id: string; state: HealthState; detail: string };
export const probeLimit = 8;
export const youtubeIdPattern = /^[A-Za-z0-9_-]{11}$/;
export function validateProbeIds(value: unknown): string[] {
  if (!Array.isArray(value) || !value.length || value.length > probeLimit ||
      value.some(id => typeof id !== "string" || !youtubeIdPattern.test(id)) ||
      new Set(value).size !== value.length) throw Error("Selecione até oito vídeos diferentes.");
  return value;
}
export function inspectCatalog(catalog: SharedCatalog) {
  const ids = new Set<string>(), sources = new Map<string, number>(), episodes = new Set<string>();
  let repeatedIds=0, repeatedSources=0, repeatedEpisodes=0, invalidLinks=0, kids=0;
  for (const item of catalog.items) {
    if (ids.has(item.id)) repeatedIds++; ids.add(item.id);
    const source = item.youtubeId ? "yt:"+item.youtubeId : item.stream;
    if (source) {
      if (sources.has(source)) repeatedSources++;
      sources.set(source,(sources.get(source)??0)+1);
    }
    if (item.seriesId) {
      const key=JSON.stringify([item.kind,item.seriesId,item.season,item.episode]);
      if(episodes.has(key)) repeatedEpisodes++; episodes.add(key);
    }
    if ((!item.youtubeId || !youtubeIdPattern.test(item.youtubeId)) && !httpsUrl(item.stream) ||
      !httpsUrl(item.sourcePage)) invalidLinks++;
    if (item.kidsApproved) kids++;
  }
  const missingFeatured=(catalog.featuredIds??[]).filter(id=>!ids.has(id)).length;
  let valid=true;
  try { parseSharedCatalog(catalog); } catch { valid=false; }
  return { revision:catalog.revision,total:catalog.items.length,kids,repeatedIds,repeatedSources,repeatedEpisodes,
    invalidLinks,missingFeatured,valid,attention:!valid||repeatedIds>0||repeatedEpisodes>0||invalidLinks>0||missingFeatured>0||repeatedSources>0 };
}
export function playbackAlerts(rows: readonly {source?:string;platform?:string;starts:number;failures:number;stalls:number}[]) {
  return rows.filter(row => row.failures>0 || row.stalls>0)
    .map(row=>({source:row.source||"Fonte desconhecida",platform:row.platform,starts:row.starts,failures:row.failures,stalls:row.stalls,
      state:(row.failures>=3||row.stalls>=5)?"unavailable" as const:"attention" as const}))
    .sort((a,b)=>b.failures-a.failures||b.stalls-a.stalls).slice(0,20);
}
export function youtubeCandidates(items: readonly Item[]) {
  const seen=new Set<string>();
  return items.filter(item=>{
    if(!item.youtubeId||!youtubeIdPattern.test(item.youtubeId)||seen.has(item.youtubeId))return false;
    seen.add(item.youtubeId);return true;
  });
}
export function validateManifest(data: any, expected: string) {
  if (!data || typeof data.version!=="string" || !Array.isArray(data.files) ||
      !data.files.some((f:any)=>f?.path==="index.html") || !data.files.some((f:any)=>/^assets\/index-.*\.js$/.test(f?.path??""))) throw Error("Manifesto inválido");
  return data.version===expected;
}
export function validateCatalogPage(data: any) {
  if(data?.format===2) {
    if(!data.settings||!(data.nextCursor===null||typeof data.nextCursor==="string")) throw Error("Página inválida");
    parseSharedCatalog({...data.settings,version:1,revision:data.revision,items:data.items});
  } else parseSharedCatalog(data);
  return data.revision as number;
}
