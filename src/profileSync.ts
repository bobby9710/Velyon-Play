import { apiFetch } from "./apiBase";
import { useEffect } from "react";
import { exportProfile, importProfile } from "./profileTransfer";
import { accountStateEnabled } from "./accountState";
import { accountPreview, currentAccount } from "./account";
import { activeProfile, profileKey } from "./profiles";
import { mergeSyncData, syncKey, validateSyncData, type SyncSnapshot } from "./syncData";

type Link = SyncSnapshot & { code:string };
const linkKey = () => profileKey("velyon-sync-link");
export const syncAvailable = accountPreview;

export function accountSyncActive() {
  return activeProfile().id === "default" && !!currentAccount();
}

export function readLink(): Link | null {
  try {
    const saved = JSON.parse(localStorage.getItem(linkKey()) || "null");
    if (accountStateEnabled() && !accountSyncActive()) return null;
    if (accountSyncActive()) return saved?.code === "@account" ? saved :
      {code:"@account",revision:0,values:{}};
    return saved && /^[\w-]{43}$/.test(saved.code) ? saved : null;
  } catch { return null; }
}

export function unlink() { localStorage.removeItem(linkKey()); }

function currentValues() {
  return validateSyncData({
    "velyon-favorites":"[]", "velyon-history":"[]",
    ...Object.fromEntries(Object.entries(JSON.parse(exportProfile()).values).filter(([key]) => syncKey(key))),
  });
}

function apply(values: SyncSnapshot["values"]) {
  validateSyncData(values);
  const old = currentValues();
  // Favorites and history have React state, so send explicit empty lists after remote deletion.
  const incoming = {"velyon-favorites":"[]", "velyon-history":"[]", ...values};
  importProfile(JSON.stringify({version:1, values:incoming}));
  for (const key of Object.keys(old)) {
    if (key.startsWith("velyon-progress-") && !Object.hasOwn(incoming,key)) localStorage.removeItem(profileKey(key));
  }
}

async function request(method: string, token: string, body?: SyncSnapshot, signal?: AbortSignal) {
  const response = await apiFetch("/api/profile-sync", {
    method, signal: AbortSignal.any([AbortSignal.timeout(12000), ...(signal ? [signal] : [])]),
    headers: {...(token !== "@account" && {Authorization:"Bearer " + token}), ...(body && {"Content-Type":"application/json"})},
    body: body && JSON.stringify(body), cache:"no-store",
  });
  const data = await response.json().catch(() => null);
  if (!response.ok && response.status !== 409) throw new Error(data?.error || "Sincronização indisponível nesta prévia.");
  if (!Number.isSafeInteger(data?.revision) || data.revision < 1) throw new Error("Resposta de sincronização inválida.");
  return {...data, values:validateSyncData(data.values), conflict:response.status === 409} as Link & {conflict:boolean};
}

function remember(code: string, snapshot: SyncSnapshot) {
  localStorage.setItem(linkKey(), JSON.stringify({code, revision:snapshot.revision, values:snapshot.values}));
}

export async function pairProfile(secret: string, create: boolean) {
  const snapshot = create
    ? await request("POST", secret, {revision:0, values:currentValues()})
    : await request("GET", secret);
  if (!create) apply(snapshot.values);
  remember(create ? snapshot.code : secret, {...snapshot, values:currentValues()});
}

const equal = (a: SyncSnapshot["values"], b: SyncSnapshot["values"]) =>
  Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([key,value]) => b[key] === value);

let pending:Promise<void>|undefined;
async function syncCurrent(refresh:()=>void, signal?:AbortSignal){
  const link=readLink();
  if(!link)return;
  const key=linkKey(), before=currentValues();
  let remote=await request("GET",link.code,undefined,signal);
  for(let attempts=0;attempts<4;attempts++){
    const values=link.revision===0&&link.code==="@account" ?
      {...before,...remote.values,...Object.fromEntries(["velyon-favorites","velyon-history"].map(k=>[k,JSON.stringify([...new Set([...JSON.parse(remote.values[k]||"[]"),...JSON.parse(before[k]||"[]")])])]))} :
      mergeSyncData(link.values,before,remote.values);
    if(equal(values,remote.values))break;
    remote=await request("PUT",link.code,{revision:remote.revision,values},signal);
    if(!remote.conflict)break;
  }
  if(signal?.aborted||linkKey()!==key||readLink()?.code!==link.code)return;
  if(remote.conflict)throw new Error("Os dados do perfil mudaram. Tente novamente.");
  const latest=currentValues();
  const merged=mergeSyncData(before,latest,remote.values);
  if(!equal(latest,merged)){apply(merged);refresh()}
  // Baseline is the acknowledged server state, not unconfirmed local edits.
  remember(link.code,remote);
}
export async function flushProfileSync(refresh:()=>void=()=>{},signal?:AbortSignal){
  while(pending){try{await pending}catch{}}
  const job=syncCurrent(refresh,signal);
  pending=job;
  try{await job}finally{if(pending===job)pending=undefined}
}
export function useProfileSync(suspended:boolean,enabled:boolean,refresh:()=>void){
  useEffect(()=>{
    if(!enabled||!syncAvailable||suspended||!readLink())return;
    const controller=new AbortController();
    const sync=()=>{if(!document.hidden&&!pending)void flushProfileSync(refresh,controller.signal).catch(()=>{})};
    if(accountSyncActive())sync();
    const timer=window.setInterval(sync,15000);
    return()=>{controller.abort();window.clearInterval(timer)};
  },[enabled,suspended,refresh]);
}
