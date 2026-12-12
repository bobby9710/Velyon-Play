import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import type { Item } from "./catalog";
import { setLiveRemoteMode } from "./nativePlayer";
import { catalogTitle } from "./vodCatalog";

export default function EmbeddedPlayer({ item, onClose, onNext, kids }: {
  item: Item;
  onClose: () => void;
  onNext?: () => void;
  kids?: boolean;
}) {
  const [attempt, setAttempt] = useState(0);
  const live = item.kind === "Canal";
  useEffect(() => {
    if (!live) return;
    void setLiveRemoteMode(true);
    return () => { void setLiveRemoteMode(false); };
  }, [live, item.id]);
  const source = item.spallaLiveId
    ? new URL("https://beyond.spalla.io/player/?live=" + item.spallaLiveId)
    : new URL("https://www.youtube-nocookie.com/embed/" + item.youtubeId + "?autoplay=1&playsinline=1&cc_load_policy=0&hl=pt-BR");

  if (kids && !live) source.searchParams.set("rel", "0");

  return <div className={`player-overlay premium-player embedded-player${live ? " live-player" : ""}`}>
    <header>
      <button data-focusable autoFocus onClick={onClose}><ArrowLeft/> Voltar</button>
      <strong title={item.title}>{catalogTitle(item)}</strong>
      {live && <span className="live-label">AO VIVO</span>}
      {onNext && <button data-focusable onClick={onNext}>Próximo episódio</button>}
      <button data-focusable onClick={() => setAttempt(value => value + 1)}>Recarregar vídeo</button>
    </header>
    <iframe key={attempt} title={item.title} src={source.href}
      sandbox={kids ? "allow-scripts allow-same-origin allow-presentation" : undefined}
      referrerPolicy="strict-origin-when-cross-origin"
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
  </div>;
}
