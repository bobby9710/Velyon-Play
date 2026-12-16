import {independent} from "./independent";
import { cleanTitle } from './cleanTitle';
import type { Track } from './types';

export interface CardActions {
  onPlay: (t: Track) => void;
  isFavorite: (t: Track) => boolean;
  onToggleFavorite: (t: Track) => void;
}

export function HeartIcon({ filled, size = 18 }: { filled: boolean; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path
        d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
        fill={filled ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function TrackCard({ track, onPlay, isFavorite, onToggleFavorite }: CardActions & { track: Track }) {
  const fav = isFavorite(track);

  return (
    <article className="vm-card">
      <button data-focusable className="vm-card__cover" onClick={() => onPlay(track)} aria-label={`Tocar ${track.title}`}>
        <img src={track.thumbnail} alt="" loading="lazy" />
        <span className="vm-card__play" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="22" height="22"><path d="M8 5v14l11-7z" fill="currentColor" /></svg>
        </span>
      </button>

      <div className="vm-card__body">
        <div className="vm-card__text">
          <h3 className="vm-card__title" title={track.title}>{cleanTitle(track.title, track.artist)}</h3>
          <p className="vm-card__artist">{track.artist}</p>
          {independent(track.id)&&<small className="vm-credit">
            <a data-focusable href={track.item.sourcePage || (track.id.startsWith("audius:")?"https://audius.co":"https://www.jamendo.com/track/"+track.id.slice(8))} target="_blank" rel="noopener noreferrer">{track.id.startsWith("audius:")?"Audius":"Jamendo"} ↗</a>
            {track.item.license && <a data-focusable href={track.item.license} target="_blank" rel="noopener noreferrer">Licença</a>}
          </small>}
        </div>
        <button data-focusable
          className={`vm-icon-btn ${fav ? 'vm-icon-btn--on' : ''}`}
          onClick={() => onToggleFavorite(track)}
          aria-pressed={fav}
          aria-label={fav ? 'Remover da biblioteca' : 'Salvar na biblioteca'}
        >
          <HeartIcon filled={fav} />
        </button>
      </div>
    </article>
  );
}

export function TrackCardSkeleton() {
  return (
    <div className="vm-card vm-card--skeleton" aria-hidden="true">
      <div className="vm-card__cover vm-skeleton" />
      <div className="vm-skeleton vm-skeleton--line" />
      <div className="vm-skeleton vm-skeleton--line vm-skeleton--short" />
    </div>
  );
}
