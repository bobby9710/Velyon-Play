import CatalogArtwork from "./CatalogArtwork";
import { RotateCcw, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import BrowseShelf from "./BrowseShelf";
import type { Item } from "./catalog";
import { profileKey } from "./profiles";
import { dismissalKey, dismissalMarker } from "./experience";

type Props = {
  items: Item[];
  progressOf: (id: string) => number;
  play: (item: Item, restart?: boolean) => void;
  refresh: () => void;
  fallback: string;
};

function positionText(seconds: number, duration: number) {
  if (duration > 0) {
    const minutes = Math.ceil((duration - seconds) / 60);
    if (minutes <= 0) return "Concluído";
    if (minutes === 1) return "Resta 1 min";
    return "Restam " + minutes + " min";
  }
  return "Parou em " + Math.floor(seconds / 60) + ":" + String(Math.floor(seconds % 60)).padStart(2, "0");
}

export default function ResumeShelf({ items, progressOf, play, refresh, fallback }: Props) {
  const [removed, setRemoved] = useState<{ key: string; title: string; value: string; keyboard: boolean; series?: boolean }[]>([]);
  const undoButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!removed.length) return;
    if (removed[removed.length - 1].keyboard) undoButton.current?.focus({ preventScroll: true });
    const timer = window.setTimeout(() => setRemoved([]), 6000);
    return () => window.clearTimeout(timer);
  }, [removed]);

  function remove(item: Item, keyboard: boolean) {
    const key = profileKey("velyon-progress-" + item.id);
    try {
      if (item.seriesId) {
        const seriesKey = profileKey(dismissalKey(item));
        const marker = dismissalMarker(item, progressOf(item.id));
        localStorage.setItem(seriesKey, marker);
        setRemoved(previous => [...previous, { key: seriesKey, title: item.title, value: marker, keyboard, series: true }]);
        refresh();
        return;
      }
      const value = localStorage.getItem(key);
      if (!value) return;
      localStorage.removeItem(key);
      setRemoved(previous => [...previous, { key, title: item.title, value, keyboard }]);
      refresh();
    } catch { return; }
  }

  function undo() {
    try {
      // Never replace a newer position saved by another session.
      for (const { key, value, series } of removed) {
        if (series) {
          if (localStorage.getItem(key) === value) localStorage.removeItem(key);
        } else if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
      }
      setRemoved([]);
      refresh();
    } catch { return; }
  }

  return <>
    {items.length > 0 && <BrowseShelf title="Continuar assistindo">
      <div className="media-grid resume-grid">
        {items.map((item,index) => {
          const seconds = progressOf(item.id);
          const duration = (item.durationMinutes ?? 0) * 60;
          const position = (item.seriesId ? "T" + item.season + " · E" + item.episode + " · " : "") +
            positionText(seconds, duration);
          return <article className="resume-entry" key={item.id}>
            <button data-focusable className="media-card resume-card" aria-label={"Continuar assistindo " + item.title}
              aria-description={position} onClick={() => play(item)}>
              <CatalogArtwork item={item} alt="" loading={index < 5 ? "eager" : "lazy"} fallback={fallback}/>
              <span className="card-copy">
                <strong className="media-title">{item.title}</strong>
                <small className="media-kind">{position}</small>
              </span>
              {duration > 0 && <span className="resume-track" role="progressbar" aria-label="Progresso assistido"
                aria-valuemin={0} aria-valuemax={duration} aria-valuenow={Math.min(seconds, duration)}>
                <span style={{ width: Math.min(100, 100 * seconds / duration) + "%" }}/>
              </span>}
            </button>
            <div className="resume-tools">
              <button data-focusable title="Recomeçar" aria-label={"Recomeçar " + item.title}
                onClick={() => play(item, true)}><RotateCcw size={17}/></button>
              <button data-focusable title="Remover da lista" aria-label={"Remover " + item.title + " de Continuar assistindo"}
                onClick={event => remove(item, event.detail === 0)}><X size={18}/></button>
            </div>
          </article>;
        })}
      </div>
    </BrowseShelf>}
    {removed.length > 0 && <div className="resume-toast" role="status">
      <span>{removed.length === 1 ? "Removido • " + removed[0].title : removed.length + " itens removidos"}</span>
      <button ref={undoButton} data-focusable onClick={undo}>Desfazer</button>
    </div>}
  </>;
}
