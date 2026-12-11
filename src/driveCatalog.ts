import { useCallback, useEffect, useState } from "react";
import type { Item } from "./catalog";

export const cloudDriveEnabled = import.meta.env.VITE_CLOUD_DRIVE === "1";

const localDrive = location.protocol === "http:" && location.hostname === "127.0.0.1";

export function useDriveCatalog() {
  const [items, setItems] = useState<Item[]>([]);
  const [status, setStatus] = useState<string>();
  const refresh = useCallback(async (force = false, signal?: AbortSignal) => {
    if (!localDrive && !cloudDriveEnabled) return;
    try {
      const endpoint = cloudDriveEnabled ? "/api/acervo" : "/api/drive/catalog";
      const response = await fetch(endpoint + (force ? "?refresh=1" : ""), { signal, cache: "no-store" });
      if (cloudDriveEnabled && response.status === 401) {
        setStatus("Acervo protegido. Desbloqueie em Configurações.");
        return;
      }
      if (!response.headers.get("content-type")?.includes("application/json")) return;
      const result = await response.json();
      if (!response.ok) {
        setStatus(result.error || "Acervo indisponível.");
        return;
      }
      setItems(result.items);
      setStatus(result.items.length + " vídeos dos seus acervos" + (result.warning ? " · " + result.warning : ""));
    } catch {
      if (force && !signal?.aborted) setStatus("Acervo indisponível.");
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void refresh(false, controller.signal);
    return () => controller.abort();
  }, [refresh]);
  return { items, status, refresh };
}
