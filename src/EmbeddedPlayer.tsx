import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronRight } from "lucide-react";
import type { Item } from "./catalog";
import { setLiveRemoteMode, setVideoDisplayMode } from "./nativePlayer";
import { catalogTitle } from "./vodCatalog";
import { profileKey } from "./profiles";
import { useTouchSwipe } from "./useTouchSwipe";

type YouTubePlayer = {
  getCurrentTime(): number;
  getDuration(): number;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  playVideo(): void;
  mute(): void;
  unMute(): void;
  isMuted(): boolean;
  getPlayerState(): number;
  destroy(): void;
};
type YouTubeApi = {
  Player: new (iframe: HTMLIFrameElement, options: {
    events: {
      onAutoplayBlocked: (event: { target: YouTubePlayer }) => void;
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
export function playEmbeddedYouTube(id: string): boolean {
  const player = embeddedYouTubePlayers.get(id);
  if (!player) return false;
  try { player.playVideo(); return true; } catch { return false; }
}
function loadYouTubeApi(): Promise<YouTubeApi> {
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


export default function EmbeddedPlayer({ item, onClose, onPrevious, onNext, nextTitle, onChannel, kids, autoAdvance = false, preloadOnly = false, onYoutubeReady }: {
  item: Item;
  onClose: () => void;
  onPrevious?: () => void;
  onNext?: () => void;
  nextTitle?: string;
  autoAdvance?: boolean;
  onChannel?: (delta: number) => void;
  kids?: boolean;
  preloadOnly?: boolean;
  onYoutubeReady?: (id: string) => void;
}) {
  const [attempt, setAttempt] = useState(0);
  const iframe = useRef<HTMLIFrameElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const [fallbackFullscreen, setFallbackFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(!preloadOnly);
  const preloadOnMount = useRef(preloadOnly);
  const preview = useRef(preloadOnly);
  preview.current = preloadOnly;
  const [needsSound, setNeedsSound] = useState(false);
  function enableSound() {
    const player = embeddedYouTubePlayers.get(item.id);
    if (!player) return;
    player.unMute();
    if (player.getPlayerState() !== 1) player.playVideo();
    setNeedsSound(false);
    reveal();
  }
  const hideTimer = useRef<number | undefined>(undefined);
  function reveal() {
    setControlsVisible(true);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setControlsVisible(false), 3000);
  }
  useEffect(() => {
    if (!preloadOnly) {
      reveal();
      if (preloadOnMount.current) {
        const prepared = embeddedYouTubePlayers.get(item.id);
        if (prepared && [-1, 5].includes(prepared.getPlayerState())) prepared.playVideo();
      }
    }
    const fullscreenChanged = () => setFallbackFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", fullscreenChanged);
    return () => { window.clearTimeout(hideTimer.current); document.removeEventListener("fullscreenchange", fullscreenChanged); };
  }, [item.id, preloadOnly]);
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
    if (preloadOnly) return;
    void setVideoDisplayMode(true);
    return () => { void setVideoDisplayMode(false); };
  }, [item.id, preloadOnly]);
  useEffect(() => {
    if (live || !item.youtubeId) return;
    let active = true;
    let player: YouTubePlayer | undefined;
    let poll: number | undefined;
    let pendingResume = 0;
    let started = false;
    let triedMuted = false;
    let startupTimer: number | undefined;
    setNeedsSound(false);
    // Only retry initial playback. A later pause belongs to the viewer.
    const retryMuted = (target: YouTubePlayer) => {
      if (!active || preview.current || started || triedMuted || document.hidden) return;
      if ([0, 1, 3].includes(target.getPlayerState())) return;
      triedMuted = true;
      target.mute();
      target.playVideo();
      setNeedsSound(true);
      reveal();
    };
    const key = profileKey("velyon-progress-" + item.id);
    const saveProgress = (ended = false) => {
      if (!player) return;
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
    try { pendingResume = Number(localStorage.getItem(key)) || 0; } catch {}
    void loadYouTubeApi().then(api => {
      if (!active || !iframe.current) return;
      player = new api.Player(iframe.current, {
        events: {
          onAutoplayBlocked: event => retryMuted(event.target),
          onReady: event => {
            if (!active) return;
            player = event.target;
            embeddedYouTubePlayers.set(item.id, event.target);
            onYoutubeReady?.(item.id);
            if (!preview.current) restoreProgress();
            if (!preview.current && event.target.getPlayerState() !== api.PlayerState.PLAYING) {
              event.target.playVideo();
              startupTimer = window.setTimeout(() => {
                if (active && [-1, 5].includes(event.target.getPlayerState())) retryMuted(event.target);
              }, 2200);
            }
            poll = window.setInterval(() => {
              if (preview.current) return;
              if (triedMuted && player && !player.isMuted()) setNeedsSound(false);
              restoreProgress();
              saveProgress();
            }, 2500);
          },
          onStateChange: event => {
            if (!active || preview.current) return;
            if (event.data === api.PlayerState.PLAYING) {
              started = true;
              window.clearTimeout(startupTimer);
              if (triedMuted) { setNeedsSound(event.target.isMuted()); reveal(); }
            }
            player = event.target;
            restoreProgress();
            if (event.data === api.PlayerState.ENDED) { saveProgress(true); if (shouldAdvance.current) nextAction.current?.(); }
            else if (event.data === api.PlayerState.PAUSED) saveProgress();
          },
        },
      });
    }).catch(() => {
      // The regular YouTube iframe still plays if the API is blocked; progress tracking is best-effort.
    });
    return () => {
      active = false;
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

  return <div ref={container} tabIndex={-1} onPointerMove={reveal} onPointerDown={reveal} onTouchStart={swipe.onTouchStart} onTouchEnd={swipe.onTouchEnd} onTouchCancel={swipe.onTouchCancel} onKeyDown={reveal} className={`player-overlay premium-player embedded-player${live ? " live-player" : ""}${fallbackFullscreen ? " embedded-fullscreen" : ""}${controlsVisible ? "" : " controls-hidden"}${preloadOnly ? " embedded-preload" : ""}`}>
    {!preloadOnly && <><div className="embedded-swipe-zone embedded-swipe-prev" aria-hidden="true"/><div className="embedded-swipe-zone embedded-swipe-next" aria-hidden="true"/><div className="embedded-reveal-zone" aria-hidden="true" onPointerMove={reveal} onPointerDown={reveal}/><header>
      <button data-focusable autoFocus onClick={onClose}><ArrowLeft/> Voltar</button>
      <strong title={item.title}>{catalogTitle(item)}</strong>
      {needsSound && <button data-focusable onClick={enableSound}>Ativar som</button>}
      {live && <><span className="live-label">AO VIVO</span><button className="channel-skip" data-focusable aria-label="Canal anterior" onClick={() => onChannel?.(-1)}><ArrowLeft/> Anterior</button><button className="channel-skip" data-focusable aria-label="Próximo canal" onClick={() => onChannel?.(1)}>Próximo <ChevronRight/></button></>}
      {onPrevious && <button data-focusable onClick={onPrevious}>Episódio anterior</button>}
      {onNext && <button data-focusable onClick={onNext}>Próximo episódio</button>}
      <button data-focusable onClick={toggleFullscreen}>{document.fullscreenElement || fallbackFullscreen ? "Sair da tela cheia" : "Tela cheia"}</button>
      <button data-focusable onClick={() => setAttempt(value => value + 1)}>Recarregar vídeo</button>
    </header></>}
    <iframe key={attempt} ref={iframe} onPointerEnter={reveal} title={item.title}
      sandbox={kids ? "allow-scripts allow-same-origin allow-presentation" : undefined}
      referrerPolicy="strict-origin-when-cross-origin"
      allow="fullscreen; autoplay; encrypted-media; picture-in-picture" allowFullScreen src={source.href} />
  </div>;
}
