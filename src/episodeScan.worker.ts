import {createBufferedDriveRange} from "./driveEpisodeRange";
import {ALL_FORMATS,BlobSource,CustomSource,CanvasSink,Input} from "mediabunny";
import {visualSignature,visualOpeningWindow,visualStep,type EpisodeSignature,type VisualFrame} from "./episodeRecognition";
self.onmessage=async(e:MessageEvent<File|{url:string}>)=>{
 let input:Input|undefined;
 try{
  const controller=new AbortController();
  const source=e.data instanceof Blob?new BlobSource(e.data):new CustomSource({...createBufferedDriveRange(e.data.url,self.location.origin,controller.signal),maxCacheSize:8*1024*1024,prefetchProfile:"none",dispose:()=>controller.abort()});
  input=new Input({source,formats:ALL_FORMATS});
  const track=await input.getPrimaryVideoTrack(),duration=await input.getDurationFromMetadata();
  if(!track||!duration||duration<180||duration>14400||!await track.canDecode())throw Error("unsupported");
  const start=await track.getFirstTimestamp();
  if(!Number.isFinite(start)||Math.abs(start)>1)throw Error("unsupported timestamp");
  const sink=new CanvasSink(track,{width:16,height:9,fit:"fill",poolSize:1});
  const result:EpisodeSignature={duration,opening:[],closing:[],step:visualStep};
  const publish=()=>self.postMessage({kind:"partial",signature:result});
  const sample=async(times:number[],values:VisualFrame[],terminal=false)=>{
   let index=0;
   for await(const result of sink.canvasesAtTimestamps(times)){
    const time=times[index++];if(!result)continue;
    const ctx=result.canvas.getContext("2d",{willReadFrequently:true});if(!ctx||!("getImageData" in ctx))continue;
    const signature=visualSignature(ctx.getImageData(0,0,16,9).data,terminal);
    if(signature){values.push({time,signature});if(values.length===1||values.length%16===0)publish()}
   }
   publish();
  };
  const first=Array.from({length:Math.floor(Math.min(visualOpeningWindow,duration*.3)/visualStep)+1},(_,i)=>i*visualStep);
  const last=Array.from({length:Math.floor(Math.min(120,duration*.15)/visualStep)},(_,i)=>duration-visualStep-(Math.floor(Math.min(120,duration*.15)/visualStep)-1-i)*visualStep);
  try{await sample(last,result.closing,true)}catch{publish()}
  try{await sample(first,result.opening)}catch{publish()}
  self.postMessage({kind:"done",signature:result});
 }catch{self.postMessage(null)}finally{input?.dispose()}
};
