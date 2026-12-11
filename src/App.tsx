import PlaybackDiagnostics from "./PlaybackDiagnostics";
import { recordPlayback } from "./playbackMetrics";
import CloudDriveSettings from "./CloudDriveSettings";
import ProfileSettings from "./ProfileSettings";
import { activeProfile, kidsYoutubeAllowed, profileKey, profiles, switchProfile } from "./profiles";
import { eligibleForKids, kidsItems, kidsMediaKey, readKidsApprovals, saveKidsApprovals } from "./kidsCatalog";
import KidsExit from "./KidsExit";
import { readRevisions, saveRevisions } from "./catalogRevisions";
import CatalogEditor from "./CatalogEditor";
import SharedCatalogAdmin from "./SharedCatalogAdmin";
import { parseSharedCatalog, sharedCatalogUrl, type SharedCatalog } from "./sharedCatalog";
import NextEpisodePrompt from "./NextEpisodePrompt";
import{useCallback,useEffect,useRef,useState,useMemo}from"react";
import{Home,Tv,Clapperboard,Layers,Search,Heart,History,Settings,Play,Info,ChevronRight,Wifi,X,Menu,ArrowLeft,Sparkles}from"lucide-react";
import type Hls from"hls.js";import {sourcesFor,episodesFor,sourceWorked,sourceFailed} from "./sources";import {mergeCatalogs} from "./mergeCatalogs";import {usePlaybackSource} from "./usePlaybackSource";import SamsungPlayer,{samsungAvailable} from "./SamsungPlayer";import {initTV,remoteKey,tvPlatform} from "./tvPlatform";import {Pause,RotateCcw,RotateCw,Maximize,Volume2,VolumeX} from "lucide-react";import {nativePlay} from "./nativePlayer";import {App as NativeApp} from "@capacitor/app";import {Capacitor} from "@capacitor/core";import{type Item}from"./catalog";import {useCatalog} from "./remoteCatalog";import {useLivePlaylists} from "./useLivePlaylists";import {useGuide,GuideSettings,programmesFor} from "./epg";
import {channelInScope,liveCatalog,type ChannelScope} from "./liveCatalog";
import {isAnimeBroadcast} from "./iptv";
import {catalogTitle, isCompleteTitle} from "./vodCatalog";
import DrivePlayer from "./DrivePlayer";
import { useDriveCatalog } from "./driveCatalog";
import EmbeddedPlayer from "./EmbeddedPlayer";
const NAV=[{id:"Início",icon:Home},{id:"TV ao Vivo",icon:Tv},{id:"Filmes",icon:Clapperboard},{id:"Séries",icon:Layers},{id:"Animes",icon:Sparkles},{id:"Pesquisar",icon:Search},{id:"Favoritos",icon:Heart},{id:"Histórico",icon:History},{id:"Configurações",icon:Settings}];
function OfficialChannelLink({ item }: { item: Item }) {
  const address = liveCatalog.find(channel => channel.id === item.id)?.sourcePage;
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
function trackPreference(kind: "audio" | "subtitle"): TrackPreference | "off" | undefined {
  try { return JSON.parse(localStorage.getItem(profileKey("velyon-track-" + kind)) || "null") ?? undefined; }
  catch { return undefined; }
}
function rememberTrack(kind: "audio" | "subtitle", track: TrackPreference | "off") {
  const preference = track === "off" ? track : track.lang ? { lang: track.lang } : { name: track.name };
  try { localStorage.setItem(profileKey("velyon-track-" + kind), JSON.stringify(preference)); } catch {}
}
function Player({item,onClose,onNext,nextTitle,autoAdvance,onChannel,refresh}:{item:Item;onClose:()=>void;onNext?:()=>void;nextTitle?:string;autoAdvance:boolean;onChannel?:(delta:number)=>void;refresh?:()=>Promise<void>}){const live=item.kind==="Canal"&&!item.demo;const ref=useRef<HTMLVideoElement>(null);const [showNext,setShowNext]=useState(false);const nextEpisodeAction=useRef(onNext);nextEpisodeAction.current=autoAdvance ? onNext : undefined;const {source,attempt,confirm,reject,retry,refreshing}=usePlaybackSource(item,"web",refresh);const [status,setStatus]=useState("Carregando…");const engine=useRef<Hls|null>(null),frame=useRef<HTMLDivElement>(null);const [clock,setClock]=useState(0),[duration,setDuration]=useState(0),[paused,setPaused]=useState(true),[muted,setMuted]=useState(false),[speed,setSpeed]=useState(1),[audio,setAudio]=useState<{id:number;name:string}[]>([]),[subs,setSubs]=useState<{id:number;name:string}[]>([]),[levels,setLevels]=useState<{id:number;name:string}[]>([]),[audioId,setAudioId]=useState(-1),[subId,setSubId]=useState(-1),[quality,setQuality]=useState(-1);const [resolution,setResolution]=useState(0);const [controlsVisible,setControlsVisible]=useState(true);const [fit,setFit]=useState<"contain"|"cover">("contain");const hideTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);function reveal(){setControlsVisible(true);clearTimeout(hideTimer.current);if(!paused&&!status)hideTimer.current=setTimeout(()=>{if(!frame.current?.querySelector("select:focus,input:focus"))setControlsVisible(false)},3000)}useEffect(()=>{reveal();return()=>clearTimeout(hideTimer.current)},[paused,status]);useEffect(()=>{if(!tvPlatform())return;const key=(e:KeyboardEvent)=>{const k=remoteKey(e),v=ref.current;if(!v)return;if(k==="MediaPlayPause"){e.preventDefault();togglePlayback()}else if(k==="MediaPlay"){e.preventDefault();void v.play().catch(()=>{})}else if(k==="MediaPause"){e.preventDefault();v.pause()}else if(k==="MediaStop"){e.preventDefault();onClose()}else if(k==="MediaRewind"||k==="MediaFastForward"){e.preventDefault();seek(k==="MediaRewind"?-10:10)}else return;reveal()};window.addEventListener("keydown",key);return()=>window.removeEventListener("keydown",key)},[paused,status,onClose]);const fmt=(n:number)=>Math.floor(n/60)+":"+String(Math.floor(n%60)).padStart(2,"0");function seek(delta:number){const v=ref.current;if(v&&Number.isFinite(v.duration))v.currentTime=Math.max(0,Math.min(v.duration,v.currentTime+delta))}function togglePlayback(){const v=ref.current;if(v){if(v.paused)void v.play().catch(()=>setStatus("Não foi possível iniciar."));else v.pause()}}useEffect(()=>{const v=ref.current;if(!v||!source)return;let hls:Hls|undefined;let timer:ReturnType<typeof setTimeout>|undefined;let failures=0;let startup:ReturnType<typeof setTimeout>|undefined;let failed=false;let disposed=false;let started=false;let buffering=false;const attemptStarted=performance.now();const key=profileKey("velyon-progress-" + item.id);const save=(preserve=false)=>{if(live)return;if(Number.isFinite(v.duration)&&v.currentTime>0)try{if(v.ended||!preserve&&v.duration-v.currentTime<5)localStorage.removeItem(key);else localStorage.setItem(key,String(v.currentTime))}catch{}};const restore=()=>{if(live)return;try{const t=Number(localStorage.getItem(key));if(Number.isFinite(v.duration)&&t>0&&t<v.duration-5)v.currentTime=t}catch{}};const ready=()=>{if(failed)return;
if(!started) recordPlayback({kind:"início",milliseconds:Math.round(performance.now()-attemptStarted)});
started=true;
buffering=false;clearTimeout(startup);startup=undefined;confirm(source);setStatus("")};const waiting=()=>{if(failed)return;
if(started && !buffering && !v.seeking && !v.paused) {
  buffering=true;
  recordPlayback({kind:"interrupção"});
}setStatus("Carregando…");startup??=setTimeout(error,15000)};const error=()=>{if(disposed||failed)return;failed=true;recordPlayback({kind:"falha"});clearTimeout(startup);save(true);if(reject(source))setStatus("Carregando…");else setStatus("Fonte indisponível. Verifique a conexão ou tente novamente.")};startup=setTimeout(error,15000);const saveProgress=()=>save();v.addEventListener("loadedmetadata",restore);v.addEventListener("timeupdate",saveProgress);v.addEventListener("ended",saveProgress);const next=()=>{if(nextEpisodeAction.current)setShowNext(true)};v.addEventListener("ended",next);v.addEventListener("playing",ready);v.addEventListener("waiting",waiting);v.addEventListener("error",error);setStatus("Carregando…");
setAudio([]); setSubs([]); setLevels([]); setQuality(-1); setResolution(0);
const start = async () => {
  const isHls = /\.m3u8(?:$|[?#])/i.test(source);
  const nativeHls = v.canPlayType("application/vnd.apple.mpegurl");
  const preferNativeHls = nativeHls && (tvPlatform() || Capacitor.isNativePlatform() ||
    /AppleWebKit/i.test(navigator.userAgent) && !/Chrom(e|ium)|Edg|OPR/i.test(navigator.userAgent));
  const Hls = isHls && !preferNativeHls ? (await import("hls.js")).default : undefined;
  if (disposed || failed) return;
  if (Hls?.isSupported()) {
    const audioPreference = trackPreference("audio");
    const subtitlePreference = trackPreference("subtitle");
    hls = new Hls({
      maxBufferLength: live ? 8 : 20,
      maxMaxBufferLength: live ? 20 : 40,
      audioPreference: audioPreference === "off" ? undefined : audioPreference,
      subtitlePreference: subtitlePreference === "off" ? undefined : subtitlePreference,
    });
    if (subtitlePreference === "off") hls.subtitleDisplay = false;
engine.current=hls;const refresh=()=>{if(!hls)return;setAudio(hls.audioTracks.map((t,id)=>({id,name:t.name||t.lang||"Áudio "+(id+1)})));setSubs(hls.subtitleTracks.map((t,id)=>({id,name:t.name||t.lang||"Legenda "+(id+1)})));setLevels(hls.levels.map((t,id)=>({id,name:t.height?t.height+"p":"Qualidade "+(id+1)})));setAudioId(hls.audioTrack);setSubId(hls.subtitleDisplay ? hls.subtitleTrack : -1)};hls.on(Hls.Events.MANIFEST_PARSED,refresh);hls.on(Hls.Events.AUDIO_TRACKS_UPDATED,refresh);hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED,refresh);hls.on(Hls.Events.ERROR,(_,data)=>{if(!data.fatal)return;if([401,403,404,410].includes(data.response?.code ?? 0)||++failures>2){error();return}waiting();if(data.type===Hls.ErrorTypes.NETWORK_ERROR){clearTimeout(timer);timer=setTimeout(()=>hls?.startLoad(),500*failures)}else if(data.type===Hls.ErrorTypes.MEDIA_ERROR)hls?.recoverMediaError();else error()});hls.loadSource(source);hls.attachMedia(v);
  } else {
    v.src=source;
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
return()=>{disposed=true;clearTimeout(timer);clearTimeout(startup);save(failed);v.removeEventListener("loadedmetadata",restore);v.removeEventListener("timeupdate",saveProgress);v.removeEventListener("ended",saveProgress);v.removeEventListener("ended",next);v.removeEventListener("playing",ready);v.removeEventListener("waiting",waiting);v.removeEventListener("error",error);hls?.destroy();engine.current=null;v.pause();v.removeAttribute("src");v.load()}},[item.id,live,attempt,source]);
if(!source&&!refreshing&&(item.youtubeId||item.spallaLiveId))return <EmbeddedPlayer item={item} onClose={onClose} onNext={onNext}/>;
return <div className={"player-overlay premium-player"+(controlsVisible?"":" controls-hidden")} ref={frame} onPointerMove={reveal} onPointerDown={reveal} onKeyDown={reveal} onFocus={reveal}><header><button autoFocus onClick={onClose}><ArrowLeft/> Voltar</button><strong>{item.title}</strong>{live&&<span className="live-label">AO VIVO</span>}<button onClick={retry}>Reconectar</button></header>{source?<><div className="premium-stage"><video ref={ref} style={{objectFit:fit}} autoPlay playsInline onClick={()=>{if(!controlsVisible)reveal();else togglePlayback()}} onPlay={()=>{setPaused(false);setShowNext(false)}} onPause={()=>setPaused(true)} onTimeUpdate={e=>{setClock(e.currentTarget.currentTime);setResolution(e.currentTarget.videoHeight)}} onDurationChange={e=>setDuration(Number.isFinite(e.currentTarget.duration)?e.currentTarget.duration:0)}/><div className="premium-center"><button aria-label={live?"Canal anterior":"Retroceder 10 segundos"} onClick={()=>live?onChannel?.(-1):seek(-10)}>{live?<ArrowLeft/>:<><RotateCcw/>10s</>}</button><button aria-label={paused?"Reproduzir":"Pausar"} onClick={togglePlayback}>{paused?<Play/>:<Pause/>}</button><button aria-label={live?"Próximo canal":"Avançar 10 segundos"} onClick={()=>live?onChannel?.(1):seek(10)}>{live?<ChevronRight/>:<><RotateCw/>10s</>}</button></div></div>{item.intro && !live && clock >= item.intro.start && clock < item.intro.end && item.intro.end < duration &&
  <button data-focusable className="primary skip-intro" onClick={()=>{if(ref.current && item.intro) ref.current.currentTime=item.intro.end}}>Pular abertura</button>}
{showNext && onNext && <NextEpisodePrompt title={nextTitle || "Próximo episódio"} onNext={onNext} onCancel={()=>setShowNext(false)}/>}<div role="status" className="player-status">{status}</div><footer className="premium-controls" onBlur={reveal}>{!live&&<input aria-label="Progresso" type="range" min={0} max={duration||1} step={0.1} value={Math.min(clock,duration||1)} disabled={!duration} onChange={e=>{if(ref.current)ref.current.currentTime=Number(e.target.value)}}/>}<div className="premium-tools"><span>{live?"Transmissão ao vivo":fmt(clock)+" / "+(duration?fmt(duration):"AO VIVO")}</span><button aria-label="Silenciar" onClick={()=>{if(ref.current){ref.current.muted=!ref.current.muted;setMuted(ref.current.muted)}}}>{muted?<VolumeX/>:<Volume2/>}</button>{!live&&<select aria-label="Velocidade" value={speed} onChange={e=>{const n=Number(e.target.value);setSpeed(n);if(ref.current)ref.current.playbackRate=n}}>{[0.75,1,1.25,1.5,2].map(n=><option key={n} value={n}>{n}×</option>)}</select>}{audio.length>0&&<select aria-label="Áudio" value={audioId} onChange={e=>{const n=Number(e.target.value);const hls=engine.current;
if(hls?.audioTracks[n]) {
  rememberTrack("audio", hls.audioTracks[n]);
  hls.audioTrack=n;
  setAudioId(n);
}}}>{audio.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select>}{subs.length>0&&<select aria-label="Legendas" value={subId} onChange={e=>{const n=Number(e.target.value);const hls=engine.current;
if(hls && (n===-1 || hls.subtitleTracks[n])) {
  rememberTrack("subtitle", n===-1 ? "off" : hls.subtitleTracks[n]);
  hls.subtitleTrack=n;
  hls.subtitleDisplay=n!==-1;
  setSubId(n);
}}}><option value={-1}>Sem legendas</option>{subs.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select>}{resolution>0&&<span className="video-resolution">{resolution}p</span>}{levels.length>0&&<select aria-label="Qualidade" value={quality} onChange={e=>{const n=Number(e.target.value);if(engine.current)engine.current.currentLevel=n;setQuality(n)}}><option value={-1}>Auto</option>{levels.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select>}<button aria-label="Proporção da imagem" title="Ajustar proporção" onClick={()=>setFit(v=>v==="contain"?"cover":"contain")}>{fit==="contain"?"Original":"Preencher"}</button><button aria-label="Tela cheia" onClick={()=>{if(document.fullscreenElement)void document.exitFullscreen();else if(frame.current?.requestFullscreen)void frame.current.requestFullscreen().catch(()=>setStatus("Tela cheia indisponível."))}}><Maximize/></button></div></footer></>:<div className="player-empty"><section>
  <p role="status">{refreshing?"Buscando outro sinal…":live?"Transmissão indisponível no momento.":"Fonte de reprodução indisponível."}</p>
  {!refreshing&&<div className="player-empty-actions"><button className="secondary" onClick={retry}>Tentar novamente</button>
  <OfficialChannelLink item={item}/></div>}
</section></div>}</div>}
function Playback(props: Parameters<typeof Player>[0] & { kids?: boolean }) {
  if (props.item.driveId) return <DrivePlayer {...props}/>;
  if((props.item.youtubeId || props.item.spallaLiveId) && !sourcesFor(props.item).length) return <EmbeddedPlayer {...props}/>;
  return samsungAvailable() ? <SamsungPlayer {...props}/> : <Player {...props}/>;
}
export default function App(){
const [profile] = useState(activeProfile);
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
const nav = kids ? [
  ...NAV.filter(item => ["Início", "Pesquisar", "Favoritos", "Histórico"].includes(item.id)),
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
const [page,setPageState]=useState("Início");const {items:catalogItems,status:catalogStatus,refresh:refreshCatalog}=useCatalog();const {lists:iptvLists,refresh:refreshIPTV,status:iptvStatus}=useLivePlaylists();
const drive = useDriveCatalog();
const [sharedCatalog, setSharedCatalog] = useState<SharedCatalog | null>(null);
const updateSharedCatalog = useCallback((catalog: SharedCatalog) => {
  setSharedCatalog(previous => previous && previous.revision > catalog.revision ? previous : catalog);
}, []);
useEffect(() => {
  const controller = new AbortController();
  async function loadSharedCatalog() {
    try {
      const response = await fetch(sharedCatalogUrl, { signal: controller.signal });
      if (response.ok) updateSharedCatalog(parseSharedCatalog(await response.json()));
    } catch {}
  }
  void loadSharedCatalog();
  return () => controller.abort();
}, [updateSharedCatalog]);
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
const baseItems=useMemo(()=>mergeCatalogs([liveCatalog,visibleCatalog,...iptvLists])
  .filter(item=>isCompleteTitle(item)&&(!isAnimeBroadcast(item)||sourcesFor(item).length>0)),
  [visibleCatalog,iptvLists]);
const items = useMemo(() => {
  const shared = sharedCatalog?.items ?? [];
  return kids ? kidsItems([...baseItems, ...drive.items], shared, new Set(kidsApprovals), kidsYoutubeAllowed())
    : [...baseItems, ...shared, ...drive.items];
}, [baseItems, sharedCatalog, drive.items, kids, kidsApprovals]);
function canOpen(item: Item) {
  return !kids || items.some(entry => kidsMediaKey(entry) === kidsMediaKey(item));
}
const fullIds=useMemo(()=>new Set(iptvLists[1].map(channel=>channel.epgId?.toLowerCase()||channel.id)),[iptvLists]);
useEffect(()=>{initTV();if(tvPlatform())document.querySelector<HTMLElement>(".nav-item")?.focus()},[]);const[query,setQuery]=useState(""),[playing,setPlaying]=useState<Item|null>(null),[detail,setDetail]=useState<Item|null>(null),[favorites,setFavorites]=useState(()=>saved(profileKey("velyon-favorites"))),[history,setHistory]=useState(()=>saved(profileKey("velyon-history"))),[open,setOpen]=useState(false);const {guide,now,status:guideStatus,url:guideUrl,setUrl:setGuideUrl}=useGuide(!kids && (page==="Início"||page==="TV ao Vivo"||detail?.kind==="Canal"));const focusOrigin=useRef<HTMLElement|null>(null);
useEffect(() => {
  if (playing || detail) return;
  if (focusOrigin.current?.isConnected) focusOrigin.current.focus();
  focusOrigin.current = null;
}, [playing, detail]);
function openDetail(item: Item) {
  if (!canOpen(item)) return;
  setApprovalError("");
  if (!detail) focusOrigin.current = document.activeElement as HTMLElement;
  setDetail(item);
}
const [channelScope,setChannelScope]=useState<ChannelScope>("tested");const [channelGenre,setChannelGenre]=useState("Todos");const [channelLimit,setChannelLimit]=useState(48);useEffect(()=>setChannelLimit(48),[channelScope,channelGenre,query,page]);const [genreFilter,setGenreFilter]=useState("Todos");const [yearFilter,setYearFilter]=useState("Todos");const [sortOrder,setSortOrder]=useState("default");const [contentLimit,setContentLimit]=useState(48);useEffect(()=>{setGenreFilter("Todos");setYearFilter("Todos");setSortOrder("default")},[page]);useEffect(()=>setContentLimit(48),[page,query,genreFilter,yearFilter,sortOrder]);const [animeFilter,setAnimeFilter]=useState("Todos");const [seasonFilter,setSeasonFilter]=useState(1);useEffect(()=>setSeasonFilter(detail?.season||1),[detail?.seriesId,detail?.season]);const [infoOpen,setInfoOpen]=useState(false);useEffect(()=>setInfoOpen(false),[detail?.id]);const routeStack=useRef<string[]>([]);function setPage(next:string){if(kids&&!nav.some(item=>item.id===next))return;if(next!==page){routeStack.current.push(page);setPageState(next);window.scrollTo(0,0)}}function goBack(){if(playing)setPlaying(null);else if(detail&&infoOpen)setInfoOpen(false);else if(detail)setDetail(null);else if(open)setOpen(false);else if(page!=="Início"){setPageState(routeStack.current.pop()||"Início");setQuery("");window.scrollTo(0,0)}else if(routeStack.current.length){routeStack.current=[]}}useEffect(()=>{if(!Capacitor.isNativePlatform())return;let disposed=false;const handle=NativeApp.addListener("backButton",()=>goBack());handle.then(h=>{if(disposed)void h.remove()});return()=>{disposed=true;void handle.then(h=>h.remove())}},[page,playing,detail,open,infoOpen]);const [featuredIndex,setFeaturedIndex]=useState(0);const highlights=items.filter(i=>!kids&&i.kind==="Filme"&&(i.durationMinutes||0)>=40).slice(0,8);const featured=highlights[featuredIndex%highlights.length];const touchStart=useRef<{x:number;y:number}|null>(null);const lastSwipe=useRef(0);const [paused,setPaused]=useState(false);function moveHighlight(delta:number){if(!highlights.length)return;setFeaturedIndex(i=>(i+delta+highlights.length)%highlights.length)}useEffect(()=>{if(page!=="Início"||playing||detail||paused||highlights.length<2)return;const timer=window.setInterval(()=>{if(!document.hidden)moveHighlight(1)},6500);return()=>window.clearInterval(timer)},[featuredIndex,page,playing,detail,paused,highlights.length]);
useEffect(()=>saveList(profileKey("velyon-favorites"),favorites),[favorites]);useEffect(()=>saveList(profileKey("velyon-history"),history),[history]);
useEffect(()=>{const key=(e:KeyboardEvent)=>{const k=remoteKey(e);if(k==="Escape"||k==="GoBack"){e.preventDefault();goBack()}if(["ArrowDown","ArrowUp","ArrowLeft","ArrowRight"].includes(k)&&!["INPUT","SELECT"].includes(document.activeElement?.tagName||"")){const elements=Array.from(document.querySelectorAll<HTMLElement>(playing?".player-overlay button,.player-overlay a[data-focusable],.player-overlay select,.player-overlay input,.samsung-player button,.samsung-player select":detail?".detail [data-focusable]":"[data-focusable]")).filter(x=>x.getClientRects().length>0&&x.getBoundingClientRect().width>0&&getComputedStyle(x).visibility!=="hidden"&&!x.hasAttribute("disabled"));const index=elements.indexOf(document.activeElement as HTMLElement);if(index<0){if(elements.length){e.preventDefault();elements[0].focus()}return}const r=elements[index].getBoundingClientRect();let target:HTMLElement|undefined,best=Infinity;for(const el of elements){if(el===document.activeElement)continue;const b=el.getBoundingClientRect(),dx=b.x+b.width/2-r.x-r.width/2,dy=b.y+b.height/2-r.y-r.height/2;const valid=k==="ArrowRight"?dx>3:k==="ArrowLeft"?dx< -3:k==="ArrowDown"?dy>3:dy< -3;if(!valid)continue;const score=(k==="ArrowRight"||k==="ArrowLeft"?Math.abs(dx)+Math.abs(dy)*2:Math.abs(dy)+Math.abs(dx)*2);if(score<best){best=score;target=el}}if(target){e.preventDefault();target.focus();target.scrollIntoView({block:"nearest",inline:"nearest"})}}};window.addEventListener("keydown",key);return()=>window.removeEventListener("keydown",key)},[playing,detail,page,open,infoOpen]);
const [,refreshProgress]=useState(0);useEffect(()=>{if(!playing)refreshProgress(n=>n+1)},[playing]);const continuing=history.map(id=>items.find(i=>i.id===id)).filter((i):i is Item=>!!i&&i.kind!=="Canal"&&progressOf(i.id)>0);const nativeBusy=useRef(false);const [desktopStatus,setDesktopStatus]=useState("");async function play(item:Item,restart=false){if(nativeBusy.current||!canOpen(item))return;if(!playing&&!detail)focusOrigin.current=document.activeElement as HTMLElement;if(restart){try{localStorage.removeItem(profileKey("velyon-progress-" + item.id))}catch{}refreshProgress(n=>n+1)}nativeBusy.current=true;setDetail(null);setHistory(h=>[item.id,...h.filter(x=>x!==item.id)].slice(0,30));try{const desktop=(window as Window & {__TAURI__?:{core:{invoke:(cmd:string,args:Record<string,string|number|boolean>)=>Promise<number|null>}}}).__TAURI__;if(desktop&&item.stream&&item.kind!=="Anime"&&!isAnimeBroadcast(item)){setDesktopStatus("Reproduzindo em MPV. Feche a janela do player para retornar.");const sources=sourcesFor(item,"desktop");for(const url of sources){try{const position=await desktop.core.invoke("desktop_play",{url,title:item.title,position:item.kind==="Canal"?0:progressOf(item.id),live:item.kind==="Canal"&&!item.demo});try{const key=profileKey("velyon-progress-" + item.id);if(item.kind==="Canal"||position===0)localStorage.removeItem(key);else if(typeof position==="number"&&position>0)localStorage.setItem(key,String(position))}catch{}sourceWorked(item.id,"desktop",url);setDesktopStatus("");return}catch(e){if(String(e).includes("MPV indisponível"))break;sourceFailed(item.id,"desktop",url)}}setDesktopStatus("");setPlaying(item);return}let current=item;while(true){const result=await nativePlay(current.id,current.title,sourcesFor(current,"android"),current.kind==="Canal"&&!current.demo);if(result==="unavailable"||result==="failed"){setPlaying(current);break}if(result==="previous"||result==="next"){const channels=items.filter(i=>i.kind==="Canal"&&!i.demo);const index=channels.findIndex(i=>i.id===current.id);if(index<0||channels.length<2)break;current=channels[(index+(result==="next"?1:-1)+channels.length)%channels.length];const id=current.id;setHistory(h=>[id,...h.filter(x=>x!==id)].slice(0,30));continue}if(result!=="completed"||!autoAdvance||!current.seriesId)break;const list=episodesFor(items,current.seriesId);const idx=list.findIndex(i=>i.id===current.id);const next=idx>=0?list[idx+1]:undefined;if(!next||next.id===current.id)break;current=next;const nextId=current.id;setHistory(h=>[nextId,...h.filter(x=>x!==nextId)].slice(0,30))}}finally{nativeBusy.current=false;refreshProgress(n=>n+1)}}
function toggle(item:Item){setFavorites(f=>f.includes(item.id)?f.filter(x=>x!==item.id):[...f,item.id])}
const episodeList=playing?.seriesId?episodesFor(items,playing.seriesId):[];const episodeIndex=episodeList.findIndex(i=>i.id===playing?.id);const nextEpisode=episodeIndex>=0?episodeList[episodeIndex+1]:undefined;const filtered=items.filter(i=>page==="Início"||page==="Pesquisar"||page==="Favoritos"&&favorites.includes(i.id)||page==="Histórico"&&history.includes(i.id)||page==="TV ao Vivo"&&channelInScope(i,channelScope,fullIds)||page==="Filmes"&&i.kind==="Filme"||page==="Séries"&&i.kind==="Série"||page==="Animes"&&i.kind==="Anime");const channelGenres=["Todos",...Array.from(new Set(items.filter(i=>channelInScope(i,channelScope,fullIds)).map(i=>i.genre))).sort()];const entertainment=["Filmes","Séries","Animes"].includes(page);const genres=["Todos",...Array.from(new Set(filtered.map(i=>i.genre))).sort()];const years=Array.from(new Set(filtered.flatMap(i=>i.year?[i.year]:[]))).sort((a,b)=>b-a);const [shortOnly, setShortOnly] = useState(false);
const regionalChannels = items.filter(item => channelInScope(item, "rs", fullIds));
const shorts = items.filter(item => item.kind === "Filme" && item.durationMinutes && item.durationMinutes < 40);
const historyOrder = new Map(history.map((id, index) => [id, index]));
const [searchKind, setSearchKind] = useState("Todos");
const [kidsGenre, setKidsGenre] = useState("");
const kidsGenres = kids ? Array.from(new Set(items.map(item => item.genre))).sort() : [];
const words = normalize(query).split(/\s+/).filter(Boolean);
const matchesWords = (value: string) => {
  const haystack = normalize(value);
  return words.every(word => haystack.includes(word));
};
const isEpisodeResult = (item: Item) => page === "Pesquisar" && !!item.seriesId &&
  !!words.length && ![catalogTitle(item), ...(item.alternateTitles || [])].some(matchesWords) &&
  words.some(word => normalize(item.title + " " + episodeCode(item)).includes(word));
const matching=filtered.filter(item => page !== "Pesquisar" || searchKind === "Todos" || searchKind === item.kind).filter(item => page !== "Filmes" || !shortOnly || (item.durationMinutes != null && item.durationMinutes > 0 && item.durationMinutes <= 10)).filter(i=>!entertainment||yearFilter==="Todos"||String(i.year)===yearFilter).filter(i=>!entertainment||genreFilter==="Todos"||i.genre===genreFilter).filter(i=>page!=="TV ao Vivo"||channelGenre==="Todos"||i.genre===channelGenre).filter(i=>page!=="Animes"||animeFilter==="Todos"||animeFilter==="Dublados"&&i.audioLanguages?.includes("pt-BR")||animeFilter==="Legendados"&&i.subtitleLanguages?.includes("pt-BR")).filter(i=>matchesWords([catalogTitle(i), i.title, ...(i.alternateTitles || []), i.genre, i.description, episodeCode(i)].join(" "))).sort((a,b)=>page==="Histórico"?(historyOrder.get(a.id) ?? Infinity) - (historyOrder.get(b.id) ?? Infinity):sortOrder==="az"?a.title.localeCompare(b.title,"pt-BR"):sortOrder==="za"?b.title.localeCompare(a.title,"pt-BR"):0);
const animeChannels = page==="Animes" && animeFilter==="Todos"
  ? items.filter(item => isAnimeBroadcast(item)
    && normalize(item.title).includes(normalize(query)))
  : [];
const groupTitles=(data:Item[])=>{const seen=new Set<string>();return data.filter(i=>{if(!i.seriesId || isEpisodeResult(i))return true;const key=i.kind+":"+i.seriesId;if(seen.has(key))return false;seen.add(key);return true})};const visibleMatching=page==="Pesquisar"||page==="Séries"||page==="Animes"?groupTitles(matching):matching;const related = useMemo(() => {
  if (kids || !detail || detail.kind === "Canal") return [];
  const seen = new Set([detail.seriesId || detail.id]);
  return items.filter(item => {
    const key = item.seriesId || item.id;
    if (seen.has(key) || item.kind !== detail.kind || item.genre !== detail.genre || item.driveId || item.demo) return false;
    seen.add(key);
    return true;
  }).slice(0, 4);
}, [detail, items, kids]);
useEffect(() => {
  if (!kids) return;
  if (detail && !canOpen(detail)) setDetail(null);
  if (playing && !canOpen(playing)) setPlaying(null);
}, [kids, items, detail, playing]);
const detailEpisodes=detail?.seriesId?episodesFor(items,detail.seriesId):[];const seasons=Array.from(new Set(detailEpisodes.map(ep=>ep.season||1))).sort((a,b)=>a-b);const cards=(data:Item[])=><div className="media-grid">{data.map(item=>{
  const channel = item.kind === "Canal";
  const schedule = channel ? programmesFor(guide, item.epgId) : [];
  const current = schedule.find(p => p.start <= now && now < p.stop);
  const next = schedule.find(p => p.start >= (current?.stop ?? now));
  const card = <button data-focusable key={item.id} className={item.kind==="Canal"?"media-card channel-card":"media-card"} onClick={()=>channel ? void play(item) : openDetail(item)}><img src={item.image} alt="" loading="lazy" onError={e=>{e.currentTarget.onerror=null;if(!e.currentTarget.src.endsWith("/favicon.svg"))e.currentTarget.src=iconUrl}}/><span className="media-title">{catalogTitle(item)}</span>{isEpisodeResult(item) && <span className="media-kind">{episodeCode(item)} · {item.title}</span>}{current && <span className="media-kind">Agora · {current.title}</span>}{next && <span className="media-kind">A seguir · {next.title}</span>}{item.kind==="Filme" && item.durationMinutes && <span className="media-kind">{formatDuration(item.durationMinutes)}</span>}{item.year&&<span className="media-kind">{item.year}{item.audioLanguages?.includes("pt-BR")?" · Dublado PT-BR":""}</span>}<span className="media-kind">{item.demo?"Demonstração":item.kind} · {item.genre}</span>{item.kind==="Anime"&&<span className="media-kind">{[item.audioLanguages?.includes("pt-BR")?"Dublado PT-BR":item.audioLanguages?.includes("ja")?"Áudio japonês":"",item.subtitleLanguages?.includes("pt-BR")?"Legendado PT-BR":""].filter(Boolean).join(" · ")||(item.silent?"Filme mudo":"Idioma não confirmado")}</span>}</button>;
  if (!channel) return card;
  return <div key={item.id} className="channel-tile">
    {card}
    <button className="channel-info" data-focusable aria-label={"Informações de " + item.title}
      onClick={()=>openDetail(item)}><Info size={18}/></button>
  </div>;
})}</div>;
const kidsFeatured = kids && page === "Início"
  ? groupTitles(items.filter(item => !kidsGenre || item.genre === kidsGenre)) : [];
return <div className={kids ? "app kids-mode" : "app"}><aside className={open?"sidebar open":"sidebar"}><Brand/><nav>{nav.map(({id,icon:Icon})=><button data-focusable key={id} className={page===id?"nav-item active":"nav-item"} onClick={()=>{setPage(id);setQuery("");setOpen(false)}}><Icon size={22}/><span>{id}</span></button>)}{kidsProfile && <button data-focusable className="nav-item" onClick={() => switchProfile(kidsProfile.id)}>
  <Sparkles size={22}/><span>Kids</span>
</button>}</nav><div className="sidebar-bottom">GRÁTIS · SEM LOGIN</div></aside><main className="main"><header className="topbar"><button className="mobile-menu" onClick={()=>setOpen(v=>!v)} aria-label="Abrir menu"><Menu/></button><span className="small-brand"><img src={iconUrl} alt=""/> VELYON PLAY</span><span className="spacer"/><Wifi size={21}/><span>{new Date().toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})}</span></header>{draftPreview && <div className="catalog-preview-banner" role="status">Prévia do catálogo
  <button data-focusable onClick={()=>setDraftPreview(null)}>Encerrar prévia</button></div>}{kids && page==="Início"?<section className="kids-home listing">
  <h1><Sparkles aria-hidden="true"/> Velyon Kids</h1>
  {kidsGenres.length > 1 && <div className="anime-filters" role="group" aria-label="Categorias do Kids">
    {["", ...kidsGenres].map(genre => <button key={genre} data-focusable aria-pressed={kidsGenre === genre}
      onClick={() => { setKidsGenre(genre); setContentLimit(48); }}>{genre || "Tudo"}</button>)}
  </div>}
  {items.length ? <>{cards(kidsFeatured.slice(0, contentLimit))}
    {kidsFeatured.length > contentLimit &&
      <button data-focusable className="secondary" onClick={() => setContentLimit(limit => limit + 48)}>Carregar mais títulos</button>}
  </> : <p className="empty">Os vídeos aprovados pelo responsável aparecem aqui.</p>}
</section>:page==="Início"?<>{featured&&<section className="hero"  onTouchStart={e=>{const t=e.touches[0];touchStart.current={x:t.clientX,y:t.clientY};setPaused(true)}} onTouchCancel={()=>{touchStart.current=null;setPaused(false)}} onTouchEnd={e=>{const start=touchStart.current;touchStart.current=null;setPaused(false);if(!start)return;const t=e.changedTouches[0];const dx=t.clientX-start.x,dy=t.clientY-start.y;if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.3){lastSwipe.current=Date.now();moveHighlight(dx<0?1:-1)}}} onClickCapture={e=>{if(Date.now()-lastSwipe.current<400){e.preventDefault();e.stopPropagation()}}}><div className="hero-art" aria-hidden="true">{highlights.map((item,index)=><div key={item.id} className={index===featuredIndex?"hero-layer visible":"hero-layer"} style={{backgroundImage:'linear-gradient(90deg,#090916 1%,rgba(9,9,22,.92) 32%,rgba(9,9,22,.25) 85%),url("'+item.image+'")'}}/>)}</div><div className="hero-content"><div key={featured.id} className="hero-copy"><div className="eyebrow">FILMES COMPLETOS · DESTAQUE</div><h1>{featured.title}</h1><div className="tags"><span>Filme</span><span>{featured.genre}</span><span>Dublado PT-BR</span></div><p>{featured.description}</p><div className="hero-actions"><button data-focusable className="primary" onClick={()=>play(featured)}><Play fill="currentColor"/> Assistir agora</button><button data-focusable className="secondary" onClick={()=>openDetail(featured)}><Info/> Mais informações</button></div></div></div><div className="dots">{highlights.map((item,index)=><button key={item.id} data-focusable aria-label={"Destacar "+item.title} aria-pressed={index===featuredIndex} className={index===featuredIndex?"on":""} onClick={()=>setFeaturedIndex(index)}/>)}</div></section>}{continuing.length>0&&<section><div className="section-head"><h2><History/> Continuar assistindo</h2></div><div className="media-grid">{continuing.map(item=><div className="resume-entry" key={item.id}><button data-focusable className="media-card resume-card" key={item.id} aria-label={"Continuar assistindo " + item.title} onClick={()=>void play(item)}><img src={item.image} alt="" loading="lazy" onError={e=>{if(!e.currentTarget.src.endsWith("/favicon.svg"))e.currentTarget.src=iconUrl}}/><span className="media-title">{item.title}</span><span className="media-kind">{item.seriesId && <>T{item.season} · E{item.episode} · </>}Parou em {Math.floor(progressOf(item.id)/60)}:{String(Math.floor(progressOf(item.id)%60)).padStart(2,"0")}</span>{!!item.durationMinutes && <progress aria-label="Progresso assistido" max={item.durationMinutes*60} value={progressOf(item.id)}/>}</button>
  <button data-focusable onClick={()=>void play(item,true)}>Recomeçar</button>
  <button data-focusable aria-label={"Remover " + item.title + " de Continuar assistindo"} onClick={()=>{
    try { localStorage.removeItem(profileKey("velyon-progress-" + item.id)); } catch { return; }
    refreshProgress(n=>n+1);
  }}>Remover</button></div>)}</div></section>}{regionalChannels.length > 0 && <section aria-label="Ao vivo no RS">
  <div className="section-head"><h2>Ao vivo no RS</h2></div>{cards(regionalChannels)}
</section>}{shorts.length>0 && <section><div className="section-head"><h2>Curtas</h2></div>{cards(shorts)}</section>}<section><div className="section-head"><h2><Tv/> TV ao Vivo <ChevronRight/></h2><button data-focusable onClick={()=>setPage("TV ao Vivo")}>Ver todos</button></div>{cards(items.filter(i=>i.kind==="Canal"&&!i.demo).slice(0,24))}{!items.some(i=>i.kind==="Canal"&&!i.demo)&&<p className="empty">{iptvStatus}</p>}</section><section><div className="section-head"><h2><Clapperboard/> Filmes em Destaque <ChevronRight/></h2><button data-focusable onClick={()=>setPage("Filmes")}>Ver todos</button></div>{cards(items.filter(i=>i.kind==="Filme").slice(0,24))}</section><section><div className="section-head"><h2><Layers/> Séries Populares <ChevronRight/></h2><button data-focusable onClick={()=>setPage("Séries")}>Ver todos</button></div>{cards(groupTitles(items.filter(i=>i.kind==="Série")).slice(0,24))}{!items.some(i=>i.kind==="Série")&&<p className="empty">Catálogo de séries autorizadas em preparação.</p>}</section><section><div className="section-head"><h2><Sparkles/> Animes <ChevronRight/></h2><button data-focusable onClick={()=>setPage("Animes")}>Ver todos</button></div>{cards(groupTitles(items.filter(i=>i.kind==="Anime")).slice(0,24))}{!items.some(i=>i.kind==="Anime")&&<p className="empty">Catálogo de animes autorizados em preparação.</p>}</section></>:<section className="listing"><h1>{page}</h1>{entertainment&&<div className="channel-filters"><input aria-label="Buscar conteúdo" placeholder="Buscar título..." value={query} onChange={e=>setQuery(e.target.value)}/>{page==="Filmes" && <button data-focusable className="secondary" aria-pressed={shortOnly} onClick={()=>{setShortOnly(!shortOnly);setContentLimit(48)}}>Até 10 minutos</button>}<select aria-label="Gênero" value={genreFilter} onChange={e=>setGenreFilter(e.target.value)}>{genres.map(g=><option key={g}>{g}</option>)}</select><select aria-label="Ano de lançamento" value={yearFilter} onChange={e=>setYearFilter(e.target.value)}><option>Todos</option>{years.map(y=><option key={y}>{y}</option>)}</select><select aria-label="Ordenação" value={sortOrder} onChange={e=>setSortOrder(e.target.value)}><option value="default">Destaques</option><option value="az">A–Z</option><option value="za">Z–A</option></select><span>{visibleMatching.length} títulos</span></div>}{page==="TV ao Vivo"&&<GuideSettings url={guideUrl} setUrl={setGuideUrl} status={guideStatus}/>}{page==="TV ao Vivo"&&<div className="channel-filters"><input aria-label="Buscar canal" placeholder="Buscar canal..." value={query} onChange={e=>setQuery(e.target.value)}/><select data-focusable aria-label="Lista de canais" value={channelScope} onChange={event=>{
  setChannelScope(event.target.value as ChannelScope);setChannelGenre("Todos");
}}><option value="tested">Canais testados</option><option value="rs">Rio Grande do Sul</option><option value="open">Canais Abertos</option><option value="full">Brasil Full</option><option value="all">Todas as fontes</option></select>
<select data-focusable aria-label="Categoria de canal" value={channelGenre} onChange={e=>setChannelGenre(e.target.value)}>{channelGenres.map(g=><option key={g}>{g}</option>)}</select><span>{matching.length} canais</span></div>}{page==="TV ao Vivo"&&(channelScope==="all"||channelScope==="full")&&<p className="channel-note">A lista externa pode conter sinais fora do ar ou restritos ao player da emissora.</p>}{page==="Animes"&&<div className="anime-filters">{["Todos","Dublados","Legendados"].map(label=><button key={label} data-focusable aria-pressed={animeFilter===label} onClick={()=>setAnimeFilter(label)}>{label}{label==="Todos"?"":" PT-BR"}</button>)}</div>}{animeChannels.length>0&&<section aria-labelledby="anime-live-title" className="anime-live">
  <h2 id="anime-live-title">Animes ao vivo</h2>{cards(animeChannels)}
</section>}{page==="Pesquisar"&&<div className="channel-filters"><input aria-label="Pesquisar no catálogo" data-focusable autoFocus placeholder={kids ? "Buscar no Kids..." : "Buscar filmes, séries e canais..."} value={query} onChange={e=>setQuery(e.target.value)}/><select data-focusable aria-label="Tipo de conteúdo" value={searchKind} onChange={e=>{setSearchKind(e.target.value);setContentLimit(48)}}>
  {Object.entries({Todos:"Todos", Filme:"Filmes", Série:"Séries", Anime:"Animes", ...(!kids && {Canal:"Canais ao vivo"})}).map(([value,label])=><option key={value} value={value}>{label}</option>)}
</select><span role="status">{visibleMatching.length} resultados</span></div>}{kids&&page==="Sair do Kids"?<KidsExit/>:page==="Configurações"&&!kids?<div className="settings"><label className="autoplay-setting"><input data-focusable type="checkbox" checked={autoAdvance} onChange={toggleAutoAdvance}/>Reproduzir o próximo episódio automaticamente</label>Velyon Play · versão 0.2.9<br/>Tema escuro · Sem conta · Armazenamento local<br/>Filmes dublados e episódios completos.<br/>{catalogStatus}<br/>{iptvStatus}{drive.cloudSetupMissing && <p role="status">Acervo indisponível nesta implantação. Confira as variáveis do ambiente Preview na Vercel.{drive.cloudSetupIssues.length > 0 && <><br/>{drive.cloudSetupIssues.join(" · ")}</>}</p>}{drive.cloudDriveEnabled && !drive.cloudPublicAccess && <CloudDriveSettings unlocked={drive.cloudUnlocked} onAccess={()=>void drive.refresh(true)}/>}<ProfileSettings onKidsCreated={() => setKidsProfile(profiles().find(profile => profile.kids === true))}/><PlaybackDiagnostics/><SharedCatalogAdmin onUpdate={updateSharedCatalog}/><CatalogEditor draft={editorDraft} setDraft={setEditorDraft} active={revisions.active} previous={revisions.previous} previewing={draftPreview !== null}
  onPreview={setDraftPreview} onApply={applyRevision} onOpenPreview={()=>setPage("Filmes")}/>
{drive.status && <div><p role="status">{drive.status}</p><button data-focusable className="secondary"
  onClick={() => void drive.refresh(true)}>Atualizar acervo</button></div>}</div>:matching.length?<>{cards(page==="TV ao Vivo"?matching.slice(0,channelLimit):visibleMatching.slice(0,contentLimit))}{page==="TV ao Vivo"&&matching.length>channelLimit&&<button data-focusable className="secondary" onClick={()=>setChannelLimit(n=>n+48)}>Carregar mais canais</button>}{page!=="TV ao Vivo"&&visibleMatching.length>contentLimit&&<button data-focusable className="secondary" onClick={()=>setContentLimit(n=>n+48)}>Carregar mais títulos</button>}</>:<p className="empty">{page==="Animes"?"Nenhum anime sob demanda disponível para este filtro.":page==="TV ao Vivo"?"Nenhum canal disponível nesta lista.":"Nenhum título disponível nesta seção."}</p>}</section>}{desktopStatus&&<div role="status" className="desktop-status">{desktopStatus}<button onClick={()=>setDesktopStatus("")}>Fechar aviso</button></div>}</main><nav className="mobile-bottom" aria-label="Navegação principal">{nav.filter(n=>kids || ["Início","TV ao Vivo","Filmes","Séries","Animes","Favoritos"].includes(n.id)).map(({id,icon:Icon})=><button key={id} aria-current={page===id?"page":undefined} className={page===id?"active":""} onClick={()=>{setPage(id);setQuery("");setOpen(false);window.scrollTo(0,0)}}><Icon size={21}/><span>{id==="TV ao Vivo"?"TV":id}</span></button>)}</nav>{detail&&canOpen(detail)&&<div className="modal-backdrop" onClick={()=>setDetail(null)}><div className={detail.kind==="Canal"?"detail channel-detail":"detail"} role="dialog" aria-modal="true" aria-label={detail.title} onClick={e=>e.stopPropagation()}><button autoFocus data-focusable className="close" onClick={()=>setDetail(null)} aria-label="Fechar"><X/></button><img src={detail.image} alt="" onError={e=>{if(!e.currentTarget.src.endsWith("/favicon.svg"))e.currentTarget.src=iconUrl}}/><div className="detail-body"><span className="eyebrow">{detail.kind} · {detail.genre}</span><h2>{detail.title}</h2>{detail.kind==="Canal"&&<div className="detail-info"><h3>Programação</h3>{programmesFor(guide, detail.epgId).filter(p=>p.stop>now).slice(0,3).map(p=><p key={p.start}>{p.start<=now?"Agora":new Date(p.start).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})} · {p.title}</p>)}{!programmesFor(guide, detail.epgId).some(p=>p.stop>now)&&<p>{guideStatus==="Programação atualizada"||guideStatus.startsWith("Grade padrão")?"Sem programação para este canal":guideStatus}</p>}</div>}<div className="hero-actions detail-actions"><button data-focusable className="primary" onClick={()=>play(detail)}><Play/> {progressOf(detail.id)>0?"Continuar":"Assistir"}</button><button data-focusable className="secondary" aria-expanded={infoOpen} onClick={()=>setInfoOpen(v=>!v)}><Info/> Mais informações</button>{!kids&&<OfficialChannelLink item={detail}/>}{progressOf(detail.id)>0&&<button data-focusable className="secondary detail-icon" aria-label="Recomeçar" title="Recomeçar" onClick={()=>play(detail,true)}><RotateCcw/></button>}<button data-focusable className="secondary detail-icon" aria-label={favorites.includes(detail.id)?"Remover favorito":"Favoritar"} title={favorites.includes(detail.id)?"Remover favorito":"Favoritar"} aria-pressed={favorites.includes(detail.id)} onClick={()=>toggle(detail)}><Heart fill={favorites.includes(detail.id)?"currentColor":"none"}/></button></div>{infoOpen&&<div className="detail-info"><h3>Sinopse</h3><p>{detail.description}</p><p>{[detail.kind,detail.genre,detail.year,detail.durationMinutes?formatDuration(detail.durationMinutes):null,detail.rating].filter(Boolean).join(" · ")}</p>{detail.demo&&<p>Conteúdo demonstrativo, não é uma transmissão ao vivo.</p>}{detail.audioLanguages?.length&&<p>Áudio: {detail.audioLanguages.map(language=>language==="ja"?"Japonês":language).join(", ")}</p>}{detail.subtitleLanguages?.length&&<p>Legendas: {detail.subtitleLanguages.join(", ")}</p>}{detail.license&&<p>Licença: {detail.license}</p>}{!kids&&detail.sourcePage&&<a href={detail.sourcePage} target="_blank" rel="noreferrer">Fonte original</a>}</div>}{!kids && eligibleForKids(detail) && !detail.id.startsWith("shared-") && <div className="detail-info">
  <button data-focusable className="secondary" aria-pressed={kidsApprovals.includes(kidsMediaKey(detail))}
    onClick={() => toggleKidsApproval(detail)}>
    {kidsApprovals.includes(kidsMediaKey(detail)) ? "Remover do Kids neste dispositivo" : "Aprovar para o Kids neste dispositivo"}
  </button>
  {approvalError && <p role="alert">{approvalError}</p>}
</div>}{related.length>0 && <section className="related-titles"><h3>Mais em {detail.genre}</h3>{related.map(item=><button key={item.id} className="secondary" data-focusable onClick={()=>openDetail(item)}>{catalogTitle(item)}</button>)}</section>}{detail.seriesId&&<div className="detail-info"><h3>Episódios</h3><select className="season-select" data-focusable aria-label="Temporada" value={seasonFilter} onChange={e=>setSeasonFilter(Number(e.target.value))}>{seasons.map(n=><option key={n} value={n}>Temporada {n}</option>)}</select><div className="episode-list">{detailEpisodes.filter(ep=>(ep.season||1)===seasonFilter).map(ep=><button key={ep.id} data-focusable className="episode-row" onClick={()=>openDetail(ep)} aria-current={ep.id===detail.id?"true":undefined}><img src={ep.image} alt="" loading="lazy" onError={e=>{if(!e.currentTarget.src.endsWith("/favicon.svg"))e.currentTarget.src=iconUrl}}/><span><strong>E{ep.episode||1} — {ep.title}</strong><small>{progressOf(ep.id)>0?"Continuar · "+Math.floor(progressOf(ep.id)/60)+" min":ep.durationMinutes?ep.durationMinutes+" min":"Selecionar episódio"}</small></span><Play size={18}/></button>)}</div></div>}</div></div></div>}{playing&&canOpen(playing)&&<Playback kids={kids} key={playing.id} refresh={playing.kind==="Canal"?refreshIPTV:refreshCatalog} item={items.find(item=>item.id===playing.id)||playing}
  onChannel={delta=>{
    const scope=page==="TV ao Vivo"&&channelInScope(playing,channelScope,fullIds)?channelScope:"all";
    const channels=items.filter(i=>channelInScope(i,scope,fullIds));
    const index=channels.findIndex(i=>i.id===playing.id);
    if(index>=0&&channels.length>1)void play(channels[(index+delta+channels.length)%channels.length]);
  }}
  autoAdvance={autoAdvance} nextTitle={nextEpisode?.title}
  onNext={nextEpisode?()=>{void play(nextEpisode)}:undefined}
  onClose={()=>{setPlaying(null);refreshProgress(n=>n+1)}}/>}</div>}
