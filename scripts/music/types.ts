export type Source = 'youtube' | 'audius' | 'jamendo' | 'deezer';
export type Playback = 'stream' | 'preview' | 'embed';

export interface Track {
  id: string;
  source: Source;
  playback: Playback;
  title: string;
  artist: string;
  thumbnail: string;
  streamUrl?: string;
  creditUrl?: string; // página da faixa (crédito obrigatório ao artista)
  license?: string;   // URL da licença Creative Commons, quando houver
}

/** Gêneros do app que cada catálogo cobre. Fora do mapa = sem resultados. */
export const OPEN = (genre: string) => genre === 'Em alta';
