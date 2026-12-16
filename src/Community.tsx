import {useEffect,useState,useRef} from "react";
import {CloudUpload,Link2,Sparkles} from "lucide-react";
import {apiFetch} from "./apiBase";
import type {ImportDraft} from "./catalogImport";
import {normalizeLink,type Submission} from "./communitySource";
import type {SharedCatalog} from "./sharedCatalog";
import "./community.css";

async function request(key?:string,body?:object){
  const res=await apiFetch("/api/community",{cache:"no-store",headers:{
    ...(key?{Authorization:"Bearer "+key}:{}),...(body?{"Content-Type":"application/json"}:{})
  },...(body?{method:"POST",body:JSON.stringify(body)}:{})});
  const result=await res.json().catch(()=>null);
  if(!res.ok||!result)throw Error(result?.error||"Comunidade indisponível. Tente novamente.");
  return result;
}

function Fields({draft,change}:{draft:ImportDraft;change:(value:ImportDraft)=>void}){
  const text=(field:"title"|"genre"|"seriesTitle"|"image",label:string)=><label>{label}
    <input data-focusable required={field==="title"||field==="seriesTitle"} maxLength={field==="image"?2048:field==="genre"?100:250}
      type={field==="image"?"url":"text"} value={draft[field]} onChange={e=>change({...draft,[field]:e.target.value})}/></label>;
  return <div className="vc-fields">
    <label>Tipo<select data-focusable value={draft.kind} onChange={e=>change({...draft,kind:e.target.value as ImportDraft["kind"]})}>
      <option>Filme</option><option>Série</option><option>Anime</option></select></label>
    {text("genre","Gênero")}
    {draft.kind!=="Filme"&&<>
      {text("seriesTitle","Nome da série ou anime")}
      <div className="vc-numbers">{(["season","episode"] as const).map(k=><label key={k}>{k==="season"?"Temporada":"Episódio"}
        <input data-focusable required type="number" min="1" value={draft[k]||""} onChange={e=>change({...draft,[k]:Number(e.target.value)})}/></label>)}</div>
    </>}
    {text("title",draft.kind==="Filme"?"Título":"Título do episódio")}
    <label>Ano<input data-focusable type="number" min={1888} max={2100} value={draft.year||""} onChange={e=>change({...draft,year:Number(e.target.value)||undefined})}/></label>
    <div className="vc-wide">{text("image","Capa HTTPS")}</div>
    <label className="vc-wide">Sinopse<textarea data-focusable rows={4} maxLength={4000} value={draft.description} onChange={e=>change({...draft,description:e.target.value})}/></label>
  </div>
}

export default function Community({adminKey,onPublish}:{adminKey?:string;onPublish?:(c:SharedCatalog)=>void}){
  const admin=adminKey!==undefined;
  const [rows,setRows]=useState<Submission[]>([]);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [url,setUrl]=useState("");
  const [hint,setHint]=useState("");
  const [draft,setDraft]=useState<ImportDraft>();
  const [selected,select]=useState<Submission>();
  const [reason,setReason]=useState("");
  const [allowed,allow]=useState(false);
  async function run(fn:()=>Promise<void>){
    setBusy(true);setNotice("");
    try{await fn()}catch(e){setNotice((e as Error).message)}finally{setBusy(false)}
  }
  async function load(){setRows((await request(adminKey)).list)}
  useEffect(()=>{void run(load)},[adminKey]);
  function reset(){
    setDraft(undefined);select(undefined);allow(false);setReason("");
  }
  const pending=useRef<number|undefined>(undefined);
  function identify(){
    clearTimeout(pending.current);
    void run(async()=>{
      const result=await request(undefined,{action:"identify",url:normalizeLink(url),hint});
      setDraft(result.draft);
      setNotice("Confira os dados sugeridos e complete os campos que faltam.");
    });
  }
  useEffect(()=>{
    if(admin||draft||!url)return;
    try{normalizeLink(url)}catch{return}
    const timer=pending.current=window.setTimeout(identify,900);
    return ()=>clearTimeout(timer);
  },[url,hint,admin,draft]);
  function send(){
    void run(async()=>{
      await request(undefined,{action:"submit",draft,authorized:allowed});
      reset();setUrl("");setHint("");await load();setNotice("Enviado para análise. Acompanhe em Meus envios.");
    });
  }
  function decide(action:"approve"|"reject"){
    if(!selected)return;
    void run(async()=>{
      const result=await request(adminKey,{action,id:selected._id,created:selected.created,draft,reason});
      if(result.catalog)onPublish?.(result.catalog);
      reset();await load();setNotice(action==="approve"?"Aprovado e publicado no catálogo.":"Envio recusado.");
    });
  }
  return <div className="vc-community">
    {!admin&&<section className="vc-panel">
      <h2><CloudUpload/> Enviar conteúdo</h2>
      <p>Cole o link de um vídeo do YouTube, de um arquivo do Google Drive acessível a qualquer pessoa com o link ou de um vídeo HTTPS em MP4, WebM ou M3U8.</p>
      <form onSubmit={e=>{e.preventDefault();if(!busy)draft?send():identify()}}>
        <fieldset disabled={busy}>
          <label>Link do vídeo<input data-focusable required type="url" maxLength={2048} placeholder="https://…" value={url}
            onChange={e=>{setUrl(e.target.value);reset()}}/></label>
          <label>Nome do arquivo ou da obra (opcional)<input data-focusable maxLength={250} placeholder="Ex. Minha série S01E03" value={hint}
            onChange={e=>{setHint(e.target.value);reset()}}/></label>
          {!draft?<button data-focusable className="primary"><Sparkles size={18}/> Identificar conteúdo</button>:<>
            <Fields draft={draft} change={setDraft}/>
            <label className="vc-check"><input data-focusable required type="checkbox" checked={allowed} onChange={e=>allow(e.target.checked)}/>
              Tenho autorização para compartilhar este vídeo e publicar o link no catálogo.</label>
            <button data-focusable className="primary">Enviar para análise</button>
          </>}
        </fieldset>
      </form>
    </section>}
    <p role="status">{busy?"Aguarde…":notice}</p>
    <section className="vc-panel">
      <div className="vc-line"><h2>{admin?"Contribuições pendentes":"Meus envios"}</h2>
        <button data-focusable className="secondary" disabled={busy} onClick={()=>void run(load)}>Atualizar</button></div>
      {!busy&&!rows.length&&<p>{admin?"Nenhum envio aguardando revisão.":"Seus envios e o resultado da análise aparecerão aqui."}</p>}
      {rows.map(row=><article key={row._id}>
        <div className="vc-line"><div><strong>{row.draft.seriesTitle?row.draft.seriesTitle+" · ":""}{row.draft.title}</strong>
          <p>{new Date(row.created).toLocaleDateString("pt-BR")} · {row.status}</p>{row.reason&&<p>{row.reason}</p>}</div>
          {admin&&<button data-focusable disabled={busy} className="secondary" onClick={()=>{reset();select(row);setDraft(row.draft);setNotice("")}}>Revisar</button>}</div>
        {admin&&row===selected&&draft&&<fieldset disabled={busy}>
          <a href={draft.url} rel="noopener noreferrer" target="_blank"><Link2 size={16}/> Conferir fonte · {new URL(draft.url).hostname}</a>
          <p>O colaborador declarou ter autorização para compartilhar. Confira a fonte, os direitos e a capa antes de publicar.</p>
          <Fields draft={draft} change={setDraft}/>
          <label>Motivo da recusa (opcional)<input data-focusable maxLength={300} value={reason} onChange={e=>setReason(e.target.value)}/></label>
          <div className="vc-line"><button data-focusable className="secondary" onClick={()=>decide("reject")}>Recusar</button>
            <button data-focusable className="primary" onClick={()=>decide("approve")}>Aprovar e publicar</button></div>
        </fieldset>}
      </article>)}
    </section>
  </div>
}
