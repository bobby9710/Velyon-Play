import {useDockDrag} from "./useDockDrag";
import {Heart,GripVertical,Volume2,VolumeX,Maximize2, Pause, PictureInPicture2, Play, SkipBack, SkipForward, X} from "lucide-react";
import {useEffect,useRef,useState} from "react";
import {musicPlayerFor} from "../EmbeddedPlayer";
import type {Item} from "../catalog";
import {favorites,updateMusic} from "./library";

type Props = {
  position:{current:{x:number;y:number}|null};
  item: Item;
  media: () => HTMLMediaElement | null | undefined;
  onClose: () => void;
  onExpand: () => void;
  onFloat?: () => void;
  previous?: () => void;
  next?: () => void;
};

function clock(seconds:number) {
  return Math.floor(seconds/60)+":"+String(Math.floor(seconds%60)).padStart(2,"0");
}

export function MiniPlayer({position,item,media,onClose,onExpand,onFloat,previous,next}:Props) {
  const drag=useDockDrag(position);
  const [saved,setSaved]=useState(()=>favorites().some(song=>song.id===item.id));
  useEffect(()=>{
    const refresh=()=>setSaved(favorites().some(song=>song.id===item.id));
    refresh();
    window.addEventListener("music-plays",refresh);
    return ()=>window.removeEventListener("music-plays",refresh);
  },[item.id]);
  const favoriteLabel=saved?"Remover música dos favoritos":"Favoritar música";
  const [showVolume,show]=useState(false);
  const [volume,setVolume]=useState(100);
  const last=useRef(100);
  function adjustVolume(value:number){
    const video=media(),player=yt();
    if(video){video.volume=value/100;video.muted=value===0}
    else if(player){player.setVolume(value);if(value>0)player.unMute()}
    if(value>0)last.current=value;
    setVolume(value);
  }
  const [playing,setPlaying]=useState(false);
  const [elapsed,setElapsed]=useState(0);
  const [length,setLength]=useState(0);
  const yt=()=>musicPlayerFor(item.id);
  function update(){
    const video=media(),player=yt();
    const level=video?(video.muted?0:video.volume*100):player?.isMuted?.()?0:player?.getVolume?.();
    if(typeof level==="number" && Number.isFinite(level)){
      setVolume(Math.round(level));
      if(level>0)last.current=Math.round(level);
    }
    const duration=video?.duration||player?.getDuration?.()||0;
    const position=video?.currentTime??player?.getCurrentTime?.()??0;
    setPlaying(video?!video.paused:player?.getPlayerState?.()===1);
    setLength(Number.isFinite(duration) ? duration : 0);
    setElapsed(Math.floor(position));
  }
  useEffect(()=>{update();const timer=setInterval(update,500);return ()=>clearInterval(timer)},[item.id]);
  function onToggle(){
    const video=media();
    if(video) {if(video.paused)void video.play().catch(()=>{});else video.pause()}
    else if(playing)yt()?.pauseVideo?.();
    else yt()?.playVideo?.();
  }
  function onSeek(value:number){
    const video=media(),player=yt();
    if(video && Number.isFinite(video.duration)) video.currentTime=value;
    else if(player?.getDuration?.()) player.seekTo(value,true);
    update();
  }
  const artist=item.id.startsWith("music-")?item.description:item.seriesTitle||item.genre;
  const progress=length>0?Math.min(100,100*elapsed/length):0;
  return (
    <div className="vm-mini">
      <div className="vm-mini__head">
        <button {...drag} data-focusable className="vm-grab" aria-label="Mover miniplayer" title="Arraste ou use as setas">
          <GripVertical size={18}/>
          <span className="vm-mini__info">
          <strong title={item.title}>{item.title}</strong>
          <small>{artist}</small>
          </span>
        </button>
        <button data-focusable className="vm-mini__favorite" aria-label={favoriteLabel} title={favoriteLabel}
          aria-pressed={saved} onClick={()=>updateMusic(item,favorites().some(song=>song.id===item.id)?"remove":"save")}>
          <Heart size={19} fill={saved?"currentColor":"none"}/>
        </button>
        <button data-focusable aria-label="Controle de volume" title="Volume" aria-expanded={showVolume} onClick={()=>show(!showVolume)}>
          {volume?<Volume2 size={19}/>:<VolumeX size={19}/>}
        </button>
        <button data-focusable onClick={onClose} title="Fechar" aria-label="Fechar miniplayer de música"><X size={18}/></button>
      </div>
      {showVolume && <div className="vm-volume">
        <button data-focusable aria-label={volume?"Silenciar":"Ativar som"} onClick={()=>adjustVolume(volume?0:last.current)}>
          {volume?<Volume2 size={17}/>:<VolumeX size={17}/>}
        </button>
        <input data-focusable type="range" aria-label="Volume" min={0} max={100} value={volume}
          onChange={event=>adjustVolume(Number(event.target.value))}/>
        <output>{volume}%</output>
      </div>}
      <div className="vm-mini__time">
        <time>{clock(elapsed)}</time>
        <input data-focusable type="range" min={0} max={length||1} step={1} disabled={!length}
          value={Math.min(elapsed,length)} aria-label="Progresso" aria-valuetext={clock(elapsed)}
          style={{backgroundImage:'linear-gradient(90deg,#48d8ff,#ad78ff '+progress+'%,#ffffff30 '+progress+'%)'}}
          onChange={e=>onSeek(Number(e.target.value))}/>
        <time>{length?clock(length):"–:––"}</time>
      </div>
      <div className="vm-mini__controls">
        {onFloat && <button data-focusable title="PiP" aria-label="Abrir janela flutuante" onClick={onFloat}><PictureInPicture2 size={19}/></button>}
        <button data-focusable disabled={!previous} title="Anterior" aria-label="Anterior" onClick={previous}><SkipBack size={19} fill="currentColor"/></button>
        <button data-focusable className="vm-mini__play" onClick={onToggle} aria-label={playing?"Pausar":"Tocar"}>
          {playing?<Pause size={20} fill="currentColor"/>:<Play size={20} fill="currentColor"/>}
        </button>
        <button data-focusable disabled={!next} title="Próxima" aria-label="Próxima" onClick={next}><SkipForward size={19} fill="currentColor"/></button>
        <button data-focusable className="music-dock-expand" aria-label="Expandir" title="Expandir" onClick={onExpand}><Maximize2 size={18}/></button>
      </div>
    </div>
  );
}
