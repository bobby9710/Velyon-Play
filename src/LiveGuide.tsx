import {sourcesFor} from "./sources";
import {ChannelArtwork,logoKey,type ChannelLogos} from "./channelLogos";
import {useEffect,useRef,useState} from "react";
import {Volume2,ArrowLeft,ChevronRight,RefreshCw,Tv,X,Maximize} from "lucide-react";
import type {Item} from "./catalog";
import {programmesFor,type Programme} from "./epg";
import {apiFetch} from "./apiBase";
import {directSelectedItem,type LiveResult} from "./selectedLive";
import {loadYouTubeApi} from "./EmbeddedPlayer";
import "./live-guide.css";
import {useTouchSwipe} from "./useTouchSwipe";

async function resolve(item:Item,kids:boolean,signal:AbortSignal):Promise<LiveResult>{
 const response=await apiFetch("/api/music?live=1&"+new URLSearchParams({id:item.selectedLiveId!,kids:kids?"1":"0"}),{cache:"no-store",signal});
 const data=await response.json();
 if(!response.ok||data.state!=="live")return {state:["offline","limited"].includes(data.state)?data.state:"unavailable",logo:data.logo,channelTitle:data.channelTitle,message:data.message};
 if(!/^[\w-]{11}$/.test(data.videoId))return {state:"unavailable"};
 return {...data,subtitleLanguage:["pt","pt-BR","pt-PT"].includes(data.subtitleLanguage)?data.subtitleLanguage:undefined};
}
function useLive(item:Item|undefined,kids:boolean,enabled:boolean,delay=0){
 const [value,setValue]=useState<{id:string;result:LiveResult}>();
 useEffect(()=>{
  setValue(undefined);
  if(!enabled||!item?.selectedLiveId)return;
  const controller=new AbortController();
  let timer:ReturnType<typeof setTimeout>;
  const check=async()=>{
   try{const result=await resolve(item,kids,controller.signal);if(!controller.signal.aborted)setValue({id:item.id,result});}
   catch{if(!controller.signal.aborted)setValue({id:item.id,result:{state:"unavailable"}});}
   if(!controller.signal.aborted)timer=setTimeout(check,60000);
  };
  timer=setTimeout(check,delay);
  return()=>{clearTimeout(timer);controller.abort()};
 },[item?.id,kids,enabled,delay]);
 return enabled&&value?.id===item?.id?value?.result:undefined;
}
function message(result?:LiveResult){
 return !result?"Verificando transmissão…":"Canal indisponível no momento.";
}
function ChannelLogo({item,logo,kids,logos}:{item:Item;logo?:string;kids:boolean;logos?:string[]}){
 const [remote,setRemote]=useState<string>();
 const node=useRef<HTMLSpanElement>(null);
 useEffect(()=>{
  if(!item.selectedLiveId||logo||!node.current)return;
  const controller=new AbortController();
  const fetchLogo=()=>{void apiFetch("/api/music?live=1&"+new URLSearchParams({id:item.selectedLiveId!,kids:kids?"1":"0",mode:"branding"}),{signal:controller.signal,cache:"no-store"}).then(r=>r.ok?r.json():null).then(data=>{if(!controller.signal.aborted&&data?.logo)setRemote(data.logo)}).catch(()=>{})};
  if(!("IntersectionObserver" in window)){fetchLogo();return()=>controller.abort()}
  const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){observer.disconnect();fetchLogo()}},{rootMargin:"80px"});
  observer.observe(node.current);
  return()=>{observer.disconnect();controller.abort()};
 },[item.id,logo,kids]);
 return <span ref={node} className="lg-logo">{logo||remote||item.image||logos?.length?<ChannelArtwork item={item} logos={logos} remote={logo||remote}/>:<span>{item.title.split(/\s+/).slice(0,2).map(w=>w[0]).join("").toUpperCase()}</span>}</span>;
}
function HlsPreview({item,onUnavailable}:{item:Item;onUnavailable?:()=>void}){
 const video=useRef<HTMLVideoElement>(null),[error,setError]=useState(false),[blocked,setBlocked]=useState(false);
 useEffect(()=>{
  const node=video.current;if(!node||!item.stream)return;
  let disposed=false,engine:{destroy:()=>void}|undefined;
  let failed=false;let lastAdvance=performance.now(),lastTime=0;
  const fail=()=>{if(disposed||failed)return;failed=true;clearTimeout(startup);setError(true);onUnavailable?.()};
  const startup=setTimeout(fail,15000);
  const ready=()=>{if(node.videoWidth>0&&node.readyState>=2&&node.currentTime>lastTime+0.05){lastAdvance=performance.now();clearTimeout(startup)}lastTime=node.currentTime};node.addEventListener("timeupdate",ready);const watchdog=setInterval(()=>{if(node.paused||document.hidden)lastAdvance=performance.now();else if(performance.now()-lastAdvance>15000)fail()},2000);node.addEventListener("ended",fail);
  const start=()=>{void node.play().catch(err=>{
   if(disposed)return;
   if(err?.name==="NotAllowedError"){
    setBlocked(true);node.muted=true;
    void node.play().catch(fail);
   }else fail();
  })};
  node.muted=false;setBlocked(false);
  node.addEventListener("error",fail);
  if(node.canPlayType("application/vnd.apple.mpegurl")||!item.stream.includes(".m3u8")){node.src=item.stream;start();}
  else void import("hls.js").then(({default:Hls})=>{
   if(disposed)return;if(!Hls.isSupported()){fail();return}
   const h=new Hls({maxBufferLength:5,maxMaxBufferLength:10,capLevelToPlayerSize:true,backBufferLength:0});engine=h;
   h.on(Hls.Events.ERROR,(_,data)=>{if(data.fatal)fail()});
   h.loadSource(item.stream!);h.attachMedia(node);h.on(Hls.Events.MANIFEST_PARSED,start);
  }).catch(fail);
  return()=>{disposed=true;clearTimeout(startup);clearInterval(watchdog);node.removeEventListener("ended",fail);node.removeEventListener("timeupdate",ready);engine?.destroy();node.removeEventListener("error",fail);node.pause();node.removeAttribute("src");node.load()};
 },[item.id,item.stream]);
 function enableSound(){
  const node=video.current;if(!node)return;
  node.muted=false;
  void node.play().then(()=>setBlocked(false)).catch(()=>{node.muted=true;setBlocked(true)});
 }
 return <><video ref={video} playsInline aria-label={"Prévia de "+item.title}/>{error?<span className="lg-preview-message">Prévia indisponível</span>:blocked&&<div className="lg-playback-status"><button data-focusable onClick={enableSound}><Volume2 size={16}/> Ativar som da prévia</button></div>}</>;
}
// Preview and full player share the same ordered sources, but preview never
// replaces a saved preferred source and never leaves more than one decoder active.
function MultiSourcePreview({item,onUnavailable}:{item:Item;onUnavailable?:()=>void}){
 const [index,setIndex]=useState(0);
 const urls=useRef(sourcesFor(item,"web"));
 const stream=urls.current[index];
 if(!stream)return <span className="lg-preview-message">Prévia indisponível</span>;
 return <HlsPreview key={stream} item={{...item,stream}} onUnavailable={()=>{if(index+1<urls.current.length)setIndex(i=>i+1);else if(onUnavailable)onUnavailable()}}/>;
}
type YoutubeFrameProps={videoId:string;muted:boolean;onEnd:()=>void;preview?:boolean;kids?:boolean;subtitleLanguage?:LiveResult["subtitleLanguage"]};
function YoutubeFrame(props:YoutubeFrameProps){
 const [standard,setStandard]=useState(false),[attempt,setAttempt]=useState(0);
 return <YoutubeFrameInstance key={String(standard)+":"+attempt} {...props} standard={standard}
  onRetry={()=>setAttempt(a=>a+1)} onStandard={!standard&&!props.preview&&!props.kids?()=>setStandard(true):undefined}/>;
}
function YoutubeFrameInstance({videoId,muted,onEnd,preview=false,subtitleLanguage,standard,onRetry,onStandard}:YoutubeFrameProps&{standard:boolean;onRetry:()=>void;onStandard?:()=>void}){
 const ref=useRef<HTMLIFrameElement>(null),end=useRef(onEnd);
 type LivePlayer={playVideo:()=>void;unMute:()=>void;mute?:()=>void;isMuted?:()=>boolean;getVolume?:()=>number;setVolume?:(n:number)=>void;getPlayerState:()=>number;getCurrentTime?:()=>number;destroy:()=>void};
 const player=useRef<LivePlayer|undefined>(undefined);
 const userRequested=useRef(false),mutedFallback=useRef(false),everPlayed=useRef(false);
 const [ready,setReady]=useState(false),[needsSound,setNeedsSound]=useState(false);
 const [manual,setManual]=useState(false),[errorCode,setErrorCode]=useState<number>();
 const [state,setState]=useState<"loading"|"playing"|"blocked"|"stalled"|"paused">("loading");
 end.current=onEnd;
 useEffect(()=>{
  const frame=ref.current;if(!frame)return;
  let active=true,timeout:number|undefined,lastProgress=performance.now(),lastTime:number|undefined;
  mutedFallback.current=false;userRequested.current=false;everPlayed.current=false;
  const armTimeout=()=>{window.clearTimeout(timeout);timeout=window.setTimeout(()=>{if(active)setState(old=>old==="playing"||old==="paused"?old:"stalled")},12000)};
  armTimeout();
  // The official API can emit PLAYING even before the media clock advances.
  // Check actual progress while playing/buffering and avoid watchdogs on intentional pause.
  const watchdog=window.setInterval(()=>{
   const p=player.current;
   if(!active||!p?.getCurrentTime||document.hidden)return;
   try{
    const status=p.getPlayerState(),time=p.getCurrentTime();
    if(status===2&&everPlayed.current){lastProgress=performance.now();return}
    if(Number.isFinite(time)&&(lastTime===undefined||Math.abs(time-lastTime)>0.05)){lastTime=time;lastProgress=performance.now()}
    else if((status===1||status===3)&&performance.now()-lastProgress>15000)setState("stalled");
   }catch{/* unavailable API: native controls stay accessible */}
  },2000);
  void loadYouTubeApi().then(api=>{
   if(!active)return;
   player.current=new api.Player(frame,{events:{
    onReady:e=>{
     if(!active)return;player.current=e.target;setReady(true);
     if(muted)e.target.mute?.();
     e.target.playVideo();
    },
    onAutoplayBlocked:e=>{
     if(!active)return;
     setState("blocked");
     if(!muted&&!userRequested.current&&!mutedFallback.current&&e.target.mute){
      mutedFallback.current=true;setNeedsSound(true);e.target.mute();e.target.playVideo();
     }else if(userRequested.current)setManual(true);
    },
    onError:e=>{
     if(!active)return;window.clearTimeout(timeout);
     // Respect removed, private or explicitly non-embeddable broadcasts.
     if([100,101,150].includes(e.data)){end.current();return}
     setErrorCode(e.data);setState("stalled");
    },
    onStateChange:e=>{
     if(!active)return;
     if(e.data===api.PlayerState.PLAYING){
      window.clearTimeout(timeout);lastProgress=performance.now();everPlayed.current=true;setState("playing");setManual(false);setErrorCode(undefined);
      setNeedsSound(!muted&&(e.target.isMuted?.()??mutedFallback.current));
     }else if(e.data===api.PlayerState.ENDED)end.current();
     else if(e.data===api.PlayerState.PAUSED&&everPlayed.current){window.clearTimeout(timeout);setState("paused")}
     // A startup PAUSED alone is not proof of autoplay blocking.
    }
   }});
  }).catch(()=>{if(active)setState("stalled")});
  return()=>{active=false;window.clearTimeout(timeout);window.clearInterval(watchdog);const p=player.current;player.current=undefined;p?.destroy()};
 },[videoId,muted]);
 function start(){
  userRequested.current=true;
  const p=player.current;
  if(ready&&p){
   mutedFallback.current=false;
   p.unMute();if(p.getVolume?.()===0)p.setVolume?.(50);
   p.playVideo();
   if(p.getPlayerState?.()===1){setState("playing");setNeedsSound(p.isMuted?.()??false)}
   return;
  }
  setManual(true);ref.current?.focus();
 }
 const params=new URLSearchParams({autoplay:"1",mute:muted?"1":"0",playsinline:"1",fs:"0",rel:"0",enablejsapi:"1",origin:location.origin,hl:"pt-BR",...(subtitleLanguage?{cc_load_policy:"1",cc_lang_pref:subtitleLanguage}:{})});
 return <><iframe ref={ref} title="Transmissão ao vivo no YouTube" src={`https://${standard?"www.youtube.com":"www.youtube-nocookie.com"}/embed/${videoId}?${params}`} allow="autoplay; encrypted-media; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin"/>
 {!muted&&((state!=="playing"&&state!=="paused")||needsSound)&&<div className="lg-playback-status" role="status">
 {!preview&&<span>{errorCode===153?"O YouTube não reconheceu a origem do player.":needsSound&&state==="playing"?"Transmissão iniciada sem som.":state==="loading"?"Conectando ao YouTube…":manual?"Toque no botão de reprodução dentro do YouTube.":state==="blocked"?"A reprodução automática foi pausada.":"A transmissão foi localizada, mas o vídeo ainda não iniciou."}</span>}
 {!manual&&<button data-focusable onClick={start}><Volume2 size={16}/> {ready?(preview?"Ativar som da prévia":"Reproduzir com som"):(preview?"Iniciar prévia":"Acessar controles do YouTube")}</button>}
 {(state==="stalled"||manual)&&<button data-focusable onClick={onRetry}><RefreshCw size={16}/> Tentar novamente</button>}
 {state==="stalled"&&!errorCode&&onStandard&&<button data-focusable onClick={onStandard}>Player padrão do YouTube</button>}
 </div>}
 {muted&&state==="stalled"&&<span className="lg-preview-message">A prévia ainda não iniciou</span>}</>;
}
export function SelectedLivePlayer({item,kids=false,onClose,onChannel}:{item:Item;kids?:boolean;onClose:()=>void;onChannel?:(delta:number)=>void}){
 const [attempt,setAttempt]=useState(0);
 return <LiveSession key={attempt} item={item} kids={kids} onClose={onClose} onChannel={onChannel} retry={()=>setAttempt(a=>a+1)}/>;
}
function LiveSession({item,kids,onClose,onChannel,retry}:{item:Item;kids:boolean;onClose:()=>void;onChannel?:(delta:number)=>void;retry:()=>void}){
 const result=useLive(item,kids,true),[ended,setEnded]=useState(false);
 const swipe=useTouchSwipe(()=>onChannel?.(-1),()=>onChannel?.(1));
 return <div className="player-overlay lg-player" {...swipe}><div className="live-iframe-swipe live-iframe-swipe-left" aria-hidden="true"/><div className="live-iframe-swipe live-iframe-swipe-right" aria-hidden="true"/><header><button data-focusable autoFocus aria-label="Voltar" onClick={onClose}><ArrowLeft/><span className="live-control-text"> Voltar</span></button><strong>{item.title}</strong>{onChannel&&<><button data-focusable aria-label="Canal anterior" onClick={()=>onChannel(-1)}><ArrowLeft/><span className="live-control-text"> Anterior</span></button><button data-focusable aria-label="Próximo canal" onClick={()=>onChannel(1)}><ChevronRight/><span className="live-control-text"> Próximo</span></button></>}<button data-focusable aria-label="Tela cheia" onClick={()=>{if(document.fullscreenElement)void document.exitFullscreen().catch(()=>{});else void document.documentElement.requestFullscreen?.().catch(()=>{})}}><Maximize size={17}/></button><button data-focusable aria-label="Reconectar" onClick={retry}><RefreshCw size={17}/></button></header>
 {result?.state==="live"&&result.videoId&&!ended?<YoutubeFrame key={result.videoId} videoId={result.videoId} subtitleLanguage={result.subtitleLanguage} kids={kids} muted={false} onEnd={()=>setEnded(true)}/>:<div className="lg-player-empty"><Tv size={44}/><h2 role="status">{ended?"Canal indisponível no momento.":message(result)}</h2>{(ended||result)&&<button data-focusable className="secondary" onClick={retry}><RefreshCw size={17}/> Tentar novamente</button>}</div>}
 </div>;
}
const time=(n:number)=>new Date(n).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"});
export default function LiveGuide({items,guide,now,kids=false,disabled=false,play,grid=false,logos={}}:{logos?:ChannelLogos;items:Item[];guide:Map<string,Programme[]>;now:number;kids?:boolean;disabled?:boolean;play:(i:Item)=>void;grid?:boolean}){
 const [focus,setFocus]=useState<string>(),[active,setActive]=useState<string>(),[visible,setVisible]=useState(!document.hidden),[ended,setEnded]=useState(false);
 const [details,setDetails]=useState<Record<string,LiveResult>>({});
 const [failedDirect,setFailedDirect]=useState<string>();
 const section=useRef<HTMLElement>(null),[inView,setInView]=useState(true);
 useEffect(()=>{const node=section.current;if(!node||!("IntersectionObserver" in window))return;const observer=new IntersectionObserver(([entry])=>setInView(entry.isIntersecting));observer.observe(node);return()=>observer.disconnect()},[]);
 const selected=items.find(i=>i.id===focus);
 const preview=items.find(i=>i.id===active);
 useEffect(()=>{const f=()=>setVisible(!document.hidden);document.addEventListener("visibilitychange",f);return()=>document.removeEventListener("visibilitychange",f)},[]);
 useEffect(()=>{setActive(undefined);setEnded(false);setFailedDirect(undefined);if(!selected||disabled||!visible||!inView)return;const timer=setTimeout(()=>setActive(selected.id),700);return()=>clearTimeout(timer)},[selected?.id,disabled,visible,inView]);
 const direct=preview&&failedDirect!==preview.id?directSelectedItem(preview,kids):undefined;
 const live=useLive(preview,kids,!!preview&&!direct&&!disabled&&visible&&inView);
 useEffect(()=>{if(preview&&live)setDetails(old=>({...old,[preview.id]:live}))},[preview?.id,live]);
 return <section className="lg-guide" onBlur={e=>{if(e.relatedTarget&&!e.currentTarget.contains(e.relatedTarget))setFocus(undefined)}} ref={section}>
 {preview&&!disabled&&visible&&inView&&preview.id===selected?.id&&<div className="lg-preview lg-mini-preview" role="region" aria-label={"Prévia de "+preview.title}>
   {direct?<MultiSourcePreview key={direct.id} item={direct} onUnavailable={()=>setFailedDirect(direct.id)}/>:preview.selectedLiveId?(live?.state==="live"&&live.videoId&&!ended?<YoutubeFrame key={live.videoId} videoId={live.videoId} subtitleLanguage={live.subtitleLanguage} kids={kids} muted={false} preview onEnd={()=>setEnded(true)}/>:<span className="lg-preview-message">{ended?"Prévia encerrada":message(live)}</span>):preview.stream?<MultiSourcePreview key={preview.id} item={preview}/>:<span className="lg-preview-message">Prévia não disponível para esta fonte</span>}
   <button type="button" className="lg-preview-close" aria-label="Fechar prévia do canal" data-focusable onClick={()=>setFocus(undefined)}><X size={16}/></button>
 </div>}
 <div className={grid?"lg-grid":"lg-rows"}>
 {!grid&&<div className="lg-head"><span>CANAL</span><span>AGORA</span><span>A SEGUIR</span></div>}
 {items.map(item=>{
  const p=programmesFor(guide,item.epgId).filter(p=>p.stop>now),current=p.find(p=>p.start<=now),next=p.filter(p=>p.start>now).slice(0,2),info=details[item.id];
  return <button key={item.id} data-focusable className={"lg-row"+(selected?.id===item.id?" lg-focused":"")} onPointerMove={event=>{if(event.pointerType==="mouse")setFocus(item.id)}} onFocus={()=>setFocus(item.id)} onClick={()=>play(item)} aria-label={"Assistir "+item.title}>
   <span className="lg-channel"><ChannelLogo item={item} logo={info?.logo} kids={kids} logos={logos[logoKey(item)??""]}/><span><strong>{info?.channelTitle||item.title}</strong><small>{item.genre}</small></span></span>
   <span className="lg-now"><strong>{info?.state==="live"?info.title:current?.title??(item.selectedLiveId&&!directSelectedItem(item,kids)?"Live no YouTube":"Transmissão")}</strong><small>{item.selectedLiveId&&!directSelectedItem(item,kids)?(info?.state==="live"?"● Live na última consulta":info?message(info):"Verificar disponibilidade ao selecionar"):current?time(current.start)+" – "+time(current.stop):"Grade não disponível"}</small>{current&&<span className="lg-progress"><span style={{width:Math.max(0,Math.min(100,(now-current.start)/(current.stop-current.start)*100))+"%"}}/></span>}</span>
   {!grid&&<span className="lg-next">{next.length?next.map(n=><span key={n.start}><strong>{n.title}</strong><small>{time(n.start)}</small></span>):<small>Sem programação futura informada</small>}</span>}
  </button>
 })}
 </div></section>;
}
