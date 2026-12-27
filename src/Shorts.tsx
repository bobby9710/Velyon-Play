import {topics,topicName,preference,ageLabels} from "./kidsTopics";
import {useEffect,useMemo,useRef,useState} from "react";
import {FlaskConical,Leaf,HeartPulse,Palette,Footprints,Globe,Film,BookText,Star,BookOpen,Trophy,Smile,Music,Heart,Bookmark,ChevronUp,ChevronDown,Plus,Clapperboard,Volume2,VolumeX,Play,Pause,Repeat,Maximize,Minimize} from "lucide-react";
import type {Item} from "./catalog";
import {kidsAge,kidsYoutubeAllowed,profileKey,type Profile} from "./profiles";
import {shortsCaptionsOff,kidsShortsCaptionsOff} from "./youtubeCaptions";
import {apiFetch} from "./apiBase";
import {drivePreview} from "./communitySource";
import {loadYouTubeApi} from "./EmbeddedPlayer";
import {remoteKey,tvPlatform} from "./tvPlatform";
import {setShortsGestureRegion,setShortsFullscreen,setShortsVolumeSync} from "./nativePlayer";
import {Capacitor} from "@capacitor/core";
import "./shorts.css";

type Clip={id:string;title:string;author:string;image:string;youtubeId?:string;stream?:string;category?:string;ages?:number[]};
type Social={liked:boolean;saved:boolean;likes:number;count:number;comments:{id:string;name:string;text:string;mine:boolean;created:number}[]};
const tabs=["Para você","Comunidade","Salvos"];
const kidsIcons=[Star,Bookmark,BookOpen,Music,FlaskConical,BookText,Leaf,HeartPulse,Palette,Footprints,Smile,Globe,Film,Trophy];
const kidsTabs=["Para você","Salvos",...topics];
const deepLink=new URLSearchParams(location.search).get("short");
// A non-behavioral local counter rotates the existing curated list, without tracking views.
function rotate<T>(items:T[],offset:number):T[]{
  if(items.length<2)return items;
  const i=offset%items.length;
  return [...items.slice(i),...items.slice(0,i)];
}
function kidsList(remote:Clip[],tab:number,saved:string[],entry:number){
  if(tab===1)return saved.flatMap(id=>remote.find(v=>v.id===id)||[]);
  const home=rotate(remote,entry);
  if(tab===0)return home;
  const filtered=rotate(remote.filter(v=>v.category===kidsTabs[tab]),entry);
  return filtered.length>1&&filtered[0]?.id===home[0]?.id?rotate(filtered,1):filtered;
}
type YTPlayer=InstanceType<Awaited<ReturnType<typeof loadYouTubeApi>>["Player"]>;
function Media({clip,next,auto,muted,sound,visible,kids=false,kidsControls,adultControls,deviceVolume,fullscreenControl}:{deviceVolume:number|null;adultControls?:(play:React.ReactNode,sound:React.ReactNode)=>React.ReactNode;fullscreenControl:React.ReactNode;kidsControls?:(play:React.ReactNode,sound:React.ReactNode)=>React.ReactNode;clip:Clip;next:()=>void;auto:boolean;muted:boolean;sound:(muted:boolean)=>void;visible:boolean;kids?:boolean}){
  const mount=useRef<HTMLDivElement>(null);
  const video=useRef<HTMLVideoElement>(null);
  const mediaBox=useRef<HTMLDivElement>(null);
  const [onScreen,setOnScreen]=useState(false);
  useEffect(()=>{
    const el=mediaBox.current;if(!el)return;
    if(!window.IntersectionObserver){setOnScreen(true);return}
    const observer=new IntersectionObserver(entries=>setOnScreen(entries[0]?.intersectionRatio>0.5),{threshold:[0,.5,.51,1]});
    observer.observe(el);return ()=>observer.disconnect();
  },[]);
  const canPlay=visible&&onScreen;
  const player=useRef<YTPlayer|null>(null);
  const yt=clip.youtubeId,drive=drivePreview(clip.stream);
  const advance=useRef({next,auto,muted,clip,sound});advance.current={next,auto,muted,clip,sound};
  const switchClip=useRef<(()=>void)|null>(null);
  const [failedId,setFailedId]=useState<string|null>(null),[endedId,setEndedId]=useState<string|null>(null);
  const error=failedId===clip.id,ended=endedId===clip.id;
  const [playing,setPlaying]=useState(false),[ready,setReady]=useState(false),[nativeControls,setNativeControls]=useState(false);
  const youtube=!!yt;
  const deviceVolumeRef=useRef(deviceVolume);deviceVolumeRef.current=deviceVolume;
  useEffect(()=>{
    if(kids||deviceVolume===null)return;
    if(ready&&player.current)try{player.current.setVolume(deviceVolume)}catch{}
    if(video.current)video.current.volume=deviceVolume/100;
  },[deviceVolume,kids,canPlay]);
  useEffect(()=>{
    const host=mount.current;
    if(!youtube||!host||!canPlay||ended||error)return;
    // Retain a single visible iframe across YouTube clips; do not cover its UI.
    let disposed=false,apiReady=false,fallback=false,started=false,mutedRetry=false;
    let active=advance.current.clip;
    let kidsFocusStarted=false,kidsFocusFrame=0,kidsFocusTimer=0;
    const captionPolicy=kids?kidsShortsCaptionsOff:shortsCaptionsOff;
    let captionsOff=captionPolicy(),playbackCaptionChecked=false;
    let captionTimers:number[]=[],kidsAutoplayTimer=0;
    const clearKidsAutoplay=()=>{if(kidsAutoplayTimer)window.clearTimeout(kidsAutoplayTimer);kidsAutoplayTimer=0};
    const clearCaptions=()=>{captionTimers.forEach(t=>window.clearTimeout(t));captionTimers=[]};
    const clearKidsFocus=()=>{
      if(kidsFocusFrame)cancelAnimationFrame(kidsFocusFrame);
      if(kidsFocusTimer)window.clearTimeout(kidsFocusTimer);
      kidsFocusFrame=kidsFocusTimer=0;
    };
    const checkCaptions=(p:YTPlayer)=>{
      clearCaptions();
      captionsOff(p);
      // The module may arrive after the first PLAYING event.
      captionTimers=[250,800,1600,3000].map(ms=>window.setTimeout(()=>{
        if(!disposed&&active.id===advance.current.clip.id)captionsOff(p);
      },ms));
    };
    const frame=document.createElement("iframe");
    frame.title=active.title;frame.allowFullscreen=true;frame.tabIndex=-1;
    if(kids)frame.setAttribute("sandbox","allow-scripts allow-same-origin allow-presentation");
    frame.allow="autoplay; encrypted-media; fullscreen; picture-in-picture";
    frame.referrerPolicy="strict-origin-when-cross-origin";
    const embed=(id:string,controls=0)=>(kids?"https://www.youtube-nocookie.com/embed/":"https://www.youtube.com/embed/")+id+"?autoplay=1&mute="+(advance.current.muted?1:0)+"&playsinline=1&controls="+controls+(controls===0?"&disablekb=1&fs=0":"")+"&enablejsapi=1&rel=0&origin="+encodeURIComponent(location.origin);
    frame.src=embed(active.youtubeId!);
    host.replaceChildren(frame);
    const beginKidsFocusRelease=(p:YTPlayer)=>{
      if(kidsFocusStarted)return;
      kidsFocusStarted=true;
      const clipId=active.id;
      const release=()=>{
        if(disposed||active.id!==clipId||advance.current.clip.id!==clipId||p.getPlayerState?.()!==1)return true;
        if(document.activeElement!==frame)return false;
        frame.blur();
        host.closest<HTMLElement>(".vs-kids")?.focus({preventScroll:true});
        return true;
      };
      // Android WebView may give the iframe focus after the PLAYING callback.
      // Keep the original immediate release and, only if it could not happen,
      // retry in a very short bounded startup window. A successful release
      // never schedules another attempt, so later manual focus is preserved.
      if(release())return;
      kidsFocusFrame=requestAnimationFrame(()=>{
        kidsFocusFrame=0;
        if(!release())kidsFocusTimer=window.setTimeout(()=>{kidsFocusTimer=0;release()},120);
      });
    };
    const cancelFocusOnInteraction=()=>clearKidsFocus();
    if(kids){
      document.addEventListener("pointerdown",cancelFocusOnInteraction,true);
      document.addEventListener("keydown",cancelFocusOnInteraction,true);
    }
    setReady(false);setNativeControls(false);setPlaying(false);
    const sync=()=>{
      const desired=advance.current.clip;
      if(disposed||!desired.youtubeId||active.id===desired.id||!apiReady&&!fallback)return;
      active=desired;frame.title=desired.title;started=false;mutedRetry=false;kidsFocusStarted=false;
      clearCaptions();clearKidsAutoplay();clearKidsFocus();captionsOff=captionPolicy();playbackCaptionChecked=false;
      if(fallback){frame.src=embed(desired.youtubeId,1);return}
      const p=player.current;
      if(!p)return;
      try{
        // Loading within the same player keeps its existing playback preferences.
        p.loadVideoById(desired.youtubeId);
        if(!kids)checkCaptions(p);
      }catch{
        // Do not keep a stale video playing when the SDK cannot switch clips.
        setFailedId(desired.id);
      }
    };
    switchClip.current=sync;
    void loadYouTubeApi().then(api=>{
      if(disposed)return;
      player.current=new api.Player(frame,{events:{
        onReady:e=>{
          if(disposed)return;
          apiReady=true;setReady(true);
          // Do not issue volume/play commands at every start: the embed already requests autoplay.
          // Preserve the player's existing audible volume, only changing it when necessary.
          if(advance.current.muted){
            if(e.target.isMuted?.()===false)e.target.mute?.();
          }else{
            if(e.target.isMuted?.()===true)e.target.unMute();
            if(e.target.getVolume?.()===0&&(kids||deviceVolumeRef.current===null))e.target.setVolume(75);
          }
          if(!kids&&deviceVolumeRef.current!==null)e.target.setVolume(deviceVolumeRef.current);
          if(active.id!==advance.current.clip.id)sync();else if(!kids)checkCaptions(e.target);
        },
        onApiChange:e=>{if(!disposed&&active.id===advance.current.clip.id&&(!kids||playbackCaptionChecked))captionsOff(e.target)},
        onError:()=>{if(!disposed&&active.id===advance.current.clip.id)setFailedId(active.id)},
        onAutoplayBlocked:e=>{
          if(disposed||e.target.getPlayerState?.()===1)return;
          const retry=()=>{
            if(disposed||e.target.getPlayerState?.()===1)return;
            if(!advance.current.muted&&!mutedRetry){
              // Browser policy can require silent autoplay; keep the real sound button available.
              mutedRetry=true;
              advance.current.sound(true);
              e.target.mute?.();e.target.setVolume(0);e.target.playVideo();
            }else setPlaying(false);
          };
          if(!kids){retry();return}
          // The privacy-enhanced player may emit a blocked event while its next
          // clip is already starting. Wait briefly and cancel on PLAYING or navigation.
          clearKidsAutoplay();
          const clipId=active.id;
          kidsAutoplayTimer=window.setTimeout(()=>{
            kidsAutoplayTimer=0;
            if(active.id!==clipId||advance.current.clip.id!==clipId||e.target.getPlayerState?.()===3)return;
            retry();
          },300);
        },
        onStateChange:e=>{
          if(disposed||active.id!==advance.current.clip.id)return;
          if(e.data===1){
            if(kids){
              clearKidsAutoplay();
              beginKidsFocusRelease(e.target);
            }
            started=true;
            if(!playbackCaptionChecked){
              // A video may buffer before PLAYING; begin a fresh bounded
              // startup window here, not only when the iframe is ready.
              playbackCaptionChecked=true;captionsOff=captionPolicy();checkCaptions(e.target);
            }else captionsOff(e.target);
            setPlaying(true);
          }
          if(e.data===2||e.data===0){if(kids)clearKidsFocus();setPlaying(false)}
          if(e.data===0&&started){
            started=false;
            if(advance.current.auto)advance.current.next();else if(kids)setEndedId(active.id);else{e.target.seekTo(0,true);e.target.playVideo()}
          }
        }
      }});
    }).catch(()=>{
      if(!disposed){
        if(kids)setFailedId(advance.current.clip.id);
        else{fallback=true;active=advance.current.clip;setNativeControls(true);frame.title=active.title;frame.src=embed(active.youtubeId!,1)}
      }
    });
    return ()=>{disposed=true;clearCaptions();clearKidsAutoplay();clearKidsFocus();if(kids){document.removeEventListener("pointerdown",cancelFocusOnInteraction,true);document.removeEventListener("keydown",cancelFocusOnInteraction,true)}switchClip.current=null;try{player.current?.destroy()}catch{}player.current=null;host.replaceChildren()};
  },[youtube,canPlay,ended,error,kids]);
  useEffect(()=>{setFailedId(null);setEndedId(null);switchClip.current?.()},[clip.id,yt]);
  function toggle(){
    if(yt){const p=player.current;if(!p)return;if(playing)p.pauseVideo();else p.playVideo()}
    else if(video.current){if(video.current.paused)void video.current.play().catch(()=>{});else video.current.pause()}
  }
  function toggleSound(){
    if(yt&&player.current){
      const p=player.current;
      if(muted){
        p.unMute();
        if(p.getVolume?.()===0)p.setVolume(75);
        // Unmuting an already playing clip must not send another play command.
        if(p.getPlayerState?.()!==1&&!playing)p.playVideo();
      }else p.mute?p.mute():p.setVolume(0);
    }
    sound(!muted);
  }
  useEffect(()=>{
    const el=video.current;
    if(!el||!canPlay||error||ended)return;
    let cancelled=false;
    void el.play().catch(()=>{
      if(cancelled)return;
      if(!el.muted){el.muted=true;advance.current.sound(true);void el.play().catch(()=>{if(!cancelled)setPlaying(false)})}
      else setPlaying(false);
    });
    return ()=>{cancelled=true};
  },[canPlay,clip.id,error,ended]);
  const replay=<button data-focusable className="vs-replay" aria-label={error?"Vídeo indisponível · Próximo":"Assistir novamente"} title={error?"Vídeo indisponível · Próximo":"Assistir novamente"} onClick={()=>{if(error){setFailedId(null);next()}else{setEndedId(null);setPlaying(false)}}}>{error?<ChevronDown size={18}/>:<Play size={18}/>}<span>{error?"Próximo":"Repetir"}</span></button>;
  const play=<button className="vs-play-button" data-focusable disabled={!canPlay||!!yt&&!ready} aria-label={playing?"Pausar":"Reproduzir"} title={playing?"Pausar":"Reproduzir"} onClick={toggle}>{playing?<Pause size={19}/>:<Play size={19}/>}</button>;
  const volume=<button data-focusable disabled={!canPlay||error||ended||!!yt&&!ready} aria-label={muted?"Ativar som":"Silenciar"} title={muted?"Ativar som":"Silenciar"} onClick={toggleSound}>{muted?<VolumeX size={19}/>:<Volume2 size={19}/>}</button>;
  return <>
    <div ref={mediaBox} className="vs-media" style={{backgroundImage:'url('+JSON.stringify(clip.image)+')'}}>
      {canPlay&&!error&&!ended&&(yt?<div className="vs-iframe" ref={mount}/>:drive?<iframe title={clip.title} tabIndex={-1} allowFullScreen allow="autoplay; encrypted-media; fullscreen; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" src={drive}/>:<video ref={video} playsInline muted={muted} loop={!auto} src={clip.stream} poster={clip.image} onEnded={()=>{if(auto)next()}} onError={()=>setFailedId(clip.id)}
      onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onClick={toggle}/>)}
    </div>
    <div className="vs-meta" title={kids?"Arraste para trocar de vídeo":undefined}>
      <div className="vs-description"><strong title={clip.title}>{clip.title}</strong><span>{clip.author}{yt&&!kids?" · YouTube":""}</span></div>
      {fullscreenControl}
    </div>
    {kidsControls?.(error||ended?replay:play,volume)}
    {adultControls?.(canPlay&&(error||ended)?replay:!drive&&!nativeControls?play:null,!yt&&!drive?volume:null)}
  </>;
}

export default function Shorts({profile,catalog,savedOnly,upload,kidsHeader,menuOpen=false}:{menuOpen?:boolean;kidsHeader?:React.ReactNode;profile:Profile;catalog?:Item[];savedOnly:boolean;upload:()=>void}){
  const kids=profile.kids===true;
  const age=kids?kidsAge(profile.id):0;
  const allowed=!kids||kidsYoutubeAllowed();
  const options=kids?kidsTabs:tabs;
  const savedTab=kids?1:2;
  const url=kids?"/api/community?shorts=1&kids=1":"/api/community?shorts=1&profile="+encodeURIComponent(profile.id);
  const entryKey=profileKey(kids?"velyon-kids-shorts-entry":"velyon-shorts-entry");
  const [entry]=useState(()=>{try{const value=Number(localStorage.getItem(entryKey));return Number.isSafeInteger(value)&&value>=0?value:0}catch{return 0}});
  useEffect(()=>{try{localStorage.setItem(entryKey,String((entry+1)%1000000))}catch{}},[entry,entryKey]);
  const [offline,setOffline]=useState(false);
  const [tab,setTab]=useState(savedOnly?2:0),[remote,setRemote]=useState<Clip[]>([]),[extra,setExtra]=useState<Clip[]>([]);
  const [saved,setSaved]=useState<string[]>(()=>{if(kids)try{const value=JSON.parse(localStorage.getItem(profileKey("velyon-kids-shorts-saved"))||"[]");return Array.isArray(value)?value.filter((id:unknown)=>typeof id==="string").slice(0,200):[]}catch{}return []}),[index,setIndex]=useState(0),[page,setPage]=useState(0);
  const [ready,setReady]=useState(false),[more,setMore]=useState(false),[retry,reload]=useState(0);
  const [social,setSocial]=useState<Social>();
  const [deviceVolume,setDeviceVolume]=useState<number|null>(null);
  const [busy,setBusy]=useState(false),[notice,tell]=useState(""),[muted,mute]=useState(false);
  const [direction,dir]=useState(1),[visible,setVisible]=useState(!document.hidden);
  const [fullscreen,setFullscreen]=useState(false);
  const fullscreenOwned=useRef(false);
  const kidsFullscreen=kids&&fullscreen;
  const wasKidsFullscreen=useRef(false);
  const autoKey=profileKey(kids?"velyon-kids-shorts-auto":"velyon-shorts-auto");
  const [auto,setAuto]=useState(()=>{try{return kids?localStorage.getItem(autoKey)==="1":localStorage.getItem(autoKey)!=="0"}catch{return !kids}});
  useEffect(()=>{
    const sync=()=>{try{
      setAuto(kids?localStorage.getItem(autoKey)==="1":localStorage.getItem(autoKey)!=="0");
      if(kids)setSaved(JSON.parse(localStorage.getItem(profileKey("velyon-kids-shorts-saved"))||"[]"));
    }catch{}};
    window.addEventListener("velyon-account-state",sync);
    return()=>window.removeEventListener("velyon-account-state",sync);
  },[kids,autoKey]);
  useEffect(()=>{try{localStorage.setItem(autoKey,auto?"1":"0")}catch{}},[auto,autoKey]);
  useEffect(()=>{if(kids)try{localStorage.setItem(profileKey("velyon-kids-shorts-saved"),JSON.stringify(saved))}catch{}},[kids,saved]);
  const root=useRef<HTMLElement>(null),locked=useRef(0),gesture=useRef<{id:number;x:number;y:number}|undefined>(undefined),suppressClick=useRef(0),generation=useRef(0);
  const local=useMemo(()=>kids?[]:rotate(catalog?.filter(i=>i.genre==="Shorts"&&(i.youtubeId||i.stream)).map(i=>({...i,author:"Velyon Comunidade"}))||[],entry),[catalog,kids,entry]);
  const clips=useMemo(()=>{
    if(kids){
      if(!allowed)return [];
      return kidsList(remote,tab,saved,entry);
    }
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
  },[local,remote,extra,saved,tab,kids,allowed,savedTab,options,entry]);
  const current=clips[Math.min(index,clips.length-1)],id=current?.id;
  const volumeActive=!kids&&!!id&&visible&&!menuOpen;
  useEffect(()=>{
    if(!volumeActive)return;
    const sync=(e:Event)=>{
      const value=(e as CustomEvent).detail;
      if(typeof value==="number"&&Number.isFinite(value)&&value>=0&&value<=100)setDeviceVolume(value);
    };
    window.addEventListener("velyon-shorts-volume",sync);
    void setShortsVolumeSync(true);
    return()=>{window.removeEventListener("velyon-shorts-volume",sync);void setShortsVolumeSync(false)};
  },[volumeActive]);
  const selection=useRef({id,tab,saved,index});
  selection.current={id,tab,saved,index};
  const endpoint=url+"&clip="+encodeURIComponent(id||"");
  // The player iframe must remain interactive; only the Android host can detect
  // a vertical swipe which begins inside it, without an overlay over YouTube.
  const iframeClip=!!current?.youtubeId||!!drivePreview(current?.stream);
  useEffect(()=>{
    if(!iframeClip||!id||menuOpen||!visible)return;
    const stage=root.current?.querySelector<HTMLElement>(".vs-media");
    if(!stage)return;
    let frame=0;
    const update=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{
      const rect=stage.getBoundingClientRect();
      void setShortsGestureRegion(stage.querySelector("iframe")&&rect.width>0&&rect.height>0?rect:undefined);
    })};
    const resize=new ResizeObserver(update),mutation=new MutationObserver(update);
    resize.observe(stage);mutation.observe(stage,{childList:true,subtree:true});
    window.addEventListener("resize",update);window.addEventListener("scroll",update,true);stage.parentElement?.addEventListener("animationend",update);
    update();
    return()=>{cancelAnimationFrame(frame);resize.disconnect();mutation.disconnect();window.removeEventListener("resize",update);window.removeEventListener("scroll",update,true);stage.parentElement?.removeEventListener("animationend",update);void setShortsGestureRegion()};
  },[iframeClip,id,menuOpen,visible,fullscreen]);
  function exitFullscreen(){
    setFullscreen(false);
    void setShortsFullscreen(false);
    if(fullscreenOwned.current&&document.fullscreenElement)void document.exitFullscreen().catch(()=>{});
    fullscreenOwned.current=false;
  }
  function toggleFullscreen(){
    if(fullscreen){exitFullscreen();return}
    setFullscreen(true);
    if(Capacitor.getPlatform()==="android")void setShortsFullscreen(true,kids);
    else if(!document.fullscreenElement&&document.documentElement.requestFullscreen){
      fullscreenOwned.current=true;
      void document.documentElement.requestFullscreen({navigationUI:"hide"}).catch(()=>{fullscreenOwned.current=false});
    }
  }
  useEffect(()=>{
    const exit=()=>exitFullscreen();
    const changed=()=>{if(fullscreenOwned.current&&!document.fullscreenElement){fullscreenOwned.current=false;setFullscreen(false)}};
    window.addEventListener("velyon-shorts-exit",exit);
    document.addEventListener("fullscreenchange",changed);
    return()=>{window.removeEventListener("velyon-shorts-exit",exit);document.removeEventListener("fullscreenchange",changed);if(fullscreenOwned.current&&document.fullscreenElement)void document.exitFullscreen().catch(()=>{});void setShortsFullscreen(false)};
  },[]);
  useEffect(()=>{if(!current&&fullscreen)exitFullscreen()},[current,fullscreen]);
  useEffect(()=>{
    if(kidsFullscreen)root.current?.focus({preventScroll:true});
    else if(wasKidsFullscreen.current)root.current?.querySelector<HTMLButtonElement>(".vs-fullscreen-toggle")?.focus({preventScroll:true});
    wasKidsFullscreen.current=kidsFullscreen;
  },[kidsFullscreen]);
  useEffect(()=>{setTab(!kids&&savedOnly?2:0);setIndex(0)},[savedOnly,kids]);
  useEffect(()=>{
    if(!allowed){setReady(true);return}
    const controller=new AbortController();
    apiFetch(url+"&page="+page,{signal:controller.signal}).then(async r=>{
      if(!r.ok)throw Error();
      const data=await r.json();
      if(controller.signal.aborted)return;
      const received:Clip[]=Array.isArray(data.clips)?data.clips:[];
      const validated=kids?received.filter(v=>v&&typeof v.youtubeId==="string"&&/^[-\w]{11}$/.test(v.youtubeId)&&v.id==="yt-"+v.youtubeId&&topicName(v.category)&&!v.stream&&Array.isArray(v.ages)&&v.ages.includes(age))
        .map(v=>({...v,category:topicName(v.category)}))
        .sort((a,b)=>preference(a.author,age)-preference(b.author,age)):received;
      const ordered=kids?validated:rotate(validated,entry);
      if(kids){
        const current=selection.current;
        const nextIndex=kidsList(ordered,current.tab,current.saved,entry).findIndex(v=>v.id===current.id);
        if(current.id)setIndex(nextIndex>=0?nextIndex:0);
      }
      setRemote(old=>page?[...old,...ordered]:ordered);
      setMore(!kids&&data.more);
      setOffline(!!data.offline);
      if(!page&&!kids){setExtra(data.extra);setSaved(data.savedIds)}
    }).catch(()=>{if(!controller.signal.aborted){setOffline(true);if(kids){setRemote([]);setIndex(0)}tell("Não foi possível atualizar o feed.")}})
      .finally(()=>{if(!controller.signal.aborted)setReady(true)});
    return ()=>controller.abort();
  },[url,page,retry,kids,allowed,entry,age]);
  // Recheck server moderation for an already open Kids feed without tracking views.
  useEffect(()=>{
    if(!kids||!allowed)return;
    const refresh=()=>{if(!document.hidden)reload(n=>n+1)};
    const timer=window.setInterval(refresh,30000);
    document.addEventListener("visibilitychange",refresh);
    return ()=>{window.clearInterval(timer);document.removeEventListener("visibilitychange",refresh)};
  },[kids,allowed]);
  useEffect(()=>{
    root.current?.focus({preventScroll:true});
    const changed=()=>setVisible(!document.hidden);
    document.addEventListener("visibilitychange",changed);
    return ()=>document.removeEventListener("visibilitychange",changed);
  },[]);
  useEffect(()=>{
    if(!tab&&more&&clips.length-index<5){setMore(false);setPage(n=>n+1)}
  },[tab,more,index,clips.length]);
  useEffect(()=>{
    const seq=++generation.current;
    setSocial(undefined);setBusy(false);
    if(!id||kids)return;
    const controller=new AbortController();
    apiFetch(endpoint,{signal:controller.signal}).then(async r=>{
      if(!r.ok)throw Error();
      const value=await r.json();
      if(generation.current===seq)setSocial(value);
    }).catch(()=>{if(!controller.signal.aborted)tell("Não foi possível carregar as interações.")});
    const next=clips[index+1];
    if(next?.image)new Image().src=next.image;
    return ()=>controller.abort();
  },[endpoint,kids,id]);
  useEffect(()=>{if(notice){const t=setTimeout(()=>tell(""),3200);return ()=>clearTimeout(t)}},[notice]);
  async function act(action:"liked"|"saved",value:boolean){
    if(kids){
      if(action==="saved"&&id){
        setSaved(old=>value?[id,...old.filter(v=>v!==id)].slice(0,200):old.filter(v=>v!==id));
        if(!value&&tab===savedTab)setIndex(n=>Math.min(n,Math.max(0,clips.length-2)));
        tell(value?"Salvo neste dispositivo":"Removido dos salvos");
      }
      return;
    }
    if(busy||!social)return;
    const seq=generation.current;
    setBusy(true);
    if(action==="liked")setSocial({...social,liked:!!value,likes:social.likes+(value?1:-1)});
    try{
      const response=await apiFetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,value,name:profile.name})});
      const data=await response.json();
      if(!response.ok)throw Error(data.error||"Tente novamente.");
      if(action==="saved"){
        if(!value&&tab===2)setIndex(n=>Math.min(n,Math.max(0,clips.length-2)));
        setSaved(old=>value?[id,...old.filter(v=>v!==id)]:old.filter(v=>v!==id));
        tell(value?"Salvo nos favoritos":"Removido dos favoritos");
      }
      if(seq===generation.current)setSocial(data)
    }catch(e){if(seq===generation.current){setSocial(social);tell((e as Error).message||"Tente novamente.")}}
    finally{if(seq===generation.current)setBusy(false)}
  }
  function move(step:number){
    if(clips.length<2)return;
    dir(step);setIndex(n=>(Math.min(n,clips.length-1)+step+clips.length)%clips.length);
    requestAnimationFrame(()=>{if(document.activeElement===document.body||document.activeElement instanceof HTMLIFrameElement)root.current?.focus({preventScroll:true})});
  }
  // A swipe is emitted once, on release, by the native gesture recognizer.
  const moveRef=useRef(move);moveRef.current=move;
  useEffect(()=>{
    const swipe=(event:Event)=>{const step=(event as CustomEvent).detail;if(step===1||step===-1){gesture.current=undefined;root.current?.focus({preventScroll:true});moveRef.current(step)}};
    window.addEventListener("velyon-shorts-swipe",swipe);
    return()=>window.removeEventListener("velyon-shorts-swipe",swipe);
  },[]);
  return <section className={"vs-feed"+(kids?" vs-kids":"")+(fullscreen?" vs-fullscreen":"")} aria-label={kids?"Shorts Kids":"Shorts"} ref={root} tabIndex={-1}
    onKeyDown={e=>{
      const key=remoteKey(e.nativeEvent);
      if((key==="Escape"||key==="GoBack")&&fullscreen){e.preventDefault();e.stopPropagation();exitFullscreen();return}
      if(e.target instanceof HTMLInputElement)return;
      if(tvPlatform()&&!kidsFullscreen&&e.target instanceof HTMLButtonElement&&["ArrowDown","ArrowUp"].includes(key))return;
      if(e.target===root.current&&key==="ArrowRight"){e.preventDefault();root.current?.querySelector<HTMLButtonElement>(kidsFullscreen?".vs-kids-fullscreen-exit":".vs-actions button:not(:disabled)")?.focus();return}
      if(["ArrowDown","ArrowUp","PageUp","PageDown","ChannelUp","ChannelDown"].includes(key)){
        e.preventDefault();e.stopPropagation();move(["ArrowDown","PageDown","ChannelDown"].includes(key)?1:-1);
      }
    }}
    onWheel={e=>{if(Math.abs(e.deltaY)<12||Date.now()<locked.current)return;locked.current=Date.now()+450;move(Math.sign(e.deltaY))}}
    onPointerDown={e=>{
      if(e.button!==0||!e.isPrimary||!(e.target instanceof Element)||e.target.closest("button,input,a,select,textarea,.vs-comments,.vs-head,iframe"))return;
      gesture.current={id:e.pointerId,x:e.clientX,y:e.clientY};
      try{e.target.setPointerCapture?.(e.pointerId)}catch{}
    }}
    onPointerUp={e=>{
      const start=gesture.current;gesture.current=undefined;
      if(!start||start.id!==e.pointerId)return;
      const delta=start.y-e.clientY;
      if(Math.abs(delta)>45&&Math.abs(delta)>Math.abs(start.x-e.clientX)){
        suppressClick.current=Date.now()+350;move(Math.sign(delta));
      }
    }}
    onPointerCancel={()=>{gesture.current=undefined}}
    onClickCapture={e=>{if(e.target instanceof Element&&e.target.closest(".vs-media video")&&Date.now()<suppressClick.current){e.preventDefault();e.stopPropagation();suppressClick.current=0}}}>
    {kidsFullscreen&&<div className="vs-kids-fullscreen-bar">
      <button data-focusable className="vs-kids-fullscreen-exit" type="button" aria-label="Sair da tela cheia" title="Sair da tela cheia" onClick={exitFullscreen}><Minimize size={19}/></button>
    </div>}
    <header className="vs-head">
      {kids?<section className="vs-heading">{kidsHeader}<small>{ageLabels[age]} anos</small></section>:<h1><Clapperboard/> Shorts</h1>}
      <div className={kids?"vs-topics":undefined} onWheel={e=>{if(kids){e.stopPropagation();if(Math.abs(e.deltaY)>Math.abs(e.deltaX))e.currentTarget.scrollLeft+=e.deltaY}}}>{options.map((t,i)=>{
        const Icon=kidsIcons[i];
        return <button data-focusable key={t} onFocus={e=>{if(kids)e.currentTarget.scrollIntoView({block:"nearest",inline:"nearest"})}} aria-pressed={tab===i} onClick={()=>{setTab(i);setIndex(0)}}>{kids&&<Icon size={17} fill={i===0?"currentColor":"none"}/>}{t}</button>
      })}</div>
      {!kids&&<button data-focusable className="vs-add" onClick={upload} aria-label="Enviar um Short"><Plus size={18}/><span>Enviar</span></button>}
    </header>
    {!current?<div className="vs-empty">{!allowed?<><Clapperboard size={40}/><h2>Shorts Kids</h2><p>Peça ao responsável para permitir vídeos do YouTube nas configurações do Kids.</p></>:!ready?<div className="vs-loader" role="status">Carregando Shorts…</div>:<>
      <Bookmark size={35}/><h2>{tab===savedTab?"Nenhum Short salvo":!kids&&tab===1?"Ainda não há Shorts da comunidade":kids&&offline?"Catálogo infantil indisponível":"Sem vídeos disponíveis nesta seleção"}</h2>
      <button data-focusable onClick={()=>{if(tab){setTab(0);setIndex(0)}else{setReady(false);setPage(0);reload(n=>n+1)}}}>{tab?"Explorar Shorts":"Tentar novamente"}</button></>}</div>:
    <div className="vs-layout">
      <div className="vs-column" style={{"--step":direction} as React.CSSProperties}>
        <Media key={current.youtubeId?"youtube":current.id} clip={current} next={()=>move(1)} auto={auto&&clips.length>1} muted={muted} sound={mute} visible={visible} kids={kids} deviceVolume={deviceVolume}
          fullscreenControl={kidsFullscreen?null:<button data-focusable className="vs-fullscreen-toggle" type="button" aria-label={fullscreen?"Sair da tela cheia":"Tela cheia"} title={fullscreen?"Sair da tela cheia":"Tela cheia"} aria-pressed={fullscreen} onClick={toggleFullscreen}>{fullscreen?<Minimize size={19}/>:<Maximize size={19}/>}</button>}
          kidsControls={kids?(play,volume)=><>
            <div className="vs-actions" role="group" aria-label="Controles do Short">
              <button data-focusable aria-label="Salvar nos favoritos" title={saved.includes(id!)?"Remover dos salvos":"Salvar nos favoritos"} aria-pressed={saved.includes(id!)} onClick={()=>act("saved",!saved.includes(id!))}><Bookmark fill={saved.includes(id!)?"currentColor":"none"}/></button>
              <button data-focusable aria-label="Anterior" title="Short anterior" disabled={clips.length<2} onClick={()=>move(-1)}><ChevronUp/></button>
              {play}
              <button data-focusable aria-label="Próximo" title="Próximo Short" disabled={clips.length<2} onClick={()=>move(1)}><ChevronDown/></button>
              {volume}
            </div>
            <button data-focusable className="vs-kids-auto" aria-label="Rolagem automática" aria-pressed={auto} title={auto?"Desativar avanço automático":"Ativar avanço automático"} onClick={()=>setAuto(v=>!v)}><Repeat size={17}/></button>
          </>:undefined}
          adultControls={!kids?(play,volume)=><div className="vs-actions vs-adult-actions" role="group" aria-label="Controles do Short">
            <button data-focusable disabled={busy||!social} aria-label="Curtir" title="Curtir" aria-pressed={!!social?.liked} onClick={()=>act("liked",!social?.liked)}><Heart fill={social?.liked?"currentColor":"none"}/></button>
            <button data-focusable disabled={busy||!social} aria-label="Salvar nos favoritos" title={social?.saved?"Remover dos salvos":"Salvar nos favoritos"} aria-pressed={!!social?.saved} onClick={()=>act("saved",!social?.saved)}><Bookmark fill={social?.saved?"currentColor":"none"}/></button>
            <button data-focusable aria-label="Anterior" title="Short anterior" disabled={clips.length<2} onClick={()=>move(-1)}><ChevronUp/></button>
            {play}
            <button data-focusable aria-label="Próximo" title="Próximo Short" disabled={clips.length<2} onClick={()=>move(1)}><ChevronDown/></button>
            <button data-focusable className="vs-auto" aria-label="Rolagem automática" aria-pressed={auto} title={auto?"Desativar avanço automático":"Ativar avanço automático"} onClick={()=>setAuto(v=>!v)}><Repeat/></button>
            {volume}
          </div>:undefined}/>
      </div>
    </div>}
    {notice&&<div role="status" className="vs-notice">{notice}</div>}
  </section>
}
