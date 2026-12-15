export const platforms = ["Web", "Celular", "TV"] as const;
export const eventKinds = ["início", "falha", "interrupção"] as const;
export type TelemetryEvent = {
  source: string;
  platform: typeof platforms[number];
  kind: typeof eventKinds[number];
  milliseconds?: number;
};
export type SourceSummary = {
  source: string;
  platform: TelemetryEvent["platform"];
  starts: number;
  failures: number;
  stalls: number;
  timingCount: number;
  timingTotal: number;
};

export function validateTelemetry(data: unknown): TelemetryEvent[] {
  if (!Array.isArray(data) || !data.length || data.length > 16) throw new Error("Lote inválido.");
  return data.map(event => {
    if (!event || !platforms.includes(event.platform) || !eventKinds.includes(event.kind) ||
        typeof event.source !== "string" || !validSource(event.source)) throw new Error("Evento inválido.");
    const {source,platform,kind,milliseconds} = event;
    if (milliseconds !== undefined && (kind !== "início" || !Number.isInteger(milliseconds) || milliseconds < 0 || milliseconds > 120000)) {
      throw new Error("Tempo inválido.");
    }
    return {source,platform,kind,milliseconds};
  });
}

function validSource(source: string) {
  if (["Acervo na nuvem", "Drive local", "Fonte desconhecida"].includes(source)) return true;
  const domain = source.replace(/^Rádio · /, "");
  return domain.length <= 253 && /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/.test(domain);
}

export function summarizeSources(events: TelemetryEvent[]) {
  const groups = new Map<string, SourceSummary>();
  for (const event of events) {
    const key = event.platform + ":" + event.source;
    const group = groups.get(key) ?? {
      source:event.source, platform:event.platform, starts:0, failures:0, stalls:0, timingCount:0, timingTotal:0,
    };
    if (event.kind === "falha") group.failures++;
    if (event.kind === "interrupção") group.stalls++;
    if (event.kind === "início") {
      group.starts++;
      if (event.milliseconds !== undefined) {
        group.timingCount++;
        group.timingTotal += event.milliseconds;
      }
    }
    groups.set(key,group);
  }
  return [...groups.values()];
}
