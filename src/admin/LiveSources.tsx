import {sourceKey} from "../sourcePreference";
import {useMemo,useState} from "react";
import type {Item} from "../catalog";
import {sourcesFor,resetLiveSource} from "../sources";
import {directSelectedItem} from "../selectedLive";
import {freshLive,liveLabels,useLiveHealth} from "../liveHealth";

export default function LiveSources({items,refresh,onPlay}:{items:Item[];refresh:()=>Promise<void>;onPlay:(i:Item)=>void}){
 const [query,setQuery]=useState(""),[page,setPage]=useState(0),[revision,setRevision]=useState(0),[busy,setBusy]=useState(false);
 const observations=freshLive(useLiveHealth());
 const rows=useMemo(()=>items.filter(i=>i.kind==="Canal"&&!i.demo&&i.title.toLowerCase().includes(query.toLowerCase())).map(i=>({item:i,urls:sourcesFor(directSelectedItem(i)||i,"web")})),[items,query,revision]);
 const p=Math.min(page,Math.max(0,Math.ceil(rows.length/20)-1));
 return <section className="guardian-panel" aria-label="Fontes alternativas de TV">
 <h3>MultiSource</h3><p className="adm-muted">Fontes disponíveis neste dispositivo. A reprodução é a confirmação do sinal; uma lista atualizada não garante disponibilidade. A preferência é local e pode ser redefinida.</p>
 <div className="guardian-head"><label>Buscar canal <input data-focusable value={query} onChange={e=>{setQuery(e.target.value);setPage(0)}}/></label><button data-focusable className="adm-btn" disabled={busy} onClick={()=>{setBusy(true);void refresh().finally(()=>{setBusy(false);setRevision(n=>n+1)})}}>{busy?"Atualizando…":"Atualizar listas"}</button></div>
 <p>{rows.length} canais · {rows.filter(r=>r.urls.length>1).length} com alternativas diretas</p>
 <div className="guardian-table"><table><thead><tr><th>Canal</th><th>Ordem das fontes</th><th>Ações</th></tr></thead><tbody>{rows.slice(p*20,p*20+20).map(({item,urls})=><tr key={item.id}><th>{item.title}</th><td>{urls.map((url,i)=>{const host=new URL(url).hostname;const recent=observations.find(r=>r.id===item.id&&r.sourceId===sourceKey(url));return <div key={url}>{i+1}. {host}{recent?" · "+liveLabels[recent.state]:""}</div>})}{item.selectedLiveId&&<div>YouTube · live atual</div>}{!urls.length&&!item.selectedLiveId&&<div>Player incorporado, se disponível</div>}</td><td><button data-focusable className="adm-btn" onClick={()=>onPlay(item)}>Testar</button> <button data-focusable className="adm-btn" disabled={!urls.length} onClick={()=>{resetLiveSource(item.id);setRevision(n=>n+1)}}>Redefinir prioridade</button></td></tr>)}</tbody></table></div>
 <nav className="adm-pager" aria-label="Paginação MultiSource"><button data-focusable disabled={!p} onClick={()=>setPage(p-1)}>Anterior</button><span>{p+1} / {Math.max(1,Math.ceil(rows.length/20))}</span><button data-focusable disabled={(p+1)*20>=rows.length} onClick={()=>setPage(p+1)}>Próxima</button></nav>
 </section>;
}
