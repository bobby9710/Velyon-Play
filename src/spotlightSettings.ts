import { profileKey } from "./profiles";

export const spotlightKey = "velyon-spotlight";
export const spotlightIntervals = [5, 8, 12, 15] as const;
export type SpotlightSettings = {
  mode: "system" | "on" | "off";
  seconds: (typeof spotlightIntervals)[number];
};

const defaults: SpotlightSettings = { mode: "system", seconds: 8 };

export function parseSpotlightSettings(raw: string): SpotlightSettings {
  const value: unknown = JSON.parse(raw);
  if (typeof value !== "object" || !value || !("mode" in value) || !("seconds" in value)) {
    throw new Error("Preferências de destaque inválidas.");
  }
  const { mode, seconds } = value;
  const interval = spotlightIntervals.find(option => option === seconds);
  if ((mode !== "system" && mode !== "on" && mode !== "off") || !interval) {
    throw new Error("Preferências de destaque inválidas.");
  }
  return { mode, seconds: interval };
}

export function readSpotlightSettings() {
  try {
    return parseSpotlightSettings(localStorage.getItem(profileKey(spotlightKey)) || "");
  } catch { return defaults; }
}

export function saveSpotlightSettings(settings: SpotlightSettings) {
  localStorage.setItem(profileKey(spotlightKey), JSON.stringify(settings));
}
