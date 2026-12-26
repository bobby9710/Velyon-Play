import {useEffect,useRef,useState} from 'react';
import './music.css';
import {GenreChips} from './GenreChips';
import {Hero} from './Hero';
import {SearchResults,type Scope} from './SearchResults';
import {LibrarySection} from './LibrarySection';
import {TrackShelf} from './TrackShelf';
import {useTrending} from './useTrending';
import type {Genre,Track} from './types';
import type {Item} from '../catalog';
import {favorites,recentMusic,syncMusic,updateMusic} from './library';
import {shuffleMusicQueue} from '../kidsCatalog';

function track(item:Item):Track {
  return {item,id:item.id,title:item.title,thumbnail:item.image,videoId:item.youtubeId,
    artist:item.id.startsWith("music-")?item.description:item.seriesTitle||item.genre,
    kind:/ao vivo|\blive\b/i.test(item.title)?"ao-vivo":/áudio|audio/i.test(item.title)||/\.(mp3|aac|m4a)(\?|$)/i.test(item.stream||"")?"audio":/musica(l|is)/i.test(item.genre)?"musical":"clipe"};
}

export default function MusicPage({opened,items,play,progressOf,activeId}:{progressOf:(id:string)=>number;activeId?:string;opened:{current:boolean};items:Item[];play:(queue:Item[])=>void}) {
  const [genre,setGenre]=useState<Genre>("Em alta");
  const [query,setQuery]=useState("");
  const [scope,setScope]=useState<Scope>("youtube");
  const [opening,setOpening]=useState(()=>!opened.current);
  const [introDone,setIntroDone]=useState(false);
  const [artReady,setArtReady]=useState(false);
  const [notice,report]=useState("");
  const [,refresh]=useState(0);
  const top=useRef<HTMLInputElement>(null);
  const term=query.trim();
  const searching=term.length>=2;
  const trending=useTrending(genre,searching?term:"",false,!searching||scope==="youtube");
  const fresh=useTrending(genre,"",true,!searching);
  const home=!searching && genre==="Em alta";
  const sertanejo=useTrending("Sertanejo","",false,home);
  const pagode=useTrending("Pagode","",false,home);
  const funk=useTrending("Funk","",false,home);
  const gospel=useTrending("Gospel","",false,home);
  const rows=home?[sertanejo,pagode,funk,gospel]:[];
  const loading=[trending,fresh,...rows].some(row=>row.loading);
  useEffect(()=>{
    if(!opening){opened.current=true;return}
    const reduced=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const intro=setTimeout(()=>setIntroDone(true),reduced?800:1150);
    const deadline=setTimeout(()=>setOpening(false),8500);
    return ()=>{clearTimeout(intro);clearTimeout(deadline)};
  },[opening,opened]);
  useEffect(()=>{
    if(!opening||!introDone||loading)return;
    if(!trending.tracks.length||artReady){setOpening(false);return}
    const timer=setTimeout(()=>setOpening(false),1300);
    return ()=>clearTimeout(timer);
  },[introDone,loading,artReady,opening,trending.tracks.length]);
  useEffect(()=>{
    function update(e:Event){refresh(n=>n+1);report((e as CustomEvent).detail||"")}
    function keys(e:KeyboardEvent){
      if(e.target instanceof HTMLElement && e.target.matches("input,textarea,select,[contenteditable=true]"))return;
      if(e.key==="/"&&!document.querySelector(".player-overlay:not(.music-dock *)")){e.preventDefault();top.current?.focus()}
      if(e.key===" " && !(e.target as HTMLElement)?.closest("button")){
        const button=document.querySelector<HTMLButtonElement>(".vm-mini__play");
        if(button){e.preventDefault();button.click()}
      }
    }
    window.addEventListener("music-plays",update);
    window.addEventListener("keydown",keys);
    window.addEventListener("online",syncMusic);
    window.addEventListener("focus",syncMusic);
    void syncMusic();
    return ()=>{
      window.removeEventListener("music-plays",update);
      window.removeEventListener("keydown",keys);
      window.removeEventListener("online",syncMusic);
      window.removeEventListener("focus",syncMusic);
    };
  },[]);
  const catalog=items.map(track);
  const resolve=(item:Item)=>catalog.find(t=>t.id===item.id)??(item.id.startsWith("music-")?track(item):null);
  const saved=favorites().map(resolve).filter((v):v is Track=>!!v);
  const history=recentMusic();
  const recent=history.map(r=>resolve(r.item)).filter((v):v is Track=>!!v);
  const continuing=recent.flatMap(t=>{
    const seconds=Math.floor(progressOf(t.id));
    if(t.id===activeId || !Number.isFinite(seconds) || seconds<1)return [];
    return [{...t,resumeAt:Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0")}];
  });
  const played=home?recent.filter(t=>!continuing.some(c=>c.id===t.id)):recent;
  const popular=history.filter(r=>r.plays>1).sort((a,b)=>b.plays-a.plays).map(r=>resolve(r.item)).filter((v):v is Track=>!!v);
  const results=trending.tracks.map(track);
  const releases=fresh.tracks.map(track).filter(t=>!results.some(v=>v.id===t.id));
  const isFavorite=(t:Track)=>saved.some(v=>v.id===t.id);
  const actions=(list:Track[])=>({
    isFavorite,
    onToggleFavorite:(t:Track)=>updateMusic(t.item,isFavorite(t)?"remove":"save"),
    onPlay:(t:Track)=>play(list.slice(Math.max(0,list.findIndex(v=>v.id===t.id))).map(v=>v.item))
  });
  const local=[...saved,...catalog.filter(t=>!isFavorite(t))];
  const mix=local.map(t=>t.item);
  const labels=[home?"Top 50 Brasil":genre,home?"Lançamentos nacionais":"Novidades","Sertanejo","Pagode","Funk","Gospel"];
  return <>
    {opening&&<div className="velyon-intro vm-intro" role="status" aria-label="Carregando Música">
      <img src={import.meta.env.BASE_URL+"favicon.svg"} width="112" height="112" alt=""/>
      <span>Velyon <b>Play</b></span>
      <div className="vm-equalizer" aria-hidden="true">{[0,1,2,3,4,5,6].map(i=><i key={i} style={{animationDelay:-i*.17+"s"}}/>)}</div>
    </div>}
    <section style={opening?{visibility:"hidden"}:undefined} aria-hidden={opening} className="vm-music" aria-label="Explorar no YouTube">
    <header className="vm-music__head">
      <h1>Música</h1>
      <div className="vm-search">
        <input data-focusable ref={top} className="vm-input vm-input--search" type="search" maxLength={90}
          aria-label="Buscar música, artista ou álbum" placeholder="Buscar música, artista ou álbum"
          value={query} onChange={e=>{setQuery(e.target.value);if(!e.target.value)setScope("youtube")}}
          onKeyDown={e=>{if(e.key==="Escape"){e.stopPropagation();setQuery("");setScope("youtube");e.currentTarget.blur()}}}/>
        {!query&&<kbd className="vm-search__kbd" aria-hidden="true">/</kbd>}
      </div>
      {!searching&&<GenreChips value={genre} onChange={g=>{setGenre(g);setQuery("")}}/>}
    </header>
    {notice&&<p role="status">{notice} <button data-focusable className="vm-btn" onClick={()=>void syncMusic()}>Sincronizar</button></p>}
    {searching?<SearchResults query={term} scope={scope} onScope={setScope}
      youtube={{...trending,tracks:results}} library={local} {...actions(scope==="youtube"?results:local.filter(t=>(t.title+" "+t.artist).toLowerCase().includes(term.toLowerCase())))}/>:
      <>
        {loading&&<div className="vm-fetching" role="status">
          {trending.loading?"Buscando músicas no YouTube…":"Atualizando lançamentos…"}
        </div>}
        {[trending,fresh,...rows].map((row,i)=>row.error&&<p key={i} className="vm-muted">
          {labels[i]} · {row.error} <button data-focusable className="vm-btn" onClick={row.retry}>Tentar novamente</button>
        </p>)}
        {results[0]&&<Hero onReady={()=>setArtReady(true)} track={results[0]} {...actions(results)}/>}
        {home&&<TrackShelf title="Continuar ouvindo" tracks={continuing.slice(0,12)} {...actions(continuing)}/>}
        <TrackShelf title={labels[0]+" · YouTube"} ranked={home} tracks={home?results.slice(0,50):results.slice(1)}
          {...actions(results)}/>
        {rows.map((row,i)=>{
          const list=row.tracks.map(track);
          return <TrackShelf key={labels[i+2]} title={labels[i+2]+" · YouTube"} tracks={list} {...actions(list)}/>;
        })}
        <TrackShelf title={(home?"Lançamentos nacionais":"Novidades em "+genre)+" · YouTube"}
          tracks={releases} {...actions(releases)}/>
        <TrackShelf title="Tocadas recentemente" tracks={played.slice(0,12)} {...actions(played)}/>
        <TrackShelf title="Mais ouvidas por você" tracks={popular} {...actions(popular)}/>
        <TrackShelf title="Do seu catálogo" tracks={catalog} {...actions(catalog)}/>
        {mix.length>0&&<button data-focusable className="vm-btn vm-mix" onClick={()=>play(shuffleMusicQueue(mix))}>Tocar mix aleatório · {mix.length}</button>}
        <LibrarySection items={saved} onExplore={()=>{top.current?.focus();top.current?.scrollIntoView()}} {...actions(saved)}/>
      </>}
  </section></>;
}
