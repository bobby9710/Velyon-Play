import {useEffect,useState} from "react";
import {CheckCircle2,RefreshCw,Search,ImageIcon,AlertCircle,KeyRound} from "lucide-react";
import {apiFetch} from "./apiBase";
import {metadataLinks,type MetadataMatch,type MetadataProvider} from "./metadataSources";
import "./metadata.css";
type Status={provider:MetadataProvider;variable?:string;state:"configured"|"missing"|"online"|"error";message?:string};
type Details=MetadataMatch&{image?:string;description?:string;backdrop?:string;genre?:string;duration?:number;metadataSources?:MetadataProvider[];artwork?:{image?:string;backdrop?:string;logo?:string}};
const descriptions:Record<MetadataProvider,string>={TMDB:"Fonte principal · filmes e séries em PT-BR",TheTVDB:"Filmes, séries e temporadas",TVmaze:"Séries e episódios · sem chave",OMDb:"Informações complementares · uso não comercial","Fanart.tv":"Capas, banners e logotipos"};
export default function MetadataPanel({adminKey}:{adminKey:string}){
  const [providers,setProviders]=useState<Status[]>([]);
  const [checking,setChecking]=useState(false);
  const [type,setType]=useState("movie");
  const [title,setTitle]=useState("");
  const [matches,setMatches]=useState<MetadataMatch[]>([]);
  const [detail,setDetail]=useState<Details>();
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  async function request(params:Record<string,string>){
    const res=await apiFetch("/api/catalog-tmdb?"+new URLSearchParams(params),{headers:{Authorization:"Bearer "+adminKey}});
    const data=await res.json().catch(()=>null);
    if(!res.ok||!data)throw Error(data?.error||"Não foi possível consultar os serviços.");
    return data;
  }
  async function health(probe=false){
    setChecking(true);setNotice("");
    try{setProviders((await request({status:"1",...(probe?{probe:"1"}:{})})).providers)}catch(e){setNotice((e as Error).message)}finally{setChecking(false)}
  }
  useEffect(()=>{void health()},[adminKey]);
  async function search(){
    setBusy(true);setNotice("");setMatches([]);setDetail(undefined);
    try{const r=await request({type,title:title.trim()});setMatches(r.matches||[]);if(!r.matches?.length)setNotice("Nenhum resultado. Experimente o título original da obra.")}
    catch(e){setNotice((e as Error).message)}finally{setBusy(false)}
  }
  async function inspect(match:MetadataMatch){
    setBusy(true);setNotice("");setDetail(undefined);
    try{setDetail(await request({type,id:String(match.id),provider:match.provider||"TMDB",artwork:"1"}))}
    catch(e){setNotice((e as Error).message)}finally{setBusy(false)}
  }
  const statusLabel:Record<Status["state"],string>={configured:"Configurado",missing:"Chave ausente",online:"Conectado",error:"Falha na consulta"};
  return <div className="meta-panel">
    <div className="meta-heading"><div><h2>APIs de metadados</h2><p>Fontes de identificação, capas e informações do catálogo.</p></div><button type="button" data-focusable disabled={checking} onClick={()=>void health(true)}><RefreshCw size={17} className={checking?"meta-spin":""}/> {checking?"Verificando…":"Testar conexões"}</button></div>
    <div className="meta-providers">
      {providers.map(p=><article key={p.provider} className="meta-card">
        <div className="meta-row"><a href={metadataLinks[p.provider]} target="_blank" rel="noreferrer">{p.provider}</a><span className={"meta-state "+p.state}>{p.state==="online"?<CheckCircle2 size={15}/>:p.state==="missing"?<KeyRound size={15}/>:p.state==="error"?<AlertCircle size={15}/>:null}{statusLabel[p.state]}</span></div>
        <p>{descriptions[p.provider]}</p>{p.variable&&<code>{p.variable}</code>}{p.message&&<p className="meta-error">{p.message}</p>}
      </article>)}
    </div>
    <section className="meta-card meta-search">
      <h3>Testar identificação</h3>
      <form onSubmit={e=>{e.preventDefault();void search()}}>
        <label>Tipo<select value={type} disabled={busy} onChange={e=>{setType(e.target.value);setMatches([]);setDetail(undefined)}}><option value="movie">Filme ou curta</option><option value="tv">Série, anime ou dorama</option></select></label>
        <label>Título<input value={title} maxLength={250} required placeholder="Ex. Solo Leveling" onChange={e=>setTitle(e.target.value)}/></label>
        <button data-focusable disabled={busy||title.trim().length<2}><Search size={17}/>{busy?"Consultando…":"Buscar"}</button>
      </form>
      <p role="status">{notice}</p>
      {matches.length>0&&<div className="meta-results">{matches.map(m=><button type="button" data-focusable disabled={busy} key={(m.provider||"TMDB")+m.id} onClick={()=>void inspect(m)}><span>{m.title}{m.year?" · "+m.year:""}</span><small>{m.provider||"TMDB"}</small></button>)}</div>}
      {detail&&<div className="meta-detail"><div className="meta-poster">{detail.image?<img src={detail.image} alt={"Capa de "+detail.title}/>:<ImageIcon size={42}/>}</div><div><h3>{detail.title}</h3><p>{[detail.year,detail.genre,detail.duration&&detail.duration+" min"].filter(Boolean).join(" · ")}</p><p>{detail.description||"Sinopse não disponível."}</p><p>Dados: {detail.metadataSources?.join(", ")||detail.provider}</p></div>
        {(detail.artwork?.image||detail.artwork?.backdrop||detail.artwork?.logo||detail.backdrop)&&<div className="meta-art-grid">{[["Capa alternativa",detail.artwork?.image],["Banner",detail.artwork?.backdrop||detail.backdrop],["Logotipo",detail.artwork?.logo]].filter(([,url])=>url).map(([label,url])=><figure key={label}><img src={url} alt={label}/><figcaption>{label}</figcaption></figure>)}</div>}
      </div>}
      <p className="meta-note">O teste não altera o catálogo. As credenciais são configuradas exclusivamente na Vercel.</p>
    </section>
  </div>
}
