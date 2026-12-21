import {useLiveHealth,freshLive,liveLabels} from "../liveHealth";
import {useEffect,useMemo,useRef,useState} from "react";
import {Activity,ShieldCheck,AlertTriangle,RefreshCw,Link2} from "lucide-react";
import {version} from "../../package.json";
import {apiFetch} from "../apiBase";
import {loadSharedCatalog} from "../catalogClient";
import {catalogProtocolVersion} from "../catalogProtocol";
import {inspectCatalog,playbackAlerts,youtubeCandidates,validateManifest,validateCatalogPage,probeLimit,type Check,type LinkCheck,type HealthState} from "../guardian";
import {readPlaybackMetrics} from "../playbackMetrics";
import {readCatalogHealth} from "../catalogHealth";
import {summarizeSources,validateTelemetry,type SourceSummary} from "../sourceTelemetry";
import {tvPlatform} from "../tvPlatform";
import {centralMonitorEnabled} from "../centralPlaybackMetrics";
import type {SharedCatalog} from "../sharedCatalog";
import "./guardian.css";

const labels:Record<HealthState,string>={ok:"Normal",attention:"Atenção",unavailable:"Problema",unknown:"Não confirmado"};
function Status({state}:{state:HealthState}){return <span className={"guardian-status "+state}>{labels[state]}</span>}
function localRows(){
  return summarizeSources(readPlaybackMetrics().flatMap(event=>{
    try{return validateTelemetry([{...event,platform:tvPlatform()?"TV":/Android|iPhone|iPad/i.test(navigator.userAgent)?"Celular":"Web",source:event.source||"Fonte desconhecida"}]);}catch{return [];}
  }));
}
export default function Guardian({catalog,adminKey}:{catalog:SharedCatalog;adminKey:string}){
  const [checks,setChecks]=useState<Check[]>([]),[checked,setChecked]=useState<number|null>(null);
  const [busy,setBusy]=useState(false),[refresh,setRefresh]=useState(0);
  const [local,setLocal]=useState(localRows),[session,setSession]=useState(readCatalogHealth);
  const [central,setCentral]=useState<SourceSummary[]|null>(null);
  const [audit,setAudit]=useState(()=>inspectCatalog(catalog)),[auditState,setAuditState]=useState("Revisão carregada no painel");
  const [auditing,setAuditing]=useState(false),[probeBusy,setProbeBusy]=useState(false),[probeMessage,setProbeMessage]=useState("");
  const [selected,setSelected]=useState<string[]>([]),[results,setResults]=useState<LinkCheck[]>([]);
  const [page,setPage]=useState(0);
  const requests=useRef<AbortController|null>(null);
  const auditRequest=useRef<AbortController|null>(null),probeRequest=useRef<AbortController|null>(null);
  const candidates=useMemo(()=>youtubeCandidates(catalog.items),[catalog.items]);
  const currentPage=Math.min(page,Math.max(0,Math.ceil(candidates.length/20)-1));
  const resultMap=useMemo(()=>new Map(results.map(r=>[r.id,r])),[results]);
  useEffect(()=>{setAudit(inspectCatalog(catalog));setAuditState("Revisão carregada no painel");setResults([]);setSelected([]);setProbeMessage("");setPage(0);auditRequest.current?.abort();probeRequest.current?.abort();setAuditing(false);setProbeBusy(false)},[catalog]);
  useEffect(()=>{
    let stopped=false;
    async function run(){
      if(stopped||document.hidden||requests.current)return;
      const controller=new AbortController();requests.current=controller;setBusy(true);
      const check=async(name:string,path:string,validate:(data:any)=>string):Promise<Check>=>{
        const start=performance.now();
        try{
          const response=await apiFetch(path,{method:"GET",cache:"no-store",signal:AbortSignal.any([controller.signal,AbortSignal.timeout(12000)]),
            ...(path.startsWith("/api/")&&{headers:{Accept:catalogProtocolVersion}})});
          if(!response.ok||response.redirected)throw Error();
          const detail=validate(await response.json());
          return {name,state:detail.startsWith("Versão diferente")||detail.startsWith("Revisão zero")?"attention":"ok",detail,ms:Math.round(performance.now()-start)};
        }catch{return {name,state:"unavailable",detail:"Resposta não confirmada",ms:Math.round(performance.now()-start)};}
      };
      const rows=await Promise.all([
        check("Aplicação","/android-update.json",data=>validateManifest(data,version)?"Versão "+version+" acessível":"Versão diferente da interface"),
        check("API do catálogo","/api/catalog-shared",data=>{const revision=validateCatalogPage(data);return revision===0?"Revisão zero — catálogo não confirmado":"Revisão "+revision+" acessível"}),
      ]);
      let remote:SourceSummary[]|null=null;
      if(centralMonitorEnabled){
        try{const response=await apiFetch("/api/source-monitor",{headers:{Authorization:"Bearer "+adminKey},cache:"no-store",signal:AbortSignal.any([controller.signal,AbortSignal.timeout(8000)])});
        const data=await response.json();if(response.ok&&Array.isArray(data.rows))remote=data.rows.slice(0,100);}catch{}
      }
      if(!stopped&&!controller.signal.aborted){setChecks(rows);setChecked(Date.now());setLocal(localRows());setSession(readCatalogHealth());setCentral(remote);setBusy(false);}
      if(requests.current===controller)requests.current=null;
    }
    void run();const timer=window.setInterval(run,60000);
    document.addEventListener("visibilitychange",run);window.addEventListener("online",run);
    return()=>{stopped=true;window.clearInterval(timer);document.removeEventListener("visibilitychange",run);window.removeEventListener("online",run);requests.current?.abort();requests.current=null;};
  },[adminKey,refresh]);
  useEffect(()=>()=>{auditRequest.current?.abort();probeRequest.current?.abort()},[]);
  async function fullAudit(){
    if(auditing)return;const controller=new AbortController();auditRequest.current=controller;setAuditing(true);
    try{const {catalog:fresh}=await loadSharedCatalog({key:adminKey,signal:controller.signal});
      if(!controller.signal.aborted){setAudit(inspectCatalog(fresh));setAuditState("Revisão relida da API, sem alterações");}
    }catch{if(!controller.signal.aborted)setAuditState("Não foi possível confirmar a integridade da revisão atual.");}
    finally{if(!controller.signal.aborted)setAuditing(false);}
  }
  async function probe(){
    if(!selected.length||probeBusy)return;const controller=new AbortController();probeRequest.current=controller;setProbeBusy(true);setProbeMessage("");
    try{const r=await apiFetch("/api/guardian",{method:"POST",headers:{Authorization:"Bearer "+adminKey,"Content-Type":"application/json"},body:JSON.stringify({ids:selected}),cache:"no-store",signal:AbortSignal.any([controller.signal,AbortSignal.timeout(18000)])});
      const data=await r.json();if(!r.ok||!Array.isArray(data.rows))throw Error();
      if(!controller.signal.aborted){setResults(old=>[...old.filter(x=>!selected.includes(x.id)),...data.rows]);setProbeMessage("Consulta concluída. Metadados acessíveis não garantem reprodução.");}
    }catch{if(!controller.signal.aborted)setProbeMessage("Consulta indisponível. Nenhum link foi alterado.");}
    finally{if(!controller.signal.aborted)setProbeBusy(false);}
  }
  const liveRows=freshLive(useLiveHealth());
  const alerts=playbackAlerts(central??local);
  const issues=checks.filter(c=>c.state!=="ok").length;
  return <section className="guardian" aria-label="Velyon Guardian">
    <header className="guardian-head"><div><h2><ShieldCheck size={24}/> Velyon Guardian</h2><p className="adm-muted">Saúde do sistema · somente leitura</p></div><button data-focusable className="adm-btn" disabled={busy} onClick={()=>setRefresh(n=>n+1)}><RefreshCw size={16}/> Verificar agora</button></header>
    <section className="guardian-grid" aria-label="Disponibilidade">
      {checks.length?checks.map(c=><article key={c.name}><h3><Activity size={17}/>{c.name}</h3><Status state={c.state}/><strong>{c.ms} ms</strong><small>{c.detail}</small></article>):<article><h3>Disponibilidade</h3><p role="status">Verificando…</p></article>}
      <article><h3>Integridade</h3><Status state={audit.attention||auditState.startsWith("Não foi possível")?"attention":"ok"}/><strong>{audit.total.toLocaleString("pt-BR")}</strong><small>Conteúdos · revisão {audit.revision}</small></article>
      <article><h3>Reprodução</h3><Status state={alerts.length?"attention":"unknown"}/><strong>{alerts.length}</strong><small>Fontes com ocorrências {central?"centralizadas":"neste aparelho"}</small></article>
    </section>
    <p className="adm-muted">Atualização automática a cada minuto enquanto esta aba estiver aberta. {checked?"Última verificação: "+new Date(checked).toLocaleTimeString("pt-BR"):"Aguardando primeira verificação."}</p>
    {(issues>0||audit.attention||auditState.startsWith("Não foi possível")||alerts.length>0)&&<p className="guardian-alert" role="status"><AlertTriangle size={18}/> Há sinais que precisam de revisão. Nenhum conteúdo foi removido.</p>}
    <section className="guardian-panel"><div className="guardian-head"><h3>Integridade do catálogo</h3><button data-focusable className="adm-btn" disabled={auditing} onClick={()=>void fullAudit()}>{auditing?"Revalidando…":"Revalidar catálogo"}</button></div>
      <p role="status">{auditState}</p><dl>{Object.entries({"IDs repetidos":audit.repeatedIds,"Episódios repetidos":audit.repeatedEpisodes,"Fontes repetidas":audit.repeatedSources,"Links inválidos":audit.invalidLinks,"Destaques ausentes":audit.missingFeatured,"Aprovados no Kids":audit.kids}).map(([label,count])=><div key={label}><dt>{label}</dt><dd>{count}</dd></div>)}</dl><p className="adm-muted">A auditoria verifica o snapshot validado da API, não a consistência interna das coleções MongoDB.</p>
    </section>
    <section className="guardian-panel"><h3>TV ao Vivo — sinais recentes</h3><p className="adm-muted">Observações deste aparelho nos últimos 30 minutos. Live encontrada não confirma reprodução; nenhum canal é sondado sem solicitação.</p>{liveRows.length?<div className="guardian-table"><table><thead><tr><th>Canal</th><th>Fonte</th><th>Resultado</th><th>Consulta</th></tr></thead><tbody>{liveRows.map(row=><tr key={row.id+":"+row.sourceId}><th>{row.title}</th><td>{row.source??"YouTube / não informada"}</td><td>{liveLabels[row.state]}</td><td>{new Date(row.at).toLocaleTimeString("pt-BR")}</td></tr>)}</tbody></table></div>:<p>Nenhuma observação recente de canais.</p>}</section>
    <section className="guardian-panel"><h3>Alertas de reprodução</h3><p className="adm-muted">{central?"Amostras centrais dos últimos 7 dias.":"Amostras locais dos últimos 100 eventos; monitor central não confirmado."} Falhas repetidas indicam prioridade de investigação, não indisponibilidade comprovada.</p>
      <p>Catálogo nesta sessão: {session.successes} leituras concluídas · {session.failures} falhas</p>
      {alerts.length? <div className="guardian-table"><table><thead><tr><th>Fonte</th><th>Inícios</th><th>Falhas</th><th>Interrupções</th><th>Prioridade</th></tr></thead><tbody>{alerts.map(row=><tr key={(row.platform??"")+row.source}><th>{row.source}{central&&" · "+row.platform}</th><td>{row.starts}</td><td>{row.failures}</td><td>{row.stalls}</td><td>{row.state==="unavailable"?"Alta":"Revisar"}</td></tr>)}</tbody></table></div>:<p>Sem ocorrências registradas. Não significa que todas as fontes funcionem.</p>}
    </section>
    <section className="guardian-panel"><div className="guardian-head"><h3><Link2 size={18}/> Diagnóstico de links YouTube</h3><button data-focusable className="adm-btn" disabled={!selected.length||probeBusy} onClick={()=>void probe()}>{probeBusy?"Consultando…":"Verificar selecionados ("+selected.length+"/8)"}</button></div>
      <p className="adm-muted">Consulta de metadados do provedor, em lotes de até oito. Links Drive, TeraBox e diretos usam os sinais de reprodução; não são sondados remotamente.</p>
      <div className="guardian-table"><table><thead><tr><th>Selecionar vídeo</th><th>Resultado</th></tr></thead><tbody>{candidates.slice(currentPage*20,currentPage*20+20).map(item=><tr key={item.youtubeId}><td><label><input data-focusable type="checkbox" checked={selected.includes(item.youtubeId!)} disabled={probeBusy||(!selected.includes(item.youtubeId!)&&selected.length>=probeLimit)} onChange={()=>setSelected(old=>old.includes(item.youtubeId!)?old.filter(id=>id!==item.youtubeId):[...old,item.youtubeId!])}/> {item.title}</label></td><td>{resultMap.has(item.youtubeId!)?<><Status state={resultMap.get(item.youtubeId!)!.state}/> <small>{resultMap.get(item.youtubeId!)!.detail}</small></>:"Não verificado"}</td></tr>)}</tbody></table></div>
      <nav className="adm-pager" aria-label="Paginação Guardian"><span>{candidates.length} vídeos YouTube</span><button data-focusable disabled={!currentPage} onClick={()=>setPage(currentPage-1)}>Anterior</button><span>{currentPage+1} / {Math.max(1,Math.ceil(candidates.length/20))}</span><button data-focusable disabled={(currentPage+1)*20>=candidates.length} onClick={()=>setPage(currentPage+1)}>Próxima</button></nav><p role="status">{probeMessage}</p>
    </section>
  </section>
}
