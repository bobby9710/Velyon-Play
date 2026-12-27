import {useEffect,useRef,useState} from "react";
type ScreenMode="window"|"native"|"viewport";
export type PlaybackScreen={mode:ScreenMode;enter:()=>void;toggle:()=>void;exit:(leaveNative?:boolean)=>void};
/** A playback session owns the stable document root, never the remounted video or iframe. */
export function usePlaybackFullscreen():PlaybackScreen{
 const [mode,setMode]=useState<ScreenMode>("window");
 const requested=useRef(false),generation=useRef(0);
 useEffect(()=>{
  function change(){
   if(document.fullscreenElement){requested.current=true;setMode("native")}
   else if(requested.current)setMode("viewport");
  }
  document.addEventListener("fullscreenchange",change);
  return()=>document.removeEventListener("fullscreenchange",change);
 },[]);
 function enter(){
  requested.current=true;
  const token=++generation.current;
  if(document.fullscreenElement){setMode("native");return}
  setMode("viewport");
  try{
   const promise=document.documentElement.requestFullscreen?.();
   void promise?.then(()=>{if(token===generation.current&&document.fullscreenElement)setMode("native")}).catch(()=>{});
  }catch{}
 }
 function exit(leaveNative=true){
  requested.current=false;++generation.current;setMode("window");
  if(leaveNative&&document.fullscreenElement)void document.exitFullscreen().catch(()=>{});
 }
 function toggle(){if(document.fullscreenElement)exit();else enter()}
 return {mode,enter,toggle,exit};
}
