const links = /(?:https?:\/\/|www\.)[^\s<>()]+|\b(?:bit\.ly|linktr\.ee|t\.me|youtu\.be|youtube\.com|instagram\.com|facebook\.com|tiktok\.com|x\.com|wa\.me)\/[^\s<>()]+/gi;
const title = /^\s*(?:sinopse|resumo(?: do epis[oó]dio)?|enredo|synopsis|plot)\b\s*(?:[:–—-]\s*|$)/i;
const promo = /^(?:[\p{P}\p{S}\s]*)(?:inscreva[- ]se|se inscreva|subscribe|ative (?:as notifica[cç][oõ]es|o sininho)|deixe (?:seu|o) (?:like|gostei)|curta(?:,| e| este v[ií]deo)|compartilhe(?: este| com|!|$)|(?:nos )?sig[au](?:-nos)? (?:nas?|no|em|o canal|para|@)|siga-me|follow (?:us|me)|acompanhe (?:o canal|nossas redes)|apoie (?:o canal|nosso trabalho)|seja (?:membro|um apoiador)|acesse (?:o (?:link|canal|site)|nossas? redes)|links? (?:do canal|[uú]teis|na descri[cç][aã]o)|redes sociais|social media|(?:instagram|facebook|tiktok|telegram|whatsapp|discord|twitter|youtube)\s*[:–—-]|(?:meu|nosso|outro|segundo) canal\b|vale a pena conferir|confira (?:tamb[eé]m|noss[oa])|like and share|clique (?:aqui|no link)|assista (?:tamb[eé]m|ao pr[oó]ximo|ao epis[oó]dio anterior|mais v[ií]deos)|contato(?: comercial)?\b|(?:apoio|patroc[ií]nio|parcerias?|cupom|pix|cr[eé]ditos|disclaimer|copyright|direitos autorais)\s*[:–—-]|todos os direitos|all rights reserved|este v[ií]deo (?:n[aã]o|[eé] apenas)|m[uú]sica\s*:)/iu;

export function cleanSynopsis(description: string): string {
  const paragraphs = description.slice(0, 5000).split(/\r?\n/);
  const start = paragraphs.findIndex(line => title.test(line));
  const content = start < 0 ? paragraphs : paragraphs.slice(start);
  const kept: string[] = [];
  for (const line of content) {
    const raw = line.trim().replace(title, "");
    if (!raw) continue;
    if (promo.test(raw)) {
      if (start >= 0 && kept.length) break;
      continue;
    }
    const clean = raw.replace(links, "").replace(/(?:^|\s)#[\p{L}\p{N}_]+/gu, " ")
      .replace(/(?:^|\s)@[\w.]+/g, " ").replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, " ")
      .split(/(?<=[.!?])\s+|(?<=\S)\s+[|•]\s+/)
      .filter(sentence => !promo.test(sentence) && /\p{L}/u.test(sentence))
      .join(" ").replace(/\s+/g, " ").replace(/\s+[,.;!?]/g, token => token.trim())
      .replace(/^[\s:|–—\-.,]+|[\s:|–—\-]+$/g, "").trim();
    if (clean) kept.push(clean);
  }
  return kept.join("\n\n").slice(0, 1500);
}
