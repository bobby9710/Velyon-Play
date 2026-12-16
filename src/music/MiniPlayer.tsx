import {Maximize2, Pause, PictureInPicture2, Play, SkipBack, SkipForward, X} from "lucide-react";
import {useEffect,useState} from "react";
import {musicPlayerFor} from "../EmbeddedPlayer";
import type {Item} from "../catalog";

type Props = {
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

export function MiniPlayer({item,media,onClose,onExpand,onFloat,previous,next}:Props) {
  const [playing,setPlaying]=useState(false);
  const [elapsed,setElapsed]=useState(0);
  const [length,setLength]=useState(0);
  const yt=()=>musicPlayerFor(item.id);
  function update(){
    const video=media(),player=yt();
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
        <div className="vm-mini__info">
          <strong title={item.title}>{item.title}</strong>
          <small>{artist}</small>
        </div>
        <button data-focusable onClick={onClose} title="Fechar" aria-label="Fechar miniplayer de música"><X size={18}/></button>
      </div>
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
