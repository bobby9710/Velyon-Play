const PAGE_SIZES = [25, 50, 100];
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { seriesName as normalize } from '../sharedCatalog';
import type { Item } from '../catalog';
const SOURCE_LABEL = {youtube:'YouTube',direct:'Direto',hls:'HLS',drive:'Google Drive',tera:'TeraBox'};
type SourceKind = keyof typeof SOURCE_LABEL;
type SortKey = 'createdAt' | 'title' | 'durationMin';
function adapt(item: Item) {
  const source: SourceKind = item.driveId ? (item.driveId.startsWith('tb-') ? 'tera' : 'drive') :
    item.youtubeId ? 'youtube' : /\.m3u8(?:[?#]|$)/i.test(item.stream || '') ? 'hls' : 'direct';
  return {...item, source, kind:item.kind === 'Filme' ? 'movie' : 'episode',
    genres:[item.genre], durationMin:item.durationMinutes, createdAt:String(item.addedAt || 0).padStart(16,'0')};
}
type Video = ReturnType<typeof adapt>;
type Row = {type:'video'; video:Video} | {type:'series'; key:string; title:string; episodes:Video[]};
const isShort = (v:Video) => v.kind === 'movie' && !!v.durationMin && v.durationMin < 40;
function Thumb({video}:{video:Video}) {
  return <img key={video.image} loading="lazy" className="adm-thumb" src={video.image || import.meta.env.BASE_URL + 'favicon.svg'} alt=""
    onError={e => { e.currentTarget.style.visibility = 'hidden'; }}/>;
}
interface Props { items:Item[]; onCreate:()=>void; onEdit:(video:Video)=>void }

export function LibraryTable(props: Props) {
  const p = {...props, videos:useMemo(() => props.items.map(adapt), [props.items])};
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [kids, setKids] = useState<'all' | 'yes' | 'no'>('all');
  const [type, setType] = useState<'all' | 'movie' | 'short' | 'episode'>('all');
  const [source, setSource] = useState<'all' | SourceKind>('all');
  const [sortKey, setSortKey] = useState<SortKey>('createdAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [pageSize, setPageSize] = useState<number>(25);
  const [page, setPage] = useState(1);
  const [grouped, setGrouped] = useState(true);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());



  /* ---------- filtro + ordenação ---------- */
  const filtered = useMemo(() => {
    const q = normalize(deferredQuery.trim());
    const list = p.videos.filter((v) => {
      if (kids === 'yes' && !v.kidsApproved) return false;
      if (kids === 'no' && v.kidsApproved) return false;
      if (type === 'movie' && !(v.kind === 'movie' && !isShort(v))) return false;
      if (type === 'short' && !isShort(v)) return false;
      if (type === 'episode' && v.kind !== 'episode') return false;
      if (source !== 'all' && v.source !== source) return false;
      if (!q) return true;
      const hay = normalize(
        [v.title, v.seriesTitle ?? '', v.genres.join(' '), v.season ? `t${v.season} e${v.episode}` : '']
          .join(' '),
      );
      return hay.includes(q);
    });
    const dir = sortDir === 'asc' ? 1 : -1;
    return list.sort((a, b) => {
      switch (sortKey) {
        case 'title':
          return dir * a.title.localeCompare(b.title, 'pt-BR');
        case 'durationMin':
          return dir * ((a.durationMin ?? 0) - (b.durationMin ?? 0));
        default:
          return dir * a.createdAt.localeCompare(b.createdAt);
      }
    });
  }, [p.videos, deferredQuery, kids, type, source, sortKey, sortDir]);

  /* ---------- agrupamento por série ---------- */
  const rows = useMemo<Row[]>(() => {
    if (!grouped) return filtered.map((video) => ({ type: 'video', video }));
    const out: Row[] = [];
    const groups = new Map<string, Extract<Row, { type: 'series' }>>();
    for (const video of filtered) {
      if (video.kind === 'episode' && video.seriesId) {
        let g = groups.get(video.seriesId);
        if (!g) {
          g = { type: 'series', key: video.seriesId, title: video.seriesTitle ?? video.title, episodes: [] };
          groups.set(video.seriesId, g);
          out.push(g);
        }
        g.episodes.push(video);
      } else out.push({ type: 'video', video });
    }
    for (const g of groups.values())
      g.episodes.sort((a, b) => (a.season ?? 0) - (b.season ?? 0) || (a.episode ?? 0) - (b.episode ?? 0));
    return out;
  }, [filtered, grouped]);

  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, pages);
  const pageRows = rows.slice((current - 1) * pageSize, current * pageSize);

  // volta para a página 1 quando filtros mudam
  useEffect(() => setPage(1), [deferredQuery, kids, type, source, pageSize, grouped]);
  function toggleSort(key: SortKey) {
    if (key === sortKey) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir(key === 'title' ? 'asc' : 'desc');
    }
  }
  const ariaSort = (key: SortKey) =>
    key !== sortKey ? 'none' : sortDir === 'asc' ? 'ascending' : 'descending';
  const arrow = (key: SortKey) => (key !== sortKey ? '' : sortDir === 'asc' ? ' ▲' : ' ▼');

  /* ---------- render ---------- */
  const renderVideoRow = (v: Video, nested = false) => (
    <tr key={v.id} className={nested ? 'adm-row--nested' : undefined}>
      <td>
        <div className="adm-title-cell">
          <Thumb video={v} />
          <div>
            <strong>{v.title}</strong>
            <small>
              {v.kind === 'episode' ? `${v.seriesTitle ?? ''} · T${v.season} E${v.episode}` : isShort(v) ? 'Curta' : 'Filme'}
              {v.year ? ` · ${v.year}` : ''}
            </small>
          </div>
        </div>
      </td>
      <td className="adm-hide-sm">
        <div className="adm-chips">
          {v.genres.slice(0, 2).map((g) => (
            <span key={g} className="adm-chip">{g}</span>
          ))}
          {v.genres.length > 2 && <span className="adm-chip adm-chip--more">+{v.genres.length - 2}</span>}
        </div>
      </td>
      <td className="adm-hide-sm">{v.durationMin ? `${v.durationMin} min` : '—'}</td>
      <td>{SOURCE_LABEL[v.source]}</td>
      <td>{v.kidsApproved ? <span className="adm-badge">Kids</span> : <span className="adm-muted">—</span>}</td>
      <td className="adm-actions">
        <button data-focusable type="button" className="adm-btn adm-btn--sm" onClick={() => p.onEdit(v)}>Editar</button>
      </td>
    </tr>
  );

  return (
    <section aria-label="Biblioteca">
      <div className="adm-toolbar">
        <div className="adm-field adm-field--grow">
          <label htmlFor="lib-q">Buscar</label>
          <input data-focusable
            id="lib-q"
            type="search"
            placeholder="Título, série, gênero ou T1 E2"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <Select id="lib-type" label="Tipo" value={type} onChange={setType}
          options={[['all', 'Todos'], ['movie', 'Filmes'], ['short', 'Curtas'], ['episode', 'Episódios']]} />
        <Select id="lib-kids" label="Kids" value={kids} onChange={setKids}
          options={[['all', 'Todos'], ['yes', 'Aprovados'], ['no', 'Não aprovados']]} />
        <Select id="lib-src" label="Fonte" value={source} onChange={setSource}
          options={[['all', 'Todas'], ['youtube', 'YouTube'], ['direct', 'Link direto'], ['hls', 'HLS'], ['drive', 'Google Drive'], ['tera', 'TeraBox']]} />
        <button data-focusable type="button" className="adm-btn adm-btn--primary" onClick={p.onCreate}>+ Novo vídeo</button>
      </div>

      <div className="adm-subbar">
        <span className="adm-muted" aria-live="polite">
          {filtered.length} de {p.videos.length} vídeos
        </span>
        <label className="adm-check">
          <input data-focusable type="checkbox" checked={grouped} onChange={(e) => setGrouped(e.target.checked)} />
          Agrupar episódios por série
        </label>
      </div>


      <div className="adm-table-wrap">
        <table className="adm-table">
          <thead>
            <tr>
              <th aria-sort={ariaSort('title')}>
                <button data-focusable type="button" className="adm-th-btn" onClick={() => toggleSort('title')}>Título{arrow('title')}</button>
              </th>
              <th className="adm-hide-sm">Gêneros</th>
              <th className="adm-hide-sm" aria-sort={ariaSort('durationMin')}>
                <button data-focusable type="button" className="adm-th-btn" onClick={() => toggleSort('durationMin')}>Duração{arrow('durationMin')}</button>
              </th>
              <th>Fonte</th>
              <th>Kids</th>
              <th><span className="adm-sr">Ações</span></th>
            </tr>
          </thead>
          <tbody>
            {pageRows.length === 0 && (
              <tr><td colSpan={6} className="adm-empty">Nenhum vídeo encontrado com esses filtros.</td></tr>
            )}
            {pageRows.map((r) => {
              if (r.type === 'video') return renderVideoRow(r.video);
              const open = expanded.has(r.key);
              return [
                <tr key={r.key} className="adm-row--series">
                  <td colSpan={4}>
                    <button data-focusable
                      type="button"
                      className="adm-series-toggle"
                      aria-expanded={open}
                      onClick={() =>
                        setExpanded((prev) => {
                          const next = new Set(prev);
                          if (open) next.delete(r.key); else next.add(r.key);
                          return next;
                        })
                      }
                    >
                      <span aria-hidden="true">{open ? '▾' : '▸'}</span>
                      <Thumb video={r.episodes[0]} />
                      <span>
                        <strong>{r.title}</strong>
                        <small>{r.episodes.length} episódio(s)</small>
                      </span>
                    </button>
                  </td>
                  <td>
                    {r.episodes.every((e) => e.kidsApproved) ? <span className="adm-badge">Kids</span> : <span className="adm-muted">—</span>}
                  </td>
                  <td />
                </tr>,
                ...(open ? r.episodes.map((e) => renderVideoRow(e, true)) : []),
              ];
            })}
          </tbody>
        </table>
      </div>

      <nav className="adm-pager" aria-label="Paginação">
        <label className="adm-inline">
          Por página
          <select data-focusable value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))}>
            {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <button data-focusable type="button" className="adm-btn adm-btn--sm" disabled={current <= 1} onClick={() => setPage(current - 1)}>Anterior</button>
        <span>{current} / {pages}</span>
        <button data-focusable type="button" className="adm-btn adm-btn--sm" disabled={current >= pages} onClick={() => setPage(current + 1)}>Próxima</button>
      </nav>
    </section>
  );
}

function Select<T extends string>(props: {
  id: string;
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: [T, string][];
}) {
  return (
    <div className="adm-field">
      <label htmlFor={props.id}>{props.label}</label>
      <select data-focusable id={props.id} value={props.value} onChange={(e) => props.onChange(e.target.value as T)}>
        {props.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  );
}
