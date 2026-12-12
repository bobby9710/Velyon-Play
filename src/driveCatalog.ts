import { useCallback, useEffect, useState } from "react";
import type { Item } from "./catalog";
import { apiFetch, apiUrl } from "./apiBase";
import { Capacitor } from "@capacitor/core";

const cloudDriveFlag = import.meta.env.VITE_CLOUD_DRIVE === "1";

const vercelPreview = location.hostname.endsWith(".vercel.app") || Capacitor.getPlatform() === "android";
const localDrive = location.protocol === "http:" && location.hostname === "127.0.0.1";

export function useDriveCatalog() {
  const [items, setItems] = useState<Item[]>([]);
  const [cloudPublicAccess, setCloudPublicAccess] = useState(false);
  const [cloudUnlocked, setCloudUnlocked] = useState(false);
  const [status, setStatus] = useState<string>();
  const [cloudDriveEnabled, setCloudDriveEnabled] = useState(cloudDriveFlag);
  const [cloudSetupIssues, setCloudSetupIssues] = useState<string[]>([]);
  const [cloudSetupMissing, setCloudSetupMissing] = useState(false);
  useEffect(() => {
    if (!vercelPreview && !cloudDriveFlag) return;
    const controller = new AbortController();
    void apiFetch("/api/acervo?status=1", { signal: controller.signal, cache: "no-store" })
      .then(async response => {
        if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) return;
        const setup = await response.json();
        if (controller.signal.aborted || typeof setup.configured !== "boolean") return;
        setCloudDriveEnabled(setup.configured);
        setCloudPublicAccess(setup.publicAccess === true);
        setCloudSetupMissing(!setup.configured);
        setCloudSetupIssues(Array.isArray(setup.issues)
          ? setup.issues.filter((issue: unknown): issue is string => typeof issue === "string") : []);
      }).catch(() => {});
    return () => controller.abort();
  }, []);
  const refresh = useCallback(async (force = false, signal?: AbortSignal) => {
    if (!localDrive && !cloudDriveEnabled) return;
    try {
      const endpoint = cloudDriveEnabled ? "/api/acervo" : "/api/drive/catalog";
      const response = await apiFetch(endpoint + (force ? "?refresh=1" : ""), { signal, cache: "no-store" });
      if (cloudDriveEnabled && response.status === 401) {
        setCloudUnlocked(false);
        setItems([]);
        setStatus("Acervo protegido. Desbloqueie em Configurações.");
        return;
      }
      if (!response.headers.get("content-type")?.includes("application/json")) return;
      const result = await response.json();
      if (!response.ok) {
        setStatus(result.error || "Acervo indisponível.");
        return;
      }
      if (cloudDriveEnabled) setCloudUnlocked(true);
      setItems(result.items.map((item: Item) => ({ ...item, image: apiUrl(item.image) })));
      setStatus(result.items.length + " vídeos dos seus acervos" + (result.warning ? " · " + result.warning : ""));
    } catch {
      if (force && !signal?.aborted) setStatus("Acervo indisponível.");
    }
  }, [cloudDriveEnabled]);

  useEffect(() => {
    const controller = new AbortController();
    void refresh(false, controller.signal);
    return () => controller.abort();
  }, [refresh]);
  return { items, status, refresh, cloudDriveEnabled, cloudSetupMissing, cloudSetupIssues, cloudUnlocked, cloudPublicAccess };
}
