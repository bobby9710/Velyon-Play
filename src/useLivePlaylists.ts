import { useCallback, useEffect, useRef, useState } from "react";
import { cachedIPTV, fetchIPTV, IPTV_PLAYLISTS } from "./iptv";

export function useLivePlaylists(enabled = true) {
  const [lists, setLists] = useState(() => IPTV_PLAYLISTS.map(cachedIPTV));
  const [states, setStates] = useState<string[]>(IPTV_PLAYLISTS.map(() => "Aguardando atualização"));
  const current = useRef<{ controller: AbortController; done: Promise<void> } | undefined>(undefined);
  const refresh = useCallback(() => {
    if (current.current) return current.current.done;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    const done = Promise.all(IPTV_PLAYLISTS.map(async (playlist, index) => {
      try {
        const list = await fetchIPTV(playlist, controller.signal);
        if (current.current?.controller !== controller) return;
        setLists(previous => previous.map((old, key) => key === index ? list : old));
        setStates(previous => previous.map((old, key) =>
          key === index ? list.length + " canais HTTPS" : old));
      } catch {
        if (current.current?.controller === controller) {
          setStates(previous => previous.map((old, key) => key === index ? "Atualização indisponível" : old));
        }
      }
    })).then(() => {}).finally(() => {
      clearTimeout(timeout);
      if (current.current?.controller === controller) current.current = undefined;
    });
    current.current = { controller, done };
    return done;
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void refresh();
    const timer = setInterval(() => void refresh(), 15 * 60 * 1000);
    return () => {
      clearInterval(timer);
      const active = current.current;
      current.current = undefined;
      active?.controller.abort();
    };
  }, [refresh, enabled]);

  return {
    lists,
    refresh,
    status: IPTV_PLAYLISTS.map((playlist, index) =>
      playlist.label + " · " + states[index]).join(" | "),
  };
}
