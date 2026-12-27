import {originalGeometry,sameGeometry} from "./smartQuality";
import {subtitleTrailer} from "./subtitleTrailer";
import {BlobSource,Conversion,Input,MATROSKA,MP4,Mp4OutputFormat,Output,StreamTarget,TextSubtitleSource} from "mediabunny";
import {FFmpeg,FFFSType} from "@ffmpeg/ffmpeg";
import coreURL from "@ffmpeg/core?url";
import wasmURL from "@ffmpeg/core/wasm?url";
import {conversionFolder,smartMp4Limit} from "./mkvDiskStorage";
import {finishWebVtt,type Probe} from "./mkvPlan";

const scope=self as unknown as {onmessage:((e:MessageEvent<{file:File;name:string}>)=>void)|null;postMessage:(value:unknown)=>void};
const message=(type:string,fields:object={})=>scope.postMessage({type,...fields});
const media=(p:Probe,type:string)=>p.streams.filter(s=>s.codec_type===type&&!s.disposition?.attached_pic);
// FFprobe reads the original through WORKERFS: it also detects subtitles and codecs
// that the streaming demuxer cannot represent, preventing silent track loss.
const textCodecs=new Set(["subrip","ass","ssa","webvtt","mov_text","text"]);
const subtitleLimit=8*1024**2;
async function probe(file:File,extract=false):Promise<{info:Probe;subtitles:{stream:Probe["streams"][number];text:string}[]}>{
  const ff=new FFmpeg();
  try{
    await ff.load({coreURL:new URL(coreURL,self.location.href).href,wasmURL:new URL(wasmURL,self.location.href).href,threads:1});
    await ff.createDir("/input");
    await ff.mount(FFFSType.WORKERFS,{blobs:[{name:"video",data:file}]},"/input");
    if(await ff.ffprobe(["-v","error","-show_streams","-show_format","-of","json","/input/video","-o","/probe.json"],60000)!==0)throw Error("Não foi possível analisar o MKV.");
    const info:Probe=JSON.parse(String(await ff.readFile("/probe.json","utf8")));
    const subtitles:{stream:Probe["streams"][number];text:string}[]=[];
    if(extract){
      const streams=media(info,"subtitle");
      if(streams.some(s=>!textCodecs.has(s.codec_name)))throw Error("Este MKV contém legendas gráficas ou incompatíveis. Nenhuma faixa será removida.");
      if(streams.length>32)throw Error("O MKV contém mais de 32 faixas de legendas.");
      let total=0;
      for(const stream of streams){
        const path="/subtitle.vtt";
        message("progress",{value:0});
        if(await ff.exec(["-xerror","-i","/input/video","-map","0:"+stream.index,"-c:s","webvtt","-fs",String(subtitleLimit),"-y",path],240000)!==0)throw Error("Não foi possível extrair uma faixa de legendas.");
        const data=await ff.readFile(path);
        if(typeof data==="string"||data.byteLength>=subtitleLimit||(total+=data.byteLength)>32*1024**2)throw Error("Legendas acima do limite seguro de conversão.");
        const text=new TextDecoder().decode(data);
        if(!text.startsWith("WEBVTT")||!text.includes("-->"))throw Error("Não foi possível preservar uma faixa de legendas vazia ou inválida.");
        subtitles.push({stream,text:finishWebVtt(text,Number(info.format.duration))});
        await ff.deleteFile(path);
      }
    }
    return {info,subtitles};
  }finally{ff.terminate()}
}
async function run(file:File,name:string){
  const {info:before,subtitles}=await probe(file,true), videos=media(before,"video"), audio=media(before,"audio");
  if(!before.format?.format_name.split(",").includes("matroska")||videos.length!==1||!Number.isFinite(Number(before.format.duration))||Number(before.format.duration)<=0)throw Error("MKV inválido ou com múltiplas faixas de vídeo.");
  const v=videos[0],geometry=originalGeometry(v);
  const copyVideo=v.codec_name==="h264"&&v.pix_fmt==="yuv420p"&&!!v.level&&v.level<=52;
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
      input,output,tracks:"all",showWarnings:false,composable:subtitles.length>0,copy:{mode:copyVideo&&audio.every(a=>a.codec_name==="aac"&&a.profile==="LC")?"forced":"preferred"},
      video:copyVideo?{codec:"avc"}:{codec:"avc",forceTranscode:true,...geometry,fit:"contain"},
      audio:async(track)=>({codec:"aac",numberOfChannels:await track.getNumberOfChannels(),forceTranscode:(await track.getCodecParameterString())!=="mp4a.40.2"}),
    });
    if(!c.isValid||c.discardedTracks.length||c.utilizedTracks.length!==tracks.length)throw Error("Os codecs deste MKV não podem ser convertidos integralmente neste navegador.");
    let last=-1,reported=0;c.onProgress=p=>{const n=Math.min(98,Math.floor(p*100));if(n!==last||Date.now()-reported>15000){last=n;reported=Date.now();message("progress",{value:n})}};
    if(subtitles.length){
      const sources=subtitles.map(({stream,text})=>{
        const source=new TextSubtitleSource("webvtt");
        const language=stream.tags?.language;
        output!.addSubtitleTrack(source,{languageCode:language&&/^[a-z]{3}$/.test(language)?language:"und",
          name:stream.tags?.title,disposition:{default:!!stream.disposition?.default,forced:!!stream.disposition?.forced}});
        return {source,text};
      });
      output.setMetadataTags(await input.getMetadataTags());
      await output.start();
      await Promise.all([c.execute(),...sources.map(async({source,text})=>{await source.add(text);source.close()})]);
      await output.finalize();
    }else await c.execute();
    if(subtitles.length){
      const trailer=subtitleTrailer(subtitles.map(({stream,text})=>({language:stream.tags?.language&&/^[a-z]{3}$/.test(stream.tags.language)?stream.tags.language:"und",vtt:text})));
      if(size+trailer.length>smartMp4Limit)throw Error("O MP4 excederia 5 GiB, limite atual de envio.");
      if(writer.write(trailer,{at:size})!==trailer.length)throw Error("Não foi possível salvar o índice de legendas.");
      size+=trailer.length;
    }
    writer.truncate(size);writer.flush();writer.close();writer=undefined;
    const result=await handle.getFile();
    validation=new Input({source:new BlobSource(result),formats:[MP4]});
    const outVideo=await validation.getVideoTracks(),outAudio=await validation.getAudioTracks();
    const duration=await validation.computeDuration();
    if(outVideo.length!==1||await outVideo[0].getCodec()!=="avc"||outAudio.length!==audio.length||!Number.isFinite(duration)||Math.abs(duration-Number(before.format.duration))>Math.min(2,Math.max(.5,Number(before.format.duration)*.002)))throw Error("A conversão não preservou o vídeo, as faixas ou sua duração.");
    if(!sameGeometry(geometry,{width:await outVideo[0].getCodedWidth(),height:await outVideo[0].getCodedHeight()}))throw Error("A conversão alterou a resolução original. Nenhum arquivo foi enviado.");
    if(subtitles.length){
      const {info:after}=await probe(result);
      const actual=media(after,"subtitle").concat(after.streams.filter(s=>s.codec_type==="data"&&s.codec_tag_string==="wvtt"));
      if(actual.length!==subtitles.length||actual.some((s,i)=>s.codec_tag_string!=="wvtt"||((subtitles[i].stream.tags?.language||"und")!=="und"&&s.tags?.language!==subtitles[i].stream.tags?.language)))throw Error("A conversão não preservou todas as faixas de legendas.");
    }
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
