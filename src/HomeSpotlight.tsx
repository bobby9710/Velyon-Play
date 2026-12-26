import { Check, Plus, ChevronLeft, ChevronRight, Info, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Item } from "./catalog";
import type { SpotlightSettings } from "./spotlightSettings";
import SpotlightArt from "./SpotlightArt";

type Props = {
  favorites: string[];
  onFavorite: (item: Item) => void;
  items: Item[];
  suspended: boolean;
  settings: SpotlightSettings;
  onRotation: (enabled: boolean) => void;
  onPlay: (item: Item) => void;
  onDetails: (item: Item) => void;
};

export default function HomeSpotlight({ favorites, onFavorite, items, suspended, settings, onRotation, onPlay, onDetails }: Props) {
  const [active, setActive] = useState(0);
  const [holding, setHolding] = useState(false);
  const [touching, setTouching] = useState(false);
  const [visible, setVisible] = useState(() => !document.hidden);
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const finger = useRef<{ x: number; y: number } | null>(null);
  const swipeAt = useRef(0);
  const index = items.length ? active % items.length : 0;
  const featured = items[index];
  const move = (offset: number) => setActive((index + offset + items.length) % items.length);

  const rotate = settings.mode === "on" || (settings.mode === "system" && !reducedMotion);

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncMotion = () => setReducedMotion(motion.matches);
    const syncVisibility = () => setVisible(!document.hidden);
    if (motion.addEventListener) motion.addEventListener("change", syncMotion);
    else motion.addListener(syncMotion);
    document.addEventListener("visibilitychange", syncVisibility);
    return () => {
      if (motion.removeEventListener) motion.removeEventListener("change", syncMotion);
      else motion.removeListener(syncMotion);
      document.removeEventListener("visibilitychange", syncVisibility);
    };
  }, []);

  useEffect(() => {
    if (!rotate || suspended || holding || touching || !visible || items.length < 2) return;
    const timer = window.setTimeout(() => {
      if (!document.hidden) setActive(current => (current + 1) % items.length);
    }, settings.seconds * 1000);
    return () => window.clearTimeout(timer);
  }, [active, settings.seconds, rotate, suspended, holding, touching, visible, items.length]);

  if (!featured) return null;
  const saved = favorites.includes(featured.id);
  const action = saved ? "Remover da minha lista" : "Adicionar à minha lista";

  return <section className="hero" aria-label="Destaques"
    onTouchStart={event => {
      const point = event.touches[0];
      finger.current = { x: point.clientX, y: point.clientY };
      setTouching(true);
    }}
    onTouchCancel={() => { finger.current = null; setTouching(false); }}
    onTouchEnd={event => {
      const start = finger.current;
      finger.current = null;
      setTouching(false);
      if (!start || items.length < 2) return;
      const point = event.changedTouches[0];
      const dx = point.clientX - start.x;
      const dy = point.clientY - start.y;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3) {
        swipeAt.current = Date.now();
        move(dx > 0 ? -1 : 1);
      }
    }}
    onClickCapture={event => {
      if (Date.now() - swipeAt.current < 400) {
        event.preventDefault();
        event.stopPropagation();
      }
    }}>
    <SpotlightArt key={featured.id + ":" + featured.youtubeId + ":" + featured.image} item={featured}/>
    <div className="hero-content">
      <div className="eyebrow">{featured.kind} em destaque</div>
      <h1>{featured.title}</h1>
      <div className="hero-metadata">
        {[featured.genre, featured.year, featured.durationMinutes && Math.round(featured.durationMinutes) + " min",
          featured.audioLanguages?.includes("pt-BR") && "Dublado PT-BR"].filter(Boolean).map((value, i) =>
          <span key={i}>{value}</span>
        )}
      </div>
      <p>{featured.description}</p>
      <div className="hero-actions" onFocus={event => {
        try { setHolding(event.target.matches(":focus-visible")); }
        catch { setHolding(true); }
      }} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setHolding(false); }}>
        <button data-focusable className="primary" onClick={() => onPlay(featured)}><Play size={19} fill="currentColor"/> Assistir agora</button>
        <button data-focusable className="secondary" onClick={() => onDetails(featured)}><Info size={18}/> Mais informações</button>
        <button data-focusable className="secondary save-hero" title={action} aria-label={action}
          onClick={() => onFavorite(featured)}>{saved ? <Check size={20}/> : <Plus size={20}/>}</button>
      </div>
    </div>
    {items.length > 1 && <div className="spotlight-controls">
      <button data-focusable className="icon-button" aria-label={rotate ? "Pausar destaques" : "Iniciar rotação dos destaques"}
        onClick={() => onRotation(!rotate)}>
        {rotate ? <Pause size={17}/> : <Play size={17}/>}
      </button>
      <button data-focusable className="icon-button" aria-label="Destaque anterior" onClick={() => move(-1)}><ChevronLeft size={18}/></button>
      <div className="dots">{items.map((item, position) =>
        <button key={item.id} data-focusable aria-label={"Destacar " + item.title} aria-pressed={position === index}
          className={position === index ? "on" : ""} onClick={() => setActive(position)}/>
      )}</div>
      <button data-focusable className="icon-button" aria-label="Próximo destaque" onClick={() => move(1)}><ChevronRight size={18}/></button>
    </div>}
  </section>;
}
