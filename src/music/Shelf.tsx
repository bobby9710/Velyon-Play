import { useRef, type ReactNode } from 'react';

interface Props {
  title: string;
  children: ReactNode;
}

/** Prateleira horizontal com scroll-snap e setas. */
export function Shelf({ title, children }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  const scroll = (dir: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.85, behavior: 'smooth' });
  };

  return (
    <section className="vm-shelf" aria-label={title}>
      <header className="vm-shelf__head">
        <h2 className="vm-section-title">{title}</h2>
        <div className="vm-shelf__arrows">
          <button data-focusable className="vm-icon-btn" onClick={() => scroll(-1)} aria-label="Anterior">‹</button>
          <button data-focusable className="vm-icon-btn" onClick={() => scroll(1)} aria-label="Próximo">›</button>
        </div>
      </header>
      <div className="vm-shelf__track" ref={ref}>{children}</div>
    </section>
  );
}
