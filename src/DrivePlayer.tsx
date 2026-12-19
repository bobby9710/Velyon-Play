import PlaybackLoader from "./PlaybackLoader";
import { recordPlayback } from "./playbackMetrics";
import type { ReactNode } from "react";
import { profileKey } from "./profiles";
import VideoTools, { toggleVideoScreen } from "./VideoTools";
import NextEpisodePrompt from "./NextEpisodePrompt";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronRight } from "lucide-react";
import type { Item } from "./catalog";
import { apiUrl } from "./apiBase";
import { useTouchSwipe } from "./useTouchSwipe";
import { isMusic } from "./homeShelves";

export default function DrivePlayer({ item, episodePicker, onClose, onPrevious, onNext, nextTitle, autoAdvance }: {
  item: Item;
  episodePicker?: ReactNode;
  onClose: () => void;
  onPrevious?: () => void;
  onNext?: () => void;
  nextTitle?: string;
  autoAdvance: boolean;
}) {
  const swipe = useTouchSwipe(onPrevious, onNext);
  const [showNext, setShowNext] = useState(false);
  const [convert, setConvert] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [controlsVisible, setControlsVisible] = useState(true);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  function reveal() { setControlsVisible(true); clearTimeout(hideTimer.current); hideTimer.current = setTimeout(() => setControlsVisible(false), 3500); }
  useEffect(() => { reveal(); return () => clearTimeout(hideTimer.current); }, [item.id]);
  const root = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const observed = useRef<HTMLVideoElement | null>(null);
  const sourceLabel = item.cloudDrive ? "Acervo na nuvem" : "Drive local";
  const source = item.cloudDrive ? apiUrl("/api/acervo?id=" + encodeURIComponent(item.driveId!))
    : apiUrl("/api/drive/video/" + encodeURIComponent(item.driveId!) + (convert ? "?convert=1" : ""));
  const progressKey = profileKey("velyon-progress-" + item.id);

  function saveProgress(element: HTMLVideoElement) {
    if (convert || !Number.isFinite(element.duration)) return;
    try {
      if (element.ended) localStorage.removeItem(progressKey);
      else if (element.currentTime > 0) localStorage.setItem(progressKey, String(element.currentTime));
    } catch {}
  }

  useEffect(() => {
    const element = video.current;
    return () => {
      // React may replay effects while the same node is still mounted.
      if (!element || element.isConnected) return;
      saveProgress(element);
      element.pause();
      element.removeAttribute("src");
      element.load();
    };
  }, [attempt, source, progressKey]);

  return <div ref={root} className={"player-overlay premium-player drive-video"+(controlsVisible?"":" controls-hidden")} onPointerMove={reveal} onPointerDown={reveal} onTouchStart={swipe.onTouchStart} onTouchEnd={swipe.onTouchEnd} onTouchCancel={swipe.onTouchCancel} onKeyDown={reveal} onFocus={reveal}>
    <header>
      <button data-focusable autoFocus onClick={onClose}><ArrowLeft/> Voltar</button>
      <strong>{item.title}</strong>
{episodePicker}      {onPrevious && <button data-focusable onClick={onPrevious}>Episódio anterior</button>}
      {onNext && <button data-focusable onClick={onNext}>Próximo episódio</button>}
      <VideoTools key={attempt} video={video} persist={!isMusic(item)}/>
      <button data-focusable onClick={() => toggleVideoScreen(root.current)}>{document.fullscreenElement ? "Sair da tela cheia" : "Tela cheia"}</button>
    </header>
    
    <div className="premium-stage">
      {loading && !error && <PlaybackLoader/>}
      <video onLoadStart={() => setLoading(true)} onWaiting={event => {
        if (!event.currentTarget.paused) setLoading(true);
      }} onCanPlay={() => setLoading(false)} onPause={() => setLoading(false)} ref={video} key={attempt} crossOrigin={item.cloudDrive ? "use-credentials" : undefined} src={source} controls autoPlay playsInline onEnded={() => setShowNext(autoAdvance && !!onNext)} onPlay={() => setShowNext(false)}
        onLoadedMetadata={event => {
          if (convert) return;
          const element = event.currentTarget;
          try {
            const position = Number(localStorage.getItem(progressKey));
            if (position > 0 && position < element.duration - 1) element.currentTime = position;
          } catch {}
        }}
        onTimeUpdate={event => saveProgress(event.currentTarget)}
        onError={() => {
          if (!item.cloudDrive && !convert) setConvert(true);
          else {
            recordPlayback({kind:"falha", source:sourceLabel});
            setError(true);
          }
        }}
        onPlaying={event => {
          setLoading(false);
          if (observed.current !== event.currentTarget) {
            observed.current = event.currentTarget;
            recordPlayback({kind:"início", source:sourceLabel});
          }
          setError(false);
        }} />
    </div>
    {showNext && onNext && <NextEpisodePrompt title={nextTitle || "Próximo episódio"} onNext={onNext} onCancel={() => setShowNext(false)}/>}
    {error && <div className="player-empty">
      <section><p role="status">Não foi possível reproduzir o vídeo do acervo. {item.cloudDrive ? "Verifique o acesso ao acervo e a compatibilidade do arquivo." : "Verifique o acesso ao arquivo e se o FFmpeg está instalado."}</p>
      <button className="secondary" onClick={() => {
        setError(false);
        setConvert(false);
        setAttempt(value => value + 1);
      }}>Tentar novamente</button></section>
    </div>}
  </div>;
}
