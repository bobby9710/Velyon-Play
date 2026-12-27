import type { Item } from "./catalog.ts";
import {normalizeSearch,workKey} from "./discoverySearch.ts";
import {detectTopic,suggestedAges} from "./kidsTopics.ts";

export const genreKey=(item:Item)=>normalizeSearch(item.genre);
export const discoveryInterestKey="velyon-discovery-interests";
export function cleanInterests(input:unknown):string[]{
  if(!Array.isArray(input))return [];
  return [...new Set(input.filter((v):v is string=>typeof v==="string"&&v.length<=80).map(normalizeSearch).filter(Boolean))].slice(0,12);
}
export function discover(items: Item[], history: string[], favorites: string[], interests:string[]=[]){
  const videos=items.filter(item=>item.kind!=="Canal"&&!item.demo&&item.genre!=="Shorts");
  const byId=new Map(videos.map(item=>[item.id,item])),known=new Set<string>(),scores=new Map<string,number>();
  const preferred=new Set(cleanInterests(interests));
  for(const key of preferred)scores.set(key,5);
  // Distinct works, not episodes. Explicit preferences and favorites outweigh a
  // single view. No central collection of viewing history or cross-profile data.
  for(const [ids,weight] of [[favorites,4],[history,2]] as const){
    for(const [index,id] of ids.entries()){
      const item=byId.get(id);
      if(!item||known.has(workKey(item)))continue;
      known.add(workKey(item));
      const key=genreKey(item);
      if(key&&key!=="outros")scores.set(key,(scores.get(key)??0)+weight+(index<3?1:0));
    }
  }
  const candidates=uniqueWorks(videos).filter(i=>!known.has(workKey(i)));
  const scored=candidates.filter(i=>scores.has(genreKey(i))).sort((a,b)=>
    (scores.get(genreKey(b))??0)-(scores.get(genreKey(a))??0));
  const recommended=scored.slice(0,20);
  // "Em alta no seu perfil" is explicitly a local affinity/recency heuristic,
  // not a service-wide popularity or audience statistic.
  const trending=[...scored].filter(i=>!!i.addedAt).sort((a,b)=>(b.addedAt??0)-(a.addedAt??0)).slice(0,12);
  const recommendedKeys=new Set(recommended.map(workKey)),genres=new Set<string>();
  const discoveryPool=[...candidates].filter(i=>!recommendedKeys.has(workKey(i))&&genreKey(i)!=="outros")
    .sort((a,b)=>(b.addedAt??0)-(a.addedAt??0));
  const discoveries:Item[]=[];
  for(const item of discoveryPool){
    const key=genreKey(item);
    if(!genres.has(key)){genres.add(key);discoveries.push(item);}
    if(discoveries.length===12)break;
  }
  return {recommended,trending,discoveries};
}
export function relatedWorks(detail:Item,items:Item[]){
  if(detail.kind==="Canal")return [];
  const key=workKey(detail),genre=genreKey(detail);
  const words=new Set(normalizeSearch(detail.seriesTitle||detail.title).split(" ").filter(w=>w.length>=4));
  const candidates=uniqueWorks(items.filter(i=>workKey(i)!==key&&i.kind===detail.kind&&!i.demo&&!i.driveId));
  return candidates.map((item,index)=>{
    const overlap=normalizeSearch(item.seriesTitle||item.title).split(" ").filter(w=>words.has(w)).length;
    const sameGenre=genreKey(item)===genre;
    const score=(sameGenre?12:0)+overlap*3+
      (detail.year&&item.year&&Math.abs(detail.year-item.year)<=4?2:0)+
      (detail.audioLanguages?.some(l=>item.audioLanguages?.includes(l))?1:0);
    return {item,index,score,relevant:sameGenre||overlap>0};
  }).filter(i=>i.relevant).sort((a,b)=>b.score-a.score||a.index-b.index).slice(0,4).map(i=>i.item);
}
// Age is a recommendation signal, not a new approval or an automated rating.
// Call ONLY with items already verified for the active Kids profile.
export function rankKidsDiscovery(approved:Item[],age:number){
  return approved.map((item,index)=>{
    const title=[item.seriesTitle,item.title,item.genre].filter(Boolean).join(" ");
    const topic=detectTopic(title);
    const suitable=topic&&suggestedAges(title,"",topic).includes(age);
    return {item,index,score:suitable?1:0};
  }).sort((a,b)=>b.score-a.score||a.index-b.index).map(v=>v.item);
}

// Preserve shelf order while opening each series at its first episode.
export function uniqueWorks(videos: Item[]) {
  const unique = new Map<string, Item>();
  for (const item of videos) {
    const prev = unique.get(workKey(item));
    if (!prev || (item.season || 1) < (prev.season || 1) ||
      ((item.season || 1) === (prev.season || 1) && (item.episode || 1) < (prev.episode || 1))) {
      unique.set(workKey(item), item);
    }
  }
  return Array.from(unique.values());
}
