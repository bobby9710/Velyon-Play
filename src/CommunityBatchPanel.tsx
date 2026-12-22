import {useEffect,useRef,useState} from "react";
import {FolderOpen,Upload,Trash2} from "lucide-react";
import {transferFile,type Transfer} from "./storageUpload";
import {batchLimit,dailyUploadFiles,dailyUploadBytes,exceedsBatchUploadLimit,uploadCandidates,episodeCoordinates,episodeKey,normalizedTitle,type RejectedFile} from "./communityBatch";
import {isMkv,browserMkvLimit} from "./mkvPlan";
import type {ImportDraft} from "./catalogImport";
type Row={id:number;file:File;draft?:ImportDraft;ref:{current?:Transfer;prepared?:File};sent:number;conversion?:number;status:"queued"|"converting"|"uploading"|"done"|"error";error?:string};
type Props={identify:(name:string)=>Promise<ImportDraft>;onComplete:()=>Promise<void>;onBusy:(value:boolean)=>void};
export default function CommunityBatch({identify,onComplete,onBusy}:Props){
  const [rows,setRows]=useState<Row[]>([]);
  const [busy,setBusy]=useState(false);
  const [allowed,setAllowed]=useState(false);
  const [notice,setNotice]=useState("");
  const [rejected,setRejected]=useState<RejectedFile[]>([]);
  const lock=useRef(false);
  
  useEffect(()=>{
    if(!busy)return;
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=""};
    window.addEventListener("beforeunload",warn);return ()=>window.removeEventListener("beforeunload",warn);
  },[busy]);
  function choose(files:FileList|null,folder=false){
    if(!files||lock.current)return;
    const result=uploadCandidates(Array.from(files),{folder,mkvLimit:browserMkvLimit()});
    const bytes=result.files.reduce((n,f)=>n+f.size,0);
    if(exceedsBatchUploadLimit(result.files.length,bytes)){setNotice("Selecione até "+batchLimit+" vídeos e "+dailyUploadBytes/1024**3+" GiB por lote.");return}
    setRejected(result.rejected);
    setRows(result.files.map((file,id)=>({id,file,ref:{},sent:0,status:"queued"})));
    setAllowed(false);setNotice((result.ignored?result.ignored+" arquivo(s) ignorado(s). ":"")+(!result.files.length?"Nenhum MP4, WebM ou MKV válido.":"Confira os arquivos antes de identificar."));
  }
  function patch(id:number,value:Partial<Row>){setRows(old=>old.map(r=>r.id===id?{...r,...value}:r))}
  async function run(fn:()=>Promise<void>){
    if(lock.current)return;
    lock.current=true;setBusy(true);onBusy(true);setNotice("");
    try{await fn()}catch(e){setNotice((e as Error).message)}finally{lock.current=false;setBusy(false);onBusy(false)}
  }
  function identifyAll(){void run(async()=>{
    const groups=new Map<string,ImportDraft>();
    for(const row of rows){
      if(row.draft||row.ref.current)continue;
      const coordinates=episodeCoordinates(row.file.name);
      const group=coordinates&&normalizedTitle(coordinates.series);
      try{
        const cached=group?groups.get(group):undefined;
        let draft=cached?{...cached,original:row.file.name,title:"Episódio "+coordinates!.episode,description:"",durationMinutes:undefined,season:coordinates!.season,episode:coordinates!.episode}:await identify(row.file.name);
        if(coordinates){
          draft={...draft,kind:draft.kind==="Anime"?"Anime":"Série",seriesTitle:draft.seriesTitle||coordinates.series,season:coordinates.season,episode:coordinates.episode};
          if(group&&!cached)groups.set(group,draft);
        }
        patch(row.id,{draft,status:"queued",error:undefined});
      }catch(e){patch(row.id,{status:"error",error:(e as Error).message})}
    }
    setNotice("Revise títulos, temporadas e episódios antes de enviar.");
  })}
  const keys=rows.map(r=>r.draft&&episodeKey(r.draft)).filter(Boolean);
  const duplicates=new Set(keys.filter((k,i)=>keys.indexOf(k)!==i));
  const valid=rows.length>0&&rows.every(r=>r.draft&&r.draft.title.trim()&&(r.draft.kind==="Filme"||r.draft.seriesTitle.trim()&&Number.isInteger(r.draft.season)&&r.draft.season>=1&&r.draft.season<100000&&Number.isInteger(r.draft.episode)&&r.draft.episode>=1&&r.draft.episode<100000))&&!duplicates.size;
  function send(){void run(async()=>{
    if(!allowed||!valid)return;
    const queue=rows.filter(r=>r.status!=="done");let index=0,failed=0;
    async function worker(){
      while(index<queue.length){
        const row=queue[index++];patch(row.id,{status:"uploading",error:undefined});
        try{
          if(isMkv(row.file.name)&&!row.ref.prepared){
            patch(row.id,{status:"converting",conversion:0});
            const {convertMkv}=await import("./mkvConvert");
            row.ref.prepared=await convertMkv(row.file,conversion=>patch(row.id,{conversion}));
          }
          const file=row.ref.prepared||row.file;
          patch(row.id,{status:"uploading"});
          await transferFile(file,row.draft!,row.ref,sent=>patch(row.id,{sent:Math.min(row.file.size,Math.floor(sent/file.size*row.file.size))}));
          delete row.ref.prepared;
          patch(row.id,{status:"done",sent:row.file.size})
        }catch(e){
          failed++;patch(row.id,{status:"error",error:(e as Error).message});
          // Keep only one converted file in memory when a transfer needs retry.
          if(row.ref.prepared)return;
        }
      }
    }
    if(queue.some(r=>isMkv(r.file.name)))await worker();else await Promise.all([worker(),worker()]);
    await onComplete();
    setNotice(failed?failed+" envio(s) não concluído(s). Tente retomar os restantes nesta tela.":"Todos os arquivos foram enviados para análise.");
  })}
  const total=rows.reduce((n,r)=>n+r.file.size,0),sent=rows.reduce((n,r)=>n+r.sent,0),started=rows.some(r=>r.ref.current||r.ref.prepared||r.status==="done");
  function edit(row:Row,change:Partial<ImportDraft>){if(row.draft&&!row.ref.current&&row.status!=="done")patch(row.id,{draft:{...row.draft,...change}})}
  return <div className="vc-batch">
    <p>Até {batchLimit} vídeos por lote, {dailyUploadFiles} vídeos ou {dailyUploadBytes/1024**3} GiB por dia. MP4/WebM: até 5 GiB. MKV no navegador: até {Math.round(browserMkvLimit()/1024**2)} MiB. Áudio até 5.1 e legendas de texto compatíveis.</p>
    <p><a href="/tools/velyon-smart-converter.py" download>Baixar conversor local para MKV grandes</a> · <a href="/tools/velyon-smart-converter.txt" target="_blank" rel="noreferrer">Como usar</a></p>
    <fieldset disabled={busy}>
      {!started&&<div className="vc-batch-pickers">
        <label><Upload size={18}/> Selecionar vídeos<input type="file" multiple accept=".mp4,.webm,.mkv" data-focusable onChange={e=>{choose(e.target.files);e.target.value=""}}/></label>
        <label><FolderOpen size={18}/> Selecionar pasta<input ref={el=>{el?.setAttribute("webkitdirectory","")}} type="file" multiple data-focusable onChange={e=>{choose(e.target.files,true);e.target.value=""}}/></label>
      </div>}
      {!!rejected.length&&<details className="vc-panel" open={!rows.length}><summary>{rejected.length} arquivo(s) ignorado(s) — ver motivos</summary><ul>{rejected.map((f,i)=><li key={i}><strong>{f.name}</strong>: {f.reason}</li>)}</ul></details>}
      {!!rows.length&&<>
        <div className="vc-line"><strong>{rows.length} vídeos · {(total/1024**3).toFixed(2)} GiB</strong><button type="button" className="secondary" disabled={started&&rows.some(r=>r.status!=="done")} onClick={()=>{setRows([]);setRejected([]);setAllowed(false)}}>Limpar lote</button></div>
        {rows.map(row=><article className="vc-batch-row" key={row.id}>
          <div className="vc-line"><strong>{row.file.name}</strong><span>{row.status==="done"?"Enviado":row.status==="converting"?"Convertendo MKV":row.status==="uploading"?"Enviando":row.status==="error"?"Falha":"Na fila"}</span>{(!started||row.status==="error"&&!row.ref.current&&!row.ref.prepared)&&<button type="button" className="secondary" aria-label={"Remover "+row.file.name} onClick={()=>setRows(old=>old.filter(r=>r.id!==row.id))}><Trash2 size={16}/></button>}</div>
          {row.draft&&<fieldset className="vc-batch-fields" disabled={!!row.ref.current||row.status==="done"}>
            <label>Título<input value={row.draft.title} onChange={e=>edit(row,{title:e.target.value})} maxLength={250}/></label>
            <label>Tipo<select value={row.draft.kind} onChange={e=>edit(row,{kind:e.target.value as ImportDraft["kind"]})}><option>Filme</option><option>Série</option><option>Anime</option></select></label>
            {row.draft.kind!=="Filme"&&<><label>Obra<input value={row.draft.seriesTitle} onChange={e=>edit(row,{seriesTitle:e.target.value})} maxLength={250}/></label><label>Temporada<input type="number" min={1} value={row.draft.season} onChange={e=>edit(row,{season:Number(e.target.value)})}/></label><label>Episódio<input type="number" min={1} value={row.draft.episode} onChange={e=>edit(row,{episode:Number(e.target.value)})}/></label></>}
          </fieldset>}
          {row.error&&<p role="alert">{row.error}</p>}
          {row.draft&&duplicates.has(episodeKey(row.draft))&&<p role="alert">Episódio duplicado no lote.</p>}
          {row.status==="converting"&&<progress max={100} value={row.conversion||0} aria-label={"Conversão "+row.file.name}/>}
          {(row.sent>0||row.status==="uploading")&&<progress max={row.file.size} value={row.sent} aria-label={"Progresso "+row.file.name}/>}
        </article>)}
        {!rows.every(r=>r.draft)&&<button type="button" className="primary" onClick={identifyAll}>Identificar lote</button>}
        {rows.every(r=>r.draft)&&!rows.every(r=>r.status==="done")&&<>
          <label className="vc-check"><input type="checkbox" checked={allowed} onChange={e=>setAllowed(e.target.checked)}/> Tenho autorização para distribuir todos estes vídeos.</label>
          <button type="button" className="primary" disabled={!allowed||!valid} onClick={send}>{started?"Retomar pendentes":"Enviar lote para análise"}</button>
        </>}
        {started&&<><progress max={total} value={sent} aria-label="Progresso total"/><p>{rows.filter(r=>r.status==="done").length}/{rows.length} enviados · {Math.floor(sent/total*100)}% · Mantenha esta tela aberta.</p></>}
      </>}
    </fieldset>
    <p role="status">{busy?"Processando lote…":notice}</p>
  </div>
}
