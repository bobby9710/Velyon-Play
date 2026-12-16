import { TrackCard, TrackCardSkeleton, type CardActions } from './TrackCard';
import type { Track } from './types';

export type Scope = 'youtube' | 'catalogo' | 'biblioteca';

interface Remote {
  tracks: Track[];
  loading: boolean;
  error: string | null;
}

interface Props extends CardActions {
  query: string;
  scope: Scope;
  onScope: (s: Scope) => void;
  youtube: Remote;
  catalog: Remote;
  library: Track[];
}

function Results({ remote, empty, actions }: { remote: Remote; empty: string; actions: CardActions }) {
  if (remote.error) return <p className="vm-muted">{remote.error}</p>;
  if (remote.loading) return <div className="vm-grid">{Array.from({ length: 8 }, (_, i) => <TrackCardSkeleton key={i} />)}</div>;
  if (remote.tracks.length === 0) return <p className="vm-muted">{empty}</p>;
  return <div className="vm-grid">{remote.tracks.map((t) => <TrackCard key={t.id} track={t} {...actions} />)}</div>;
}

export function SearchResults({ query, scope, onScope, youtube, catalog, library, ...actions }: Props) {
  const q = query.toLowerCase();
  const local = library.filter((t) => `${t.title} ${t.artist}`.toLowerCase().includes(q));
  const tabs: { id: Scope; label: string }[] = [
    { id: 'youtube', label: 'YouTube' },
    { id: 'catalogo', label: 'Catálogo livre' },
    { id: 'biblioteca', label: `Biblioteca (${local.length})` },
  ];

  return (
    <section className="vm-results">
      <div className="vm-chips" role="tablist" aria-label="Onde buscar">
        {tabs.map((t) => (
          <button data-focusable
            key={t.id}
            role="tab"
            aria-selected={scope === t.id}
            className={`vm-chip ${scope === t.id ? 'vm-chip--active' : ''}`}
            onClick={() => onScope(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <h2 className="vm-section-title vm-results__title">Resultados para “{query}”</h2>

      {scope === 'youtube' && (
        <Results remote={youtube} empty="Nenhum resultado no YouTube. Tente outro nome ou artista." actions={actions} />
      )}
      {scope === 'catalogo' && (
        <Results remote={catalog} empty="Nada no catálogo livre. Ele reúne músicas independentes, então tente o nome do artista." actions={actions} />
      )}
      {scope === 'biblioteca' &&
        (local.length === 0 ? (
          <p className="vm-muted">Nada na sua biblioteca com esse termo.</p>
        ) : (
          <div className="vm-grid">{local.map((t) => <TrackCard key={t.id} track={t} {...actions} />)}</div>
        ))}
    </section>
  );
}
