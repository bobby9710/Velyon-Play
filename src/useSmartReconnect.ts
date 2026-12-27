import {useEffect,useRef,useState} from "react";
import {createReconnectBudget} from "./smartReconnect";
export function useSmartReconnect(enabled:boolean,source:string|undefined,refreshing:boolean,retry:()=>void){
 const budget=useRef(createReconnectBudget()),latest=useRef(retry);
 latest.current=retry;
 const [pending,setPending]=useState(false);
 useEffect(()=>{
  setPending(false);
  if(!enabled||source||refreshing)return;
  budget.current.interrupted();
  const delay=budget.current.next();if(delay===undefined)return;
  setPending(true);
  let timer:ReturnType<typeof setTimeout>|undefined;
  let cancelled=false;
  function run(){if(cancelled)return;if(navigator.onLine===false)return;cancelled=true;clearTimeout(timer);setPending(false);latest.current()}
  timer=setTimeout(run,delay);
  window.addEventListener("online",run);
  return()=>{cancelled=true;clearTimeout(timer);window.removeEventListener("online",run)};
 },[enabled,source,refreshing]);
 return {pending,advanced:(seconds:number)=>budget.current.advanced(seconds),manual:()=>{budget.current.reset();latest.current()}};
}
