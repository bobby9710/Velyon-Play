import { useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import type { Item } from "./catalog";

export default function DrivePlayer({ item, onClose, onNext }: {
  item: Item;
  onClose: () => void;
  onNext?: () => void;
}) {
  const [convert, setConvert] = useState(false);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const video = useRef<HTMLVideoElement>(null);
  const source = "/api/drive/video/" + encodeURIComponent(item.driveId!) + (convert ? "?convert=1" : "");

  return <div className="player-overlay premium-player">
    <header>
      <button data-focusable autoFocus onClick={onClose}><ArrowLeft/> Voltar</button>
      <strong>{item.title}</strong>
      {onNext && <button data-focusable onClick={onNext}>Próximo episódio</button>}
      <button data-focusable onClick={() => void video.current?.requestFullscreen?.().catch(() => {})}>Tela cheia</button>
    </header>
    <div className="premium-stage">
      <video ref={video} key={attempt} src={source} controls autoPlay playsInline
        onError={() => {
          if (!convert) setConvert(true);
          else setError(true);
        }}
        onPlaying={() => setError(false)} />
    </div>
    {error && <div className="player-empty">
      <section><p role="status">Não foi possível reproduzir o vídeo do acervo. Verifique o acesso ao arquivo e se o FFmpeg está instalado.</p>
      <button className="secondary" onClick={() => {
        setError(false);
        setConvert(false);
        setAttempt(value => value + 1);
      }}>Tentar novamente</button></section>
    </div>}
  </div>;
}
