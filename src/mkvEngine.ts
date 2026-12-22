import type {FFmpeg} from "@ffmpeg/ffmpeg";
import {conversionArgs,validateConversion,type Probe} from "./mkvPlan.ts";
async function probe(ffmpeg:FFmpeg,path:string,json:string):Promise<Probe>{
  if(await ffmpeg.ffprobe(["-v","error","-show_streams","-show_format","-of","json",path,"-o",json],30000)!==0)throw Error("Não foi possível analisar o vídeo.");
  const result=JSON.parse(String(await ffmpeg.readFile(json,"utf8")));
  if(!Array.isArray(result.streams)||!result.format?.format_name)throw Error("Não foi possível identificar as faixas do vídeo.");
  return result;
}
export async function convertMounted(ffmpeg:FFmpeg,input:string,output:string,limit:number,progress:(n:number)=>void){
  const before=await probe(ffmpeg,input,"/before.json");
  const args=conversionArgs(before,input,output,limit);
  const listener=({progress:p}:{progress:number})=>progress(Math.max(0,Math.min(99,Math.round(p*100)||0)));
  ffmpeg.on("progress",listener);
  try{
    if(await ffmpeg.exec(args,30*60*1000)!==0)throw Error("Falha na conversão do MKV. Tente um MP4 compatível.");
    validateConversion(before,await probe(ffmpeg,output,"/after.json"));
  }finally{ffmpeg.off("progress",listener)}
}
