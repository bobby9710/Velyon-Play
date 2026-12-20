import {useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {Clapperboard,Home,Music,Play,RefreshCw,Sparkles,Tv} from "lucide-react";
import type {Item,KidsCategory} from "./catalog";
import CatalogArtwork from "./CatalogArtwork";
import {kidsCategoryLabels,kidsCategoryOf,recommendKidsVideos} from "./kidsCatalog";
import {rankKidsDiscovery,uniqueWorks} from "./discovery";
import {profileKey} from "./profiles";
import "./kidsBrowse.css";

const tabs = [
  {label:"Início",icon:Home},{label:"Vídeos",icon:Play},{label:"Musicais",icon:Music},
  {label:"Desenhos",icon:Sparkles},{label:"Filmes",icon:Clapperboard},{label:"TV ao Vivo",icon:Tv},
];
export function KidsCategoryNav({page,navigate,youtube}:{page:string;navigate:(page:string)=>void;youtube:boolean}){
  return <nav className="kids-category-nav" aria-label="Categorias do Kids">
    {tabs.filter(tab=>youtube||tab.label!=="TV ao Vivo").map(({label,icon:Icon})=><button key={label} data-focusable aria-current={page===label?"page":undefined} onClick={()=>navigate(label)}><Icon size={17}/>{label}</button>)}
  </nav>;
}

const homeLimit=4, pageSize=24;
type Props={page:string;items:Item[];age:number;profileId:string;loading:boolean;youtube:boolean;navigate:(page:string)=>void;cards:(items:Item[])=>ReactNode;play:(item:Item)=>void};
export default function KidsBrowse({page,items,age,profileId,loading,youtube,navigate,cards,play}:Props){
  const categories=useMemo(()=>{
    const grouped:Record<KidsCategory,Item[]>={videos:[],music:[],cartoons:[],movies:[]};
    for(const item of items)grouped[kidsCategoryOf(item)].push(item);
    return grouped;
  },[items]);
  const [refresh,setRefresh]=useState(0);
  const [limit,setLimit]=useState(pageSize);
  const [feed,setFeed]=useState<Item[]>([]);
  const previous=useRef<{key:string;id:string}|null>(null);
  const storageKey=profileKey("velyon-kids-video-lead",profileId);
  useEffect(()=>{
    setLimit(pageSize);
  },[page,profileId,refresh]);
  const videoSignature=useMemo(()=>JSON.stringify(categories.videos.map(item=>[item.id,item.youtubeId,item.seriesId])),[categories.videos]);
  useEffect(()=>{
    if(page!=="Início"&&page!=="Vídeos")return;
    if(!categories.videos.length){setFeed([]);return;}
    let last=previous.current?.key===storageKey?previous.current.id:undefined;
    try{last=sessionStorage.getItem(storageKey)||last;}catch{}
    const next=recommendKidsVideos(categories.videos,last,Math.random,age);
    setFeed(next);
    if(next[0]){
      previous.current={key:storageKey,id:next[0].id};
      try{sessionStorage.setItem(storageKey,next[0].id)}catch{}
    }
  },[videoSignature,page,storageKey,refresh,age]);
  // Approval changes take effect immediately, even before the feed effect runs.
  const allowed=useMemo(()=>new Map(categories.videos.map(item=>[item.id,item])),[categories.videos]);
  const visibleFeed=feed.flatMap(item=>allowed.get(item.id)||[]);
  const works=useMemo(()=>({
    music:rankKidsDiscovery(uniqueWorks(categories.music),age),
    cartoons:rankKidsDiscovery(uniqueWorks(categories.cartoons),age),
    movies:rankKidsDiscovery(uniqueWorks(categories.movies),age),
  }),[categories,age]);
  function videos(data:Item[]){
    return <div className="kids-video-grid">{data.map(item=><button data-focusable className="kids-video-card" key={item.id} onClick={()=>play(item)}>
      <span className="kids-video-art"><CatalogArtwork item={item.youtubeId?{...item,image:"https://i.ytimg.com/vi/"+item.youtubeId+"/mqdefault.jpg",fallbackImage:item.image}:item} alt="" loading="lazy"/>
        {item.durationMinutes&&<span className="kids-video-duration">{Math.round(item.durationMinutes)} min</span>}
      </span>
      <span className="kids-video-copy"><strong>{item.title}{item.title===item.seriesTitle&&item.episode?" · Episódio "+item.episode:""}</strong>{item.seriesTitle&&item.seriesTitle!==item.title&&<small>{item.seriesTitle}</small>}</span>
    </button>)}</div>;
  }
  const empty=<p className="empty" role="status">{loading?"Carregando os conteúdos aprovados…":!youtube?"Nenhum conteúdo nesta categoria. Os vídeos do YouTube estão desativados pelo responsável.":"Nenhum conteúdo aprovado nesta categoria."}</p>;
  if(page==="Início")return <div className="kids-sections">
    {visibleFeed.length>0&&<section aria-label="Vídeos recomendados"><div className="kids-section-heading"><h2>Vídeos recomendados</h2><button data-focusable onClick={()=>navigate("Vídeos")}>Ver todos</button></div>{videos(visibleFeed.slice(0,homeLimit))}</section>}
    {(["music","cartoons","movies"] as const).map(category=>works[category].length>0&&<section key={category} aria-label={kidsCategoryLabels[category]}><div className="kids-section-heading"><h2>{kidsCategoryLabels[category]}</h2><button data-focusable onClick={()=>navigate(kidsCategoryLabels[category])}>Ver todos</button></div>{cards(works[category].slice(0,homeLimit))}</section>)}
    {!items.length&&empty}
  </div>;
  const isVideos=page==="Vídeos";
  const data=isVideos?visibleFeed:works[page==="Filmes"?"movies":"cartoons"];
  return <section className="kids-category-section" aria-label={page}>
    <div className="kids-section-heading"><h1>{isVideos?"Vídeos recomendados":page}</h1>{isVideos&&<button data-focusable disabled={data.length<2} onClick={()=>setRefresh(value=>value+1)}><RefreshCw size={16}/> Atualizar vídeos</button>}</div>
    {data.length?(isVideos?videos(data.slice(0,limit)):cards(data.slice(0,limit))):empty}
    {data.length>limit&&<button className="secondary kids-more" data-focusable onClick={()=>setLimit(value=>value+pageSize)}>Carregar mais {isVideos?"vídeos":"títulos"}</button>}
  </section>;
}
