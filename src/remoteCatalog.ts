import { useEffect, useState } from "react";
import manifest from "../public/catalog.json";
import { items as bundled, type Item } from "./catalog";
import { httpsUrl, parseCatalog } from "./catalogValidation";

const local = new URL(import.meta.env.BASE_URL + "catalog.json", document.baseURI);
const endpoint = httpsUrl(import.meta.env.VITE_CATALOG_URL) ||
  (/^https?:$/.test(local.protocol) && !local.hostname.endsWith(".localhost") ? local.href : "");
const cacheKey = "velyon-catalog-v2:" + endpoint;
const initial = merge(bundled, parseCatalog(manifest, local.href));

function merge(base: Item[], remote: Item[]) {
  const items = new Map(base.map(item => [item.id, item]));
  for (const item of remote) items.set(item.id, item);
  return [...items.values()];
}

export function useCatalog() {
  const [items, setItems] = useState(() => {
    if (endpoint) {
      try {
        return merge(initial, parseCatalog(JSON.parse(localStorage.getItem(cacheKey) || "null"), endpoint));
      } catch {}
    }
    return initial;
  });
  const [status, setStatus] = useState("Catálogo local");

  useEffect(() => {
    if (!endpoint) return;
    let active = true;
    let pending: AbortController | undefined;

    async function refresh() {
      pending?.abort();
      const request = new AbortController();
      pending = request;
      const timer = setTimeout(() => request.abort(), 10000);

      try {
        const response = await fetch(endpoint, { signal: request.signal, cache: "no-store" });
        if (!response.ok) throw new Error("HTTP " + response.status);
        const raw = await response.text();
        if (raw.length > 5000000) throw new Error("Catálogo muito grande");
        const list = parseCatalog(JSON.parse(raw), response.url || endpoint);
        if (!active || pending !== request) return;
        setItems(merge(initial, list));
        setStatus("Catálogo atualizado");
        try { localStorage.setItem(cacheKey, raw); } catch {}
      } catch {
        if (active && pending === request) setStatus("Catálogo salvo · atualização indisponível");
      } finally {
        clearTimeout(timer);
      }
    }

    void refresh();
    const timer = setInterval(refresh, 15 * 60000);
    return () => {
      active = false;
      pending?.abort();
      clearInterval(timer);
    };
  }, []);

  return { items, status };
}
