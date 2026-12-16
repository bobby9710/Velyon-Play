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
    const first=el.querySelector<HTMLElement>('.vm-card');
    if (!first) return;
    const style=getComputedStyle(el);
    const step=first.getBoundingClientRect().width + parseFloat(style.columnGap);
    const columns=Number(style.getPropertyValue('--columns'));
    const index=Math.round(el.scrollLeft / step);
    el.scrollTo({left:(index + dir * columns) * step,
      behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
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
