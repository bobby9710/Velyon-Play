import { TrackCard, TrackCardSkeleton, type CardActions } from './TrackCard';
import type { Track } from './types';

export type Scope = 'youtube' | 'biblioteca';

interface Props extends CardActions {
  query: string;
  scope: Scope;
  onScope: (s: Scope) => void;
  remote: { tracks: Track[]; loading: boolean; error: string | null };
  library: Track[];
}

export function SearchResults({ query, scope, onScope, remote, library, ...actions }: Props) {
  const q = query.toLowerCase();
  const local = library.filter((t) => `${t.title} ${t.artist}`.toLowerCase().includes(q));

  return (
    <section className="vm-results">
      <div className="vm-chips" role="tablist" aria-label="Onde buscar">
        <button data-focusable
          role="tab" aria-selected={scope === 'youtube'}
          className={`vm-chip ${scope === 'youtube' ? 'vm-chip--active' : ''}`}
          onClick={() => onScope('youtube')}
        >
          YouTube
        </button>
        <button data-focusable
          role="tab" aria-selected={scope === 'biblioteca'}
          className={`vm-chip ${scope === 'biblioteca' ? 'vm-chip--active' : ''}`}
          onClick={() => onScope('biblioteca')}
        >
          Biblioteca ({local.length})
        </button>
      </div>

      <h2 className="vm-section-title vm-results__title">Resultados para “{query}”</h2>

      {scope === 'youtube' ? (
        remote.error ? (
          <p className="vm-muted">{remote.error}</p>
        ) : remote.loading ? (
          <div className="vm-grid">{Array.from({ length: 8 }, (_, i) => <TrackCardSkeleton key={i} />)}</div>
        ) : remote.tracks.length === 0 ? (
          <p className="vm-muted">Nenhum resultado no YouTube. Tente outro nome ou artista.</p>
        ) : (
          <div className="vm-grid">{remote.tracks.map((t) => <TrackCard key={t.id} track={t} {...actions} />)}</div>
        )
      ) : local.length === 0 ? (
        <p className="vm-muted">Nada na sua biblioteca com esse termo.</p>
      ) : (
        <div className="vm-grid">{local.map((t) => <TrackCard key={t.id} track={t} {...actions} />)}</div>
      )}
    </section>
  );
}
