import {useEffect,useState} from "react";
import {apiFetch,apiUrl} from "../apiBase";
import type {Item} from "../catalog";
export const independent=(id:string)=>/^(audius:[\w-]{1,50}|jamendo:\d{1,16})$/.test(id);
export function audioUrl(id:string){
  const [provider,code]=id.split(":");
  return provider==="jamendo"?apiUrl("/api/catalog/stream?id="+code):
    "https://api.audius.co/v1/tracks/"+code+"/stream?app_name=velyon-play";
}
type Result={id:string;title:string;artist:string;thumbnail:string;license?:string;creditUrl?:string};
export function useIndependent(kind:string,genre:string,q:string,enabled:boolean){
  const [state,set]=useState<{tracks:Item[];loading:boolean;error:string|null}>({tracks:[],loading:false,error:null});
  useEffect(()=>{
    const ctrl=new AbortController();
    set({tracks:[],loading:enabled,error:null});
    if(!enabled)return;
    const timer=setTimeout(async()=>{
      try{
        const response=await apiFetch("/api/catalog/"+kind+"?"+new URLSearchParams({genre,q}),{signal:ctrl.signal});
        if(!response.ok)throw Error();
        const data:Result[]=await response.json();
        const tracks=data.filter(t=>independent(t.id)).map((t):Item=>({
          id:t.id,title:t.title,description:t.artist,genre:"Música",kind:"Filme",image:t.thumbnail||"/favicon.svg",
          stream:audioUrl(t.id),sourcePage:t.creditUrl,license:t.license
        }));
        if(!ctrl.signal.aborted)set({tracks,loading:false,error:null});
      }catch{if(!ctrl.signal.aborted)set({tracks:[],loading:false,error:"Não foi possível carregar as músicas independentes."})}
    },kind==="search"?500:0);
    return ()=>{ctrl.abort();clearTimeout(timer)};
  },[kind,genre,q,enabled]);
  return state;
}
