import {useEffect,useState} from "react";
import type {Item} from "./catalog";
import {apiFetch} from "./apiBase";
export type ChannelLogos=Record<string,string[]>;
const cache=new Map<string,string[]>();
export const logoKey=(item:Item)=>item.epgId?.toLowerCase();
const valid=(v:unknown):v is string=>typeof v==="string"&&/^https:\/\/[^\s]+$/i.test(v)&&v.length<=1500;
export function useChannelLogos(items:Item[]){
 const key=[...new Set(items.filter(i=>i.kind==="Canal"&&!i.selectedLiveId).map(logoKey).filter((v):v is string=>!!v&&/^[\w.-]{1,100}(?:@[\w.-]{1,40})?$/.test(v)))].sort().join(",");
 const [revision,setRevision]=useState(0);
 useEffect(()=>{
  if(!key)return;
  const wanted=key.split(",").filter(id=>!cache.has(id));
  if(!wanted.length)return;
  const controller=new AbortController();
  const timer=setTimeout(()=>{void (async()=>{
   for(let offset=0;offset<wanted.length&&!controller.signal.aborted;offset+=48){
    const batch=wanted.slice(offset,offset+48);
    try{
     const r=await apiFetch("/api/music?channelLogos=1&"+new URLSearchParams({ids:batch.join(",")}),{signal:controller.signal});
     const data=r.ok?await r.json():null;
     if(controller.signal.aborted||!data?.logos)return;
     for(const id of batch){const v=data.logos[id];if(Array.isArray(v))cache.set(id,v.filter(valid).slice(0,2))}
     while(cache.size>600)cache.delete(cache.keys().next().value!);
     setRevision(r=>r+1);
    }catch{return}
   }
  })()},150);
  return()=>{clearTimeout(timer);controller.abort()};
 },[key]);
 void revision;
 return Object.fromEntries(key.split(",").filter(Boolean).map(id=>[id,cache.get(id)??[]])) as ChannelLogos;
}
export function ChannelArtwork({item,logos=[],remote,fallback=import.meta.env.BASE_URL+"favicon.svg"}:{item:Item;logos?:string[];remote?:string;fallback?:string}){
 const sources=[...new Set([...logos,remote,item.image,fallback].filter((v):v is string=>!!v))];
 return <LogoImage key={item.id+":"+sources.join("|")} sources={sources}/>;
}
function LogoImage({sources}:{sources:string[]}){
 const [index,setIndex]=useState(0);
 const source=sources[index];
 return source?<img src={source} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={()=>setIndex(i=>i+1)}/>:<span aria-hidden="true">TV</span>;
}
