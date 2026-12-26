import { profileKey } from "./profiles";
import { parseSpotlightSettings, spotlightKey } from "./spotlightSettings";

const fixed = new Set(["velyon-favorites","velyon-history","velyon-auto-advance","velyon-track-audio","velyon-track-subtitle",spotlightKey]);
const progressPrefix = "velyon-progress-";
const keyAllowed = (key: string) => fixed.has(key) || key.startsWith(progressPrefix);

export function exportProfile() {
  const prefix = profileKey("");
  const values: Record<string,string> = {};
  for (let index=0; index<localStorage.length; index++) {
    const stored = localStorage.key(index);
    if (!stored?.startsWith(prefix)) continue;
    const key = stored.slice(prefix.length);
    const value = localStorage.getItem(stored);
    if (value !== null && keyAllowed(key)) values[key] = value;
  }
  return JSON.stringify({version:1, values});
}

export function importProfile(raw: string) {
  if (raw.length > 256000) throw new Error("Arquivo de perfil muito grande.");
  const data = JSON.parse(raw);
  const values = data?.values;
  if (data?.version !== 1 || !values || typeof values !== "object" || Array.isArray(values)) {
    throw new Error("Arquivo de perfil inválido.");
  }
  const entries = Object.entries(values);
  for (const [key,value] of entries) {
    if (!keyAllowed(key) || key.length > 400 || typeof value !== "string" || value.length > 20000) {
      throw new Error("Arquivo de perfil inválido.");
    }
    if (key === spotlightKey) parseSpotlightSettings(value);
    if (key.startsWith(progressPrefix) && (!Number.isFinite(Number(value)) || Number(value) < 0)) {
      throw new Error("Posição de vídeo inválida.");
    }
    if (key === "velyon-favorites" || key === "velyon-history") {
      const list = JSON.parse(value);
      if (!Array.isArray(list) || !list.every(id => typeof id === "string")) throw new Error("Lista do perfil inválida.");
    }
  }
  const original = entries.map(([key]) => [profileKey(key),localStorage.getItem(profileKey(key))] as const);
  try {
    for (const [key,value] of entries) localStorage.setItem(profileKey(key),value as string);
  } catch (error) {
    for (const [key,value] of original) {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key,value);
    }
    throw error;
  }
}
