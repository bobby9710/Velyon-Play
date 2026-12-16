import { useMemo, useState } from 'react';
import { TrackCard, type CardActions } from './TrackCard';
import type { SortKey, Track, TrackKind } from './types';

interface Props extends CardActions {
  items: Track[];
  onExplore: () => void;
}

export function LibrarySection({ items, onExplore, ...actions }: Props) {
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<TrackKind | 'todos'>('todos');
  const [sort, setSort] = useState<SortKey>('recentes');

  const visible = useMemo(() => {
    const list = items.filter(
      (t) =>
        (kind === 'todos' || t.kind === kind) &&
        `${t.title} ${t.artist}`.toLowerCase().includes(q.toLowerCase()),
    );
    if (sort === 'az') list.sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'));
    return list;
  }, [items, q, kind, sort]);

  return (
    <section className="vm-library">
      <h2 className="vm-section-title">Sua biblioteca</h2>

      {items.length === 0 ? (
        <div className="vm-empty">
          <svg viewBox="0 0 24 24" width="32" height="32" aria-hidden="true">
            <path d="M9 18V5l12-2v13" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <circle cx="6" cy="18" r="3" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <circle cx="18" cy="16" r="3" fill="none" stroke="currentColor" strokeWidth="1.6" />
          </svg>
          <h3>Sua biblioteca está vazia</h3>
          <p>Toque no coração de uma música para salvá-la aqui.</p>
          <button data-focusable className="vm-btn" onClick={onExplore}>Explorar músicas em alta</button>
        </div>
      ) : (
        <>
          <div className="vm-filters">
            <input data-focusable
              aria-label="Buscar na biblioteca" className="vm-input"
              placeholder="Buscar na biblioteca"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <label className="vm-select">
              <span>Tipo</span>
              <select data-focusable value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
                <option value="todos">Todos</option>
                <option value="clipe">Clipes</option>
                <option value="ao-vivo">Ao vivo</option>
                <option value="audio">Áudio</option>
                <option value="musical">Musicais</option>
              </select>
            </label>
            <label className="vm-select">
              <span>Ordem</span>
              <select data-focusable value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
                <option value="recentes">Salvos recentemente</option>
                <option value="az">A–Z</option>
              </select>
            </label>
            <span className="vm-count">{visible.length} {visible.length === 1 ? 'título' : 'títulos'}</span>
          </div>

          {visible.length === 0 ? (
            <p className="vm-muted">Nada encontrado com esses filtros.</p>
          ) : (
            <div className="vm-grid">
              {visible.map((t) => <TrackCard key={t.id} track={t} {...actions} />)}
            </div>
          )}
        </>
      )}
    </section>
  );
}
