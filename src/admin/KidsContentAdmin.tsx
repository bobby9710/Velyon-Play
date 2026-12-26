import {useMemo,useState} from "react";
import {Check,Plus,Search,ShieldCheck,Trash2} from "lucide-react";
import type {Item,KidsCategory} from "../catalog";
import {eligibleForKids,kidsCategoryOf,kidsCategories,kidsCategoryLabels} from "../kidsCatalog";
import {seriesName} from "../sharedCatalog";

export default function KidsContentAdmin({items,busy,onApproval,onCategory,onImport}:{items:Item[];busy:boolean;onApproval:(ids:string[],approved:boolean)=>Promise<boolean>;onCategory:(ids:string[],category:KidsCategory|undefined)=>Promise<boolean>;onImport:()=>void}){
  const [query,setQuery]=useState(""),[status,setStatus]=useState("approved"),[kind,setKind]=useState("Todos"),[page,setPage]=useState(1);
  const [category,setCategory]=useState<KidsCategory|"">("");
  const [selected,setSelected]=useState<Set<string>>(new Set());
  const eligible=useMemo(()=>items.filter(item=>eligibleForKids(item)&&item.genre!=="Shorts"),[items]);
  const approved=eligible.filter(i=>i.kidsApproved).length;
  const matches=useMemo(()=>eligible.filter(i=>(status==="all"||(status==="approved")===!!i.kidsApproved)&&
    (kind==="Todos"||i.kind===kind||kidsCategoryLabels[kidsCategoryOf(i)]===kind)&&
    seriesName([i.title,i.seriesTitle,i.genre].filter(Boolean).join(" ")).includes(seriesName(query))),[eligible,status,kind,query]);
  const pages=Math.max(1,Math.ceil(matches.length/25)),currentPage=Math.min(page,pages),visible=matches.slice((currentPage-1)*25,currentPage*25);
  const chosen=matches.filter(i=>selected.has(i.id));
  function reset(){setSelected(new Set());setPage(1)}
  async function change(ids:string[],approved:boolean){if(!ids.length)return;if(!approved&&!window.confirm("Retirar do Kids os vídeos selecionados? Eles continuarão no catálogo geral."))return;if(await onApproval(ids,approved))setSelected(new Set())}
  return <section className="adm-kids-content" aria-label="Biblioteca Kids">
    <div className="adm-kids-intro"><div><h3><ShieldCheck size={21}/> Biblioteca Kids</h3><small>{approved} vídeos aprovados · {eligible.length-approved} disponíveis para aprovação</small></div><button data-focusable onClick={onImport}><Plus size={18}/> Adicionar conteúdo</button></div>
    <div className="studio-search">
      <label><Search size={15}/> Buscar conteúdo<input data-focusable type="search" value={query} onChange={e=>{setQuery(e.target.value);reset()}} placeholder="Desenho, filme, série ou musical"/></label>
      <label>Situação<select data-focusable value={status} onChange={e=>{setStatus(e.target.value);reset()}}><option value="approved">Aprovados no Kids</option><option value="pending">Disponíveis para aprovação</option><option value="all">Todos</option></select></label>
      <label>Tipo<select data-focusable value={kind} onChange={e=>{setKind(e.target.value);reset()}}>{["Todos","Filmes","Série","Anime","Desenhos","Musicais","Vídeos"].map(x=><option key={x}>{x}</option>)}</select></label>
    </div>
    <div className="adm-kids-bulk"><label><input type="checkbox" data-focusable checked={!!visible.length&&visible.every(i=>selected.has(i.id))} onChange={e=>setSelected(prev=>{const next=new Set(prev);visible.forEach(i=>e.target.checked?next.add(i.id):next.delete(i.id));return next})}/> Selecionar página</label>
      <small>{chosen.length} selecionados · {matches.length} encontrados</small>
      <button data-focusable disabled={busy||!chosen.some(i=>!i.kidsApproved)} onClick={()=>void change(chosen.filter(i=>!i.kidsApproved).map(i=>i.id),true)}><Check size={16}/> Aprovar selecionados</button>
      <button data-focusable disabled={busy||!chosen.some(i=>i.kidsApproved)} onClick={()=>void change(chosen.filter(i=>i.kidsApproved).map(i=>i.id),false)}><Trash2 size={16}/> Retirar selecionados</button>
    <label>Categoria Kids<select aria-label="Categoria Kids" data-focusable value={category} onChange={e=>setCategory(e.target.value as KidsCategory|"")}><option value="">Automática</option>{kidsCategories.map(c=><option key={c} value={c}>{kidsCategoryLabels[c]}</option>)}</select></label>
      <button data-focusable disabled={busy||!chosen.length} onClick={async()=>{if(await onCategory(chosen.map(i=>i.id),category||undefined))setSelected(new Set())}}>Aplicar categoria</button>
    </div>
    <div className="adm-kids-list">{visible.map(i=><article key={i.id} className="adm-kids-row"><input data-focusable type="checkbox" aria-label={"Selecionar "+i.title} checked={selected.has(i.id)} onChange={e=>setSelected(prev=>{const next=new Set(prev);e.target.checked?next.add(i.id):next.delete(i.id);return next})}/><img loading="lazy" src={i.image} alt="" onError={e=>{e.currentTarget.style.visibility="hidden"}}/><div><strong>{i.title}</strong><small>{[i.seriesTitle,i.kind,i.genre,kidsCategoryLabels[kidsCategoryOf(i)],i.youtubeId?"YouTube":"Vídeo"].filter(Boolean).join(" · ")}</small></div><span className={i.kidsApproved?"adm-kids-approved":"adm-kids-pending"}>{i.kidsApproved?"Aprovado":"Não aprovado"}</span><button data-focusable disabled={busy} onClick={()=>void change([i.id],!i.kidsApproved)}>{i.kidsApproved?"Retirar do Kids":"Aprovar no Kids"}</button></article>)}</div>
    {!visible.length&&<p>Nenhum vídeo encontrado.</p>}
    {pages>1&&<div className="adm-kids-bulk"><button data-focusable disabled={currentPage<=1} onClick={()=>setPage(currentPage-1)}>Anterior</button><small>Página {currentPage} de {pages}</small><button data-focusable disabled={currentPage>=pages} onClick={()=>setPage(currentPage+1)}>Próxima</button></div>}
  </section>
}
