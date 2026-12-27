import {ALL_FORMATS,AudioSampleSink,CustomSource,Input} from "mediabunny";
import {createBufferedDriveRange} from "../../src/driveEpisodeRange";
import {energyCollector,type AcousticScan} from "./acoustic";
self.onmessage=async(e:MessageEvent<{url:string}>)=>{
 let input:Input|undefined;
 try{
  const controller=new AbortController();
  const source=new CustomSource({...createBufferedDriveRange(e.data.url,self.location.origin,controller.signal),maxCacheSize:8*1024*1024,prefetchProfile:"none",dispose:()=>controller.abort()});
  input=new Input({source,formats:ALL_FORMATS});
  const track=await input.getPrimaryAudioTrack(),duration=await input.getDurationFromMetadata();
  if(!track||!duration||duration<180||duration>14400||!await track.canDecode())throw Error("Audio unavailable");
  const sink=new AudioSampleSink(track);
  const result:AcousticScan={duration,opening:[],closing:[]};
  const sample=async(start:number,end:number,key:"opening"|"closing")=>{
   const collector=energyCollector(start,end);
   try{for await(const s of sink.samples(start,end)){
    try{
     if(s.numberOfFrames>192000||s.numberOfChannels<1||s.numberOfChannels>16)continue;
     const buf=new Float32Array(s.numberOfFrames);
     s.copyTo(buf,{planeIndex:0,format:"f32-planar"});
     collector.add(buf,s.sampleRate,s.timestamp);
    }finally{s.close()}
   }}finally{result[key]=collector.finish();if(key==="closing")result.closingCoverage=collector.coverage();self.postMessage({kind:"partial",result})}
  };
  try{await sample(Math.max(0,duration-120),duration,"closing")}catch{}
  try{await sample(0,Math.min(300,duration*.3),"opening")}catch{}
  self.postMessage({kind:"done",result});
 }catch{self.postMessage({kind:"done",result:null})}finally{input?.dispose()}
};
