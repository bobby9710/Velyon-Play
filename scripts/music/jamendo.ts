import type { Track } from './types.ts';
import { OPEN } from './types.ts';

const BASE = 'https://api.jamendo.com/v3.0';
const CLIENT_ID = process.env.JAMENDO_CLIENT_ID?.trim();

// Tags do Jamendo. Gêneros sem mapa => lista vazia.
const TAGS: Record<string, string> = {
  Pop: 'pop',
  Rock: 'rock',
  Rap: 'hiphop',
  Eletrônica: 'electronic',
};

interface JamendoTrack {
  id: string;
  name: string;
  artist_name: string;
  image?: string;
  audio?: string;
  shareurl?: string;
  license_ccurl?: string;
}

function toTrack(t: JamendoTrack): Track | null {
  if (!t.audio) return null;
  return {
    id: `jamendo:${t.id}`,
    source: 'jamendo',
    playback: 'stream',
    title: t.name,
    artist: t.artist_name,
    thumbnail: t.image ?? '',
    streamUrl: t.audio,
    creditUrl: t.shareurl,
    license: t.license_ccurl,
  };
}

async function get(params: Record<string, string>): Promise<Track[]> {
  if (!CLIENT_ID) throw new Error('JAMENDO_CLIENT_ID ausente');
  const url = new URL(`${BASE}/tracks/`);
  const all = { client_id: CLIENT_ID, format: 'json', limit: '20', audioformat: 'mp32', imagesize: '300', ...params };
  Object.entries(all).forEach(([k, v]) => url.searchParams.set(k, v));
  const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`jamendo ${r.status}`);
  const json = (await r.json()) as { headers?:{status?:string}; results?: JamendoTrack[] };
  if(json.headers?.status==='failed')throw new Error('jamendo');
  return (json.results ?? []).map(toTrack).filter((t): t is Track => t !== null);
}

export async function jamendoTrending(genre: string): Promise<Track[]> {
  const tag = TAGS[genre];
  if (!OPEN(genre) && !tag) return [];
  return get({ limit:'60', order: 'popularity_week', ...(tag ? { tags: tag } : {}) });
}

export async function jamendoNew(genre: string): Promise<Track[]> {
  const tag = TAGS[genre];
  if (!OPEN(genre) && !tag) return [];
  return get({ limit:'60', order: 'releasedate_desc', ...(tag ? { tags: tag } : {}) });
}

export async function jamendoSearch(q: string): Promise<Track[]> {
  return get({ search: q, order: 'relevance' });
}

export async function jamendoStream(id:string){
  const track=(await get({id,limit:'1'}))[0];
  if(!track?.streamUrl || track.id!=='jamendo:'+id)return;
  const url=new URL(track.streamUrl);
  if(url.protocol==='https:' && /(^|\.)jamendo\.com$/i.test(url.hostname) && !url.searchParams.has('client_id'))return url.href;
}
