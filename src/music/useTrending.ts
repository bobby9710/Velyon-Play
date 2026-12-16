import {useEffect,useState} from "react";
import {apiFetch} from "../apiBase";
import type {Item} from "../catalog";
const decode = (s:string) => s.replace(/&(?:amp|quot|#39|lt|gt);/g, x =>
  ({"&amp;":"&","&quot;":'"',"&#39;":"'","&lt;":"<","&gt;":">"} as Record<string,string>)[x]);
type Track = {id:string;title:string;artist:string};
function asItem(v:Track):Item {
  return {id:"music-"+v.id,kind:"Filme",genre:"Música",title:decode(v.title),description:decode(v.artist),
    youtubeId:v.id,image:"https://i.ytimg.com/vi/"+v.id+"/mqdefault.jpg"};
}
type Result={key:string;tracks:Item[];error:string|null};
const shelves=new Map<string,{expires:number;tracks:Item[]}>();

export function useTrending(genre:string,query:string,fresh=false,enabled=true) {
  const [result,setResult]=useState<Result|null>(null);
  const [retry,setRetry]=useState(0);
  const term=fresh?(genre==="Em alta"?"lançamento musical Brasil":genre+" lançamento oficial"):query.trim() || (genre==="Em alta" ? "" : genre+" músicas Brasil");
  const url="/api/music?q="+encodeURIComponent(term)+(fresh?"&fresh=1":"");
  const search=!!query.trim();
  const key=url+":"+retry+":"+search;
  const cached=search?undefined:shelves.get(url);
  useEffect(()=>{
    if(!enabled || (!search && (shelves.get(url)?.expires??0)>Date.now()))return;
    const controller=new AbortController();
    let active=true;
    const timer=setTimeout(async()=>{
      const deadline=setTimeout(()=>controller.abort(),12000);
      try {
        const response=await apiFetch(url,{signal:controller.signal});
        const data=await response.json();
        if(!active)return;
        if(!response.ok){setResult({key,tracks:[],error:data.error||"Busca indisponível."});return}
        const tracks:Item[]=data.tracks.map(asItem);
        if(!search && tracks.length)shelves.set(url,{tracks,expires:Date.now()+300000});
        setResult({key,tracks,error:tracks.length?null:"Nenhum videoclipe encontrado."});
      }catch{
        if(active)setResult({key,tracks:[],error:"Não foi possível acessar o YouTube."});
      }finally{clearTimeout(deadline)}
    },search?500:0);
    return ()=>{active=false;controller.abort();clearTimeout(timer)};
  },[key,url,enabled,search]);
  const current=result?.key===key?result:null;
  return {tracks:enabled?(current?.tracks??cached?.tracks??[]):[],loading:enabled&&!current&&!cached,
    error:enabled?(current?.error??null):null,retry:()=>setRetry(n=>n+1)};
}
