export type PlaybackEvent = { kind: "início" | "interrupção" | "falha"; milliseconds?: number };
const key = "velyon-playback-metrics";

export function readPlaybackMetrics(): PlaybackEvent[] {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "[]");
    if (Array.isArray(value)) return value.slice(-100);
  } catch {}
  return [];
}

export function recordPlayback(event: PlaybackEvent) {
  try { localStorage.setItem(key, JSON.stringify([...readPlaybackMetrics(), event].slice(-100))); }
  catch {}
}
