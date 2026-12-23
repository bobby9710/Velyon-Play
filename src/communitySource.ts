import {videoSource} from "./sharedCatalog.ts";
import type {ImportDraft} from "./catalogImport.ts";

export type Submission={managed?:{account:string;email?:string};_id:string;draft:ImportDraft;status:"Pendente"|"Aprovado"|"Recusado";created:number;reason?:string};
export function drivePreview(link?:string){
  if(!link)return;
  try{
    const url=new URL(link);
    if(url.origin!=="https://drive.google.com")return;
    const id=url.pathname.match(/^\/file\/d\/([\w-]+)(?:\/|$)/)?.[1]||url.searchParams.get("id");
    if(!id||!/^[-\w]{10,150}$/.test(id))return;
    const key=url.searchParams.get("resourcekey");
    return "https://drive.google.com/file/d/"+id+"/preview"+(key&&/^[\w-]+$/.test(key)?"?resourcekey="+key:"");
  }catch{return}
}
export function normalizeLink(input:string){
  if(typeof input!=="string"||input.length>2048)throw Error("Informe o link do vídeo.");
  const source=videoSource(input.trim());
  if(source.youtubeId)return source.sourcePage!;
  const url=new URL(source.stream!);
  const drive=drivePreview(url.href);
  if(drive)return drive;
  if(url.hostname==="drive.google.com")throw Error("Envie um arquivo do Drive, não uma pasta.");
  if(!/\.(mp4|webm|mkv|m3u8)$/i.test(url.pathname)||!url.hostname.includes(".")||/^(?:\d+\.){3}\d+$|\.(local|localhost|internal)$/i.test(url.hostname))
    throw Error("Use um vídeo do YouTube, um arquivo público do Drive ou um link HTTPS MP4, WebM, MKV ou M3U8.");
  url.hash="";
  return url.href;
}
