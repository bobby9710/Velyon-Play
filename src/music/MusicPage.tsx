import {useEffect,useRef,useState} from 'react';
import './music.css';
import {GenreChips} from './GenreChips';
import {LibrarySection} from './LibrarySection';
import {Shelf} from './Shelf';
import {TrackCard,TrackCardSkeleton} from './TrackCard';
import {useTrending} from './useTrending';
import type {Genre,Track} from './types';
import type {Item} from '../catalog';
import {profileKey} from '../profiles';
import {recentMusic} from '../musicHistory';
import {shuffleMusicQueue} from '../kidsCatalog';

const libraryKey=()=>profileKey("velyon-music-library");
function readLibrary():Item[] {
  try {
    const saved=JSON.parse(localStorage.getItem(libraryKey())||"[]");
    return saved.filter((i:Item)=>i && typeof i.title==="string" && /^[\w-]{11}$/.test(i.youtubeId||"") && i.id==="music-"+i.youtubeId);
  } catch {return []}
}
function track(item:Item):Track {
  return {item,id:item.id,title:item.title,thumbnail:item.image,videoId:item.youtubeId,
    artist:item.id.startsWith("music-")?item.description:item.seriesTitle||item.genre,
    kind:/ao vivo|\blive\b/i.test(item.title)?"ao-vivo":/áudio|audio/i.test(item.title)||/\.(mp3|aac|m4a)(\?|$)/i.test(item.stream||"")?"audio":/musica(l|is)/i.test(item.genre)?"musical":"clipe"};
}

export default function MusicPage({items,play}:{items:Item[];play:(queue:Item[])=>void}) {
  const [genre,setGenre]=useState<Genre>("Em alta");
  const [query,setQuery]=useState("");
  const [saved,setSaved]=useState(readLibrary);
  const [history,setHistory]=useState(recentMusic);
  const [selected,select]=useState<Track|null>(null);
  const [notice,report]=useState("");
  const dialog=useRef<HTMLDialogElement>(null);
  const top=useRef<HTMLInputElement>(null);
  useEffect(()=>{
    const update=()=>setHistory(recentMusic());
    window.addEventListener("music-plays",update);
    return ()=>window.removeEventListener("music-plays",update);
  },[]);
  const {tracks,status,retry}=useTrending(genre,query);
  const library=[...saved,...items].map(track);
  const term=query.trim().toLowerCase();
  const matches=library.filter(t=>(t.title+" "+t.artist).toLowerCase().includes(term));
  const results=tracks.map(track);
  const popular=[...history].sort((a,b)=>b.plays-a.plays).map(r=>track(r.item));
  const included=saved.some(v=>v.id===selected?.id);
  function start(t:Track,list:Track[]) {
    play(list.slice(list.indexOf(t)).map(v=>v.item));
  }
  function more(t:Track) {select(t);dialog.current?.showModal()}
  function toggle(t:Track) {
    const next=included?saved.filter(v=>v.id!==t.id):[{...t.item,addedAt:Date.now()},...saved];
    try {
      localStorage.setItem(libraryKey(),JSON.stringify(next));
      setSaved(next);
      report(included?"Música removida da biblioteca.":"Música salva neste perfil e dispositivo.");
    } catch {report("Sem espaço para salvar a biblioteca.")}
    dialog.current?.close();
  }
  const cards=(list:Track[])=>list.map(t=><TrackCard key={t.id} track={t} onPlay={v=>start(v,list)} onMore={more}/>);
  return <section className="vm-music" aria-label="Explorar no YouTube">
    <header className="vm-music__head">
      <h1>Música</h1>
      <input data-focusable ref={top} className="vm-input vm-input--search" type="search" maxLength={90}
        aria-label="Buscar música, artista ou álbum" placeholder="Buscar música, artista ou álbum"
        value={query} onChange={e=>setQuery(e.target.value)}/>
      <GenreChips value={genre} onChange={g=>{setGenre(g);setQuery("")}}/>
    </header>
    <div role="status">{notice}</div>
    <Shelf key={genre+term} title={(term?"Resultados":genre==="Em alta"?"Em alta no Brasil":genre)+" · YouTube"}>
      {status==="Buscando músicas…"?Array.from({length:8},(_,i)=><TrackCardSkeleton key={i}/>):status?
        <p className="vm-muted">{status} {(!term||term.length>=3)&&<button data-focusable className="vm-btn" onClick={retry}>Tentar novamente</button>}</p>:cards(results)}
    </Shelf>
    {!term && popular.length>0 && <Shelf title="Mais ouvidas por você · YouTube">{cards(popular)}</Shelf>}
    {matches.length>0 && <button data-focusable className="vm-btn vm-mix" onClick={()=>play(shuffleMusicQueue(matches.map(t=>t.item)))}>Tocar mix aleatório · {matches.length}</button>}
    {term && !matches.length ? <p className="vm-muted">Nenhum resultado na sua biblioteca.</p> :
      <LibrarySection items={matches} onPlay={start} onMore={more} onExplore={()=>{setGenre("Em alta");setQuery("");top.current?.focus();top.current?.scrollIntoView()}}/>}
    <dialog ref={dialog} aria-label="Opções da música">
      {selected && <><h2>{selected.title}</h2>
        <button data-focusable className="vm-btn" onClick={()=>{dialog.current?.close();play([selected.item])}}>Tocar agora</button>
        {selected.id.startsWith("music-") && <button data-focusable className="vm-btn" onClick={()=>toggle(selected)}>{included?"Remover da biblioteca":"Salvar na biblioteca"}</button>}
        <button data-focusable className="vm-btn" onClick={()=>dialog.current?.close()}>Fechar</button></>}
    </dialog>
  </section>
}
