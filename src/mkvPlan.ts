import {originalGeometry,sameGeometry} from "./smartQuality.ts";
export const isMkv=(name:string)=>/\.mkv$/i.test(name);
export const maxMkvBytes=1280*1024**2;
export function mkvDeviceLimit(memory?:number,mobile=false){
  return mobile?256*1024**2:memory!==undefined&&memory>=8?maxMkvBytes:512*1024**2;
}
export function browserMkvLimit(){
  return mkvDeviceLimit((navigator as Navigator&{deviceMemory?:number}).deviceMemory,/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent));
}
type Stream={index:number;codec_type:string;codec_name:string;codec_tag_string?:string;pix_fmt?:string;width?:number;height?:number;level?:number;channels?:number;profile?:string;tags?:{language?:string;title?:string};disposition?:{attached_pic?:number;default?:number;forced?:number}};
export type Probe={streams:Stream[];format:{duration:string;format_name:string}};
const video=(p:Probe)=>p.streams.filter(s=>s.codec_type==="video"&&!s.disposition?.attached_pic);
const audio=(p:Probe)=>p.streams.filter(s=>s.codec_type==="audio");
const subtitles=(p:Probe)=>p.streams.filter(s=>s.codec_type==="subtitle");
const duration=(p:Probe)=>Number(p.format.duration);
const compatible=(s:Stream)=>s.codec_name==="h264"&&s.pix_fmt==="yuv420p"&&!!s.width&&!!s.height&&Math.max(s.width,s.height)<=4096&&Math.min(s.width,s.height)<=2160&&!!s.level&&s.level<=52;
const aac=(s:Stream)=>s.codec_name==="aac"&&s.profile==="LC"&&!!s.channels&&s.channels<=6;
export function conversionArgs(p:Probe,input:string,output:string,limit:number){
  if(!p.format.format_name.split(",").includes("matroska")||!Number.isFinite(duration(p))||duration(p)<=0||video(p).length!==1)throw Error("MKV inválido ou com múltiplas faixas de vídeo.");
  const subs=subtitles(p);
  if(subs.some(s=>!["subrip","ass","ssa","webvtt","mov_text","text"].includes(s.codec_name)))throw Error("O MKV contém legendas gráficas ou incompatíveis. Converta-as para texto antes do envio.");
  const v=video(p)[0],a=audio(p);originalGeometry(v);
  if(a.some(s=>!s.channels||s.channels>6))throw Error("Áudio com mais de seis canais ou canais desconhecidos: use uma edição compatível.");
  const args=["-xerror","-i",input,...[v,...a,...subs].flatMap(s=>["-map","0:"+s.index]),"-map_metadata","0"];
  if(compatible(v))args.push("-c:v","copy");
  else args.push("-c:v","libx264","-preset","veryfast","-crf","22","-pix_fmt","yuv420p");
  a.forEach((s,i)=>args.push("-c:a:"+i,aac(s)?"copy":"aac",...(!aac(s)?["-profile:a:"+i,"aac_low","-ac:a:"+i,String(s.channels),"-b:a:"+i,s.channels!>2?"384k":"160k"]:[])));
  if(subs.length)args.push("-c:s","mov_text");
  return [...args,"-movflags","+faststart","-fs",String(limit),output];
}
export function validateConversion(before:Probe,after:Probe){
  const difference=Math.abs(duration(before)-duration(after));
  if(!after.format.format_name.split(",").includes("mp4")||video(after).length!==1||!compatible(video(after)[0])||!sameGeometry(video(before)[0],video(after)[0])||!Number.isFinite(difference)||difference>Math.min(2,Math.max(.5,duration(before)*.002)))throw Error("A conversão não preservou o vídeo ou sua duração. Nenhum arquivo foi enviado.");
  for(const [old,now,codec] of [[audio(before),audio(after),aac],[subtitles(before),subtitles(after),(s:Stream)=>s.codec_name==="mov_text"]] as const){
    if(old.length!==now.length||now.some((s,i)=>!codec(s)||(s.codec_type==="audio"&&s.channels!==old[i].channels)||(old[i].tags?.language&&old[i].tags?.language!=="und"&&old[i].tags?.language!==s.tags?.language)))throw Error("A conversão não preservou todas as faixas de áudio ou legendas.");
  }
}

// Some MP4 readers extend the final subtitle sample to the movie duration.
// A transparent trailing cue stops the final real subtitle at its original end.
export function finishWebVtt(text:string,durationSeconds:number){
  const timestamps=[...text.matchAll(/^[ \t]*(?:(?:\d{2,}:)?\d{2}:\d{2}\.\d{3})[ \t]+-->[ \t]+((?:\d{2,}:)?\d{2}:\d{2}\.\d{3})(?:[ \t]|$)/gm)];
  const toMs=(stamp:string)=>stamp.split(":").reduce((n,v)=>n*60+Number(v),0)*1000;
  const end=Math.round(timestamps.reduce((max,m)=>Math.max(max,toMs(m[1])),0));
  const duration=Math.round(durationSeconds*1000);
  const fmt=(ms:number)=>[Math.floor(ms/3600000),Math.floor(ms/60000)%60,Math.floor(ms/1000)%60].map(n=>String(n).padStart(2,"0")).join(":")+"."+String(ms%1000).padStart(3,"0");
  if(!timestamps.length||!Number.isFinite(duration)||end<=0)throw Error("Não foi possível validar os tempos das legendas.");
  return text.trimEnd()+"\n\n"+(duration>end+1?fmt(end)+" --> "+fmt(duration)+"\n\u200B\n\n":"");
}
