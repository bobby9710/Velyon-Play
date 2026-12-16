import { useCallback, useEffect, useState } from "react";
import { parseSharedCatalog, sharedCatalogUrl, type SharedCatalog } from "./sharedCatalog";
import { apiFetch } from "./apiBase";

export function useSharedCatalog(privateDriveUnlocked: boolean) {
  const [loading, setLoading] = useState(true);
  const [catalog, setCatalog] = useState<SharedCatalog | null>(null);
  const update = useCallback((next: SharedCatalog) => {
    setCatalog(previous => previous && previous.revision > next.revision ? previous : next);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await apiFetch(sharedCatalogUrl, { signal: controller.signal });
        if (response.ok) update(parseSharedCatalog(await response.json()));
      } catch {}
    }
    const timeout = window.setTimeout(() => setLoading(false), 9000);
    void load().finally(() => {
      window.clearTimeout(timeout);
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => { window.clearTimeout(timeout); controller.abort(); };
  }, [update, privateDriveUnlocked]);

  return { catalog, loading, update };
}
