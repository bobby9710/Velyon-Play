import { useEffect, useRef, useState } from "react";
import manifest from "../public/catalog.json";
import mirrors from "../public/catalog-mirrors.json";
import type { Item } from "./catalog";
import { httpsUrl, parseCatalog } from "./catalogValidation";
import { catalogIdentities, mergeCatalogs } from "./mergeCatalogs";
import { Capacitor } from "@capacitor/core";

const local = new URL(import.meta.env.BASE_URL + "catalog.json", document.baseURI);
const localMirrors = new URL(import.meta.env.BASE_URL + "catalog-mirrors.json", document.baseURI);
const web = !Capacitor.isNativePlatform() && /^https?:$/.test(local.protocol) &&
  local.hostname !== "localhost" && !local.hostname.endsWith(".localhost");
const endpoints = Array.from(new Set([
  httpsUrl(import.meta.env.VITE_CATALOG_URL) || (web ? local.href : ""),
  web ? localMirrors.href : "",
  ...(String(import.meta.env.VITE_CATALOG_MIRRORS || "").split(",").map(httpsUrl)),
].filter((url): url is string => !!url))).slice(0, 8);
const packaged = [
  parseCatalog(manifest, local.href),
  parseCatalog(mirrors, localMirrors.href),
];
const identityKey = "velyon-catalog-identities-v1";
const cacheKey = (url: string) => "velyon-catalog-v2:" + url;

function readSaved(url: string): Item[] {
  try {
    // Existing Velyon installations stored just the manifest.
    const saved = JSON.parse(localStorage.getItem(cacheKey(url)) || "null");
    return parseCatalog(saved?.manifest ?? saved, saved?.base || url, true);
  } catch { return []; }
}

function readIdentities(): Map<string, string> {
  try {
    const entries: unknown = JSON.parse(localStorage.getItem(identityKey) || "[]");
    if (!Array.isArray(entries)) return new Map();
    return new Map(entries.slice(0, 10000).filter((row): row is [string, string] =>
      Array.isArray(row) && row.length === 2 && row.every(value => typeof value === "string" && !!value)));
  } catch { return new Map(); }
}

function initialCatalog() {
  return endpoints.map(readSaved);
}

export function useCatalog() {
  const [feeds] = useState(initialCatalog);
  const current = useRef(feeds);
  const [items, setItems] = useState(() => mergeCatalogs([...packaged, ...feeds], readIdentities()));
  const [loading, setLoading] = useState(endpoints.length > 0);
  const [status, setStatus] = useState("Catálogo local");
  const refreshCatalog = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    try {
      const identities = readIdentities();
      for (const [key, id] of catalogIdentities(items)) {
        identities.delete(key);
        identities.set(key, id);
      }
      localStorage.setItem(identityKey, JSON.stringify(Array.from(identities).slice(-10000)));
    } catch {}
  }, [items]);

  useEffect(() => {
    if (!endpoints.length) return;
    let active = true;
    let pending: AbortController | undefined;

    async function refresh() {
      pending?.abort();
      const request = new AbortController();
      pending = request;
      const results = endpoints.map(() => false);
      const timer = setTimeout(() => request.abort(), 9000);

      try {
        await Promise.all(endpoints.map(async (endpoint, index) => {
          try {
            const response = await fetch(endpoint, { signal: request.signal, cache: "no-store" });
            if (!response.ok) throw new Error("HTTP " + response.status);
            const raw = await response.text();
            if (raw.length > 5000000) throw new Error("Catálogo muito grande");
            const manifest = JSON.parse(raw);
            const base = response.url || endpoint;
            const list = parseCatalog(manifest, base, true);
            if (!active || pending !== request) return;
            results[index] = true;
            const updated = [...current.current];
            updated[index] = list;
            current.current = updated;
            setItems(previous => mergeCatalogs([...packaged, ...updated], new Map([...readIdentities(), ...catalogIdentities(previous)])));
            try { localStorage.setItem(cacheKey(endpoint), JSON.stringify({ manifest, base })); } catch {}
          } catch {
            // One unavailable provider leaves the previous successful snapshot in place.
          }
        }));
        if (!active || pending !== request) return;
        const count = results.filter(Boolean).length;
        setStatus(count === endpoints.length ? "Catálogo atualizado" :
          count ? "Catálogo atualizado parcialmente" : "Catálogo salvo · atualização indisponível");
      } finally {
        if (active && pending === request) setLoading(false);
        clearTimeout(timer);
      }
    }

    let running: Promise<void> | undefined;
    function reload() {
      running ??= refresh().finally(() => { running = undefined; });
      return running;
    }
    refreshCatalog.current = reload;
    void reload();
    const timer = setInterval(reload, 15 * 60000);
    return () => {
      active = false;
      pending?.abort();
      clearInterval(timer);
    };
  }, []);

  return { items, loading, status, refresh: () => refreshCatalog.current() };
}
