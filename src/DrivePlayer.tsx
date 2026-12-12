import { profileKey } from "./profiles";
import NextEpisodePrompt from "./NextEpisodePrompt";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronRight } from "lucide-react";
import type { Item } from "./catalog";
import { apiUrl } from "./apiBase";

export default function DrivePlayer({ item, onClose, onPrevious, onNext, nextTitle, autoAdvance }: {
  item: Item;
  onClose: () => void;
  onPrevious?: () => void;
  onNext?: () => void;
  nextTitle?: string;
  autoAdvance: boolean;
}) {
  const [showNext, setShowNext] = useState(false);
  const [convert, setConvert] = useState(false);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [controlsVisible, setControlsVisible] = useState(true);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  function reveal() { setControlsVisible(true); clearTimeout(hideTimer.current); hideTimer.current = setTimeout(() => setControlsVisible(false), 3500); }
  useEffect(() => { reveal(); return () => clearTimeout(hideTimer.current); }, [item.id]);
  const video = useRef<HTMLVideoElement>(null);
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

  return <div className={"player-overlay premium-player"+(controlsVisible?"":" controls-hidden")} onPointerMove={reveal} onPointerDown={reveal} onKeyDown={reveal} onFocus={reveal}>
    <header>
      <button data-focusable autoFocus onClick={onClose}><ArrowLeft/> Voltar</button>
      <strong>{item.title}</strong>
      {onPrevious && <button data-focusable onClick={onPrevious}>Episódio anterior</button>}
      {onNext && <button data-focusable onClick={onNext}>Próximo episódio</button>}
      <button data-focusable onClick={() => void video.current?.requestFullscreen?.().catch(() => {})}>Tela cheia</button>
    </header>
    {!item.kind || item.kind !== "Canal" ? (onPrevious || onNext) && <div className="episode-navigation">{onPrevious && <button data-focusable aria-label="Episódio anterior" onClick={onPrevious}><ArrowLeft/><span>Anterior</span></button>}{onNext && <button data-focusable aria-label="Próximo episódio" onClick={onNext}><span>Próximo</span><ChevronRight/></button>}</div> : null}
    <div className="premium-stage">
      <video ref={video} key={attempt} src={source} controls autoPlay playsInline onEnded={() => setShowNext(autoAdvance && !!onNext)} onPlay={() => setShowNext(false)}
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
          else setError(true);
        }}
        onPlaying={() => setError(false)} />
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
