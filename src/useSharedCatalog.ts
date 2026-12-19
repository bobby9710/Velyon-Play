import { useCallback, useEffect, useRef, useState } from "react";
import type { SharedCatalog } from "./sharedCatalog";
import { invalidateCatalogCache, loadSharedCatalog } from "./catalogClient";

export function useSharedCatalog(privateDriveUnlocked: boolean, kids: boolean) {
  const [loading, setLoading] = useState(true);
  const [catalog, setCatalog] = useState<SharedCatalog | null>(null);
  const [preview, setPreview] = useState<SharedCatalog | null>(null);
  const [failed, setFailed] = useState(false);
  const generation = useRef(0);
  const update = useCallback((next: SharedCatalog) => {
    generation.current++;
    invalidateCatalogCache();
    setPreview(null);
    setLoading(false);
    setFailed(false);
    setCatalog(previous => previous && previous.revision > next.revision ? previous : next);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const epoch=++generation.current;
    const active=()=>!controller.signal.aborted&&epoch===generation.current;
    setLoading(true);
    setFailed(false);
    setPreview(null);
    // Do not retain a previous privilege scope or Kids approval snapshot.
    setCatalog(null);
    async function load() {
      try {
        const {catalog}=await loadSharedCatalog({
          signal:controller.signal,cachePublic:!kids&&!privateDriveUnlocked,
          onPreview: kids||privateDriveUnlocked?undefined:next=>{if(active())setPreview(next)},
        });
        if(active())setCatalog(catalog);
      } catch {if(active())setFailed(true)}
      finally {if(active()){setPreview(null);setLoading(false)}}
    }
    void load();
    return () => controller.abort();
  }, [privateDriveUnlocked,kids]);

  return { catalog, preview, loading, failed, update };
}
