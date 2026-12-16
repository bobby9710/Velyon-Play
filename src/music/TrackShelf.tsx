import { Shelf } from './Shelf';
import { TrackCard, TrackCardSkeleton, type CardActions } from './TrackCard';
import type { Track } from './types';

interface Props extends CardActions {
  title: string;
  tracks: Track[];
  loading?: boolean;
  error?: string | null;
}

/** Prateleira pronta: skeleton ao carregar, erro, ou cards. Some se estiver vazia. */
export function TrackShelf({ title, tracks, loading, error, ...actions }: Props) {
  if (!loading && !error && tracks.length === 0) return null;

  return (
    <Shelf title={title}>
      {loading && Array.from({ length: 8 }, (_, i) => <TrackCardSkeleton key={i} />)}
      {!loading && error && <p className="vm-muted">{error}</p>}
      {!loading && !error && tracks.map((t) => <TrackCard key={t.id} track={t} {...actions} />)}
    </Shelf>
  );
}
