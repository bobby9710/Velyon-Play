import {isMkv} from "./mkvPlan.ts";
import type {ImportDraft} from "./catalogImport";
export const batchLimit=50;
export const maxMkvInputBytes=10*1024**3;
export const dailyUploadFiles=200;
export const maxUploadBytes=5*1024**3;
export const dailyUploadBytes=100*1024**3;
export function exceedsDailyUploadLimit(count:number,bytes:number){return count>dailyUploadFiles||bytes>dailyUploadBytes}
export function exceedsBatchUploadLimit(count:number,bytes:number){return count>batchLimit||bytes>dailyUploadBytes}
export type RejectedFile={name:string;reason:string;code:"auxiliary"|"format"|"empty"|"size"|"duplicate"|"name"};
const normalizedPart=(s:string)=>s.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
export function auxiliaryVideo(path:string){
  const parts=path.split(/[\\/]/);
  const name=normalizedPart(parts.pop()!.replace(/\.[^.]+$/,""));
  // Ignore the selected root name; only match known auxiliary labels.
  if(parts.slice(1).some(p=>/^(samples?|amostras?|extras?|bonus|trailers?|teasers?|tutorials?|tutoriais|promos?|featurettes?|behind the scenes|bastidores)$/.test(normalizedPart(p))))return true;
  return /^(tutorial|sample|amostra|trailer|teaser|promo|featurette|bastidores|behind the scenes|leia me|readme)( |$)/.test(name)||/ (sample|amostra|trailer|teaser|featurette|behind the scenes|bastidores)$/.test(name);
}
export function uploadCandidates(files:Iterable<File>,options:{folder?:boolean;mkvLimit?:number}={}){
  const accepted:File[]=[],seen=new Set<string>(),rejected:RejectedFile[]=[];
  for(const f of files){
    const name=f.webkitRelativePath||f.name;
    const key=name.normalize("NFC").toLowerCase()+":"+f.size;
    const limit=isMkv(f.name)?options.mkvLimit??maxMkvInputBytes:maxUploadBytes;
    let failure:Omit<RejectedFile,"name">|undefined;
    if(!/\.(mp4|webm|mkv)$/i.test(f.name))failure={code:"format",reason:"Arquivo auxiliar ou formato não suportado."};
    else if((options.folder??!!f.webkitRelativePath)&&auxiliaryVideo(name))failure={code:"auxiliary",reason:"Vídeo auxiliar (tutorial, amostra, trailer ou extra)."};
    else if(!/^.{1,230}\.(mp4|webm|mkv)$/i.test(f.name))failure={code:"name",reason:"Nome inválido ou muito longo."};
    else if(!f.size)failure={code:"empty",reason:"Arquivo vazio."};
    else if(f.size>limit)failure={code:"size",reason:"Tamanho "+(f.size/1024**3).toFixed(2)+" GiB excede "+(limit/1024**3).toFixed(2)+" GiB"+(isMkv(f.name)?" para o processamento selecionado.":".")};
    else if(seen.has(key))failure={code:"duplicate",reason:"Arquivo duplicado."};
    if(failure){rejected.push({name,...failure});continue}
    seen.add(key);accepted.push(f);
  }
  return {files:accepted.sort((a,b)=>(a.webkitRelativePath||a.name).localeCompare(b.webkitRelativePath||b.name,"pt-BR",{numeric:true})),ignored:rejected.length,rejected};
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
