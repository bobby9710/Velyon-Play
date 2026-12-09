import type {Item} from "./catalog";
export function sourcesFor(item:Item):string[]{return Array.from(new Set([item.stream,...(item.sources||[])].filter((s):s is string=>typeof s==="string"&&s.startsWith("https://"))))}
export function episodesFor(items:Item[],seriesId:string){return items.filter(i=>(i.kind==="Série"||i.kind==="Anime")&&i.seriesId===seriesId).sort((a,b)=>(a.season||0)-(b.season||0)||(a.episode||0)-(b.episode||0))}
