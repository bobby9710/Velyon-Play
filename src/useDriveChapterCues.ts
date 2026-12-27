import {cachedEpisodeSignature,cachedEpisodeAcoustic} from "./episodeScanCheckpoint";
import {useEffect,useState} from "react";
import {scanDriveChapters} from "./driveEpisodeChapters";
import {scanEpisode} from "./episodeScan";
import {createAutoCueDetector,type DriveCueSource} from "./autoDriveEpisodeCues";
import {driveEpisodeUrl} from "./driveEpisodeRange";
import type {EpisodeCues} from "./episodeCues";
const detector=createAutoCueDetector(async(url,signal)=>{
 const controller=new AbortController(),stop=()=>controller.abort();
 if(signal.aborted)return {};
 signal.addEventListener("abort",stop,{once:true});
 const timer=setTimeout(stop,15000);
 try{return await scanDriveChapters(url,controller.signal)}finally{clearTimeout(timer);signal.removeEventListener("abort",stop)}
},(url,signal)=>Promise.resolve(cachedEpisodeSignature(url)).then(cached=>cached??scanEpisode({url},signal)),18,async(url,signal)=>{
 const cached=cachedEpisodeAcoustic(url);if(cached)return cached;
 const {scanEpisodeAcoustic}=await import("./episodeAcousticScan");return scanEpisodeAcoustic(url,signal);
});

export function useDriveChapterCues(source:string|undefined,enabled:boolean,episode:DriveCueSource|undefined,season:readonly DriveCueSource[],explicit:EpisodeCues,ready:boolean){
 const [result,setResult]=useState<{source:string;cues:EpisodeCues}>();
 // Stable primitive dependency prevents cancellation on every timeupdate or metadata refresh.
 const seasonKey=JSON.stringify(season);
 const explicitKey=JSON.stringify({intro:explicit.intro,creditsStart:explicit.creditsStart});
 const episodeKey=JSON.stringify(episode);
 useEffect(()=>{
  if(!enabled||!source||!episode||!ready)return;
  try{driveEpisodeUrl(source,location.origin)}catch{return}
  const controller=new AbortController();
  void detector({...JSON.parse(episodeKey),url:source},JSON.parse(seasonKey),JSON.parse(explicitKey),controller.signal,cues=>{
   if(!controller.signal.aborted)setResult({source,cues})
  }).catch(()=>{});
  return()=>controller.abort();
 },[source,enabled,episodeKey,seasonKey,explicitKey,ready]);
 return enabled&&result?.source===source?result?.cues??{}:{};
}
