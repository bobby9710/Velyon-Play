export type ManagedTrackInfo={audio:{language:string}[];subtitles:{language:string;cues?:{start:number;end:number;text:string}[];vtt?:string}[]};
export type ManagedPlayback=ManagedTrackInfo & {url:string};
export const trackLabel=(language:string,fallback:string)=>{
  try{return language&&language!=="und"?new Intl.DisplayNames(["pt-BR"],{type:"language"}).of(language)||fallback:fallback}catch{return fallback}
};
export function managedVtt(cues:NonNullable<ManagedTrackInfo["subtitles"][number]["cues"]>){
  const time=(seconds:number)=>{
    const ms=Math.max(0,Math.round(seconds*1000)),n=(v:number,w=2)=>String(v).padStart(w,"0");
    return n(Math.floor(ms/3600000))+":"+n(Math.floor(ms/60000)%60)+":"+n(Math.floor(ms/1000)%60)+"."+n(ms%1000,3);
  };
  return "WEBVTT\n\n"+cues.filter(c=>Number.isFinite(c.start)&&Number.isFinite(c.end)&&c.start>=0&&c.end>c.start&&typeof c.text==="string"&&c.text.trim()!=="\u200b").map(c=>
    time(c.start)+" --> "+time(c.end)+"\n"+c.text.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/\n{2,}/g,"\n")+"\n\n").join("");
}
