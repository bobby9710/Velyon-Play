import {useEffect,useState} from "react";
import {independent} from "./independent";
import {musicPlayerFor} from "../EmbeddedPlayer";
import type {Item} from "../catalog";

export function MiniPlayer({item,media,onClose,status}:{status?:{loading:boolean;error:string};item:Item;media:()=>HTMLMediaElement|null|undefined;onClose:()=>void}) {
  const [playing,setPlaying]=useState(false);
  const [progress,setProgress]=useState(0);
  const yt=()=>musicPlayerFor(item.id);
  function update(){
    const video=media(),player=yt();
    const duration=video?.duration||player?.getDuration?.()||0;
    const position=video?.currentTime??player?.getCurrentTime?.()??0;
    setPlaying(video?!video.paused:player?.getPlayerState?.()===1);
    setProgress(duration>0?position/duration:0);
  }
  useEffect(()=>{update();const timer=setInterval(update,500);return ()=>clearInterval(timer)},[item.id]);
  function onToggle(){
    const video=media();
    if(video && independent(item.id) && (status?.error||video.paused)){
      video.dispatchEvent(new Event("music-retry"));
      return;
    }
    if(video) {if(video.paused)void video.play().catch(()=>{});else video.pause()}
    else if(playing)yt()?.pauseVideo?.();
    else yt()?.playVideo?.();
  }
  function onSeek(value:number){
    const video=media(),player=yt();
    if(video && Number.isFinite(video.duration)) video.currentTime=video.duration*value;
    else if(player?.getDuration?.()) player.seekTo(player.getDuration()*value,true);
    update();
  }
  const track={thumbnail:item.image,title:item.title,artist:independent(item.id)||item.id.startsWith("music-")?item.description:item.seriesTitle||item.genre};
  return (
    <div className="vm-mini" role="region" aria-label="Player">
      <img className="vm-mini__cover" src={track.thumbnail} alt="" />
      <div className="vm-mini__info">
        <strong title={track.title}>{track.title}</strong>
        {status?.error?<span className="vm-mini__error" role="alert">{status.error}</span>:
          <span>{status?.loading?"Carregando…":track.artist}</span>}
      </div>

      <button data-focusable className="vm-mini__play" onClick={onToggle} aria-label={playing ? 'Pausar' : 'Tocar'}>
        {playing ? (
          <svg viewBox="0 0 24 24" width="22" height="22"><path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor" /></svg>
        ) : (
          <svg viewBox="0 0 24 24" width="22" height="22"><path d="M8 5v14l11-7z" fill="currentColor" /></svg>
        )}
      </button>

      <input data-focusable
        className="vm-mini__bar"
        type="range"
        min={0}
        max={1}
        step={0.001}
        value={progress}
        onChange={(e) => onSeek(Number(e.target.value))}
        aria-label="Progresso"
      />
      <button data-focusable className="vm-icon-btn" onClick={onClose} aria-label="Fechar miniplayer de música">✕</button>
    </div>
  );
}
