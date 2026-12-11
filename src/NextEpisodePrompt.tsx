import { useEffect, useRef, useState } from "react";

export default function NextEpisodePrompt({ title, onNext, onCancel }: {
  title: string;
  onNext: () => void;
  onCancel: () => void;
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
    if (seconds === 0) {
      advance();
      return;
    }
    const timer = window.setTimeout(() => setSeconds(seconds - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [seconds]);

  return <section className="next-episode-prompt" aria-label="Próximo episódio">
    <strong>{title}</strong>
    <p>Próximo episódio em {seconds} s</p>
    <button data-focusable className="primary" onClick={advance}>Assistir agora</button>
    <button data-focusable autoFocus className="secondary" onClick={() => {
      finished.current = true;
      onCancel();
    }}>Cancelar</button>
  </section>;
}
