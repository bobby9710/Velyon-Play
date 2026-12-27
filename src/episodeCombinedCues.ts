import type {EpisodeCues} from "./episodeCues.ts";
import {matchEnergy,acousticTailConfirmed,type AcousticScan,type Match} from "./episodeAcoustic.ts";
import {visualCorroborates,terminalVisualCorroborates,type EpisodeSignature} from "./episodeRecognition.ts";
export type CombinedSignature={visual:EpisodeSignature;acoustic:AcousticScan};
type PeerMatch=Match&{peer:number};
/** Match two independent peer files with compatible boundaries and spatial
 * confirmation. Acoustic features alone never trigger playback actions. */
export function recognizeCombinedCues(current:CombinedSignature,peers:readonly CombinedSignature[]):EpisodeCues{
 if(peers.length<2||peers.length>4)return {};
 const {visual,acoustic}=current;
 if(Math.abs(visual.duration-acoustic.duration)>1)return {};
 const detect=(key:"opening"|"closing")=>{
  const matches:PeerMatch[]=[];
  for(let p=0;p<peers.length;p++){
   const other=peers[p];
   if(Math.abs(other.visual.duration-other.acoustic.duration)>1)continue;
   for(const m of matchEnergy(acoustic[key],other.acoustic[key],false)){
    if(m.end-m.start<60||m.end-m.start>180)continue;
    if(key==="opening"&&m.start>Math.min(240,acoustic.duration*.3))continue;
    if(key==="closing"){
     if(m.start<acoustic.duration*.85||acoustic.duration-m.end>12||other.acoustic.duration-m.peerEnd>12)continue;
     // Verified terminal video is required even if the final audio is silent.
     if(!terminalVisualCorroborates(visual,other.visual,m.end,m.peerEnd))continue;
     if(!acousticTailConfirmed(acoustic,m.end)||!acousticTailConfirmed(other.acoustic,m.peerEnd))continue;
    }
    if(!visualCorroborates(visual,other.visual,key,m.start,m.end,m.peerStart-m.start))continue;
    matches.push({...m,peer:p});
   }
  }
  const candidates:{start:number;end:number}[]=[];
  for(const a of matches)for(const b of matches){
   if(a.peer>=b.peer||Math.abs(a.start-b.start)>3||Math.abs(a.end-b.end)>3)continue;
   const start=Math.max(a.start,b.start),end=Math.min(a.end,b.end);
   if(end-start>=60)candidates.push({start,end});
  }
  candidates.sort((a,b)=>(b.end-b.start)-(a.end-a.start));
  const best=candidates[0];
  if(!best||candidates.some(c=>c.end-c.start>=best.end-best.start-4&&(c.end<best.start||c.start>best.end)))return;
  return best;
 };
 const intro=detect("opening"),credits=detect("closing");
 return {...(intro?{intro}:{}),...(credits?{creditsStart:credits.start}:{})};
}
