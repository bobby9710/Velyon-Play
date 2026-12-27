import { PictureInPicture2 } from "lucide-react";
import { useEffect, useRef, useState, type RefObject } from "react";
import { activeProfile, profileKey } from "./profiles";
import { playbackRate, playbackRates } from "./experience";

export function toggleVideoScreen(root: HTMLElement | null) {
  if (document.fullscreenElement) {
    void document.exitFullscreen().catch(() => {});
  } else if (root && document.documentElement.requestFullscreen) {
    void document.documentElement.requestFullscreen().catch(() => {});
  }
}

export default function VideoTools({ video, persist = true }: { video: RefObject<HTMLVideoElement | null>; persist?: boolean }) {
  const key = persist && !activeProfile().kids ? profileKey("velyon-experience-rate") : null;
  const [rate, setRate] = useState(() => {
    try { return key ? playbackRate(localStorage.getItem(key)) : 1; } catch { return 1; }
  });
  const selected = useRef(rate);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    function syncRate() { setRate(element!.playbackRate); }
    function applyRate() {
      try { element!.playbackRate = selected.current; }
      catch { setRate(element!.playbackRate); }
    }
    applyRate();
    element.addEventListener("loadedmetadata", applyRate);
    function shortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey ||
          (event.target instanceof HTMLElement && (event.target.isContentEditable ||
           event.target.matches("input, textarea, select")))) return;
      const media = video.current;
      if (!media) return;
      switch (event.key.toLowerCase()) {
        case "k":
          if (event.repeat) return;
          if (media.paused) void media.play().catch(() => setMessage("Use o botão de reprodução."));
          else media.pause();
          break;
        case "j":
        case "l":
          if (!Number.isFinite(media.duration)) return;
          media.currentTime = Math.max(0, Math.min(media.duration, media.currentTime +
            (event.key.toLowerCase() === "j" ? -10 : 10)));
          break;
        case "m":
          if (!event.repeat) media.muted = !media.muted;
          break;
        case "f":
          if (!event.repeat) toggleVideoScreen(media.closest(".player-overlay"));
          break;
        default: return;
      }
      event.preventDefault();
    }
    element.addEventListener("ratechange", syncRate);
    window.addEventListener("keydown", shortcut);
    return () => {
      element.removeEventListener("ratechange", syncRate);
      element.removeEventListener("loadedmetadata", applyRate);
      window.removeEventListener("keydown", shortcut);
    };
  }, [video]);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), 3000);
    return () => clearTimeout(timer);
  }, [message]);

  async function floating() {
    const element = video.current;
    if (!element) return;
    try {
      if (document.pictureInPictureElement === element) await document.exitPictureInPicture();
      else await element.requestPictureInPicture();
    } catch { setMessage("Janela flutuante indisponível."); }
  }

  return <>
    <select data-focusable aria-label="Velocidade" value={rate} onChange={event => {
      if (!video.current) return;
      const next = playbackRate(event.target.value);
      try {
        video.current.playbackRate = next;
        selected.current = next;
        setRate(next);
        if (key) localStorage.setItem(key, String(next));
      } catch { setMessage("Não foi possível salvar a velocidade."); }
    }}>
      {playbackRates.map(n => <option key={n} value={n}>{n}×</option>)}
    </select>
    {document.pictureInPictureEnabled && <button data-focusable aria-label="Janela flutuante"
      title="Janela flutuante" onClick={() => void floating()}><PictureInPicture2 size={20}/></button>}
    {message && <span role="status" className="player-status">{message}</span>}
  </>;
}
