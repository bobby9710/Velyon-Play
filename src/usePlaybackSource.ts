import { useRef, useState } from "react";
import type { Item } from "./catalog";
import { sourceFailed, sourcesFor, sourceWorked } from "./sources";

// Selection stays tied to the URL while background catalog refreshes add candidates.
export function usePlaybackSource(item: Item, engine: "web" | "samsung", refresh?: () => Promise<void>, explicitSources?: string[]) {
  const [selected, setSelected] = useState<string | undefined>(() => (explicitSources ?? sourcesFor(item, engine))[0]);
  const [attempt, setAttempt] = useState(0);
  const tried = useRef(new Set<string>());
  const refreshRequested = useRef(false);
  const [refreshing, setRefreshing] = useState(false);
  const candidates = useRef<string[]>([]);
  candidates.current = explicitSources ?? sourcesFor(item, engine);
  const source = selected ?? candidates.current.find(url => !tried.current.has(url));

  function reject(url: string) {
    tried.current.add(url);
    if(!explicitSources)sourceFailed(item.id, engine, url);
    const next = candidates.current.find(candidate => !tried.current.has(candidate));
    setSelected(next);
    if (!next && refresh && !refreshRequested.current) {
      refreshRequested.current = true;
      setRefreshing(true);
      void refresh().catch(() => {}).finally(() => setRefreshing(false));
    }
    return !!next;
  }

  function confirm(url: string) {
    if(!explicitSources)sourceWorked(item.id, engine, url,item.kind==="Canal"&&!item.demo);
  }

  function retry() {
    tried.current.clear();
    refreshRequested.current = false;
    setSelected((explicitSources ?? sourcesFor(item, engine))[0]);
    setAttempt(value => value + 1);
  }

  return { source, attempt, confirm, reject, retry, refreshing };
}
