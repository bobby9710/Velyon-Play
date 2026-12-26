import type {Item} from "./catalog.ts";
export type SearchKind="Todos"|Item["kind"];
export type SearchMeta=Pick<Item,"id"|"kind"|"title"|"genre"|"description"|"seriesTitle"|"seriesId"|"alternateTitles"|"year"|"season"|"episode">;
export type SearchHit<T extends SearchMeta>={item:T;score:number;episode:boolean;position:number};
export type SearchPage={search:1;revision:number;items:Item[];total:number;nextCursor:string|null};

export const normalizeSearch=(value:string)=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
const aliases:Record<string,string[]> = {
  animacao:["desenho","desenhos","animacoes","cartoon"], comedia:["humor","comedias"],
  suspense:["thriller"], dorama:["doramas","kdrama","drama coreano"], terror:["horror"],
  anime:["animes"], musical:["musicais","musica","musicas"], acao:["action"], romance:["romances"],
  curta:["curtas","curtametragem"], documentario:["documentarios","documentary"]
};
const variants=new Map<string,string[]>();
for(const [key,values] of Object.entries(aliases)){
  const group=[key,...values];
  for(const term of group)variants.set(term,group);
}
export function searchWords(query:string){
  return normalizeSearch(query.slice(0,120)).replace(/\b(?:sci fi|science fiction)\b/g,"ficcao cientifica")
    .split(/\s+/).filter(Boolean).slice(0,12);
}
function closeWord(left:string,right:string){
  // Bounded edit distance; never fuzzy-match numerals, short words or descriptions.
  if(left.length<4||right.length<4||/\d/.test(left+right))return false;
  const max=left.length>=8?2:1;
  if(Math.abs(left.length-right.length)>max)return false;
  if(left.length===right.length){
    for(let i=0;i<left.length-1;i++)if(left[i]===right[i+1]&&left[i+1]===right[i]&&
      left.slice(0,i)===right.slice(0,i)&&left.slice(i+2)===right.slice(i+2))return true;
  }
  let previous=Array.from({length:right.length+1},(_,i)=>i);
  for(let i=1;i<=left.length;i++){
    const current=[i];let min=i;
    for(let j=1;j<=right.length;j++){
      current[j]=Math.min(previous[j]+1,current[j-1]+1,previous[j-1]+(left[i-1]===right[j-1]?0:1));min=Math.min(min,current[j]);
    }
    if(min>max)return false;
    previous=current;
  }
  return previous[right.length]<=max;
}
const code=(i:SearchMeta)=>i.season&&i.episode?"s"+String(i.season).padStart(2,"0")+"e"+String(i.episode).padStart(2,"0"):"";
export const workKey=(i:SearchMeta)=>i.seriesId?i.kind+":"+i.seriesId:i.id;
export function compileSearch(query:string,kind:SearchKind="Todos",fuzzy=true){
  const words=searchWords(query), phrase=words.join(" ");
  return <T extends SearchMeta>(item:T,position=0):SearchHit<T>|null=>{
    if(kind!=="Todos"&&item.kind!==kind)return null;
    const primary=normalizeSearch(item.seriesTitle||item.title), individual=normalizeSearch(item.title+" "+code(item));
    const alternate=(item.alternateTitles??[]).map(normalizeSearch).join(" "), names=primary+" "+individual+" "+alternate;
    const genre=normalizeSearch(item.genre+" "+item.kind), year=String(item.year??"");
    const description=normalizeSearch(item.description??"");
    const nameTokens=(names+" "+genre).split(" ").filter(Boolean);
    let score=0;
    for(const word of words){
      if(primary.includes(word))score+=40;
      else if(individual.includes(word)||alternate.includes(word))score+=32;
      else if(year===word)score+=26;
      else if(genre.includes(word))score+=20;
      else if(description.includes(word))score+=5;
      else if(fuzzy&&variants.get(word)?.some(s=>genre.includes(s)||names.includes(s)))score+=15;
      else if(fuzzy&&nameTokens.some(token=>closeWord(word,token)))score+=9;
      else return null;
    }
    if(phrase&&primary===phrase)score+=100;
    else if(phrase&&primary.startsWith(phrase))score+=35;
    const titleMatch=words.every(w=>primary.includes(w)||alternate.includes(w)||fuzzy&&primary.split(" ").some(t=>closeWord(w,t)));
    const episode=!!item.seriesId&&!!words.length&&!titleMatch&&words.some(w=>individual.includes(w)&&!primary.includes(w));
    return {item,score,episode,position};
  };
}
export function orderSearchHits<T extends SearchMeta>(hits:SearchHit<T>[]){
  const grouped=new Map<string,SearchHit<T>>();
  for(const hit of hits){
    const key=hit.episode?hit.item.id:workKey(hit.item);
    const previous=grouped.get(key);
    if(!previous||hit.score>previous.score||hit.score===previous.score&&
      ((hit.item.season??1)<(previous.item.season??1)||
       (hit.item.season??1)===(previous.item.season??1)&&(hit.item.episode??1)<(previous.item.episode??1)))grouped.set(key,hit);
  }
  return [...grouped.values()].sort((a,b)=>b.score-a.score||a.position-b.position);
}
export function rankSearch<T extends SearchMeta>(items:T[],query:string,kind:SearchKind="Todos",fuzzy=true){
  const score=compileSearch(query,kind,fuzzy);
  return orderSearchHits(items.flatMap((item,position)=>{const hit=score(item,position);return hit?[hit]:[]}));
}
