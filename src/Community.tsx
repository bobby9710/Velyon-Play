import {identifyLocalChapters} from "./localEpisodeChapters";
import {mergeRecognizedCues} from "./episodeRecognition";
import {metadataLinks} from "./metadataSources";
import {storageRequest,transferFile,type Transfer} from "./storageUpload";
import CommunityBatch from "./CommunityBatchPanel";
import CommunitySources from "./CommunitySources";
import {isMkv} from "./mkvPlan";
import {releaseConvertedFile,smartMkvLimit} from "./mkvDisk";
import {inspectVideo} from "./communityMedia";
import {useEffect,useState,useRef} from "react";
import {createPortal} from "react-dom";
import {CloudUpload,Link2,Sparkles,ImageIcon,Clock3,CheckCircle2,XCircle,X} from "lucide-react";
import {apiFetch} from "./apiBase";
import {communityCategory,uploadFolders,type CommunityCategory} from "./communityCategory";
import type {ImportDraft} from "./catalogImport";
import {normalizeLink,type Submission} from "./communitySource";
import type {SharedCatalog} from "./sharedCatalog";
import {catalogProtocolHeader,catalogProtocolVersion} from "./catalogProtocol";
import {loadSharedCatalog} from "./catalogClient";
import "./community.css";

type ReviewFilter=Submission["status"]|"Todos";
async function request(key?:string,body?:object,filter:ReviewFilter="Pendente"){
  const res=await apiFetch("/api/community"+(key&&!body&&filter!=="Pendente"?"?status="+encodeURIComponent(filter):""),{cache:"no-store",headers:{
    ...(key?{Authorization:"Bearer "+key,[catalogProtocolHeader]:catalogProtocolVersion}:{}),...(body?{"Content-Type":"application/json"}:{})
  },...(body?{method:"POST",body:JSON.stringify(body)}:{})});
  const result=await res.json().catch(()=>null);
  if(!res.ok||!result)throw Error(result?.error||"Comunidade indisponível. Tente novamente.");
  return result;
}

const statusInfo={
  Pendente:{label:"Aguardando aprovação",tone:"pending",Icon:Clock3},
  Aprovado:{label:"Aprovado",tone:"approved",Icon:CheckCircle2},
  Recusado:{label:"Recusado",tone:"rejected",Icon:XCircle}
};
function StatusBadge({status}:{status:Submission["status"]}){
  const {label,tone,Icon}=statusInfo[status];
  return <span className={"vc-badge vc-"+tone}><Icon size={14} aria-hidden="true"/>{label}</span>;
}
function SubmissionCover({row,adminKey}:{row:Submission;adminKey?:string}){
  const [image,setImage]=useState("");
  const [fallback,setFallback]=useState(false);
  const thumbnail=useRef<HTMLDivElement>(null);
  const [visible,setVisible]=useState(false);
  useEffect(()=>{
    if(!thumbnail.current||typeof IntersectionObserver==="undefined"){setVisible(true);return}
    const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){setVisible(true);observer.disconnect()}},{rootMargin:"150px"});
    observer.observe(thumbnail.current);
    return ()=>observer.disconnect();
  },[]);
  const source=row.draft.image;
  useEffect(()=>{setFallback(false)},[source]);
  const internal=fallback||!source||(()=>{try{const u=new URL(source);return u.pathname==="/api/community"&&u.searchParams.get("cover")===row._id}catch{return false}})();
  useEffect(()=>{
    setImage("");
    if(!visible)return;
    if(!internal){setImage(source);return}
    const controller=new AbortController();
    let objectUrl="";
    void apiFetch("/api/community?cover="+encodeURIComponent(row._id),{signal:controller.signal,headers:adminKey?{Authorization:"Bearer "+adminKey}:{}}).then(async r=>{
      if(!r.ok)throw Error();
      const blob=await r.blob();
      if(!blob.type.startsWith("image/")||controller.signal.aborted)return;
      objectUrl=URL.createObjectURL(blob);setImage(objectUrl);
    }).catch(()=>{});
    return ()=>{controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl)};
  },[visible,internal,source,row._id,adminKey,row.status]);
  return <div className="vc-submission-cover" ref={thumbnail}>
    {image?<img src={image} alt={"Capa de "+row.draft.title} loading="lazy" onError={()=>{if(!internal)setFallback(true);else setImage("")}}/>:<ImageIcon size={24} aria-label="Capa indisponível"/>}
  </div>;
}
function Artwork({draft,frame,adminKey,rowId,useFrame,onError}:{draft:ImportDraft;frame?:string;adminKey?:string;rowId?:string;useFrame?:()=>void;onError?:()=>void}){
  const [preview,setPreview]=useState("");
  const [failed,setFailed]=useState(false);
  const internal=!!rowId&&(()=>{try{const u=new URL(draft.image);return u.pathname==="/api/community"&&u.searchParams.get("cover")===rowId}catch{return false}})();
  useEffect(()=>{
    setFailed(false);setPreview("");
    if(!internal)return;
    let canceled=false,objectUrl="";
    // Always request the local API, never attach the admin key to a user-provided URL.
    void apiFetch("/api/community?cover="+encodeURIComponent(rowId!),{headers:adminKey?{Authorization:"Bearer "+adminKey}:{}}).then(async res=>{
      if(!res.ok)throw Error();
      const blob=await res.blob();
      if(!blob.type.startsWith("image/"))throw Error();
      if(!canceled){objectUrl=URL.createObjectURL(blob);setPreview(objectUrl)}
    }).catch(()=>{if(!canceled)setFailed(true)});
    return ()=>{canceled=true;if(objectUrl)URL.revokeObjectURL(objectUrl)};
  },[draft.image,internal,rowId,adminKey]);
  const src=failed?frame:internal?preview:draft.image||frame;
  return <div className="vc-artwork">
    {src?<img key={src} src={src} alt="Prévia da capa" onError={()=>{if(!failed){setFailed(true);onError?.()}}}/>:<div className="vc-artwork-empty"><ImageIcon size={27}/></div>}
    <div><strong>{failed?"Capa indisponível":draft.image?"Prévia da capa":frame?"Quadro selecionado do vídeo":"Capa automática"}</strong>
    <p>{failed?"Você pode tentar buscar novamente ou usar um quadro do vídeo.":draft.image?"Confira a imagem antes de publicar.":frame?"Será salva com o envio, sem precisar de um link.":"Se não houver capa oficial, o Velyon tentará gerar uma imagem do vídeo."}</p>
    {frame&&draft.image&&useFrame&&<button type="button" className="secondary" onClick={useFrame}>Usar quadro do vídeo</button>}</div>
  </div>
}
function Fields({draft,change}:{draft:ImportDraft;change:(value:ImportDraft)=>void}){
  const category=communityCategory(draft);
  function changeType(value:CommunityCategory){
    const episodic=["Série","Dorama","Anime"].includes(value);
    const marker=["Dorama","Curta","Documentário","Shorts"].includes(category);
    change({...draft,kind:value==="Anime"?"Anime":episodic?"Série":"Filme",
      genre:["Dorama","Curta","Documentário","Shorts"].includes(value)?value:marker?"":draft.genre,
      ...(value==="Filme"&&draft.durationMinutes!==undefined&&draft.durationMinutes<40?{durationMinutes:undefined}:{})});
  }
  const text=(field:"title"|"genre"|"seriesTitle"|"image",label:string)=><label>{label}
    <input data-focusable required={field==="title"||field==="seriesTitle"} maxLength={field==="image"?2048:field==="genre"?100:250}
      type={field==="image"?"url":"text"} value={draft[field]} onChange={e=>change({...draft,[field]:e.target.value})}/></label>;
  return <div className="vc-fields">
    <label>Tipo<select data-focusable value={category} onChange={e=>changeType(e.target.value as CommunityCategory)}>
      {["Filme","Série","Dorama","Anime","Curta","Documentário","Shorts"].map(v=><option key={v}>{v}</option>)}</select></label>
    {["Dorama","Curta","Documentário","Shorts"].includes(draft.genre)?<label>Gênero<input value={draft.genre} readOnly/></label>:text("genre","Gênero")}
    {draft.kind==="Filme"&&<label>Duração em minutos (opcional)<input data-focusable type="number" min="0.1" max="1440" step="any" value={draft.durationMinutes||""} onChange={e=>change({...draft,durationMinutes:Number(e.target.value)||undefined})}/></label>}
    {draft.kind!=="Filme"&&<>
      {text("seriesTitle","Nome da série ou anime")}
      <div className="vc-numbers">{(["season","episode"] as const).map(k=><label key={k}>{k==="season"?"Temporada":"Episódio"}
        <input data-focusable required type="number" min="1" value={draft[k]||""} onChange={e=>change({...draft,[k]:Number(e.target.value)})}/></label>)}</div>
    </>}
    {draft.kind!=="Filme"&&(draft.intro||draft.creditsStart!==undefined)&&<div className="vc-wide"><p>Marcações detectadas/confirmadas: {draft.intro&&"abertura "+draft.intro.start+"–"+draft.intro.end+" s. "}{draft.creditsStart!==undefined&&"créditos "+draft.creditsStart+" s."}</p><button type="button" className="secondary" onClick={()=>change({...draft,intro:undefined,creditsStart:undefined})}>Limpar marcações</button></div>}
    {text("title",draft.kind==="Filme"?"Título":"Título do episódio")}
    <label>Ano<input data-focusable type="number" min={1888} max={2100} value={draft.year||""} onChange={e=>change({...draft,year:Number(e.target.value)||undefined})}/></label>
    <div className="vc-wide">{text("image","Capa HTTPS (opcional)")}</div>
    {!!draft.metadataSources?.length&&<p className="vc-wide">Metadados: {draft.metadataSources.map((p,i)=><span key={p}>{i>0?" · ":""}<a style={{display:"inline"}} href={metadataLinks[p]} target="_blank" rel="noreferrer">{p}</a></span>)}</p>}
    <label className="vc-wide">Sinopse<textarea data-focusable rows={4} maxLength={4000} value={draft.description} onChange={e=>change({...draft,description:e.target.value})}/></label>
  </div>
}

function CommentReview({adminKey}:{adminKey:string}){
  const [list,setList]=useState<{id:string;clip:string;name:string;text:string}[]>([]);
  const [feedback,setFeedback]=useState("");
  async function review(id?:string){
    setFeedback("Atualizando…");
    try{
      const r=await apiFetch("/api/community?shorts=1&profile=default&moderate=1",{headers:{Authorization:"Bearer "+adminKey,"Content-Type":"application/json"},
        ...(id?{method:"POST",body:JSON.stringify({action:"delete",id})}:{})});
      if(!r.ok)throw Error();
      const data=await r.json();
      setList(data.list);setFeedback(data.list.length?"":"Nenhum comentário.");
    }catch{setFeedback("Não foi possível carregar os comentários.")}
  }
  return <details className="vc-panel" onToggle={e=>{if(e.currentTarget.open)void review()}}>
    <summary>Comentários dos Shorts</summary><p role="status">{feedback}</p>
    {list.map(c=><article key={c.id}><strong>{c.name}</strong><p>{c.text}</p>
      <div className="vc-line"><a target="_blank" rel="noreferrer" href={c.clip.startsWith("yt-")?"https://www.youtube.com/watch?v="+c.clip.slice(3):"/?short="+encodeURIComponent(c.clip)}>Abrir vídeo</a>
      <button className="secondary vc-remove" onClick={()=>{if(window.confirm("Excluir este comentário?"))void review(c.id)}}>Excluir comentário</button></div></article>)}
  </details>
}

export default function Community({adminKey,onPublish,shortMode=false}:{shortMode?:boolean;adminKey?:string;onPublish?:(c:SharedCatalog,modern:boolean)=>void}){
  const admin=adminKey!==undefined;
  const [uploadMode,setUploadMode]=useState(shortMode);
  const [batchMode,setBatchMode]=useState(false);
  const [storage,setStorage]=useState<"loading"|"ready"|"configuration"|"no-account"|"error">("loading");
  const available=storage==="ready";
  async function checkStorage(){
    setStorage("loading");
    try{
      const r=await storageRequest();
      setStorage(r.enabled?"ready":r.reason==="configuration"?"configuration":"no-account");
    }catch{setStorage("error")}
  }
  const [file,setFile]=useState<File>();
  const [sent,setSent]=useState(0);
  const [speed,setSpeed]=useState(0);
  const [transferring,setTransferring]=useState(false);
  const transfer=useRef<Transfer|undefined>(undefined);
  const prepared=useRef<File|undefined>(undefined);
  const [conversion,setConversion]=useState<number>();
  useEffect(()=>{
    if(!admin&&uploadMode)void checkStorage();
  },[admin,uploadMode]);
  useEffect(()=>{
    if(!transferring)return;
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=""};
    window.addEventListener("beforeunload",warn);
    return ()=>window.removeEventListener("beforeunload",warn);
  },[transferring]);
  const [rows,setRows]=useState<Submission[]>([]);
  const [filter,setFilter]=useState<ReviewFilter>("Pendente");
  const [batchReview,setBatchReview]=useState<string[]>([]);
  const [toast,setToast]=useState<{text:string;kind:"approved"|"rejected"}>();
  useEffect(()=>{if(toast){const t=setTimeout(()=>setToast(undefined),5500);return ()=>clearTimeout(t)}},[toast]);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [url,setUrl]=useState("");
  const [hint,setHint]=useState("");
  const [draft,setDraft]=useState<ImportDraft>();
  const [frame,setFrame]=useState<string>();
  const autoImage=useRef("");
  const [selected,select]=useState<Submission>();
  const [reason,setReason]=useState("");
  const [allowed,allow]=useState(false);
  async function run(fn:()=>Promise<void>){
    setBusy(true);setNotice("");
    try{await fn()}catch(e){setNotice((e as Error).message)}finally{setBusy(false)}
  }
  async function load(value:ReviewFilter=filter){setRows((await request(adminKey,undefined,value)).list)}
  useEffect(()=>{void run(()=>load())},[adminKey,filter]);
  function reset(){
    transfer.current=undefined;void releaseConvertedFile(prepared.current);prepared.current=undefined;setConversion(undefined);setSent(0);setSpeed(0);setDraft(undefined);setFrame(undefined);autoImage.current="";select(undefined);allow(false);setReason("");
  }
  const pending=useRef<number|undefined>(undefined);
  function identify(){
    clearTimeout(pending.current);
    void run(async()=>{
      if(uploadMode&&!file)throw Error("Escolha um arquivo de vídeo.");
      const [result,media]=await Promise.all([
        request(undefined,{action:"identify",...(uploadMode?{fileName:file?.name}:{url:normalizeLink(url)}),hint}),
        uploadMode&&file&&!isMkv(file.name)?inspectVideo(file):!uploadMode&&/\.(mp4|webm)(?:[?#]|$)/i.test(url)?inspectVideo(url):Promise.resolve({} as {duration?:number;frame?:string})
      ]);
      setFrame(media.frame);autoImage.current=result.draft.image||"";
      const cues=uploadMode&&file&&result.draft.kind!=="Filme"&&!shortMode?await identifyLocalChapters(file):{};
      setDraft({...result.draft,...mergeRecognizedCues(result.draft,cues),...(shortMode||!uploadMode&&/youtube\.com\/shorts\//i.test(url)?{kind:"Filme",genre:"Shorts"}:{}),durationMinutes:media.duration??result.draft.durationMinutes});
      setNotice(result.draft.image?"Dados identificados. Confira a capa e os detalhes.":media.frame?"Título identificado e capa extraída do vídeo.":"Confira os dados. A capa será buscada novamente na aprovação.");
    });
  }
  useEffect(()=>{
    if(admin||batchMode||draft||(uploadMode?!file:!url))return;
    if(!uploadMode)try{normalizeLink(url)}catch{return}
    const timer=pending.current=window.setTimeout(identify,900);
    return ()=>clearTimeout(timer);
  },[url,hint,admin,draft,file,uploadMode,batchMode]);
  function send(){
    void run(async()=>{
      if(draft?.genre==="Shorts"&&(draft.durationMinutes||0)>3)throw Error("Shorts devem ter até 3 minutos.");
      if(uploadMode){
        if(!file||!draft||!allowed)throw Error("Selecione o arquivo e confirme os direitos de compartilhamento.");
        const started=performance.now();
        setTransferring(true);
        try{
          if(isMkv(file.name)&&!prepared.current){
            setConversion(0);
            const {convertMkv}=await import("./mkvConvert");
            prepared.current=await convertMkv(file,setConversion);
          }
          setConversion(undefined);
          const outgoing=prepared.current||file;
          const convertedMedia=isMkv(file.name)?await inspectVideo(outgoing):undefined;
          const outgoingDraft={...draft,durationMinutes:convertedMedia?.duration??draft.durationMinutes};
          if(isMkv(file.name)&&outgoingDraft.genre==="Shorts"&&(!outgoingDraft.durationMinutes||outgoingDraft.durationMinutes>3))throw Error("Shorts devem ter até 3 minutos.");
          await transferFile(outgoing,outgoingDraft,transfer,n=>{
            setSent(n);setSpeed(n/Math.max(1,(performance.now()-started)/1000));
          },frame||convertedMedia?.frame);
        }finally{setTransferring(false);setConversion(undefined)}
        setFile(undefined);setUploadMode(false);
      }else await request(undefined,{action:"submit",draft,frame,authorized:allowed});
      reset();setUrl("");setHint("");await load();setNotice("Enviado para análise. Acompanhe em Meus envios.");
    });
  }
  async function recover(row:Submission,current:ImportDraft,localFrame?:string){
    const result=await request(adminKey,{action:"recover",id:row._id,created:row.created,draft:{...current,image:""},frame:localFrame});
    setDraft(result.draft);
    setRows(old=>old.map(r=>r._id===row._id?{...r,draft:result.draft}:r));
    setNotice(result.placeholder?"Não há uma capa oficial ou miniatura do vídeo disponível. Você pode extrair um quadro do arquivo original ou aprovar com uma capa provisória.":"Dados e capa atualizados. Confira a prévia e aprove.");
  }
  function openReview(row:Submission){
    reset();select(row);setDraft(row.draft);setNotice("");
    if(!row.draft.image)void run(()=>recover(row,row.draft));
  }
  function approveSelected(){
    const targets=rows.filter(row=>row.status==="Pendente"&&batchReview.includes(row._id));
    if(!targets.length||!window.confirm("Confirma que verificou os direitos, fonte e metadados de "+targets.length+" contribuições? Elas serão publicadas individualmente."))return;
    void run(async()=>{
      const failures:string[]=[];let approved=0;
      for(const row of targets){
        try{
          await request(adminKey,{action:"approve",id:row._id,created:row.created,draft:row.draft});
          approved++;
          setBatchReview(old=>old.filter(id=>id!==row._id));
        }catch(e){failures.push(row.draft.title+": "+(e as Error).message)}
      }
      reset();await load();
      if(approved&&onPublish){const loaded=await loadSharedCatalog({key:adminKey});onPublish(loaded.catalog,loaded.modern)}
      setNotice(approved+" aprovado(s). "+(failures.length?"Falhas: "+failures.join(" · "):"Todos os selecionados foram publicados."));
    });
  }
  function decide(action:"approve"|"reject"){
    if(!selected)return;
    void run(async()=>{
      const result=await request(adminKey,{action,id:selected._id,created:selected.created,draft,frame,reason});
      if(result.catalog)onPublish?.(result.catalog,false);
      let refreshFailed=false;
      if(result.catalogRevision!==undefined&&onPublish){
        try{const loaded=await loadSharedCatalog({key:adminKey});onPublish(loaded.catalog,loaded.modern)}catch{refreshFailed=true}
      }
      const text=action==="approve"?"Aprovado e publicado no catálogo.":"Envio recusado.";
      setToast({text,kind:action==="approve"?"approved":"rejected"});
      setRows(old=>old.filter(r=>r._id!==selected._id));
      reset();await load();setNotice(refreshFailed?text+" Atualize a lista do catálogo para ver a alteração.":text);
    });
  }
  return <div className="vc-community">
    {admin&&adminKey&&<CommentReview adminKey={adminKey}/>}
    {!admin&&<section className="vc-panel">
      <h2><CloudUpload/> {shortMode?"Enviar Short":"Enviar conteúdo"}</h2>
      {shortMode&&<p>Escolha um vídeo vertical de até 3 minutos. Ele ficará disponível após aprovação.</p>}
      <div className="vc-line vc-mode">
        <button type="button" data-focusable disabled={busy} aria-pressed={!uploadMode} onClick={()=>{if(uploadMode){reset();setFile(undefined);setUploadMode(false);setBatchMode(false);setNotice("")}}}><Link2 size={17}/> Compartilhar link</button>
        <button type="button" data-focusable disabled={busy} aria-pressed={uploadMode&&!batchMode} onClick={()=>{if(!uploadMode||batchMode){reset();setUrl("");setHint("");setUploadMode(true);setBatchMode(false);setNotice("")}}}><CloudUpload size={17}/> Enviar arquivo</button>
        {!shortMode&&<button type="button" data-focusable disabled={busy} aria-pressed={batchMode} onClick={()=>{if(!batchMode){reset();setFile(undefined);setUploadMode(true);setBatchMode(true);setNotice("")}}}><CloudUpload size={17}/> Enviar lote ou pasta</button>}
      </div>
      {!uploadMode&&<CommunitySources url={url}/>}
      {uploadMode&&!available&&<div className="vc-storage-status" role="status">
        <p>{storage==="loading"?"Consultando armazenamento…":storage==="configuration"?
          "O Google Drive ainda não está configurado. O administrador deve configurar as credenciais OAuth na Vercel e conectar uma conta em Admin → Armazenamento.":storage==="no-account"?
          "Nenhuma conta Google Drive ativa. Acesse Admin → Armazenamento, conecte uma conta e autorize o Google Drive.":
          "Não foi possível consultar o armazenamento. Verifique sua conexão e tente novamente."}</p>
        <button type="button" data-focusable className="secondary" disabled={storage==="loading"} onClick={()=>void checkStorage()}>Verificar armazenamento</button>
      </div>}
      {batchMode&&available&&<CommunityBatch identify={async(name,hint)=>(await request(undefined,{action:"identify",fileName:name,hint})).draft} onBusy={setBusy} onComplete={()=>load()}/>}
      {!batchMode&&(!uploadMode||available)&&<form onSubmit={e=>{e.preventDefault();if(!busy)draft?send():identify()}}>
        <fieldset disabled={busy||(uploadMode&&!available)}>
          {uploadMode?<div>
            <p>Vídeos MP4 ou WebM de até 5 GiB. {!shortMode&& "MKV até 10 GiB de entrada, com conversão automática conforme codecs e espaço disponível; saída até 5 GiB. "}O arquivo só será compartilhado após aprovação.</p>

            <label>Escolher vídeo<input data-focusable type="file" accept={shortMode?".mp4,.webm":".mp4,.webm,.mkv"} required disabled={!!transfer.current} onChange={e=>{
              reset();setNotice("");setHint("");
              const chosen=e.target.files?.[0];

              if(chosen&&(!(shortMode?/\.(mp4|webm)$/i:/\.(mp4|webm|mkv)$/i).test(chosen.name)||chosen.size>(isMkv(chosen.name)?smartMkvLimit:5*1024**3)||!chosen.size||chosen.name.length>234)){
                e.target.value="";setFile(undefined);setNotice("Escolha um vídeo válido, com nome de até 234 caracteres e dentro do limite indicado.");return;
              }
              setFile(chosen);
            }}/></label>
          </div>:<label>Link do vídeo<input id="vc-link" aria-describedby="vc-help" data-focusable required type="url" maxLength={2048} placeholder="https://…" value={url}
            onChange={e=>{setUrl(e.target.value);reset()}}/></label>}
          <label>Nome do arquivo ou da obra (opcional)<input data-focusable maxLength={250} disabled={!!transfer.current} placeholder="Ex. Minha série S01E03" value={hint}
            onChange={e=>{setHint(e.target.value);reset()}}/></label>
          {!draft?<button data-focusable className="primary"><Sparkles size={18}/> Identificar conteúdo</button>:<>
            <fieldset disabled={!!transfer.current}><Fields draft={draft} change={setDraft}/>
              <Artwork draft={draft} frame={frame} useFrame={()=>setDraft({...draft,image:""})} onError={()=>{if(frame&&draft.image===autoImage.current)setDraft({...draft,image:""})}}/>
            </fieldset>
            {uploadMode&&<p className="vc-wide">Destino: Velyon Comunidade / {uploadFolders(draft).join(" / ")}</p>}
            <label className="vc-check"><input data-focusable required type="checkbox" checked={allowed} onChange={e=>allow(e.target.checked)}/>
              Tenho autorização para compartilhar este vídeo e publicar o link no catálogo.</label>
            <button data-focusable className="primary">{transfer.current?"Retomar envio":"Enviar para análise"}</button>
            {conversion!==undefined&&<div role="status"><progress max={100} value={conversion} aria-label="Conversão MKV"/><p>Convertendo MKV para MP4… {conversion}%</p></div>}
            {file&&conversion===undefined&&(transferring||transfer.current)&&<div role="status">
              <progress max={prepared.current?.size||file.size} value={sent} aria-label="Progresso do envio"/>
              <p>{Math.floor(sent/(prepared.current?.size||file.size)*100)}% · {(speed/1e6).toFixed(1)} MB/s · {sent===(prepared.current?.size||file.size)?"Confirmando no Drive…":"Mantenha esta tela aberta."}</p>
            </div>}
          </>}
        </fieldset>
      </form>}
    </section>}
    <p role="status">{busy?"Aguarde…":notice}</p>
    <section className="vc-panel">
      <div className="vc-line"><h2>{admin?"Contribuições":"Meus envios"}</h2>
        <button data-focusable className="secondary" disabled={busy} onClick={()=>void run(load)}>Atualizar</button></div>
      {admin&&<div className="vc-review-filters" role="group" aria-label="Filtrar contribuições">
        {(["Pendente","Aprovado","Recusado","Todos"] as const).map(value=><button key={value} type="button" data-focusable disabled={busy} aria-pressed={filter===value}
          onClick={()=>{reset();setRows([]);setBatchReview([]);setFilter(value)}}>{value==="Todos"?"Todos":statusInfo[value].label}</button>)}
      </div>}
      {!busy&&!rows.length&&<p>{admin?(filter==="Pendente"?"Nenhum envio aguardando revisão.":"Nenhum envio nesta situação."):"Seus envios e o resultado da análise aparecerão aqui."}</p>}
      {admin&&rows.some(r=>r.status==="Pendente")&&<div className="vc-line vc-batch-review">
        <span>{batchReview.length} selecionado(s) para aprovação</span>
        <button type="button" className="secondary" disabled={busy||!batchReview.length} onClick={approveSelected}>Aprovar selecionados</button>
      </div>}
      {rows.map(row=><article key={row._id}>
        <div className="vc-submission">
          <SubmissionCover row={row} adminKey={adminKey}/>
          <div className="vc-submission-info"><strong>{row.draft.seriesTitle?row.draft.seriesTitle+" · ":""}{row.draft.title}</strong>
            <StatusBadge status={row.status}/>
            <p>{new Date(row.created).toLocaleDateString("pt-BR")}{row.draft.genre?" · "+row.draft.genre:""}</p>{row.reason&&<p>Motivo: {row.reason}</p>}</div>
          {admin&&row.status==="Pendente"&&<>
            <label className="vc-check"><input type="checkbox" disabled={busy} checked={batchReview.includes(row._id)} onChange={e=>setBatchReview(old=>e.target.checked?[...old,row._id]:old.filter(id=>id!==row._id))}/> Selecionar</label>
            <button data-focusable disabled={busy} className="secondary" onClick={()=>openReview(row)}>Revisar</button>
          </>}
        </div>
        {admin&&row._id===selected?._id&&draft&&<fieldset disabled={busy}>
          <a href={draft.url} rel="noopener noreferrer" target="_blank"><Link2 size={16}/> Conferir fonte · {new URL(draft.url).hostname}</a>
          {row.managed&&<p>Arquivo privado em {row.managed.email||row.managed.account}. Abra a fonte com a conta de destino. Ao aprovar, qualquer pessoa com o link poderá assistir. A recusa mantém o arquivo privado.</p>}
          <p>O colaborador declarou ter autorização para compartilhar. Confira a fonte, os direitos e a capa antes de publicar.</p>
          <Fields draft={draft} change={setDraft}/>
          <Artwork draft={draft} frame={frame} rowId={row._id} adminKey={adminKey} useFrame={()=>setDraft({...draft,image:""})}/>
          <div className="vc-line vc-cover-tools">
            <button type="button" data-focusable className="secondary" onClick={()=>void run(()=>recover(row,draft,frame))}><Sparkles size={16}/> Buscar dados e capa</button>
            <label className="vc-file-cover">Extrair capa do arquivo original<input type="file" accept=".mp4,.webm" data-focusable onChange={e=>{
              const chosen=e.target.files?.[0];
              e.target.value="";if(!chosen)return;
              void run(async()=>{const media=await inspectVideo(chosen);if(!media.frame)throw Error("Não foi possível extrair um quadro desse arquivo.");setFrame(media.frame);setDraft({...draft,image:""});setNotice("Quadro extraído. Confira a prévia e aprove.")});
            }}/></label>
          </div>
          <label>Motivo da recusa (opcional)<input data-focusable maxLength={300} value={reason} onChange={e=>setReason(e.target.value)}/></label>
          <div className="vc-line"><button data-focusable className="secondary" onClick={()=>decide("reject")}>Recusar</button>
            <button data-focusable className="primary" onClick={()=>decide("approve")}>Aprovar e publicar</button></div>
        </fieldset>}
      </article>)}
    </section>
    {toast&&createPortal(<div role="status" className={"vc-toast vc-toast-"+toast.kind}>
      {toast.kind==="approved"?<CheckCircle2 size={24}/>:<XCircle size={24}/>}<div><strong>{toast.kind==="approved"?"Conteúdo aprovado":"Conteúdo recusado"}</strong><span>{toast.text}</span></div>
      <button type="button" aria-label="Fechar notificação" onClick={()=>setToast(undefined)}><X size={18}/></button>
    </div>,document.body)}
  </div>
}
