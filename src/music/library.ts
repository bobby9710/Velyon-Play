import {independent,audioUrl} from "./independent";
import {activeProfile,profileKey} from "../profiles";
import {currentAccount} from "../account";
import type {Item} from "../catalog";
import {apiFetch} from "../apiBase";

type Song={id:string;title:string;artist:string;image?:string;credit?:string;license?:string};
type Change=Song & {op:"play"|"save"|"remove"|"import"|"history";time?:number;plays?:number};
type Entry={item:Item;time:number;plays:number};
const key=()=>profileKey("velyon-music-library");
const historyKey=()=>profileKey("velyon-music-plays");
const pending=()=>profileKey("velyon-music-pending");
function read<T>(name:string):T[]{
  try {const data=JSON.parse(localStorage.getItem(name)||"[]");return Array.isArray(data)?data:[]}
  catch{return []}
}
export const favorites=()=>read<Item>(key());
export const recentMusic=()=>read<Entry>(historyKey()).filter(r=>r.time>Date.now()-28*86400000);
const song=(item:Item):Song=>({id:item.id,title:item.title,...(independent(item.id)?{image:item.image,credit:item.sourcePage,license:item.license}:{}),artist:independent(item.id)||item.id.startsWith("music-")?item.description:""});
function restore(s:Song):Item{
  if(independent(s.id))return {id:s.id,title:s.title,description:s.artist,kind:"Filme",genre:"Música",image:s.image||"/favicon.svg",sourcePage:s.credit,license:s.license,stream:audioUrl(s.id)};
  const youtubeId=s.id.startsWith("music-")?s.id.slice(6):undefined;
  return {id:s.id,title:s.title,description:s.artist,genre:"Música",kind:"Filme",youtubeId,
    image:youtubeId?"https://i.ytimg.com/vi/"+youtubeId+"/mqdefault.jpg":""};
}
const changed=(error="")=>window.dispatchEvent(new CustomEvent("music-plays",{detail:error}));
function queue(change?:Change){
  if(!currentAccount())return;
  const changes=read<Change>(pending());
  const marker=key()+"-migrated";
  if(!localStorage.getItem(marker)){
    for(const item of favorites())changes.push({...song(item),op:"import"});
    for(const r of recentMusic())changes.push({...song(r.item),op:"history",time:r.time,plays:r.plays});
  }
  if(change)changes.push(change);
  localStorage.setItem(pending(),JSON.stringify(changes));
  localStorage.setItem(marker,"1");
}
let working=false;
export async function syncMusic(){
  if(!currentAccount()||working)return;
  const owner=key();
  working=true;
  try{
    queue();
    do {
      const changes=read<Change>(pending()).slice(0,100);
      const response=await apiFetch("/api/music-library?profile="+encodeURIComponent(activeProfile().id),{
        cache:"no-store",signal:AbortSignal.timeout(12000),
        ...(changes.length?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({changes})}:{})
      });
      if(!response.ok)throw Error();
      const data=await response.json();
      if(key()!==owner)return;
      const rest=read<Change>(pending()).slice(changes.length);
      if(!rest.length){
        localStorage.setItem(key(),JSON.stringify(data.favorites.map(restore)));
        localStorage.setItem(historyKey(),JSON.stringify(data.recent.map((r:Entry & {song:Song})=>({time:r.time,plays:r.plays,item:restore(r.song)}))));
      }
      localStorage.setItem(pending(),JSON.stringify(rest));
      if(!rest.length)break;
    }while(true);
    changed();
  }catch{changed("Sincronização pendente. Tente novamente quando estiver conectado.")}
  finally{working=false}
}
export function updateMusic(item:Item,op:"save"|"remove"|"play"){
  try {
    const time=Date.now();
    queue({...song(item),op,time});
    if(op==="play"){
      const rows=recentMusic();
      const plays=(rows.find(r=>r.item.id===item.id)?.plays||0)+1;
      localStorage.setItem(historyKey(),JSON.stringify([{item,plays,time},...rows.filter(r=>r.item.id!==item.id)].slice(0,60)));
    }else{
      const list=favorites().filter(i=>i.id!==item.id);
      if(op==="save")list.unshift(item);
      localStorage.setItem(key(),JSON.stringify(list));
    }
    changed();
    void syncMusic();
  }catch{changed("Não foi possível salvar neste dispositivo.")}
}
