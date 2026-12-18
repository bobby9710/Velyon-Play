import { apiFetch } from "./apiBase";
import { tvPlatform } from "./tvPlatform";
import { validateTelemetry, type TelemetryEvent } from "./sourceTelemetry";
import type { PlaybackEvent } from "./playbackMetrics";

const enabled = import.meta.env.VITE_SOURCE_MONITOR === "1" ||
  /-git-preview-v2-[a-z0-9-]+\.vercel\.app$/i.test(location.hostname);
let queue: TelemetryEvent[] = [];
let timer: number | undefined;

function send() {
  window.clearTimeout(timer);
  timer = undefined;
  if (!queue.length) return;
  const body = JSON.stringify(queue);
  queue = [];
  void apiFetch("/api/source-monitor", {
    method:"POST", headers:{"Content-Type":"application/json"}, body, keepalive:true,
  }).catch(() => {});
}

export function queuePlaybackMetric(event: PlaybackEvent) {
  if (!enabled) return;
  try {
    queue.push(...validateTelemetry([{
      ...event, source:event.source || "Fonte desconhecida",
      platform:tvPlatform() ? "TV" : /Android|iPhone|iPad/i.test(navigator.userAgent) ? "Celular" : "Web",
    }]));
    if (queue.length >= 16) send();
    else timer ??= window.setTimeout(send,8000);
  } catch { /* Local diagnostics still retain unsupported sources. */ }
}

if (enabled) window.addEventListener("pagehide",send);
export const centralMonitorEnabled = enabled;
