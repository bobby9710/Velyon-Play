import { useState, type SyntheticEvent } from "react";
import { ChevronLeft, ChevronRight, Play } from "lucide-react";
import type { Item } from "./catalog";
import { remoteKey, tvPlatform } from "./tvPlatform";
import { catalogTitle } from "./vodCatalog";
import "./titleDetails.css";

function fallback(event: SyntheticEvent<HTMLImageElement>) {
  const image = event.currentTarget;
  if (!image.src.endsWith("/favicon.svg")) image.src = import.meta.env.BASE_URL + "favicon.svg";
}

function clock(seconds: number) {
  return Math.floor(seconds / 60) + ":" + String(Math.floor(seconds % 60)).padStart(2, "0");
}

export function TitleArt({ item, progress, duration }: { item: Item; progress: number; duration: string }) {
  const facts = [item.year, item.rating, duration, item.season && item.episode && "T" + item.season + " · E" + item.episode,
    item.audioLanguages?.includes("pt-BR") && "Áudio PT-BR", item.subtitleLanguages?.includes("pt-BR") && "Legenda PT-BR"];
  return <header className="title-art">
    <img src={item.image} alt="" onError={fallback}/>
    <div>
      <span className="eyebrow">{item.kind} · {item.genre}</span>
      {item.seriesTitle && item.seriesTitle !== item.title && <strong>{item.seriesTitle}</strong>}
      <h2>{item.title}</h2>
      <div className="title-facts">{facts.filter(Boolean).map((fact, i) => <span key={i}>{fact}</span>)}</div>
      {progress > 0 && <small>Parou em {clock(progress)}</small>}
    </div>
  </header>;
}

type SelectTitle = (item: Item) => void;
const size = 12;
export function EpisodeGuide({ item, episodes, choose, progressOf }: {
  item: Item; episodes: Item[]; choose: SelectTitle; progressOf: (id: string) => number;
}) {
  const seasons = Array.from(new Set(episodes.map(ep => ep.season || 1))).sort((a,b) => a-b);
  const [season, setSeason] = useState(item.season || 1);
  const list = episodes.filter(ep => (ep.season || 1) === season);
  const [page, changePage] = useState(() => Math.floor(Math.max(0, list.findIndex(ep => ep.id === item.id)) / size));
  const pages = Math.ceil(list.length / size);
  const current = Math.min(page, Math.max(0, pages - 1));
  const start = current * size;
  function navigate(next: number) {
    changePage(next);
    if (tvPlatform()) requestAnimationFrame(() => document.querySelector<HTMLElement>(".episode-guide .episode-row")?.focus());
  }
  return <section className="detail-info episode-guide">
    <div className="episode-tools">
      <h3>Episódios <small>({list.length})</small></h3>
      <select className="season-select" data-focusable aria-label="Temporada" value={season}
        onKeyDown={event => {
          if (!tvPlatform()) return;
          const key = remoteKey(event.nativeEvent);
          const target = key === "ArrowDown" ? ".episode-row" : key === "ArrowUp" ? ".detail-actions .primary"
            : key === "ArrowRight" ? ".episode-pages button:enabled" : null;
          if (!target) return;
          event.preventDefault();
          event.currentTarget.closest(".detail")?.querySelector<HTMLElement>(target)?.focus();
        }}
        onChange={e => { setSeason(Number(e.target.value)); changePage(0); }}>
        {seasons.map(n => <option key={n} value={n}>Temporada {n}</option>)}
      </select>
      {pages > 1 && <div className="episode-pages">
        <button data-focusable aria-label="Página anterior" disabled={!current} onClick={() => navigate(current - 1)}><ChevronLeft/></button>
        <span aria-live="polite">{current + 1} / {pages}</span>
        <button data-focusable aria-label="Próxima página" disabled={current + 1 === pages} onClick={() => navigate(current + 1)}><ChevronRight/></button>
      </div>}
    </div>
    <div className="episode-list" key={season + "-" + current}>
      {list.slice(start, start + size).map(ep => {
        const elapsed = progressOf(ep.id);
        const seconds = Math.round((ep.durationMinutes || 0) * 60);
        return <button key={ep.id} data-focusable className="episode-row" onClick={() => choose(ep)}
          aria-current={ep.id === item.id ? "true" : undefined}>
          <div className="episode-cover">
            <img src={ep.image} alt="" loading="lazy" onError={fallback}/>
            {elapsed > 0 && seconds > 0 && <i style={{width: Math.min(100, elapsed / seconds * 100) + "%"}}/>}
          </div>
          <span><strong>E{ep.episode || 1} — {ep.title}</strong>
            <small>{elapsed > 0 ? "Continuar em " + clock(elapsed) : seconds ? clock(seconds) : "Selecionar episódio"}</small>
          </span><Play size={17}/>
        </button>;
      })}
    </div>
  </section>;
}

export function RelatedTitles({ items, genre, choose }: { items: Item[]; genre: string; choose: SelectTitle }) {
  return <section className="detail-info title-suggestions">
    <h3>Mais em {genre}</h3>
    <div>{items.map(item => <button key={item.id} data-focusable onClick={() => choose(item)}>
      <img src={item.image} alt="" loading="lazy" onError={fallback}/>
      <strong>{catalogTitle(item)}</strong>
    </button>)}</div>
  </section>;
}
