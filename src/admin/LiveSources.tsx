import {apiFetch} from "../apiBase";
import type {SourceSummary} from "../sourceTelemetry";
import {sourceKey} from "../sourcePreference";
import {useEffect,useMemo,useState} from "react";
import {currentLivePriorities,editLivePriority,livePriorityChannel} from "../sharedLivePriority";
import {refreshLivePriorities,saveLivePriorities} from "../livePriorityClient";
import type {Item} from "../catalog";
import {sourcesFor,resetLiveSource} from "../sources";
import {directSelectedItem} from "../selectedLive";
import {freshLive,liveLabels,useLiveHealth} from "../liveHealth";

export default function LiveSources({adminKey,items,refresh,onPlay}:{adminKey:string;items:Item[];refresh:()=>Promise<void>;onPlay:(i:Item)=>void}){
 const [query,setQuery]=useState(""),[page,setPage]=useState(0),[revision,setRevision]=useState(0),[busy,setBusy]=useState(false);
 const [shared,setShared]=useState(currentLivePriorities),[message,setMessage]=useState(""),[saving,setSaving]=useState(false),[available,setAvailable]=useState(false);
 useEffect(()=>{let active=true;void refreshLivePriorities(true).then(()=>{if(active){setShared(currentLivePriorities());setAvailable(true);setRevision(n=>n+1)}}).catch(()=>{if(active)setMessage("Prioridades compartilhadas indisponíveis.")});return()=>{active=false}},[]);
 async function prioritize(item:Item,url?:string){
  const channel=livePriorityChannel(item);if(!channel||saving||!available)return;
  setSaving(true);setMessage("");
  try{setShared(await saveLivePriorities(adminKey,editLivePriority(currentLivePriorities(),channel,url?sourceKey(url):undefined)));setRevision(n=>n+1);setMessage("Prioridade compartilhada atualizada.")}
  catch(e){setShared(currentLivePriorities());setMessage(e instanceof Error?e.message:"Não foi possível salvar.");}
  finally{setSaving(false)}
 }
 const [central,setCentral]=useState<SourceSummary[]>([]);
 useEffect(()=>{let active=true;const load=async()=>{try{const r=await apiFetch("/api/source-monitor",{headers:{Authorization:"Bearer "+adminKey},cache:"no-store",signal:AbortSignal.timeout(8000)});const data=await r.json();if(active&&r.ok&&Array.isArray(data.rows))setCentral(data.rows.slice(0,100));}catch{}};void load();const timeout=setInterval(load,60000);return()=>{active=false;clearInterval(timeout)}},[adminKey]);
 const observations=freshLive(useLiveHealth());
 const rows=useMemo(()=>items.filter(i=>i.kind==="Canal"&&!i.demo&&i.title.toLowerCase().includes(query.toLowerCase())).map(i=>({item:i,urls:sourcesFor(directSelectedItem(i)||i,"web")})),[items,query,revision]);
 const p=Math.min(page,Math.max(0,Math.ceil(rows.length/20)-1));
 return <section className="guardian-panel" aria-label="Fontes alternativas de TV">
 <h3>MultiSource</h3><p className="adm-muted">Fontes disponíveis neste dispositivo. A reprodução é a confirmação do sinal; uma lista atualizada não garante disponibilidade. A prioridade compartilhada vale para todos os dispositivos; falhas locais continuam acionando alternativas.</p>
 <div className="guardian-head"><label>Buscar canal <input data-focusable value={query} onChange={e=>{setQuery(e.target.value);setPage(0)}}/></label><button data-focusable className="adm-btn" disabled={busy} onClick={()=>{setBusy(true);void refresh().finally(()=>{setBusy(false);setRevision(n=>n+1)})}}>{busy?"Atualizando…":"Atualizar listas"}</button></div>
 <p role="status">{message}</p><p>{rows.length} canais · {rows.filter(r=>r.urls.length>1).length} com alternativas diretas</p>
 <div className="guardian-table"><table><thead><tr><th>Canal</th><th>Ordem das fontes</th><th>Ações</th></tr></thead><tbody>{rows.slice(p*20,p*20+20).map(({item,urls})=><tr key={item.id}><th>{item.title}</th><td>{urls.map((url,i)=>{const host=new URL(url).hostname;const recent=observations.find(r=>r.id===item.id&&r.sourceId===sourceKey(url));const totals=central.filter(r=>r.channel===item.id.toLowerCase()&&r.sourceId===sourceKey(url));const counts=totals.length? " · 7d: "+totals.reduce((n,r)=>n+r.starts,0)+" reproduções / "+totals.reduce((n,r)=>n+r.failures,0)+" falhas":"";const chosen=shared.rows.some(r=>r.channel===livePriorityChannel(item)&&r.sourceId===sourceKey(url));return <div key={url}>{i+1}. {host}{recent?" · "+liveLabels[recent.state]:""}{counts} {chosen?" · Prioridade compartilhada":<button data-focusable className="adm-btn" disabled={!available||saving||urls.length<2} onClick={()=>void prioritize(item,url)}>Priorizar</button>}</div>})}{item.selectedLiveId&&<div>YouTube · live atual</div>}{!urls.length&&!item.selectedLiveId&&<div>Player incorporado, se disponível</div>}</td><td><button data-focusable className="adm-btn" onClick={()=>onPlay(item)}>Testar</button> <button data-focusable className="adm-btn" disabled={!urls.length} onClick={()=>{resetLiveSource(item.id);setRevision(n=>n+1)}}>Redefinir prioridade local</button> <button data-focusable className="adm-btn" disabled={!available||saving||!shared.rows.some(r=>r.channel===livePriorityChannel(item))} onClick={()=>void prioritize(item)}>Limpar compartilhada</button></td></tr>)}</tbody></table></div>
 <nav className="adm-pager" aria-label="Paginação MultiSource"><button data-focusable disabled={!p} onClick={()=>setPage(p-1)}>Anterior</button><span>{p+1} / {Math.max(1,Math.ceil(rows.length/20))}</span><button data-focusable disabled={(p+1)*20>=rows.length} onClick={()=>setPage(p+1)}>Próxima</button></nav>
 </section>;
}
