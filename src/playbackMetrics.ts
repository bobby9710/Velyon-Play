import { queuePlaybackMetric } from "./centralPlaybackMetrics";
export type PlaybackEvent = { kind: "início" | "interrupção" | "falha"; milliseconds?: number; source?: string };
export function sourceHostname(url: string) {
  try { return new URL(url).hostname; } catch { return "Fonte desconhecida"; }
}

const key = "velyon-playback-metrics";

export function readPlaybackMetrics(): PlaybackEvent[] {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "[]");
    if (Array.isArray(value)) return value.filter(event => event && ["início", "interrupção", "falha"].includes(event.kind)).slice(-100);
  } catch {}
  return [];
}

export function recordPlayback(event: PlaybackEvent) {
  queuePlaybackMetric(event);
  try { localStorage.setItem(key, JSON.stringify([...readPlaybackMetrics(), event].slice(-100))); }
  catch {}
}
