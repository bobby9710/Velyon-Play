import { PictureInPicture2 } from "lucide-react";
import { useEffect, useState, type RefObject } from "react";

export function toggleVideoScreen(root: HTMLElement | null) {
  if (document.fullscreenElement) {
    void document.exitFullscreen().catch(() => {});
  } else if (root?.requestFullscreen) {
    void root.requestFullscreen().catch(() => {});
  }
}

export default function VideoTools({ video }: { video: RefObject<HTMLVideoElement | null> }) {
  const [rate, setRate] = useState(1);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    function syncRate() { setRate(element!.playbackRate); }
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
      if (video.current) video.current.playbackRate = Number(event.target.value);
    }}>
      {[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map(n => <option key={n} value={n}>{n}×</option>)}
    </select>
    {document.pictureInPictureEnabled && <button data-focusable aria-label="Janela flutuante"
      title="Janela flutuante" onClick={() => void floating()}><PictureInPicture2 size={20}/></button>}
    {message && <span role="status" className="player-status">{message}</span>}
  </>;
}
