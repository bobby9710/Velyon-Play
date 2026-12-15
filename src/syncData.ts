export type SyncData = Record<string, string>;
export type SyncSnapshot = { revision: number; values: SyncData };

export const syncKey = (key: string) => key === "velyon-favorites" ||
  key === "velyon-history" || /^velyon-progress-[\w:.-]{1,300}$/.test(key);

export function validateSyncData(value: unknown): SyncData {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Dados inválidos.");
  const entries = Object.entries(value);
  if (entries.length > 2000 || JSON.stringify(value).length > 128000) throw new Error("Dados acima do limite.");
  for (const [key, text] of entries) {
    if (!syncKey(key) || typeof text !== "string" || text.length > 16000) throw new Error("Dados inválidos.");
    if (key.startsWith("velyon-progress-")) {
      if (!text.trim() || !Number.isFinite(Number(text)) || Number(text) < 0) throw new Error("Progresso inválido.");
    } else {
      const ids = JSON.parse(text);
      if (!Array.isArray(ids) || !ids.every(id => typeof id === "string" && id.length <= 400)) {
        throw new Error("Lista inválida.");
      }
    }
  }
  return Object.fromEntries(entries);
}

// Apply local changes since the last shared revision, preserving changes to unrelated keys.
export function mergeSyncData(base: SyncData, local: SyncData, remote: SyncData): SyncData {
  const result = {...remote};
  for (const key of new Set([...Object.keys(base), ...Object.keys(local)])) {
    if (base[key] === local[key]) continue;
    if (local[key] === undefined) delete result[key];
    else result[key] = local[key];
  }
  return result;
}
