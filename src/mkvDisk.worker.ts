import {BlobSource,Conversion,Input,MATROSKA,MP4,Mp4OutputFormat,Output,StreamTarget} from "mediabunny";
import {FFmpeg,FFFSType} from "@ffmpeg/ffmpeg";
import coreURL from "@ffmpeg/core?url";
import wasmURL from "@ffmpeg/core/wasm?url";
import {conversionFolder,smartMp4Limit} from "./mkvDiskStorage";
import type {Probe} from "./mkvPlan";

const scope=self as unknown as {onmessage:((e:MessageEvent<{file:File;name:string}>)=>void)|null;postMessage:(value:unknown)=>void};
const message=(type:string,fields:object={})=>scope.postMessage({type,...fields});
const media=(p:Probe,type:string)=>p.streams.filter(s=>s.codec_type===type&&!s.disposition?.attached_pic);
// FFprobe reads the original through WORKERFS: it also detects subtitles and codecs
// that the streaming demuxer cannot represent, preventing silent track loss.
async function probe(file:File):Promise<Probe>{
  const ff=new FFmpeg();
  try{
    await ff.load({coreURL:new URL(coreURL,self.location.href).href,wasmURL:new URL(wasmURL,self.location.href).href,threads:1});
    await ff.createDir("/input");
    await ff.mount(FFFSType.WORKERFS,{blobs:[{name:"video",data:file}]},"/input");
    if(await ff.ffprobe(["-v","error","-show_streams","-show_format","-of","json","/input/video","-o","/probe.json"],60000)!==0)throw Error("Não foi possível analisar o MKV.");
    return JSON.parse(String(await ff.readFile("/probe.json","utf8")));
  }finally{ff.terminate()}
}
async function run(file:File,name:string){
  const before=await probe(file), videos=media(before,"video"), audio=media(before,"audio");
  if(!before.format?.format_name.split(",").includes("matroska")||videos.length!==1||!Number.isFinite(Number(before.format.duration))||Number(before.format.duration)<=0)throw Error("MKV inválido ou com múltiplas faixas de vídeo.");
  if(media(before,"subtitle").length)throw Error("MKV grande com legendas internas: o conversor em blocos ainda não pode preservá-las.");
  const v=videos[0];
  const copyVideo=v.codec_name==="h264"&&v.pix_fmt==="yuv420p"&&!!v.level&&v.level<=42&&Math.max(v.width||0,v.height||0)<=1920&&Math.min(v.width||0,v.height||0)<=1080;
  // Re-encoding needs an actual WebCodecs encoder. No fallback silently drops tracks.
  if(audio.some(a=>!a.channels||a.channels>6))throw Error("Áudio com mais de seis canais ou canais desconhecidos.");
  if(copyVideo&&audio.every(a=>a.codec_name==="aac"&&a.profile==="LC")&&file.size>smartMp4Limit+64*1024**2)throw Error("O vídeo sem perda excederia o limite atual de envio de 5 GiB.");
  if(audio.some(a=>/^(ac3|eac3)$/.test(a.codec_name))){
    const {registerAc3Decoder}=await import("@mediabunny/ac3");registerAc3Decoder();
  }
  if(audio.some(a=>a.codec_name!=="aac"||a.profile!=="LC")){
    const {registerAacEncoder}=await import("@mediabunny/aac-encoder");registerAacEncoder();
  }
  const input=new Input({source:new BlobSource(file),formats:[MATROSKA]});
  let validation:Input|undefined;
  let handle:FileSystemFileHandle|undefined;
  let output:Output|undefined;
  type DiskWriter={write(data:Uint8Array,options:{at:number}):number;truncate(size:number):void;flush():void;close():void};
  let writer:DiskWriter|undefined;
  try{
    const tracks=await input.getTracks();
    if(tracks.length!==videos.length+audio.length)throw Error("O navegador não reconheceu todas as faixas do MKV.");
    const folder=await conversionFolder();
    handle=await folder.getFileHandle(name,{create:true});
    writer=await (handle as FileSystemFileHandle&{createSyncAccessHandle():Promise<DiskWriter>}).createSyncAccessHandle();
    let size=0;
    const target=new StreamTarget(new WritableStream({
      write(chunk){
        const next=chunk.position+chunk.data.byteLength;
        if(next>smartMp4Limit)throw Error("O MP4 excederia 5 GiB, limite atual de envio.");
        try{if(writer!.write(chunk.data,{at:chunk.position})!==chunk.data.byteLength)throw Error("write");}catch{throw Error("Não há espaço temporário suficiente no dispositivo para o MP4.");}
        size=Math.max(size,next);
      }
    }),{chunked:true,chunkSize:4*1024**2});
    // Regular MP4, with an on-disk mdat and small metadata tables at the end.
    // Avoid in-memory Fast Start (which collects the whole movie).
    output=new Output({format:new Mp4OutputFormat({fastStart:false}),target});
    const c=await Conversion.init({
      input,output,tracks:"all",showWarnings:false,copy:{mode:copyVideo&&audio.every(a=>a.codec_name==="aac"&&a.profile==="LC")?"forced":"preferred"},
      video:copyVideo?{codec:"avc"}:{codec:"avc",forceTranscode:true,width:Math.min(v.width||1920,1920),height:Math.min(v.height||1080,1080),fit:"contain"},
      audio:async(track)=>({codec:"aac",numberOfChannels:await track.getNumberOfChannels(),forceTranscode:(await track.getCodecParameterString())!=="mp4a.40.2"}),
    });
    if(!c.isValid||c.discardedTracks.length||c.utilizedTracks.length!==tracks.length)throw Error("Os codecs deste MKV não podem ser convertidos integralmente neste navegador.");
    let last=-1,reported=0;c.onProgress=p=>{const n=Math.min(98,Math.floor(p*100));if(n!==last||Date.now()-reported>15000){last=n;reported=Date.now();message("progress",{value:n})}};
    await c.execute();
    writer.truncate(size);writer.flush();writer.close();writer=undefined;
    const result=await handle.getFile();
    validation=new Input({source:new BlobSource(result),formats:[MP4]});
    const outVideo=await validation.getVideoTracks(),outAudio=await validation.getAudioTracks();
    const duration=await validation.computeDuration();
    if(outVideo.length!==1||await outVideo[0].getCodec()!=="avc"||outAudio.length!==audio.length||!Number.isFinite(duration)||Math.abs(duration-Number(before.format.duration))>Math.min(2,Math.max(.5,Number(before.format.duration)*.002)))throw Error("A conversão não preservou o vídeo, as faixas ou sua duração.");
    for(let i=0;i<audio.length;i++){
      if(await outAudio[i].getCodec()!=="aac"||await outAudio[i].getNumberOfChannels()!==audio[i].channels)throw Error("A conversão não preservou as faixas de áudio.");
      const lang=audio[i].tags?.language;
      if(lang&&lang!=="und"&&await outAudio[i].getLanguageCode()!==lang)throw Error("A conversão não preservou os idiomas.");
    }
  }finally{
    if(output&&output.state!=="finalized"&&output.state!=="canceled")await output.cancel().catch(()=>{});
    writer?.close();validation?.dispose();input.dispose();
  }
}
scope.onmessage=({data})=>{void run(data.file,data.name).then(()=>message("done"),e=>message("error",{message:e instanceof Error?e.message:"Não foi possível converter o MKV."}))};
