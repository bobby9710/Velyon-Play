import { cleanTitle } from './cleanTitle';
import type { Track } from './types';

interface Props {
  track: Track;
  onPlay: (t: Track) => void;
  onMore?: (t: Track) => void;
}

export function TrackCard({ track, onPlay, onMore }: Props) {
  return (
    <article className="vm-card">
      <button data-focusable
        className="vm-card__cover"
        onClick={() => onPlay(track)}
        aria-label={`Tocar ${track.title}`}
      >
        <img src={track.thumbnail} alt="" loading="lazy" />
        <span className="vm-card__play" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="22" height="22"><path d="M8 5v14l11-7z" fill="currentColor" /></svg>
        </span>
      </button>

      <div className="vm-card__body">
        <div className="vm-card__text">
          <h3 className="vm-card__title" title={track.title}>
            {cleanTitle(track.title, track.artist)}
          </h3>
          <p className="vm-card__artist">{track.artist}</p>
        </div>
        {onMore && (
          <button data-focusable className="vm-icon-btn" onClick={() => onMore(track)} aria-label={"Mais opções de "+track.title}>
            <svg viewBox="0 0 24 24" width="18" height="18">
              <circle cx="5" cy="12" r="1.8" fill="currentColor" />
              <circle cx="12" cy="12" r="1.8" fill="currentColor" />
              <circle cx="19" cy="12" r="1.8" fill="currentColor" />
            </svg>
          </button>
        )}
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
