import {observeLive} from "./liveHealth";
import {officialStation} from "./officialLive";
import {defaultCaptionsOff,type CaptionPlayer} from "./youtubeCaptions";
import {countMusic} from "./musicHistory";
import PlaybackLoader from "./PlaybackLoader";
import type { ReactNode } from "react";
import { useLayoutEffect, useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronRight, SkipBack, SkipForward, RotateCw, Volume2 } from "lucide-react";
import type { Item } from "./catalog";
import { setLiveRemoteMode, setVideoDisplayMode, setExperienceMode } from "./nativePlayer";
import { isMusic } from "./homeShelves";
import { isKidsMusical } from "./kidsCatalog";
import { catalogTitle } from "./vodCatalog";
import { profileKey } from "./profiles";
import { useTouchSwipe } from "./useTouchSwipe";

type YouTubePlayer = CaptionPlayer & {
  getCurrentTime(): number;
  getDuration(): number;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  playVideo(): void;
  loadVideoById(videoId: string): void;
  pauseVideo(): void;
  getVolume(): number;
  setVolume(volume: number): void;
  unMute(): void;
  mute?(): void;
  isMuted(): boolean;
  getPlayerState(): number;
  destroy(): void;
};
type YouTubeApi = {
  Player: new (iframe: HTMLIFrameElement, options: {
    events: {
      onAutoplayBlocked: (event: { target: YouTubePlayer }) => void;
      onApiChange?: (event: { target: YouTubePlayer }) => void;
      onError?: (event: { target: YouTubePlayer; data: number }) => void;
      onReady: (event: { target: YouTubePlayer }) => void;
      onStateChange: (event: { data: number; target: YouTubePlayer }) => void;
    };
  }) => YouTubePlayer;
  PlayerState: { PLAYING: number; PAUSED: number; ENDED: number };
};

declare global {
  interface Window {
    YT?: YouTubeApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let youtubeApiPromise: Promise<YouTubeApi> | undefined;
const embeddedYouTubePlayers = new Map<string, YouTubePlayer>();
export const musicPlayerFor = (id:string) => embeddedYouTubePlayers.get(id);
export function youtubePosition(id:string) {
  try { return Math.floor(embeddedYouTubePlayers.get(id)?.getCurrentTime() || 0); }
  catch { return 0; }
}
export function isYouTubeReady(id: string) {
  return embeddedYouTubePlayers.has(id);
}

function playWithAudio(player: YouTubePlayer) {
  player.unMute();
  if (player.getVolume() === 0) player.setVolume(50);
  player.playVideo();
}

export function loadYouTubeApi(): Promise<YouTubeApi> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (youtubeApiPromise) return youtubeApiPromise;
  youtubeApiPromise = new Promise<YouTubeApi>((resolve, reject) => {
    const timeout = window.setTimeout(() => reject(new Error("YouTube IFrame API indisponível")), 12000);
    const previousReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previousReady?.();
      window.clearTimeout(timeout);
      if (window.YT?.Player) resolve(window.YT);
      else reject(new Error("YouTube IFrame API não inicializou"));
    };
    let script = document.querySelector<HTMLScriptElement>('script[src="https://www.youtube.com/iframe_api"]');
    if (!script) {
      script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      document.head.appendChild(script);
    }
    script.addEventListener("error", () => {
      window.clearTimeout(timeout);
      reject(new Error("Falha ao carregar a API do YouTube"));
    }, { once: true });
  }).catch(error => {
    youtubeApiPromise = undefined;
    throw error;
  });
  return youtubeApiPromise;
}


export default function EmbeddedPlayer({ item, episodePicker, onClose, onPrevious, onNext, nextTitle, onChannel, kids, musicMode=false, musicMinimized=false, autoAdvance = false, preloadOnly = false, onYoutubeReady, onReconnect }: {
  item: Item;
  episodePicker?: ReactNode;
  onClose: () => void;
  onPrevious?: () => void;
  onNext?: () => void;
  nextTitle?: string;
  autoAdvance?: boolean;
  onChannel?: (delta: number) => void;
  kids?: boolean;
  musicMode?: boolean;
  musicMinimized?: boolean;
  preloadOnly?: boolean;
  onYoutubeReady?: (id: string) => void;
  onReconnect?:()=>void;
}) {
  const [loadedFrame, setLoadedFrame] = useState("");
  const [attempt, setAttempt] = useState(0);
  const iframe = useRef<HTMLIFrameElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const [fallbackFullscreen, setFallbackFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(!preloadOnly);
  const music = kids ? isKidsMusical(item) : musicMode || isMusic(item);
  const musicActive = music && !preloadOnly && !musicMinimized;
  const preloadOnMount = useRef(preloadOnly);
  const preview = useRef(preloadOnly);
  preview.current = preloadOnly;
  const [needsSound, setNeedsSound] = useState(false);
  const [musicError, setMusicError] = useState(false);
  const [liveError,setLiveError]=useState(false);
  const startPrepared = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    if (!preloadOnly) startPrepared.current?.();
  }, [preloadOnly]);
  function enableSound() {
    const player = embeddedYouTubePlayers.get(item.id);
    if (!player) return;
    setNeedsSound(false);
    playWithAudio(player);
    reveal();
  }
  const hideTimer = useRef<number | undefined>(undefined);
  function reveal() {
    setControlsVisible(true);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setControlsVisible(false), 3000);
  }
  useEffect(() => {
    if (!preloadOnly) reveal();
    const fullscreenChanged = () => setFallbackFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", fullscreenChanged);
    return () => { window.clearTimeout(hideTimer.current); document.removeEventListener("fullscreenchange", fullscreenChanged); };
  }, [item.id, preloadOnly, musicMinimized]);
  useEffect(()=>{
    if(!musicActive)return;
    void setExperienceMode("music");
    const wake=()=>reveal();
    // Android sees touches inside the cross-origin iframe without intercepting them.
    window.addEventListener("velyon-music-touch",wake);
    const focusIframe=()=>{if(document.activeElement===iframe.current)reveal()};
    window.addEventListener("blur",focusIframe);
    const orientation=window.matchMedia("(orientation: landscape)");
    orientation.addEventListener?.("change",wake);
    return()=>{window.removeEventListener("velyon-music-touch",wake);window.removeEventListener("blur",focusIframe);orientation.removeEventListener?.("change",wake);void setExperienceMode("none")};
  },[musicActive]);
  const nextAction = useRef(onNext);
  nextAction.current = onNext;
  const shouldAdvance = useRef(autoAdvance);
  shouldAdvance.current = autoAdvance;
  const live = item.kind === "Canal";
  const swipe = useTouchSwipe(live ? () => onChannel?.(-1) : onPrevious, live ? () => onChannel?.(1) : onNext);
  useEffect(() => {
    if (!live) return;
    void setLiveRemoteMode(true);
    return () => { void setLiveRemoteMode(false); };
  }, [live, item.id]);
  useEffect(() => {
    // Music does not need to force landscape. Avoid calling the old native
    // orientation bridge on installed APKs; the embedded player stays in-app.
    if (preloadOnly || music) return;
    void setVideoDisplayMode(true);
    return () => { void setVideoDisplayMode(false); };
  }, [item.id, preloadOnly, music]);
  useEffect(()=>{
    if(!live||!item.youtubeId||!officialStation(item.officialLiveId))return;
    let active=true,player:YouTubePlayer|undefined,started=false;
    setLiveError(false);
    const report=(state:"failed"|"offline")=>{if(active){observeLive(item.id,item.title,state);setLiveError(true);reveal()}};
    void loadYouTubeApi().then(api=>{
      if(!active||!iframe.current)return;
      player=new api.Player(iframe.current,{events:{
        onReady:()=>{},onAutoplayBlocked:()=>{},onError:()=>report("failed"),
        onStateChange:e=>{if(!active)return;if(e.data===api.PlayerState.PLAYING){setLiveError(false);if(!started){started=true;observeLive(item.id,item.title,"playing");}}
          if(e.data===api.PlayerState.ENDED)report("offline");}
      }});
    }).catch(()=>{/* iframe may still play; no claim of playback success */});
    return()=>{active=false;player?.destroy()};
  },[item.id,item.youtubeId,item.officialLiveId,attempt,live]);
  useEffect(() => {
    if (live || !item.youtubeId) return;
    let active = true;
    let player: YouTubePlayer | undefined;
    let poll: number | undefined;
    let pendingResume = 0;
    let started = false;
    let finished = false;
    let startupTimer: number | undefined;
    setNeedsSound(false);
    setMusicError(false);
    const blocked = () => {
      if (!active || preview.current || started) return;
      setNeedsSound(true);
      reveal();
    };
    const key = profileKey("velyon-progress-" + item.id);
    const saveProgress = (ended = false) => {
      if (!player || preview.current || !started || finished) return;
      const current = player.getCurrentTime();
      const duration = player.getDuration();
      try {
        if (ended || duration > 0 && duration - current < 5) localStorage.removeItem(key);
        else if (current > 0) localStorage.setItem(key, String(current));
      } catch {}
    };
    const restoreProgress = () => {
      if (!player || pendingResume <= 0) return;
      const duration = player.getDuration();
      if (duration <= 0) return;
      if (pendingResume < duration - 5) player.seekTo(pendingResume, true);
      pendingResume = 0;
    };
    const start = () => {
      if (!active || preview.current || !player) return;
      try { pendingResume = Number(localStorage.getItem(key)) || 0; } catch {}
      if (!started || player.isMuted()) playWithAudio(player);
      restoreProgress();
      if (started) return;
      startupTimer = window.setTimeout(() => {
        if (player && [-1, 2, 5].includes(player.getPlayerState())) blocked();
      }, 2500);
    };
    const saveOnHide = () => saveProgress();
    window.addEventListener("pagehide",saveOnHide);
    const captionsOff=defaultCaptionsOff();
    void loadYouTubeApi().then(api => {
      if (!active || !iframe.current) return;
      player = new api.Player(iframe.current, {
        events: {
          onAutoplayBlocked: blocked,
          onError: () => { if (active && music) { setMusicError(true); if (!preview.current) reveal(); } },
          onApiChange: event=>{if(active)captionsOff(event.target)},
          onReady: event => {
            if (!active) return;
            player = event.target;
            captionsOff(event.target);
            embeddedYouTubePlayers.set(item.id, event.target);
            onYoutubeReady?.(item.id);
            startPrepared.current = start;
            start();
            poll = window.setInterval(() => {
              if (preview.current) return;
              if (started && player && !player.isMuted()) setNeedsSound(false);
              restoreProgress();
              saveProgress();
            }, 2500);
          },
          onStateChange: event => {
            if (!active || preview.current) return;
            if (event.data === api.PlayerState.PLAYING) {
              if(!started)captionsOff(event.target);
              finished = false;
              setMusicError(false);
              if (!started && !kids) countMusic(item);
              if (!started) setNeedsSound(event.target.isMuted());
              started = true;
              window.clearTimeout(startupTimer);
            }
            player = event.target;
            restoreProgress();
            if (event.data === api.PlayerState.ENDED) { saveProgress(true); finished = true; if (shouldAdvance.current) nextAction.current?.(); }
            else if (event.data === api.PlayerState.PAUSED) saveProgress();
          },
        },
      });
    }).catch(() => {
      // The regular YouTube iframe still plays if the API is blocked; progress tracking is best-effort.
    });
    return () => {
      active = false;
      window.removeEventListener("pagehide",saveOnHide);
      startPrepared.current = null;
      window.clearTimeout(startupTimer);
      if (poll !== undefined) window.clearInterval(poll);
      saveProgress();
      if (player && embeddedYouTubePlayers.get(item.id) === player) embeddedYouTubePlayers.delete(item.id);
      player?.destroy();
    };
  }, [attempt, item.id, item.youtubeId, live]);
  const source = item.spallaLiveId
    ? new URL("https://beyond.spalla.io/player/?live=" + item.spallaLiveId)
    : new URL("https://www.youtube-nocookie.com/embed/" + item.youtubeId + "?autoplay=" + (preloadOnMount.current ? "0" : "1") + "&playsinline=1&cc_load_policy=0&hl=pt-BR");

  source.searchParams.set("fs", "0");
  if (kids && !live) source.searchParams.set("rel", "0");
  if (item.youtubeId) {
    source.searchParams.set("enablejsapi", "1");
    source.searchParams.set("origin", window.location.origin);
  }

  function toggleFullscreen() {
    const node = container.current;
    if (document.fullscreenElement) { void document.exitFullscreen().catch(() => setFallbackFullscreen(false)); return; }
    if (node?.requestFullscreen) void node.requestFullscreen().then(() => setFallbackFullscreen(false)).catch(() => setFallbackFullscreen(value => !value));
    else setFallbackFullscreen(value => !value);
  }

  return <div ref={container} tabIndex={-1} onPointerMove={reveal} onPointerDown={reveal} onTouchStart={swipe.onTouchStart} onTouchEnd={swipe.onTouchEnd} onTouchCancel={swipe.onTouchCancel} onKeyDown={reveal} className={`player-overlay premium-player embedded-player${music ? " embedded-music" : ""}${live ? " live-player" : ""}${fallbackFullscreen ? " embedded-fullscreen" : ""}${controlsVisible ? "" : " controls-hidden"}${preloadOnly ? " embedded-preload" : ""}`}>
    {!preloadOnly && <><div className="embedded-swipe-zone embedded-swipe-prev" aria-hidden="true"/><div className="embedded-swipe-zone embedded-swipe-next" aria-hidden="true"/><div className="embedded-reveal-zone" aria-hidden="true" onPointerMove={reveal} onPointerDown={reveal}/><header className={music?"music-player-controls":undefined} aria-label={music?"Controles da música":undefined}>
      <button data-focusable autoFocus aria-label="Voltar" title="Voltar" onClick={onClose}><ArrowLeft/>{!music&&" Voltar"}</button>
      {!music&&<strong title={item.title}>{catalogTitle(item)}</strong>}
      {needsSound && <button data-focusable aria-label="Reproduzir com som" title="Reproduzir com som" onClick={enableSound}>{music?<Volume2/>:"Reproduzir com som"}</button>}
      {live && <><span className="live-label">AO VIVO</span><button className="channel-skip" data-focusable aria-label="Canal anterior" onClick={() => onChannel?.(-1)}><ArrowLeft/> Anterior</button><button className="channel-skip" data-focusable aria-label="Próximo canal" onClick={() => onChannel?.(1)}>Próximo <ChevronRight/></button></>}
{onPrevious && <button data-focusable aria-label="Episódio anterior" title="Episódio anterior" onClick={onPrevious}>{music?<SkipBack/>:"Episódio anterior"}</button>}
      {onNext && <button data-focusable aria-label="Próximo episódio" title="Próximo episódio" onClick={onNext}>{music?<SkipForward/>:"Próximo episódio"}</button>}
      {episodePicker}
      {!music && <button data-focusable aria-label={document.fullscreenElement||fallbackFullscreen?"Sair da tela cheia":"Tela cheia"} title={document.fullscreenElement||fallbackFullscreen?"Sair da tela cheia":"Tela cheia"} onClick={toggleFullscreen}>{document.fullscreenElement||fallbackFullscreen?"Sair da tela cheia":"Tela cheia"}</button>}
      {(!music || musicError) && <button data-focusable aria-label="Recarregar vídeo" title="Recarregar vídeo" onClick={() => {setMusicError(false); if(onReconnect)onReconnect();else setAttempt(value => value + 1)}}>{music?<RotateCw/>:"Recarregar vídeo"}</button>}
    </header></>}
    {!preloadOnly && loadedFrame !== item.id + ":" + attempt && <PlaybackLoader/>}
    {liveError&&<div className="official-live-error" role="status">Transmissão encerrada ou indisponível. <button data-focusable onClick={onReconnect??(()=>setAttempt(n=>n+1))}>Reconectar</button></div>}
    <iframe onLoad={() => setLoadedFrame(item.id + ":" + attempt)} tabIndex={preloadOnly ? -1 : undefined} aria-hidden={preloadOnly} key={attempt} ref={iframe} onPointerEnter={reveal} title={item.title}
      sandbox={kids ? "allow-scripts allow-same-origin allow-presentation" : undefined}
      referrerPolicy="strict-origin-when-cross-origin"
      allow="fullscreen; autoplay; encrypted-media; picture-in-picture" allowFullScreen src={source.href} />
  </div>;
}
