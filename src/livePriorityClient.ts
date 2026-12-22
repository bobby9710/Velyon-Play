import {apiFetch} from "./apiBase";
import {replaceLivePriorities,type LivePrioritySnapshot} from "./sharedLivePriority";
const path="/api/source-monitor?mode=live-priorities";
let last=0, pending:Promise<LivePrioritySnapshot>|undefined;
export function refreshLivePriorities(force=false){
 if(pending)return pending;
 if(!force&&Date.now()-last<60000)return Promise.resolve(undefined);
 pending=(async()=>{
  const r=await apiFetch(path,{cache:"no-store",signal:AbortSignal.timeout(8000)});
  if(!r.ok)throw Error("Prioridades compartilhadas indisponíveis");
  const data=replaceLivePriorities(await r.json());last=Date.now();return data;
 })().finally(()=>{pending=undefined});
 return pending;
}
export async function saveLivePriorities(adminKey:string,data:LivePrioritySnapshot){
 const r=await apiFetch(path,{method:"PUT",headers:{Authorization:"Bearer "+adminKey,"Content-Type":"application/json"},body:JSON.stringify(data),signal:AbortSignal.timeout(10000)});
 if(r.status===409){await refreshLivePriorities(true);throw Error("Prioridades alteradas por outro administrador. Tente novamente.")}
 if(!r.ok)throw Error("Não foi possível salvar as prioridades compartilhadas");
 return replaceLivePriorities(await r.json());
}
