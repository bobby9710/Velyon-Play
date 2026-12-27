import { apiFetch } from "./apiBase";
import { centralMonitorEnabled } from "./centralPlaybackMetrics";
import type { SourceSummary } from "./sourceTelemetry";
import { useState } from "react";
import { readCatalogHealth } from "./catalogHealth";
import { readPlaybackMetrics, type PlaybackEvent } from "./playbackMetrics";

export default function PlaybackDiagnostics({ adminKey, active }: { active?: boolean; adminKey?: string }) {
  const [centralRows, setCentralRows] = useState<SourceSummary[]>([]);
  const [centralStatus, setCentralStatus] = useState("");
  async function loadCentral() {
    setCentralStatus("Consultando o monitor central…");
    try {
      const response = await apiFetch("/api/source-monitor", {headers:{Authorization:"Bearer " + adminKey},cache:"no-store"});
      const data = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(data?.rows)) throw new Error(data?.error || "Monitor central indisponível.");
      setCentralRows(data.rows);
      setCentralStatus(data.rows.length ? "" : "Ainda não há amostras centralizadas.");
    } catch (error) { setCentralStatus((error as Error).message); }
  }
  const [events, setEvents] = useState(readPlaybackMetrics);
  const [catalog, setCatalog] = useState(readCatalogHealth);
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

  return <details open={active} className="catalog-editor" onToggle={e => { if (e.currentTarget.open) { setEvents(readPlaybackMetrics()); setCatalog(readCatalogHealth()); if (adminKey && centralMonitorEnabled) void loadCentral(); } }}>
    <summary data-focusable>Monitoramento de fontes</summary>
    {adminKey && centralMonitorEnabled && <section>
      <h3>Visão central dos últimos 7 dias</h3>
      <p>Eventos registrados por reproduções. Até 100 grupos, com prioridade para fontes com falhas.</p>
      <button data-focusable type="button" onClick={() => void loadCentral()}>Atualizar visão central</button>
      {centralStatus && <p role="status">{centralStatus}</p>}
      {centralRows.length > 0 && <div style={{overflowX:"auto"}}>
        <table className="source-monitor">
          <thead><tr><th scope="col">Fonte</th><th scope="col">Plataforma</th><th scope="col">Inícios</th>
            <th scope="col">Falhas</th><th scope="col">Interrupções</th><th scope="col">Tempo médio</th></tr></thead>
          <tbody>{centralRows.map(row => <tr key={row.platform + ":" + row.source}>
            <th scope="row">{row.source}</th><td>{row.platform}</td><td>{row.starts}</td>
            <td>{row.failures}</td><td>{row.stalls}</td>
            <td>{row.timingCount ? Math.round(row.timingTotal/row.timingCount) + " ms" : "Sem medições"}</td>
          </tr>)}</tbody>
        </table>
      </div>}
    </section>}
    <section aria-label="Saúde do catálogo">
      <h3>Catálogo nesta sessão</h3>
      <p>{catalog.successes} {catalog.successes===1?"carregamento concluído":"carregamentos concluídos"} · {catalog.failures} {catalog.failures===1?"falha":"falhas"} · {catalog.successes ? Math.round(catalog.totalMs/catalog.successes) + " ms em média" : "Sem medições"}</p>
      <p>Última tentativa: {catalog.last === null ? "Sem tentativas" : (catalog.last === "success" ? "Concluída" : "Falhou") + " · " + catalog.lastMs + " ms"}</p>
      <button data-focusable type="button" onClick={() => {setCatalog(readCatalogHealth());setEvents(readPlaybackMetrics());}}>Atualizar diagnóstico local</button>
    </section>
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
