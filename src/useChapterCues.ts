import {useEffect,useState,type RefObject} from "react";
import {recognizeChapters,type Chapter} from "./episodeRecognition";
import type {EpisodeCues} from "./episodeCues";
export function useChapterCues(ref:RefObject<HTMLVideoElement|null>,source:string|undefined,enabled:boolean):EpisodeCues{
 const [result,setResult]=useState<{source?:string;cues:EpisodeCues}>({cues:{}});
 useEffect(()=>{
  const video=ref.current;if(!video||!source||!enabled)return;
  const tracked=new Map<TextTrack,TextTrackMode>();
  const refresh=()=>{
   const chapters:Chapter[]=[];
   for(const track of Array.from(video.textTracks)){
    if(track.kind!=="chapters")continue;
    if(!tracked.has(track)){tracked.set(track,track.mode);track.addEventListener("cuechange",refresh);if(track.mode==="disabled")track.mode="hidden";}
    for(const cue of Array.from(track.cues||[]))if("text" in cue)chapters.push({start:cue.startTime,end:cue.endTime,title:String(cue.text)});
   }
   const cues=recognizeChapters(chapters,video.duration);
   setResult(old=>old.source===source&&JSON.stringify(old.cues)===JSON.stringify(cues)?old:{source,cues});
  };
  video.addEventListener("loadedmetadata",refresh);video.addEventListener("durationchange",refresh);video.textTracks.addEventListener("addtrack",refresh);video.textTracks.addEventListener("removetrack",refresh);
  // Some browsers populate hidden chapter cues asynchronously without an addtrack event.
  const timer=window.setInterval(refresh,2000);refresh();
  return()=>{clearInterval(timer);video.removeEventListener("loadedmetadata",refresh);video.removeEventListener("durationchange",refresh);video.textTracks.removeEventListener("addtrack",refresh);video.textTracks.removeEventListener("removetrack",refresh);for(const [track,mode] of tracked){track.removeEventListener("cuechange",refresh);try{track.mode=mode}catch{}}};
 },[ref,source,enabled]);
 return enabled&&result.source===source?result.cues:{};
}
