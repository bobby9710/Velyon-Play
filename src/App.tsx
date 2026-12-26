import {useSmartReconnect} from "./useSmartReconnect";
import {usePlaybackFullscreen,type PlaybackScreen} from "./usePlaybackFullscreen";
import type {DriveCueSource} from "./autoDriveEpisodeCues";
import {useDriveChapterCues} from "./useDriveChapterCues";
import {useChapterCues} from "./useChapterCues";
import {mergeRecognizedCues} from "./episodeRecognition";
import {apiFetch,apiUrl} from "./apiBase";
import {managedVtt,trackLabel,type ManagedPlayback,type ManagedTrackInfo} from "./managedPlayback";
import {refreshLivePriorities} from "./livePriorityClient";
import LiveSources from "./admin/LiveSources";
import {liveIdentity} from "./liveIdentity";
import {useChannelLogos,ChannelArtwork,logoKey} from "./channelLogos";
import {useSmartLiveZoom} from "./liveVideoFit";
import LiveGuide,{SelectedLivePlayer} from "./LiveGuide";
import {directSelectedItem,selectedLiveItems,selectedStation} from "./selectedLive";
import {officialStation,withOfficialChannels,channelCategory,channelCategories} from "./officialLive";
import {observeLive,useLiveHealth,freshLive,liveLabels} from "./liveHealth";
import AccountLogoutButton from "./AccountLogoutButton";
import CatalogArtwork from "./CatalogArtwork";
import {metadataLinks} from "./metadataSources";
import {ListMusic,Minimize2,Users,GalleryVerticalEnd as ShortsIcon} from "lucide-react";
import {drivePreview} from "./communitySource";
import {Fullscreen,Minimize} from "lucide-react";
import {updateMusic} from "./music/library";
import { applyDriveEdits, parseDriveEdits } from "./driveEdits";
import PlaybackLoader from "./PlaybackLoader";
import { useProfileSync } from "./profileSync";
import type { ReactNode } from "react";
import { uniqueWorks,relatedWorks,genreKey,cleanInterests,discoveryInterestKey } from "./discovery";
import {rankSearch,type SearchKind} from "./discoverySearch";
import {useDiscoverySearch} from "./useDiscoverySearch";
import { buildHome, isShort, isMusic, isDorama } from "./homeShelves";
import HomeRows, { LoadingPosters } from "./HomeRows";

import { TitleArt, EpisodeGuide, RelatedTitles } from "./TitleDetails";
import { flushSync } from "react-dom";
import { lazy, Suspense, useEffect,useLayoutEffect,useRef,useState,useMemo,useCallback } from "react";
import type { SettingsSection } from "./SettingsScreen";
import { readSpotlightSettings, saveSpotlightSettings, type SpotlightSettings } from "./spotlightSettings";
import { recordPlayback, sourceHostname } from "./playbackMetrics";
import { activeProfile, kidsAge, kidsYoutubeAllowed, profileKey, profiles, switchProfile } from "./profiles";
import { eligibleForKids, kidsItems, kidsMediaKey, kidsCategoryOf, kidsMusicalItems, kidsMusicMix, shuffleMusicQueue, readKidsApprovals, saveKidsApprovals } from "./kidsCatalog";
import KidsExit from "./KidsExit";
import KidsBrowse, {KidsCategoryNav} from "./KidsBrowse";
import { readRevisions, saveRevisions } from "./catalogRevisions";
import { useSharedCatalog } from "./useSharedCatalog";
import EpisodeActions from "./EpisodeActions";
import{Gamepad2,Scissors,Globe,SlidersHorizontal,Home,Tv,Radio,Music,Clapperboard,Layers,Search,Heart,History,Settings,Play,Shuffle,Info,ChevronRight,X,Menu,ArrowLeft,Sparkles}from"lucide-react";
import type Hls from"hls.js";import {sourcesFor,episodesFor,sourceWorked,sourceFailed} from "./sources";import {mergeCatalogs} from "./mergeCatalogs";import {usePlaybackSource} from "./usePlaybackSource";import SamsungPlayer,{samsungAvailable} from "./SamsungPlayer";import {initTV,remoteKey,tvPlatform} from "./tvPlatform";import {Pause,RotateCcw,RotateCw,Maximize,Volume2,VolumeX} from "lucide-react";import {nativePlay,setLiveRemoteMode,setLiveDisplayMode} from "./nativePlayer";import {usePlaybackDisplay} from "./usePlaybackDisplay";import {useMobileVideoRotation} from "./useMobileVideoRotation";import { useTouchSwipe } from "./useTouchSwipe";import {App as NativeApp} from "@capacitor/app";import {Capacitor} from "@capacitor/core";import{type Item}from"./catalog";import {useCatalog} from "./remoteCatalog";import {useLivePlaylists} from "./useLivePlaylists";import {useGuide,GuideSettings,programmesFor} from "./epg";
import {channelInScope,liveCatalog,type ChannelScope} from "./liveCatalog";
import {isAnimeBroadcast} from "./iptv";
import {catalogTitle, isCompleteTitle} from "./vodCatalog";
import VideoTools from "./VideoTools";
import DrivePreviewPlayer, { drivePlaybackSources } from "./DrivePlayer";
import { useDriveCatalog } from "./driveCatalog";

import {MiniPlayer} from "./music/MiniPlayer";
import EmbeddedPlayer, { isYouTubeReady, youtubePosition } from "./EmbeddedPlayer";
import HomeSpotlight from "./HomeSpotlight";
import ProfileAvatar from "./ProfileAvatar";
import { moveDirectionalFocus } from "./directionalFocus";
import LiveSchedule from "./LiveSchedule";
import ResumeShelf from "./ResumeShelf";
import { resumeGroup, resumeCandidates, dismissalKey, isResumeDismissed } from "./experience";
const DiscoveryInterests=lazy(()=>import("./DiscoveryInterests"));
const KidsWelcome=lazy(()=>import("./KidsWelcome"));
const MusicPage = lazy(() => import("./music/MusicPage"));
const RadioScreen = lazy(() => import("./RadioScreen"));
const SettingsScreen = lazy(() => import("./SettingsScreen"));
const CloudDriveSettings = lazy(() => import("./CloudDriveSettings"));
const CatalogEditor = lazy(() => import("./CatalogEditor"));
const Community = lazy(()=>import("./Community"));
const SharedCatalogAdmin = lazy(() => import("./SharedCatalogAdmin"));
const KidsGames=lazy(()=>import("./KidsGames"));
const Shorts=lazy(()=>import("./Shorts"));
const CATALOG_CATEGORIES=[{id:"Filmes",icon:Clapperboard},{id:"Séries",icon:Layers},{id:"Doramas",icon:Globe},{id:"Animes",icon:Sparkles},{id:"Curtas",icon:Scissors}];
const isCatalogPage=(page:string)=>page==="Catálogo"||CATALOG_CATEGORIES.some(category=>category.id===page);
const NAV=[{id:"Início",icon:Home},{id:"TV ao Vivo",icon:Tv},{id:"Rádio",icon:Radio},{id:"Catálogo",icon:Layers},{id:"Shorts",icon:ShortsIcon},{id:"Música",icon:Music},{id:"Pesquisar",icon:Search},{id:"Favoritos",icon:Heart},{id:"Histórico",icon:History},{id:"Configurações",icon:Settings},{id:"Comunidade",icon:Users},{id:"Admin",icon:SlidersHorizontal}];
const HOME_CATEGORIES=["Filmes","Séries","Animes","Doramas","Curtas"].map(id=>CATALOG_CATEGORIES.find(item=>item.id===id)!).concat(["TV ao Vivo","Rádio","Música","Shorts"].map(id=>NAV.find(item=>item.id===id)!));
function OfficialChannelLink({ item }: { item: Item }) {
  const address = officialStation(item.officialLiveId)?.sourcePage || liveCatalog.find(channel => channel.id === item.id)?.sourcePage;
  return address ? <a className="secondary" data-focusable href={address} target="_blank" rel="noreferrer">
    Abrir site da emissora
  </a> : null;
}
const iconUrl = import.meta.env.BASE_URL + "favicon.svg";
const saved = (key: string): string[] => {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
  } catch { return []; }
};
const saveList = (key: string, value: string[]) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
};
function formatDuration(minutes: number) {
  const seconds = Math.round(minutes * 60);
  return Math.floor(seconds / 60) + " min" + (seconds % 60 ? " " + (seconds % 60) + " s" : "");
}
function normalize(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

function episodeCode(item: Item) {
  return item.season && item.episode
    ? "S" + String(item.season).padStart(2, "0") + "E" + String(item.episode).padStart(2, "0")
    : "";
}

function progressOf(id:string){try{return Math.max(0,Number(localStorage.getItem(profileKey("velyon-progress-" + id)))||0)}catch{return 0}}
function Brand(){return <div className="brand"><img className="brand-icon" src={iconUrl} alt=""/><span>Velyon <b>Play</b></span></div>}
type TrackPreference = { lang?: string; name?: string };
type NativeAudioTrack={enabled:boolean;language?:string;label?:string};
type NativeAudioTrackList=EventTarget&ArrayLike<NativeAudioTrack>;
function nativeAudioTracks(video:HTMLVideoElement|undefined|null){
  return (video as (HTMLVideoElement&{audioTracks?:NativeAudioTrackList})|undefined|null)?.audioTracks;
}

function trackPreference(kind: "audio" | "subtitle"): TrackPreference | "off" | undefined {
  try { return JSON.parse(localStorage.getItem(profileKey("velyon-track-" + kind)) || "null") ?? undefined; }
  catch { return undefined; }
}
function rememberTrack(kind: "audio" | "subtitle", track: TrackPreference | "off") {
  const preference = track === "off" ? track : track.lang ? { lang: track.lang } : { name: track.name };
  try { localStorage.setItem(profileKey("velyon-track-" + kind), JSON.stringify(preference)); } catch {}
}
function Player({item,managed,episodePicker,onClose,onPrevious,onNext,nextTitle,autoAdvance,onChannel,refresh,onNativeFallback,onDirectFailure,screen,cueSeason=[]}:{item:Item;screen?:PlaybackScreen;cueSeason?:DriveCueSource[];managed?:ManagedPlayback;episodePicker?:ReactNode;onClose:()=>void;onPrevious?:()=>void;onNext?:()=>void;nextTitle?:string;autoAdvance:boolean;onChannel?:(delta:number)=>void;refresh?:()=>Promise<void>;onNativeFallback?:()=>void;onDirectFailure?:()=>void}){const live=item.kind==="Canal"&&!item.demo;const swipe=useTouchSwipe(live?()=>onChannel?.(-1):onPrevious,live?()=>onChannel?.(1):onNext);const ref=useRef<HTMLVideoElement>(null);const [ended,setEnded]=useState(false);const completed=useRef(false);const {source,attempt,confirm,reject,retry,refreshing}=usePlaybackSource(item,"web",item.driveId?undefined:refresh,managed?[managed.url]:drivePlaybackSources(item));const recovery=useSmartReconnect(!!item.driveId&&!live,source,refreshing,retry);const chapterCues=useChapterCues(ref,source,!!item.seriesId&&!live);const [status,setStatus]=useState("Carregando…");const engine=useRef<Hls|null>(null),frame=useRef<HTMLDivElement>(null);const [clock,setClock]=useState(0),[duration,setDuration]=useState(0),[paused,setPaused]=useState(true),[muted,setMuted]=useState(false),[audio,setAudio]=useState<{id:number;name:string}[]>([]),[subs,setSubs]=useState<{id:number;name:string}[]>([]),[levels,setLevels]=useState<{id:number;name:string}[]>([]),[audioId,setAudioId]=useState(-1),[subId,setSubId]=useState(-1),[quality,setQuality]=useState(-1);const driveCues=useDriveChapterCues(source,!!item.driveId&&!!item.seriesId&&!live&&(!item.intro||item.creditsStart===undefined),source?{url:source,episode:item.episode,season:item.season}:undefined,cueSeason,item,duration>0&&!status);const subtitleChoice=useRef(-1);const managedAudio=useRef(0);const managedTrackElements=useRef<HTMLTrackElement[]>([]);const [resolution,setResolution]=useState(0);const [controlsVisible,setControlsVisible]=useState(true);const [fit,setFit]=useState<"auto"|"contain"|"cover">("auto");const fitZoom=useSmartLiveZoom(ref,item.kind==="Canal"||(!isMusic(item)&&fit==="auto"),source,attempt);const hideTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);function reveal(){setControlsVisible(true);clearTimeout(hideTimer.current);if(!paused&&!status)hideTimer.current=setTimeout(()=>{if(!frame.current?.querySelector("select:focus,input:focus"))setControlsVisible(false)},3000)}function toggleFullscreen(){if(screen){screen.toggle();return}try{if(document.fullscreenElement)void document.exitFullscreen().catch(()=>{});else void document.documentElement.requestFullscreen?.().catch(()=>{})}catch{}}useEffect(()=>{reveal();return()=>clearTimeout(hideTimer.current)},[paused,status]);useEffect(()=>{if(!tvPlatform())return;const key=(e:KeyboardEvent)=>{const k=remoteKey(e),v=ref.current;if(!v)return;if(k==="MediaPlayPause"){e.preventDefault();togglePlayback()}else if(k==="MediaPlay"){e.preventDefault();void v.play().catch(()=>{})}else if(k==="MediaPause"){e.preventDefault();v.pause()}else if(k==="MediaStop"){e.preventDefault();onClose()}else if(k==="MediaRewind"||k==="MediaFastForward"){e.preventDefault();seek(k==="MediaRewind"?-10:10)}else return;reveal()};window.addEventListener("keydown",key);return()=>window.removeEventListener("keydown",key)},[paused,status,onClose]);const fmt=(n:number)=>Math.floor(n/60)+":"+String(Math.floor(n%60)).padStart(2,"0");function seek(delta:number){const v=ref.current;if(v&&Number.isFinite(v.duration))v.currentTime=Math.max(0,Math.min(v.duration,v.currentTime+delta))}function togglePlayback(){const v=ref.current;if(v){if(v.paused)void v.play().catch(()=>setStatus("Não foi possível iniciar."));else v.pause()}}useEffect(()=>{const v=ref.current;if(!v||!source)return;let hls:Hls|undefined;let timer:ReturnType<typeof setTimeout>|undefined;let failures=0;let startup:ReturnType<typeof setTimeout>|undefined;let failed=false;let disposed=false;let started=false;let buffering=false;let lastAdvance=performance.now();let lastTime=v.currentTime;const attemptStarted=performance.now();const key=profileKey("velyon-progress-" + item.id);const converted=!!item.driveId&&source.endsWith("?convert=1");const sourceLabel=item.driveId?(item.cloudDrive?"Acervo na nuvem":"Drive local"):sourceHostname(source);const save=(preserve=false)=>{if(live||converted)return;if(Number.isFinite(v.duration)&&v.currentTime>0)try{if(completed.current||v.ended||!preserve&&v.duration-v.currentTime<5)localStorage.removeItem(key);else localStorage.setItem(key,String(v.currentTime))}catch{}};const restore=()=>{if(live||converted)return;try{const t=Number(localStorage.getItem(key));if(Number.isFinite(v.duration)&&t>0&&t<v.duration-5)v.currentTime=t}catch{}};const ready=()=>{if(failed)return;
if(!started) recordPlayback({kind:"início",source:sourceLabel,milliseconds:Math.round(performance.now()-attemptStarted)});
if(live&&!started)observeLive(item.id,item.title,"playing",Date.now(),source);
started=true;
buffering=false;clearTimeout(startup);startup=undefined;confirm(source);setStatus("")};const waiting=()=>{if(failed||v.ended||(started&&v.paused))return;
if(started && !buffering && !v.seeking && !v.paused) {
  buffering=true;
  recordPlayback({kind:"interrupção",source:sourceLabel});
}setStatus("Carregando…");startup??=setTimeout(error,15000)};const error=()=>{if(disposed||failed)return;failed=true;recordPlayback({kind:"falha",source:sourceLabel});clearTimeout(startup);save(true);if(live)observeLive(item.id,item.title,"failed",Date.now(),source);if(reject(source))setStatus("Carregando…");else {if(onDirectFailure){onDirectFailure();return}setStatus(live?"Canal indisponível no momento.":"Fonte indisponível. Verifique a conexão ou tente novamente.")}};startup=setTimeout(error,15000);const saveProgress=()=>save();v.addEventListener("loadedmetadata",restore);v.addEventListener("timeupdate",saveProgress);v.addEventListener("ended",saveProgress);const next=()=>{if(!live)setEnded(true)};v.addEventListener("ended",next);const progress=()=>{if(failed)return;if(v.videoWidth>0&&v.readyState>=2&&v.currentTime>lastTime+0.05){if(!live&&!v.seeking)recovery.advanced(v.currentTime-lastTime);lastTime=v.currentTime;lastAdvance=performance.now();if(!started||buffering)ready()}else if(v.currentTime<lastTime){lastTime=v.currentTime;lastAdvance=performance.now()}};const playing=()=>{lastAdvance=performance.now();lastTime=v.currentTime;if(!live)ready()};v.addEventListener("playing",playing);v.addEventListener("timeupdate",progress);v.addEventListener("waiting",waiting);v.addEventListener("stalled",waiting);const watchdog=(live||!!item.driveId)?setInterval(()=>{if(v.paused||document.hidden){lastAdvance=performance.now();return}if(performance.now()-lastAdvance>15000)error()},2000):undefined;const liveEnded=()=>{if(live)error()};v.addEventListener("ended",liveEnded);v.addEventListener("error",error);setStatus("Carregando…");
setAudio([]); setSubs([]); setLevels([]); setQuality(-1); setResolution(0);setSubId(-1);subtitleChoice.current=-1;
const nativeTracks=()=>managed?managedTrackElements.current.map(element=>element.track):Array.from(v.textTracks).filter(t=>t.kind==="subtitles"||t.kind==="captions");
const blobs:string[]=[];
if(managed){managedTrackElements.current=managed.subtitles.map((sub,i)=>{const element=document.createElement("track");element.kind="subtitles";element.label=trackLabel(sub.language,"Legenda "+(i+1));element.srclang=sub.language;const url=URL.createObjectURL(new Blob([sub.vtt||managedVtt(sub.cues||[])],{type:"text/vtt"}));blobs.push(url);element.src=url;v.append(element);return element;});}
const syncNativeTracks=()=>{if(hls)return;const tracks=nativeTracks();tracks.forEach((t,i)=>{t.mode=i===subtitleChoice.current?"showing":"disabled"});setSubs(tracks.map((t,id)=>({id,name:t.label||t.language||"Legenda "+(id+1)})))};
v.textTracks.addEventListener("addtrack",syncNativeTracks);v.addEventListener("loadedmetadata",syncNativeTracks);
const syncNativeAudio=()=>{if(hls)return;if(managed){setAudio(managed.audio.map((t,id)=>({id,name:trackLabel(t.language,"Áudio "+(id+1))})));setAudioId(managedAudio.current);return;}const tracks=Array.from(nativeAudioTracks(v)||[]);setAudio(tracks.map((t,id)=>({id,name:t.label||t.language||"Áudio "+(id+1)})));setAudioId(tracks.findIndex(t=>t.enabled))};
const nativeAudioList=nativeAudioTracks(v);
nativeAudioList?.addEventListener("addtrack",syncNativeAudio);nativeAudioList?.addEventListener("removetrack",syncNativeAudio);nativeAudioList?.addEventListener("change",syncNativeAudio);
v.addEventListener("loadedmetadata",syncNativeAudio);

const start = async () => {
  const isHls = /\.m3u8(?:$|[?#])/i.test(source);
  const nativeHls = v.canPlayType("application/vnd.apple.mpegurl");
  const preferNativeHls = nativeHls && (tvPlatform() || Capacitor.isNativePlatform() ||
    /AppleWebKit/i.test(navigator.userAgent) && !/Chrom(e|ium)|Edg|OPR/i.test(navigator.userAgent));
  const Hls = isHls && !preferNativeHls ? (await import("hls.js")).default : undefined;
  if (disposed || failed) return;
  if (Hls?.isSupported()) {
    const audioPreference = trackPreference("audio");
    hls = new Hls({
      maxBufferLength: live ? 8 : 20,
      maxMaxBufferLength: live ? 20 : 40,
      audioPreference: audioPreference === "off" ? undefined : audioPreference,
    });
    hls.subtitleDisplay = false;
engine.current=hls;const refresh=()=>{if(!hls)return;if(subtitleChoice.current===-1){hls.subtitleDisplay=false;if(hls.subtitleTrack!==-1)hls.subtitleTrack=-1}setAudio(hls.audioTracks.map((t,id)=>({id,name:t.name||t.lang||"Áudio "+(id+1)})));setSubs(hls.subtitleTracks.map((t,id)=>({id,name:t.name||t.lang||"Legenda "+(id+1)})));setLevels(hls.levels.map((t,id)=>({id,name:t.height?t.height+"p":"Qualidade "+(id+1)})));setAudioId(hls.audioTrack);setSubId(hls.subtitleDisplay ? hls.subtitleTrack : -1)};hls.on(Hls.Events.MANIFEST_PARSED,refresh);hls.on(Hls.Events.AUDIO_TRACKS_UPDATED,refresh);hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED,refresh);hls.on(Hls.Events.ERROR,(_,data)=>{if(!data.fatal)return;if([401,403,404,410].includes(data.response?.code ?? 0)||++failures>2){error();return}waiting();if(data.type===Hls.ErrorTypes.NETWORK_ERROR){clearTimeout(timer);timer=setTimeout(()=>hls?.startLoad(),500*failures)}else if(data.type===Hls.ErrorTypes.MEDIA_ERROR)hls?.recoverMediaError();else error()});hls.loadSource(source);hls.attachMedia(v);
  } else {
    v.src=managed?source+"&audio="+managedAudio.current:source;
  }
  void v.play().catch((cause: DOMException) => {
    if (disposed || failed) return;
    if (cause.name === "NotAllowedError") {
      clearTimeout(startup);
      setStatus("Pressione reproduzir para iniciar.");
    }
  });
};
void start().catch(error);
return()=>{disposed=true;clearTimeout(timer);clearTimeout(startup);save(failed);v.removeEventListener("loadedmetadata",restore);v.removeEventListener("timeupdate",saveProgress);v.removeEventListener("ended",saveProgress);v.removeEventListener("ended",next);clearInterval(watchdog);v.removeEventListener("ended",liveEnded);v.removeEventListener("timeupdate",progress);v.removeEventListener("playing",playing);v.removeEventListener("waiting",waiting);v.removeEventListener("stalled",waiting);v.removeEventListener("error",error);v.textTracks.removeEventListener("addtrack",syncNativeTracks);v.removeEventListener("loadedmetadata",syncNativeTracks);nativeAudioList?.removeEventListener("addtrack",syncNativeAudio);nativeAudioList?.removeEventListener("removetrack",syncNativeAudio);nativeAudioList?.removeEventListener("change",syncNativeAudio);v.removeEventListener("loadedmetadata",syncNativeAudio);managedTrackElements.current.forEach(el=>el.remove());managedTrackElements.current=[];blobs.forEach(url=>URL.revokeObjectURL(url));hls?.destroy();engine.current=null;v.pause();v.removeAttribute("src");v.load()}},[item.id,live,attempt,source]);
if(!source&&!refreshing&&(item.youtubeId||item.spallaLiveId))return <EmbeddedPlayer item={item} onClose={onClose} onPrevious={onPrevious} onNext={onNext} nextTitle={nextTitle} autoAdvance={autoAdvance} onChannel={onChannel}/>;
return <div className={"player-overlay premium-player"+(live?" live-player":!isMusic(item)?" vod-player":"")+(item.driveId?" drive-video":"")+(controlsVisible?"":" controls-hidden")} ref={frame} onPointerMove={reveal} onPointerDown={reveal} onTouchStart={swipe.onTouchStart} onTouchEnd={swipe.onTouchEnd} onTouchCancel={swipe.onTouchCancel} onKeyDown={reveal} onFocus={reveal}><header><button autoFocus data-focusable aria-label="Voltar" onClick={onClose}><ArrowLeft/><span className="live-control-text"> Voltar</span></button><strong>{item.title}</strong>{live&&<><span className="live-label">AO VIVO</span><button className="channel-skip" data-focusable aria-label="Canal anterior" title="Canal anterior" onClick={()=>onChannel?.(-1)}><ArrowLeft/><span className="live-control-text"> Anterior</span></button><button className="channel-skip" data-focusable aria-label="Próximo canal" title="Próximo canal" onClick={()=>onChannel?.(1)}><ChevronRight/><span className="live-control-text"> Próximo</span></button></>}<>{!live&&onPrevious&&<button data-focusable aria-label="Episódio anterior" onClick={onPrevious}><ArrowLeft/> Anterior</button>}{!live&&onNext&&<button data-focusable aria-label="Próximo episódio" onClick={onNext}>Próximo <ChevronRight/></button>}</>{episodePicker}<button data-focusable aria-label={screen?.mode==="native"||document.fullscreenElement?"Sair da tela cheia":screen?.mode==="viewport"?"Tentar tela cheia":"Tela cheia"} onClick={toggleFullscreen}><Maximize size={17}/><span className="live-control-text">{screen?.mode==="native"||document.fullscreenElement?"Sair da tela cheia":screen?.mode==="viewport"?"Tentar tela cheia":"Tela cheia"}</span></button><button data-focusable aria-label="Reconectar" onClick={recovery.manual}><RotateCw size={17}/><span className="live-control-text">Reconectar</span></button></header>{source?<><div className={"premium-stage"+(item.kind==="Canal"?" smart-live-stage":!isMusic(item)?" smart-vod-stage":"")}><video ref={ref} onVolumeChange={e=>setMuted(e.currentTarget.muted)} crossOrigin={item.cloudDrive?"use-credentials":undefined} style={{objectFit:item.kind==="Canal"||fit==="auto"?"contain":fit,transform:item.kind==="Canal"||fit==="auto"?`scale(${fitZoom})`:undefined}} autoPlay playsInline onClick={()=>{if(!controlsVisible)reveal();else togglePlayback()}} onPlay={()=>{setPaused(false);setEnded(false)}} onPause={()=>setPaused(true)} onTimeUpdate={e=>{setClock(e.currentTarget.currentTime);setResolution(e.currentTarget.videoHeight)}} onDurationChange={e=>setDuration(Number.isFinite(e.currentTarget.duration)?e.currentTarget.duration:0)}/></div>{!live&&<EpisodeActions key={item.id} item={{...item,...mergeRecognizedCues(mergeRecognizedCues(item,chapterCues),driveCues)}} position={clock} duration={duration} ended={ended} paused={paused||!!status}
  autoAdvance={autoAdvance} nextTitle={nextTitle} onSeek={time=>{if(ref.current)ref.current.currentTime=time}}
  onNext={onNext?()=>{completed.current=true;try{localStorage.removeItem(profileKey("velyon-progress-"+item.id))}catch{}onNext()}:undefined}/>}{status === "Carregando…" ? <PlaybackLoader/> : <div role="status" className="player-status">{status}</div>}<footer className="premium-controls" onBlur={reveal}>{!live&&<input aria-label="Progresso" type="range" min={0} max={duration||1} step={0.1} value={Math.min(clock,duration||1)} disabled={!duration} onChange={e=>{if(ref.current)ref.current.currentTime=Number(e.target.value)}}/>}<div className="premium-tools">
  {!live && <button aria-label="Retroceder 10 segundos" onClick={()=>seek(-10)}><RotateCcw size={20}/>10</button>}
  <button className="transport-play" aria-label={paused?"Reproduzir":"Pausar"} onClick={togglePlayback}>{paused?<Play size={21}/>:<Pause size={21}/>}</button>
  {!live && <button aria-label="Avançar 10 segundos" onClick={()=>seek(10)}><RotateCw size={20}/>10</button>}
  <span>{live?"Transmissão ao vivo":fmt(clock)+" / "+(duration?fmt(duration):"AO VIVO")}</span><button aria-label={muted?"Ativar som":"Silenciar"} onClick={()=>{if(ref.current)ref.current.muted=!ref.current.muted}}>{muted?<VolumeX/>:<Volume2/>}</button>{!live&&<VideoTools video={ref} persist={!isMusic(item)}/> }{audio.length>0&&<select data-focusable aria-label="Áudio" value={audioId} onChange={e=>{const n=Number(e.target.value);const hls=engine.current;
if(hls?.audioTracks[n]) {
  rememberTrack("audio", hls.audioTracks[n]);
  hls.audioTrack=n;
  setAudioId(n);
} else if(managed&&ref.current&&managed.audio[n]){
  const v=ref.current,t=v.currentTime,wasPlaying=!v.paused;
  if(n===managedAudio.current)return;
  managedAudio.current=n;setAudioId(n);
  v.addEventListener("loadedmetadata",()=>{v.currentTime=Math.min(t,v.duration||t);if(wasPlaying)void v.play().catch(()=>{});else v.pause()},{once:true});
  v.src=managed.url+"&audio="+n;v.load();
} else if(!hls&&ref.current) {
  const tracks=Array.from(nativeAudioTracks(ref.current)||[]);
  if(tracks[n]){
    tracks.forEach((t,i)=>{t.enabled=i===n});
    rememberTrack("audio",{lang:tracks[n].language,name:tracks[n].label});
    setAudioId(n);
  }
}}}>{audio.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select>}{subs.length>0&&<select data-focusable aria-label="Legendas" value={subId} onChange={e=>{const n=Number(e.target.value);const hls=engine.current;
if(hls && (n===-1 || hls.subtitleTracks[n])) {
  subtitleChoice.current=n;
  hls.subtitleTrack=n;
  hls.subtitleDisplay=n!==-1;
  setSubId(n);
}else if(!hls&&ref.current){
  subtitleChoice.current=n;
  (managed?managedTrackElements.current.map(el=>el.track):Array.from(ref.current.textTracks).filter(t=>t.kind==="subtitles"||t.kind==="captions")).forEach((t,i)=>{t.mode=i===n?"showing":"disabled"});
  setSubId(n);
}}}><option value={-1}>Sem legendas</option>{subs.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select>}{resolution>0&&<span className="video-resolution" title={item.sourceWidth&&item.sourceHeight?"Arquivo armazenado: "+item.sourceWidth+"×"+item.sourceHeight+" · reprodução: "+resolution+"p":"Resolução efetivamente reproduzida"}>{resolution}p{item.sourceHeight&&item.sourceHeight!==resolution?" / fonte "+item.sourceHeight+"p":""}</span>}{levels.length>0&&<select data-focusable aria-label="Qualidade" value={quality} onChange={e=>{const n=Number(e.target.value);if(engine.current)engine.current.currentLevel=n;setQuality(n)}}><option value={-1}>Auto</option>{levels.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select>}{item.kind!=="Canal"&&<button aria-label="Proporção da imagem" title="Ajustar proporção" onClick={()=>setFit(v=>v==="auto"?"contain":v==="contain"?"cover":"auto")}>{fit==="auto"?"Ajuste automático":fit==="contain"?"Original":"Preencher"}</button>}<button aria-label="Tela cheia" onClick={toggleFullscreen}><Maximize/></button></div></footer></>:<div className="player-empty"><section>
  <p role="status">{refreshing?"Buscando outro sinal…":recovery.pending?"Reconectando automaticamente…":live?"Canal indisponível no momento.":"Fonte de reprodução indisponível."}</p>
  {!refreshing&&<div className="player-empty-actions"><button className="secondary" onClick={recovery.manual}>Tentar novamente</button>{live&&onNativeFallback&&<button className="secondary" onClick={onNativeFallback}>Player alternativo</button>}
  {live&&<><button className="secondary" data-focusable onClick={()=>onChannel?.(-1)}><ArrowLeft/> Canal anterior</button><button className="secondary" data-focusable onClick={()=>onChannel?.(1)}>Próximo canal <ChevronRight/></button></>}
  <OfficialChannelLink item={item}/></div>}
</section></div>}</div>}
type PlaybackProps = Parameters<typeof Player>[0] & { kids?: boolean; musicMode?: boolean; musicMinimized?: boolean; preloadOnly?: boolean; onYoutubeReady?: (id: string) => void };
function SmartSelectedPlayback(props:PlaybackProps) {
  const [fallback,setFallback]=useState(false);
  const direct=directSelectedItem(props.item,props.kids);
  if(!direct||fallback)return <SelectedLivePlayer {...props}/>;
  const directProps={...props,item:direct,refresh:undefined,onDirectFailure:()=>setFallback(true)};
  return samsungAvailable()?<SamsungPlayer {...directProps}/>:<Player {...directProps}/>;
}
function ManagedDrivePlayback(props:PlaybackProps & {preview:string}){
  const [managed,setManaged]=useState<ManagedPlayback|null|undefined>(undefined);
  useEffect(()=>{
    const controller=new AbortController();
    const file=new URL(props.preview).pathname.split("/")[3];
    const path="/api/community?playback="+encodeURIComponent(file);
    void apiFetch(path+"&tracks=1",{signal:controller.signal}).then(async response=>{
      if(!response.ok)return null;
      const info=await response.json() as ManagedTrackInfo;
      return Array.isArray(info.audio)&&Array.isArray(info.subtitles)?{...info,url:apiUrl(path)}:null;
    }).then(info=>{if(!controller.signal.aborted)setManaged(info)}).catch(()=>{if(!controller.signal.aborted)setManaged(null)});
    return()=>controller.abort();
  },[props.preview]);
  if(managed===undefined)return <div className="player-overlay"><button aria-label="Voltar" onClick={props.onClose}><ArrowLeft/></button><PlaybackLoader/></div>;
  return managed?<Player {...props} managed={managed}/>:<DrivePreviewPlayer {...props}/>;
}
function Playback(props: PlaybackProps) {
  if(props.item.selectedLiveId)return <SmartSelectedPlayback key={props.item.id} {...props}/>;
  const preview=drivePreview(props.item.stream);
  if (props.item.driveId) return <Player {...props}/>;
  if(preview)return import.meta.env.VERCEL_ENV==="preview"||import.meta.env.VITE_MANAGED_PLAYBACK==="1"?<ManagedDrivePlayback key={props.item.id} {...props} preview={preview}/>:<DrivePreviewPlayer {...props} preview={preview}/>;
  if((props.item.youtubeId || props.item.spallaLiveId) && !sourcesFor(props.item).length) return <EmbeddedPlayer {...props}/>;
  return samsungAvailable() ? <SamsungPlayer {...props}/> : <Player {...props}/>;
}
export default function App({ onProfiles }: { onProfiles: () => void }){
const [profile,setProfile] = useState(activeProfile);
const playbackScreen=usePlaybackFullscreen();
const kids = profile.kids === true;
useEffect(() => {
  const sync = () => { if (activeProfile().id !== profile.id) location.reload(); };
  window.addEventListener("storage", sync);
  window.addEventListener("pageshow", sync);
  return () => {
    window.removeEventListener("storage", sync);
    window.removeEventListener("pageshow", sync);
  };
}, [profile.id]);
const [kidsProfile, setKidsProfile] = useState(() => kids ? undefined : profiles().find(profile => profile.kids === true));
const [kidsYoutube,setKidsYoutube]=useState(kidsYoutubeAllowed);
const nav = kids ? [
  ...NAV.filter(item => item.id === "Início"),
  { id: "Vídeos", icon: Play },
  { id: "Desenhos", icon: Sparkles },
  ...(kidsYoutube?[{ id: "TV ao Vivo", icon: Tv }]:[]),
  { id: "Filmes", icon: Clapperboard },
  { id: "Jogos", icon: Gamepad2 },
  ...NAV.filter(item => ["Shorts", "Pesquisar", "Favoritos", "Histórico"].includes(item.id)),
  { id: "Musicais", icon: Music },
  { id: "Sair do Kids", icon: ArrowLeft },
] : NAV;
const [autoAdvance, setAutoAdvance] = useState(() => {
  if (kids) return false;
  try { return localStorage.getItem(profileKey("velyon-auto-advance")) !== "off"; } catch { return true; }
});
function toggleAutoAdvance() {
  const enabled = !autoAdvance;
  setAutoAdvance(enabled);
  try { localStorage.setItem(profileKey("velyon-auto-advance"), enabled ? "on" : "off"); } catch {}
}
const [settingsSection, setSettingsSection] = useState<SettingsSection>("playback");
const [spotlightSettings, setSpotlightSettings] = useState(readSpotlightSettings);
function updateSpotlight(settings: SpotlightSettings) {
  setSpotlightSettings(settings);
  try { saveSpotlightSettings(settings); } catch {}
}
const [page,setPageState]=useState(!kids&&new URLSearchParams(location.search).has("short")?"Shorts":"Início");
const [savedShorts,setSavedShorts]=useState(false);
const [sendShort,setSendShort]=useState(false);
useEffect(()=>{if(page==="Shorts"||page==="Jogos"){floating.current?.close();setRadioMounted(false);if(playing)stopPlayback()}},[page]);
const {items:catalogItems,loading:loadingCatalog,status:catalogStatus,refresh:refreshCatalog}=useCatalog();const {lists:iptvLists,refresh:refreshIPTV,status:iptvStatus}=useLivePlaylists(!Capacitor.isNativePlatform() || page === "TV ao Vivo" || page === "Animes");
const drive = useDriveCatalog();
const [playing,setPlaying]=useState<Item|null>(null);
const livePlaying=playing?.kind==="Canal";
// The session, not the keyed player, owns display mode across episode/source changes.
const vodPlaying=!!playing && !livePlaying && !isMusic(playing) && !(kids && kidsCategoryOf(playing)==="music");
usePlaybackDisplay(livePlaying || vodPlaying);
const videoRotation=useMobileVideoRotation(vodPlaying);
const mobileAndroid=Capacitor.getPlatform()==="android"&&!tvPlatform();
const lastChannelSwitch=useRef(0);
useEffect(()=>{
  if(!livePlaying)return;
  void setLiveRemoteMode(true);
  const desktop=(window as Window & {__TAURI__?:{core:{invoke:<T>(cmd:string,args:Record<string,boolean>)=>Promise<T>}}}).__TAURI__;
  const entered=desktop?.core.invoke<boolean>("channel_fullscreen",{enabled:true}).catch(()=>true);
  return()=>{
    void setLiveRemoteMode(false);
    void entered?.then(previous=>{if(!previous)void desktop?.core.invoke("channel_fullscreen",{enabled:false}).catch(()=>{})});
  };
},[livePlaying]);
const [detail,setDetail]=useState<Item|null>(null);
const [query,setQuery]=useState("");
const [searchKind,setSearchKind]=useState<SearchKind>("Todos");
const [pendingDetail,setPendingDetail]=useState<Item|null>(null);
const [discoveryFallback,setDiscoveryFallback]=useState(false);
const [discoveryNotice,setDiscoveryNotice]=useState("");
const [interests,setInterests]=useState(()=>cleanInterests(saved(profileKey(discoveryInterestKey))));
const changeInterests=(next:string[])=>{const clean=cleanInterests(next);setInterests(clean);saveList(profileKey(discoveryInterestKey),clean)};

const fallbackDiscovery=useCallback(()=>setDiscoveryFallback(true),[]);
const remoteWanted=!kids&&page==="Pesquisar"&&!!query.trim()&&!drive.cloudUnlocked&&!discoveryFallback&&searchKind!=="Canal";

const { catalog: sharedCatalog, preview: catalogPreview, loading: loadingShared, failed: sharedFailed, retry:retrySharedCatalog, update: updateSharedCatalog,supportsSearch,deferred:deferredSearch } = useSharedCatalog(drive.cloudUnlocked && !drive.cloudPublicAccess, kids,
  undefined,remoteWanted&&!pendingDetail&&!detail&&!playing);
const remoteEnabled=remoteWanted&&supportsSearch;
const remoteSearch=useDiscoverySearch(remoteEnabled,query,searchKind,fallbackDiscovery);
const displayCatalog = sharedCatalog ?? (!kids && (page === "Início" || isCatalogPage(page)) ? catalogPreview : null);
const [revisions, setRevisions] = useState(readRevisions);
const [editorDraft, setEditorDraft] = useState<Item[] | null>(null);
const [draftPreview, setDraftPreview] = useState<Item[] | null>(null);
const visibleCatalog = draftPreview ?? revisions.active ?? catalogItems;
function applyRevision(items: Item[] | null) {
  const next = { active: items, previous: revisions.active };
  saveRevisions(next);
  setRevisions(next);
  setDraftPreview(null);
}
const [kidsApprovals, setKidsApprovals] = useState(readKidsApprovals);
 const [playbackQueue, setPlaybackQueue] = useState<Item[] | null>(null);
 const playbackQueueRef = useRef<Item[] | null>(null);
const [approvalError, setApprovalError] = useState("");
function toggleKidsApproval(item: Item) {
  if (kids || !eligibleForKids(item)) return;
  const key = kidsMediaKey(item);
  const next = kidsApprovals.includes(key) ? kidsApprovals.filter(value => value !== key) : [...kidsApprovals, key];
  try {
    saveKidsApprovals(next);
    setKidsApprovals(next);
    setApprovalError("");
  } catch { setApprovalError("Não foi possível guardar a aprovação neste dispositivo."); }
}
const liveObservations=useLiveHealth();
const liveStatusById=useMemo(()=>new Map([...freshLive(liveObservations)].reverse().map(row=>[row.id,row])),[liveObservations]);
const baseItems=useMemo(()=>withOfficialChannels(mergeCatalogs([liveCatalog,visibleCatalog,...iptvLists]),import.meta.env.BASE_URL)
  .filter(item=>isCompleteTitle(item)&&(!isAnimeBroadcast(item)||sourcesFor(item).length>0)),
  [visibleCatalog,iptvLists]);
const driveItems = useMemo(() => applyDriveEdits(drive.items, sharedCatalog?.driveEdits), [drive.items, sharedCatalog?.driveEdits]);
const items = useMemo(() => {
  const shared = (displayCatalog?.items ?? []).filter(i=>i.genre!=="Shorts" && (sharedCatalog || !i.seriesId));
  return kids ? kidsItems([...baseItems, ...driveItems], shared, new Set(kidsApprovals), kidsYoutube)
    : [...baseItems, ...shared, ...driveItems];
}, [baseItems, displayCatalog, sharedCatalog, driveItems, kids, kidsApprovals,kidsYoutube]);
function canOpen(item: Item) {
  if(item.selectedLiveId)return !!selectedStation(item.selectedLiveId)&&(!kids||(kidsYoutube&&!!selectedStation(item.selectedLiveId)?.kids));
  return !kids || items.some(entry => kidsMediaKey(entry) === kidsMediaKey(item));
}
const fullIds=useMemo(()=>new Set(iptvLists[1].map(channel=>liveIdentity(channel.epgId)||channel.id)),[iptvLists]);
useEffect(()=>{if(page!=="TV ao Vivo"&&page!=="Admin")return;const update=()=>{if(!document.hidden)void refreshLivePriorities().catch(()=>{})};update();const timer=setInterval(update,60000);return()=>clearInterval(timer)},[page]);
useEffect(()=>{initTV();if(tvPlatform())document.querySelector<HTMLElement>(".nav-item")?.focus()},[]);const[favorites,setFavorites]=useState(()=>saved(profileKey("velyon-favorites"))),[history,setHistory]=useState(()=>saved(profileKey("velyon-history"))),[open,setOpen]=useState(false);const {guide,now,status:guideStatus,url:guideUrl,setUrl:setGuideUrl}=useGuide(!kids && (page==="TV ao Vivo"||page==="Admin"||detail?.kind==="Canal"));const focusOrigin=useRef<HTMLElement|null>(null);
useEffect(() => {
  if (playing || detail) return;
  if (focusOrigin.current?.isConnected) focusOrigin.current.focus();
  focusOrigin.current = null;
}, [playing, detail]);
useEffect(()=>{
  if(!pendingDetail||loadingShared)return;
  const item=items.find(i=>i.id===pendingDetail.id);
  setPendingDetail(null);
  if(!sharedCatalog||!item){setDiscoveryNotice("O título não pôde ser atualizado. Tente novamente.");return;}
  setDetail(item);
},[pendingDetail,loadingShared,sharedCatalog,items]);
useEffect(()=>{setPendingDetail(null);setDiscoveryNotice("");},[page,query,searchKind]);
function openDetail(item: Item) {
  if (!canOpen(item)) return;
  setApprovalError("");
  if (!detail) focusOrigin.current = document.activeElement as HTMLElement;
  if(remoteEnabled&&!sharedCatalog){setDiscoveryNotice("");setPendingDetail(item);return;}
  setDetail(item);
}
const [radioMounted, setRadioMounted] = useState(false);
const [musicMinimized, setMusicMinimized] = useState(false);

const musicOpened = useRef(false);
const dockPosition=useRef<{x:number;y:number}|null>(null);
const [immersive,setImmersive]=useState(false);
useEffect(()=>{
  function changed(){if(!document.fullscreenElement)setImmersive(false)}
  document.addEventListener("fullscreenchange",changed);
  return ()=>document.removeEventListener("fullscreenchange",changed);
},[]);
function toggleImmersive(){
  if(immersive){
    setImmersive(false);
    if(document.fullscreenElement)void document.exitFullscreen().catch(()=>{});
  }else{
    setImmersive(true);
    document.documentElement.requestFullscreen?.({navigationUI:"hide"}).catch(()=>{});
  }
}
const musicDock = useRef<HTMLDivElement>(null);
const musicPlaying = !!playing && !kids && isMusic(playing);
const miniPlayer = musicPlaying && musicMinimized;
const pip = (window as Window & {documentPictureInPicture?:{requestWindow:(options:{width:number;height:number})=>Promise<Window>}}).documentPictureInPicture;
const floating = useRef<Window|null>(null);
useEffect(()=>()=>floating.current?.close(),[]);
async function floatMusic() {
  if(!playing) return;
  try {
    const video = musicDock.current?.querySelector("video");
    if(video) {
      await video.requestPictureInPicture();
      return;
    }
    if(!playing.youtubeId) return;
    const win = pip ? await pip.requestWindow({width:480,height:270})
      : window.open("", "_blank", "popup,width=480,height=270");
    if(!win) throw new Error("Popup bloqueado");
    floating.current?.close();
    const frame = win.document.createElement("iframe");
    win.document.title = "Velyon Play · Música";
    frame.title = playing.title;
    // A real same-origin document supplies the Referer missing from about:blank PiP windows.
    const url = new URL(import.meta.env.BASE_URL+"music-pip.html", document.baseURI);
    url.searchParams.set("v",playing.youtubeId);
    url.searchParams.set("start",String(youtubePosition(playing.id)));
    frame.src = url.href;
    frame.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture";
    frame.style.cssText = "border:0;width:100vw;height:100vh;display:block";
    win.document.body.style.cssText = "margin:0;background:black";
    win.document.body.append(frame);
    floating.current = win;
    win.addEventListener("pagehide",()=>{if(floating.current===win) floating.current=null;},{once:true});
    // Keep the dock audible until the new player confirms playback.
    win.addEventListener("message",function transfer(event) {
      if(event.source!==frame.contentWindow || event.origin!==location.origin ||
        event.data!=="velyon-pip-playing" || floating.current!==win || win.closed) return;
      win.removeEventListener("message",transfer);
      const seconds=youtubePosition(playing.id);
      if(seconds>0) frame.contentWindow?.postMessage({resumeAt:seconds},location.origin);
      stopPlayback();
    });
  } catch { setDesktopStatus("Janela flutuante indisponível. Use o miniplayer no Velyon."); }
}

function stopPlayback() {
  playbackScreen.exit(!immersive);
  setPlaying(null);
  setMusicMinimized(false);
  playbackQueueRef.current = null;
  setPlaybackQueue(null);
}

function minimizeMusic() {
  playbackScreen.exit(!immersive);
  setMusicMinimized(true);
  requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(".music-dock-expand")?.focus());
}
const [scheduleView, setScheduleView] = useState(true);
const [channelScope,setChannelScope]=useState<ChannelScope>("curated");const [channelGenre,setChannelGenre]=useState("Todos");const [channelLimit,setChannelLimit]=useState(()=>tvPlatform()?24:48);useEffect(()=>setChannelLimit(tvPlatform()?24:48),[channelScope,channelGenre,query,page]);const [genreFilter,setGenreFilter]=useState("Todos");const [yearFilter,setYearFilter]=useState("Todos");const [sortOrder,setSortOrder]=useState("default");const [contentLimit,setContentLimit]=useState(()=>tvPlatform()?24:48);useEffect(()=>{setGenreFilter("Todos");setYearFilter("Todos");setSortOrder("default")},[page]);useEffect(()=>setContentLimit(tvPlatform()?24:48),[page,query,genreFilter,yearFilter,sortOrder]);const [animeFilter,setAnimeFilter]=useState("Todos");const [infoOpen,setInfoOpen]=useState(false);useEffect(()=>setInfoOpen(false),[detail?.id]);const routeStack=useRef<string[]>([]);function setPage(next:string){if(kids&&!nav.some(item=>item.id===next))return;if(next!==page){routeStack.current.push(page);setPageState(next);window.scrollTo(0,0)}}function goBack(){if(page==="Jogos"&&document.querySelector(".kg-play")){window.dispatchEvent(new CustomEvent("velyon-games-back"));return}if(playing&&!miniPlayer){stopPlayback()}else if(detail&&infoOpen)setInfoOpen(false);else if(detail)setDetail(null);else if(open)setOpen(false);else if(page!=="Início"){setPageState(routeStack.current.pop()||"Início");setQuery("");window.scrollTo(0,0)}else if(routeStack.current.length){routeStack.current=[]}}useEffect(()=>{if(!Capacitor.isNativePlatform())return;let disposed=false;const handle=NativeApp.addListener("backButton",()=>goBack());handle.then(h=>{if(disposed)void h.remove()});return()=>{disposed=true;void handle.then(h=>h.remove())}},[page,playing,detail,open,infoOpen,miniPlayer]);useEffect(() => {
  if (!tvPlatform()) return;
  const active = document.querySelector<HTMLElement>(".sidebar .nav-item.active");
  if (document.activeElement === document.body || document.activeElement?.closest(".sidebar")) active?.focus();
}, [page]);
const curated = useMemo(() => kids ? [] : sharedCatalog?.featuredIds?.flatMap(id =>
  sharedCatalog.items.find(item => item.id === id) ?? []) ?? [],[kids,sharedCatalog]);
const highlights = curated.length ? uniqueWorks(curated) : items.filter(item => !kids && item.kind === "Filme" && (item.durationMinutes || 0) >= 40).slice(0, 8);
useEffect(()=>saveList(profileKey("velyon-favorites"),favorites),[favorites]);useEffect(()=>saveList(profileKey("velyon-history"),history),[history]);

const [progressRevision,refreshProgress]=useState(0);useEffect(()=>{if(!playing)refreshProgress(n=>n+1)},[playing]);const continuing=useMemo(()=>resumeCandidates(items,history,progressOf),[items,history,progressRevision]);
const visibleContinuing=kids?continuing:continuing.filter(item=>{
  try { return !isResumeDismissed(item,progressOf(item.id),localStorage.getItem(profileKey(dismissalKey(item)))); }
  catch { return true; }
});
// Reuse only display edits for this profile's history. Playback still requires a live Drive item.
const resumeKey = profileKey("velyon-resume-edits");
const cachedEdits = useMemo(() => {
  try { return parseDriveEdits(JSON.parse(sessionStorage.getItem(resumeKey) || "[]")); }
  catch { return []; }
}, [resumeKey,sharedCatalog]);
// Persist the display-only snapshot before the rendered resume card can be
// seen and an immediate reload can discard a pending passive effect.
useLayoutEffect(() => {
  if (!sharedCatalog || !drive.items.length) return;
  const keys = new Set(drive.items.filter(item => history.includes(item.id)).flatMap(item => [item.id,item.seriesId]));
  const edits = (sharedCatalog.driveEdits ?? []).filter(edit => keys.has(edit.key));
  try { sessionStorage.setItem(resumeKey, JSON.stringify(edits)); } catch {}
}, [sharedCatalog,drive.items,history,resumeKey]);
const resumeItems = !sharedCatalog && loadingShared
  ? applyDriveEdits(visibleContinuing.filter(item => !item.id.startsWith("drive-") ||
      cachedEdits.some(edit => edit.key === item.id || edit.key === item.seriesId)), cachedEdits)
  : visibleContinuing;
const nativeBusy=useRef(false);const [desktopStatus,setDesktopStatus]=useState("");
const refreshSyncedProfile = useCallback(() => {
  setFavorites(saved(profileKey("velyon-favorites")));
  setHistory(saved(profileKey("velyon-history")));
  refreshProgress(value => value + 1);
}, []);
useProfileSync(!!playing, !kids, refreshSyncedProfile);
useEffect(()=>{
  const refresh=()=>{
    const updated=activeProfile();
    if(updated.id!==profile.id){location.reload();return;}
    setProfile(updated);
    refreshSyncedProfile();
    setKidsYoutube(kidsYoutubeAllowed());
    setKidsProfile(kids?undefined:profiles().find(p=>p.kids===true));
    setSpotlightSettings(readSpotlightSettings());
    if(!kids)setAutoAdvance(localStorage.getItem(profileKey("velyon-auto-advance"))!=="off");
  };
  window.addEventListener("velyon-account-state",refresh);
  return()=>window.removeEventListener("velyon-account-state",refresh);
},[kids,profile.id,refreshSyncedProfile]);
async function play(item:Item,restart=false){if(nativeBusy.current||!canOpen(item))return;
const fullscreen = () => {if(playing?.seriesId && item.seriesId===playing.seriesId)return;if(!Capacitor.isNativePlatform()&&!((window as Window & {__TAURI__?:unknown}).__TAURI__)){playbackScreen.enter()}};
if(item.selectedLiveId||(mobileAndroid&&item.kind==="Canal")){if(!livePlaying)fullscreen();if(!playing&&!detail)focusOrigin.current=document.activeElement as HTMLElement;playbackQueueRef.current=null;setPlaybackQueue(null);if(radioMounted)flushSync(()=>setRadioMounted(false));floating.current?.close();setMusicMinimized(false);setDetail(null);setPlaying(item);if(!item.selectedLiveId)setHistory(h=>[item.id,...h.filter(x=>x!==item.id)].slice(0,30));return;}
if(!kids && item.seriesId)try{localStorage.removeItem(profileKey(dismissalKey(item)))}catch{}
if (radioMounted) flushSync(() => setRadioMounted(false));
floating.current?.close();
const useMusicDock = !kids && isMusic(item) && !samsungAvailable();
if (!useMusicDock) setMusicMinimized(false);
const embeddedVod = !!item.youtubeId && !item.driveId && item.kind !== "Canal" && !sourcesFor(item).length;

if (!embeddedVod && !(useMusicDock && miniPlayer) && !(livePlaying&&item.kind==="Canal")) fullscreen();
if(playbackQueueRef.current&&!playbackQueueRef.current.some(entry=>entry.id===item.id)){playbackQueueRef.current=null;setPlaybackQueue(null)}if(!playing&&!detail)focusOrigin.current=document.activeElement as HTMLElement;if(restart){try{localStorage.removeItem(profileKey("velyon-progress-" + item.id))}catch{}refreshProgress(n=>n+1)}if (embeddedVod) {
  // Commit the visible iframe and issue the audio/play commands before fullscreen consumes activation.
  const ready = isYouTubeReady(item.id);
  flushSync(() => {
    setColdVideo(ready ? null : item.id);
    setDetail(null);
    setHistory(h => [item.id, ...h.filter(x => x !== item.id)].slice(0, 30));
    setPlaying(item);
    refreshProgress(n => n + 1);
  });
  if (!(useMusicDock && miniPlayer)) fullscreen();
  return;
}
if (useMusicDock || item.driveId || drivePreview(item.stream)) {
  setDetail(null);
  setHistory(history => [item.id, ...history.filter(id => id !== item.id)].slice(0, 30));
  setPlaying(item);
  return;
}
let nativeEpisodeSession=Capacitor.getPlatform()==="android"&&!!item.seriesId&&!isMusic(item);nativeBusy.current=true;setDetail(null);setHistory(h=>[item.id,...h.filter(x=>x!==item.id)].slice(0,30));if(!Capacitor.isNativePlatform()&&!((window as Window & {__TAURI__?:unknown}).__TAURI__)&&(item.kind==="Canal"||(item.youtubeId||item.spallaLiveId)&&!sourcesFor(item).length)){setPlaying(item);nativeBusy.current=false;refreshProgress(n=>n+1);return}try{const desktop=(window as Window & {__TAURI__?:{core:{invoke:(cmd:string,args:Record<string,string|number|boolean>)=>Promise<number|null>}}}).__TAURI__;if(desktop&&item.stream&&(!isAnimeBroadcast(item))&&(/\.mkv(?:[?#]|$)/i.test(item.stream)||item.kind!=="Anime"&&!item.seriesId)){setDesktopStatus("Reproduzindo em MPV. Feche a janela do player para retornar.");const sources=sourcesFor(item,"desktop");for(const url of sources){try{const position=await desktop.core.invoke("desktop_play",{url,title:item.title,position:item.kind==="Canal"?0:progressOf(item.id),live:item.kind==="Canal"&&!item.demo});try{const key=profileKey("velyon-progress-" + item.id);if(item.kind==="Canal"||position===0)localStorage.removeItem(key);else if(typeof position==="number"&&position>0)localStorage.setItem(key,String(position))}catch{}sourceWorked(item.id,"desktop",url,item.kind==="Canal");setDesktopStatus("");return}catch(e){if(String(e).includes("MPV indisponível"))break;sourceFailed(item.id,"desktop",url)}}setDesktopStatus("");setPlaying(item);return}let current=item;if(nativeEpisodeSession)await setLiveDisplayMode(true);while(true){const nativeQueue=playbackQueueRef.current||(current.seriesId?episodesFor(kids ? items.filter(i=>kidsCategoryOf(i)===kidsCategoryOf(current)) : items,current.seriesId):[]);const nativeIndex=nativeQueue.findIndex(entry=>entry.id===current.id);const result=await nativePlay(current.id,current.title,sourcesFor(current,"android"),current.kind==="Canal"&&!current.demo,nativeIndex>0,nativeIndex>=0&&nativeIndex<nativeQueue.length-1,{episodeMode:!!current.seriesId&&!isMusic(current),intro:current.intro,creditsStart:current.creditsStart,autoAdvance: autoAdvance||!!playbackQueueRef.current,nextTitle:nativeQueue[nativeIndex+1]?.title});if(result==="unavailable"||result==="failed"){if(nativeEpisodeSession){await setLiveDisplayMode(false);nativeEpisodeSession=false}setPlaying(current);break}if(result==="previous"||result==="next"){if(current.kind==="Canal"){const channels=channelQueue(current);const index=channels.findIndex(i=>i.id===current.id);if(index<0||channels.length<2)break;current=channels[(index+(result==="next"?1:-1)+channels.length)%channels.length]}else{const list=playbackQueueRef.current||(current.seriesId?episodesFor(kids ? items.filter(i=>kidsCategoryOf(i)===kidsCategoryOf(current)) : items,current.seriesId):[]);const index=list.findIndex(entry=>entry.id===current.id);const target=index>=0?list[index+(result==="next"?1:-1)]:undefined;if(!target)break;current=target}setHistory(h=>[current.id,...h.filter(id=>id!==current.id)].slice(0,30));continue}if(result!=="completed")break;const queue=playbackQueueRef.current;if(queue){const index=queue.findIndex(entry=>entry.id===current.id);const next=queue[index+1];if(!next)break;current=next;setHistory(h=>[current.id,...h.filter(id=>id!==current.id)].slice(0,30));continue}if(!autoAdvance||!current.seriesId)break;const list=episodesFor(kids ? items.filter(i=>kidsCategoryOf(i)===kidsCategoryOf(current)) : items,current.seriesId);const idx=list.findIndex(i=>i.id===current.id);const next=idx>=0?list[idx+1]:undefined;if(!next||next.id===current.id)break;current=next;const nextId=current.id;setHistory(h=>[nextId,...h.filter(x=>x!==nextId)].slice(0,30))}}finally{if(nativeEpisodeSession)await setLiveDisplayMode(false);nativeBusy.current=false;refreshProgress(n=>n+1)}}
function startMusicMix(queue: Item[]) { if (!queue.length) return; const shuffled = queue; const first = shuffled[0]; playbackQueueRef.current = shuffled; setPlaybackQueue(shuffled); void play(first); }
 function toggle(item:Item){setFavorites(f=>f.includes(item.id)?f.filter(x=>x!==item.id):[...f,item.id])}
const episodeList=playing?.seriesId?episodesFor(kids ? items.filter(i=>kidsCategoryOf(i)===kidsCategoryOf(playing)) : items,playing.seriesId):[];const episodeIndex=episodeList.findIndex(i=>i.id===playing?.id);const previousEpisode=episodeIndex>0?episodeList[episodeIndex-1]:undefined;const nextEpisode=episodeIndex>=0?episodeList[episodeIndex+1]:undefined;const queueIndex=playing&&playbackQueue?playbackQueue.findIndex(item=>item.id===playing.id):-1;const queuedPrevious=queueIndex>0?playbackQueue?.[queueIndex-1]:undefined;const queuedNext=queueIndex>=0?playbackQueue?.[queueIndex+1]:undefined;const playbackPrevious=playbackQueue?queuedPrevious:previousEpisode;const playbackNext=playbackQueue?queuedNext:nextEpisode;const tvItems=useMemo(()=>kids?(kidsYoutube?selectedLiveItems(true):[]):[...items,...selectedLiveItems()], [items,kids,kidsYoutube]);const filtered=useMemo(()=>(page==="TV ao Vivo"?tvItems:items).filter(i=>page==="Início"||page==="Pesquisar"||page==="Favoritos"&&favorites.includes(i.id)||page==="Histórico"&&history.includes(i.id)||page==="TV ao Vivo"&&channelInScope(i,channelScope,fullIds)||page==="Catálogo"&&i.kind!=="Canal"&&!i.demo||page==="Filmes"&&i.kind==="Filme"||page==="Séries"&&i.kind==="Série"||page==="Animes"&&i.kind==="Anime"||page==="Curtas"&&isShort(i)||page==="Doramas"&&isDorama(i)||page==="Música"&&isMusic(i)),[items,tvItems,page,favorites,history,channelScope,fullIds]);const channelGenres=useMemo(()=>["Todos",...Array.from(new Set(tvItems.filter(i=>channelInScope(i,channelScope,fullIds)).flatMap(i=>channelCategories(i)))).sort()],[tvItems,channelScope,fullIds]);const entertainment=isCatalogPage(page)||page==="Música";const genres=useMemo(()=>["Todos",...Array.from(new Set(filtered.map(i=>i.genre))).sort()],[filtered]);const years=useMemo(()=>Array.from(new Set(filtered.flatMap(i=>i.year?[i.year]:[]))).sort((a,b)=>b-a),[filtered]);const [shortOnly, setShortOnly] = useState(false);
const discoveryGenres=useMemo(()=>[...new Map(items.filter(i=>i.kind!=="Canal"&&!i.demo&&i.genre!=="Shorts").map(i=>[genreKey(i),i.genre])).entries()].filter(([key])=>key&&key!=="outros").sort((a,b)=>a[1].localeCompare(b[1],"pt-BR")),[items]);
const homeCollections = useMemo(() => {
  if (kids || page !== "Início") return null;
  const regional = items.filter(item => channelInScope(item, "rs", fullIds));
  return buildHome(items, regional, history, favorites, displayCatalog,interests);
}, [items, favorites, history, page, kids, fullIds, displayCatalog,interests]);
const historyOrder = useMemo(()=>new Map(history.map((id, index) => [id, index])),[history]);


const words = normalize(query).split(/\s+/).filter(Boolean);
const matchesWords = (value: string) => {
  const haystack = normalize(value);
  return words.every(word => haystack.includes(word));
};
const localSearch=useMemo(()=>remoteEnabled?rankSearch([...baseItems,...driveItems],query,searchKind):[],[remoteEnabled,baseItems,driveItems,query,searchKind]);
const adultSearch=useMemo(()=>{
  if(kids||page!=="Pesquisar")return [];
  const source=remoteEnabled?[...baseItems,...driveItems,...remoteSearch.items]:items;
  return rankSearch([...new Map(source.map(i=>[i.id,i])).values()],query,searchKind);
},[kids,page,remoteEnabled,baseItems,driveItems,remoteSearch.items,items,query,searchKind]);
const searchEpisodes=useMemo(()=>new Set(adultSearch.filter(hit=>hit.episode).map(hit=>hit.item.id)),[adultSearch]);
const isEpisodeResult = (item: Item) => !kids&&page==="Pesquisar"?searchEpisodes.has(item.id):page === "Pesquisar" && !!item.seriesId &&
  !!words.length && ![catalogTitle(item), ...(item.alternateTitles || [])].some(matchesWords) &&
  words.some(word => normalize(item.title + " " + episodeCode(item)).includes(word));
const matching=useMemo(()=>!kids&&page==="Pesquisar"?adultSearch.map(hit=>hit.item):filtered.filter(item => page !== "Pesquisar" || searchKind === "Todos" || searchKind === item.kind).filter(item => page !== "Filmes" || !shortOnly || (item.durationMinutes != null && item.durationMinutes > 0 && item.durationMinutes <= 10)).filter(i=>!entertainment||yearFilter==="Todos"||String(i.year)===yearFilter).filter(i=>!entertainment||genreFilter==="Todos"||i.genre===genreFilter).filter(i=>page!=="TV ao Vivo"||channelGenre==="Todos"||channelCategories(i).includes(channelGenre)).filter(i=>page!=="Animes"||animeFilter==="Todos"||animeFilter==="Dublados"&&i.audioLanguages?.includes("pt-BR")||animeFilter==="Legendados"&&i.subtitleLanguages?.includes("pt-BR")).filter(i=>!words.length||matchesWords([catalogTitle(i), i.title, ...(i.alternateTitles || []), i.genre, i.description, episodeCode(i)].join(" "))).sort((a,b)=>page==="Histórico"?(historyOrder.get(a.id) ?? Infinity) - (historyOrder.get(b.id) ?? Infinity):sortOrder==="az"?a.title.localeCompare(b.title,"pt-BR"):sortOrder==="za"?b.title.localeCompare(a.title,"pt-BR"):0),[filtered,page,kids,adultSearch,searchKind,shortOnly,entertainment,yearFilter,genreFilter,channelGenre,animeFilter,query,sortOrder,history]);
const channelLogos=useChannelLogos(page==="TV ao Vivo"?matching.slice(0,channelLimit):detail?.kind==="Canal"?[detail]:[]);
// Keep the full filtered order, including channels beyond the first rendered page.
function channelQueue(current: Item) {
  if ((page === "TV ao Vivo" || page === "Pesquisar") && matching.some(item => item.id === current.id)) return matching.filter(item=>item.kind==="Canal");
  return tvItems.filter(item => channelInScope(item, "all", fullIds));
}

function switchChannel(delta: number) {
  if (!playing || playing.kind !== "Canal" || nativeBusy.current) return;
  const now=performance.now();if((mobileAndroid||(!tvPlatform()&&matchMedia("(pointer:coarse)").matches))&&now-lastChannelSwitch.current<300)return;lastChannelSwitch.current=now;
  const channels = channelQueue(playing);
  const index = channels.findIndex(item => item.id === playing.id);
  if (index < 0 || channels.length < 2) return;
  const next = channels[(index + delta + channels.length) % channels.length];
  void play(next);
}

// The native alternative is only opened on request after all in-app sources fail.
async function playLiveAlternative(){
  if(!playing||playing.kind!=="Canal"||!mobileAndroid||nativeBusy.current)return;
  const item=playing;nativeBusy.current=true;
  let result;
  try{result=await nativePlay(item.id,item.title,sourcesFor(item,"android"),true)}
  finally{nativeBusy.current=false;void setLiveDisplayMode(true)}
  if(result==="next"||result==="previous")switchChannel(result==="next"?1:-1);
}
useLayoutEffect(()=>{
  if(!livePlaying)return;
  const swipe=(event:Event)=>{const delta=(event as CustomEvent<number>).detail;if(delta===1||delta===-1)switchChannel(delta)};
  window.addEventListener("velyon-live-swipe",swipe);
  return()=>window.removeEventListener("velyon-live-swipe",swipe);
});
// Install the remote listener before paint so a newly displayed channel cannot
// receive a command from the previous render's playback state.
useLayoutEffect(() => {
  const key = (event: KeyboardEvent) => {
    const direction = remoteKey(event);
    const target = event.target instanceof HTMLElement ? event.target : null;
    if(page==="Shorts"&&document.querySelector(".vs-fullscreen")&&["Escape","GoBack"].includes(direction)){
      event.preventDefault();event.stopImmediatePropagation();window.dispatchEvent(new CustomEvent("velyon-shorts-exit"));return;
    }
    if(page==="Shorts"&&!open&&target?.closest(".vs-feed")&&((!document.querySelector(".vs-comments")&&(["PageUp","PageDown","ChannelUp","ChannelDown"].includes(direction)||(["ArrowDown","ArrowUp"].includes(direction)&&!(tvPlatform()&&target.matches("button")))||(target.matches(".vs-feed")&&direction==="ArrowRight")))||(direction==="Escape"&&document.querySelector(".vs-comments"))))return;
    const editing = !!target && (target.matches("input,textarea,select") || target.isContentEditable);
    if (playing && !miniPlayer && playing.kind !== "Canal" && !editing &&
        ["ArrowLeft", "ArrowRight", "PageUp", "PageDown", "[", "]"].includes(direction)) {
      const list = playbackQueueRef.current || (playing.seriesId ? episodesFor(items, playing.seriesId) : []);
      const index = list.findIndex(entry => entry.id === playing.id);
      const delta = ["ArrowLeft", "PageUp", "["].includes(direction) ? -1 : 1;
      const next = index >= 0 ? list[index + delta] : undefined;
      if (next) {
        event.preventDefault();
        event.stopImmediatePropagation();
        void play(next);
      }
      return;
    }
    if (playing?.kind === "Canal" && !playing.demo &&
        ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "ChannelUp", "ChannelDown", "PageUp", "PageDown"].includes(direction)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      const delta = ["ArrowRight", "ArrowDown", "ChannelUp", "PageUp"].includes(direction) ? 1 : -1;
      switchChannel(delta);
      return;
    }
    if (direction === "Escape" || direction === "GoBack") {
      event.preventDefault();
      goBack();
      return;
    }
    const selector = playing && !miniPlayer
      ? ".player-overlay button,.player-overlay a[data-focusable],.player-overlay select,.player-overlay input,.samsung-player button,.samsung-player select"
      : page==="Jogos"&&document.querySelector(".kg-immersive") ? ".kg-immersive [data-focusable]" : detail ? ".detail [data-focusable]" : open ? ".sidebar [data-focusable]" : "[data-focusable]";
    if(target?.matches(".vm-grab") && direction.startsWith("Arrow")) return;
    moveDirectionalFocus(event, selector);
  };
  window.addEventListener("keydown", key, true);
  return () => window.removeEventListener("keydown", key, true);
}, [playing, miniPlayer, detail, page, open, infoOpen, channelScope, channelGenre, query, sortOrder, items, fullIds, matching]);
const animeChannels = page==="Animes" && animeFilter==="Todos"
  ? items.filter(item => isAnimeBroadcast(item)
    && normalize(item.title).includes(normalize(query)))
  : [];
const groupTitles=(data:Item[])=>{const seen=new Set<string>();return data.filter(i=>{if(!i.seriesId || isEpisodeResult(i))return true;const key=i.kind+":"+i.seriesId;if(seen.has(key))return false;seen.add(key);return true})};const visibleMatching=useMemo(()=>isCatalogPage(page)||page==="Música"||page==="Pesquisar"&&kids?groupTitles(matching):matching,[page,matching,query,kids]);const related = useMemo(() => kids||!detail?[]:relatedWorks(detail,items),[detail,items,kids]);
useEffect(() => {
  if (!kids) return;
  if (detail && !canOpen(detail)) setDetail(null);
  if (playing && !canOpen(playing)) setPlaying(null);
}, [kids, kidsYoutube, items, detail, playing]);
const detailResume=!kids&&detail?.seriesId?continuing.find(item=>item.id!==detail.id&&resumeGroup(item)===resumeGroup(detail)):undefined;
const catalogRecovery=sharedFailed?<div className="catalog-recovery">
  <p aria-live="polite">Não foi possível atualizar o catálogo compartilhado. Os conteúdos disponíveis continuam acessíveis.</p>
  <button data-focusable className="secondary" onClick={retrySharedCatalog}>Tentar novamente</button>
</div>:null;
const detailEpisodes=detail?.seriesId?episodesFor(kids ? items.filter(i=>kidsCategoryOf(i)===kidsCategoryOf(detail)) : items,detail.seriesId):[];const showSchedule = page === "TV ao Vivo" && scheduleView;
const cards=(data:Item[])=><div className="media-grid">{data.map(item=>{
  const channel = item.kind === "Canal";
  const schedule = channel ? programmesFor(guide, item.epgId) : [];
  const current = schedule.find(p => p.start <= now && now < p.stop);
  const next = schedule.find(p => p.start >= (current?.stop ?? now));
  const language = item.kind === "Anime" ? [
    item.audioLanguages?.includes("pt-BR") ? "Dublado PT-BR" : item.audioLanguages?.includes("ja") ? "Áudio japonês" : "",
    item.subtitleLanguages?.includes("pt-BR") ? "Legendado PT-BR" : "",
  ].filter(Boolean).join(" · ") || (item.silent ? "Filme mudo" : "Idioma não confirmado") : "";
  const meta = [item.demo ? "Demonstração" : item.kind, channel?channelCategory(item.genre):item.genre, item.year,
    item.kind === "Filme" && item.durationMinutes && formatDuration(item.durationMinutes),
    !language && item.year && item.audioLanguages?.includes("pt-BR") && "Dublado PT-BR"].filter(Boolean).join(" · ");
  const card = <button data-focusable key={item.id} className={channel ? "media-card channel-card"+(officialStation(item.officialLiveId)?" official-channel-card official-"+item.officialLiveId:"") : "media-card"}
    onClick={() => channel ? void play(item) : openDetail(item)}>
    <span className="card-art">
      {channel?<ChannelArtwork item={item} logos={channelLogos[logoKey(item)??""]} fallback={iconUrl}/>:<CatalogArtwork item={item} alt="" loading="lazy" decoding="async" fallback={iconUrl}/>}
      {!channel && <span className="card-play" aria-hidden="true"><Play size={17} fill="currentColor"/></span>}
    </span>
    <span className="card-copy">
      <span className="media-title">{catalogTitle(item)}</span>
      <span className="media-kind">{meta}</span>
      {channel&&<span className={"live-source-state "+(liveStatusById.get(item.id)?.state??"unknown")}>{liveStatusById.has(item.id)?liveLabels[liveStatusById.get(item.id)!.state]:officialStation(item.officialLiveId)?"Testado em 20/12":"Não confirmado"}</span>}
      {isEpisodeResult(item) && <span className="media-kind">{episodeCode(item)} · {item.title}</span>}
      {!showSchedule && current && <span className="media-kind card-programme">Agora · {current.title}</span>}
      {!showSchedule && next && <span className="media-kind">A seguir · {next.title}</span>}
      {language && <span className="media-kind">{language}</span>}
    </span>
    {channel && showSchedule && <LiveSchedule current={current} next={next}/>}
  </button>;
  if (!channel) return card;
  return <div key={item.id} className="channel-tile">
    {card}
    <button className="channel-info" data-focusable aria-label={"Informações de " + item.title}
      onClick={()=>openDetail(item)}><Info size={18}/></button>
  </div>;
})}</div>;
 const kidsMusical = useMemo(()=>kids ? kidsMusicalItems(items) : [],[kids,items]);
 const kidsMusicMixQueue = useMemo(() => kids ? kidsMusicMix(items) : [], [kids, items]);
 const kidsMixPlaybackQueue = useMemo(() => kids && page === "Musicais" ? shuffleMusicQueue(kidsMusicMixQueue) : [], [kids, page, kidsMusicMixQueue]);
 const [kidsMixReadyId, setKidsMixReadyId] = useState<string | null>(null);
 const browserYouTubeMix = !Capacitor.isNativePlatform() && !((window as Window & {__TAURI__?:unknown}).__TAURI__);
 const mixPreviewItem = browserYouTubeMix && kids && page === "Musicais" && !playing && kidsMixPlaybackQueue[0]?.youtubeId && !sourcesFor(kidsMixPlaybackQueue[0]).length ? kidsMixPlaybackQueue[0] : null;
 const [coldVideo, setColdVideo] = useState<string | null>(null);
 const detailPreview = !playing && detail?.youtubeId && !detail.driveId && detail.kind !== "Canal" && !sourcesFor(detail).length ? detail : null;
 const displayedPlayback = playing || detailPreview || mixPreviewItem;
 const kidsMusicCollections = groupTitles(kidsMusical);
const profileName = profile.name;
const catalogActive=!kids&&isCatalogPage(page);
function navigate(destination: string) {
  setSendShort(false);setSavedShorts(false);setPage(destination);
  setQuery("");
  setOpen(false);
}
return <div className={kids ? (page==="Shorts"?"app kids-mode kids-shorts-page":"app kids-mode") : "app"} data-immersive={immersive}>
  {open && <button type="button" className="sidebar-scrim" aria-label="Fechar menu" onClick={() => setOpen(false)}/>}
  <aside className={open ? "sidebar open" : "sidebar"} id="app-sidebar">
    <Brand/>
    <nav aria-label="Menu do Velyon">{nav.map(({ id, icon: Icon }) =>
      <button data-focusable key={id} title={id} className={(page === id || id==="Catálogo"&&catalogActive) ? "nav-item active" : "nav-item"}
        aria-current={page === id || id==="Catálogo"&&catalogActive ? "page" : undefined} onClick={() => navigate(id)}>
        <Icon size={20}/><span>{id}</span>
      </button>
    )}{kidsProfile && <button data-focusable className="nav-item nav-kids" onClick={() => switchProfile(kidsProfile.id)}>
      <Sparkles size={20}/><span>Kids</span>
    </button>}{!kids && <AccountLogoutButton menu className="nav-item nav-logout"/>}</nav>
  </aside>
  <main className={"main"+(page==="TV ao Vivo"?" main-live":"")}>
    <header className="topbar">
      <button className="mobile-menu icon-button" onClick={() => setOpen(value => !value)}
        aria-label="Abrir menu" aria-controls="app-sidebar" aria-expanded={open}><Menu size={22}/></button>
      <span className="small-brand"><img src={iconUrl} alt=""/>Velyon <b>Play</b></span>
      <span className="spacer"/>
      <button className="icon-button immersive-toggle" data-focusable aria-pressed={immersive}
        title={immersive?"Sair do modo imersivo":"Modo imersivo"} aria-label={immersive?"Sair do modo imersivo":"Modo imersivo"}
        onClick={toggleImmersive}>{immersive?<Minimize size={19}/>:<Fullscreen size={19}/>}</button>
      <button className="header-search" data-focusable aria-label="Abrir pesquisa" onClick={() => navigate("Pesquisar")}>
        <Search size={19}/><span>{kids ? "Buscar no Kids" : "Buscar no catálogo"}</span>
      </button>
      <button className="profile-chip" data-focusable aria-label={kids ? "Trocar perfil Kids" : "Trocar perfil"}
        title={"Perfil ativo: " + profileName} onClick={() => kids ? navigate("Sair do Kids") : onProfiles()}>
        <ProfileAvatar profile={profile}/><strong>{profileName}</strong>
      </button>
    </header>{draftPreview && <div className="catalog-preview-banner" role="status">Prévia do catálogo
  <button data-focusable onClick={()=>setDraftPreview(null)}>Encerrar prévia</button></div>}{page!=="Início" && !["Admin","Comunidade","Rádio","TV ao Vivo","Configurações","Shorts","Jogos","Sair do Kids","Musicais"].includes(page) && catalogRecovery}{kids && ["Início","Vídeos","Desenhos","Filmes"].includes(page)?<section className="kids-home listing">
  {page==="Início"&&catalogRecovery}
  <KidsCategoryNav page={page} navigate={navigate} youtube={kidsYoutube}/>
  {page==="Início"&&<Suspense fallback={<p role="status">Carregando Kids…</p>}><KidsWelcome resume={continuing[0]} play={item=>void play(item)} favorites={()=>navigate("Favoritos")} games={()=>navigate("Jogos")} music={kidsMusicCollections.length?()=>navigate("Musicais"):undefined}/></Suspense>}
  <KidsBrowse page={page} items={items} age={kidsAge(profile.id)} profileId={profile.id} loading={loadingShared} youtube={kidsYoutube} navigate={navigate} cards={cards} play={item=>void play(item)}/>
</section>:kids&&page==="Jogos"?<Suspense fallback={<p className="empty">Abrindo Jogos…</p>}><KidsGames profileId={profile.id}/></Suspense>:kids&&page==="Musicais"?<section className="kids-home kids-musicals listing"><KidsCategoryNav page={page} navigate={navigate} youtube={kidsYoutube}/><div className="kids-welcome"><span className="kids-symbol" aria-hidden="true"><Music size={38}/></span><div><h1>Musicais</h1><p>Canções e clipes aprovados para o Kids.</p></div></div>{kidsMusicMixQueue.length>0?<><div className="kids-mix-panel"><span className="kids-mix-art" aria-hidden="true"><Music size={42}/></span><div><span className="eyebrow">MIX ALEATÓRIO</span><h2>Mix musical</h2><p>{kidsMusicMixQueue.length} vídeos · {kidsMusicCollections.length} playlists</p><button data-focusable className="primary" disabled={browserYouTubeMix && !!kidsMixPlaybackQueue[0]?.youtubeId && kidsMixReadyId !== kidsMixPlaybackQueue[0].id} onClick={()=>startMusicMix(kidsMixPlaybackQueue)}><Shuffle size={18}/> {!browserYouTubeMix || kidsMixReadyId === kidsMixPlaybackQueue[0]?.id || !kidsMixPlaybackQueue[0]?.youtubeId ? "Embaralhar e reproduzir" : "Preparando o Mix..."}</button></div></div><h2>Playlists musicais</h2>{cards(kidsMusicCollections)}</>:<p className="empty">As playlists musicais aprovadas para o Kids aparecerão aqui. No painel de importação, classifique os vídeos como musicais e marque a aprovação para o Kids.</p>}</section>:page==="Início"?<>
  <HomeSpotlight favorites={favorites} onFavorite={toggle} items={highlights} settings={spotlightSettings}
    onRotation={enabled => updateSpotlight({ ...spotlightSettings, mode: enabled ? "on" : "off" })} suspended={!!(detail || playing || open)} onPlay={item => void play(item)} onDetails={openDetail}/>
  <ResumeShelf items={resumeItems} progressOf={progressOf} play={play} fallback={iconUrl}
    refresh={() => refreshProgress(n => n + 1)}/>
  {(loadingShared || loadingCatalog) && !homeCollections?.shelves.some(shelf=>shelf.items.some(i=>i.kind!=="Canal")) && <LoadingPosters/>}{catalogRecovery}
  <div className="home-quickbar">
    <nav className="home-category-links" aria-label="Atalhos de categorias">
      {HOME_CATEGORIES.map(({id,icon:Icon})=><button key={id} type="button" data-focusable
        aria-label={"Abrir categoria "+id} onClick={()=>navigate(id)}><Icon size={15} aria-hidden="true"/><span>{id}</span></button>)}
    </nav>
    {homeCollections&&!loadingShared&&<Suspense fallback={null}><DiscoveryInterests interests={interests} genres={discoveryGenres} onChange={changeInterests}/></Suspense>}
  </div>
  {loadingShared && homeCollections?.shelves.some(shelf=>shelf.items.some(i=>i.kind!=="Canal")) && <p className="catalog-sync-status" role="status">Atualizando catálogo…</p>}
  {homeCollections && <HomeRows collections={homeCollections} cards={cards} open={openDetail} navigate={navigate}/> }
</>:page==="Rádio"&&!kids?null:page==="Shorts"?<Suspense fallback={<p className="empty">Abrindo Shorts…</p>}><Shorts menuOpen={open} kidsHeader={kids?<><button data-focusable className="vs-menu" aria-label="Abrir menu" aria-controls="app-sidebar" aria-expanded={open} onClick={()=>setOpen(!open)}><Menu size={20}/></button>
      <h1>Shorts Kids</h1>
      <button data-focusable className="vs-immersive" aria-label={immersive?"Sair do modo imersivo":"Modo imersivo"} aria-pressed={immersive} onClick={toggleImmersive}>{immersive?<Minimize size={18}/>:<Fullscreen size={18}/>}</button>
      <button data-focusable className="vs-exit" aria-label="Sair do Kids" onClick={()=>navigate("Sair do Kids")}>Sair</button></>:undefined} profile={profile} catalog={kids?undefined:sharedCatalog?.items} savedOnly={savedShorts} upload={()=>{navigate("Comunidade");setSendShort(true)}}/></Suspense>:page==="Música"&&!kids?<Suspense fallback={<p role="status">Carregando músicas…</p>}><MusicPage progressOf={progressOf} activeId={playing?.id} opened={musicOpened} items={items.filter(isMusic)} play={startMusicMix}/></Suspense>:<section className={(showSchedule ? "listing schedule-view" : "listing")+(page==="TV ao Vivo"?" live-browser":"")}><h1>{catalogActive?"Catálogo":page}</h1>{page==="Favoritos"&&!kids&&<button data-focusable className="secondary" onClick={()=>{setSavedShorts(true);setPage("Shorts")}}>Shorts salvos</button>}
{kids&&page==="TV ao Vivo"&&<KidsCategoryNav page={page} navigate={navigate} youtube={kidsYoutube}/>}
{catalogActive&&<nav className="catalog-type-filters" aria-label="Categorias do catálogo">
  <button data-focusable aria-pressed={page==="Catálogo"} onClick={()=>navigate("Catálogo")}>Todos</button>
  {CATALOG_CATEGORIES.map(({id,icon:Icon})=><button key={id} data-focusable aria-pressed={page===id} onClick={()=>navigate(id)}><Icon size={17}/>{id}</button>)}
</nav>}
{entertainment&&<div className={"channel-filters"+(catalogActive?" catalog-filters":"")}><input data-focusable aria-label="Buscar conteúdo" placeholder="Buscar título..." value={query} onChange={e=>setQuery(e.target.value)}/>{page==="Filmes" && <button data-focusable className="secondary" aria-pressed={shortOnly} onClick={()=>{setShortOnly(!shortOnly);setContentLimit(48)}}>Até 10 minutos</button>}<select data-focusable aria-label="Gênero" value={genreFilter} onChange={e=>setGenreFilter(e.target.value)}>{genres.map(g=><option key={g} value={g}>{g==="Todos"?"Todos os gêneros":g}</option>)}</select><select data-focusable aria-label="Ano de lançamento" value={yearFilter} onChange={e=>setYearFilter(e.target.value)}><option value="Todos">Todos os anos</option>{years.map(y=><option key={y}>{y}</option>)}</select><select data-focusable aria-label="Ordenação" value={sortOrder} onChange={e=>setSortOrder(e.target.value)}><option value="default">Destaques</option><option value="az">A–Z</option><option value="za">Z–A</option></select><span>{visibleMatching.length} títulos</span></div>}{page==="TV ao Vivo"&&<div className="live-browser-toolbar">
  <div className="live-search-row"><input data-focusable aria-label="Buscar canal" placeholder="Buscar canal..." value={query} onChange={e=>setQuery(e.target.value)}/>
    <div className="live-layout" role="group" aria-label="Visualização dos canais">
      <button data-focusable aria-label="Canais" title="Canais" aria-pressed={!scheduleView} onClick={()=>setScheduleView(false)}><Tv size={18}/><span>Canais</span></button>
      <button data-focusable aria-label="Programação" title="Programação" aria-pressed={scheduleView} onClick={()=>setScheduleView(true)}><Layers size={18}/><span>Programação</span></button>
    </div></div>
  <div className="live-filter-row"><select hidden={kids} data-focusable aria-label="Lista de canais" value={channelScope} onChange={event=>{setChannelScope(event.target.value as ChannelScope);setChannelGenre("Todos");}}><option value="curated">Seleção Velyon</option><option value="youtube">Canais do YouTube</option><option value="tested">Canais testados</option><option value="audited">IPTV · amostras validadas</option><option value="official">Fontes oficiais testadas</option><option value="rs">Rio Grande do Sul</option><option value="open">Canais Abertos</option><option value="full">Brasil Full</option><option value="all">Todas as fontes</option></select>
  <select data-focusable aria-label="Categoria de canal" value={channelGenre} onChange={e=>setChannelGenre(e.target.value)}>{channelGenres.map(g=><option key={g}>{g}</option>)}</select><span className="live-filter-count" aria-live="polite">{matching.length} canais</span></div>
</div>}{page==="TV ao Vivo"&&channelScope==="official"&&<p className="channel-note">Sinais oficiais reproduzidos em teste real. A disponibilidade pode variar conforme a emissora.</p>}{page==="TV ao Vivo"&&(channelScope==="all"||channelScope==="full")&&<p className="channel-note">A lista externa pode conter sinais fora do ar ou restritos ao player da emissora.</p>}{page==="Animes"&&<div className="anime-filters">{["Todos","Dublados","Legendados"].map(label=><button key={label} data-focusable aria-pressed={animeFilter===label} onClick={()=>setAnimeFilter(label)}>{label}{label==="Todos"?"":" PT-BR"}</button>)}</div>}{animeChannels.length>0&&<section aria-labelledby="anime-live-title" className="anime-live">
  <h2 id="anime-live-title">Animes ao vivo</h2>{cards(animeChannels)}
</section>}{page==="Pesquisar"&&<div className="channel-filters"><input aria-label="Pesquisar no catálogo" data-focusable autoFocus placeholder={kids ? "Buscar no Kids..." : "Buscar filmes, séries e canais..."} maxLength={120} value={query} onChange={e=>setQuery(e.target.value)}/><select data-focusable aria-label="Tipo de conteúdo" value={searchKind} onChange={e=>{setSearchKind(e.target.value as SearchKind);setContentLimit(48)}}>
  {Object.entries({Todos:"Todos", Filme:"Filmes", Série:"Séries", Anime:"Animes", ...(!kids && {Canal:"Canais ao vivo"})}).map(([value,label])=><option key={value} value={value}>{label}</option>)}
</select><span role="status">{remoteEnabled&&remoteSearch.total!==null?remoteSearch.total+localSearch.length:visibleMatching.length} resultados</span></div>}{page==="Pesquisar"&&pendingDetail&&<p role="status">Carregando detalhes e episódios…</p>}{page==="Pesquisar"&&discoveryNotice&&<p role="alert">{discoveryNotice}</p>}{page==="Pesquisar"&&remoteEnabled&&remoteSearch.loading&&<p role="status">Pesquisando catálogo…</p>}{kids&&page==="Sair do Kids"?<KidsExit/>:page==="Configurações"&&!kids?<Suspense fallback={<p className="empty" role="status">Carregando configurações…</p>}><SettingsScreen section={settingsSection} onSection={setSettingsSection}
  autoAdvance={autoAdvance} onAutoAdvance={toggleAutoAdvance} spotlight={spotlightSettings} onSpotlight={updateSpotlight}
  onKidsCreated={() => setKidsProfile(profiles().find(profile => profile.kids === true))}
  catalog={<>
    <div className="settings-card">
      <h3>Acervo e fontes</h3>
      <ul className="source-status"><li>{catalogStatus}</li><li>{iptvStatus}</li></ul>
      {drive.cloudSetupMissing && <p role="status">Acervo indisponível nesta implantação. Confira as variáveis do ambiente Preview na Vercel.
        {drive.cloudSetupIssues.length > 0 && <><br/>{drive.cloudSetupIssues.join(" · ")}</>}
      </p>}
      {drive.cloudDriveEnabled && !drive.cloudPublicAccess &&
        <CloudDriveSettings unlocked={drive.cloudUnlocked} onAccess={() => void drive.refresh(true)}/>}
      {drive.status && <>
        <p role="status">{drive.status}</p>
        <button data-focusable className="secondary" onClick={() => void drive.refresh(true)}>Atualizar acervo</button>
      </>}
    </div>
  </>}/></Suspense>
:page==="Comunidade"&&!kids?<Suspense fallback={<p>Abrindo comunidade…</p>}><Community shortMode={sendShort}/></Suspense>
:page==="Admin"&&!kids?<Suspense fallback={<p role="status">Abrindo painel…</p>}>
  <SharedCatalogAdmin driveItems={driveItems} refreshDrive={drive.refresh} onUpdate={updateSharedCatalog} epgSettings={adminKey=><><GuideSettings url={guideUrl} setUrl={setGuideUrl} status={guideStatus}/><LiveSources adminKey={adminKey} items={tvItems} refresh={refreshIPTV} onPlay={item=>void play(item)}/></>}/>
    <CatalogEditor draft={editorDraft} setDraft={setEditorDraft} active={revisions.active} previous={revisions.previous}
      previewing={draftPreview !== null} onPreview={setDraftPreview} onApply={applyRevision} onOpenPreview={() => setPage("Filmes")}/>
</Suspense>:matching.length?<>{loadingShared && <p role="status">Atualizando catálogo…</p>}{page==="TV ao Vivo"?(scheduleView||kids?<LiveGuide logos={channelLogos} items={matching.slice(0,channelLimit)} guide={guide} now={now} kids={kids} disabled={!!playing} play={item=>void play(item)}/>:<>{cards(matching.slice(0,channelLimit).filter(i=>!i.selectedLiveId))}{matching.slice(0,channelLimit).some(i=>i.selectedLiveId)&&<LiveGuide logos={channelLogos} items={matching.slice(0,channelLimit).filter(i=>i.selectedLiveId)} guide={guide} now={now} disabled={!!playing} play={item=>void play(item)} grid/>}</>):cards(visibleMatching.slice(0,contentLimit))}{page==="TV ao Vivo"&&matching.length>channelLimit&&<button data-focusable className="secondary" onClick={()=>setChannelLimit(n=>n+48)}>Carregar mais canais</button>}{page!=="TV ao Vivo"&&(visibleMatching.length>contentLimit||page==="Pesquisar"&&remoteEnabled&&remoteSearch.hasMore)&&<button data-focusable className="secondary" disabled={page==="Pesquisar"&&remoteEnabled&&remoteSearch.loading} onClick={()=>{setContentLimit(n=>n+48);if(page==="Pesquisar"&&remoteEnabled&&remoteSearch.hasMore)void remoteSearch.loadMore()}}>Carregar mais títulos</button>}</>:<p className="empty" role="status">{page==="Pesquisar"&&remoteEnabled&&remoteSearch.loading?"Pesquisando catálogo…":loadingShared?"Carregando catálogo…":sharedFailed?"Catálogo compartilhado indisponível.":page==="Doramas"?"Nenhum dorama encontrado. Esta coleção reúne séries do gênero Dorama.":page==="Animes"?"Nenhum anime sob demanda disponível para este filtro.":page==="TV ao Vivo"?"Nenhum canal disponível nesta lista.":"Nenhum título disponível nesta seção."}</p>}</section>}
{!kids && (page === "Rádio" || radioMounted) &&
  <Suspense fallback={page === "Rádio" ? <p role="status">Carregando rádios…</p> : null}>
    <RadioScreen expanded={page === "Rádio"} onExpand={() => navigate("Rádio")}
      onStart={() => { floating.current?.close(); if (musicPlaying) stopPlayback(); setRadioMounted(true); }} onDismiss={() => setRadioMounted(false)}/>
  </Suspense>}
{desktopStatus&&<div role="status" className="desktop-status">{desktopStatus}<button onClick={()=>setDesktopStatus("")}>Fechar aviso</button></div>}</main><nav className="mobile-bottom" aria-label="Navegação principal">{nav.filter(n=>kids ? ["Início","Jogos","Shorts","Musicais","Favoritos","Sair do Kids"].includes(n.id) : ["Início","TV ao Vivo","Shorts","Pesquisar","Favoritos"].includes(n.id)).map(({id,icon:Icon})=><button key={id} aria-current={page===id?"page":undefined} className={(page===id?"active ":"")+(id==="Shorts"?"mobile-shorts":id==="Jogos"?"mobile-games":"")} onClick={()=>{navigate(id);window.scrollTo(0,0)}}>{id==="Shorts"?<span className="mobile-shorts-emblem" aria-hidden="true"><Play size={19} fill="currentColor" strokeWidth={2.5}/><span className="mobile-shorts-spark">✦</span></span>:<Icon size={21}/>}<span>{id==="TV ao Vivo"?"TV":id}</span></button>)}</nav>{detail&&canOpen(detail)&&<div className="modal-backdrop" onClick={()=>setDetail(null)}><div key={detail.id} className={detail.kind==="Canal"?"detail channel-detail":"detail title-dialog"} role="dialog" aria-modal="true" aria-label={detail.title} onClick={e=>e.stopPropagation()}><button autoFocus data-focusable className="close" onClick={()=>setDetail(null)} aria-label="Fechar"><X/></button>{detail.kind==="Canal"?<ChannelArtwork item={detail} logos={channelLogos[logoKey(detail)??""]} fallback={iconUrl}/>:
  <TitleArt item={detail} progress={progressOf(detail.id)} duration={detail.durationMinutes ? formatDuration(detail.durationMinutes) : ""}/>}
<div className="detail-body">
{detail.kind==="Canal"&&<><span className="eyebrow">{detail.kind} · {detail.genre}</span><h2>{detail.title}</h2></>}{detail.kind==="Canal"&&<div className="detail-info"><h3>Programação</h3>{programmesFor(guide, detail.epgId).filter(p=>p.stop>now).slice(0,3).map(p=><p key={p.start}>{p.start<=now?"Agora":new Date(p.start).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})} · {p.title}</p>)}{!programmesFor(guide, detail.epgId).some(p=>p.stop>now)&&<p>{guideStatus==="Programação atualizada"||guideStatus.startsWith("Grade padrão")?"Sem programação para este canal":guideStatus}</p>}</div>}<div className="hero-actions detail-actions"><button data-focusable className="primary" onClick={()=>play(detail)}><Play/> {progressOf(detail.id)>0?"Continuar":"Assistir"}</button><button data-focusable className="secondary" aria-expanded={infoOpen} onClick={()=>setInfoOpen(v=>!v)}><Info/> Mais informações</button>{!kids&&<OfficialChannelLink item={detail}/>}{progressOf(detail.id)>0&&<button data-focusable className="secondary detail-icon" aria-label="Recomeçar" title="Recomeçar" onClick={()=>play(detail,true)}><RotateCcw/></button>}<button data-focusable className="secondary detail-icon" aria-label={favorites.includes(detail.id)?"Remover favorito":"Favoritar"} title={favorites.includes(detail.id)?"Remover favorito":"Favoritar"} aria-pressed={favorites.includes(detail.id)} onClick={()=>toggle(detail)}><Heart fill={favorites.includes(detail.id)?"currentColor":"none"}/></button>{detailResume&&<button data-focusable className="secondary" onClick={()=>void play(detailResume)}><Play/> Continuar série · T{detailResume.season||1} E{detailResume.episode||1}</button>}</div>{!infoOpen && detail.kind!=="Canal" && detail.description && <p className="title-intro">{detail.description}</p>}
{infoOpen&&<div className="detail-info"><h3>Sinopse</h3><p>{detail.description}</p><p>{[detail.kind,detail.genre,detail.year,detail.durationMinutes?formatDuration(detail.durationMinutes):null,detail.rating].filter(Boolean).join(" · ")}</p>{detail.demo&&<p>Conteúdo demonstrativo, não é uma transmissão ao vivo.</p>}{detail.audioLanguages?.length&&<p>Áudio: {detail.audioLanguages.map(language=>language==="ja"?"Japonês":language).join(", ")}</p>}{detail.subtitleLanguages?.length&&<p>Legendas: {detail.subtitleLanguages.join(", ")}</p>}{!!detail.metadataSources?.length&&<p>Metadados: {detail.metadataSources.map((provider,i)=><span key={provider}>{i>0?" · ":""}{kids?provider:<a href={metadataLinks[provider]} target="_blank" rel="noreferrer">{provider}</a>}{provider==="TVmaze"&&" (CC BY-SA)"}</span>)}</p>}{detail.license&&<p>Licença: {detail.license}</p>}{!kids&&detail.trailerId&&<p><a data-focusable target="_blank" rel="noreferrer" href={"https://www.youtube.com/watch?v="+detail.trailerId}>Assistir ao trailer no YouTube</a></p>}{!kids&&detail.sourcePage&&<a href={detail.sourcePage} target="_blank" rel="noreferrer">Fonte original</a>}</div>}{!kids && eligibleForKids(detail) && !detail.id.startsWith("shared-") && <div className="detail-info">
  <button data-focusable className="secondary" aria-pressed={kidsApprovals.includes(kidsMediaKey(detail))}
    onClick={() => toggleKidsApproval(detail)}>
    {kidsApprovals.includes(kidsMediaKey(detail)) ? "Remover do Kids neste dispositivo" : "Aprovar para o Kids neste dispositivo"}
  </button>
  {approvalError && <p role="alert">{approvalError}</p>}
</div>}{detail.seriesId && <EpisodeGuide item={detail} episodes={detailEpisodes} choose={openDetail} progressOf={progressOf}/>}
{related.length>0 && <RelatedTitles items={related} genre={detail.genre} choose={openDetail}/>}
</div></div></div>}{displayedPlayback&&canOpen(displayedPlayback)&&<div ref={musicDock} onClickCapture={event=>{if(livePlaying&&performance.now()-lastChannelSwitch.current<300&&event.target instanceof HTMLVideoElement){event.preventDefault();event.stopPropagation()}}} onPlayingCapture={e=>{const el=e.target as HTMLMediaElement;if(musicPlaying && playing && el.dataset.counted!==playing.id){el.dataset.counted=playing.id;updateMusic(playing,"play")}}} data-video-rotation={videoRotation.rotation||undefined} data-playback-screen={playbackScreen.mode} className={miniPlayer ? "music-dock" : livePlaying ? "live-session-shell" : videoRotation.rotation ? "vod-rotated-shell" : undefined}
>
{miniPlayer && <aside className="music-dock-toolbar" aria-label="Miniplayer de música">
  <MiniPlayer position={dockPosition} key={playing.id} item={playing} media={()=>musicDock.current?.querySelector<HTMLMediaElement>("audio,video")}
    onClose={stopPlayback}
    onExpand={() => {
      setMusicMinimized(false);
      requestAnimationFrame(() => musicDock.current?.querySelector<HTMLButtonElement>("header button")?.focus());
    }}
    onFloat={(playing.youtubeId ? (!!pip || /^https?:$/.test(location.protocol)) : document.pictureInPictureEnabled) ? floatMusic : undefined}
    previous={playbackPrevious ? () => void play(playbackPrevious) : undefined}
    next={playbackNext ? () => void play(playbackNext) : undefined}/>
</aside>}
<Playback screen={playbackScreen} cueSeason={episodeList.flatMap(e=>{const url=drivePlaybackSources(e)?.[0];return url?[{url,episode:e.episode,season:e.season}]:[]})} kids={kids} musicMinimized={miniPlayer} musicMode={kids ? !!displayedPlayback&&kidsCategoryOf(displayedPlayback)==="music" : page==="Música"||!!playing&&isMusic(playing)} key={playing && coldVideo === playing.id ? "cold:" + playing.id : displayedPlayback.id} preloadOnly={!playing} onYoutubeReady={setKidsMixReadyId} refresh={displayedPlayback.kind==="Canal"?refreshIPTV:refreshCatalog} item={items.find(item=>item.id===displayedPlayback.id)||displayedPlayback}
  episodePicker={<>{videoRotation.available && <button data-focusable aria-label={videoRotation.manual?"Voltar à rotação automática":"Girar tela"} title={videoRotation.manual?"Voltar à rotação automática":"Girar tela"} aria-pressed={videoRotation.manual} onClick={videoRotation.toggle}><RotateCw size={17}/></button>}{musicPlaying && !samsungAvailable() && !miniPlayer &&
    <button data-focusable aria-label="Minimizar música" title="Minimizar música" onClick={minimizeMusic}><Minimize2/><span className="music-control-text">Minimizar música</span></button>}
  {playing?.seriesId && episodeList.length > 1 ? <span className="music-episode-container"><ListMusic className="music-episode-icon" aria-hidden="true"/><select data-focusable aria-label="Escolher episódio"
    className="player-episode-picker" value={playing.id} onChange={event => {
      const next = episodeList.find(entry => entry.id === event.target.value);
      if (next) void play(next);
    }}>{episodeList.map(entry => <option key={entry.id} value={entry.id}>{episodeCode(entry)} · {entry.title}</option>)}</select></span> : undefined}</>}
  onChannel={switchChannel}
  onNativeFallback={mobileAndroid&&playing?.kind==="Canal"&&sourcesFor(playing,"android").length?playLiveAlternative:undefined}
  autoAdvance={autoAdvance || !!playbackQueue} nextTitle={playbackNext?.title}
  onPrevious={playbackPrevious?()=>{void play(playbackPrevious)}:undefined}
  onNext={playbackNext?()=>{void play(playbackNext)}:undefined}
  onClose={stopPlayback}/></div>}</div>}
