import type {EpisodeCues} from "./episodeCues.ts";
import {completeVisualScan,mergeRecognizedCues,recognizeRepeatedSequences,type EpisodeSignature} from "./episodeRecognition.ts";

import type {AcousticScan} from "./episodeAcoustic.ts";
import {recognizeCombinedCues,type CombinedSignature} from "./episodeCombinedCues.ts";

export type DriveCueSource={url:string;episode?:number;season?:number};
type Scan=(url:string,signal:AbortSignal)=>Promise<EpisodeSignature|null>;
type Chapters=(url:string,signal:AbortSignal)=>Promise<EpisodeCues>;
type AcousticScanFn=(url:string,signal:AbortSignal)=>Promise<AcousticScan|null>;

/** Select at most four neighbors from the same season, closest first. */
export function selectCuePeers(current:DriveCueSource,season:readonly DriveCueSource[]){
 return season.filter(e=>e.url!==current.url&&(e.season??1)===(current.season??1))
  .sort((a,b)=>Math.abs((a.episode??0)-(current.episode??0))-Math.abs((b.episode??0)-(current.episode??0)))
  .filter((e,i,all)=>all.findIndex(x=>x.url===e.url)===i).slice(0,4);
}

/** Require agreement with two distinct files. Do not extrapolate timestamps from other episodes. */
export function cuesFromPeers(current:EpisodeSignature,peers:readonly EpisodeSignature[]):EpisodeCues{
 const candidates:EpisodeCues[]=[];
 for(let i=0;i<peers.length;i++)for(let j=i+1;j<peers.length;j++){
  candidates.push(recognizeRepeatedSequences([current,peers[i],peers[j]])[0]);
 }
 const introductions=candidates.flatMap(c=>c.intro?[c.intro]:[]);
 const endings=candidates.flatMap(c=>c.creditsStart===undefined?[]:[c.creditsStart]);
 // All detected candidates must be compatible. Start late and end early to avoid skipping story.
 const intro=introductions.length&&Math.max(...introductions.map(x=>x.start))-Math.min(...introductions.map(x=>x.start))<=4
  &&Math.max(...introductions.map(x=>x.end))-Math.min(...introductions.map(x=>x.end))<=4
  ?{start:Math.max(...introductions.map(x=>x.start)),end:Math.min(...introductions.map(x=>x.end))}:undefined;
 return mergeRecognizedCues({},{
  ...(intro&&intro.end-intro.start>=20?{intro}:{}),
  ...(endings.length&&Math.max(...endings)-Math.min(...endings)<=4?{creditsStart:Math.max(...endings)}:{})
 });
}

/** Prefer independently corroborated full sequences over visual fragments. */
export function mergePeerCandidates(visual:EpisodeCues,combined:EpisodeCues):EpisodeCues{
 const vi=visual.intro,ai=combined.intro;
 const intro=ai&&(!vi||ai.end-ai.start>vi.end-vi.start&&ai.start<vi.end&&ai.end>vi.start)?ai:vi;
 return {intro,creditsStart:combined.creditsStart??visual.creditsStart};
}
/** Memory only: no media or timestamps written to the shared catalog. One decoder at a time. */
export function createAutoCueDetector(chapters:Chapters,scan:Scan,maxCached=18,scanAudio?:AcousticScanFn){
 const cache=new Map<string,EpisodeSignature>();
 const acousticCache=new Map<string,AcousticScan>();
 async function audio(url:string,signal:AbortSignal){
  const cached=acousticCache.get(url);
  if(cached){acousticCache.delete(url);acousticCache.set(url,cached);return cached}
  if(!scanAudio||signal.aborted)return null;
  const result=await scanAudio(url,signal);
  if(result&&!signal.aborted&&result.opening.length>160&&result.closingCoverage){
   acousticCache.set(url,result);while(acousticCache.size>6)acousticCache.delete(acousticCache.keys().next().value!);
  }
  return result;
 }
 async function signature(url:string,signal:AbortSignal){
  const cached=cache.get(url);
  if(cached){cache.delete(url);cache.set(url,cached);return cached}
  if(signal.aborted)return null;
  const result=await scan(url,signal);
  if(result&&completeVisualScan(result)&&!signal.aborted){cache.set(url,result);while(cache.size>maxCached)cache.delete(cache.keys().next().value!)}
  return result;
 }
 return async (current:DriveCueSource,season:readonly DriveCueSource[],explicit:EpisodeCues,signal:AbortSignal,onCues:(c:EpisodeCues)=>void)=>{
  const embedded=await chapters(current.url,signal);
  if(signal.aborted)return;
  const confirmed=mergeRecognizedCues(explicit,embedded);onCues(confirmed);
  if(confirmed.intro&&confirmed.creditsStart!==undefined)return;
  const peers=selectCuePeers(current,season);
  if(peers.length<2)return;
  const target=await signature(current.url,signal);
  if(!target||signal.aborted)return;
  const available:EpisodeSignature[]=[];const visualPeers:{url:string;visual:EpisodeSignature}[]=[];
  for(const peer of peers){
   const s=await signature(peer.url,signal);
   if(signal.aborted)return;
   if(s){available.push(s);visualPeers.push({url:peer.url,visual:s})}
   if(available.length>=2){
    const candidate=mergeRecognizedCues(confirmed,cuesFromPeers(target,available));
    // Publish only the final consensus, or early when both cues are supported.
    if(candidate.intro&&candidate.creditsStart!==undefined&&(!scanAudio||confirmed.intro||candidate.intro.end-candidate.intro.start>=60)){onCues(candidate);return}
   }
  }
  if(signal.aborted)return;
  const visualCues=mergeRecognizedCues(confirmed,cuesFromPeers(target,available));
  onCues(visualCues);
  if(!scanAudio||visualPeers.length<2)return;
  // Analyze audio only as a bounded fallback, one file at a time. Do not
  // override explicit chapters or use audio without independent visual evidence.
  const targetAudio=await audio(current.url,signal);
  if(!targetAudio||signal.aborted)return;
  const combined:CombinedSignature[]=[];
  for(const peer of visualPeers){
   const acoustic=await audio(peer.url,signal);
   if(signal.aborted)return;
   if(acoustic)combined.push({visual:peer.visual,acoustic});
   if(combined.length<2)continue;
   const candidate=recognizeCombinedCues({visual:target,acoustic:targetAudio},combined);
   const merged=mergeRecognizedCues(confirmed,mergePeerCandidates(visualCues,candidate));
   onCues(merged);
   if(merged.intro&&merged.creditsStart!==undefined)return;
  }
 };
}
