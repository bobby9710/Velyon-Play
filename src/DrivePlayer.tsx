import { useRef } from "react";
import { ArrowLeft, ChevronRight, Maximize } from "lucide-react";
import type { ReactNode } from "react";
import type { Item } from "./catalog";
import { apiUrl } from "./apiBase";
import { toggleVideoScreen } from "./VideoTools";

// Only the existing, authorized acervo routes may provide direct media.
// Never substitute raw Google download links or proxy arbitrary public IDs.
export function drivePlaybackSources(item: Item): string[] | undefined {
  if (!item.driveId) return undefined;
  const id = encodeURIComponent(item.driveId);
  if (item.cloudDrive) return [apiUrl("/api/acervo?id=" + id)];
  const local = apiUrl("/api/drive/video/" + id);
  return [local, local + "?convert=1"];
}

// A shared Drive link may not expose playable bytes to Velyon. Keep Google's
// official embed, with Velyon's full-viewport shell and sensor rotation.
export default function DrivePreviewPlayer({ item, preview, episodePicker, onClose, onPrevious, onNext }: {
  item: Item; preview: string; episodePicker?: ReactNode; onClose: () => void;
  onPrevious?: () => void; onNext?: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  return <div ref={root} className="player-overlay premium-player vod-player drive-preview-player">
    <iframe src={preview} title={item.title} allow="autoplay; fullscreen" allowFullScreen />
    <header>
      <button data-focusable autoFocus aria-label="Voltar" onClick={onClose}><ArrowLeft size={20}/><span>Voltar</span></button>
      <strong>{item.title}</strong>
      {onPrevious && <button data-focusable aria-label="Episódio anterior" onClick={onPrevious}><ArrowLeft size={18}/></button>}
      {onNext && <button data-focusable aria-label="Próximo episódio" onClick={onNext}><ChevronRight size={18}/></button>}
      {episodePicker}
      <button data-focusable aria-label="Tela cheia" onClick={()=>toggleVideoScreen(root.current)}><Maximize size={20}/></button>
    </header>
  </div>;
}
