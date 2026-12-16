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
export function useTrending(genre:string,query:string,fresh=false,enabled=true) {
  const [tracks,setTracks]=useState<Item[]>([]);
  const [status,setStatus]=useState("");
  const [retry,setRetry]=useState(0);
  const term=fresh?(genre==="Em alta"?"lançamento musical Brasil":genre+" lançamento oficial"):query.trim() || (genre==="Em alta" ? "" : genre+" músicas Brasil");
  useEffect(()=>{
    const controller=new AbortController();
    setTracks([]);
    if(!enabled){setStatus("");return;}
    if(term && term.length<2){setStatus("Digite pelo menos dois caracteres.");return;}
    setStatus("Buscando músicas…");
    const timer=setTimeout(async()=>{
      try {
        const response=await apiFetch("/api/music?q="+encodeURIComponent(term)+(fresh?"&fresh=1":""),{signal:controller.signal});
        const data=await response.json();
        if(controller.signal.aborted)return;
        if(!response.ok){setStatus(data.error || "Busca indisponível.");return;}
        setTracks(data.tracks.map(asItem));
        setStatus(data.tracks.length ? "" : "Nenhum videoclipe encontrado.");
      } catch {if(!controller.signal.aborted)setStatus("Não foi possível acessar o YouTube.");}
    },query.trim()?850:fresh?650:0);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[term,retry,enabled]);
  return {tracks,loading:status==="Buscando músicas…",error:status==="Buscando músicas…"?null:status||null,retry:()=>setRetry(n=>n+1)};
}
