import { useEffect, useState } from "react";
import { httpsUrl } from "./catalogValidation";

export type Programme = { title: string; start: number; stop: number };
type Guide = Map<string, Programme[]>;
const preference = "velyon-epg-url";
const brazilGuide = "https://epg.pw/xmltv/epg_BR.xml";
const defaultUrl = httpsUrl(import.meta.env.VITE_EPG_URL) || brazilGuide;
const brazilChannels = [
  { tvgId: "RedeBrasil.br", xmlId: "417589", displayName: "Rede Brasil HD" },
  { tvgId: "BandNews.br", xmlId: "523314", displayName: "Band News" },
  { tvgId: "BandSports.br", xmlId: "523330", displayName: "Band Sports" },
];

function resolveChannels(doc: Document): Map<string, string> {
  const names = new Map(Array.from(doc.querySelectorAll("channel[id]"), channel => [
    channel.getAttribute("id"),
    Array.from(channel.querySelectorAll("display-name"), name => name.textContent?.trim()),
  ]));
  return new Map(brazilChannels.filter(({ xmlId, displayName }) => names.get(xmlId)?.includes(displayName))
    .map(({ xmlId, tvgId }) => [xmlId, tvgId]));
}

export function xmltvTime(value: string) {
  const parts = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:\s*(Z|[+-]\d{4}))?$/.exec(value.trim());
  if (!parts) return NaN;
  const [, y, m, d, h, min, sec, zone = "Z"] = parts;
  const epoch = Date.UTC(+y, +m - 1, +d, +h, +min, +sec);
  const time = new Date(epoch);
  if (time.getUTCFullYear() !== +y || time.getUTCMonth() !== +m - 1 ||
      time.getUTCDate() !== +d || +h > 23 || +min > 59 || +sec > 59) return NaN;
  if (zone === "Z") return epoch;
  const hours = +zone.slice(1, 3);
  const minutes = +zone.slice(3);
  if (hours > 23 || minutes > 59) return NaN;
  return epoch - (zone[0] === "+" ? 1 : -1) * (hours * 60 + minutes) * 60000;
}

export function parseGuide(xml: string, now = Date.now(), regional = false): Guide {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.querySelector("parsererror") || doc.documentElement.tagName !== "tv") {
    throw new Error("XMLTV inválido");
  }
  const channelIds = regional ? resolveChannels(doc) : undefined;
  const guide: Guide = new Map();
  for (const programme of doc.querySelectorAll("programme")) {
    const rawId = programme.getAttribute("channel")?.trim() || "";
    const id = channelIds ? channelIds.get(rawId) : rawId;
    const start = xmltvTime(programme.getAttribute("start") || "");
    const stop = xmltvTime(programme.getAttribute("stop") || "");
    const title = programme.querySelector("title")?.textContent?.trim();
    if (!id || !title || !Number.isFinite(start) || !Number.isFinite(stop) ||
        stop <= start || stop <= now || start > now + 86400000) continue;
    const list = guide.get(id) || [];
    list.push({ title, start, stop });
    guide.set(id, list);
  }
  for (const list of guide.values()) list.sort((a, b) => a.start - b.start);
  return guide;
}

export function programmesFor(guide: Guide, epgId?: string) {
  if (!epgId) return [];
  return guide.get(epgId) || guide.get(epgId.split("@")[0]) || [];
}

export function useGuide(enabled: boolean) {
  const [url, setSource] = useState(() => {
    try { return httpsUrl(localStorage.getItem(preference)) || defaultUrl; } catch { return defaultUrl; }
  });
  const [guide, setGuide] = useState<Guide>(new Map());
  const [now, setNow] = useState(Date.now);
  const [status, setStatus] = useState("Carregando programação…");

  function setUrl(value: string) {
    try { localStorage.setItem(preference, value); } catch {}
    setSource(value || defaultUrl);
  }

  useEffect(() => {
    if (!enabled) return;
    setNow(Date.now());
    const clock = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(clock);
  }, [enabled]);

  useEffect(() => {
    setGuide(new Map());
  }, [url]);

  useEffect(() => {
    if (!enabled) return;

    setStatus("Carregando programação…");
    let active = true;
    let pending: AbortController | undefined;

    async function refresh() {
      pending?.abort();
      const request = new AbortController();
      pending = request;
      const timer = setTimeout(() => request.abort(), 12000);
      try {
        const response = await fetch(url, { signal: request.signal, cache: "no-store" });
        if (!response.ok) throw new Error("HTTP " + response.status);
        const xml = await response.text();
        if (xml.length > 15000000) throw new Error("Guia muito grande");
        const parsed = parseGuide(xml, Date.now(), url === brazilGuide);
        if (!active || pending !== request) return;
        setGuide(parsed);
        setNow(Date.now());
        setStatus(parsed.size
          ? url === brazilGuide ? "Grade padrão · " + parsed.size + " canais com programação" : "Programação atualizada"
          : "O guia está sem programação atual");
      } catch {
        if (active && pending === request) setStatus("Programação temporariamente indisponível");
      } finally {
        clearTimeout(timer);
      }
    }

    void refresh();
    const refreshTimer = setInterval(refresh, 30 * 60000);
    return () => {
      active = false;
      pending?.abort();
      clearInterval(refreshTimer);
    };
  }, [url, enabled]);

  return { guide, now, status, url, setUrl };
}

export function GuideSettings({ url, setUrl, status }: {
  url: string; setUrl: (url: string) => void; status: string;
}) {
  const [input, setInput] = useState(url === defaultUrl ? "" : url);
  const [invalid, setInvalid] = useState(false);

  return <details className="guide-settings" open>
    <summary data-focusable>Guia de programação (EPG)</summary>
    <form onSubmit={event => {
      event.preventDefault();
      const value = input.trim();
      const address = httpsUrl(value);
      if (value && !address) {
        setInvalid(true);
        return;
      }
      setInvalid(false);
      setUrl(address || "");
    }}>
      <label htmlFor="epg-address">Endereço HTTPS do arquivo XMLTV</label>
      <input data-focusable id="epg-address" type="text" inputMode="url" placeholder="Grade padrão"
        value={input} onChange={event => setInput(event.target.value)}/>
      <button className="secondary" data-focusable>Salvar guia</button>
      {url !== defaultUrl && <button type="button" className="secondary" data-focusable onClick={() => {
        setInput("");
        setInvalid(false);
        setUrl("");
      }}>Usar grade padrão</button>}
      <p role="status">{invalid ? "Informe um endereço HTTPS válido." : status}</p><small>Configuração salva neste dispositivo. A grade padrão é utilizada nos demais dispositivos.</small>
    </form>
  </details>;
}
