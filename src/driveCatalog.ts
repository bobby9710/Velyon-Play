import { useCallback, useEffect, useState } from "react";
import type { Item } from "./catalog";

const localDrive = location.protocol === "http:" && location.hostname === "127.0.0.1";

export function useDriveCatalog() {
  const [items, setItems] = useState<Item[]>([]);
  const [status, setStatus] = useState<string>();
  const refresh = useCallback(async (force = false, signal?: AbortSignal) => {
    if (!localDrive) return;
    try {
      const response = await fetch("/api/drive/catalog" + (force ? "?refresh=1" : ""), { signal, cache: "no-store" });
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
