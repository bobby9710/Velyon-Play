import {useEffect,useMemo,useRef,useState} from "react";
import {Heart,Bookmark,MessageCircle,Share2,ChevronUp,ChevronDown,Send,X,Trash2,Plus,Clapperboard,Volume2,VolumeX} from "lucide-react";
import type {Item} from "./catalog";
import type {Profile} from "./profiles";
import {apiFetch} from "./apiBase";
import {drivePreview} from "./communitySource";
import {loadYouTubeApi} from "./EmbeddedPlayer";
import "./shorts.css";

type Clip={id:string;title:string;author:string;image:string;youtubeId?:string;stream?:string};
type Social={liked:boolean;saved:boolean;likes:number;count:number;comments:{id:string;name:string;text:string;mine:boolean;created:number}[]};
const tabs=["Para você","Comunidade","Salvos"];
const deepLink=new URLSearchParams(location.search).get("short");
function Media({clip,next,muted,sound}:{clip:Clip;next:()=>void;muted:boolean;sound:()=>void}){
  const frame=useRef<HTMLIFrameElement>(null);
  const advance=useRef(next);advance.current=next;
  const [error,fail]=useState(false);
  const yt=clip.youtubeId,drive=drivePreview(clip.stream);
  useEffect(()=>{
    const f=frame.current;
    if(!yt||!f)return;
    let disposed=false,player:{destroy:()=>void}|undefined;
    void loadYouTubeApi().then(api=>{
      if(disposed)return;
      player=new api.Player(f,{events:{
        onReady:()=>{},onAutoplayBlocked:()=>{},
        onStateChange:e=>{if(!disposed&&e.data===0)advance.current()}
      }});
    }).catch(()=>{});
    return ()=>{disposed=true;player?.destroy()};
  },[yt]);
  if(error)return <button onClick={next}>Vídeo indisponível · Próximo</button>;
  if(yt||drive)return <iframe ref={frame} title={clip.title} allowFullScreen allow="autoplay; encrypted-media; fullscreen; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin"
    src={yt?"https://www.youtube.com/embed/"+yt+"?autoplay=1&mute=1&playsinline=1&enablejsapi=1&rel=0&origin="+encodeURIComponent(location.origin):drive}/>;
  return <><video playsInline autoPlay muted={muted} src={clip.stream} poster={clip.image} onEnded={next} onError={()=>fail(true)}
    onClick={e=>{const v=e.currentTarget;if(v.paused)void v.play().catch(()=>{});else v.pause()}}/>
    <button className="vs-sound" aria-label={muted?"Ativar som":"Silenciar"} onClick={sound}>{muted?<VolumeX/>:<Volume2/>}</button></>;
}

export default function Shorts({profile,catalog,savedOnly,upload}:{profile:Profile;catalog?:Item[];savedOnly:boolean;upload:()=>void}){
  const url="/api/community?shorts=1&profile="+encodeURIComponent(profile.id);
  const [tab,setTab]=useState(savedOnly?2:0),[remote,setRemote]=useState<Clip[]>([]),[extra,setExtra]=useState<Clip[]>([]);
  const [saved,setSaved]=useState<string[]>([]),[index,setIndex]=useState(0),[page,setPage]=useState(0);
  const [compact,setCompact]=useState(()=>matchMedia("(max-width:960px)").matches);
  const [ready,setReady]=useState(false),[more,setMore]=useState(false),[retry,reload]=useState(0);
  const [social,setSocial]=useState<Social>(),[panel,show]=useState(false),[message,setMessage]=useState("");
  const [busy,setBusy]=useState(false),[notice,tell]=useState(""),[muted,mute]=useState(true);
  const [direction,dir]=useState(1),[visible,setVisible]=useState(!document.hidden);
  const root=useRef<HTMLElement>(null),locked=useRef(0),touch=useRef(0),generation=useRef(0);
  const local=useMemo(()=>catalog?.filter(i=>i.genre==="Shorts"&&(i.youtubeId||i.stream)).map(i=>({...i,author:"Velyon Comunidade"}))||[],[catalog]);
  const clips=useMemo(()=>{
    const byId=new Map([...extra,...remote,...local].map(v=>[v.id,v]));
    if(tab===2)return saved.flatMap(id=>byId.get(id)||[]);
    if(tab===1)return local;
    const feed:Clip[]=[];
    for(let i=0;i<Math.max(remote.length,local.length);i++){
      if(local[i])feed.push(local[i]);
      if(remote[i])feed.push(remote[i]);
    }
    const unique=Array.from(new Map(feed.map(v=>[v.youtubeId||v.id,v])).values());
    if(deepLink){
      const target=byId.get(deepLink);
      if(target)return [target,...unique.filter(v=>v.id!==target.id)];
    }
    return unique;
  },[local,remote,extra,saved,tab]);
  const current=clips[Math.min(index,clips.length-1)],id=current?.id;
  const endpoint=url+"&clip="+encodeURIComponent(id||"");
  useEffect(()=>{setTab(savedOnly?2:0);setIndex(0)},[savedOnly]);
  useEffect(()=>{
    const controller=new AbortController();
    apiFetch(url+"&page="+page,{signal:controller.signal}).then(async r=>{
      if(!r.ok)throw Error();
      const data=await r.json();
      if(controller.signal.aborted)return;
      setRemote(old=>page?[...old,...data.clips]:data.clips);
      setMore(data.more);
      if(!page){setExtra(data.extra);setSaved(data.savedIds)}
    }).catch(()=>{if(!controller.signal.aborted)tell("Não foi possível atualizar o feed.")})
      .finally(()=>{if(!controller.signal.aborted)setReady(true)});
    return ()=>controller.abort();
  },[url,page,retry]);
  useEffect(()=>{
    root.current?.focus({preventScroll:true});
    const media=matchMedia("(max-width:960px)");
    const resize=()=>setCompact(media.matches);
    media.addEventListener("change",resize);
    const changed=()=>setVisible(!document.hidden);
    document.addEventListener("visibilitychange",changed);
    return ()=>{document.removeEventListener("visibilitychange",changed);media.removeEventListener("change",resize)};
  },[]);
  useEffect(()=>{
    if(!tab&&more&&clips.length-index<5){setMore(false);setPage(n=>n+1)}
  },[tab,more,index,clips.length]);
  useEffect(()=>{
    const seq=++generation.current;
    setSocial(undefined);setBusy(false);setMessage("");show(false);
    if(!id)return;
    const controller=new AbortController();
    apiFetch(endpoint,{signal:controller.signal}).then(async r=>{
      if(!r.ok)throw Error();
      const value=await r.json();
      if(generation.current===seq)setSocial(value);
    }).catch(()=>{if(!controller.signal.aborted)tell("Não foi possível carregar as interações.")});
    const next=clips[index+1];
    if(next?.image)new Image().src=next.image;
    return ()=>controller.abort();
  },[endpoint]);
  useEffect(()=>{if(notice){const t=setTimeout(()=>tell(""),3200);return ()=>clearTimeout(t)}},[notice]);
  async function act(action:string,value?:boolean,commentId?:string){
    if(busy||!social)return;
    const seq=generation.current;
    setBusy(true);
    if(action==="liked")setSocial({...social,liked:!!value,likes:social.likes+(value?1:-1)});
    try{
      const response=await apiFetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,value,id:commentId,text:message,name:profile.name})});
      const data=await response.json();
      if(!response.ok)throw Error(data.error||"Tente novamente.");
      if(action==="saved"){
        if(!value&&tab===2)setIndex(n=>Math.min(n,Math.max(0,clips.length-2)));
        setSaved(old=>value?[id,...old.filter(v=>v!==id)]:old.filter(v=>v!==id));
        tell(value?"Salvo nos favoritos":"Removido dos favoritos");
      }
      if(seq===generation.current){setSocial(data);if(action==="comment")setMessage("")}
    }catch(e){if(seq===generation.current){setSocial(social);tell((e as Error).message||"Tente novamente.")}}
    finally{if(seq===generation.current)setBusy(false)}
  }
  function move(step:number){
    if(!clips.length||panel||busy)return;
    dir(step);setIndex((Math.min(index,clips.length-1)+step+clips.length)%clips.length);
  }
  async function share(){
    const link=current.youtubeId?"https://www.youtube.com/watch?v="+current.youtubeId:"https://velyon-play.vercel.app/?short="+encodeURIComponent(id);
    try{
      if(navigator.share)await navigator.share({title:current.title,url:link});
      else{await navigator.clipboard.writeText(link);tell("Link copiado")}
    }catch(e){if((e as Error).name!=="AbortError")window.prompt("Copie o link",link)}
  }
  return <section className="vs-feed" aria-label="Shorts" ref={root} tabIndex={-1}
    onKeyDown={e=>{
      if(e.key==="Escape"&&panel){show(false);root.current?.focus();return}
      if(panel||e.target instanceof HTMLInputElement)return;
      if(["ArrowDown","ArrowUp","PageUp","PageDown"].includes(e.key)){e.preventDefault();move(e.key.endsWith("Down")?1:-1)}
    }}
    onWheel={e=>{if(panel||Math.abs(e.deltaY)<12||Date.now()<locked.current)return;locked.current=Date.now()+480;move(Math.sign(e.deltaY))}}
    onTouchStart={e=>{touch.current=e.touches[0].clientY}}
    onTouchEnd={e=>{const delta=touch.current-e.changedTouches[0].clientY;if(Math.abs(delta)>45)move(Math.sign(delta))}}>
    <header className="vs-head"><h1><Clapperboard/> Shorts</h1>
      <div>{tabs.map((t,i)=><button data-focusable key={t} aria-pressed={tab===i} onClick={()=>{setTab(i);setIndex(0);show(false)}}>{t}</button>)}</div>
      <button data-focusable className="vs-add" onClick={upload} aria-label="Enviar um Short"><Plus size={18}/><span>Enviar</span></button>
    </header>
    {!current?<div className="vs-empty">{!ready?<div className="vs-loader" role="status">Carregando Shorts…</div>:<>
      <Bookmark size={35}/><h2>{tab===2?"Nenhum Short salvo":tab===1?"Ainda não há Shorts da comunidade":"Sem vídeos disponíveis"}</h2>
      <button onClick={()=>{if(tab){setTab(0);setIndex(0)}else{setReady(false);setPage(0);reload(n=>n+1)}}}>{tab?"Explorar Shorts":"Tentar novamente"}</button></>}</div>:
    <div className="vs-layout">
      <div className="vs-column" key={id} style={{"--step":direction} as React.CSSProperties}>
        <div className="vs-media" style={{backgroundImage:'url('+JSON.stringify(current.image)+')'}}>
          {visible&&!(compact&&panel)&&<Media clip={current} next={()=>move(1)} muted={muted} sound={()=>mute(!muted)}/>}
        </div>
        <div className="vs-meta"><strong title={current.title}>{current.title}</strong><span>{current.author}{current.youtubeId?" · YouTube":""}</span></div>
      </div>
      <div className="vs-actions">
        <button data-focusable disabled={busy||!social} aria-label="Curtir" aria-pressed={!!social?.liked} onClick={()=>act("liked",!social?.liked)}><Heart fill={social?.liked?"currentColor":"none"}/>{social?.likes??"–"}</button>
        <button data-focusable aria-label="Comentários" onClick={()=>show(!panel)}><MessageCircle/>{social?.count??"–"}</button>
        <button data-focusable disabled={busy||!social} aria-label="Salvar nos favoritos" aria-pressed={!!social?.saved} onClick={()=>act("saved",!social?.saved)}><Bookmark fill={social?.saved?"currentColor":"none"}/>{social?.saved?"Salvo":"Salvar"}</button>
        <button data-focusable onClick={share} aria-label="Compartilhar"><Share2/>Compartilhar</button>
        <button data-focusable aria-label="Anterior" onClick={()=>move(-1)}><ChevronUp/></button>
        <button data-focusable aria-label="Próximo" onClick={()=>move(1)}><ChevronDown/></button>
      </div>
      {panel&&<aside className="vs-comments" aria-label="Comentários do Velyon">
        <header><strong>Comentários · {social?.count??0}</strong><button autoFocus aria-label="Fechar comentários" onClick={()=>{show(false);root.current?.focus()}}><X/></button></header>
        <div>{social?.comments.length===0&&<p>Seja o primeiro a comentar.</p>}
        {social?.comments.map(c=><article key={c.id}><b>{c.name}</b> <small>{new Date(c.created).toLocaleDateString("pt-BR")}</small>
          {c.mine&&<button aria-label="Excluir meu comentário" disabled={busy} onClick={()=>act("delete",undefined,c.id)}><Trash2 size={16}/></button>}<p>{c.text}</p></article>)}</div>
        <form onSubmit={e=>{e.preventDefault();if(message.trim())void act("comment")}}>
          <input aria-label="Comentário" maxLength={400} value={message} onChange={e=>setMessage(e.target.value)} placeholder="Escreva um comentário…"/>
          <button disabled={!message.trim()||busy||!social} aria-label="Publicar comentário"><Send size={20}/></button>
        </form>
      </aside>}
    </div>}
    {notice&&<div role="status" className="vs-notice">{notice}</div>}
  </section>
}
