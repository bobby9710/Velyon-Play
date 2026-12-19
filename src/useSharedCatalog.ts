import { useCallback, useEffect, useRef, useState } from "react";
import type {CatalogKind} from "./catalogProtocol";
import type { SharedCatalog } from "./sharedCatalog";
import { invalidateCatalogCache, loadSharedCatalog } from "./catalogClient";
import { recordCatalogHealth } from "./catalogHealth";

export function useSharedCatalog(privateDriveUnlocked: boolean, kids: boolean, kind?:CatalogKind, searchWanted=false) {
  const [supportsScopes,setSupportsScopes]=useState(false);
  const [supportsSearch,setSupportsSearch]=useState(false);
  const deferred=supportsSearch&&searchWanted;
  const effectiveKind=supportsScopes?kind:undefined;
  const [loading, setLoading] = useState(true);
  const [catalog, setCatalog] = useState<SharedCatalog | null>(null);
  const [preview, setPreview] = useState<SharedCatalog | null>(null);
  const [failed, setFailed] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const retryPending = useRef(false);
  const retry = useCallback(() => {
    if (retryPending.current) return;
    retryPending.current = true;
    setFailed(false);
    setLoading(true);
    setRetryCount(value => value + 1);
  }, []);
  const generation = useRef(0);
  const previousScope=useRef<{kind?:CatalogKind;privateDriveUnlocked:boolean;kids:boolean;deferred:boolean}|null>(null);
  const update = useCallback((next: SharedCatalog) => {
    generation.current++;
    invalidateCatalogCache();
    setPreview(null);
    setLoading(false);
    setFailed(false);
    setCatalog(previous => previous && previous.revision > next.revision ? previous : next);
  }, []);

  useEffect(() => {
    retryPending.current = false;
    const controller = new AbortController();
    const epoch=++generation.current;
    const active=()=>!controller.signal.aborted&&epoch===generation.current;
    setLoading(true);
    setFailed(false);
    setPreview(null);
    const previous=previousScope.current;
    previousScope.current={kind:effectiveKind,privateDriveUnlocked,kids,deferred};
    if(deferred){setCatalog(null);setLoading(false);return ()=>controller.abort();}
    // Reuse a full snapshot only as the complete subset of a newly selected
    // category. Never display a partial category as full, or retain privileges.
    setCatalog(current=>current&&previous&&!previous.kind&&effectiveKind&&
      previous.privateDriveUnlocked===privateDriveUnlocked&&previous.kids===kids?
      {...current,items:current.items.filter(i=>effectiveKind==="episodic"?
        i.kind==="Série"||i.kind==="Anime":i.kind===effectiveKind)}:null);
    async function load() {
      const started = performance.now();
      try {
        const {catalog}=await loadSharedCatalog({
          kind:effectiveKind,signal:controller.signal,onCapabilities:(supported,search)=>{if(active()){setSupportsScopes(supported);setSupportsSearch(search)}},cachePublic:!kids&&!privateDriveUnlocked,
          onPreview: kids||privateDriveUnlocked||effectiveKind?undefined:next=>{if(active())setPreview(next)},
        });
        if(active()){recordCatalogHealth("success",performance.now()-started);setCatalog(catalog);}
      } catch {if(active()){recordCatalogHealth("failure",performance.now()-started);setFailed(true);setCatalog(null)}}
      finally {if(active()){setPreview(null);setLoading(false)}}
    }
    void load();
    return () => controller.abort();
  }, [privateDriveUnlocked,kids,effectiveKind,deferred,retryCount]);

  const scope=previousScope.current;
  const matches=scope&&scope.kind===effectiveKind&&scope.kids===kids&&scope.privateDriveUnlocked===privateDriveUnlocked&&scope.deferred===deferred;
  useEffect(() => {
    if (!matches || !failed || deferred) return;
    // Reconnect only after a failed read; never retry writes or loop on errors.
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [matches, failed, deferred, retry]);
  return {retry,catalog:matches?catalog:null,preview:matches?preview:null,loading:loading||!matches,failed:!!matches&&failed,update,supportsSearch,deferred};
}
