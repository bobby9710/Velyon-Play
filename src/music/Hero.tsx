import { useState, type CSSProperties } from 'react';
import { cleanTitle } from './cleanTitle';
import { HeartIcon, type CardActions } from './TrackCard';
import type { Track } from './types';

export function Hero({ track, onPlay, isFavorite, onToggleFavorite, onReady }: CardActions & { track: Track; onReady:()=>void }) {
  return <Banner key={track.id} {...{track,onPlay,isFavorite,onToggleFavorite,onReady}} />;
}

function Banner({ track, onPlay, isFavorite, onToggleFavorite, onReady }: CardActions & { track: Track; onReady:()=>void }) {
  const fav = isFavorite(track);
  const [index, setIndex] = useState(0);
  const base = "https://i.ytimg.com/vi/" + track.videoId + "/";
  const images = track.videoId
    ? [base+"maxresdefault.jpg", base+"sddefault.jpg", base+"hqdefault.jpg", track.thumbnail]
    : [track.thumbnail];
  const src = images[index] ?? import.meta.env.BASE_URL+"favicon.svg";
  const next = () => index < images.length ? setIndex(index+1) : onReady();

  return (
    <section className="vm-hero" style={{ '--hero-img': `url("${src}")` } as CSSProperties}>
      <div className="vm-hero__inner">
        <div className="vm-hero__text"><small>YouTube</small>
          <h2 className="vm-hero__title" title={track.title}>{cleanTitle(track.title, track.artist)}</h2>
          <p className="vm-hero__artist">{track.artist}</p>
          <div className="vm-hero__actions">
            <button data-focusable className="vm-btn vm-btn--lg" onClick={() => onPlay(track)}>
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor" /></svg>
              Tocar
            </button>
            <button data-focusable
              className={`vm-btn vm-btn--ghost vm-btn--lg ${fav ? 'vm-btn--on' : ''}`}
              onClick={() => onToggleFavorite(track)}
              aria-pressed={fav}
            >
              <HeartIcon filled={fav} size={20} />
              {fav ? 'Salvo' : 'Salvar'}
            </button>
          </div>
        </div>

        <button data-focusable className="vm-hero__cover" onClick={() => onPlay(track)} aria-label={`Tocar ${track.title}`}>
          <img key={src} src={src} alt="" fetchPriority="high" decoding="async"
            onError={next} onLoad={({currentTarget})=>{
              if (index < images.length && currentTarget.naturalWidth < 320) next(); else onReady();
            }} />
        </button>
      </div>
    </section>
  );
}
