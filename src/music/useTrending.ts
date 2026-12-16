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
export function useTrending(genre:string,query:string) {
  const [tracks,setTracks]=useState<Item[]>([]);
  const [status,setStatus]=useState("");
  const [retry,setRetry]=useState(0);
  const term=query.trim() || (genre==="Em alta" ? "" : genre+" músicas Brasil");
  useEffect(()=>{
    const controller=new AbortController();
    setTracks([]);
    if(term && term.length<3){setStatus("Digite pelo menos três caracteres.");return;}
    setStatus("Buscando músicas…");
    const timer=setTimeout(async()=>{
      try {
        const response=await apiFetch("/api/music?q="+encodeURIComponent(term),{signal:controller.signal});
        const data=await response.json();
        if(controller.signal.aborted)return;
        if(!response.ok){setStatus(data.error || "Busca indisponível.");return;}
        setTracks(data.tracks.map(asItem));
        setStatus(data.tracks.length ? "" : "Nenhum videoclipe encontrado.");
      } catch {if(!controller.signal.aborted)setStatus("Não foi possível acessar o YouTube.");}
    },query.trim()?850:0);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[term,retry]);
  return {tracks,status,retry:()=>setRetry(n=>n+1)};
}
