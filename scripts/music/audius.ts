import type { Track } from './types.ts';
import { OPEN } from './types.ts';

const BASE = 'https://api.audius.co/v1';
const APP = process.env.AUDIUS_APP_NAME ?? 'velyon-play';

// Confira os nomes de gênero na doc do Audius. Gêneros sem mapa => lista vazia.
const GENRE: Record<string, string> = {
  Pop: 'Pop',
  Rock: 'Rock',
  Rap: 'Hip-Hop/Rap',
  Eletrônica: 'Electronic',
};

interface AudiusTrack {
  is_streamable?:boolean; is_stream_gated?:boolean;
  id: string;
  title: string;
  permalink?: string;
  user?: { name?: string };
  artwork?: Record<string, string> | null;
}

function toTrack(t: AudiusTrack): Track {
  const art = t.artwork?.['480x480'] ?? t.artwork?.['150x150'] ?? t.artwork?.['1000x1000'] ?? '';
  return {
    id: `audius:${t.id}`,
    source: 'audius',
    playback: 'stream',
    title: t.title,
    artist: t.user?.name ?? 'Artista Audius',
    thumbnail: art,
    streamUrl: `${BASE}/tracks/${t.id}/stream?app_name=${encodeURIComponent(APP)}`,
    creditUrl: t.permalink ? `https://audius.co${t.permalink}` : undefined,
  };
}

async function get(path: string, params: Record<string, string>): Promise<AudiusTrack[]> {
  const url = new URL(BASE + path);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  url.searchParams.set('app_name', APP);
  const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`audius ${r.status}`);
  const json = (await r.json()) as { data?: AudiusTrack[] };
  return json.data ?? [];
}

export async function audiusTrending(genre: string): Promise<Track[]> {
  const mapped = GENRE[genre];
  if (!OPEN(genre) && !mapped) return [];
  const params: Record<string, string> = { time: 'week', limit: '20' };
  if (mapped) params.genre = mapped;
  return (await get('/tracks/trending', params)).filter(t=>t.is_streamable!==false && !t.is_stream_gated && /^[a-zA-Z0-9_-]+$/.test(t.id)).map(toTrack);
}

export async function audiusSearch(q: string): Promise<Track[]> {
  return (await get('/tracks/search', { query: q, limit: '20' })).filter(t=>t.is_streamable!==false && !t.is_stream_gated && /^[a-zA-Z0-9_-]+$/.test(t.id)).map(toTrack);
}
