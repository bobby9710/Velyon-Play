import { useCallback, useEffect, useState } from "react";
import { parseSharedCatalog, sharedCatalogUrl, type SharedCatalog } from "./sharedCatalog";
import { apiFetch } from "./apiBase";

export function useSharedCatalog(privateDriveUnlocked: boolean) {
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
    void load();
    return () => controller.abort();
  }, [update, privateDriveUnlocked]);

  return { catalog, update };
}
