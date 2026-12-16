import {useEffect,useState} from "react";
import {apiFetch} from "./apiBase";
import type {Item} from "./catalog";
import "./musicExplore.css";
import {recentMusic} from "./musicHistory";

const genres = ["Em alta","Sertanejo","Pagode","Funk","Gospel","Pop","Rock","Rap","Eletrônica","MPB","Forró"];
const decode = (s:string) => s.replace(/&(?:amp|quot|#39|lt|gt);/g, x =>
  ({"&amp;":"&","&quot;":'"',"&#39;":"'","&lt;":"<","&gt;":">"} as Record<string,string>)[x]);
type Track = {id:string;title:string;artist:string};
function asItem(v:Track):Item {
  return {id:"music-"+v.id,kind:"Filme",genre:"Música",title:decode(v.title),description:decode(v.artist),
    youtubeId:v.id,image:"https://i.ytimg.com/vi/"+v.id+"/mqdefault.jpg"};
}
export default function MusicExplore({play}:{play:(queue:Item[])=>void}) {
  const [history,setHistory]=useState(recentMusic);
  useEffect(()=>{
    const update=()=>setHistory(recentMusic());
    window.addEventListener("music-plays",update);
    return ()=>window.removeEventListener("music-plays",update);
  },[]);
  const top=[...history].sort((a,b)=>b.plays-a.plays).map(r=>r.item);
  const [query,setQuery]=useState("");
  const [genre,setGenre]=useState(genres[0]);
  const [tracks,setTracks]=useState<Item[]>([]);
  const [status,setStatus]=useState("");
  const [retry,setRetry]=useState(0);
  const term=query.trim() || (genre===genres[0] ? "" : genre+" músicas Brasil");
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
  return <section className="music-explore" aria-label="Explorar no YouTube">
    <input data-focusable type="search" maxLength={90} aria-label="Pesquisar músicas no YouTube"
      placeholder="Buscar música, artista ou álbum no YouTube" value={query} onChange={e=>setQuery(e.target.value)}/>
    <div className="music-genres">{genres.map(g=><button key={g} data-focusable aria-pressed={!query.trim()&&g===genre}
      onClick={()=>{setQuery("");setGenre(g);}}>{g}</button>)}</div>
    <h2>{query.trim()?"Resultados":genre===genres[0]?"Em alta no Brasil":genre} · YouTube</h2>
    {status && <p role="status">{status} {status!=="Buscando músicas…" && (!term || term.length>=3) &&
      <button data-focusable onClick={()=>setRetry(n=>n+1)}>Tentar novamente</button>}</p>}
    <div className="music-results">{tracks.map((v,i)=><button data-focusable key={v.id} onClick={()=>play(tracks.slice(i))}>
      <img src={v.image} alt="" loading="lazy"/><span><strong>{v.title}</strong><small>{v.description}</small></span>
    </button>)}</div>
    {!query.trim() && top.length>0 && <>
      <h2>Mais ouvidas por você · YouTube</h2>
      <small>Neste dispositivo</small>
      <div className="music-results">{top.map((v,i)=><button data-focusable key={v.id} onClick={()=>play(top.slice(i))}>
        <img src={v.image} alt="" loading="lazy"/><span><strong>{v.title}</strong><small>{v.description}</small></span>
      </button>)}</div>
    </>}
    <h2>Do seu catálogo</h2>
  </section>;
}
