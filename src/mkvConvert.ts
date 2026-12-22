import {FFmpeg,FFFSType} from "@ffmpeg/ffmpeg";
import coreURL from "@ffmpeg/core?url";
import wasmURL from "@ffmpeg/core/wasm?url";
import {mkvDeviceLimit} from "./mkvPlan";
import {convertMounted} from "./mkvEngine";
export async function convertMkv(file:File,progress:(n:number)=>void):Promise<File>{
  const memory=(navigator as Navigator&{deviceMemory?:number}).deviceMemory;
  const mobile=/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  const limit=mkvDeviceLimit(memory,mobile);
  if(file.size>limit)throw Error("MKV acima do limite de conversão deste dispositivo ("+Math.round(limit/1024**2)+" MiB). Converta para MP4 em um computador.");
  const magic=new Uint8Array(await file.slice(0,4).arrayBuffer());
  if(magic.join(",")!=="26,69,223,163")throw Error("Arquivo MKV inválido.");
  const ffmpeg=new FFmpeg();
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{
    await Promise.race([ffmpeg.load({coreURL:new URL(coreURL,location.href).href,wasmURL:new URL(wasmURL,location.href).href,threads:1}),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error("Conversor indisponível. Tente novamente.")),120000)})]);
    clearTimeout(timer);
    await ffmpeg.createDir("/input");
    await ffmpeg.mount(FFFSType.WORKERFS,{blobs:[{name:"input.mkv",data:file}]},"/input");
    await convertMounted(ffmpeg,"/input/input.mkv","/output.mp4",limit,progress);
    const data=await ffmpeg.readFile("/output.mp4");
    if(typeof data==="string"||!data.byteLength||data.byteLength>=limit)throw Error("MP4 convertido excedeu o limite deste dispositivo.");
    const bytes=data.byteOffset===0&&data.byteLength===data.buffer.byteLength?data.buffer:data.slice().buffer;
    const output=new File([bytes as ArrayBuffer],file.name.replace(/\.mkv$/i,".mp4"),{type:"video/mp4",lastModified:file.lastModified});
    progress(100);return output;
  }catch(e){throw Error(e instanceof Error?e.message:"Não foi possível converter o MKV neste dispositivo. Tente um MP4.")}
  finally{clearTimeout(timer);ffmpeg.terminate()}
}
