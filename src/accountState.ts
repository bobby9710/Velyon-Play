import { apiFetch } from "./apiBase";
import { currentAccount } from "./account";
import { readAvatar } from "./profileIdentity";
import { gamesAccountAccept, accountStateKey, equalAccountValues, mergeAccountValues, validateAccountValues, type AccountState, type AccountValues } from "./accountStateData";

const prefix=(account:string)=>"velyon-account:"+account+":";
const baseline=(account:string)=>prefix(account)+"account-state-baseline-v1";
let enabledAccount:string|null=null;
let pending:Promise<void>|null=null;
const readLocal=(account:string)=>{
  const start=prefix(account), values:AccountValues={};
  for(let i=0;i<localStorage.length;i++){
    const key=localStorage.key(i);
    if(!key?.startsWith(start))continue;
    const name=key.slice(start.length); let value=localStorage.getItem(key);
    if(value!==null&&accountStateKey(name)){
      try{
        if(name==="velyon-profiles"){
          // Older versions stored arbitrary image selections. Preserve the profile even
          // when its former image is no longer allowed.
          const entries=JSON.parse(value);
          if(Array.isArray(entries))value=JSON.stringify(entries.map(p=>({...p,avatar:readAvatar(p?.avatar,p?.kids===true)})));
        }
        validateAccountValues({[name]:value});values[name]=value;
      }catch{/* Retain invalid old data locally; do not upload it. */}
    }
  }
  return values;
};
function readBase(account:string):AccountValues|null{
  try{return validateAccountValues(JSON.parse(localStorage.getItem(baseline(account))||"null"))}catch{return null}
}
function apply(account:string,values:AccountValues,old:AccountValues){
  // A stale device may have a different ID for the same single Kids profile.
  // Preserve the parental boundary when reconciling that identity.
  const active=prefix(account)+"velyon-active-profile";
  try{
    const was=JSON.parse(old["velyon-profiles"]||"[]").find((p:{id:string;kids?:boolean})=>p.id===localStorage.getItem(active));
    const kids=JSON.parse(values["velyon-profiles"]||"[]").find((p:{kids?:boolean})=>p.kids);
    if(was?.kids && kids && was.id!==kids.id)localStorage.setItem(active,kids.id);
  }catch{}
  for(const key of Object.keys(old))if(!(key in values))localStorage.removeItem(prefix(account)+key);
  for(const [key,value] of Object.entries(values))localStorage.setItem(prefix(account)+key,value);
  localStorage.setItem(baseline(account),JSON.stringify(values));
}
function parseState(data:unknown):AccountState{
  const state=data as AccountState;
  if(!Number.isSafeInteger(state?.revision)||state.revision<1)throw new Error("Resposta de sincronização inválida.");
  return {revision:state.revision,values:validateAccountValues(state.values)};
}
async function request(state?:AccountState){
  const response=await apiFetch("/api/account?action=state",{method:state?"POST":"GET",cache:"no-store",signal:AbortSignal.timeout(12000),
    headers:{"Accept":gamesAccountAccept,...(state&&{"Content-Type":"application/json"})},...(state&&{body:JSON.stringify(state)})});
  if(!response.ok&&response.status!==409)throw new Error("Não foi possível sincronizar a conta. Tente novamente.");
  return {state:parseState(await response.json()), conflict:response.status===409};
}
async function synchronize(account:string,initial?:AccountState){
  let remote=initial??(await request()).state;
  const base=readBase(account), before=readLocal(account);
  if(!base && Object.keys(before).length && !localStorage.getItem(prefix(account)+"account-state-migration-v1"))
    localStorage.setItem(prefix(account)+"account-state-migration-v1",JSON.stringify(before));
  for(let attempt=0;attempt<4;attempt++){
    const merged=mergeAccountValues(base,before,remote.values);
    if(!equalAccountValues(merged,remote.values)){
      const result=await request({revision:remote.revision,values:merged});
      remote=result.state;
      if(result.conflict)continue;
    }
    if(currentAccount()!==account)return;
    // Keep edits made while the network request was in flight for the next flush.
    const latest=readLocal(account);
    const values=mergeAccountValues(before,latest,remote.values);
    if(!equalAccountValues(latest,values)) {
      apply(account,values,latest);
      window.dispatchEvent(new Event("velyon-account-state"));
    }
    localStorage.setItem(baseline(account),JSON.stringify(remote.values));
    return;
  }
  throw new Error("A conta foi alterada em outro dispositivo. Tente novamente.");
}
export async function restoreAccountState(initial:unknown){
  const account=currentAccount();
  if(!account)return;
  // Older servers and account test fixtures do not advertise the new state capability.
  if(initial===undefined){enabledAccount=null;return}
  enabledAccount=account;
  while(pending){try{await pending}catch{}}
  const job=synchronize(account,readBase(account)===null?parseState(initial):undefined);
  pending=job;
  try{await job}finally{if(pending===job)pending=null}
}
export function accountStateEnabled(){return !!currentAccount()&&enabledAccount===currentAccount()}
export async function flushAccountState(){
  const account=currentAccount();
  if(!account||!accountStateEnabled())return;
  while(pending){try{await pending}catch{/* retry after an earlier failure */}}
  const job=synchronize(account);
  pending=job;
  try{await job}finally{if(pending===job)pending=null}
}
