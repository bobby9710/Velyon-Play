import {useEffect,useRef,useState} from "react";

import {constrainedDevice} from "./performanceMode";
const listeners=new Map<Element,(near:boolean)=>void>();
let observer:IntersectionObserver|undefined;
function observe(target:Element,ready:(near:boolean)=>void){
  observer??=new IntersectionObserver(entries=>{
    for(const entry of entries){
      listeners.get(entry.target)?.(entry.isIntersecting);
    }
  },{rootMargin:"240px"});
  listeners.set(target,ready);
  observer.observe(target);
  return ()=>{
    listeners.delete(target);
    observer?.unobserve(target);
    if(!listeners.size){observer?.disconnect();observer=undefined}
  };
}

// One observer for all cards; older TVs without it retain native eager/lazy behaviour.
export function useArtworkVisibility<T extends HTMLElement=HTMLImageElement>(eager=false){
  const ref=useRef<T>(null);
  const [near,setNear]=useState(()=>eager||typeof IntersectionObserver==="undefined");
  useEffect(()=>{
    if(eager||!ref.current||typeof IntersectionObserver==="undefined")return;
    const evict=constrainedDevice();
    return observe(ref.current,visible=>{if(visible||evict)setNear(visible)});
  },[eager]);
  return {ref,visible:near||eager};
}
