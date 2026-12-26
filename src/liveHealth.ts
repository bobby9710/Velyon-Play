import {sourceKey} from "./sourcePreference.ts";
import {useEffect,useSyncExternalStore} from "react";
export type LiveState="playing"|"failed"|"available"|"offline"|"unknown";
export type LiveObservation={id:string;title:string;state:LiveState;at:number;source?:string;sourceId?:string};
const lifetime=30*60000;
let snapshot:readonly LiveObservation[]=[];
const listeners=new Set<()=>void>();
let reportLive:((event:{source:string;sourceId:string;channel:string;kind:"início"|"falha"})=>void)|undefined;
export function setLiveMetricReporter(reporter:typeof reportLive){reportLive=reporter;}
export function observeLive(id:string,title:string,state:LiveState,at=Date.now(),url?:string){
 let source:string|undefined;try{if(url)source=new URL(url).hostname}catch{}
 const sourceId=url?sourceKey(url):undefined;
 if(source&&sourceId&&(state==="playing"||state==="failed"))reportLive?.({source,sourceId,channel:id.toLowerCase(),kind:state==="playing"?"início":"falha"});
 snapshot=[{id,title,state,at,source,sourceId},...snapshot.filter(v=>v.id!==id||v.sourceId!==sourceId)].slice(0,128);
 listeners.forEach(f=>f());
}
export const freshLive=(rows:readonly LiveObservation[],time=Date.now())=>rows.filter(row=>time-row.at<=lifetime&&time>=row.at);
export const readLiveHealth=()=>snapshot;
const subscribe=(f:()=>void)=>{listeners.add(f);return()=>{listeners.delete(f)}};
export function useLiveHealth(){const rows=useSyncExternalStore(subscribe,readLiveHealth,readLiveHealth);useEffect(()=>{if(!rows.length)return;const timer=setInterval(()=>{const next=freshLive(snapshot);if(next.length!==snapshot.length){snapshot=next;listeners.forEach(f=>f())}},60000);return()=>clearInterval(timer)},[rows.length]);return rows;}
export const liveLabels:Record<LiveState,string>={playing:"Reproduziu",failed:"Falha recente",available:"Live encontrada",offline:"Sem live oficial",unknown:"Não confirmado"};
