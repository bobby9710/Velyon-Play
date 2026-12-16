import {useEffect,useRef,useState} from "react";
import type {Item} from "../catalog";
import {audioUrl} from "./independent";

export function AudioTrack({item,next,previous}:{item:Item;next?:()=>void;previous?:()=>void}){
  const ref=useRef<HTMLAudioElement>(null);
  const [failed,setFailed]=useState(false);
  const callbacks=useRef({next,previous});
  callbacks.current={next,previous};
  useEffect(()=>{
    const audio=ref.current!;
    const session=navigator.mediaSession;
    if(!session)return;
    try{
      session.metadata=new MediaMetadata({title:item.title,artist:item.description,
        artwork:item.image?[{src:item.image}]:[]});
    }catch{}
    function bind(action:MediaSessionAction,fn:MediaSessionActionHandler|null){
      try{session.setActionHandler(action,fn)}catch{}
    }
    bind("play",()=>void audio.play().catch(()=>setFailed(true)));
    bind("pause",()=>audio.pause());
    bind("seekto",e=>{if(e.seekTime!=null&&Number.isFinite(audio.duration))audio.currentTime=e.seekTime});
    bind("nexttrack",callbacks.current.next?()=>callbacks.current.next?.():null);
    bind("previoustrack",callbacks.current.previous?()=>callbacks.current.previous?.():null);
    return ()=>{
      session.metadata=null;
      for(const a of ["play","pause","seekto","nexttrack","previoustrack"] as const)bind(a,null);
    };
  },[item.id]);
  return <>
    <audio ref={ref} autoPlay src={audioUrl(item.id)} onEnded={next} onError={()=>setFailed(true)} onPlaying={()=>setFailed(false)}/>
    {failed&&<button data-focusable onClick={()=>{ref.current?.load();void ref.current?.play().catch(()=>setFailed(true))}}>Áudio indisponível · Tentar novamente</button>}
  </>;
}
