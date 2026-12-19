import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Item } from "./catalog";
import { catalogTitle } from "./vodCatalog";
import type { buildHome } from "./homeShelves";
import {useNativeThumbnail} from "./useNativeThumbnail";
import {useArtworkVisibility} from "./useArtworkVisibility";
import {constrainedDevice} from "./performanceMode";
import { adaptiveArtwork,posterSources, catalogArtworkSources } from "./posterArtwork";
import BrowseShelf from "./BrowseShelf";

const fallback = import.meta.env.BASE_URL + "favicon.svg";

export function LoadingPosters() {
  return <div className="poster-loading" role="status" aria-label="Carregando catálogo">
    {Array.from({length: 10}, (_, i) => <span key={i}/>)}
  </div>;
}

function DeferredRow({ children, live }: { children: ReactNode; live: boolean }) {
  const placeholder = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(() => !("IntersectionObserver" in window));
  useEffect(() => {
    if (!placeholder.current || ready) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setReady(true);
        observer.disconnect();
      }
    }, { rootMargin: "360px 0px" });
    observer.observe(placeholder.current);
    return () => observer.disconnect();
  }, [ready]);
  return ready ? children : <div aria-hidden="true" ref={placeholder} className={live ? "pending-live" : "pending-posters"}/>;
}

function PosterArt({item}: {item: Item}) {
  const sources = adaptiveArtwork([...new Set([...posterSources(item.seriesId || item.youtubeId || "", item.image, fallback).filter(src=>src!==fallback), ...catalogArtworkSources(item,fallback)])],constrainedDevice());
  const [index, setIndex] = useState(0);
  const [ratio, setRatio] = useState(0);
  const candidate = sources[index] || fallback;
  const {src,tryDirect}=useNativeThumbnail(candidate);
  function next() {
    if (candidate === fallback || tryDirect()) return;
    setRatio(0);
    setIndex(index + 1);
  }
  return <span className={ratio >= 1 ? "poster-art wide" : "poster-art"}>
    {ratio > 0 && Math.abs(ratio - 2/3) > .015 && src && src !== fallback &&
      <span className="poster-fill" style={{backgroundImage: "url(" + JSON.stringify(src) + ")"}}/>}
    <img loading="lazy" decoding="async" alt="" src={src} onError={next}
      onLoad={({currentTarget: image}) => {
        if (image.naturalWidth === 120 && image.naturalHeight === 90 && /ytimg\.com|img\.youtube\.com/.test(candidate)) next();
        else setRatio(image.naturalWidth / image.naturalHeight);
      }}/>
  </span>;
}

function WindowedPosterArt({item}:{item:Item}){
  const {ref,visible}=useArtworkVisibility<HTMLSpanElement>();
  return <span ref={ref} className="poster-art">{visible&&<PosterArt item={item}/>}</span>;
}

function Posters({title, items, open, browse}: {
  title: string; items: Item[]; open: (item: Item) => void; browse?: () => void;
}) {
  const rail = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });
  useEffect(() => {
    const row = rail.current!;
    const inspect = () => {
      const start = row.scrollLeft <= 2;
      const end = row.scrollLeft + row.clientWidth >= row.scrollWidth - 2;
      setEdges(prev => prev.start === start && prev.end === end ? prev : { start, end });
    };
    inspect();
    row.addEventListener("scroll", inspect, { passive: true });
    window.addEventListener("resize", inspect);
    return () => {
      row.removeEventListener("scroll", inspect);
      window.removeEventListener("resize", inspect);
    };
  }, [items]);
  function step(direction: number) {
    const row = rail.current!;
    row.scrollBy({left: direction * row.clientWidth * .8, behavior:
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"});
  }
  return <section className="poster-shelf" aria-label={title}>
    <div className="section-head">
      <h2>{title}</h2>
      {browse && <button data-focusable className="shelf-all" aria-label={"Ver todos em " + title} onClick={browse}>
        Ver todos <ChevronRight size={16}/>
      </button>}
    </div>
    <div className="poster-wrap">
      <button className="poster-arrow previous" disabled={edges.start} aria-label={"Voltar em " + title}
        onClick={() => step(-1)}><ChevronLeft size={30}/></button>
      <div className="poster-track" ref={rail}>
        {items.map(item => <button data-focusable className="home-poster" key={item.id} title={catalogTitle(item)} onClick={() => open(item)}>
          <WindowedPosterArt key={item.image+":"+item.youtubeId} item={item}/>
          <span className="media-title">{catalogTitle(item)}</span>
        </button>)}
      </div>
      <button className="poster-arrow next" disabled={edges.end} aria-label={"Avançar em " + title}
        onClick={() => step(1)}><ChevronRight size={30}/></button>
    </div>
  </section>;
}

function LiveRow({ title, items, cards, browse }: {
  title: string; items: Item[]; cards: (items: Item[]) => ReactNode; browse?: () => void;
}) {
  return <BrowseShelf title={title} live onBrowse={browse}>{cards(items)}</BrowseShelf>;
}

export default function HomeRows({ collections, open, navigate, cards }: {
  collections: ReturnType<typeof buildHome>;
  open: (item: Item) => void;
  navigate: (page: string) => void;
  cards: (items: Item[]) => ReactNode;
}) {
  const { recommended, saved, shelves,trending,discoveries } = collections;
  return <>
    {recommended.length >= 3 && <Posters title="Recomendados para você" items={recommended} open={open}/>}
    {saved.length > 0 && <BrowseShelf title="Minha lista" onBrowse={() => navigate("Favoritos")}>{cards(saved)}</BrowseShelf>}
    {shelves.map(({id, title, page, items}, index) => {
      const live = id === "rs" || id === "tv";
      const browse = page ? () => navigate(page) : undefined;
      const row = live ? <LiveRow key={id} title={title} items={items} cards={cards} browse={browse}/> :
        <Posters key={id} title={title} items={items} open={open} browse={browse}/>;
      return index === 0 ? row : <DeferredRow key={id} live={live}>{row}</DeferredRow>;
    })}
    {trending.length>=3&&<DeferredRow live={false}><Posters title="Em alta no seu perfil" items={trending} open={open}/></DeferredRow>}
    {discoveries.length>=3&&<DeferredRow live={false}><Posters title="Novas descobertas" items={discoveries} open={open}/></DeferredRow>}
  </>;
}
