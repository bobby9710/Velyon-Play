import { useEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";

export default function NextEpisodePrompt({ title, onNext, onCancel, autoAdvance = true, running = true }: {
  title: string; onNext: () => void; onCancel: () => void; autoAdvance?: boolean; running?: boolean;
}) {
  const [seconds, setSeconds] = useState(5);
  const finished = useRef(false);
  const latestNext = useRef(onNext);
  latestNext.current = onNext;
  function advance() {
    if (finished.current) return;
    finished.current = true;
    latestNext.current();
  }
  useEffect(() => {
    if (!autoAdvance || !running) return;
    if (seconds === 0) { advance(); return; }
    const timer = window.setTimeout(() => setSeconds(s => Math.max(0,s-1)), 1000);
    return () => window.clearTimeout(timer);
  }, [seconds, autoAdvance, running]);
  return <section className="next-episode-prompt" aria-label="Próximo episódio">
    <strong>{title}</strong>
    {autoAdvance&&<><p aria-live="polite">Próximo episódio em {seconds} s</p><progress max={5} value={5-seconds} aria-label="Tempo até o próximo episódio"/></>}
    <button data-focusable className="primary" onClick={advance}>Assistir agora <ChevronRight size={18}/></button>
    <button data-focusable className="secondary" onClick={() => { finished.current = true; onCancel(); }}>Cancelar</button>
  </section>;
}
