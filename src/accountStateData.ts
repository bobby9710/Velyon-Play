import { gameProgressKey, validateGameProgress, mergeGameProgress } from "./kidsGamesData.ts";
import { readAvatar } from "./profileIdentity.ts";
export const gamesAccountAccept="application/json; velyon-kids-games=1";
export const isGameProgressKey=(key:string)=>key.endsWith(":"+gameProgressKey);
export type AccountValues = Record<string,string>;
export type AccountState = {revision:number; values:AccountValues};
const uuid = "[a-f0-9-]{36}";
const profilePrefix = new RegExp("^velyon-profile:("+uuid+"):");
const roster = "velyon-profiles";
const listKeys = new Set(["velyon-favorites","velyon-history","velyon-kids-shorts-saved"]);
export function accountStateKey(key:string) {
  if (key === roster || key === "velyon-kids-pin" || key === "velyon-kids-youtube" || new RegExp("^kids-shorts-age:"+uuid+"$").test(key)) return true;
  const match = profilePrefix.exec(key);
  const setting = match ? key.slice(match[0].length) : key;
  // The Principal's watch data already lives in preview_profile_sync. Preserve that collection.
  if (match && (setting===gameProgressKey || listKeys.has(setting) || /^velyon-progress-[\w:.-]{1,300}$/.test(setting))) return true;
  return ["velyon-auto-advance","velyon-track-audio","velyon-track-subtitle","velyon-spotlight","velyon-kids-shorts-auto","velyon-shorts-auto"].includes(setting);
}
type Entry = {id:string;name:string;kids?:true;avatar?:ReturnType<typeof readAvatar>};
function readRoster(raw:string):Entry[] {
  const entries=JSON.parse(raw);
  if (!Array.isArray(entries) || entries.length>8) throw new Error("Perfis inválidos.");
  const ids=new Set<string>(), names=new Set<string>(); let kids=0;
  return entries.map(p=>{
    if (!p || typeof p.id!=="string" || !/^[a-f0-9-]{36}$/.test(p.id) || typeof p.name!=="string" ||
        !p.name.trim() || p.name.length>32 || ids.has(p.id) || names.has(p.name.trim().toLowerCase()) ||
        (p.kids!==undefined && p.kids!==true) || (p.kids && ++kids>1)) throw new Error("Perfis inválidos.");
    const avatar=readAvatar(p.avatar,p.kids);
    if (p.avatar!==undefined && !avatar) throw new Error("Avatar inválido.");
    ids.add(p.id); names.add(p.name.trim().toLowerCase());
    return {id:p.id,name:p.name.trim(),...(p.kids&&{kids:true as const}),...(avatar&&{avatar})};
  });
}
export function validateAccountValues(input:unknown):AccountValues {
  if (!input || typeof input!=="object" || Array.isArray(input)) throw new Error("Dados inválidos.");
  const entries=Object.entries(input);
  if(entries.length>6000 || JSON.stringify(input).length>900000) throw new Error("Dados acima do limite.");
  for(const [key,value] of entries){
    if(!accountStateKey(key) || typeof value!=="string" || value.length>80000) throw new Error("Dados inválidos.");
    const setting=key.replace(profilePrefix,"");
    if(key===roster) readRoster(value);
    else if(key==="velyon-kids-pin"){if(!/^[a-f0-9]{32}:[a-f0-9]{64}$/.test(value))throw new Error("PIN inválido.");}
    else if(key.startsWith("kids-shorts-age:")){if(!/^[0-3]$/.test(value))throw new Error("Idade inválida.");}
    else if(["velyon-kids-youtube","velyon-auto-advance"].includes(setting)){if(!/^(on|off)$/.test(value))throw new Error("Preferência inválida.");}
    else if(setting.endsWith("shorts-auto")){if(!/^[01]$/.test(value))throw new Error("Preferência inválida.");}
    else if(setting===gameProgressKey){validateGameProgress(JSON.parse(value));}
    else if(setting.startsWith("velyon-progress-")){if(!value.trim()||!Number.isFinite(Number(value))||Number(value)<0)throw new Error("Progresso inválido.");}
    else if(listKeys.has(setting)){const list=JSON.parse(value);if(!Array.isArray(list)||!list.every(x=>typeof x==="string"&&x.length<=400))throw new Error("Lista inválida.");}
    else {
      const parsed=JSON.parse(value);
      if(setting==="velyon-spotlight" && (!parsed||!["system","on","off"].includes(parsed.mode)||![5,8,12,15].includes(parsed.seconds)))throw new Error("Destaque inválido.");
      if(setting.startsWith("velyon-track-") && (parsed!=="off"&&(!parsed||typeof parsed!=="object"||Array.isArray(parsed))))throw new Error("Faixa inválida.");
    }
  }
  return Object.fromEntries(entries);
}
export function equalAccountValues(a:AccountValues,b:AccountValues){
  return Object.keys(a).length===Object.keys(b).length && Object.entries(a).every(([k,v])=>b[k]===v);
}
export function mergeAccountValues(base:AccountValues|null,local:AccountValues,remote:AccountValues):AccountValues {
  const result={...remote};
  for(const key of new Set([...Object.keys(base??{}),...Object.keys(local)])){
    if(base && base[key]===local[key])continue;
    if(key===roster){
      const previous=readRoster(base?.[key]??"[]"), incoming=readRoster(local[key]??"[]"), shared=readRoster(remote[key]??"[]");
      // No profile delete feature: merge additions and changes by stable ID, never replace the roster wholesale.
      for(const entry of incoming){
        const old=previous.find(p=>p.id===entry.id);
        const index=shared.findIndex(p=>p.id===entry.id);
        if(index>=0){
          if(base && JSON.stringify(old)!==JSON.stringify(entry) && !shared.some((p,i)=>i!==index&&p.name.toLowerCase()===entry.name.toLowerCase())) shared[index]=entry;
        }else if(shared.length<8 && !shared.some(p=>p.name.toLowerCase()===entry.name.toLowerCase() || (p.kids&&entry.kids))) shared.push(entry);
      }
      result[key]=JSON.stringify(shared);
    }else if(key.endsWith(":"+gameProgressKey)&&local[key]!==undefined){
      result[key]=JSON.stringify(mergeGameProgress(validateGameProgress(JSON.parse(remote[key]??"{}")),validateGameProgress(JSON.parse(local[key]))));
    }else if(!base && remote[key]!==undefined)continue;
    else if(local[key]===undefined)delete result[key];
    else result[key]=local[key];
  }
  // If historical devices created the same named profile (or the single Kids profile)
  // independently, keep the server ID and recover missing preferences from the duplicate.
  if(local[roster]&&result[roster]){
    const merged=readRoster(result[roster]);
    for(const entry of readRoster(local[roster])){
      if(merged.some(p=>p.id===entry.id))continue;
      const canonical=merged.find(p=>(p.kids&&entry.kids)||p.name.toLowerCase()===entry.name.toLowerCase());
      if(!canonical)continue;
      for(const [key,value] of Object.entries(local)){
        const next=key.startsWith("velyon-profile:"+entry.id+":")?key.replace("velyon-profile:"+entry.id+":","velyon-profile:"+canonical.id+":"):
          key==="kids-shorts-age:"+entry.id?"kids-shorts-age:"+canonical.id:undefined;
        if(next && result[next]===undefined)result[next]=value;
      }
    }
  }
  return validateAccountValues(result);
}
