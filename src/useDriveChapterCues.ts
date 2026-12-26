import {useEffect,useState} from "react";
import {scanDriveChapters} from "./driveEpisodeChapters";
import type {EpisodeCues} from "./episodeCues";
export function useDriveChapterCues(source:string|undefined,enabled:boolean){
 const [result,setResult]=useState<{source:string;cues:EpisodeCues}>();
 useEffect(()=>{
  if(!enabled||!source)return;
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),15000);
  void scanDriveChapters(source,controller.signal).then(cues=>{if(!controller.signal.aborted)setResult({source,cues})}).finally(()=>clearTimeout(timer));
  return()=>{clearTimeout(timer);controller.abort()};
 },[source,enabled]);
 return enabled&&result?.source===source?result?.cues??{}:{};
}
