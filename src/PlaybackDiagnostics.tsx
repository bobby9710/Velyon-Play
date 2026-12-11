import { readPlaybackMetrics } from "./playbackMetrics";

export default function PlaybackDiagnostics() {
  const events = readPlaybackMetrics();
  const starts = events.filter(event => event.kind === "início");
  const startup = starts.length ? Math.round(starts.reduce((sum,event) => sum + (event.milliseconds ?? 0), 0) / starts.length) : null;
  return <details className="catalog-editor">
    <summary data-focusable>Diagnóstico de reprodução web</summary>
    <dl>
      <dt>Fontes que iniciaram</dt><dd>{starts.length}</dd>
      <dt>Tempo médio para iniciar</dt><dd>{startup === null ? "Sem amostras" : startup + " ms"}</dd>
      <dt>Interrupções após iniciar</dt><dd>{events.filter(event => event.kind === "interrupção").length}</dd>
      <dt>Falhas de fonte</dt><dd>{events.filter(event => event.kind === "falha").length}</dd>
    </dl>
    <small>Últimos {events.length} eventos neste dispositivo.</small>
  </details>;
}
