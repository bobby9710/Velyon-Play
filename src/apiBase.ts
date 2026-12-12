import { Capacitor } from "@capacitor/core";

const productionApi = "https://velyon-play.vercel.app";

export function apiUrl(path: string) {
  if (/^https?:\/\//i.test(path)) return path;
  const route = path.startsWith("/") ? path : "/" + path;
  return Capacitor.getPlatform() === "android" ? new URL(route, productionApi).href : route;
}

export function apiFetch(path: string, options?: RequestInit) {
  return fetch(apiUrl(path), Capacitor.getPlatform() === "android"
    ? { ...options, credentials: "include" }
    : options);
}
