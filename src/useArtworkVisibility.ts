import {useEffect,useRef,useState} from "react";

const listeners=new Map<Element,()=>void>();
let observer:IntersectionObserver|undefined;
function observe(target:Element,ready:()=>void){
  observer??=new IntersectionObserver(entries=>{
    for(const entry of entries){
      if(!entry.isIntersecting)continue;
      const callback=listeners.get(entry.target);
      listeners.delete(entry.target);
      observer?.unobserve(entry.target);
      callback?.();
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
export function useArtworkVisibility(eager=false){
  const ref=useRef<HTMLImageElement>(null);
  const [near,setNear]=useState(()=>eager||typeof IntersectionObserver==="undefined");
  useEffect(()=>{
    if(near||eager||!ref.current)return;
    return observe(ref.current,()=>setNear(true));
  },[near,eager]);
  return {ref,visible:near||eager};
}
