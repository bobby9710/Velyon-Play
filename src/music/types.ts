export type TrackKind = 'clipe' | 'ao-vivo' | 'audio' | 'musical';

export interface Track {
  item: import("../catalog").Item;
  id: string;
  title: string;
  artist: string;
  thumbnail: string;
  videoId?: string;
  resumeAt?: string;
  kind?: TrackKind;
}

export type SortKey = 'destaques' | 'recentes' | 'az';

export const GENRES = [
  'Em alta', 'Sertanejo', 'Pagode', 'Funk', 'Gospel', 'Pop',
  'Rock', 'Rap', 'Eletrônica', 'MPB', 'Forró',
] as const;

export type Genre = (typeof GENRES)[number];
