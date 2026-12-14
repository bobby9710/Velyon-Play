import { useState } from "react";
import { readPlaybackMetrics, type PlaybackEvent } from "./playbackMetrics";

export default function PlaybackDiagnostics() {
  const [events, setEvents] = useState(readPlaybackMetrics);
  const grouped = new Map<string, PlaybackEvent[]>();
  for (const event of events) {
    const source = event.source || "Sem fonte identificada";
    const group = grouped.get(source) ?? [];
    group.push(event);
    grouped.set(source, group);
  }
  const sources = Array.from(grouped, ([name, samples]) => {
    const timings = samples.filter(event => event.kind === "início" && Number.isFinite(event.milliseconds));
    return {
      name,
      starts: samples.filter(event => event.kind === "início").length,
      failures: samples.filter(event => event.kind === "falha").length,
      stalls: samples.filter(event => event.kind === "interrupção").length,
      average: timings.length ? Math.round(timings.reduce((sum, event) => sum + event.milliseconds!, 0) / timings.length) : null,
    };
  }).sort((a,b) => b.failures - a.failures || b.stalls - a.stalls || a.name.localeCompare(b.name));

  return <details className="catalog-editor" onToggle={e => { if (e.currentTarget.open) setEvents(readPlaybackMetrics()); }}>
    <summary data-focusable>Monitoramento de fontes</summary>
    <p>Últimos {events.length} eventos de reprodução neste dispositivo.</p>
    {sources.length ? <div style={{overflowX:"auto"}}>
      <table className="source-monitor">
        <thead><tr><th scope="col">Fonte</th><th scope="col">Inícios</th><th scope="col">Falhas</th>
          <th scope="col">Interrupções</th><th scope="col">Tempo médio até iniciar</th></tr></thead>
        <tbody>{sources.map(source => <tr key={source.name}><th scope="row">{source.name}</th>
          <td>{source.starts}</td><td>{source.failures}</td><td>{source.stalls}</td>
          <td>{source.average === null ? "Sem medições" : source.average + " ms"}</td></tr>)}</tbody>
      </table>
    </div> : <p>Reproduza um vídeo para registrar as primeiras amostras.</p>}
  </details>;
}
