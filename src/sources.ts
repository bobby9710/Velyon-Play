import type { Item } from "./catalog";
import { isAnimeBroadcast } from "./iptv.ts";
import {httpsUrl} from "./catalogValidation.ts";
import {sharedPreferredSource} from "./sharedLivePriority.ts";
import {rememberedLiveSource,rememberLiveSource,forgetLiveSource} from "./sourcePreference.ts";

type Engine = "web" | "samsung" | "android" | "desktop";
const preferred = new Map<string, string>();
// Briefly deprioritize a recently failed live source on this engine, never remove it.
const failedUntil = new Map<string, number>();
const cooldownMs = 2 * 60 * 1000;
const failureKey = (key: string, url: string) => key + "\n" + url;
function recentlyFailed(key: string, url: string) {
  const k = failureKey(key, url), expiry = failedUntil.get(k);
  if (expiry && expiry > Date.now()) return true;
  if (expiry) failedUntil.delete(k);
  return false;
}

export function sourcesFor(item: Item, engine?: Engine): string[] {
  const animeBroadcast = isAnimeBroadcast(item);
  const all = Array.from(new Set([item.stream, ...(item.sources || [])]
    .map(httpsUrl).filter((url): url is string => !!url)))
    .filter(url => !animeBroadcast || !/(^|\.)jmp2\.uk$/i.test(new URL(url).hostname));
  const key=engine+":"+item.id;
  const last = engine && (preferred.get(key) || (item.kind==="Canal" ? rememberedLiveSource(key,all) : undefined));
  const healthy = engine && item.kind === "Canal" ? all.filter(url => !recentlyFailed(key, url)) : all;
  const primary = healthy.length ? healthy : all;
  const shared = item.kind === "Canal" ? sharedPreferredSource(item,primary) : undefined;
  const first = shared || (last && primary.includes(last) ? last : primary[0]);
  if (!first) return [];
  const seen = new Set([new URL(first).hostname]);
  const independent = [first];
  const remaining: string[] = [];
  for (const url of primary) {
    if (url === first) continue;
    const host = new URL(url).hostname;
    if (seen.has(host)) remaining.push(url);
    else {
      seen.add(host);
      independent.push(url);
    }
  }
  return [...independent, ...remaining, ...all.filter(url => !primary.includes(url))];
}

export function sourceWorked(id: string, engine: Engine, url: string, live=false) {
  const key = engine + ":" + id;
  if (preferred.size >= 512 && !preferred.has(key)) {
    const oldest = preferred.keys().next().value;
    if (oldest) preferred.delete(oldest);
  }
  failedUntil.delete(failureKey(key, url));
  preferred.set(key, url);
  if(live)rememberLiveSource(key,url);
}

export function sourceFailed(id: string, engine: Engine, url: string) {
  const key = engine + ":" + id;
  if (preferred.get(key) === url) preferred.delete(key);
  forgetLiveSource(key,url);
  if (failedUntil.size >= 512 && !failedUntil.has(failureKey(key,url))) {
    const oldest = failedUntil.keys().next().value;
    if (oldest) failedUntil.delete(oldest);
  }
  failedUntil.set(failureKey(key,url),Date.now()+cooldownMs);
}

export function episodesFor(items: Item[], seriesId: string) {
  return items.filter(item => (item.kind === "Série" || item.kind === "Anime") && item.seriesId === seriesId)
    .sort((a, b) => (a.season || 0) - (b.season || 0) || (a.episode || 0) - (b.episode || 0));
}

export function resetLiveSource(id:string){for(const engine of ["web","samsung","android","desktop"]){const key=engine+":"+id;preferred.delete(key);forgetLiveSource(key);for(const failed of failedUntil.keys())if(failed.startsWith(key+"\n"))failedUntil.delete(failed)}}
