import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

export default function BrowseShelf({ title, live, onBrowse, children }: {
  title: string;
  live?: boolean;
  onBrowse?: () => void;
  children: ReactNode;
}) {
  const body = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });

  useEffect(() => {
    const row = body.current?.querySelector<HTMLElement>(".media-grid");
    if (!row) return;
    const inspect = () => {
      const start = row.scrollLeft < 2;
      const end = row.scrollWidth - row.clientWidth - row.scrollLeft < 2;
      setEdges(previous => previous.start === start && previous.end === end ? previous : { start, end });
    };
    inspect();
    row.addEventListener("scroll", inspect, { passive: true });
    window.addEventListener("resize", inspect);
    return () => {
      row.removeEventListener("scroll", inspect);
      window.removeEventListener("resize", inspect);
    };
  }, [children]);

  function step(direction: number) {
    const row = body.current?.querySelector<HTMLElement>(".media-grid");
    if (!row) return;
    const count = Math.max(1, Math.floor(row.clientWidth / (row.firstElementChild?.clientWidth || row.clientWidth)));
    const start = Array.from(row.children).findIndex(card => card.getBoundingClientRect().left >= row.getBoundingClientRect().left - 2);
    const target = row.children[Math.max(0, Math.min(row.children.length - 1, start + count * direction))] as HTMLElement | undefined;
    if (!target) return;
    const left = target.getBoundingClientRect().left - row.getBoundingClientRect().left + row.scrollLeft - 5;
    try {
      row.scrollTo({ left, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    } catch { row.scrollLeft = left; }
  }

  return <section className="browse-shelf" aria-label={title}>
    <div className="section-head">
      <h2>{live && <span className="live-dot" aria-hidden="true"/>}{title}</h2>
      <div className="shelf-actions">
        {onBrowse && <button data-focusable className="shelf-all" aria-label={"Ver todos em " + title}
          onClick={onBrowse}>Ver todos <ChevronRight size={16}/></button>}
        {!(edges.start && edges.end) && <div className="shelf-arrows">
          <button data-focusable className="icon-button" aria-label={"Voltar em " + title} aria-disabled={edges.start}
            onClick={() => { if (!edges.start) step(-1); }}><ChevronLeft size={17}/></button>
          <button data-focusable className="icon-button" aria-label={"Avançar em " + title} aria-disabled={edges.end}
            onClick={() => { if (!edges.end) step(1); }}><ChevronRight size={17}/></button>
        </div>}
      </div>
    </div>
    <div className="shelf-body" ref={body}>{children}</div>
  </section>;
}
