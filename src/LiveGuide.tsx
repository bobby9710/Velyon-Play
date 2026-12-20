import {useEffect,useRef,useState} from "react";
import {Play,Radio,Volume2,ArrowLeft,RefreshCw,Tv} from "lucide-react";
import type {Item} from "./catalog";
import {programmesFor,type Programme} from "./epg";
import {apiFetch} from "./apiBase";
import type {LiveResult} from "./selectedLive";
import {loadYouTubeApi} from "./EmbeddedPlayer";
import "./live-guide.css";

async function resolve(item:Item,kids:boolean,signal:AbortSignal):Promise<LiveResult>{
 const response=await apiFetch("/api/music?live=1&"+new URLSearchParams({id:item.selectedLiveId!,kids:kids?"1":"0"}),{cache:"no-store",signal});
 const data=await response.json();
 if(!response.ok||data.state!=="live")return {state:["offline","limited"].includes(data.state)?data.state:"unavailable",logo:data.logo,channelTitle:data.channelTitle,message:data.message};
 if(!/^[\w-]{11}$/.test(data.videoId))return {state:"unavailable"};
 return data;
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
 return !result?"Verificando transmissão…":result.message??(result.state==="offline"?"Sem live ativa confirmada neste momento.":result.state==="limited"?"Limite de consultas atingido. Tente mais tarde.":"Não foi possível confirmar a transmissão.");
}
function ChannelLogo({item,logo,kids}:{item:Item;logo?:string;kids:boolean}){
 const [failed,setFailed]=useState(false);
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
 const source=logo||remote||item.image;
 useEffect(()=>setFailed(false),[source]);
 return <span ref={node} className="lg-logo">{source&&!failed?<img src={source} alt="" loading="lazy" onError={()=>setFailed(true)}/>:<span>{item.title.split(/\s+/).slice(0,2).map(w=>w[0]).join("").toUpperCase()}</span>}</span>;
}
function HlsPreview({item}:{item:Item}){
 const video=useRef<HTMLVideoElement>(null),[error,setError]=useState(false),[blocked,setBlocked]=useState(false);
 useEffect(()=>{
  const node=video.current;if(!node||!item.stream)return;
  let disposed=false,engine:{destroy:()=>void}|undefined;
  const fail=()=>{if(!disposed)setError(true)};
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
  return()=>{disposed=true;engine?.destroy();node.removeEventListener("error",fail);node.pause();node.removeAttribute("src");node.load()};
 },[item.id,item.stream]);
 function enableSound(){
  const node=video.current;if(!node)return;
  node.muted=false;
  void node.play().then(()=>setBlocked(false)).catch(()=>{node.muted=true;setBlocked(true)});
 }
 return <><video ref={video} playsInline aria-label={"Prévia de "+item.title}/>{error?<span className="lg-preview-message">Prévia indisponível</span>:blocked&&<div className="lg-playback-status"><button data-focusable onClick={enableSound}><Volume2 size={16}/> Ativar som da prévia</button></div>}</>;
}
function YoutubeFrame({videoId,muted,onEnd,preview=false}:{videoId:string;muted:boolean;onEnd:()=>void;preview?:boolean}){
 const ref=useRef<HTMLIFrameElement>(null),end=useRef(onEnd);
 const player=useRef<{playVideo:()=>void;unMute:()=>void;mute?:()=>void;getPlayerState:()=>number;destroy:()=>void}|undefined>(undefined);
 const [ready,setReady]=useState(false);
 const [state,setState]=useState<"loading"|"playing"|"blocked"|"stalled">("loading");
 end.current=onEnd;
 useEffect(()=>{
  const frame=ref.current;if(!frame)return;
  let active=true;
  setState("loading");setReady(false);
  const timeout=window.setTimeout(()=>{if(active)setState(old=>old==="playing"?old:"stalled")},10000);
  void loadYouTubeApi().then(api=>{
   if(!active)return;
   player.current=new api.Player(frame,{events:{
    onReady:e=>{if(!active)return;player.current=e.target;setReady(true);if(muted)e.target.mute?.();else if(preview)e.target.unMute();e.target.playVideo()},
    onAutoplayBlocked:()=>{if(active)setState("blocked")},
    onError:()=>{if(active)end.current()},
    onStateChange:e=>{
     if(!active)return;
     if(e.data===api.PlayerState.PLAYING){window.clearTimeout(timeout);setState("playing")}
     else if(e.data===api.PlayerState.ENDED)end.current();
     else if(e.data===api.PlayerState.PAUSED&&!muted)setState("blocked");
    }
   }});
  }).catch(()=>{/* Keep the standard iframe available if the API cannot initialize. */});
  return()=>{active=false;window.clearTimeout(timeout);const p=player.current;player.current=undefined;p?.destroy()};
 },[videoId,muted]);
 function start(){
  if(ready&&player.current){player.current.unMute();player.current.playVideo();return}
  // Focus the original iframe controls when the API is unavailable.
  ref.current?.focus();
 }
 return <><iframe ref={ref} title="Transmissão ao vivo no YouTube" src={"https://www.youtube-nocookie.com/embed/"+videoId+"?autoplay=1&mute="+(muted?"1":"0")+"&playsinline=1&rel=0&enablejsapi=1&origin="+encodeURIComponent(location.origin)} allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowFullScreen/>
 {!muted&&state!=="playing"&&<div className="lg-playback-status" role="status">{!preview&&<span>{state==="loading"?"Conectando ao YouTube…":state==="blocked"?"A reprodução automática foi pausada.":"A transmissão foi localizada, mas o vídeo ainda não iniciou."}</span>}<button data-focusable onClick={start}><Volume2 size={16}/> {ready?(preview?"Ativar som da prévia":"Reproduzir com som"):(preview?"Iniciar prévia":"Acessar controles do YouTube")}</button></div>}
 {muted&&state==="stalled"&&<span className="lg-preview-message">A prévia ainda não iniciou</span>}</>;
}
export function SelectedLivePlayer({item,kids=false,onClose,onChannel}:{item:Item;kids?:boolean;onClose:()=>void;onChannel?:(delta:number)=>void}){
 const [attempt,setAttempt]=useState(0);
 return <LiveSession key={attempt} item={item} kids={kids} onClose={onClose} onChannel={onChannel} retry={()=>setAttempt(a=>a+1)}/>;
}
function LiveSession({item,kids,onClose,onChannel,retry}:{item:Item;kids:boolean;onClose:()=>void;onChannel?:(delta:number)=>void;retry:()=>void}){
 const result=useLive(item,kids,true),[ended,setEnded]=useState(false);
 return <div className="player-overlay lg-player"><header><button data-focusable autoFocus onClick={onClose}><ArrowLeft/> Voltar</button><strong>{item.title}</strong>{onChannel&&<><button data-focusable onClick={()=>onChannel(-1)}>Anterior</button><button data-focusable onClick={()=>onChannel(1)}>Próximo</button></>}</header>
 {result?.state==="live"&&result.videoId&&!ended?<YoutubeFrame key={result.videoId} videoId={result.videoId} muted={false} onEnd={()=>setEnded(true)}/>:<div className="lg-player-empty"><Tv size={44}/><h2>{ended?"Transmissão encerrada ou indisponível":message(result)}</h2><button data-focusable className="secondary" onClick={retry}><RefreshCw size={17}/> Buscar live atual</button></div>}
 </div>;
}
const time=(n:number)=>new Date(n).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"});
export default function LiveGuide({items,guide,now,kids=false,disabled=false,play,grid=false}:{items:Item[];guide:Map<string,Programme[]>;now:number;kids?:boolean;disabled?:boolean;play:(i:Item)=>void;grid?:boolean}){
 const [focus,setFocus]=useState<string>(),[active,setActive]=useState<string>(),[visible,setVisible]=useState(!document.hidden),[ended,setEnded]=useState(false);
 const [details,setDetails]=useState<Record<string,LiveResult>>({});
 const section=useRef<HTMLElement>(null),stageNode=useRef<HTMLDivElement>(null),[inView,setInView]=useState(true);
 useEffect(()=>{const node=section.current;if(!node||!("IntersectionObserver" in window))return;const observer=new IntersectionObserver(([entry])=>setInView(entry.isIntersecting));observer.observe(node);return()=>observer.disconnect()},[]);
 useEffect(()=>{const node=stageNode.current;if(!node||!("ResizeObserver" in window))return;const update=()=>section.current?.style.setProperty("--lg-stage-height",node.offsetHeight+"px");const observer=new ResizeObserver(update);observer.observe(node);update();return()=>observer.disconnect()},[]);
 const selected=items.find(i=>i.id===focus);
 const preview=items.find(i=>i.id===active);
 useEffect(()=>{const f=()=>setVisible(!document.hidden);document.addEventListener("visibilitychange",f);return()=>document.removeEventListener("visibilitychange",f)},[]);
 useEffect(()=>{setActive(undefined);setEnded(false);if(!selected||disabled||!visible||!inView)return;const timer=setTimeout(()=>setActive(selected.id),700);return()=>clearTimeout(timer)},[selected?.id,disabled,visible,inView]);
 const live=useLive(preview,kids,!!preview&&!disabled&&visible&&inView);
 useEffect(()=>{if(preview&&live)setDetails(old=>({...old,[preview.id]:live}))},[preview?.id,live]);
 const stage=selected;
 const programmes=stage?programmesFor(guide,stage.epgId):[];
 const current=programmes.find(p=>p.start<=now&&p.stop>now);
 return <section className="lg-guide" onBlur={e=>{if(e.relatedTarget&&!e.currentTarget.contains(e.relatedTarget))setFocus(undefined)}} ref={section}>
 <div className="lg-stage" ref={stageNode}>
  <div className="lg-stage-copy"><span className="lg-kicker"><Radio size={16}/> {kids?"TV INFANTIL":"TV AO VIVO"}</span><h2>{stage?live?.channelTitle||stage.title:"Escolha um canal"}</h2><p>{stage?(live?.state==="live"?live.title:current?.title||stage.genre):"Passe o cursor ou navegue com o controle para visualizar a prévia com som."}</p>{stage&&<button data-focusable className="primary" onClick={()=>play(stage)}><Play size={17}/> Assistir canal</button>}</div>
  <div className="lg-preview">
   {preview&&!disabled&&visible&&inView&&preview.id===selected?.id?(preview.selectedLiveId?(live?.state==="live"&&live.videoId&&!ended?<YoutubeFrame key={live.videoId} videoId={live.videoId} muted={false} preview onEnd={()=>setEnded(true)}/>:<span className="lg-preview-message">{ended?"Prévia encerrada":message(live)}</span>):preview.stream?<HlsPreview key={preview.id} item={preview}/>:<span className="lg-preview-message">Prévia não disponível para esta fonte</span>):<span className="lg-preview-message"><Tv size={30}/> Prévia ao selecionar</span>}
  </div>
 </div>
 <div className={grid?"lg-grid":"lg-rows"}>
 {!grid&&<div className="lg-head"><span>CANAL</span><span>AGORA</span><span>A SEGUIR</span></div>}
 {items.map(item=>{
  const p=programmesFor(guide,item.epgId).filter(p=>p.stop>now),current=p.find(p=>p.start<=now),next=p.filter(p=>p.start>now).slice(0,2),info=details[item.id];
  return <button key={item.id} data-focusable className={"lg-row"+(selected?.id===item.id?" lg-focused":"")} onPointerMove={event=>{if(event.pointerType==="mouse")setFocus(item.id)}} onFocus={()=>setFocus(item.id)} onClick={()=>play(item)} aria-label={"Assistir "+item.title}>
   <span className="lg-channel"><ChannelLogo item={item} logo={info?.logo} kids={kids}/><span><strong>{info?.channelTitle||item.title}</strong><small>{item.genre}</small></span></span>
   <span className="lg-now"><strong>{info?.state==="live"?info.title:current?.title??(item.selectedLiveId?"Live no YouTube":"Transmissão")}</strong><small>{item.selectedLiveId?(info?.state==="live"?"● Live na última consulta":info?message(info):"Verificar disponibilidade ao selecionar"):current?time(current.start)+" – "+time(current.stop):"Grade não disponível"}</small>{current&&<span className="lg-progress"><span style={{width:Math.max(0,Math.min(100,(now-current.start)/(current.stop-current.start)*100))+"%"}}/></span>}</span>
   {!grid&&<span className="lg-next">{next.length?next.map(n=><span key={n.start}><strong>{n.title}</strong><small>{time(n.start)}</small></span>):<small>Sem programação futura informada</small>}</span>}
  </button>
 })}
 </div></section>;
}
