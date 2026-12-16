import {useEffect,useRef,type MutableRefObject} from "react";
import type {Item} from "../catalog";
import {audioUrl} from "./independent";

export function AudioTrack({item,next,previous,skip,failures,status}:{
  skip?:()=>void;failures:MutableRefObject<number>;status:(value:{id:string;loading:boolean;error:string})=>void;
  item:Item;next?:()=>void;previous?:()=>void}){
  const ref=useRef<HTMLAudioElement>(null);

  const callbacks=useRef({next,previous,skip});
  callbacks.current={next,previous,skip};
  useEffect(()=>{
    const audio=ref.current!;
    let timer:number|undefined;
    let failed=false, active=true,attempt=0;
    const report=(loading=false,error="")=>status({id:item.id,loading,error});
    function fail(){
      if(failed||!active)return;
      failed=true;
      console.warn("Falha de áudio",item.id,audio.error?.code);
      const advance=callbacks.current.skip && failures.current<3;
      report(false,advance?"Faixa indisponível. Avançando…":"Não foi possível tocar. Toque em play para tentar novamente.");
      if(advance)timer=window.setTimeout(()=>{
        failures.current++;
        callbacks.current.skip?.();
      },800);
    }
    function start(){
      clearTimeout(timer);
      failed=false;
      report(true);
      const token=++attempt;
      if(audio.error)audio.load();
      void audio.play().catch(e=>{
        if(!active||token!==attempt||e.name==="AbortError")return;
        if(e.name==="NotAllowedError"){
          clearTimeout(timer);
          failed=true;
          report(false,"Início automático bloqueado. Toque em play.");
        }else fail();
      });
    }
    function retry(){failures.current=0;start()}
    function waiting(){if(!failed)report(true)}
    function ready(){if(!failed)report()}
    function playing(){clearTimeout(timer);failed=false;failures.current=0;report()}
    const events:Record<string,()=>void>={"music-retry":retry,error:fail,waiting,canplay:ready,playing,pause:ready};
    for(const [type,fn] of Object.entries(events))audio.addEventListener(type,fn);
    start();
    return ()=>{
      active=false;
      clearTimeout(timer);
      for(const [type,fn] of Object.entries(events))audio.removeEventListener(type,fn);
    };
  },[item.id,failures,status]);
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
    bind("play",()=>audio.dispatchEvent(new Event("music-retry")));
    bind("pause",()=>audio.pause());
    bind("seekto",e=>{if(e.seekTime!=null&&Number.isFinite(audio.duration))audio.currentTime=e.seekTime});
    bind("nexttrack",callbacks.current.next?()=>callbacks.current.next?.():null);
    bind("previoustrack",callbacks.current.previous?()=>callbacks.current.previous?.():null);
    return ()=>{
      session.metadata=null;
      for(const a of ["play","pause","seekto","nexttrack","previoustrack"] as const)bind(a,null);
    };
  },[item.id]);
  return <audio ref={ref} src={audioUrl(item.id)} onEnded={next}/>;
}
