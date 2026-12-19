import {useEffect,useRef,useState,useCallback} from "react";
import {apiFetch} from "./apiBase";
import {catalogProtocolHeader,catalogProtocolVersion} from "./catalogProtocol";
import {parseSharedCatalog,sharedCatalogUrl} from "./sharedCatalog";
import type {SearchKind,SearchPage} from "./discoverySearch";
import type {Item} from "./catalog";

const emptyItems:Item[]=[];
type Result={key:string;items:Item[];revision:number;total:number;nextCursor:string|null};
async function fetchPage(query:string,kind:SearchKind,cursor:string|null,signal:AbortSignal):Promise<SearchPage>{
  const params=new URLSearchParams({search:query,type:kind});
  if(cursor)params.set("cursor",cursor);
  const res=await apiFetch(sharedCatalogUrl+"?"+params,{signal,cache:"no-store",headers:{[catalogProtocolHeader]:catalogProtocolVersion}});
  const raw=await res.json();
  if(!res.ok||raw.search!==1||!Number.isSafeInteger(raw.total)||raw.total<0||raw.total>10000||
    !(raw.nextCursor===null||typeof raw.nextCursor==="string")||!Array.isArray(raw.items)||raw.items.length>48)
    throw Error("Pesquisa do catálogo indisponível.");
  const catalog=parseSharedCatalog({version:1,revision:raw.revision,items:raw.items});
  if(catalog.items.some(i=>i.genre==="Shorts"||kind!=="Todos"&&i.kind!==kind)||raw.total<catalog.items.length||
    raw.nextCursor!==null&&!catalog.items.length)throw Error("Resposta de pesquisa inválida.");
  return {...raw,items:catalog.items};
}
export function useDiscoverySearch(enabled:boolean,query:string,kind:SearchKind,onFallback:()=>void){
  const term=query.trim().slice(0,120),key=JSON.stringify([term,kind]);
  const [result,setResult]=useState<Result|null>(null),[busy,setBusy]=useState(false);
  const active=useRef<AbortController|null>(null);
  useEffect(()=>{
    active.current?.abort();
    setResult(null);setBusy(false);
    if(!enabled)return;
    const controller=new AbortController();active.current=controller;setBusy(true);
    const timer=setTimeout(()=>{
      void fetchPage(term,kind,null,controller.signal).then(page=>{
        if(!controller.signal.aborted)setResult({key,...page});
      }).catch(()=>{if(!controller.signal.aborted)onFallback()})
        .finally(()=>{if(!controller.signal.aborted)setBusy(false)});
    },180);
    return ()=>{clearTimeout(timer);controller.abort()};
  },[enabled,key,onFallback]);
  const current=enabled&&result?.key===key?result:null;
  const loadMore=useCallback(async()=>{
    if(!current?.nextCursor||busy||!active.current||active.current.signal.aborted)return;
    const controller=active.current;setBusy(true);
    try{
      const page=await fetchPage(term,kind,current.nextCursor,controller.signal);
      if(controller.signal.aborted)return;
      if(page.revision!==current.revision||page.total!==current.total||
         page.nextCursor===current.nextCursor||page.items.some(i=>current.items.some(old=>old.id===i.id)))throw Error("Pesquisa alterada.");
      setResult({...current,items:[...current.items,...page.items],nextCursor:page.nextCursor});
    }catch{if(!controller.signal.aborted)onFallback()}
    finally{if(!controller.signal.aborted)setBusy(false)}
  },[current,busy,term,kind,onFallback]);
  return {items:current?.items??emptyItems,total:current?.total??null,hasMore:!!current?.nextCursor,loading:enabled&&(!current||busy),loadMore};
}
