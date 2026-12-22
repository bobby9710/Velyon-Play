import {isMkv,maxMkvBytes} from "./mkvPlan.ts";
import type {ImportDraft} from "./catalogImport";
export const batchLimit=50;
export const dailyUploadFiles=200;
export const maxUploadBytes=5*1024**3;
export const dailyUploadBytes=100*1024**3;
export function exceedsDailyUploadLimit(count:number,bytes:number){return count>dailyUploadFiles||bytes>dailyUploadBytes}
export function exceedsBatchUploadLimit(count:number,bytes:number){return count>batchLimit||bytes>dailyUploadBytes}
export function uploadCandidates(files:Iterable<File>){
  const accepted:File[]=[],seen=new Set<string>();let ignored=0;
  for(const f of files){
    const key=(f.webkitRelativePath||f.name).normalize("NFC").toLowerCase()+":"+f.size;
    if(!/^.{1,230}\.(mp4|webm|mkv)$/i.test(f.name)||!f.size||f.size>(isMkv(f.name)?maxMkvBytes:maxUploadBytes)||seen.has(key)){ignored++;continue}
    seen.add(key);accepted.push(f);
  }
  return {files:accepted.sort((a,b)=>(a.webkitRelativePath||a.name).localeCompare(b.webkitRelativePath||b.name,"pt-BR",{numeric:true})),ignored};
}
export function episodeCoordinates(name:string){
  const clean=name.replace(/[._]/g," ");
  const match=/\b(?:s|t)\s*(\d{1,3})\s*e\s*(\d{1,4})\b/i.exec(clean)||/\b(\d{1,3})\s*x\s*(\d{1,4})\b/i.exec(clean);
  if(!match||!Number(match[1])||!Number(match[2]))return;
  const series=clean.slice(0,match.index).replace(/[\s-]+$/,"").trim();
  if(series)return {series,season:Number(match[1]),episode:Number(match[2])};
}
export const normalizedTitle=(s:string)=>s.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
export function episodeKey(d:ImportDraft){return d.kind==="Filme"?null:normalizedTitle(d.seriesTitle)+":"+d.season+":"+d.episode}
