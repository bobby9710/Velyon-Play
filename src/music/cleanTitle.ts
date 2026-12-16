/**
 * Deixa o título do YouTube mais limpo para exibição no card.
 * O título original continua disponível no atributo `title` (tooltip).
 */
export function cleanTitle(raw: string, artist?: string): string {
  let t = raw
    .replace(/\s*[\(\[][^)\]]*(dvd|ao vivo|clipe|oficial|official|legado)[^)\]]*[\)\]]/gi, '')
    .replace(/\s*\|.*$/, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (artist) {
    const prefix = new RegExp(`^${artist.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[-–:]\\s*`, 'i');
    t = t.replace(prefix, '');
  }
  return t || raw;
}
