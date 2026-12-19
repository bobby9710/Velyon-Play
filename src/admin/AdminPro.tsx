import {useMemo,useState} from "react";
import {AlertTriangle,BarChart3,CheckCircle2,ClipboardList,Download,Film,Layers,Search} from "lucide-react";
import type {Item} from "../catalog";
import {normalizeSearch} from "../discoverySearch";
import {auditCatalog,buildBatch,issueLabels,maxBatch,type Issue,type BatchPatch} from "./adminCatalog";
import type {SharedCatalog} from "../sharedCatalog";

type Props={catalog:SharedCatalog;driveItems:Item[];busy:boolean;edit:(id:string)=>void;publishBatch:(revision:number,ids:string[],patch:BatchPatch)=>Promise<boolean>;navigate:(tab:string)=>void};
const languages=[["pt-BR","Português (Brasil)"],["en","Inglês"],["ja","Japonês"],["ko","Coreano"],["es","Espanhol"],["zh","Chinês"],["fr","Francês"]];
function format(n:number){return n.toLocaleString("pt-BR")}
export default function AdminPro({catalog,driveItems,busy,edit,publishBatch,navigate}:Props){
  const audit=useMemo(()=>auditCatalog(catalog.items),[catalog.items]);
  const [mode,setMode]=useState<"quality"|"batch">("quality");
  const [issue,setIssue]=useState<Issue|"all">("all"),[query,setQuery]=useState(""),[page,setPage]=useState(0);
  const [selected,setSelected]=useState<string[]>([]),[genre,setGenre]=useState(""),[year,setYear]=useState(""),[audio,setAudio]=useState(""),[subtitles,setSubtitles]=useState("");
  const [review,setReview]=useState<{revision:number;ids:string[];patch:BatchPatch}|null>(null);
  const [message,setMessage]=useState("");
  const filtered=useMemo(()=>{
    const q=normalizeSearch(query);
    return audit.rows.filter(r=>(mode==="batch"?r.item.genre!=="Shorts":issue==="all"?r.issues.length>0:r.issues.includes(issue))&&
      (!q||normalizeSearch([r.item.title,r.item.seriesTitle,r.item.genre].filter(Boolean).join(" ")).includes(q)));
  },[audit,query,mode,issue]);
  const current=Math.min(page,Math.max(0,Math.ceil(filtered.length/25)-1)),visible=filtered.slice(current*25,current*25+25);
  const selectedSet=useMemo(()=>new Set(selected),[selected]);
  const plan=useMemo(()=>{if(!review||review.revision!==catalog.revision)return null;try{return buildBatch(catalog.items,review.ids,review.patch)}catch{return null}},[catalog,review]);
  function changeMode(next:"quality"|"batch"){setMode(next);setPage(0);setReview(null);setMessage("");}
  function toggle(id:string){setReview(null);setSelected(old=>old.includes(id)?old.filter(x=>x!==id):old.length<maxBatch?[...old,id]:old);}
  function selectPage(){setReview(null);setSelected(old=>[...new Set([...old,...visible.map(r=>r.item.id)])].slice(0,maxBatch));}
  function prepare(){
    setReview(null);setMessage("");
    try{
      const patch:BatchPatch={...(genre.trim()&&{genre:genre.trim()}),...(year&&{year:Number(year)}),...(audio&&{audio}),...(subtitles&&{subtitlesPt:subtitles==="yes"})};
      const result=buildBatch(catalog.items,selected,patch);
      if(!result.changes.length){setMessage("Nenhuma alteração necessária.");return;}
      setReview({revision:catalog.revision,ids:[...selected],patch});
    }catch(e){setMessage((e as Error).message)}
  }
  async function apply(){
    if(!review||!plan||busy)return;
    try{
      if(await publishBatch(review.revision,review.ids,review.patch)){
        setMessage(plan.changes.length+" vídeos atualizados.");setReview(null);setSelected([]);
      }
    }catch(e){setMessage((e as Error).message)}
  }
  function exportReport(){
    const report={revision:catalog.revision,counts:audit.counts,items:audit.rows.filter(r=>r.issues.length).map(r=>({id:r.item.id,title:r.item.title,series:r.item.seriesTitle,season:r.item.season,episode:r.item.episode,issues:r.issues.map(i=>issueLabels[i])}))};
    const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:"application/json"}));
    const a=document.createElement("a");a.href=url;a.download="velyon-qualidade-r"+catalog.revision+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <section className="adm-pro" aria-label="Visão geral administrativa">
    <header className="adm-pro-head"><div><h2>Visão geral</h2><p className="adm-muted">Catálogo compartilhado · revisão {catalog.revision}</p></div>
      <button className="adm-btn" data-focusable onClick={exportReport}><Download size={16}/> Exportar diagnóstico</button></header>
    <div className="adm-pro-metrics">
      {[{Icon:Film,label:"Vídeos publicados",value:catalog.items.length},{Icon:Layers,label:"Obras distintas",value:audit.works},{Icon:AlertTriangle,label:"Para revisar",value:audit.review},{Icon:CheckCircle2,label:"Acervo Drive / TeraBox",value:driveItems.length}].map(({Icon,label,value})=><article key={label}><Icon size={20}/><strong>{format(value)}</strong><span>{label}</span></article>)}
    </div>
    <div className="adm-pro-breakdown">
      <article><h3><BarChart3 size={18}/> Distribuição por tipo</h3>{Object.entries(audit.kinds).filter(([k])=>k!=="Canal").map(([label,value])=><div className="adm-pro-bar" key={label}><span>{label}</span><meter min={0} max={Math.max(1,catalog.items.length)} value={value}/><strong>{format(value)}</strong></div>)}</article>
      <article><h3><ClipboardList size={18}/> Fontes do catálogo</h3>{Object.entries(audit.bySource).sort((a,b)=>b[1]-a[1]).map(([label,value])=><div className="adm-pro-bar" key={label}><span>{label}</span><meter min={0} max={Math.max(1,catalog.items.length)} value={value}/><strong>{format(value)}</strong></div>)}<button className="adm-btn" data-focusable onClick={()=>navigate("Fontes")}>Monitorar fontes</button></article>
    </div>
    <div className="adm-tabs" role="group" aria-label="Ferramentas Admin Pro"><button data-focusable aria-pressed={mode==="quality"} onClick={()=>changeMode("quality")}>Qualidade do catálogo</button><button data-focusable aria-pressed={mode==="batch"} onClick={()=>changeMode("batch")}>Edição em lote</button></div>
    {mode==="quality"?<><p className="adm-muted">Sinais para revisão humana, não erros comprovados. Nenhum item é removido ou alterado automaticamente.</p>
      <div className="adm-pro-issues">{Object.entries(issueLabels).map(([key,label])=><button key={key} className="adm-btn" data-focusable aria-pressed={issue===key} onClick={()=>{setIssue(issue===key?"all":key as Issue);setPage(0)}}><span>{label}</span><strong>{format(audit.counts[key as Issue])}</strong></button>)}</div></>:<p className="adm-muted">Selecione até {maxBatch} vídeos compartilhados (exceto Shorts). Não altera fontes, episódios, títulos, aprovação Kids ou acervo Drive.</p>}
    <div className="adm-pro-search"><Search size={18}/><input data-focusable aria-label="Buscar no Admin Pro" type="search" placeholder="Buscar título, série ou gênero" value={query} onChange={e=>{setQuery(e.target.value);setPage(0)}}/></div>
    {mode==="batch"&&<div className="adm-subbar"><span>{selected.length} selecionados</span><button className="adm-btn" data-focusable disabled={busy||selected.length>=maxBatch} onClick={selectPage}>Selecionar página</button><button className="adm-btn" data-focusable disabled={busy||!selected.length} onClick={()=>{setSelected([]);setReview(null)}}>Limpar seleção</button></div>}
    <div className="adm-table-wrap"><table className="adm-table"><thead><tr>{mode==="batch"&&<th>Selecionar</th>}<th>Título</th><th>{mode==="quality"?"Revisar":"Dados atuais"}</th><th>Ação</th></tr></thead><tbody>
    {visible.map(({item,issues})=><tr key={item.id}>{mode==="batch"&&<td><input data-focusable type="checkbox" aria-label={"Selecionar "+item.title} disabled={busy||(!selectedSet.has(item.id)&&selected.length>=maxBatch)} checked={selectedSet.has(item.id)} onChange={()=>toggle(item.id)}/></td>}<td><strong>{item.title}</strong>{item.seriesTitle&&<small className="adm-pro-series">{item.seriesTitle} · T{item.season} E{item.episode}</small>}</td><td>{mode==="quality"?issues.map(i=><span className="adm-chip" key={i}>{issueLabels[i]}</span>):<small>{item.genre} · {item.year??"Sem ano"} · {(item.audioLanguages??[]).join(", ")||"Sem áudio informado"}</small>}</td><td><button data-focusable className="adm-btn adm-btn--sm" disabled={busy} onClick={()=>edit(item.id)}>Editar</button></td></tr>)}
    {!visible.length&&<tr><td colSpan={mode==="batch"?4:3}>Nenhum resultado.</td></tr>}</tbody></table></div>
    <nav className="adm-pager" aria-label="Paginação Admin Pro"><span>{format(filtered.length)} resultados</span><button data-focusable disabled={!current} onClick={()=>setPage(current-1)}>Anterior</button><span>{current+1} / {Math.max(1,Math.ceil(filtered.length/25))}</span><button data-focusable disabled={(current+1)*25>=filtered.length} onClick={()=>setPage(current+1)}>Próxima</button></nav>
    {mode==="batch"&&<section className="adm-pro-batch"><h3>Alterações em lote</h3><p className="adm-muted">Campos vazios preservam os dados atuais. O áudio escolhido é acrescentado aos idiomas existentes.</p>
      <div className="adm-pro-fields">
        <label>Gênero<input data-focusable disabled={busy} value={genre} maxLength={80} placeholder="Manter gênero" onChange={e=>{setGenre(e.target.value);setReview(null)}}/></label>
        <label>Ano<input data-focusable disabled={busy} type="number" min={1888} max={2100} placeholder="Manter ano" value={year} onChange={e=>{setYear(e.target.value);setReview(null)}}/></label>
        <label>Adicionar áudio<select data-focusable disabled={busy} value={audio} onChange={e=>{setAudio(e.target.value);setReview(null)}}><option value="">Manter idiomas</option>{languages.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
        <label>Legenda PT-BR<select data-focusable disabled={busy} value={subtitles} onChange={e=>{setSubtitles(e.target.value);setReview(null)}}><option value="">Manter</option><option value="yes">Adicionar</option><option value="no">Retirar PT-BR</option></select></label>
      </div><button className="adm-btn adm-btn--primary" data-focusable disabled={busy||!selected.length} onClick={prepare}>Revisar alterações</button>
      {review&&<div className="adm-pro-review" role="region" aria-label="Revisão do lote">{plan?<><strong>{plan.changes.length} vídeos serão alterados na revisão {review.revision}.</strong>
        <ul>{plan.changes.map(({before,after})=><li key={before.id}>{before.title}: {[before.genre!==after.genre&&before.genre+" → "+after.genre,before.year!==after.year&&(before.year??"Sem ano")+" → "+after.year,JSON.stringify(before.audioLanguages)!==JSON.stringify(after.audioLanguages)&&"Áudio: "+after.audioLanguages?.join(", "),JSON.stringify(before.subtitleLanguages)!==JSON.stringify(after.subtitleLanguages)&&"Legendas: "+(after.subtitleLanguages?.join(", ")||"nenhuma")].filter(Boolean).join(" · ")}</li>)}</ul>
        <button data-focusable className="adm-btn adm-btn--primary" disabled={busy} onClick={()=>void apply()}>Confirmar publicação do lote</button></>:<p role="alert">A revisão mudou. Revise o lote novamente.</p>} <button className="adm-btn" data-focusable disabled={busy} onClick={()=>setReview(null)}>Cancelar revisão</button></div>}
      <p role="status">{message}</p>
    </section>}
  </section>;
}
