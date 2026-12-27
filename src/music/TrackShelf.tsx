import { Shelf } from './Shelf';
import { TrackCard, TrackCardSkeleton, type CardActions } from './TrackCard';
import type { Track } from './types';

interface Props extends CardActions {
  title: string;
  tracks: Track[];
  ranked?:boolean;
  minItems?: number;
  loading?: boolean;
  error?: string | null;
}

/** Prateleira pronta: skeleton ao carregar, erro, ou cards. Some se estiver vazia. */
export function TrackShelf({ title, tracks, loading, error, ranked, minItems=1, ...actions }: Props) {
  if (!loading && !error && tracks.length < minItems) return null;

  return (
    <Shelf title={title}>
      {loading && Array.from({ length: 8 }, (_, i) => <TrackCardSkeleton key={i} />)}
      {!loading && error && <p className="vm-muted">{error}</p>}
      {!loading && !error && tracks.map((t,i) => <TrackCard key={t.id} rank={ranked?i+1:undefined} track={t} {...actions} />)}
    </Shelf>
  );
}
