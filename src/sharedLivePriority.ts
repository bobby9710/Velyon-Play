import {liveIdentity} from "./liveIdentity.ts";
import {sourceKey} from "./sourcePreference.ts";
import type {Item} from "./catalog.ts";
export type LivePriority = {channel:string;sourceId:string};
export type LivePrioritySnapshot = {revision:number;rows:LivePriority[]};
const maxRows=512;
const validChannel=(v:unknown):v is string=>typeof v==="string"&&/^[a-z0-9._@%:-]{1,180}$/.test(v);
export function validateLivePriorities(data:unknown):LivePrioritySnapshot {
 const d=data as LivePrioritySnapshot;
 if(!d||!Number.isSafeInteger(d.revision)||d.revision<0||!Array.isArray(d.rows)||d.rows.length>maxRows)throw Error("Prioridades inválidas");
 const seen=new Set<string>();
 const rows=d.rows.map(row=>{
  if(!row||!validChannel(row.channel)||typeof row.sourceId!=="string"||!/^[a-z0-9]{1,7}$/.test(row.sourceId)||seen.has(row.channel))throw Error("Prioridade inválida");
  seen.add(row.channel);return {channel:row.channel,sourceId:row.sourceId};
 });
 return {revision:d.revision,rows};
}
export function livePriorityChannel(item:Pick<Item,"id"|"epgId">){const key=liveIdentity(item.epgId)||item.id.toLowerCase();return validChannel(key)?key:undefined}
let snapshot:LivePrioritySnapshot={revision:0,rows:[]};
export function replaceLivePriorities(data:unknown){snapshot=validateLivePriorities(data);return snapshot}
export function currentLivePriorities(){return snapshot}
export function sharedPreferredSource(item:Pick<Item,"id"|"epgId">,urls:string[]){
 const key=livePriorityChannel(item),row=snapshot.rows.find(x=>x.channel===key);
 if(!row)return undefined;
 const matches=urls.filter(url=>sourceKey(url)===row.sourceId);
 return matches.length===1?matches[0]:undefined;
}
export function editLivePriority(current:LivePrioritySnapshot,channel:string,sourceId?:string){
 return validateLivePriorities({revision:current.revision,rows:[...current.rows.filter(r=>r.channel!==channel),...(sourceId?[{channel,sourceId}]:[])]});
}
