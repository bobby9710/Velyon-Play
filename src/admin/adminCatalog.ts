import type {Item} from "../catalog.ts";
import {normalizeSearch,workKey} from "../discoverySearch.ts";
import {cleanSynopsis} from "../catalogSynopsis.ts";
import {isShort} from "../homeShelves.ts";

export const issueLabels={
  year:"Ano não informado", audio:"Áudio não informado", duration:"Duração não informada",
  synopsis:"Sinopse ausente ou genérica", promotion:"Possível divulgação na sinopse",
  artwork:"Capa padrão ou miniatura", duplicate:"Possível duplicidade de filme",
  source:"Fonte repetida", gap:"Intervalo de episódios",
} as const;
export type Issue=keyof typeof issueLabels;
export type AuditRow={item:Item;issues:Issue[]};
export function auditCatalog(items:readonly Item[]){
  const rows:AuditRow[]=[],films=new Map<string,AuditRow[]>(),sources=new Map<string,AuditRow[]>(),series=new Map<string,AuditRow[]>();
  const counts=Object.fromEntries(Object.keys(issueLabels).map(k=>[k,0])) as Record<Issue,number>;
  const kinds={Filme:0,Curta:0,Série:0,Anime:0,Canal:0}, works=new Set<string>();
  const bySource:Record<string,number>={};
  function flag(row:AuditRow,issue:Issue){if(!row.issues.includes(issue)){row.issues.push(issue);counts[issue]++;}}
  function append(map:Map<string,AuditRow[]>,key:string,row:AuditRow){const list=map.get(key);if(list)list.push(row);else map.set(key,[row]);}
  for(const item of items){
    const row:AuditRow={item,issues:[]};rows.push(row);
    const kind=isShort(item)?"Curta":item.kind;kinds[kind]++;works.add(workKey(item));
    const source=item.driveId?(item.driveId.startsWith("tb-")?"TeraBox":"Google Drive"):item.youtubeId?"YouTube":/\.m3u8(?:[?#]|$)/i.test(item.stream||"")?"HLS":"Link direto";
    bySource[source]=(bySource[source]??0)+1;
    if(!item.year)flag(row,"year");
    if(!item.audioLanguages?.length)flag(row,"audio");
    if(!item.durationMinutes)flag(row,"duration");
    const synopsis=normalizeSearch(item.description||"");
    if(!synopsis||/^(sem sinopse|sinopse indisponivel|sem descricao|arquivo da sua pasta|video publicado|video do youtube)/.test(synopsis))flag(row,"synopsis");
    else if(/https?:\/\/|www\.|inscreva[- ]se|se inscreva|deixe (?:seu|o) like|redes sociais/i.test(item.description)&&cleanSynopsis(item.description)!==item.description)flag(row,"promotion");
    if(!item.image||/(?:favicon|placeholder|no[-_]?poster|default\.jpg|\/ytimg\.com\/vi\/|img\.youtube\.com\/vi\/)/i.test(item.image))flag(row,"artwork");
    if(item.kind==="Filme"&&normalizeSearch(item.title))append(films,JSON.stringify([normalizeSearch(item.title),item.year??null]),row);
    const sourceKey=item.driveId?"drive:"+item.driveId:item.youtubeId?"youtube:"+item.youtubeId:item.stream?"stream:"+item.stream:null;
    if(sourceKey)append(sources,sourceKey,row);
    if(item.seriesId&&item.season&&item.episode)append(series,JSON.stringify([item.kind,item.seriesId,item.season]),row);
  }
  for(const group of films.values())if(group.length>1)group.forEach(row=>flag(row,"duplicate"));
  for(const group of sources.values())if(group.length>1)group.forEach(row=>flag(row,"source"));
  for(const group of series.values()){
    group.sort((a,b)=>(a.item.episode??0)-(b.item.episode??0));
    for(let i=1;i<group.length;i++)if(group[i].item.episode!-group[i-1].item.episode!>1){flag(group[i-1],"gap");flag(group[i],"gap");}
  }
  return {rows,counts,kinds,bySource,works:works.size,review:rows.filter(r=>r.issues.length).length};
}
export const maxBatch=100;
export type BatchPatch={genre?:string;year?:number;audio?:string;subtitlesPt?:boolean};
const audioCodes=new Set(["pt-BR","en","ja","ko","es","zh","fr"]);
export function buildBatch(items:readonly Item[],ids:readonly string[],patch:BatchPatch){
  if(!ids.length||ids.length>maxBatch||new Set(ids).size!==ids.length)throw Error("Selecione de 1 a 100 vídeos diferentes.");
  const selected=new Set(ids),keys=Object.keys(patch);
  if(!keys.length||keys.some(k=>!["genre","year","audio","subtitlesPt"].includes(k)))throw Error("Escolha as alterações.");
  if(patch.genre!==undefined&&(!patch.genre.trim()||patch.genre.length>80))throw Error("Gênero inválido.");
  if(patch.year!==undefined&&(!Number.isInteger(patch.year)||patch.year<1888||patch.year>2100))throw Error("Ano inválido.");
  if(patch.audio!==undefined&&!audioCodes.has(patch.audio))throw Error("Áudio inválido.");
  if(patch.subtitlesPt!==undefined&&typeof patch.subtitlesPt!=="boolean")throw Error("Legenda inválida.");
  const changes:{before:Item;after:Item}[]=[];
  let found=0;
  const next=items.map(item=>{
    if(!selected.has(item.id))return item;
    if(!item.id.startsWith("shared-")||item.driveId||item.kind==="Canal"||item.genre==="Shorts")throw Error("A edição em lote é restrita a vídeos do catálogo compartilhado, exceto Shorts.");
    found++;
    const after={...item};
    if(patch.genre!==undefined){if(patch.genre.trim().toLowerCase()==="shorts")throw Error("Use a administração de Shorts.");after.genre=patch.genre.trim();}
    if(patch.year!==undefined)after.year=patch.year;
    if(patch.audio!==undefined&&!item.audioLanguages?.includes(patch.audio))after.audioLanguages=[...(item.audioLanguages??[]),patch.audio];
    if(patch.subtitlesPt===true&&!item.subtitleLanguages?.includes("pt-BR"))after.subtitleLanguages=[...(item.subtitleLanguages??[]),"pt-BR"];
    if(patch.subtitlesPt===false&&item.subtitleLanguages?.includes("pt-BR"))after.subtitleLanguages=item.subtitleLanguages.filter(l=>l!=="pt-BR");
    if(JSON.stringify(after)!==JSON.stringify(item)){changes.push({before:item,after});return after;}
    return item;
  });
  if(found!==ids.length)throw Error("A seleção ficou desatualizada. Atualize a lista.");
  return {next,changes};
}
