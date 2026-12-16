import {useEffect,useRef,useState} from 'react';
import './music.css';
import {independent,useIndependent} from "./independent";
import {GenreChips} from './GenreChips';
import {Hero,HeroSkeleton} from './Hero';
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
    artist:independent(item.id)||item.id.startsWith("music-")?item.description:item.seriesTitle||item.genre,
    kind:independent(item.id)?"audio":/ao vivo|\blive\b/i.test(item.title)?"ao-vivo":/áudio|audio/i.test(item.title)||/\.(mp3|aac|m4a)(\?|$)/i.test(item.stream||"")?"audio":/musica(l|is)/i.test(item.genre)?"musical":"clipe"};
}

export default function MusicPage({items,play}:{items:Item[];play:(queue:Item[])=>void}) {
  const [genre,setGenre]=useState<Genre>("Em alta");
  const [query,setQuery]=useState("");
  const [scope,setScope]=useState<Scope>("youtube");
  const [notice,report]=useState("");
  const [,refresh]=useState(0);
  const top=useRef<HTMLInputElement>(null);
  const term=query.trim();
  const searching=term.length>=2;
  const open=useIndependent(searching?"search":"trending",genre,searching?term:"",!searching||scope==="catalogo");
  const openNew=useIndependent("new",genre,"",!searching);
  const audio=open.tracks.map(track);
  const newest=openNew.tracks.map(track).filter(t=>!audio.some(a=>a.id===t.id));
  const trending=useTrending(genre,searching?term:"",false,!searching||scope==="youtube");
  const fresh=useTrending(genre,"",true,!searching);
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
  const resolve=(item:Item)=>catalog.find(t=>t.id===item.id)??(independent(item.id)||item.id.startsWith("music-")?track(item):null);
  const saved=favorites().map(resolve).filter((v):v is Track=>!!v);
  const history=recentMusic();
  const recent=history.map(r=>resolve(r.item)).filter((v):v is Track=>!!v);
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
  return <section className="vm-music" aria-label="Explorar no YouTube">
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
      youtube={{...trending,tracks:results}} catalog={{...open,tracks:audio}} library={local} {...actions(scope==="youtube"?results:scope==="catalogo"?audio:local.filter(t=>(t.title+" "+t.artist).toLowerCase().includes(term.toLowerCase())))}/>:
      <>
        {trending.loading?<HeroSkeleton/>:results[0]&&<Hero track={results[0]} {...actions(results)}/>}
        <TrackShelf title={(genre==="Em alta"?"Em alta no Brasil":genre)+" · YouTube"} tracks={results.slice(1)}
          loading={trending.loading} error={trending.error} {...actions(results)}/>
        <TrackShelf title={(genre==="Em alta"?"Novos lançamentos":"Novidades em "+genre)+" · YouTube"}
          tracks={releases} loading={fresh.loading} error={fresh.error} {...actions(releases)}/>
        <TrackShelf title="Tocadas recentemente" tracks={recent.slice(0,12)} {...actions(recent)}/>
        <TrackShelf minItems={6} title="Independentes para ouvir em segundo plano" tracks={audio} loading={open.loading} error={open.error} {...actions(audio)}/>
        <TrackShelf minItems={6} title={genre==="Em alta"?"Lançamentos independentes":"Novidades independentes em "+genre} tracks={newest} loading={openNew.loading} error={openNew.error} {...actions(newest)}/>
        <TrackShelf title="Mais ouvidas por você" tracks={popular} {...actions(popular)}/>
        <TrackShelf title="Do seu catálogo" tracks={catalog} {...actions(catalog)}/>
        {mix.length>0&&<button data-focusable className="vm-btn vm-mix" onClick={()=>play(shuffleMusicQueue(mix))}>Tocar mix aleatório · {mix.length}</button>}
        <LibrarySection items={saved} onExplore={()=>{top.current?.focus();top.current?.scrollIntoView()}} {...actions(saved)}/>
      </>}
  </section>
}
