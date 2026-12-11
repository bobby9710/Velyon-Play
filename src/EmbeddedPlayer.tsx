import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import type { Item } from "./catalog";

export default function EmbeddedPlayer({ item, onClose, onNext }: {
  item: Item;
  onClose: () => void;
  onNext?: () => void;
}) {
  const [attempt, setAttempt] = useState(0);
  const live = item.kind === "Canal";
  const source = item.spallaLiveId
    ? new URL("https://beyond.spalla.io/player/?live=" + item.spallaLiveId)
    : new URL("https://www.youtube-nocookie.com/embed/" + item.youtubeId + "?autoplay=1&playsinline=1&cc_lang_pref=pt-BR&hl=pt-BR");

  return <div className="player-overlay premium-player embedded-player">
    <header>
      <button data-focusable autoFocus onClick={onClose}><ArrowLeft/> Voltar</button>
      <strong>{item.title}</strong>
      {live && <span className="live-label">AO VIVO</span>}
      {onNext && <button data-focusable onClick={onNext}>Próximo episódio</button>}
      <button data-focusable onClick={() => setAttempt(value => value + 1)}>Recarregar vídeo</button>
    </header>
    <iframe key={attempt} title={item.title} src={source.href}
      referrerPolicy="strict-origin-when-cross-origin"
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
  </div>;
}
