/**
 * Deixa o título do YouTube mais limpo para exibição.
 * O título original continua disponível no tooltip (atributo `title`).
 */
export function cleanTitle(raw: string, artist?: string): string {
  let t = raw
    // (DVD ...), [Ao vivo], (Legado: ...), (Clipe oficial) etc.
    .replace(/\s*[\(\[][^)\]]*(dvd|ao vivo|clipe|oficial|official|legado)[^)\]]*[\)\]]/gi, '')
    // tudo depois de "|"
    .replace(/\s*\|.*$/, '')
    // @menções do YouTube
    .replace(/[,\s]*@[^\s,]+/g, '')
    // separadores sobrando no fim
    .replace(/[\s,\-–:]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (artist) {
    const escaped = artist.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    t = t.replace(new RegExp(`^${escaped}\\s*[-–:]\\s*`, 'i'), '');
  }
  return t || raw;
}
