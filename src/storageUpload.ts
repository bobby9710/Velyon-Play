import {apiFetch} from "./apiBase";
import type {ImportDraft} from "./catalogImport";

export async function storageRequest(body?:object,key?:string){
  const response=await apiFetch("/api/storage",{cache:"no-store",headers:{
    ...(key?{Authorization:"Bearer "+key}:{}),...(body?{"Content-Type":"application/json"}:{})},
    ...(body?{method:"POST",body:JSON.stringify(body)}:{})});
  const data=await response.json().catch(()=>null);
  if(!response.ok||!data)throw Error(data?.error||"Armazenamento indisponível.");
  return data;
}
export type Transfer={id:string;url:string;complete?:boolean;relay?:boolean};
function direct(file:File,transfer:Transfer,progress:(n:number)=>void){
  return new Promise<boolean>(resolve=>{
    const xhr=new XMLHttpRequest();
    xhr.open("PUT",transfer.url);
    xhr.setRequestHeader("Content-Type",file.name.toLowerCase().endsWith(".mp4")?"video/mp4":"video/webm");
    xhr.upload.onprogress=e=>progress(Math.min(file.size,e.loaded));
    xhr.onload=()=>resolve(xhr.status===200||xhr.status===201);
    xhr.onerror=xhr.onabort=xhr.ontimeout=()=>resolve(false);
    xhr.send(file);
  });
}
export async function transferFile(file:File,draft:ImportDraft,ref:{current?:Transfer},progress:(n:number)=>void,frame?:string){
  if(!ref.current){
    ref.current=await storageRequest({action:"start",bytes:file.size,name:file.name,draft,frame,authorized:true});
  }
  const job=ref.current!;
  if(!job.complete&&!job.relay){
    job.complete=await direct(file,job,progress);
    job.relay=!job.complete;
  }
  if(!job.complete){
    // A blocked CORS response can also mean that all bytes have already arrived.
    try{await storageRequest({action:"finish",id:job.id});return}catch{}
    async function chunk(offset:number,probe=false){
      const r=await apiFetch("/api/storage?id="+encodeURIComponent(job.id)+"&offset="+offset+(probe?"&probe=1":""),{
        method:"PUT",headers:{"Content-Type":"application/octet-stream"},
        body:probe?undefined:file.slice(offset,offset+2097152)});
      const data=await r.json().catch(()=>null);
      if(!r.ok||!Number.isSafeInteger(data?.offset)||data.offset<0||data.offset>file.size||(!probe&&data.offset<=offset))
        throw Error(data?.error||"Transferência interrompida. Tente retomar.");
      return data.offset as number;
    }
    let offset=await chunk(0,true);
    progress(offset);
    while(offset<file.size){offset=await chunk(offset);progress(offset)}
    job.complete=true;
  }
  await storageRequest({action:"finish",id:job.id});
}
