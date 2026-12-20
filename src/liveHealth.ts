import {useEffect,useSyncExternalStore} from "react";
export type LiveState="playing"|"failed"|"available"|"offline"|"unknown";
export type LiveObservation={id:string;title:string;state:LiveState;at:number};
const lifetime=30*60000;
let snapshot:readonly LiveObservation[]=[];
const listeners=new Set<()=>void>();
export function observeLive(id:string,title:string,state:LiveState,at=Date.now()){
 snapshot=[{id,title,state,at},...snapshot.filter(v=>v.id!==id)].slice(0,128);
 listeners.forEach(f=>f());
}
export const freshLive=(rows:readonly LiveObservation[],time=Date.now())=>rows.filter(row=>time-row.at<=lifetime&&time>=row.at);
export const readLiveHealth=()=>snapshot;
const subscribe=(f:()=>void)=>{listeners.add(f);return()=>{listeners.delete(f)}};
export function useLiveHealth(){const rows=useSyncExternalStore(subscribe,readLiveHealth,readLiveHealth);useEffect(()=>{if(!rows.length)return;const timer=setInterval(()=>{const next=freshLive(snapshot);if(next.length!==snapshot.length){snapshot=next;listeners.forEach(f=>f())}},60000);return()=>clearInterval(timer)},[rows.length]);return rows;}
export const liveLabels:Record<LiveState,string>={playing:"Reproduziu",failed:"Falha recente",available:"Live encontrada",offline:"Sem live oficial",unknown:"Não confirmado"};
